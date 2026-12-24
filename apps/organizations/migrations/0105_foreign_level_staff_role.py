"""«Əcnəbi tələbələr üzrə level qrupları əməkdaşı» rolu MÖVCUD universitetlərə (sahib 2026-12-24, MR-002344).

Şablon: ``default_roles_foreign_office.FOREIGN_LEVEL_ROLES``. Yalnız ROL yaradılır — heç kimə verilmir.
"""

from django.db import migrations

_ROLE = "foreign_level_staff"
_PERMISSIONS = ["journal.view", "journal.roster", "application.create"]


def forward(apps, schema_editor):
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
    Organization = apps.get_model("organizations", "Organization")
    Role = apps.get_model("organizations", "Role")
    for organization in Organization.objects.filter(org_type="university").iterator():
        Role.objects.get_or_create(
            organization=organization,
            name=_ROLE,
            defaults={
                "display_name": "Əcnəbi tələbələr üzrə level qrupları əməkdaşı",
                "description": "Views journals and manages student rosters of the language chair's level groups",
                "level": 45,
                "scope_type": "unit",
                "permissions": list(_PERMISSIONS),
                "is_system": True,
                "is_active": True,
            },
        )


class Migration(migrations.Migration):
    dependencies = [("organizations", "0104_ikt_rehber_top_level")]

    operations = [migrations.RunPython(forward, migrations.RunPython.noop)]
