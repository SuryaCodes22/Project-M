"""
Review pass: a second AI call per module that checks the written steps against the real code
and returns exact corrections.

Corrections are small text edits: {"step": n, "block": "b2", "find": "...", "replace": "..."}.
They are applied only if `find` appears exactly once in the place named, never in code fields
(code, quotes, the build answer, the injected bug), and edited blocks are checked again.
The checks the server already found (unknown URLs, ...) are given to the reviewer to fix.
"""

from __future__ import annotations

import json

from .llm import LLMClient
from .prompts import REVIEW_SYSTEM
from .repo_reader import RepoSnapshot

# Never edited by the reviewer: real code and the fields the workspace relies on
_LOCKED = {"code", "before", "original", "broken", "solution", "target", "file", "start", "end",
           "language", "id", "type", "symbol", "url", "answer", "after_fix", "truncated"}
_STEP_FIELDS = ("title", "summary", "symptom", "contract")


def _view(steps: list[dict]) -> list[dict]:
    """What the reviewer sees: all text the learner reads, code blocks only by location."""
    def strip(value):
        if isinstance(value, dict):
            out = {}
            for k, v in value.items():
                if k in ("code", "solution", "before"):
                    continue
                out[k] = strip(v)
            return out
        if isinstance(value, list):
            return [strip(v) for v in value]
        return value

    view = []
    for i, s in enumerate(steps):
        item = {"step": i, "type": s["type"], **{k: s[k] for k in _STEP_FIELDS if k in s}}
        if s["type"] == "build":
            item["rebuilds"] = f"{s['target']['file']}::{s['target']['symbol']}"
        if s["type"] == "break":
            item["bug"] = {"file": s["file"], "original": s["original"], "broken": s["broken"]}
        item["blocks"] = strip(s.get("blocks", []))
        view.append(item)
    return view


def _replace_once(container, find: str, replace: str, locked=_LOCKED) -> bool:
    """Replace `find` in the one string field of `container` that contains it exactly once."""
    hits = []

    def walk(value, setter, key=None):
        if key in locked:
            return
        if isinstance(value, str):
            if value.count(find) == 1:
                hits.append((setter, value))
        elif isinstance(value, dict):
            for k, v in value.items():
                walk(v, lambda new, d=value, k=k: d.__setitem__(k, new), k)
        elif isinstance(value, list):
            for idx, v in enumerate(value):
                walk(v, lambda new, lst=value, idx=idx: lst.__setitem__(idx, new))

    walk(container, None)
    if len(hits) != 1:
        return False
    setter, text = hits[0]
    setter(text.replace(find, replace, 1))
    return True


def apply_fixes(steps: list[dict], fixes) -> tuple[int, list[str]]:
    applied, notes = 0, []
    for fx in fixes if isinstance(fixes, list) else []:
        if not isinstance(fx, dict):
            continue
        find, replace = str(fx.get("find") or ""), str(fx.get("replace") or "")
        try:
            step = steps[int(fx.get("step"))]
        except (TypeError, ValueError, IndexError):
            notes.append(f"fix skipped: no step {fx.get('step')!r}")
            continue
        if len(find.strip()) < 3 or find == replace:
            continue
        block_id = fx.get("block")
        if block_id:
            target = next((b for b in step.get("blocks", []) if b.get("id") == block_id), None)
        else:
            target = {k: step[k] for k in _STEP_FIELDS if k in step}
        # The named place first; the model sometimes names the wrong block or step, so then the
        # whole step, then the whole module (the text must still appear exactly once there).
        done = False
        if target is not None and _replace_once(target, find, replace):
            if not block_id:
                step.update(target)
            done = True
        elif _replace_once(step, find, replace) or _replace_once(steps, find, replace):
            done = True
        if done:
            applied += 1
            notes.append(f"fixed step {fx.get('step')}{' ' + block_id if block_id else ''}: {str(fx.get('why') or '')[:120]}")
        else:
            notes.append(f"fix skipped: {find[:50]!r} not found exactly once")
    return applied, notes


def review_module(snap: RepoSnapshot, module: dict, steps: list[dict], problems: list[str],
                  code: str, llm: LLMClient, index: int) -> tuple[list[dict], int, list[str]]:
    """Ask for corrections and apply them. Returns (steps, number of fixes applied, notes)."""
    if not steps:
        return steps, 0, []
    # only problems the reviewer can fix in text (dropped links, missing steps ... are not)
    problems = [p for p in problems if "URL" in p or "not found" in p or "named the changed code" in p
                or "(quiz)" in p]
    user = (f"Module {index}: {module['title']}\n\n"
            f"Problems the automatic checks found (fix these first):\n{json.dumps(problems[:30])}\n\n"
            f"The app's real URLs: {json.dumps(snap.facts.get('routes', []))}\n\n"
            f"Steps to review:\n{json.dumps(_view(steps), ensure_ascii=False)}\n\n"
            f"The real code:\n{code}")
    data, _ = llm.ask_json(f"review_{index}", REVIEW_SYSTEM, user, max_tokens=12000)
    fixes = data.get("fixes", []) if isinstance(data, dict) else []
    applied, notes = apply_fixes(steps, fixes)
    return steps, applied, notes
