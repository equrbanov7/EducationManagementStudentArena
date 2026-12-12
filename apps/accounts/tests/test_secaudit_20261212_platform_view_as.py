"""Security audit 2026-12-12 (platform) — REGRESSION tests for view-as write gaps (were proof tests; now fixed).

PLAT-01: «view-as must never write journals» (owner 2026-11-27) is enforced by a hand-written URL-name block list
         (``view_as_policy.JOURNAL_MARK_WRITE_URL_NAMES``). The «Fərdi yaradıcılıq işi» tab
         (``registrar:journal_creative_work_save``, added 2026-12-04) is not on it, so a FULL-mode actor writes the
         journal score as the teacher.
PLAT-02: FULL view-as is granted to ``vice_rector`` (no ``*``, no ``final_score.entry``, journal.view only).
         Impersonating an exam-centre head lets the vice-rector write final exam scores.
"""

from __future__ import annotations

from decimal import Decimal

from django.test import TestCase, override_settings
from django.urls import reverse

from apps.accounts.tests import test_exam_score_entry_section as ese
from apps.organizations.models import Membership
from apps.registrar import creative_work
from apps.registrar.models import ComponentScore, FinalGrade
from apps.registrar.tests.test_creative_work_2026_12_04 import _CreativeFixture
from core.rls import bypass_rls


def _add_member(user_model, org, username, role_name):
    user = user_model.objects.create_user(username, f"{username}@qku.edu.az", "pw")
    with bypass_rls():
        Membership.objects.create(
            user=user, organization=org, role=org.roles.get(name=role_name), is_primary=True, is_active=True
        )
    return user


class ViewAsCreativeWorkJournalWriteTest(_CreativeFixture, TestCase):
    """PLAT-01 — FULL view-as writes the creative-work journal score as the teacher."""

    def test_view_as_full_actor_cannot_write_creative_work_score(self):
        from django.contrib.auth import get_user_model

        vice = _add_member(get_user_model(), self.org, "esd_vice", "vice_rector")
        offering = self.offerings["M1"]
        target = self.enrollments["M1"]["esd_s2"]
        save = reverse("registrar:journal_creative_work_save", args=[offering.pk])

        client = self._client(vice)
        # Own account: the vice-rector cannot write this journal (journal.view only) → 404.
        self.assertEqual(client.post(save, {f"crscore__{target.pk}": "9"}).status_code, 404)

        start = client.post(reverse("accounts:view_as_start"), {"user_id": self.teacher.pk, "org": self.org.pk})
        self.assertEqual(start.status_code, 302)
        session = client.session
        self.assertEqual(session["view_as_state"]["mode"], "full")

        # Grid writes are blocked under view-as (control) …
        grid = client.post(reverse("registrar:journal_detail", args=[offering.pk]), {"action": "save_marks"})
        self.assertIn(grid.status_code, (302, 403))

        # … and so is the creative-work tab (fixed: on the block list).
        client.post(save, {f"crscore__{target.pk}": "9"})
        with bypass_rls():
            written = ComponentScore.objects.filter(
                component__offering=offering, component__kind=creative_work.KIND, enrollment=target, score=Decimal("9")
            ).exists()
        self.assertFalse(written)


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=ese._MEDIA)
class ViewAsViceRectorExamScoreEscalationTest(TestCase):
    """PLAT-02 — vice-rector (no final_score.entry) can no longer write final exam scores via FULL view-as."""

    _client = ese.ExamScoreEntrySectionTest._client
    _post = ese.ExamScoreEntrySectionTest._post

    @classmethod
    def setUpTestData(cls):
        ese.ExamScoreEntrySectionTest.setUpTestData.__func__(cls)
        from django.contrib.auth import get_user_model

        cls.vice = _add_member(get_user_model(), cls.org, "eses_vice", "vice_rector")

    def test_vice_rector_cannot_write_exam_score_via_view_as(self):
        client = self._client(self.vice)
        # Own account: no final_score.entry -> 403, nothing written.
        self.assertEqual(self._post(client).status_code, 403)
        with bypass_rls():
            self.assertFalse(FinalGrade.objects.filter(enrollment=self.enrollment, exam_score__isnull=False).exists())

        start = client.post(reverse("accounts:view_as_start"), {"user_id": self.center.pk, "org": self.org.pk})
        self.assertEqual(start.status_code, 302)
        self.assertEqual(client.session["view_as_state"]["mode"], "full")

        self._post(client)
        with bypass_rls():
            self.assertFalse(FinalGrade.objects.filter(enrollment=self.enrollment, exam_score__isnull=False).exists())


class ViewAsDeactivatedRoleStillGrantsFullModeTest(_CreativeFixture, TestCase):
    """PLAT-03 — SEC-04 residual: ``view_as._active_memberships`` ignores ``Role.is_active``.

    After the org deactivates the vice-rector role (``Role.is_active=False``) the user loses every normal permission
    (``get_active_memberships`` filters ``role__is_active``) but — as long as any other active membership gives them
    an org context (e.g. a teacher role) — started FULL view-as and wrote as the target (fixed: role must be active). A view-as session that
    is already running also survives the deactivation (the 60 s recheck uses the same query).
    """

    def test_deactivated_role_does_not_start_full_view_as(self):
        from django.contrib.auth import get_user_model

        from apps.organizations.models import Role

        vice = _add_member(get_user_model(), self.org, "esd_vice2", "vice_rector")
        with bypass_rls():
            # A vice-rector who also teaches (common): second, ordinary active membership.
            Membership.objects.create(
                user=vice, organization=self.org, role=self.org.roles.get(name="teacher"), is_active=True
            )
            Role.objects.filter(organization=self.org, name="vice_rector").update(is_active=False)
        client = self._client(vice)
        client.post(reverse("accounts:view_as_start"), {"user_id": self.teacher.pk, "org": self.org.pk})
        state = client.session.get("view_as_state") or {}
        self.assertNotEqual(state.get("mode"), "full")
