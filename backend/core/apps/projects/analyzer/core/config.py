"""
app/core/config.py
──────────────────
Central settings object. All values are loaded from environment variables
(or from the .env file in the project root). No secrets are hardcoded.
"""

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",  # silently ignore any extra env vars
    )

    # ── GitHub ──────────────────────────────────────────────────────────────
    github_pat: str = Field("", description="GitHub Personal Access Token")

    # ── Redis ───────────────────────────────────────────────────────────────
    redis_url: str = Field("redis://127.0.0.1:6379/0")
    cache_ttl_seconds: int = Field(60 * 60 * 24 * 30)  # 30 days

    # ── LLM (OpenRouter) ────────────────────────────────────────────────────
    openrouter_api_key: str = Field("", description="OpenRouter API key")
    llm_model: str = Field("openai/gpt-oss-120b")

    # ── Pipeline thresholds ─────────────────────────────────────────────────
    stage_b_pass_threshold: int = Field(
        30, description="Min Stage B score to proceed to Stage C"
    )
    repo_min_disk_kb: int = Field(20)
    repo_max_disk_kb: int = Field(500_000)
    repo_max_inactivity_days: int = Field(730)  # ~24 months

    # ── Overall score thresholds ────────────────────────────────────────────
    score_accept_threshold: int = Field(60)  # ≥ 60 → "good" or "excellent"
    score_reject_threshold: int = Field(35)  # < 35 → "poor"

    # ── Scoring config ──────────────────────────────────────────────────────
    scoring_weights_path: str = Field("apps/projects/analyzer/config/scoring_weights.yaml")


# Module-level singleton — import this everywhere
settings = Settings()
