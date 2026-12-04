"""
AI client for the builder: free OpenRouter models, tried in order.

- A model that is rate limited, overloaded or broken is skipped for the rest of the build
  (or until its limit resets) and the next model is used.
- When every model is rate limited, AllModelsBusy tells the pipeline when to try again;
  the build is paused and resumed later. Nothing is lost: finished stages are saved.
- Every call is recorded (model, seconds, tokens) for the build log.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

import openai
from openai import OpenAI

from .config import get_settings
from .jsonutil import JSONParseError, parse_json


MAX_TOKENS_CAP = 32000  # the most an answer may use when a cut-off answer is retried with more room


class LLMError(RuntimeError):
    """The AI could not produce a usable answer."""


class AllModelsBusy(LLMError):
    """Every configured model is rate limited right now."""

    def __init__(self, retry_at: datetime):
        super().__init__(f"All AI models are busy; retry after {retry_at.isoformat()}")
        self.retry_at = retry_at


@dataclass
class CallRecord:
    name: str
    model: str
    seconds: float
    prompt_tokens: int | None
    completion_tokens: int | None
    ok: bool
    error: str = ""

    def as_dict(self) -> dict:
        return self.__dict__.copy()


def _reset_time(exc: openai.APIStatusError) -> datetime:
    """When a 429 limit ends (OpenRouter sends X-RateLimit-Reset in milliseconds)."""
    now = datetime.now(timezone.utc)
    try:
        raw = exc.response.headers.get("x-ratelimit-reset")
        if raw:
            value = float(raw)
            when = datetime.fromtimestamp(value / 1000 if value > 1e11 else value, tz=timezone.utc)
            if when > now:
                return min(when, now + timedelta(hours=24))
    except (ValueError, AttributeError, OSError):
        pass
    return now + timedelta(minutes=2)


@dataclass
class LLMClient:
    models: list[str] = field(default_factory=lambda: get_settings().models)
    calls: list[CallRecord] = field(default_factory=list)
    # model -> time it can be used again
    _cooldown: dict[str, datetime] = field(default_factory=dict)
    # models that can't be used at all here: their provider has no key, or the key was rejected
    _dead: dict[str, str] = field(default_factory=dict)
    _clients: dict[str, OpenAI] = field(default_factory=dict)
    timeout: float | None = None  # seconds per call; default from settings

    def _api(self, model: str) -> tuple[OpenAI, str]:
        """The client for this model's provider, and the model id that provider expects."""
        s = get_settings()
        p = s.provider_for(model)
        if p.name not in self._clients:
            self._clients[p.name] = OpenAI(
                base_url=p.base_url, api_key=p.api_key,
                timeout=self.timeout or s.curriculum_llm_timeout_seconds, max_retries=0,
            )
        return self._clients[p.name], p.model

    def _available(self) -> list[str]:
        now = datetime.now(timezone.utc)
        s = get_settings()
        for m in self.models:
            p = s.provider_for(m)
            if not p.api_key and m not in self._dead:
                self._dead[m] = f"{p.key_name} is not set in backend/core/.env"
        return [m for m in self.models if m not in self._dead and self._cooldown.get(m, now) <= now]

    def ask_json(self, name: str, system: str, user: str, *, max_tokens: int = 16000):
        """
        Ask for a JSON answer. Tries each available model; a model whose answer isn't
        JSON gets one more attempt before moving on. Returns (data, model).
        """
        messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        return self._ask(name, messages, max_tokens=max_tokens, temperature=0.2, parse=parse_json)

    def ask_text(self, name: str, messages: list[dict], *, max_tokens: int = 2000, temperature: float = 0.4):
        """A plain text answer to a chat (system/user/assistant messages). Returns (text, model)."""
        def parse(content: str) -> str:
            text = content.strip()
            if not text:
                raise JSONParseError("empty answer")
            return text
        return self._ask(name, messages, max_tokens=max_tokens, temperature=temperature, parse=parse)

    def _ask(self, name: str, messages: list[dict], *, max_tokens: int, temperature: float, parse):
        last_error = "no model available"
        for model in self._available():
            limit = max_tokens
            for attempt in (1, 2):
                started = time.time()
                try:
                    client, api_model = self._api(model)
                    resp = client.chat.completions.create(
                        model=api_model,
                        messages=messages,
                        max_tokens=limit,
                        temperature=temperature,
                    )
                except openai.RateLimitError as exc:
                    self._cooldown[model] = _reset_time(exc)
                    self._record(name, model, started, None, ok=False, error="rate limited")
                    last_error = f"{model}: rate limited"
                    break  # next model
                except (openai.APITimeoutError, openai.APIConnectionError) as exc:
                    self._record(name, model, started, None, ok=False, error=type(exc).__name__)
                    last_error = f"{model}: {type(exc).__name__}"
                    continue  # one retry on the same model
                except openai.APIStatusError as exc:
                    self._record(name, model, started, None, ok=False, error=f"HTTP {exc.status_code}")
                    last_error = f"{model}: HTTP {exc.status_code}"
                    if exc.status_code in (401, 402, 403):
                        # this provider's key doesn't work: stop using all of its models, try the others
                        p = get_settings().provider_for(model)
                        for m in self.models:
                            if get_settings().provider_for(m).name == p.name:
                                self._dead[m] = f"the {p.name} key was rejected (check {p.key_name})"
                        break
                    # 404 (model removed) or 5xx: skip this model for 30 minutes
                    self._cooldown[model] = datetime.now(timezone.utc) + timedelta(minutes=30)
                    break

                choice = resp.choices[0] if resp.choices else None
                content = (choice.message.content if choice else "") or ""
                try:
                    data = parse(content)
                except JSONParseError as exc:
                    if choice is not None and choice.finish_reason == "length":
                        # "thinking" models can spend the whole budget before answering: give more room
                        self._record(name, model, started, resp, ok=False, error=f"ran out of tokens ({limit})")
                        limit = min(limit * 2, MAX_TOKENS_CAP)
                    else:
                        self._record(name, model, started, resp, ok=False, error=f"bad answer: {exc}")
                    last_error = f"{model}: unusable answer"
                    continue
                self._record(name, model, started, resp, ok=True)
                return data, model

        # Nothing worked. If every usable model is cooling down, the build should wait, not fail.
        if not self._available():
            waiting = [t for m, t in self._cooldown.items() if m not in self._dead]
            if waiting:
                raise AllModelsBusy(min(waiting))
            reasons = sorted(set(self._dead.values())) or ["no AI models are configured"]
            raise LLMError("No AI model can be used: " + "; ".join(reasons))
        raise LLMError(f"The AI could not answer '{name}' ({last_error})")

    def _record(self, name, model, started, resp, *, ok, error=""):
        usage = getattr(resp, "usage", None)
        self.calls.append(CallRecord(
            name=name,
            model=model,
            seconds=round(time.time() - started, 1),
            prompt_tokens=getattr(usage, "prompt_tokens", None),
            completion_tokens=getattr(usage, "completion_tokens", None),
            ok=ok,
            error=error,
        ))
