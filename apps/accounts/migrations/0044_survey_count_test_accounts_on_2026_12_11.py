"""Sahib 2026-12-11: «testuserlər … onların nəticəsi hesabata düşməlidir … sistemi check etmək üçün lazımdı».

«Sistem tənzimləmələri» → «Sorğular» → ``surveys.count_test_accounts`` deploy anında YANDIRILIR (sətir yoxdursa
``true``). Sətir artıq varsa toxunulmur. Kodun defoltu sönülü qalır — testlər əvvəlki davranışı görür. Geri miqrasiya
sətri silir.
"""

from django.db import migrations

KEY = "surveys.count_test_accounts"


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
        ("accounts", "0043_survey_hide_groups_on_2026_12_11"),
    ]

    operations = [
        migrations.RunPython(switch_on, remove_switch),
    ]
