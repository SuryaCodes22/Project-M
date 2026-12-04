from rest_framework.routers import DefaultRouter
from .views import (
    CurriculumBuildViewSet, CurriculumNodeViewSet, CurriculumViewSet, SkillProfileViewSet,
    UserJourneyViewSet,
)

router = DefaultRouter()
router.register(r'curriculums', CurriculumViewSet, basename='curriculums')
router.register(r'nodes', CurriculumNodeViewSet, basename='nodes')
router.register(r'journeys', UserJourneyViewSet, basename='journeys')
router.register(r'curriculum-builds', CurriculumBuildViewSet, basename='curriculum-builds')
router.register(r'skills', SkillProfileViewSet, basename='skills')

urlpatterns = router.urls
