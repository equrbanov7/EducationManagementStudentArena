# Sahib 2026-12-03: ümumi sorğu cavabının struktur snapshot-u (respondent növü, ixtisas, kurs,
# fakültə) — nəticələrin ixtisas / kurs üzrə bölgüsü üçün. ƏLAVƏ və GERİ ÇEVRİLƏ BİLƏN: yalnız
# nullable / boş defoltlu sahələr; köhnə cavablar boş qalır (bölgüsüz). RLS dəyişmir (cədvəl eynidir).

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("organizations", "0094_course_oversee"),
        ("registrar", "0130_offering_credits_override"),
        ("surveys", "0005_survey_builder"),
    ]

    operations = [
        migrations.AddField(
            model_name="surveysubmission",
            name="course_year",
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="surveysubmission",
            name="faculty",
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
            name="program",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="+",
                to="registrar.program",
            ),
        ),
        migrations.AddField(
            model_name="surveysubmission",
            name="respondent_kind",
            field=models.CharField(
                blank=True, choices=[("student", "Tələbə"), ("staff", "Əməkdaş")], default="", max_length=8
            ),
        ),
    ]
