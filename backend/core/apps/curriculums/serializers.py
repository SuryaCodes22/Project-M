from rest_framework import serializers
from django.db.models import Q

from apps.projects.models import UserProject

from .models import AssistantMessage, Curriculum, CurriculumBuild, CurriculumNode, UserJourney

# Kept on the server: the author's code for a Build step (sent only by the compare action)
HIDDEN_PAYLOAD_KEYS = ('solution',)

class CurriculumNodeSerializer(serializers.ModelSerializer):
    class Meta:
        model = CurriculumNode
        fields = '__all__'

    def validate(self, data):
        node_type = data.get('node_type')
        content_payload = data.get('content_payload', {})

        if node_type == 'SETUP' and not isinstance(content_payload, dict):
            raise serializers.ValidationError({"content_payload": "SETUP requires a dict payload."})
        # Add further strict validation logic per node_type as needed
        return data

    def to_representation(self, instance):
        data = super().to_representation(instance)
        payload = data.get('content_payload')
        if isinstance(payload, dict) and any(k in payload for k in HIDDEN_PAYLOAD_KEYS):
            data['content_payload'] = {k: v for k, v in payload.items() if k not in HIDDEN_PAYLOAD_KEYS}
        return data

class CurriculumSerializer(serializers.ModelSerializer):
    nodes = CurriculumNodeSerializer(many=True, read_only=True)

    class Meta:
        model = Curriculum
        fields = '__all__'

class UserJourneySerializer(serializers.ModelSerializer):
    curriculum = CurriculumSerializer(read_only=True)
    curriculum_id = serializers.UUIDField(write_only=True, required=False)

    title = serializers.CharField(source='curriculum.title', read_only=True)
    skillLevel = serializers.SerializerMethodField()
    targetSkill = serializers.CharField(source='curriculum.learning_target', read_only=True)
    totalNodes = serializers.SerializerMethodField()
    completedNodes = serializers.SerializerMethodField()

    class Meta:
        model = UserJourney
        fields = '__all__'
        # status follows from progress (see UserJourney.set_progress)
        read_only_fields = ['user', 'status', 'user_project', 'node_state']

    def get_skillLevel(self, obj):
        return obj.curriculum.get_difficulty_display()

    def get_totalNodes(self, obj):
        return obj.curriculum.nodes.count()

    def get_completedNodes(self, obj):
        return min(max(0, obj.current_node_index - 1), obj.curriculum.nodes.count())

    def validate_curriculum_id(self, value):
        request = self.context.get('request')
        qs = Curriculum.objects.filter(id=value)
        if not (request and request.user.is_staff):
            qs = qs.filter(Q(is_public=True) | Q(user_project__user=request.user))
        curriculum = qs.first()
        if curriculum is None:
            raise serializers.ValidationError("This curriculum doesn't exist or isn't available.")
        return curriculum

    def validate(self, attrs):
        if self.instance is None and 'curriculum_id' not in attrs:
            raise serializers.ValidationError({'curriculum_id': 'This field is required.'})
        if self.instance is not None:
            attrs.pop('curriculum_id', None)  # a journey can't switch curriculum
        return attrs

    def create(self, validated_data):
        request = self.context['request']
        journey, created = UserJourney.start(request.user, validated_data['curriculum_id'])
        self.created = created
        return journey

    def update(self, instance, validated_data):
        if 'current_node_index' in validated_data:
            instance.set_progress(validated_data['current_node_index'])
        return instance


class CurriculumBuildSerializer(serializers.ModelSerializer):
    user_project = serializers.PrimaryKeyRelatedField(queryset=UserProject.objects.all())
    project_title = serializers.CharField(source='user_project.title', read_only=True)
    known_tools = serializers.ListField(child=serializers.CharField(max_length=60), max_length=20, required=False)

    class Meta:
        model = CurriculumBuild
        fields = ['id', 'user_project', 'project_title', 'level', 'known_tools', 'goal', 'status', 'stage',
                  'progress', 'message', 'error', 'retry_at', 'curriculum', 'journey', 'created_at', 'updated_at']
        read_only_fields = ['status', 'stage', 'progress', 'message', 'error', 'retry_at', 'curriculum',
                            'journey', 'created_at', 'updated_at']

    def validate_user_project(self, project):
        if project.user_id != self.context['request'].user.id:
            raise serializers.ValidationError("Project not found.")
        if not project.local_path:
            raise serializers.ValidationError("This project is still downloading. Try again in a moment.")
        return project


class AssistantMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = AssistantMessage
        fields = ['id', 'role', 'content', 'created_at']


class AssistantAskSerializer(serializers.Serializer):
    node_id = serializers.UUIDField()
    message = serializers.CharField(max_length=2000, trim_whitespace=True)


class FileSaveSerializer(serializers.Serializer):
    node_id = serializers.UUIDField()
    path = serializers.CharField(max_length=512)
    content = serializers.CharField(allow_blank=True, trim_whitespace=False, max_length=1_000_000)
    version = serializers.CharField(max_length=64)


class NodeStateSerializer(serializers.Serializer):
    node_id = serializers.UUIDField()
    changes = serializers.DictField()

    def validate_changes(self, value):
        if len(str(value)) > 20000:
            raise serializers.ValidationError("Too much data.")
        value.pop('workspace', None)  # only the server sets workspace status
        return value


class WorkspaceActionSerializer(serializers.Serializer):
    node_id = serializers.UUIDField()
    action = serializers.ChoiceField(choices=['start', 'compare', 'restore', 'inject', 'check'])

