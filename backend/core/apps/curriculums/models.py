import uuid
from django.db import models
from apps.projects.models import UserProject, VerifiedProject
from apps.users.models import UserProfile

class Curriculum(models.Model):
    DIFFICULTY_CHOICES = [
        ('BEGINNER', 'Beginner'),
        ('INTERMEDIATE', 'Intermediate'),
        ('ADVANCED', 'Advanced'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_project = models.ForeignKey(UserProject, on_delete=models.CASCADE, related_name='curriculums', null=True, blank=True)
    verified_project = models.ForeignKey(VerifiedProject, on_delete=models.CASCADE, related_name='curriculums', null=True, blank=True)
    title = models.CharField(max_length=255)
    description = models.TextField()
    learning_target = models.CharField(max_length=100)
    difficulty = models.CharField(max_length=50, choices=DIFFICULTY_CHOICES)
    is_public = models.BooleanField(default=False)
    created_by_ai = models.BooleanField(default=True)

    class Meta:
        db_table = 'curriculums'

    def __str__(self):
        return self.title


class CurriculumNode(models.Model):
    NODE_TYPE_CHOICES = [
        ('SETUP', 'Setup'),
        ('CODING', 'Coding'),
        ('RESOURCES', 'Resources'),
        ('FAULT_INJECTION', 'Fault Injection'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    curriculum = models.ForeignKey(Curriculum, on_delete=models.CASCADE, related_name='nodes')
    order_index = models.PositiveIntegerField()
    title = models.CharField(max_length=255)
    node_type = models.CharField(max_length=50, choices=NODE_TYPE_CHOICES)
    content_payload = models.JSONField(default=dict)

    class Meta:
        db_table = 'curriculum_nodes'
        ordering = ['order_index']
        unique_together = ['curriculum', 'order_index']

    def __str__(self):
        return f"{self.curriculum.title} - {self.order_index}: {self.title}"


class UserJourney(models.Model):
    STATUS_CHOICES = [
        ('ACTIVE', 'Active'),
        ('COMPLETED', 'Completed'),
        ('ARCHIVED', 'Archived'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(UserProfile, on_delete=models.CASCADE, related_name='journeys')
    curriculum = models.ForeignKey(Curriculum, on_delete=models.CASCADE, related_name='active_journeys')
    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='ACTIVE')
    current_node_index = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'user_journeys'
        unique_together = ['user', 'curriculum']

    def __str__(self):
        return f"{self.user.username} - {self.curriculum.title}"

    @classmethod
    def start(cls, user, curriculum):
        """Start a journey, or return the one the user already has for this curriculum."""
        return cls.objects.get_or_create(user=user, curriculum=curriculum)

    def set_progress(self, node_index: int):
        """
        Move to step `node_index` (1-based). Going past the last step completes the journey.
        The index is kept between 1 and (number of steps + 1).
        """
        total = self.curriculum.nodes.count()
        self.current_node_index = max(1, min(int(node_index), total + 1))
        if total and self.current_node_index > total:
            self.status = 'COMPLETED'
        elif self.status == 'COMPLETED':
            self.status = 'ACTIVE'
        self.save(update_fields=['current_node_index', 'status', 'updated_at'])
