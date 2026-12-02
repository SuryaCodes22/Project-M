from rest_framework.routers import DefaultRouter
from .views import UserProjectViewSet, VerifiedProjectViewSet, RepoAnalysisViewSet

router = DefaultRouter()
router.register(r'projects', UserProjectViewSet, basename='projects')
router.register(r'verified-projects', VerifiedProjectViewSet, basename='verified-projects')
router.register(r'analyze', RepoAnalysisViewSet, basename='analyze')

urlpatterns = router.urls
