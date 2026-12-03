"""«Sertifikatlı kurs» icazəsi — ``course_certificate.manage`` (sahib 2026-12-03).

Açar kurs yaradanda / redaktə edəndə **«Sertifikatlı kurs»** seçimini açır: istiqamət (Frontend, Backend,
Full-Stack …), sertifikatın adı, sertifikat imtahanı və minimum nəticə faizi. Açarı olmayan müəllim adi kurs
yaradır; sertifikat ayarlarını görmür və dəyişə bilmir (forma sahələri ümumiyyətlə render olunmur).

Sahib: «hələlik RİM yarada bilsin, sonra başqalarına icazə verəcəm» — şablonda yalnız RİM rolları alır;
başqa rola vermək «Rollar» redaktorundan bu açarı əlavə etməklə olur (kod dəyişmədən).

NİYƏ ``course.`` PREFİKSİ DEYİL? Dekan, prorektor və kafedra müdiri ``course.*`` daşıyır — wildcard açarı onlara da
verərdi (review 2026-12-03). Ayrıca prefiks yalnız açıq verilişlə (və ya ``*``) işləyir.

NİYƏ AYRI MODUL? ``permissions.py`` ölçü büdcəsinin sərhədindədir — ``permissions_document_seal.py`` naxışı.
Mövcud tenantlar: ``courses/0007_seed_course_certificate_permission``.
"""

from django.utils.translation import pgettext_lazy

_PERM_CTX = "organizations.permission.label"

PERM_COURSE_CERTIFICATE = "course_certificate.manage"

COURSE_CERTIFICATE_PERMISSION_LABELS = {
    PERM_COURSE_CERTIFICATE: pgettext_lazy(_PERM_CTX, "Sertifikatlı kurs yaratmaq (QR möhürlü sertifikat verən kurs)"),
}

#: Şablonda açarı alan rollar — RİM rəhbəri və RİM əməkdaşı.
COURSE_CERTIFICATE_GRANT_ROLES = ("ikt_rehber", "rim_staff")


COURSE_CERTIFICATE_CATEGORY_LABELS = {"course_certificate": "Sertifikatlı kurs"}


def merge_course_certificate_permissions(categories: dict, category_labels: dict, permission_labels: dict) -> None:
    """Açarı öz «course_certificate» kateqoriyasına əlavə edir (idempotent)."""
    bucket = categories.setdefault("course_certificate", [])
    if PERM_COURSE_CERTIFICATE not in bucket:
        bucket.append(PERM_COURSE_CERTIFICATE)
    category_labels.update(COURSE_CERTIFICATE_CATEGORY_LABELS)
    permission_labels.update(COURSE_CERTIFICATE_PERMISSION_LABELS)


def apply_course_certificate_grants(roles):
    """Rol şablonlarına açarı idempotent əlavə edir (``*`` / ``course_certificate.*`` daşıyana toxunmur)."""
    for role in roles:
        if role.get("name") not in COURSE_CERTIFICATE_GRANT_ROLES:
            continue
        permissions = role.setdefault("permissions", [])
        if "*" in permissions or "course_certificate.*" in permissions or PERM_COURSE_CERTIFICATE in permissions:
            continue
        permissions.append(PERM_COURSE_CERTIFICATE)
    return roles


__all__ = [
    "COURSE_CERTIFICATE_CATEGORY_LABELS",
    "COURSE_CERTIFICATE_GRANT_ROLES",
    "COURSE_CERTIFICATE_PERMISSION_LABELS",
    "PERM_COURSE_CERTIFICATE",
    "apply_course_certificate_grants",
    "merge_course_certificate_permissions",
]
