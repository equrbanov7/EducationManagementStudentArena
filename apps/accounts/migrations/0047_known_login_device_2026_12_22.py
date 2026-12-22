"""Sahib 2026-12-22: «yeni cihazdan giriş» bildirişi üçün hesabın tanınan cihazları.

Yalnız YENİ cədvəl (mövcud cədvəllərə toxunmur, data yoxdur) — prod-da ucuzdur: boş cədvəl + 2 indeks (unikal
``(user_id, device_hash)`` və ``last_seen_at``). Tenant-sız (``TOTPDevice`` presedenti), RLS siyasəti yoxdur.
"""

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0046_cabinet_film_progress_2026_12_21"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="KnownLoginDevice",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("device_hash", models.CharField(max_length=64, verbose_name="Cihaz kukisinin heşi")),
                (
                    "fingerprint",
                    models.CharField(blank=True, default="", max_length=64, verbose_name="Ehtiyat əlamət (heş)"),
                ),
                ("label", models.CharField(blank=True, default="", max_length=120, verbose_name="Cihaz")),
                ("first_seen_at", models.DateTimeField(auto_now_add=True, verbose_name="İlk giriş")),
                ("last_seen_at", models.DateTimeField(db_index=True, verbose_name="Son giriş")),
                ("notified_at", models.DateTimeField(blank=True, null=True, verbose_name="Bildiriş göndərilib")),
                (
                    "user",
                    models.ForeignKey(
                        db_index=False,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="known_login_devices",
                        to=settings.AUTH_USER_MODEL,
                        verbose_name="Hesab",
                    ),
                ),
            ],
            options={
                "verbose_name": "Tanınan giriş cihazı",
                "verbose_name_plural": "Tanınan giriş cihazları",
                "constraints": [
                    models.UniqueConstraint(fields=("user", "device_hash"), name="accounts_login_device_user_hash_uniq")
                ],
            },
        ),
    ]
