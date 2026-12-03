"""
Step 2: Checks based on the file list (names and sizes only, nothing downloaded).

GitHub calls: 1 (recursive git tree).
`summarize_tree` and `check_files` are pure functions, so they can be
unit-tested without the network.
"""

from __future__ import annotations

import posixpath
from dataclasses import dataclass, field

import structlog

from apps.projects.analyzer.core.rules import Rules
from apps.projects.analyzer.github.client import GitHubClient
from apps.projects.analyzer.pipeline.metadata import RepoMetadata
from apps.projects.analyzer.schemas.response import Finding, Severity

log = structlog.get_logger()


@dataclass(frozen=True)
class SourceFile:
    path: str
    size: int
    language: str
    is_test: bool


@dataclass
class TreeSummary:
    all_paths: set[str] = field(default_factory=set)           # every file path (for checking AI answers)
    visible_paths: list[str] = field(default_factory=list)     # files outside ignored folders
    source_files: list[SourceFile] = field(default_factory=list)
    code_bytes: int = 0
    docs_bytes: int = 0
    notebook_bytes: int = 0
    languages: dict[str, int] = field(default_factory=dict)    # language → bytes
    has_readme: bool = False
    readme_path: str | None = None
    test_file_count: int = 0
    manifests: list[str] = field(default_factory=list)
    root_has_manifest: bool = False
    project_roots: list[str] = field(default_factory=list)
    secret_files: list[str] = field(default_factory=list)
    artifacts: list[str] = field(default_factory=list)
    truncated: bool = False

    @property
    def has_tests(self) -> bool:
        return self.test_file_count > 0

    @property
    def docs_ratio(self) -> float:
        total = self.docs_bytes + self.code_bytes
        return self.docs_bytes / total if total else 0.0

    def language_percentages(self, top: int = 8) -> dict[str, float]:
        if not self.code_bytes:
            return {}
        ranked = sorted(self.languages.items(), key=lambda kv: (-kv[1], kv[0]))[:top]
        return {lang: round(100 * size / self.code_bytes, 1) for lang, size in ranked}


async def fetch_tree(meta: RepoMetadata, gh: GitHubClient) -> tuple[list[tuple[str, int]], bool]:
    """Return ([(path, size), ...] for every file, truncated?)."""
    data = await gh.get_json(
        f"/repos/{meta.full_name}/git/trees/{meta.commit_sha}", params={"recursive": "1"}
    )
    files = [
        (item["path"], int(item.get("size") or 0))
        for item in data.get("tree", [])
        if item.get("type") == "blob"
    ]
    return files, bool(data.get("truncated"))


def is_test_path(path: str, rules: Rules) -> bool:
    lower = path.lower()
    return any(p.search(lower) for p in rules.test_patterns_ignore_case) or any(
        p.search(path) for p in rules.test_patterns_case_sensitive
    )


def is_secret_file(path: str, rules: Rules) -> bool:
    lower = path.lower()
    name = posixpath.basename(lower)
    if name in rules.safe_env_names:
        return False
    if any(d in rules.secret_ignored_dirs for d in lower.split("/")[:-1]):
        return False  # test fixtures / examples, not real secrets
    if name in rules.secret_file_names:
        return True
    if name.startswith(".env."):
        return True
    if lower.endswith(rules.secret_path_suffixes):
        return True
    return any(word in name for word in rules.secret_name_contains)


def summarize_tree(files: list[tuple[str, int]], truncated: bool, rules: Rules) -> TreeSummary:
    s = TreeSummary(truncated=truncated)
    marker_dirs: set[str] = set()
    artifacts: set[str] = set()

    for path, size in files:
        s.all_paths.add(path)
        parts = path.split("/")
        name = parts[-1]
        lower_name = name.lower()
        lower_dirs = [d.lower() for d in parts[:-1]]
        ext = posixpath.splitext(lower_name)[1]

        # Committed build folders / compiled files
        for d in lower_dirs:
            if d in rules.artifact_dirs:
                artifacts.add(d + "/")
                break
        if ext in rules.artifact_extensions:
            artifacts.add("*" + ext)

        if any(d in rules.ignored_dirs for d in lower_dirs):
            continue  # third-party / generated / build output: not the author's work

        s.visible_paths.append(path)

        if is_secret_file(path, rules):
            s.secret_files.append(path)

        if len(parts) == 1 and lower_name.startswith("readme"):
            s.has_readme = True
            if s.readme_path is None or ext in (".md", ".markdown", ""):
                s.readme_path = path

        if rules.is_manifest(name):
            s.manifests.append(path)
            if len(parts) == 1:
                s.root_has_manifest = True
        if name in rules.project_markers and len(parts) > 1:
            marker_dirs.add("/".join(parts[:-1]))

        if ext in rules.docs_extensions:
            s.docs_bytes += size
            continue

        if lower_name.endswith(rules.generated_suffixes):
            continue

        language = rules.ext_to_language.get(ext)
        if language is None:
            continue

        is_test = is_test_path(path, rules)
        s.source_files.append(SourceFile(path=path, size=size, language=language, is_test=is_test))
        s.code_bytes += size
        s.languages[language] = s.languages.get(language, 0) + size
        if is_test:
            s.test_file_count += 1
        if language == "Jupyter Notebook":
            s.notebook_bytes += size

    s.artifacts = sorted(artifacts)
    s.project_roots = _project_roots(marker_dirs, rules)
    return s


def _project_roots(marker_dirs: set[str], rules: Rules) -> list[str]:
    """Folders that look like separate projects (outside examples/, docs/, packages/, ...)."""
    candidates = sorted(
        (d for d in marker_dirs if not any(p.lower() in rules.multi_project_ignored_dirs for p in d.split("/"))),
        key=lambda d: (d.count("/"), d),
    )
    roots: list[str] = []
    for d in candidates:
        if not any(d == r or d.startswith(r + "/") for r in roots):
            roots.append(d)
    return roots


def check_files(meta: RepoMetadata, s: TreeSummary, rules: Rules) -> list[Finding]:
    limits = rules.limits
    findings: list[Finding] = []

    # ── Rejects ──────────────────────────────────────────────────────────────
    file_count = len(s.source_files)
    too_small = s.code_bytes < limits["min_code_bytes"] or file_count < limits["min_source_files"]
    if too_small:
        findings.append(Finding(
            code="too_small", severity=Severity.REJECT,
            message=(
                f"This repository has very little code ({file_count} code file{'s' if file_count != 1 else ''}, "
                f"{_kb(s.code_bytes)}), so there isn't enough to build a course from."
            ),
        ))
    elif s.docs_ratio > limits["max_docs_ratio"]:
        findings.append(Finding(
            code="mostly_docs", severity=Severity.REJECT,
            message=f"About {round(s.docs_ratio * 100)}% of this repository is documentation or text, not code.",
        ))

    name = meta.name.lower()
    topics = set(meta.topics)
    for rule in rules.name_rules:
        matched = any(p.search(name) for p in rule.patterns) or bool(topics & rule.topics)
        if not matched:
            continue
        if rule.only_if_docs_ratio_above is not None and s.docs_ratio <= rule.only_if_docs_ratio_above:
            continue
        findings.append(Finding(
            code=rule.id,
            severity=Severity.REJECT if rule.action == "reject" else Severity.WARN,
            message=rule.message,
        ))

    if not s.root_has_manifest and len(s.project_roots) >= limits["multi_project_min"]:
        examples = ", ".join(s.project_roots[:3])
        findings.append(Finding(
            code="multi_project", severity=Severity.REJECT,
            message=(
                f"This repository holds about {len(s.project_roots)} separate projects (e.g. {examples}). "
                "Please import a repository that contains a single project."
            ),
        ))

    # ── Warnings ─────────────────────────────────────────────────────────────
    if not s.has_readme:
        findings.append(Finding(
            code="no_readme", severity=Severity.WARN,
            message="There is no README, so the project's purpose and setup steps have to be figured out from the code.",
        ))
    if not s.has_tests:
        findings.append(Finding(
            code="no_tests", severity=Severity.WARN,
            message="No tests were found, so the course will not include testing lessons.",
        ))
    web_only = set(s.languages) <= {"HTML", "CSS", "JavaScript"}
    if not s.manifests and not web_only:
        findings.append(Finding(
            code="no_manifest", severity=Severity.WARN,
            message="No dependency file (like package.json or requirements.txt) was found, so setup steps may be unclear.",
        ))
    if s.secret_files:
        findings.append(Finding(
            code="secrets_committed", severity=Severity.WARN, private_only=True,
            message=(
                f"Files that may contain passwords or keys were committed (e.g. {s.secret_files[0]}). "
                "The course will stay private."
            ),
        ))
    if s.artifacts:
        findings.append(Finding(
            code="committed_artifacts", severity=Severity.WARN,
            message=f"Build or dependency files were committed ({', '.join(s.artifacts[:3])}). They will be ignored.",
        ))
    if file_count > limits["large_repo_source_files"] or s.code_bytes > limits["large_repo_code_bytes"]:
        findings.append(Finding(
            code="very_large", severity=Severity.WARN,
            message=f"This is a very large project ({file_count} code files), so the course will cover only its main parts.",
        ))
    if s.code_bytes and s.notebook_bytes / s.code_bytes > limits["notebook_heavy_ratio"]:
        findings.append(Finding(
            code="notebook_heavy", severity=Severity.WARN,
            message="Most of the code is in Jupyter notebooks, so the course will be notebook-based.",
        ))
    if s.truncated:
        findings.append(Finding(
            code="tree_truncated", severity=Severity.WARN,
            message="This repository is so large that GitHub returned only part of its file list, so only part of it was checked.",
        ))

    return findings


def _kb(size: int) -> str:
    return f"{size / 1024:.1f} KB" if size < 1024 * 1024 else f"{size / (1024 * 1024):.1f} MB"
