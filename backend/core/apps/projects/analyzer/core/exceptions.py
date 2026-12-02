"""
app/core/exceptions.py
───────────────────────
All custom exception classes for the analyzer pipeline.
Keeping them here avoids circular imports across pipeline stages.
"""


class InvalidRepoURLError(ValueError):
    """Raised when the submitted GitHub URL cannot be parsed or contains invalid characters."""


class GateRejectError(Exception):
    """Raised by Stage A when a repo hard-fails a gate condition."""

    def __init__(self, reason: str):
        self.reason = reason
        super().__init__(reason)


class RateLimitError(Exception):
    """Raised by the GitHub client when the API rate limit is hit (403 response)."""

    def __init__(self, message: str, reset_at: str | None = None):
        self.reset_at = reset_at
        super().__init__(message)


class GitHubAPIError(Exception):
    """Raised for any non-rate-limit GitHub API error (4xx / 5xx)."""

    def __init__(self, message: str, status_code: int | None = None):
        self.status_code = status_code
        super().__init__(message)


class PipelineError(Exception):
    """Raised when the pipeline encounters an unrecoverable internal error."""


class CacheError(Exception):
    """Raised on Redis connection or serialization failures."""


class LLMError(Exception):
    """
    Base class for all LLM-related errors.
    Always carries a human-readable `message` and an optional `status_code`
    from the HTTP response so callers can decide how to handle/log it.
    """

    def __init__(
        self, message: str, status_code: int | None = None, raw_body: str | None = None
    ):
        self.status_code = status_code
        self.raw_body = raw_body  # raw response text for debugging
        super().__init__(message)


class LLMRateLimitError(LLMError):
    """
    HTTP 429 — OpenRouter rate limit hit.
    Free models have per-minute and per-day request limits.
    The pipeline will fall back to rule-based rationale when this is raised.
    """


class LLMQuotaExceededError(LLMError):
    """
    HTTP 402 — Insufficient OpenRouter credits.
    Distinct from a rate limit: credits are fully exhausted, not just throttled.
    """


class LLMAuthError(LLMError):
    """
    HTTP 401 — Invalid or missing OpenRouter API key.
    Configuration error — will not resolve by retrying.
    """


class LLMModelUnavailableError(LLMError):
    """
    HTTP 503 — The requested model is temporarily unavailable on OpenRouter.
    Free models (like google/gemma-4-31b-it:free) can go offline during high demand.
    """


class LLMBadRequestError(LLMError):
    """
    HTTP 400 — Malformed request (bad model name, invalid parameters, prompt too long).
    Usually indicates a configuration or prompt bug, not a transient failure.
    """


class LLMParseError(LLMError):
    """
    The LLM returned a non-JSON response or a response missing required keys.
    The raw output is stored in `raw_body` for inspection.
    Free models occasionally produce markdown-fenced JSON or plain text instead
    of a bare JSON object — this error triggers the JSON extraction fallback.
    """


class LLMEmptyResponseError(LLMError):
    """
    The LLM returned a valid HTTP 200 but with empty or null content.
    Can happen when the model is overloaded or the prompt triggers a safety filter.
    """
