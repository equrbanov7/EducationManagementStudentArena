# Sahib 2026-12-26: arzuları hamı oxuyur, amma yazanın adı görünmür. YALNIZ SXEMA, əlavə: bir bool sütun, defolt False —
# «yalnız siz və RİM rəhbəri oxuyur» yazılan vaxt göndərilmiş arzular məxfi qalır. RLS cədvəl səviyyəsindədir (0016).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("labs", "0017_material_plaque"),
    ]

    operations = [
        migrations.AddField(
            model_name="yolkaornament",
            name="wish_shared",
            field=models.BooleanField(db_default=False, default=False),
        ),
    ]
