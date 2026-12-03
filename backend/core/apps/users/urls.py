from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    PasswordCheckCodeView,
    PasswordForgotView,
    PasswordResetView,
    SignupStartView,
    SignupVerifyView,
    ThrottledTokenObtainPairView,
    ThrottledTokenRefreshView,
    UserProfileViewSet,
)

router = DefaultRouter()
router.register(r'users', UserProfileViewSet, basename='users')

urlpatterns = [
    path('auth/token/', ThrottledTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('auth/token/refresh/', ThrottledTokenRefreshView.as_view(), name='token_refresh'),
    path('auth/signup/start/', SignupStartView.as_view(), name='signup_start'),
    path('auth/signup/verify/', SignupVerifyView.as_view(), name='signup_verify'),
    path('auth/password/forgot/', PasswordForgotView.as_view(), name='password_forgot'),
    path('auth/password/check-code/', PasswordCheckCodeView.as_view(), name='password_check_code'),
    path('auth/password/reset/', PasswordResetView.as_view(), name='password_reset'),
] + router.urls
