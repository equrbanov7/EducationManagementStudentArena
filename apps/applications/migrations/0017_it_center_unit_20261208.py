"""Mövcud tenantlar: «İnformasiya Texnologiyaları mərkəzi» yönləndirmə şöbəsi — 2026-12-08.

Sahib (MR-1226, 11-ci otaqda kompüterlər işləmir): «avadanlıq və texniki nasazlıq İnformasiya Texnologiyaları
mərkəzinə getməlidir» — kompüter, proyektor, Wi-Fi/internet, printer, turniket/kart oxuyucu, lift, işıq.
«Müraciətlər»in yönləndirmə siyahısında avadanlığa baxan şöbə yox idi.

1. Kataloqu olan hər tenanta (``rim`` şöbəsi var) ``it_merkezi`` şöbəsi əlavə olunur — yoxdursa. Emalçı
   rolu YOXDUR: şöbəni struktur vahidinin («structure_key» ``…:it_center``) üzvləri emal edir
   (``constants.MEMBER_HANDLED_UNITS``, ``services.unit_members``). Siyahının sonuna düşür.
2. RİM şöbəsinin qeydi «sistem girişi, texniki nasazlıq» idisə yenilənir — «texniki nasazlıq» artıq İT
   mərkəzinindir. Tenant qeydi dəyişibsə toxunulmur.

İDEMPOTENT. Geri dönüş: istinadı olmayan ``it_merkezi`` silinir (müraciət/növ/izləmə/hadisə bağlıdırsa
qalır), RİM qeydi əvvəlki mətnə qayıdır.
"""

from django.db import migrations
from django.db.models import Max

_UNIT = {
    "code": "it_merkezi",
    "name": "İnformasiya Texnologiyaları mərkəzi",
    "note": "avadanlıq və texniki nasazlıq: kompüter, proyektor, Wi-Fi/internet, printer, turniket və kart "
    "oxuyucu, lift, işıq",
    "handler_role_names": [],
    "resolve_by": "organization",
    "accepts_students": True,
    "requires_recipient": False,
    "requires_scope": False,
    "default_sla_days": 2,
}
_RIM_CODE = "rim"
_RIM_OLD_NOTE = "sistem girişi, texniki nasazlıq"
_RIM_NEW_NOTE = "sistem girişi, hesab, elektron sistem problemləri"


def _bypass_rls(schema_editor):
    # Müraciət cədvəllərində FORCE RLS var (0002) — tenant konteksti olmayan miqrasiya bütün
    # təşkilatların şöbə sətirlərini görsün deyə (0007 / 0015 / 0016 naxışı).
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")


def forward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    for rim in ApplicationUnit.objects.filter(code=_RIM_CODE).iterator():
        if rim.note == _RIM_OLD_NOTE:
            ApplicationUnit.objects.filter(pk=rim.pk).update(note=_RIM_NEW_NOTE)
        siblings = ApplicationUnit.objects.filter(organization_id=rim.organization_id)
        if siblings.filter(code=_UNIT["code"]).exists():
            continue
        last = siblings.aggregate(last=Max("order"))["last"]
        ApplicationUnit.objects.create(
            organization_id=rim.organization_id,
            order=(last or 0) + 1,
            is_active=True,
            **_UNIT,
        )


def backward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationUnit = apps.get_model("applications", "ApplicationUnit")
    ApplicationUnit.objects.filter(code=_RIM_CODE, note=_RIM_NEW_NOTE).update(note=_RIM_OLD_NOTE)
    ApplicationUnit.objects.filter(
        code=_UNIT["code"],
        kinds__isnull=True,
        current_applications__isnull=True,
        watches__isnull=True,
        events_to__isnull=True,
        events_from__isnull=True,
    ).delete()


class Migration(migrations.Migration):

    dependencies = [("applications", "0016_student_services_unit_scope_20261205")]

    operations = [migrations.RunPython(forward, backward)]
