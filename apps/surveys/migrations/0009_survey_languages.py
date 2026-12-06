# Sahib 2026-12-07: çoxdilli sorğu — sorğunun əlavə dilləri + ad/təsvir, bölmə və sual tərcümələri.
# ƏLAVƏ və GERİ ÇEVRİLƏ BİLƏN: defoltlu JSON sahələri; mövcud sorğular dəyişmədən yalnız az-da qalır. RLS dəyişmir.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("surveys", "0008_survey_results_viewers"),
    ]

    operations = [
        migrations.AddField(
            model_name="survey",
            name="languages",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name="survey",
            name="translations",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="surveypage",
            name="translations",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="surveyquestion",
            name="translations",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
