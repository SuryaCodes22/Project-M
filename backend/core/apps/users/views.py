from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .models import OneTimeCode
from .serializers import (
    CodeSerializer,
    EmailSerializer,
    PasswordChangeSerializer,
    PasswordResetSerializer,
    SignupStartSerializer,
    SignupVerifySerializer,
    UserProfileSerializer,
)

User = get_user_model()

INVALID_CODE = {'code': ['That code is wrong or has expired. Request a new one with "Resend code".']}


def tokens_for(user) -> dict:
    refresh = RefreshToken.for_user(user)
    return {'access': str(refresh.access_token), 'refresh': str(refresh)}


class AuthThrottleMixin:
    """Limits login / sign-up / code requests per client (see DEFAULT_THROTTLE_RATES['auth'])."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'


class PublicAuthView(AuthThrottleMixin, APIView):
    """
    Endpoints used while logged out. They ignore any Authorization header, so an
    old/expired token left in the browser can't make them fail with 401.
    """

    authentication_classes = []
    permission_classes = [AllowAny]


class ThrottledTokenObtainPairView(AuthThrottleMixin, TokenObtainPairView):
    authentication_classes = []


class ThrottledTokenRefreshView(AuthThrottleMixin, TokenRefreshView):
    authentication_classes = []


class UserProfileViewSet(AuthThrottleMixin, viewsets.GenericViewSet):
    """
    Only two endpoints, so users can never see or change other accounts:
      GET/PATCH /users/me/
      POST      /users/check_email/
    """

    serializer_class = UserProfileSerializer
    permission_classes = [IsAuthenticated]

    def get_throttles(self):
        # Only the public email check is rate limited
        return super().get_throttles() if self.action in ('check_email', 'change_password') else []

    @action(detail=False, methods=['post'], permission_classes=[AllowAny], authentication_classes=[])
    def check_email(self, request):
        email = (request.data.get('email') or '').strip()
        if not email:
            return Response({"error": "Email is required"}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"exists": User.objects.filter(email__iexact=email).exists()})

    @action(detail=False, methods=['get', 'patch'], permission_classes=[IsAuthenticated])
    def me(self, request):
        if request.method == 'PATCH':
            serializer = self.get_serializer(request.user, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save()
            return Response(serializer.data)
        return Response(self.get_serializer(request.user).data)

    @action(detail=False, methods=['post'], permission_classes=[IsAuthenticated])
    def change_password(self, request):
        """POST {current_password, new_password}: checks the current one, then saves the new one."""
        data = PasswordChangeSerializer(data=request.data, context={'request': request})
        data.is_valid(raise_exception=True)
        request.user.set_password(data.validated_data['new_password'])
        request.user.save(update_fields=['password'])
        return Response({'detail': 'Your password was changed.'})


class SignupStartView(PublicAuthView):
    """Step 1: check email + password, then send a code."""

    def post(self, request):
        serializer = SignupStartSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        OneTimeCode.issue(serializer.validated_data['email'], OneTimeCode.PURPOSE_SIGNUP)
        return Response({'detail': 'We sent you a code.'})


class SignupVerifyView(PublicAuthView):
    """Step 2: right code → create the account and log in."""

    def post(self, request):
        serializer = SignupVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if not OneTimeCode.verify_code(data['email'], OneTimeCode.PURPOSE_SIGNUP, data['code'], consume=True):
            return Response(INVALID_CODE, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            user = User.objects.create_user(
                username=User.unique_username_from_email(data['email']),
                email=data['email'],
                password=data['password'],
                display_name=data['display_name'],
            )
        return Response(tokens_for(user), status=status.HTTP_201_CREATED)


class PasswordForgotView(PublicAuthView):
    """Send a reset code if the account exists (same answer either way)."""

    def post(self, request):
        serializer = EmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email']
        if User.objects.filter(email__iexact=email).exists():
            OneTimeCode.issue(email, OneTimeCode.PURPOSE_RESET)
        return Response({'detail': 'If an account exists for this email, we sent it a code.'})


class PasswordCheckCodeView(PublicAuthView):
    """Check a reset code before showing the new-password screen (does not use it up)."""

    def post(self, request):
        serializer = CodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if not OneTimeCode.verify_code(data['email'], OneTimeCode.PURPOSE_RESET, data['code'], consume=False):
            return Response(INVALID_CODE, status=status.HTTP_400_BAD_REQUEST)
        return Response({'valid': True})


class PasswordResetView(PublicAuthView):
    """Right code → set the new password and log in."""

    def post(self, request):
        serializer = PasswordResetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = User.objects.filter(email__iexact=data['email']).first()
        if user is None or not OneTimeCode.verify_code(data['email'], OneTimeCode.PURPOSE_RESET, data['code'], consume=True):
            return Response(INVALID_CODE, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(data['password'])
        user.save(update_fields=['password'])
        return Response(tokens_for(user))
