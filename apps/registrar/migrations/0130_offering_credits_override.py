"""Açılışın kredit override-ı (sahib 2026-12-02, MR-001071) — intensiv kursun fərdi plana görə krediti."""

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("registrar", "0129_language_cohort_hours_fix_switch"),
    ]

    operations = [
        migrations.AddField(
            model_name="courseoffering",
            name="credits_override",
            field=models.PositiveSmallIntegerField(
                blank=True, help_text="Açılışın krediti (boş — tələbənin planı / kataloq).", null=True
            ),
        ),
    ]
