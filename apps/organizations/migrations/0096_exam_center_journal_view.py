"""İmtahan Mərkəzi bütün jurnallara yalnız baxış (sahib 2026-12-07).

Sahib (RİM rəhbəri): İM və onun əməkdaşları təşkilatdakı bütün jurnallara baxa bilsin — YALNIZ OXU. Prorektor
qaydası ilə eyni (``0075_vice_rector_journal_view``): mərkəzi ``journal.view`` əhatə qapıları istifadə olunur;
rollar ORGANIZATION scope-ludur, ona görə əhatə təşkilat boyudur. Yazı açarları (``journal.correct``,
``journal.close``, ``grade.input`` …) verilmir. Köhnə ``exam_center`` rol adı da (rəhbərə bərabər) əhatə olunur.
Açar, ``journal.*`` və ya ``*`` artıq varsa toxunulmur. İDEMPOTENT; geri dönüş yalnız bu açarı götürür.
"""

from django.db import migrations

_KEY = "journal.view"
_ROLES = ("exam_center_head", "exam_center", "exam_center_staff")


def _bypass(schema_editor):
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")


def forward(apps, schema_editor):
    _bypass(schema_editor)
    Role = apps.get_model("organizations", "Role")
    for role in Role.objects.filter(name__in=_ROLES).iterator():
        permissions = list(role.permissions or [])
        if any(key in permissions for key in (_KEY, "journal.*", "*")):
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

    dependencies = [("organizations", "0095_rim_staff_survey_access")]

    operations = [migrations.RunPython(forward, backward)]
