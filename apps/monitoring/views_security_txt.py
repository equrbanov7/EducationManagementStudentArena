"""RFC 9116 ``/.well-known/security.txt`` — zəiflik tapan tədqiqatçı kimə yazsın (SOC 2026-12-15).

``SECURITY_TXT_CONTACT`` (məs. ``mailto:it@wcu.edu.az``) boşdursa 404 — əlaqə ünvanını sahib verir.
``Expires`` hər cavabda +180 gün hesablanır (RFC: ≤ 1 il), ona görə fayl heç vaxt «köhnəlmir».
"""

from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.http import Http404, HttpResponse
from django.utils import timezone
from django.views.decorators.http import require_GET


@require_GET
def security_txt(request):
    contact = (getattr(settings, "SECURITY_TXT_CONTACT", "") or "").strip()
    if not contact:
        raise Http404
    expires = (timezone.now() + timedelta(days=180)).replace(microsecond=0)
    # Publik domen üstündür: SITE_URL LAN ünvanı ola bilər, daxili IP açıq fayla düşməsin.
    site = (getattr(settings, "DOCUMENT_VERIFY_BASE_URL", "") or getattr(settings, "SITE_URL", "") or "").rstrip("/")
    lines = [f"Contact: {contact}", f"Expires: {expires.strftime('%Y-%m-%dT%H:%M:%SZ')}"]
    lines.append("Preferred-Languages: az, en, ru")
    if site.startswith("https://"):
        lines.append(f"Canonical: {site}/.well-known/security.txt")
    response = HttpResponse("\n".join(lines) + "\n", content_type="text/plain; charset=utf-8")
    response["Cache-Control"] = "public, max-age=86400"
    return response
