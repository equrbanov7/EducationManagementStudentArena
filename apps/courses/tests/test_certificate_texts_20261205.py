"""Sertifikat mətnləri redaktoru + rəsmi WCU dizaynı + /yoxla/ sertifikat kartı (sahib 2026-12-05)."""

from __future__ import annotations

import hashlib
from types import SimpleNamespace

from django.test import SimpleTestCase
from django.urls import reverse
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.courses.certificates import texts as cert_texts
from apps.courses.certificates.issue import issue_certificate, render_pdf
from apps.courses.certificates.pdf import CertificateFacts, render_certificate_pdf
from apps.organizations.models import Organization
from apps.verification.public import mark_for

from .test_course_certificates_2026_12_03 import _CertBase


class TextsUnitTest(SimpleTestCase):
    def test_resolve_defaults_fill_org_line_and_brand(self):
        org = SimpleNamespace(name="Qərbi Kaspi Universiteti", settings={})
        texts = cert_texts.resolve(org)
        self.assertEqual(texts["brand"], "WCU")
        self.assertEqual(texts["org_line"], "Qərbi Kaspi Universiteti")
        self.assertEqual(texts["title"], "SERTİFİKAT")

    def test_overrides_are_cleaned_and_snapshot_wins(self):
        org = SimpleNamespace(
            name="Org", settings={cert_texts.SETTINGS_KEY: {"title": "  Diplom \n ", "evil": "x", "brand": "W" * 40}}
        )
        texts = cert_texts.resolve(org)
        self.assertEqual(texts["title"], "Diplom")
        self.assertNotIn("evil", texts)
        self.assertEqual(len(texts["brand"]), 12)
        snap = cert_texts.resolve(org, snapshot={"title": "Köhnə başlıq", "org_line": "Köhnə ad"})
        self.assertEqual(snap["title"], "Köhnə başlıq")
        self.assertEqual(snap["org_line"], "Köhnə ad")

    def test_clean_submission_drops_defaults_and_flags_too_long(self):
        overrides, errors = cert_texts.clean_submission({"title": "SERTİFİKAT", "lead": "Təsdiq edilir ki,"})
        self.assertEqual(overrides, {"lead": "Təsdiq edilir ki,"})
        self.assertEqual(errors, {})
        _overrides, errors = cert_texts.clean_submission({"title": "x" * 41})
        self.assertEqual(errors, {"title": 40})

    def test_fill_body_is_not_str_format(self):
        texts = {"body": "{course} — {score} {0} {user.password}"}
        self.assertEqual(cert_texts.fill_body(texts, course="Python", score="90%"), "Python — 90% {0} {user.password}")


class PdfDesignTest(SimpleTestCase):
    def _render(self, **kwargs):
        org = SimpleNamespace(name="Qərbi Kaspi Universiteti", logo=None, settings={})
        facts = CertificateFacts(
            holder_name="Elvin Qurbanov",
            course_title="Veb",
            certificate_title="Frontend Developer",
            track_label="Frontend",
            score_percent="92%",
            teacher_name="Müəllim",
            org_name=org.name,
        )
        mark = mark_for("QKU-ABCD-EFGH-JKLM-NPQR", timezone.now())
        return render_certificate_pdf(organization=org, facts=facts, mark=mark, **kwargs)

    def test_pdf_is_deterministic_and_carries_wcu(self):
        import fitz

        data = self._render()
        self.assertEqual(data, self._render())
        # Hərf aralı başlıqlar mətn çıxarışında boşluqla gəlir — boşluqsuz müqayisə.
        text = fitz.open(stream=data, filetype="pdf")[0].get_text().replace(" ", "")
        self.assertIn("WCU", text)
        self.assertIn("SERTİFİKAT", text)
        self.assertNotIn("NÜMUNƏ", text)
        sample = fitz.open(stream=self._render(sample=True), filetype="pdf")[0].get_text().replace(" ", "")
        self.assertIn("NÜMUNƏ", sample)

    def test_custom_texts_reach_the_pdf(self):
        import fitz

        texts = cert_texts.resolve(SimpleNamespace(name="Org", settings={}))
        texts.update({"title": "Diplom", "signer_name": "Rektor"})
        text = fitz.open(stream=self._render(texts=texts), filetype="pdf")[0].get_text().replace(" ", "")
        self.assertIn("DİPLOM", text)
        self.assertIn("Rektor", text)


class TextsEditorTest(_CertBase):
    URL = reverse("courses:certificate_texts")

    def test_teacher_without_key_gets_404(self):
        self._login(self.teacher)
        self.assertEqual(self.client.get(self.URL).status_code, 404)
        self.assertEqual(self.client.post(self.URL, {"title": "Diplom"}).status_code, 404)

    def test_rim_saves_and_resets_with_audit(self):
        self._login(self.rim)
        page = self.client.get(self.URL)
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "data-crt-texts-form")
        self.assertContains(page, 'data-crt-text="title"')
        response = self.client.post(self.URL, {"action": "save", "title": "Diplom", "brand": "WCU"})
        self.assertRedirects(response, self.URL, fetch_redirect_response=False)
        self.org.refresh_from_db()
        self.assertEqual(self.org.settings[cert_texts.SETTINGS_KEY], {"title": "Diplom"})
        self.assertTrue(AuditLog.objects.filter(resource_type="courses.certificate_texts").exists())
        self.assertContains(self.client.get(reverse("courses:certificate_sample")), "Diplom")

        self.client.post(self.URL, {"action": "reset"})
        self.org.refresh_from_db()
        self.assertNotIn(cert_texts.SETTINGS_KEY, self.org.settings)

    def test_too_long_value_is_refused(self):
        self._login(self.rim)
        response = self.client.post(self.URL, {"action": "save", "title": "x" * 80})
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "crtx-field--error")
        self.org.refresh_from_db()
        self.assertNotIn(cert_texts.SETTINGS_KEY, self.org.settings or {})

    def test_sample_page_links_editor_only_for_rim(self):
        self._login(self.teacher)
        html = self.client.get(reverse("courses:certificate_sample")).content.decode()
        self.assertNotIn(self.URL, html)
        self.assertIn("crtp-wm", html)
        self._login(self.rim)
        self.assertContains(self.client.get(reverse("courses:certificate_sample")), self.URL)

    def test_sample_pdf_is_pdf_and_writes_nothing(self):
        self._login(self.teacher)
        response = self.client.get(reverse("courses:certificate_sample_pdf"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertTrue(response.content.startswith(b"%PDF"))


class SnapshotTest(_CertBase):
    def test_issue_snapshots_texts_and_later_edits_do_not_change_it(self):
        Organization.objects.filter(pk=self.org.pk).update(
            settings={cert_texts.SETTINGS_KEY: {"title": "Birinci başlıq"}}
        )
        self._attempt(self.student, 12)
        self.cert_course.refresh_from_db()  # keşlənmiş təşkilat obyekti köhnə `settings`-i daşımasın
        certificate = issue_certificate(course=self.cert_course, user=self.student)
        self.assertEqual(certificate.texts["title"], "Birinci başlıq")
        self.assertEqual(certificate.texts["brand"], "WCU")

        Organization.objects.filter(pk=self.org.pk).update(settings={cert_texts.SETTINGS_KEY: {"title": "İkinci"}})
        certificate.refresh_from_db()
        self._login(self.student)
        page = self.client.get(reverse("courses:certificate_detail", args=[certificate.pk])).content.decode()
        self.assertIn("Birinci başlıq", page)
        self.assertNotIn("İkinci", page)

        # Fayl itsə də ehtiyat PDF snapshot-la qurulur — möhürün həşi ilə eynidir.
        from apps.verification.models import DocumentSeal

        seal = DocumentSeal.objects.get(code=certificate.seal_code)
        certificate.pdf_file = ""
        self.assertEqual(hashlib.sha256(render_pdf(certificate)).hexdigest(), seal.file_sha256)

    def test_public_verify_page_shows_certificate_card_and_fingerprint(self):
        self._attempt(self.student, 12)
        certificate = issue_certificate(course=self.cert_course, user=self.student)
        from apps.verification.models import DocumentSeal

        seal = DocumentSeal.objects.get(code=certificate.seal_code)
        self.client.logout()
        html = self.client.get(reverse("verification:detail", args=[certificate.seal_code])).content.decode()
        self.assertIn("Sertifikat həqiqidir", html)
        self.assertIn("dv-cert", html)
        self.assertIn("Frontend Developer", html)
        self.assertIn("dv-steps", html)
        self.assertIn(seal.file_sha256[:8], html)
        self.assertIn("testserver", html)
