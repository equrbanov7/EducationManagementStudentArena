"""``exhibition.approve`` açarını MÖVCUD dekan və kafedra müdiri rollarına verir (sahib, 2026-12-25).

Müəllimin yüklədiyi təsdiqsiz hamıya görünmür. ``0009`` naxışı: idempotentdir, ``*`` / ``exhibition.*`` daşıyana toxunmur.
"""

from django.db import migrations

_KEY = "exhibition.approve"
_COVERING = ("*", "exhibition.*")
_ROLES = ("dean", "chair_head")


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
        ("labs", "0013_rls_lab_material"),
        ("organizations", "0105_foreign_level_staff_role"),
    ]

    operations = [migrations.RunPython(forward, backward)]
