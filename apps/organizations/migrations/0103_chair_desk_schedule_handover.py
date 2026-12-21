"""Laborant: cədvəl idarəetməsi + fənn təhvili; dekan müavini və dekanlıq laborantı: fənn təhvili — MÖVCUD
universitetlərə (sahib 2026-12-20).

Şablon: ``permissions_chair_desk`` (dəst burada DONDURULUB — test şablonla müqayisə edir). ``*`` / ``<prefiks>.*``
daşıyan rola toxunulmur. Əlavə olunan açarlar təşkilatın ``settings``-ində qeyd olunur — geri dönüş YALNIZ onları
götürür (tenantın əl ilə verdiyi açar qalır).
"""

from django.db import migrations

GRANTS = {
    "lab_assistant": ["schedule.view", "schedule.manage", "journal.reassign"],
    "vice_dean": ["journal.reassign"],
    "dean_office_assistant": ["journal.reassign"],
}
MARK = "_migration_0103_chair_desk"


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
        for role in Role.objects.filter(organization=organization, name__in=list(GRANTS)):
            permissions = list(role.permissions or [])
            missing = [key for key in GRANTS[role.name] if not _covered(permissions, key)]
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
    dependencies = [("organizations", "0102_exam_score_entry_explicit_only")]

    operations = [migrations.RunPython(forward, backward)]
