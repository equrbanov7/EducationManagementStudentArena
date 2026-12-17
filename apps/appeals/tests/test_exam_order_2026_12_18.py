"""Sahib 2026-12-18 — apellyasiya ekranları variantları tələbənin imtahanda gördüyü sıra və hərflə göstərir;
yalnız-oxu ``scripts/prod_ops/appeal_answer_probe.py`` işləyir (bax apps/exams/tests/test_exam_order_and_timer_drop_2026_12_18.py).
"""

import contextlib
import io
from pathlib import Path
from unittest import mock

from django.test import override_settings

from apps.appeals.models import Appeal, AppealItem
from apps.appeals.services.key_corrections import key_option_choices
from apps.appeals.views.teacher._review_context import attach_item_comparison
from apps.audit.models import AuditLog
from apps.exams.models import ExamAnswer
from apps.exams.services.option_tokens import option_token
from apps.exams.tests.test_audit_2026_09_13_exam_integrity import LOCMEM_CACHE, _make_people
from apps.exams.tests.test_exam_order_and_timer_drop_2026_12_18 import _Base, _five_option_exam

PROBE = Path(__file__).resolve().parents[3] / "scripts" / "prod_ops" / "appeal_answer_probe.py"


@override_settings(CACHES=LOCMEM_CACHE)
class AppealExamOrderTests(_Base):
    @classmethod
    def setUpTestData(cls):
        cls.org, cls.teacher, cls.student = _make_people("apl1218")
        cls.exam, cls.question = _five_option_exam(cls.org, cls.teacher)

    def test_appeal_key_choices_follow_the_same_order(self):
        client, attempt, url = self.open(self.student, self.exam)
        cards = self.exam_cards(client, url, self.question)
        answer = ExamAnswer.objects.select_related("question").get(attempt=attempt, question=self.question)
        choices = key_option_choices(answer, self.question)
        self.assertEqual([option_token(attempt.id, c["id"]) for c in choices], [t for t, _l in cards])
        self.assertEqual([c["label"] for c in choices], list("ABCDE"))
        # Cavab yoxdursa (cəhdsiz) — müəllif sırası və bazadakı hərf qalır.
        plain = key_option_choices(None, self.question)
        self.assertEqual([c["label"] for c in plain], list("ABCDE"))
        self.assertEqual([c["text"] for c in plain], [f"mətn-{label}" for label in "ABCDE"])

    def test_review_comparison_and_key_form_share_letters(self):
        client, attempt, url = self.open(self.student, self.exam)
        cards = self.exam_cards(client, url, self.question)
        token_b = next(token for token, letter in cards if letter == "B")
        self.autosave(client, url, attempt, self.question, token_b)
        answer = ExamAnswer.objects.select_related("question").get(attempt=attempt, question=self.question)
        appeal = Appeal.objects.create(attempt=attempt, exam=self.exam, student=self.student, organization=self.org)
        item = AppealItem.objects.create(appeal=appeal, question=self.question, answer=answer, comment="x" * 20)
        item.answer = answer
        attach_item_comparison([item], is_test=True, can_decide=True)
        self.assertEqual([o.label for o in item.delivered.options], list("ABCDE"))
        self.assertEqual([option_token(attempt.id, o.id) for o in item.delivered.options], [t for t, _l in cards])
        self.assertEqual(next(o.label for o in item.delivered.options if o.is_selected), "B")
        self.assertEqual(
            [(c["id"], c["label"]) for c in item.key_choices], [(o.id, o.label) for o in item.delivered.options]
        )

    def test_appeal_answer_probe_is_read_only_and_marks_key_and_stored_answer(self):
        client, attempt, url = self.open(self.student, self.exam)
        cards = self.exam_cards(client, url, self.question)
        token_d = next(token for token, letter in cards if letter == "D")
        self.autosave(client, url, attempt, self.question, token_d)
        answer = ExamAnswer.objects.get(attempt=attempt, question=self.question)
        appeal = Appeal.objects.create(attempt=attempt, exam=self.exam, student=self.student, organization=self.org)
        AppealItem.objects.create(appeal=appeal, question=self.question, answer=answer, comment="seçmədiyim variant")
        before = (AuditLog.objects.count(), ExamAnswer.objects.get(pk=answer.pk).updated_at)
        out = io.StringIO()
        with mock.patch.dict("os.environ", {"PROBE_STUDENTS": f"{appeal.pk}, 999999"}):
            with contextlib.redirect_stdout(out):
                exec(compile(PROBE.read_text(encoding="utf-8"), str(PROBE), "exec"), {"__name__": "__probe__"})
        text = out.getvalue()
        self.assertIn(f"=== appeal={appeal.pk}", text)
        self.assertIn("appeal=999999: TAPILMADI", text)
        self.assertIn(f"attempt={attempt.pk}", text)
        stored_line = next(line for line in text.splitlines() if "SAXLANMIŞ CAVAB" in line)
        self.assertTrue(stored_line.strip().startswith("D |"), stored_line)
        self.assertEqual(sum("AÇAR" in line for line in text.splitlines()), 1)
        self.assertEqual(before, (AuditLog.objects.count(), ExamAnswer.objects.get(pk=answer.pk).updated_at))
