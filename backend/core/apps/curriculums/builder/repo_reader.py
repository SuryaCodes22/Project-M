"""
Layer 1: read the downloaded repository without AI.

Produces a RepoSnapshot:
  - every text file, with a category (source, markup, config, test, doc, ...)
  - which files the AI will read line by line ("teachable" files)
  - every function/class/method with EXACT line ranges (Python via ast, brace languages
    via a small parser), so the AI never has to give line numbers
  - imports between files (what depends on what)
  - run facts: README, manifests, scripts, env vars, services

Secret files (.env, keys) are skipped entirely and never sent to the AI.
"""

from __future__ import annotations

import ast
import hashlib
import json
import posixpath
import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from apps.projects.analyzer.core.rules import Rules, get_rules
from apps.projects.analyzer.pipeline.files import is_secret_file, is_test_path

MAX_FILE_BYTES = 150_000          # bigger text files are data / generated, not lessons
MAX_CONFIG_JSON_BYTES = 20_000    # large JSON files are data, not config
TEACHABLE_BUDGET_CHARS = 700_000  # ~200K tokens; beyond this the lowest-priority files are skipped

CONFIG_NAMES = {
    "dockerfile", "makefile", "procfile", "vagrantfile", "gemfile", "rakefile", "jenkinsfile",
    ".flaskenv", ".env.example", ".env.sample", ".env.template", ".babelrc", ".eslintrc",
    "requirements.txt", "requirements-dev.txt", "package.json", "tsconfig.json", "go.mod", "cargo.toml",
    "pyproject.toml", "setup.py", "setup.cfg", "pom.xml", "build.gradle", "build.gradle.kts",
    "composer.json", "docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml",
}
CONFIG_EXTENSIONS = {".yml", ".yaml", ".toml", ".ini", ".cfg", ".conf", ".json", ".xml", ".properties", ".env"}
SKIP_EXTENSIONS = {
    ".lock", ".po", ".mo", ".pot", ".svg", ".csv", ".tsv", ".log", ".snap", ".pdf",
    ".png", ".jpg", ".jpeg", ".gif", ".ico", ".webp", ".bmp", ".woff", ".woff2", ".ttf", ".eot",
    ".mp3", ".mp4", ".wav", ".zip", ".gz", ".tar", ".jar", ".db", ".sqlite", ".sqlite3", ".pkl",
}
SKIP_NAMES = {"license", "license.md", "license.txt", "copying", "package-lock.json", "yarn.lock",
              "pnpm-lock.yaml", "poetry.lock", "pipfile.lock", "composer.lock", "cargo.lock", "go.sum",
              ".gitattributes", ".gitignore", ".dockerignore", ".editorconfig", ".prettierrc", ".npmrc"}
RUN_FILE_NAMES = CONFIG_NAMES | {"boot.sh", "start.sh", "run.sh", "manage.py", "app.py", "main.py", "server.js",
                                 "index.js", "config.py", "settings.py", "wsgi.py", "asgi.py", "vite.config.js"}

BRACE_LANGUAGES = {"JavaScript", "TypeScript", "Java", "Kotlin", "Go", "Rust", "C", "C++", "C#",
                   "Swift", "PHP", "Dart", "Scala", "Groovy", "Vue", "Svelte"}

STUBS = {
    "Python": 'raise NotImplementedError("Rebuild this - see your Project-M step")',
    "JavaScript": 'throw new Error("TODO: rebuild this - see your Project-M step");',
    "TypeScript": 'throw new Error("TODO: rebuild this - see your Project-M step");',
    "Vue": 'throw new Error("TODO: rebuild this - see your Project-M step");',
    "Svelte": 'throw new Error("TODO: rebuild this - see your Project-M step");',
    "Java": 'throw new UnsupportedOperationException("TODO: rebuild this - see your Project-M step");',
    "Groovy": 'throw new UnsupportedOperationException("TODO: rebuild this - see your Project-M step")',
    "Scala": '???  // TODO: rebuild this - see your Project-M step',
    "Kotlin": 'TODO("Rebuild this - see your Project-M step")',
    "C#": 'throw new NotImplementedException("TODO: rebuild this - see your Project-M step");',
    "Go": 'panic("TODO: rebuild this - see your Project-M step")',
    "Rust": 'todo!("rebuild this - see your Project-M step")',
    "Swift": 'fatalError("TODO: rebuild this - see your Project-M step")',
    "PHP": 'throw new \\Exception("TODO: rebuild this - see your Project-M step");',
    "Dart": 'throw UnimplementedError("TODO: rebuild this - see your Project-M step");',
}


@dataclass
class Symbol:
    name: str            # "func", "Class", "Class.method"
    kind: str            # "function" | "class"
    file: str
    start: int           # first line (decorators included)
    end: int             # last line
    body_start: int      # first line of the body after signature/docstring (stub from here)
    body_end: int        # last line of the body (for brace languages: line before the closing brace)

    @property
    def body_lines(self) -> int:
        return max(0, self.body_end - self.body_start + 1)

    def as_dict(self) -> dict:
        return {"name": self.name, "kind": self.kind, "start": self.start, "end": self.end}


@dataclass
class SourceFile:
    path: str
    text: str
    language: str        # "" when unknown
    category: str        # source | markup | config | test | doc | other
    sha256: str
    teachable: bool = False
    symbols: list[Symbol] = field(default_factory=list)
    imports: set[str] = field(default_factory=set)  # repo paths this file imports

    @property
    def line_count(self) -> int:
        return len(self.text.splitlines())

    def lines(self, start: int, end: int) -> str:
        return "\n".join(self.text.splitlines()[start - 1:end])


@dataclass
class RepoSnapshot:
    root: Path
    files: dict[str, SourceFile]
    readme: str
    run_files: list[str]
    facts: dict
    skipped_over_budget: list[str] = field(default_factory=list)
    routes: list[dict] = field(default_factory=list)

    @property
    def teachable(self) -> list[SourceFile]:
        return [f for f in self.files.values() if f.teachable]

    def find_symbol(self, ref: str, prefer_file: str | None = None) -> Symbol | None:
        """
        Resolve 'file::Class.method', 'Class.method', 'method' or 'file::method' to a real symbol.
        Tries the given file first, then the whole repo (the AI sometimes names the wrong file).
        """
        file_part, sep, name = (ref or "").partition("::")
        if not sep:
            name, file_part = file_part, prefer_file or ""
        name = name.strip().split("(")[0].strip()
        if not name:
            return None
        scopes = []
        if file_part in self.files:
            scopes.append(self.files[file_part].symbols)          # the file the AI named, first
        scopes.append([s for f in self.files.values() for s in f.symbols])
        for symbols in scopes:
            # 1. exact name ("User.follow")
            for s in symbols:
                if s.name == name:
                    return s
            # 2. the AI gave a short name ("follow") for a method ("User.follow")
            for s in symbols:
                if s.name.endswith("." + name):
                    return s
            # 3. the AI added a class we don't know ("Routes.follow") for a plain function ("follow")
            for s in symbols:
                if name.endswith("." + s.name):
                    return s
        return None


# ── Symbols ───────────────────────────────────────────────────────────────────

def python_symbols(path: str, text: str) -> list[Symbol]:
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return []
    out: list[Symbol] = []

    def visit(node, prefix=""):
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                name = f"{prefix}{child.name}"
                start = min([d.lineno for d in child.decorator_list] + [child.lineno])
                body = child.body
                first = body[0]
                is_doc = (isinstance(first, ast.Expr) and isinstance(getattr(first, "value", None), ast.Constant)
                          and isinstance(first.value.value, str))
                if is_doc and len(body) > 1:
                    body_start = body[1].lineno
                elif is_doc:
                    body_start = first.end_lineno + 1
                else:
                    body_start = first.lineno
                out.append(Symbol(
                    name=name,
                    kind="class" if isinstance(child, ast.ClassDef) else "function",
                    file=path, start=start, end=child.end_lineno,
                    body_start=body_start, body_end=child.end_lineno,
                ))
                visit(child, prefix=f"{name}.")

    visit(tree)
    return out


_JS_HEADERS = [
    re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*(?P<name>[A-Za-z_$][\w$]*)\s*[(<]"),
    re.compile(r"^\s*(?:export\s+)?(?:const|let|var)\s+(?P<name>[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)"),
    # const register = catchAsync(async (req, res) => {...})  /  memo(function Card() {...})
    re.compile(r"^\s*(?:export\s+)?(?:const|let|var)\s+(?P<name>[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*[\w$.]+(?:<[^>]*>)?\(\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)"),
    # exports.login = async (req, res) => {  /  module.exports.login = function () {
    re.compile(r"^\s*(?:module\.)?exports\.(?P<name>[A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)"),
    # userSchema.methods.isPasswordMatch = async function () {  /  Foo.prototype.bar = (x) => {
    re.compile(r"^\s*(?!module\.exports\.|exports\.)[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\.(?P<name>[A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)"),
    # object methods: login: async (req, res) => {  /  login: function () {
    re.compile(r"^\s*(?P<name>[A-Za-z_$][\w$]*)\s*:\s*(?:async\s+)?(?:function\b[^(]*\(|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)"),
    re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+(?P<name>[A-Za-z_$][\w$]*)"),
    re.compile(r"^\s*(?:public\s+|private\s+|protected\s+|static\s+|async\s+|readonly\s+|override\s+)*(?P<name>[A-Za-z_$][\w$]*)\s*\([^;{}]*\)\s*(?::\s*[^{;=]+)?\{\s*$"),
]
_C_LIKE_HEADERS = [
    re.compile(r"^\s*(?:public|private|protected|internal|static|final|abstract|sealed|override|virtual|async|open|data|partial|\s)*\s*(?:class|interface|struct|enum|record|object|trait|impl)\s+(?P<name>[A-Za-z_]\w*)"),
    re.compile(r"^\s*func\s+(?:\([^)]*\)\s*)?(?P<name>[A-Za-z_]\w*)\s*[(\[]"),            # Go
    re.compile(r"^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+(?P<name>[A-Za-z_]\w*)"),   # Rust
    re.compile(r"^\s*(?:override\s+|private\s+|public\s+|internal\s+|suspend\s+)*fun\s+(?:<[^>]+>\s*)?(?:[\w.]+\.)?(?P<name>[A-Za-z_]\w*)\s*\("),  # Kotlin
    re.compile(r"^\s*(?:public|private|protected|static|function|\s)*function\s+(?P<name>[A-Za-z_]\w*)\s*\("),  # PHP
    re.compile(r"^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:public|private|protected|internal|static|final|abstract|synchronized|override|virtual|async|unsafe|extern|inline|\s)*[\w<>\[\],.?*&:\s]+?\s+[*&]?(?P<name>[A-Za-z_]\w*)\s*\([^;]*\)\s*(?:const\s*)?(?:throws\s+[\w.,\s]+)?\{?\s*$"),
]
_NOT_NAMES = {"if", "for", "while", "switch", "catch", "return", "else", "do", "try", "with", "new", "function", "sizeof"}


def _strip_strings_and_comments(text: str) -> str:
    """Blank out string and comment contents (same length) so braces inside them are ignored."""
    out = []
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if c == "/" and nxt == "/":
            j = text.find("\n", i)
            j = n if j == -1 else j
            out.append(" " * (j - i))
            i = j
        elif c == "/" and nxt == "*":
            j = text.find("*/", i + 2)
            j = n if j == -1 else j + 2
            out.append("".join("\n" if ch == "\n" else " " for ch in text[i:j]))
            i = j
        elif c in "\"'`":
            j = i + 1
            while j < n and text[j] != c:
                if text[j] == "\\":
                    j += 1
                elif text[j] == "\n" and c != "`":
                    break
                j += 1
            seg = text[i:j + 1]
            out.append(c + "".join("\n" if ch == "\n" else " " for ch in seg[1:-1]) + (seg[-1] if len(seg) > 1 else ""))
            i = j + 1
        else:
            out.append(c)
            i += 1
    return "".join(out)


def brace_symbols(path: str, text: str, language: str) -> list[Symbol]:
    clean = _strip_strings_and_comments(text)
    lines = clean.splitlines()
    # character offset of each line start
    offsets, pos = [], 0
    for line in clean.splitlines(keepends=True):
        offsets.append(pos)
        pos += len(line)
    headers = _JS_HEADERS if language in {"JavaScript", "TypeScript", "Vue", "Svelte"} else _C_LIKE_HEADERS
    out: list[Symbol] = []
    open_classes: list[Symbol] = []
    for idx, line in enumerate(lines):
        match = next((m for m in (h.match(line) for h in headers) if m), None)
        if not match or match.group("name") in _NOT_NAMES:
            continue
        # find the opening brace of the body on this line or the next 3, skipping the parameter
        # list (destructured params like ({ a, b }) contain braces too)
        open_pos = -1
        header_end = offsets[min(idx + 3, len(lines) - 1)] + len(lines[min(idx + 3, len(lines) - 1)])
        search_from = offsets[idx] + match.start("name")
        arrow = clean.find("=>", search_from, header_end)
        if arrow != -1 and "{" not in clean[search_from:arrow].split("(", 1)[0]:
            search_from = arrow + 2
        elif not re.search(r"\b(class|interface|struct|enum|record|object|trait|impl)\b", line):
            # the parameter list is the one after `function` when there is one (memo(function Card(...) {)
            keyword = re.compile(r"\bfunction\b").search(clean, search_from, header_end)
            paren = clean.find("(", keyword.end() if keyword else search_from, header_end)
            if paren != -1 and "{" not in clean[search_from:paren]:
                depth_p, q = 0, paren
                while q < header_end:
                    depth_p += {"(": 1, ")": -1}.get(clean[q], 0)
                    if depth_p == 0:
                        search_from = q + 1
                        break
                    q += 1
        for k in range(idx, min(idx + 4, len(lines))):
            start_at = max(offsets[k], search_from)
            p = clean.find("{", start_at, offsets[k] + len(lines[k]) + 1)
            if p != -1:
                open_pos = p
                break
            if ";" in lines[k] or (k > idx and headers is _JS_HEADERS and "=>" not in line):
                break
        if open_pos == -1:
            continue
        depth, j = 0, open_pos
        while j < len(clean):
            if clean[j] == "{":
                depth += 1
            elif clean[j] == "}":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        if depth != 0:
            continue
        open_line = clean.count("\n", 0, open_pos) + 1
        close_line = clean.count("\n", 0, j) + 1
        if close_line <= open_line:
            continue  # one-liner: nothing to stub
        is_class = bool(re.search(r"\b(class|interface|struct|enum|record|object|trait|impl)\b", line))
        while open_classes and open_classes[-1].end < idx + 1:
            open_classes.pop()
        name = match.group("name")
        if open_classes and not is_class:
            name = f"{open_classes[-1].name}.{name}"
        sym = Symbol(name=name, kind="class" if is_class else "function", file=path,
                     start=idx + 1, end=close_line, body_start=open_line + 1, body_end=close_line - 1)
        out.append(sym)
        if is_class:
            open_classes.append(sym)
    return out


# ── Imports ───────────────────────────────────────────────────────────────────

def _python_imports(path: str, text: str, module_index: dict[str, str]) -> set[str]:
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return set()
    pkg = posixpath.dirname(path).replace("/", ".")
    found = set()
    for node in ast.walk(tree):
        names = []
        if isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom):
            base = node.module or ""
            if node.level:
                parts = pkg.split(".") if pkg else []
                parts = parts[: len(parts) - (node.level - 1)] if node.level > 1 else parts
                base = ".".join([p for p in parts if p] + ([base] if base else []))
            names = [base] + [f"{base}.{a.name}" if base else a.name for a in node.names]
        for name in names:
            if name in module_index:
                found.add(module_index[name])
    found.discard(path)
    return found


_JS_IMPORT = re.compile(r"""(?:import\s[^'"]*?from\s*|import\s*\(\s*|require\s*\(\s*|import\s+)['"](\.{1,2}/[^'"]+)['"]""")


def _js_imports(path: str, text: str, all_paths: set[str]) -> set[str]:
    found = set()
    base = posixpath.dirname(path)
    for spec in _JS_IMPORT.findall(text):
        target = posixpath.normpath(posixpath.join(base, spec))
        for cand in [target] + [target + e for e in (".js", ".jsx", ".ts", ".tsx", ".vue", ".mjs", ".svelte")] + \
                [f"{target}/index{e}" for e in (".js", ".jsx", ".ts", ".tsx")]:
            if cand in all_paths:
                found.add(cand)
                break
    return found


# ── Run facts ─────────────────────────────────────────────────────────────────

def _run_facts(files: dict[str, SourceFile]) -> dict:
    facts: dict = {"package_scripts": {}, "env_vars": [], "services": [], "make_targets": [], "manifests": []}
    for path, f in files.items():
        name = posixpath.basename(path).lower()
        if posixpath.dirname(path).count("/") > 1:
            continue  # only the top levels describe how to run the app
        if name == "package.json":
            try:
                data = json.loads(f.text)
                facts["package_scripts"][path] = data.get("scripts", {})
            except (json.JSONDecodeError, AttributeError):
                pass
        if name in {".env.example", ".env.sample", ".env.template", ".flaskenv"}:
            for line in f.text.splitlines():
                m = re.match(r"\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=", line)
                if m:
                    facts["env_vars"].append(m.group(1))
        if name.startswith(("docker-compose", "compose.")) and name.endswith((".yml", ".yaml")):
            try:
                data = yaml.safe_load(f.text) or {}
                facts["services"] += list((data.get("services") or {}).keys())
            except yaml.YAMLError:
                pass
        if name == "makefile":
            facts["make_targets"] += re.findall(r"^([A-Za-z][\w-]*):", f.text, re.M)
        if name in CONFIG_NAMES:
            facts["manifests"].append(path)
    # env vars read in code (os.environ / process.env), first 40
    used = set()
    for f in files.values():
        if f.category in ("source", "config"):
            used.update(re.findall(r"""(?:os\.environ(?:\.get)?\(?\[?|os\.getenv\(|process\.env\.)['"]?([A-Z][A-Z0-9_]{2,})""", f.text))
    facts["env_vars_used_in_code"] = sorted(used)[:40]
    facts["env_vars"] = sorted(set(facts["env_vars"]))
    return facts


# ── Main entry ────────────────────────────────────────────────────────────────

def _category(path: str, language: str, rules: Rules) -> str:
    name = posixpath.basename(path).lower()
    ext = posixpath.splitext(name)[1]
    if is_test_path(path, rules):
        return "test"
    if ext in rules.docs_extensions and name not in CONFIG_NAMES:
        return "doc"
    if name in CONFIG_NAMES or ext in CONFIG_EXTENSIONS or language in {"Shell", "PowerShell"}:
        return "config"
    if language in {"HTML", "CSS", "Vue", "Svelte", "Astro"} or ext in {".jinja", ".j2", ".ejs", ".hbs", ".njk", ".twig", ".erb", ".mako"}:
        return "markup"
    if language:
        return "source"
    return "other"


_PRIORITY = {"source": 0, "markup": 1, "config": 2, "test": 3}


def read_repo(root: str | Path) -> RepoSnapshot:
    root = Path(root).resolve()
    rules = get_rules()
    ignored = {d.lower() for d in rules.ignored_dirs} | {d.lower() for d in rules.artifact_dirs} | {".git"}
    files: dict[str, SourceFile] = {}

    for p in sorted(root.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(root).as_posix()
        parts = rel.lower().split("/")
        name = parts[-1]
        ext = posixpath.splitext(name)[1]
        if any(part in ignored for part in parts[:-1]):
            continue
        if ext in SKIP_EXTENSIONS or ext in rules.artifact_extensions or name in SKIP_NAMES:
            continue
        if name.endswith(rules.generated_suffixes) or is_secret_file(rel, rules):
            continue
        try:
            if p.stat().st_size > MAX_FILE_BYTES:
                continue
            raw = p.read_bytes()
            if b"\0" in raw[:4096]:
                continue
            text = raw.decode("utf-8").replace("\r\n", "\n")  # compare and quote with LF only
        except (OSError, UnicodeDecodeError):
            continue
        language = rules.ext_to_language.get(ext, "")
        category = _category(rel, language, rules)
        if ext == ".json" and len(raw) > MAX_CONFIG_JSON_BYTES:
            category = "other"
        files[rel] = SourceFile(
            path=rel, text=text, language=language, category=category,
            sha256=hashlib.sha256(raw).hexdigest(),
        )

    # Symbols and imports
    module_index = {}
    for rel in files:
        if rel.endswith(".py"):
            mod = rel[:-3].replace("/", ".")
            module_index[mod.removesuffix(".__init__")] = rel
    all_paths = set(files)
    for f in files.values():
        if f.language == "Python":
            f.symbols = python_symbols(f.path, f.text)
            f.imports = _python_imports(f.path, f.text, module_index)
        elif f.language in BRACE_LANGUAGES:
            f.symbols = brace_symbols(f.path, f.text, f.language)
            if f.language in {"JavaScript", "TypeScript", "Vue", "Svelte"}:
                f.imports = _js_imports(f.path, f.text, all_paths)

    # What the AI reads line by line: code, templates, config, tests (docs and data are skipped)
    candidates = sorted(
        (f for f in files.values() if f.category in _PRIORITY and f.text.strip()),
        key=lambda f: (_PRIORITY[f.category], f.path),
    )
    used, skipped = 0, []
    for f in candidates:
        if used + len(f.text) <= TEACHABLE_BUDGET_CHARS:
            f.teachable = True
            used += len(f.text)
        else:
            skipped.append(f.path)

    readme_path = next((p for p in sorted(files, key=len) if posixpath.basename(p).lower().startswith("readme")), None)
    readme = files[readme_path].text[:12000] if readme_path else ""
    run_files = [p for p in files
                 if posixpath.basename(p).lower() in RUN_FILE_NAMES and p.count("/") <= 1 and len(files[p].text) < 15000]
    if readme_path:
        run_files.insert(0, readme_path)

    snap = RepoSnapshot(root=root, files=files, readme=readme, run_files=run_files[:14],
                        facts=_run_facts(files), skipped_over_budget=skipped)
    from .routes import extract_routes, route_lines  # routes.py imports this module
    snap.routes = extract_routes(snap)
    if snap.routes:
        snap.facts["routes"] = route_lines(snap.routes)
    return snap


def stub_language(language: str) -> str | None:
    return STUBS.get(language)
