"""Mövcud tenantlar: «Prorektora müraciət» tələbə kabinetində yenidən açılır, 2026-12-09.

Sahib (RİM rəhbəri): «tələbə kabinetində prorektora müraciət yeri bağlanıb — açın». Səbəb 0008-dir
(2026-10-28): ``prorektor`` növü yalnız ``["teacher"]`` ailəsinə seed olundu və onun şöbəsi (``tedris``)
``accepts_students=False`` edildi — tələbə nə kataloqda növü görür, nə də göndərə bilir.

Burada YALNIZ bu iki sahə dəyişir: hər ``prorektor`` növünə ``student`` ailəsi əlavə olunur və növün
hədəf şöbəsi tələbə qəbul edir. Ünvan qaydası (``requires_recipient`` — konkret seçilmiş prorektor,
``recipient_restricted``) toxunulmur. İDEMPOTENT. Geri dönüş — 0008-in vəziyyəti.
"""

from django.db import migrations

_KIND_CODE = "prorektor"
_STUDENT = "student"


def _bypass_rls(schema_editor):
    # Müraciət cədvəllərində FORCE RLS var (0002) — tenant konteksti olmayan miqrasiya bütün
    # təşkilatların sətirlərini görsün deyə (0007 / 0015–0018 naxışı).
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")


def forward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    for kind in ApplicationKind.objects.filter(code=_KIND_CODE).iterator():
        families = [str(item) for item in (kind.allowed_sender_families or [])]
        if _STUDENT not in families:
            ApplicationKind.objects.filter(pk=kind.pk).update(allowed_sender_families=[_STUDENT, *families])
        ApplicationUnit.objects.filter(pk=kind.target_unit_id, accepts_students=False).update(accepts_students=True)


def backward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    for kind in ApplicationKind.objects.filter(code=_KIND_CODE).iterator():
        families = [str(item) for item in (kind.allowed_sender_families or [])]
        if _STUDENT in families:
            ApplicationKind.objects.filter(pk=kind.pk).update(
                allowed_sender_families=[item for item in families if item != _STUDENT]
            )
        ApplicationUnit.objects.filter(pk=kind.target_unit_id).update(accepts_students=False)


class Migration(migrations.Migration):

    dependencies = [("applications", "0018_equipment_fault_kind_20261208")]

    operations = [migrations.RunPython(forward, backward)]
