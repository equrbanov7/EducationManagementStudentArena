"""Sahib 2026-12-09: «Kurslarımda sertifikat verilməsini dayandır … İndi söndür. Mövcud olanlardan da götür».

«Sistem tənzimləmələri» → «Kurslar» → ``courses.certificates_enabled`` açarı (``core.runtime_settings_courses``)
deploy anında SÖNDÜRÜLÜR: sətir yoxdursa ``false`` dəyəri ilə yaradılır (bool açarlar JSON ``false`` kimi
saxlanır — ``runtime_settings_admin`` ilə eyni). Sətir artıq varsa (RİM rəhbəri dəyəri özü seçibsə) toxunulmur.
Kodun defoltu yanılı qalır — testlər ``RUNTIME_SETTINGS_ENABLED=False`` ilə əvvəlki davranışı görür.
Geri miqrasiya sətri silir (defolta — yanılıya — qayıdır). Kursların sertifikat sahələri və verilmiş sertifikatlar
dəyişmir.
"""

from django.db import migrations

KEY = "courses.certificates_enabled"


def _invalidate_cache():
    """Paylaşılan keşdə köhnə dəyər 5 dəqiqə qalmasın; keş əlçatmazdırsa miqrasiya yenə keçir."""
    try:
        from core import runtime_settings

        runtime_settings.invalidate()
    except Exception:  # noqa: BLE001
        pass


def switch_off(apps, schema_editor):
    RuntimeSetting = apps.get_model("accounts", "RuntimeSetting")
    RuntimeSetting.objects.get_or_create(key=KEY, defaults={"value": False})
    _invalidate_cache()


def remove_switch(apps, schema_editor):
    apps.get_model("accounts", "RuntimeSetting").objects.filter(key=KEY).delete()
    _invalidate_cache()


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0041_faq_guide_operation_audience"),
    ]

    operations = [
        migrations.RunPython(switch_off, remove_switch),
    ]
