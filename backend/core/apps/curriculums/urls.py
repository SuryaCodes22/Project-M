from rest_framework.routers import DefaultRouter
from .views import CurriculumBuildViewSet, CurriculumViewSet, CurriculumNodeViewSet, UserJourneyViewSet

router = DefaultRouter()
router.register(r'curriculums', CurriculumViewSet, basename='curriculums')
router.register(r'nodes', CurriculumNodeViewSet, basename='nodes')
router.register(r'journeys', UserJourneyViewSet, basename='journeys')
router.register(r'curriculum-builds', CurriculumBuildViewSet, basename='curriculum-builds')

urlpatterns = router.urls
