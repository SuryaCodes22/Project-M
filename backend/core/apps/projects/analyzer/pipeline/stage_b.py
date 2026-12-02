"""
app/pipeline/stage_b.py
────────────────────────
Stage B — Structural Scan.

Fetches the full file tree, detects project type, and scores structural
engineering quality signals. Runs only on Stage A survivors.

API calls made here:
  1. GET /repos/{owner}/{repo}/git/trees/{branch}?recursive=1  (file tree)
  2. GET /repos/{owner}/{repo}/commits?per_page=1              (commit span)

Output:
  StageBResult with scored checks, flags, project type, and tree metadata
  that Stage C and the scoring engine consume.
"""

from __future__ import annotations

import re

import structlog
from dateutil.parser import parse as parse_date

from apps.projects.analyzer.core.config import settings
from apps.projects.analyzer.github.client import GitHubClient
from apps.projects.analyzer.pipeline.stage_a import StageAResult
from apps.projects.analyzer.schemas.response import ProjectType
from apps.projects.analyzer.scoring.profiles import detect_project_type, load_weight_profile

log = structlog.get_logger()

# ── File sets for scoring checks ──────────────────────────────────────────────

LOCK_FILES = {
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "poetry.lock",
    "Pipfile.lock",
    "Cargo.lock",
    "go.sum",
    "composer.lock",
    "Gemfile.lock",
}

LINTER_CONFIGS = {
    ".eslintrc",
    ".eslintrc.js",
    ".eslintrc.json",
    ".eslintrc.yaml",
    ".eslintrc.yml",
    "eslint.config.js",
    "eslint.config.mjs",
    ".pylintrc",
    "pyproject.toml",
    ".flake8",
    "ruff.toml",
    ".ruff.toml",
    ".rubocop.yml",
    ".golangci.yml",
    ".stylelintrc",
    ".stylelintrc.json",
    ".prettierrc",
    ".prettierrc.json",
    ".prettierrc.js",
}

DOCKERFILE_NAMES = {
    "Dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
    "compose.yml",
}

CI_PATH_PREFIXES = (".github/workflows",)
CI_FILE_NAMES = {
    ".circleci/config.yml",
    "Jenkinsfile",
    ".travis.yml",
    "azure-pipelines.yml",
    "bitbucket-pipelines.yml",
    ".gitlab-ci.yml",
}

# Committed build artifacts — penalty signal
DISQUALIFYING_DIR_NAMES = {
    "node_modules",
    "__pycache__",
    "venv",
    ".venv",
    "vendor/bundle",
}

# Secrets / sensitive files — hard reject trigger
SENSITIVE_FILE_NAMES = {
    ".env",
    "credentials.json",
    "secrets.json",
    "secrets.yaml",
    "secrets.yml",
    "id_rsa",
    "id_ecdsa",
    "id_ed25519",
    "private.key",
    ".aws/credentials",
}
SAFE_ENV_NAMES = {
    ".env.example",
    ".env.sample",
    ".env.template",
    ".env.test",
    ".env.dist",
}

MANIFEST_FILE_NAMES = set(
    list(
        {
            "package.json",
            "requirements.txt",
            "Pipfile",
            "pyproject.toml",
            "setup.py",
            "setup.cfg",
            "Cargo.toml",
            "go.mod",
            "pom.xml",
            "build.gradle",
            "Gemfile",
            "composer.json",
        }
    )
)


class StageBResult:
    """Typed result from Stage B, passed into Stage C and the scoring engine."""

    def __init__(
        self,
        project_type: ProjectType,
        weight_profile: dict[str, int],
        check_scores: dict[str, int],
        flags: list[str],
        secrets_exposed: bool,
        file_paths: list[str],
        file_names: set[str],
        total_files: int,
        top_level_dir_count: int,
        commit_data: dict,
        tree_truncated: bool,
        has_tests: bool,
        has_ci: bool,
        manifest_files_present: list[str],
    ):
        self.project_type = project_type
        self.weight_profile = weight_profile
        self.check_scores = check_scores
        self.flags = flags
        self.secrets_exposed = secrets_exposed
        self.file_paths = file_paths
        self.file_names = file_names
        self.total_files = total_files
        self.top_level_dir_count = top_level_dir_count
        self.commit_data = commit_data
        self.tree_truncated = tree_truncated
        self.has_tests = has_tests
        self.has_ci = has_ci
        self.manifest_files_present = manifest_files_present


async def run_stage_b(
    owner: str,
    repo: str,
    stage_a: StageAResult,
    client: GitHubClient,
) -> StageBResult:
    """
    Execute Stage B structural scan.

    Args:
        owner:   GitHub owner (pre-validated)
        repo:    GitHub repo name (pre-validated)
        stage_a: Result from Stage A (contains top-level entries + metadata)
        client:  Shared GitHubClient

    Returns:
        StageBResult
    """
    log.info("stage_b_start", owner=owner, repo=repo)

    # ── 1. Fetch full file tree ────────────────────────────────────────────────
    file_paths, tree_truncated = await _fetch_file_tree(
        owner, repo, stage_a.default_branch, client
    )

    if tree_truncated:
        log.warning("stage_b_tree_truncated", owner=owner, repo=repo)

    file_names: set[str] = {p.split("/")[-1] for p in file_paths}

    # ── 2. Detect project type ────────────────────────────────────────────────
    project_type = detect_project_type(
        primary_language=stage_a.primary_language,
        file_names=file_names,
        topics=stage_a.topics,
    )

    # ── 3. Load weight profile ────────────────────────────────────────────────
    weight_profile = load_weight_profile(project_type, settings.scoring_weights_path)

    # ── 4. Fetch commit span ──────────────────────────────────────────────────
    commit_data = await _get_commit_span(owner, repo, client)

    # ── 5. Run structural checks ──────────────────────────────────────────────
    check_scores, flags, secrets_exposed, has_tests, has_ci = _run_checks(
        file_paths=file_paths,
        file_names=file_names,
        top_level_entries=stage_a.top_level_entries,
        stage_a=stage_a,
        weight_profile=weight_profile,
    )

    top_level_dir_count = sum(
        1 for e in stage_a.top_level_entries if e.get("type") == "tree"
    )
    manifest_files_present = [f for f in file_names if f in MANIFEST_FILE_NAMES]

    result = StageBResult(
        project_type=project_type,
        weight_profile=weight_profile,
        check_scores=check_scores,
        flags=flags,
        secrets_exposed=secrets_exposed,
        file_paths=file_paths,
        file_names=file_names,
        total_files=len(file_paths),
        top_level_dir_count=top_level_dir_count,
        commit_data=commit_data,
        tree_truncated=tree_truncated,
        has_tests=has_tests,
        has_ci=has_ci,
        manifest_files_present=manifest_files_present,
    )

    log.info(
        "stage_b_complete",
        owner=owner,
        repo=repo,
        project_type=project_type.value,
        total_files=len(file_paths),
        secrets_exposed=secrets_exposed,
        flags=flags,
        check_scores=check_scores,
    )
    return result


# ── Private helpers ───────────────────────────────────────────────────────────


async def _fetch_file_tree(
    owner: str, repo: str, branch: str, client: GitHubClient
) -> tuple[list[str], bool]:
    """
    Fetch the recursive git tree.

    Returns: (list of blob paths, is_truncated)

    On truncation, returns whatever GitHub gave us and sets is_truncated=True.
    The caller may fall back to top-level entries for critical checks.
    """
    resp = await client.get(
        f"/repos/{owner}/{repo}/git/trees/{branch}",
        recursive=1,
    )
    data = resp.json()
    truncated: bool = data.get("truncated", False)
    paths = [
        item["path"] for item in data.get("tree", []) if item.get("type") == "blob"
    ]
    return paths, truncated


def _parse_last_page_number(link_header: str) -> int | None:
    """
    Extract the last page number from a GitHub Link response header.
    Link: <...&page=2>; rel="next", <...&page=147>; rel="last"
    Returns None if there's only one page.
    """
    if not link_header:
        return None
    match = re.search(r'page=(\d+)>;\s*rel="last"', link_header)
    return int(match.group(1)) if match else None


async def _get_commit_span(owner: str, repo: str, client: GitHubClient) -> dict:
    """
    Compute commit count and date span using the Link header trick.

    Since per_page=1, the last page number == total commit count.
    This costs 2 REST calls (initial + last page fetch) instead of paginating all commits.

    CAVEAT (from plan §2.4): committer.date can be rewritten with git commit --date
    or by rebasing. Treat span as a signal, not proof of sustained effort.
    """
    resp = await client.get(f"/repos/{owner}/{repo}/commits", per_page=1)
    commits = resp.json()

    if not commits:
        return {
            "total_commits": 0,
            "first_commit_date": None,
            "last_commit_date": None,
            "span_days": 0,
        }

    last_commit_date: str = commits[0]["commit"]["committer"]["date"]
    link_header: str = resp.headers.get("Link", "")
    last_page = _parse_last_page_number(link_header)

    if last_page and last_page > 1:
        total_commits = last_page
        first_resp = await client.get(
            f"/repos/{owner}/{repo}/commits",
            per_page=1,
            page=last_page,
        )
        first_commit_date: str = first_resp.json()[0]["commit"]["committer"]["date"]
    else:
        total_commits = len(commits)
        first_commit_date = last_commit_date

    try:
        span_days = (parse_date(last_commit_date) - parse_date(first_commit_date)).days
    except Exception:
        span_days = 0

    return {
        "total_commits": total_commits,
        "first_commit_date": first_commit_date,
        "last_commit_date": last_commit_date,
        "span_days": abs(span_days),
    }


def _run_checks(
    file_paths: list[str],
    file_names: set[str],
    top_level_entries: list[dict],
    stage_a: StageAResult,
    weight_profile: dict[str, int],
) -> tuple[dict[str, int], list[str], bool, bool, bool]:
    """
    Run all structural checks and return:
      (check_scores, flags, secrets_exposed, has_tests, has_ci)

    Each check awards 0 or weight_profile[check_name] points.
    Points are later normalized to 0-100 by the scoring engine.
    """
    scores: dict[str, int] = {}
    flags: list[str] = []

    # 1. .gitignore
    scores["gitignore"] = (
        weight_profile.get("gitignore", 0) if ".gitignore" in file_names else 0
    )

    # 2. README present (content quality scored in Stage C)
    has_readme = any(n.upper().startswith("README") for n in file_names)
    scores["readme_present"] = (
        weight_profile.get("readme_present", 0) if has_readme else 0
    )

    # 3. License (from Stage A GraphQL result — no extra call needed)
    license_info = stage_a.raw_metadata.get("licenseInfo") or {}
    spdx = license_info.get("spdxId", "NONE")
    has_license = spdx not in ("NONE", "NOASSERTION", None, "")
    # License scoring is handled in the profile builder (flag section)
    # Here we just award the structural presence point
    scores["license_present"] = (
        weight_profile.get("license_present", 0) if has_license else 0
    )

    # 4. Dependency manifest
    has_manifest = bool(file_names & MANIFEST_FILE_NAMES)
    scores["dependency_manifest"] = (
        weight_profile.get("dependency_manifest", 0) if has_manifest else 0
    )

    # 5. Lock file
    has_lock = bool(file_names & LOCK_FILES)
    scores["lock_file"] = weight_profile.get("lock_file", 0) if has_lock else 0

    # 6. Linter / formatter config
    has_linter = bool(file_names & LINTER_CONFIGS)
    scores["linter_config"] = (
        weight_profile.get("linter_config", 0) if has_linter else 0
    )

    # 7. Tests present
    has_tests = any(
        p.startswith("tests/")
        or p.startswith("test/")
        or "test_" in p.split("/")[-1]
        or ".spec." in p
        or ".test." in p
        or p.split("/")[-1].startswith("test_")
        for p in file_paths
    )
    scores["tests_present"] = weight_profile.get("tests_present", 0) if has_tests else 0

    # 8. Dockerfile / CI
    has_docker = bool(file_names & DOCKERFILE_NAMES)
    has_ci = any(
        p.startswith(prefix) for p in file_paths for prefix in CI_PATH_PREFIXES
    ) or any(p in CI_FILE_NAMES for p in file_paths)
    scores["deployability"] = (
        weight_profile.get("deployability", 0) if (has_docker or has_ci) else 0
    )

    # ── Red flags ─────────────────────────────────────────────────────────────

    # Committed build artifacts (penalty applied in engine)
    committed_artifacts = any(
        part in DISQUALIFYING_DIR_NAMES for p in file_paths for part in p.split("/")
    )
    if committed_artifacts:
        flags.append("committed_build_artifacts")

    # Secrets exposure — HARD REJECT should be triggered by orchestrator
    secrets_exposed = any(name in SENSITIVE_FILE_NAMES for name in file_names) or any(
        p.split("/")[-1] == ".env"
        or (
            p.split("/")[-1].startswith(".env.")
            and p.split("/")[-1] not in SAFE_ENV_NAMES
        )
        for p in file_paths
    )

    return scores, flags, secrets_exposed, has_tests, has_ci
