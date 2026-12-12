"""İmtahan balı tarixçəsi (``registrar_examscoreentry``) DB səviyyəsində append-only — təhlükəsizlik auditi 2026-12-12.

INFRA-02 / OVERSIGHT-03: model ``ImmutableCorrectionEvidence``-dən irs alır (Python-da ``save``/``delete`` rədd edir),
amma qardaş düzəliş cədvəllərindən (0043) fərqli olaraq PostgreSQL trigger-i yox idi — app DB rolu ``UPDATE``/``DELETE``
ilə balı, müəllifi, vaxtı yenidən yaza və ya sətri silə bilirdi (məhdud rolla SQL sınağında 35 → 100, sonra DELETE keçdi).

Qayda:

* ``UPDATE`` — yalnız istifadəçi silinəndə ``SET_NULL`` (``entered_by_id`` / ``decided_by_id`` dolu → ``NULL``). Başqa
  sütunun dəyişməsi rədd olunur (``23514``).
* ``DELETE`` / ``TRUNCATE`` — rədd olunur.
* Superuser sessiyası (miqrasiya / təmir rolu, test sandbox-u) trigger-dən keçir: o, trigger-i onsuz da silə bilər,
  qoruyucu məhdud app rolu (``emsarena_app``) üçündür.

Mövcud sətirlərə toxunulmur. Birləşdirmə alətləri (``student_merge``, ``duplicate_rows_resolve``, ``subgroup_parent_retire``)
bu cədvəli «data» sayıb sətri köçürmür — trigger onları dayandırmır.
"""

from django.db import migrations

_TABLE = "public.registrar_examscoreentry"
_FUNCTION = "registrar_guard_exam_score_entry_append_only"

_FUNCTION_SQL = rf"""
CREATE OR REPLACE FUNCTION public.{_FUNCTION}()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
BEGIN
    IF current_setting('is_superuser') = 'on' THEN
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        IF (to_jsonb(NEW) - 'entered_by_id' - 'decided_by_id')
               IS NOT DISTINCT FROM (to_jsonb(OLD) - 'entered_by_id' - 'decided_by_id')
           AND (NEW.entered_by_id IS NOT DISTINCT FROM OLD.entered_by_id OR NEW.entered_by_id IS NULL)
           AND (NEW.decided_by_id IS NOT DISTINCT FROM OLD.decided_by_id OR NEW.decided_by_id IS NULL) THEN
            RETURN NEW;
        END IF;
    END IF;
    RAISE EXCEPTION 'exam score entries are append-only'
        USING ERRCODE = '23514';
END;
$function$;
REVOKE ALL ON FUNCTION public.{_FUNCTION}() FROM PUBLIC;
"""


def _install(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute(_FUNCTION_SQL)
    schema_editor.execute(
        f"CREATE TRIGGER registrar_exam_score_entry_update_guard BEFORE UPDATE ON {_TABLE} "
        f"FOR EACH ROW EXECUTE FUNCTION public.{_FUNCTION}()"
    )
    schema_editor.execute(
        f"CREATE TRIGGER registrar_exam_score_entry_delete_guard BEFORE DELETE ON {_TABLE} "
        f"FOR EACH ROW EXECUTE FUNCTION public.{_FUNCTION}()"
    )
    schema_editor.execute(
        f"CREATE TRIGGER registrar_exam_score_entry_truncate_guard BEFORE TRUNCATE ON {_TABLE} "
        f"FOR EACH STATEMENT EXECUTE FUNCTION public.{_FUNCTION}()"
    )


def _remove(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    for name in ("update", "delete", "truncate"):
        schema_editor.execute(f"DROP TRIGGER IF EXISTS registrar_exam_score_entry_{name}_guard ON {_TABLE}")
    schema_editor.execute(f"DROP FUNCTION IF EXISTS public.{_FUNCTION}()")


class Migration(migrations.Migration):

    dependencies = [
        ("registrar", "0138_exam_chance_document_word"),
    ]

    operations = [migrations.RunPython(_install, _remove)]
