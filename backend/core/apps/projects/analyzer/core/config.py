"""
Analyzer settings, loaded from environment variables or backend/core/.env.

The .env path is absolute, so it is found no matter which folder Django or
Celery was started from.
"""

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ANALYZER_DIR = Path(__file__).resolve().parents[1]   # .../apps/projects/analyzer
BACKEND_CORE_DIR = Path(__file__).resolve().parents[4]  # .../backend/core


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_CORE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # GitHub: optional. Without a token GitHub allows only 60 requests/hour.
    github_pat: str = Field("", description="GitHub Personal Access Token")

    # LLM for the repo review. A paid OpenRouter model (one short call per analysis, a fraction
    # of a cent). "nim:<model>" would run it on NVIDIA NIM instead (free, NVIDIA_API_KEY).
    openrouter_api_key: str = Field("", description="OpenRouter API key")
    llm_model: str = Field("openai/gpt-oss-120b")
    llm_timeout_seconds: float = Field(90.0)

    # Rules file (limits, lookup lists). Relative paths are resolved from the analyzer folder.
    analyzer_rules_path: str = Field("config/rules.yaml")

    @property
    def rules_file(self) -> Path:
        path = Path(self.analyzer_rules_path)
        return path if path.is_absolute() else ANALYZER_DIR / path


settings = Settings()
