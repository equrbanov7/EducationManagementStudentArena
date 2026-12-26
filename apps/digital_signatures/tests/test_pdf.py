"""PDF möhürü və imza yoxlaması: dəyişiklik, ləğv, yad təşkilat, vaxt, düşmən girişi."""

from __future__ import annotations

import datetime as dt
import random
import re
import tempfile
import time
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.digital_signatures.public import (
    NoActiveSealError,
    SealingError,
    Verdict,
    has_active_seal,
    inspect_pdf,
    seal_pdf,
)
from apps.digital_signatures.services import authority
from core.rls import bypass_rls

from .world import BASE_URL, REASON, edit_pdf, make_centre, make_organization, make_pdf


class _SealedCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = make_organization("dsigpdf")
        cls.centre, cls.root_key = make_centre(cls.organization, days_ago=10)
        cls.other = make_organization("dsigpdfb", "Başqa Universitet")
        make_centre(cls.other)
        cls.original = make_pdf()
        cls.sealed = seal_pdf(cls.original, organization=cls.organization, reason="Sınaq sənədi")

    def inspect(self, data, organization=None):
        return inspect_pdf(data, organization=organization or self.organization)


class SealTest(_SealedCase):
    def test_sealed_pdf_is_valid(self):
        result = self.inspect(self.sealed)
        self.assertTrue(result.is_valid, result)
        (report,) = result.signatures
        self.assertTrue(report.intact and report.trusted and report.covers_whole_file)
        self.assertFalse(report.modified_after)
        self.assertEqual((report.status_now, report.status_at_signing, report.kind), ("active", "active", "org_seal"))
        self.assertIn("Elektron möhür", report.signer)
        self.assertLess(abs(report.claimed_time - timezone.now()), dt.timedelta(minutes=5))

    def test_sealing_is_an_incremental_update(self):
        self.assertTrue(self.sealed.startswith(self.original))

    def test_same_input_and_time_give_the_same_bytes(self):
        """Vaxt ayrı saniyələrdə olsa da baytlar eynidir (kitabxananın öz «indi»si fayla düşmür)."""
        moment = timezone.now()
        first = seal_pdf(self.original, organization=self.organization, reason="r", signing_time=moment)
        time.sleep(1.1)
        second = seal_pdf(self.original, organization=self.organization, reason="r", signing_time=moment)
        self.assertEqual(first, second)
        later = seal_pdf(
            self.original, organization=self.organization, reason="r", signing_time=moment + dt.timedelta(seconds=1)
        )
        self.assertNotEqual(first, later)

    def test_signature_properties_name_the_server_clock_and_embed_the_chain(self):
        from pyhanko.pdf_utils.reader import PdfFileReader

        (signature,) = PdfFileReader(BytesIO(self.sealed)).embedded_signatures
        self.assertIn("serverin saatına görədir", signature.sig_object["/Reason"])
        self.assertEqual(signature.sig_object["/SubFilter"], "/ETSI.CAdES.detached")
        self.assertEqual(len(signature.other_embedded_certs), 2)

    def test_second_seal_keeps_the_first_valid(self):
        twice = seal_pdf(self.sealed, organization=self.organization, reason="İkinci")
        result = self.inspect(twice)
        self.assertTrue(result.is_valid, result)
        self.assertEqual([r.covers_whole_file for r in result.signatures], [False, True])

    def test_every_use_of_the_key_is_audited(self):
        with bypass_rls():
            before = AuditLog.objects.filter(resource_type="digital_signatures.seal_use").count()
        seal_pdf(self.original, organization=self.organization, reason="Qeyd", actor=self.organization.owner)
        with bypass_rls():
            rows = AuditLog.objects.filter(resource_type="digital_signatures.seal_use").order_by("created_at")
            self.assertEqual(rows.count(), before + 1)
            self.assertEqual((rows.last().user, rows.last().reason), (self.organization.owner, "Qeyd"))

    def test_no_signature_is_released_when_the_audit_fails(self):
        with patch("apps.digital_signatures.services.sealing.log_action", side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                seal_pdf(self.original, organization=self.organization, reason="r")

    def test_unusable_seal_or_file(self):
        without = make_organization("dsigpdfc")
        self.assertFalse(has_active_seal(without))
        with self.assertRaises(NoActiveSealError):
            seal_pdf(self.original, organization=without, reason="r")
        with self.assertRaises(NoActiveSealError):
            seal_pdf(
                self.original,
                organization=self.organization,
                reason="r",
                signing_time=timezone.now() - dt.timedelta(days=30),
            )
        with self.assertRaises(SealingError):
            seal_pdf(b"not a pdf", organization=self.organization, reason="r")

    def test_works_inside_a_running_event_loop(self):
        import asyncio

        from apps.digital_signatures.services.sealing import run_coroutine

        async def inner():
            return 7

        async def outer():
            return run_coroutine(inner())

        self.assertEqual(asyncio.run(outer()), 7)


class InspectTest(_SealedCase):
    def test_unsigned_file(self):
        self.assertEqual(self.inspect(self.original).verdict, Verdict.NO_SIGNATURE)

    def test_one_changed_byte_in_the_content(self):
        position = self.sealed.index(b"/MediaBox") + len(b"/MediaBox[0 0 ")
        changed = bytearray(self.sealed)
        self.assertTrue(chr(changed[position]).isdigit())
        changed[position] = ord("7") if changed[position] != ord("7") else ord("6")
        result = self.inspect(bytes(changed))
        self.assertEqual(result.verdict, Verdict.MODIFIED)
        self.assertFalse(result.signatures[0].intact)

    def test_no_single_byte_change_passes_as_valid(self):
        """İmza konteynerinin öz yeri imzalanmır (PDF imzasının quruluşu belədir) — qalan hər bayt qorunur."""
        generator = random.Random(20261226)
        hole = range(
            self.sealed.index(b"/Contents <") + 10, self.sealed.index(b">", self.sealed.index(b"/Contents <")) + 1
        )
        positions = [p for p in range(len(self.sealed)) if p not in hole]
        for position in generator.sample(positions, 300):
            changed = bytearray(self.sealed)
            changed[position] ^= 1 << generator.randrange(8)
            with self.subTest(position=position):
                self.assertNotEqual(self.inspect(bytes(changed)).verdict, Verdict.VALID)

    def test_content_smuggled_into_the_signature_gap_is_reported(self):
        start = self.sealed.index(b"/Contents <") + 11
        changed = self.sealed[: start + 40] + b">/X(zz)<" + self.sealed[start + 48 :]
        self.assertNotEqual(self.inspect(changed).verdict, Verdict.VALID)

    def test_appended_edit_is_reported(self):
        edited = edit_pdf(self.sealed)
        self.assertTrue(edited.startswith(self.sealed))
        result = self.inspect(edited)
        self.assertEqual(result.verdict, Verdict.MODIFIED)
        self.assertTrue(result.signatures[0].intact and result.signatures[0].modified_after)

    def test_edit_hidden_under_a_new_seal_is_reported(self):
        resealed = seal_pdf(edit_pdf(self.sealed), organization=self.organization, reason="r")
        self.assertEqual(self.inspect(resealed).verdict, Verdict.MODIFIED)

    def test_trailing_bytes_are_reported(self):
        self.assertEqual(self.inspect(self.sealed + b"\n% extra\n").verdict, Verdict.MODIFIED)

    def test_annotation_drawn_over_the_page_is_reported(self):
        import fitz

        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sealed.pdf"
            path.write_bytes(self.sealed)
            with fitz.open(path) as document:
                document[0].add_freetext_annot(fitz.Rect(60, 60, 300, 100), "GPA 100")
                document.saveIncr()
            changed = path.read_bytes()
        self.assertTrue(changed.startswith(self.sealed))
        self.assertEqual(self.inspect(changed).verdict, Verdict.MODIFIED)

    def test_foreign_signature_added_after_the_seal(self):
        mixed = seal_pdf(self.sealed, organization=self.other, reason="yad")
        result = self.inspect(mixed)
        self.assertEqual([r.verdict for r in result.signatures], [Verdict.VALID, Verdict.UNKNOWN_SIGNER])
        self.assertEqual(result.verdict, Verdict.UNKNOWN_SIGNER)

    def test_another_organization_is_not_trusted(self):
        result = self.inspect(self.sealed, self.other)
        self.assertEqual(result.verdict, Verdict.UNKNOWN_SIGNER)
        (report,) = result.signatures
        self.assertTrue(report.intact)
        self.assertFalse(report.trusted)
        self.assertIsNone(report.status_now)

    def test_revoked_certificate(self):
        authority.revoke_certificate(organization=self.organization, serial=self.centre.seal.serial, reason=REASON)
        result = self.inspect(self.sealed)
        self.assertEqual(result.verdict, Verdict.REVOKED)
        report = result.signatures[0]
        self.assertEqual((report.status_now, report.status_at_signing), ("revoked", "active"))

    def test_compromised_authority_invalidates_its_seals(self):
        authority.reissue_issuing(
            organization=self.organization, root_key=self.root_key, base_url=BASE_URL, revoke_reason=REASON
        )
        self.assertEqual(self.inspect(self.sealed).verdict, Verdict.REVOKED)
        fresh = seal_pdf(self.original, organization=self.organization, reason="r")
        self.assertTrue(self.inspect(fresh).is_valid)

    def test_renewal_keeps_old_documents_valid(self):
        authority.renew_seal(organization=self.organization, base_url=BASE_URL)
        self.assertTrue(self.inspect(self.sealed).is_valid)

    def test_expired_now_but_valid_when_signed(self):
        old = make_organization("dsigpdfold")
        make_centre(old, days_ago=400)
        signed_at = timezone.now() - dt.timedelta(days=300)
        with patch("apps.digital_signatures.services.sealing.timezone.now", return_value=signed_at):
            sealed = seal_pdf(self.original, organization=old, reason="r")
        result = self.inspect(sealed, old)
        self.assertTrue(result.is_valid, result)
        self.assertEqual(result.signatures[0].status_now, "expired")
        self.assertFalse(has_active_seal(old))
        with self.assertRaises(NoActiveSealError):
            seal_pdf(self.original, organization=old, reason="r")

    def test_signed_outside_the_validity_window(self):
        with patch("apps.digital_signatures.services.sealing.active_seal", return_value=self._seal_row()):
            sealed = seal_pdf(
                self.original,
                organization=self.organization,
                reason="r",
                signing_time=timezone.now() + dt.timedelta(days=800),
            )
        self.assertEqual(self.inspect(sealed).verdict, Verdict.EXPIRED)

    def _seal_row(self):
        from apps.digital_signatures.models import SigningCertificate

        with bypass_rls():
            return SigningCertificate.objects.select_related("issuer__parent", "organization").get(
                pk=self.centre.seal.pk
            )


class HostileInputTest(_SealedCase):
    def test_garbage_is_unreadable(self):
        for data in (
            b"",
            None,
            b"GIF89a",
            b"%PDF-",
            b"%PDF-1.7\n" + b"\x00" * 5000,
            self.sealed[: len(self.sealed) // 3],
        ):
            with self.subTest(size=len(data or b"")):
                self.assertEqual(self.inspect(data).verdict, Verdict.UNREADABLE)

    @override_settings(ESD_PDF_INSPECT_MAX_MB=1)
    def test_oversized_file_is_not_parsed(self):
        with patch("apps.digital_signatures.services.inspection.PdfFileReader") as reader:
            result = self.inspect(self.original + b" " * (1024 * 1024))
        self.assertEqual(result.verdict, Verdict.UNREADABLE)
        reader.assert_not_called()

    def test_encrypted_file_is_unreadable(self):
        import fitz

        with fitz.open(stream=self.original, filetype="pdf") as document:
            encrypted = document.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="a", owner_pw="b")
        self.assertEqual(self.inspect(encrypted).verdict, Verdict.UNREADABLE)

    def test_too_many_revisions_are_refused(self):
        data = self.sealed
        for _ in range(45):
            data = edit_pdf(data)
        self.assertEqual(self.inspect(data).verdict, Verdict.UNREADABLE)

    def test_decompression_bomb_is_bounded(self):
        import zlib

        bomb = zlib.compress(b"0" * (200 * 1024 * 1024), 9)
        body = b"%PDF-1.7\n"
        offset = len(body)
        body += (
            b"1 0 obj\n<</Type/XRef/Size 2/W[1 2 1]/Root 2 0 R/Filter/FlateDecode/Length %d>>\nstream\n" % len(bomb)
            + bomb
            + b"\nendstream\nendobj\nstartxref\n%d\n%%%%EOF" % offset
        )
        started = time.monotonic()
        self.assertEqual(self.inspect(body).verdict, Verdict.UNREADABLE)
        self.assertLess(time.monotonic() - started, 5)

    def test_random_corruption_never_raises_and_stays_fast(self):
        generator = random.Random(7)
        for _ in range(120):
            data = bytearray(self.sealed)
            for _ in range(generator.randrange(1, 40)):
                start = generator.randrange(len(data))
                data[start : start + generator.randrange(1, 30)] = generator.randbytes(generator.randrange(0, 30))
            started = time.monotonic()
            self.assertNotEqual(self.inspect(b"%PDF-" + bytes(data[5:])).verdict, Verdict.VALID)
            self.assertLess(time.monotonic() - started, 5)

    def test_numbers_replaced_with_huge_values(self):
        for pattern in (rb"/Size \d+", rb"/Count \d+", rb"startxref\s+\d+", rb"/Prev \d+", rb"/Length \d+"):
            for value in (b"999999999999", b"-1", b"0"):
                changed = re.sub(pattern, lambda m, value=value: re.sub(rb"-?\d+$", value, m.group()), self.sealed)
                with self.subTest(pattern=pattern, value=value):
                    started = time.monotonic()
                    self.inspect(changed)
                    self.assertLess(time.monotonic() - started, 5)

    def test_no_network_is_used(self):
        with patch("socket.socket.connect", side_effect=AssertionError("network")) as connect:
            with patch("socket.getaddrinfo", side_effect=AssertionError("dns")) as lookup:
                self.assertTrue(self.inspect(self.sealed).is_valid)
        connect.assert_not_called()
        lookup.assert_not_called()

    def test_database_failure_does_not_escape(self):
        from django.db import DatabaseError

        with patch("apps.digital_signatures.services.inspection._TrustStore", side_effect=DatabaseError):
            with self.assertLogs("digital_signatures", "ERROR"):
                self.assertEqual(self.inspect(self.sealed).verdict, Verdict.UNREADABLE)
