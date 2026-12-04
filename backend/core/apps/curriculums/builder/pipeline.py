"""
Runs a CurriculumBuild from start to finish, saving progress after every stage.

Resuming: the plan, setup, tour and each written module are stored in build.state, and file
notes are cached in RepoFileNote. If the free models hit their limits, the build is paused
(status WAITING) and the Celery task is scheduled again for when the limit resets; it then
continues from the last finished stage.
"""

from __future__ import annotations

import logging
from datetime import datetime
from pathlib import Path

from django.db import transaction

from . import BUILDER_VERSION
from .llm import AllModelsBusy, LLMClient, LLMError
from .notes import read_all_files
from .planner import make_plan
from .repo_reader import read_repo
from .config import get_settings
from .reviewer import review_module
from .writer import (
    _module_code, complete_build_help, fix_urls, strip_answer_from_hints, wrapup_step, write_module, write_setup,
    write_tour,
)

log = logging.getLogger(__name__)

NODE_TYPES = {"setup": "SETUP", "tour": "TOUR", "lesson": "LESSON", "build": "BUILD",
              "break": "BREAK", "review": "REVIEW", "wrapup": "WRAPUP"}


def cache_key_for(project, level: str) -> str:
    analysis = project.manifest_config or {}
    repo = analysis.get("repo") or project.github_url
    commit = analysis.get("commit_sha") or "unknown"
    return f"{repo}@{commit}#{level}#v{BUILDER_VERSION}"


class _CallFlusher:
    """Copies new AI call records from the client to the build log."""

    def __init__(self, build, llm: LLMClient):
        self.build, self.llm, self.sent = build, llm, 0

    def __call__(self):
        new = self.llm.calls[self.sent:]
        if new:
            self.build.add_calls([c.as_dict() for c in new])
            self.sent = len(self.llm.calls)


def run_build(build_id) -> datetime | None:
    """Run (or resume) a build. Returns a time to try again if the AI models are busy, else None."""
    from apps.curriculums.models import CurriculumBuild

    build = CurriculumBuild.objects.select_related("user_project", "requested_by").get(id=build_id)
    if build.status == "COMPLETED":
        return None
    project = build.user_project
    root = Path(project.local_path or "")
    if not project.local_path or not root.is_dir():
        build.fail("This project's files are not downloaded yet. Wait for the download to finish, then try again.")
        return None

    learner = {"level": build.level, "known_tools": build.known_tools or [], "goal": build.goal}
    llm = LLMClient()
    flush = _CallFlusher(build, llm)
    try:
        build.set_stage("reading", 3, "Reading every file in the repository...")
        snap = read_repo(root)
        if not snap.teachable:
            build.fail("No source code was found in this project.")
            return None

        build.set_stage("notes", 5, f"The AI is reading all {len(snap.teachable)} files, line by line...")

        def notes_progress(done, total):
            build.set_stage("notes", 5 + int(30 * done / max(total, 1)),
                            f"The AI is reading the code (part {done} of {total})...")
            flush()

        notes = read_all_files(snap, llm, on_progress=notes_progress)
        flush()
        state = build.state or {}

        if "plan" not in state:
            build.set_stage("planning", 38, "Planning the modules...")
            plan, problems = make_plan(snap, notes, learner, project.manifest_config or {}, llm)
            flush()
            if not plan["modules"]:
                raise LLMError("The AI could not plan modules for this project: " + "; ".join(problems[:5]))
            build.save_state("plan", plan)
            build.save_state("plan_problems", problems)
        plan = build.state["plan"]

        if "setup" not in build.state:
            build.set_stage("setup", 45, "Writing the setup guide...")
            build.save_state("setup", write_setup(snap, plan, learner, llm))
            flush()
        if "tour" not in build.state:
            build.set_stage("tour", 50, "Writing the app tour...")
            build.save_state("tour", write_tour(snap, plan, notes, learner, llm))
            flush()

        modules_done = dict(build.state.get("modules") or {})
        total = len(plan["modules"])
        for i, module in enumerate(plan["modules"], 1):
            if str(i) in modules_done:
                continue
            build.set_stage("modules", 52 + int(43 * (i - 1) / total),
                            f"Writing module {i} of {total}: {module['title']}...")
            steps, problems = write_module(snap, plan, module, notes, learner, llm, i)
            flush()
            fixes = 0
            if get_settings().curriculum_review and steps:
                build.set_stage("modules", 52 + int(43 * (i - 0.5) / total),
                                f"Checking module {i} of {total} against the code...")
                try:
                    steps, fixes, review_notes = review_module(snap, module, steps, problems,
                                                               _module_code(snap, module), llm, i)
                except AllModelsBusy:
                    raise  # pause the build; it resumes when the limits reset
                except LLMError as exc:
                    # the review is an extra check: without it the module is still good to use
                    review_notes = [f"review skipped: {exc}"]
                for step in steps:
                    review_notes += fix_urls(step, snap)
                problems = problems + review_notes
                flush()
            modules_done[str(i)] = {"steps": steps, "problems": problems, "review_fixes": fixes}
            build.save_state("modules", modules_done)

        build.set_stage("saving", 97, "Saving your curriculum...")
        curriculum, journey = assemble(build, plan, build.state["setup"], build.state["tour"], modules_done, llm)
        build.complete(curriculum, journey)
        return None

    except AllModelsBusy as exc:
        flush()
        build.wait_until(exc.retry_at, "The free AI models are busy. Your build is paused and will continue automatically.")
        return exc.retry_at
    except (LLMError, ValueError) as exc:
        flush()
        log.warning("Curriculum build %s failed: %s", build_id, exc)
        build.fail(str(exc))
        return None
    except Exception as exc:  # noqa: BLE001 - never leave a build stuck in RUNNING
        flush()
        log.exception("Curriculum build %s crashed", build_id)
        build.fail(f"Unexpected error: {type(exc).__name__}")
        return None


def balance_quizzes(steps: list[dict], seed: str) -> None:
    """
    Put right answers in evenly spread positions over the whole curriculum (A, B, C, D in a
    shuffled cycle), so position never gives the answer away. Moves the right option only.
    """
    import random
    rng = random.Random(seed)
    cycles: dict[int, list[int]] = {}
    for step in steps:
        for b in step.get("blocks", []):
            if b.get("type") != "quiz" or not isinstance(b.get("options"), list) or len(b["options"]) < 2:
                continue
            n = len(b["options"])
            if not cycles.get(n):
                cycles[n] = list(range(n))
                rng.shuffle(cycles[n])
            want = cycles[n].pop()
            right = b["options"].pop(b["answer"])
            b["options"].insert(want, right)
            b["answer"] = want


@transaction.atomic
def assemble(build, plan: dict, setup: dict, tour: dict, modules_done: dict, llm: LLMClient):
    from apps.curriculums.models import Curriculum, CurriculumNode, UserJourney

    project = build.user_project
    analysis = project.manifest_config or {}
    models_used = sorted({c.model for c in llm.calls if c.ok} | {c["model"] for c in build.calls or [] if c.get("ok")})
    curriculum = Curriculum.objects.create(
        user_project=project,
        title=(plan.get("title") or f"Rebuild {project.title}")[:255],
        description=plan.get("description") or analysis.get("summary", "") or project.description,
        learning_target=(plan.get("learning_target") or (analysis.get("technologies") or ["Programming"])[0])[:100],
        difficulty=build.level,
        is_public=False,
        created_by_ai=True,
        cache_key=cache_key_for(project, build.level),
        meta={
            "builder_version": BUILDER_VERSION,
            "repo": analysis.get("repo", ""), "commit_sha": analysis.get("commit_sha", ""),
            "brief": plan.get("brief", {}), "extensions": plan.get("extensions", []),
            "models": models_used,
            "problems": {"plan": build.state.get("plan_problems", []),
                         "modules": {k: v.get("problems", []) for k, v in modules_done.items()}},
        },
    )

    order = 0

    def add(step: dict, module_index: int, module_title: str):
        nonlocal order
        order += 1
        if step.get("type") == "build":  # last check, after the review may have changed the hints
            strip_answer_from_hints(step)
            complete_build_help(step)
        payload = {k: v for k, v in step.items() if k not in ("type", "title")}
        payload["v"] = 1
        CurriculumNode.objects.create(
            curriculum=curriculum, order_index=order, title=step["title"][:255],
            node_type=NODE_TYPES[step["type"]], content_payload=payload,
            module_index=module_index, module_title=module_title[:255],
        )

    balance_quizzes([setup, tour] + [s for i in range(1, len(plan["modules"]) + 1)
                                     for s in modules_done.get(str(i), {}).get("steps", [])], str(build.id))
    add(setup, 0, "Get started")
    add(tour, 0, "Get started")
    for i, module in enumerate(plan["modules"], 1):
        for step in modules_done.get(str(i), {}).get("steps", []):
            add(step, i, module["title"])
    add(wrapup_step(plan), len(plan["modules"]) + 1, "Wrap-up")

    journey, _ = UserJourney.objects.get_or_create(
        user=build.requested_by, curriculum=curriculum, defaults={"user_project": project},
    )
    return curriculum, journey
