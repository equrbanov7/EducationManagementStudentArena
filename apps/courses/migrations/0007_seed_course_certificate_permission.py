"""`course_certificate.manage` açarını MÖVCUD tenantların RİM rollarına verir (sahib 2026-12-03).

Yeni təşkilatlar açarı ``default_roles_university`` → ``apply_course_certificate_grants`` ilə alır; bu
miqrasiya köhnə tenantları eyni vəziyyətə gətirir (``verification/0002`` naxışı):

* ``*`` və ya ``course_certificate.*`` daşıyan rola TOXUNULMUR;
* açar artıq varsa heç nə dəyişmir → İDEMPOTENTDİR.

Rol siyahısı QƏSDƏN burada DONDURULUB. Geri dönüş: açarı yalnız bu rollardan götürür.
"""

from django.db import migrations

_KEY = "course_certificate.manage"
_COVERING = ("*", "course_certificate.*")
_ROLES = ("ikt_rehber", "rim_staff")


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
        ("courses", "0006_course_certificate"),
        ("organizations", "0094_course_oversee"),
    ]

    operations = [migrations.RunPython(forward, backward)]
