"""«Şəbəkə və Server İnfrastrukturu» kursu: kataloq bütövlüyü, ``seed_infra_course_20261204`` və lab resursu."""

from __future__ import annotations

import re
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.template.loader import render_to_string
from django.test import SimpleTestCase, override_settings

from apps.courses.certificates import eligibility
from apps.courses.forms import CourseResourceForm
from apps.courses.it_catalog import COURSES, INFRA_COURSE
from apps.courses.management.commands import seed_infra_course_20261204 as seed_module
from apps.courses.management.commands.seed_infra_course_20261204 import MARK
from apps.courses.models import Course, CourseResource, CourseTopic
from apps.courses.video_embed import embed_for
from apps.exams.models import Exam

from .test_subject_share_oversight_2026_12_01 import _CatalogBase

User = get_user_model()

SCENARIOS = [
    "it_rack",
    "it_cabling",
    "it_lan",
    "it_vlan",
    "it_routing",
    "it_dhcp_dns",
    "it_internet",
    "it_firewall",
    "it_server_install",
    "it_linux_services",
    "it_virtualization",
    "it_pbx",
]
EXTRA = {"it_wifi", "it_tshoot_l1", "it_tshoot_net", "it_tshoot_server", "it_campus"}


class InfraCatalogTest(SimpleTestCase):
    def test_not_in_old_seed_catalog(self):
        self.assertNotIn(INFRA_COURSE, COURSES)
        self.assertEqual(len(COURSES), 6)

    def test_course_header(self):
        self.assertEqual(INFRA_COURSE["key"], "infra")
        self.assertEqual(INFRA_COURSE["certificate_title"], "Network & Server Infrastructure")
        self.assertEqual(INFRA_COURSE["pass_percent"], 80)
        self.assertIn(INFRA_COURSE["track"], dict(Course.CERTIFICATE_TRACK_CHOICES))

    def test_topics_map_one_to_one_to_lab_scenarios(self):
        topics = INFRA_COURSE["topics"]
        self.assertEqual(len(topics), 12)
        self.assertEqual([topic["labs"][0][0] for topic in topics], SCENARIOS)
        for number, topic in enumerate(topics, start=1):
            self.assertTrue(topic["title"].startswith(f"{number}. "), topic["title"])
            self.assertGreater(len(topic["goal"]), 150, topic["title"])
            self.assertTrue(topic["task"].startswith("Laboratoriya otağında İT qapısından «"), topic["title"])
            self.assertIn("ssenarisini açın və ", topic["task"])
            self.assertTrue(1 <= len(topic["videos"]) <= 3, topic["title"])
            self.assertTrue(topic["links"], topic["title"])
            for _title, url, _desc in topic["videos"]:
                self.assertIsNotNone(embed_for(url), url)
            for _title, url, _desc in topic["links"]:
                self.assertTrue(url.startswith("https://"), url)
            for scenario_id, title, desc in topic["labs"]:
                self.assertRegex(scenario_id, r"^it_[a-z0-9_]+$")
                self.assertTrue(title and desc)
                self.assertRegex(scenario_id, CourseResource.LAB_SCENARIO_VALIDATOR.regex)
        all_labs = {lab[0] for topic in topics for lab in topic["labs"]}
        self.assertTrue(EXTRA <= all_labs)
        last_task = topics[-1]["task"]
        self.assertIn("Wi-Fi", last_task)
        self.assertIn("Problem həlli", last_task)
        self.assertIn("Kampus", last_task)

    def test_video_ids_are_unique_and_wellformed(self):
        ids = [url.rsplit("=", 1)[1] for topic in INFRA_COURSE["topics"] for _t, url, _d in topic["videos"]]
        self.assertEqual(len(ids), len(set(ids)))
        for video_id in ids:
            self.assertRegex(video_id, r"^[A-Za-z0-9_-]{11}$")

    def test_question_bank(self):
        questions = INFRA_COURSE["exam"]["questions"]
        self.assertEqual(len(questions), 40)
        self.assertEqual(len({text for text, _o, _c in questions}), 40)
        for text, options, correct in questions:
            self.assertEqual(len(options), 4, text)
            self.assertEqual(len(set(options)), 4, text)
            self.assertIn(correct, range(4))
            self.assertTrue(text.endswith(("?", ".")), text)

    def test_azerbaijani_letters_present(self):
        blob = " ".join(topic["goal"] + topic["task"] for topic in INFRA_COURSE["topics"])
        for letter in "əıöüğşç":
            self.assertIn(letter, blob)
        self.assertNotRegex(blob, re.compile("EMS Arena", re.I))


class InfraSeedTest(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.admin = User.objects.create_superuser("infra_seed_admin", "infra_seed_admin@example.com", "pw")
        self.rim = self._staff("infra_seed_rim", "ikt_rehber", None)

    def _run(self, *extra):
        out = StringIO()
        call_command(
            "seed_infra_course_20261204", "--org", self.org.slug, "--actor", "infra_seed_admin", *extra, stdout=out
        )
        return out.getvalue()

    def _seeded(self):
        return Course.objects.filter(organization=self.org, settings__has_key=MARK)

    def test_dry_run_apply_idempotent_undo(self):
        self.assertIn("mode=dry_run", self._run())
        self.assertFalse(self._seeded().exists())

        output = self._run("--apply")
        self.assertIn("courses_created=1", output)
        course = self._seeded().get()
        self.assertEqual(course.owner_id, self.rim.pk)
        self.assertEqual(course.status, "published")
        self.assertTrue(course.is_university_wide)
        self.assertTrue(course.certificate_enabled)
        self.assertEqual(course.certificate_track, "devops")
        self.assertEqual(course.certificate_pass_percent, 80)
        self.assertEqual(eligibility.certificate_exam_problem(course), "")
        self.assertTrue(course.cover_image.name.endswith(".png"))
        exam = course.certificate_exam
        self.assertEqual((exam.exam_type, exam.random_question_count, exam.total_duration_minutes), ("test", 20, 45))
        self.assertEqual(exam.max_attempts_per_user, 3)
        self.assertEqual(exam.questions.count(), 40)
        self.assertEqual(course.topics.count(), 12)
        labs = list(course.resources.filter(resource_type="lab").order_by("topic__order", "id"))
        self.assertEqual(len(labs), 12 + len(EXTRA) + 1)
        self.assertEqual([lab.lab_scenario for lab in labs if lab.lab_scenario in SCENARIOS], SCENARIOS)
        for resource in course.resources.all():
            resource.full_clean()
            if resource.resource_type == "lab":
                self.assertEqual(resource.url, "")

        rerun = self._run("--apply")
        self.assertIn("courses_existing=1", rerun)
        self.assertIn("covers_added=0", rerun)
        self.assertEqual(self._seeded().count(), 1)
        self.assertEqual(CourseTopic.objects.filter(course=course).count(), 12)

        self.assertIn("courses_deleted=1", self._run("--undo", "--apply"))
        self.assertFalse(self._seeded().exists())
        self.assertFalse(Exam.objects.filter(title__startswith="Şəbəkə və Server İnfrastrukturu").exists())

    def test_does_not_touch_the_six_existing_courses(self):
        call_command(
            "seed_certified_it_courses_20261203",
            "--org",
            self.org.slug,
            "--actor",
            "infra_seed_admin",
            "--apply",
            stdout=StringIO(),
        )
        old = Course.objects.filter(organization=self.org, settings__has_key="_it_seed_20261203")
        self.assertEqual(old.count(), 6)
        self._run("--apply")
        self.assertEqual(old.count(), 6)
        self.assertIn("courses_deleted=1", self._run("--undo", "--apply"))
        self.assertEqual(old.count(), 6)
        self._run("--apply")
        old_undo = StringIO()
        call_command(
            "seed_certified_it_courses_20261203",
            "--org",
            self.org.slug,
            "--actor",
            "infra_seed_admin",
            "--undo",
            "--apply",
            stdout=old_undo,
        )
        self.assertIn("courses_deleted=6", old_undo.getvalue())
        self.assertEqual(self._seeded().count(), 1)

    def test_dashboard_renders_lab_cards(self):
        from django.urls import NoReverseMatch, reverse

        self._run("--apply")
        course = self._seeded().get()
        self._login(self.student)
        html = self._dashboard(course).content.decode()
        self.assertIn("cd-lab-cta", html)
        try:
            lab_url = reverse("accounts:science_room_page")
        except NoReverseMatch:  # LOBBY səhifəsi hələ yoxdur — düymə gizlədilir, səhifə yenə də açılır
            self.assertNotIn("Laboratoriyada aç", html)
        else:
            self.assertIn(f"{lab_url}?room=it&amp;open=it_rack", html)
            self.assertIn(f"{lab_url}?room=it&amp;open=it_campus", html)
            self.assertNotIn("<style", html.split("cd-lab-cta", 1)[1][:600])

    def test_undo_keeps_course_with_extra_resource(self):
        self._run("--apply")
        course = self._seeded().get()
        CourseResource.objects.create(course=course, title="Əlavə", url="https://example.com", resource_type="link")
        self.assertIn("courses_kept_in_use=1", self._run("--undo", "--apply"))
        self.assertTrue(Course.objects.filter(pk=course.pk).exists())

    def test_requires_superadmin_actor(self):
        from django.core.management.base import CommandError

        with self.assertRaises(CommandError):
            call_command("seed_infra_course_20261204", "--org", self.org.slug, "--actor", "infra_seed_rim")

    def test_command_uses_own_mark(self):
        self.assertNotEqual(MARK, "_it_seed_20261203")
        self.assertEqual(seed_module.QUESTIONS_PER_ATTEMPT, 20)


@override_settings(ROOT_URLCONF="apps.courses.tests.urls_lab_stub")
class LabResourceModelAndRenderTest(SimpleTestCase):
    def _res(self, **kwargs):
        defaults = {"title": "Lab", "resource_type": "lab", "lab_scenario": "it_vlan"}
        return CourseResource(**{**defaults, **kwargs})

    def test_lab_resource_validation(self):
        resource = self._res()
        resource.clean()
        resource.clean_fields(exclude=["course"])
        self.assertTrue(resource.is_lab)
        with self.assertRaises(ValidationError):
            self._res(lab_scenario="").clean()
        with self.assertRaises(ValidationError):
            self._res(url="https://example.com").clean()
        with self.assertRaises(ValidationError):
            self._res(resource_type="link", url="https://example.com", lab_scenario="it_vlan").clean()
        with self.assertRaises(ValidationError):
            self._res(lab_scenario="IT VLAN!").clean_fields(exclude=["course"])
        self.assertEqual(self._res().get_resource_type_display(), "Laboratoriya ssenarisi")

    def test_form_does_not_offer_lab_type(self):
        values = [value for value, _label in CourseResourceForm().fields["resource_type"].choices]
        self.assertNotIn("lab", values)
        self.assertIn("link", values)

    def test_partial_renders_open_in_lab_button(self):
        html = render_to_string("courses/partials/_resource_lab.html", {"resource": self._res()})
        self.assertIn('href="/accounts/profile/lab/?room=it&amp;open=it_vlan"', html)
        self.assertIn('target="_blank"', html)
        self.assertIn("noopener", html)
        self.assertIn("Laboratoriyada aç", html)
        self.assertNotIn("<style", html)
        self.assertNotIn("style=", html)

    def test_partial_escapes_scenario(self):
        html = render_to_string("courses/partials/_resource_lab.html", {"resource": self._res(lab_scenario='x"><b>')})
        self.assertNotIn("<b>", html)


class LabResourceHiddenWithoutUrlNameTest(SimpleTestCase):
    @override_settings(ROOT_URLCONF="apps.courses.tests.urls_empty_stub")
    def test_button_hidden_when_url_name_missing(self):
        resource = CourseResource(title="Lab", resource_type="lab", lab_scenario="it_vlan")
        html = render_to_string("courses/partials/_resource_lab.html", {"resource": resource})
        self.assertNotIn("<a ", html)
