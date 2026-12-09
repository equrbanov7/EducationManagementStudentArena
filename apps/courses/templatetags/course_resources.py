"""Resurs modalı üçün tip üzrə yükləmə siyasəti (2026-10-19) — ``apps/courses/resource_upload.py``.

``{% resource_upload_policy as policy %}`` → ``policy.video.accept`` / ``.hint`` / ``.max_bytes`` / ``.max_mb``
/ ``.extensions`` / ``.formats``. Modal data-atributlara yazır, xarici JS oradan oxuyur (CSP: inline JS yoxdur).
"""

from django import template

from apps.courses.certificates.exam_titles import display_exam_title
from apps.courses.certificates.switch import certificates_enabled, course_offers_certificate
from apps.courses.resource_upload import UPLOAD_BODY_MAX_BYTES, policy_for_template

register = template.Library()


@register.simple_tag
def resource_upload_policy():
    policy = policy_for_template()
    policy["body_max_bytes"] = UPLOAD_BODY_MAX_BYTES
    return policy


#: Mövzu təsvirində tanınan blok başlıqları (2026-12-03) → (açar, ikon). Qalan mətn adi abzas kimi qalır.
_TOPIC_BLOCKS = {
    "məqsəd": ("goal", "fa-bullseye"),
    "praktiki tapşırıq": ("task", "fa-screwdriver-wrench"),
    "tapşırıq": ("task", "fa-screwdriver-wrench"),
    "qeyd": ("note", "fa-circle-info"),
}


@register.filter
def topic_blocks(description):
    """Mövzu təsvirini abzaslara bölür: «Məqsəd: …» / «Praktiki tapşırıq: …» → başlıqlı blok.

    ``[{"kind", "icon", "label", "text"}]`` qaytarır; başlıqsız abzas ``kind="text"`` olur. HTML-ə çevrilmir —
    şablon avto-escape ilə çap edir.
    """
    blocks = []
    for paragraph in str(description or "").replace("\r\n", "\n").split("\n\n"):
        paragraph = paragraph.strip()
        if not paragraph:
            continue
        label, sep, rest = paragraph.partition(":")
        meta = _TOPIC_BLOCKS.get(label.strip().lower()) if sep and len(label) <= 24 else None
        if meta is not None and rest.strip():
            blocks.append({"kind": meta[0], "icon": meta[1], "label": label.strip(), "text": rest.strip()})
        else:
            blocks.append({"kind": "text", "icon": "", "label": "", "text": paragraph})
    return blocks


@register.simple_tag(takes_context=True)
def my_course_certificates(context, limit=12):
    """Daxil olmuş istifadəçinin kurs sertifikatları (yenidən köhnəyə) — «Kurslarım» bölməsinin zolağı (2026-12-03).

    Sorğu cari təşkilatın RLS-i altındadır; yalnız istifadəçinin ÖZ sertifikatları.
    """
    from apps.courses.models import CourseCertificate

    request = context.get("request")
    user = getattr(request, "user", None)
    if not getattr(user, "is_authenticated", False) or getattr(request, "is_view_as", False):
        return []
    if not certificates_enabled():  # 2026-12-09: ümumi açar sönülüdürsə «Sertifikatlarım» zolağı gizlənir
        return []
    return list(CourseCertificate.objects.filter(user=user).order_by("-issued_at")[: int(limit)])


@register.filter
def offers_certificate(course) -> bool:
    """``{% if course|offers_certificate %}`` — kursun öz bayrağı VƏ «Sistem tənzimləmələri» açarı (2026-12-09)."""
    return course_offers_certificate(course)


@register.simple_tag
def course_certificates_on() -> bool:
    """``{% course_certificates_on as cert_on %}`` — kurs sertifikatları ümumiyyətlə yanılıdırmı (2026-12-09)."""
    return certificates_enabled()


@register.filter
def exam_title(exam) -> str:
    """``{{ exam|exam_title }}`` — kursun sertifikat imtahanının adı açar sönülüdürsə sonluqsuz (2026-12-09)."""
    return display_exam_title(exam)
