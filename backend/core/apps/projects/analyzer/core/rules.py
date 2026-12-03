"""
Loads config/rules.yaml once and gives typed, pre-compiled access to it.

Usage:
    from apps.projects.analyzer.core.rules import get_rules
    rules = get_rules()
    rules.limits["min_code_bytes"]
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

import yaml

from apps.projects.analyzer.core.config import settings


@dataclass(frozen=True)
class NameRule:
    id: str
    action: str  # "reject" | "warn"
    message: str
    patterns: tuple[re.Pattern, ...]
    topics: frozenset[str]
    only_if_docs_ratio_above: float | None = None


@dataclass(frozen=True)
class Rules:
    version: str
    limits: dict
    ext_to_language: dict[str, str]
    non_key_languages: frozenset[str]
    docs_extensions: frozenset[str]
    ignored_dirs: frozenset[str]
    generated_suffixes: tuple[str, ...]
    artifact_dirs: frozenset[str]
    artifact_extensions: frozenset[str]
    manifest_files: frozenset[str]
    manifest_suffixes: tuple[str, ...]
    project_markers: frozenset[str]
    multi_project_ignored_dirs: frozenset[str]
    test_patterns_ignore_case: tuple[re.Pattern, ...]
    test_patterns_case_sensitive: tuple[re.Pattern, ...]
    secret_file_names: frozenset[str]
    secret_path_suffixes: tuple[str, ...]
    secret_name_contains: tuple[str, ...]
    safe_env_names: frozenset[str]
    secret_ignored_dirs: frozenset[str]
    copyleft_license_prefixes: tuple[str, ...]
    name_rules: tuple[NameRule, ...]
    entry_point_names: tuple[str, ...]
    entry_point_suffixes: tuple[str, ...]
    core_keywords: dict[str, int]
    key_file_skip_names: frozenset[str]
    key_file_skip_patterns: tuple[re.Pattern, ...] = field(default=())

    def is_manifest(self, file_name: str) -> bool:
        return file_name in self.manifest_files or file_name.lower().endswith(self.manifest_suffixes)


def _lower_set(values) -> frozenset[str]:
    return frozenset(str(v).lower() for v in (values or []))


def build_rules(raw: dict) -> Rules:
    """Turn the parsed YAML dict into a Rules object (separate from file loading so tests can use it)."""
    ext_to_language: dict[str, str] = {}
    for language, extensions in (raw.get("languages") or {}).items():
        for ext in extensions:
            ext_to_language[str(ext).lower()] = language

    name_rules = tuple(
        NameRule(
            id=r["id"],
            action=r["action"],
            message=r["message"],
            patterns=tuple(re.compile(p, re.IGNORECASE) for p in r.get("patterns", [])),
            topics=_lower_set(r.get("topics")),
            only_if_docs_ratio_above=r.get("only_if_docs_ratio_above"),
        )
        for r in raw.get("name_rules", [])
    )

    manifest_files = frozenset(raw.get("manifest_files", []))

    return Rules(
        version=str(raw.get("version", "0")),
        limits=dict(raw.get("limits", {})),
        ext_to_language=ext_to_language,
        non_key_languages=frozenset(raw.get("non_key_languages", [])),
        docs_extensions=_lower_set(raw.get("docs_extensions")),
        ignored_dirs=_lower_set(raw.get("ignored_dirs")),
        generated_suffixes=tuple(s.lower() for s in raw.get("generated_suffixes", [])),
        artifact_dirs=_lower_set(raw.get("artifact_dirs")),
        artifact_extensions=_lower_set(raw.get("artifact_extensions")),
        manifest_files=manifest_files,
        manifest_suffixes=tuple(s.lower() for s in raw.get("manifest_suffixes", [])),
        project_markers=manifest_files | frozenset(raw.get("extra_project_markers", [])),
        multi_project_ignored_dirs=_lower_set(raw.get("multi_project_ignored_dirs")),
        test_patterns_ignore_case=tuple(
            re.compile(p) for p in raw.get("test_patterns_ignore_case", [])
        ),
        test_patterns_case_sensitive=tuple(
            re.compile(p) for p in raw.get("test_patterns_case_sensitive", [])
        ),
        secret_file_names=_lower_set(raw.get("secret_file_names")),
        secret_path_suffixes=tuple(s.lower() for s in raw.get("secret_path_suffixes", [])),
        secret_name_contains=tuple(s.lower() for s in raw.get("secret_name_contains", [])),
        safe_env_names=_lower_set(raw.get("safe_env_names")),
        secret_ignored_dirs=_lower_set(raw.get("secret_ignored_dirs")),
        copyleft_license_prefixes=tuple(
            s.upper() for s in raw.get("copyleft_license_prefixes", [])
        ),
        name_rules=name_rules,
        entry_point_names=tuple(s.lower() for s in raw.get("entry_point_names", [])),
        entry_point_suffixes=tuple(s.lower() for s in raw.get("entry_point_suffixes", [])),
        core_keywords={str(k).lower(): int(v) for k, v in (raw.get("core_keywords") or {}).items()},
        key_file_skip_names=_lower_set(raw.get("key_file_skip_names")),
        key_file_skip_patterns=tuple(
            re.compile(p, re.IGNORECASE) for p in raw.get("key_file_skip_patterns", [])
        ),
    )


def load_rules(path: Path) -> Rules:
    with open(path, encoding="utf-8") as f:
        return build_rules(yaml.safe_load(f) or {})


@lru_cache(maxsize=1)
def get_rules() -> Rules:
    return load_rules(settings.rules_file)
