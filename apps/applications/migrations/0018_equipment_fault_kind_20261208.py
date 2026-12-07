"""Mövcud tenantlar: «Avadanlıq nasazlığı» müraciət növü — birbaşa İT mərkəzinə, 2026-12-08.

Sahib: avadanlıq nasazlığı göndərilən kimi «İnformasiya Texnologiyaları mərkəzi»nə düşsün, RİM-dən
yönləndirmə addımı olmasın. Tələbə, müəllim və əməkdaş seçə bilir; otaq/korpus mətndə yazılır (ayrıca
sahə yoxdur). «Texniki problem» (``texniki``) proqram/sistem məsələsi kimi RİM-də qalır — ona toxunulmur.

``it_merkezi`` şöbəsi (0017) olan hər tenanta ``avadanliq`` növü əlavə olunur — yoxdursa; «Digər»dən
əvvələ düşür (0016 naxışı). İDEMPOTENT. Geri dönüş: müraciəti olmayan növ silinir.
"""

from django.db import migrations

_UNIT_CODE = "it_merkezi"
_KIND = {
    "code": "avadanliq",
    "label": "Avadanlıq nasazlığı",
    "note": "Kompüter, proyektor, Wi-Fi/internet, printer, turniket/kart oxuyucu, lift, işıq — otağı və "
    "korpusu mətndə yazın",
    "allowed_sender_families": ["student", "teacher", "staff"],
    "sla_days": 2,
    "badge_palette": "warning",
}


def _bypass_rls(schema_editor):
    # Müraciət cədvəllərində FORCE RLS var (0002) — tenant konteksti olmayan miqrasiya bütün
    # təşkilatların sətirlərini görsün deyə (0007 / 0015 / 0016 / 0017 naxışı).
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")


def forward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    for unit in ApplicationUnit.objects.filter(code=_UNIT_CODE).iterator():
        kinds = ApplicationKind.objects.filter(organization_id=unit.organization_id)
        if kinds.filter(code=_KIND["code"]).exists():
            continue
        other = kinds.filter(code="diger").first()
        if other is not None:
            order = other.order
            ApplicationKind.objects.filter(pk=other.pk).update(order=order + 1)
        else:
            order = max(kinds.values_list("order", flat=True), default=-1) + 1
        ApplicationKind.objects.create(
            organization_id=unit.organization_id,
            target_unit=unit,
            route_overrides={},
            order=order,
            is_active=True,
            **_KIND,
        )


def backward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    ApplicationKind.objects.filter(code=_KIND["code"], applications__isnull=True).delete()


class Migration(migrations.Migration):

    dependencies = [("applications", "0017_it_center_unit_20261208")]

    operations = [migrations.RunPython(forward, backward)]
