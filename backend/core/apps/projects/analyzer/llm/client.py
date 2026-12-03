"""
Calls the LLM (via OpenRouter's OpenAI-compatible API) and returns parsed JSON.

- A new client is created per call, so it is safe across separate event loops
  (each Celery task runs its own `asyncio.run`).
- Every OpenRouter HTTP error is mapped to a typed exception from core.exceptions.
- Models sometimes wrap JSON in markdown fences or add text around it;
  `extract_json` handles that.
"""

from __future__ import annotations

import json
import re

import structlog
from openai import APIConnectionError, APIStatusError, APITimeoutError, AsyncOpenAI

from apps.projects.analyzer.core.config import settings
from apps.projects.analyzer.core.exceptions import (
    LLMAuthError,
    LLMBadRequestError,
    LLMEmptyResponseError,
    LLMError,
    LLMModelUnavailableError,
    LLMParseError,
    LLMQuotaExceededError,
    LLMRateLimitError,
)

log = structlog.get_logger()

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"


def extract_json(text: str) -> dict | None:
    """Parse a JSON object from model output, tolerating code fences and extra text."""
    if not text:
        return None
    text = text.strip()

    candidates = [text]
    fenced = re.sub(r"^```(?:json)?\s*", "", text, flags=re.MULTILINE)
    candidates.append(re.sub(r"\s*```$", "", fenced, flags=re.MULTILINE).strip())
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        candidates.append(match.group(0))

    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, dict):
            return parsed
    return None


def _map_status_error(exc: APIStatusError, model: str) -> LLMError:
    code = exc.status_code
    raw = exc.response.text if exc.response is not None else str(exc)
    preview = (raw or "")[:300]
    log.error("llm_api_error", status_code=code, model=model, body=preview)

    error_types = {
        429: (LLMRateLimitError, "The AI service is busy (rate limited)."),
        402: (LLMQuotaExceededError, "The AI service has run out of credits."),
        401: (LLMAuthError, "The AI service key (OPENROUTER_API_KEY) is invalid."),
        503: (LLMModelUnavailableError, f"The AI model '{model}' is temporarily unavailable."),
        400: (LLMBadRequestError, f"The AI service rejected the request for model '{model}'."),
    }
    cls, message = error_types.get(code, (LLMError, f"The AI service returned HTTP {code}."))
    return cls(f"{message} ({preview})", status_code=code, raw_body=raw)


async def request_json(
    system_prompt: str,
    user_prompt: str,
    *,
    max_tokens: int = 4000,
    temperature: float = 0.2,
) -> dict:
    """
    Send one chat request and return the JSON object the model answered with.

    Raises an LLMError subclass on any failure (caller decides how to fall back).
    """
    if not settings.openrouter_api_key:
        raise LLMAuthError("OPENROUTER_API_KEY is not set.")

    model = settings.llm_model
    client = AsyncOpenAI(
        api_key=settings.openrouter_api_key,
        base_url=OPENROUTER_BASE_URL,
        default_headers={"X-Title": "Project-M Repo Analyzer"},
        timeout=settings.llm_timeout_seconds,
        max_retries=1,
    )
    try:
        response = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=temperature,
            max_tokens=max_tokens,
            response_format={"type": "json_object"},
            # Reasoning models (e.g. gpt-oss) otherwise spend most tokens "thinking".
            extra_body={"reasoning": {"effort": "low"}},
        )
    except APIStatusError as exc:
        raise _map_status_error(exc, model) from exc
    except APITimeoutError as exc:
        raise LLMError(f"The AI service timed out after {settings.llm_timeout_seconds:.0f}s.") from exc
    except APIConnectionError as exc:
        raise LLMError(f"Could not connect to the AI service: {exc}") from exc
    finally:
        await client.close()

    choice = response.choices[0] if response.choices else None
    content = ((choice.message.content if choice else None) or "").strip()
    usage = response.usage.model_dump() if response.usage else None

    if not content:
        raise LLMEmptyResponseError(
            f"The AI returned an empty answer (finish_reason={getattr(choice, 'finish_reason', None)}).",
            status_code=200,
        )

    parsed = extract_json(content)
    if parsed is None:
        raise LLMParseError(
            f"The AI answer was not valid JSON: {content[:200]!r}", status_code=200, raw_body=content
        )

    log.info("llm_request_complete", model=model, usage=usage)
    return parsed
