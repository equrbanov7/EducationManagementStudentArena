# Sahib 2026-12-03 (Məmnuniyyət sorğusu): cədvəl sualı növü (meyarlar × 1–5), məxfi anonim sorğu
# (respondent möhürü yalnız sahib hesabına açılır) və cavab snapshot-una tələbənin qrupu.
# ƏLAVƏ və GERİ ÇEVRİLƏ BİLƏN: yalnız defoltlu / nullable sahələr və seçim siyahısı; RLS dəyişmir.

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("organizations", "0094_course_oversee"),
        ("surveys", "0006_submission_structure_snapshot"),
    ]

    operations = [
        migrations.AddField(
            model_name="survey",
            name="confidential",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="surveysubmission",
            name="group",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="+",
                to="organizations.orgunit",
            ),
        ),
        migrations.AddField(
            model_name="surveysubmission",
            name="sealed",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AlterField(
            model_name="surveyquestion",
            name="kind",
            field=models.CharField(
                choices=[
                    ("likert5", "Razılıq şkalası (1–5)"),
                    ("scale10", "Bal şkalası (1–10)"),
                    ("text", "Sərbəst mətn"),
                    ("single", "Tək seçim"),
                    ("multi", "Çox seçim"),
                    ("nps", "Reytinq / NPS (0–10)"),
                    ("yesno", "Bəli / Xeyr"),
                    ("short_text", "Qısa mətn"),
                    ("matrix", "Cədvəl sualı (meyarlar × 1–5)"),
                ],
                max_length=16,
            ),
        ),
    ]
