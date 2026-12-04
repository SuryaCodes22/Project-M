import uuid
from django.db import models
from apps.projects.models import UserProject, VerifiedProject
from apps.users.models import UserProfile
from django.db.models.signals import pre_delete
from django.dispatch import receiver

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
    # Built curricula: project brief, how to run it, builder version, models used
    meta = models.JSONField(default=dict, blank=True)
    # repo + commit + level + builder version: lets another learner reuse a finished curriculum
    cache_key = models.CharField(max_length=255, blank=True, db_index=True)

    class Meta:
        db_table = 'curriculums'

    def __str__(self):
        return self.title


class CurriculumNode(models.Model):
    NODE_TYPE_CHOICES = [
        ('SETUP', 'Setup'),
        ('TOUR', 'Tour'),
        ('LESSON', 'Lesson'),
        ('BUILD', 'Build'),
        ('BREAK', 'Break & fix'),
        ('REVIEW', 'Review'),
        ('WRAPUP', 'Wrap-up'),
        # older demo content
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
    # Steps are grouped into modules (0 = intro steps like Setup and Tour)
    module_index = models.PositiveIntegerField(default=0)
    module_title = models.CharField(max_length=255, blank=True)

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
    # The learner's own downloaded copy (Build / Break steps change files in it)
    user_project = models.ForeignKey(UserProject, on_delete=models.SET_NULL, null=True, blank=True, related_name='journeys')
    # Per step: ticked checklist items, quiz answers, hints opened, workspace status
    node_state = models.JSONField(default=dict, blank=True)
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
        project = curriculum.user_project if curriculum.user_project_id and curriculum.user_project.user_id == user.id else None
        return cls.objects.get_or_create(user=user, curriculum=curriculum, defaults={'user_project': project})

    def set_progress(self, node_index: int):
        """
        Move to step `node_index` (1-based). Going past the last step completes the journey.
        The index is kept between 1 and (number of steps + 1).
        """
        total = self.curriculum.nodes.count()
        before = self.current_node_index
        self.current_node_index = max(1, min(int(node_index), total + 1))
        if total and self.current_node_index > total:
            self.status = 'COMPLETED'
        elif self.status == 'COMPLETED':
            self.status = 'ACTIVE'
        self.save(update_fields=['current_node_index', 'status', 'updated_at'])
        # the steps passed are finished: log them for the activity calendar
        for node in self.curriculum.nodes.filter(order_index__gte=before, order_index__lt=self.current_node_index):
            LearningActivity.record(self, node, 'STEP_DONE')

    def save_node_state(self, node_id: str, changes: dict) -> dict:
        """Merge `changes` into one step's saved state (checklist ticks, quiz answers, ...)."""
        state = dict(self.node_state or {})
        current = dict(state.get(str(node_id)) or {})
        current.update(changes)
        state[str(node_id)] = current
        self.node_state = state
        self.save(update_fields=['node_state', 'updated_at'])
        return current

    def ask_assistant(self, node, text: str):
        """
        The learner asks the assistant about a step. Saves the question, gets the answer from
        the AI (with the step, the module and the learner's own code as context) and saves it.
        Returns (question, answer); answer is None and the error is raised as AssistantUnavailable
        when the AI can't answer right now.
        """
        from .assistant import reply  # the AI side lives in its own module
        from .assistant import AssistantUnavailable
        question = AssistantMessage.objects.create(journey=self, node=node, role='user', content=text)
        try:
            content, model = reply(self, node, question)
        except AssistantUnavailable:
            question.delete()  # nothing was answered: the learner can simply ask again
            raise
        answer = AssistantMessage.objects.create(journey=self, node=node, role='assistant',
                                                 content=content, model=model)
        return question, answer

    def assistant_history(self, node, limit: int = 50):
        recent = self.assistant_messages.filter(node=node).order_by('-created_at')[:limit]
        return list(reversed(recent))


class AssistantMessage(models.Model):
    """One message of the chat between a learner and the assistant, kept per step."""
    ROLE_CHOICES = [('user', 'User'), ('assistant', 'Assistant')]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    journey = models.ForeignKey(UserJourney, on_delete=models.CASCADE, related_name='assistant_messages')
    node = models.ForeignKey(CurriculumNode, on_delete=models.CASCADE, related_name='assistant_messages')
    role = models.CharField(max_length=10, choices=ROLE_CHOICES)
    content = models.TextField()
    model = models.CharField(max_length=200, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'assistant_messages'
        ordering = ['created_at']
        indexes = [models.Index(fields=['journey', 'node', 'created_at'])]


class RepoFileNote(models.Model):
    """The AI's notes for one file, cached by content so a repo is only read once."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    path = models.CharField(max_length=512)
    sha256 = models.CharField(max_length=64)
    builder_version = models.CharField(max_length=20)
    notes = models.JSONField(default=dict)
    model = models.CharField(max_length=120, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'repo_file_notes'
        unique_together = ['path', 'sha256', 'builder_version']


class CurriculumBuild(models.Model):
    """One run of the curriculum builder for a saved project. Saves progress so it can resume."""

    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('RUNNING', 'Running'),
        ('WAITING', 'Waiting for AI limits'),
        ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'),
    ]
    LEVEL_CHOICES = Curriculum.DIFFICULTY_CHOICES

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_project = models.ForeignKey(UserProject, on_delete=models.CASCADE, related_name='curriculum_builds')
    requested_by = models.ForeignKey(UserProfile, on_delete=models.CASCADE, related_name='curriculum_builds')
    level = models.CharField(max_length=20, choices=LEVEL_CHOICES, default='INTERMEDIATE')
    known_tools = models.JSONField(default=list, blank=True)
    goal = models.CharField(max_length=200, blank=True)

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    stage = models.CharField(max_length=40, blank=True)
    progress = models.PositiveSmallIntegerField(default=0)
    message = models.CharField(max_length=255, blank=True)
    error = models.TextField(blank=True)
    retry_at = models.DateTimeField(null=True, blank=True)
    # Finished stages (plan, written steps, ...) so a paused or failed build resumes where it stopped
    state = models.JSONField(default=dict, blank=True)
    calls = models.JSONField(default=list, blank=True)

    curriculum = models.ForeignKey(Curriculum, on_delete=models.SET_NULL, null=True, blank=True, related_name='builds')
    journey = models.ForeignKey(UserJourney, on_delete=models.SET_NULL, null=True, blank=True, related_name='builds')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'curriculum_builds'
        ordering = ['-created_at']

    @property
    def is_active(self) -> bool:
        return self.status in ('PENDING', 'RUNNING', 'WAITING')

    def set_stage(self, stage: str, progress: int, message: str) -> None:
        self.status = 'RUNNING'
        self.stage = stage
        self.progress = max(0, min(100, progress))
        self.message = message[:255]
        self.retry_at = None
        self.save(update_fields=['status', 'stage', 'progress', 'message', 'retry_at', 'updated_at'])

    def save_state(self, key: str, value) -> None:
        state = dict(self.state or {})
        state[key] = value
        self.state = state
        self.save(update_fields=['state', 'updated_at'])

    def add_calls(self, records: list[dict]) -> None:
        if records:
            self.calls = list(self.calls or []) + records
            self.save(update_fields=['calls', 'updated_at'])

    def wait_until(self, when, message: str) -> None:
        self.status = 'WAITING'
        self.retry_at = when
        self.message = message[:255]
        self.save(update_fields=['status', 'retry_at', 'message', 'updated_at'])

    def fail(self, error: str) -> None:
        self.status = 'FAILED'
        self.error = error
        self.message = 'Something went wrong while building your curriculum.'
        self.save(update_fields=['status', 'error', 'message', 'updated_at'])

    def complete(self, curriculum, journey) -> None:
        self.status = 'COMPLETED'
        self.stage = 'done'
        self.progress = 100
        self.message = 'Your curriculum is ready.'
        self.error = ''
        self.curriculum = curriculum
        self.journey = journey
        self.save(update_fields=['status', 'stage', 'progress', 'message', 'error',
                                 'curriculum', 'journey', 'updated_at'])


class LearningActivity(models.Model):
    """
    A dated learning action, for the activity calendar and the streak. Skills and XP come from
    the steps a learner finished (see skills.py); this log only says *when* things happened.
    """
    KIND_CHOICES = [
        ('STEP_DONE', 'Finished a step'),
        ('BUILD_STARTED', 'Started a build task'),
        ('BUG_FIXED', 'Fixed a bug'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(UserProfile, on_delete=models.CASCADE, related_name='activities')
    journey = models.ForeignKey(UserJourney, on_delete=models.SET_NULL, null=True, blank=True, related_name='activities')
    node = models.ForeignKey(CurriculumNode, on_delete=models.SET_NULL, null=True, blank=True, related_name='activities')
    kind = models.CharField(max_length=20, choices=KIND_CHOICES)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'learning_activities'
        ordering = ['-created_at']
        constraints = [
            # finishing the same step twice counts once
            models.UniqueConstraint(fields=['user', 'node', 'kind'], condition=models.Q(kind='STEP_DONE'),
                                    name='one_step_done_per_node'),
        ]

    @classmethod
    def record(cls, journey, node, kind: str):
        if kind == 'STEP_DONE':
            return cls.objects.get_or_create(user=journey.user, node=node, kind=kind, defaults={'journey': journey})[0]
        return cls.objects.create(user=journey.user, journey=journey, node=node, kind=kind)


@receiver(pre_delete, sender=UserJourney)
def restore_workspace_on_delete(sender, instance, **kwargs):
    """Removing a journey puts the learner's project copy back the way it was."""
    from . import workspace  # models -> assistant -> workspace: import here
    workspace.restore_all(instance)
