"""Sahib 2026-12-13 — sorğu nəticəsində «QUIZ-TEST-20261120 · İnformasiya Texnologiyaları · III kurs» görünürdü.

İxtisas etiketi daxili ``Program.code`` ilə qurulurdu; indi yalnız rəsmi şifr (cari, yoxsa köhnə) + ad. Şifr yoxdursa
yalnız ad — daxili açar (``QUIZ-TEST-*``, ``MYEDU-*``) heç vaxt.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.organizations.models import Organization
from apps.registrar.models import Program
from apps.surveys import registrar_bridge as bridge
from core.constants import OrganizationType
from core.rls import bypass_rls


class SurveyProgramLabelTest(TestCase):
    def setUp(self):
        owner = get_user_model().objects.create_user("plabel_owner", "plabel_owner@qku.edu.az", "pw-12345678")
        with bypass_rls():
            self.org = Organization.objects.create(
                name="Org", slug="org-plabel", org_type=OrganizationType.UNIVERSITY, owner=owner, status="active"
            )
            self.test_program = Program.objects.create(
                organization=self.org, code="QUIZ-TEST-20261120", name="İnformasiya Texnologiyaları"
            )
            self.current = Program.objects.create(
                organization=self.org, code="MYEDU-77", name="Tərcümə", official_code="6012345"
            )
            self.legacy = Program.objects.create(
                organization=self.org, code="MYEDU-78", name="Kommersiya", legacy_official_code="050407"
            )

    def test_labels_use_official_code_never_internal_code(self):
        with bypass_rls():
            labels = bridge.program_display_labels(
                self.org, [self.test_program.pk, self.current.pk, self.legacy.pk, None]
            )
            choices = {row["id"]: row["label"] for row in bridge.program_choices(self.org)}
        self.assertEqual(labels[str(self.test_program.pk)], "İnformasiya Texnologiyaları")
        self.assertEqual(labels[str(self.current.pk)], "6012345 · Tərcümə")
        self.assertEqual(labels[str(self.legacy.pk)], "050407 · Kommersiya")
        self.assertEqual(choices, labels)
        rendered = " ".join([*labels.values(), *choices.values()])
        self.assertNotIn("QUIZ-TEST", rendered)
        self.assertNotIn("MYEDU", rendered)
