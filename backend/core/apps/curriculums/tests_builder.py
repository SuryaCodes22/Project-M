"""End-to-end test of the curriculum builder with a fake AI (no network)."""

import json
import shutil
import tempfile
from pathlib import Path
from unittest import mock

from django.test import TestCase, override_settings

from apps.projects.models import UserProject
from apps.users.models import UserProfile

from .builder import pipeline
from .builder.llm import CallRecord
from .models import CurriculumBuild, CurriculumNode, UserJourney
from . import workspace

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
    words = text.lower().split()
    return "-".join(words)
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
