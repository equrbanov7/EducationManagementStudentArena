"""QA 2026-12-19 (agent F) — apellyasiya axınında tapılan xətalar.

* B1: yaratma xəta mesajları açar-msgid idi və kataloqlarda əlaqəsiz tərcümələr alırdı («Şəkil təyin edilməyib»).
* B4: təkcavablı sualda «A və B ikisi də düzgündür» açar düzəlişi heç kimə bal vermirdi.
* B5: mesajdakı sual nömrəsi tələbənin qarışıq sırası yox, bankdakı ``order`` idi.
* B3: dəyişməyən qərarın təkrar saxlanması yenidən qərar sayılırdı.
* B6: açar düzəlişi ilə bal alan sual tələbəyə «Rədd edildi» görünürdü.
"""

from __future__ import annotations

from datetime import timedelta
from types import SimpleNamespace

from django.core.exceptions import ValidationError
from django.urls import reverse
from django.utils import timezone, translation

from apps.appeals.constants import APPEAL_ITEM_STATUS_ACCEPTED, APPEAL_TYPE_WRONG_ANSWER_KEY
from apps.appeals.models import AppealItem
from apps.appeals.services import create_appeal, reject_appeal_item
from apps.appeals.services.numbering import student_question_no
from apps.appeals.tests.test_key_correction_2026_10_13 import COMMENT, _KeyFixSetup
from apps.appeals.views.teacher.endpoints import _unchanged

_AJAX = {"HTTP_X_REQUESTED_WITH": "XMLHttpRequest"}


class MultiOptionKeyCorrectionTests(_KeyFixSetup):
    def test_single_answer_question_credits_everyone_who_picked_any_new_correct_option(self):
        correction = self._apply([self.q1_a.id, self.q1_b.id])
        # Müraciət edən və peer B seçib → bal alır; peer_ok A seçib (köhnə açarla onsuz da düz) → dəyişmir.
        self.assertEqual(correction.credited_count, 2)
        credited = set(correction.credits.values_list("attempt_id", flat=True))
        self.assertEqual(credited, {self.attempt.id, self.peer_attempt.id})

    def test_multiple_answer_question_still_needs_the_exact_set(self):
        self.q1.answer_mode = "multiple"
        self.q1.save(update_fields=["answer_mode"])
        correction = self._apply([self.q1_a.id, self.q1_b.id])
        self.assertEqual(correction.credited_count, 0)


class CreationMessagesTests(_KeyFixSetup):
    def test_empty_selection_message_is_real_text(self):
        with translation.override("az"), self.assertRaises(ValidationError) as ctx:
            create_appeal(attempt=self.peer_attempt, student=self.peer, items=[])
        self.assertEqual(ctx.exception.messages[0], "Apellyasiya üçün ən azı bir sual seçin.")

    def test_bad_type_message_is_not_an_email_error(self):
        items = [{"question_id": self.q1.id, "appeal_type": "nonsense", "comment": COMMENT}]
        with translation.override("az"), self.assertRaises(ValidationError) as ctx:
            create_appeal(attempt=self.peer_attempt, student=self.peer, items=items)
        self.assertEqual(ctx.exception.messages[0], "Apellyasiyanın səbəb növünü seçin.")

    def test_duplicate_appeal_names_the_students_own_question_number(self):
        # Bankdakı sıra 7-dir, tələbənin ekranında isə bu sual 1-cidir (ilk çatdırılan cavab).
        self.q1.order = 7
        self.q1.save(update_fields=["order"])
        self.assertEqual(student_question_no(self.attempt.id, self.q1.id), 1)
        self.assertEqual(student_question_no(self.attempt.id, self.q2.id), 2)
        items = [{"question_id": self.q1.id, "appeal_type": APPEAL_TYPE_WRONG_ANSWER_KEY, "comment": COMMENT}]
        with translation.override("az"), self.assertRaises(ValidationError) as ctx:
            create_appeal(attempt=self.attempt, student=self.student, items=items)
        self.assertIn("1 nömrəli sual", ctx.exception.messages[0])


class UnchangedDecisionTests(_KeyFixSetup):
    def test_same_status_and_text_is_unchanged(self):
        item = SimpleNamespace(status=APPEAL_ITEM_STATUS_ACCEPTED, reviewer_response="Haqlıdır ")
        self.assertTrue(_unchanged(item, "accept", "Haqlıdır"))
        self.assertFalse(_unchanged(item, "reject", "Haqlıdır"))
        self.assertFalse(_unchanged(item, "accept", "Başqa izah"))


class KeyCreditShownToStudentTests(_KeyFixSetup):
    def test_rejected_item_with_key_credit_is_not_shown_as_rejected(self):
        with self.captureOnCommitCallbacks(execute=True):
            reject_appeal_item(self.item, reviewer=self.head, response_text="Açar düzdür.")
        AppealItem.objects.filter(pk=self.item.pk).update(resolved_at=timezone.now() - timedelta(minutes=10))
        self.item.refresh_from_db()
        self._apply()
        response = self._client(self.student).get(
            reverse("appeals:appeal_detail", args=[self.item.appeal_id]) + "?fragment=1", **_AJAX
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Açar düzəldildi — bal verildi")
