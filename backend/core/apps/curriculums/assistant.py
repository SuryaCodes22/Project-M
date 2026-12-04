"""
The learning assistant: answers a learner's questions about the step they are on.

Context given to the AI, built fresh for every question:
- the step (its text, code, quiz, hints, task), the other steps of its module,
- the files the step is about, read from the learner's own copy (so it sees their attempt),
- the learner's progress on the step (Build started? bug added? quiz answered?),
- the last messages of this step's chat.

Secrets stay secret: a Build step's answer is never sent while it would still be the answer
(the original function is hidden until the learner has written their own), and a Break step's
bug is marked as secret with rules about when it may be revealed.
"""

from __future__ import annotations

import json
from datetime import timezone

from . import workspace
from .builder.config import get_settings
from .builder.llm import AllModelsBusy, LLMClient, LLMError

HISTORY = 12             # earlier messages of this step's chat sent with each question
MAX_FILE_CHARS = 14000   # per file
MAX_CODE_CHARS = 32000   # all files together
HIDDEN = "[hidden: this is the function the learner is rebuilding]"


class AssistantUnavailable(Exception):
    """The AI can't answer right now; the message is safe to show the learner."""


# ── The step as text ──────────────────────────────────────────────────────────

def _block_text(b: dict, state: dict, solved: bool) -> str:
    t = b.get("type")
    if b.get("after_fix") and not solved:
        return ""  # the "why it broke" explanation: hidden until the bug is fixed
    if t in ("text", "analogy"):
        return b.get("md", "")
    if t == "callout":
        return f"[{b.get('tone', 'info')}] {b.get('title', '')}\n{b.get('md', '')}".strip()
    if t == "code":
        where = f"{b.get('file')} lines {b.get('start')}-{b.get('end')}"
        return f"Code shown ({where}):\n```\n{b.get('code', '')}\n```\n{b.get('note', '')}".strip()
    if t == "commands":
        return "Commands: " + json.dumps({k: b.get(k) for k in ("windows", "macos", "linux") if b.get(k)})
    if t in ("checklist", "criteria"):
        title = "Done when" if t == "criteria" else "Checklist"
        return title + ":\n" + "\n".join(f"- {i}" for i in b.get("items", []))
    if t == "steps":
        return "\n".join(f"{n}. {i.get('title')}: {i.get('md', '')}" for n, i in enumerate(b.get("items", []), 1))
    if t == "terms":
        return "\n".join(f"- {i.get('term')}: {i.get('meaning')}" for i in b.get("items", []))
    if t == "quiz":
        options = "\n".join(f"  {chr(65 + n)}. {o}" for n, o in enumerate(b.get("options", [])))
        picked = (state.get(f"b:{b.get('id')}") or {}).get("picked")
        status = (f"the learner picked {chr(65 + picked)}" if isinstance(picked, int)
                  else "the learner has NOT answered yet")
        right = chr(65 + int(b.get("answer", 0)))
        return (f"Quiz: {b.get('question')}\n{options}\nRight answer: {right} ({status}). "
                f"Explanation: {b.get('explain', '')}")
    if t == "hints":
        opened = int((state.get(f"b:{b.get('id')}") or {}).get("opened") or 0)
        levels = b.get("levels", [])
        return (f"Hints the step offers, in order (the learner has opened {opened} of {len(levels)}; "
                f"don't go beyond the next one):\n" + "\n".join(f"{n}. {h}" for n, h in enumerate(levels, 1)))
    if t == "flow":
        return "Flow: " + " -> ".join(b.get("steps", []))
    if t == "diff":
        return f"Change in {b.get('file') or 'the code'}:\nBefore:\n{b.get('before')}\nAfter:\n{b.get('after')}\n{b.get('note', '')}"
    if t == "mapping":
        return "\n".join(f"- {i.get('action')}: {', '.join(i.get('files', []))} {i.get('explain', '')}" for i in b.get("items", []))
    if t == "links":
        return "Links: " + ", ".join(i.get("title", "") for i in b.get("items", []))
    return ""


def step_text(node, state: dict) -> str:
    p = node.content_payload or {}
    kind = node.node_type
    ws = (state.get("workspace") or {}).get("status") or state.get("status") or ""
    solved = ws == "fixed"
    lines = [f"Step type: {kind}", f"Title: {node.title}"]
    if p.get("summary"):
        lines.append(f"Summary: {p['summary']}")
    if kind == "BUILD":
        t = p.get("target") or {}
        c = p.get("contract") or {}
        lines.append(f"TASK: the learner rewrites `{t.get('symbol')}` in {t.get('file')} from scratch.")
        lines.append(f"Signature: {c.get('signature', '')}\nInputs: {c.get('inputs', '')}\n"
                     f"Returns: {c.get('returns', '')}\nCalled by: {', '.join(c.get('called_by') or [])}")
        if c.get("rules"):
            lines.append("Rules:\n" + "\n".join(f"- {r}" for r in c["rules"]))
        lines.append(f"Learner's progress: {'started (the function was replaced by a TODO stub)' if ws == 'started' else 'not started yet' if not ws else ws}")
    if kind == "BREAK":
        lines.append(f"What the learner will see when the bug is in: {p.get('symptom', '')}")
        lines.append(f"Learner's progress: " + {"broken": "the bug is in their copy; they are hunting it",
                                                  "fixed": "they fixed the bug", "original": "the file was restored"}
                     .get(ws, "the bug has not been added yet"))
        lines.append("SECRET bug (see the rules about revealing it): in "
                     f"{p.get('file')}, this code\n```\n{p.get('original', '')}\n```\nwas changed to\n```\n{p.get('broken', '')}\n```")
    for b in p.get("blocks", []):
        text = _block_text(b, state, solved)
        if text:
            lines.append(text)
    return "\n\n".join(lines)


def module_text(journey, node) -> str:
    nodes = journey.curriculum.nodes.filter(module_index=node.module_index).order_by("order_index")
    items = [f"{'-> ' if n.id == node.id else '   '}{n.order_index}. [{n.node_type}] {n.title}" for n in nodes]
    return f"Module: {node.module_title or 'Getting started'}\n" + "\n".join(items)


# ── The learner's own code ────────────────────────────────────────────────────

def _hide_build_answer(node, rel: str, text: str) -> str:
    """While the target function still holds the original code, don't send it."""
    p = node.content_payload or {}
    t = p.get("target") or {}
    if node.node_type != "BUILD" or t.get("file") != rel:
        return text
    current = workspace._current_symbol_code(text, t.get("language", ""), rel, t.get("symbol", ""))
    if current is None:
        return text
    solution = p.get("solution", "")
    if solution and current.strip() == solution.strip():
        return text.replace(current, f"{current.splitlines()[0]}\n    {HIDDEN}", 1)
    return text.replace(current, f"# --- the learner's current version of {t.get('symbol')} ---\n{current}\n"
                                 f"# --- end of the learner's version ---", 1)


def code_text(journey, node) -> str:
    try:
        root = workspace._root(journey)
    except workspace.WorkspaceError:
        return "(The learner's copy of the project isn't available; use the code shown in the step.)"
    parts, used = [], 0
    for rel in workspace.step_files(node):
        try:
            text, _ = workspace._read(workspace._safe_path(root, rel))
        except (workspace.WorkspaceError, OSError, UnicodeDecodeError):
            continue
        text = _hide_build_answer(node, rel, text)
        if len(text) > MAX_FILE_CHARS:
            text = text[:MAX_FILE_CHARS] + "\n... (file continues)"
        if used + len(text) > MAX_CODE_CHARS:
            parts.append(f"=== {rel} (left out: too long for one question)")
            continue
        used += len(text)
        parts.append(f"=== {rel} (the learner's copy, as it is now)\n{text}")
    return "\n\n".join(parts) or "(No files for this step.)"


# ── The conversation ──────────────────────────────────────────────────────────

RULES = """You are the Project-M guide: a friendly, patient tutor. The learner is rebuilding a real
open-source project step by step to learn how it works. Their level: {level}.

How to answer:
- Simple English, short (usually under 150 words), Markdown. Code in fenced blocks with the language.
- Base every answer on THIS project's real code below. Name the files and functions you mean.
- If the answer isn't in the context, say you're not sure rather than guessing. Never invent files,
  functions or URLs.
- Questions unrelated to programming: answer in one line and bring them back to the step.

Teaching rules (important):
- BUILD step: the learner must write the function themselves. NEVER write its body or a near-complete
  version, even if asked. Give one hint at a time, ask what they tried, point at the rules and the
  "done when" checks. You may review their current version: say what is wrong and why, without
  writing the fix. Tiny generic examples of a language feature (not their function) are fine.
- BREAK step: the bug is SECRET. Don't say where or what it is. Help them hunt: what do they see,
  which file and function handles that, what to print or log. Reveal it only if they clearly give up
  or ask for the answer after trying, or after they fixed it.
- QUIZ: if they haven't answered, don't give the answer; help them reason. After they answered, explain.
- Lessons, tour, setup, review: explain freely and concretely, with the real code."""


def build_messages(journey, node, question) -> list[dict]:
    state = (journey.node_state or {}).get(str(node.id)) or {}
    level = (journey.curriculum.difficulty or "BEGINNER").lower()
    context = (f"{RULES.format(level=level)}\n\n"
               f"Curriculum: {journey.curriculum.title}\n\n"
               f"{module_text(journey, node)}\n\n"
               f"THE STEP THE LEARNER IS ON\n{step_text(node, state)}\n\n"
               f"THE CODE\n{code_text(journey, node)}")
    earlier = journey.assistant_messages.filter(node=node, created_at__lt=question.created_at) \
        .order_by("-created_at")[:HISTORY]
    messages = [{"role": "system", "content": context}]
    messages += [{"role": m.role, "content": m.content} for m in reversed(earlier)]
    messages.append({"role": "user", "content": question.content})
    return messages


def reply(journey, node, question) -> tuple[str, str]:
    """The assistant's answer to `question`. Raises AssistantUnavailable if the AI can't answer now."""
    s = get_settings()
    llm = LLMClient(models=s.assistant_models, timeout=s.assistant_timeout_seconds)
    try:
        return llm.ask_text("assistant", build_messages(journey, node, question), max_tokens=1500)
    except AllModelsBusy as exc:
        when = exc.retry_at.astimezone(timezone.utc).strftime("%H:%M UTC")
        raise AssistantUnavailable(f"The free AI models have reached their limit. Try again after {when}.") from exc
    except LLMError as exc:
        raise AssistantUnavailable("The assistant couldn't answer right now. Try again in a minute.") from exc
