"""
Journey and curriculum permission tests.

Run:  python manage.py test apps.curriculums
"""

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.curriculums.models import Curriculum, CurriculumNode, UserJourney

User = get_user_model()


def make_curriculum(public=True, steps=3):
    c = Curriculum.objects.create(
        title="Django Basics", description="d", learning_target="Django", difficulty="BEGINNER", is_public=public
    )
    for i in range(1, steps + 1):
        CurriculumNode.objects.create(curriculum=c, order_index=i, title=f"Step {i}", node_type="CODING")
    return c


class JourneyTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="lee", email="lee@example.com", password="Quiet-Harbor-42")
        self.api = APIClient()
        self.api.force_authenticate(self.user)
        self.curriculum = make_curriculum()

    def start(self, curriculum_id=None):
        return self.api.post("/api/v1/journeys/", {"curriculum_id": str(curriculum_id or self.curriculum.id)}, format="json")

    def test_start_journey(self):
        resp = self.start()
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data["totalNodes"], 3)
        self.assertEqual(UserJourney.objects.get().user, self.user)

    def test_starting_twice_returns_the_same_journey(self):
        first = self.start()
        second = self.start()
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual(UserJourney.objects.count(), 1)

    def test_cannot_start_hidden_curriculum(self):
        hidden = make_curriculum(public=False)
        self.assertEqual(self.start(hidden.id).status_code, 400)

    def test_finishing_last_step_completes_journey(self):
        journey_id = self.start().data["id"]
        resp = self.api.patch(f"/api/v1/journeys/{journey_id}/", {"current_node_index": 4}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "COMPLETED")
        self.assertEqual(resp.data["completedNodes"], 3)
        self.assertEqual(self.api.get("/api/v1/users/me/").data["projects_built"], 1)

    def test_progress_cannot_jump_past_the_end(self):
        journey_id = self.start().data["id"]
        resp = self.api.patch(f"/api/v1/journeys/{journey_id}/", {"current_node_index": 999}, format="json")
        self.assertEqual(resp.data["current_node_index"], 4)

    def test_delete_own_journey(self):
        journey_id = self.start().data["id"]
        self.assertEqual(self.api.delete(f"/api/v1/journeys/{journey_id}/").status_code, 204)
        self.assertEqual(UserJourney.objects.count(), 0)

    def test_cannot_see_or_delete_other_users_journeys(self):
        other = User.objects.create_user(username="kim", email="kim@example.com", password="Quiet-Harbor-42")
        theirs = UserJourney.objects.create(user=other, curriculum=self.curriculum)
        self.assertEqual(self.api.get(f"/api/v1/journeys/{theirs.id}/").status_code, 404)
        self.assertEqual(self.api.delete(f"/api/v1/journeys/{theirs.id}/").status_code, 404)


class CurriculumPermissionTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="lee", email="lee@example.com", password="Quiet-Harbor-42")
        self.api = APIClient()
        self.curriculum = make_curriculum()

    def test_anyone_can_read_public_curriculums(self):
        resp = self.api.get("/api/v1/curriculums/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 1)

    def test_hidden_curriculums_are_not_listed(self):
        hidden = make_curriculum(public=False)
        self.assertEqual(len(self.api.get("/api/v1/curriculums/").data), 1)
        # not even for admins: the list is the public catalogue
        admin = User.objects.create_user(username="ada", email="ada@example.com", password="Quiet-Harbor-42", is_staff=True)
        self.api.force_authenticate(admin)
        self.assertEqual(len(self.api.get("/api/v1/curriculums/").data), 1)
        self.assertEqual(self.api.get(f"/api/v1/curriculums/{hidden.id}/").status_code, 200)

    def test_normal_users_cannot_create_curriculums_or_edit_steps(self):
        self.api.force_authenticate(self.user)
        resp = self.api.post("/api/v1/curriculums/", {"title": "x", "description": "x", "learning_target": "x", "difficulty": "BEGINNER", "is_public": True}, format="json")
        self.assertEqual(resp.status_code, 403)
        node = self.curriculum.nodes.first()
        resp = self.api.patch(f"/api/v1/nodes/{node.id}/", {"title": "hacked"}, format="json")
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_edit_steps(self):
        admin = User.objects.create_user(username="admin", email="admin@example.com", password="Quiet-Harbor-42", is_staff=True)
        self.api.force_authenticate(admin)
        node = self.curriculum.nodes.first()
        resp = self.api.patch(f"/api/v1/nodes/{node.id}/", {"title": "Renamed"}, format="json")
        self.assertEqual(resp.status_code, 200)
