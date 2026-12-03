"""«Sertifikatlı kurs» icazəsi — ``course.certificate`` (sahib 2026-12-03).

Açar kurs yaradanda / redaktə edəndə **«Sertifikatlı kurs»** seçimini açır: istiqamət (Frontend, Backend,
Full-Stack …), sertifikatın adı, sertifikat imtahanı və minimum nəticə faizi. Açarı olmayan müəllim adi kurs
yaradır; sertifikat ayarlarını görmür və dəyişə bilmir (forma sahələri ümumiyyətlə render olunmur).

Sahib: «hələlik RİM yarada bilsin, sonra başqalarına icazə verəcəm» — şablonda yalnız RİM rolları alır;
başqa rola vermək «Rollar» redaktorundan bu açarı əlavə etməklə olur (kod dəyişmədən).

NİYƏ AYRI MODUL? ``permissions.py`` ölçü büdcəsinin sərhədindədir — ``permissions_document_seal.py`` naxışı.
Mövcud tenantlar: ``courses/0007_seed_course_certificate_permission``.
"""

from django.utils.translation import pgettext_lazy

_PERM_CTX = "organizations.permission.label"

PERM_COURSE_CERTIFICATE = "course.certificate"

COURSE_CERTIFICATE_PERMISSION_LABELS = {
    PERM_COURSE_CERTIFICATE: pgettext_lazy(_PERM_CTX, "Sertifikatlı kurs yaratmaq (QR möhürlü sertifikat verən kurs)"),
}

#: Şablonda açarı alan rollar — RİM rəhbəri və RİM əməkdaşı.
COURSE_CERTIFICATE_GRANT_ROLES = ("ikt_rehber", "rim_staff")


def merge_course_certificate_permissions(categories: dict, category_labels: dict, permission_labels: dict) -> None:
    """Açarı «courses» kateqoriyasına əlavə edir (idempotent)."""
    bucket = categories.setdefault("courses", [])
    if PERM_COURSE_CERTIFICATE not in bucket:
        bucket.append(PERM_COURSE_CERTIFICATE)
    permission_labels.update(COURSE_CERTIFICATE_PERMISSION_LABELS)


def apply_course_certificate_grants(roles):
    """Rol şablonlarına açarı idempotent əlavə edir (``*`` / ``course.*`` daşıyana toxunmur)."""
    for role in roles:
        if role.get("name") not in COURSE_CERTIFICATE_GRANT_ROLES:
            continue
        permissions = role.setdefault("permissions", [])
        if "*" in permissions or "course.*" in permissions or PERM_COURSE_CERTIFICATE in permissions:
            continue
        permissions.append(PERM_COURSE_CERTIFICATE)
    return roles


__all__ = [
    "COURSE_CERTIFICATE_GRANT_ROLES",
    "COURSE_CERTIFICATE_PERMISSION_LABELS",
    "PERM_COURSE_CERTIFICATE",
    "apply_course_certificate_grants",
    "merge_course_certificate_permissions",
]
