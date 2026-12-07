# Sahib 2026-12-08: «Siz dediniz — biz etdik» — sorğudan sonra görülən tədbirlər (``SurveyActionItem``).
# ƏLAVƏ və GERİ ÇEVRİLƏ BİLƏN: yeni cədvəl + tenant RLS (``0002`` / ``0005`` ilə EYNİ naxış:
# ENABLE + FORCE + ``rls_tenant_isolation``). PostgreSQL olmayan bazada RLS addımı no-op.

import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

_TABLE = "surveys_surveyactionitem"
_BYPASS_EXPR = "current_setting('app.bypass_rls', true) = 'on'"
_ORG_EXPR = "organization_id::text = NULLIF(current_setting('app.current_org_id', true), '')"


def _rls_forward(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute(f"""
ALTER TABLE {_TABLE} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {_TABLE} FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON {_TABLE};
CREATE POLICY rls_tenant_isolation ON {_TABLE}
    USING ({_BYPASS_EXPR} OR organization_id IS NULL OR {_ORG_EXPR})
    WITH CHECK ({_BYPASS_EXPR} OR organization_id IS NULL OR {_ORG_EXPR});
""")


def _rls_reverse(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute(f"""
DROP POLICY IF EXISTS rls_tenant_isolation ON {_TABLE};
ALTER TABLE {_TABLE} NO FORCE ROW LEVEL SECURITY;
ALTER TABLE {_TABLE} DISABLE ROW LEVEL SECURITY;
""")


class Migration(migrations.Migration):

    dependencies = [
        ("organizations", "0096_exam_center_journal_view"),
        ("surveys", "0009_survey_languages"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="SurveyActionItem",
            fields=[
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("said", models.CharField(max_length=300)),
                ("did", models.TextField(max_length=2000)),
                (
                    "status",
                    models.CharField(
                        choices=[("planned", "Planlaşdırılıb"), ("in_progress", "İcra olunur"), ("done", "Tamamlandı")],
                        default="planned",
                        max_length=12,
                    ),
                ),
                ("responsible", models.CharField(blank=True, max_length=200)),
                ("due_on", models.DateField(blank=True, null=True)),
                ("order", models.PositiveIntegerField(default=0)),
                ("is_published", models.BooleanField(default=False)),
                ("published_at", models.DateTimeField(blank=True, null=True)),
                ("notified_at", models.DateTimeField(blank=True, null=True)),
                (
                    "created_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "organization",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="survey_action_items",
                        to="organizations.organization",
                    ),
                ),
                (
                    "survey",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE, related_name="action_items", to="surveys.survey"
                    ),
                ),
            ],
            options={
                "verbose_name": "görülən tədbir",
                "verbose_name_plural": "görülən tədbirlər",
                "ordering": ["survey", "order", "created_at"],
                "indexes": [
                    models.Index(fields=["survey", "is_published", "order"], name="surveys_action_survey_pub"),
                    models.Index(fields=["organization", "is_published"], name="surveys_action_org_pub"),
                ],
            },
        ),
        migrations.RunPython(_rls_forward, _rls_reverse),
    ]
