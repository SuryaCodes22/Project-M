"""
Step 4: Decision.

Turns all findings (+ the AI review, if any) into the final verdict.
Pure function: no network, easy to test.

Rules:
  - Any "reject" finding                 → REJECTED
  - Else AI says teachable=false + reason → REJECTED
  - Else                                 → ACCEPTED (with all warnings)
  - Visibility is PRIVATE_ONLY if any finding requires it, else PUBLIC.
"""

from __future__ import annotations

from apps.projects.analyzer.schemas.response import (
    AIReview,
    Finding,
    Severity,
    Verdict,
    Visibility,
)

AI_UNAVAILABLE_MESSAGE = "The AI review wasn't available, so this result is based on automatic checks only."


def decide(
    findings: list[Finding],
    review: AIReview | None,
    ai_attempted: bool,
) -> tuple[Verdict, Visibility, list[Finding]]:
    """Return (verdict, visibility, final findings list)."""
    findings = list(findings)
    has_reject = any(f.severity == Severity.REJECT for f in findings)

    if ai_attempted and review is None:
        findings.append(Finding(code="ai_unavailable", severity=Severity.WARN, message=AI_UNAVAILABLE_MESSAGE))

    if review is not None:
        if not has_reject and review.teachable is False and review.reason:
            findings.append(Finding(code="ai_not_teachable", severity=Severity.REJECT, message=review.reason))
        for warning in review.warnings:
            findings.append(Finding(code="ai_warning", severity=Severity.WARN, message=warning))

    verdict = (
        Verdict.REJECTED if any(f.severity == Severity.REJECT for f in findings) else Verdict.ACCEPTED
    )
    visibility = Visibility.PRIVATE_ONLY if any(f.private_only for f in findings) else Visibility.PUBLIC
    return verdict, visibility, findings
