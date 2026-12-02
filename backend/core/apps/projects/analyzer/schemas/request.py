"""
app/schemas/request.py
───────────────────────
Pydantic request schemas for the /analyze endpoint.
"""

from typing import Literal

from pydantic import BaseModel, Field, field_validator


class LearnerContext(BaseModel):
    """
    Optional context about the learner, used for learner-fit scoring (Phase 3).
    All fields are optional — the pipeline degrades gracefully when absent.
    """

    skill_level: Literal["beginner", "intermediate", "advanced"] | None = None
    goals: list[str] = Field(
        default_factory=list,
        description="List of concepts or topics the learner wants to study.",
        example=["REST API design", "JWT authentication", "database migrations"],
    )
    preferred_language: str | None = Field(
        None,
        description="Learner's preferred programming language.",
        example="Python",
    )


class AnalyzeRequest(BaseModel):
    """Request body for POST /api/v1/analyze"""

    repo_url: str = Field(
        ...,
        description="GitHub repository URL or owner/repo slug.",
        example="https://github.com/tiangolo/fastapi",
    )
    learner_context: LearnerContext | None = Field(
        None,
        description="Optional learner preferences for learner-fit scoring.",
    )

    @field_validator("repo_url")
    @classmethod
    def repo_url_not_empty(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("repo_url cannot be empty.")
        return v.strip()
