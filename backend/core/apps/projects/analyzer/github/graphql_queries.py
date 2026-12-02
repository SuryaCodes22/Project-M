"""
app/github/graphql_queries.py
──────────────────────────────
All GraphQL query strings used by the pipeline.

Keeping queries in one file makes them easy to audit, version, and test
independently of the client that executes them.
"""

# ─── Stage A — Fast Gate ──────────────────────────────────────────────────────
# One round-trip that returns everything needed for Stage A hard-gate checks
# plus the metadata reused in Stage B (language, topics, top-level tree entries).
#
# Cost: ~1 GraphQL point (vs. 3 separate REST calls for metadata/languages/license).
# `history { totalCount }` gives the exact commit count — no pagination trick needed.

STAGE_A_QUERY = """
query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    description
    isArchived
    isFork
    isPrivate
    isDisabled
    pushedAt
    createdAt
    diskUsage
    licenseInfo {
      spdxId
    }
    primaryLanguage {
      name
    }
    languages(first: 10, orderBy: {field: SIZE, direction: DESC}) {
      edges {
        size
        node { name }
      }
    }
    repositoryTopics(first: 10) {
      nodes {
        topic { name }
      }
    }
    defaultBranchRef {
      name
      target {
        ... on Commit {
          history(first: 1) {
            totalCount
          }
          committedDate
        }
      }
    }
    object(expression: "HEAD:") {
      ... on Tree {
        entries {
          name
          type
        }
      }
    }
  }
}
"""


# ─── Staleness Check — minimal pushedAt fetch ─────────────────────────────────
# Used by the cache layer: 1 cheap call to check if `pushedAt` changed before
# deciding whether to serve a cached result or re-run the full pipeline.

PUSHED_AT_QUERY = """
query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pushedAt
  }
}
"""
