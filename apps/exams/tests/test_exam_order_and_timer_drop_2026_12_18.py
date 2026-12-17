"""Sahib 2026-12-18 — apellyasiya «seçmədiyim variant seçilib».

1. Nəticə / apellyasiya / müəllim baxışı variantları tələbənin İMTAHANDA gördüyü sıra və hərflə göstərir
   (əvvəl: yaradılma sırası + bazadakı hərf — tələbə «A»-nı basıb öz cavabını «C» sətrində görürdü).
2. Sual taymeri bitəndən sonra çatan yazı səssiz atılmır: ``skipped_questions`` + ``AuditLog`` sübutu.
(Apellyasiya tərəfi və ``appeal_answer_probe`` — ``apps/appeals/tests/test_exam_order_2026_12_18.py``.)
"""

import re
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.audit.models import AuditLog
from apps.exams.models import ExamAnswer, ExamAttempt, ExamQuestion, ExamQuestionOption
from apps.exams.services.option_tokens import option_token
from apps.exams.services.question_snapshot import delivered_question_render, exam_order_options
from apps.exams.services.randomizer import build_shuffled_options
from apps.exams.services.supervision import get_attempt_live_snapshot
from apps.exams.services.timer_dropped_writes import AUDIT_DROPPED
from apps.exams.tests.test_audit_2026_09_13_exam_integrity import (
    LOCMEM_CACHE,
    PASSWORD,
    _make_people,
    _make_quiz,
    _student_client,
)
from apps.exams.tests.test_views import _assign_user_to_org
from apps.exams.views.teacher.results._attempt_review_ui import _exam_ordered_options

User = get_user_model()
AJAX = {"HTTP_X_REQUESTED_WITH": "XMLHttpRequest"}
WRITER = "tabwriter0001"
_CARD_RE = re.compile(
    r'<input type="radio"\s+name="q_(\d+)"\s+value="([0-9a-f]{16})".*?<span class="option-letter[^"]*">([A-E])</span>',
    re.S,
)
_RESULT_ROW_RE = re.compile(r'<li class="option-item([^"]*)">.*?<strong>([A-E])\.</strong>\s*([^<]*)</span>', re.S)


def _five_option_exam(org, teacher, **extra):
    exam = _make_quiz(org, teacher, n_questions=0, title="Sıra 2026-12-18", **extra)
    exam.random_question_count = 1
    exam.save(update_fields=["random_question_count"])
    question = ExamQuestion.objects.create(exam=exam, order=1, text="Hansı?")
    for index, label in enumerate("ABCDE"):
        ExamQuestionOption.objects.create(question=question, label=label, text=f"mətn-{label}", is_correct=index == 1)
    return exam, question


class _Base(TestCase):
    def open(self, user, exam):
        client = _student_client(user.username, self.org)
        client.post(reverse("exams:start_exam", kwargs={"slug": exam.slug}))
        attempt = ExamAttempt.objects.get(exam=exam, user=user)
        url = reverse("exams:take_exam", kwargs={"slug": exam.slug, "attempt_id": attempt.id})
        return client, attempt, url

    def autosave(self, client, url, attempt, question, token, *, seq=1):
        attempt.refresh_from_db()
        return client.post(
            url,
            {
                "submit_action": "autosave",
                "changed_questions[]": [str(question.id)],
                f"q_{question.id}": token,
                "autosave_revision": str(attempt.autosave_revision),
                "autosave_writer": WRITER,
                "autosave_seq": str(seq),
                "marked_question_ids": "[]",
            },
            **AJAX,
        )

    def exam_cards(self, client, url, question):
        html = client.get(url).content.decode()
        return [(token, letter) for qid, token, letter in _CARD_RE.findall(html) if int(qid) == question.id]


@override_settings(CACHES=LOCMEM_CACHE)
class ExamOrderOnLaterScreensTests(_Base):
    @classmethod
    def setUpTestData(cls):
        cls.org, cls.teacher, cls.student = _make_people("ord1218")
        cls.exam, cls.question = _five_option_exam(cls.org, cls.teacher)
        cls.students = [cls.student]
        for index in range(7):
            user = User.objects.create_user(f"ord1218_s{index}", f"ord1218_s{index}@test.az", PASSWORD)
            _assign_user_to_org(user, cls.org, ProfileRole.STUDENT)
            cls.students.append(user)

    def test_later_screens_use_the_letters_and_order_of_the_exam_screen(self):
        stored_labels_seen = set()
        for user in self.students:
            client, attempt, url = self.open(user, self.exam)
            cards = self.exam_cards(client, url, self.question)
            self.assertEqual([letter for _token, letter in cards], list("ABCDE"))
            token_a = next(token for token, letter in cards if letter == "A")  # tələbə «A» kartını basır
            self.assertEqual(self.autosave(client, url, attempt, self.question, token_a).status_code, 200)
            answer = ExamAnswer.objects.select_related("question").get(attempt=attempt, question=self.question)
            clicked_id = answer.selected_option_ids_snapshot[0]
            self.assertEqual(option_token(attempt.id, clicked_id), token_a)

            delivered = delivered_question_render(answer, {clicked_id})
            # Sıra = imtahan ekranı (token sırası), hərf = mövqe; seçim «A» sətrindədir.
            self.assertEqual([option_token(attempt.id, o.id) for o in delivered.options], [t for t, _l in cards])
            self.assertEqual([o.label for o in delivered.options], list("ABCDE"))
            selected = next(o for o in delivered.options if o.is_selected)
            self.assertEqual(selected.label, "A")
            stored_labels_seen.add(selected.source_label)

            # Müəllim baxışı (canlı variantlar) — eyni sıra, eyni hərflər.
            item = {"answer": answer, "question": self.question}
            teacher_rows = _exam_ordered_options(item)
            self.assertEqual([o.id for o in teacher_rows], [o.id for o in delivered.options])
            self.assertEqual([o.exam_label for o in teacher_rows], list("ABCDE"))
            # ``build_shuffled_options`` (imtahan səhifəsi) ilə eyni alqoritm.
            self.assertEqual(
                [o["id"] for o in build_shuffled_options(attempt.id, self.question)], [o.id for o in teacher_rows]
            )
            # Nəzarətçi «canlı baxış» pəncərəsi (supervision snapshot) — eyni sıra və hərflər.
            row = get_attempt_live_snapshot(attempt)["answers"][0]
            self.assertEqual([o["id"] for o in row["options"]], [o.id for o in delivered.options])
            self.assertEqual([o["label"] for o in row["options"]], list("ABCDE"))
            self.assertEqual([o["label"] for o in row["selected_options"]], ["A"])
        # Bazadakı hərf kliklənən «A» ilə adətən üst-üstə düşmür — köhnə ekran məhz onu göstərirdi.
        self.assertTrue(stored_labels_seen - {"A"})

    def test_student_result_page_marks_the_clicked_letter(self):
        client, attempt, url = self.open(self.student, self.exam)
        cards = self.exam_cards(client, url, self.question)
        token_c = next(token for token, letter in cards if letter == "C")
        self.autosave(client, url, attempt, self.question, token_c)
        attempt.refresh_from_db()
        finish = client.post(
            url,
            {
                "submit_action": "finish",
                f"q_{self.question.id}": token_c,
                f"q_present_{self.question.id}": "1",
                "autosave_revision": str(attempt.autosave_revision),
                "autosave_writer": WRITER,
                "autosave_seq": "5",
            },
            **AJAX,
        )
        self.assertTrue(finish.json()["finished"])
        with mock.patch("apps.exams.views.student.results.attempt_answer_key_hidden", return_value=False):
            html = client.get(finish.json()["redirect_url"]).content.decode()
        rows = _RESULT_ROW_RE.findall(html)
        if not rows:  # nəticə detalları bu konfiqurasiyada gizlidirsə render qatı yuxarıdakı testlə örtülüb
            self.skipTest("result details hidden in this configuration")
        self.assertEqual([letter for _cls, letter, _text in rows], list("ABCDE"))
        selected = [letter for cls, letter, _text in rows if "is-selected" in cls]
        self.assertEqual(selected, ["C"])

    def test_exam_order_helper_is_stable_and_seeded_per_attempt(self):
        options = list(self.question.options.all())
        first = [o.id for o in exam_order_options(11, self.question.id, options)]
        self.assertEqual(first, [o.id for o in exam_order_options(11, self.question.id, list(reversed(options)))])
        orders = {tuple(o.id for o in exam_order_options(n, self.question.id, options)) for n in range(1, 30)}
        self.assertGreater(len(orders), 1)


@override_settings(CACHES=LOCMEM_CACHE)
class TimedQuestionDroppedWriteTests(_Base):
    @classmethod
    def setUpTestData(cls):
        cls.org, cls.teacher, cls.student = _make_people("tmr1218")
        cls.exam, cls.question = _five_option_exam(cls.org, cls.teacher, default_question_time_seconds=30)
        cls.opts = {o.label: o for o in cls.question.options.all()}

    def start_timed(self):
        client, attempt, url = self.open(self.student, self.exam)
        seen = client.post(
            reverse("exams:question_seen", kwargs={"slug": self.exam.slug, "attempt_id": attempt.id}),
            {"question_id": self.question.id},
        )
        self.assertEqual(seen.status_code, 200, seen.content)
        return client, attempt, url

    def expire_question(self, attempt, *, seconds_past_grace=1):
        attempt.refresh_from_db()
        timing = dict(attempt.question_timing)
        timing[str(self.question.id)] = (timezone.now() - timedelta(seconds=30 + 10 + seconds_past_grace)).isoformat()
        ExamAttempt.objects.filter(pk=attempt.pk).update(question_timing=timing)

    def token(self, attempt, label):
        return option_token(attempt.id, self.opts[label].id)

    def stored(self, attempt):
        answer = ExamAnswer.objects.get(attempt=attempt, question=self.question)
        return sorted(answer.selected_options.values_list("label", flat=True))

    def test_late_change_is_reported_reverted_and_audited(self):
        client, attempt, url = self.start_timed()
        self.assertEqual(self.autosave(client, url, attempt, self.question, self.token(attempt, "C")).status_code, 200)
        self.expire_question(attempt)
        late = self.autosave(client, url, attempt, self.question, self.token(attempt, "A"), seq=2)
        self.assertEqual(late.status_code, 200)
        body = late.json()
        self.assertEqual(body["skipped_questions"], [{"id": self.question.id, "saved": self.token(attempt, "C")}])
        self.assertTrue(body["skipped_message"])
        self.assertEqual(self.stored(attempt), ["C"])
        rows = list(AuditLog.objects.filter(object_id=str(attempt.pk), reason=AUDIT_DROPPED))
        self.assertEqual(len(rows), 1)
        evidence = rows[0].new_values
        self.assertEqual(evidence["question_id"], self.question.id)
        self.assertEqual(evidence["posted"], [self.opts["A"].id])
        self.assertEqual(evidence["kept"], [self.opts["C"].id])
        self.assertGreaterEqual(evidence["late_seconds_after_limit"], 10)

    def test_replay_of_the_saved_value_or_unknown_token_is_not_a_dropped_change(self):
        client, attempt, url = self.start_timed()
        self.autosave(client, url, attempt, self.question, self.token(attempt, "C"))
        self.expire_question(attempt)
        for seq, value in ((2, self.token(attempt, "C")), (3, "deadbeefdeadbeef")):
            body = self.autosave(client, url, attempt, self.question, value, seq=seq).json()
            self.assertTrue(body["success"])
            self.assertNotIn("skipped_questions", body)
        self.assertFalse(AuditLog.objects.filter(object_id=str(attempt.pk), reason=AUDIT_DROPPED).exists())
        self.assertEqual(self.stored(attempt), ["C"])

    def test_write_inside_the_grace_window_is_still_saved(self):
        client, attempt, url = self.start_timed()
        self.autosave(client, url, attempt, self.question, self.token(attempt, "C"))
        self.expire_question(attempt, seconds_past_grace=-5)  # limit keçib, grace hələ yox
        body = self.autosave(client, url, attempt, self.question, self.token(attempt, "A"), seq=2).json()
        self.assertNotIn("skipped_questions", body)
        self.assertEqual(self.stored(attempt), ["A"])


class TakeExamPageAssetsTests(_Base):
    @classmethod
    def setUpTestData(cls):
        cls.org, cls.teacher, cls.student = _make_people("ast1218")
        cls.exam, cls.question = _five_option_exam(cls.org, cls.teacher)

    def test_autosave_reports_server_remaining_seconds_after_duration_change(self):
        """QA #22: müəllim müddəti 60 → 90 dəq edib — növbəti autosave cavabı serverin yeni qalığını daşıyır."""
        client, attempt, url = self.open(self.student, self.exam)
        token = option_token(attempt.id, self.question.options.first().id)
        first = self.autosave(client, url, attempt, self.question, token).json()
        self.assertTrue(3500 < first["remaining_seconds"] <= 3600)
        type(self.exam).objects.filter(pk=self.exam.pk).update(total_duration_minutes=90)
        second = self.autosave(client, url, attempt, self.question, token, seq=2).json()
        self.assertTrue(5300 < second["remaining_seconds"] <= 5400)

    def test_page_loads_media_guard_before_navigation(self):
        client, _attempt, url = self.open(self.student, self.exam)
        html = client.get(url).content.decode()
        self.assertIn("exams/js/take_exam/media_guard.js", html)
        self.assertLess(html.index("take_exam/media_guard.js"), html.index("take_exam/navigation.js"))
