import uuid
from django.db import models

import shutil
from pathlib import Path
from django.db.models.signals import post_delete
from django.dispatch import receiver
from apps.users.models import UserProfile

class VerifiedProject(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    github_url = models.URLField(blank=True)
    manifest_config = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'verified_projects'

    def __str__(self):
        return self.title

class UserProject(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(UserProfile, on_delete=models.CASCADE, related_name='projects')
    verified_project = models.ForeignKey(VerifiedProject, on_delete=models.SET_NULL, null=True, blank=True, related_name='user_instances')
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    github_url = models.URLField(blank=True)
    local_path = models.CharField(max_length=512, blank=True, null=True)
    manifest_config = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'user_projects'

    def __str__(self):
        return f"{self.user.username} - {self.title}"

@receiver(post_delete, sender=UserProject)
def cleanup_user_project_folder(sender, instance, **kwargs):
    if instance.local_path:
        path = Path(instance.local_path)
        if path.exists() and path.is_dir():
            shutil.rmtree(path)

class RepoAnalysis(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    repo_url = models.URLField()
    status = models.CharField(
        max_length=20,
        choices=[
            ('PENDING', 'Pending'),
            ('PROCESSING', 'Processing'),
            ('COMPLETED', 'Completed'),
            ('FAILED', 'Failed')
        ],
        default='PENDING'
    )
    result = models.JSONField(blank=True, null=True)
    error_message = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'repo_analyses'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.repo_url} - {self.status}"
