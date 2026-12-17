"""«Yekun ətraflı hesabat» (``mode=full`` XLSX) icazə ilə — sahib 2026-12-18.

Sahib: məndəki yekun ətraflı hesabat yükləmələri kimə icazə verilibsə onda da olsun. Əvvəl «Tam hesabat» yalnız
RİM / superadmində idi; indi ``survey.report_full`` açarı verilən şəxs də onu yükləyir — YALNIZ nəticəsini onsuz da
gördüyü sorğuda. Açar nəticə görməyən (məs. kafedra müdiri) üçün heç nə açmır.
"""

from __future__ import annotations

from django.urls import reverse

from apps.organizations.models import Role
from apps.organizations.permissions import get_all_permissions
from apps.surveys.constants import PERM_REPORT_FULL
from apps.surveys.services import survey_builder as builder
from core.rls import bypass_rls

from .builder_world import make_survey
from .test_survey_full_report_2026_12_07 import KINDS, seed
from .test_survey_interim_report_2026_12_06 import InterimWorld


def _grant(user, organization):
    with bypass_rls():
        for role in Role.objects.filter(organization=organization, memberships__user=user):
            role.permissions = [*role.permissions, PERM_REPORT_FULL]
            role.save(update_fields=["permissions"])


class ReportFullPermissionTest(InterimWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.survey = make_survey(cls.w, title="Yekun hesabat sorğusu", kinds=KINDS, k=3, publish=False)
        with bypass_rls():
            builder.publish(cls.survey)
        seed(cls.survey, 4, program=cls.p1, year=2, group=cls.w["group"], likert=5, nps=10, text_prefix="Yaxşı")
        with bypass_rls():
            builder.close(cls.survey)

    def xlsx(self, user):
        return self.page(user, reverse("surveys:builder_export_xlsx", args=[self.survey.pk]) + "?mode=full")

    def test_key_is_in_the_editable_catalog(self):
        self.assertIn(PERM_REPORT_FULL, get_all_permissions())

    def test_results_viewer_needs_the_key(self):
        self.assertEqual(self.xlsx(self.qc).status_code, 403)
        page = self.page(self.qc, self.builder_results(self.survey))
        self.assertNotContains(page, 'data-svb-xlsx="full"')

        _grant(self.qc, self.w["org"])
        response = self.xlsx(self.qc)
        self.assertEqual(response.status_code, 200, response.content[:300])
        page = self.page(self.qc, self.builder_results(self.survey))
        self.assertContains(page, 'data-svb-xlsx="full"')

    def test_key_alone_opens_no_results(self):
        _grant(self.chair, self.w["org"])
        self.assertEqual(self.xlsx(self.chair).status_code, 403)

    def test_rim_keeps_the_report_without_the_key(self):
        self.assertEqual(self.xlsx(self.rim).status_code, 200)
