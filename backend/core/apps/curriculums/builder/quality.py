"""
Quality report for a built curriculum (no AI). Measures what we care about, so prompt and
pipeline changes can be compared with numbers instead of impressions.

    python manage.py curriculum_report <curriculum id> [--json]

Sections: structure, coverage, accuracy (URLs, file paths), quizzes, builds, breaks.
Every problem is listed with its step, so it can be fixed in the builder.
"""

from __future__ import annotations

import ast
import re
from collections import Counter
from pathlib import Path

from .repo_reader import RepoSnapshot, read_repo
from .routes import RouteChecker, extract_routes

_INLINE_CODE = re.compile(r"`([^`\n]+)`")
_FILE_LIKE = re.compile(r"^[\w.\-/]+\.(py|js|jsx|ts|tsx|go|java|rb|php|html|css|json|ya?ml|toml|cfg|ini|txt|md|env|flaskenv|sql)$")


# "res.json", "app.run", "self.save" ... are method calls, not file names
_OBJECTS = {"res", "req", "app", "module", "exports", "console", "process", "window", "document", "this",
            "self", "cls", "os", "sys", "path", "json", "request", "response", "db", "session", "router", "ctx"}


def _texts(value):
    """Every string inside a block (markdown, items, notes, options ...)."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for k, v in value.items():
            if k not in ("code", "before", "after", "original", "broken", "solution", "id", "language", "url"):
                yield from _texts(v)
    elif isinstance(value, list):
        for v in value:
            yield from _texts(v)


def _step_text(payload: dict) -> str:
    return "\n".join(_texts({k: v for k, v in payload.items() if k not in ("target",)}))


def _files_in_text(text: str) -> set[str]:
    out = set()
    for m in _INLINE_CODE.finditer(text):
        token = m.group(1).strip().strip("'\"")
        stem = token.split(".", 1)[0]
        if _FILE_LIKE.match(token) and not token.startswith(("http", "/")) and stem not in _OBJECTS:
            out.add(token)
    return out


def _file_exists(snap: RepoSnapshot, ref: str) -> bool:
    if ref in snap.files:
        return True
    if any(ref in f.text for f in snap.files.values()) or any(ref + "(" in f.text for f in snap.files.values()):
        return True  # a name the code itself uses (an output file, a template name ...)
    name = ref.rsplit("/", 1)[-1]
    return any(p == ref or p.endswith("/" + ref) or p.rsplit("/", 1)[-1] == name for p in snap.files) or \
        (snap.root / ref).exists()


def report(curriculum, snap: RepoSnapshot | None = None) -> dict:
    project = curriculum.user_project
    if snap is None:
        snap = read_repo(Path(project.local_path))
    checker = RouteChecker(extract_routes(snap))
    nodes = list(curriculum.nodes.order_by("order_index"))
    issues: list[dict] = []

    def issue(node, kind, detail, severity="warn"):
        issues.append({"step": node.order_index, "title": node.title, "type": node.node_type,
                       "kind": kind, "severity": severity, "detail": detail})

    # ── structure
    types = [n.node_type for n in nodes]
    run, longest = 0, 0
    for t in types:
        run = run + 1 if t == "LESSON" else 0
        longest = max(longest, run)
    titles = Counter(n.title.strip().lower() for n in nodes)
    for n in nodes:
        if titles[n.title.strip().lower()] > 1:
            issue(n, "duplicate-title", n.title)
    minutes = sum(int(n.content_payload.get("minutes") or 0) for n in nodes)

    # ── coverage + accuracy, per step
    shown_ranges: dict[str, list[tuple[int, int]]] = {}
    touched_files: set[str] = set()
    links = 0
    for n in nodes:
        p = n.content_payload or {}
        text = _step_text(p)
        if len(text) < 300 and n.node_type not in ("WRAPUP",):
            issue(n, "thin-step", f"only {len(text)} characters of text")
        for b in p.get("blocks", []):
            if b.get("type") == "code":
                shown_ranges.setdefault(b["file"], []).append((b["start"], b["end"]))
                touched_files.add(b["file"])
            elif b.get("type") == "mapping":
                for item in b.get("items", []):
                    touched_files.update(item.get("files", []))
            elif b.get("type") == "links":
                links += len(b.get("items", []))
        if p.get("target"):
            touched_files.add(p["target"]["file"])
            shown_ranges.setdefault(p["target"]["file"], []).append((p["target"]["start"], p["target"]["end"]))
        if p.get("file"):
            touched_files.add(p["file"])
        for ref in _files_in_text(text):
            if _file_exists(snap, ref):
                touched_files.update(x for x in snap.files if x == ref or x.endswith("/" + ref))
            else:
                issue(n, "unknown-file", ref)
        for url in checker.unknown_in(text):
            issue(n, "unknown-url", url)

    # files worth teaching: source code, not migrations or tiny glue files
    source = [f for f in snap.teachable if f.category == "source" and "migrations/" not in f.path
              and f.line_count >= 15]
    important = [s for f in source for s in f.symbols if s.kind == "function" and s.body_lines >= 5]

    def shown(sym):
        return any(a <= sym.start and sym.end <= b or (a <= sym.body_start <= b)
                   for a, b in shown_ranges.get(sym.file, []))

    covered_syms = [s for s in important if shown(s)]
    uncovered_files = sorted(f.path for f in source if f.path not in touched_files)

    # ── quizzes
    quizzes = [(n, b) for n in nodes for b in n.content_payload.get("blocks", []) if b.get("type") == "quiz"]
    positions = Counter(b["answer"] for _, b in quizzes)
    longest_is_answer = sum(
        1 for _, b in quizzes
        if len(b["options"][b["answer"]]) == max(len(o) for o in b["options"])
        and sum(len(o) == len(b["options"][b["answer"]]) for o in b["options"]) == 1
    )
    for n, b in quizzes:
        if len(set(o.strip().lower() for o in b["options"])) < len(b["options"]):
            issue(n, "quiz-duplicate-options", b["question"][:80])

    # ── builds
    builds = [n for n in nodes if n.node_type == "BUILD"]
    build_sizes = []
    for n in builds:
        p = n.content_payload
        t = p.get("target", {})
        size = (t.get("body_end", 0) - t.get("body_start", 0) + 1) if t else 0
        build_sizes.append(size)
        hints = next((len(b["levels"]) for b in p.get("blocks", []) if b["type"] == "hints"), 0)
        if hints < 3:
            issue(n, "build-few-hints", f"{hints} hint levels")
        from .writer import gives_away
        for b in p.get("blocks", []):
            if b["type"] == "hints" and any(gives_away(h, p.get("solution", "")) for h in b["levels"]):
                issue(n, "build-hint-gives-answer", "a hint contains most of the answer", "error")
        if not p.get("contract", {}).get("rules"):
            issue(n, "build-no-rules", "contract has no rules")
        if not any(b["type"] == "criteria" for b in p.get("blocks", [])):
            issue(n, "build-no-criteria", "no 'done when' checks")
        if size < 4:
            issue(n, "build-too-small", f"{size} body lines", "info")
        if size > 60:
            issue(n, "build-too-big", f"{size} body lines", "info")
        f = snap.files.get(t.get("file", ""))
        if f is None or p.get("solution", "") not in f.text:
            issue(n, "build-stale", "the function changed since the curriculum was built", "error")

    # ── breaks
    breaks = [n for n in nodes if n.node_type == "BREAK"]
    for n in breaks:
        p = n.content_payload
        f = snap.files.get(p.get("file", ""))
        if f is None or f.text.count(p.get("original", "")) != 1:
            issue(n, "break-stale", "the original lines are no longer in the file exactly once", "error")
            continue
        if f.language == "Python":
            try:
                ast.parse(f.text.replace(p["original"], p["broken"], 1))
            except SyntaxError:
                issue(n, "break-syntax", "the bug makes the file invalid Python", "error")
        if not p.get("symptom"):
            issue(n, "break-no-symptom", "no description of what the learner will see")
        lowered = (n.title + " " + p.get("summary", "")).lower()
        changed = set(re.findall(r"\w+", p["original"])) ^ set(re.findall(r"\w+", p["broken"]))
        giveaway = [w for w in changed if len(w) > 3 and w.lower() in lowered]
        if giveaway:
            issue(n, "break-title-spoiler", f"title/summary names the changed code: {giveaway[:3]}")

    severity = Counter(i["severity"] for i in issues)
    return {
        "curriculum": str(curriculum.id), "title": curriculum.title, "level": curriculum.difficulty,
        "structure": {
            "steps": len(nodes), "by_type": dict(Counter(types)), "modules": len({n.module_index for n in nodes}) - 2,
            "longest_lesson_run": longest, "minutes": minutes, "links": links,
        },
        "coverage": {
            "source_files": len(source), "source_files_touched": len(source) - len(uncovered_files),
            "file_coverage": round(1 - len(uncovered_files) / max(len(source), 1), 2),
            "uncovered_files": uncovered_files,
            "important_functions": len(important), "important_functions_shown": len(covered_syms),
            "function_coverage": round(len(covered_syms) / max(len(important), 1), 2),
        },
        "routes": {"found": len(checker.routes), "checkable": checker.usable},
        "quizzes": {"count": len(quizzes), "answer_positions": dict(sorted(positions.items())),
                    "longest_option_is_answer": longest_is_answer},
        "builds": {"count": len(builds), "body_lines": build_sizes},
        "breaks": {"count": len(breaks)},
        "issues": issues,
        "issue_counts": dict(severity),
    }


def format_report(r: dict) -> str:
    s, c, q = r["structure"], r["coverage"], r["quizzes"]
    lines = [
        f"{r['title']} ({r['level']})",
        f"  steps {s['steps']} {s['by_type']} | modules {s['modules']} | ~{s['minutes']} min | links {s['links']}"
        f" | longest lesson run {s['longest_lesson_run']}",
        f"  coverage: files {c['source_files_touched']}/{c['source_files']} ({c['file_coverage']:.0%}),"
        f" important functions shown {c['important_functions_shown']}/{c['important_functions']} ({c['function_coverage']:.0%})",
        f"  not touched: {', '.join(c['uncovered_files']) or '-'}",
        f"  routes found {r['routes']['found']} (URL check {'on' if r['routes']['checkable'] else 'off'})",
        f"  quizzes {q['count']} | answer positions {q['answer_positions']} | longest option is answer {q['longest_option_is_answer']}",
        f"  builds {r['builds']['count']} body lines {r['builds']['body_lines']} | breaks {r['breaks']['count']}",
        f"  issues {r['issue_counts'] or 'none'}",
    ]
    for i in r["issues"]:
        lines.append(f"    [{i['severity']}] step {i['step']} {i['type']} '{i['title'][:50]}': {i['kind']} - {i['detail']}")
    return "\n".join(lines)
