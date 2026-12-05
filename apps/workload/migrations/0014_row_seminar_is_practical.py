# Sahib 2026-12-05: plan sətrində «Seminar / Praktiki məşğələ» seçimi. YALNIZ SXEMA, əlavə: bir məntiqi sütun,
# defolt False = «Seminar» — mövcud sətirlər, jurnallar və bölgü dəyişmir. Geri qaytarıla bilər (RemoveField).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("workload", "0013_row_official_hours"),
    ]

    operations = [
        migrations.AddField(
            model_name="teachingtaskrow",
            name="seminar_is_practical",
            field=models.BooleanField(db_default=False, default=False),
        ),
    ]
