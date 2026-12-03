"""
Small async GitHub REST client.

- Works with or without a token (GITHUB_PAT). Without one GitHub allows
  60 requests/hour; with one, 5,000.
- If the token is rejected (expired/revoked), it logs a warning and continues
  without it, so the analyzer keeps working.
- Rate limits: short waits are retried automatically; long waits raise a
  RateLimitError with a clear "try again at ..." message.
- Server errors (5xx) and network errors are retried a couple of times.

Usage:
    async with GitHubClient() as gh:
        resp = await gh.get("/repos/owner/repo")
"""

from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone

import httpx
import structlog

from apps.projects.analyzer.core.config import settings
from apps.projects.analyzer.core.exceptions import GitHubAPIError, RateLimitError

log = structlog.get_logger()

GITHUB_REST_BASE = "https://api.github.com"
MAX_RATE_LIMIT_WAIT_SECONDS = 30
MAX_ATTEMPTS = 3

# Tokens GitHub has already rejected in this process (so we don't retry them on every request)
_REJECTED_TOKENS: set[str] = set()


class GitHubClient:
    def __init__(self, token: str | None = None) -> None:
        token = settings.github_pat if token is None else token
        self._token = "" if token in _REJECTED_TOKENS else token
        self._client = httpx.AsyncClient(
            base_url=GITHUB_REST_BASE,
            headers={
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "project-m-repo-analyzer",
            },
            timeout=30.0,
            follow_redirects=True,  # renamed/transferred repos redirect
        )

    async def __aenter__(self) -> "GitHubClient":
        return self

    async def __aexit__(self, *exc) -> None:
        await self.close()

    async def close(self) -> None:
        await self._client.aclose()

    @property
    def authenticated(self) -> bool:
        return bool(self._token)

    async def get(
        self, path: str, params: dict | None = None, accept: str | None = None
    ) -> httpx.Response:
        """
        GET a GitHub REST path. Returns the response for 2xx.

        Raises:
            RateLimitError: the hourly limit is used up and the reset is far away.
            GitHubAPIError: any other error (status_code is set, e.g. 404, 409).
        """
        last_error: Exception | None = None

        for attempt in range(1, MAX_ATTEMPTS + 1):
            headers = {}
            if accept:
                headers["Accept"] = accept
            if self._token:
                headers["Authorization"] = f"Bearer {self._token}"

            try:
                resp = await self._client.get(path, params=params, headers=headers)
            except httpx.TransportError as exc:
                last_error = exc
                log.warning("github_network_error", path=path, attempt=attempt, error=str(exc))
                await asyncio.sleep(attempt)
                continue

            if resp.status_code < 400:
                return resp

            # Expired / revoked token → continue without it.
            if resp.status_code == 401 and self._token:
                log.warning(
                    "github_token_rejected",
                    hint="GITHUB_PAT is invalid or expired; continuing without a token (60 requests/hour).",
                )
                _REJECTED_TOKENS.add(self._token)
                self._token = ""
                continue

            if self._is_rate_limited(resp):
                wait = self._seconds_until_reset(resp)
                if wait is not None and wait <= MAX_RATE_LIMIT_WAIT_SECONDS and attempt < MAX_ATTEMPTS:
                    log.warning("github_rate_limited_waiting", seconds=wait)
                    await asyncio.sleep(max(wait, 1))
                    continue
                raise RateLimitError(self._rate_limit_message(resp), reset_at=resp.headers.get("X-RateLimit-Reset"))

            if resp.status_code >= 500 and attempt < MAX_ATTEMPTS:
                log.warning("github_server_error", path=path, status=resp.status_code, attempt=attempt)
                await asyncio.sleep(attempt)
                continue

            raise GitHubAPIError(
                f"GitHub API error {resp.status_code} for {path}: {resp.text[:200]}",
                status_code=resp.status_code,
            )

        raise GitHubAPIError(f"Could not reach GitHub for {path}: {last_error}", status_code=None)

    async def get_json(self, path: str, params: dict | None = None):
        return (await self.get(path, params=params)).json()

    # ── Rate-limit helpers ───────────────────────────────────────────────────

    @staticmethod
    def _is_rate_limited(resp: httpx.Response) -> bool:
        if resp.status_code not in (403, 429):
            return False
        if resp.headers.get("X-RateLimit-Remaining") == "0" or "Retry-After" in resp.headers:
            return True
        return "rate limit" in resp.text.lower()

    @staticmethod
    def _seconds_until_reset(resp: httpx.Response) -> int | None:
        retry_after = resp.headers.get("Retry-After")
        if retry_after and retry_after.isdigit():
            return int(retry_after)
        reset = resp.headers.get("X-RateLimit-Reset")
        if reset and reset.isdigit():
            return max(0, int(reset) - int(time.time()))
        return None

    def _rate_limit_message(self, resp: httpx.Response) -> str:
        reset = resp.headers.get("X-RateLimit-Reset")
        when = ""
        if reset and reset.isdigit():
            when = " Try again after " + datetime.fromtimestamp(int(reset), tz=timezone.utc).strftime("%H:%M UTC") + "."
        hint = "" if self._token else " Adding a GitHub token (GITHUB_PAT) raises the limit."
        return f"GitHub's request limit was reached.{when}{hint}"
