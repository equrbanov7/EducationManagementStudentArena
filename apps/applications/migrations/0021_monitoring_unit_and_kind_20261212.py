"""Mövcud tenantlar: «Monitorinq sektoru» müraciət ünvanı + «Monitorinq sektoruna müraciət» növü — 2026-12-12.

Sahib: monitorinq sektoruna da rəsmi formada, «Müraciətlər» bölməsindən sənəd əlavə edərək müraciət
göndərmək olsun (məs. sektorun təqdimatında adı çəkilməyən iştirakçıların siyahısını istəmək).

1. Kataloqu olan hər tenanta (``rim`` şöbəsi var) ``monitorinq`` şöbəsi əlavə olunur — yoxdursa.
   Emalçı: ``monitoring_head`` / ``monitoring_staff`` rolları (organizations 0085). Tələbə növü yoxdur.
2. ``monitorinq`` növü (müəllim + əməkdaş) həmin şöbəyə — «Digər»dən əvvəl.

İDEMPOTENT. Geri dönüş: istinadı olmayan növ və şöbə silinir.
"""

from django.db import migrations
from django.db.models import Max

_RIM_CODE = "rim"
_UNIT = {
    "code": "monitorinq",
    "name": "Tədris və imtahan prosesinin monitorinqi sektoru",
    "note": "dərsin keçirilməsi, davamiyyət və jurnalın aparılmasının yoxlanması",
    "handler_role_names": ["monitoring_head", "monitoring_staff"],
    "resolve_by": "organization",
    "accepts_students": False,
    "requires_recipient": False,
    "requires_scope": False,
    "default_sla_days": 3,
}
_KIND = {
    "code": "monitorinq",
    "label": "Monitorinq sektoruna müraciət",
    "note": "Dərsin keçirilməsi, davamiyyət və jurnal qeydləri ilə bağlı yoxlama, siyahı və ya arayış sorğusu",
    "allowed_sender_families": ["teacher", "staff"],
    "sla_days": 3,
    "badge_palette": "primary",
}


def _bypass_rls(schema_editor):
    # Müraciət cədvəllərində FORCE RLS var (0002) — 0007 / 0015 / 0016 / 0017 naxışı.
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")


def forward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    for rim in ApplicationUnit.objects.filter(code=_RIM_CODE).iterator():
        siblings = ApplicationUnit.objects.filter(organization_id=rim.organization_id)
        unit = siblings.filter(code=_UNIT["code"]).first()
        if unit is None:
            last = siblings.aggregate(last=Max("order"))["last"]
            unit = ApplicationUnit.objects.create(
                organization_id=rim.organization_id, order=(last or 0) + 1, is_active=True, **_UNIT
            )
        kinds = ApplicationKind.objects.filter(organization_id=rim.organization_id)
        if kinds.filter(code=_KIND["code"]).exists():
            continue
        other = kinds.filter(code="diger").first()
        if other is not None:
            order = other.order
            ApplicationKind.objects.filter(pk=other.pk).update(order=order + 1)
        else:
            order = max(kinds.values_list("order", flat=True), default=-1) + 1
        ApplicationKind.objects.create(
            organization_id=rim.organization_id,
            target_unit=unit,
            route_overrides={},
            order=order,
            is_active=True,
            **_KIND,
        )


def backward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    ApplicationKind.objects.filter(code=_KIND["code"], applications__isnull=True).delete()
    ApplicationUnit.objects.filter(
        code=_UNIT["code"],
        kinds__isnull=True,
        current_applications__isnull=True,
        watches__isnull=True,
        events_to__isnull=True,
        events_from__isnull=True,
    ).delete()


class Migration(migrations.Migration):
    dependencies = [("applications", "0020_staff_gets_teacher_kinds_20261212")]

    operations = [migrations.RunPython(forward, backward)]
