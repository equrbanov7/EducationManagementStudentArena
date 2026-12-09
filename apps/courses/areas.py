"""Kursun «Sahə»si (sahib 2026-12-05): kurs yaradılanda / redaktədə müəllif kursun hansı sahəyə aid olduğunu seçir
(İT, süni intellekt, kibertəhlükəsizlik, pedaqogika, dil …). «Kurslarım» və «Kurs kataloqu» bu açarla süzülür.

Sabit, tərcümə olunan siyahıdır (``Course.area`` — ``CharField(choices=…)``, boş = «Seçilməyib»). Açarlar DB-də
saxlanılır, etiketlər yalnız burada — yeni sahə əlavə etmək = bu siyahıya bir sətir + miqrasiya (``AlterField``).
"""

from __future__ import annotations

from django.db.models import Q
from django.utils.translation import pgettext_lazy

CTX = "courses.area"

AREA_CHOICES = (
    ("it", pgettext_lazy(CTX, "İnformasiya texnologiyaları və proqramlaşdırma")),
    ("ai", pgettext_lazy(CTX, "Süni intellekt və verilənlər")),
    ("security", pgettext_lazy(CTX, "Kibertəhlükəsizlik")),
    ("network", pgettext_lazy(CTX, "Şəbəkə və sistemlər")),
    ("engineering", pgettext_lazy(CTX, "Mühəndislik və texnologiya")),
    ("science", pgettext_lazy(CTX, "Riyaziyyat və təbiət elmləri")),
    ("business", pgettext_lazy(CTX, "İqtisadiyyat və biznes")),
    ("law", pgettext_lazy(CTX, "Hüquq")),
    ("pedagogy", pgettext_lazy(CTX, "Pedaqogika və təhsil")),
    ("language", pgettext_lazy(CTX, "Dillər və filologiya")),
    ("social", pgettext_lazy(CTX, "Humanitar və sosial elmlər")),
    ("health", pgettext_lazy(CTX, "Səhiyyə və tibb")),
    ("arts", pgettext_lazy(CTX, "İncəsənət və dizayn")),
    ("skills", pgettext_lazy(CTX, "Şəxsi inkişaf və bacarıqlar")),
    ("other", pgettext_lazy(CTX, "Digər")),
)
AREA_KEYS = tuple(key for key, _label in AREA_CHOICES)
AREA_LABELS = dict(AREA_CHOICES)

#: Süzgəcdə «sahəsi seçilməyən kurslar» seçimi (boş dəyər «hamısı» deməkdir, ona görə ayrıca açar).
AREA_NONE = "none"

#: Kartdakı sahə çipinin ikonu (Font Awesome).
AREA_ICONS = {
    "it": "fa-laptop-code",
    "ai": "fa-wand-magic-sparkles",
    "security": "fa-shield-halved",
    "network": "fa-network-wired",
    "engineering": "fa-gears",
    "science": "fa-flask",
    "business": "fa-chart-line",
    "law": "fa-scale-balanced",
    "pedagogy": "fa-chalkboard-user",
    "language": "fa-language",
    "social": "fa-users",
    "health": "fa-heart-pulse",
    "arts": "fa-palette",
    "skills": "fa-seedling",
    "other": "fa-shapes",
}


def area_label(key):
    return AREA_LABELS.get(key or "", "")


def area_filter_options(*, all_label, none_label, present_keys=None):
    """Süzgəc seçimləri: «Bütün sahələr» + (varsa) hər sahə + «Seçilməyib».

    ``present_keys`` verilərsə yalnız həmin sahələr göstərilir (boş siyahı yaratmamaq üçün); ``None`` — hamısı.
    """
    keys = AREA_KEYS if present_keys is None else [key for key in AREA_KEYS if key in present_keys]
    return (
        [{"value": "", "label": all_label}]
        + [{"value": key, "label": str(AREA_LABELS[key])} for key in keys]
        + [{"value": AREA_NONE, "label": none_label}]
    )


def area_q(value):
    """``value`` üçün ``Q`` (və ya etibarsız/boş dəyərdə ``None``)."""
    if value == AREA_NONE:
        return Q(area="")
    if value in AREA_KEYS:
        return Q(area=value)
    return None


CERT_KEYS = ("yes", "no")


def certificate_keys() -> tuple:
    """«Sertifikat» süzgəcinin qəbul olunan dəyərləri; ümumi açar sönülüdürsə heç biri (2026-12-09)."""
    from apps.courses.certificates.switch import certificates_enabled

    return CERT_KEYS if certificates_enabled() else ()


def certificate_filter_options(*, all_label, yes_label, no_label):
    return [
        {"value": "", "label": all_label},
        {"value": "yes", "label": yes_label},
        {"value": "no", "label": no_label},
    ]


def certificate_q(value):
    if value == "yes":
        return Q(certificate_enabled=True)
    if value == "no":
        return Q(certificate_enabled=False)
    return None


__all__ = [
    "AREA_CHOICES",
    "AREA_ICONS",
    "AREA_KEYS",
    "AREA_NONE",
    "CERT_KEYS",
    "area_filter_options",
    "area_label",
    "area_q",
    "certificate_filter_options",
    "certificate_keys",
    "certificate_q",
]
