"""
Runs the analyzer: Step 1 → Step 2 → Step 3 → Step 4.

    result = await run_analysis("owner", "repo")

Steps stop early on a reject, so obvious junk costs only 1-2 GitHub calls and no AI call.

The caller can first run `fetch_metadata` (to get the commit id and look for a
saved result), then pass that metadata in to avoid fetching it twice.
"""

from __future__ import annotations

from datetime import datetime, timezone

import structlog

from apps.projects.analyzer.core.rules import Rules, get_rules
from apps.projects.analyzer.github.client import GitHubClient
from apps.projects.analyzer.pipeline.ai_review import run_ai_review
from apps.projects.analyzer.pipeline.decision import decide
from apps.projects.analyzer.pipeline.files import TreeSummary, check_files, fetch_tree, summarize_tree
from apps.projects.analyzer.pipeline.metadata import (
    RepoMetadata,
    check_metadata,
    fetch_metadata,
    not_found_finding,
)
from apps.projects.analyzer.schemas.request import LearnerContext
from apps.projects.analyzer.schemas.response import (
    AIReview,
    AnalysisResult,
    Finding,
    RepoFacts,
    Severity,
)

log = structlog.get_logger()

_NOT_FETCHED = object()


async def run_analysis(
    owner: str,
    repo: str,
    learner: LearnerContext | None = None,
    *,
    metadata: RepoMetadata | None | object = _NOT_FETCHED,
    rules: Rules | None = None,
    gh: GitHubClient | None = None,
) -> AnalysisResult:
    rules = rules or get_rules()
    own_client = gh is None
    gh = gh or GitHubClient()

    try:
        # ── Step 1: quick checks ─────────────────────────────────────────────
        meta = await fetch_metadata(owner, repo, gh) if metadata is _NOT_FETCHED else metadata
        if meta is None:
            return _build_result(owner, repo, None, None, [not_found_finding()], None, [], False, rules)

        findings = check_metadata(meta, rules)
        if _has_reject(findings):
            return _build_result(owner, repo, meta, None, findings, None, [], False, rules)

        # ── Step 2: file list ────────────────────────────────────────────────
        files, truncated = await fetch_tree(meta, gh)
        summary = summarize_tree(files, truncated, rules)
        findings += check_files(meta, summary, rules)
        if _has_reject(findings):
            return _build_result(owner, repo, meta, summary, findings, None, [], False, rules)

        # ── Step 3: AI review ────────────────────────────────────────────────
        known_issues = [f.message for f in findings if f.severity == Severity.WARN]
        review, key_files, _error = await run_ai_review(meta, summary, rules, gh, learner, known_issues)

        # ── Step 4: decision ─────────────────────────────────────────────────
        return _build_result(owner, repo, meta, summary, findings, review, key_files, True, rules)
    finally:
        if own_client:
            await gh.close()


def _has_reject(findings: list[Finding]) -> bool:
    return any(f.severity == Severity.REJECT for f in findings)


def _build_result(
    owner: str,
    repo: str,
    meta: RepoMetadata | None,
    summary: TreeSummary | None,
    findings: list[Finding],
    review: AIReview | None,
    key_files: list[str],
    ai_attempted: bool,
    rules: Rules,
) -> AnalysisResult:
    verdict, visibility, findings = decide(findings, review, ai_attempted)

    facts = RepoFacts()
    if meta is not None:
        facts = RepoFacts(
            description=meta.description,
            default_branch=meta.default_branch,
            license=meta.license_spdx,
            stars=meta.stars,
            is_fork=meta.fork,
            parent=meta.parent,
            archived=meta.archived,
            last_push_days_ago=meta.days_since_push(),
        )
    if summary is not None:
        facts.languages = summary.language_percentages()
        facts.source_files = len(summary.source_files)
        facts.code_kb = summary.code_bytes // 1024
        facts.has_readme = summary.has_readme
        facts.has_tests = summary.has_tests
        facts.manifests = summary.manifests[:15]

    result = AnalysisResult(
        repo=meta.full_name if meta else f"{owner}/{repo}",
        url=meta.url if meta else f"https://github.com/{owner}/{repo}",
        commit_sha=meta.commit_sha if meta else None,
        analyzed_at=datetime.now(timezone.utc).isoformat(),
        analyzer_version=rules.version,
        verdict=verdict,
        visibility=visibility,
        reject_reasons=[f.message for f in findings if f.severity == Severity.REJECT],
        warnings=list(dict.fromkeys(f.message for f in findings if f.severity == Severity.WARN)),
        findings=findings,
        summary=(review.summary if review else "") or (meta.description if meta else ""),
        concepts=review.concepts if review else [],
        technologies=review.technologies if review else [],
        difficulty=review.difficulty if review else None,
        main_features=review.main_features if review else [],
        ai_review_used=review is not None,
        key_files_reviewed=key_files,
        facts=facts,
    )
    log.info(
        "analysis_complete",
        repo=result.repo,
        verdict=result.verdict.value,
        visibility=result.visibility.value,
        rejects=[f.code for f in findings if f.severity == Severity.REJECT],
        warnings=[f.code for f in findings if f.severity == Severity.WARN],
    )
    return result
