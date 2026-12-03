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

        # Trigger Celery task to fetch the repository zip (the exact commit that was analyzed)
        from .tasks import fetch_github_repository_task
        if user_project.github_url:
            commit_sha = (user_project.manifest_config or {}).get('commit_sha')
            fetch_github_repository_task.delay(str(user_project.id), user_project.github_url, commit_sha)

class RepoAnalysisViewSet(viewsets.ModelViewSet):
    serializer_class = RepoAnalysisSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post']

    def get_queryset(self):
        # Users see only their own requests (finished results are still reused across users in the task)
        return RepoAnalysis.objects.filter(requested_by=self.request.user)

    def perform_create(self, serializer):
        # Save the record as PENDING
        user = self.request.user
        analysis = serializer.save(
            status='PENDING',
            requested_by=user if user.is_authenticated else None,
        )

        # Trigger the Celery task
        from .tasks import analyze_github_repo

        # Optional learner_context: {"skill_level": ..., "goals": [...], "preferred_language": ...}
        learner_context = self.request.data.get('learner_context')
        if not isinstance(learner_context, dict):
            learner_context = None

        analyze_github_repo.delay(str(analysis.id), analysis.repo_url, learner_context)

