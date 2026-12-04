# Sahib 2026-12-05: ümumi sorğunun nəticəsini görənlər — yaradan + RİM rəhbəri + ayarlarda seçilən
# vahidlər / şəxslər (``Survey.results_viewers``). ƏLAVƏ və GERİ ÇEVRİLƏ BİLƏN: defoltlu JSON sahəsi; RLS dəyişmir.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("surveys", "0007_matrix_confidential_group"),
    ]

    operations = [
        migrations.AddField(
            model_name="survey",
            name="results_viewers",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
