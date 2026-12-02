"""
app/scoring/learner_fit.py
───────────────────────────
Concept tag extraction from dependency manifests (Phase 1-3 implementation).

Phase 1-3: Keyword/tag matching against a curated taxonomy.
Phase 4+:  Upgrade to embedding similarity for more accurate matching.

The concept tags extracted here feed into:
  1. The capability profile's `capability_tags` field
  2. The learner_fit score computation in the scoring engine
"""

from __future__ import annotations

import json

import structlog

log = structlog.get_logger()

# ── Dependency name → concept tag ─────────────────────────────────────────────
# This is the core taxonomy. Add entries here as new stacks emerge.

DEPENDENCY_TAG_MAP: dict[str, str] = {
    # ── Authentication ──────────────────────────────────────────────────────
    "jsonwebtoken": "jwt-auth",
    "pyjwt": "jwt-auth",
    "python-jose": "jwt-auth",
    "passport": "oauth",
    "passport-jwt": "jwt-auth",
    "passport-local": "auth",
    "bcrypt": "auth",
    "bcryptjs": "auth",
    "passlib": "auth",
    "argon2-cffi": "auth",
    "django-allauth": "oauth",
    "authlib": "oauth",
    # ── Databases / ORM ─────────────────────────────────────────────────────
    "sequelize": "orm",
    "typeorm": "orm",
    "prisma": "orm",
    "sqlalchemy": "orm",
    "tortoise-orm": "orm",
    "peewee": "orm",
    "alembic": "database-migrations",
    "django-migrations": "database-migrations",
    "flyway": "database-migrations",
    "mongoose": "mongodb",
    "motor": "mongodb",
    "pg": "postgres",
    "psycopg2": "postgres",
    "psycopg": "postgres",
    "asyncpg": "postgres",
    "pymysql": "mysql",
    "mysql2": "mysql",
    "better-sqlite3": "sqlite",
    "redis": "redis-caching",
    "aioredis": "redis-caching",
    "elasticsearch-py": "elasticsearch",
    "elasticsearch": "elasticsearch",
    "pymongo": "mongodb",
    # ── Testing ─────────────────────────────────────────────────────────────
    "jest": "jest-testing",
    "vitest": "vitest-testing",
    "mocha": "mocha-testing",
    "chai": "mocha-testing",
    "cypress": "e2e-testing",
    "playwright": "e2e-testing",
    "pytest": "pytest-testing",
    "unittest": "pytest-testing",
    "factory-boy": "pytest-testing",
    "hypothesis": "property-testing",
    # ── Deployment / DevOps ──────────────────────────────────────────────────
    "docker": "docker",
    "kubernetes": "kubernetes",
    # ── State management ─────────────────────────────────────────────────────
    "redux": "redux-state",
    "@reduxjs/toolkit": "redux-state",
    "zustand": "state-management",
    "mobx": "state-management",
    "recoil": "state-management",
    "jotai": "state-management",
    "pinia": "state-management",
    "vuex": "state-management",
    # ── HTTP / API ────────────────────────────────────────────────────────────
    "axios": "http-client",
    "httpx": "http-client",
    "requests": "http-client",
    "aiohttp": "http-client",
    "express": "express-api",
    "fastapi": "fastapi",
    "django": "django",
    "flask": "flask",
    "nestjs": "nestjs",
    "@nestjs/core": "nestjs",
    "hono": "rest-api",
    "koa": "rest-api",
    "gin-gonic/gin": "rest-api",
    "labstack/echo": "rest-api",
    # ── Frontend frameworks ───────────────────────────────────────────────────
    "react": "react",
    "react-dom": "react",
    "vue": "vue",
    "angular": "angular",
    "@angular/core": "angular",
    "svelte": "svelte",
    "solid-js": "solidjs",
    "next": "nextjs",
    "nuxt": "nuxtjs",
    "remix": "remix",
    "gatsby": "gatsby",
    # ── Data science / ML ────────────────────────────────────────────────────
    "numpy": "numpy",
    "pandas": "pandas",
    "scikit-learn": "machine-learning",
    "sklearn": "machine-learning",
    "tensorflow": "deep-learning",
    "torch": "deep-learning",
    "transformers": "llm-fine-tuning",
    "langchain": "llm-applications",
    "openai": "openai-api",
    "matplotlib": "data-visualization",
    "seaborn": "data-visualization",
    "plotly": "data-visualization",
    # ── Message queues ────────────────────────────────────────────────────────
    "celery": "task-queues",
    "rq": "task-queues",
    "dramatiq": "task-queues",
    "bullmq": "task-queues",
    "bull": "task-queues",
    "amqplib": "message-queue",
    "pika": "message-queue",
    # ── GraphQL ───────────────────────────────────────────────────────────────
    "graphene": "graphql",
    "strawberry-graphql": "graphql",
    "graphql": "graphql",
    "@apollo/server": "graphql",
    "apollo-server": "graphql",
    # ── WebSockets ────────────────────────────────────────────────────────────
    "socket.io": "websockets",
    "ws": "websockets",
    "websockets": "websockets",
    # ── File storage / cloud ─────────────────────────────────────────────────
    "boto3": "aws-s3",
    "botocore": "aws",
    "@aws-sdk/client-s3": "aws-s3",
    "google-cloud-storage": "gcs",
    "azure-storage-blob": "azure-storage",
}


def extract_concept_tags_from_manifest(
    manifest_content: str,
    manifest_filename: str,
) -> list[str]:
    """
    Parse a dependency manifest file and extract concept tags.

    Supported manifest types:
      - package.json (npm/yarn)
      - requirements.txt (pip)
      - Pipfile (pipenv)
      - pyproject.toml (poetry/flit/hatch)
      - Cargo.toml (Rust — basic)

    Args:
        manifest_content: Raw text content of the manifest file
        manifest_filename: Filename to determine the parser to use

    Returns:
        Deduplicated list of concept tag strings.
    """
    tags: set[str] = set()

    try:
        if manifest_filename == "package.json":
            tags.update(_parse_package_json(manifest_content))
        elif manifest_filename in ("requirements.txt",):
            tags.update(_parse_requirements_txt(manifest_content))
        elif manifest_filename == "Pipfile":
            tags.update(_parse_pipfile(manifest_content))
        elif manifest_filename == "pyproject.toml":
            tags.update(_parse_pyproject_toml(manifest_content))
        elif manifest_filename == "Cargo.toml":
            tags.update(_parse_cargo_toml(manifest_content))
    except Exception as e:
        log.warning("manifest_parse_error", filename=manifest_filename, error=str(e))

    return sorted(tags)


def _normalize_dep_name(name: str) -> str:
    """Normalize dependency name for lookup."""
    return name.lower().strip().lstrip("@").split("/")[-1]


def _lookup_tag(dep_name: str) -> str | None:
    """Look up a normalized dep name in the taxonomy map."""
    norm = dep_name.lower().strip()
    if norm in DEPENDENCY_TAG_MAP:
        return DEPENDENCY_TAG_MAP[norm]
    # Try without version specifiers
    base = norm.split("[")[0].split("==")[0].split(">=")[0].split(">")[0].strip()
    return DEPENDENCY_TAG_MAP.get(base)


def _parse_package_json(content: str) -> set[str]:
    tags: set[str] = set()
    data = json.loads(content)
    all_deps = list(data.get("dependencies", {}).keys()) + list(
        data.get("devDependencies", {}).keys()
    )
    for dep in all_deps:
        tag = _lookup_tag(dep)
        if tag:
            tags.add(tag)
    return tags


def _parse_requirements_txt(content: str) -> set[str]:
    tags: set[str] = set()
    for line in content.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or line.startswith("-"):
            continue
        pkg = line.split("==")[0].split(">=")[0].split(">")[0].split("[")[0].strip()
        tag = _lookup_tag(pkg)
        if tag:
            tags.add(tag)
    return tags


def _parse_pipfile(content: str) -> set[str]:
    """Minimal Pipfile parser (TOML-like, but we use line-by-line for simplicity)."""
    tags: set[str] = set()
    in_packages_section = False
    for line in content.splitlines():
        stripped = line.strip()
        if stripped.startswith("[packages]") or stripped.startswith("[dev-packages]"):
            in_packages_section = True
            continue
        if stripped.startswith("[") and in_packages_section:
            in_packages_section = False
            continue
        if in_packages_section and "=" in stripped:
            pkg = stripped.split("=")[0].strip().strip('"').strip("'")
            tag = _lookup_tag(pkg)
            if tag:
                tags.add(tag)
    return tags


def _parse_pyproject_toml(content: str) -> set[str]:
    """Basic pyproject.toml parser for dependencies."""
    tags: set[str] = set()
    in_deps = False
    for line in content.splitlines():
        stripped = line.strip()
        if "dependencies" in stripped and stripped.endswith("]"):
            in_deps = True
            continue
        if in_deps and stripped.startswith("["):
            in_deps = False
            continue
        if in_deps or (stripped.startswith('"') or stripped.startswith("'")):
            # Inline dep strings like "fastapi>=0.110", "pytest"
            dep = (
                stripped.strip('",')
                .split(">=")[0]
                .split(">")[0]
                .split("[")[0]
                .strip("'\"")
            )
            if dep:
                tag = _lookup_tag(dep)
                if tag:
                    tags.add(tag)
    return tags


def _parse_cargo_toml(content: str) -> set[str]:
    """Minimal Cargo.toml parser."""
    tags: set[str] = set()
    in_deps = False
    for line in content.splitlines():
        stripped = line.strip()
        if stripped in ("[dependencies]", "[dev-dependencies]", "[build-dependencies]"):
            in_deps = True
            continue
        if stripped.startswith("[") and in_deps:
            in_deps = False
            continue
        if in_deps and "=" in stripped:
            pkg = stripped.split("=")[0].strip()
            tag = _lookup_tag(pkg)
            if tag:
                tags.add(tag)
    return tags
