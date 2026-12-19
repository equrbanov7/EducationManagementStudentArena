"""RİM əməkdaşı (``rim_staff``) hərəkət əmri yaza bilsin — sahib 2026-12-19.

Hərəkət əmri iki açar istəyir, ikisi də EYNİ rolda olmalıdır: ``student.movement`` (0082-də verilib) +
``people.manage_academic``. 2026-09-06 səlahiyyət ayrılığı qaydası ikincini RİM əməkdaşına vermirdi; sahib 2026-12-19
QA hesabatından sonra açıq qərar verdi: «RİM əməkdaşı hərəkət əmri verə bilsin». İdempotent: açar, ``people.*`` və ya
``*`` artıq varsa toxunulmur. Geri alma yalnız bu açarı silir.
"""

from django.db import migrations

_ROLE = "rim_staff"
_KEY = "people.manage_academic"


def _roles(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
    return apps.get_model("organizations", "Role").objects.filter(name=_ROLE)


def forward(apps, schema_editor):
    for role in _roles(apps, schema_editor).iterator():
        permissions = list(role.permissions or [])
        if _KEY in permissions or "people.*" in permissions or "*" in permissions:
            continue
        role.permissions = permissions + [_KEY]
        role.save(update_fields=["permissions"])


def backward(apps, schema_editor):
    for role in _roles(apps, schema_editor).iterator():
        permissions = list(role.permissions or [])
        if _KEY in permissions:
            role.permissions = [key for key in permissions if key != _KEY]
            role.save(update_fields=["permissions"])


class Migration(migrations.Migration):
    dependencies = [("organizations", "0099_student_support_roles")]
    operations = [migrations.RunPython(forward, backward)]
