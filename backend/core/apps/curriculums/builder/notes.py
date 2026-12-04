"""
Layer 2: the AI reads every teachable file, line by line, and writes structured notes.

- Files are sent in batches (whole files, never cut in half).
- Coverage is checked against layer 1: a file without notes, or whose notes skip most of
  its functions, is sent again once. Anything still missing gets basic notes from layer 1
  (marked ai_read=False) so the plan still knows the file exists.
- Notes are cached per (path, content hash, builder version): a repo is read only once,
  and other skill levels / other learners reuse the notes.
"""

from __future__ import annotations

from collections.abc import Callable

from . import BUILDER_VERSION
from .config import get_settings
from .llm import LLMClient
from .prompts import NOTES_SYSTEM
from .repo_reader import RepoSnapshot, SourceFile


def file_tag(f: SourceFile) -> str:
    return f'<file path="{f.path}">\n{f.text}\n</file>'


def _batches(files: list[SourceFile], max_chars: int) -> list[list[SourceFile]]:
    out, cur, size = [], [], 0
    for f in files:
        if cur and size + len(f.text) > max_chars:
            out.append(cur)
            cur, size = [], 0
        cur.append(f)
        size += len(f.text)
    if cur:
        out.append(cur)
    return out


def _covers_symbols(f: SourceFile, note: dict) -> bool:
    """Notes must describe most of the file's functions (tiny dunder methods may be skipped)."""
    real = [s.name for s in f.symbols if not s.name.split(".")[-1].startswith("__")]
    if len(real) < 3:
        return True
    noted = {str(s.get("name", "")).split("(")[0] for s in note.get("symbols", []) if isinstance(s, dict)}
    noted |= {n.split(".")[-1] for n in noted}
    hit = sum(1 for n in real if n in noted or n.split(".")[-1] in noted)
    return hit / len(real) >= 0.6


def _basic_note(f: SourceFile) -> dict:
    return {
        "path": f.path, "purpose": "", "role": "other", "concepts": [], "ai_read": False,
        "symbols": [{"name": s.name, "does": "", "concepts": []} for s in f.symbols],
        "build_candidates": [], "break_candidates": [], "quality": {"good": [], "improve": []},
    }


def read_all_files(
    snap: RepoSnapshot,
    llm: LLMClient,
    on_progress: Callable[[int, int], None] | None = None,
) -> dict[str, dict]:
    """Return {path: notes} for every teachable file."""
    from apps.curriculums.models import RepoFileNote

    files = snap.teachable
    notes: dict[str, dict] = {}
    cached = RepoFileNote.objects.filter(
        builder_version=BUILDER_VERSION, path__in=[f.path for f in files]
    )
    by_key = {(c.path, c.sha256): c.notes for c in cached}
    for f in files:
        if (f.path, f.sha256) in by_key:
            notes[f.path] = by_key[(f.path, f.sha256)]

    max_chars = get_settings().curriculum_notes_batch_chars
    todo = [f for f in files if f.path not in notes]
    total_batches = len(_batches(todo, max_chars)) or 1
    done_batches = 0

    for round_no in (1, 2):
        if not todo:
            break
        retry: list[SourceFile] = []
        for batch in _batches(todo, max_chars):
            names = [f.path for f in batch]
            user = (f"Repository files to read (round {round_no}). Write notes for ALL of these: {names}\n\n"
                    + "\n\n".join(file_tag(f) for f in batch))
            data, model = llm.ask_json(f"notes_r{round_no}", NOTES_SYSTEM, user, max_tokens=24000)
            entries = data.get("files", []) if isinstance(data, dict) else data
            got = {}
            for entry in entries if isinstance(entries, list) else []:
                if isinstance(entry, dict):
                    path = str(entry.get("path", "")).lstrip("./")
                    got[path] = entry
            for f in batch:
                entry = got.get(f.path)
                if entry is None or not _covers_symbols(f, entry):
                    retry.append(f)
                    continue
                entry["path"] = f.path
                entry["ai_read"] = True
                notes[f.path] = entry
                RepoFileNote.objects.update_or_create(
                    path=f.path, sha256=f.sha256, builder_version=BUILDER_VERSION,
                    defaults={"notes": entry, "model": model},
                )
            done_batches += 1
            if on_progress:
                on_progress(done_batches, total_batches)
        todo = retry
        if todo:
            total_batches += len(_batches(todo, max_chars))

    for f in todo:  # still missing after a second try: keep the file in the picture anyway
        notes[f.path] = _basic_note(f)
    return notes


def condensed(notes: dict[str, dict]) -> list[dict]:
    """Shorter notes for the planning prompt (drops quotes and long lists)."""
    out = []
    for path, n in notes.items():
        out.append({
            "path": path,
            "purpose": n.get("purpose", ""),
            "role": n.get("role", ""),
            "concepts": n.get("concepts", [])[:8],
            "symbols": [{"name": s.get("name"), "does": s.get("does", "")}
                        for s in n.get("symbols", [])[:30] if isinstance(s, dict)],
            "build_candidates": n.get("build_candidates", [])[:4],
            "break_ideas": [b.get("idea") for b in n.get("break_candidates", [])[:3] if isinstance(b, dict)],
            "improve": (n.get("quality") or {}).get("improve", [])[:3],
        })
    return out
