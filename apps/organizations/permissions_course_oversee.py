"""``course.oversee`` — YAYIMLANMIŞ kurslara iyerarxiya üzrə YALNIZ-OXU baxış (sahib 2026-12-01).

Sahibin sözü: «RİM və səlahiyyətli şəxslər bütün universitetin kurslarını görsün; kafedra müdiri və ya laborant öz
kafedrasının, dekanlıq öz məktəbinin — hər səviyyə özündən aşağını». Əhatə ``get_permission_scope`` ilə həll olunur
(``apps.courses.oversight``): ORGANIZATION rolu → bütün təşkilat, UNIT rolu → ``scope_unit`` alt-ağacı.

NİYƏ YENİ AÇAR? ``course.view`` tələbədə, ``member`` (ORGANIZATION) rolunda da var — onunla əhatə hamıya bütün
universiteti açardı. ``course.*`` daşıyanlar (rektor ``*``, prorektor, dekan, kafedra müdiri, RİM rəhbəri ``*``) açarı
wildcard ilə artıq alır; burada yalnız wildcard-sız nəzarət rolları siyahıdadır.

NİYƏ AYRI MODUL? ``permissions.py`` və ``default_roles_university.py`` ölçü büdcəsinin (600) sərhədindədir — birləşmə
``permissions_unit_view``-un (kafedra materiallarına oxu) merge/apply funksiyalarından çağırılır. Mövcud tenantlar:
miqrasiya ``organizations/0094``.
"""

from django.utils.translation import pgettext_lazy

_PERM_CTX = "organizations.permission.label"

PERM_COURSE_OVERSEE = "course.oversee"

#: Rol adı → açar (QƏSDƏN dondurulub; miqrasiya 0094 eyni siyahını işlədir).
COURSE_OVERSEE_ROLES: tuple[str, ...] = (
    "lab_assistant",  # kafedra laborantı — öz kafedrası
    "dean_office_assistant",  # dekanlıq laborantı — öz məktəbi
    "vice_dean",
    "rim_staff",
    "teaching_office_head",
    "teaching_office_staff",
    "monitoring_head",
    "monitoring_staff",
)

_LABEL = pgettext_lazy(_PERM_CTX, "Yayımlanmış kurslara nəzarət baxışı (öz əhatəsi üzrə, yalnız oxu)")


def merge_course_oversee_permissions(categories: dict, permission_labels: dict) -> None:
    """``courses`` kateqoriyasına açarı YERİNDƏ əlavə edir (idempotent)."""
    bucket = categories.setdefault("courses", [])
    if PERM_COURSE_OVERSEE not in bucket:
        bucket.append(PERM_COURSE_OVERSEE)
    permission_labels[PERM_COURSE_OVERSEE] = _LABEL


def _covered(permissions, key) -> bool:
    return key in permissions or f"{key.split('.', 1)[0]}.*" in permissions or "*" in permissions


def apply_course_oversee_grants(roles):
    """Rol şablonlarına açarı idempotent əlavə edir (``*`` / ``course.*`` daşıyana toxunmur)."""
    for role in roles:
        if role.get("name") not in COURSE_OVERSEE_ROLES:
            continue
        permissions = role.setdefault("permissions", [])
        if not _covered(permissions, PERM_COURSE_OVERSEE):
            permissions.append(PERM_COURSE_OVERSEE)
    return roles


__all__ = [
    "COURSE_OVERSEE_ROLES",
    "PERM_COURSE_OVERSEE",
    "apply_course_oversee_grants",
    "merge_course_oversee_permissions",
]
