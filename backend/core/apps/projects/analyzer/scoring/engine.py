"""
app/scoring/engine.py
──────────────────────
Scoring engine — aggregates raw check results into normalized 0-100 scores
and computes the overall weighted tier.

All scoring logic lives here. Pipeline stages produce raw data;
this module converts it into the final ScoreBreakdown.
"""

from __future__ import annotations

import structlog

from apps.projects.analyzer.schemas.response import OverallTier, ScoreBreakdown

log = structlog.get_logger()

# Weights for the overall weighted average tier computation.
# Must sum to 1.0.
TIER_WEIGHTS = {
    "engineering_discipline": 0.40,
    "teachability": 0.30,
    "effort_authenticity": 0.20,
    "learner_fit": 0.10,
}


def compute_engineering_score(
    check_scores: dict[str, int],
    weight_profile: dict[str, int],
    flags: list[str],
) -> int:
    """
    Normalize raw structural check points to 0-100.

    Penalties:
      - committed_build_artifacts: -15 points (careless but not fatal)

    Args:
        check_scores:   Raw points from Stage B checks (e.g. {"gitignore": 10, ...})
        weight_profile: Max possible points per check for the detected project type
        flags:          List of flag names from Stage B

    Returns:
        Normalized engineering score 0-100.
    """
    raw = sum(check_scores.values())
    max_possible = sum(weight_profile.values())

    if max_possible == 0:
        return 0

    # Apply penalties
    if "committed_build_artifacts" in flags:
        raw = max(0, raw - 15)
        log.debug(
            "engineering_score_penalty_applied",
            penalty="committed_build_artifacts",
            raw_after=raw,
        )

    normalized = int((raw / max_possible) * 100)
    return min(normalized, 100)


def compute_teachability_score(
    readme_score: int,
    modularity_score: int,
    comment_score: int,
    good_first_issue_score: int,
    docs_bonus: int,
) -> int:
    """
    Combine Stage C teachability signals into 0-100.

    Practical max raw ≈ 80:
      README:         up to 30 pts (length + headings + key sections)
      Modularity:     up to 24 pts (dir count + conventional dirs)
      Comments:       up to 5 pts  (light weight signal)
      Good 1st issue: up to 10 pts (bonus)
      Docs bonus:     up to 10 pts (ARCHITECTURE.md, CONTRIBUTING.md, docs/)

    Args:
        readme_score:           Score from README analysis
        modularity_score:       Score from folder structure analysis
        comment_score:          Score from code comment sampling
        good_first_issue_score: Bonus from issue label check
        docs_bonus:             Bonus from extra docs presence

    Returns:
        Normalized teachability score 0-100.
    """
    PRACTICAL_MAX = 80
    raw = (
        readme_score
        + modularity_score
        + comment_score
        + good_first_issue_score
        + docs_bonus
    )
    normalized = int((raw / PRACTICAL_MAX) * 100)
    return min(normalized, 100)


def compute_effort_authenticity_score(commit_data: dict) -> int:
    """
    Score based on commit count and time span.

    This is a proxy signal and is weighted lightly (20% of overall score).
    CAVEAT: commit dates can be rewritten — treat as a signal, not proof.

    Scoring bands:
      Commits ≥ 50 → 40 pts (sustained project)
      Commits ≥ 20 → 25 pts
      Commits ≥ 10 → 15 pts
      Commits ≥  5 → 5 pts

      Span ≥ 90 days → 40 pts (multi-month effort)
      Span ≥ 30 days → 30 pts
      Span ≥ 7 days  → 15 pts
      Span < 7 days  → 0 pts  (could be a single weekend project)

    Max raw = 80 → normalized to 100.
    """
    total_commits: int = commit_data.get("total_commits", 0)
    span_days: int = commit_data.get("span_days", 0)

    raw = 0

    # Commit count band
    if total_commits >= 50:
        raw += 40
    elif total_commits >= 20:
        raw += 25
    elif total_commits >= 10:
        raw += 15
    elif total_commits >= 5:
        raw += 5

    # Time span band
    if span_days >= 90:
        raw += 40
    elif span_days >= 30:
        raw += 30
    elif span_days >= 7:
        raw += 15

    return min(int((raw / 80) * 100), 100)


def compute_learner_fit_score(
    capability_tags: list[str],
    learner_goals: list[str],
    learner_skill_level: str | None,
    project_complexity: dict,
) -> int:
    """
    Score how well the repo's concept tags match the learner's stated goals.

    Phase 1-3 implementation: keyword matching against a curated tag taxonomy.
    (Phase 4+ can upgrade to embedding similarity.)

    Args:
        capability_tags:    Tags extracted from the repo (e.g. ["jwt-auth", "postgres"])
        learner_goals:      Learner's stated learning goals (free text list)
        learner_skill_level: "beginner" | "intermediate" | "advanced" | None
        project_complexity: ComplexityInfo dict (loc_estimate, top_level_modules)

    Returns:
        Learner fit score 0-100 (0 if no learner context provided).
    """
    if not learner_goals and not learner_skill_level:
        return 0

    score = 0

    # Tag overlap matching (normalized keyword matching)
    if learner_goals and capability_tags:
        goal_keywords = set()
        for goal in learner_goals:
            goal_keywords.update(w.lower().strip(".,!?") for w in goal.split())

        tag_keywords = set()
        for tag in capability_tags:
            tag_keywords.update(tag.lower().replace("-", " ").split())

        overlap = goal_keywords & tag_keywords
        if tag_keywords:
            overlap_ratio = len(overlap) / len(goal_keywords | tag_keywords)
            score += int(overlap_ratio * 70)  # up to 70 pts for concept match

    # Complexity vs. skill level fit (up to 30 pts)
    if learner_skill_level:
        loc = project_complexity.get("loc_estimate", 0)
        modules = project_complexity.get("top_level_modules", 0)

        # Simple size-to-skill heuristic (tune during calibration)
        if learner_skill_level == "beginner":
            if loc < 2000 and modules <= 5:
                score += 30  # good fit
            elif loc < 5000 and modules <= 8:
                score += 15  # borderline
            else:
                score += 0  # too complex
        elif learner_skill_level == "intermediate":
            if 2000 <= loc <= 20000 and 3 <= modules <= 12:
                score += 30
            elif loc < 50000:
                score += 15
        elif learner_skill_level == "advanced":
            if loc > 10000:
                score += 30
            elif loc > 5000:
                score += 15

    return min(score, 100)


def compute_overall_tier(scores: dict[str, int]) -> OverallTier:
    """
    Compute weighted average of all dimension scores and map to a tier.

    Thresholds (from settings, reflected here as constants):
      ≥ 75 → excellent
      ≥ 55 → good
      ≥ 35 → fair
       < 35 → poor
    """
    weighted_avg = sum(
        scores.get(dim, 0) * weight for dim, weight in TIER_WEIGHTS.items()
    )

    log.debug("tier_computation", scores=scores, weighted_avg=round(weighted_avg, 1))

    if weighted_avg >= 75:
        return OverallTier.EXCELLENT
    elif weighted_avg >= 55:
        return OverallTier.GOOD
    elif weighted_avg >= 35:
        return OverallTier.FAIR
    else:
        return OverallTier.POOR


def build_score_breakdown(
    engineering: int,
    teachability: int,
    authenticity: int,
    learner_fit: int,
) -> ScoreBreakdown:
    return ScoreBreakdown(
        engineering_discipline=engineering,
        teachability=teachability,
        effort_authenticity=authenticity,
        learner_fit=learner_fit,
    )
