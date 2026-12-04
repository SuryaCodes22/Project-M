import secrets
import uuid
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.models import AbstractUser
from django.core.mail import send_mail
from django.db import models
from django.utils import timezone


class UserProfile(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, db_index=True)
    username = models.CharField(max_length=100, unique=True)  # internal handle, made from the email
    display_name = models.CharField(max_length=100, blank=True)  # the name shown in the app
    bio = models.TextField(blank=True)
    # settings page choices (see PREFERENCE_DEFAULTS in serializers): editor, default level, known tools
    preferences = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['username']

    class Meta:
        db_table = 'user_profiles'

    def __str__(self):
        return self.email

    @classmethod
    def unique_username_from_email(cls, email: str) -> str:
        """'jane.doe@x.com' → 'jane.doe', or 'jane.doe2' etc. if taken."""
        base = (email.split('@')[0] or 'user')[:90]
        candidate, n = base, 1
        while cls.objects.filter(username__iexact=candidate).exists():
            n += 1
            candidate = f"{base}{n}"
        return candidate


class OneTimeCode(models.Model):
    """
    6-digit codes for sign-up and password reset.

    The code is stored hashed. It is "sent" with Django's email system; in
    development the email backend is the console, so the code shows up in the
    terminal running the Django server.
    """

    PURPOSE_SIGNUP = 'SIGNUP'
    PURPOSE_RESET = 'RESET'
    PURPOSE_CHOICES = [(PURPOSE_SIGNUP, 'Sign up'), (PURPOSE_RESET, 'Password reset')]

    LIFETIME = timedelta(minutes=10)
    MAX_ATTEMPTS = 5

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(db_index=True)
    purpose = models.CharField(max_length=10, choices=PURPOSE_CHOICES)
    code_hash = models.CharField(max_length=128)
    attempts = models.PositiveSmallIntegerField(default=0)
    used = models.BooleanField(default=False)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'one_time_codes'
        ordering = ['-created_at']

    @classmethod
    def issue(cls, email: str, purpose: str) -> None:
        """Create a new code (invalidating older ones) and send it."""
        email = email.strip().lower()
        cls.objects.filter(email=email, purpose=purpose, used=False).update(used=True)
        code = f"{secrets.randbelow(1_000_000):06d}"
        cls.objects.create(
            email=email,
            purpose=purpose,
            code_hash=make_password(code),
            expires_at=timezone.now() + cls.LIFETIME,
        )
        action = 'finish signing up' if purpose == cls.PURPOSE_SIGNUP else 'reset your password'
        send_mail(
            subject=f"Your Project-M code: {code}",
            message=f"Your code is {code}. Use it to {action}. It expires in 10 minutes.",
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[email],
        )

    @classmethod
    def verify_code(cls, email: str, purpose: str, code: str, consume: bool) -> bool:
        """True if the code is right. Wrong guesses count; after 5 the code stops working."""
        record = (
            cls.objects.filter(
                email=email.strip().lower(),
                purpose=purpose,
                used=False,
                expires_at__gt=timezone.now(),
            )
            .order_by('-created_at')
            .first()
        )
        if record is None or record.attempts >= cls.MAX_ATTEMPTS:
            return False
        if not check_password(str(code).strip(), record.code_hash):
            record.attempts += 1
            record.save(update_fields=['attempts'])
            return False
        if consume:
            record.used = True
            record.save(update_fields=['used'])
        return True
