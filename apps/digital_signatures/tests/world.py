"""İmza mərkəzi testlərinin ortaq qurucuları."""

from __future__ import annotations

import datetime as dt
import zlib
from io import BytesIO

from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.digital_signatures.models import PersonalSignatureRequest
from apps.digital_signatures.services import authority
from apps.organizations.models import Organization
from core.constants import OrganizationType
from core.rls import bypass_rls

BASE_URL = "https://ems.example.org"
REASON = "Açar daşıyıcısı itirilib, ehtiyat üçün ləğv edilir."


def make_organization(slug: str, name: str = "Qərbi Kaspi Universiteti"):
    owner = get_user_model().objects.create_user(f"{slug}_owner", f"{slug}@example.org", "x")
    with bypass_rls():
        return Organization.objects.create(
            name=name,
            slug=slug,
            org_type=OrganizationType.UNIVERSITY,
            owner=owner,
            status="active",
            is_active=True,
        )


def make_centre(organization, *, days_ago: int = 0):
    """→ ``(AuthoritySet, kök açar)``; ``days_ago`` — mərkəz neçə gün əvvəl qurulub."""
    keys = []
    result = authority.bootstrap(
        organization=organization,
        store_root_key=keys.append,
        base_url=BASE_URL,
        now=timezone.now() - dt.timedelta(days=days_ago),
    )
    return result, keys[0]


def make_pdf(text: str = "Rəsmi sənəd", pages: int = 1) -> bytes:
    import fitz

    document = fitz.open()
    for number in range(pages):
        document.new_page().insert_text((72, 72), f"{text} {number + 1}")
    return document.tobytes(no_new_id=True)


def edit_pdf(data: bytes) -> bytes:
    """Sənədə sonradan (artımlı əlavə ilə) mətn yazır — əvvəlki baytlar toxunulmaz qalır."""
    from pyhanko.pdf_utils import generic
    from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter

    writer = IncrementalPdfFileWriter(BytesIO(data), strict=False)
    stream = generic.StreamObject(stream_data=b"BT /helv 24 Tf 72 300 Td (GPA 100) Tj ET")
    writer.add_stream_to_page(0, writer.add_object(stream))
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def make_user(username: str):
    return get_user_model().objects.create_user(username, f"{username}@example.org", "x")


def make_approved_request(organization, applicant, *, fingerprint: str = "0" * 64):
    """İki nəfərin təsdiqlədiyi, sertifikatı hələ verilməmiş müraciət (xam sətir; servis yox)."""
    first, second = make_user(f"{applicant.username}_id"), make_user(f"{applicant.username}_hr")
    now = timezone.now()
    with bypass_rls():
        row = PersonalSignatureRequest.objects.create(
            organization=organization,
            applicant=applicant,
            full_name="Aysel Məmmədova",
            public_key=b"x",
            public_key_fingerprint=fingerprint,
            key_blob=b"x",
        )
        row.status = "id_checked"
        row.id_checked_by, row.id_checked_by_name, row.id_checked_at = first, "Birinci", now
        row.approved_by, row.approved_by_name, row.approved_at = second, "İkinci", now
        row.save()
    return row


def endless_pdf(entries: int, widths: bytes = b"[0 0 0]", raw: bytes = b"") -> bytes:
    """Bir neçə yüz baytlıq fayl: obyekt cədvəli ``entries`` sətir elan edir, sətirlərin uzunluğu isə sıfırdır."""
    body = (
        b"%PDF-1.5\n1 0 obj\n<</Type/Catalog/Pages 2 0 R>>\nendobj\n"
        b"2 0 obj\n<</Type/Pages/Kids[]/Count 0>>\nendobj\n"
    )
    packed, offset = zlib.compress(raw, 9), len(body)
    head = b"3 0 obj\n<</Type/XRef/Root 1 0 R/W%s/Size %d/Filter/FlateDecode/Length %d>>\nstream\n"
    tail = b"\nendstream\nendobj\nstartxref\n%d\n%%%%EOF\n"
    return body + head % (widths, entries, len(packed)) + packed + tail % offset
