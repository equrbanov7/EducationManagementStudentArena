"""Sahib 2026-12-15 — «müəllim adı yazmaq qalsın, amma sənəd yükləmək məcburi olmasın, onu könüllü saxla».

``exam.score_change_document_required`` («exam» qrupu, bool, defolt SÖNDÜRÜLÜ): güzəşt, RİM təqdimatı ilə düzəliş və
bitmiş dövrün yazıları. Ad, səbəb və qeyd hər iki halda məcburidir; seçilmiş faylın tipi və ölçüsü yenə yoxlanılır.
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.apps import apps as django_apps
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from apps.registrar import exam_score_concession_input as con_input
from apps.registrar import exam_score_period_lock as lock
from apps.registrar.exam_score_justification import require_justification
from apps.registrar.models import CorrectionReason, ExamScoreEntry
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture, _pdf
from apps.registrar.tests.test_exam_score_concession_2026_12_08 import ExamConcessionScreenTest, _Helpers
from core import runtime_settings
from core import runtime_settings_appeals as appeal_settings
from core.rls import bypass_rls

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "score-change-doc"}}
KEY = "exam.score_change_document_required"
REQUIRED = override_settings(EXAM_SCORE_CHANGE_DOCUMENT_REQUIRED=True)
FULL = {"reason": CorrectionReason.TECHNICAL, "note": "Təqdimat №5"}


class ChangeDocumentRuleTest(SimpleTestCase):
    def test_spec_is_exam_bool_default_off(self):
        spec = runtime_settings.SPECS[KEY]
        self.assertEqual((spec.group, spec.kind, spec.default()), ("exam", "bool", False))
        self.assertEqual(appeal_settings.KEY_CHANGE_DOCUMENT_REQUIRED, KEY)

    def test_off_document_is_optional_reason_and_note_are_not(self):
        require_justification(**FULL, evidence=None)
        lock.require_submission(**FULL, evidence=None)
        self.assertIsNone(con_input.clean_document(None))
        for broken in ({**FULL, "reason": ""}, {**FULL, "note": " "}):
            for rule in (require_justification, lock.require_submission):
                with self.subTest(rule=rule.__name__, broken=broken), self.assertRaises(ValidationError):
                    rule(**broken, evidence=None)

    @REQUIRED
    def test_on_document_is_required(self):
        for rule in (require_justification, lock.require_submission):
            with self.subTest(rule=rule.__name__), self.assertRaises(ValidationError):
                rule(**FULL, evidence=None)
        with self.assertRaises(ValidationError):
            con_input.clean_document(None)

    def test_off_chosen_file_is_still_checked(self):
        with self.assertRaises(ValidationError):
            con_input.clean_document(SimpleUploadedFile("s.txt", b"plain text"))


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, RUNTIME_SETTINGS_ENABLED=True, CACHES=LOCMEM)
class ChangeDocumentScreenTest(_Helpers, MidtermPeriodFixture, TestCase):
    _client = ExamConcessionScreenTest._client
    _page = ExamConcessionScreenTest._page
    _post = ExamConcessionScreenTest._post

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("ecd")

    def setUp(self):
        runtime_settings.invalidate()
        self.addCleanup(runtime_settings.invalidate)

    def _set(self, value):
        django_apps.get_model("accounts", "RuntimeSetting").objects.update_or_create(key=KEY, defaults={"value": value})
        runtime_settings.invalidate()

    def _concessions(self):
        with bypass_rls():
            return list(ExamScoreEntry.objects.filter(kind="concession"))

    def test_concession_without_document_saves_only_when_off(self):
        with bypass_rls():
            self._save([self._exam(30)])
        base = {"amount": "2", "granter_name": "Vüsalə Məmmədova", "note": "əmr"}
        self._set(True)
        self._post(self.center, **base)
        self.assertEqual(self._concessions(), [])
        self._set(False)
        self._post(self.center, **{**base, "granter_name": ""})  # ad yenə məcburidir
        self._post(self.center, **{**base, "note": ""})  # səbəb yenə məcburidir
        self.assertEqual(self._concessions(), [])
        self._post(self.center, **base)
        (entry,) = self._concessions()
        self.assertFalse(entry.evidence)
        self.assertEqual(entry.decided_by_name, "Vüsalə Məmmədova")
        with bypass_rls():
            self.assertEqual(self._final(), Decimal("32"))
        self._assert_history_without_document(self._page(self.center))

    def _assert_history_without_document(self, html):
        history = html.split(f'data-ese-history-tpl="{self.enrollments[0].pk}"')[1].split("</template>")[0]
        self.assertIn("Vüsalə Məmmədova", history)
        self.assertNotIn("ese-history__doc", history)

    def test_rim_correction_without_document_saves_only_when_off(self):
        with bypass_rls():
            self._save([self._exam(40)])
            row = {**self._exam(30), "kind": "correction", **FULL}
            later = timezone.now() + timedelta(minutes=61)
            for required, written in ((True, 0), (False, 1)):
                self._set(required)
                with self.subTest(required=required), mock.patch("django.utils.timezone.now", return_value=later):
                    result = self._correct(row)
                    self.assertEqual(result["written"], written, result)
            self.assertEqual(self._final(), Decimal("30"))

    def _correct(self, row):
        from apps.registrar import exam_score_entry as service

        return service.save_roster_scores(
            offering=self.offering, rows=[row], by_user=self.rim, sheet=self._sheet(self.rim)
        )

    def test_page_follows_the_setting(self):
        for value, flag in ((False, "0"), (True, "1")):
            self._set(value)
            html = self._page(self.rim)
            dialog = html.split('id="eseConcessionDialog"', 1)[1].split('id="eseConcessionRevokeDialog"', 1)[0]
            field = dialog.split('name="evidence"', 1)[1].split(">", 1)[0]
            with self.subTest(setting=value):
                self.assertIn(f'data-change-doc-required="{flag}"', html)
                self.assertIn(f'data-doc-required="{flag}"', dialog)
                self.assertEqual("required" in field, value)
                self.assertIn('name="granter_name"', dialog)

    def test_document_is_kept_when_given(self):
        with bypass_rls():
            self._save([self._exam(30)])
        self._post(self.center, amount="2", granter_name="Vüsalə Məmmədova", note="əmr", evidence=_pdf("q.pdf"))
        (entry,) = self._concessions()
        self.assertTrue(entry.evidence)
