"""
app/scoring/profiles.py
────────────────────────
Project type detection and weight profile loading.

Project types determine which scoring weight matrix is used in Stage B.
Detecting the type from available signals (manifest files, topics, primary language)
ensures that a data science notebook isn't penalized for lacking a Dockerfile,
and a CLI tool isn't penalized for lacking frontend tests.
"""

from __future__ import annotations

import structlog
import yaml

from apps.projects.analyzer.schemas.response import ProjectType

log = structlog.get_logger()

# ── Manifest file → candidate project types ───────────────────────────────────
# Multiple types listed = this manifest is consistent with all of them.

MANIFEST_SIGNALS: dict[str, list[ProjectType]] = {
    "package.json": [
        ProjectType.WEB_APP,
        ProjectType.BACKEND_API,
        ProjectType.CLI_TOOL,
    ],
    "requirements.txt": [ProjectType.DATA_SCIENCE, ProjectType.BACKEND_API],
    "Pipfile": [ProjectType.DATA_SCIENCE, ProjectType.BACKEND_API],
    "pyproject.toml": [ProjectType.LIBRARY, ProjectType.BACKEND_API],
    "setup.py": [ProjectType.LIBRARY],
    "setup.cfg": [ProjectType.LIBRARY],
    "Cargo.toml": [ProjectType.CLI_TOOL, ProjectType.LIBRARY],
    "go.mod": [ProjectType.BACKEND_API, ProjectType.CLI_TOOL],
    "pom.xml": [ProjectType.BACKEND_API],
    "build.gradle": [ProjectType.BACKEND_API],
    "Gemfile": [ProjectType.WEB_APP, ProjectType.BACKEND_API],
    "composer.json": [ProjectType.WEB_APP, ProjectType.BACKEND_API],
}

# ── Repository topic → project type (higher confidence than manifest) ─────────

TOPIC_SIGNALS: dict[str, ProjectType] = {
    "web": ProjectType.WEB_APP,
    "webapp": ProjectType.WEB_APP,
    "react": ProjectType.WEB_APP,
    "nextjs": ProjectType.WEB_APP,
    "vue": ProjectType.WEB_APP,
    "angular": ProjectType.WEB_APP,
    "frontend": ProjectType.WEB_APP,
    "api": ProjectType.BACKEND_API,
    "rest-api": ProjectType.BACKEND_API,
    "fastapi": ProjectType.BACKEND_API,
    "django": ProjectType.BACKEND_API,
    "flask": ProjectType.BACKEND_API,
    "express": ProjectType.BACKEND_API,
    "backend": ProjectType.BACKEND_API,
    "microservice": ProjectType.BACKEND_API,
    "cli": ProjectType.CLI_TOOL,
    "command-line": ProjectType.CLI_TOOL,
    "terminal": ProjectType.CLI_TOOL,
    "machine-learning": ProjectType.DATA_SCIENCE,
    "deep-learning": ProjectType.DATA_SCIENCE,
    "data-science": ProjectType.DATA_SCIENCE,
    "nlp": ProjectType.DATA_SCIENCE,
    "jupyter": ProjectType.DATA_SCIENCE,
    "notebook": ProjectType.DATA_SCIENCE,
    "library": ProjectType.LIBRARY,
    "package": ProjectType.LIBRARY,
    "sdk": ProjectType.LIBRARY,
    "framework": ProjectType.LIBRARY,
}

# ── Primary language → type bias ──────────────────────────────────────────────

LANGUAGE_BIASES: dict[str, list[ProjectType]] = {
    "javascript": [ProjectType.WEB_APP],
    "typescript": [ProjectType.WEB_APP, ProjectType.BACKEND_API],
    "html": [ProjectType.WEB_APP],
    "python": [ProjectType.DATA_SCIENCE, ProjectType.BACKEND_API],
    "rust": [ProjectType.CLI_TOOL, ProjectType.LIBRARY],
    "go": [ProjectType.BACKEND_API, ProjectType.CLI_TOOL],
    "c": [ProjectType.CLI_TOOL, ProjectType.LIBRARY],
    "c++": [ProjectType.CLI_TOOL, ProjectType.LIBRARY],
    "java": [ProjectType.BACKEND_API, ProjectType.LIBRARY],
    "kotlin": [ProjectType.BACKEND_API],
    "ruby": [ProjectType.WEB_APP, ProjectType.BACKEND_API],
    "php": [ProjectType.WEB_APP, ProjectType.BACKEND_API],
    "shell": [ProjectType.CLI_TOOL],
    "r": [ProjectType.DATA_SCIENCE],
    "jupyter notebook": [ProjectType.DATA_SCIENCE],
}


def detect_project_type(
    primary_language: str | None,
    file_names: set[str],
    topics: list[str],
) -> ProjectType:
    """
    Vote-based project type detection.

    Each signal source contributes votes:
      - Manifest file present: 1 vote per matching type
      - Repository topic:      2 votes (higher confidence)
      - Primary language:      1 vote per matching type

    The type with the most votes wins. Ties default to UNKNOWN.

    Args:
        primary_language: GitHub's detected primary language (e.g. "Python")
        file_names:       Flat set of all filenames in the repo tree
        topics:           List of repository topic names

    Returns:
        ProjectType enum value
    """
    votes: dict[ProjectType, int] = {t: 0 for t in ProjectType}

    # Manifest signals
    for manifest, types in MANIFEST_SIGNALS.items():
        if manifest in file_names:
            for t in types:
                votes[t] += 1

    # Topic signals (highest confidence)
    for topic in topics:
        ptype = TOPIC_SIGNALS.get(topic.lower().strip())
        if ptype:
            votes[ptype] += 2

    # Language bias
    lang = (primary_language or "").lower()
    for lang_key, types in LANGUAGE_BIASES.items():
        if lang_key in lang:
            for t in types:
                votes[t] += 1
            break

    # Remove UNKNOWN from competition
    votes.pop(ProjectType.UNKNOWN, None)

    if not any(v > 0 for v in votes.values()):
        log.debug(
            "project_type_detection_unknown", language=primary_language, topics=topics
        )
        return ProjectType.UNKNOWN

    best = max(votes, key=lambda k: votes[k])
    log.debug("project_type_detected", type=best.value, votes=dict(votes))
    return best


def load_weight_profile(project_type: ProjectType, weights_path: str) -> dict[str, int]:
    """
    Load the scoring weight matrix for the given project type from YAML.

    Falls back to the 'unknown' profile if the type is not in the config file.

    Args:
        project_type: Detected ProjectType enum value
        weights_path: Path to scoring_weights.yaml

    Returns:
        Dict mapping check name → max points for this project type.
    """
    with open(weights_path, "r") as f:
        all_weights: dict = yaml.safe_load(f)

    profile = all_weights.get(project_type.value)
    if profile is None:
        log.warning(
            "weight_profile_not_found", type=project_type.value, falling_back="unknown"
        )
        profile = all_weights.get("unknown", {})

    return profile
