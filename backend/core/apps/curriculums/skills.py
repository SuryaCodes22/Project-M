"""
Skills: what a learner can do, measured from the steps they finished.

- Every curriculum step is tagged with 1-3 of eight general skills, from its type, its files and
  its title (no AI: the same step always gets the same skills, and the rules are easy to read).
- Finishing a step gives XP (more for doing than for reading) to each of its skills.
- A skill's score (0-100) grows quickly at first and slows down: a curriculum or two makes you
  solid, mastery needs several.
"""

from __future__ import annotations

import math
import re
from collections import defaultdict
from datetime import date, timedelta

from .roles import DEFAULT_ROLE, ROLE_NAMES, ROLES

SKILLS = [
    ("backend", "Backend & APIs"),
    ("data", "Databases"),
    ("security", "Auth & Security"),
    ("frontend", "Frontend & UI"),
    ("testing", "Testing"),
    ("debugging", "Debugging"),
    ("architecture", "Architecture"),
    ("devops", "DevOps & Tooling"),
]
SKILL_NAMES = dict(SKILLS)

XP = {"BUILD": 50, "BREAK": 40, "REVIEW": 20, "SETUP": 15, "TOUR": 15, "LESSON": 10, "WRAPUP": 10}
XP_SCALE = 450  # XP at which a skill reaches ~63/100

# file paths and words that point at a skill (checked in order; a step gets at most 3)
_RULES = [
    ("testing", r"(^|/)tests?/|_test\.|\.test\.|\.spec\.|test_|conftest|pytest|jest|mocha|unittest|fixture"),
    ("security", r"auth|login|logout|password|token|jwt|session|permission|csrf|oauth|passport|encrypt|hash|secur|role|rbac"),
    ("data", r"models?\.|(^|/)models?/|migration|schema|database|(^|/)db[./]|sql|orm|mongoose|sqlalchemy|query|repository|prisma"),
    ("frontend", r"templates?/|\.html|\.jsx|\.tsx|\.vue|\.css|\.scss|components?/|(^|/)static/|frontend|(^|/)ui/|form|page"),
    ("devops", r"docker|compose|deploy|(^|/)config|settings|\.env|celery|rq\b|worker|queue|task|cron|logging|logger|ci\b|nginx|boot|startup|shutdown|requirements|package\.json|makefile"),
    ("backend", r"routes?|views?|controllers?|(^|/)api/|endpoint|handler|middleware|blueprint|router|request|response|service|server|app\.(py|js|ts)"),
]
_RULES = [(k, re.compile(p, re.I)) for k, p in _RULES]


def step_files(payload: dict) -> list[str]:
    files = []
    if (payload.get("target") or {}).get("file"):
        files.append(payload["target"]["file"])
    if payload.get("file"):
        files.append(payload["file"])
    for b in payload.get("blocks", []):
        if b.get("file"):
            files.append(b["file"])
        for item in b.get("items", []) if b.get("type") == "mapping" else []:
            files.extend(item.get("files", []))
    return files


def tag_step(node_type: str, title: str, module_title: str, payload: dict) -> list[str]:
    """The skills a step teaches, best match first (1-3)."""
    scores: dict[str, float] = defaultdict(float)
    files = step_files(payload or {})
    for f in files:
        for key, rx in _RULES:
            if rx.search(f):
                scores[key] += 2
    words = f"{title} {module_title}"
    for key, rx in _RULES:
        if rx.search(words):
            scores[key] += 1.5
    # doing a Break step is debugging practice; a Review step is about design
    if node_type == "BREAK":
        scores["debugging"] += 4
    if node_type == "REVIEW":
        scores["architecture"] += 3
    if node_type == "TOUR":
        scores["architecture"] += 2
    if node_type == "SETUP":
        scores["devops"] += 3
    ranked = [k for k, v in sorted(scores.items(), key=lambda kv: -kv[1]) if v > 0]
    return ranked[:3] or ["backend"]


def score(xp: float) -> int:
    return int(round(100 * (1 - math.exp(-xp / XP_SCALE))))


def level_for(total_xp: int) -> dict:
    """Levels get longer as you go: level 1 -> 2 needs 500 XP, each next one 250 more."""
    level, floor, need = 1, 0, 500
    while total_xp >= floor + need:
        floor += need
        level += 1
        need += 250
    return {"level": level, "xp_in_level": total_xp - floor, "xp_for_next": need}


def streaks(days: set[date], today: date) -> dict:
    """Current streak (today or yesterday counts as still going) and the longest one."""
    current, d = 0, today if today in days else today - timedelta(days=1)
    while d in days:
        current += 1
        d -= timedelta(days=1)
    best, run, prev = 0, 0, None
    for d in sorted(days):
        run = run + 1 if prev and d - prev == timedelta(days=1) else 1
        best = max(best, run)
        prev = d
    return {"current": current, "best": best}


def _done_nodes(journeys):
    """(journey, node) for every finished step: the steps before each journey's current one."""
    for j in journeys:
        for n in j.curriculum.nodes.all():
            if n.order_index < j.current_node_index:
                yield j, n


def profile(user, year: int | None = None) -> dict:
    """Everything the skill screen shows, for one learner."""
    from django.utils import timezone
    from .models import LearningActivity, UserJourney

    today = timezone.localdate()
    year = year or today.year
    journeys = list(UserJourney.objects.filter(user=user).select_related("curriculum")
                    .prefetch_related("curriculum__nodes").order_by("-updated_at"))

    # skills and XP, from finished steps
    xp_by_skill: dict[str, int] = defaultdict(int)
    steps_by_skill: dict[str, int] = defaultdict(int)
    total_xp, steps_done = 0, 0
    tags = {}
    for j in journeys:
        for n in j.curriculum.nodes.all():
            tags[n.id] = tag_step(n.node_type, n.title, n.module_title, n.content_payload)
    for _, n in _done_nodes(journeys):
        xp = XP.get(n.node_type, 10)
        total_xp += xp
        steps_done += 1
        for key in tags[n.id]:
            xp_by_skill[key] += xp
            steps_by_skill[key] += 1
    skills = [{"key": k, "name": name, "xp": xp_by_skill[k], "score": score(xp_by_skill[k]),
               "steps": steps_by_skill[k]} for k, name in SKILLS]

    # activity calendar and streak, from the dated log
    activity = LearningActivity.objects.filter(user=user)
    per_day: dict[date, int] = defaultdict(int)
    for created in activity.values_list("created_at", flat=True):
        per_day[timezone.localtime(created).date()] += 1
    calendar = [{"date": d.isoformat(), "count": c} for d, c in sorted(per_day.items()) if d.year == year]
    years = sorted({d.year for d in per_day} | {today.year}, reverse=True)
    counts = {k: activity.filter(kind=k).count() for k in ("BUILD_STARTED", "BUG_FIXED")}

    # where the learner is now, and what to practise next for each skill
    focus, next_by_skill = None, {}
    active = [j for j in journeys if j.status == "ACTIVE"]
    for j in active:
        nodes = sorted(j.curriculum.nodes.all(), key=lambda n: n.order_index)
        if not nodes:
            continue
        if focus is None:
            current = next((n for n in nodes if n.order_index == j.current_node_index), nodes[-1])
            focus = {
                "journey_id": str(j.id), "curriculum": j.curriculum.title,
                "module_index": current.module_index, "module_title": current.module_title,
                "step_title": current.title, "skills": [SKILL_NAMES[k] for k in tags[current.id]],
                "done": j.current_node_index - 1, "total": len(nodes),
                "percent": round(100 * (j.current_node_index - 1) / len(nodes)),
            }
        for n in nodes:
            if n.order_index < j.current_node_index:
                continue
            for key in tags[n.id]:
                next_by_skill.setdefault(key, {
                    "journey_id": str(j.id), "node_id": str(n.id), "title": n.title,
                    "module_title": n.module_title, "curriculum": j.curriculum.title,
                })

    return {
        "skills": skills,
        "xp": {"total": total_xp, **level_for(total_xp)},
        "totals": {"steps_done": steps_done, "builds_started": counts["BUILD_STARTED"],
                   "bugs_fixed": counts["BUG_FIXED"],
                   "curricula_completed": sum(1 for j in journeys if j.status == "COMPLETED")},
        "streak": streaks(set(per_day), today),
        "activity": {"year": year, "years": years, "days": calendar},
        "focus": focus,
        "next_by_skill": next_by_skill,
        "roles": ROLES,
        "target_role": target if (target := (user.preferences or {}).get("target_role")) in ROLE_NAMES else DEFAULT_ROLE,
    }
