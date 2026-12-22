"""«Tədris ili», «Semestr» və «Təkrar imtahan (25%)» süzgəcləri (sahib 2026-12-23).

İki səhifə — «Dəyərləndirilmiş nəticələr» və «Apellyasiyalar» — eyni qaydanı (``registrar.result_semesters``) işlədir:

* adi cəhd verildiyi günün semestrinə, dövrlər arasındakı gün əvvəlki dövrə aiddir;
* 25% cəhdi fənnin KƏSİLDİYİ semestrə aiddir (imtahan sonrakı semestrdə verilsə də);
* 25% mərhələsi «Final»dan ayrıdır; köhnə sistemdən gələn 25% balları da görünür, sistemdə verilən təkrarlanmır;
* süzgəc səhifələmə, Excel və status kartlarının keçidlərində saxlanır.
"""

from __future__ import annotations

import datetime
import io
from decimal import Decimal
from unittest import mock

from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from openpyxl import load_workbook

from apps.accounts.models import ProfileRole
from apps.appeals.models import Appeal
from apps.exams.models import Exam, ExamAttempt
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.organizations.models import AcademicPeriod
from apps.registrar import result_semesters
from apps.registrar.models import ExamChanceGrant, ResitRecord, RetakeApplication
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.constants import AcademicPeriodType
from core.rls import bypass_rls

SPRING, AUTUMN = "2025/2026", "2026/2027"


def _at(year, month, day):
    return timezone.make_aware(datetime.datetime(year, month, day, 11, 0))


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ResultSemesterFiltersTest(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("rsf")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            _assign_user_to_org(cls.teacher, cls.org, ProfileRole.TEACHER, "teacher")
            cls.first, cls.second = cls.enrollments
            # Kəsr yaz semestrindədir, 25% isə payızda verilir.
            AcademicPeriod.objects.filter(pk=cls.period.pk).update(
                name="Yaz",
                academic_year="2025-2026",
                start_date=datetime.date(2026, 2, 1),
                end_date=datetime.date(2026, 6, 30),
            )
            cls.spring = cls.period
            cls.autumn = AcademicPeriod.objects.create(
                organization=cls.org,
                name="Payız",
                period_type=AcademicPeriodType.SEMESTER,
                academic_year=AUTUMN,
                start_date=datetime.date(2026, 9, 15),
                end_date=datetime.date(2027, 1, 31),
            )
            cls.final = cls.make_exam("Yaz yekunu")
            cls.retake = cls.make_exam("Alqoritmlər 25%", is_retake=True)
            cls.main_attempt = cls.make_attempt(cls.final, cls.first, _at(2026, 8, 20))  # yay — yaza aiddir
            application = cls.make_application(cls.first)
            with mock.patch("django.utils.timezone.now", return_value=_at(2026, 10, 1)):
                ExamChanceGrant.objects.create(
                    organization=cls.org,
                    student=cls.first.student,
                    subject=cls.offering.subject,
                    exam_id=cls.retake.pk,
                    exam_title=cls.retake.title,
                    reason="retake_25",
                    application=application,
                )
            cls.retake_attempt = cls.make_attempt(cls.retake, cls.first, _at(2026, 10, 10))
            for enrollment, score in ((cls.first, "31"), (cls.second, "28")):
                ResitRecord.objects.create(
                    organization=cls.org,
                    enrollment=enrollment,
                    reason="failed",
                    status="completed",
                    resit_score=Decimal(score),
                )

    @classmethod
    def make_exam(cls, title, **extra):
        return Exam.objects.create(
            title=title,
            exam_type="test",
            exam_type_extended="final",
            author=cls.center,
            organization=cls.org,
            subject=cls.offering.subject,
            is_active=True,
            **extra,
        )

    @classmethod
    def make_attempt(cls, exam, enrollment, moment):
        attempt = ExamAttempt.objects.create(user=enrollment.student, exam=exam, attempt_number=1, status="submitted")
        ExamAttempt.objects.filter(pk=attempt.pk).update(started_at=moment, finished_at=moment)
        attempt.refresh_from_db()
        return attempt

    @classmethod
    def make_application(cls, enrollment):
        return RetakeApplication.objects.create(
            organization=cls.org,
            student=enrollment.student,
            enrollment=enrollment,
            subject=cls.offering.subject,
            period=cls.period,
            student_group=cls.group,
            kind="retake_25",
            status="exam_granted",
        )

    def setUp(self):
        cache.clear()

    def fragment(self, section, user=None, **params):
        client = Client(REMOTE_ADDR="10.0.2.50")
        client.force_login(user or self.center)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        url = reverse("accounts:profile_section_fragment", kwargs={"section": section})
        response = client.get(url, params, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual(response.status_code, 200)
        return response

    def results(self, user=None, **params):
        response = self.fragment("review-results", user, **params)
        rows = list(response.context["evaluated_review_page_obj"].object_list)
        return response, sorted((row["title"], row["student"].username, row["score_display"]) for row in rows)

    def titles(self, **params):
        return [title for title, _student, _score in self.results(**params)[1]]

    # ── ortaq qayda ─────────────────────────────────────────────────────────
    def test_catalog_orders_and_resolves(self):
        with bypass_rls():
            catalog = result_semesters.SemesterCatalog(self.org, today=datetime.date(2026, 12, 23))
        self.assertEqual(catalog.years, [AUTUMN, SPRING])
        self.assertEqual(catalog.seasons, ["Payız", "Yaz"])
        self.assertEqual(catalog.resolve(_at(2026, 9, 14)), self.spring.pk)
        self.assertEqual(catalog.resolve(_at(2026, 9, 15)), self.autumn.pk)
        self.assertIsNone(catalog.resolve(_at(2025, 1, 1)))
        self.assertEqual(catalog.clean("1999/2000", "Qış"), ("", ""))

    # ── «Dəyərləndirilmiş nəticələr» ────────────────────────────────────────
    def test_results_by_year_and_semester(self):
        self.assertEqual(self.titles(), ["Alqoritmlər 25%", "Yaz yekunu"])
        # 25% payızda verilib, amma yaz semestrinin kəsridir.
        self.assertEqual(self.titles(evaluated_year=SPRING), ["Alqoritmlər 25%", "Yaz yekunu"])
        self.assertEqual(self.titles(evaluated_semester="Yaz"), ["Alqoritmlər 25%", "Yaz yekunu"])
        self.assertEqual(self.titles(evaluated_year=AUTUMN), [])
        self.assertEqual(self.titles(evaluated_year=SPRING, evaluated_semester="Payız"), [])
        self.assertEqual(len(self.titles(evaluated_year="yalan")), 2)

    def test_retake_stage_lists_online_and_recorded_once(self):
        response, rows = self.results(evaluated_stage="retake_25", evaluated_year=SPRING)
        first, second = self.first.student.username, self.second.student.username
        self.assertEqual([row[:2] for row in rows], [("Alqoritmlər", second), ("Alqoritmlər 25%", first)])
        self.assertEqual(rows[0][2], "28")
        html = response.json()["html"]
        self.assertIn("Təkrar imtahan (25%)", html)
        self.assertIn("Tədris ili", html)
        export = html[html.index(reverse("accounts:review_results_export")) :].split('"', 1)[0]
        self.assertIn("evaluated_year=2025%2F2026", export)
        self.assertIn("evaluated_stage=retake_25", response.context["evaluated_review_pagination_query"])
        self.assertEqual(self.titles(evaluated_stage="final"), ["Yaz yekunu"])
        # Tarix aralığı: tarixi bilinməyən köhnə sətir düşmür.
        self.assertEqual(self.titles(evaluated_stage="retake_25", evaluated_from="01.10.2026"), ["Alqoritmlər 25%"])

    def test_teacher_sees_only_own_recorded_retakes(self):
        _, rows = self.results(self.teacher, evaluated_stage="retake_25")
        self.assertEqual(len(rows), 1 if not self._teacher_sees_online() else 2)
        with bypass_rls():
            type(self.offering).objects.filter(pk=self.offering.pk).update(instructor=None)
        self.assertEqual(
            [row for row in self.results(self.teacher, evaluated_stage="retake_25")[1] if row[2] == "28"], []
        )

    def _teacher_sees_online(self):
        return "Alqoritmlər 25%" in [row[0] for row in self.results(self.teacher)[1]]

    def test_center_downloads_filtered_excel(self):
        client = Client(REMOTE_ADDR="10.0.2.50")
        client.force_login(self.center)
        url = reverse("accounts:review_results_export")
        response = client.get(url, {"evaluated_stage": "retake_25", "evaluated_year": SPRING})
        self.assertEqual(response.status_code, 200)
        book = load_workbook(io.BytesIO(response.content))
        text = " ".join(str(cell) for sheet in book for row in sheet.iter_rows(values_only=True) for cell in row)
        self.assertIn("Təkrar imtahan (25%)", text)
        client.force_login(self.first.student)
        self.assertEqual(client.get(url).status_code, 302)

    # ── «Apellyasiyalar» ────────────────────────────────────────────────────
    def appeals(self, **params):
        response = self.fragment("manage-appeals", **params)
        return response, sorted(appeal.exam.title for appeal in response.context["appeal_list"])

    def test_appeals_filters(self):
        with bypass_rls():
            for attempt in (self.main_attempt, self.retake_attempt):
                Appeal.objects.create(
                    attempt=attempt, exam=attempt.exam, student=attempt.user, organization=self.org, status="pending"
                )
        both = ["Alqoritmlər 25%", "Yaz yekunu"]
        self.assertEqual(self.appeals()[1], both)
        # Müraciətin yazıldığı gün yox, imtahanın semestri.
        self.assertEqual(self.appeals(year=SPRING, semester="Yaz")[1], both)
        self.assertEqual(self.appeals(year=AUTUMN)[1], [])
        self.assertEqual(self.appeals(stage="final")[1], ["Yaz yekunu"])
        response, titles = self.appeals(stage="retake_25", year=SPRING)
        self.assertEqual(titles, ["Alqoritmlər 25%"])
        self.assertEqual(response.context["appeal_total_count"], 1)
        self.assertIn("stage=retake_25", response.context["appeal_pagination_query"])
        self.assertIn("&amp;year=2025%2F2026&amp;stage=retake_25", response.json()["html"])
