"""Göndərilən andakı rekvizitlər versiyada saxlanılır — müəllifdən başqası sonrakı düzəlişi görmür.

``esd_version_guard`` bu sütuna yalnız dondurma anında (``frozen_at`` NULL → dolu) icazə verir. Geri qaytarma 0002-dəki
funksiyanı bərpa edir.
"""

from django.db import migrations, models

_GUARD = r"""
CREATE OR REPLACE FUNCTION public.esd_version_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $function$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.frozen_at IS NULL
       AND (to_jsonb(NEW) - {columns}) = (to_jsonb(OLD) - {columns}) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION USING MESSAGE = 'esd_documentversion is immutable: ' || TG_OP, ERRCODE = '23514';
END;
$function$;
"""


def _write(schema_editor, columns):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(_GUARD.replace("{columns}", columns), params=None)


def _apply(apps, schema_editor):
    _write(schema_editor, "'frozen_at' - 'submitted_fields'")


def _revert(apps, schema_editor):
    _write(schema_editor, "'frozen_at'")


class Migration(migrations.Migration):

    dependencies = [("esd", "0004_step_reassigned_event")]

    operations = [
        migrations.AddField(
            model_name="documentversion",
            name="submitted_fields",
            field=models.JSONField(blank=True, default=dict, editable=False),
        ),
        migrations.RunPython(_apply, _revert),
    ]
