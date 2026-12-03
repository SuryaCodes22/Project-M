"""
Step 1: Quick checks on the repo's basic facts.

GitHub calls: 2 (repo info + latest commit id).
`fetch_metadata` talks to GitHub; `check_metadata` is a pure function, so it
can be unit-tested without the network.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.parse import quote

import structlog

from apps.projects.analyzer.core.exceptions import GitHubAPIError
from apps.projects.analyzer.core.rules import Rules
from apps.projects.analyzer.github.client import GitHubClient
from apps.projects.analyzer.schemas.response import Finding, Severity

log = structlog.get_logger()


@dataclass
class RepoMetadata:
    owner: str
    name: str
    full_name: str
    url: str
    description: str = ""
    private: bool = False
    archived: bool = False
    disabled: bool = False
    fork: bool = False
    parent: str | None = None
    size_kb: int = 0
    default_branch: str = "main"
    pushed_at: str | None = None
    license_spdx: str = "NONE"
    license_name: str = ""
    topics: list[str] = field(default_factory=list)
    stars: int = 0
    commit_sha: str | None = None
    empty: bool = False

    def days_since_push(self, now: datetime | None = None) -> int | None:
        if not self.pushed_at:
            return None
        try:
            pushed = datetime.fromisoformat(self.pushed_at.replace("Z", "+00:00"))
        except ValueError:
            return None
        return ((now or datetime.now(timezone.utc)) - pushed).days


def metadata_from_api(data: dict) -> RepoMetadata:
    """Build RepoMetadata from a GET /repos/{owner}/{repo} response."""
    license_info = data.get("license") or {}
    owner_info = data.get("owner") or {}
    return RepoMetadata(
        owner=owner_info.get("login", ""),
        name=data.get("name", ""),
        full_name=data.get("full_name", ""),
        url=data.get("html_url", ""),
        description=data.get("description") or "",
        private=bool(data.get("private")),
        archived=bool(data.get("archived")),
        disabled=bool(data.get("disabled")),
        fork=bool(data.get("fork")),
        parent=(data.get("parent") or {}).get("full_name"),
        size_kb=int(data.get("size") or 0),
        default_branch=data.get("default_branch") or "main",
        pushed_at=data.get("pushed_at"),
        license_spdx=license_info.get("spdx_id") or "NONE",
        license_name=license_info.get("name") or "",
        topics=[str(t).lower() for t in (data.get("topics") or [])],
        stars=int(data.get("stargazers_count") or 0),
    )


async def fetch_metadata(owner: str, repo: str, gh: GitHubClient) -> RepoMetadata | None:
    """
    Fetch repo info and the latest commit id of the default branch.
    Returns None when the repo does not exist or is not visible.
    """
    try:
        data = await gh.get_json(f"/repos/{owner}/{repo}")
    except GitHubAPIError as exc:
        if exc.status_code in (404, 451):
            return None
        raise

    meta = metadata_from_api(data)

    try:
        resp = await gh.get(
            f"/repos/{meta.full_name}/commits/{quote(meta.default_branch, safe='/')}",
            accept="application/vnd.github.sha",
        )
        meta.commit_sha = resp.text.strip() or None
    except GitHubAPIError as exc:
        if exc.status_code in (404, 409, 422):  # 409 = "Git Repository is empty"
            meta.empty = True
        else:
            raise

    if meta.size_kb == 0 and not meta.commit_sha:
        meta.empty = True

    log.info("step1_metadata", repo=meta.full_name, sha=meta.commit_sha, empty=meta.empty)
    return meta


def not_found_finding() -> Finding:
    return Finding(
        code="not_found",
        severity=Severity.REJECT,
        message="We couldn't find this repository. Check the link, and make sure the repository is public.",
    )


def check_metadata(meta: RepoMetadata, rules: Rules, now: datetime | None = None) -> list[Finding]:
    findings: list[Finding] = []

    # ── Rejects ──────────────────────────────────────────────────────────────
    if meta.private:
        findings.append(Finding(
            code="private", severity=Severity.REJECT,
            message="This repository is private. Only public repositories can be imported.",
        ))
    if meta.disabled:
        findings.append(Finding(
            code="disabled", severity=Severity.REJECT,
            message="GitHub has disabled this repository, so it can't be imported.",
        ))
    if meta.empty:
        findings.append(Finding(
            code="empty", severity=Severity.REJECT,
            message="This repository is empty. There is no code to learn from.",
        ))

    # ── Warnings ─────────────────────────────────────────────────────────────
    if meta.archived:
        findings.append(Finding(
            code="archived", severity=Severity.WARN,
            message="This repository is archived (no longer updated), so some tools and libraries may be outdated.",
        ))
    else:
        days = meta.days_since_push(now)
        if days is not None and days > rules.limits["stale_days"]:
            years = days // 365
            findings.append(Finding(
                code="stale", severity=Severity.WARN,
                message=f"This repository hasn't been updated in over {years} year{'s' if years != 1 else ''}, so some tools and libraries may be outdated.",
            ))

    if meta.fork:
        original = f" of {meta.parent}" if meta.parent else ""
        findings.append(Finding(
            code="fork", severity=Severity.WARN,
            message=f"This repository is a copy (fork){original}. Consider importing the original instead.",
        ))

    findings.extend(check_license(meta.license_spdx, rules))
    return findings


def check_license(spdx: str, rules: Rules) -> list[Finding]:
    spdx = (spdx or "NONE").strip()
    if spdx in ("NONE", ""):
        return [Finding(
            code="no_license", severity=Severity.WARN, private_only=True,
            message="This repository has no license. You can learn from it privately, but the course can't be shared publicly.",
        )]
    if spdx == "NOASSERTION":
        return [Finding(
            code="unknown_license", severity=Severity.WARN, private_only=True,
            message="This repository's license couldn't be recognized, so the course will stay private to be safe.",
        )]
    if spdx.upper().startswith(rules.copyleft_license_prefixes):
        return [Finding(
            code="copyleft_license", severity=Severity.WARN,
            message=f"This repository uses the {spdx} license. A course built from it can be shared, but only under the same license.",
        )]
    return []
