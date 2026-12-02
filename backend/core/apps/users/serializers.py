from rest_framework import serializers
from django.contrib.auth import get_user_model

User = get_user_model()

class UserProfileSerializer(serializers.ModelSerializer):
    projects_built = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'email', 'username', 'bio', 'created_at', 'projects_built']
        read_only_fields = ['id', 'created_at']

    def get_projects_built(self, obj):
        return obj.journeys.filter(status='COMPLETED').count()
