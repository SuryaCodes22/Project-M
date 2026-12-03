"""
Optional information about the learner, sent along with an analysis request.
"""

from typing import Literal

from pydantic import BaseModel, Field


class LearnerContext(BaseModel):
    """
    Optional context about the learner. When given, the AI uses it to judge
    difficulty and add learner-specific warnings. All fields are optional.
    """

    skill_level: Literal["beginner", "intermediate", "advanced"] | None = None
    goals: list[str] = Field(default_factory=list)
    preferred_language: str | None = None
