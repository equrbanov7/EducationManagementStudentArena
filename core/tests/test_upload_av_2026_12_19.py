"""ClamAV (clamd INSTREAM) yükləmə yoxlaması — sərtləşdirmə 2026-12-19.

Saxta clamd: 127.0.0.1:0 üzərində thread + socket; INSTREAM protokolunu (4 baytlıq big-endian uzunluq,
sıfır uzunluqlu son hissə) həqiqətən parse edir, aldığı baytları yadda saxlayır.
"""

from __future__ import annotations

import socket
import struct
import threading

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile

import pytest

from core import upload_av
from core.metrics import REGISTRY
from core.upload_security import validate_uploaded_file

PDF = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n" + b"x" * (200 * 1024)  # > 3 hissə (64 KiB)
EICAR_SIG = "Eicar-Test-Signature"


def _metric(event):
    return REGISTRY.get_sample_value("ems_hardening_events_total", {"event": event}) or 0.0


def _recv_exact(conn, size):
    data = b""
    while len(data) < size:
        part = conn.recv(size - len(data))
        if not part:
            raise ConnectionError("closed")
        data += part
    return data


class FakeClamd:
    """mode: ``ok`` | ``found`` | ``error`` | ``silent`` (cavab vermir → timeout)."""

    def __init__(self, mode="ok"):
        self.mode = mode
        self.received = []
        self.commands = []
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self._sock.bind(("127.0.0.1", 0))
        self._sock.listen(5)
        self._sock.settimeout(5)
        self.port = self._sock.getsockname()[1]
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._serve, daemon=True)
        self._thread.start()

    def _serve(self):
        while not self._stop.is_set():
            try:
                conn, _addr = self._sock.accept()
            except OSError:
                return
            with conn:
                conn.settimeout(5)
                try:
                    self._handle(conn)
                except OSError:
                    pass

    def _handle(self, conn):
        command = b""
        while not command.endswith(b"\0"):
            command += _recv_exact(conn, 1)
        self.commands.append(command)
        payload = b""
        while True:
            (length,) = struct.unpack(">I", _recv_exact(conn, 4))
            if length == 0:
                break
            payload += _recv_exact(conn, length)
        self.received.append(payload)
        if self.mode == "silent":
            self._stop.wait(3)
            return
        reply = {
            "ok": b"stream: OK\0",
            "found": f"stream: {EICAR_SIG} FOUND\0".encode(),
            "error": b"INSTREAM size limit exceeded. ERROR\0",
        }[self.mode]
        conn.sendall(reply)

    def close(self):
        self._stop.set()
        self._sock.close()
        self._thread.join(timeout=5)


@pytest.fixture
def clamd(settings):
    servers = []

    def start(mode="ok", **overrides):
        server = FakeClamd(mode)
        servers.append(server)
        settings.CLAMAV_ENABLED = True
        settings.CLAMAV_HOST = "127.0.0.1"
        settings.CLAMAV_PORT = server.port
        settings.CLAMAV_TIMEOUT = 2
        settings.CLAMAV_FAIL_CLOSED = False
        settings.CLAMAV_MAX_SCAN_BYTES = 64 * 1024 * 1024
        for key, value in overrides.items():
            setattr(settings, key, value)
        return server

    yield start
    for server in servers:
        server.close()


def _free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def _pdf():
    return SimpleUploadedFile("doc.pdf", PDF, content_type="application/pdf")


def test_clean_file_streams_whole_content_and_restores_position(clamd):
    server = clamd("ok")
    upload = _pdf()
    upload.seek(7)
    result = upload_av.scan_uploaded_file(upload)
    assert result.is_clean
    assert server.commands == [b"zINSTREAM\0"]
    assert server.received == [PDF]  # başdan, bütöv, hissə-hissə
    assert upload.tell() == 7


def test_found_returns_signature(clamd):
    clamd("found")
    result = upload_av.scan_uploaded_file(_pdf())
    assert result.is_infected
    assert result.signature == EICAR_SIG


@pytest.mark.django_db
def test_enforce_infected_raises_without_signature_and_audits(clamd):
    from apps.audit.models import AuditLog

    clamd("found")
    before = _metric("upload_malware")
    upload = _pdf()
    with pytest.raises(ValidationError) as excinfo:
        upload_av.enforce_upload_av(upload)
    message = " ".join(excinfo.value.messages)
    assert EICAR_SIG not in message
    assert "zərərli" in message
    assert _metric("upload_malware") == before + 1
    entry = AuditLog.objects.get(resource_type="upload.malware_blocked")
    assert entry.action == "deny"
    assert EICAR_SIG in str(entry.new_values)
    assert upload.tell() == 0


def test_clamd_error_reply_fails_open_by_default(clamd):
    clamd("error")
    before = _metric("upload_av_error")
    assert upload_av.scan_uploaded_file(_pdf()).is_error
    upload_av.enforce_upload_av(_pdf())  # istisna yoxdur
    assert _metric("upload_av_error") == before + 1


def test_unreachable_clamd_fails_open(clamd):
    clamd("ok", CLAMAV_PORT=_free_port())
    before = _metric("upload_av_error")
    upload = _pdf()
    upload.seek(3)
    upload_av.enforce_upload_av(upload)
    assert _metric("upload_av_error") == before + 1
    assert upload.tell() == 3


def test_unreachable_clamd_fails_closed_when_configured(clamd):
    clamd("ok", CLAMAV_PORT=_free_port(), CLAMAV_FAIL_CLOSED=True)
    with pytest.raises(ValidationError) as excinfo:
        upload_av.enforce_upload_av(_pdf())
    assert "yoxlanıla bilmədi" in " ".join(excinfo.value.messages)


def test_timeout_is_an_error(clamd):
    clamd("silent", CLAMAV_TIMEOUT=0.5, CLAMAV_FAIL_CLOSED=True)
    upload = _pdf()
    with pytest.raises(ValidationError):
        upload_av.enforce_upload_av(upload)
    assert upload.tell() == 0


def test_disabled_does_not_connect(clamd, settings):
    server = clamd("found")
    settings.CLAMAV_ENABLED = False
    validate_uploaded_file(_pdf())
    upload_av.enforce_upload_av(_pdf())
    assert server.received == []


def test_oversize_file_is_skipped(clamd):
    server = clamd("found", CLAMAV_MAX_SCAN_BYTES=1024)
    result = upload_av.scan_uploaded_file(_pdf())
    assert result.status == upload_av.SKIPPED
    upload_av.enforce_upload_av(_pdf())  # virus cavabı olsa da yoxlanmır
    assert server.received == []


def test_validate_uploaded_file_runs_av_last_and_blocks(clamd):
    server = clamd("found")
    with pytest.raises(ValidationError):
        with pytest.MonkeyPatch.context() as mp:
            mp.setattr(upload_av, "_audit_malware", lambda *a, **k: None)
            validate_uploaded_file(_pdf())
    assert server.received == [PDF]
    # ucuz yoxlama rədd edirsə clamd-ə heç getmir
    with pytest.raises(ValidationError):
        validate_uploaded_file(SimpleUploadedFile("shell.php", b"<?php 1;", content_type="text/plain"))
    assert len(server.received) == 1


def test_validate_uploaded_file_clean_keeps_position_and_scans_once(clamd):
    server = clamd("ok")
    upload = _pdf()
    validate_uploaded_file(upload)
    validate_uploaded_file(upload)  # forma + model validatoru: ikinci dəfə yenidən göndərilmir
    assert upload.tell() == 0
    assert upload.read() == PDF
    assert len(server.received) == 1


def test_parse_reply_variants():
    assert upload_av._parse_reply(b"stream: OK\0").is_clean
    found = upload_av._parse_reply(b"stream: Win.Test.EICAR_HDB-1 FOUND\0")
    assert found.is_infected and found.signature == "Win.Test.EICAR_HDB-1"
    assert upload_av._parse_reply(b"").is_error
