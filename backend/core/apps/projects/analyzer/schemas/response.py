"""
The analyzer's output format.

`AnalysisResult` is what gets saved in RepoAnalysis.result, shown in the UI,
and (later) used as the input for curriculum generation.
"""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field


class Verdict(str, Enum):
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"


class Visibility(str, Enum):
    PUBLIC = "PUBLIC"              # licensed: a course may be shared with everyone
    PRIVATE_ONLY = "PRIVATE_ONLY"  # no license / secrets: only the user who imported it


class Severity(str, Enum):
    REJECT = "reject"
    WARN = "warn"


class Difficulty(str, Enum):
    BEGINNER = "beginner"
    INTERMEDIATE = "intermediate"
    ADVANCED = "advanced"


class Finding(BaseModel):
    """One check result, e.g. 'No tests' (warn) or 'Too small' (reject)."""

    code: str
    severity: Severity
    message: str
    private_only: bool = False  # True → the course must stay private


class Feature(BaseModel):
    name: str
    files: list[str] = Field(default_factory=list)


class AIReview(BaseModel):
    """The AI's answer after it has been cleaned and checked."""

    summary: str = ""
    concepts: list[str] = Field(default_factory=list)
    technologies: list[str] = Field(default_factory=list)
    difficulty: Difficulty | None = None
    main_features: list[Feature] = Field(default_factory=list)
    teachable: bool | None = None
    reason: str = ""
    warnings: list[str] = Field(default_factory=list)


class RepoFacts(BaseModel):
    """Plain facts about the repo, shown to the user and kept for later steps."""

    description: str = ""
    default_branch: str = ""
    license: str = "NONE"
    stars: int = 0
    is_fork: bool = False
    parent: str | None = None
    archived: bool = False
    last_push_days_ago: int | None = None
    languages: dict[str, float] = Field(default_factory=dict)  # language → % of code
    source_files: int = 0
    code_kb: int = 0
    has_readme: bool = False
    has_tests: bool = False
    manifests: list[str] = Field(default_factory=list)


class AnalysisResult(BaseModel):
    repo: str                                   # "owner/name"
    url: str
    commit_sha: str | None = None
    analyzed_at: str
    analyzer_version: str

    verdict: Verdict
    visibility: Visibility
    reject_reasons: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    findings: list[Finding] = Field(default_factory=list)

    summary: str = ""
    concepts: list[str] = Field(default_factory=list)
    technologies: list[str] = Field(default_factory=list)
    difficulty: Difficulty | None = None
    main_features: list[Feature] = Field(default_factory=list)

    ai_review_used: bool = False
    key_files_reviewed: list[str] = Field(default_factory=list)
    facts: RepoFacts = Field(default_factory=RepoFacts)
