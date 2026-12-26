# Sahib 2026-12-26: sərgiyə yeni lövhə və düzəliş səhifədən edilir. YALNIZ SXEMA, əlavə: üç mətn sütunu,
# defolt boş — mövcud materiallar dəyişmir. Geri qaytarıla bilər (RemoveField). RLS cədvəl səviyyəsindədir (0013).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("labs", "0016_rls_yolka"),
    ]

    operations = [
        migrations.AddField(
            model_name="labmaterial",
            name="years",
            field=models.CharField(blank=True, db_default="", default="", max_length=40),
        ),
        migrations.AddField(
            model_name="labmaterial",
            name="role",
            field=models.CharField(blank=True, db_default="", default="", max_length=120),
        ),
        migrations.AddField(
            model_name="labmaterial",
            name="after",
            field=models.CharField(blank=True, db_default="", default="", max_length=60),
        ),
    ]
