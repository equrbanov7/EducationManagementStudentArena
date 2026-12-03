"""``seed_certified_it_courses_20261203`` — dry-run yazmır, apply 6 kurs qurur, təkrar idempotentdir, undo silir."""

from __future__ import annotations

from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.courses.certificates import eligibility
from apps.courses.it_catalog import COURSES
from apps.courses.management.commands.seed_certified_it_courses_20261203 import MARK, shuffled_options
from apps.courses.models import Course, CourseMembership
from apps.courses.video_embed import embed_for
from apps.exams.models import Exam, ExamQuestionOption

from .test_subject_share_oversight_2026_12_01 import _CatalogBase

User = get_user_model()


class SeedItCoursesTest(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.admin = User.objects.create_superuser("it_seed_admin", "it_seed_admin@example.com", "pw")
        self.rim = self._staff("it_seed_rim", "ikt_rehber", None)

    def _run(self, *extra):
        out = StringIO()
        call_command(
            "seed_certified_it_courses_20261203", "--org", self.org.slug, "--actor", "it_seed_admin", *extra, stdout=out
        )
        return out.getvalue()

    def _seeded(self):
        return Course.objects.filter(organization=self.org, settings__has_key=MARK)

    def test_catalog_is_well_formed(self):
        self.assertEqual(len(COURSES), 6)
        for spec in COURSES:
            self.assertGreaterEqual(len(spec["exam"]["questions"]), 20, spec["key"])
            self.assertEqual(len(spec["topics"]), 6, spec["key"])
            for text, options, correct in spec["exam"]["questions"]:
                self.assertEqual(len(options), 4, text)
                self.assertEqual(len(set(options)), 4, text)
                self.assertIn(correct, range(4))
            for topic in spec["topics"]:
                for _title, url, _desc in topic["videos"]:
                    self.assertIsNotNone(embed_for(url), url)

    def test_correct_answers_are_spread_across_labels(self):
        positions = set()
        for spec in COURSES:
            for text, options, correct in spec["exam"]["questions"]:
                pairs = shuffled_options(text, options, correct)
                positions.add([is_correct for _text, is_correct in pairs].index(True))
        self.assertEqual(positions, {0, 1, 2, 3})

    def test_dry_run_apply_idempotent_undo(self):
        self.assertIn("mode=dry_run", self._run())
        self.assertFalse(self._seeded().exists())

        output = self._run("--apply")
        self.assertIn("courses_created=6", output)
        courses = list(self._seeded())
        self.assertEqual(len(courses), 6)
        for course in courses:
            self.assertEqual(course.owner_id, self.rim.pk)
            self.assertEqual(course.status, "published")
            self.assertTrue(course.is_university_wide)
            self.assertTrue(course.certificate_enabled)
            self.assertEqual(eligibility.certificate_exam_problem(course), "")
            exam = course.certificate_exam
            self.assertEqual(exam.exam_type, "test")
            self.assertEqual(exam.random_question_count, 15)
            self.assertEqual(exam.questions.count(), 20)
            self.assertEqual(course.topics.count(), 6)
            self.assertTrue(course.cover_image.name.endswith(".png"), course.cover_image.name)
        self.assertEqual(
            ExamQuestionOption.objects.filter(question__exam__course__in=courses, is_correct=True).count(), 120
        )

        rerun = self._run("--apply")
        self.assertIn("courses_existing=6", rerun)
        self.assertIn("covers_added=0", rerun)
        self.assertEqual(self._seeded().count(), 6)

        self.assertIn("courses_deleted=6", self._run("--undo", "--apply"))
        self.assertFalse(self._seeded().exists())
        self.assertFalse(Exam.objects.filter(title__endswith="sertifikat imtahanı").exists())

    def test_student_can_join_university_course(self):
        self._run("--apply")
        course = self._seeded().first()
        self._login(self.student)
        html = self._dashboard(course).content.decode()
        self.assertIn("Sertifikat proqramına qoşul", html)
        self.client.post(f"/courses/{course.pk}/certificate/join/")
        self.assertTrue(CourseMembership.objects.filter(course=course, user=self.student, role="student").exists())

    def test_requires_superadmin_actor(self):
        with self.assertRaises(CommandError):
            call_command("seed_certified_it_courses_20261203", "--org", self.org.slug, "--actor", "it_seed_rim")

    def test_undo_keeps_course_with_members(self):
        self._run("--apply")
        course = self._seeded().first()
        CourseMembership.objects.create(course=course, user=self.student, role="student")
        output = self._run("--undo", "--apply")
        self.assertIn("courses_kept_in_use=1", output)
        self.assertIn("courses_deleted=5", output)
        self.assertTrue(Course.objects.filter(pk=course.pk).exists())
