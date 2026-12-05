"""Mövcud tenantlar: «Tələbə Xidmətləri Mərkəzi» yalnız tələbə həyatı / klublar — 2026-12-05.

Sahib: «tələbə klubları və s. problemlərini bura göndərə bilsin, o da başqa yerə yönləndirə bilsin;
akademik, transkript, arayış, bal məsələləri bura gəlməsin».

1. ``telebe`` şöbəsi: qeyd yenilənir, emalçı siyahısından ``hr`` fallback-ı çıxır (mərkəzin öz rolu
   ``student_services`` var; kadr şöbəsinə tələbə problemi getməməlidir). Tenant başqa ad əlavə edibsə
   ona toxunulmur.
2. Rəsmi sənəd növləri (``transkript``, ``arayis``, ``melumat``, ``senedler``) ``telebe``-dən RİM
   şöbəsinə (``rim``) keçir — faktiki icraçı onsuz da RİM idi. Tenant növü başqa şöbəyə bağlayıbsa
   (``telebe`` deyil) toxunulmur.
3. Həmin növlərin hələ ``telebe``-də qalan müraciətləri (açıq və bağlı) RİM-ə köçür — mərkəzin
   növbəsində/arxivində transkript-arayış qalmasın. RİM təşkilat miqyaslıdır → aidiyyət bölməsi boşalır.
4. Yeni tələbə növü ``telebe_heyati`` («Tələbə həyatı və klublar») → ``telebe`` (yoxdursa yaradılır).

İDEMPOTENT. Geri dönüş növləri və şöbə siyahısını bərpa edir; köçürülmüş müraciətlər RİM-də qalır
(hansının əvvəl harada olduğu ayrıca saxlanmır — onsuz da RİM hər müraciəti cavablandırır).
"""

from django.db import migrations

_UNIT_CODE = "telebe"
_RIM_CODE = "rim"
_DOCUMENT_KINDS = ("transkript", "arayis", "melumat", "senedler")
_FALLBACK_ROLE = "hr"
_OLD_NOTE = "sənəd, arayış, transkript, qeydiyyat"
_NEW_NOTE = "tələbə klubları, tələbə həyatı, sosial məsələlər"
_LIFE_KIND = {
    "code": "telebe_heyati",
    "label": "Tələbə həyatı və klublar",
    "note": "Tələbə klubları, tədbirlər, tələbə həyatı və sosial problemlər — Tələbə Xidmətləri Mərkəzinə",
    "allowed_sender_families": ["student"],
    "sla_days": 5,
    "badge_palette": "primary",
}


def _bypass_rls(schema_editor):
    # Müraciət cədvəllərində FORCE RLS var (0002) — tenant konteksti olmayan miqrasiya bütün
    # təşkilatların sətirlərini görsün deyə (0007 / 0015 naxışı).
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")


def forward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    Application = apps.get_model("applications", "Application")

    for unit in ApplicationUnit.objects.filter(code=_UNIT_CODE).iterator():
        names = [str(name) for name in (unit.handler_role_names or []) if name and name != _FALLBACK_ROLE]
        fields = []
        if names and names != list(unit.handler_role_names or []):
            unit.handler_role_names = names
            fields.append("handler_role_names")
        if unit.note == _OLD_NOTE:
            unit.note = _NEW_NOTE
            fields.append("note")
        if fields:
            unit.save(update_fields=fields)

        rim = ApplicationUnit.objects.filter(organization_id=unit.organization_id, code=_RIM_CODE).first()
        if rim is not None:
            moved = list(
                ApplicationKind.objects.filter(
                    organization_id=unit.organization_id, code__in=_DOCUMENT_KINDS, target_unit=unit
                ).values_list("pk", flat=True)
            )
            if moved:
                ApplicationKind.objects.filter(pk__in=moved).update(target_unit=rim)
            Application.objects.filter(
                organization_id=unit.organization_id,
                current_unit=unit,
                kind__code__in=_DOCUMENT_KINDS,
            ).update(current_unit=rim, current_scope_unit=None)

        if not ApplicationKind.objects.filter(organization_id=unit.organization_id, code=_LIFE_KIND["code"]).exists():
            other = ApplicationKind.objects.filter(organization_id=unit.organization_id, code="diger").first()
            order = other.order if other is not None else 0
            if other is not None:
                ApplicationKind.objects.filter(pk=other.pk).update(order=order + 1)
            ApplicationKind.objects.create(
                organization_id=unit.organization_id,
                target_unit=unit,
                route_overrides={},
                order=order,
                is_active=True,
                **_LIFE_KIND,
            )


def backward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    for unit in ApplicationUnit.objects.filter(code=_UNIT_CODE).iterator():
        names = [str(name) for name in (unit.handler_role_names or []) if name]
        fields = []
        if _FALLBACK_ROLE not in names:
            unit.handler_role_names = [*names, _FALLBACK_ROLE]
            fields.append("handler_role_names")
        if unit.note == _NEW_NOTE:
            unit.note = _OLD_NOTE
            fields.append("note")
        if fields:
            unit.save(update_fields=fields)
        rim = ApplicationUnit.objects.filter(organization_id=unit.organization_id, code=_RIM_CODE).first()
        if rim is not None:
            ApplicationKind.objects.filter(
                organization_id=unit.organization_id, code__in=_DOCUMENT_KINDS, target_unit=rim
            ).update(target_unit=unit)
        ApplicationKind.objects.filter(
            organization_id=unit.organization_id, code=_LIFE_KIND["code"], applications__isnull=True
        ).delete()


class Migration(migrations.Migration):

    dependencies = [("applications", "0015_exam_center_staff_handles_exam_unit")]

    operations = [migrations.RunPython(forward, backward)]
