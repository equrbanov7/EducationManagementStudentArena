"""QA 2026-12-19 (brauzerdə A–Z): «Bərpa» əmri yarımçıq yazılmasın.

Lokal serverdə (``ATOMIC_REQUESTS`` söndürülü) «Bərpa» 500 qaytarırdı: rol bərpası ``select_for_update`` edir,
``create_movement`` isə tranzaksiyasız idi — əmr və status artıq yazılmışdı, rol + jurnal sinxronu yox. İndi
``create_movement`` bütövlükdə bir tranzaksiyadır: sonrakı addım uğursuz olsa əmr də geri qayıdır.
"""

from __future__ import annotations

from unittest import mock

from django.test import SimpleTestCase

from apps.registrar.models import StudentMovement
from core.rls import bypass_rls

from .test_dean_reinstate_reopen_access_2026_11_27 import OrglessBase


class ReinstatementIsAtomicTest(OrglessBase):
    def test_failure_after_the_order_rolls_the_order_back(self):
        self.expel(self.rim, self.student)
        with bypass_rls():
            before = StudentMovement.objects.filter(record__student=self.student, kind="reinstatement").count()
        with mock.patch("apps.accounts.services.reinstate_role.restore_student_role", side_effect=RuntimeError("boom")):
            with self.assertRaises(RuntimeError):
                self.reinstate(self.rim, self.student)
        with bypass_rls():
            after = StudentMovement.objects.filter(record__student=self.student, kind="reinstatement").count()
        self.assertEqual(after, before)
        self.assertNotEqual(self.record_of(self.student).status, "enrolled")


class LanguageSectorCaseTest(SimpleTestCase):
    """QA 2026-12-19: yeni qruplar «AZ», köhnələr «az» — süzgəcdə «AZ» və «az» ayrı seçim idi, hər biri o biri yarını
    gizlədirdi. Seçimlər bir dəfə (böyük hərflə) görünür."""

    def test_options_are_case_insensitive(self):
        from apps.organizations.groups_registry import language_options

        rows = [{"language_sector": "az"}, {"language_sector": "AZ"}, {"sector": "en"}, {"language_sector": "EN"}, {}]
        self.assertEqual([item["value"] for item in language_options(None, settings_rows=rows)], ["AZ", "EN"])
