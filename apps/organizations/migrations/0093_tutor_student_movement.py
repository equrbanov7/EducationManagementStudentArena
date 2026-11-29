"""Tyutor / proqram koordinatoru — ``student.movement`` MÖVCUD universitetlərə (sahib 2026-11-29).

Sahib: «tyutorlara qrupa tələbə əlavə etmək, tələbəni çıxarmaq, dondurmaq, uzaqlaşdırmaq, məzun etmək rollarını
verək … proqram koordinatoruna da aiddir». Şablon: ``default_roles_tutor_movement`` (dəst burada DONDURULUB —
test şablonla müqayisə edir). Qalan açarlar (``unit.group_manage``, ``people.manage_academic``) rollarda ARTIQ var.

``*`` / ``student.*`` daşıyan rola toxunulmur. Rol açarı əlavə olunan rolların id-ləri təşkilatın ``settings``-ində
qeyd olunur — geri dönüş YALNIZ onlardan götürür (tenantın əl ilə verdiyi açar qalır).
"""

from django.db import migrations

KEY = "student.movement"
ROLE_NAMES = ["tutor", "program_coordinator"]
GRANTS = {name: [KEY] for name in ROLE_NAMES}
MARK = "_migration_0093_tutor_movement"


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
        marked = set(settings.get(MARK) or [])
        for role in Role.objects.filter(organization=organization, name__in=ROLE_NAMES):
            permissions = list(role.permissions or [])
            if _covered(permissions, KEY):
                continue
            role.permissions = [*permissions, KEY]
            role.save(update_fields=["permissions"])
            marked.add(str(role.pk))
        if marked != set(settings.get(MARK) or []):
            settings[MARK] = sorted(marked)
            organization.settings = settings
            organization.save(update_fields=["settings"])


def backward(apps, schema_editor):
    _bypass(schema_editor)
    Organization = apps.get_model("organizations", "Organization")
    Role = apps.get_model("organizations", "Role")
    for organization in Organization.objects.filter(org_type="university").iterator():
        settings = dict(organization.settings or {})
        ids = settings.pop(MARK, None)
        if not ids:
            continue
        for role in Role.objects.filter(organization=organization, pk__in=list(ids)):
            role.permissions = [key for key in (role.permissions or []) if key != KEY]
            role.save(update_fields=["permissions"])
        organization.settings = settings
        organization.save(update_fields=["settings"])


class Migration(migrations.Migration):
    dependencies = [("organizations", "0092_faq_video_editors")]

    operations = [migrations.RunPython(forward, backward)]
