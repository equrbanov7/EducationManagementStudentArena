"""RİM rəhbərinin səviyyəsi 95 → 120 (sahib qərarı, 2026-12-24).

«RİM rəhbərinə ən üstü ver, hər şeyə baxa bilsin — indi rektor, prorektora baxa bilmirəm, düzəliş üçün lazım olur».
İyerarxiya ciddi «<» müqayisəsidir (``accounts.services.rim.policy``), ona görə rektordan (100) və QŞ sədrindən
(110) yuxarı olmalıdır. İcazə açarları dəyişmir; superadmin və təşkilat sahibi ayrıca qayda ilə qorunur.
"""

from django.db import migrations

_ROLE = "ikt_rehber"
_NEW_LEVEL = 120
_OLD_LEVEL = 95


def forward(apps, schema_editor):
    Role = apps.get_model("organizations", "Role")
    Role.objects.filter(name=_ROLE, level__lt=_NEW_LEVEL).update(level=_NEW_LEVEL)


def backward(apps, schema_editor):
    Role = apps.get_model("organizations", "Role")
    Role.objects.filter(name=_ROLE, level=_NEW_LEVEL).update(level=_OLD_LEVEL)


class Migration(migrations.Migration):
    dependencies = [("organizations", "0103_chair_desk_schedule_handover")]

    operations = [migrations.RunPython(forward, backward)]
