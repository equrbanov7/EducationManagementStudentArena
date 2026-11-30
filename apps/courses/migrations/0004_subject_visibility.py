"""Kursun fənni + «Kimlər görür» (sahib 2026-12-01).

Backfill: bağlı sillabusu olan kursa həmin sillabusun fənni yazılır; kafedrası (``unit``) boş qalan kursa fənnin
kafedrası (``Subject.chair_unit``) — nəzarət görünüşü (``apps.courses.oversight``) kursu iyerarxiyada buradan tapır.
Geri dönüş sahələri silir (backfill üçün ayrıca geri addım lazım deyil).
"""

import django.db.models.deletion
from django.db import migrations, models


def _bypass(schema_editor):
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")


def backfill(apps, schema_editor):
    _bypass(schema_editor)
    Course = apps.get_model("courses", "Course")
    rows = Course.objects.filter(subject__isnull=True, syllabus__isnull=False).select_related("syllabus__subject")
    for course in rows.iterator():
        subject = course.syllabus.subject
        fields = ["subject"]
        course.subject_id = subject.pk
        if course.unit_id is None and subject.chair_unit_id:
            course.unit_id = subject.chair_unit_id
            fields.append("unit")
        course.save(update_fields=fields)


class Migration(migrations.Migration):

    dependencies = [
        ("courses", "0003_syllabus_link"),
        ("registrar", "0128_external_recognition_simple_reasons"),
    ]

    operations = [
        migrations.AddField(
            model_name="course",
            name="subject",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="+",
                to="registrar.subject",
                verbose_name="Fənn",
            ),
        ),
        migrations.AddField(
            model_name="course",
            name="visibility",
            field=models.CharField(
                choices=[("groups", "Yalnız seçilmiş qruplar"), ("university", "Bütün universitet")],
                default="groups",
                max_length=16,
                verbose_name="Kimlər görür",
            ),
        ),
        migrations.RunPython(backfill, migrations.RunPython.noop),
    ]
