"""
app/schemas/response.py
────────────────────────
Pydantic response schemas — the final output of the analyzer pipeline.

The CapabilityProfile is the primary output consumed by downstream
curriculum generation systems.
"""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field

# ─── Internal pipeline enums (also used by stage modules) ────────────────────


class GateStatus(str, Enum):
    PASS = "pass"
    REJECT = "reject"
    FLAG = "flag"  # Passes but with non-fatal warnings


class ProjectType(str, Enum):
    WEB_APP = "web-app"
    BACKEND_API = "backend-api"
    CLI_TOOL = "cli-tool"
    LIBRARY = "library"
    DATA_SCIENCE = "data-science"
    UNKNOWN = "unknown"


class OverallTier(str, Enum):
    EXCELLENT = "excellent"  # weighted score ≥ 75
    GOOD = "good"  # weighted score ≥ 55
    FAIR = "fair"  # weighted score ≥ 35
    POOR = "poor"  # weighted score < 35


# ─── Sub-objects ─────────────────────────────────────────────────────────────


class ScoreBreakdown(BaseModel):
    engineering_discipline: int = Field(
        ...,
        ge=0,
        le=100,
        description="How well-engineered the repo is (tests, CI, linting, etc.)",
    )
    teachability: int = Field(
        ...,
        ge=0,
        le=100,
        description="How learner-friendly the structure and documentation are.",
    )
    effort_authenticity: int = Field(
        ...,
        ge=0,
        le=100,
        description="Proxy for real, sustained effort (commit count + span).",
    )
    learner_fit: int = Field(
        0,
        ge=0,
        le=100,
        description="How well the repo's concepts match the learner's stated goals.",
    )


class ComplexityInfo(BaseModel):
    loc_estimate: int = Field(
        ...,
        description="Rough lines-of-code estimate (file count × avg lines per file).",
    )
    top_level_modules: int = Field(
        ..., description="Number of top-level directories in the repo root."
    )
    primary_language: str


class FlagInfo(BaseModel):
    secrets_exposed: bool = Field(
        ..., description="True if .env or credential files were found committed."
    )
    committed_build_artifacts: bool = Field(
        ..., description="True if node_modules, __pycache__, or similar are committed."
    )
    license_spdx: str = Field(
        ..., description="SPDX identifier of the license, or 'NONE' if absent."
    )
    license_risk: Literal["none", "medium", "high"] = Field(
        ...,
        description="'high' = no license (all rights reserved); 'medium' = copyleft.",
    )
    last_push_days_ago: int


# ─── Top-level output ─────────────────────────────────────────────────────────


class CapabilityProfile(BaseModel):
    """
    The primary output of the analyzer pipeline.
    Stored in cache, returned to API consumers, and consumed by curriculum generation.
    """

    repo: str = Field(..., example="tiangolo/fastapi")
    scanned_at: str = Field(..., description="ISO 8601 UTC timestamp of the scan.")
    gate_result: GateStatus
    profile_type: ProjectType
    scores: ScoreBreakdown
    overall_tier: OverallTier
    capability_tags: list[str] = Field(
        ...,
        description="Concept/technology tags extracted from the repo (e.g. 'jwt-auth', 'postgres').",
        example=["rest-api", "jwt-auth", "postgres", "docker", "pytest-testing"],
    )
    complexity: ComplexityInfo
    flags: FlagInfo
    rationale: str = Field(
        ...,
        description="Short natural-language explanation of the repo's curriculum suitability.",
    )


# ─── API response envelope ───────────────────────────────────────────────────


class AnalyzeJobResponse(BaseModel):
    """Returned by both POST /analyze (queued) and GET /analyze/{job_id} (result)."""

    job_id: str
    status: Literal["queued", "processing", "complete", "failed"]
    result: CapabilityProfile | None = None
    reject_reason: str | None = Field(
        None, description="Populated when gate_result is 'reject'."
    )
    error: str | None = Field(
        None, description="Internal error message when status is 'failed'."
    )


# ─── Reject-only response (fast path) ────────────────────────────────────────


class RejectResponse(BaseModel):
    """Returned immediately when Stage A hard-rejects the repo (no job is queued)."""

    repo: str
    gate_result: Literal["reject"] = "reject"
    reject_reason: str
