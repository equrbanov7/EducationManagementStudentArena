"""Sual bankında bölmə üzrə bal (sahib 2026-12-03).

* Bölmə balı yadda saxlananda bölmənin BÜTÜN sualları bu balı alır, başqa bölmələrə toxunulmur.
* Boş dəyər sualların balını dəyişmir.
* Bal boş göndərilən yeni sual bölmənin balını alır (sual əlavə etmə forması + mətndən sinxron).
* Forma sahəni dəyəri ilə göstərir.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.exams.models import Exam, ExamQuestion, QuestionBlock
from apps.exams.tests.test_audit_2026_09_13_backend import _login
from apps.exams.tests.test_exam_center_policy import PASSWORD, _assign_user_to_org
from apps.organizations.models import Organization
from core.constants import OrganizationType

User = get_user_model()


class BlockPointsTest(TestCase):
    def setUp(self):
        self.teacher = User.objects.create_user("bp_teacher", "bp_teacher@test.az", PASSWORD)
        self.org = Organization.objects.create(
            name="Block Points Org",
            org_type=OrganizationType.UNIVERSITY,
            owner=self.teacher,
            status="active",
            is_active=True,
        )
        _assign_user_to_org(self.teacher, self.org, ProfileRole.TEACHER, "teacher")
        self.exam = Exam.objects.create(
            author=self.teacher, title="Block Points Exam", organization=self.org, exam_type="written", is_active=True
        )
        self.block_a = QuestionBlock.objects.create(exam=self.exam, name="Blok A", order=1)
        self.block_b = QuestionBlock.objects.create(exam=self.exam, name="Blok B", order=2)
        self.a1 = ExamQuestion.objects.create(exam=self.exam, block=self.block_a, text="A sual 1", order=1, points=1)
        self.a2 = ExamQuestion.objects.create(exam=self.exam, block=self.block_a, text="A sual 2", order=2, points=3)
        self.b1 = ExamQuestion.objects.create(exam=self.exam, block=self.block_b, text="B sual 1", order=1, points=4)
        self.client = _login(self.teacher, self.org)

    def _post_bank(self, *, points_a="", points_b="", content_a=None):
        return self.client.post(
            reverse("exams:process_question_bank", args=[self.exam.slug]),
            {
                "block_name_1": "Blok A",
                "block_db_id_1": str(self.block_a.id),
                "block_content_1": content_a if content_a is not None else "1. A sual 1\n2. A sual 2",
                "block_points_1": points_a,
                "block_name_2": "Blok B",
                "block_db_id_2": str(self.block_b.id),
                "block_content_2": "1. B sual 1",
                "block_points_2": points_b,
            },
        )

    def _points(self, *questions):
        return [ExamQuestion.objects.get(pk=q.pk).points for q in questions]

    def test_block_points_update_only_that_blocks_questions(self):
        response = self._post_bank(points_a="5")
        self.assertEqual(response.status_code, 302)
        self.block_a.refresh_from_db()
        self.block_b.refresh_from_db()
        self.assertEqual(self.block_a.points, 5)
        self.assertIsNone(self.block_b.points)
        self.assertEqual(self._points(self.a1, self.a2), [5, 5])
        self.assertEqual(self._points(self.b1), [4])

    def test_block_points_apply_to_questions_synced_from_text(self):
        self._post_bank(points_a="10", content_a="1. A sual 1\n2. A sual 2\n3. A sual 3 (yeni)")
        self.assertEqual(
            list(ExamQuestion.objects.filter(block=self.block_a).order_by("order").values_list("points", flat=True)),
            [10, 10, 10],
        )

    def test_empty_value_leaves_question_points_unchanged(self):
        self.block_a.points = 7
        self.block_a.save(update_fields=["points"])
        self._post_bank(points_a="", points_b="")
        self.block_a.refresh_from_db()
        self.assertIsNone(self.block_a.points)
        self.assertEqual(self._points(self.a1, self.a2, self.b1), [1, 3, 4])

    def test_out_of_range_value_is_ignored(self):
        self._post_bank(points_a="0", points_b="101")
        self.block_a.refresh_from_db()
        self.block_b.refresh_from_db()
        self.assertIsNone(self.block_a.points)
        self.assertIsNone(self.block_b.points)
        self.assertEqual(self._points(self.a1, self.a2, self.b1), [1, 3, 4])

    def test_new_question_with_empty_points_inherits_block_points(self):
        self.block_a.points = 2
        self.block_a.save(update_fields=["points"])
        response = self.client.post(
            reverse("exams:add_exam_question", kwargs={"slug": self.exam.slug}),
            {"text": "Yeni sual bölmə balı ilə", "block": str(self.block_a.id), "points": ""},
        )
        self.assertEqual(response.status_code, 302)
        question = ExamQuestion.objects.get(text="Yeni sual bölmə balı ilə")
        self.assertEqual(question.points, 2)

    def test_new_question_explicit_points_win(self):
        self.block_a.points = 2
        self.block_a.save(update_fields=["points"])
        self.client.post(
            reverse("exams:add_exam_question", kwargs={"slug": self.exam.slug}),
            {"text": "Yeni sual öz balı ilə", "block": str(self.block_a.id), "points": "8"},
        )
        self.assertEqual(ExamQuestion.objects.get(text="Yeni sual öz balı ilə").points, 8)

    def test_new_question_without_block_points_defaults_to_one(self):
        self.client.post(
            reverse("exams:add_exam_question", kwargs={"slug": self.exam.slug}),
            {"text": "Yeni sual defolt bal", "block": str(self.block_b.id), "points": ""},
        )
        self.assertEqual(ExamQuestion.objects.get(text="Yeni sual defolt bal").points, 1)

    def test_form_renders_block_points_field_with_value(self):
        self.block_a.points = 5
        self.block_a.save(update_fields=["points"])
        response = self.client.get(reverse("exams:create_question_bank", args=[self.exam.slug]))
        self.assertEqual(response.status_code, 200)
        html = response.content.decode()
        self.assertIn('name="block_points_1"', html)
        self.assertIn('name="block_points_2"', html)
        self.assertRegex(html, r'name="block_points_1"\s+value="5"')
        self.assertRegex(html, r'name="block_points_2"\s+value=""')
        self.assertIn('"labelBlockPoints"', html)
