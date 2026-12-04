"""
Step content = a list of typed blocks. This module defines every block type and turns the
AI's raw blocks into clean, verified blocks:

  - unknown or malformed blocks are dropped (never shown broken)
  - code blocks: the AI names a symbol or quotes code; the REAL lines are taken from the file
  - file references must exist in the repo
  - links must point to official documentation sites
  - every block gets a stable id (for saving checklist ticks, quiz answers, opened hints)

The frontend renders exactly these types (src/components/curriculum/blocks/).
"""

from __future__ import annotations

import hashlib
import random
import re
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field, ValidationError, field_validator

from .repo_reader import RepoSnapshot

MAX_CODE_LINES = 120
SMALL_FUNCTION_LINES = 25  # a partial quote of a function this small shows the whole function

# Official documentation sites (a link must be on one of these domains or their subdomains)
DOC_DOMAINS = (
    "docs.python.org", "peps.python.org", "palletsprojects.com", "sqlalchemy.org", "readthedocs.io",
    "python-rq.org", "docs.celeryq.dev", "djangoproject.com", "django-rest-framework.org", "tiangolo.com",
    "pydantic.dev", "pytest.org", "python-babel.github.io", "pypi.org",
    "developer.mozilla.org", "react.dev", "nodejs.org", "expressjs.com", "vuejs.org", "svelte.dev",
    "nextjs.org", "angular.dev", "typescriptlang.org", "vitejs.dev", "vite.dev", "tailwindcss.com",
    "getbootstrap.com", "npmjs.com", "jestjs.io", "vitest.dev", "redux.js.org", "tanstack.com",
    "docs.oracle.com", "spring.io", "go.dev", "pkg.go.dev", "rust-lang.org", "docs.rs",
    "learn.microsoft.com", "kotlinlang.org", "developer.android.com", "developer.apple.com", "swift.org",
    "php.net", "laravel.com", "ruby-doc.org", "rubyonrails.org", "dart.dev", "flutter.dev",
    "postgresql.org", "dev.mysql.com", "sqlite.org", "mongodb.com", "redis.io", "elastic.co",
    "docs.docker.com", "kubernetes.io", "nginx.org", "gunicorn.org", "git-scm.com", "docs.github.com",
    "owasp.org", "jwt.io", "graphql.org", "web.dev", "w3.org", "html.spec.whatwg.org", "json-schema.org",
)


class _Block(BaseModel):
    model_config = {"extra": "ignore"}


class TextBlock(_Block):
    type: Literal["text"]
    md: str = Field(min_length=1)


class CodeBlock(_Block):
    type: Literal["code"]
    file: str
    symbol: str | None = None
    quote: str | None = None
    lines: list[int] | None = None
    start: int | None = None
    end: int | None = None
    note: str = ""


class CommandsBlock(_Block):
    type: Literal["commands"]
    windows: list[str] = []
    macos: list[str] = []
    linux: list[str] = []
    note: str = ""


class ItemsBlock(_Block):
    type: Literal["checklist", "criteria"]
    items: list[str] = Field(min_length=1)


class StepItem(BaseModel):
    title: str
    md: str = ""


class StepsBlock(_Block):
    type: Literal["steps"]
    items: list[StepItem] = Field(min_length=1)


class CalloutBlock(_Block):
    type: Literal["callout"]
    tone: Literal["tip", "warning", "info", "success"] = "info"
    title: str = ""
    md: str = Field(min_length=1)

    @field_validator("tone", mode="before")
    @classmethod
    def _tone(cls, v):
        return v if v in ("tip", "warning", "info", "success") else "info"


class Term(BaseModel):
    term: str
    meaning: str


class TermsBlock(_Block):
    type: Literal["terms"]
    items: list[Term] = Field(min_length=1)


class AnalogyBlock(_Block):
    type: Literal["analogy"]
    md: str = Field(min_length=1)


class QuizBlock(_Block):
    type: Literal["quiz"]
    question: str
    options: list[str] = Field(min_length=2, max_length=6)
    answer: int
    explain: str = ""

    @field_validator("answer")
    @classmethod
    def _answer(cls, v, info):
        opts = info.data.get("options") or []
        if not 0 <= v < len(opts):
            raise ValueError("answer index out of range")
        return v


class HintsBlock(_Block):
    type: Literal["hints"]
    levels: list[str] = Field(min_length=1, max_length=4)


class FlowBlock(_Block):
    type: Literal["flow"]
    steps: list[str] = Field(min_length=2, max_length=12)


class DiffBlock(_Block):
    type: Literal["diff"]
    file: str | None = None
    before: str
    after: str
    note: str = ""


class Link(BaseModel):
    title: str
    url: str


class LinksBlock(_Block):
    type: Literal["links"]
    items: list[Link] = Field(min_length=1)


class MapItem(BaseModel):
    action: str
    files: list[str] = []
    explain: str = ""


class MappingBlock(_Block):
    type: Literal["mapping"]
    items: list[MapItem] = Field(min_length=1)


BLOCK_MODELS = {
    "text": TextBlock, "code": CodeBlock, "commands": CommandsBlock, "checklist": ItemsBlock,
    "criteria": ItemsBlock, "steps": StepsBlock, "callout": CalloutBlock, "terms": TermsBlock,
    "analogy": AnalogyBlock, "quiz": QuizBlock, "hints": HintsBlock, "flow": FlowBlock,
    "diff": DiffBlock, "links": LinksBlock, "mapping": MappingBlock,
}

BLOCK_TYPES_DOC = """Content blocks (use only these; every block is a JSON object):
{"type":"text","md":"markdown (## headings allowed)"}
{"type":"code","file":"path","symbol":"Class.method or function","note":"what to notice"}   <- show a whole function/class
{"type":"code","file":"path","quote":"one or more exact lines copied from the file","note":"..."}  <- show a few lines
{"type":"commands","windows":["cmd"],"macos":["cmd"],"linux":["cmd"],"note":"..."}
{"type":"checklist","items":["..."]}            {"type":"criteria","items":["..."]}
{"type":"steps","items":[{"title":"...","md":"..."}]}
{"type":"callout","tone":"tip|warning|info|success","title":"...","md":"..."}
{"type":"terms","items":[{"term":"...","meaning":"..."}]}
{"type":"analogy","md":"..."}
{"type":"quiz","question":"...","options":["a","b","c","d"],"answer":0,"explain":"why"}
{"type":"hints","levels":["gentle nudge","where to look","partial solution"]}
{"type":"flow","steps":["Browser sends POST /login","routes.login() checks the form","..."]}
{"type":"diff","file":"path","before":"exact current code","after":"improved code","note":"..."}
{"type":"links","items":[{"title":"...","url":"official documentation URL"}]}
{"type":"mapping","items":[{"action":"what the user does in the app","files":["paths"],"explain":"..."}]}
Never write line numbers for code: name the symbol or quote the lines and the app finds them."""


# ── Resolution helpers ────────────────────────────────────────────────────────

def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def find_quote(text: str, quote: str) -> tuple[int, int] | None:
    """
    Find quoted code in a file and return its (start, end) line numbers.
    Exact match first; then a whitespace-insensitive match line by line (the AI often
    changes indentation). Returns None if it isn't there or appears more than once.
    """
    quote = (quote or "").strip("\n")
    if not quote.strip():
        return None
    if text.count(quote) == 1:
        start = text[: text.index(quote)].count("\n") + 1
        return start, start + quote.count("\n")
    file_lines = text.splitlines()
    q_lines = [_norm(line) for line in quote.splitlines() if line.strip()]
    if not q_lines:
        return None
    norm_file = [_norm(line) for line in file_lines]
    hits = []
    for i in range(len(norm_file)):
        if norm_file[i] != q_lines[0]:
            continue
        j, k = i, 0
        while j < len(norm_file) and k < len(q_lines):
            if not norm_file[j]:
                j += 1
                continue
            if norm_file[j] != q_lines[k]:
                break
            j, k = j + 1, k + 1
        if k == len(q_lines):
            hits.append((i + 1, j))
    return hits[0] if len(hits) == 1 else None


def exact_snippet(text: str, quote: str) -> str | None:
    """The file's own text for a quote (so later string replacement matches exactly)."""
    found = find_quote(text, quote)
    if not found:
        return None
    start, end = found
    return "\n".join(text.splitlines()[start - 1:end])


def _link_ok(url: str) -> bool:
    try:
        u = urlparse(url)
    except ValueError:
        return False
    host = (u.hostname or "").lower()
    return u.scheme == "https" and any(host == d or host.endswith("." + d) for d in DOC_DOMAINS)


def _resolve_code(block: CodeBlock, snap: RepoSnapshot) -> dict | None:
    f = snap.files.get(block.file)
    sym = None
    if block.symbol:
        sym = snap.find_symbol(f"{block.file}::{block.symbol}" if f else block.symbol)
        if sym:
            f = snap.files[sym.file]
    if f is None:
        return None
    if sym:
        start, end = sym.start, sym.end
    elif block.quote:
        found = find_quote(f.text, block.quote)
        if not found:
            return None
        start, end = found
        # A quote that cuts a small function short (or spills from one into the next) shows
        # the whole function instead, so the note never describes lines that aren't visible.
        # (A few lines from the middle of a function stay as they are.)
        touched = [s for s in f.symbols if s.kind == "function" and s.start <= end and s.end >= start
                   and not (start <= s.start and end >= s.end)                   # not already whole
                   and (start < s.body_start or start < s.start or end > s.end)]  # cut at the signature or a boundary
        small = [s for s in touched if s.end - s.start + 1 <= SMALL_FUNCTION_LINES]
        if small and len(touched) == len(small):
            start, end = min(start, *(s.start for s in small)), max(end, *(s.end for s in small))
    else:
        rng = block.lines or ([block.start, block.end] if block.start and block.end else None)
        if not (rng and len(rng) == 2 and 1 <= rng[0] <= rng[1] <= f.line_count):
            return None
        start, end = rng
    truncated = end - start + 1 > MAX_CODE_LINES
    if truncated:
        end = start + MAX_CODE_LINES - 1
    return {
        "type": "code", "file": f.path, "start": start, "end": end,
        "language": (f.language or "").lower(), "code": f.lines(start, end),
        "symbol": sym.name if sym else "", "note": block.note, "truncated": truncated,
    }


def clean_blocks(raw_blocks, snap: RepoSnapshot) -> tuple[list[dict], list[str]]:
    """Validate and resolve a step's blocks. Returns (clean blocks, problems found)."""
    clean, problems = [], []
    for i, raw in enumerate(raw_blocks if isinstance(raw_blocks, list) else []):
        if not isinstance(raw, dict):
            problems.append(f"block {i}: not an object")
            continue
        kind = raw.get("type")
        model = BLOCK_MODELS.get(kind)
        if model is None:
            problems.append(f"block {i}: unknown type {kind!r}")
            continue
        try:
            block = model.model_validate(raw)
        except ValidationError as exc:
            problems.append(f"block {i} ({kind}): {exc.errors()[0]['msg']}")
            continue

        if isinstance(block, CodeBlock):
            data = _resolve_code(block, snap)
            if data is None:
                problems.append(f"block {i} (code): {block.file}::{block.symbol or (block.quote or '')[:40]!r} not found")
                continue
        elif isinstance(block, LinksBlock):
            items = [link.model_dump() for link in block.items if _link_ok(link.url)]
            if len(items) < len(block.items):
                dropped = sorted({urlparse(link.url).hostname or link.url for link in block.items if not _link_ok(link.url)})
                problems.append(f"block {i} (links): dropped non-official link(s): {', '.join(dropped)}")
            if not items:
                continue
            data = {"type": "links", "items": items}
        elif isinstance(block, QuizBlock):
            # Shuffle options: models put the right answer in the same place far too often.
            # Seeded by the question, so rebuilding the same content gives the same order.
            order = list(range(len(block.options)))
            random.Random(hashlib.sha256(block.question.encode()).hexdigest()).shuffle(order)
            data = block.model_dump()
            data["options"] = [block.options[k] for k in order]
            data["answer"] = order.index(block.answer)
            # A right answer much longer than every wrong one can be guessed without reading
            lengths = [len(o) for o in block.options]
            others = [n for k, n in enumerate(lengths) if k != block.answer]
            if others and lengths[block.answer] > 1.4 * max(others) and lengths[block.answer] - max(others) > 15:
                problems.append(f"block {i} (quiz): the right answer is much longer than the wrong ones; "
                                f"make the wrong options as long and specific (question: {block.question[:60]!r})")
        elif isinstance(block, MappingBlock):
            items = []
            for item in block.items:
                files = [p for p in item.files if p in snap.files]
                items.append({"action": item.action, "files": files, "explain": item.explain})
            data = {"type": "mapping", "items": items}
        elif isinstance(block, DiffBlock):
            data = block.model_dump()
            f = snap.files.get(block.file or "")
            if f is not None:
                exact = exact_snippet(f.text, block.before)
                if exact is None:
                    data["file"] = None  # an illustration, not a quote of the real file
                else:
                    data["before"] = exact
            else:
                data["file"] = None
        elif isinstance(block, CommandsBlock):
            if not (block.windows or block.macos or block.linux):
                problems.append(f"block {i} (commands): empty")
                continue
            data = block.model_dump()
        else:
            data = block.model_dump()

        data["id"] = f"b{len(clean)}"
        clean.append(data)
    return clean, problems
