from rest_framework.routers import DefaultRouter
from .views import CurriculumViewSet, CurriculumNodeViewSet, UserJourneyViewSet

router = DefaultRouter()
router.register(r'curriculums', CurriculumViewSet, basename='curriculums')
router.register(r'nodes', CurriculumNodeViewSet, basename='nodes')
router.register(r'journeys', UserJourneyViewSet, basename='journeys')

urlpatterns = router.urls
