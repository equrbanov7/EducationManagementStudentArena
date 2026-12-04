"""Mövcud tenantlar: İmtahan Mərkəzinin işçisi «İmtahan Mərkəzi» şöbəsinin emalçısıdır — 2026-12-03.

Sahib: «imtahan mərkəzinin işçisi də gələn sorğulara cavab verə bilsin». İşçi rolunda (`exam_center_staff`)
`application.handle` açarı artıq var idi (bölmə açılırdı), amma `imtahan` kodlu ``ApplicationUnit``-in
``handler_role_names``-i yalnız `exam_center` + `exam_center_head` idi — ``services.access.handles_unit``
rol adını şöbə siyahısında tapmırdı, ona görə işçi İmtahan Mərkəzinə gələn müraciəti «Mənə gələnlər»də
görmür, aça və cavab yaza bilmirdi.

Əhatə DARDIR: yalnız `imtahan` şöbəsinin siyahısına `exam_center_staff` əlavə olunur — başqa şöbələrin
müraciətləri işçiyə açılmır. Tenant siyahını redaktə edibsə digər adlara toxunulmur; İDEMPOTENT.
Geri dönüş adı götürür.
"""

from django.db import migrations

_UNIT_CODE = "imtahan"
_ROLE_NAME = "exam_center_staff"


def _bypass_rls(schema_editor):
    # Müraciət cədvəllərində FORCE RLS var (0002) — tenant konteksti olmayan miqrasiya bütün
    # təşkilatların şöbə sətirlərini görsün deyə (0007 naxışı).
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")


def forward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    for unit in ApplicationUnit.objects.filter(code=_UNIT_CODE).iterator():
        names = [str(name) for name in (unit.handler_role_names or []) if name]
        if _ROLE_NAME not in names:
            unit.handler_role_names = [*names, _ROLE_NAME]
            unit.save(update_fields=["handler_role_names"])


def backward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    for unit in ApplicationUnit.objects.filter(code=_UNIT_CODE).iterator():
        names = [name for name in (unit.handler_role_names or []) if name != _ROLE_NAME]
        if names != list(unit.handler_role_names or []):
            unit.handler_role_names = names
            unit.save(update_fields=["handler_role_names"])


class Migration(migrations.Migration):

    dependencies = [("applications", "0014_attachment_path_255")]

    operations = [migrations.RunPython(forward, backward)]
