from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticatedOrReadOnly, IsAuthenticated
from .models import UserProject, VerifiedProject, RepoAnalysis
from .serializers import UserProjectSerializer, VerifiedProjectSerializer, RepoAnalysisSerializer

class VerifiedProjectViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = VerifiedProject.objects.all()
    serializer_class = VerifiedProjectSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

class UserProjectViewSet(viewsets.ModelViewSet):
    serializer_class = UserProjectSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'patch', 'delete']

    def get_queryset(self):
        return UserProject.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        user_project = serializer.save(user=self.request.user)
        
        # Trigger Celery task to fetch the repository zip
        from .tasks import fetch_github_repository_task
        if user_project.github_url:
            fetch_github_repository_task.delay(str(user_project.id), user_project.github_url)

class RepoAnalysisViewSet(viewsets.ModelViewSet):
    queryset = RepoAnalysis.objects.all()
    serializer_class = RepoAnalysisSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
    http_method_names = ['get', 'post']

    def perform_create(self, serializer):
        # Save the record as PENDING
        analysis = serializer.save(status='PENDING')
        
        # Trigger the Celery task
        from .tasks import analyze_github_repo
        
        # We can extract optional learner_context if passed in the request
        learner_context = self.request.data.get('learner_context')
        
        analyze_github_repo.delay(str(analysis.id), analysis.repo_url, learner_context)

