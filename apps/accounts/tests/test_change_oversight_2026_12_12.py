"""«Dəyişikliklərə nəzarət» — qaydalar + kabinet bölməsinin qapısı (təhlükəsizlik auditi 2026-12-12)."""

from __future__ import annotations

import uuid
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.accounts.services import change_oversight_rules as oversight_rules
from apps.audit.models import AuditLog
from apps.organizations.models import Membership, Role
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.constants import AuditAction, RoleScopeType
from core.rls import bypass_rls

User = get_user_model()


def _cells(count, *, old="5", new="9"):
    return [{"student": f"S{i}", "item": "26.11", "old": old, "new": new} for i in range(count)]


class ChangeOversightRulesTest(TestCase):
    prefix = "cov"

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, cls.prefix)
            role = Role.objects.create(
                organization=cls.org,
                name="cov_watch",
                display_name="cov",
                level=60,
                scope_type=RoleScopeType.ORGANIZATION,
                permissions=["oversight.view"],
            )
            cls.watcher = User.objects.create_user("cov_watch", "cov_watch@qku.edu.az", "pw")
            Membership.objects.create(user=cls.watcher, organization=cls.org, role=role, is_active=True)

    def _row(self, resource_type="registrar.grade.mark", changes=None, resource_id=None, **new_values):
        with bypass_rls():
            return AuditLog.objects.create(
                user=self.teacher,
                organization=self.org,
                action=AuditAction.UPDATE,
                resource_type=resource_type,
                resource_id=resource_id or str(self.offering.pk),
                changes=changes,
                new_values={"count": len(changes or []), **new_values},
            )

    def _report(self):
        today = timezone.localdate()
        with bypass_rls():
            return oversight_rules.build_report(self.org, oversight_rules.window_for(today, today))

    def test_bulk_corrections_flagged_first_entries_ignored(self):
        self._row(changes=_cells(45, old="—"))  # first entries: not corrections
        report = self._report()
        self.assertEqual(report["bulk"], [])
        self._row(changes=_cells(45))
        report = self._report()
        self.assertEqual(len(report["bulk"]), 1)
        row = report["bulk"][0]
        self.assertEqual(row["cells"], 45)
        self.assertEqual(row["actor_username"], self.teacher.username)
        self.assertEqual([item["id"] for item in row["journals_list"]], [self.offering.pk])

    def test_many_journals_override_and_view_as(self):
        for _ in range(oversight_rules.THRESHOLDS["journals_per_day"]):
            self._row(changes=_cells(1), resource_id=str(uuid.uuid4()))
        self._row(resource_type=oversight_rules.OVERRIDE_TYPE, changes=_cells(2), reason="bərpa")
        impersonated = _cells(1)
        impersonated[0][oversight_rules.IMPERSONATION_KEY] = {"username": "real.actor"}
        self._row(changes=impersonated)
        report = self._report()
        self.assertEqual(report["many_journals"][0]["journals"], oversight_rules.THRESHOLDS["journals_per_day"] + 1)
        self.assertEqual(report["override"][0]["sample_reason"], "bərpa")
        self.assertEqual(report["view_as"][0]["real_actor"], "real.actor")
        self.assertEqual(report["exam_change"], [])  # ORM path compiles (select_related) even when empty

    def test_window_is_capped(self):
        today = timezone.localdate()
        window = oversight_rules.window_for(today - timedelta(days=400), today)
        self.assertEqual((window.date_to - window.date_from).days, oversight_rules.MAX_WINDOW_DAYS - 1)
        swapped = oversight_rules.window_for(today, today - timedelta(days=3))
        self.assertLess(swapped.date_from, swapped.date_to)

    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def test_teacher_has_no_section(self):
        response = self._client(self.teacher).get(reverse("accounts:profile") + "?section=change-oversight")
        self.assertNotContains(
            response, 'data-profile-section-panel="change-oversight"', status_code=response.status_code
        )

    def test_section_renders_for_watcher(self):
        self._row(changes=_cells(45))
        response = self._client(self.watcher).get(reverse("accounts:profile") + "?section=change-oversight")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'data-profile-section-panel="change-oversight"')
        self.assertContains(response, self.teacher.username)

    def _event(self, reason, *, user=None, old_values=None, new_values=None, resource_repr=""):
        with bypass_rls():
            return AuditLog.objects.create(
                user=user or self.student,
                organization=self.org,
                action=AuditAction.UPDATE,
                resource_type="exams.ExamAttempt",
                resource_id=str(uuid.uuid4()),
                resource_repr=resource_repr,
                reason=reason,
                old_values=old_values,
                new_values=new_values,
            )

    def test_late_flush_and_retake_appeal_rules(self):
        """EXAMS-02 + EXAMSCORE-02 (2026-12-12): gecikmiş oflayn qəbul və 25 % apellyasiyası siyahıda görünür."""
        self._event(
            "exam_attempt_offline_late_open",
            new_values={"late_seconds": 190, "meta": {"offline_reason": "time_up"}},
            resource_repr="Final — Riyaziyyat",
        )
        self._event("exam_attempt_offline_late_refused", new_values={"code": "window_passed"})  # rədd: sayılmır
        self._event(
            "retake_result_appeal",
            user=self.teacher,
            old_values={"result_score": "12"},
            new_values={"result_score": "19", "note": "Komissiya №2", "has_document": False},
        )
        report = self._report()
        self.assertEqual(len(report["late_flush"]), 1)
        late = report["late_flush"][0]
        self.assertEqual(
            (late["late_seconds"], late["attempt_closed"], late["offline_reason"]), (190, False, "time_up")
        )
        self.assertEqual(late["actor_username"], self.student.username)
        appeal = report["retake_appeal"][0]
        self.assertEqual((appeal["old"], appeal["new"], appeal["note"]), ("12", "19", "Komissiya №2"))
        self.assertFalse(appeal["has_document"])
        response = self._client(self.watcher).get(reverse("accounts:profile") + "?section=change-oversight")
        self.assertContains(response, "Final — Riyaziyyat")
        self.assertContains(response, "Komissiya №2")
