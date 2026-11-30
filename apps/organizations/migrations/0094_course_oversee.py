"""``course.oversee`` — yayımlanmış kurslara nəzarət baxışı MÖVCUD universitetlərə (sahib 2026-12-01).

Şablon: ``permissions_course_oversee.COURSE_OVERSEE_ROLES`` (siyahı burada DONDURULUB). ``*`` / ``course.*`` daşıyan
rola toxunulmur (rektor, prorektor, dekan, kafedra müdiri, RİM rəhbəri açarı wildcard ilə artıq alır). Açar əlavə
olunan rolların id-ləri təşkilatın ``settings``-ində qeyd olunur — geri dönüş YALNIZ onlardan götürür.
"""

from django.db import migrations

KEY = "course.oversee"
ROLE_NAMES = [
    "lab_assistant",
    "dean_office_assistant",
    "vice_dean",
    "rim_staff",
    "teaching_office_head",
    "teaching_office_staff",
    "monitoring_head",
    "monitoring_staff",
]
MARK = "_migration_0094_course_oversee"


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
    dependencies = [("organizations", "0093_tutor_student_movement")]

    operations = [migrations.RunPython(forward, backward)]
