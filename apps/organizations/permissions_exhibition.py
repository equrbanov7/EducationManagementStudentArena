"""«Virtual sərgi» icazəsi — ``exhibition.manage`` (sahib tələbi, 2026-12-25).

Açar laboratoriyada sərgi zalı yaratmağa və material yükləməyə imkan verir. ``exhibition.approve`` isə yüklənəni
hamıya açır: müəllimin yüklədiyi heç nə təsdiqsiz görünmür (sahib, 2026-12-25). Müəllim (COURSE
rolu) yalnız öz yaratdığı zalı, bölmə rəhbəri öz alt-ağacındakı zalları, təşkilat rolu hamısını idarə edir —
server tərəfdə ``apps/labs/exhibition/service.py`` yoxlayır. Mövcud tenantlar: ``labs/0009``.
"""

from django.utils.translation import pgettext_lazy

PERM_EXHIBITION_MANAGE = "exhibition.manage"
PERM_EXHIBITION_APPROVE = "exhibition.approve"

#: Yüklənəni hamıya açan rollar (sahib, 2026-12-25): kafedra müdiri və dekan. RİM / superadmin «*» daşıyır.
EXHIBITION_APPROVE_ROLES = ("dean", "chair_head")

EXHIBITION_GRANT_ROLES = (
    "vice_rector",
    "dean",
    "vice_dean",
    "dean_office_assistant",
    "chair_head",
    "teacher",
    "assistant",
    "lab_assistant",
    "teaching_office_head",
)


def merge_exhibition_permissions(categories: dict, category_labels: dict, permission_labels: dict) -> None:
    bucket = categories.setdefault("exhibition", [])
    for key in (PERM_EXHIBITION_MANAGE, PERM_EXHIBITION_APPROVE):
        if key not in bucket:
            bucket.append(key)
    category_labels["exhibition"] = "Virtual sərgi"
    permission_labels[PERM_EXHIBITION_MANAGE] = pgettext_lazy(
        "organizations.permission.label", "Virtual sərgi zalı yaratmaq, laboratoriyaya material yükləmək"
    )
    permission_labels[PERM_EXHIBITION_APPROVE] = pgettext_lazy(
        "organizations.permission.label", "Sərgi əsərini və laboratoriya materialını təsdiqləmək (öz əhatəsində)"
    )


def apply_exhibition_grants(roles):
    for role in roles:
        permissions = role.setdefault("permissions", [])
        if {"*", "exhibition.*"} & set(permissions):
            continue
        for key, names in (
            (PERM_EXHIBITION_MANAGE, EXHIBITION_GRANT_ROLES),
            (PERM_EXHIBITION_APPROVE, EXHIBITION_APPROVE_ROLES),
        ):
            if role.get("name") in names and key not in permissions:
                permissions.append(key)
    return roles


__all__ = [
    "EXHIBITION_APPROVE_ROLES",
    "EXHIBITION_GRANT_ROLES",
    "PERM_EXHIBITION_APPROVE",
    "PERM_EXHIBITION_MANAGE",
    "apply_exhibition_grants",
    "merge_exhibition_permissions",
]
