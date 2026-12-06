"""Sahib 2026-12-04 — «Sorğunu dolduranlar» siyahısında «Kurs» hamıda «—» idi.

Səbəb: sorğu körpüsü (``registrar_bridge.group_course_year``) yalnız qrupun açıq ``settings.course_year``-ını
oxuyurdu; reyestr qruplarının çoxunda o yazılmayıb — kurs KOHORT ilindən («233 İ az» adı / ``admission_year``)
gəlir. İndi körpü registrar-ın TƏK qaydasını (``registrar.services.group_course_year``) işlədir: sahib paneli,
cavab snapshot-u, auditoriya (kurs daraltması) və iştirak bölgüsü eyni kursu görür.
"""

from __future__ import annotations

from datetime import date

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext

from apps.organizations.models import OrgUnit
from apps.registrar.models import Curriculum, Program, StudentAcademicRecord
from apps.surveys import registrar_bridge as bridge
from apps.surveys.models import SurveyParticipation
from apps.surveys.services.survey_breakdown import year_label
from apps.surveys.services.survey_identity import participants
from core.constants import OrgUnitType
from core.rls import bypass_rls

from .builder_world import make_survey
from .factories import build_world


def _start_year() -> int:
    today = date.today()
    return today.year if today.month >= 9 else today.year - 1


def _cohort_name(course: int, suffix: str) -> str:
    """QKU şablonu: rəqəm blokunun SON rəqəmi qəbul ilinin son rəqəmidir («233 İ az» → 2023)."""
    return f"23{(_start_year() - course + 1) % 10} {suffix}"


class GroupCourseYearRuleTest(TestCase):
    def test_explicit_registry_value_wins(self):
        self.assertEqual(bridge.group_course_year({"course_year": 3}, _cohort_name(2, "X")), 3)

    def test_course_from_group_name_cohort(self):
        self.assertEqual(bridge.group_course_year({}, _cohort_name(2, "İ az")), 2)
        self.assertEqual(bridge.group_course_year(None, _cohort_name(1, "M")), 1)

    def test_non_legacy_admission_setting_is_used(self):
        self.assertEqual(bridge.group_course_year({"admission_year": _start_year() - 2}, "Magistr qrupu"), 3)

    def test_legacy_import_year_is_ignored_name_wins(self):
        settings = {"legacy": {"id": 1}, "admission_year": _start_year()}
        self.assertEqual(bridge.group_course_year(settings, _cohort_name(3, "T")), 3)

    def test_unknown_or_out_of_range_is_none(self):
        self.assertIsNone(bridge.group_course_year({}, "Xaric olanlar"))
        self.assertIsNone(bridge.group_course_year({"course_year": "abc"}, ""))
        self.assertIsNone(bridge.group_course_year({"admission_year": _start_year() - 9}, "Köhnə"))


class OwnerParticipantsCourseTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svcy", students=5, records=False)
        org = cls.w["org"]
        with bypass_rls():
            program = Program.objects.get(organization=org)
            curriculum = Curriculum.objects.get_or_create(organization=org, program=program, admission_year=2023)[0]
            # Reyestrdə açıq kurs YOXDUR — köçürülmüş qrup, ayarındakı il idxal ilidir.
            cls.cohort = OrgUnit.objects.create(
                organization=org,
                name=_cohort_name(2, "İ az"),
                slug="svcy-cohort",
                unit_type=OrgUnitType.GROUP,
                parent=cls.w["chair_a"],
                settings={"legacy": {"id": 599}, "admission_year": _start_year()},
            )
            cls.blank = OrgUnit.objects.create(
                organization=org,
                name="Xaric olanlar",
                slug="svcy-x",
                unit_type=OrgUnitType.GROUP,
                parent=cls.w["chair_a"],
            )
            for index, student in enumerate(cls.w["students"]):
                StudentAcademicRecord.objects.create(
                    organization=org,
                    student=student,
                    program=program,
                    curriculum=curriculum,
                    group=cls.blank if index == 4 else cls.cohort,
                    admission_year=1950,  # köhnə idxalın yer tutucusu — kurs ondan hesablanmır
                )
            cls.survey = make_survey(cls.w, publish=False)

    def _participate(self, students):
        with bypass_rls():
            for student in students:
                SurveyParticipation.objects.create(
                    organization=self.w["org"], survey=self.survey, user=student, completed_on=date.today()
                )

    def _rows(self):
        with bypass_rls():
            return {row["user_id"]: row for row in participants(self.survey)}

    def test_course_column_filled_from_cohort(self):
        students = self.w["students"]
        self._participate([students[0], students[4]])
        rows = self._rows()
        self.assertEqual(rows[students[0].pk]["course"], year_label(2))
        self.assertEqual(rows[students[0].pk]["group"], self.cohort.name)
        self.assertEqual(rows[students[4].pk]["course"], "")  # bilinməyən kurs uydurulmur → «—»

    def test_query_count_does_not_grow_with_rows(self):
        students = self.w["students"]
        self._participate(students[:2])
        with bypass_rls(), CaptureQueriesContext(connection) as few:
            participants(self.survey)
        self._participate(students[2:])
        with bypass_rls(), CaptureQueriesContext(connection) as many:
            rows = participants(self.survey)
        self.assertEqual(len(rows), 5)
        self.assertEqual(len(many), len(few))
