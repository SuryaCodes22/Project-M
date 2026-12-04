from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import SAFE_METHODS, BasePermission, IsAuthenticated
from rest_framework.response import Response

from . import workspace
from .assistant import AssistantUnavailable
from .models import Curriculum, CurriculumBuild, CurriculumNode, UserJourney
from . import skills
from .serializers import (
    AssistantAskSerializer, AssistantMessageSerializer, FileSaveSerializer,
    CurriculumBuildSerializer, CurriculumNodeSerializer, CurriculumSerializer, NodeStateSerializer,
    UserJourneySerializer, WorkspaceActionSerializer,
)
from .tasks import build_curriculum_task


def _visible(user):
    """Public curricula, plus the ones built from this user's own projects."""
    if user.is_authenticated and user.is_staff:
        return Q()
    if user.is_authenticated:
        return Q(is_public=True) | Q(user_project__user=user)
    return Q(is_public=True)


class IsAdminOrReadOnly(BasePermission):
    """Anyone can read; only admins (is_staff) can create or change."""

    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or bool(request.user and request.user.is_staff)


class CurriculumViewSet(viewsets.ModelViewSet):
    serializer_class = CurriculumSerializer
    permission_classes = [IsAdminOrReadOnly]
    http_method_names = ['get', 'post']

    def get_queryset(self):
        qs = Curriculum.objects.filter(_visible(self.request.user)).prefetch_related('nodes')
        if self.action == 'list':
            # the list is the public catalogue (Discover); your own curricula are on the dashboard
            qs = qs.filter(is_public=True)
        return qs

class CurriculumNodeViewSet(viewsets.ModelViewSet):
    serializer_class = CurriculumNodeSerializer
    permission_classes = [IsAdminOrReadOnly]
    http_method_names = ['get', 'patch']

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and user.is_staff:
            return CurriculumNode.objects.all()
        q = Q(curriculum__is_public=True)
        if user.is_authenticated:
            q |= Q(curriculum__user_project__user=user)
        return CurriculumNode.objects.filter(q)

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


    def _node(self, journey, node_id):
        return journey.curriculum.nodes.filter(id=node_id).first()

    @action(detail=True, methods=['post'])
    def state(self, request, pk=None):
        """Save a step's progress: checklist ticks, quiz answers, hints opened."""
        journey = self.get_object()
        data = NodeStateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        node = self._node(journey, data.validated_data['node_id'])
        if node is None:
            return Response({'detail': 'Step not found.'}, status=status.HTTP_404_NOT_FOUND)
        saved = journey.save_node_state(str(node.id), data.validated_data['changes'])
        return Response({'node_id': str(node.id), 'state': saved})

    @action(detail=True, methods=['get', 'post', 'delete'])
    def assistant(self, request, pk=None):
        """
        The learning assistant for one step.
        GET ?node_id=  -> the chat so far
        POST {node_id, message} -> asks; returns the question and the answer
        DELETE ?node_id= -> clears the chat
        """
        journey = self.get_object()
        node_id = request.data.get('node_id') if request.method == 'POST' else request.query_params.get('node_id')
        if request.method == 'POST':
            data = AssistantAskSerializer(data=request.data)
            data.is_valid(raise_exception=True)
            node_id = data.validated_data['node_id']
        try:
            node = self._node(journey, node_id) if node_id else None
        except (ValueError, DjangoValidationError):
            node = None
        if node is None:
            return Response({'detail': 'Step not found.'}, status=status.HTTP_404_NOT_FOUND)

        if request.method == 'GET':
            messages = journey.assistant_history(node)
            return Response({'messages': AssistantMessageSerializer(messages, many=True).data})
        if request.method == 'DELETE':
            journey.assistant_messages.filter(node=node).delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        try:
            question, answer = journey.ask_assistant(node, data.validated_data['message'])
        except AssistantUnavailable as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({'messages': AssistantMessageSerializer([question, answer], many=True).data},
                        status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get', 'post'])
    def files(self, request, pk=None):
        """
        The in-browser editor, for the files of one step in the learner's own copy.
        GET ?node_id=            -> {"files": [...]} the files of this step
        GET ?node_id=&path=      -> {"path", "content", "version"}
        POST {node_id, path, content, version} -> saves; 409 if the file changed since `version`
        """
        journey = self.get_object()
        source = request.data if request.method == 'POST' else request.query_params
        if request.method == 'POST':
            data = FileSaveSerializer(data=request.data)
            data.is_valid(raise_exception=True)
        try:
            node = self._node(journey, source.get('node_id')) if source.get('node_id') else None
        except (ValueError, DjangoValidationError):
            node = None
        if node is None:
            return Response({'detail': 'Step not found.'}, status=status.HTTP_404_NOT_FOUND)
        path = source.get('path')
        try:
            if request.method == 'GET' and not path:
                return Response({'files': workspace.step_files(node)})
            if request.method == 'GET':
                return Response(workspace.read_file(journey, node, path))
            v = data.validated_data
            return Response(workspace.write_file(journey, node, v['path'], v['content'], v['version']))
        except workspace.FileChanged as exc:
            return Response({'detail': str(exc), 'code': 'changed'}, status=status.HTTP_409_CONFLICT)
        except workspace.WorkspaceError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_409_CONFLICT)
        except OSError as exc:
            return Response({'detail': f"Couldn't open the file: {exc}"}, status=status.HTTP_409_CONFLICT)

    @action(detail=True, methods=['post'])
    def workspace(self, request, pk=None):
        """Change the learner's own copy of the project for a Build or Break step."""
        journey = self.get_object()
        data = WorkspaceActionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        node = self._node(journey, data.validated_data['node_id'])
        handler = workspace.ACTIONS.get(node.node_type, {}).get(data.validated_data['action']) if node else None
        if handler is None:
            return Response({'detail': 'This action is not available for this step.'},
                            status=status.HTTP_400_BAD_REQUEST)
        try:
            result = handler(journey, node)
        except workspace.WorkspaceError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_409_CONFLICT)
        except (OSError, UnicodeDecodeError) as exc:
            return Response({'detail': f"Couldn't change the file: {exc}"}, status=status.HTTP_409_CONFLICT)
        journey.refresh_from_db(fields=['node_state'])
        return Response({'result': result, 'state': (journey.node_state or {}).get(str(node.id), {})})


class CurriculumBuildViewSet(mixins.CreateModelMixin, mixins.RetrieveModelMixin, mixins.ListModelMixin,
                             viewsets.GenericViewSet):
    """Turn a saved project into a curriculum. Building runs in the background; poll for progress."""

    serializer_class = CurriculumBuildSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = CurriculumBuild.objects.filter(requested_by=self.request.user).select_related('user_project')
        project = self.request.query_params.get('project')
        return qs.filter(user_project_id=project) if project else qs

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        running = CurriculumBuild.objects.filter(
            user_project=data['user_project'], requested_by=request.user,
            status__in=['PENDING', 'RUNNING', 'WAITING'],
        ).first()
        if running:  # one build per project at a time
            return Response(self.get_serializer(running).data, status=status.HTTP_200_OK)
        build = serializer.save(requested_by=request.user)
        build_curriculum_task.delay(str(build.id))
        return Response(self.get_serializer(build).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def retry(self, request, pk=None):
        """Continue a failed build from where it stopped (finished stages are kept)."""
        build = self.get_object()
        if build.status != 'FAILED':
            return Response(self.get_serializer(build).data)
        build.status, build.error, build.message = 'PENDING', '', 'Starting again...'
        build.save(update_fields=['status', 'error', 'message', 'updated_at'])
        build_curriculum_task.delay(str(build.id))
        return Response(self.get_serializer(build).data)


class SkillProfileViewSet(viewsets.ViewSet):
    """GET /skills/profile/?year=2026 -> the learner's skills, XP, streak, activity calendar, focus."""
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['get'])
    def profile(self, request):
        try:
            year = int(request.query_params.get('year') or 0) or None
        except ValueError:
            year = None
        return Response(skills.profile(request.user, year))

