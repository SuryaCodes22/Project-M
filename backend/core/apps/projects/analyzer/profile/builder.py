"""
app/profile/builder.py
───────────────────────
Assembles all pipeline stage outputs into the final CapabilityProfile object.

This is the last step of the pipeline before caching/returning the result.
It calls the scoring engine, combines all tags, and builds the profile.
"""

from __future__ import annotations

import base64
from datetime import datetime, timezone

import structlog

from apps.projects.analyzer.github.client import GitHubClient
from apps.projects.analyzer.pipeline.stage_a import StageAResult
from apps.projects.analyzer.pipeline.stage_b import StageBResult
from apps.projects.analyzer.pipeline.stage_c import StageCResult
from apps.projects.analyzer.schemas.request import LearnerContext
from apps.projects.analyzer.schemas.response import (
    CapabilityProfile,
    ComplexityInfo,
    FlagInfo,
)
from apps.projects.analyzer.scoring.engine import (
    build_score_breakdown,
    compute_effort_authenticity_score,
    compute_engineering_score,
    compute_learner_fit_score,
    compute_overall_tier,
    compute_teachability_score,
)
from apps.projects.analyzer.scoring.learner_fit import extract_concept_tags_from_manifest

log = structlog.get_logger()


async def build_capability_profile(
    owner: str,
    repo_name: str,
    stage_a: StageAResult,
    stage_b: StageBResult,
    stage_c: StageCResult,
    learner_context: LearnerContext | None,
    client: GitHubClient,
) -> CapabilityProfile:
    """
    Assemble the final CapabilityProfile from all stage outputs.

    Steps:
      1. Fetch and parse the primary manifest file for concept tags
      2. Run all scoring dimensions
      3. Compute overall tier
      4. Assess license risk
      5. Return the fully assembled CapabilityProfile

    Args:
        owner, repo_name: Pre-validated identifiers
        stage_a, stage_b, stage_c: Stage results
        learner_context: Optional learner preferences (for fit scoring)
        client: Shared GitHubClient (used only if we need to fetch the manifest)
    """
    log.info("profile_builder_start", owner=owner, repo=repo_name)

    # ── 1. Fetch manifest for dep-based concept tags ──────────────────────────
    dep_tags = await _fetch_dep_tags(owner, repo_name, stage_b, client)

    # ── 2. Merge all concept tags (dep tags + LLM/Stage C tags) ──────────────
    all_tags = list(
        dict.fromkeys(dep_tags + stage_c.concept_tags)
    )  # deduplicate, preserve order

    # ── 3. Scoring ────────────────────────────────────────────────────────────
    engineering = compute_engineering_score(
        check_scores=stage_b.check_scores,
        weight_profile=stage_b.weight_profile,
        flags=stage_b.flags,
    )

    teachability = compute_teachability_score(
        readme_score=stage_c.readme_score,
        modularity_score=stage_c.modularity_score,
        comment_score=stage_c.comment_score,
        good_first_issue_score=stage_c.good_first_issue_score,
        docs_bonus=stage_c.docs_bonus,
    )

    authenticity = compute_effort_authenticity_score(stage_b.commit_data)

    learner_fit = 0
    if learner_context:
        learner_fit = compute_learner_fit_score(
            capability_tags=all_tags,
            learner_goals=learner_context.goals,
            learner_skill_level=learner_context.skill_level,
            project_complexity={
                "loc_estimate": stage_b.total_files * 80,
                "top_level_modules": stage_b.top_level_dir_count,
            },
        )

    scores = build_score_breakdown(engineering, teachability, authenticity, learner_fit)
    scores_dict = {
        "engineering_discipline": engineering,
        "teachability": teachability,
        "effort_authenticity": authenticity,
        "learner_fit": learner_fit,
    }
    overall_tier = compute_overall_tier(scores_dict)

    # ── 4. Flags ──────────────────────────────────────────────────────────────
    license_info = stage_a.raw_metadata.get("licenseInfo") or {}
    spdx = license_info.get("spdxId") or "NONE"
    license_risk = _assess_license_risk(spdx)

    # ── 5. Assemble profile ───────────────────────────────────────────────────
    profile = CapabilityProfile(
        repo=f"{owner}/{repo_name}",
        scanned_at=datetime.now(timezone.utc).isoformat(),
        gate_result=stage_a.gate_status,
        profile_type=stage_b.project_type,
        scores=scores,
        overall_tier=overall_tier,
        capability_tags=all_tags[:15],  # cap at 15 tags for readability
        complexity=ComplexityInfo(
            loc_estimate=stage_b.total_files * 80,
            top_level_modules=stage_b.top_level_dir_count,
            primary_language=stage_a.primary_language or "Unknown",
        ),
        flags=FlagInfo(
            secrets_exposed=stage_b.secrets_exposed,
            committed_build_artifacts="committed_build_artifacts" in stage_b.flags,
            license_spdx=spdx,
            license_risk=license_risk,
            last_push_days_ago=stage_a.days_since_push,
        ),
        rationale=stage_c.rationale,
    )

    log.info(
        "profile_builder_complete",
        owner=owner,
        repo=repo_name,
        overall_tier=overall_tier.value,
        engineering=engineering,
        teachability=teachability,
        authenticity=authenticity,
        learner_fit=learner_fit,
        tags=all_tags[:5],
    )
    return profile


def _assess_license_risk(spdx: str) -> str:
    """
    Categorize license risk for curriculum use.

    'high'   = no license (all rights reserved by default) — legal review flag
    'medium' = copyleft (GPL/AGPL) — may restrict derived teaching materials
    'none'   = permissive (MIT, Apache, BSD, ISC, etc.)
    """
    if not spdx or spdx in ("NONE", "NOASSERTION"):
        return "high"
    if spdx.startswith(("GPL", "AGPL", "EUPL", "SSPL")):
        return "medium"
    return "none"


async def _fetch_dep_tags(
    owner: str,
    repo: str,
    stage_b: StageBResult,
    client: GitHubClient,
) -> list[str]:
    """
    Fetch the first available manifest file from the repo and extract concept tags.
    Prioritized order: package.json → requirements.txt → Pipfile → pyproject.toml
    """
    PRIORITY_ORDER = [
        "package.json",
        "requirements.txt",
        "Pipfile",
        "pyproject.toml",
        "Cargo.toml",
    ]

    for manifest_name in PRIORITY_ORDER:
        if manifest_name not in stage_b.file_names:
            continue
        try:
            resp = await client.get(f"/repos/{owner}/{repo}/contents/{manifest_name}")
            if resp.status_code != 200:
                continue
            content = base64.b64decode(resp.json()["content"]).decode(
                "utf-8", errors="replace"
            )
            tags = extract_concept_tags_from_manifest(content, manifest_name)
            log.debug("dep_tags_extracted", manifest=manifest_name, tags=tags)
            return tags
        except Exception as e:
            log.warning("dep_tag_fetch_error", manifest=manifest_name, error=str(e))
            continue

    return []
