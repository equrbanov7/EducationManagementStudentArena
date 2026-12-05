# Sahib 2026-12-05: sətirdə iki ayrı hissə — müəllimin jurnalda yazacağı saat (mövcud ``*_plan``) və fənnin RƏSMİ
# saatı (bir qrup üçün). YALNIZ SXEMA, əlavə: üç sütun, defolt 0 = «rəsmi saat yazılmayıb» — mövcud sətirlərin
# saatı, bölgüsü və jurnalları dəyişmir. Geri qaytarıla bilər (RemoveField).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("workload", "0012_row_lab_group_count"),
    ]

    operations = [
        migrations.AddField(
            model_name="teachingtaskrow",
            name="official_lecture_hours",
            field=models.PositiveIntegerField(db_default=0, default=0),
        ),
        migrations.AddField(
            model_name="teachingtaskrow",
            name="official_seminar_hours",
            field=models.PositiveIntegerField(db_default=0, default=0),
        ),
        migrations.AddField(
            model_name="teachingtaskrow",
            name="official_lab_hours",
            field=models.PositiveIntegerField(db_default=0, default=0),
        ),
    ]
