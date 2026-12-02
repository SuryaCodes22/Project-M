"""
app/core/url_parser.py
───────────────────────
Parses and validates GitHub repo URLs before they touch any API call.

Security: raw user input is NEVER passed into API path strings.
Only the validated (owner, repo) tuple returned here is used downstream.
"""

import re
from urllib.parse import urlparse

from apps.projects.analyzer.core.exceptions import InvalidRepoURLError

# Only allow alphanumerics, dots, hyphens, and underscores in owner/repo names.
# This is the same character set GitHub enforces.
REPO_SLUG_RE = re.compile(r"^[\w.\-]+/[\w.\-]+$")

ALLOWED_HOSTS = {"github.com", "www.github.com"}


def parse_github_url(raw_url: str) -> tuple[str, str]:
    """
    Accepts any of these formats:
      - https://github.com/owner/repo
      - https://github.com/owner/repo/tree/main
      - https://github.com/owner/repo.git
      - owner/repo            (bare slug)

    Returns:
        (owner, repo) — both validated against REPO_SLUG_RE.

    Raises:
        InvalidRepoURLError — if the format is wrong or contains disallowed characters.
    """
    raw_url = raw_url.strip().rstrip("/")

    if not raw_url:
        raise InvalidRepoURLError("Repo URL cannot be empty.")

    if "github.com" in raw_url:
        # Full URL path
        parsed = urlparse(raw_url if "://" in raw_url else f"https://{raw_url}")

        if parsed.netloc not in ALLOWED_HOSTS:
            raise InvalidRepoURLError(
                f"Only github.com URLs are accepted. Got host: '{parsed.netloc}'"
            )

        # Strip leading slash, split by /, take first two segments
        parts = [p for p in parsed.path.strip("/").split("/") if p]
        if len(parts) < 2:
            raise InvalidRepoURLError(
                "URL must include both owner and repository name."
            )

        owner, repo = parts[0], parts[1]
        # Strip .git suffix if present
        repo = repo.removesuffix(".git")

    elif "/" in raw_url and raw_url.count("/") == 1:
        # Bare slug: owner/repo
        owner, repo = raw_url.split("/", 1)
    else:
        raise InvalidRepoURLError(
            "Cannot parse repo URL. Expected 'https://github.com/owner/repo' or 'owner/repo'."
        )

    # Final character-level validation — SSRF guard
    slug = f"{owner}/{repo}"
    if not REPO_SLUG_RE.match(slug):
        raise InvalidRepoURLError(
            f"Invalid characters in repo slug '{slug}'. "
            "Only alphanumerics, dots, hyphens, and underscores are allowed."
        )

    return owner, repo
