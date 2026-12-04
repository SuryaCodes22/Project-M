"""Builder settings, read from backend/core/.env (same file as the rest of the backend)."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_CORE_DIR = Path(__file__).resolve().parents[3]  # .../backend/core

DEFAULT_MODELS = "nvidia/nemotron-3-ultra-550b-a55b:free,google/gemma-4-31b-it:free"


class BuilderSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_CORE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    openrouter_api_key: str = Field("")
    llm_base_url: str = Field("https://openrouter.ai/api/v1")
    # Tried in order; free models only (":free"). Change in .env when OpenRouter's free list changes.
    curriculum_llm_models: str = Field(DEFAULT_MODELS)
    # Free models are slow: one long answer can take 3-4 minutes
    curriculum_llm_timeout_seconds: float = Field(900.0)
    # How many characters of source code go into one "read the files" request
    curriculum_notes_batch_chars: int = Field(36000)

    @property
    def models(self) -> list[str]:
        return [m.strip() for m in self.curriculum_llm_models.split(",") if m.strip()]


@lru_cache
def get_settings() -> BuilderSettings:
    return BuilderSettings()
