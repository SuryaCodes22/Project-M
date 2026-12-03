from rest_framework import status, viewsets
from rest_framework.permissions import SAFE_METHODS, BasePermission, IsAuthenticated
from rest_framework.response import Response
from .models import Curriculum, CurriculumNode, UserJourney
from .serializers import CurriculumSerializer, CurriculumNodeSerializer, UserJourneySerializer


class IsAdminOrReadOnly(BasePermission):
    """Anyone can read; only admins (is_staff) can create or change."""

    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or bool(request.user and request.user.is_staff)


class CurriculumViewSet(viewsets.ModelViewSet):
    serializer_class = CurriculumSerializer
    permission_classes = [IsAdminOrReadOnly]
    http_method_names = ['get', 'post']

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and user.is_staff:
            return Curriculum.objects.all()
        return Curriculum.objects.filter(is_public=True)

class CurriculumNodeViewSet(viewsets.ModelViewSet):
    serializer_class = CurriculumNodeSerializer
    permission_classes = [IsAdminOrReadOnly]
    http_method_names = ['get', 'patch']

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and user.is_staff:
            return CurriculumNode.objects.all()
        return CurriculumNode.objects.filter(curriculum__is_public=True)

class UserJourneyViewSet(viewsets.ModelViewSet):
    serializer_class = UserJourneySerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'patch', 'delete']

    def get_queryset(self):
        return UserJourney.objects.filter(user=self.request.user).select_related('curriculum')

    def create(self, request, *args, **kwargs):
        """Starting a curriculum you already started returns that journey (200) instead of an error."""
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        journey = serializer.save()
        code = status.HTTP_201_CREATED if getattr(serializer, 'created', True) else status.HTTP_200_OK
        return Response(self.get_serializer(journey).data, status=code)
