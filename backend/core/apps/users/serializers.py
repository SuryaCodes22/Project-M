from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

User = get_user_model()


class UserProfileSerializer(serializers.ModelSerializer):
    projects_built = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'email', 'username', 'display_name', 'bio', 'created_at', 'projects_built']
        read_only_fields = ['id', 'email', 'username', 'created_at']
        extra_kwargs = {'display_name': {'allow_blank': False}}

    def validate_display_name(self, value):
        return _clean_display_name(value)

    def get_projects_built(self, obj):
        return obj.journeys.filter(status='COMPLETED').count()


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
