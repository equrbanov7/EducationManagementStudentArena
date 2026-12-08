"""Güzəşt (sahib 2026-12-08) + təkrar imtahan apellyasiyasının sənədi.

* ``ExamScoreEntry.kind = "concession"`` — yeni seçim (CHECK / trigger siyahısı yoxdur, yalnız choices);
* ``ExamScoreEntry.decided_by`` / ``decided_by_name`` — «kimin qərarı ilə» (nullable FK, indekssiz + boş snapshot);
* ``RetakeApplicationEvent.document`` — hadisənin sənədi (boş defolt).

Yalnız ADD COLUMN (nullable / boş defolt) — mövcud sətirlərə toxunulmur; ``0091``-in append-only trigger-ləri
(sətir UPDATE / DELETE) DDL-də işə düşmür.
"""

import apps.registrar.models.retake
import core.upload_security
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("registrar", "0136_rls_at_risk_notice"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="examscoreentry",
            name="decided_by",
            field=models.ForeignKey(
                blank=True,
                db_index=False,
                help_text="Güzəşt qərarını verən şəxs (yalnız güzəşt sətirlərində).",
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="+",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="examscoreentry",
            name="decided_by_name",
            field=models.CharField(
                blank=True, default="", help_text="Qərarı verən şəxsin adı (snapshot).", max_length=200
            ),
        ),
        migrations.AddField(
            model_name="retakeapplicationevent",
            name="document",
            field=models.FileField(
                blank=True,
                max_length=200,
                upload_to=apps.registrar.models.retake.retake_document_path,
                validators=[
                    core.upload_security.FileUploadValidator(
                        allowed_extensions={".jpeg", ".jpg", ".pdf", ".png"}, max_size_mb=10
                    )
                ],
            ),
        ),
        migrations.AlterField(
            model_name="examscoreentry",
            name="kind",
            field=models.CharField(
                choices=[
                    ("initial", "Initial entry"),
                    ("correction", "Documented change"),
                    ("appeal", "Appeal result"),
                    ("window_edit", "Edit within 15 minutes"),
                    ("concession", "Concession"),
                ],
                default="initial",
                max_length=12,
            ),
        ),
    ]
