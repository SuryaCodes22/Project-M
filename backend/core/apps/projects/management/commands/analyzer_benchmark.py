"""
Run the repo analyzer on the known repos in analyzer/config/benchmark.yaml
and show where its verdict differs from what we expect.

    python manage.py analyzer_benchmark
    python manage.py analyzer_benchmark --only rejected     # only repos expected to be rejected
    python manage.py analyzer_benchmark --repo octocat/Hello-World
    python manage.py analyzer_benchmark --limit 5 --verbose

Uses the real GitHub API and LLM. Nothing is saved to the database.
"""

import asyncio
import time

import yaml
from django.core.management.base import BaseCommand

from apps.projects.analyzer.core.config import ANALYZER_DIR
from apps.projects.analyzer.core.exceptions import RateLimitError
from apps.projects.analyzer.core.logging_config import configure_logging
from apps.projects.analyzer.pipeline.orchestrator import run_analysis


class Command(BaseCommand):
    help = "Check the repo analyzer against repos with a known expected verdict."

    def add_arguments(self, parser):
        parser.add_argument("--only", choices=["accepted", "rejected", "either"])
        parser.add_argument("--repo", action="append", help="Run only this owner/name (can repeat)")
        parser.add_argument("--limit", type=int)
        parser.add_argument("--verbose", action="store_true", help="Show warnings and AI summary")

    def handle(self, *args, **opts):
        configure_logging("WARNING")
        with open(ANALYZER_DIR / "config" / "benchmark.yaml", encoding="utf-8") as f:
            cases = yaml.safe_load(f)["repos"]

        if opts["only"]:
            cases = [c for c in cases if c["expected"].lower() == opts["only"]]
        if opts["repo"]:
            wanted = {r.lower() for r in opts["repo"]}
            cases = [c for c in cases if c["repo"].lower() in wanted] or [
                {"repo": r, "expected": "EITHER", "why": "ad-hoc"} for r in opts["repo"]
            ]
        if opts["limit"]:
            cases = cases[: opts["limit"]]

        right = wrong = 0
        for case in cases:
            owner, name = case["repo"].split("/", 1)
            started = time.monotonic()
            try:
                result = asyncio.run(run_analysis(owner, name))
            except RateLimitError as exc:
                self.stdout.write(self.style.ERROR(f"\nStopped: {exc}"))
                break
            except Exception as exc:  # keep going with the other repos
                self.stdout.write(self.style.ERROR(f"{case['repo']:<50} ERROR {type(exc).__name__}: {exc}"))
                continue
            seconds = time.monotonic() - started

            got = result.verdict.value
            expected = case["expected"]
            if expected == "EITHER":
                mark, style = " [~] ", self.style.WARNING
            elif got == expected:
                mark, style = " [ok]", self.style.SUCCESS
                right += 1
            else:
                mark, style = " [X] ", self.style.ERROR
                wrong += 1

            self.stdout.write(style(
                f"{mark}{case['repo']:<46} expected {expected:<8} got {got:<8} "
                f"{result.visibility.value:<12} {seconds:5.1f}s  ai={'yes' if result.ai_review_used else 'no'}"
            ))
            for reason in result.reject_reasons:
                self.stdout.write(f"       reject: {reason}")
            if opts["verbose"]:
                for warning in result.warnings:
                    self.stdout.write(f"       warn:   {warning}")
                if result.summary:
                    self.stdout.write(f"       summary: {result.summary}")
                if result.difficulty:
                    self.stdout.write(f"       difficulty: {result.difficulty.value}  key files: {', '.join(result.key_files_reviewed)}")

        total = right + wrong
        if total:
            self.stdout.write(f"\n{right}/{total} matched the expected verdict.")
