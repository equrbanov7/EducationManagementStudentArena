"""Sahib 2026-12-22: kənardan iki addımlı təsdiq — bal dəyişə bilən rollar (dekanlıq, imtahan mərkəzi, kafedra müdiri…).

Qaydalar: siyahıdakı rol kənardan ilk dəfə → qoşulma (e-poçt kodu → QR → təsdiq), sonra hər kənar girişdə kod;
universitet daxilində heç nə dəyişmir; müəllim və tələbə üçün heç nə dəyişmir; rol siyahısı «Sistem
tənzimləmələri»ndədir (söndürülən rol tələb olunmur); siyahıda olmayan, amma bal açarı daşıyan rol da tutulur
(``*`` sayılmır); RİM kartında vəziyyət + sıfırlama.
"""

from __future__ import annotations

import re

from django.core import mail
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts import outside_totp, outside_totp_roles
from apps.accounts import totp as totp_math
from apps.accounts.models import RuntimeSetting
from apps.accounts.totp_models import TOTPDevice
from apps.audit.models import AuditLog
from core import rate_limit as rate_limit_module
from core import runtime_settings as rs
from core import runtime_settings_login_guard as guard
from core.rls import bypass_rls

from .test_outside_totp_2026_12_19 import BASE, EXT, INT
from .test_rim_center import RIM_OPERATIONAL, RimCenterTestBase, add_member, make_role, make_user
from .test_view_as import PASSWORD, User, ViewAsTestBase, _add_member, _make_role


class DerivedRoleListTest(ViewAsTestBase):
    def test_default_list_is_score_roles_without_teachers(self):
        names = outside_totp_roles.required_role_names()
        for role in ("ikt_rehber", "dean", "vice_dean", "dean_office_assistant", "exam_center_head"):
            self.assertIn(role, names)
        for role in ("exam_center_staff", "chair_head", "teaching_office_head", "teaching_office_staff", "rim_staff"):
            self.assertIn(role, names)
        for role in ("teacher", "student", "instructor", "lab_assistant", "rector", "board_chair"):
            self.assertNotIn(role, names)

    def test_score_permission_role_is_caught_but_wildcard_and_teacher_are_not(self):
        officer = User.objects.create_user("score_officer", "so@example.com", PASSWORD)
        _add_member(officer, self.org, _make_role(self.org, "grade_officer", 70, permissions=["journal.correct"]))
        boss = User.objects.create_user("wild_boss", "wb@example.com", PASSWORD)
        _add_member(boss, self.org, _make_role(self.org, "rector", 95, permissions=["*"]))
        lecturer = User.objects.create_user("lecturer_x", "lx@example.com", PASSWORD)
        _add_member(lecturer, self.org, _make_role(self.org, "instructor", 50, permissions=["final_score.entry"]))
        self.assertTrue(outside_totp.totp_required_for(officer))
        self.assertFalse(outside_totp.totp_required_for(boss), "rektor (*) e-poçt kodu qapısında qalır")
        self.assertFalse(outside_totp.totp_required_for(lecturer), "müəllim rolları heç vaxt")
        self.assertFalse(outside_totp.totp_required_for(self.teacher))
        self.assertFalse(outside_totp.totp_required_for(self.student))


@override_settings(**BASE, NETWORK_ZONE_ENFORCED=True)
class ScoreRoleOutsideTOTPTest(ViewAsTestBase):
    def setUp(self):
        super().setUp()
        rate_limit_module._RATE_LIMIT_FALLBACK_CACHE.clear()
        rs.invalidate()
        self.dean = User.objects.create_user("dean_x", "dean.x@example.com", PASSWORD)
        _add_member(self.dean, self.org, _make_role(self.org, "dean", 75, permissions=["grade.view"]))
        self.examiner = User.objects.create_user("exam_staff_x", "exam.x@example.com", PASSWORD)
        _add_member(
            self.examiner, self.org, _make_role(self.org, "exam_center_staff", 85, permissions=["final_score.entry"])
        )
        self.profile = reverse("accounts:profile")
        self.verify_url = reverse("accounts:totp_verify")
        self.enroll_url = reverse("accounts:totp_enroll")

    def tearDown(self):
        rs.invalidate()
        super().tearDown()

    def _get(self, path, ip=EXT, **extra):
        return self.client.get(path, REMOTE_ADDR=ip, **extra)

    def _post(self, path, data, ip=EXT):
        return self.client.post(path, data, REMOTE_ADDR=ip)

    def _enroll(self, user):
        secret = totp_math.generate_secret()
        TOTPDevice.objects.update_or_create(
            user=user,
            defaults={"secret_encrypted": totp_math.encrypt_secret(secret), "confirmed_at": timezone.now()},
        )
        return secret

    def _mail_code(self):
        match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
        self.assertIsNotNone(match)
        return match.group(1)

    def test_inside_nothing_changes(self):
        for user in (self.dean, self.examiner):
            self._login(user)
            self.assertEqual(self._get(self.profile, ip=INT).status_code, 200, user.username)
        self.assertEqual(len(mail.outbox), 0)

    def test_teacher_and_student_outside_unaffected(self):
        for user in (self.teacher, self.student):
            self._login(user)
            self.assertEqual(self._get(self.profile).status_code, 200, user.username)

    def test_new_role_outside_requires_enrollment_with_email_code_then_qr(self):
        self._login(self.dean)
        response = self._get(self.profile, HTTP_SEC_FETCH_DEST="document")
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response["Location"].startswith(self.enroll_url), response["Location"])
        xhr = self.client.get(self.profile, REMOTE_ADDR=EXT, HTTP_ACCEPT="application/json")
        self.assertEqual(xhr.status_code, 403)
        self.assertEqual(xhr.json()["detail"], "totp_required")
        page = self._get(self.enroll_url)
        self.assertEqual(page.context["step"], "email")
        self.assertContains(page, "Bal dəyişikliklərini qorumaq üçün")
        self.assertEqual(len(mail.outbox), 1)
        self._post(self.enroll_url, {"action": "verify_email", "code": self._mail_code()})
        qr = self._get(self.enroll_url)
        self.assertEqual(qr.context["step"], "qr")
        secret = TOTPDevice.objects.get(user=self.dean).pending_secret()
        done = self._post(self.enroll_url, {"action": "confirm", "code": totp_math.code_at(secret)})
        self.assertEqual(done.status_code, 302)
        self.assertTrue(TOTPDevice.objects.get(user=self.dean).is_confirmed)
        self.assertEqual(self._get(self.profile).status_code, 200)

    def test_enrolled_role_outside_is_asked_for_code(self):
        secret = self._enroll(self.examiner)
        self._login(self.examiner)
        response = self._get(self.profile, HTTP_SEC_FETCH_DEST="document")
        self.assertTrue(response["Location"].startswith(self.verify_url), response["Location"])
        self.assertEqual(len(mail.outbox), 0, "TOTP hesabına e-poçt kodu getmir")
        ok = self._post(self.verify_url, {"code": totp_math.code_at(secret)})
        self.assertEqual(ok.status_code, 302)
        self.assertEqual(self._get(self.profile).status_code, 200)

    @override_settings(RUNTIME_SETTINGS_ENABLED=True)
    def test_setting_change_takes_effect(self):
        self.assertTrue(outside_totp.totp_required_for(self.dean))
        with bypass_rls():
            RuntimeSetting.objects.update_or_create(key=guard.ROLE_PREFIX + "dean", defaults={"value": False})
        rs.invalidate()
        self.assertNotIn("dean", outside_totp_roles.required_role_names())
        self.assertFalse(outside_totp.totp_required_for(self.dean))
        self.assertTrue(outside_totp.totp_required_for(self.examiner), "digər rollar dəyişmir")
        self._login(self.dean)
        self.assertEqual(self._get(self.profile).status_code, 200)
        # Söndürülmüş rol «digər rollar» qaydası ilə geri qayıtmır (bal açarı olsa belə).
        _make_role(self.org, "dean", 75, permissions=["journal.correct"])
        self.assertFalse(outside_totp.totp_required_for(self.dean))

    @override_settings(RUNTIME_SETTINGS_ENABLED=True)
    def test_other_score_permission_roles_switch(self):
        officer = User.objects.create_user("score_officer2", "so2@example.com", PASSWORD)
        _add_member(officer, self.org, _make_role(self.org, "grade_officer", 70, permissions=["final_score.entry"]))
        self.assertTrue(outside_totp.totp_required_for(officer))
        with bypass_rls():
            RuntimeSetting.objects.update_or_create(key=guard.KEY_SCORE_PERMISSION_ROLES, defaults={"value": False})
        rs.invalidate()
        self.assertFalse(outside_totp.totp_required_for(officer))

    def test_view_as_by_verified_rim_head_is_not_reasked(self):
        rim = User.objects.create_user("rim_head2", "rim2@example.com", PASSWORD)
        _add_member(rim, self.org, _make_role(self.org, "ikt_rehber", 90, permissions=["*"]))
        secret = self._enroll(rim)
        self._login(rim)
        self._post(self.verify_url, {"code": totp_math.code_at(secret)})
        self.assertEqual(self._get(self.profile).status_code, 200)
        self.client.post(reverse("accounts:view_as_start"), {"user_id": self.dean.pk}, REMOTE_ADDR=EXT)
        self.assertEqual(self._get(self.profile).status_code, 200, "view-as hədəfinin qapısı soruşulmur")

    def test_websocket_teacher_fact_skips_and_dean_needs_db(self):
        session = self.client.session
        self.assertFalse(outside_totp.ws_requirement(session, self.teacher, kind_fact="teacher"))
        self.assertIsNone(outside_totp.ws_requirement(session, self.dean, kind_fact="staff"))


@override_settings(RATELIMIT_ENABLE=False)
class RimTwoStepCardTest(RimCenterTestBase):
    def setUp(self):
        super().setUp()
        self.dean = make_user("dean_card", first="Dekan", last="Kart", organization=self.org)
        add_member(self.dean, self.org, make_role(self.org, "dean", 60))

    def _detail(self, user):
        response = self.client.get(reverse("accounts:rim_user_detail", args=[user.pk]))
        self.assertEqual(response.status_code, 200)
        return response.json()["user"]

    def test_card_status_and_reset(self):
        self.login_operator()
        card = self._detail(self.dean)["two_step"]
        self.assertEqual(card["required"], True)
        self.assertEqual(card["enrolled"], False)
        self.assertFalse(card["can_reset"])
        self.assertIsNone(self._detail(self.teacher)["two_step"], "müəllim üçün kart yoxdur")

        TOTPDevice.objects.create(
            user=self.dean, secret_encrypted=totp_math.encrypt_secret("A" * 32), confirmed_at=timezone.now()
        )
        detail = self._detail(self.dean)
        self.assertTrue(detail["two_step"]["enrolled"])
        self.assertTrue(detail["actions"]["reset_two_step"])

        no_reason = self.act("reset_two_step", self.dean)
        self.assertEqual(no_reason.status_code, 400)
        response = self.act("reset_two_step", self.dean, reason="Telefon itib")
        self.assertEqual(response.status_code, 200, response.content)
        payload = response.json()
        self.assertTrue(payload["ok"])
        self.assertFalse(TOTPDevice.objects.filter(user=self.dean).exists())
        self.assertFalse(payload["user"]["two_step"]["enrolled"])
        self.assertTrue(
            AuditLog.objects.filter(resource_type="accounts.outside_totp", resource_id=str(self.dean.pk)).exists()
        )
        again = self.act("reset_two_step", self.dean, reason="Telefon itib")
        self.assertEqual(again.status_code, 400)

    def test_operator_without_credentials_key_cannot_reset(self):
        limited_role = make_role(
            self.org, "rim_viewer", 88, [key for key in RIM_OPERATIONAL if key != "user.credentials"]
        )
        viewer = make_user("rim_viewer_user", organization=self.org)
        add_member(viewer, self.org, limited_role)
        TOTPDevice.objects.create(
            user=self.dean, secret_encrypted=totp_math.encrypt_secret("A" * 32), confirmed_at=timezone.now()
        )
        self.client.force_login(viewer)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()
        self.assertFalse(self._detail(self.dean)["actions"]["reset_two_step"])
        self.assertEqual(self.act("reset_two_step", self.dean, reason="Telefon itib").status_code, 403)
        self.assertTrue(TOTPDevice.objects.filter(user=self.dean).exists())
