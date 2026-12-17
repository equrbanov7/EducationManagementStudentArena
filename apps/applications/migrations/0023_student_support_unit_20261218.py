"""Mövcud tenantlar: «Tələbə dəstək mərkəzi» ayrı şöbə, sənəd sorğuları «Tələbə Xidmətləri Mərkəzi»nə — 2026-12-18.

Sahib: «Tələbə dəstək mərkəzi» və «Tələbə Xidmətləri Mərkəzi» AYRI bölmələrdir. Dəstək mərkəzinə transkript / arayış
GƏLMƏMƏLİDİR — tələbə onu klublar, idman və bu kimi məsələlər üçün seçir. Transkript, arayış və s. Tələbə Xidmətləri
Mərkəzinin işidir.

1. Kataloqu olan hər tenanta (``telebe`` şöbəsi var) ``destek`` şöbəsi əlavə olunur — yoxdursa. Emalçı:
   ``student_support_head`` / ``student_support_staff`` rolları (organizations 0099).
2. ``telebe_heyati`` növü ``telebe``-dən ``destek``-ə keçir (tenant başqa şöbəyə bağlayıbsa toxunulmur); etiket və qeyd
   köhnə default-dadırsa yenilənir.
3. Həmin növün ``telebe``-də qalan müraciətləri (açıq və bağlı) ``destek``-ə köçür — mərkəzin növbəsi / arxivi itməsin
   (dəstək mərkəzinin rəhbəri ``student_services`` rolunu itirəndə də onları görsün).
4. ``transkript`` / ``arayis`` / ``senedler`` növləri RİM-dən (``rim``) ``telebe``-yə keçir (0016-nın əksi; ``melumat``
   — hesab / profil düzəlişi — RİM-də qalır). Tenant növü başqa şöbəyə bağlayıbsa toxunulmur. Köhnə müraciətlər
   KÖÇMÜR: RİM onları 2026-12-12-dən onsuz da əl ilə «Tələbə mərkəzi»nə yönləndirir.
5. ``telebe`` şöbəsinin qeydi 2026-12-05 default-dadırsa yenilənir.

İDEMPOTENT. Geri dönüş: növlər əvvəlki şöbəyə qayıdır, ``destek``-dəki ``telebe_heyati`` müraciətləri ``telebe``-yə.
"""

from django.db import migrations
from django.db.models import Max

_TELEBE = "telebe"
_RIM = "rim"
_DESTEK = "destek"
_LIFE = "telebe_heyati"
_DOC_KINDS = ("transkript", "arayis", "senedler")
_UNIT = {
    "code": _DESTEK,
    "name": "Tələbə dəstək mərkəzi",
    "note": "tələbə klubları, idman, tələbə həyatı, sosial məsələlər",
    "handler_role_names": ["student_support_head", "student_support_staff"],
    "resolve_by": "organization",
    "accepts_students": True,
    "requires_recipient": False,
    "requires_scope": False,
    "default_sla_days": 5,
}
_OLD_TELEBE_NOTE = "tələbə klubları, tələbə həyatı, sosial məsələlər"
_NEW_TELEBE_NOTE = "transkript, arayış, rəsmi tələbə sənədləri"
_OLD_LIFE = (
    "Tələbə həyatı və klublar",
    "Tələbə klubları, tədbirlər, tələbə həyatı və sosial problemlər — Tələbə Xidmətləri Mərkəzinə",
)
_NEW_LIFE = (
    "Klublar, idman və tələbə həyatı",
    "Tələbə klubları, idman, tədbirlər, tələbə həyatı və sosial məsələlər — Tələbə dəstək mərkəzinə",
)


def _bypass_rls(schema_editor):
    # Müraciət cədvəllərində FORCE RLS var (0002) — 0016 / 0021 naxışı.
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")


def forward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    Application = apps.get_model("applications", "Application")
    for telebe in ApplicationUnit.objects.filter(code=_TELEBE).iterator():
        org_id = telebe.organization_id
        siblings = ApplicationUnit.objects.filter(organization_id=org_id)
        destek = siblings.filter(code=_DESTEK).first()
        if destek is None:
            last = siblings.aggregate(last=Max("order"))["last"]
            destek = ApplicationUnit.objects.create(
                organization_id=org_id, order=(last or 0) + 1, is_active=True, **_UNIT
            )
        if telebe.note == _OLD_TELEBE_NOTE:
            telebe.note = _NEW_TELEBE_NOTE
            telebe.save(update_fields=["note"])

        kinds = ApplicationKind.objects.filter(organization_id=org_id)
        for kind in kinds.filter(code=_LIFE, target_unit=telebe):
            kind.target_unit = destek
            fields = ["target_unit"]
            if (kind.label, kind.note) == _OLD_LIFE:
                kind.label, kind.note = _NEW_LIFE
                fields += ["label", "note"]
            kind.save(update_fields=fields)
        Application.objects.filter(organization_id=org_id, current_unit=telebe, kind__code=_LIFE).update(
            current_unit=destek, current_scope_unit=None
        )

        rim = siblings.filter(code=_RIM).first()
        if rim is not None:
            kinds.filter(code__in=_DOC_KINDS, target_unit=rim).update(target_unit=telebe)


def backward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    Application = apps.get_model("applications", "Application")
    for destek in ApplicationUnit.objects.filter(code=_DESTEK).iterator():
        org_id = destek.organization_id
        telebe = ApplicationUnit.objects.filter(organization_id=org_id, code=_TELEBE).first()
        rim = ApplicationUnit.objects.filter(organization_id=org_id, code=_RIM).first()
        if telebe is None:
            continue
        ApplicationKind.objects.filter(organization_id=org_id, code=_LIFE, target_unit=destek).update(
            target_unit=telebe
        )
        Application.objects.filter(organization_id=org_id, current_unit=destek, kind__code=_LIFE).update(
            current_unit=telebe, current_scope_unit=None
        )
        if rim is not None:
            ApplicationKind.objects.filter(organization_id=org_id, code__in=_DOC_KINDS, target_unit=telebe).update(
                target_unit=rim
            )


class Migration(migrations.Migration):
    dependencies = [("applications", "0022_application_personal_20261212")]

    operations = [migrations.RunPython(forward, backward)]
