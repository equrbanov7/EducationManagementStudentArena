"""Kursa baxış (gün × kurs × istifadəçi) və «Bəyən» cədvəlləri + RLS (sahib 2026-12-02).

Hər iki cədvəl ``organization_id``-ni birbaşa daşıyır (kursun təşkilatı, kodda kursdan götürülür) — siyasət
``syllabus.0008`` / ``organizations.0003._direct_org_policy`` naxışıdır: ENABLE + FORCE RLS, bypass və ya cari
təşkilat. ``registrar_guard_same_org_fk`` işlədilmir — o UUID valideyn gözləyir, ``courses_course.id`` isə tam ədəddir.
Qeyri-PostgreSQL backend-lərdə RunPython no-op-dur; tam geri qaytarılandır.
"""

import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


_TABLES = ("courses_courseviewday", "courses_courselike")
_BYPASS_EXPR = "current_setting('app.bypass_rls', true) = 'on'"
_ORG_EXPR = "organization_id::text = NULLIF(current_setting('app.current_org_id', true), '')"


def _apply_rls(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    for table in _TABLES:
        schema_editor.execute(
            f"""
ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {table} FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON {table};
CREATE POLICY rls_tenant_isolation ON {table}
    USING ({_BYPASS_EXPR} OR {_ORG_EXPR})
    WITH CHECK ({_BYPASS_EXPR} OR {_ORG_EXPR});
""",
            params=None,
        )


def _revert_rls(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    for table in _TABLES:
        schema_editor.execute(
            f"""
DROP POLICY IF EXISTS rls_tenant_isolation ON {table};
ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY;
ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;
""",
            params=None,
        )


class Migration(migrations.Migration):

    dependencies = [
        ("courses", "0004_subject_visibility"),
        ("organizations", "0094_course_oversee"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="CourseLike",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "course",
                    models.ForeignKey(
                        db_index=False,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="likes",
                        to="courses.course",
                    ),
                ),
                (
                    "organization",
                    models.ForeignKey(
                        db_index=False,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="+",
                        to="organizations.organization",
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE, related_name="+", to=settings.AUTH_USER_MODEL
                    ),
                ),
            ],
            options={
                "verbose_name": "Kurs bəyənməsi",
                "verbose_name_plural": "Kurs bəyənmələri",
                "indexes": [models.Index(fields=["organization", "created_at"], name="courses_like_org_created")],
                "constraints": [models.UniqueConstraint(fields=("course", "user"), name="courses_like_course_user")],
            },
        ),
        migrations.CreateModel(
            name="CourseViewDay",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("day", models.DateField()),
                ("views", models.PositiveIntegerField(default=1)),
                ("first_viewed_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("last_viewed_at", models.DateTimeField(default=django.utils.timezone.now)),
                (
                    "course",
                    models.ForeignKey(
                        db_index=False,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="view_days",
                        to="courses.course",
                    ),
                ),
                (
                    "organization",
                    models.ForeignKey(
                        db_index=False,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="+",
                        to="organizations.organization",
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE, related_name="+", to=settings.AUTH_USER_MODEL
                    ),
                ),
            ],
            options={
                "verbose_name": "Kursa baxış (gün)",
                "verbose_name_plural": "Kursa baxışlar (gün)",
                "indexes": [
                    models.Index(fields=["course", "day"], name="courses_viewday_course_day"),
                    models.Index(fields=["organization", "day"], name="courses_viewday_org_day"),
                ],
                "constraints": [
                    models.UniqueConstraint(fields=("course", "user", "day"), name="courses_viewday_course_user_day")
                ],
            },
        ),
        migrations.RunPython(_apply_rls, _revert_rls),
    ]
