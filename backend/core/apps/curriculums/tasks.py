from datetime import timedelta

from celery import shared_task


@shared_task
def build_curriculum_task(build_id):
    """Run (or resume) a curriculum build. If the AI models are busy, try again when their limit resets."""
    from .builder.pipeline import run_build

    retry_at = run_build(build_id)
    if retry_at is not None:
        build_curriculum_task.apply_async((str(build_id),), eta=retry_at + timedelta(seconds=30))
