from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

User = get_user_model()


from apps.curriculums.roles import DEFAULT_ROLE, ROLE_NAMES

# Every setting a learner can change, with its default. Unknown keys are refused.
PREFERENCE_DEFAULTS = {
    'default_level': 'INTERMEDIATE',   # preselected when building a curriculum
    'known_tools': [],                 # prefilled "tools I already know"
    'editor_font_size': 14,
    'editor_word_wrap': False,
    'editor_minimap': False,
    'target_role': DEFAULT_ROLE,      # the Analytics radar's target, from the role catalog
}
LEVELS = ('BEGINNER', 'INTERMEDIATE', 'ADVANCED')


def _clean_preferences(value, current):
    if not isinstance(value, dict):
        raise serializers.ValidationError('Preferences must be an object.')
    unknown = sorted(set(value) - set(PREFERENCE_DEFAULTS))
    if unknown:
        raise serializers.ValidationError(f"Unknown setting: {', '.join(unknown)}")
    merged = {**PREFERENCE_DEFAULTS, **(current or {})}
    for key, v in value.items():
        if key == 'default_level':
            if v not in LEVELS:
                raise serializers.ValidationError('Level must be BEGINNER, INTERMEDIATE or ADVANCED.')
        elif key == 'known_tools':
            if not isinstance(v, list) or len(v) > 20 or not all(isinstance(t, str) and 0 < len(t.strip()) <= 60 for t in v):
                raise serializers.ValidationError('Known tools must be a list of up to 20 short names.')
            v = list(dict.fromkeys(t.strip() for t in v))
        elif key == 'target_role':
            if v not in ROLE_NAMES:
                raise serializers.ValidationError('Pick a role from the list.')
        elif key == 'editor_font_size':
            if not isinstance(v, int) or isinstance(v, bool) or not 11 <= v <= 22:
                raise serializers.ValidationError('Editor font size must be between 11 and 22.')
        elif not isinstance(v, bool):
            raise serializers.ValidationError(f'{key} must be true or false.')
        merged[key] = v
    return merged


class UserProfileSerializer(serializers.ModelSerializer):
    projects_built = serializers.SerializerMethodField()
    preferences = serializers.JSONField(required=False)

    class Meta:
        model = User
        fields = ['id', 'email', 'username', 'display_name', 'bio', 'preferences', 'created_at', 'projects_built']
        read_only_fields = ['id', 'email', 'username', 'created_at']
        extra_kwargs = {'display_name': {'allow_blank': False}}

    def validate_display_name(self, value):
        return _clean_display_name(value)

    def validate_preferences(self, value):
        # a PATCH changes only the settings it names
        return _clean_preferences(value, self.instance.preferences if self.instance else {})

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data['preferences'] = {**PREFERENCE_DEFAULTS, **(instance.preferences or {})}
        return data

    def get_projects_built(self, obj):
        return obj.journeys.filter(status='COMPLETED').count()


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        user = self.context['request'].user
        if not user.check_password(attrs['current_password']):
            raise serializers.ValidationError({'current_password': ['Your current password is not right.']})
        try:
            _check_password_strength(attrs['new_password'], user.email)
        except serializers.ValidationError as exc:
            raise serializers.ValidationError({'new_password': exc.detail.get('password', exc.detail)}) from None
        return attrs


def _clean_display_name(value: str) -> str:
    value = ' '.join((value or '').split())  # trim and collapse spaces
    if not value:
        raise serializers.ValidationError('Please enter your name.')
    if len(value) > 100:
        raise serializers.ValidationError('Name must be 100 characters or fewer.')
    return value


def _check_password_strength(password: str, email: str) -> None:
    try:
        validate_password(password, user=User(email=email, username=email.split('@')[0]))
    except DjangoValidationError as exc:
        raise serializers.ValidationError({'password': list(exc.messages)})


class EmailSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.strip().lower()


class SignupStartSerializer(EmailSerializer):
    display_name = serializers.CharField(max_length=200)
    password = serializers.CharField(write_only=True)

    def validate_display_name(self, value):
        return _clean_display_name(value)

    def validate(self, attrs):
        if User.objects.filter(email__iexact=attrs['email']).exists():
            raise serializers.ValidationError({'email': 'An account with this email already exists. Please sign in.'})
        _check_password_strength(attrs['password'], attrs['email'])
        return attrs


class SignupVerifySerializer(SignupStartSerializer):
    code = serializers.CharField(max_length=6, min_length=6)


class CodeSerializer(EmailSerializer):
    code = serializers.CharField(max_length=6, min_length=6)


class PasswordResetSerializer(CodeSerializer):
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        _check_password_strength(attrs['password'], attrs['email'])
        return attrs
