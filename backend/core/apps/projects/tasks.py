import asyncio
import os
import shutil
import urllib.request
import zipfile
from pathlib import Path
from tempfile import NamedTemporaryFile

import structlog
from celery import shared_task
from pydantic import ValidationError

from apps.projects.analyzer.core.exceptions import (
    GitHubAPIError,
    InvalidRepoURLError,
    RateLimitError,
)
from apps.projects.analyzer.core.rules import get_rules
from apps.projects.analyzer.core.url_parser import parse_github_url
from apps.projects.analyzer.github.client import GitHubClient
from apps.projects.analyzer.pipeline.metadata import fetch_metadata
from apps.projects.analyzer.pipeline.orchestrator import run_analysis
from apps.projects.analyzer.schemas.request import LearnerContext

from .models import RepoAnalysis, UserProject

log = structlog.get_logger()


async def _fetch_metadata(owner, repo):
    async with GitHubClient() as gh:
        return await fetch_metadata(owner, repo, gh)


@shared_task
def analyze_github_repo(analysis_id, repo_url, learner_context=None):
    """
    Run the repo analyzer for one RepoAnalysis record.

    1. Look up the repo's latest commit.
    2. If this exact commit was already analyzed with the same rules, reuse that result.
    3. Otherwise run the full analyzer and save the result.
    """
    try:
        analysis = RepoAnalysis.objects.get(id=analysis_id)
    except RepoAnalysis.DoesNotExist:
        log.error("analysis_record_missing", analysis_id=analysis_id)
        return

    analysis.mark_processing()

    try:
        owner, repo = parse_github_url(repo_url)

        learner = None
        if learner_context:
            try:
                learner = LearnerContext.model_validate(learner_context)
            except ValidationError:
                log.warning("learner_context_invalid", analysis_id=analysis_id)

        meta = asyncio.run(_fetch_metadata(owner, repo))

        # Reuse a saved result for the same commit (learner-specific requests always run fresh)
        if meta is not None and meta.commit_sha and learner is None:
            previous = RepoAnalysis.find_reusable(
                meta.full_name, meta.commit_sha, get_rules().version, exclude_id=analysis.id
            )
            if previous is not None:
                log.info("analysis_reused", repo=meta.full_name, from_id=str(previous.id))
                analysis.complete(previous.result)
                return

        result = asyncio.run(run_analysis(owner, repo, learner, metadata=meta))
        analysis.complete(result.model_dump(mode="json"))

    except (InvalidRepoURLError, RateLimitError) as exc:
        analysis.fail(str(exc))
    except GitHubAPIError as exc:
        log.error("analysis_github_error", analysis_id=analysis_id, error=str(exc))
        analysis.fail("GitHub returned an error while reading this repository. Please try again in a moment.")
    except Exception:
        log.exception("analysis_unexpected_error", analysis_id=analysis_id)
        analysis.fail("Something went wrong while analyzing this repository. Please try again.")


@shared_task
def fetch_github_repository_task(user_project_id, github_url, ref=None):
    """Download the repository (the analyzed commit when known) into the user's local workspace."""
    try:
        user_project = UserProject.objects.get(id=user_project_id)
        owner, repo = parse_github_url(github_url)

        # Determine secure path
        target_dir = (Path.home() / '.project-m' / 'repositories' / str(user_project_id)).resolve()
        if target_dir.exists():
            shutil.rmtree(target_dir)
        target_dir.mkdir(parents=True, exist_ok=True)

        # Download ZIP
        api_url = f"https://api.github.com/repos/{owner}/{repo}/zipball/{ref or 'HEAD'}"
        req = urllib.request.Request(api_url, headers={'User-Agent': 'Project-M'})

        with NamedTemporaryFile(delete=False, suffix='.zip') as tmp:
            with urllib.request.urlopen(req) as response:
                shutil.copyfileobj(response, tmp)
            tmp_path = tmp.name

        # Extract and strip top-level folder
        with zipfile.ZipFile(tmp_path, 'r') as z:
            members = z.namelist()
            if members:
                top_level = members[0].split('/')[0] + '/'
                for member in members:
                    if member == top_level:
                        continue

                    # Remove top_level from path
                    relative_path = member[len(top_level):]
                    if not relative_path:
                        continue

                    target_path = (target_dir / relative_path).resolve()
                    # Never write outside the project folder (e.g. "../../x" entries in a crafted zip)
                    if not target_path.is_relative_to(target_dir):
                        log.warning("zip_entry_skipped", entry=member)
                        continue
                    if member.endswith('/'):
                        target_path.mkdir(parents=True, exist_ok=True)
                    else:
                        target_path.parent.mkdir(parents=True, exist_ok=True)
                        with z.open(member) as source, open(target_path, 'wb') as target:
                            shutil.copyfileobj(source, target)

        # Clean up zip
        os.unlink(tmp_path)

        # Update DB
        user_project.local_path = str(target_dir)
        user_project.save(update_fields=['local_path'])

    except Exception as e:
        log.error("repository_fetch_failed", github_url=github_url, error=str(e))
