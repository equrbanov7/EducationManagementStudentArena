"""Xana kilidi trigger-i: müəllimin BALI dərs sonuna kimi dəyişir (sahib 2026-12-07).

Sahib: «Müəllim yazdığı q/b 15 dəq sonra düzəldə bilməz — bu öz yerində qalır. Amma müəllim bal yazarsa bunu dərs
sonuna kimi i/e ya da q/b edə bilər; dərs sonundan sonra onu da dəyişə bilməz.» Servis qatı
(:mod:`apps.registrar.journal_cell_locks`) ilə eyni hesab. 0125-dən YALNIZ bir budaq fərqlidir:

* köhnə dəyəri müəllimin yazdığı BAL olan ``registrar_lessonmark`` sətri (``OLD.score`` dolu, ``entered_by_id`` dolu)
  ``now() <= GREATEST(dərs sonu, OLD.created_at + q/b pəncərəsi)`` olduqca dəyişir, sonra bloklanır. Dərs sonu —
  ``registrar_lesson.date + end_time`` (``settings.TIME_ZONE``, Bakı); ``end_time`` boşdursa növbəti gün 00:00.
  Köçürülmüş bal (``entered_by_id`` boş) əvvəlki kimi q/b pəncərəsinə düşür (həmişə donub).

Qalan hər şey 0125 ilə EYNİDİR: ``app.journal_unlock='on'`` bütün kilidləri keçir; balsız i/e öz müddəti
(``journal.presence_*``); q/b ``OLD.created_at``-dan dəqiqə açarı (defolt 15). ``OLD.created_at`` indi xananın HAZIRKI
dəyərinin yazılış anıdır (servis dəyər dəyişəndə sıfırlayır). ``registrar_componentscore`` dəyişmir — ``OLD.score`` /
``OLD.lesson_id`` yalnız ``TG_TABLE_NAME`` yoxlamasının İÇİNDƏ oxunur. Geri qaytarma 0125-in gövdəsini bərpa edir.

⚠️ SQL-də çılpaq faiz işarəsi olmamalıdır (Django mogrify).
"""

import importlib

from django.conf import settings
from django.db import migrations

_FUNCTION_SQL = """
CREATE OR REPLACE FUNCTION registrar_journal_mark_guard() RETURNS trigger AS $$
DECLARE
    window_minutes integer := 15;
    presence_minutes integer := 1440;
    lesson_day date;
    lesson_end_time time;
    lesson_end timestamptz;
    raw jsonb;
BEGIN
    IF current_setting('app.journal_unlock', true) = 'on' THEN
        RETURN NEW;
    END IF;
    IF TG_TABLE_NAME = 'registrar_lessonmark' THEN
        IF OLD.status = 'present' AND OLD.score IS NULL THEN
            SELECT value INTO raw FROM accounts_runtimesetting WHERE key = 'journal.presence_lock_enabled';
            IF raw IS NOT NULL AND lower(raw #>> '{}') IN ('false', '0', 'off', 'no') THEN
                RETURN NEW;
            END IF;
            SELECT value INTO raw FROM accounts_runtimesetting WHERE key = 'journal.presence_edit_minutes';
            IF raw IS NOT NULL AND jsonb_typeof(raw) = 'number' THEN
                presence_minutes := LEAST(GREATEST((raw #>> '{}')::numeric::integer, 1), 43200);
            END IF;
            IF OLD.created_at < (now() - make_interval(mins => presence_minutes)) THEN
                RAISE EXCEPTION USING
                    MESSAGE = 'journal presence mark is frozen (' || presence_minutes::text || ' min window elapsed)',
                    ERRCODE = 'raise_exception';
            END IF;
            RETURN NEW;
        END IF;
    END IF;
    SELECT value INTO raw FROM accounts_runtimesetting WHERE key = 'journal.mark_edit_minutes';
    IF raw IS NOT NULL AND jsonb_typeof(raw) = 'number' THEN
        window_minutes := LEAST(GREATEST((raw #>> '{}')::numeric::integer, 1), 4320);
    ELSE
        SELECT value INTO raw FROM accounts_runtimesetting WHERE key = 'journal.mark_edit_hours';
        IF raw IS NOT NULL AND jsonb_typeof(raw) = 'number' THEN
            window_minutes := LEAST(GREATEST((raw #>> '{}')::numeric::integer, 1), 72) * 60;
        END IF;
    END IF;
    IF TG_TABLE_NAME = 'registrar_lessonmark' THEN
        IF OLD.score IS NOT NULL AND OLD.entered_by_id IS NOT NULL THEN
            SELECT l.date, l.end_time INTO lesson_day, lesson_end_time FROM registrar_lesson l WHERE l.id = OLD.lesson_id;
            IF lesson_end_time IS NULL THEN
                lesson_end := ((lesson_day + 1)::timestamp) AT TIME ZONE '__TZ__';
            ELSE
                lesson_end := (lesson_day + lesson_end_time) AT TIME ZONE '__TZ__';
            END IF;
            IF now() <= GREATEST(lesson_end, OLD.created_at + make_interval(mins => window_minutes)) THEN
                RETURN NEW;
            END IF;
            RAISE EXCEPTION USING
                MESSAGE = 'journal score mark is frozen (lesson ended)',
                ERRCODE = 'raise_exception';
        END IF;
    END IF;
    IF OLD.created_at < (now() - make_interval(mins => window_minutes)) THEN
        RAISE EXCEPTION USING
            MESSAGE = 'journal mark is frozen (' || window_minutes::text || ' min window elapsed)',
            ERRCODE = 'raise_exception';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
"""


def _function_sql() -> str:
    tz = str(settings.TIME_ZONE or "UTC")
    if not tz.replace("/", "").replace("_", "").replace("-", "").replace("+", "").isalnum():
        raise ValueError("unexpected TIME_ZONE for journal mark guard: %r" % tz)
    return _FUNCTION_SQL.replace("__TZ__", tz)


def _apply(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(_function_sql())


def _revert(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        previous = importlib.import_module("apps.registrar.migrations.0125_journal_mark_guard_presence_window")
        schema_editor.execute(previous._FUNCTION_SQL)


class Migration(migrations.Migration):

    dependencies = [
        ("registrar", "0132_lesson_auto_passive"),
    ]

    operations = [
        migrations.RunPython(_apply, _revert),
    ]
