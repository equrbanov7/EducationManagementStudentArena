"""``exhibition.manage`` açarını MÖVCUD tenantların rollarına verir (sahib, 2026-12-25).

``announcements/0003`` naxışı: ``*`` / ``exhibition.*`` daşıyana toxunmur, idempotentdir. Rol siyahısı qəsdən dondurulub.
Yeni təşkilat açarı ``apply_exhibition_grants`` ilə alır.
"""

from django.db import migrations

_KEY = "exhibition.manage"
_COVERING = ("*", "exhibition.*")
_ROLES = (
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


def forward(apps, schema_editor):
    Role = apps.get_model("organizations", "Role")
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
    for role in Role.objects.filter(name__in=_ROLES).iterator():
        permissions = list(role.permissions or [])
        if _KEY in permissions or any(entry in permissions for entry in _COVERING):
            continue
        role.permissions = permissions + [_KEY]
        role.save(update_fields=["permissions"])


def backward(apps, schema_editor):
    Role = apps.get_model("organizations", "Role")
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
    for role in Role.objects.filter(name__in=_ROLES).iterator():
        permissions = list(role.permissions or [])
        if _KEY not in permissions:
            continue
        role.permissions = [entry for entry in permissions if entry != _KEY]
        role.save(update_fields=["permissions"])


class Migration(migrations.Migration):

    dependencies = [
        ("labs", "0008_rls_exhibition"),
        ("organizations", "0105_foreign_level_staff_role"),
    ]

    operations = [migrations.RunPython(forward, backward)]
