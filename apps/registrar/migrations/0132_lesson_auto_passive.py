# Sahib 2026-12-05: sistemin özü yaratdığı «Passiv» dərs (rəsmi saata qədər avtomatik doldurma) — müəllimin əl ilə
# açdığı passiv dərsdən ayırmaq üçün. YALNIZ SXEMA, əlavə: bir sütun, db_default=false — mövcud dərslər dəyişmir.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("registrar", "0131_creative_work_component_kind_2026_12_04"),
    ]

    operations = [
        migrations.AddField(
            model_name="lesson",
            name="auto_passive",
            field=models.BooleanField(db_default=False, default=False, help_text="Sistemin avtomatik passiv dərsi."),
        ),
    ]
