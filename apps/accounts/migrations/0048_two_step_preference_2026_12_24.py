"""Sahib 2026-12-24: könüllü iki addımlı giriş (e-poçt kodu / Authenticator) — hər hesab özü qoşur.

Yalnız YENİ boş cədvəl (mövcud cədvəllərə toxunmur). Tenant-sız (``TOTPDevice`` presedenti), RLS siyasəti yoxdur.
"""

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0047_known_login_device_2026_12_22"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="TwoStepPreference",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                (
                    "totp_enabled_at",
                    models.DateTimeField(blank=True, null=True, verbose_name="Authenticator qoşulma vaxtı"),
                ),
                (
                    "email_enabled_at",
                    models.DateTimeField(blank=True, null=True, verbose_name="E-poçt kodu qoşulma vaxtı"),
                ),
                ("recovery_hashes", models.JSONField(blank=True, default=list, verbose_name="Ehtiyat kodları (heş)")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "user",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="two_step_preference",
                        to=settings.AUTH_USER_MODEL,
                        verbose_name="Hesab",
                    ),
                ),
            ],
            options={
                "verbose_name": "Könüllü iki addımlı giriş",
                "verbose_name_plural": "Könüllü iki addımlı girişlər",
            },
        ),
    ]
