"""«Dəyişikliklərə nəzarət» açarı (``oversight.view``) mövcud rollara — təhlükəsizlik auditi 2026-12-12.

Sahib: «nəzarətçilər və s. nələrsə olsun baxa bilək» (jurnal i/e, q/b, bal, imtahan nəticələri). Açar YALNIZ OXUDUR:
kabinetdə bal / davamiyyət / imtahan balı dəyişikliklərinin qeyri-adi hallarını göstərir. Verilir: qəyyum, monitorinq
şöbəsinin müdiri və əməkdaşı. RİM rəhbəri (``*``) onsuz da daşıyır. ``oversight.*`` və ya ``*`` varsa toxunulmur.
İDEMPOTENT; geri dönüş yalnız bu açarı götürür.
"""

from django.db import migrations

_KEY = "oversight.view"
_ROLES = ("trustee", "monitoring_head", "monitoring_staff")


def _bypass(schema_editor):
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")


def forward(apps, schema_editor):
    _bypass(schema_editor)
    Role = apps.get_model("organizations", "Role")
    for role in Role.objects.filter(name__in=_ROLES).iterator():
        permissions = list(role.permissions or [])
        if any(key in permissions for key in (_KEY, "oversight.*", "*")):
            continue
        role.permissions = permissions + [_KEY]
        role.save(update_fields=["permissions"])


def backward(apps, schema_editor):
    _bypass(schema_editor)
    Role = apps.get_model("organizations", "Role")
    for role in Role.objects.filter(name__in=_ROLES).iterator():
        permissions = list(role.permissions or [])
        if _KEY in permissions:
            role.permissions = [key for key in permissions if key != _KEY]
            role.save(update_fields=["permissions"])


class Migration(migrations.Migration):

    dependencies = [("organizations", "0097_faculty_workload_distribution")]

    operations = [migrations.RunPython(forward, backward)]
