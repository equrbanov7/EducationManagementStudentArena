"""«Risk altında olan tələbələr» (sahib 2026-12-08): q/b limitinə yaxın / keçən və aşağı midterm.

* aşkarlama — q/b limitinə yaxın (5/6), limiti keçib (7/6), aşağı midterm, risk yoxdur;
* əhatə — tyutor yalnız öz qrupunu, dekan yalnız öz fakültəsini görür (siyahı da, həftəlik bildiriş də);
* tələbəyə bildiriş fənn + səviyyə üçün BİR dəfə; həftəlik siyahı həftədə bir dəfə (təkrar iş heç nə göndərmir);
* «Sistem tənzimləmələri»ndə söndürüləndə heç nə olmur;
* sorğu sayı tələbə sayından asılı deyil.
"""

from __future__ import annotations

import datetime
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connection
from django.test import Client, TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from apps.notifications.models import InAppNotification
from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit
from apps.registrar import at_risk, at_risk_notify, at_risk_read, services
from apps.registrar.models import (
    AssessmentComponent,
    AtRiskNotice,
    ComponentKind,
    ComponentScore,
    Enrollment,
    Subject,
)
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType
from core.rls import bypass_rls

User = get_user_model()

MONDAY = datetime.date(2026, 12, 7)
LIMITS = at_risk.Thresholds(qb_remaining=1, midterm_percent=40)


def _user(username, first="", last=""):
    return User.objects.create_user(username, f"{username}@qku.edu.az", "pw", first_name=first, last_name=last)


class AtRiskBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        today = timezone.localdate()
        cls.owner = _user("ar_owner")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="AR Univ",
                slug="ar-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.owner,
                status="active",
                is_active=True,
            )
            cls.faculty1 = OrgUnit.objects.create(
                organization=cls.org, name="F1", slug="ar-f1", unit_type=OrgUnitType.FACULTY
            )
            cls.faculty2 = OrgUnit.objects.create(
                organization=cls.org, name="F2", slug="ar-f2", unit_type=OrgUnitType.FACULTY
            )
            cls.group1 = OrgUnit.objects.create(
                organization=cls.org, name="G1", slug="ar-g1", unit_type=OrgUnitType.GROUP, parent=cls.faculty1
            )
            cls.group2 = OrgUnit.objects.create(
                organization=cls.org, name="G2", slug="ar-g2", unit_type=OrgUnitType.GROUP, parent=cls.faculty2
            )
            cls.period = AcademicPeriod.objects.create(
                organization=cls.org,
                name="Cari semestr",
                period_type=AcademicPeriodType.SEMESTER,
                academic_year="2026/2027",
                start_date=today - datetime.timedelta(days=40),
                end_date=today + datetime.timedelta(days=60),
                is_current=True,
            )
            cls.subject = Subject.objects.create(organization=cls.org, code="AR101", name="Statistika")
            cls.offering1 = cls._offering(cls.group1)
            cls.offering2 = cls._offering(cls.group2)
            cls.midterm1 = AssessmentComponent.objects.create(
                organization=cls.org,
                offering=cls.offering1,
                name="Midterm",
                kind=ComponentKind.KOLLOKVIUM,
                max_score=30,
            )
            # 48 saat × 25% (defolt) = 12 saat → limit 6 q/b.
            cls.near = cls._student("ar_near", cls.offering1, absence_hours=10)  # 5/6
            cls.over = cls._student("ar_over", cls.offering1, absence_hours=14)  # 7/6
            cls.low_mid = cls._student("ar_mid", cls.offering1, absence_hours=2, midterm=Decimal("8"))  # 8/30
            cls.fine = cls._student("ar_fine", cls.offering1, absence_hours=0, midterm=Decimal("20"))
            cls.other = cls._student("ar_other", cls.offering2, absence_hours=12)  # G2: 6/6
            cls.dropped = cls._student("ar_drop", cls.offering1, absence_hours=14, status=Enrollment.Status.DROPPED)
            cls.tutor = cls._staff("ar_tutor", "tutor", cls.group1)
            cls.dean = cls._staff("ar_dean", "dean", cls.faculty1)
            cls.dean2 = cls._staff("ar_dean2", "dean", cls.faculty2)

    @classmethod
    def _offering(cls, group):
        offering = services.get_or_create_offering(
            organization=cls.org, subject=cls.subject, period=cls.period, group=group
        )
        offering.lesson_hours = 48
        offering.save(update_fields=["lesson_hours"])
        return offering

    @classmethod
    def _student(cls, username, offering, *, absence_hours, midterm=None, status=Enrollment.Status.ENROLLED):
        user = _user(username, first=username.split("_")[1].title(), last="Tələbə")
        Membership.objects.create(
            user=user, organization=cls.org, role=cls.org.roles.get(name="student"), is_primary=True, is_active=True
        )
        enrollment = Enrollment.objects.create(
            organization=cls.org, student=user, offering=offering, absence_hours=absence_hours, status=status
        )
        if midterm is not None:
            ComponentScore.objects.create(
                organization=cls.org, component=cls.midterm1, enrollment=enrollment, score=midterm
            )
        return enrollment

    @classmethod
    def _staff(cls, username, role, unit):
        user = _user(username)
        Membership.objects.create(
            user=user, organization=cls.org, role=cls.org.roles.get(name=role), scope_unit=unit, is_active=True
        )
        return user

    def setUp(self):
        cache.clear()

    def _rows(self):
        with bypass_rls():
            return at_risk.collect(self.org, limits=LIMITS)

    def _run(self, today=MONDAY):
        with bypass_rls():
            return at_risk_notify.run_for_organization(self.org, today=today)

    def _notes(self, user):
        with bypass_rls():
            return list(InAppNotification.objects.filter(recipient=user).order_by("created_at"))


class DetectionTests(AtRiskBase):
    def test_near_over_low_midterm_and_none(self):
        rows = {row.enrollment_id: row for row in self._rows()}
        near, over, mid = rows[self.near.pk], rows[self.over.pk], rows[self.low_mid.pk]
        self.assertEqual((near.qb_level, near.qb_text(), near.qb_left), ("near", "5/6", Decimal(1)))
        self.assertEqual((over.qb_level, over.qb_text()), ("over", "7/6"))
        self.assertEqual((mid.qb_level, mid.midterm_low, mid.midterm_text()), ("", True, "8/30"))
        self.assertEqual(mid.reasons, [at_risk.REASON_MIDTERM])
        self.assertNotIn(self.fine.pk, rows)  # 0/6 və midterm 20/30 — risk yoxdur
        self.assertNotIn(self.dropped.pk, rows)  # çıxarılmış / fəndən azad yazılış sayılmır
        self.assertEqual(rows[self.other.pk].qb_text(), "6/6")  # limit dolub → «yaxın» (0 qalıb)

    def test_thresholds_are_configurable(self):
        with bypass_rls():
            rows = at_risk.collect(self.org, limits=at_risk.Thresholds(qb_remaining=0, midterm_percent=0))
        ids = {row.enrollment_id for row in rows}
        self.assertNotIn(self.near.pk, ids)  # 1 qalıb, hədd 0
        self.assertNotIn(self.low_mid.pk, ids)  # midterm yoxlaması söndürülüb
        self.assertIn(self.over.pk, ids)

    def test_query_count_does_not_grow_with_students(self):
        def count():
            cache.clear()
            with CaptureQueriesContext(connection) as ctx:
                self._rows()
            return len(ctx.captured_queries)

        before = count()
        with bypass_rls():
            for index in range(8):
                self._student(f"ar_extra{index}", self.offering1, absence_hours=10, midterm=Decimal("5"))
        self.assertEqual(count(), before)


class ScopeTests(AtRiskBase):
    def _visible(self, user):
        with bypass_rls():
            scope = at_risk_read.viewer_scope(user, self.org)
            return {row.enrollment_id for row in at_risk.rows_in_scope(self._rows(), scope)}

    def test_tutor_sees_only_own_group(self):
        self.assertEqual(self._visible(self.tutor), {self.near.pk, self.over.pk, self.low_mid.pk})

    def test_dean_sees_only_own_faculty(self):
        self.assertEqual(self._visible(self.dean2), {self.other.pk})
        self.assertNotIn(self.other.pk, self._visible(self.dean))

    def test_student_has_no_scope(self):
        self.assertEqual(self._visible(self.near.student), set())

    def test_cabinet_list_is_scoped(self):
        client = Client()
        client.force_login(self.tutor)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        response = client.get(reverse("accounts:profile_section_fragment", kwargs={"section": "at-risk-students"}))
        self.assertEqual(response.status_code, 200)
        html = response.json()["html"]
        self.assertIn("ar_near", html)
        self.assertIn("5/6", html)
        self.assertNotIn("ar_other", html)
        filtered = client.get(
            reverse("accounts:profile_section_fragment", kwargs={"section": "at-risk-students"}),
            {"ar_reason": "midterm"},
        ).json()["html"]
        self.assertIn("ar_mid", filtered)
        self.assertNotIn("ar_near", filtered)


class NotificationTests(AtRiskBase):
    def test_student_notification_fires_once_per_subject_and_level(self):
        self._run()
        self._run()
        notes = self._notes(self.near.student)
        self.assertEqual(len(notes), 1)
        self.assertIn("Statistika", notes[0].message)
        self.assertIn("(5/6)", notes[0].message)
        self.assertEqual(len(self._notes(self.low_mid.student)), 1)
        self.assertEqual(self._notes(self.fine.student), [])
        self.assertEqual(self._notes(self.dropped.student), [])
        # Sonra limiti keçir → YENİ səviyyə, bir bildiriş daha (və yalnız bir).
        with bypass_rls():
            Enrollment.objects.filter(pk=self.near.pk).update(absence_hours=14)
        self._run()
        self._run()
        notes = self._notes(self.near.student)
        self.assertEqual(len(notes), 2)
        self.assertIn("(7/6)", notes[1].message)

    def test_weekly_digest_is_idempotent_and_scoped(self):
        first = self._run()
        self.assertEqual(first["digests"], 3)  # tyutor, dekan (F1), dekan (F2)
        second = self._run(MONDAY + datetime.timedelta(days=1))
        self.assertEqual((second["digests"], second["students"]), (0, 0))
        digest = self._notes(self.tutor)
        self.assertEqual(len(digest), 1)
        self.assertIn("Near", digest[0].message)
        self.assertNotIn("Other", digest[0].message)
        self.assertIn("section%3Dat-risk-students", digest[0].link)
        self.assertIn("Other", self._notes(self.dean2)[0].message)
        # Növbəti həftə — yeni siyahı.
        self.assertEqual(self._run(MONDAY + datetime.timedelta(days=7))["digests"], 3)

    def test_digest_waits_for_weekday(self):
        with override_settings(AT_RISK_DIGEST_WEEKDAY="3"):
            self.assertEqual(self._run(MONDAY)["digests"], 0)
            self.assertEqual(self._run(MONDAY + datetime.timedelta(days=2))["digests"], 3)

    def test_settings_off_sends_nothing(self):
        with override_settings(AT_RISK_ALERTS_ENABLED=False):
            result = self._run()
            with bypass_rls():
                total = at_risk_notify.run_all(today=MONDAY)
        self.assertTrue(result.get("disabled"))
        self.assertEqual(total, {"disabled": True})
        with bypass_rls():
            self.assertFalse(InAppNotification.objects.filter(metadata__event__startswith="at_risk").exists())
            self.assertFalse(AtRiskNotice.objects.exists())

    def test_ledger_keys(self):
        self._run()
        with bypass_rls():
            keys = set(AtRiskNotice.objects.filter(recipient=self.near.student).values_list("key", flat=True))
        self.assertEqual(keys, {f"qb:near:{self.near.pk}"})
        self.assertEqual(at_risk_notify.digest_key(MONDAY), "digest:2026-W50")
