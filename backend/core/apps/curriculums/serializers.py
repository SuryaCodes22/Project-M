from rest_framework import serializers
from .models import Curriculum, CurriculumNode, UserJourney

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
        read_only_fields = ['user', 'status']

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
            qs = qs.filter(is_public=True)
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
