# Sahib 2026-12-26: RİM rəhbəri uyğunsuz arzunu ümumi siyahıdan gizlədə bilir. YALNIZ SXEMA, əlavə: bir bool sütun,
# defolt False — heç bir arzu öz-özünə gizlənmir. RLS cədvəl səviyyəsindədir (0016).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("labs", "0018_yolka_wish_shared"),
    ]

    operations = [
        migrations.AddField(
            model_name="yolkaornament",
            name="wish_hidden",
            field=models.BooleanField(db_default=False, default=False),
        ),
    ]
