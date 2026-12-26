"""İmzalanmış nüsxənin yüklənməsi və yoxlanması, sənədin səhifəsi, imza dialoqunun iki halı."""

import re
from unittest import mock

from django.test import override_settings

import pytest

from apps.digital_signatures.public import PdfInspection, Verdict
from apps.esd.constants import CopyKind
from apps.esd.services import reauth, signature_check, signed_copies, workflow
from core.constants import AuditAction

from .factories import key
from .signers import Signers
from .test_api import ApiTestCase
from .test_cabinet_lists import CabinetTestCase

pytestmark = pytest.mark.postgres
PERSONAL, ACCOUNT = "Şəxsi elektron imza", "Hesab təsdiqi ilə imza"


class SignedPageTest(Signers, ApiTestCase, CabinetTestCase):
    def setUp(self):
        super().setUp()
        self.open_centre()
        self.give_signature(self.signer)
        self.document = self.real_document((1, "sign", self.signer), (2, "sign", self.executor))

    def html(self, user):
        return self.page(user, doc=str(self.document.pk))

    def signed(self):
        self.sign(self.document, self.signer)
        return self.document.current_version.signed_copies.get()

    def test_dialog_has_two_states(self):
        html = self.html(self.signer)
        for part in (
            "data-personal",
            'id="esdSignSignature"',
            'id="esdSignCode"',
            "personal_sign.js",
            "Şəxsi elektron imzanız",
        ):
            self.assertIn(part, html)
        self.assertNotIn(ACCOUNT, html)
        self.assertNotIn("value=", re.search(r'<input[^>]*id="esdSignSignature"[^>]*>', html).group(0))
        self.sign(self.document, self.signer)
        html = self.html(self.executor)
        for part in ("data-personal", 'id="esdSignSignature"', "personal_sign.js"):
            self.assertNotIn(part, html)
        self.assertIn(ACCOUNT, html)
        self.assertIn("section=my-esign", html)

    def test_page_and_payload_tell_the_methods_apart(self):
        self.sign(self.document, self.signer)
        self.assertNotIn("esd-method--account", self.html(self.author))
        self.decide(self.document, self.executor, workflow.sign_step)
        html = self.html(self.author)
        self.assertEqual((html.count("esd-method--personal"), html.count("esd-method--account")), (2, 2))
        data = self.json(self.call(self.author, "detail", self.document.pk, method="get"))["document"]
        self.assertEqual([step["signature"]["label"] for step in data["steps"]], [PERSONAL, ACCOUNT])
        labels = [row["signature"]["label"] for row in data["events"] if row["signature"]]
        self.assertEqual(labels, [PERSONAL, ACCOUNT])

    def test_payload_says_how_the_viewer_signs(self):
        for user, method in ((self.signer, "personal"), (self.executor, None), (self.author, None)):
            data = self.json(self.call(user, "detail", self.document.pk, method="get"))["document"]
            self.assertEqual(data["sign_method"], method)

    def test_signed_copy_is_the_primary_download(self):
        self.assertNotIn("İmzalanmış nüsxə", self.html(self.author))
        copy = self.signed()
        html = self.html(self.author)
        self.assertLess(html.index("İmzalanmış nüsxə"), html.index("Əsl fayl (imzasız)"))
        reply = self.call(self.author, "signed_download", self.document.pk, copy.pk, method="get")
        data = b"".join(reply.streaming_content)
        self.assertEqual(data, signed_copies.current_input(copy.version).data)
        self.assertEqual(reply["Content-Type"], "application/pdf")
        self.assertIn("no-store", reply["Cache-Control"])
        self.assertEqual(self.audit(AuditAction.EXPORT).latest("created_at").changes["part"], "signed_copy")
        original = self.call(self.author, "version_download", self.document.pk, copy.version_id, method="get")
        self.assertNotEqual(b"".join(original.streaming_content), data)

    def test_downloads_follow_the_version(self):
        copy = self.signed()
        self.json(self.call(self.approver, "signed_download", self.document.pk, copy.pk, method="get"), 404)
        self.json(self.call(self.approver, "signatures", self.document.pk, copy.version_id, method="get"), 404)
        other = self.real_document((1, "sign", self.signer))
        self.json(self.call(self.author, "signed_download", other.pk, copy.pk, method="get"), 404)
        # Yalnız köhnə versiyada iştirak edən yeni versiyanın nüsxəsini görmür.
        self.decide(self.document, self.executor, workflow.return_step, comment="Düzəliş lazımdır")
        self.route(self.document, (1, "sign", self.signer), (2, "approve", self.approver))
        self.submit(self.document)
        new = self.signed_again()
        self.assertEqual(
            self.call(self.executor, "signed_download", self.document.pk, copy.pk, method="get").status_code, 200
        )
        self.json(self.call(self.executor, "signed_download", self.document.pk, new.pk, method="get"), 404)
        self.json(self.call(self.executor, "signatures", self.document.pk, new.version_id, method="get"), 404)

    def test_view_as_never_opens_a_confidential_copy(self):
        self.document = self.real_document((1, "sign", self.signer), confidentiality="confidential")
        copy = self.signed()
        for name, pk in (("signed_download", copy.pk), ("signatures", copy.version_id)):
            self.assertEqual(self.call(self.author, name, self.document.pk, pk, method="get").status_code, 200)
            self.json(self.call(self.author, name, self.document.pk, pk, method="get", view_as=True), 404)

    def signed_again(self):
        self.sign(self.document, self.signer)
        return self.document.current_version.signed_copies.get()

    def test_check_shows_who_when_and_the_result(self):
        copy = self.signed()
        args = ("signatures", self.document.pk, copy.version_id)
        data = self.json(self.call(self.author, *args, method="get"))["check"]
        self.assertEqual(data["verdict"]["value"], "valid")
        row = data["signatures"][0]
        self.assertEqual(row["signer"], self.signer.get_full_name())
        self.assertEqual((row["kind"], row["verdict"]["label"], row["earlier"]), (PERSONAL, "Etibarlıdır", False))
        self.assertRegex(row["signed_label"], r"^\d\d\.\d\d\.\d{4} \d\d:\d\d$")
        with mock.patch.object(signature_check, "inspect_pdf", return_value=PdfInspection(Verdict.BUSY)):
            reply = self.json(self.call(self.author, *args, method="get"), 429)
        self.assertIn("Bir az sonra", reply["errors"]["__all__"][0])
        with mock.patch.object(signature_check, "RATE", "1/10m"):
            self.json(self.call(self.author, *args, method="get"), 429)
        self.assertIn("data-esd-check=", self.html(self.author))

    def test_signature_brought_with_the_file_is_marked(self):
        self.sign(self.document, self.signer)
        data = signed_copies.current_input(self.document.current_version).data
        from django.core.files.uploadedfile import SimpleUploadedFile

        again = self.real_document(
            (1, "sign", self.signer), upload=SimpleUploadedFile("imzali.pdf", data, content_type="application/pdf")
        )
        self.sign(again, self.signer)
        rows = self.json(self.call(self.author, "signatures", again.pk, again.current_version_id, method="get"))
        self.assertEqual([row["earlier"] for row in rows["check"]["signatures"]], [True, False])

    def test_missing_seal_is_shown_and_only_the_registrar_can_repeat(self):
        self.sign(self.document, self.signer)
        self.decide(self.document, self.executor, workflow.sign_step)
        call = {"document_id": self.document.pk, "organization": self.org, "actor": self.registrar}
        workflow.register_document(**call, idempotency_key=key())
        self.assertNotIn("Möhür vurulmayıb", self.html(self.author))  # möhür söndürülüb
        with override_settings(ESD_PDF_SEAL_ENABLED=True):
            self.assertIn("Möhür vurulmayıb", self.html(self.author))
            self.assertNotIn("Möhürü vur", self.html(self.author))
            self.assertIn("Möhürü vur", self.html(self.registrar))
            self.json(self.call(self.registrar, "seal", self.document.pk))
            html = self.html(self.registrar)
            self.assertNotIn("Möhür vurulmayıb", html)
            self.assertNotIn("Möhürü vur", html)
            self.assertIn(str(CopyKind.SEAL.label), html)

    def test_account_password_is_not_checked_for_a_certificate_holder(self):
        step = self.step(self.document, self.signer)
        with mock.patch.object(reauth, "_reserve_attempt") as reserve:
            data = {"decision": "sign", "idempotency_key": key(), "password": "x"}
            self.json(self.call(self.signer, "step_decide", step.pk, data=data), 403)
        reserve.assert_not_called()
