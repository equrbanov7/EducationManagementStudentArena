"""Sahib 2026-12-08: ``seed_pro_certified_courses_20261208`` (saxta kataloqla) və ``tidy_owner_courses_20261208``."""

from __future__ import annotations

import os
import re
import shutil
import tempfile
from decimal import Decimal
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings

from apps.assignments.models import Assignment
from apps.audit.models import AuditLog
from apps.courses.certificates import eligibility
from apps.courses.cover_art import MOTIFS, PALETTES
from apps.courses.management.commands import seed_pro_certified_courses_20261208 as seed_module
from apps.courses.management.commands import tidy_owner_courses_20261208 as tidy_module
from apps.courses.models import Course, CourseMembership
from apps.exams.models import Exam

from .test_subject_share_oversight_2026_12_01 import _CatalogBase

User = get_user_model()

#: prod-data-ops yalnız bu formatda sətirləri göstərir (açarlarda rəqəm yoxdur).
SUMMARY_LINE = re.compile(r"^(pro_courses|owner_courses): [a-z_]+=[a-z0-9_]+( [a-z_]+=[a-z0-9_]+)*$")


def _fake_course(**overrides):
    topic = {
        "title": "1. Layihənin nizamnaməsi",
        "goal": "Layihənin məqsədini və sərhədlərini müəyyən etmək.",
        "task": "Kiçik bir layihə üçün nizamnamə yazın.",
        "deliverable": "Bir səhifəlik PDF nizamnamə.",
        "rubric": [("Məqsəd aydındır", 4), ("Sərhədlər və risklər", 6)],
        "videos": [("Layihə nizamnaməsi", "https://www.youtube.com/watch?v=abcdefghijk", "Qısa izah.")],
        "links": [],
    }
    second = {
        **topic,
        "title": "2. Plan və cədvəl",
        "task": "Gantt diaqramı qurun.",
        "deliverable": "Gantt cədvəli (XLSX).",
        "rubric": [("Asılılıqlar", 5), ("Kritik yol", 5)],
        "links": [("PMI", "https://www.pmi.org/", "Rəsmi sayt.")],
    }
    questions = [(f"Sual {index}?", ["düz", "səhv 1", "səhv 2", "səhv 3"], 0) for index in range(12)]
    course = {
        "key": "fakepm",
        "area": "business",
        "title": "Saxta layihə idarəetməsi kursu",
        "track": "other",
        "certificate_title": "Project Manager",
        "pass_percent": 80,
        "description": "Saxta kurs təsviri.",
        "topics": [topic, second],
        "exam": {"title": "Saxta kurs — sertifikat imtahanı", "questions": questions},
    }
    course.update(overrides)
    return course


class _ProBase(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.admin = User.objects.create_superuser("pro_seed_admin", "pro_seed_admin@example.com", "pw")
        self.owner = self._staff("pro_owner", "ikt_rehber", None)
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        media_override = override_settings(MEDIA_ROOT=media)
        media_override.enable()
        self.addCleanup(media_override.disable)
        self.media = media

    def _call(self, command, *extra):
        out = StringIO()
        call_command(command, "--org", self.org.slug, "--actor", "pro_seed_admin", *extra, stdout=out)
        lines = out.getvalue().strip().splitlines()
        for line in lines:
            self.assertRegex(line, SUMMARY_LINE)
        return out.getvalue()


class SeedProCoursesTest(_ProBase):
    def setUp(self):
        super().setUp()
        self.spec = _fake_course()
        self._patch_catalog(self.spec)

    def _patch_catalog(self, *specs):
        patcher = mock.patch.object(seed_module, "_catalog", return_value=(specs, {"fakepm": ("kanban", "amber")}))
        patcher.start()
        self.addCleanup(patcher.stop)

    def _run(self, *extra):
        return self._call("seed_pro_certified_courses_20261208", "--owner", "pro_owner", *extra)

    def _seeded(self):
        return Course.objects.filter(organization=self.org, settings__has_key=seed_module.MARK)

    def _media_files(self):
        return [name for _root, _dirs, files in os.walk(self.media) for name in files]

    def test_dry_run_writes_nothing(self):
        output = self._run()
        self.assertIn("pro_courses: mode=dry_run", output)
        self.assertIn("courses_new=1", output)
        self.assertIn("assignments_new=2", output)
        self.assertFalse(self._seeded().exists())
        self.assertFalse(Assignment.objects.filter(title__startswith="Tapşırıq — ").exists())
        self.assertFalse(Exam.objects.filter(title=self.spec["exam"]["title"]).exists())
        self.assertEqual(self._media_files(), [])
        self.assertIn("courses_deleted=0", self._call("seed_pro_certified_courses_20261208", "--undo"))

    def test_apply_creates_certified_course_with_exam_and_graded_tasks(self):
        output = self._run("--apply")
        self.assertIn("courses_new=1", output)
        self.assertIn("topics=2", output)
        self.assertIn("questions=12", output)
        course = self._seeded().get()
        self.assertEqual(course.owner_id, self.owner.pk)
        self.assertEqual(course.status, "published")
        self.assertEqual(course.visibility, Course.VISIBILITY_UNIVERSITY)
        self.assertEqual(course.area, "business")
        self.assertTrue(course.certificate_enabled)
        self.assertEqual(course.certificate_track, "other")
        self.assertEqual(course.certificate_title, "Project Manager")
        self.assertEqual(course.certificate_pass_percent, 80)
        self.assertEqual(eligibility.certificate_exam_problem(course), "")
        exam = course.certificate_exam
        self.assertEqual(exam.exam_type, "test")
        self.assertEqual(exam.random_question_count, 12)  # bank 20-dən kiçikdir
        self.assertEqual(exam.total_duration_minutes, 45)
        self.assertEqual(exam.max_attempts_per_user, 3)
        self.assertEqual(course.topics.count(), 2)
        self.assertEqual(course.resources.count(), 3)
        self.assertTrue(course.cover_image.name.endswith(".png"))
        self.assertEqual(len(self._media_files()), 1)

        assignments = list(course.assignments.order_by("title"))
        self.assertEqual([a.title for a in assignments], [f"Tapşırıq — {t['title']}" for t in self.spec["topics"]])
        first = assignments[0]
        self.assertEqual(first.max_score, Decimal("10.00"))
        self.assertEqual(first.status, "active")
        self.assertEqual(first.created_by_id, self.owner.pk)
        self.assertIsNone(first.due_date)
        self.assertIn("Kiçik bir layihə üçün nizamnamə yazın.", first.description)
        self.assertIn("Təhvil: Bir səhifəlik PDF nizamnamə.", first.description)
        self.assertIn("• Sərhədlər və risklər — 6 bal", first.description)
        self.assertIn("cəmi 10 bal", first.instructions)
        self.assertTrue(
            AuditLog.objects.filter(resource_type=seed_module.RESOURCE, resource_id=str(course.pk)).exists()
        )

    def test_student_joining_sees_graded_tasks(self):
        self._run("--apply")
        course = self._seeded().get()
        self._login(self.student)
        self.client.post(f"/courses/{course.pk}/certificate/join/")
        self.assertTrue(CourseMembership.objects.filter(course=course, user=self.student, role="student").exists())
        self.assertEqual(course.assignments.filter(assigned_students=self.student).count(), 2)

    def test_reapply_is_idempotent_and_backfills_missing_task(self):
        self._run("--apply")
        course = self._seeded().get()
        rerun = self._run("--apply")
        self.assertIn("courses_existing=1", rerun)
        self.assertIn("assignments_existing=2", rerun)
        self.assertIn("covers_added=0", rerun)
        self.assertIn("courses_new=0", rerun)
        self.assertEqual(self._seeded().count(), 1)
        self.assertEqual(course.assignments.count(), 2)
        self.assertEqual(Exam.objects.filter(course=course).count(), 1)

        course.assignments.order_by("title").last().delete()
        self.assertIn("assignments_new=1", self._run("--apply"))
        self.assertEqual(course.assignments.count(), 2)

    def test_same_title_and_owner_is_not_duplicated(self):
        Course.objects.create(owner=self.owner, organization=self.org, title=self.spec["title"])
        output = self._run("--apply")
        self.assertIn("courses_title_taken=1", output)
        self.assertFalse(self._seeded().exists())

    def test_undo_deletes_unused_and_keeps_course_in_use(self):
        self._run("--apply")
        self.assertIn("courses_deleted=1", self._call("seed_pro_certified_courses_20261208", "--undo", "--apply"))
        self.assertFalse(self._seeded().exists())
        self.assertFalse(Assignment.objects.filter(title__startswith="Tapşırıq — ").exists())
        self.assertFalse(Exam.objects.filter(title=self.spec["exam"]["title"]).exists())

        self._run("--apply")
        course = self._seeded().get()
        CourseMembership.objects.create(course=course, user=self.student, role="student")
        course.assignments.first().assigned_students.add(self.student)
        output = self._call("seed_pro_certified_courses_20261208", "--undo", "--apply")
        self.assertIn("courses_kept_in_use=1", output)
        self.assertTrue(Course.objects.filter(pk=course.pk).exists())

    def test_owner_must_be_active_member(self):
        User.objects.create_user("pro_stranger", "pro_stranger@example.com", "pw")
        with self.assertRaisesMessage(CommandError, "pro_courses_owner_not_member"):
            self._call("seed_pro_certified_courses_20261208", "--owner", "pro_stranger")

    def test_default_owner_is_rim_head(self):
        self._call("seed_pro_certified_courses_20261208", "--apply")
        self.assertEqual(self._seeded().get().owner_id, self.owner.pk)

    def test_invalid_catalog_is_rejected_before_writing(self):
        broken = _fake_course()
        broken["topics"][0]["rubric"] = [("Tək meyar", 9)]
        mock.patch.stopall()
        self._patch_catalog(broken)
        with self.assertRaisesMessage(CommandError, "pro_courses_catalog_rubric_not_ten"):
            self._run("--apply")
        mock.patch.stopall()
        self._patch_catalog(_fake_course(area="nonsense"))
        with self.assertRaisesMessage(CommandError, "pro_courses_catalog_area_invalid"):
            self._run("--apply")
        self.assertFalse(self._seeded().exists())

    def test_unexpected_error_becomes_sanitized_code(self):
        with mock.patch.object(seed_module, "_existing", side_effect=RuntimeError("Gözlənilməz XƏTA: ad@x.az " * 9)):
            with self.assertRaises(CommandError) as raised:
                self._run()
        code = str(raised.exception)
        self.assertRegex(code, r"^pro_courses_failed_runtimeerror_[a-z0-9_]+$")
        self.assertLessEqual(len(code), 120)


class TidyOwnerCoursesTest(_ProBase):
    def _course(self, title, *, owner=None, status="published", visibility="groups", area="", **extra):
        return Course.objects.create(
            owner=owner or self.owner,
            organization=self.org,
            title=title,
            status=status,
            visibility=visibility,
            area=area,
            **extra,
        )

    def _run(self, *extra):
        return self._call("tidy_owner_courses_20261208", "--owner", "pro_owner", *extra)

    def test_sets_area_and_shares_only_owner_non_certified_courses(self):
        c_lang = self._course("C proqramlaşdırma dili")
        ai_draft = self._course("Süni intellekt ilə tədqiqat", status="draft")
        writing = self._course("Akademik yazı")
        writing_ai = self._course("Akademik yazı və AI alətləri")
        by_subject = self._course("Kurs 1", subject=self.subject)
        self.subject.name = "Verilənlərin strukturu və alqoritmlər"
        self.subject.save(update_fields=["name"])
        history = self._course("Azərbaycan tarixi")
        done = self._course("Hazır kurs", area="business", visibility="university")
        certified = self._course("Python sertifikatı", certificate_enabled=True, certificate_title="Python")
        foreign = self._course("Veb proqramlaşdırma", owner=self.teacher)

        dry = self._run()
        self.assertIn("mode=dry_run", dry)
        self.assertIn("areas_fallback_other=1", dry)
        self.assertEqual(Course.objects.get(pk=c_lang.pk).area, "")

        output = self._run("--apply")
        self.assertIn("courses_changed=6", output)
        self.assertIn("areas_fallback_other=1", output)
        self.assertIn("already_ok=1", output)
        self.assertIn("skipped_certified=1", output)
        expected = {
            c_lang.pk: ("it", "university"),
            ai_draft.pk: ("ai", "groups"),
            writing.pk: ("skills", "university"),
            writing_ai.pk: ("ai", "university"),
            by_subject.pk: ("it", "university"),
            history.pk: ("other", "university"),
            done.pk: ("business", "university"),
            certified.pk: ("", "groups"),
            foreign.pk: ("", "groups"),
        }
        for pk, (area, visibility) in expected.items():
            course = Course.objects.get(pk=pk)
            self.assertEqual((course.area, course.visibility), (area, visibility), course.title)
        self.assertEqual(AuditLog.objects.filter(resource_type=tidy_module.RESOURCE).count(), 6)

        rerun = self._run("--apply")
        self.assertIn("courses_changed=0", rerun)
        self.assertIn("already_ok=7", rerun)

        self.assertIn(
            "undone=6", self._call("tidy_owner_courses_20261208", "--owner", "pro_owner", "--undo", "--apply")
        )
        restored = Course.objects.get(pk=c_lang.pk)
        self.assertEqual((restored.area, restored.visibility), ("", "groups"))
        self.assertNotIn(tidy_module.MARK, restored.settings or {})

    def test_owner_must_be_active_member(self):
        User.objects.create_user("tidy_stranger", "tidy_stranger@example.com", "pw")
        with self.assertRaisesMessage(CommandError, "owner_courses_owner_not_member"):
            self._call("tidy_owner_courses_20261208", "--owner", "tidy_stranger")


class RealCatalogTest(SimpleTestCase):
    """Real kataloq (``apps.courses.pro_catalog``) seed-in yoxlamasından keçir — yazmadan əvvəl rədd olunmasın."""

    def test_real_catalog_is_well_formed(self):
        from apps.courses.video_embed import embed_for

        courses, cover_art = seed_module._catalog()
        self.assertEqual(len(courses), 3)
        self.assertEqual(len({spec["key"] for spec in courses}), 3)
        for spec in courses:
            self.assertEqual(seed_module.spec_problem(spec), "", spec["key"])
            self.assertGreaterEqual(len(spec["exam"]["questions"]), 40, spec["key"])
            motif, palette = cover_art[spec["key"]]
            self.assertIn(motif, MOTIFS)
            self.assertIn(palette, PALETTES)
            for topic in spec["topics"]:
                for _title, url, _desc in topic["videos"]:
                    self.assertIsNotNone(embed_for(url), url)


class ClassifyAreaTest(SimpleTestCase):
    def test_keywords(self):
        cases = {
            ("Python", ""): "it",
            ("C proqramlaşdırma dili", ""): "it",
            ("Müasir veb proqramlaşdırma vasitələri", ""): "it",
            ("Mobil proqramlaşdırma", ""): "it",
            ("Verilənlərin strukturu və alqoritmlər", ""): "it",
            ("Gündəlik işdə və təhsildə süni intellekt", ""): "ai",
            ("SÜNİ İNTELLEKT", ""): "ai",
            ("AI ilə tədqiqat", ""): "ai",
            ("Akademik yazı", ""): "skills",
            ("Akademik yazıda AI", ""): "ai",
            ("Kurs", "Alqoritmlər"): "it",
            ("Azərbaycan tarixi", ""): "",
            ("Maliyyə", "Mühasibat"): "",
        }
        for (title, subject), area in cases.items():
            self.assertEqual(tidy_module.classify_area(title, subject), area, title)

    def test_failure_codes_are_sanitized(self):
        for module, prefix in ((seed_module, "pro_courses_failed_"), (tidy_module, "owner_courses_failed_")):
            code = module.failure_code(ValueError("Ə/ü — Bad Thing! " * 20))
            self.assertTrue(code.startswith(prefix), code)
            self.assertRegex(code, r"^[a-z0-9_]+$")
            self.assertLessEqual(len(code), 120)

    def test_new_cover_motifs_exist(self):
        for motif in ("kanban", "wireframe", "notebook"):
            self.assertIn(motif, MOTIFS)
        for palette in ("amber", "rose", "emerald"):
            self.assertIn(palette, PALETTES)
