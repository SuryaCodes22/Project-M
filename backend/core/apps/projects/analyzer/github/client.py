"""
app/github/client.py
─────────────────────
Authenticated GitHub API client supporting both REST and GraphQL.

Responsibilities:
  - Inject Authorization header on every request
  - Handle rate limits: read X-RateLimit-Remaining / X-RateLimit-Reset headers
  - Retry with exponential backoff + jitter on 403 rate-limit responses
  - Conditional requests via ETag / If-None-Match (saves REST quota on re-checks)
  - Log a warning when quota is running low

Usage:
    client = GitHubClient()
    data = await client.graphql(STAGE_A_QUERY, {"owner": "...", "name": "..."})
    resp  = await client.get("/repos/owner/repo/readme")
    await client.close()
"""

import httpx
import structlog
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential_jitter,
)

from apps.projects.analyzer.core.config import settings
from apps.projects.analyzer.core.exceptions import GitHubAPIError, RateLimitError

log = structlog.get_logger()

GITHUB_REST_BASE = "https://api.github.com"
GITHUB_GRAPHQL_URL = "https://api.github.com/graphql"

# Warn when fewer than this many REST requests remain in the current window
RATE_LIMIT_WARN_THRESHOLD = 100


class GitHubClient:
    """
    Async GitHub API client. Use as a long-lived object (one per application
    lifetime) — it maintains a shared httpx.AsyncClient connection pool.

    Thread-safety: httpx.AsyncClient is safe for concurrent async use.
    """

    def __init__(self) -> None:
        self._base_headers = {
            "Authorization": f"Bearer {settings.github_pat}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "github-repo-analyzer/1.0",
        }
        self._client = httpx.AsyncClient(
            headers=self._base_headers,
            timeout=30.0,
            follow_redirects=True,
        )
        # url → etag mapping for conditional requests
        # Conditional GET: a 304 response costs 0 rate-limit points.
        self._etag_store: dict[str, str] = {}

    # ── Public REST interface ─────────────────────────────────────────────────

    async def get(self, path: str, **params) -> httpx.Response:
        """
        Make an authenticated REST GET request.

        - Automatically attaches ETag / If-None-Match for previously fetched URLs.
        - A 304 Not Modified response is returned as-is; callers must handle it.
        - Stores the new ETag from successful responses for future calls.

        Args:
            path: GitHub REST API path, e.g. "/repos/owner/repo/readme"
            **params: Query parameters passed directly to httpx.

        Returns:
            httpx.Response (status 200 or 304)

        Raises:
            RateLimitError, GitHubAPIError
        """
        url = f"{GITHUB_REST_BASE}{path}"
        extra_headers: dict[str, str] = {}

        # Conditional request: only costs a point on a full 200 response
        if url in self._etag_store:
            extra_headers["If-None-Match"] = self._etag_store[url]

        response = await self._request_with_retry(
            "GET", url, params=params, headers=extra_headers
        )

        if response.status_code == 304:
            return response  # data unchanged, caller uses its own cache

        # Store ETag for next call
        etag = response.headers.get("ETag")
        if etag:
            self._etag_store[url] = etag

        self._log_rate_limit(response)
        return response

    async def graphql(self, query: str, variables: dict) -> dict:
        """
        Execute a GraphQL query against the GitHub GraphQL API.

        GraphQL has its own rate-limit budget (5,000 points/hour) separate
        from the REST quota. Use it specifically to collapse multiple REST
        calls into one round trip.

        Args:
            query: GraphQL query string (from graphql_queries.py)
            variables: Variables dict matching the query's $parameters

        Returns:
            The `data` dict from the GraphQL response.

        Raises:
            GitHubAPIError on GraphQL-level errors.
            RateLimitError on HTTP 403.
        """
        payload = {"query": query, "variables": variables}
        response = await self._request_with_retry(
            "POST", GITHUB_GRAPHQL_URL, json=payload
        )

        body = response.json()
        if "errors" in body:
            error_messages = [e.get("message", str(e)) for e in body["errors"]]
            raise GitHubAPIError(
                f"GraphQL errors for query: {'; '.join(error_messages)}",
                status_code=200,
            )

        return body["data"]

    async def close(self) -> None:
        """Close the underlying httpx connection pool. Call on app shutdown."""
        await self._client.aclose()

    # ── Internal helpers ──────────────────────────────────────────────────────

    @retry(
        wait=wait_exponential_jitter(initial=1, max=60),
        stop=stop_after_attempt(5),
        retry=retry_if_exception_type(RateLimitError),
        reraise=True,
    )
    async def _request_with_retry(
        self, method: str, url: str, **kwargs
    ) -> httpx.Response:
        """
        Makes the actual HTTP request and raises typed exceptions:
          - RateLimitError  → triggers tenacity retry with jitter
          - GitHubAPIError  → not retried (4xx/5xx that aren't rate limits)
        """
        response = await self._client.request(method, url, **kwargs)

        if response.status_code == 403:
            reset_at = response.headers.get("X-RateLimit-Reset", "unknown")
            log.warning(
                "github_rate_limited",
                url=url,
                reset_at=reset_at,
                retry_after=response.headers.get("Retry-After"),
            )
            raise RateLimitError(
                f"GitHub API rate limited. Resets at: {reset_at}",
                reset_at=reset_at,
            )

        if response.status_code == 404:
            raise GitHubAPIError(f"Resource not found: {url}", status_code=404)

        if response.status_code >= 400:
            raise GitHubAPIError(
                f"GitHub API error {response.status_code} for {url}: {response.text[:200]}",
                status_code=response.status_code,
            )

        return response

    def _log_rate_limit(self, response: httpx.Response) -> None:
        """Log a warning when REST quota is running low."""
        try:
            remaining = int(response.headers.get("X-RateLimit-Remaining", 9999))
            limit = int(response.headers.get("X-RateLimit-Limit", 5000))
            reset_at = response.headers.get("X-RateLimit-Reset", "?")
            if remaining < RATE_LIMIT_WARN_THRESHOLD:
                log.warning(
                    "github_rate_limit_low",
                    remaining=remaining,
                    limit=limit,
                    reset_at=reset_at,
                )
        except (ValueError, TypeError):
            pass
