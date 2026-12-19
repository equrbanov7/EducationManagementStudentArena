"""Sərtləşdirmə 2026-12-19 (sahib qərarı): kənardan giriş üçün Authenticator (TOTP) cihazı — superadmin / RİM rəhbəri.

Yalnız sxem (məlumat yoxdur). Sirr Fernet ilə şifrlənmiş saxlanır (``apps.accounts.totp``). Tenant-sız cədvəl —
``organization_id`` yoxdur, RLS siyasəti yoxdur (``RemoteJournalAccess`` presedenti: giriş qapısı tenant kontekstindən
əvvəl oxuyur). Bir hesab = bir cihaz (OneToOne).
"""

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0044_survey_count_test_accounts_on_2026_12_11"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="TOTPDevice",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("secret_encrypted", models.TextField(blank=True, default="", verbose_name="Sirr (şifrli)")),
                (
                    "pending_secret_encrypted",
                    models.TextField(blank=True, default="", verbose_name="Gözləyən sirr (şifrli)"),
                ),
                (
                    "pending_created_at",
                    models.DateTimeField(blank=True, null=True, verbose_name="Gözləyən sirrin yaranma vaxtı"),
                ),
                ("confirmed_at", models.DateTimeField(blank=True, null=True, verbose_name="Qoşulma vaxtı")),
                ("last_used_step", models.BigIntegerField(blank=True, null=True, verbose_name="Sonuncu addım")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "user",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="totp_device",
                        to=settings.AUTH_USER_MODEL,
                        verbose_name="Hesab",
                    ),
                ),
            ],
            options={
                "verbose_name": "İki addımlı təsdiq cihazı",
                "verbose_name_plural": "İki addımlı təsdiq cihazları",
            },
        ),
    ]
