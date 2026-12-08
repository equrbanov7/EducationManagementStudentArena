"""«Yekun imtahan nəticələri» Excel-i: güzəşt + 25 % təkrar imtahan sütunları (sahib 2026-12-08).

Yeni sütunlar SONA əlavə olunur (köhnə sütun sırası — «Yekun bal» 12-ci — dəyişmir); «Giriş balı» / «İmtahan balı»
güzəştdən və təkrar imtahandan ƏVVƏLdir (bal vərəqi qaydası — xanalar toplanır).
"""

from __future__ import annotations

import io

from django.core.cache import cache
from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.exams.views.exam_center.final_results import _COLUMNS
from apps.registrar import finals
from apps.registrar.models import ExamScoreEntry, ResitReason, ResitRecord, ResitStatus
from apps.registrar.tests.test_analytics import User, _AnalyticsBase
from core.rls import bypass_rls

NEW_KEYS = ("con_entry", "con_exam", "total_before", "resit_score", "resit_appeal")


class ExamCenterResultsExportColumnsTests(_AnalyticsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        top, failed = cls.enrollments["an_student0"], cls.enrollments["an_student1"]
        with bypass_rls():
            cls.center = User.objects.create_user("efrx_center", "efrx_center@qku.edu.az", "pw")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            ExamScoreEntry.objects.create(
                organization=cls.org,
                enrollment=top,
                kind="initial",
                new_score=45,
                entered_by=cls.teacher,
                entered_by_name="Müəllim",
            )
            finals.set_exam_score(enrollment=top, score=47, by_user=cls.teacher)
            ExamScoreEntry.objects.create(
                organization=cls.org,
                enrollment=top,
                kind="concession",
                old_score=45,
                new_score=47,
                entered_by=cls.teacher,
                entered_by_name="Müəllim",
            )
            ResitRecord.objects.update_or_create(
                enrollment=failed,
                defaults={
                    "organization": cls.org,
                    "reason": ResitReason.EXAM,
                    "status": ResitStatus.COMPLETED,
                    "resit_score": 35,
                },
            )

    def setUp(self):
        cache.clear()

    def _sheet(self, **params):
        from openpyxl import load_workbook

        self.client.force_login(self.center)
        response = self.client.get(reverse("exams:exam_center_results_export"), {"sort": "name", **params})
        self.assertEqual(response.status_code, 200)
        return load_workbook(io.BytesIO(response.content)).active

    def test_new_columns_are_appended_after_old_ones(self):
        keys = [key for _label, key, _width in _COLUMNS]
        self.assertEqual(tuple(keys[-len(NEW_KEYS) :]), NEW_KEYS)
        self.assertEqual(keys.index("total"), 11)  # «Yekun bal» hələ də 12-ci sütundur
        sheet = self._sheet()
        headers = [sheet.cell(row=3, column=col).value for col in range(1, len(_COLUMNS) + 1)]
        self.assertEqual(
            headers[-5:],
            [
                "Güzəşt (giriş)",
                "Güzəşt (imtahan)",
                "Təkrar imtahandan əvvəl yekun",
                "Təkrar imtahan (25%)",
                "Təkrar imtahanın apellyasiyası",
            ],
        )

    def test_concession_and_retake_values(self):
        sheet = self._sheet()
        width = len(_COLUMNS)
        rows = {}
        for index in range(4, sheet.max_row + 1):
            values = [sheet.cell(row=index, column=col).value for col in range(1, width + 1)]
            if values[1]:
                rows[values[1]] = dict(zip([key for _label, key, _width in _COLUMNS], values, strict=True))
        top, failed = rows["an_student0"], rows["an_student1"]
        self.assertEqual((top["main_exam"], top["con_exam"], top["total"]), (45, 2, 92))  # 40 + 45 + 2 + 5
        self.assertIn(top["con_entry"], ("", None))
        self.assertEqual((failed["main_exam"], failed["resit_score"], failed["total_before"]), (20, 35, 30))
        self.assertEqual(failed["total"], 45)
        self.assertIn(failed["resit_appeal"], ("", None))

    def test_concession_status_filter_in_export(self):
        sheet = self._sheet(status="concession")
        self.assertEqual(sheet.cell(row=4, column=2).value, "an_student0")
        self.assertIsNone(sheet.cell(row=5, column=1).value)
