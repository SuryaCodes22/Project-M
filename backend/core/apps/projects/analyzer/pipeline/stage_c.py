"""
app/pipeline/stage_c.py
────────────────────────
Stage C — Deep Content Analysis.

Only runs on repos that passed Stage A and cleared the Stage B score threshold.
Makes 5-10 REST API calls + 1 LLM call (via app/llm/extractor.py).

Responsibilities:
  - Fetch and structurally parse the README
  - Analyze folder/module separation
  - Sample source files and compute comment ratio
  - Check for good-first-issue labels (teachability signal)
  - Check for extra documentation (docs/, ARCHITECTURE.md, CONTRIBUTING.md)
  - Fetch and parse a dependency manifest for concept tag extraction
  - Delegate concept extraction + rationale generation to the LLM
"""

from __future__ import annotations

import base64
import random
import re

import markdown_it
import structlog

from apps.projects.analyzer.github.client import GitHubClient
from apps.projects.analyzer.pipeline.stage_b import StageBResult, _parse_last_page_number

log = structlog.get_logger()

# ── Constants ─────────────────────────────────────────────────────────────────

IMPORTANT_README_SECTIONS = {
    "installation",
    "install",
    "setup",
    "getting started",
    "prerequisites",
    "usage",
    "how to use",
    "quickstart",
    "quick start",
    "running",
    "architecture",
    "design",
    "overview",
    "how it works",
    "system design",
    "contributing",
    "development",
    "development setup",
    "api",
    "endpoints",
    "routes",
    "api reference",
    "testing",
    "tests",
    "running tests",
    "configuration",
    "environment variables",
    "deployment",
    "deploy",
}

CONVENTIONAL_DIRS = {
    "src",
    "lib",
    "app",
    "pkg",
    "tests",
    "test",
    "spec",
    "docs",
    "doc",
    "documentation",
    "api",
    "routes",
    "controllers",
    "services",
    "models",
    "schemas",
    "components",
    "pages",
    "views",
    "scripts",
    "tools",
    "utils",
    "migrations",
    "db",
    "database",
    "config",
    "configs",
    "settings",
    "static",
    "assets",
    "public",
}

EXTRA_DOCS_FILES = {
    "ARCHITECTURE.md",
    "ARCHITECTURE.rst",
    "CONTRIBUTING.md",
    "CONTRIBUTING.rst",
    "CHANGELOG.md",
    "CHANGELOG.rst",
    "DESIGN.md",
}

SOURCE_EXTENSIONS = {
    ".py",
    ".js",
    ".ts",
    ".jsx",
    ".tsx",
    ".java",
    ".go",
    ".rs",
    ".rb",
    ".php",
    ".c",
    ".cpp",
    ".cs",
    ".kt",
    ".swift",
}

COMMENT_PATTERNS: dict[str, list[str]] = {
    "python": [r"^\s*#"],
    "javascript": [r"^\s*//", r"^\s*/\*"],
    "typescript": [r"^\s*//", r"^\s*/\*"],
    "java": [r"^\s*//", r"^\s*/\*"],
    "go": [r"^\s*//", r"^\s*/\*"],
    "rust": [r"^\s*///", r"^\s*//"],
    "ruby": [r"^\s*#"],
    "kotlin": [r"^\s*//", r"^\s*/\*"],
    "swift": [r"^\s*//", r"^\s*/\*"],
    "c": [r"^\s*//", r"^\s*/\*"],
    "c++": [r"^\s*//", r"^\s*/\*"],
}


class StageCResult:
    """Typed result from Stage C, passed into the profile builder."""

    def __init__(
        self,
        readme_score: int,
        readme_found_sections: list[str],
        readme_heading_count: int,
        readme_char_length: int,
        readme_raw_content: str,
        modularity_score: int,
        conventional_dirs_found: list[str],
        top_level_dir_count: int,
        comment_score: int,
        comment_ratio: float,
        good_first_issue_score: int,
        good_first_issues: int,
        docs_bonus: int,
        concept_tags: list[str],
        rationale: str,
        llm_used: bool,
    ):
        self.readme_score = readme_score
        self.readme_found_sections = readme_found_sections
        self.readme_heading_count = readme_heading_count
        self.readme_char_length = readme_char_length
        self.readme_raw_content = readme_raw_content
        self.modularity_score = modularity_score
        self.conventional_dirs_found = conventional_dirs_found
        self.top_level_dir_count = top_level_dir_count
        self.comment_score = comment_score
        self.comment_ratio = comment_ratio
        self.good_first_issue_score = good_first_issue_score
        self.good_first_issues = good_first_issues
        self.docs_bonus = docs_bonus
        self.concept_tags = concept_tags
        self.rationale = rationale
        self.llm_used = llm_used


async def run_stage_c(
    owner: str,
    repo: str,
    stage_b: StageBResult,
    dep_tags: list[str],
    topics: list[str],
    primary_language: str | None,
    client: GitHubClient,
) -> StageCResult:
    """
    Execute Stage C deep content analysis.

    Args:
        owner, repo: Pre-validated identifiers
        stage_b:     Stage B result (file paths, file names, top_level_entries reused)
        dep_tags:    Concept tags already extracted from dependency manifests
        topics:      Repository topics from Stage A
        primary_language: Primary language from Stage A
        client:      Shared GitHubClient

    Returns:
        StageCResult
    """
    log.info("stage_c_start", owner=owner, repo=repo)

    # Run independent checks concurrently where possible
    import asyncio

    readme_task = asyncio.create_task(_analyze_readme(owner, repo, client))
    issues_task = asyncio.create_task(_check_good_first_issues(owner, repo, client))

    readme_result = await readme_task
    issues_result = await issues_task

    # Folder analysis is sync (uses in-memory data from Stage B)
    modularity_result = _analyze_folder_modularity(
        file_paths=stage_b.file_paths,
        top_level_entries=_infer_top_level_entries(stage_b),
    )

    # Comment sampling (async — makes REST calls)
    comment_result = await _sample_code_comments(
        owner=owner,
        repo=repo,
        file_paths=stage_b.file_paths,
        primary_language=primary_language or "",
        client=client,
    )

    # Docs bonus (sync — uses file_names from Stage B)
    docs_bonus = _compute_docs_bonus(stage_b.file_names)

    # Concept tag extraction + LLM rationale
    concept_tags, rationale, llm_used = await _extract_concepts_and_rationale(
        owner=owner,
        repo=repo,
        primary_language=primary_language or "Unknown",
        topics=topics,
        readme_content=readme_result["raw_content"],
        dep_tags=dep_tags,
        stage_b=stage_b,
    )

    result = StageCResult(
        readme_score=readme_result["score"],
        readme_found_sections=readme_result["found_sections"],
        readme_heading_count=readme_result["heading_count"],
        readme_char_length=readme_result["char_length"],
        readme_raw_content=readme_result["raw_content"],
        modularity_score=modularity_result["score"],
        conventional_dirs_found=modularity_result["conventional_dirs_found"],
        top_level_dir_count=modularity_result["top_level_dir_count"],
        comment_score=comment_result["score"],
        comment_ratio=comment_result["comment_ratio"],
        good_first_issue_score=issues_result["score"],
        good_first_issues=issues_result["count"],
        docs_bonus=docs_bonus,
        concept_tags=concept_tags,
        rationale=rationale,
        llm_used=llm_used,
    )

    log.info(
        "stage_c_complete",
        owner=owner,
        repo=repo,
        readme_score=result.readme_score,
        modularity_score=result.modularity_score,
        comment_ratio=result.comment_ratio,
        good_first_issues=result.good_first_issues,
        concept_tags=result.concept_tags,
        llm_used=result.llm_used,
    )
    return result


# ── README Analysis ───────────────────────────────────────────────────────────


async def _analyze_readme(owner: str, repo: str, client: GitHubClient) -> dict:
    """
    Fetch and structurally analyze the README.

    Scores:
      - Length: up to 10 pts (diminishing returns past ~2000 chars)
      - Headings: up to 10 pts
      - Important sections found: 5 pts each (no cap — more is better)
    """
    resp = await client.get(f"/repos/{owner}/{repo}/readme")
    if resp.status_code == 404:
        return {
            "present": False,
            "score": 0,
            "char_length": 0,
            "heading_count": 0,
            "found_sections": [],
            "raw_content": "",
        }

    try:
        content = base64.b64decode(resp.json()["content"]).decode(
            "utf-8", errors="replace"
        )
    except Exception:
        return {
            "present": False,
            "score": 0,
            "char_length": 0,
            "heading_count": 0,
            "found_sections": [],
            "raw_content": "",
        }

    md = markdown_it.MarkdownIt()
    tokens = md.parse(content)

    headings: list[dict] = []
    for i, tok in enumerate(tokens):
        if tok.type == "heading_open":
            # The next inline token contains the heading text
            if i + 1 < len(tokens) and tokens[i + 1].children:
                text = (
                    "".join(
                        child.content
                        for child in tokens[i + 1].children
                        if child.type == "text"
                    )
                    .lower()
                    .strip()
                )
                headings.append({"level": int(tok.tag[1]), "text": text})

    found_sections: list[str] = [
        h["text"]
        for h in headings
        if any(kw in h["text"] for kw in IMPORTANT_README_SECTIONS)
    ]

    score = 0
    score += min(len(content) // 200, 10)  # 0-10 pts for length
    score += min(len(headings) * 2, 10)  # 0-10 pts for heading count
    score += len(found_sections) * 5  # 5 pts per important section

    return {
        "present": True,
        "score": score,
        "char_length": len(content),
        "heading_count": len(headings),
        "found_sections": found_sections,
        "raw_content": content,
    }


# ── Folder Modularity ─────────────────────────────────────────────────────────


def _analyze_folder_modularity(
    file_paths: list[str], top_level_entries: list[dict]
) -> dict:
    """
    Analyze top-level directory structure for conventional separation.

    Scores:
      - Top-level dir count: up to 8 pts
      - Conventional dirs found: 3 pts each
    """
    top_level_dirs = [
        e["name"].lower() for e in top_level_entries if e.get("type") == "tree"
    ]
    conventional_found = list(set(top_level_dirs) & CONVENTIONAL_DIRS)

    score = min(len(top_level_dirs), 8)
    score += len(conventional_found) * 3

    return {
        "top_level_dir_count": len(top_level_dirs),
        "conventional_dirs_found": conventional_found,
        "score": score,
    }


def _infer_top_level_entries(stage_b: StageBResult) -> list[dict]:
    """
    Reconstruct top-level entries from the flat file path list when the
    Stage A top-level entries aren't directly available in StageBResult.
    """
    top_level: set[str] = set()
    entry_types: dict[str, str] = {}
    for path in stage_b.file_paths:
        parts = path.split("/")
        name = parts[0]
        entry_type = "tree" if len(parts) > 1 else "blob"
        top_level.add(name)
        entry_types[name] = entry_type
    return [{"name": name, "type": entry_types[name]} for name in top_level]


# ── Code Comment Sampling ─────────────────────────────────────────────────────


async def _sample_code_comments(
    owner: str,
    repo: str,
    file_paths: list[str],
    primary_language: str,
    client: GitHubClient,
    sample_size: int = 5,
) -> dict:
    """
    Randomly sample N source files and compute comment-to-code ratio.
    Weight this lightly — it's a proxy, not a reliable quality metric.

    Score: 5 if ratio > 0.05, 2 if > 0.01, else 0.
    """
    source_files = [
        p for p in file_paths if any(p.endswith(ext) for ext in SOURCE_EXTENSIONS)
    ]

    if not source_files:
        return {
            "sampled_files": 0,
            "total_lines": 0,
            "comment_lines": 0,
            "comment_ratio": 0.0,
            "score": 0,
        }

    sampled = random.sample(source_files, min(sample_size, len(source_files)))
    patterns = COMMENT_PATTERNS.get(primary_language.lower(), [r"^\s*//", r"^\s*#"])
    compiled = [re.compile(p) for p in patterns]

    total_lines = 0
    comment_lines = 0

    for path in sampled:
        try:
            resp = await client.get(f"/repos/{owner}/{repo}/contents/{path}")
            if resp.status_code != 200:
                continue
            raw = base64.b64decode(resp.json()["content"]).decode(
                "utf-8", errors="replace"
            )
            lines = raw.splitlines()
            total_lines += len(lines)
            for line in lines:
                if any(c.search(line) for c in compiled):
                    comment_lines += 1
        except Exception as e:
            log.debug("comment_sampling_file_error", path=path, error=str(e))
            continue

    ratio = comment_lines / total_lines if total_lines > 0 else 0.0
    score = 5 if ratio > 0.05 else (2 if ratio > 0.01 else 0)

    return {
        "sampled_files": len(sampled),
        "total_lines": total_lines,
        "comment_lines": comment_lines,
        "comment_ratio": round(ratio, 3),
        "score": score,
    }


# ── Good First Issue ──────────────────────────────────────────────────────────


async def _check_good_first_issues(owner: str, repo: str, client: GitHubClient) -> dict:
    """
    Check for open 'good first issue' labeled issues.
    Real signal of a maintained, community-friendly project.
    Bonus points only — not required.
    """
    try:
        resp = await client.get(
            f"/repos/{owner}/{repo}/issues",
            labels="good first issue",
            state="open",
            per_page=1,
        )
        if resp.status_code != 200:
            return {"count": 0, "score": 0}

        link = resp.headers.get("Link", "")
        last_page = _parse_last_page_number(link)
        count = last_page if last_page else len(resp.json())
    except Exception as e:
        log.debug("good_first_issue_check_error", error=str(e))
        count = 0

    return {"count": count, "score": min(count * 2, 10)}


# ── Docs Bonus ────────────────────────────────────────────────────────────────


def _compute_docs_bonus(file_names: set[str]) -> int:
    """Award bonus points for documentation beyond the README."""
    bonus = 0
    if "docs" in {n.lower() for n in file_names} or "doc" in {
        n.lower() for n in file_names
    }:
        bonus += 5
    bonus += sum(3 for f in EXTRA_DOCS_FILES if f in file_names)
    return min(bonus, 10)


# ── LLM Concept Extraction ────────────────────────────────────────────────────


async def _extract_concepts_and_rationale(
    owner: str,
    repo: str,
    primary_language: str,
    topics: list[str],
    readme_content: str,
    dep_tags: list[str],
    stage_b: StageBResult,
) -> tuple[list[str], str, bool]:
    """
    Use the LLM to extract concept tags and a human-readable rationale.

    Falls back to dep_tags + rule-based rationale on any LLM error.
    Each error type is logged distinctly so you can see exactly what went wrong.

    Returns: (concept_tags, rationale, llm_used)
    """
    from apps.projects.analyzer.core.config import settings
    from apps.projects.analyzer.core.exceptions import (
        LLMAuthError,
        LLMBadRequestError,
        LLMEmptyResponseError,
        LLMError,
        LLMModelUnavailableError,
        LLMParseError,
        LLMQuotaExceededError,
        LLMRateLimitError,
    )

    if not settings.openrouter_api_key:
        log.warning("stage_c_llm_skipped", reason="OPENROUTER_API_KEY not set in .env")
        return dep_tags, _fallback_rationale(stage_b, dep_tags), False

    from apps.projects.analyzer.llm.extractor import extract_concepts_and_rationale as llm_extract

    try:
        result = await llm_extract(
            repo=f"{owner}/{repo}",
            language=primary_language,
            topics=topics,
            readme_content=readme_content,
            dep_tags=dep_tags,
        )
        return result["concept_tags"], result["rationale"], True

    except LLMRateLimitError as e:
        log.warning(
            "stage_c_llm_rate_limited",
            repo=f"{owner}/{repo}",
            model=settings.llm_model,
            status_code=e.status_code,
            detail=str(e),
        )

    except LLMQuotaExceededError as e:
        log.error(
            "stage_c_llm_quota_exceeded",
            repo=f"{owner}/{repo}",
            model=settings.llm_model,
            status_code=e.status_code,
            detail=str(e),
        )

    except LLMAuthError as e:
        log.error(
            "stage_c_llm_auth_error",
            repo=f"{owner}/{repo}",
            model=settings.llm_model,
            status_code=e.status_code,
            detail=str(e),
        )

    except LLMModelUnavailableError as e:
        log.warning(
            "stage_c_llm_model_unavailable",
            repo=f"{owner}/{repo}",
            model=settings.llm_model,
            status_code=e.status_code,
            detail=str(e),
        )

    except LLMBadRequestError as e:
        log.error(
            "stage_c_llm_bad_request",
            repo=f"{owner}/{repo}",
            model=settings.llm_model,
            status_code=e.status_code,
            detail=str(e),
        )

    except LLMParseError as e:
        log.warning(
            "stage_c_llm_parse_error",
            repo=f"{owner}/{repo}",
            model=settings.llm_model,
            raw_preview=e.raw_body[:200] if e.raw_body else None,
            detail=str(e),
        )

    except LLMEmptyResponseError as e:
        log.warning(
            "stage_c_llm_empty_response",
            repo=f"{owner}/{repo}",
            model=settings.llm_model,
            detail=str(e),
        )

    except LLMError as e:
        log.error(
            "stage_c_llm_unexpected_error",
            repo=f"{owner}/{repo}",
            model=settings.llm_model,
            status_code=e.status_code,
            detail=str(e),
        )

    except Exception as e:
        # Catch-all for truly unexpected errors (e.g. network stack issues)
        log.error(
            "stage_c_llm_unknown_error",
            repo=f"{owner}/{repo}",
            error_type=type(e).__name__,
            detail=str(e),
        )

    # All error paths fall through here
    rationale = _fallback_rationale(stage_b, dep_tags)
    return dep_tags, rationale, False


def _fallback_rationale(stage_b: StageBResult, dep_tags: list[str]) -> str:
    """Generate a simple rule-based rationale when LLM is unavailable."""
    parts = []
    if stage_b.has_tests:
        parts.append("tests present")
    if stage_b.has_ci:
        parts.append("CI configured")
    if dep_tags:
        parts.append(f"detected: {', '.join(dep_tags[:5])}")
    return (
        f"{'; '.join(parts)}."
        if parts
        else "Structural analysis complete — no LLM rationale available."
    )
