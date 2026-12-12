"""Təhlükəsizlik auditi 2026-12-12 — müştəri ``X-Request-ID`` başlığı audit sətrini yıxmamalıdır.

Əvvəl başlıq ``AuditLog.request_id`` (UUIDField) sahəsinə düşürdü; UUID olmayan dəyər INSERT-i yıxır, audit sətri
səssizcə itirdi. İndi middleware yalnız UUID qəbul edir, ``audit_request_id`` isə hər halda etibarlı UUID / ``None`` verir.
"""

from __future__ import annotations

import uuid
from types import SimpleNamespace

from django.http import HttpResponse
from django.test import RequestFactory, SimpleTestCase

from core.audit import audit_request_id
from core.middleware import RequestIdMiddleware


class RequestIdHeaderTest(SimpleTestCase):
    def _resolve(self, header):
        seen = {}

        def view(request):
            seen["id"] = request.request_id
            return HttpResponse("ok")

        request = RequestFactory().get("/", HTTP_X_REQUEST_ID=header)
        RequestIdMiddleware(view)(request)
        return seen["id"]

    def test_non_uuid_header_is_replaced(self):
        value = self._resolve("'; DROP TABLE x; --")
        self.assertEqual(uuid.UUID(str(value)).hex, str(value).replace("-", ""))

    def test_uuid_header_is_kept(self):
        given = uuid.uuid4()
        self.assertEqual(uuid.UUID(str(self._resolve(str(given)))), given)

    def test_audit_request_id_never_raises(self):
        self.assertIsNone(audit_request_id(SimpleNamespace(request_id="not-a-uuid")))
        self.assertIsNone(audit_request_id(SimpleNamespace()))
        given = uuid.uuid4()
        self.assertEqual(audit_request_id(SimpleNamespace(request_id=given.hex)), given)
