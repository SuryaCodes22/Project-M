"""End-to-end test of the curriculum builder with a fake AI (no network)."""

import json
import shutil
import tempfile
from pathlib import Path
from unittest import mock

from django.test import TestCase, override_settings

from apps.projects.models import UserProject
from apps.users.models import UserProfile

from ..builder import pipeline
from ..builder.llm import CallRecord
from ..models import CurriculumBuild, CurriculumNode, UserJourney
from .. import workspace

APP_PY = '''from flask import Flask, request

app = Flask(__name__)
TODOS = []


def add_todo(title):
    """Add a todo and return it."""
    title = title.strip()
    if not title:
        raise ValueError("empty title")
    todo = {"id": len(TODOS) + 1, "title": title, "done": False}
    TODOS.append(todo)
    return todo


def complete(todo_id):
    for todo in TODOS:
        if todo["id"] == todo_id:
            todo["done"] = True
            return todo
    return None


@app.route("/todos", methods=["POST"])
def create():
    return add_todo(request.json["title"])
'''

UTIL_PY = '''def slugify(text):
    text = text.strip().lower()
    words = text.split()
    words = [w for w in words if w]
    slug = "-".join(words)
    return slug
'''


class FakeLLM:
    def __init__(self):
        self.calls = []

    def ask_json(self, name, system, user, *, max_tokens=16000):
        self.calls.append(CallRecord(name=name, model="fake", seconds=0.1, prompt_tokens=1,
                                     completion_tokens=1, ok=True, error=""))
        if name.startswith("notes"):
            files = []
            for path in ("app.py", "util.py", "requirements.txt"):
                if f'path="{path}"' in user:
                    files.append({"path": path, "purpose": "p", "role": "other", "concepts": ["x"],
                                  "symbols": [{"name": n, "does": "d"} for n in ("add_todo", "complete", "create", "slugify")]})
            return {"files": files}, "fake"
        if name.startswith("plan"):
            mod = lambda t, target: {"title": t, "concepts": ["c"], "files": ["app.py"], "steps": [
                {"type": "lesson", "target": "app.py", "goal": "g"},
                {"type": "build", "target": target, "goal": "g"},
                {"type": "break", "target": "app.py", "goal": "g"}]}
            return {"title": "Build a Todo API", "description": "d", "learning_target": "Flask",
                    "brief": {"what_it_does": "todos"},
                    "modules": [mod("Adding todos", "app.py::add_todo"), mod("Completing", "complete"),
                                mod("Slugs", "util.py::slugify"), mod("Bad", "app.py::nope")]}, "fake"
        if name.startswith(("setup", "tour")):
            return {"title": name, "summary": "s", "blocks": [
                {"type": "commands", "windows": ["py app.py"], "linux": ["python3 app.py"]},
                {"type": "links", "items": [{"title": "Flask", "url": "https://flask.palletsprojects.com/"},
                                            {"title": "spam", "url": "https://evil.example.com"}]},
                {"type": "weird"}]}, "fake"
        # modules
        target = "add_todo" if "add_todo" in user.split("Module")[1][:400] else "complete"
        return {"steps": [
            {"type": "lesson", "title": "L", "blocks": [
                {"type": "text", "md": "hi"},
                {"type": "code", "file": "app.py", "symbol": target, "note": "n"},
                {"type": "code", "file": "app.py", "quote": "    TODOS.append(todo)"},
                {"type": "quiz", "question": "q", "options": ["a", "b"], "answer": 5}]},
            {"type": "build", "title": "Rebuild", "target": "x", "contract": {"rules": ["r"]},
             "blocks": [{"type": "hints", "levels": ["h1"]},
                        {"type": "code", "file": "app.py", "symbol": "add_todo"}]},
            {"type": "break", "title": "B", "file": "app.py",
             "original": "if not title:", "broken": "if title:", "symptom": "s",
             "blocks": [{"type": "text", "md": "try it"}]},
        ]}, "fake"


@override_settings(CELERY_TASK_ALWAYS_EAGER=True)
class BuilderPipelineTests(TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        (self.tmp / "app.py").write_text(APP_PY.replace("\n", "\r\n"), encoding="utf-8", newline="")
        (self.tmp / "util.py").write_text(UTIL_PY, encoding="utf-8")
        (self.tmp / "requirements.txt").write_text("flask\n", encoding="utf-8")
        self.backups = Path(tempfile.mkdtemp())
        self.user = UserProfile.objects.create_user(username="b", email="b@x.com", password="pw12345678!")
        self.project = UserProject.objects.create(
            user=self.user, title="todo", description="d", github_url="https://github.com/a/todo",
            local_path=str(self.tmp), manifest_config={"repo": "a/todo", "commit_sha": "abc"})

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)
        shutil.rmtree(self.backups, ignore_errors=True)

    def run_build(self):
        build = CurriculumBuild.objects.create(user_project=self.project, requested_by=self.user)
        with mock.patch.object(pipeline, "LLMClient", FakeLLM):
            self.assertIsNone(pipeline.run_build(build.id))
        build.refresh_from_db()
        return build

    def test_full_build_and_workspace(self):
        build = self.run_build()
        self.assertEqual(build.status, "COMPLETED", build.error)
        nodes = list(build.curriculum.nodes.all())
        types = [n.node_type for n in nodes]
        self.assertEqual(types[:2], ["SETUP", "TOUR"])
        self.assertEqual(types[-1], "WRAPUP")
        # the module with a bad build target was dropped, the "complete" one kept
        self.assertEqual(types.count("BUILD"), 3)
        setup = nodes[0].content_payload
        links = [b for b in setup["blocks"] if b["type"] == "links"][0]
        self.assertEqual(len(links["items"]), 1)  # non-official link removed
        lesson = next(n for n in nodes if n.node_type == "LESSON").content_payload
        kinds = [b["type"] for b in lesson["blocks"]]
        self.assertNotIn("quiz", kinds)  # invalid answer index dropped
        code = [b for b in lesson["blocks"] if b["type"] == "code"]
        self.assertTrue(code[0]["code"].startswith("def "))
        self.assertEqual(code[1]["code"], "    TODOS.append(todo)")
        build_node = next(n for n in nodes if n.node_type == "BUILD")
        payload = build_node.content_payload
        self.assertIn("solution", payload)
        self.assertFalse(any(b["type"] == "code" and b.get("symbol") == payload["target"]["symbol"]
                             for b in payload["blocks"]))

        journey = build.journey
        self.assertEqual(journey.user_project, self.project)
        with mock.patch.object(workspace, "BACKUP_ROOT", self.backups):
            original = (self.tmp / "app.py").read_bytes()
            workspace.start_build(journey, build_node)
            changed = (self.tmp / "app.py").read_text(encoding="utf-8")
            compile(changed, "app.py", "exec")
            self.assertIn("TODO(Project-M)", changed)
            self.assertIn('"""Add a todo and return it."""', changed)
            self.assertIn(b"\r\n", (self.tmp / "app.py").read_bytes())
            cmp = workspace.compare(journey, build_node)
            self.assertTrue(cmp["still_stub"])
            workspace.restore(journey, build_node)
            self.assertEqual((self.tmp / "app.py").read_bytes(), original)

            brk = next(n for n in nodes if n.node_type == "BREAK")
            workspace.inject_break(journey, brk)
            self.assertIn("if title:", (self.tmp / "app.py").read_text(encoding="utf-8"))
            self.assertFalse(workspace.check_fix(journey, brk)["fixed"])
            workspace.restore(journey, brk)
            self.assertTrue(workspace.check_fix(journey, brk)["fixed"])
            self.assertEqual((self.tmp / "app.py").read_bytes(), original)

    def test_notes_are_cached(self):
        self.run_build()
        with mock.patch.object(pipeline, "LLMClient", FakeLLM):
            build = CurriculumBuild.objects.create(user_project=self.project, requested_by=self.user)
            pipeline.run_build(build.id)
        build.refresh_from_db()
        self.assertFalse(any(c["name"].startswith("notes") for c in build.calls))

    def test_missing_folder_fails_cleanly(self):
        self.project.local_path = str(self.tmp / "nope")
        self.project.save()
        build = self.run_build()
        self.assertEqual(build.status, "FAILED")


class BuilderApiTests(BuilderPipelineTests):
    def test_api(self):
        from rest_framework.test import APIClient
        build = self.run_build()
        client = APIClient()
        client.force_authenticate(self.user)

        # the learner sees their private curriculum, without the Build answers
        r = client.get(f"/api/v1/journeys/{build.journey.id}/")
        self.assertEqual(r.status_code, 200)
        self.assertNotIn("solution", json.dumps(r.json()))
        r = client.get(f"/api/v1/curriculums/{build.curriculum.id}/")
        self.assertEqual(r.status_code, 200)
        self.assertNotIn("solution", json.dumps(r.json()))

        # someone else can't
        other = UserProfile.objects.create_user(username="o", email="o@x.com", password="pw12345678!")
        c2 = APIClient(); c2.force_authenticate(other)
        self.assertEqual(c2.get(f"/api/v1/curriculums/{build.curriculum.id}/").status_code, 404)
        self.assertEqual(c2.post("/api/v1/curriculum-builds/", {"user_project": str(self.project.id)}, format="json").status_code, 400)

        # step state
        node = build.curriculum.nodes.get(node_type="BUILD", order_index=4)
        r = client.post(f"/api/v1/journeys/{build.journey.id}/state/",
                        {"node_id": str(node.id), "changes": {"hints": 2, "workspace": {"status": "x"}}}, format="json")
        self.assertEqual(r.json()["state"], {"hints": 2})

        # workspace actions
        with mock.patch.object(workspace, "BACKUP_ROOT", self.backups):
            r = client.post(f"/api/v1/journeys/{build.journey.id}/workspace/", {"node_id": str(node.id), "action": "start"}, format="json")
            self.assertEqual(r.status_code, 200, r.content)
            self.assertEqual(r.json()["state"]["workspace"]["status"], "started")
            r = client.post(f"/api/v1/journeys/{build.journey.id}/workspace/", {"node_id": str(node.id), "action": "start"}, format="json")
            self.assertEqual(r.status_code, 200)  # second press is harmless
            r = client.post(f"/api/v1/journeys/{build.journey.id}/workspace/", {"node_id": str(node.id), "action": "compare"}, format="json")
            self.assertIn("def ", r.json()["result"]["author"])
            r = client.post(f"/api/v1/journeys/{build.journey.id}/workspace/", {"node_id": str(node.id), "action": "inject"}, format="json")
            self.assertEqual(r.status_code, 400)
            client.post(f"/api/v1/journeys/{build.journey.id}/workspace/", {"node_id": str(node.id), "action": "restore"}, format="json")

        # starting a build queues the task; a second request returns the running one
        with mock.patch("apps.curriculums.views.build_curriculum_task.delay") as delay:
            r1 = client.post("/api/v1/curriculum-builds/", {"user_project": str(self.project.id), "level": "BEGINNER"}, format="json")
            r2 = client.post("/api/v1/curriculum-builds/", {"user_project": str(self.project.id)}, format="json")
        self.assertEqual((r1.status_code, r2.status_code), (201, 200))
        self.assertEqual(r1.json()["id"], r2.json()["id"])
        delay.assert_called_once()


class BuilderChecksTests(TestCase):
    """The no-AI checks that keep generated content accurate."""

    def setUp(self):
        from ..builder.repo_reader import read_repo
        self.tmp = Path(tempfile.mkdtemp())
        (self.tmp / "app").mkdir()
        (self.tmp / "app" / "__init__.py").write_text(
            "from flask import Flask\n\n\ndef create_app():\n    app = Flask(__name__)\n"
            "    from app.auth import bp as auth_bp\n    app.register_blueprint(auth_bp, url_prefix='/auth')\n"
            "    from app.main import bp as main_bp\n    app.register_blueprint(main_bp)\n    return app\n", encoding="utf-8")
        (self.tmp / "app" / "auth.py").write_text(
            "from flask import Blueprint\nbp = Blueprint('auth', __name__)\n\n\n@bp.route('/login', methods=['GET', 'POST'])\n"
            "def login():\n    return 'x'\n\n\n@bp.route('/register')\ndef register():\n    return 'x'\n", encoding="utf-8")
        (self.tmp / "app" / "main.py").write_text(
            "from flask import Blueprint\nbp = Blueprint('main', __name__)\n\n\n@bp.route('/')\n@bp.route('/index')\n"
            "def index():\n    return 'x'\n\n\n@bp.route('/user/<username>')\ndef user(username):\n    return username\n",
            encoding="utf-8")
        self.snap = read_repo(self.tmp)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_routes_with_blueprint_prefixes(self):
        paths = {(r["path"], r["handler"]) for r in self.snap.routes}
        self.assertTrue({("/auth/login", "login"), ("/auth/register", "register"), ("/", "index"),
                         ("/index", "index"), ("/user/<username>", "user")} <= paths)

    def test_urls_are_fixed_or_reported(self):
        from ..builder.writer import fix_urls
        step = {"title": "t", "summary": "Open /login", "blocks": [
            {"type": "text", "md": "Go to `/register`, then /user/susan and /index. Also /nowhere."},
            {"type": "code", "code": "redirect('/login')"}]}
        notes = fix_urls(step, self.snap)
        self.assertEqual(step["summary"], "Open /auth/login")
        self.assertIn("`/auth/register`", step["blocks"][0]["md"])
        self.assertIn("/user/susan", step["blocks"][0]["md"])
        self.assertEqual(step["blocks"][1]["code"], "redirect('/login')")  # real code is never changed
        self.assertIn("URL /nowhere is not a route of this app", notes)

    def test_quiz_options_are_shuffled_consistently(self):
        from ..builder.blocks import clean_blocks
        positions = set()
        for k in range(12):
            raw = [{"type": "quiz", "question": f"Question {k}?", "options": ["right", "w1", "w2", "w3"], "answer": 0}]
            (q,), _ = clean_blocks(raw, self.snap)
            self.assertEqual(q["options"][q["answer"]], "right")
            positions.add(q["answer"])
            again, _ = clean_blocks(raw, self.snap)
            self.assertEqual(again[0]["options"], q["options"])
        self.assertGreater(len(positions), 1)

    def test_break_title_that_names_the_bug_is_replaced(self):
        from ..builder.writer import finish_break
        raw = {"title": "Register now shouts in upper case", "summary": "s", "file": "app/auth.py",
               "original": "def register():\n    return 'x'", "broken": "def register():\n    return 'x'.upper()",
               "symptom": "blank page", "blocks": [{"type": "text", "md": "try it"}]}
        step, problems = finish_break(raw, {"target": "app/auth.py"}, self.snap)
        self.assertEqual(step["title"], "Bug hunt in register()")
        self.assertTrue(any("replaced" in p for p in problems))

    def test_build_size_limits_per_level(self):
        from ..builder.planner import resolve_build_target
        self.assertIsNotNone(resolve_build_target(self.snap, "app/__init__.py::create_app"))
        self.assertIsNotNone(resolve_build_target(self.snap, "app/__init__.py::create_app", "INTERMEDIATE"))
        self.assertIsNone(resolve_build_target(self.snap, "app/auth.py::login", "INTERMEDIATE"))  # 1-line body

    def test_js_function_styles(self):
        from ..builder.repo_reader import brace_symbols
        js = (
            "const register = catchAsync(async (req, res) => {\n  const u = 1;\n  res.send(u);\n});\n"
            "async function update({ id, body }, opts) {\n  const x = { id };\n  return x;\n}\n"
            "exports.login = async (req, res) => {\n  res.send(1);\n  return 2;\n};\n"
            "const api = {\n  list: async (req, res) => {\n    res.send([]);\n    return 1;\n  },\n};\n"
            "const Card = memo(function Card({ title }) {\n  const t = title;\n  return t;\n});\n"
        )
        found = {s.name: (s.body_start, s.body_end) for s in brace_symbols("a.js", js, "JavaScript")}
        self.assertEqual(found["register"], (2, 3))
        self.assertEqual(found["update"], (6, 7))  # not the destructured { id, body }
        self.assertEqual(found["login"], (10, 11))
        self.assertEqual(found["list"], (15, 16))
        self.assertEqual(found["Card"], (20, 21))

    def test_review_fixes_are_exact_and_never_touch_code(self):
        from ..builder.reviewer import apply_fixes
        steps = [{"type": "lesson", "title": "T", "summary": "The UI polls /tasks/<id>.", "blocks": [
            {"id": "b0", "type": "text", "md": "The UI polls `/tasks/<id>` for progress."},
            {"id": "b1", "type": "code", "file": "a.py", "code": "poll('/tasks/<id>')", "note": "n"},
            {"id": "b2", "type": "quiz", "question": "q", "options": ["x", "y"], "answer": 0, "explain": "x is right"}]}]
        applied, notes = apply_fixes(steps, [
            {"step": 0, "block": "b0", "find": "`/tasks/<id>`", "replace": "`/notifications`", "why": "no such route"},
            {"step": 0, "block": None, "find": "polls /tasks/<id>", "replace": "polls /notifications"},
            {"step": 0, "block": "b1", "find": "/tasks/<id>", "replace": "/x"},        # code: refused
            {"step": 0, "block": "b2", "find": "x", "replace": "z"},                  # too short / ambiguous
            {"step": 3, "block": "b0", "find": "abc", "replace": "d"},                # no such step
        ])
        self.assertEqual(applied, 2)
        self.assertIn("`/notifications`", steps[0]["blocks"][0]["md"])
        self.assertEqual(steps[0]["summary"], "The UI polls /notifications.")
        self.assertEqual(steps[0]["blocks"][1]["code"], "poll('/tasks/<id>')")
        self.assertEqual(steps[0]["blocks"][2]["answer"], 0)

    def test_partial_quote_of_small_function_shows_it_whole(self):
        from ..builder.blocks import clean_blocks
        (b,), _ = clean_blocks([{"type": "code", "file": "app/main.py", "quote": "def index():"}], self.snap)
        self.assertIn("return 'x'", b["code"])
        self.assertTrue(b["code"].startswith("@bp.route('/')"))

    def test_js_property_functions(self):
        from ..builder.repo_reader import brace_symbols
        js = ("userSchema.methods.isPasswordMatch = async function (password) {\n  const user = this;\n  return 1;\n};\n"
              "Cart.prototype.total = (x) => {\n  const t = x;\n  return t;\n};\n"
              "module.exports.go = function () {\n  const a = 1;\n  return a;\n};\n")
        names = [s.name for s in brace_symbols("m.js", js, "JavaScript")]
        self.assertEqual(names, ["isPasswordMatch", "total", "go"])

    def test_module_without_valid_build_gets_one_from_its_files(self):
        from ..builder.planner import validate_plan
        raw = {"modules": [{"title": "1. Factory", "files": ["app/__init__.py"], "steps": [
            {"type": "lesson", "target": "app/__init__.py", "goal": "g"},
            {"type": "build", "target": "app/__init__.py::nope", "goal": "g"},
            {"type": "review", "target": "app/__init__.py", "goal": "g"}]}]}
        plan, problems = validate_plan(raw, self.snap, "INTERMEDIATE", {})
        m = plan["modules"][0]
        self.assertEqual(m["title"], "Factory")
        self.assertEqual([s["type"] for s in m["steps"]], ["lesson", "build", "review"])
        self.assertEqual(m["steps"][1]["target"], "app/__init__.py::create_app")
        self.assertTrue(any("picked" in p for p in problems))

    def test_quiz_answers_spread_evenly(self):
        from collections import Counter
        from ..builder.pipeline import balance_quizzes
        steps = [{"blocks": [{"type": "quiz", "question": f"q{i}", "options": ["right", "w1", "w2"], "answer": 0}]}
                 for i in range(9)]
        balance_quizzes(steps, "seed")
        blocks = [s["blocks"][0] for s in steps]
        self.assertEqual(Counter(b["answer"] for b in blocks), {0: 3, 1: 3, 2: 3})
        self.assertTrue(all(b["options"][b["answer"]] == "right" for b in blocks))

    def test_url_check_ignores_html_and_accepts_tail_after_param(self):
        from ..builder.routes import RouteChecker
        rc = RouteChecker([{"methods": ["GET"], "path": p, "file": "f.py", "handler": "", "prefix_known": True}
                           for p in ("/", "/create", "/<int:id>/update", "/<int:id>/delete")])
        self.assertEqual(rc.unknown_in("Open `/update`, see </form> and </div>, edit /LC_MESSAGES/messages.po"), [])
        self.assertEqual(rc.unknown_in("Go to /admin"), ["/admin"])


class AssistantTests(TestCase):
    """The learning assistant: context per step, secrets kept, chat saved per step."""
    setUp = BuilderPipelineTests.setUp
    tearDown = BuilderPipelineTests.tearDown
    run_build = BuilderPipelineTests.run_build

    def test_assistant_chat(self):
        from datetime import datetime, timedelta, timezone as tz
        from rest_framework.test import APIClient
        from ..builder.llm import AllModelsBusy
        from ..assistant import HIDDEN
        build = self.run_build()
        journey = build.journey
        node = build.curriculum.nodes.filter(node_type="BUILD").first()
        solution_body = "title = title.strip()"
        self.assertIn(solution_body, node.content_payload["solution"])
        client = APIClient()
        client.force_authenticate(self.user)
        url = f"/api/v1/journeys/{journey.id}/assistant/"
        seen = []

        def fake_ask(name, messages, **kw):
            seen.append(messages)
            return f"answer {len(seen)}", "fake-model"

        with mock.patch("apps.curriculums.assistant.LLMClient") as llm_cls:
            llm_cls.return_value.ask_text.side_effect = fake_ask
            r = client.post(url, {"node_id": str(node.id), "message": "How do I start?"}, format="json")
            self.assertEqual(r.status_code, 201, r.content)
            self.assertEqual([m["role"] for m in r.json()["messages"]], ["user", "assistant"])
            system = seen[0][0]["content"]
            self.assertIn(node.title, system)
            self.assertIn("NEVER write its body", system)
            self.assertIn(HIDDEN, system)                 # not started: the original stays hidden
            self.assertNotIn(solution_body, system)

            with mock.patch.object(workspace, "BACKUP_ROOT", self.backups):
                workspace.start_build(journey, node)
                r = client.post(url, {"node_id": str(node.id), "message": "Is this right?"}, format="json")
                workspace.restore(journey, node)
            system = seen[1][0]["content"]
            self.assertIn("the learner's current version", system)
            self.assertIn("TODO(Project-M)", system)
            self.assertEqual([m["content"] for m in seen[1][1:]],
                             ["How do I start?", "answer 1", "Is this right?"])  # history, then the question

            brk = build.curriculum.nodes.filter(node_type="BREAK").first()
            client.post(url, {"node_id": str(brk.id), "message": "help"}, format="json")
            self.assertIn("SECRET bug", seen[2][0]["content"])
            self.assertEqual(len(seen[2]), 2)  # a different step has its own (empty) history

            llm_cls.return_value.ask_text.side_effect = AllModelsBusy(datetime.now(tz.utc) + timedelta(hours=1))
            r = client.post(url, {"node_id": str(node.id), "message": "again?"}, format="json")
            self.assertEqual(r.status_code, 503)
            self.assertIn("limit", r.json()["detail"])

        r = client.get(url, {"node_id": str(node.id)})
        self.assertEqual(len(r.json()["messages"]), 4)  # the unanswered question was not kept
        other = UserProfile.objects.create_user(username="o2", email="o2@x.com", password="pw12345678!")
        c2 = APIClient(); c2.force_authenticate(other)
        self.assertEqual(c2.get(url, {"node_id": str(node.id)}).status_code, 404)
        self.assertEqual(client.get(url, {"node_id": "not-a-uuid"}).status_code, 404)
        self.assertEqual(client.delete(f"{url}?node_id={node.id}").status_code, 204)
        self.assertEqual(client.get(url, {"node_id": str(node.id)}).json()["messages"], [])

    def test_hint_with_the_whole_answer_loses_its_code(self):
        from ..builder.writer import strip_answer_from_hints
        solution = "def f(a):\n    total = a * 2\n    total += 1\n    return total\n"
        step = {"title": "t", "solution": solution, "blocks": [{"type": "hints", "levels": [
            "Think about doubling.",
            "Partial solution:\n```python\ndef f(a):\n    total = a * 2\n    total += 1\n    return total\n```"]}]}
        problems = strip_answer_from_hints(step)
        levels = step["blocks"][0]["levels"]
        self.assertEqual(levels[0], "Think about doubling.")
        self.assertNotIn("total += 1", levels[1])
        self.assertEqual(len(problems), 1)

    def test_editor_files(self):
        from rest_framework.test import APIClient
        build = self.run_build()
        node = build.curriculum.nodes.filter(node_type="BUILD").first()
        client = APIClient()
        client.force_authenticate(self.user)
        url = f"/api/v1/journeys/{build.journey.id}/files/"

        self.assertIn("app.py", client.get(url, {"node_id": str(node.id)}).json()["files"])
        r = client.get(url, {"node_id": str(node.id), "path": "app.py"})
        self.assertEqual(r.status_code, 200, r.content)
        content, version = r.json()["content"], r.json()["version"]
        self.assertNotIn("\r\n", content)

        new = content.replace("TODOS = []", "TODOS = []  # edited")
        r = client.post(url, {"node_id": str(node.id), "path": "app.py", "content": new, "version": version}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        raw = (self.tmp / "app.py").read_bytes()
        self.assertIn(b"TODOS = []  # edited\r\n", raw)  # Windows line endings kept

        # saving again from the old version would overwrite the edit: refused
        r = client.post(url, {"node_id": str(node.id), "path": "app.py", "content": content, "version": version}, format="json")
        self.assertEqual((r.status_code, r.json().get("code")), (409, "changed"))
        # only the step's own files, never outside the project
        for path in ("util.py", "../secret.txt", "requirements.txt"):
            r = client.get(url, {"node_id": str(node.id), "path": path})
            self.assertEqual(r.status_code, 409, path)


class LLMProviderTests(TestCase):
    """Several providers: a model is routed by its name; a provider without a working key is skipped."""

    def test_routing_and_dead_providers(self):
        from types import SimpleNamespace
        from ..builder import config, llm
        settings = config.BuilderSettings(openrouter_api_key="or-key", nvidia_api_key="")
        self.assertEqual(settings.provider_for("nim:meta/llama-3.3-70b-instruct").model, "meta/llama-3.3-70b-instruct")
        self.assertEqual(settings.provider_for("nim:x").key_name, "NVIDIA_API_KEY")
        self.assertEqual(settings.provider_for("google/gemma:free").name, "OpenRouter")

        used = []

        class FakeCompletions:
            def create(self, model, **kw):
                used.append(model)
                msg = SimpleNamespace(content='{"ok": true}')
                return SimpleNamespace(choices=[SimpleNamespace(message=msg)], usage=None)

        fake = SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions()))
        with mock.patch.object(llm, "get_settings", return_value=settings), \
                mock.patch.object(llm, "OpenAI", return_value=fake):
            client = llm.LLMClient(models=["nim:meta/llama", "google/gemma:free"])
            data, model = client.ask_json("t", "s", "u")
        self.assertEqual((data, model), ({"ok": True}, "google/gemma:free"))  # no NVIDIA key: skipped
        self.assertEqual(used, ["google/gemma:free"])

        settings = config.BuilderSettings(openrouter_api_key="", nvidia_api_key="")
        with mock.patch.object(llm, "get_settings", return_value=settings):
            with self.assertRaisesRegex(llm.LLMError, "NVIDIA_API_KEY is not set"):
                llm.LLMClient(models=["nim:a"]).ask_json("t", "s", "u")


class SkillTests(TestCase):
    """Skills and XP from finished steps; dated activity for the calendar and streak; target roles."""
    setUp = BuilderPipelineTests.setUp
    tearDown = BuilderPipelineTests.tearDown
    run_build = BuilderPipelineTests.run_build

    def test_streaks_and_levels(self):
        from datetime import date
        from ..skills import level_for, score, streaks
        d = date(2026, 12, 4)
        days = {date(2026, 12, 3), date(2026, 12, 2), date(2026, 11, 20), date(2026, 11, 21), date(2026, 11, 22), date(2026, 11, 23)}
        self.assertEqual(streaks(days, d), {"current": 2, "best": 4})  # yesterday still counts
        self.assertEqual(streaks(set(), d), {"current": 0, "best": 0})
        self.assertEqual(level_for(0), {"level": 1, "xp_in_level": 0, "xp_for_next": 500})
        self.assertEqual(level_for(1300)["level"], 3)  # 500 + 750 = 1250
        self.assertEqual((score(0), score(100000)), (0, 100))

    def test_profile_api(self):
        from rest_framework.test import APIClient
        from ..models import LearningActivity
        build = self.run_build()
        journey = build.journey
        client = APIClient()
        client.force_authenticate(self.user)

        r = client.get("/api/v1/skills/profile/")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["xp"]["total"], 0)
        self.assertEqual(r.json()["focus"]["done"], 0)

        client.patch(f"/api/v1/journeys/{journey.id}/", {"current_node_index": 5}, format="json")
        client.patch(f"/api/v1/journeys/{journey.id}/", {"current_node_index": 3}, format="json")  # going back
        client.patch(f"/api/v1/journeys/{journey.id}/", {"current_node_index": 5}, format="json")  # and forward again
        self.assertEqual(LearningActivity.objects.filter(user=self.user, kind="STEP_DONE").count(), 4)  # no doubles

        build_node = build.curriculum.nodes.filter(node_type="BUILD").first()
        with mock.patch.object(workspace, "BACKUP_ROOT", self.backups):
            workspace.start_build(journey, build_node)
            workspace.start_build(journey, build_node)  # second press: already started, not logged again
            workspace.restore(journey, build_node)
        self.assertEqual(LearningActivity.objects.filter(kind="BUILD_STARTED").count(), 1)

        p = client.get("/api/v1/skills/profile/").json()
        types = [n.node_type for n in build.curriculum.nodes.filter(order_index__lt=5).order_by("order_index")]
        from ..skills import XP
        self.assertEqual(p["xp"]["total"], sum(XP[t] for t in types))
        self.assertEqual(p["totals"]["steps_done"], 4)
        self.assertEqual(p["totals"]["builds_started"], 1)
        self.assertEqual(p["streak"]["current"], 1)
        self.assertEqual(sum(d["count"] for d in p["activity"]["days"]), 5)
        self.assertEqual(len(p["skills"]), 8)
        self.assertTrue(any(s["xp"] > 0 for s in p["skills"]))
        self.assertEqual(p["focus"]["done"], 4)
        names = [r["name"] for r in p["roles"]]
        self.assertGreater(len(names), 30)
        self.assertEqual(p["target_role"], "Full Stack Developer")

        # the target is picked from the catalog and saved as a setting; made-up roles are refused
        r = client.patch("/api/v1/users/me/", {"preferences": {"target_role": "Data Engineer"}}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(client.get("/api/v1/skills/profile/").json()["target_role"], "Data Engineer")
        self.assertEqual(client.patch("/api/v1/users/me/", {"preferences": {"target_role": "Wizard"}}, format="json").status_code, 400)
        self.assertEqual(client.get("/api/v1/skill-targets/").status_code, 404)

    def test_cut_off_answer_is_retried_with_more_room(self):
        from types import SimpleNamespace
        from ..builder import config, llm
        settings = config.BuilderSettings(openrouter_api_key="k", nvidia_api_key="")
        limits = []

        class FakeCompletions:
            def create(self, model, max_tokens, **kw):
                limits.append(max_tokens)
                if len(limits) == 1:  # thought too long: cut off before any answer
                    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=""), finish_reason="length")], usage=None)
                return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='{"a": 1}'), finish_reason="stop")], usage=None)

        fake = SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions()))
        with mock.patch.object(llm, "get_settings", return_value=settings), mock.patch.object(llm, "OpenAI", return_value=fake):
            client = llm.LLMClient(models=["m:free"])
            self.assertEqual(client.ask_json("t", "s", "u", max_tokens=8000)[0], {"a": 1})
        self.assertEqual(limits, [8000, 16000])
        self.assertIn("ran out of tokens", client.calls[0].error)


class ReviewFailureTests(TestCase):
    setUp = BuilderPipelineTests.setUp
    tearDown = BuilderPipelineTests.tearDown
    run_build = BuilderPipelineTests.run_build

    def test_failed_review_keeps_the_module(self):
        from ..builder.llm import LLMError
        with mock.patch.object(pipeline, "review_module", side_effect=LLMError("no JSON")):
            build = self.run_build()
        self.assertEqual(build.status, "COMPLETED", build.error)
        notes = [p for m in build.state["modules"].values() for p in m["problems"]]
        self.assertTrue(any(p.startswith("review skipped") for p in notes))


class BuildHelpTests(TestCase):
    """Build steps always get safe hints and 'done when' checks."""

    def _step(self, hints):
        solution = ("def send(user, form):\n    msg = Message(author=user, body=form.body.data)\n"
                    "    if form.validate():\n        db.session.add(msg)\n        db.session.commit()\n"
                    "        return redirect(url_for('index'))\n    return render_template('send.html', form=form)\n")
        blocks = [{"type": "hints", "levels": hints}] if hints is not None else []
        return {"type": "build", "title": "Rebuild send", "solution": solution, "blocks": blocks,
                "target": {"symbol": "send", "language": "Python", "start": 1, "body_start": 2},
                "contract": {"rules": ["Save the message", "Redirect home after saving"], "called_by": []}}

    def test_unfenced_leak_becomes_outline(self):
        from ..builder.writer import gives_away, strip_answer_from_hints
        step = self._step(["nudge", "where", "Outline:\n  msg = Message(author=user, body=form.body.data)\n  if form.validate():\n"
                           "      db.session.add(msg)\n      db.session.commit()\n      return redirect(url_for('index'))\n"
                           "  return render_template('send.html', form=form)"])
        self.assertTrue(strip_answer_from_hints(step))
        hint = step["blocks"][0]["levels"][2]
        self.assertFalse(gives_away(hint, step["solution"]))
        self.assertIn("```python\n    # ...\n    if ...:\n        # ...\n        return ...\n    return ...\n```", hint)

    def test_missing_hints_and_checks_are_added(self):
        from ..builder.writer import complete_build_help
        step = self._step(None)
        self.assertEqual(len(complete_build_help(step)), 2)
        types = [b["type"] for b in step["blocks"]]
        self.assertEqual(types, ["criteria", "hints"])
        self.assertEqual(len(step["blocks"][1]["levels"]), 3)
        self.assertIn("Save the message", step["blocks"][0]["items"])
        self.assertEqual(complete_build_help(step), [])  # nothing more to add the second time


class JourneyDeleteRestoresWorkspaceTests(TestCase):
    """Deleting a journey puts back files its steps changed and removes its backups."""

    def test_delete_restores_files_and_drops_backups(self):
        import tempfile
        from pathlib import Path
        from unittest import mock
        from django.contrib.auth import get_user_model
        from apps.projects.models import UserProject
        from .. import workspace
        from ..models import Curriculum, CurriculumNode, UserJourney

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            (root / "app.py").write_text("broken")
            user = get_user_model().objects.create_user(username="restorer", email="r@example.com", password="x-Strong-pass-1")
            project = UserProject.objects.create(user=user, title="demo", github_url="https://github.com/a/b", local_path=str(root))
            cur = Curriculum.objects.create(title="c", description="d", difficulty="BEGINNER", user_project=project)
            node = CurriculumNode.objects.create(curriculum=cur, title="n", node_type="BREAK", order_index=1)
            journey = UserJourney.objects.create(user=user, curriculum=cur, user_project=project)
            with mock.patch.object(workspace, "BACKUP_ROOT", Path(tmp) / "backups"):
                saved = workspace._backup_dir(journey, node) / "app.py"
                saved.parent.mkdir(parents=True)
                saved.write_text("original")
                journey.delete()
                self.assertEqual((root / "app.py").read_text(), "original")
                self.assertFalse((Path(tmp) / "backups" / str(journey.id)).exists())


class ModelChoiceTests(TestCase):
    """Builder: free models only, OpenRouter first. Assistant: NVIDIA only."""

    def test_defaults_put_openrouter_free_first_then_nvidia(self):
        from ..builder import config
        models = config.BuilderSettings(curriculum_llm_models=config.DEFAULT_MODELS).models
        providers = [m.startswith("nim:") for m in models]
        self.assertTrue(providers and not providers[0] and providers[-1])
        self.assertEqual(providers, sorted(providers))  # all OpenRouter before any NVIDIA
        self.assertTrue(all(config.is_free(m) for m in models))

    def test_builder_drops_paid_models(self):
        from ..builder import config
        s = config.BuilderSettings(curriculum_llm_models="openai/gpt-oss-120b,google/gemma-4-31b-it:free,nim:x/y")
        self.assertEqual(s.models, ["google/gemma-4-31b-it:free", "nim:x/y"])
        s = config.BuilderSettings(curriculum_llm_models="openai/gpt-oss-120b")
        self.assertEqual(s.models, config._split(config.DEFAULT_MODELS))

    def test_assistant_uses_nvidia_only(self):
        from ..builder import config
        s = config.BuilderSettings(assistant_llm_models="google/gemma-4-31b-it:free,nim:a/b")
        self.assertEqual(s.assistant_models, ["nim:a/b"])
        s = config.BuilderSettings(assistant_llm_models="google/gemma-4-31b-it:free")
        self.assertTrue(all(m.startswith("nim:") for m in s.assistant_models))
