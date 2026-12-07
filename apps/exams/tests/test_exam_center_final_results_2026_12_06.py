"""İmtahan mərkəzi «Yekun imtahan nəticələri» uçları — icazə, JSON forması, tənbəl / səhifə rejimi, Excel."""

from __future__ import annotations

import io

from django.core.cache import cache
from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.registrar.tests.test_analytics import User, _AnalyticsBase
from core.rls import bypass_rls


class ExamCenterFinalResultsEndpointTests(_AnalyticsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.center = User.objects.create_user("efr_center", "efr_center@qku.edu.az", "pw")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")

    def setUp(self):
        cache.clear()

    def _get(self, name="exams:exam_center_results_data", user=None, **params):
        self.client.force_login(user or self.center)
        return self.client.get(reverse(name), params)

    def test_non_exam_center_user_is_denied(self):
        for name in ("exams:exam_center_results_data", "exams:exam_center_results_export"):
            with self.subTest(name=name):
                self.assertEqual(self._get(name, user=self.students[0]).status_code, 403)
                self.assertEqual(self._get(name, user=self.teacher).status_code, 403)

    def test_paged_payload_defaults_to_current_period(self):
        response = self._get()
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["period"]["period"], str(self.period.pk))
        self.assertEqual(payload["period"]["year"], "2024/2025")
        self.assertEqual(payload["total"], 3)
        self.assertFalse(payload["lazy"])
        self.assertEqual((payload["page"], payload["pages"], payload["first"], payload["last"]), (1, 1, 1, 3))
        self.assertEqual(len(payload["rows"]), 3)
        for key in ("options", "summary", "top"):
            self.assertIn(key, payload)
        self.assertEqual(payload["summary"]["passed"], 1)
        self.assertEqual(payload["top"][0]["username"], "an_student0")

    def test_group_selection_switches_to_lazy_chunks(self):
        payload = self._get(group=str(self.group.pk)).json()
        self.assertTrue(payload["lazy"])
        self.assertNotIn("page", payload)
        self.assertFalse(payload["has_more"])
        chunk = self._get(group=str(self.group.pk), offset="2", rows_only="1").json()
        self.assertEqual(len(chunk["rows"]), 1)
        self.assertFalse(chunk["has_more"])
        self.assertNotIn("summary", chunk)

    def test_filters_and_sort_apply(self):
        payload = self._get(status="failed").json()
        self.assertEqual([row["username"] for row in payload["rows"]], ["an_student1"])
        ordered = self._get(sort="total", dir="desc").json()
        self.assertEqual(ordered["rows"][0]["username"], "an_student0")

    def test_excel_export(self):
        from openpyxl import load_workbook

        response = self._get("exams:exam_center_results_export", status="passed")
        self.assertEqual(response.status_code, 200)
        self.assertIn("spreadsheetml", response["Content-Type"])
        self.assertIn("yekun-neticeler-", response["Content-Disposition"])
        sheet = load_workbook(io.BytesIO(response.content)).active
        self.assertEqual(sheet.cell(row=3, column=1).value, "Soyad Ad Ata adı")
        self.assertEqual(sheet.cell(row=4, column=2).value, "an_student0")
        self.assertEqual(sheet.cell(row=4, column=12).value, 90)
        self.assertIsNone(sheet.cell(row=5, column=1).value)


class ExamCenterFinalSheetTests(_AnalyticsBase):
    """«Yekun bal vərəqi» imtahan mərkəzinə də açıqdır (sahib 2026-12-07) — «Yekun nəticələr» sətrindən link."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.center = User.objects.create_user("efs_center", "efs_center@qku.edu.az", "pw")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_staff")

    def setUp(self):
        cache.clear()

    def test_rows_carry_offering_and_center_downloads_sheet(self):
        self.client.force_login(self.center)
        payload = self.client.get(reverse("exams:exam_center_results_data")).json()
        offering_ids = {row["offering"] for row in payload["rows"]}
        self.assertIn(str(self.offering.pk), offering_ids)
        response = self.client.get(reverse("registrar:final_sheet_xlsx", args=[self.offering.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertIn("yekun-bal-vereqi-", response["Content-Disposition"])

    def test_student_cannot_download_sheet(self):
        self.client.force_login(self.students[0])
        response = self.client.get(reverse("registrar:final_sheet_xlsx", args=[self.offering.pk]))
        self.assertEqual(response.status_code, 404)
