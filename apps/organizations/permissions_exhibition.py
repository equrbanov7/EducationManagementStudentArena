"""«Virtual sərgi» icazəsi — ``exhibition.manage`` (sahib tələbi, 2026-12-25).

Açar laboratoriyanın «Dizayn» otağında sərgi zalı yaratmağa və əsərləri təsdiqləməyə imkan verir. Müəllim (COURSE
rolu) yalnız öz yaratdığı zalı, bölmə rəhbəri öz alt-ağacındakı zalları, təşkilat rolu hamısını idarə edir —
server tərəfdə ``apps/labs/exhibition/service.py`` yoxlayır. Mövcud tenantlar: ``labs/0009``.
"""

from django.utils.translation import pgettext_lazy

PERM_EXHIBITION_MANAGE = "exhibition.manage"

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
    if PERM_EXHIBITION_MANAGE not in bucket:
        bucket.append(PERM_EXHIBITION_MANAGE)
    category_labels["exhibition"] = "Virtual sərgi"
    permission_labels[PERM_EXHIBITION_MANAGE] = pgettext_lazy(
        "organizations.permission.label", "Virtual sərgi zalı yaratmaq və əsərləri təsdiqləmək (öz əhatəsində)"
    )


def apply_exhibition_grants(roles):
    for role in roles:
        permissions = role.setdefault("permissions", [])
        if role.get("name") not in EXHIBITION_GRANT_ROLES or {"*", "exhibition.*", PERM_EXHIBITION_MANAGE} & set(
            permissions
        ):
            continue
        permissions.append(PERM_EXHIBITION_MANAGE)
    return roles


__all__ = [
    "EXHIBITION_GRANT_ROLES",
    "PERM_EXHIBITION_MANAGE",
    "apply_exhibition_grants",
    "merge_exhibition_permissions",
]
