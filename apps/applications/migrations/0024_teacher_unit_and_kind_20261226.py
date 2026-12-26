"""Mövcud tenantlar: «Müəllim» ünvanı + «Müəllimə müraciət» növü — 2026-12-26.

Sahib: «Birbaşa müəllimə də yazmaq olsun, müraciət kimi». Şöbə ``requires_recipient``-dir — müraciəti yalnız
seçilən müəllim görür. Yaza bilənlər koda bağlıdır (``services.teacher_unit.can_write``).

İDEMPOTENT. Geri dönüş: istinadı olmayan növ və şöbə silinir.
"""

from django.db import migrations
from django.db.models import Max

_RIM_CODE = "rim"
_UNIT = {
    "code": "muellim",
    "name": "Müəllim",
    "note": "konkret müəllimə — yalnız seçdiyiniz müəllim görür",
    "handler_role_names": [
        "teacher",
        "instructor",
        "professor",
        "associate_professor",
        "assistant",
        "assistant_teacher",
        "chair_head",
    ],
    "resolve_by": "organization",
    "accepts_students": False,
    "requires_recipient": True,
    "requires_scope": False,
    "default_sla_days": 3,
}
_KIND = {
    "code": "muellime",
    "label": "Müəllimə müraciət",
    "note": "Konkret müəllimi seçin — müraciəti yalnız o görür və cavablandırır",
    "allowed_sender_families": ["teacher", "staff"],
    "sla_days": 3,
    "badge_palette": "primary",
}


def _bypass_rls(schema_editor):
    # Müraciət cədvəllərində FORCE RLS var (0002) — 0021 / 0023 naxışı.
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")


def forward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    for rim in ApplicationUnit.objects.filter(code=_RIM_CODE).iterator():
        org_id = rim.organization_id
        siblings = ApplicationUnit.objects.filter(organization_id=org_id)
        unit = siblings.filter(code=_UNIT["code"]).first()
        if unit is None:
            last = siblings.aggregate(last=Max("order"))["last"]
            unit = ApplicationUnit.objects.create(
                organization_id=org_id, order=(last or 0) + 1, is_active=True, **_UNIT
            )
        kinds = ApplicationKind.objects.filter(organization_id=org_id)
        if kinds.filter(code=_KIND["code"]).exists():
            continue
        other = kinds.filter(code="diger").first()
        if other is not None:
            order = other.order
            kinds.filter(pk=other.pk).update(order=order + 1)
        else:
            order = (kinds.aggregate(last=Max("order"))["last"] or 0) + 1
        ApplicationKind.objects.create(
            organization_id=org_id, target_unit=unit, route_overrides={}, order=order, is_active=True, **_KIND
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
    dependencies = [("applications", "0023_student_support_unit_20261218")]

    operations = [migrations.RunPython(forward, backward)]
