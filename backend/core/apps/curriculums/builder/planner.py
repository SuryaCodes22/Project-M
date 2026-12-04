"""
Layer 3: plan the syllabus, then check every module against the real code.

Validation (no AI):
  - module files must exist
  - build targets must resolve to a real function/method with a real body, in a language we can stub,
    and each function is used by at most one build
  - break targets must point at a real file
  - steps with bad targets are dropped; modules left empty are dropped
If too little survives, the plan is requested once more with the list of problems.
"""

from __future__ import annotations

import json

from .llm import LLMClient
from .notes import condensed
from .prompts import PLAN_SYSTEM, learner_text, repair_note
from .repo_reader import RepoSnapshot, stub_language

STEP_TYPES = {"lesson", "build", "break", "review"}
MIN_MODULES = 3
MAX_MODULES = 14


def _dependency_lines(snap: RepoSnapshot) -> str:
    lines = []
    for f in snap.teachable:
        if f.imports:
            lines.append(f"{f.path} -> {', '.join(sorted(f.imports))}")
    return "\n".join(lines[:200])


def resolve_build_target(snap: RepoSnapshot, target: str):
    """A build target must be a real function with at least 2 body lines, in a language we can stub."""
    sym = snap.find_symbol(target)
    if sym is None or sym.kind != "function" or sym.body_lines < 2:
        return None
    if stub_language(snap.files[sym.file].language) is None:
        return None
    return sym


def validate_plan(data, snap: RepoSnapshot) -> tuple[dict, list[str]]:
    problems: list[str] = []
    if not isinstance(data, dict):
        return {"modules": []}, ["the answer was not a JSON object"]
    used_builds: set[str] = set()
    modules = []
    for m_no, raw in enumerate(data.get("modules") or [], 1):
        if not isinstance(raw, dict):
            continue
        title = str(raw.get("title") or f"Module {m_no}").strip()
        files = [p for p in raw.get("files") or [] if p in snap.files]
        bad_files = [p for p in raw.get("files") or [] if p not in snap.files]
        if bad_files:
            problems.append(f"module '{title}': files not in the repo: {bad_files}")
        steps = []
        for st in raw.get("steps") or []:
            if not isinstance(st, dict) or st.get("type") not in STEP_TYPES:
                continue
            kind, target = st["type"], str(st.get("target") or "")
            if kind == "build":
                sym = resolve_build_target(snap, target)
                if sym is None:
                    problems.append(f"module '{title}': build target '{target}' is not an existing function with a body")
                    continue
                key = f"{sym.file}::{sym.name}"
                if key in used_builds:
                    problems.append(f"module '{title}': build target '{key}' already used by another module")
                    continue
                used_builds.add(key)
                target = key
                if sym.file not in files:
                    files.append(sym.file)
            elif kind == "break":
                path = target.split("::")[0]
                if path not in snap.files:
                    sym = snap.find_symbol(target)
                    path = sym.file if sym else ""
                if path not in snap.files:
                    problems.append(f"module '{title}': break target '{target}' is not a file in the repo")
                    continue
                target = path if "::" not in target else f"{path}::{target.split('::', 1)[1]}"
                if path not in files:
                    files.append(path)
            else:
                path = target.split("::")[0]
                if target and path not in snap.files and snap.find_symbol(target) is None:
                    target = ""  # a lesson can be about a concept; drop the bad pointer only
            steps.append({"type": kind, "target": target, "goal": str(st.get("goal") or "")})
        if not steps:
            problems.append(f"module '{title}': no valid steps left")
            continue
        if not any(s["type"] == "build" for s in steps):
            problems.append(f"module '{title}': has no valid build step")
        modules.append({
            "title": title,
            "concepts": [str(c) for c in raw.get("concepts") or []][:8],
            "why_now": str(raw.get("why_now") or ""),
            "files": files,
            "steps": steps,
        })
    modules = modules[:MAX_MODULES]
    plan = {
        "title": str(data.get("title") or "").strip(),
        "description": str(data.get("description") or "").strip(),
        "learning_target": str(data.get("learning_target") or "").strip()[:100],
        "brief": data.get("brief") if isinstance(data.get("brief"), dict) else {},
        "extensions": [str(e) for e in data.get("extensions") or []][:8],
        "modules": modules,
    }
    if len(modules) < MIN_MODULES:
        problems.append(f"only {len(modules)} valid modules; need at least {MIN_MODULES}")
    return plan, problems


def make_plan(snap: RepoSnapshot, notes: dict, learner: dict, analysis: dict, llm: LLMClient) -> tuple[dict, list[str]]:
    user = (
        f"{learner_text(learner['level'], learner['known_tools'], learner['goal'])}\n\n"
        f"Analyzer summary: {analysis.get('summary', '')}\n"
        f"Technologies: {analysis.get('technologies', [])}\nConcepts found: {analysis.get('concepts', [])}\n"
        f"Main features: {analysis.get('main_features', [])}\n\n"
        f"README:\n<file path=\"README\">\n{snap.readme}\n</file>\n\n"
        f"Run facts: {json.dumps(snap.facts)}\n\n"
        f"Dependencies (file -> files it imports):\n{_dependency_lines(snap)}\n\n"
        f"Notes for every file (from a full read of the code):\n{json.dumps(condensed(notes), ensure_ascii=False)}"
    )
    data, _ = llm.ask_json("plan", PLAN_SYSTEM, user, max_tokens=16000)
    plan, problems = validate_plan(data, snap)
    severe = len(plan["modules"]) < MIN_MODULES or sum(
        1 for m in plan["modules"] if not any(s["type"] == "build" for s in m["steps"])
    ) > len(plan["modules"]) // 2
    if severe:
        data, _ = llm.ask_json("plan_retry", PLAN_SYSTEM, user + repair_note(problems), max_tokens=16000)
        retry_plan, retry_problems = validate_plan(data, snap)
        if len(retry_plan["modules"]) >= len(plan["modules"]):
            plan, problems = retry_plan, retry_problems
    return plan, problems
