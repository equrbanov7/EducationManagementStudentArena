"""Sual bankı: 403-ə aparan əməl düyməsi göstərilmir (sahib 2026-12-22).

İmtahan mərkəzi başqa müəllimin bankını OXUYUR (``accessible_banks``), amma mutasiya endpoint-ləri
(``_ensure_bank_mutation_allowed`` → ``_can_mutate_bank``) onu 403 ilə rədd edir. Səhifə əvvəl «Sual əlavə et»,
«Toplu əlavə», kartda «Redaktə / Deaktiv et / Sil» və toplu əməl zolağını hamıya göstərirdi. İndi düymələr EYNİ qapı
ilə (``qm_can_mutate``) açılır: oxuyan sualları görür, düymələri görmür; sahib hamısını görür.
"""

from django.test import TestCase
from django.urls import reverse

from apps.exams.models import BankQuestion, QuestionBank
from apps.exams.tests.test_question_submission import _Base

#: Mutasiya nişanları — hər biri 403 verən endpoint-ə və ya POST əməlinə aparır.
MUTATING_MARKERS = (
    "js-open-question-form-modal",  # tək əlavə + kartda redaktə (modal)
    "js-single-question-action",  # kartda aktiv/deaktiv
    "js-open-delete-modal",  # kartda sil
    "js-bulk-action-btn",  # toplu əməl zolağı
    'class="question-checkbox',  # seçim qutusu (toplu əməl üçün)
    "js-delete-language",  # dil üzrə sil
)


class QuestionBankReadonlyButtonsTest(_Base, TestCase):
    def setUp(self):
        super().setUp()
        self.bank = QuestionBank.objects.create(
            name="QM RO Bank", organization=self.org, created_by=self.teacher, is_shared=False
        )
        self.question = BankQuestion.objects.create(bank=self.bank, text="Yalnız-oxu sualı", question_type="test")
        self.url = reverse("exams:question_bank_detail", kwargs={"bank_id": self.bank.id})
        self.add_url = reverse("exams:bank_question_add", kwargs={"bank_id": self.bank.id})
        self.bulk_url = reverse("exams:question_bank_bulk_add", kwargs={"bank_id": self.bank.id})
        self.edit_url = reverse("exams:bank_question_edit", args=[self.bank.id, self.question.id])

    def _get(self, user, **params):
        response = self._client_for(user).get(self.url, params)
        self.assertEqual(response.status_code, 200)
        return response

    def test_reader_sees_questions_but_no_mutating_controls(self):
        response = self._get(self.exam_center, language="az")
        self.assertFalse(response.context["qm_can_mutate"])
        self.assertContains(response, "Yalnız-oxu sualı")
        html = response.content.decode()
        for marker in MUTATING_MARKERS:
            self.assertNotIn(marker, html, marker)
        for url in (self.add_url, self.bulk_url, self.edit_url):
            self.assertNotIn(url, html, url)

    def test_reader_hidden_controls_really_lead_to_403(self):
        """Gizlədilən düymələrin hədəfi həqiqətən bağlıdır — gizlətmə girişi dəyişmir."""
        client = self._client_for(self.exam_center)
        self.assertEqual(client.get(self.add_url, {"modal": "1"}).status_code, 403)
        self.assertEqual(client.post(self.url, {"bulk_action": "deactivate"}).status_code, 403)

    def test_owner_sees_every_control(self):
        response = self._get(self.teacher, language="az")
        self.assertTrue(response.context["qm_can_mutate"])
        html = response.content.decode()
        for marker in MUTATING_MARKERS:
            self.assertIn(marker, html, marker)
        for url in (self.add_url, self.bulk_url, self.edit_url):
            self.assertIn(url, html, url)
