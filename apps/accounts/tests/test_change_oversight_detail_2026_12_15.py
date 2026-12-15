"""«Dəyişikliklərə nəzarət» — sətrin ətraflı izahı: qapı, əhatə, əvvəl → sonra (sahib 2026-12-15)."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.accounts.services import change_oversight_detail as detail
from apps.accounts.services import change_oversight_rules as oversight_rules
from apps.audit.models import AuditLog
from apps.organizations.models import Membership, Organization, Role
from apps.registrar.oversight_cells import fair_caps
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.constants import AuditAction, OrganizationType, RoleScopeType
from core.rls import bypass_rls

User = get_user_model()
URL = reverse("accounts:change_oversight_detail")


def _cells(count, *, old="iə 5", new="iə 9", student="S"):
    return [{"student": f"{student}{i}", "item": "2026-11-26 · Seminar", "old": old, "new": new} for i in range(count)]


class ChangeOversightDetailTest(TestCase):
    prefix = "covd"

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, cls.prefix)
            role = Role.objects.create(
                organization=cls.org,
                name="covd_watch",
                display_name="covd",
                level=60,
                scope_type=RoleScopeType.ORGANIZATION,
                permissions=["oversight.view"],
            )
            cls.watcher = User.objects.create_user("covd_watch", "covd_watch@qku.edu.az", "pw")
            Membership.objects.create(user=cls.watcher, organization=cls.org, role=role, is_active=True)
            cls.other_org = Organization.objects.create(
                name="covd other",
                slug="covd-other",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.owner,
                status="active",
                is_active=True,
            )

    def _row(self, resource_type="registrar.grade.mark", changes=None, *, org=None, user=None, at=None, **values):
        moment = at or timezone.now()
        with bypass_rls(), patch("django.utils.timezone.now", return_value=moment):
            return AuditLog.objects.create(
                user=user or self.teacher,
                organization=org or self.org,
                action=AuditAction.UPDATE,
                resource_type=resource_type,
                resource_id=str(self.offering.pk),
                changes=changes,
                new_values={"count": len(changes or []), **values},
            )

    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _get(self, viewer, **params):
        return self._client(viewer).get(URL, params)

    def _day(self, row):
        return timezone.localtime(row.created_at).date().isoformat()

    # ---- qapı -----------------------------------------------------------------------------------------------

    def test_gate_forbids_teacher_and_anonymous(self):
        row = self._row(changes=_cells(3))
        params = {"rule": "many_journals", "user": self.teacher.pk, "day": self._day(row)}
        self.assertEqual(self._get(self.teacher, **params).status_code, 403)
        self.assertEqual(self._get(self.student, **params).status_code, 403)
        anonymous = Client().get(URL, params)
        self.assertEqual(anonymous.status_code, 302)
        self.assertEqual(self._get(self.watcher, **params).status_code, 200)

    def test_bad_params_rejected(self):
        today = timezone.localdate()
        for params in (
            {"rule": "exam_change", "user": self.teacher.pk, "day": today.isoformat()},
            {"rule": "override", "user": "x", "day": today.isoformat()},
            {"rule": "override", "user": self.teacher.pk, "day": "nope"},
            {"rule": "override", "user": self.teacher.pk, "day": (today + timedelta(days=2)).isoformat()},
            {"rule": "bulk", "user": self.teacher.pk, "hour": today.isoformat()},
        ):
            self.assertEqual(self._get(self.watcher, **params).status_code, 400, params)

    # ---- məzmun ---------------------------------------------------------------------------------------------

    def test_bulk_payload_has_before_after_and_skips_first_entries(self):
        enrollment_label = f"enrollment:{self.enrollment.pk}"
        changes = _cells(2) + [
            {"student": enrollment_label, "item": "2026-11-26 · Seminar", "old": "qb", "new": "iə 7"}
        ]
        changes += _cells(3, old="—", student="N")  # ilk daxiletmə — düzəliş deyil
        changes += _cells(1, old="iə 5", new="iə 5", student="Same")  # dəyişməyib
        row = self._row(changes=changes)
        hour = timezone.localtime(row.created_at).strftime("%Y-%m-%dT%H")
        response = self._get(self.watcher, rule="bulk", user=self.teacher.pk, hour=hour)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["ok"])
        self.assertEqual((data["total"], data["shown"], data["truncated"]), (3, 3, False))
        self.assertEqual(data["actor"]["username"], self.teacher.username)
        journal = data["journals"][0]
        self.assertEqual(journal["id"], str(self.offering.pk))
        self.assertIn(self.subject.code, journal["label"])
        self.assertEqual(journal["url"], reverse("registrar:journal_detail", args=[self.offering.pk]))
        first = journal["cells"][0]
        self.assertEqual((first["student"], first["old"], first["new"]), ("S0", "i/e 5", "i/e 9"))
        self.assertEqual(first["date"], "2026-11-26")
        resolved = journal["cells"][2]
        self.assertEqual(resolved["student"], self.student.get_full_name() or self.student.username)
        self.assertEqual((resolved["old"], resolved["new"]), ("q/b", "i/e 7"))

    def test_scope_other_org_and_other_user_excluded(self):
        row = self._row(changes=_cells(2))
        self._row(changes=_cells(5), org=self.other_org)
        self._row(changes=_cells(7), user=self.watcher)
        data = self._get(self.watcher, rule="many_journals", user=self.teacher.pk, day=self._day(row)).json()
        self.assertEqual(data["total"], 2)

    def test_override_refused_and_view_as(self):
        row = self._row(oversight_rules.OVERRIDE_TYPE, _cells(2, old="7", new="10"), reason="Əmr №12")
        self._row(oversight_rules.REFUSED_TYPE, _cells(1, old="5", new="—"))
        stamped = _cells(1) + [{oversight_rules.IMPERSONATION_KEY: {"username": "real.actor"}}]
        self._row(changes=stamped)
        day = self._day(row)
        override = self._get(self.watcher, rule="override", user=self.teacher.pk, day=day).json()
        self.assertEqual(override["total"], 2)
        self.assertEqual(override["journals"][0]["cells"][0]["reason"], "Əmr №12")
        self.assertEqual(
            (override["journals"][0]["cells"][0]["old"], override["journals"][0]["cells"][0]["new"]), ("7", "10")
        )
        refused = self._get(self.watcher, rule="refused", user=self.teacher.pk, day=day).json()
        self.assertEqual(refused["total"], 1)
        self.assertTrue(refused["journals"][0]["cells"][0]["kind_label"])
        view_as = self._get(self.watcher, rule="view_as", user=self.teacher.pk, day=day).json()
        self.assertEqual((view_as["total"], view_as["real_actors"]), (1, ["real.actor"]))

    def test_after_hours_only_night_rows(self):
        tz = timezone.get_current_timezone()
        monday = timezone.localdate() - timedelta(days=timezone.localdate().weekday() + 7)
        night = timezone.make_aware(datetime.combine(monday, datetime.min.time()).replace(hour=23), tz)
        noon = night.replace(hour=12)
        self._row(changes=_cells(2), at=night)
        self._row(changes=_cells(4), at=noon)
        data = self._get(self.watcher, rule="after_hours", user=self.teacher.pk, day=monday.isoformat()).json()
        self.assertEqual(data["total"], 2)
        self.assertTrue(detail.is_after_hours(night))
        self.assertFalse(detail.is_after_hours(noon))

    def test_cap_is_shared_fairly_between_journals(self):
        row = self._row(changes=_cells(240))
        with bypass_rls():
            other = AuditLog.objects.create(
                user=self.teacher,
                organization=self.org,
                action=AuditAction.UPDATE,
                resource_type="registrar.grade.mark",
                resource_id=str(uuid.uuid4()),
                changes=_cells(10),
                new_values={"count": 10},
            )
        self.assertTrue(other.pk)
        data = self._get(self.watcher, rule="many_journals", user=self.teacher.pk, day=self._day(row)).json()
        self.assertEqual((data["total"], data["shown"], data["truncated"]), (250, detail.CELL_LIMIT, True))
        shown = sorted(journal["shown"] for journal in data["journals"])
        self.assertEqual(shown, [10, detail.CELL_LIMIT - 10])
        unknown = [journal for journal in data["journals"] if journal["url"] == ""]
        self.assertEqual(len(unknown), 1)  # mövcud olmayan jurnal: keçidsiz, amma xanaları görünür

    def test_fair_caps(self):
        self.assertEqual(fair_caps({"a": 500, "b": 3, "c": 50}, 200), {"a": 147, "b": 3, "c": 50})
        self.assertEqual(fair_caps({"a": 5}, 200), {"a": 5})
        self.assertEqual(sum(fair_caps({"a": 300, "b": 300, "c": 300}, 200).values()), 200)

    # ---- bölmə --------------------------------------------------------------------------------------------

    def test_section_rows_carry_detail_query_and_dialog_shell(self):
        self._row(changes=_cells(45))
        response = self._client(self.watcher).get(reverse("accounts:profile") + "?section=change-oversight")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'data-cov-detail="rule=bulk&amp;user=')
        self.assertContains(response, f'data-cov-detail-url="{URL}"')
        self.assertContains(response, 'id="cov-detail"')
        self.assertContains(response, 'id="cov-detail-i18n"')
        self.assertContains(response, "accounts/js/profile/sections/change_oversight.js")
