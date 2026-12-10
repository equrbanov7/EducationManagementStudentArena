"""Sahib 2026-12-11: «anonimlik qorunsun deyə … sorğunun qrupları görünməsin, qrupları gizlət».

«Sistem tənzimləmələri» → «Sorğular» → ``surveys.hide_groups`` deploy anında YANDIRILIR (sətir yoxdursa ``true``).
Sətir artıq varsa toxunulmur. Kodun defoltu sönülü qalır — testlər əvvəlki davranışı görür. Geri miqrasiya sətri silir.
"""

from django.db import migrations

KEY = "surveys.hide_groups"


def _invalidate_cache():
    try:
        from core import runtime_settings

        runtime_settings.invalidate()
    except Exception:  # noqa: BLE001
        pass


def switch_on(apps, schema_editor):
    apps.get_model("accounts", "RuntimeSetting").objects.get_or_create(key=KEY, defaults={"value": True})
    _invalidate_cache()


def remove_switch(apps, schema_editor):
    apps.get_model("accounts", "RuntimeSetting").objects.filter(key=KEY).delete()
    _invalidate_cache()


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0042_course_certificates_off_2026_12_09"),
    ]

    operations = [
        migrations.RunPython(switch_on, remove_switch),
    ]
