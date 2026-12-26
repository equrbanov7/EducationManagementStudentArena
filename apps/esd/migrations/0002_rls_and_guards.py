"""ESD — RLS + dəyişməzlik qoruyucuları (naxış: ``hr_contracts/0002``, ``verification/0001``).

* Bütün cədvəllər ``organization_id`` daşıyır → ``rls_tenant_isolation`` (ENABLE + FORCE).
* ``esd_documentevent`` APPEND-ONLY: UPDATE yalnız hesab silinəndə ``actor_id`` → NULL; DELETE / TRUNCATE bağlıdır.
* ``esd_documentversion``: yeganə icazəli UPDATE birdəfəlik dondurmadır (``frozen_at`` NULL → dolu); DELETE yoxdur.
* ``esd_documentattachment``: UPDATE yoxdur; INSERT / DELETE yalnız dondurulmamış versiyada.
* ``esd_routestep``: qərar verilmiş addım dəyişmir; DELETE yalnız dondurulmamış versiyada və gözləyən addım üçün.
* Cədvəllərarası FK-lar eyni təşkilatda olmalıdır.

SQL-də faiz işarəsi QƏSDƏN yoxdur. Postgres olmayan backend-də no-op.
"""

from django.db import migrations

_TABLES = (
    "esd_documentkind",
    "esd_numbercounter",
    "esd_document",
    "esd_documentversion",
    "esd_documentattachment",
    "esd_routestep",
    "esd_documentevent",
)
_SAME_ORG_LINKS = (
    ("esd_document", "kind_id", "esd_documentkind"),
    ("esd_document", "current_version_id", "esd_documentversion"),
    ("esd_document", "author_unit_id", "organizations_orgunit"),
    ("esd_documentversion", "document_id", "esd_document"),
    ("esd_documentattachment", "version_id", "esd_documentversion"),
    ("esd_routestep", "document_id", "esd_document"),
    ("esd_routestep", "version_id", "esd_documentversion"),
    ("esd_documentevent", "document_id", "esd_document"),
)
#: trigger → (cədvəl, əməllər, səviyyə, funksiya)
_GUARDS = (
    ("esd_event_guard", "esd_documentevent", "UPDATE OR DELETE", "ROW", "esd_event_guard"),
    ("esd_event_truncate_guard", "esd_documentevent", "TRUNCATE", "STATEMENT", "esd_event_truncate_guard"),
    ("esd_version_guard", "esd_documentversion", "UPDATE OR DELETE", "ROW", "esd_version_guard"),
    ("esd_attachment_guard", "esd_documentattachment", "INSERT OR UPDATE OR DELETE", "ROW", "esd_attachment_guard"),
    ("esd_step_guard", "esd_routestep", "UPDATE OR DELETE", "ROW", "esd_step_guard"),
)
_FUNCTION_NAMES = (
    "esd_same_org_fk",
    "esd_event_guard",
    "esd_event_truncate_guard",
    "esd_version_guard",
    "esd_attachment_guard",
    "esd_step_guard",
)

_BYPASS = "current_setting('app.bypass_rls', true) = 'on'"
_ORG = "organization_id::text = NULLIF(current_setting('app.current_org_id', true), '')"

_FUNCTIONS = r"""
CREATE OR REPLACE FUNCTION public.esd_same_org_fk() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $function$
DECLARE
    relation_id uuid;
    parent_organization uuid;
BEGIN
    relation_id := NULLIF(to_jsonb(NEW) ->> TG_ARGV[0], '')::uuid;
    IF relation_id IS NULL THEN
        RETURN NEW;
    END IF;
    EXECUTE 'SELECT organization_id FROM public.' || quote_ident(TG_ARGV[1]) || ' WHERE id = $1'
        INTO parent_organization USING relation_id;
    IF parent_organization IS DISTINCT FROM NEW.organization_id THEN
        RAISE EXCEPTION USING
            MESSAGE = 'esd parent must belong to the same organization: ' || TG_ARGV[0], ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.esd_event_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $function$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.actor_id IS NULL AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION USING MESSAGE = 'esd_documentevent is append-only: ' || TG_OP, ERRCODE = '23514';
END;
$function$;

CREATE OR REPLACE FUNCTION public.esd_event_truncate_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $function$
BEGIN
    -- Test bazasının təmizlənməsi (superuser) istisnadır; tətbiq rolu superuser deyil.
    IF COALESCE((SELECT usesuper FROM pg_user WHERE usename = session_user), false) THEN
        RETURN NULL;
    END IF;
    RAISE EXCEPTION USING MESSAGE = 'esd_documentevent is append-only: TRUNCATE', ERRCODE = '23514';
END;
$function$;

CREATE OR REPLACE FUNCTION public.esd_version_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $function$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.frozen_at IS NULL
       AND (to_jsonb(NEW) - 'frozen_at') = (to_jsonb(OLD) - 'frozen_at') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION USING MESSAGE = 'esd_documentversion is immutable: ' || TG_OP, ERRCODE = '23514';
END;
$function$;

CREATE OR REPLACE FUNCTION public.esd_attachment_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $function$
DECLARE
    target uuid;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION USING MESSAGE = 'esd_documentattachment is immutable', ERRCODE = '23514';
    END IF;
    IF TG_OP = 'DELETE' THEN target := OLD.version_id; ELSE target := NEW.version_id; END IF;
    PERFORM 1 FROM public.esd_documentversion WHERE id = target AND frozen_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING MESSAGE = 'esd_documentattachment: version is frozen', ERRCODE = '23514';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.esd_step_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $function$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.status IN ('pending', 'active') THEN
            RETURN NEW;
        END IF;
    ELSIF OLD.status = 'pending' THEN
        PERFORM 1 FROM public.esd_documentversion WHERE id = OLD.version_id AND frozen_at IS NULL;
        IF FOUND THEN
            RETURN OLD;
        END IF;
    END IF;
    RAISE EXCEPTION USING MESSAGE = 'esd_routestep: decided step is immutable: ' || TG_OP, ERRCODE = '23514';
END;
$function$;
"""


def _apply(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    run = schema_editor.execute
    for table in _TABLES:
        run(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")
        run(f"ALTER TABLE public.{table} FORCE ROW LEVEL SECURITY")
        run(f"DROP POLICY IF EXISTS rls_tenant_isolation ON public.{table}")
        run(
            f"CREATE POLICY rls_tenant_isolation ON public.{table} "
            f"USING ({_BYPASS} OR {_ORG}) WITH CHECK ({_BYPASS} OR {_ORG})"
        )
    run(_FUNCTIONS, params=None)
    for name in _FUNCTION_NAMES:
        run(f"REVOKE ALL ON FUNCTION public.{name}() FROM PUBLIC")
    for table, field, parent in _SAME_ORG_LINKS:
        trigger = f"esd_same_org_{field.removesuffix('_id')}"
        run(f"DROP TRIGGER IF EXISTS {trigger} ON public.{table}")
        run(
            f"CREATE TRIGGER {trigger} BEFORE INSERT OR UPDATE OF {field}, organization_id ON public.{table} "
            f"FOR EACH ROW EXECUTE FUNCTION public.esd_same_org_fk('{field}', '{parent}')"
        )
    for trigger, table, operations, level, function in _GUARDS:
        run(f"DROP TRIGGER IF EXISTS {trigger} ON public.{table}")
        run(
            f"CREATE TRIGGER {trigger} BEFORE {operations} ON public.{table} "
            f"FOR EACH {level} EXECUTE FUNCTION public.{function}()"
        )


def _revert(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    run = schema_editor.execute
    for trigger, table, _operations, _level, _function in _GUARDS:
        run(f"DROP TRIGGER IF EXISTS {trigger} ON public.{table}")
    for table, field, _parent in _SAME_ORG_LINKS:
        run(f"DROP TRIGGER IF EXISTS esd_same_org_{field.removesuffix('_id')} ON public.{table}")
    for name in _FUNCTION_NAMES:
        run(f"DROP FUNCTION IF EXISTS public.{name}()")
    for table in _TABLES:
        run(f"DROP POLICY IF EXISTS rls_tenant_isolation ON public.{table}")
        run(f"ALTER TABLE public.{table} NO FORCE ROW LEVEL SECURITY")
        run(f"ALTER TABLE public.{table} DISABLE ROW LEVEL SECURITY")


class Migration(migrations.Migration):

    dependencies = [("esd", "0001_initial")]

    operations = [migrations.RunPython(_apply, _revert)]
