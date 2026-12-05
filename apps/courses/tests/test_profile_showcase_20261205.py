"""Sahib 2026-12-05: açıq profildə kurslar / sertifikatlar, nümunə sertifikat, təmiz örtüklər + qaralamanın dərci."""

from __future__ import annotations

import io
import shutil
import tempfile
from decimal import Decimal
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import AcademicProfileItem
from apps.courses.cover_art import MOTIFS, PALETTES, cover_png
from apps.courses.management.commands.refresh_course_covers_20261205 import MARK, TARGETS
from apps.courses.models import Course, CourseCertificate
from apps.organizations.models import Organization, OrganizationType
from core.roles import ProfileRole

from .test_course_panel_2026_09_28 import _PanelBase

User = get_user_model()


class CoverArtTest(SimpleTestCase):
    def test_every_motif_renders_text_free_png_deterministically(self):
        from PIL import Image

        for motif in MOTIFS:
            data = cover_png(motif=motif, palette="indigo")
            image = Image.open(io.BytesIO(data))
            self.assertEqual(image.size, (1200, 600), motif)
            self.assertEqual(image.format, "PNG")
            self.assertEqual(cover_png(motif=motif, palette="indigo"), data, motif)

    def test_targets_use_known_motifs_and_palettes(self):
        for _prefix, motif, palette in TARGETS.values():
            self.assertIn(motif, MOTIFS)
            self.assertIn(palette, PALETTES)


class PublicProfileShowcaseTest(_PanelBase):
    def setUp(self):
        super().setUp()
        self.teacher.first_name, self.teacher.last_name = "Elvin", "Qurbanov"
        self.teacher.save(update_fields=["first_name", "last_name"])
        self.open_course = Course.objects.create(
            owner=self.teacher,
            organization=self.org,
            title="Açıq Python kursu",
            status="published",
            visibility=Course.VISIBILITY_UNIVERSITY,
            certificate_enabled=True,
            certificate_title="Python Developer",
        )
        Course.objects.create(owner=self.teacher, organization=self.org, title="Qrup kursu gizli", status="published")
        Course.objects.create(
            owner=self.teacher,
            organization=self.org,
            title="Qaralama gizli",
            status="draft",
            visibility=Course.VISIBILITY_UNIVERSITY,
        )
        self.certificate = CourseCertificate.objects.create(
            organization=self.org,
            course=self.open_course,
            user=self.teacher,
            score_percent=Decimal("95"),
            holder_name="Elvin Qurbanov",
            course_title="Açıq Python kursu",
            certificate_title="Python Developer",
            seal_code="ABCD-1234-EFGH",
            issued_at=timezone.now(),
        )
        AcademicProfileItem.objects.create(
            user=self.teacher, kind=AcademicProfileItem.Kind.CERTIFICATE, title="Cisco CCNA"
        )
        AcademicProfileItem.objects.create(
            user=self.teacher, kind=AcademicProfileItem.Kind.PUBLICATION, title="Konsensus alqoritmləri"
        )
        self.viewer = User.objects.create_user("ps_viewer", "ps_viewer@example.com", "pw")
        self._join(self.viewer, ProfileRole.TEACHER, "teacher")
        self.url = reverse("accounts:public_profile", args=[self.teacher.username])

    def _as(self, user):
        self.client.force_login(user)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()

    def test_visitor_sees_open_courses_certificates_and_publications_only(self):
        self._as(self.viewer)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        html = response.content.decode()
        self.assertIn("Açıq Python kursu", html)
        self.assertIn(reverse("courses:course_dashboard", args=[self.open_course.pk]), html)
        self.assertNotIn("Qrup kursu gizli", html)
        self.assertNotIn("Qaralama gizli", html)
        # Kənar baxan daxili sertifikat səhifəsinə yox, publik yoxlamaya gedir.
        self.assertIn("/yoxla/ABCD-1234-EFGH/", html)
        self.assertNotIn(reverse("courses:certificate_detail", args=[self.certificate.pk]), html)
        self.assertIn("Cisco CCNA", html)
        self.assertIn("Konsensus alqoritmləri", html)
        self.assertIn(reverse("courses:certificate_sample"), html)
        # Boş «Paylaşımlar» kartı və önizləmə məsləhəti göstərilmir.
        self.assertNotIn("Göstəriləcək açıq paylaşım tapılmadı", html)
        self.assertNotIn("ppx-card--tips", html)
        self.assertNotIn("{#", html)

    def test_other_organization_courses_are_not_shown(self):
        other_org = Organization.objects.create(
            name="Başqa", slug="ps-other", org_type=OrganizationType.UNIVERSITY, owner=self.teacher, status="active"
        )
        Course.objects.create(
            owner=self.teacher,
            organization=other_org,
            title="Başqa təşkilatın kursu",
            status="published",
            visibility=Course.VISIBILITY_UNIVERSITY,
        )
        self._as(self.viewer)
        self.assertNotIn("Başqa təşkilatın kursu", self.client.get(self.url).content.decode())

    def test_self_preview_links_internal_certificate_and_shows_tips(self):
        self._as(self.teacher)
        html = self.client.get(f"{self.url}?preview=1").content.decode()
        self.assertIn(reverse("courses:certificate_detail", args=[self.certificate.pk]), html)
        self.assertIn("ppx-card--tips", html)

    def test_empty_profile_keeps_single_empty_state(self):
        empty = User.objects.create_user("ps_empty", "ps_empty@example.com", "pw")
        self._join(empty, ProfileRole.TEACHER, "teacher")
        self._as(self.viewer)
        html = self.client.get(reverse("accounts:public_profile", args=[empty.username])).content.decode()
        self.assertIn("Göstəriləcək açıq paylaşım tapılmadı", html)
        self.assertNotIn("ppx-courses", html)


class CertificateSampleTest(_PanelBase):
    def test_sample_renders_watermark_and_writes_nothing(self):
        Course.objects.create(
            owner=self.teacher,
            organization=self.org,
            title="Frontend sertifikat kursu",
            status="published",
            visibility=Course.VISIBILITY_UNIVERSITY,
            certificate_enabled=True,
            certificate_title="Frontend Developer",
            certificate_track="frontend",
        )
        response = self.client.get(reverse("courses:certificate_sample"))
        self.assertEqual(response.status_code, 200)
        html = response.content.decode()
        self.assertIn("crtp-watermark", html)
        self.assertIn("Frontend sertifikat kursu", html)
        self.assertNotIn("certificate_pdf", html)
        self.assertEqual(CourseCertificate.objects.count(), 0)

    def test_sample_requires_login(self):
        self.client.logout()
        self.assertEqual(self.client.get(reverse("courses:certificate_sample")).status_code, 302)

    def test_my_courses_header_links_sample(self):
        html = self.client.get(reverse("accounts:profile"), {"section": "my-courses"}).content.decode()
        self.assertIn(reverse("courses:certificate_sample"), html)


class RefreshCoursCoversCommandTest(TestCase):
    def setUp(self):
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        self.admin = User.objects.create_superuser("rc_admin", "rc_admin@example.com", "pw")
        self.owner = User.objects.create_user("rc_owner", "rc_owner@example.com", "pw")
        self.org = Organization.objects.create(
            name="RC Org", slug="rc-org", org_type=OrganizationType.UNIVERSITY, owner=self.owner, status="active"
        )
        for pk, (prefix, _motif, _palette) in TARGETS.items():
            Course.objects.create(
                pk=pk,
                owner=self.owner,
                organization=self.org,
                title=f"{prefix}: sınaq",
                status="draft" if pk == 2 else "published",
            )

    def _run(self, *extra):
        out = StringIO()
        with override_settings(MEDIA_ROOT=self.media):
            call_command(
                "refresh_course_covers_20261205", "--org", self.org.slug, "--actor", "rc_admin", *extra, stdout=out
            )
        return out.getvalue()

    def test_dry_run_changes_nothing(self):
        out = self._run()
        self.assertIn("course_covers: mode=dry_run", out)
        self.assertIn("covers_added=9", out)
        self.assertIn("drafts_published=1", out)
        self.assertEqual(Course.objects.get(pk=2).status, "draft")
        self.assertFalse(Course.objects.filter(cover_image__gt="").exists())

    def test_apply_then_idempotent_then_undo(self):
        out = self._run("--apply")
        self.assertIn("covers_added=9", out)
        python = Course.objects.get(pk=2)
        self.assertEqual(python.status, "published")
        self.assertTrue(python.cover_image.name.endswith(".png"))
        self.assertEqual(python.settings[MARK]["old_status"], "draft")
        self.assertIn("already_done=9", self._run("--apply"))
        self.assertIn("undone=9", self._run("--apply", "--undo"))
        python.refresh_from_db()
        self.assertEqual(python.status, "draft")
        self.assertFalse(python.cover_image)
        self.assertNotIn(MARK, python.settings)

    def test_title_mismatch_writes_nothing(self):
        Course.objects.filter(pk=19).update(title="Başqa kurs")
        with self.assertRaisesMessage(CommandError, "course_covers_target_mismatch"):
            self._run("--apply")
        self.assertEqual(Course.objects.get(pk=2).status, "draft")
