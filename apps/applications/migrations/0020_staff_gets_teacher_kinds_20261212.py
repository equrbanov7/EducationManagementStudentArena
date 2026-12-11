"""Mövcud tenantlar: əməkdaşlar da müəllimin göndərə bildiyi hər növü göndərsin — 2026-12-12.

Sahib: «müraciət yerindən tələbədən başqa müəllim və s. müraciət edə bilsin, göndərə bilsin».
Müəllim artıq 9 növ göndərirdi, qalan işçilər (dekanlıq, şöbə əməkdaşları və s.) yalnız 4
(Texniki, Kadrlar, Avadanlıq, Digər). Bu miqrasiya ``teacher`` ailəsinə açıq olan HƏR növə
``staff`` ailəsini də əlavə edir (Prorektor, Şikayət, Təqdimat, Cədvəl, İmtahan və s.).

Ünvan dəyişmir: növün ``target_unit``/``route_overrides``-i qalır. Göndərənin bölməsi şöbənin
``resolve_by`` tipinə uyğun deyilsə müraciət itmir — həmin rolun bütün daşıyıcılarına açılır
(``routing.resolve_scope_unit`` fail-open görünüşü).

İDEMPOTENT. Geri dönüş heç nə etmir: hansı növə ``staff``-ın bu miqrasiya ilə əlavə edildiyi
ayrıca saxlanmır, tenantın əl ilə verdiyi icazəni silmək olmaz.
"""

from django.db import migrations

_TEACHER = "teacher"
_STAFF = "staff"


def _bypass_rls(schema_editor):
    # Müraciət cədvəllərində FORCE RLS var (0002) — 0007 / 0015 / 0016 / 0019 naxışı.
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")


def forward(apps, schema_editor):
    _bypass_rls(schema_editor)
    ApplicationKind = apps.get_model("applications", "ApplicationKind")
    for kind in ApplicationKind.objects.all().iterator():
        families = [str(item) for item in (kind.allowed_sender_families or [])]
        if _TEACHER in families and _STAFF not in families:
            kind.allowed_sender_families = [*families, _STAFF]
            kind.save(update_fields=["allowed_sender_families"])


class Migration(migrations.Migration):
    dependencies = [("applications", "0019_prorector_open_to_students_20261209")]

    operations = [migrations.RunPython(forward, migrations.RunPython.noop)]
