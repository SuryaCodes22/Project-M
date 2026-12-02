from rest_framework import serializers
from .models import UserProject, VerifiedProject, RepoAnalysis

class VerifiedProjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = VerifiedProject
        fields = '__all__'

class UserProjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserProject
        fields = '__all__'
        read_only_fields = ('user', 'local_path')

    def get_fields(self):
        fields = super().get_fields()
        request = self.context.get('request')
        if request and not request.user.is_superuser:
            fields['manifest_config'].read_only = True
        return fields

class RepoAnalysisSerializer(serializers.ModelSerializer):
    class Meta:
        model = RepoAnalysis
        fields = '__all__'
        read_only_fields = ('id', 'status', 'result', 'error_message', 'created_at', 'updated_at')
