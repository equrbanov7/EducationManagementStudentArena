"""«Yekun qiymət» tabı — sahib 2026-12-05.

* «Qayıb %» sütunu yoxdur; «Buraxılan» = üzrsüz q/b SAYI (saat yox).
* Aktivlik sütununun adı fənnə görədir: Seminar / Laboratoriya / ikisi (``final_breakdown_explain.activity_label``).
* Minimum iki qiymət qaydası (sahib 2026-12-02) bu tabın aktivlik sütununda VƏ «İmtahana qədər bal»da işləyir:
  1 seminar qiyməti 10 → (10 + 0) ÷ 2 = 5.
* Sətrə klik «niyə bu bal?» dialoqunu açır: hissələr, tarixli qeydlər, düsturlar.
"""

import datetime
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import Client, SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit
from apps.registrar import final_breakdown_explain, gradebook, journal_extras, services
from apps.registrar.models import ComponentScore, Enrollment, LessonKind, Subject
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType
from core.rls import bypass_rls

User = get_user_model()


class ActivityLabelTest(SimpleTestCase):
    def test_label_follows_subject_kinds(self):
        label = final_breakdown_explain.activity_label
        self.assertEqual(label({"activity_bits": 1}), "seminar")
        self.assertEqual(label({"activity_bits": 0}), "seminar")
        self.assertEqual(label({"activity_bits": 2}), "lab")
        self.assertEqual(label({"activity_bits": 3}), "both")
        self.assertEqual(label({"activity_bits": 1, "activity_split": True}), "both")


class FinalExplainSeminarTest(TestCase):
    """Yalnız seminarlı fənn: s0 — 1 seminar qiyməti (10), s1 — iki qiymət (8, 6), s2 — 2 seminar q/b."""

    @classmethod
    def setUpTestData(cls):
        today = timezone.localdate()
        cls.owner = User.objects.create_user("jfx_owner", "jfx_owner@qku.edu.az", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="JFX Univ",
                slug="jfx-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.owner,
                status="active",
                is_active=True,
            )
            group = OrgUnit.objects.create(organization=cls.org, name="J1", slug="jfx-g1", unit_type=OrgUnitType.GROUP)
            period = AcademicPeriod.objects.create(
                organization=cls.org,
                name="Cari semestr",
                period_type=AcademicPeriodType.SEMESTER,
                academic_year="2026/2027",
                start_date=today - datetime.timedelta(days=40),
                end_date=today + datetime.timedelta(days=60),
                is_current=True,
            )
            subject = Subject.objects.create(organization=cls.org, code="JFX101", name="Sosiologiya")
            cls.teacher = User.objects.create_user("jfx_teacher", "jfx_teacher@qku.edu.az", "pw")
            Membership.objects.create(
                user=cls.teacher,
                organization=cls.org,
                role=cls.org.roles.get(name="teacher"),
                is_primary=True,
                is_active=True,
            )
            students = [User.objects.create_user(f"jfx_s{i}", f"jfx_s{i}@qku.edu.az", "pw") for i in range(3)]
            for student in students:
                Membership.objects.create(
                    user=student,
                    organization=cls.org,
                    role=cls.org.roles.get(name="student"),
                    is_primary=True,
                    is_active=True,
                )
            cls.offering = services.get_or_create_offering(
                organization=cls.org, subject=subject, period=period, group=group
            )
            cls.offering.instructor = cls.teacher
            cls.offering.lesson_hours = 20
            cls.offering.save(update_fields=["instructor", "lesson_hours"])
            cls.enrollments = [
                Enrollment.objects.create(organization=cls.org, student=student, offering=cls.offering)
                for student in students
            ]
            s0, s1, s2 = cls.enrollments
            plan = [
                (21, LessonKind.SEMINAR, {s0: ("present", 10), s1: ("present", 8), s2: ("absent", None)}),
                (14, LessonKind.SEMINAR, {s0: ("present", None), s1: ("present", 6), s2: ("absent", None)}),
                (7, LessonKind.LECTURE, {s0: ("present", None), s1: ("present", None), s2: ("present", None)}),
            ]
            for days, kind, cells in plan:
                lesson = gradebook.create_lesson(
                    allow_past=True, offering=cls.offering, date=today - datetime.timedelta(days=days), kind=kind
                )
                gradebook.save_marks(
                    enforce_day=False,
                    offering=cls.offering,
                    entries=[
                        {"lesson_id": lesson.id, "enrollment_id": e.id, "status": status, "score": score}
                        for e, (status, score) in cells.items()
                    ],
                    by_user=cls.teacher,
                )
            cls.midterm = journal_extras.ensure_kollokviums(cls.offering)[0]
            cls.midterm.held_on = today - datetime.timedelta(days=3)
            cls.midterm.save(update_fields=["held_on"])
            for enrollment, score in zip(cls.enrollments, (20, 25, 10)):
                ComponentScore.objects.create(
                    organization=cls.org, component=cls.midterm, enrollment=enrollment, score=Decimal(score)
                )

    def _breakdown(self):
        with bypass_rls():
            return journal_extras.get_final_breakdown(self.offering)

    def _row(self, breakdown, index):
        return next(row for row in breakdown["rows"] if row["enrollment"].id == self.enrollments[index].id)

    def test_min_two_rule_in_activity_and_entry(self):
        breakdown = self._breakdown()
        self.assertTrue(breakdown["standard"])
        self.assertEqual(breakdown["activity_label"], "seminar")
        self.assertFalse(breakdown["activity_split"])
        one = self._row(breakdown, 0)
        # 1 seminar qiyməti 10 → (10 + 0) ÷ 2 = 5 (minimum iki qiymət qaydası).
        self.assertEqual(one["parts"].activity, Decimal("5.00"))
        self.assertEqual(one["entry"], Decimal(35))  # 10 + 20 + 5
        activity = one["explain"]["activity"]
        self.assertEqual(activity["terms"], [Decimal(10), Decimal(0)])
        self.assertEqual((activity["count"], activity["missing"], activity["divisor"]), (1, 1, 2))
        two = self._row(breakdown, 1)
        self.assertEqual(two["parts"].activity, Decimal("7.00"))  # (8 + 6) ÷ 2
        self.assertEqual(two["explain"]["activity"]["missing"], 0)
        self.assertEqual(two["entry"], Decimal(42))  # 10 + 25 + 7

    @override_settings(ACADEMIC_ACTIVITY_MIN_TWO=False)
    def test_rule_switched_off_uses_plain_mean(self):
        one = self._row(self._breakdown(), 0)
        self.assertEqual(one["parts"].activity, Decimal("10.00"))
        self.assertEqual(one["explain"]["activity"]["missing"], 0)

    def test_qb_count_and_dated_items(self):
        absent = self._row(self._breakdown(), 2)
        self.assertEqual(absent["absence_hours"], 4)
        self.assertEqual(absent["qb_count"], 2)
        explain = absent["explain"]
        self.assertEqual(explain["absent_items"], 2)
        self.assertEqual([item["status_short"] for item in explain["items"]], ["q/b", "q/b", "i/e"])
        self.assertEqual(explain["attendance"]["value"], Decimal("8.00"))  # 10 × (20 − 4) ÷ 20
        self.assertEqual(absent["entry"], Decimal(18))  # 8 + 10 + 0
        midterm = explain["midterm"][0]
        self.assertEqual((midterm["score"], midterm["date"]), (Decimal(10), self.midterm.held_on))
        self.assertNotIn("marks", absent)

    def test_tab_renders_label_and_explain_dialog(self):
        client = Client()
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        resp = client.get(reverse("registrar:journal_detail", args=[self.offering.id]), {"jt": "yekun"})
        self.assertEqual(resp.status_code, 200)
        html = resp.content.decode()
        table = html.split("jd2-fbtable", 1)[1].split("</thead>", 1)[0]
        self.assertIn("Seminar", table)
        self.assertNotIn("Aktivlik", table)
        self.assertNotIn("QAYIB %", html)
        enrollment_id = self.enrollments[0].id
        self.assertIn(f'data-jfx-row="jfx-{enrollment_id}"', html)
        self.assertIn(f'id="jfx-{enrollment_id}"', html)
        self.assertIn("journal_final_explain.js", html)
        self.assertIn("journal_final_explain.css", html)
        self.assertIn("Minimum iki qiymət qaydası", html)
        dialog = html.split(f'id="jfx-{enrollment_id}"', 1)[1]
        self.assertIn("÷ 2 =", dialog)

    def test_other_tabs_do_not_load_the_explain_assets(self):
        client = Client()
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        resp = client.get(reverse("registrar:journal_detail", args=[self.offering.id]))
        self.assertEqual(resp.status_code, 200)
        self.assertNotContains(resp, "journal_final_explain.js")
