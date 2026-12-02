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
    curriculum_id = serializers.UUIDField(write_only=True)
    
    title = serializers.CharField(source='curriculum.title', read_only=True)
    skillLevel = serializers.SerializerMethodField()
    targetSkill = serializers.CharField(source='curriculum.learning_target', read_only=True)
    totalNodes = serializers.SerializerMethodField()
    completedNodes = serializers.SerializerMethodField()

    class Meta:
        model = UserJourney
        fields = '__all__'
        read_only_fields = ['user']

    def get_skillLevel(self, obj):
        return obj.curriculum.get_difficulty_display()

    def get_totalNodes(self, obj):
        return obj.curriculum.nodes.count()

    def get_completedNodes(self, obj):
        return max(0, obj.current_node_index - 1)

    def create(self, validated_data):
        curriculum_id = validated_data.pop('curriculum_id', None)
        if curriculum_id:
            validated_data['curriculum_id'] = curriculum_id
        request = self.context.get('request')
        if request and hasattr(request, 'user') and request.user.is_authenticated:
            validated_data['user'] = request.user
        return super().create(validated_data)
