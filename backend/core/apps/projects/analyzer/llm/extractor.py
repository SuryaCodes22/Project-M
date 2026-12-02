"""
app/llm/extractor.py
─────────────────────
LLM-powered concept extraction and rationale generation via OpenRouter.

Model: google/gemma-4-31b-it:free (free tier, no billing required)

Error handling strategy:
  - Every OpenRouter HTTP error code is caught and mapped to a specific exception subclass.
  - Free models occasionally return non-JSON or markdown-wrapped JSON — we have a robust
    fallback parser (regex extraction) before giving up and raising LLMParseError.
  - All errors are logged with full context: status code, raw body, model name, repo.
  - Callers (Stage C) catch these typed exceptions and fall back gracefully.

Known quirks of google/gemma-4-31b-it:free on OpenRouter:
  - Does NOT reliably honor `response_format={"type": "json_object"}` — we send
    it anyway (some providers respect it) but always apply the JSON-extraction fallback.
  - Subject to per-minute rate limits on the free tier (HTTP 429).
  - Can go temporarily unavailable under high load (HTTP 503).
  - Maximum context ~8K tokens — our prompt is well within that at ~1000 tokens.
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

# ── OpenRouter client ─────────────────────────────────────────────────────────
# OpenRouter exposes an OpenAI-compatible REST API.
# The only differences are the base_url and the two required HTTP headers.
_client = AsyncOpenAI(
    api_key=settings.openrouter_api_key,
    base_url="https://openrouter.ai/api/v1",
    default_headers={
        "HTTP-Referer": "https://github-analyzer.local",  # OpenRouter requires this
        "X-Title": "GitHub Repo Analyzer",  # Shown in your OpenRouter dashboard
    },
    timeout=60.0,  # free models can be slow under load
)

# ── Prompts ───────────────────────────────────────────────────────────────────

SYSTEM_PROMPT = (
    "You are a technical curriculum designer who analyzes GitHub repositories. "
    "Given repository metadata, extract structured information to help educators "
    "build learning curricula from this codebase. "
    "Always respond with a single valid JSON object and nothing else."
)

USER_PROMPT_TEMPLATE = """\
Analyze this GitHub repository and extract curriculum-relevant information.

Repository: {repo}
Primary Language: {language}
GitHub Topics: {topics}
Already-detected dependency tags: {dep_tags}

README (first 2000 characters):
---
{readme_excerpt}
---

Your response MUST be a single JSON object with exactly these two keys:

{{
  "concept_tags": ["tag1", "tag2", ...],
  "rationale": "2-3 sentence explanation here."
}}

Rules for concept_tags (max 10 items):
- Use lowercase-hyphenated format: e.g. "jwt-auth", "rest-api", "postgres", "docker"
- Include all dep_tags listed above plus any additional concepts from the README
- Only include tags for things clearly present in the codebase

Rules for rationale:
- 2-3 sentences
- Describe what a learner would study from this repo
- Mention any caveats (e.g. outdated stack, no tests, poor documentation)

Respond with only the JSON object. No markdown. No code fences. No explanation.\
"""

# ── JSON extraction helpers ───────────────────────────────────────────────────


def _extract_json_from_text(text: str) -> dict | None:
    """
    Robust JSON extractor for LLM responses that may wrap JSON in markdown fences
    or include preamble text.

    Tries in order:
    1. Direct JSON parse (happy path — model was well-behaved)
    2. Strip markdown code fences (```json ... ```) then parse
    3. Find the first {...} block with a regex and parse it

    Returns the parsed dict, or None if all attempts fail.
    """
    if not text:
        return None

    text = text.strip()

    # Attempt 1: direct parse
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass

    # Attempt 2: strip markdown code fences
    # Handles: ```json\n{...}\n``` or ```\n{...}\n```
    fenced = re.sub(r"^```(?:json)?\s*", "", text, flags=re.MULTILINE)
    fenced = re.sub(r"\s*```$", "", fenced, flags=re.MULTILINE).strip()
    try:
        return json.loads(fenced)
    except json.JSONDecodeError:
        pass

    # Attempt 3: regex-find first {...} block in the response
    # Handles preamble text like "Here is the JSON:\n{...}"
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        try:
            return json.loads(match.group(0))
        except json.JSONDecodeError:
            pass

    return None


# ── Status code → exception mapper ───────────────────────────────────────────


def _map_status_error(exc: APIStatusError, model: str) -> LLMError:
    """
    Convert an openai.APIStatusError into the appropriate typed LLMError subclass.

    OpenRouter-specific status codes:
      400 — Bad request (invalid model name, malformed parameters, prompt too long)
      401 — Invalid API key
      402 — Insufficient credits (free quota exhausted)
      429 — Rate limit (per-minute or per-day throttle)
      503 — Model temporarily unavailable (common on free tier during high load)
    """
    code = exc.status_code
    raw_body = exc.response.text if exc.response else str(exc)
    # Truncate raw body for log readability
    raw_preview = raw_body[:400] if raw_body else "(no body)"

    log.error(
        "openrouter_api_error",
        status_code=code,
        model=model,
        raw_body=raw_preview,
        error_type=type(exc).__name__,
    )

    if code == 429:
        return LLMRateLimitError(
            f"OpenRouter rate limit hit (HTTP 429) for model '{model}'. "
            f"Free models have per-minute/per-day limits. "
            f"Pipeline will fall back to rule-based rationale. "
            f"OpenRouter response: {raw_preview}",
            status_code=code,
            raw_body=raw_body,
        )
    elif code == 402:
        return LLMQuotaExceededError(
            f"OpenRouter credits exhausted (HTTP 402). "
            f"Check your balance at openrouter.ai/credits. "
            f"OpenRouter response: {raw_preview}",
            status_code=code,
            raw_body=raw_body,
        )
    elif code == 401:
        return LLMAuthError(
            f"OpenRouter API key is invalid or missing (HTTP 401). "
            f"Check OPENROUTER_API_KEY in your .env file. "
            f"OpenRouter response: {raw_preview}",
            status_code=code,
            raw_body=raw_body,
        )
    elif code == 503:
        return LLMModelUnavailableError(
            f"Model '{model}' is temporarily unavailable on OpenRouter (HTTP 503). "
            f"This is common for free models under high load. "
            f"OpenRouter response: {raw_preview}",
            status_code=code,
            raw_body=raw_body,
        )
    elif code == 400:
        return LLMBadRequestError(
            f"OpenRouter rejected the request (HTTP 400). "
            f"Possible causes: invalid model name '{model}', prompt too long, "
            f"or unsupported parameters. "
            f"OpenRouter response: {raw_preview}",
            status_code=code,
            raw_body=raw_body,
        )
    else:
        return LLMError(
            f"OpenRouter returned unexpected HTTP {code} for model '{model}'. "
            f"OpenRouter response: {raw_preview}",
            status_code=code,
            raw_body=raw_body,
        )


# ── Main extraction function ──────────────────────────────────────────────────


async def extract_concepts_and_rationale(
    repo: str,
    language: str,
    topics: list[str],
    readme_content: str,
    dep_tags: list[str],
) -> dict:
    """
    Call the LLM (via OpenRouter) to extract concept tags and curriculum rationale.

    Uses google/gemma-4-31b-it:free. The model is free but subject to rate limits
    and may occasionally return non-JSON output — both cases are handled explicitly.

    Args:
        repo:           "owner/name" string (used in prompt and logs)
        language:       Primary language of the repo
        topics:         GitHub repository topic strings
        readme_content: Raw README text (truncated to 2000 chars in prompt)
        dep_tags:       Tags already extracted from dependency manifests

    Returns:
        {"concept_tags": [...], "rationale": "..."}

    Raises:
        LLMRateLimitError        — HTTP 429 from OpenRouter
        LLMQuotaExceededError    — HTTP 402 from OpenRouter
        LLMAuthError             — HTTP 401 (bad API key)
        LLMModelUnavailableError — HTTP 503 (model down)
        LLMBadRequestError       — HTTP 400 (bad model name / params)
        LLMEmptyResponseError    — HTTP 200 but empty content
        LLMParseError            — Response not parseable as JSON after all fallbacks
        LLMError                 — Any other unexpected failure
    """
    model = settings.llm_model

    prompt = USER_PROMPT_TEMPLATE.format(
        repo=repo,
        language=language,
        topics=", ".join(topics) if topics else "none",
        dep_tags=", ".join(dep_tags) if dep_tags else "none",
        readme_excerpt=readme_content[:2000] if readme_content else "No README found.",
    )

    log.info(
        "llm_extract_start",
        repo=repo,
        model=model,
        prompt_chars=len(prompt),
        dep_tags_count=len(dep_tags),
    )

    # ── Make the API call ─────────────────────────────────────────────────────
    try:
        response = await _client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            max_tokens=600,
            # response_format sent as a hint — Gemma may or may not honor it.
            # We apply _extract_json_from_text() regardless.
            response_format={"type": "json_object"},
        )

    except APIStatusError as exc:
        # HTTP 4xx / 5xx from OpenRouter — mapped to typed subclasses
        raise _map_status_error(exc, model) from exc

    except APIConnectionError as exc:
        # Network-level failure (DNS, timeout at TCP level, etc.)
        log.error("openrouter_connection_error", repo=repo, model=model, error=str(exc))
        raise LLMError(
            f"Network error connecting to OpenRouter: {exc}. "
            "Check your internet connection.",
        ) from exc

    except APITimeoutError as exc:
        # Request timed out (our client timeout is 60s)
        log.error("openrouter_timeout", repo=repo, model=model)
        raise LLMError(
            f"OpenRouter request timed out after 60s for model '{model}'. "
            "Free models can be slow under load.",
        ) from exc

    except Exception as exc:
        # Catch-all for anything else (e.g. pydantic validation inside openai client)
        log.error(
            "openrouter_unexpected_error",
            repo=repo,
            model=model,
            error=str(exc),
            error_type=type(exc).__name__,
        )
        raise LLMError(f"Unexpected error calling OpenRouter: {exc}") from exc

    # ── Extract content ───────────────────────────────────────────────────────
    raw_content: str = (response.choices[0].message.content or "").strip()

    if not raw_content:
        finish_reason = (
            response.choices[0].finish_reason if response.choices else "unknown"
        )
        log.error(
            "llm_empty_response",
            repo=repo,
            model=model,
            finish_reason=finish_reason,
            usage=response.usage.model_dump() if response.usage else None,
        )
        raise LLMEmptyResponseError(
            f"OpenRouter returned an empty response for model '{model}'. "
            f"finish_reason='{finish_reason}'. "
            "Possible causes: prompt triggered a safety filter, model is overloaded.",
            status_code=200,
            raw_body=raw_content,
        )

    log.debug(
        "llm_raw_response",
        repo=repo,
        model=model,
        raw_preview=raw_content[:300],
        total_tokens=response.usage.total_tokens if response.usage else None,
    )

    # ── Parse JSON with fallback extraction ──────────────────────────────────
    result = _extract_json_from_text(raw_content)

    if result is None:
        log.error(
            "llm_parse_failure",
            repo=repo,
            model=model,
            raw_content=raw_content[:500],
        )
        raise LLMParseError(
            f"Could not extract JSON from model '{model}' response after all fallbacks. "
            f"Raw output (first 200 chars): {raw_content[:200]!r}",
            status_code=200,
            raw_body=raw_content,
        )

    # ── Validate required keys ────────────────────────────────────────────────
    missing_keys = [k for k in ("concept_tags", "rationale") if k not in result]
    if missing_keys:
        log.error(
            "llm_response_missing_keys",
            repo=repo,
            model=model,
            missing=missing_keys,
            got_keys=list(result.keys()),
            raw_content=raw_content[:300],
        )
        raise LLMParseError(
            f"Model '{model}' response is missing required keys: {missing_keys}. "
            f"Got keys: {list(result.keys())}. "
            f"Raw output: {raw_content[:200]!r}",
            status_code=200,
            raw_body=raw_content,
        )

    # ── Normalize output ──────────────────────────────────────────────────────
    concept_tags: list[str] = [
        str(tag).lower().strip().replace(" ", "-")
        for tag in result.get("concept_tags", [])
        if tag and str(tag).strip()
    ][
        :10
    ]  # hard cap at 10

    rationale: str = str(result.get("rationale", "")).strip()

    # Warn if rationale looks suspiciously short (model may have partially failed)
    if len(rationale) < 20:
        log.warning(
            "llm_rationale_too_short",
            repo=repo,
            model=model,
            rationale=rationale,
            raw_content=raw_content[:300],
        )

    log.info(
        "llm_extract_complete",
        repo=repo,
        model=model,
        concept_tags=concept_tags,
        rationale_chars=len(rationale),
        prompt_tokens=response.usage.prompt_tokens if response.usage else None,
        completion_tokens=response.usage.completion_tokens if response.usage else None,
        total_tokens=response.usage.total_tokens if response.usage else None,
    )

    return {"concept_tags": concept_tags, "rationale": rationale}
