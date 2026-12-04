"""Builder settings, read from backend/core/.env (same file as the rest of the backend)."""

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_CORE_DIR = Path(__file__).resolve().parents[3]  # .../backend/core

NIM_PREFIX = "nim:"


@dataclass(frozen=True)
class Provider:
    name: str
    base_url: str
    api_key: str
    key_name: str   # the .env setting that holds the key, for error messages
    model: str      # the model id this provider expects


# Which AI runs what (all free):
# - Curriculum builder: OpenRouter's free models first; when their limits run out, NVIDIA NIM.
# - Learning assistant: NVIDIA NIM only.
# Lists are tried in order; a model that hits its limit is skipped until the limit resets.
DEFAULT_MODELS = ",".join([
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-31b-it:free",
    "nvidia/nemotron-3.5-lightning:free",
    "nim:nvidia/nemotron-3-ultra-550b-a55b",
    "nim:nvidia/nemotron-3.5-lightning-30b-a3b",
])
# The assistant: a learner is waiting, so the fast ones first
DEFAULT_ASSISTANT_MODELS = ",".join([
    "nim:nvidia/nemotron-3.5-lightning-30b-a3b",
    "nim:minimaxai/minimax-m3.1-flash",
    "nim:nvidia/nemotron-3-ultra-550b-a55b",
])


def _split(value: str) -> list[str]:
    return [m.strip() for m in value.split(",") if m.strip()]


def is_free(model: str) -> bool:
    """NVIDIA NIM models are free; on OpenRouter only the ":free" variants are."""
    return model.startswith(NIM_PREFIX) or model.endswith(":free")


class BuilderSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_CORE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    openrouter_api_key: str = Field("")
    llm_base_url: str = Field("https://openrouter.ai/api/v1")
    # Tried in order. Only free models are ever used: paid names are dropped (see `models`).
    curriculum_llm_models: str = Field(DEFAULT_MODELS)
    # Free models are slow: one long answer can take 3-4 minutes
    curriculum_llm_timeout_seconds: float = Field(900.0)
    # How many characters of source code go into one "read the files" request
    curriculum_notes_batch_chars: int = Field(36000)
    # Second AI pass per module that checks the steps against the code and fixes wrong statements
    curriculum_review: bool = Field(True)
    # Learning assistant: NVIDIA NIM models only (see `assistant_models`)
    assistant_llm_models: str = Field(DEFAULT_ASSISTANT_MODELS)
    assistant_timeout_seconds: float = Field(120.0)

    # NVIDIA NIM (build.nvidia.com): free models, OpenAI-compatible. Use them as "nim:<model id>".
    nvidia_api_key: str = Field("")
    nvidia_base_url: str = Field("https://integrate.api.nvidia.com/v1")

    def provider_for(self, model: str) -> "Provider":
        """Which provider serves a model name in the lists above."""
        if model.startswith(NIM_PREFIX):
            return Provider("NVIDIA", self.nvidia_base_url, self.nvidia_api_key, "NVIDIA_API_KEY",
                            model[len(NIM_PREFIX):])
        return Provider("OpenRouter", self.llm_base_url, self.openrouter_api_key, "OPENROUTER_API_KEY", model)

    @property
    def models(self) -> list[str]:
        """Builder models: free ones only, so a typo in .env can never cost money."""
        return [m for m in _split(self.curriculum_llm_models) if is_free(m)] or _split(DEFAULT_MODELS)

    @property
    def assistant_models(self) -> list[str]:
        """Assistant models: NVIDIA NIM only."""
        chosen = [m for m in _split(self.assistant_llm_models) if m.startswith(NIM_PREFIX)]
        return chosen or _split(DEFAULT_ASSISTANT_MODELS)


@lru_cache
def get_settings() -> BuilderSettings:
    return BuilderSettings()
