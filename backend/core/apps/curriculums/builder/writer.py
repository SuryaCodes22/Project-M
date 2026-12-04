"""
Layer 4: write the steps, then verify each one against the repository.

Every step becomes {"type", "title", "summary", "minutes", "blocks", ...type-specific fields}.

Checks (no AI):
  - blocks: see blocks.clean_blocks (real code lines, official links, valid quizzes)
  - build: target must be a real function; the full answer may not appear in the step;
    the author's code is stored as the hidden "solution" for the compare view
  - break: "original" must match the file exactly once (whitespace-tolerant, then taken from
    the file itself); "broken" must differ; Python files must still parse after the change
A module with broken steps is requested once more with the list of problems.
"""

from __future__ import annotations

import ast
import json
import re

from .blocks import _norm, clean_blocks, exact_snippet
from .llm import LLMClient
from .notes import file_tag
from .planner import resolve_build_target
from .prompts import MODULE_SYSTEM, SETUP_SYSTEM, TOUR_SYSTEM, learner_text, repair_note
from .repo_reader import RepoSnapshot, stub_language

MODULE_CODE_BUDGET = 60_000  # characters of code sent with one module

# "Step 1: ...", "Module 3 - ...", "Lesson 2: ..." (the app shows step numbers itself)
_NUMBER_PREFIX = re.compile(r"^\s*(step|module|lesson|part)\s*\d+(\.\d+)?\s*[:.\-–—]\s*", re.I)


def clean_title(title) -> str:
    return _NUMBER_PREFIX.sub("", str(title or "")).strip()[:200]


def _minutes(value, default: int) -> int:
    try:
        return max(3, min(120, int(value)))
    except (TypeError, ValueError):
        return default


def _base(raw: dict, snap: RepoSnapshot, default_minutes: int) -> tuple[dict, list[str]]:
    blocks, problems = clean_blocks(raw.get("blocks"), snap)
    return {
        "title": clean_title(raw.get("title")),
        "summary": str(raw.get("summary") or "").strip(),
        "minutes": _minutes(raw.get("minutes"), default_minutes),
        "blocks": blocks,
    }, problems


# ── Step finishing (verification) ─────────────────────────────────────────────

def finish_build(raw: dict, planned: dict, snap: RepoSnapshot) -> tuple[dict | None, list[str]]:
    step, problems = _base(raw, snap, 25)
    sym = resolve_build_target(snap, planned.get("target", "")) or resolve_build_target(snap, str(raw.get("target") or ""))
    if sym is None:
        return None, problems + [f"build '{step['title']}': target {planned.get('target')!r} is not a real function"]
    f = snap.files[sym.file]
    solution = f.lines(sym.start, sym.end)
    # The answer must not be handed over in the step itself
    kept = []
    for b in step["blocks"]:
        if b["type"] == "code" and b["file"] == sym.file and b["start"] <= sym.body_start and b["end"] >= sym.body_end:
            problems.append(f"build '{step['title']}': removed a code block that showed the full answer")
            continue
        kept.append(b)
    step["blocks"] = kept
    contract = raw.get("contract") if isinstance(raw.get("contract"), dict) else {}
    step.update({
        "type": "build",
        "title": step["title"] or f"Rebuild {sym.name}",
        "target": {
            "file": sym.file, "symbol": sym.name, "language": f.language,
            "start": sym.start, "end": sym.end, "body_start": sym.body_start, "body_end": sym.body_end,
            "stub": stub_language(f.language),
        },
        "contract": {
            "signature": str(contract.get("signature") or f.lines(sym.start, max(sym.start, sym.body_start - 1)).strip()),
            "inputs": str(contract.get("inputs") or ""),
            "returns": str(contract.get("returns") or ""),
            "called_by": [str(x) for x in contract.get("called_by") or []][:6],
            "rules": [str(x) for x in contract.get("rules") or []][:10],
        },
        "solution": solution,
    })
    if not any(b["type"] == "hints" for b in step["blocks"]):
        problems.append(f"build '{step['title']}': no hints")
    return step, problems


def _python_ok(text: str) -> bool:
    try:
        ast.parse(text)
        return True
    except (SyntaxError, ValueError):
        return False


def finish_break(raw: dict, planned: dict, snap: RepoSnapshot) -> tuple[dict | None, list[str]]:
    step, problems = _base(raw, snap, 15)
    path = str(raw.get("file") or "") or planned.get("target", "").split("::")[0]
    f = snap.files.get(path) or snap.files.get(planned.get("target", "").split("::")[0])
    title = step["title"] or "Break & fix"
    if f is None:
        return None, problems + [f"break '{title}': file {path!r} not in the repo"]
    original = exact_snippet(f.text, str(raw.get("original") or ""))
    if original is None:
        return None, problems + [f"break '{title}': 'original' is not an exact, unique quote of {f.path}"]
    broken = str(raw.get("broken") or "").strip("\n")
    if not broken.strip() or _norm(broken) == _norm(original):
        return None, problems + [f"break '{title}': 'broken' is empty or identical to the original"]
    # keep the original indentation of the first line
    indent = original[: len(original) - len(original.lstrip())]
    if broken.lstrip() == broken and indent:
        broken = indent + broken
    changed = f.text.replace(original, broken, 1)
    if f.language == "Python" and not _python_ok(changed):
        return None, problems + [f"break '{title}': the broken code is not valid Python (the app must still start)"]
    for b in step["blocks"]:
        if b["type"] == "callout":
            b["after_fix"] = True  # the explanation stays hidden until the bug is fixed or revealed
    step.update({
        "type": "break", "title": title, "file": f.path, "original": original, "broken": broken,
        "symptom": str(raw.get("symptom") or ""),
    })
    return step, problems


def finish_simple(kind: str, raw: dict, snap: RepoSnapshot) -> tuple[dict | None, list[str]]:
    step, problems = _base(raw, snap, 10)
    if not step["blocks"]:
        return None, problems + [f"{kind} '{step['title']}': no valid content blocks"]
    step["type"] = kind
    return step, problems


# ── Writing ───────────────────────────────────────────────────────────────────

def write_setup(snap: RepoSnapshot, plan: dict, learner: dict, llm: LLMClient) -> dict:
    files = [snap.files[p] for p in snap.run_files if p in snap.files]
    user = (f"{learner_text(learner['level'], learner['known_tools'], learner['goal'])}\n\n"
            f"Project: {plan.get('brief', {}).get('what_it_does', '')}\n"
            f"Run facts: {json.dumps(snap.facts)}\n\n" + "\n\n".join(file_tag(f) for f in files))
    system = SETUP_SYSTEM.replace("{repo_path}", str(snap.root))
    data, _ = llm.ask_json("setup", system, user, max_tokens=8000)
    step, problems = finish_simple("setup", data if isinstance(data, dict) else {}, snap)
    if step is None or not any(b["type"] == "commands" for b in step["blocks"]):
        data, _ = llm.ask_json("setup_retry", system, user + repair_note(problems + ["include a commands block"]), max_tokens=8000)
        step, _ = finish_simple("setup", data if isinstance(data, dict) else {}, snap)
    if step is None:
        raise ValueError("Could not write the setup step")
    step["title"] = step["title"] or "Run the app on your PC"
    return step


def write_tour(snap: RepoSnapshot, plan: dict, notes: dict, learner: dict, llm: LLMClient) -> dict:
    brief = plan.get("brief", {})
    feature_files = {p for feat in brief.get("features", []) if isinstance(feat, dict) for p in feat.get("files", [])}
    short_notes = [{"path": p, "purpose": n.get("purpose", ""), "role": n.get("role", "")} for p, n in notes.items()]
    user = (f"{learner_text(learner['level'], learner['known_tools'], learner['goal'])}\n\n"
            f"Project brief: {json.dumps(brief, ensure_ascii=False)}\n\n"
            f"What every file does: {json.dumps(short_notes, ensure_ascii=False)}\n\n"
            f"Feature files: {sorted(p for p in feature_files if p in snap.files)}")
    data, _ = llm.ask_json("tour", TOUR_SYSTEM, user, max_tokens=8000)
    step, problems = finish_simple("tour", data if isinstance(data, dict) else {}, snap)
    if step is None:
        data, _ = llm.ask_json("tour_retry", TOUR_SYSTEM, user + repair_note(problems), max_tokens=8000)
        step, _ = finish_simple("tour", data if isinstance(data, dict) else {}, snap)
    if step is None:
        raise ValueError("Could not write the tour step")
    step["title"] = step["title"] or "Tour the app"
    return step


def _module_code(snap: RepoSnapshot, module: dict) -> str:
    """Full files of the module, within budget; build targets always included."""
    parts, used = [], 0
    must = [s["target"].split("::")[0] for s in module["steps"] if s.get("target")]
    for path in dict.fromkeys(must + module["files"]):
        f = snap.files.get(path)
        if f is None:
            continue
        if used + len(f.text) > MODULE_CODE_BUDGET and parts:
            continue
        parts.append(file_tag(f))
        used += len(f.text)
    return "\n\n".join(parts)


def _finish_module(data, module: dict, snap: RepoSnapshot) -> tuple[list[dict], list[str]]:
    raw_steps = data.get("steps", []) if isinstance(data, dict) else []
    raw_steps = [s for s in raw_steps if isinstance(s, dict)]
    steps, problems = [], []
    # match written steps to planned steps by order and type
    pool = list(raw_steps)
    for planned in module["steps"]:
        raw = next((s for s in pool if s.get("type") == planned["type"]), None)
        if raw is None:
            problems.append(f"the planned {planned['type']} step ({planned['target'] or planned['goal'][:40]}) is missing")
            continue
        pool.remove(raw)
        if planned["type"] == "build":
            step, p = finish_build(raw, planned, snap)
        elif planned["type"] == "break":
            step, p = finish_break(raw, planned, snap)
        else:
            step, p = finish_simple(planned["type"], raw, snap)
        problems += p
        if step is not None:
            steps.append(step)
    return steps, problems


def write_module(snap: RepoSnapshot, plan: dict, module: dict, notes: dict, learner: dict,
                 llm: LLMClient, index: int) -> tuple[list[dict], list[str]]:
    module_notes = [notes[p] for p in module["files"] if p in notes]
    user = (f"{learner_text(learner['level'], learner['known_tools'], learner['goal'])}\n\n"
            f"Project brief: {json.dumps(plan.get('brief', {}), ensure_ascii=False)}\n\n"
            f"Module {index} plan (write exactly these steps, in order):\n{json.dumps(module, ensure_ascii=False)}\n\n"
            f"Notes for the module's files:\n{json.dumps(module_notes, ensure_ascii=False)}\n\n"
            f"Code:\n{_module_code(snap, module)}")
    data, _ = llm.ask_json(f"module_{index}", MODULE_SYSTEM, user, max_tokens=20000)
    steps, problems = _finish_module(data, module, snap)
    planned_builds = sum(1 for s in module["steps"] if s["type"] == "build")
    got_builds = sum(1 for s in steps if s["type"] == "build")
    if len(steps) < len(module["steps"]) or got_builds < planned_builds:
        data, _ = llm.ask_json(f"module_{index}_retry", MODULE_SYSTEM, user + repair_note(problems), max_tokens=20000)
        retry_steps, retry_problems = _finish_module(data, module, snap)
        if len(retry_steps) >= len(steps):
            steps, problems = retry_steps, retry_problems
    return steps, problems


def wrapup_step(plan: dict) -> dict:
    """Last step, built without AI from the plan."""
    concepts = list(dict.fromkeys(c for m in plan["modules"] for c in m.get("concepts", [])))
    recap = "\n".join(f"{i}. **{m['title']}**" for i, m in enumerate(plan["modules"], 1))
    blocks = [
        {"type": "text", "md": f"## What you did\n\nYou ran, rebuilt, broke and fixed a real project:\n\n{recap}"},
        {"type": "checklist", "items": concepts[:20] or ["Finished every module"]},
    ]
    if plan.get("extensions"):
        blocks.append({"type": "steps", "items": [{"title": e, "md": ""} for e in plan["extensions"]]})
    blocks.append({"type": "callout", "tone": "success", "title": "Well done",
                   "md": "Keep your copy of the project: it is now yours to extend."})
    for i, b in enumerate(blocks):
        b["id"] = f"b{i}"
    return {"type": "wrapup", "title": "Wrap-up: what you built", "minutes": 5,
            "summary": "A look back at everything you learned, and ideas to keep going.", "blocks": blocks}
