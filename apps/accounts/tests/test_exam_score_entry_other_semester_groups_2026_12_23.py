"""«Tələbə balları» — məzun qrupu və alt qrupu nömrəsi ilə tapmaq, orada 25% balını yazmaq (sahib 2026-12-23).

Sahib: «qrup yerində məzun olmuş qruplar da ola bilər, orda tələbə kəsilib qalmış, onun balını düzəltmək, 25% və ya
alt qrup … qrup nömrəsi yazıram, gəlmir». Yoxlanır: başqa semestrin qrupu seçicidədir və seçiləndə öz semestrində
açılır; il dəyişəndə qrup itmir; alt qrup ana qrupun jurnalı ilə açılır; əhatə süzgəci qalır; bitmiş semestrdə
«Kağız üzərində təkrar imtahan» sənədlə 25% xanasını açır və bal qüvvəyə minir, cari semestrdə bu yol yoxdur.
"""

from __future__ import annotations

import datetime
import json
from decimal import Decimal
from types import SimpleNamespace

from django.core.cache import cache
from django.db import connection
from django.test import Client, RequestFactory, TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.accounts.views.profile._sections import exam_score_entry_groups as groups_module
from apps.accounts.views.profile._sections.exam_score_entry import _Selection
from apps.exams.models import StudentExamAttemptGrant
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.organizations.models import AcademicPeriod, OrgUnit
from apps.registrar import exam_score_sheets as sheets
from apps.registrar import finals, retake_chance, retake_closure
from apps.registrar.models import (
    AcademicStatus,
    CourseOffering,
    ExamChanceGrant,
    ResitRecord,
    RetakeApplication,
    RetakeStatus,
    StudentAcademicRecord,
)
from apps.registrar.tests.retake_fixture import pdf
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.constants import AcademicPeriodType, OrgUnitType
from core.rls import bypass_rls

INT = "10.0.2.50"


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class OtherSemesterGroupTests(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("osg")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            _assign_user_to_org(cls.rim, cls.org, ProfileRole.MEMBER, "ikt_rehber")
            cls.current = cls.period
            cls.old = AcademicPeriod.objects.create(
                organization=cls.org,
                name="2024/2025 Yaz",
                period_type=AcademicPeriodType.SEMESTER,
                academic_year="2024/2025",
                start_date=datetime.date(2025, 2, 15),
                end_date=datetime.date(2025, 6, 30),
            )
            cls.earlier = AcademicPeriod.objects.create(
                organization=cls.org,
                name="2024/2025 Payız",
                period_type=AcademicPeriodType.SEMESTER,
                academic_year="2024/2025",
                start_date=datetime.date(2024, 9, 15),
                end_date=datetime.date(2025, 1, 31),
            )
            course = OrgUnit.objects.create(
                organization=cls.org, name="Kurs", slug="osg-kurs", unit_type=OrgUnitType.DEPARTMENT
            )
            OrgUnit.objects.filter(pk=cls.group.pk).update(parent=course)
            cls.graduated = OrgUnit.objects.create(
                organization=cls.org, name="705", slug="osg-705", unit_type=OrgUnitType.GROUP, parent=course
            )
            cls.graduated_sub = OrgUnit.objects.create(
                organization=cls.org,
                name="705-1",
                slug="osg-705a",
                unit_type=OrgUnitType.GROUP,
                parent=course,
            )
            cls.current_sub = OrgUnit.objects.create(
                organization=cls.org,
                name="OSG-101-1",
                slug="osg-101a",
                unit_type=OrgUnitType.GROUP,
                parent=course,
            )
            cls.empty = OrgUnit.objects.create(
                organization=cls.org, name="999", slug="osg-999", unit_type=OrgUnitType.GROUP
            )
            # Məzun qrupun jurnalı keçmiş semestrdədir; tələbə artıq məzundur.
            cls.enrollment = cls.enrollments[0]
            cls.student = cls.enrollment.student
            cls.old_offering = CourseOffering.objects.create(
                organization=cls.org,
                period=cls.old,
                group=cls.graduated,
                subject=cls.offering.subject,
                instructor=cls.teacher,
                lesson_hours=60,
            )
            cls.old_enrollment = cls.enrollment.__class__.objects.create(
                organization=cls.org, student=cls.student, offering=cls.old_offering
            )
            cls.enrollment.delete()
            StudentAcademicRecord.objects.filter(student=cls.student).update(status=AcademicStatus.GRADUATED)

    def setUp(self):
        cache.clear()

    def client_for(self, user):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def section(self, user=None, **params):
        response = self.client_for(user or self.center).get(
            reverse("accounts:profile"), {"section": "exam-score-entry", "ese_mode": "group", **params}
        )
        self.assertEqual(response.status_code, 200)
        return response.context["exam_score_entry_section"]

    def options(self, section):
        field = next(f for f in section["filter_fields"] if f["name"] == "ese_group")
        return {o["label"]: o["value"] for o in field["options"]}

    def old_value(self, group):
        return f"{group.pk}@{self.old.pk}"

    # ── seçici ──────────────────────────────────────────────────────────────
    def test_graduated_group_is_listed_with_its_semester(self):
        options = self.options(self.section())
        found = [label for label in options if label.startswith("705 ·")]
        self.assertEqual(len(found), 1, options)
        self.assertIn("2024/2025", found[0])
        self.assertEqual(options[found[0]], self.old_value(self.graduated))
        self.assertFalse([label for label in options if label.startswith("999")], "jurnalı olmayan qrup açılmır")

    def test_selecting_graduated_group_opens_its_semester_and_student(self):
        section = self.section(
            ese_group=self.old_value(self.graduated),
            ese_year=self.current.year_display,
            ese_period=str(self.current.pk),
            ese_teacher=str(self.center.pk),
        )
        self.assertEqual(section["selected_year"], self.old.year_display)
        self.assertEqual(section["selected_group_id"], str(self.graduated.pk))
        self.assertEqual(section["selected_teacher_id"], "")
        page = self.section(ese_group=self.old_value(self.graduated), ese_offering=str(self.old_offering.pk))
        self.assertIn(str(self.old_enrollment.pk), {str(r["enrollment"].pk) for r in page["rows"]})

    def test_subgroups_are_listed(self):
        options = self.options(self.section())
        self.assertEqual(options["OSG-101-1"], str(self.current_sub.pk), "ana qrupun jurnalı bu semestrdədir")
        old = next(value for label, value in options.items() if label.startswith("705-1 ·"))
        self.assertEqual(old, self.old_value(self.graduated_sub))
        section = self.section(ese_group=old)
        self.assertEqual(section["selected_group_id"], str(self.graduated_sub.pk))

    def test_changing_the_year_keeps_the_group(self):
        section = self.section(
            ese_group=str(self.graduated.pk), ese_year=self.old.year_display, ese_period=str(self.current.pk)
        )
        self.assertEqual(section["selected_group_id"], str(self.graduated.pk))

    def test_bogus_values_do_not_break_the_page(self):
        for value in ("@", "x@y", f"{self.graduated.pk}@", f"@{self.old.pk}", "a@b@c"):
            self.section(ese_group=value, ese_year=self.old.year_display, ese_period="x")

    def test_scope_filter_applies_to_other_semesters(self):
        for period in (self.current, self.old, self.earlier):
            period.season_label = period.name
        with bypass_rls():
            _groups, options = groups_module.append_elsewhere(
                [],
                _Selection(allowed_group_ids=[self.group.pk], teacher_id=""),
                sheets,
                self.org,
                self.current,
                [self.current, self.old, self.earlier],
                [],
            )
        self.assertFalse([o for o in options if o["label"].startswith("705")], options)

    def test_query_count_does_not_grow_with_groups(self):
        def count():
            with (
                bypass_rls(),
                CaptureQueriesContext(
                    connection,
                ) as ctx,
            ):
                sheets.groups_elsewhere(organization=self.org, period=self.current, listed_ids=[self.group.pk])
            return len(ctx)

        before = count()
        with bypass_rls():
            for index in range(8):
                unit = OrgUnit.objects.create(
                    organization=self.org, name=f"80{index}", slug=f"osg-80{index}", unit_type=OrgUnitType.GROUP
                )
                CourseOffering.objects.create(
                    organization=self.org, period=self.old, group=unit, subject=self.offering.subject
                )
        self.assertEqual(count(), before)

    def test_requested_group_parsing(self):
        request = RequestFactory().get("/", {"ese_group": self.old_value(self.graduated)})
        self.assertEqual(groups_module.requested_group(request), (str(self.graduated.pk), str(self.old.pk)))
        self.assertEqual(groups_module.jump_period(request, [self.current, self.old]), self.old)

    # ── 25% balı ────────────────────────────────────────────────────────────
    def fail_final(self):
        with bypass_rls():
            finals.set_exam_score(enrollment=self.old_enrollment, score=10, by_user=self.rim)

    def chance(self, user, method="get", **data):
        params = {
            "offering": str(self.old_offering.pk),
            "enrollment": str(self.old_enrollment.pk),
            "assessment": "final",
        }
        client, url = self.client_for(user), reverse("accounts:exam_score_chance")
        response = client.get(url, params) if method == "get" else client.post(url, {**params, **data})
        return response, json.loads(response.content or b"{}")

    def save_retake(self, user, score, **extra):
        return self.client_for(user).post(
            reverse("accounts:exam_score_entry"),
            {
                "action": "save_scores",
                "offering_id": str(self.old_offering.pk),
                "assessment": "final",
                "question_maxes": "10,10,10,10,10",
                "checked_on": timezone.localdate().isoformat(),
                f"retake__{self.old_enrollment.pk}": str(score),
                **extra,
            },
        )

    def test_paper_retake_for_graduated_student_end_to_end(self):
        self.fail_final()
        response, data = self.chance(self.center)
        self.assertEqual(response.status_code, 200, data)
        self.assertEqual(data["exams"], [])
        self.assertEqual(data["paper_exam"]["id"], retake_chance.PAPER_EXAM_ID)

        response, data = self.chance(self.center, "post", exam_id="0", reason="retake_25")
        self.assertEqual(response.status_code, 400, "sənədsiz verilmir")
        self.assertFalse(ExamChanceGrant.objects.exists())

        response, data = self.chance(self.center, "post", exam_id="0", reason="retake_25", document=pdf("emr.pdf"))
        self.assertEqual(response.status_code, 200, data)
        self.assertTrue(data["row"]["score_on"], data["row"])
        self.assertFalse(StudentExamAttemptGrant.objects.filter(student=self.student).exists())

        self.save_retake(self.center, 41, reason="technical", note="Kağız protokolu üzrə")
        with bypass_rls():
            self.assertEqual(ResitRecord.objects.get(enrollment=self.old_enrollment).resit_score, Decimal("41"))
            outcome = finals.compute_final_result(enrollment=self.old_enrollment)
        self.assertEqual(Decimal(outcome["effective_exam"]), Decimal("41"))

    def test_paper_option_is_only_for_retake_reason_and_finished_semester(self):
        self.fail_final()
        response, _data = self.chance(
            self.center, "post", exam_id="0", reason="technical", note="Texniki səbəb izahı", document=pdf("e.pdf")
        )
        self.assertEqual(response.status_code, 400)
        self.assertIsNone(retake_chance.paper_exam(SimpleNamespace(period=self.current, subject_id=None)))
        self.assertFalse(ExamChanceGrant.objects.exists())

    def test_paper_chance_can_be_closed(self):
        self.fail_final()
        self.chance(self.center, "post", exam_id="0", reason="retake_25", document=pdf("emr.pdf"))
        with bypass_rls():
            application = RetakeApplication.objects.get(student=self.student)
            retake_closure.close(
                actor=self.center,
                organization=self.org,
                application_id=application.pk,
                action="withdraw",
                reason="Səhvən verilmiş şans",
                order_number="12",
                order_date="2026-12-23",
            )
            application.refresh_from_db()
        self.assertEqual(application.status, RetakeStatus.WITHDRAWN)
