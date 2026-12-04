"""
The app's URL routes, read from the code (no AI). Used to:
  - tell the AI the real URLs (so the tour and lessons name them correctly)
  - check every URL the AI writes against the real list

Best effort, per framework:
  Flask      @x.route('/p', methods=[...]) / @x.get('/p'); blueprint prefixes from
             register_blueprint(name, url_prefix='/x') and Blueprint(..., url_prefix='/x')
  FastAPI    @x.get('/p'); APIRouter(prefix='/x'); include_router(r, prefix='/x')
  Express    app.get('/p', ...), router.post('/p', ...); app.use('/x', router) (prefix not mapped)
  Django     path('p/', ...) / re_path in urls.py (include() prefixes not mapped)
Routes whose prefix can't be worked out are kept as written and marked prefix_known=False.
"""

from __future__ import annotations

import re

from .repo_reader import RepoSnapshot

_PY_DECORATOR = re.compile(
    r"^\s*@(?P<obj>\w+)\.(?P<verb>route|get|post|put|patch|delete|api_route)\(\s*[rf]?['\"](?P<path>[^'\"]*)['\"](?P<rest>[^\n]*)",
    re.M,
)
_PY_METHODS = re.compile(r"methods\s*=\s*\[([^\]]*)\]")
_FLASK_BP = re.compile(r"(\w+)\s*=\s*Blueprint\(([^)]*)\)")
_URL_PREFIX = re.compile(r"(?:url_)?prefix\s*=\s*['\"]([^'\"]*)['\"]")
_REGISTER = re.compile(r"(?:register_blueprint|include_router)\(\s*([\w.]+)([^)]*)\)")
_FASTAPI_ROUTER = re.compile(r"(\w+)\s*=\s*APIRouter\(([^)]*)\)")
_PY_IMPORT_AS = re.compile(r"from\s+([\w.]+)\s+import\s+(\w+)(?:\s+as\s+(\w+))?")
_JS_ROUTE = re.compile(
    r"\b(?P<obj>app|router|server|api|\w+Router)\.(?P<verb>get|post|put|patch|delete|all)\(\s*['\"`](?P<path>/[^'\"`]*)['\"`]"
)
_JS_ROUTE_CHAIN = re.compile(r"\b(?P<obj>app|router|\w+Router)\s*\.route\(\s*['\"`](?P<path>/[^'\"`]*)['\"`]\s*\)")
_JS_CHAIN_VERB = re.compile(r"\.\s*(get|post|put|patch|delete|all)\s*\(")
_JS_REQUIRE = re.compile(r"(?:const|let|var)\s+(\w+)\s*=\s*require\(\s*['\"](\.[^'\"]+)['\"]\s*\)|import\s+(\w+)\s+from\s+['\"](\.[^'\"]+)['\"]")
_JS_USE = re.compile(r"\b\w+\.use\(\s*['\"`](/[^'\"`]*)['\"`]\s*,(?:[^;]*?,)?\s*(\w+)\s*\)")
_JS_PATH_ROUTE = re.compile(r"path\s*:\s*['\"`](/[^'\"`]*)['\"`]\s*,\s*route\s*:\s*(\w+)")


def _resolve_js(snap: RepoSnapshot, from_path: str, spec: str) -> str | None:
    import posixpath
    base = posixpath.normpath(posixpath.join(posixpath.dirname(from_path), spec))
    for cand in (base, base + ".js", base + ".ts", base + ".mjs", base + "/index.js", base + "/index.ts"):
        if cand in snap.files:
            return cand
    return None


def _js_mount_prefixes(snap: RepoSnapshot) -> dict[str, str]:
    """file -> URL prefix where its router is mounted (follows app.use('/v1', routes) chains)."""
    mounts = []  # (parent file, path, child file)
    for f in snap.files.values():
        if f.language not in ("JavaScript", "TypeScript"):
            continue
        names = {}
        for m in _JS_REQUIRE.finditer(f.text):
            var, spec = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
            child = _resolve_js(snap, f.path, spec)
            if child:
                names[var] = child
        for m in list(_JS_USE.finditer(f.text)) + list(_JS_PATH_ROUTE.finditer(f.text)):
            if m.group(2) in names:
                mounts.append((f.path, m.group(1), names[m.group(2)]))
    children = {c for _, _, c in mounts}
    prefixes = {p: "" for p, _, _ in mounts if p not in children}  # top-level files (app.js)
    for _ in range(6):
        for parent, path, child in mounts:
            if parent in prefixes:
                prefixes.setdefault(child, _join(prefixes[parent], path))
    return prefixes


_DJANGO_PATH = re.compile(r"\b(?:re_)?path\(\s*r?['\"]([^'\"]*)['\"]")


def _module_dir(path: str) -> str:
    """'app/auth/routes.py' -> 'app.auth' (the package that holds the file)."""
    parts = path.rsplit("/", 1)[0].split("/") if "/" in path else []
    return ".".join(parts)


def _module_of(path: str) -> str:
    return path[:-3].replace("/", ".").removesuffix(".__init__")


def _join(prefix: str, path: str) -> str:
    joined = "/" + "/".join(p for p in (prefix.strip("/"), path.strip("/")) if p)
    return joined + ("/" if path.endswith("/") and joined != "/" else "")


def extract_routes(snap: RepoSnapshot) -> list[dict]:
    routes: list[dict] = []
    py_files = [f for f in snap.files.values() if f.language == "Python"]

    # Blueprint / router prefixes, keyed by the module that defines the object
    prefixes: dict[str, str] = {}   # module -> prefix
    for f in py_files:
        for m in list(_FLASK_BP.finditer(f.text)) + list(_FASTAPI_ROUTER.finditer(f.text)):
            pm = _URL_PREFIX.search(m.group(2))
            if pm:
                prefixes[_module_of(f.path)] = pm.group(1)
    for f in py_files:
        aliases = {}
        for m in _PY_IMPORT_AS.finditer(f.text):
            aliases[m.group(3) or m.group(2)] = m.group(1)
        for m in _REGISTER.finditer(f.text):
            pm = _URL_PREFIX.search(m.group(2))
            if not pm:
                continue
            module = aliases.get(m.group(1).split(".")[0])
            if module:
                prefixes[module] = _join(prefixes.get(module, ""), pm.group(1))

    for f in py_files:
        own = _module_of(f.path)
        prefix = prefixes.get(own, prefixes.get(_module_dir(f.path)))
        for m in _PY_DECORATOR.finditer(f.text):
            verb = m.group("verb")
            if verb == "route" or verb == "api_route":
                mm = _PY_METHODS.search(m.group("rest"))
                methods = re.findall(r"['\"](\w+)['\"]", mm.group(1)) if mm else ["GET"]
            else:
                methods = [verb.upper()]
            line = f.text[: m.start()].count("\n") + 1
            funcs = [s for s in f.symbols if s.kind == "function"]
            # the decorated function: its range (decorators included) holds this line, else the next one
            handler = next((s.name for s in funcs if s.start <= line < s.body_start), "") or                 next((s.name for s in funcs if s.start >= line), "")
            routes.append({
                "methods": [x.upper() for x in methods], "path": _join(prefix or "", m.group("path")),
                "file": f.path, "handler": handler, "prefix_known": True,
            })

    js_prefixes = _js_mount_prefixes(snap)
    for f in snap.files.values():
        if f.language in ("JavaScript", "TypeScript"):
            prefix = js_prefixes.get(f.path)
            for m in _JS_ROUTE.finditer(f.text):
                known = prefix is not None or m.group("obj") in ("app", "server")
                routes.append({"methods": [m.group("verb").upper()], "path": _join(prefix or "", m.group("path")),
                               "file": f.path, "handler": "", "prefix_known": known,
                               "local": m.group("path") if prefix else ""})
            for m in _JS_ROUTE_CHAIN.finditer(f.text):
                tail = f.text[m.end(): m.end() + 800]
                nxt = _JS_ROUTE_CHAIN.search(tail)
                verbs = _JS_CHAIN_VERB.findall(tail[: nxt.start()] if nxt else tail.split(";")[0])
                known = prefix is not None or m.group("obj") == "app"
                routes.append({"methods": [v.upper() for v in verbs] or ["ANY"],
                               "path": _join(prefix or "", m.group("path")), "file": f.path,
                               "handler": "", "prefix_known": known,
                               "local": m.group("path") if prefix else ""})
        elif f.path.endswith("urls.py"):
            for m in _DJANGO_PATH.finditer(f.text):
                routes.append({"methods": ["ANY"], "path": "/" + m.group(1).lstrip("^").rstrip("$"),
                               "file": f.path, "handler": "", "prefix_known": False})

    seen, unique = set(), []
    for r in routes:
        key = (r["path"], tuple(r["methods"]), r["file"])
        if key not in seen:
            seen.add(key)
            unique.append(r)
    return unique


def route_lines(routes: list[dict], limit: int = 120) -> list[str]:
    """Compact route list for prompts: 'GET,POST /auth/login -> app/auth/routes.py::login'."""
    out = []
    for r in routes[:limit]:
        where = f"{r['file']}::{r['handler']}" if r["handler"] else r["file"]
        note = "" if r["prefix_known"] else " (prefix may be added where it is mounted)"
        out.append(f"{','.join(r['methods'])} {r['path']} -> {where}{note}")
    return out


# ── Checking URLs written by the AI ───────────────────────────────────────────

_PARAM = re.compile(r"<[^>]+>|\{[^}]+\}|:\w+|\(\?P<\w+>[^)]+\)|\[[^\]]+\]")


def _pattern(path: str) -> re.Pattern:
    out, last = "", 0
    for m in _PARAM.finditer(path):
        out += re.escape(path[last:m.start()]) + r"[^/]+"
        last = m.end()
    out += re.escape(path[last:])
    return re.compile("^" + out.rstrip("/") + "/?$")


# A URL path in prose or inline code: starts with "/", no spaces; file-like paths are ignored
# segments may contain "." or ":" inside but never end with them (that's sentence punctuation)
_SEGMENT = r"[\w\-<>{}](?:[\w\-.<>{}:]*[\w\-<>{}])?"
_URL_IN_TEXT = re.compile(rf"(?<![\w.:/~\\<])(/(?:{_SEGMENT}/?)*)(?:\?[\w=&%-]*)?(?=[\s`'\")\],.;:!?]|$)")
_IGNORE = re.compile(r"\.(py|js|ts|jsx|tsx|html|css|json|ya?ml|txt|md|db|sh|ini|cfg|toml|env|png|jpg|svg|ico|po|pot|mo)$|^/\w+>$|^/(dev|etc|usr|bin|tmp|var|home|Users|mnt|opt)\b", re.I)


def urls_in_text(text: str) -> set[str]:
    found = set()
    for m in _URL_IN_TEXT.finditer(text or ""):
        url = m.group(1)
        if len(url) < 2 or _IGNORE.search(url) or url.count("/") > 8:
            continue
        found.add(url)
    return found


class RouteChecker:
    """Says whether a URL written in the curriculum exists in the app."""

    def __init__(self, routes: list[dict]):
        self.routes = routes
        self.patterns = [_pattern(r["path"]) for r in routes if r["prefix_known"]]
        # partial prefixes ("/api", "/auth") and unprefixed paths are fine to mention
        self.prefixes = set()
        for r in routes:
            parts = r["path"].strip("/").split("/")
            for i in range(1, len(parts)):
                self.prefixes.add("/" + "/".join(parts[:i]))
        self.loose = [_pattern(r["path"]) for r in routes if not r["prefix_known"]]
        # Routers mounted elsewhere (Express): a lesson about the router file may write the path as the
        # file does ('/login') or with only its mount ('/auth/login', '/auth'). Accept those tails,
        # but never a tail that starts with a parameter (it would match anything).
        self.tails = []
        for r in routes:
            parts = [p for p in r["path"].strip("/").split("/") if p]
            if not r.get("local"):
                # '/update' for '/<int:id>/update': the part after the last parameter
                params = [i for i, p in enumerate(parts) if _PARAM.fullmatch(p)]
                if params and params[-1] + 1 < len(parts):
                    self.tails.append(_pattern("/" + "/".join(parts[params[-1] + 1:])))
                continue
            for i in range(1, len(parts)):
                if not _PARAM.fullmatch(parts[i]):
                    self.tails.append(_pattern("/" + "/".join(parts[i:])))
                    self.prefixes.add("/" + parts[i])

    @property
    def usable(self) -> bool:
        return len(self.patterns) >= 3

    def known(self, url: str) -> bool:
        url = url.split("?")[0]
        if url == "/" or url.rstrip("/") in self.prefixes:
            return True
        if any(p.match(url) for p in self.patterns) or any(p.match(url) for p in self.tails):
            return True
        # routes whose prefix we couldn't work out: accept if the URL ends with them
        return any(p.pattern.lstrip("^") and re.search(p.pattern.lstrip("^"), url) for p in self.loose)

    def fix(self, url: str) -> str | None:
        """The real URL for a wrong one, if exactly one route ends with it ('/login' -> '/auth/login')."""
        if not self.usable or self.known(url):
            return None
        tail = _pattern(url).pattern.lstrip("^").rstrip("$").replace("/?", "")
        hits = {r["path"] for r in self.routes if r["prefix_known"] and re.search(tail + r"/?$", r["path"])
                and r["path"] != url}
        if len(hits) == 1:
            real = hits.pop()
            # keep the learner's concrete values ('/user/susan') when the route has no parameters to fill
            return real if not _PARAM.search(real) or _PARAM.search(url) else None
        return None

    def rewrite(self, text: str) -> tuple[str, list[str], list[str]]:
        """Fix wrong URLs that have one clear match. Returns (text, fixes made, URLs still unknown)."""
        if not self.usable or not text:
            return text, [], []
        fixes, unknown = [], []

        def repl(m):
            url = m.group(1)
            if len(url) < 2 or _IGNORE.search(url) or self.known(url):
                return m.group(0)
            real = self.fix(url)
            if real:
                fixes.append(f"{url} -> {real}")
                return m.group(0).replace(url, real, 1)
            unknown.append(url)
            return m.group(0)

        return _URL_IN_TEXT.sub(repl, text), fixes, unknown

    def unknown_in(self, text: str) -> list[str]:
        if not self.usable:
            return []
        return sorted(u for u in urls_in_text(text) if not self.known(u))
