"""
app/pipeline/stage_a.py
────────────────────────
Stage A — Fast Gate.

Executes one GraphQL call and applies hard-reject + soft-flag rules.
On failure, returns immediately (never proceeds to Stage B/C).
On pass, returns all the raw metadata so downstream stages don't re-fetch it.

Design note: Stage A is intentionally cheap. Every repo submission runs it.
The expensive stages (B and C) only run on Stage A survivors.
"""

from __future__ import annotations

from datetime import datetime, timezone

import structlog

from apps.projects.analyzer.core.config import settings
from apps.projects.analyzer.core.exceptions import GitHubAPIError
from apps.projects.analyzer.github.client import GitHubClient
from apps.projects.analyzer.github.graphql_queries import STAGE_A_QUERY
from apps.projects.analyzer.schemas.response import GateStatus

log = structlog.get_logger()


class StageAResult:
    """Typed result object from Stage A. Passed directly into Stage B."""

    def __init__(
        self,
        gate_status: GateStatus,
        reject_reason: str | None = None,
        raw_metadata: dict | None = None,
        flags: list[str] | None = None,
        commit_count: int = 0,
        top_level_entries: list[dict] | None = None,
        disk_kb: int = 0,
        days_since_push: int = 0,
        default_branch: str = "main",
        primary_language: str | None = None,
        topics: list[str] | None = None,
    ):
        self.gate_status = gate_status
        self.reject_reason = reject_reason
        self.raw_metadata = raw_metadata or {}
        self.flags = flags or []
        self.commit_count = commit_count
        self.top_level_entries = top_level_entries or []
        self.disk_kb = disk_kb
        self.days_since_push = days_since_push
        self.default_branch = default_branch
        self.primary_language = primary_language
        self.topics = topics or []

    @property
    def passed(self) -> bool:
        return self.gate_status in (GateStatus.PASS, GateStatus.FLAG)


async def run_stage_a(owner: str, repo: str, client: GitHubClient) -> StageAResult:
    """
    Execute Stage A fast gate for a given repository.

    Steps:
    1. One GraphQL call fetches all needed metadata.
    2. Hard-reject conditions are checked in order of cheapness.
    3. Soft flags are collected for informational output.
    4. Returns StageAResult with raw_metadata for Stage B reuse.

    Args:
        owner:  GitHub owner/organization name (pre-validated)
        repo:   GitHub repository name (pre-validated)
        client: Shared GitHubClient instance

    Returns:
        StageAResult

    Raises:
        GitHubAPIError: if the repository doesn't exist (404) or API fails
    """
    log.info("stage_a_start", owner=owner, repo=repo)

    try:
        data = await client.graphql(STAGE_A_QUERY, {"owner": owner, "name": repo})
    except GitHubAPIError as e:
        if e.status_code == 404:
            return StageAResult(
                gate_status=GateStatus.REJECT,
                reject_reason="Repository not found or is not publicly accessible.",
            )
        raise

    repo_data: dict = data.get("repository") or {}

    if not repo_data:
        return StageAResult(
            gate_status=GateStatus.REJECT,
            reject_reason="GitHub returned no repository data. It may be private or deleted.",
        )

    # ── HARD REJECT conditions ────────────────────────────────────────────────
    # Each check returns immediately on failure — no need to evaluate further.

    if repo_data.get("isArchived"):
        return StageAResult(
            gate_status=GateStatus.REJECT,
            reject_reason="Repository is archived and no longer maintained.",
        )

    if repo_data.get("isPrivate") or repo_data.get("isDisabled"):
        return StageAResult(
            gate_status=GateStatus.REJECT,
            reject_reason="Repository is private or disabled. Only public repos are supported.",
        )

    default_branch_ref = repo_data.get("defaultBranchRef")
    if not default_branch_ref:
        return StageAResult(
            gate_status=GateStatus.REJECT,
            reject_reason="Repository has no default branch — it appears to be empty.",
        )

    top_level_entries: list[dict] = (repo_data.get("object") or {}).get("entries") or []
    if not top_level_entries:
        return StageAResult(
            gate_status=GateStatus.REJECT,
            reject_reason="Repository root is empty — nothing to analyze.",
        )

    disk_kb: int = repo_data.get("diskUsage") or 0

    if disk_kb < settings.repo_min_disk_kb:
        return StageAResult(
            gate_status=GateStatus.REJECT,
            reject_reason=(
                f"Repository is too small ({disk_kb} KB). "
                "Likely a placeholder or trivial project."
            ),
        )

    # ── COMMIT COUNT (exact, from GraphQL history.totalCount) ─────────────────
    commit_count: int = (
        default_branch_ref.get("target", {}).get("history", {}).get("totalCount", 0)
    )

    # Fork check: fork with near-zero original commits is not original work
    if repo_data.get("isFork") and commit_count < 5:
        return StageAResult(
            gate_status=GateStatus.REJECT,
            reject_reason="This fork has fewer than 5 commits — it appears to be an unmodified copy.",
        )

    # ── SOFT FLAGS (non-fatal warnings passed downstream) ─────────────────────
    soft_flags: list[str] = []

    # Staleness check
    pushed_at_str: str = repo_data.get("pushedAt", "")
    days_since_push = 0
    if pushed_at_str:
        try:
            pushed_at = datetime.fromisoformat(pushed_at_str.replace("Z", "+00:00"))
            days_since_push = (datetime.now(timezone.utc) - pushed_at).days
            if days_since_push > settings.repo_max_inactivity_days:
                soft_flags.append(
                    f"Last push was {days_since_push} days ago — "
                    "stack or dependencies may be outdated."
                )
        except ValueError:
            log.warning("stage_a_pushed_at_parse_error", raw=pushed_at_str)

    # Large repo — not a reject, but curriculum may need scoping
    if disk_kb > settings.repo_max_disk_kb:
        soft_flags.append(
            f"Repository is very large ({disk_kb} KB). "
            "May be too complex for a single solo learning curriculum."
        )

    # Fork (but with enough commits to be legitimate)
    if repo_data.get("isFork"):
        soft_flags.append(
            "Repository is a fork. Verify it has meaningful divergence from its parent."
        )

    # ── Extract metadata for downstream stages ────────────────────────────────
    primary_language: str | None = (repo_data.get("primaryLanguage") or {}).get("name")
    topics: list[str] = [
        node["topic"]["name"]
        for node in (repo_data.get("repositoryTopics") or {}).get("nodes", [])
        if node.get("topic", {}).get("name")
    ]
    default_branch: str = default_branch_ref.get("name", "main")

    result = StageAResult(
        gate_status=GateStatus.PASS,
        raw_metadata=repo_data,
        flags=soft_flags,
        commit_count=commit_count,
        top_level_entries=top_level_entries,
        disk_kb=disk_kb,
        days_since_push=days_since_push,
        default_branch=default_branch,
        primary_language=primary_language,
        topics=topics,
    )

    log.info(
        "stage_a_complete",
        owner=owner,
        repo=repo,
        gate=result.gate_status.value,
        commit_count=commit_count,
        disk_kb=disk_kb,
        flags=soft_flags,
    )
    return result
