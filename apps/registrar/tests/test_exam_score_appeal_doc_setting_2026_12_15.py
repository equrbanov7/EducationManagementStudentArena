"""Sahib 2026-12-15 — «Apellyasiya balı»nda sənəd: ayrı «Sistem tənzimləmələri» açarı, midterm + final.

Sahib: «İM işçiləri apellyasiya balı əlavə edərkən sənəd yükləmə məcburi olmasın, optional olsa da olar — midterm və
final nəticələrində. Sistem tənzimləmələrindən idarə etmək olsun; hələlik söndür, sonra məcburi edəcəyik».

* ``exam.appeal_score_document_required`` («exam» qrupu, bool, defolt SÖNDÜRÜLÜ) — yalnız bu ekranın açarı;
  Apellyasiyalar bölməsinin qərar açarı (``exam.appeal_document_required``) ona təsir etmir və əksinə;
* söndürülü: midterm və final apellyasiya balı sənədsiz yazılır; səhifə ``data-appeal-doc-required="0"``;
* yandırılı: hər ikisində sənədsiz rədd, sənədlə yazılır; səhifə ``data-appeal-doc-required="1"``;
* yazılı səbəb heç birində məcburi deyil; finalda apellyasiyanı edən müəllimin adı MƏCBURİDİR (siyahıdan və ya «Digər»
  ilə əl yazısı) və yalnız qeyd olunur; midtermdə modal yoxdur — ad da istənmir (sahib 2026-12-15).

Testlər ``RUNTIME_SETTINGS_ENABLED=True`` + LocMem keşi ilə əsl açarı (``RuntimeSetting`` sətri) oxuyur.
"""

from __future__ import annotations

from decimal import Decimal

from django.apps import apps as django_apps
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from apps.registrar import exam_score_assessment as rules
from apps.registrar import exam_score_entry as service
from apps.registrar import exam_score_sheets as sheets
from apps.registrar.models import ExamAssessment, ExamScoreEntry, ExamScoreEntryKind
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture, _pdf
from core import runtime_settings
from core import runtime_settings_appeals as appeal_settings
from core.rls import bypass_rls

INT = "10.0.2.50"
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "appeal-score-doc"}}
SCORE_KEY = "exam.appeal_score_document_required"
DECISION_KEY = "exam.appeal_document_required"
ASSESSMENTS = (ExamAssessment.MIDTERM, ExamAssessment.FINAL)


class AppealScoreDocumentSpecTest(TestCase):
    def test_spec_is_a_separate_exam_bool_default_off(self):
        spec = runtime_settings.SPECS[SCORE_KEY]
        self.assertEqual((spec.group, spec.kind, spec.default()), ("exam", "bool", False))
        self.assertFalse(spec.hidden)
        self.assertIn("midterm və final", str(spec.label))
        self.assertIn(DECISION_KEY, runtime_settings.SPECS)  # Apellyasiyalar bölməsinin açarı qalır
        self.assertEqual(appeal_settings.KEY_SCORE_DOCUMENT_REQUIRED, SCORE_KEY)

    def test_off_when_runtime_settings_disabled(self):
        self.assertFalse(rules.appeal_document_required())


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, RUNTIME_SETTINGS_ENABLED=True, CACHES=LOCMEM)
class AppealScoreDocumentSettingTest(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("asd")

    def setUp(self):
        runtime_settings.invalidate()
        self.addCleanup(runtime_settings.invalidate)

    # ── köməkçilər ────────────────────────────────────────────────────────────
    def _set(self, key, value):
        django_apps.get_model("accounts", "RuntimeSetting").objects.update_or_create(key=key, defaults={"value": value})
        runtime_settings.invalidate()

    def _save(self, user, rows, *, assessment, evidence=None):
        sheet = sheets.create_sheet(
            offering=self.offering,
            by_user=user,
            assessment=assessment,
            question_maxes=[30] if assessment == ExamAssessment.MIDTERM else [50],
            evidence=evidence,
        )
        return service.save_roster_scores(offering=self.offering, rows=rows, by_user=user, sheet=sheet)

    def _appeal(self, score, *, note="Apellyasiya ərizəsi №3"):
        return {
            "enrollment_id": str(self.enrollments[0].pk),
            "score": score,
            "question_scores": None,
            "kind": ExamScoreEntryKind.APPEAL,
            "appeal_cell": True,
            "teacher_name": "Aygün Məmmədova",  # midtermdə nəzərə alınmır
            "note": note,
        }

    def _appeal_entries(self):
        return ExamScoreEntry.objects.filter(kind=ExamScoreEntryKind.APPEAL)

    def _page(self, assessment):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(self.staff)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client.get(
            reverse("accounts:profile"),
            {"section": "exam-score-entry", "ese_offering": str(self.offering.id), "ese_assessment": assessment},
        )

    # ── açarlar bir-birindən asılı deyil ─────────────────────────────────────
    def test_decision_key_does_not_drive_the_score_screen(self):
        self._set(DECISION_KEY, True)
        self.assertTrue(appeal_settings.appeal_document_required())
        self.assertFalse(rules.appeal_document_required())
        self._set(SCORE_KEY, True)
        self._set(DECISION_KEY, False)
        self.assertTrue(rules.appeal_document_required())
        self.assertFalse(appeal_settings.appeal_document_required())

    # ── söndürülü (defolt): midterm + final sənədsiz ─────────────────────────
    def test_off_appeal_score_saves_without_document_on_midterm_and_final(self):
        self._set(DECISION_KEY, True)  # qərar açarı yandırılı olsa belə bu ekrana təsir etmir
        for assessment in ASSESSMENTS:
            with self.subTest(assessment=assessment), bypass_rls():
                ExamScoreEntry.objects.all().delete()
                result = self._save(self.staff, [self._appeal("20")], assessment=assessment)
                self.assertEqual((result["written"], result["failed"]), (1, 0), result)
                entry = self._appeal_entries().get()
                self.assertEqual((entry.assessment, entry.new_score), (assessment, Decimal("20")))
                self.assertFalse(entry.evidence)

    def test_reason_is_optional_on_both(self):
        for assessment in ASSESSMENTS:
            with self.subTest(assessment=assessment), bypass_rls():
                ExamScoreEntry.objects.all().delete()
                result = self._save(self.staff, [self._appeal("20", note=" ")], assessment=assessment)
                self.assertEqual((result["written"], result["failed"]), (1, 0), result)
                entry = self._appeal_entries().get()
                # Kim, nə vaxt, köhnə → yeni yenə yazılır; yalnız mətn tələb olunmur.
                self.assertEqual((entry.entered_by_id, entry.new_score, entry.note), (self.staff.pk, Decimal("20"), ""))
                final = assessment == ExamAssessment.FINAL
                self.assertEqual(entry.decided_by_name, "Aygün Məmmədova" if final else "")

    def test_teacher_name_is_required_on_final_only(self):
        with bypass_rls():
            for name in ("", "  ", "Ay"):
                refused = self._post_appeal(ExamAssessment.FINAL, appeal_teacher_name=name, appeal_note="Qərar")
                self.assertEqual((refused["written"], refused["failed"]), (0, 1), refused)
                self.assertIn("adını, soyadını yazın", refused["errors"][0][1])
            self.assertFalse(self._appeal_entries().exists())
            self.assertEqual(self._post_appeal(ExamAssessment.MIDTERM)["written"], 1)

    # ── finalın modalı: müəllim adı yalnız qeyd ──────────────────────────────
    def _post_appeal(self, assessment, **fields):
        pk = str(self.enrollments[0].pk)
        post = {f"appeal__{pk}": "20", **{f"{name}__{pk}": value for name, value in fields.items()}}
        return self._save(self.staff, service.exam_score_appeal.appeal_rows(post), assessment=assessment)

    def test_final_records_the_teacher_and_notifies_nobody(self):
        from apps.notifications.models import InAppNotification

        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            result = self._post_appeal(
                ExamAssessment.FINAL, appeal_teacher=str(self.teacher.pk), appeal_note="Komissiya qərarı"
            )
            self.assertEqual((result["written"], result["failed"]), (1, 0), result)
            entry = self._appeal_entries().get()
        name = self.teacher.get_full_name() or self.teacher.username
        self.assertEqual((entry.decided_by_id, entry.decided_by_name), (self.teacher.pk, name))
        self.assertEqual(entry.note, "Komissiya qərarı")
        with bypass_rls():
            self.assertFalse(InAppNotification.objects.exists())
        self.assertContains(self._page(ExamAssessment.FINAL), f"müəllim: {name}")

    def test_final_accepts_a_typed_name_and_rejects_an_unknown_id(self):
        with bypass_rls():
            refused = self._post_appeal(
                ExamAssessment.FINAL, appeal_teacher="999999999", appeal_note="Komissiya qərarı"
            )
            self.assertEqual((refused["written"], refused["failed"]), (0, 1), refused)
            self.assertFalse(self._appeal_entries().exists())
            result = self._post_appeal(
                ExamAssessment.FINAL, appeal_teacher_name="  Aygün   Məmmədova ", appeal_note="Komissiya qərarı"
            )
            self.assertEqual(result["written"], 1, result)
            entry = self._appeal_entries().get()
        self.assertEqual((entry.decided_by_id, entry.decided_by_name), (None, "Aygün Məmmədova"))

    def test_modal_is_rendered_on_final_only(self):
        for assessment in ASSESSMENTS:
            with self.subTest(assessment=assessment):
                html = self._page(assessment).content.decode()
                final = assessment == ExamAssessment.FINAL
                self.assertEqual("data-ese-appeal-cell" in html, final)
                self.assertEqual("eseRetakeAppealDialog" in html, final)
                self.assertEqual('name="appeal_teacher__' in html, final)
                self.assertIn('name="appeal__', html)

    # ── yandırılı: midterm + final sənəd məcburi ─────────────────────────────
    def test_on_appeal_score_needs_document_on_midterm_and_final(self):
        self._set(SCORE_KEY, True)
        for assessment in ASSESSMENTS:
            with self.subTest(assessment=assessment), bypass_rls():
                ExamScoreEntry.objects.all().delete()
                refused = self._save(self.staff, [self._appeal("20")], assessment=assessment)
                self.assertEqual(refused["written"], 0, refused)
                self.assertIn("apellyasiya sənədi", refused["errors"][0][1])
                self.assertFalse(self._appeal_entries().exists())
                written = self._save(self.staff, [self._appeal("20")], assessment=assessment, evidence=_pdf())
                self.assertEqual((written["written"], written["failed"]), (1, 0), written)
                self.assertEqual(self._appeal_entries().get().assessment, assessment)

    # ── səhifə: dialoqun açarı ───────────────────────────────────────────────
    def test_page_flag_follows_the_setting_on_midterm_and_final(self):
        for value, flag in ((False, "0"), (True, "1")):
            self._set(SCORE_KEY, value)
            for assessment in ASSESSMENTS:
                with self.subTest(setting=value, assessment=assessment):
                    response = self._page(assessment)
                    self.assertEqual(response.status_code, 200)
                    self.assertContains(response, f'data-assessment="{assessment}"')
                    self.assertContains(response, f'data-appeal-doc-required="{flag}"')
                    self.assertContains(response, "data-ese-just-file")  # sənəd sahəsi hər iki halda var
                    self.assertContains(response, "data-ese-file-opt")
