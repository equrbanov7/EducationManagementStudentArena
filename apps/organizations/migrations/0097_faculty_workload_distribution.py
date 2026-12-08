"""Tyutor / proqram koordinatoru + dekanlıq — «Yük bölgüsü» MÖVCUD universitetlərə (sahib 2026-12-08).

Şablon: ``permissions_faculty_workload`` (dəst burada DONDURULUB — test şablonla müqayisə edir). ``*`` /
``workload.*`` daşıyan rola toxunulmur. Açar əlavə olunan rolların id-ləri və əlavə olunan açarlar təşkilatın
``settings``-ində qeyd olunur — geri dönüş YALNIZ onları götürür (tenantın əl ilə verdiyi açar qalır).
"""

from django.db import migrations

KEYS = ["workload.view", "workload.manage", "workload.distribute"]
ROLE_NAMES = ["tutor", "program_coordinator", "dean", "vice_dean", "dean_office_assistant"]
MARK = "_migration_0097_faculty_workload"


def _covered(permissions, key):
    return key in permissions or f"{key.split('.', 1)[0]}.*" in permissions or "*" in permissions


def _bypass(schema_editor):
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")


def forward(apps, schema_editor):
    _bypass(schema_editor)
    Organization = apps.get_model("organizations", "Organization")
    Role = apps.get_model("organizations", "Role")
    for organization in Organization.objects.filter(org_type="university").iterator():
        settings = dict(organization.settings or {})
        marked = dict(settings.get(MARK) or {})
        for role in Role.objects.filter(organization=organization, name__in=ROLE_NAMES):
            permissions = list(role.permissions or [])
            missing = [key for key in KEYS if not _covered(permissions, key)]
            if not missing:
                continue
            role.permissions = permissions + missing
            role.save(update_fields=["permissions"])
            marked[str(role.pk)] = sorted(set(marked.get(str(role.pk), [])) | set(missing))
        if marked != (settings.get(MARK) or {}):
            settings[MARK] = marked
            organization.settings = settings
            organization.save(update_fields=["settings"])


def backward(apps, schema_editor):
    _bypass(schema_editor)
    Organization = apps.get_model("organizations", "Organization")
    Role = apps.get_model("organizations", "Role")
    for organization in Organization.objects.filter(org_type="university").iterator():
        settings = dict(organization.settings or {})
        marked = settings.pop(MARK, None)
        if not marked:
            continue
        for role in Role.objects.filter(organization=organization, pk__in=list(marked)):
            added = set(marked.get(str(role.pk)) or [])
            role.permissions = [key for key in (role.permissions or []) if key not in added]
            role.save(update_fields=["permissions"])
        organization.settings = settings
        organization.save(update_fields=["settings"])


class Migration(migrations.Migration):
    dependencies = [("organizations", "0096_exam_center_journal_view")]

    operations = [migrations.RunPython(forward, backward)]
