from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from .models import Curriculum, CurriculumNode, UserJourney
from .serializers import CurriculumSerializer, CurriculumNodeSerializer, UserJourneySerializer

class CurriculumViewSet(viewsets.ModelViewSet):
    serializer_class = CurriculumSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
    http_method_names = ['get', 'post']

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and user.is_superuser:
            return Curriculum.objects.all()
        return Curriculum.objects.filter(is_public=True)

class CurriculumNodeViewSet(viewsets.ModelViewSet):
    queryset = CurriculumNode.objects.all()
    serializer_class = CurriculumNodeSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
    http_method_names = ['get', 'patch']

class UserJourneyViewSet(viewsets.ModelViewSet):
    serializer_class = UserJourneySerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'patch']

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated:
            return UserJourney.objects.filter(user=user)
        return UserJourney.objects.none()
