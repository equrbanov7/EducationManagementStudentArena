"""Yükləmə məzmunu: HEIF imzası + ofis makrosları (pentest 2026-12-09) — adi PDF / şəkil / Word keçir."""

from __future__ import annotations

import io
import zipfile

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase

from PIL import Image

from core.upload_security import validate_uploaded_file

ALLOWED = {".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".doc", ".docx"}
OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


def _file(name, content, content_type):
    return SimpleUploadedFile(name, content, content_type=content_type)


def _image(fmt):
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4), "white").save(buffer, format=fmt)
    return buffer.getvalue()


def _heif(brand=b"heic"):
    return b"\x00\x00\x00\x18ftyp" + brand + b"\x00\x00\x00\x00mif1heic" + b"\x00" * 64


def _ole(*names):
    directory = b"".join(name.encode("utf-16-le") + b"\x00\x00" for name in ("Root Entry", "WordDocument", *names))
    return OLE + b"\x00" * 504 + directory + b"\x00" * 256


def _ooxml(content_types='<?xml version="1.0"?><Types/>', extra=None):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", content_types)
        archive.writestr("word/document.xml", '<?xml version="1.0"?><w:document/>')
        for name, data in (extra or {}).items():
            archive.writestr(name, data)
    return buffer.getvalue()


DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


class UploadContentTests(SimpleTestCase):
    def ok(self, upload):
        validate_uploaded_file(upload, allowed_extensions=ALLOWED, max_size_mb=10)

    def bad(self, upload, text):
        with self.assertRaisesMessage(ValidationError, text):
            validate_uploaded_file(upload, allowed_extensions=ALLOWED, max_size_mb=10)

    def test_normal_files_pass(self):
        self.ok(_file("a.pdf", b"%PDF-1.7\n" + b"0" * 64, "application/pdf"))
        self.ok(_file("a.jpg", _image("JPEG"), "image/jpeg"))
        self.ok(_file("a.png", _image("PNG"), "image/png"))
        self.ok(_file("a.heic", _heif(), "image/heic"))
        self.ok(_file("a.heif", _heif(b"mif1"), "image/heif"))
        self.ok(_file("a.doc", _ole("1Table", "Data"), "application/msword"))
        self.ok(_file("a.docx", _ooxml(), DOCX))

    def test_heif_without_signature_is_rejected(self):
        html = b"<html><script>alert(1)</script></html>"
        self.bad(_file("x.heic", html, "text/plain"), "şəkil formatına")
        self.bad(_file("x.heif", b"\x00" * 64, "application/octet-stream"), "şəkil formatına")
        self.bad(_file("x.heic", _heif(b"avif"), "image/heic"), "şəkil formatına")

    def test_ole_with_macros_is_rejected(self):
        for stream in ("_VBA_PROJECT", "VBA", "Macros"):
            with self.subTest(stream=stream):
                self.bad(_file("m.doc", _ole(stream), "application/msword"), "Makros")

    def test_ooxml_with_macros_is_rejected(self):
        docm_types = (
            '<?xml version="1.0"?><Types><Override ContentType='
            '"application/vnd.ms-word.document.macroEnabled.main+xml"/></Types>'
        )
        self.bad(_file("m.docx", _ooxml(docm_types), DOCX), "Makros")
        self.bad(_file("m.docx", _ooxml(extra={"word/vbaProject.bin": b"\x00" * 16}), DOCX), "Makros")
        self.bad(_file("m.doc", _ooxml(extra={"word/vbaProject.bin": b"\x00" * 16}), "application/msword"), "Makros")

    def test_file_position_is_restored(self):
        upload = _file("a.doc", _ole("1Table"), "application/msword")
        upload.seek(5)
        self.ok(upload)
        self.assertEqual(upload.tell(), 5)
