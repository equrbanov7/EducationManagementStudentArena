"""«Elektron sənəd dövriyyəsi» icazələri — ``esd.*`` (2026-12-26).

* ``esd.create`` — sənəd yaratmaq və marşrutda iştirak etmək (heyət rolları);
* ``esd.register`` — reyestr nömrəsi vermək; ``esd.view_all`` — öz əhatəsindəki sənədlərə baxış;
* ``esd.view_confidential`` — icmalda məxfi sənədlər; ``esd.manage`` — reyestrin idarəsi və bütövlük yoxlaması.
  Son ikisi heç bir rola açıq verilmir (yalnız ``*`` daşıyanlar və rol redaktorundan verilənlər).

Tələbə rolları və yalnız-oxu monitorinq rolları heç bir açar almır. Mövcud tenantlar: ``esd/0003``. Birləşmə ``permissions_role_audit`` və
``default_roles_role_audit``-dən gedir (``permissions.py`` və ``default_roles_university.py`` 600 sətir sərhədindədir).
"""

from django.utils.translation import pgettext_lazy

_PERM_CTX = "organizations.permission.label"

ESD_PERMISSION_LABELS = {
    "esd.create": pgettext_lazy(_PERM_CTX, "Elektron sənəd yaratmaq və marşrutda iştirak etmək"),
    "esd.register": pgettext_lazy(_PERM_CTX, "Sənədi qeydiyyata almaq (reyestr nömrəsi vermək)"),
    "esd.view_all": pgettext_lazy(_PERM_CTX, "Öz əhatəsindəki bütün sənədlərə baxış"),
    "esd.view_confidential": pgettext_lazy(_PERM_CTX, "Məxfi sənədlərə baxış (icmalda)"),
    "esd.manage": pgettext_lazy(_PERM_CTX, "Sənəd dövriyyəsinin idarəsi və tarixçənin bütövlük yoxlaması"),
}

ESD_GRANTS = {
    "esd.create": (
        "vice_rector",
        "exam_center_head",
        "exam_center_staff",
        "hr",
        "dean",
        "vice_dean",
        "dean_office_assistant",
        "chair_head",
        "teacher",
        "assistant",
        "lab_assistant",
        "tutor",
        "program_coordinator",
        "accountant",
        "foreign_students_head",
        "foreign_students_staff",
        "foreign_level_staff",
        "admin_unit_head",
        "quality_control_head",
        "quality_control_staff",
        "rim_staff",
        "student_services",
        "student_support_head",
        "student_support_staff",
        "teaching_office_head",
        "teaching_office_staff",
    ),
    "esd.register": ("hr",),
    # ``trustee``: sahib 2026-12-26 — 2026-10-17 «hər şeyi görür, heç nəyi dəyişmir» qaydası (yalnız bu açar).
    "esd.view_all": ("vice_rector", "hr", "dean", "chair_head", "trustee"),
}


def merge_esd_permissions(categories: dict, category_labels: dict, permission_labels: dict) -> None:
    """Kataloqu YERİNDƏ genişləndirir (idempotent)."""
    bucket = categories.setdefault("esd", [])
    bucket.extend(key for key in ESD_PERMISSION_LABELS if key not in bucket)
    category_labels["esd"] = "Elektron sənəd dövriyyəsi"
    permission_labels.update(ESD_PERMISSION_LABELS)


def apply_esd_grants(roles):
    """Rol şablonlarına açarları idempotent əlavə edir (``*`` / ``esd.*`` daşıyana toxunmur)."""
    for role in roles:
        permissions = role.setdefault("permissions", [])
        if {"*", "esd.*"} & set(permissions):
            continue
        for key, names in ESD_GRANTS.items():
            if role.get("name") in names and key not in permissions:
                permissions.append(key)
    return roles


__all__ = ["ESD_GRANTS", "ESD_PERMISSION_LABELS", "apply_esd_grants", "merge_esd_permissions"]
