from rest_framework import serializers

from apps.projects.analyzer.core.exceptions import InvalidRepoURLError
from apps.projects.analyzer.core.url_parser import parse_github_url
from .models import UserProject, VerifiedProject, RepoAnalysis


def normalize_github_url(value: str) -> tuple[str, str]:
    """Return (canonical URL, "owner/repo") or raise a friendly ValidationError."""
    try:
        owner, repo = parse_github_url(value)
    except InvalidRepoURLError as exc:
        raise serializers.ValidationError(f"This doesn't look like a GitHub repository link. {exc}")
    return f"https://github.com/{owner}/{repo}", f"{owner}/{repo}"


class VerifiedProjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = VerifiedProject
        fields = '__all__'

class UserProjectSerializer(serializers.ModelSerializer):
    # Plain text, so "owner/repo" works too; normalized to a full URL in validate().
    github_url = serializers.CharField(max_length=300, required=False, allow_blank=True)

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

    def validate(self, attrs):
        """A GitHub project can only be saved after the analyzer has ACCEPTED it."""
        github_url = attrs.get('github_url')
        changed = github_url and (self.instance is None or github_url != self.instance.github_url)
        if changed:
            try:
                url, slug = normalize_github_url(github_url)
            except serializers.ValidationError as exc:
                raise serializers.ValidationError({'github_url': exc.detail})
            attrs['github_url'] = url

            request = self.context.get('request')
            if request and request.user.is_authenticated:
                already_saved = UserProject.objects.filter(user=request.user, github_url__iexact=url)
                if self.instance is not None:
                    already_saved = already_saved.exclude(id=self.instance.id)
                if already_saved.exists():
                    raise serializers.ValidationError(
                        {'github_url': "You've already saved this project. Find it in My Projects."}
                    )

            analysis = RepoAnalysis.latest_completed_for(url, slug)
            if analysis is None:
                raise serializers.ValidationError(
                    {'github_url': 'Please analyze this repository before saving it.'}
                )
            if not analysis.is_accepted:
                reasons = (analysis.result or {}).get('reject_reasons') or []
                detail = ' '.join(reasons[:2])
                raise serializers.ValidationError(
                    {'github_url': f"This repository can't be saved because the analyzer rejected it. {detail}".strip()}
                )
            self._analysis = analysis
        return attrs

    def create(self, validated_data):
        analysis = getattr(self, '_analysis', None)
        if analysis is not None:
            # The analyzer result is the project's source of truth (not whatever the client sent).
            validated_data['manifest_config'] = analysis.result or {}
            if not validated_data.get('description'):
                validated_data['description'] = (analysis.result or {}).get('summary', '')[:500]
        return super().create(validated_data)

class RepoAnalysisSerializer(serializers.ModelSerializer):
    # Plain text, so "owner/repo" works too; normalized to a full URL in validate_repo_url.
    repo_url = serializers.CharField(max_length=300)

    class Meta:
        model = RepoAnalysis
        fields = '__all__'
        read_only_fields = (
            'id', 'requested_by', 'repo_full_name', 'commit_sha', 'analyzer_version',
            'status', 'verdict', 'visibility', 'result', 'error_message', 'created_at', 'updated_at',
        )

    def validate_repo_url(self, value):
        url, _slug = normalize_github_url(value)
        return url
