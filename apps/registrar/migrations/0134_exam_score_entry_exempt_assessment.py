"""«Fəndən azad» tələbənin yekun balı (sahib 2026-12-08) — ``ExamScoreEntry.assessment = "exempt"``.

Yeni cədvəl yoxdur: append-only ``ExamScoreEntry`` jurnalı (kim, nə vaxt, köhnə → yeni, sənəd) eyni qalır, yalnız
``assessment`` sahəsinə üçüncü dəyər əlavə olunur və CHECK siyahısı genişlənir. Mövcud sətirlərə toxunulmur.
"""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("registrar", "0133_journal_mark_guard_score_until_lesson_end"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="examscoreentry",
            name="registrar_ese_assessment_valid",
        ),
        migrations.AlterField(
            model_name="examscoreentry",
            name="assessment",
            field=models.CharField(
                choices=[("final", "Final"), ("midterm", "Midterm"), ("exempt", "Subject exemption — final score")],
                default="final",
                help_text="Midterm (jurnalın Midterm xanası), final (yekun imtahan balı) — 2026-10-25; exempt — fəndən azad tələbənin 100 üzərindən yekun balı (2026-12-08).",
                max_length=10,
            ),
        ),
        migrations.AddConstraint(
            model_name="examscoreentry",
            constraint=models.CheckConstraint(
                condition=models.Q(("assessment__in", ["final", "midterm", "exempt"])),
                name="registrar_ese_assessment_valid",
            ),
        ),
    ]
