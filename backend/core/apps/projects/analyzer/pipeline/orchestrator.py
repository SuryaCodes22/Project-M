"""
app/pipeline/orchestrator.py
─────────────────────────────
Pipeline orchestrator — runs Stage A → B → C in sequence and returns
the final CapabilityProfile.

This module is the single entry point for the full analysis pipeline.
It is called by:
  1. The Celery task worker (async jobs, Phase 4+)
  2. The synchronous FastAPI endpoint (Phase 1-3, for simplicity)

Hard-rejects from Stage A short-circuit immediately — no further API calls made.
Secrets exposure detected in Stage B also triggers an immediate hard reject.
"""

from __future__ import annotations

import structlog

from apps.projects.analyzer.core.config import settings
from apps.projects.analyzer.core.exceptions import GateRejectError
from apps.projects.analyzer.github.client import GitHubClient
from apps.projects.analyzer.pipeline.stage_a import run_stage_a
from apps.projects.analyzer.pipeline.stage_b import run_stage_b
from apps.projects.analyzer.pipeline.stage_c import run_stage_c
from apps.projects.analyzer.profile.builder import build_capability_profile
from apps.projects.analyzer.schemas.request import LearnerContext
from apps.projects.analyzer.schemas.response import CapabilityProfile, GateStatus

log = structlog.get_logger()


async def run_full_pipeline(
    owner: str,
    repo: str,
    learner_context: LearnerContext | None = None,
) -> CapabilityProfile:
    """
    Execute the full 3-stage analysis pipeline for a repository.

    Pipeline flow:
      Stage A (fast gate) → hard-reject or continue
      Stage B (structural scan) → score check or secrets-reject
      Stage C (deep content) → only if Stage B score ≥ threshold
      Profile builder → final CapabilityProfile

    Args:
        owner:           Validated GitHub owner name
        repo:            Validated GitHub repo name
        learner_context: Optional learner preferences (used in Stage C + scoring)

    Returns:
        CapabilityProfile (complete output, ready for caching and API response)

    Raises:
        GateRejectError: if the repo fails a hard gate (Stage A or secrets check)
        GitHubAPIError:  on unrecoverable GitHub API failures
    """
    log.info("pipeline_start", owner=owner, repo=repo)

    client = GitHubClient()
    try:
        # ── Stage A ──────────────────────────────────────────────────────────
        stage_a = await run_stage_a(owner, repo, client)

        if stage_a.gate_status == GateStatus.REJECT:
            log.info(
                "pipeline_rejected_stage_a",
                owner=owner,
                repo=repo,
                reason=stage_a.reject_reason,
            )
            raise GateRejectError(
                stage_a.reject_reason or "Repository failed gate check."
            )

        # ── Stage B ──────────────────────────────────────────────────────────
        stage_b = await run_stage_b(owner, repo, stage_a, client)

        # Hard reject: secrets exposure is never safe to continue past
        if stage_b.secrets_exposed:
            reason = (
                "Repository appears to have committed secrets (.env or credential files). "
                "Flagged for human review — not recommended as a learning resource."
            )
            log.warning("pipeline_rejected_secrets", owner=owner, repo=repo)
            raise GateRejectError(reason)

        # Compute Stage B normalized score
        stage_b_raw = sum(stage_b.check_scores.values())
        stage_b_max = sum(stage_b.weight_profile.values())
        stage_b_score = int((stage_b_raw / stage_b_max) * 100) if stage_b_max else 0

        # ── Stage C ──────────────────────────────────────────────────────────
        # Only run if Stage B clears the minimum threshold
        if stage_b_score >= settings.stage_b_pass_threshold:
            stage_c = await run_stage_c(
                owner=owner,
                repo=repo,
                stage_b=stage_b,
                dep_tags=[],  # dep_tags fetched in profile builder
                topics=stage_a.topics,
                primary_language=stage_a.primary_language,
                client=client,
            )
        else:
            log.info(
                "pipeline_stage_c_skipped",
                owner=owner,
                repo=repo,
                stage_b_score=stage_b_score,
                threshold=settings.stage_b_pass_threshold,
            )
            # Create a minimal Stage C result to complete the profile
            from apps.projects.analyzer.pipeline.stage_c import StageCResult

            stage_c = StageCResult(
                readme_score=0,
                readme_found_sections=[],
                readme_heading_count=0,
                readme_char_length=0,
                readme_raw_content="",
                modularity_score=0,
                conventional_dirs_found=[],
                top_level_dir_count=0,
                comment_score=0,
                comment_ratio=0.0,
                good_first_issue_score=0,
                good_first_issues=0,
                docs_bonus=0,
                concept_tags=[],
                rationale="Repository did not clear Stage B threshold.",
                llm_used=False,
            )

        # ── Build profile ─────────────────────────────────────────────────────
        profile = await build_capability_profile(
            owner=owner,
            repo_name=repo,
            stage_a=stage_a,
            stage_b=stage_b,
            stage_c=stage_c,
            learner_context=learner_context,
            client=client,
        )

        log.info(
            "pipeline_complete",
            owner=owner,
            repo=repo,
            tier=profile.overall_tier.value,
            engineering=profile.scores.engineering_discipline,
        )
        return profile

    finally:
        await client.close()
