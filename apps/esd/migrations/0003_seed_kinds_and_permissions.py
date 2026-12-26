"""Mövcud tenantlar: standart sənəd növləri + ``esd.*`` açarları (``verification/0002`` naxışı).

Yeni təşkilatlar açarları ``organizations/permissions_esd.apply_esd_grants`` ilə alır; rol siyahısı burada QƏSDƏN
dondurulub. İdempotentdir; ``*`` / ``esd.*`` daşıyan rola toxunulmur. Geri dönüş yalnız açarları götürür — növləri
tenant redaktə etmiş ola bilər.
"""

from django.db import migrations

from apps.esd.services.kinds import seed_document_kinds

_CREATE_ROLES = (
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
)
_GRANTS = {
    "esd.create": _CREATE_ROLES,
    "esd.register": ("hr",),
    # ``trustee``: sahib 2026-12-26 — 2026-10-17 «hər şeyi görür, heç nəyi dəyişmir» qaydası (yalnız bu açar).
    "esd.view_all": ("vice_rector", "hr", "dean", "chair_head", "trustee"),
}
_ROLES = tuple(sorted({name for names in _GRANTS.values() for name in names}))
_ALL = {"esd.create", "esd.register", "esd.view_all", "esd.view_confidential", "esd.manage"}


def _bypass(schema_editor):
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")


def forward(apps, schema_editor):
    _bypass(schema_editor)
    Role = apps.get_model("organizations", "Role")
    for role in Role.objects.filter(name__in=_ROLES).iterator():
        permissions = list(role.permissions or [])
        if {"*", "esd.*"} & set(permissions):
            continue
        added = [key for key, names in _GRANTS.items() if role.name in names and key not in permissions]
        if added:
            role.permissions = permissions + added
            role.save(update_fields=["permissions"])
    DocumentKind = apps.get_model("esd", "DocumentKind")
    Organization = apps.get_model("organizations", "Organization")
    for organization in Organization.objects.filter(org_type="university").iterator():
        seed_document_kinds(organization, model=DocumentKind)


def backward(apps, schema_editor):
    _bypass(schema_editor)
    Role = apps.get_model("organizations", "Role")
    for role in Role.objects.filter(name__in=_ROLES).iterator():
        permissions = list(role.permissions or [])
        kept = [key for key in permissions if key not in _ALL]
        if kept != permissions:
            role.permissions = kept
            role.save(update_fields=["permissions"])


class Migration(migrations.Migration):

    dependencies = [
        ("esd", "0002_rls_and_guards"),
        ("organizations", "0105_foreign_level_staff_role"),
    ]

    operations = [migrations.RunPython(forward, backward)]
