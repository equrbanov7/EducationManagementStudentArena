"""Sənəd sətrinin və nömrə sayğacının DB qoruyucuları (0002-nin davamı).

* ``esd_document``: təşkilat, müəllif, növ və istiqamət heç vaxt dəyişmir; reyestr nömrəsi, tarixi və qeydiyyatçı bir
  dəfə yazılır; rekvizitlər yalnız qaralama / qaytarılmış və nömrəsiz sənəddə dəyişir; göndərilmiş sənəd yenidən
  qaralama olmur; tarixçənin sayı azalmır.
* ``esd_numbercounter``: son nömrə azalmır, açarı dəyişmir, işlənmiş sayğac silinmir.

``author`` və ``registered_by`` ``PROTECT``-dir — hesab silinməsi bu sütunları NULL etmir, ona görə istisna lazım deyil.
Bölmə silinəndə NULL olan ``author_unit`` qoruyucuya daxil deyil. SQL-də faiz işarəsi QƏSDƏN yoxdur.
"""

from django.db import migrations

_FUNCTIONS = r"""
CREATE OR REPLACE FUNCTION public.esd_document_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $function$
DECLARE
    broken text;
BEGIN
    IF ROW(NEW.organization_id, NEW.author_id, NEW.author_name, NEW.kind_id, NEW.direction)
       IS DISTINCT FROM ROW(OLD.organization_id, OLD.author_id, OLD.author_name, OLD.kind_id, OLD.direction) THEN
        broken := 'origin';
    ELSIF OLD.registration_number IS NOT NULL
       AND ROW(NEW.registration_number, NEW.registered_at, NEW.registered_by_id)
           IS DISTINCT FROM ROW(OLD.registration_number, OLD.registered_at, OLD.registered_by_id) THEN
        broken := 'registration';
    ELSIF (OLD.status NOT IN ('draft', 'returned') OR OLD.registration_number IS NOT NULL)
       AND ROW(NEW.subject, NEW.summary, NEW.confidentiality, NEW.correspondent, NEW.external_number,
               NEW.external_date, NEW.due_date)
           IS DISTINCT FROM ROW(OLD.subject, OLD.summary, OLD.confidentiality, OLD.correspondent,
                                OLD.external_number, OLD.external_date, OLD.due_date) THEN
        broken := 'content';
    ELSIF NEW.status = 'draft' AND OLD.status <> 'draft' THEN
        broken := 'status';
    ELSIF NEW.event_count < OLD.event_count THEN
        broken := 'history';
    END IF;
    IF broken IS NOT NULL THEN
        RAISE EXCEPTION USING MESSAGE = 'esd_document is frozen: ' || broken, ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.esd_counter_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $function$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.last_number = 0 THEN
            RETURN OLD;
        END IF;
    ELSIF NEW.last_number >= OLD.last_number
       AND ROW(NEW.organization_id, NEW.prefix, NEW.year)
           IS NOT DISTINCT FROM ROW(OLD.organization_id, OLD.prefix, OLD.year) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION USING MESSAGE = 'esd_numbercounter only grows: ' || TG_OP, ERRCODE = '23514';
END;
$function$;
"""
_GUARDS = (
    ("esd_document_guard", "esd_document", "UPDATE"),
    ("esd_counter_guard", "esd_numbercounter", "UPDATE OR DELETE"),
)


def _apply(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute(_FUNCTIONS, params=None)
    for name, table, operations in _GUARDS:
        schema_editor.execute(f"REVOKE ALL ON FUNCTION public.{name}() FROM PUBLIC")
        schema_editor.execute(f"DROP TRIGGER IF EXISTS {name} ON public.{table}")
        schema_editor.execute(
            f"CREATE TRIGGER {name} BEFORE {operations} ON public.{table} "
            f"FOR EACH ROW EXECUTE FUNCTION public.{name}()"
        )


def _revert(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    for name, table, _operations in _GUARDS:
        schema_editor.execute(f"DROP TRIGGER IF EXISTS {name} ON public.{table}")
        schema_editor.execute(f"DROP FUNCTION IF EXISTS public.{name}()")


class Migration(migrations.Migration):

    dependencies = [("esd", "0005_submitted_fields")]

    operations = [migrations.RunPython(_apply, _revert)]
