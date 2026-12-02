"""``QuestionBlock.points`` — bölmə üzrə sual balı (sahib 2026-12-03).

Nullable sütun: mövcud bloklar boş qalır və sualların balına toxunulmur.
"""

import django.core.validators
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("exams", "0079_attempt_extra_time_result_annulment"),
    ]

    operations = [
        migrations.AddField(
            model_name="questionblock",
            name="points",
            field=models.PositiveIntegerField(
                blank=True,
                help_text="Bölmənin hər sualının balı. Boş qalsa hər sual öz balını saxlayır.",
                null=True,
                validators=[django.core.validators.MinValueValidator(1), django.core.validators.MaxValueValidator(100)],
                verbose_name="Bal (hər sual)",
            ),
        ),
    ]
