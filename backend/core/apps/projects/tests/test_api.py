"""
API / task tests for the analyzer flow. Uses the test database, never the network.

Run:  python manage.py test apps.projects.tests.test_api
"""

from unittest.mock import AsyncMock, patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.projects.analyzer.core.rules import get_rules
from apps.projects.analyzer.pipeline.metadata import RepoMetadata
from apps.projects.models import RepoAnalysis, UserProject
from apps.projects.tasks import analyze_github_repo


def make_result(verdict="ACCEPTED", repo="octo/shop", sha="abc123"):
    return {
        "repo": repo,
        "url": f"https://github.com/{repo}",
        "commit_sha": sha,
        "analyzer_version": get_rules().version,
        "verdict": verdict,
        "visibility": "PUBLIC",
        "reject_reasons": ["Too small to build a course from."] if verdict == "REJECTED" else [],
        "warnings": [],
        "summary": "A small online shop.",
    }


class AnalyzeEndpointTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="learner", email="learner@example.com", password="pw-12345-xyz"
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_invalid_link_is_rejected_with_a_message(self):
        resp = self.client.post("/api/v1/analyze/", {"repo_url": "https://gitlab.com/a/b"}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("repo_url", resp.data)

    @patch("apps.projects.tasks.analyze_github_repo.delay")
    def test_valid_link_starts_a_job(self, delay):
        resp = self.client.post(
            "/api/v1/analyze/",
            {"repo_url": "octo/shop", "learner_context": {"skill_level": "beginner"}},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["repo_url"], "https://github.com/octo/shop")
        self.assertEqual(resp.data["status"], "PENDING")
        analysis = RepoAnalysis.objects.get(id=resp.data["id"])
        self.assertEqual(analysis.requested_by, self.user)
        delay.assert_called_once_with(str(analysis.id), "https://github.com/octo/shop", {"skill_level": "beginner"})


class SaveProjectTest(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="learner", email="learner@example.com", password="pw-12345-xyz"
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def _completed(self, verdict):
        analysis = RepoAnalysis.objects.create(repo_url="https://github.com/octo/shop")
        analysis.complete(make_result(verdict))
        return analysis

    def _save(self, url="https://github.com/octo/shop"):
        return self.client.post("/api/v1/projects/", {"title": "shop", "github_url": url}, format="json")

    def test_cannot_save_without_analysis(self):
        resp = self._save()
        self.assertEqual(resp.status_code, 400)
        self.assertIn("analyze", str(resp.data["github_url"]).lower())

    def test_cannot_save_rejected_repo(self):
        self._completed("REJECTED")
        resp = self._save()
        self.assertEqual(resp.status_code, 400)
        self.assertIn("rejected", str(resp.data["github_url"]).lower())
        self.assertEqual(UserProject.objects.count(), 0)

    @patch("apps.projects.tasks.fetch_github_repository_task.delay")
    def test_accepted_repo_is_saved_with_server_side_result(self, delay):
        self._completed("ACCEPTED")
        resp = self.client.post(
            "/api/v1/projects/",
            {"title": "shop", "github_url": "octo/shop", "manifest_config": {"tampered": True}},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        project = UserProject.objects.get()
        self.assertEqual(project.github_url, "https://github.com/octo/shop")
        self.assertEqual(project.manifest_config["verdict"], "ACCEPTED")
        self.assertNotIn("tampered", project.manifest_config)
        self.assertEqual(project.description, "A small online shop.")
        delay.assert_called_once_with(str(project.id), "https://github.com/octo/shop", "abc123")


    @patch("apps.projects.tasks.fetch_github_repository_task.delay")
    def test_same_repo_cannot_be_saved_twice(self, delay):
        self._completed("ACCEPTED")
        self.assertEqual(self._save().status_code, 201)
        resp = self._save("octo/shop")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("already saved", str(resp.data["github_url"]))
        self.assertEqual(UserProject.objects.count(), 1)
        delay.assert_called_once()

    @patch("apps.projects.tasks.fetch_github_repository_task.delay")
    def test_another_user_can_save_the_same_repo(self, delay):
        self._completed("ACCEPTED")
        self.assertEqual(self._save().status_code, 201)
        other = get_user_model().objects.create_user(username="other", email="other@example.com", password="pw-12345-xyz")
        self.client.force_authenticate(other)
        self.assertEqual(self._save().status_code, 201)

    def test_old_analyzer_results_are_ignored(self):
        # A COMPLETED analysis from the previous analyzer has no verdict
        RepoAnalysis.objects.create(repo_url="https://github.com/octo/shop", status="COMPLETED", result={"overall_tier": "good"})
        resp = self._save()
        self.assertEqual(resp.status_code, 400)
        self.assertIn("analyze", str(resp.data["github_url"]).lower())


class AnalyzeTaskTest(TestCase):
    META = RepoMetadata(owner="octo", name="shop", full_name="octo/shop", url="https://github.com/octo/shop", commit_sha="abc123")

    @patch("apps.projects.tasks.run_analysis")
    @patch("apps.projects.tasks._fetch_metadata", new_callable=AsyncMock)
    def test_reuses_result_for_same_commit(self, fetch_meta, run_analysis):
        fetch_meta.return_value = self.META
        previous = RepoAnalysis.objects.create(repo_url="https://github.com/octo/shop")
        previous.complete(make_result("ACCEPTED"))

        new = RepoAnalysis.objects.create(repo_url="https://github.com/octo/shop")
        analyze_github_repo(str(new.id), new.repo_url)

        new.refresh_from_db()
        self.assertEqual(new.status, "COMPLETED")
        self.assertEqual(new.verdict, "ACCEPTED")
        run_analysis.assert_not_called()

    @patch("apps.projects.tasks._fetch_metadata", new_callable=AsyncMock)
    def test_github_rate_limit_fails_with_clear_message(self, fetch_meta):
        from apps.projects.analyzer.core.exceptions import RateLimitError

        fetch_meta.side_effect = RateLimitError("GitHub's request limit was reached.")
        analysis = RepoAnalysis.objects.create(repo_url="https://github.com/octo/shop")
        analyze_github_repo(str(analysis.id), analysis.repo_url)

        analysis.refresh_from_db()
        self.assertEqual(analysis.status, "FAILED")
        self.assertIn("limit", analysis.error_message)
