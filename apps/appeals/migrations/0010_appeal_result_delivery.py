"""Apellyasiya nəticəsinin gecikdirilmiş çatdırılması (sahib 2026-12-19, «Saxlasın»).

Qərar jurnala və tələbəyə YALNIZ 5 dəqiqəlik redaktə pəncərəsi bağlanandan sonra çatır
(``services/delivery.py``). İki nullable sütun (PG-də cədvəl yenidən yazılmır) + backfill:
köhnə kod hər qərarı DƏRHAL çatdırırdı, ona görə mövcud qərarlar «çatdırılmış», final
müraciətlər «bildirilmiş» sayılır — sweep köhnə müraciətlərə ikinci bildiriş göndərməsin.
"""

from django.db import migrations, models

_FINAL = ("accepted", "rejected", "partially_accepted")


def _backfill(apps, schema_editor):
    connection = schema_editor.connection
    if connection.vendor == "postgresql":
        # appeals_appeal / appeals_appealitem FORCE RLS altındadır (organizations.0007_rls_question_bank_appeals).
        schema_editor.execute("SET LOCAL app.bypass_rls = 'on'")
    schema_editor.execute("""
UPDATE appeals_appeal
   SET result_delivered_at = (
       SELECT MAX(item.resolved_at) FROM appeals_appealitem item
        WHERE item.appeal_id = appeals_appeal.id AND item.resolved_at IS NOT NULL
   )
 WHERE result_delivered_at IS NULL
   AND EXISTS (
       SELECT 1 FROM appeals_appealitem item
        WHERE item.appeal_id = appeals_appeal.id AND item.resolved_at IS NOT NULL
   )
""")
    schema_editor.execute(
        "UPDATE appeals_appeal SET result_notified_at = COALESCE(reviewed_at, updated_at) "
        "WHERE result_notified_at IS NULL AND status IN (%s, %s, %s)",
        list(_FINAL),
    )


class Migration(migrations.Migration):

    dependencies = [("appeals", "0009_rls_decision_record")]

    operations = [
        migrations.AddField(
            model_name="appeal",
            name="result_delivered_at",
            field=models.DateTimeField(blank=True, null=True, verbose_name="result_delivered_at"),
        ),
        migrations.AddField(
            model_name="appeal",
            name="result_notified_at",
            field=models.DateTimeField(blank=True, null=True, verbose_name="result_notified_at"),
        ),
        migrations.RunPython(_backfill, migrations.RunPython.noop),
    ]
