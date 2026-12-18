"""«İmtahan statistikaları» — nəticə analitikası ucu, forma filtri və defolt dövr (sahib 2026-12-18).

Sahib: «Midterm + Yazılı seçəndə 0 cəhd / Nəticə tapılmadı» — yazılı / praktiki nəticələr kağız (registrar) ballarıdır.
Yeni uc (``exam_center_stats_results``) tipə görə Midterm / yekun analitikasını verir; filtr ucu cari tədris ilini və
semestri qaytarır; «Praktiki» onlayn tərəfdə ``coding`` tipli imtahandır.
"""

import datetime
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.exams.models import Exam, ExamAttempt
from apps.exams.tests.test_exam_center_policy import PASSWORD, _assign_user_to_org
from apps.organizations.models import AcademicPeriod, Organization
from core.constants import OrganizationType

User = get_user_model()


class ExamCenterStatsResultsEndpointTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("ecsr_owner", "ecsr_owner@test.az", PASSWORD)
        cls.org = Organization.objects.create(
            name="ECSR University",
            org_type=OrganizationType.UNIVERSITY,
            owner=cls.owner,
            status="active",
            is_active=True,
        )
        cls.center = User.objects.create_user("ecsr_center", "ecsr_center@test.az", PASSWORD)
        _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
        cls.student = User.objects.create_user("ecsr_student", "ecsr_student@test.az", PASSWORD)
        _assign_user_to_org(cls.student, cls.org, ProfileRole.STUDENT, "student")
        today = timezone.localdate()
        start = today.year if today.month >= 9 else today.year - 1
        cls.year_start = start
        cls.period = AcademicPeriod.objects.create(
            organization=cls.org,
            name="Payız",
            period_type="semester",
            academic_year=f"{start}/{start + 1}",
            start_date=datetime.date(start, 9, 15),
            end_date=datetime.date(start + 1, 1, 31),
        )
        AcademicPeriod.objects.create(
            organization=cls.org,
            name="Yaz",
            period_type="semester",
            academic_year=f"{start}/{start + 1}",
            start_date=datetime.date(start + 1, 2, 1),
            end_date=datetime.date(start + 1, 6, 30),
        )
        now = timezone.now()
        for title, exam_type in (("ECSR Test", "test"), ("ECSR Praktiki kod", "coding")):
            exam = Exam.objects.create(
                title=title, author=cls.owner, organization=cls.org, exam_type=exam_type, exam_type_extended="midterm"
            )
            ExamAttempt.objects.create(
                user=cls.student, exam=exam, attempt_number=1, status="submitted", started_at=now, finished_at=now
            )

    def setUp(self):
        self.client.force_login(self.center)

    def test_filters_return_current_period_and_three_forms(self):
        payload = self.client.get(reverse("exams:exam_center_stats_filters")).json()
        self.assertEqual([item["value"] for item in payload["formats"]], ["test", "written", "practical"])
        today = timezone.localdate()
        if self.period.start_date <= today <= self.period.end_date:
            self.assertEqual(payload["current"], {"year": str(self.year_start), "semester": "fall"})
        else:  # Yaz semestri və ya tətil — yaxın / tarixə düşən dövr
            self.assertEqual(payload["current"]["year"], str(self.year_start))
            self.assertIn(payload["current"]["semester"], ("fall", "spring"))

    def test_year_options_include_period_years_without_online_attempts(self):
        """Köhnə dövrlərdə (K1–K3, 0–10) onlayn cəhd yoxdur — il seçimi tədris dövrlərindən də gəlir."""
        AcademicPeriod.objects.create(
            organization=self.org,
            name="Payız",
            period_type="semester",
            academic_year="2021/2022",
            start_date=datetime.date(2021, 9, 15),
            end_date=datetime.date(2022, 1, 31),
        )
        payload = self.client.get(reverse("exams:exam_center_stats_filters")).json()
        values = [item["value"] for item in payload["academic_years"]]
        self.assertIn("2021", values)
        self.assertIn(str(self.year_start), values)
        self.assertEqual(values, sorted(values, reverse=True))

    def test_practical_format_matches_online_coding_exam(self):
        rows = self.client.get(reverse("exams:exam_center_stats_data"), {"format": "practical"}).json()["results"]
        self.assertEqual([row["exam"] for row in rows], ["ECSR Praktiki kod"])
        legacy = self.client.get(reverse("exams:exam_center_stats_data"), {"format": "coding"}).json()["results"]
        self.assertEqual([row["exam"] for row in legacy], ["ECSR Praktiki kod"])

    def test_results_idle_without_midterm_or_final_type(self):
        payload = self.client.get(reverse("exams:exam_center_stats_results")).json()
        self.assertEqual(payload["mode"], "idle")
        self.assertIsNone(payload["midterm"])
        self.assertIsNone(payload["final"])

    def test_results_midterm_mode_uses_registrar_analytics(self):
        with mock.patch(
            "apps.registrar.public.result_analytics.midterm_analytics", return_value={"scale": 30}
        ) as analytics:
            payload = self.client.get(
                reverse("exams:exam_center_stats_results"),
                {"type": "midterm", "format": "written", "year": str(self.year_start), "semester": "fall"},
            ).json()
        self.assertEqual(payload["mode"], "midterm")
        self.assertEqual(payload["midterm"], {"scale": 30})
        self.assertEqual(payload["periods"], [f"{self.period.academic_year} — Payız"])
        params = analytics.call_args.args[1]
        self.assertEqual(params.get("format"), "written")

    def test_results_final_mode_passes_state_through(self):
        result = {"final": {"summary": {"count": 0}}, "state": "building", "periods": ["X"]}
        with mock.patch("apps.exams.services.stats_final_analytics.final_analytics", return_value=result):
            payload = self.client.get(reverse("exams:exam_center_stats_results"), {"type": "final"}).json()
        self.assertEqual(payload["mode"], "final")
        self.assertEqual(payload["state"], "building")
        self.assertEqual(payload["final"], {"summary": {"count": 0}})
        self.assertEqual(payload["periods"], ["X"])

    def test_results_forbidden_for_student(self):
        self.client.force_login(self.student)
        response = self.client.get(reverse("exams:exam_center_stats_results"), {"type": "midterm"})
        self.assertIn(response.status_code, (302, 403))

    def test_results_get_only(self):
        response = self.client.post(reverse("exams:exam_center_stats_results"), {"type": "midterm"})
        self.assertEqual(response.status_code, 405)
