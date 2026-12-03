"""Sertifikatlı kurs (sahib 2026-12-03): kurs sahələri + ``CourseCertificate`` cədvəli + RLS.

RLS naxışı ``0005`` ilə eynidir (birbaşa ``organization_id``). Qeyri-PostgreSQL backend-də RunPython no-op.
"""

import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

_TABLE = "courses_coursecertificate"
_BYPASS_EXPR = "current_setting('app.bypass_rls', true) = 'on'"
_ORG_EXPR = "organization_id::text = NULLIF(current_setting('app.current_org_id', true), '')"


def _apply_rls(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute(
        f"""
ALTER TABLE {_TABLE} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {_TABLE} FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON {_TABLE};
CREATE POLICY rls_tenant_isolation ON {_TABLE}
    USING ({_BYPASS_EXPR} OR {_ORG_EXPR})
    WITH CHECK ({_BYPASS_EXPR} OR {_ORG_EXPR});
""",
        params=None,
    )


def _revert_rls(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute(
        f"""
DROP POLICY IF EXISTS rls_tenant_isolation ON {_TABLE};
ALTER TABLE {_TABLE} NO FORCE ROW LEVEL SECURITY;
ALTER TABLE {_TABLE} DISABLE ROW LEVEL SECURITY;
""",
        params=None,
    )


class Migration(migrations.Migration):

    dependencies = [
        ("courses", "0005_engagement_views_likes"),
        ("exams", "0080_questionblock_points"),
        ("organizations", "0094_course_oversee"),
        ("registrar", "0130_offering_credits_override"),
        ("syllabus", "0009_share_source_carry"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="CourseCertificate",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("exam_attempt_id", models.BigIntegerField(blank=True, null=True)),
                ("score_percent", models.DecimalField(decimal_places=2, max_digits=5)),
                ("holder_name", models.CharField(max_length=200)),
                ("course_title", models.CharField(max_length=255)),
                ("certificate_title", models.CharField(max_length=160)),
                ("track", models.CharField(blank=True, default="", max_length=16)),
                ("teacher_name", models.CharField(blank=True, default="", max_length=200)),
                ("seal_code", models.CharField(max_length=40, unique=True)),
                ("pdf_file", models.FileField(blank=True, default="", upload_to="course_certificates/%Y/%m/")),
                ("issued_at", models.DateTimeField()),
            ],
            options={
                "verbose_name": "Kurs sertifikatı",
                "verbose_name_plural": "Kurs sertifikatları",
                "ordering": ["-issued_at"],
            },
        ),
        migrations.AddField(
            model_name="course",
            name="certificate_enabled",
            field=models.BooleanField(default=False, verbose_name="Sertifikatlı kurs"),
        ),
        migrations.AddField(
            model_name="course",
            name="certificate_exam",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="+",
                to="exams.exam",
                verbose_name="Sertifikat imtahanı",
            ),
        ),
        migrations.AddField(
            model_name="course",
            name="certificate_pass_percent",
            field=models.PositiveSmallIntegerField(default=80, verbose_name="Sertifikat üçün minimum nəticə (%)"),
        ),
        migrations.AddField(
            model_name="course",
            name="certificate_title",
            field=models.CharField(
                blank=True,
                default="",
                help_text="Sertifikatda böyük yazılan ixtisas adı (boşdursa istiqamətin adı).",
                max_length=120,
                verbose_name="Sertifikatın adı",
            ),
        ),
        migrations.AddField(
            model_name="course",
            name="certificate_track",
            field=models.CharField(
                blank=True,
                choices=[
                    ("frontend", "Frontend Developer"),
                    ("backend", "Backend Developer"),
                    ("fullstack", "Full-Stack Developer"),
                    ("mobile", "Mobile Developer"),
                    ("data", "Data Analyst / Data Science"),
                    ("ai", "AI / Machine Learning"),
                    ("devops", "DevOps / Cloud"),
                    ("security", "Cyber Security"),
                    ("uiux", "UI/UX Design"),
                    ("qa", "QA / Software Testing"),
                    ("other", "Digər"),
                ],
                default="",
                max_length=16,
                verbose_name="Sertifikat istiqaməti",
            ),
        ),
        migrations.AddConstraint(
            model_name="course",
            constraint=models.CheckConstraint(
                condition=models.Q(("certificate_pass_percent__gte", 70), ("certificate_pass_percent__lte", 100)),
                name="courses_course_cert_pass_range",
            ),
        ),
        migrations.AddField(
            model_name="coursecertificate",
            name="course",
            field=models.ForeignKey(
                blank=True,
                db_index=False,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="certificates",
                to="courses.course",
            ),
        ),
        migrations.AddField(
            model_name="coursecertificate",
            name="organization",
            field=models.ForeignKey(
                db_index=False,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to="organizations.organization",
            ),
        ),
        migrations.AddField(
            model_name="coursecertificate",
            name="user",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="course_certificates",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddIndex(
            model_name="coursecertificate",
            index=models.Index(fields=["organization", "-issued_at"], name="courses_cert_org_issued"),
        ),
        migrations.AddConstraint(
            model_name="coursecertificate",
            constraint=models.UniqueConstraint(fields=("course", "user"), name="courses_cert_course_user"),
        ),
        migrations.RunPython(_apply_rls, _revert_rls),
    ]
