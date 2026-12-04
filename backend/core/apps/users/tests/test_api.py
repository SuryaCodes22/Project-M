"""
Auth flow tests: sign-up with a code, password reset with a code, login, privacy, rate limits.

Run:  python manage.py test apps.users
"""

import re

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.users.models import OneTimeCode

User = get_user_model()
STRONG = "Quiet-Harbor-42"


def last_code() -> str:
    return re.search(r"\b(\d{6})\b", mail.outbox[-1].subject).group(1)


class AuthTestCase(TestCase):
    def setUp(self):
        cache.clear()  # reset rate limits between tests
        self.api = APIClient()


class SignupTest(AuthTestCase):
    def test_full_signup_creates_account_and_logs_in(self):
        resp = self.api.post("/api/v1/auth/signup/start/", {"email": "New.User@Example.com", "password": STRONG, "display_name": "  Jane   Doe "}, format="json")
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(len(mail.outbox), 1)
        self.assertFalse(User.objects.filter(email="new.user@example.com").exists())  # not yet

        resp = self.api.post(
            "/api/v1/auth/signup/verify/",
            {"email": "new.user@example.com", "password": STRONG, "display_name": "  Jane   Doe ", "code": last_code()},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertIn("access", resp.data)
        user = User.objects.get(email="new.user@example.com")
        self.assertEqual(user.username, "new.user")
        self.assertEqual(user.display_name, "Jane Doe")
        self.assertTrue(user.check_password(STRONG))

        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
        self.assertEqual(self.api.get("/api/v1/users/me/").data["email"], "new.user@example.com")

    def test_wrong_code_does_not_create_account(self):
        self.api.post("/api/v1/auth/signup/start/", {"email": "a@example.com", "password": STRONG, "display_name": "Sam Lee"}, format="json")
        resp = self.api.post("/api/v1/auth/signup/verify/", {"email": "a@example.com", "password": STRONG, "display_name": "Sam Lee", "code": "000000" if last_code() != "000000" else "111111"}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("code", resp.data)
        self.assertFalse(User.objects.filter(email="a@example.com").exists())

    def test_code_stops_working_after_five_wrong_tries(self):
        self.api.post("/api/v1/auth/signup/start/", {"email": "b@example.com", "password": STRONG, "display_name": "Sam Lee"}, format="json")
        right = last_code()
        wrong = "000000" if right != "000000" else "111111"
        for _ in range(5):
            self.api.post("/api/v1/auth/signup/verify/", {"email": "b@example.com", "password": STRONG, "display_name": "Sam Lee", "code": wrong}, format="json")
        resp = self.api.post("/api/v1/auth/signup/verify/", {"email": "b@example.com", "password": STRONG, "display_name": "Sam Lee", "code": right}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_resend_invalidates_old_code(self):
        self.api.post("/api/v1/auth/signup/start/", {"email": "c@example.com", "password": STRONG, "display_name": "Sam Lee"}, format="json")
        old = last_code()
        self.api.post("/api/v1/auth/signup/start/", {"email": "c@example.com", "password": STRONG, "display_name": "Sam Lee"}, format="json")
        new = last_code()
        if old != new:
            resp = self.api.post("/api/v1/auth/signup/verify/", {"email": "c@example.com", "password": STRONG, "display_name": "Sam Lee", "code": old}, format="json")
            self.assertEqual(resp.status_code, 400)
        resp = self.api.post("/api/v1/auth/signup/verify/", {"email": "c@example.com", "password": STRONG, "display_name": "Sam Lee", "code": new}, format="json")
        self.assertEqual(resp.status_code, 201)

    def test_weak_password_and_existing_email_are_refused(self):
        resp = self.api.post("/api/v1/auth/signup/start/", {"email": "d@example.com", "password": "12345", "display_name": "Sam Lee"}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("password", resp.data)

        User.objects.create_user(username="taken", email="taken@example.com", password=STRONG)
        resp = self.api.post("/api/v1/auth/signup/start/", {"email": "Taken@example.com", "password": STRONG, "display_name": "Sam Lee"}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("email", resp.data)
        self.assertEqual(len(mail.outbox), 0)

    def test_name_is_required(self):
        resp = self.api.post("/api/v1/auth/signup/start/", {"email": "e@example.com", "password": STRONG, "display_name": "   "}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("display_name", resp.data)
        self.assertEqual(len(mail.outbox), 0)

    def test_username_is_made_unique(self):
        User.objects.create_user(username="sam", email="sam@one.com", password=STRONG)
        self.assertEqual(User.unique_username_from_email("sam@two.com"), "sam2")


class PasswordResetTest(AuthTestCase):
    def setUp(self):
        super().setUp()
        self.user = User.objects.create_user(username="pat", email="pat@example.com", password="Old-Password-77")

    def test_full_reset_flow(self):
        self.assertEqual(self.api.post("/api/v1/auth/password/forgot/", {"email": "pat@example.com"}, format="json").status_code, 200)
        code = last_code()

        resp = self.api.post("/api/v1/auth/password/check-code/", {"email": "pat@example.com", "code": code}, format="json")
        self.assertEqual(resp.status_code, 200)

        resp = self.api.post("/api/v1/auth/password/reset/", {"email": "pat@example.com", "code": code, "password": STRONG}, format="json")
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertIn("access", resp.data)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(STRONG))

        # The code can't be used twice
        resp = self.api.post("/api/v1/auth/password/reset/", {"email": "pat@example.com", "code": code, "password": "Another-Pass-99"}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_unknown_email_gets_same_answer_and_no_code(self):
        resp = self.api.post("/api/v1/auth/password/forgot/", {"email": "nobody@example.com"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(mail.outbox), 0)

    def test_wrong_code_is_refused(self):
        self.api.post("/api/v1/auth/password/forgot/", {"email": "pat@example.com"}, format="json")
        wrong = "000000" if last_code() != "000000" else "111111"
        resp = self.api.post("/api/v1/auth/password/check-code/", {"email": "pat@example.com", "code": wrong}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_old_expired_token_in_browser_does_not_break_reset(self):
        """Bug: the app sent a stale Bearer token with the reset calls -> 401 'token not valid'."""
        self.api.credentials(HTTP_AUTHORIZATION="Bearer expired.or.invalid.token")
        self.assertEqual(self.api.post("/api/v1/auth/password/forgot/", {"email": "pat@example.com"}, format="json").status_code, 200)
        code = last_code()
        self.assertEqual(self.api.post("/api/v1/auth/password/check-code/", {"email": "pat@example.com", "code": code}, format="json").status_code, 200)
        resp = self.api.post("/api/v1/auth/password/reset/", {"email": "pat@example.com", "code": code, "password": STRONG}, format="json")
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(self.api.post("/api/v1/users/check_email/", {"email": "pat@example.com"}, format="json").status_code, 200)
        self.assertEqual(self.api.post("/api/v1/auth/token/", {"email": "pat@example.com", "password": STRONG}, format="json").status_code, 200)

    def test_codes_are_stored_hashed(self):
        self.api.post("/api/v1/auth/password/forgot/", {"email": "pat@example.com"}, format="json")
        record = OneTimeCode.objects.get()
        self.assertNotIn(last_code(), record.code_hash)


class LoginAndPrivacyTest(AuthTestCase):
    def setUp(self):
        super().setUp()
        self.alice = User.objects.create_user(username="alice", email="alice@example.com", password=STRONG)
        self.bob = User.objects.create_user(username="bob", email="bob@example.com", password=STRONG)

    def test_login_and_refresh(self):
        resp = self.api.post("/api/v1/auth/token/", {"email": "alice@example.com", "password": STRONG, "display_name": "Sam Lee"}, format="json")
        self.assertEqual(resp.status_code, 200)
        refreshed = self.api.post("/api/v1/auth/token/refresh/", {"refresh": resp.data["refresh"]}, format="json")
        self.assertEqual(refreshed.status_code, 200)
        self.assertIn("access", refreshed.data)

    def test_users_cannot_list_or_touch_other_accounts(self):
        self.api.force_authenticate(self.alice)
        self.assertEqual(self.api.get("/api/v1/users/").status_code, 404)
        self.assertEqual(self.api.get(f"/api/v1/users/{self.bob.id}/").status_code, 404)
        self.assertEqual(self.api.delete(f"/api/v1/users/{self.bob.id}/").status_code, 404)
        self.assertTrue(User.objects.filter(id=self.bob.id).exists())

    def test_me_can_update_own_profile_but_not_email(self):
        self.api.force_authenticate(self.alice)
        resp = self.api.patch("/api/v1/users/me/", {"bio": "Hi", "display_name": " Alice  Smith ", "email": "hacked@example.com", "username": "root"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["display_name"], "Alice Smith")
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.bio, "Hi")
        self.assertEqual(self.alice.display_name, "Alice Smith")
        self.assertEqual(self.alice.email, "alice@example.com")
        self.assertEqual(self.alice.username, "alice")

    def test_display_name_cannot_be_blank(self):
        self.api.force_authenticate(self.alice)
        resp = self.api.patch("/api/v1/users/me/", {"display_name": "  "}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_check_email(self):
        resp = self.api.post("/api/v1/users/check_email/", {"email": "ALICE@example.com"}, format="json")
        self.assertEqual(resp.data, {"exists": True})

    def test_login_is_rate_limited(self):
        statuses = [
            self.api.post("/api/v1/auth/token/", {"email": "alice@example.com", "password": "wrong"}, format="json").status_code
            for _ in range(25)
        ]
        self.assertIn(429, statuses)


class SettingsTest(AuthTestCase):
    def setUp(self):
        super().setUp()
        self.user = User.objects.create_user(username="sam", email="sam@example.com", password=STRONG)
        self.api.force_authenticate(self.user)

    def test_preferences_have_defaults_and_merge(self):
        prefs = self.api.get("/api/v1/users/me/").data["preferences"]
        self.assertEqual(prefs["default_level"], "INTERMEDIATE")
        self.assertEqual(prefs["editor_font_size"], 14)
        r = self.api.patch("/api/v1/users/me/", {"preferences": {"editor_font_size": 16}}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        r = self.api.patch("/api/v1/users/me/", {"preferences": {"known_tools": [" Git ", "Git", "SQL"]}}, format="json")
        self.assertEqual(r.data["preferences"]["editor_font_size"], 16)  # kept from before
        self.assertEqual(r.data["preferences"]["known_tools"], ["Git", "SQL"])

    def test_bad_preferences_are_refused(self):
        for bad in ({"theme": "light"}, {"editor_font_size": 99}, {"default_level": "EXPERT"},
                    {"editor_word_wrap": "yes"}, {"known_tools": "Git"}):
            self.assertEqual(self.api.patch("/api/v1/users/me/", {"preferences": bad}, format="json").status_code, 400, bad)

    def test_change_password(self):
        url = "/api/v1/users/change_password/"
        r = self.api.post(url, {"current_password": "wrong", "new_password": "Calm-River-77"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("current_password", r.data)
        self.assertEqual(self.api.post(url, {"current_password": STRONG, "new_password": "123"}, format="json").status_code, 400)
        r = self.api.post(url, {"current_password": STRONG, "new_password": "Calm-River-77"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Calm-River-77"))
