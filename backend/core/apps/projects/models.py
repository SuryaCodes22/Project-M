import uuid
from django.db import models
from django.db.models import Q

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
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('PROCESSING', 'Processing'),
        ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'),
    ]
    VERDICT_CHOICES = [
        ('ACCEPTED', 'Accepted'),
        ('REJECTED', 'Rejected'),
    ]
    VISIBILITY_CHOICES = [
        ('PUBLIC', 'Public'),
        ('PRIVATE_ONLY', 'Private only'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requested_by = models.ForeignKey(
        UserProfile, on_delete=models.SET_NULL, null=True, blank=True, related_name='repo_analyses'
    )
    repo_url = models.URLField()
    # Canonical "owner/name" as GitHub reports it (filled in when the analysis completes)
    repo_full_name = models.CharField(max_length=255, blank=True, db_index=True)
    commit_sha = models.CharField(max_length=64, blank=True)
    analyzer_version = models.CharField(max_length=20, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    verdict = models.CharField(max_length=20, choices=VERDICT_CHOICES, blank=True)
    visibility = models.CharField(max_length=20, choices=VISIBILITY_CHOICES, blank=True)
    result = models.JSONField(blank=True, null=True)
    error_message = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'repo_analyses'
        ordering = ['-created_at']
        indexes = [models.Index(fields=['repo_full_name', 'commit_sha', 'analyzer_version'])]

    def __str__(self):
        return f"{self.repo_url} - {self.status}"

    # ── State changes ────────────────────────────────────────────────────────

    def mark_processing(self):
        self.status = 'PROCESSING'
        self.save(update_fields=['status', 'updated_at'])

    def complete(self, result: dict):
        """Store a finished analyzer result (AnalysisResult as a dict)."""
        self.result = result
        self.status = 'COMPLETED'
        self.verdict = result.get('verdict') or ''
        self.visibility = result.get('visibility') or ''
        self.repo_full_name = result.get('repo') or ''
        self.commit_sha = result.get('commit_sha') or ''
        self.analyzer_version = result.get('analyzer_version') or ''
        self.error_message = None
        self.save()

    def fail(self, message: str):
        self.status = 'FAILED'
        self.error_message = message
        self.save(update_fields=['status', 'error_message', 'updated_at'])

    @property
    def is_accepted(self) -> bool:
        return self.status == 'COMPLETED' and self.verdict == 'ACCEPTED'

    # ── Lookups ──────────────────────────────────────────────────────────────

    @classmethod
    def find_reusable(cls, repo_full_name: str, commit_sha: str, analyzer_version: str, exclude_id=None):
        """A finished result for the same repo, commit and analyzer version (so we can skip re-analyzing)."""
        qs = cls.objects.filter(
            status='COMPLETED',
            repo_full_name__iexact=repo_full_name,
            commit_sha=commit_sha,
            analyzer_version=analyzer_version,
        )
        if exclude_id:
            qs = qs.exclude(id=exclude_id)
        return qs.order_by('-updated_at').first()

    @classmethod
    def latest_completed_for(cls, repo_url: str, repo_slug: str):
        """The most recent finished analysis of a repo, matched by URL or by "owner/name"."""
        return (
            cls.objects.filter(status='COMPLETED')
            .exclude(verdict='')  # results from the old analyzer have no verdict
            .filter(Q(repo_url__iexact=repo_url) | Q(repo_full_name__iexact=repo_slug))
            .order_by('-updated_at')
            .first()
        )
