"""Yeni sənəd növü — «Kurs sertifikatı» (sahib 2026-12-03). Yalnız ``choices``: sxem dəyişmir."""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("verification", "0004_seed_transcript_issue_permission"),
    ]

    operations = [
        migrations.AlterField(
            model_name="documentseal",
            name="doc_type",
            field=models.CharField(
                choices=[
                    ("transcript", "Akademik transkript"),
                    ("enrollment_certificate", "Təhsil aldığı yer haqqında arayış"),
                    ("course_certificate", "Kurs sertifikatı"),
                ],
                max_length=32,
            ),
        ),
    ]
