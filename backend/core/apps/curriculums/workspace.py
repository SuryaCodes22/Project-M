"""
Changes to the learner's own downloaded copy of the project (~/.project-m/repositories/<id>).

  start_build  - remove the body of the target function (signature and docstring stay, so the
                 file still loads) and put a TODO stub there
  compare      - the learner's current version of the function next to the author's
  inject_break - apply the step's bug
  check_fix    - is the bug gone?
  restore      - put every file this step changed back exactly as it was

Safety: every file is backed up before its first change (~/.project-m/backups/<journey>/<step>/),
paths can't leave the project folder, and only files named by the step are touched.
Line endings (CRLF/LF) are preserved.
"""

from __future__ import annotations

import ast
import hashlib
import shutil
from pathlib import Path

from .builder.repo_reader import BRACE_LANGUAGES, brace_symbols, python_symbols

BACKUP_ROOT = Path.home() / ".project-m" / "backups"


class WorkspaceError(Exception):
    """A message the learner can act on."""


def _root(journey) -> Path:
    project = journey.user_project
    if project is None or not project.local_path:
        raise WorkspaceError("Your copy of this project isn't on this PC. Save the project again from My Projects.")
    root = Path(project.local_path).resolve()
    if not root.is_dir():
        raise WorkspaceError(f"The project folder is missing: {root}")
    return root


def _safe_path(root: Path, rel: str) -> Path:
    p = (root / rel).resolve()
    if not p.is_relative_to(root) or not p.is_file():
        raise WorkspaceError(f"File not found in your project: {rel}")
    return p


def _read(path: Path) -> tuple[str, bool]:
    raw = path.read_bytes().decode("utf-8")
    crlf = "\r\n" in raw
    return raw.replace("\r\n", "\n"), crlf


def _write(path: Path, text: str, crlf: bool) -> None:
    path.write_bytes((text.replace("\n", "\r\n") if crlf else text).encode("utf-8"))


def _backup_dir(journey, node) -> Path:
    return BACKUP_ROOT / str(journey.id) / str(node.id)


def _backup(journey, node, root: Path, rel: str) -> None:
    target = _backup_dir(journey, node) / rel
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(root / rel, target)


def _state(journey, node, **changes) -> dict:
    current = dict((journey.node_state or {}).get(str(node.id), {}).get("workspace") or {})
    current.update(changes)
    journey.save_node_state(str(node.id), {"workspace": current})
    return current


def _comment(language: str) -> str:
    return "#" if language in ("Python", "Ruby", "Shell") else "//"


# ── Build ─────────────────────────────────────────────────────────────────────

def start_build(journey, node) -> dict:
    payload = node.content_payload
    target, solution = payload.get("target") or {}, payload.get("solution") or ""
    if not target.get("stub"):
        raise WorkspaceError("This step can't change your files automatically. Delete the function body yourself.")
    root = _root(journey)
    path = _safe_path(root, target["file"])
    text, crlf = _read(path)
    if text.count(solution) != 1:
        state = (journey.node_state or {}).get(str(node.id), {}).get("workspace", {})
        if state.get("status") == "started":
            return state  # already done
        raise WorkspaceError("This function was already changed in your copy. Use \"Restore original\" first.")

    offset = text[: text.index(solution)].count("\n") + 1 - target["start"]
    body_start, body_end = target["body_start"] + offset, target["body_end"] + offset
    lines = text.split("\n")
    first_body = next((lines[i] for i in range(body_start - 1, body_end) if lines[i].strip()), "    ")
    indent = first_body[: len(first_body) - len(first_body.lstrip())]
    stub = [f"{indent}{_comment(target['language'])} TODO(Project-M): rebuild this. The rules are in your step.",
            f"{indent}{target['stub']}"]
    new_text = "\n".join(lines[: body_start - 1] + stub + lines[body_end:])
    if target["language"] == "Python":
        try:
            ast.parse(new_text)
        except SyntaxError as exc:
            raise WorkspaceError("Couldn't remove this function safely. Delete the body yourself.") from exc

    _backup(journey, node, root, target["file"])
    _write(path, new_text, crlf)
    _log(journey, node, "BUILD_STARTED")
    return _state(journey, node, status="started", file=target["file"])


def _current_symbol_code(text: str, language: str, rel: str, name: str) -> str | None:
    if language == "Python":
        symbols = python_symbols(rel, text)
    elif language in BRACE_LANGUAGES:
        symbols = brace_symbols(rel, text, language)
    else:
        return None
    sym = next((s for s in symbols if s.name == name), None)
    if sym is None:
        return None
    return "\n".join(text.split("\n")[sym.start - 1: sym.end])


def compare(journey, node) -> dict:
    payload = node.content_payload
    target = payload.get("target") or {}
    root = _root(journey)
    text, _ = _read(_safe_path(root, target["file"]))
    yours = _current_symbol_code(text, target.get("language", ""), target["file"], target["symbol"])
    still_stub = yours is not None and "TODO(Project-M)" in yours
    _state(journey, node, compared=True)
    return {
        "file": target["file"], "symbol": target["symbol"], "language": target.get("language", ""),
        "yours": yours, "author": payload.get("solution", ""), "still_stub": still_stub,
    }


# ── Break & fix ───────────────────────────────────────────────────────────────

def inject_break(journey, node) -> dict:
    payload = node.content_payload
    root = _root(journey)
    path = _safe_path(root, payload["file"])
    text, crlf = _read(path)
    if payload["broken"] in text and text.count(payload["original"]) == 0:
        return _state(journey, node, status="broken", file=payload["file"])  # already injected
    if text.count(payload["original"]) != 1:
        raise WorkspaceError("This part of the file was changed in your copy. Use \"Restore original\" first.")
    _backup(journey, node, root, payload["file"])
    _write(path, text.replace(payload["original"], payload["broken"], 1), crlf)
    return _state(journey, node, status="broken", file=payload["file"])


def check_fix(journey, node) -> dict:
    payload = node.content_payload
    root = _root(journey)
    text, _ = _read(_safe_path(root, payload["file"]))
    if payload["broken"] in text and payload["original"] not in text:
        return {"fixed": False, "message": "The bug is still there. Use the hints to track it down."}
    if payload["original"] in text:
        _mark_fixed(journey, node)
        return {"fixed": True, "message": "Fixed! The code is working again."}
    if payload["file"].endswith(".py"):
        try:
            ast.parse(text)
        except SyntaxError:
            return {"fixed": False, "message": "The file has a syntax error now. Check your change."}
    _mark_fixed(journey, node)
    return {"fixed": True, "message": "Fixed, in your own way. Compare with the original to see the difference."}


def _mark_fixed(journey, node) -> None:
    before = (journey.node_state or {}).get(str(node.id), {}).get("workspace", {}).get("status")
    _state(journey, node, status="fixed")
    if before != "fixed":  # pressing "check" again doesn't count twice
        _log(journey, node, "BUG_FIXED")


def _log(journey, node, kind: str) -> None:
    from .models import LearningActivity  # models -> assistant -> workspace: import here
    LearningActivity.record(journey, node, kind)


# ── Restore ───────────────────────────────────────────────────────────────────

def restore(journey, node) -> dict:
    root = _root(journey)
    backup = _backup_dir(journey, node)
    if not backup.is_dir():
        return _state(journey, node, status="original")
    for saved in backup.rglob("*"):
        if saved.is_file():
            rel = saved.relative_to(backup).as_posix()
            dest = (root / rel).resolve()
            if dest.is_relative_to(root):
                shutil.copy2(saved, dest)
    shutil.rmtree(backup, ignore_errors=True)
    return _state(journey, node, status="original")



def restore_all(journey) -> int:
    """
    Put back every file the journey's Build and Break steps changed, then drop its backups.
    Used when a journey is removed, so no injected bug or half-written build is left behind.
    Returns how many files were restored.
    """
    backups = BACKUP_ROOT / str(journey.id)
    if not backups.is_dir():
        return 0
    restored = 0
    project = journey.user_project
    root = Path(project.local_path).resolve() if project and project.local_path else None
    if root and root.is_dir():
        for node_dir in backups.iterdir():
            for saved in node_dir.rglob("*"):
                if saved.is_file():
                    dest = (root / saved.relative_to(node_dir)).resolve()
                    if dest.is_relative_to(root):
                        shutil.copy2(saved, dest)
                        restored += 1
    shutil.rmtree(backups, ignore_errors=True)
    return restored

ACTIONS = {
    "BUILD": {"start": start_build, "compare": compare, "restore": restore},
    "BREAK": {"inject": inject_break, "check": check_fix, "restore": restore},
}


# ── The in-browser editor ─────────────────────────────────────────────────────

MAX_EDIT_BYTES = 1_000_000


def step_files(node) -> list[str]:
    p = node.content_payload or {}
    files = []
    if p.get("target"):
        files.append(p["target"].get("file"))
    if p.get("file"):
        files.append(p["file"])
    for b in p.get("blocks", []):
        if b.get("type") in ("code", "diff") and b.get("file"):
            files.append(b["file"])
        if b.get("type") == "mapping":
            for item in b.get("items", []):
                files.extend(item.get("files", []))
    seen, out = set(), []
    for f in files:
        if f and f not in seen:
            seen.add(f)
            out.append(f)
    return out


def _version(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def _editable(node, rel: str) -> str:
    """Only the step's own files can be opened or saved from the editor."""
    if rel not in step_files(node):
        raise WorkspaceError("This file isn't part of this step.")
    return rel


def read_file(journey, node, rel: str) -> dict:
    root = _root(journey)
    path = _safe_path(root, _editable(node, rel))
    if path.stat().st_size > MAX_EDIT_BYTES:
        raise WorkspaceError("This file is too big to edit in the browser. Open it in your own editor.")
    try:
        text, _ = _read(path)
    except UnicodeDecodeError:
        raise WorkspaceError("This file isn't text, so it can't be edited here.") from None
    return {"path": rel, "content": text, "version": _version(text)}


def write_file(journey, node, rel: str, content: str, base_version: str) -> dict:
    """
    Save the editor's text. `base_version` is the version the editor started from: if the file
    changed since (edited in another editor, or a Build/Break button changed it), nothing is
    written and the learner is asked to reload.
    """
    root = _root(journey)
    path = _safe_path(root, _editable(node, rel))
    if len(content.encode("utf-8")) > MAX_EDIT_BYTES:
        raise WorkspaceError("This file is too big to save from the browser.")
    current, crlf = _read(path)
    if base_version != _version(current):
        raise FileChanged("This file changed outside the editor. Reload it to get the latest version.")
    text = content.replace("\r\n", "\n")
    _write(path, text, crlf)
    return {"path": rel, "version": _version(text)}


class FileChanged(WorkspaceError):
    """The file on disk is not the one the editor loaded."""
