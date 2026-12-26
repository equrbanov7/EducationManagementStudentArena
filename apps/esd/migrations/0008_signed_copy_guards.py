"""``esd_signedcopy`` — RLS və yalnız əlavə olunan cədvəlin qoruyucuları (0002-nin naxışı).

* UPDATE / DELETE / TRUNCATE bağlıdır;
* INSERT yalnız dondurulmuş versiyaya, növbəti nömrə ilə və möhürdən əvvəl; imza addımı həmin versiyanın addımıdır;
* versiya və addım eyni təşkilatda olmalıdır.

SQL-də faiz işarəsi QƏSDƏN yoxdur. Postgres olmayan backend-də no-op.
"""

from django.db import migrations

_TABLE = "public.esd_signedcopy"
_BYPASS = "current_setting('app.bypass_rls', true) = 'on'"
_ORG = "organization_id::text = NULLIF(current_setting('app.current_org_id', true), '')"

_FUNCTIONS = r"""
CREATE OR REPLACE FUNCTION public.esd_signed_copy_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $function$
DECLARE
    last_sequence integer;
    sealed boolean;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION USING MESSAGE = 'esd_signedcopy is append-only: ' || TG_OP, ERRCODE = '23514';
    END IF;
    PERFORM 1 FROM public.esd_documentversion WHERE id = NEW.version_id AND frozen_at IS NOT NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING MESSAGE = 'esd_signedcopy: version is not frozen', ERRCODE = '23514';
    END IF;
    IF NEW.step_id IS NOT NULL THEN
        PERFORM 1 FROM public.esd_routestep
            WHERE id = NEW.step_id AND version_id = NEW.version_id AND action = 'sign';
        IF NOT FOUND THEN
            RAISE EXCEPTION USING MESSAGE = 'esd_signedcopy: step belongs to another version', ERRCODE = '23514';
        END IF;
    END IF;
    SELECT COALESCE(max(sequence), 0), COALESCE(bool_or(kind = 'seal'), false) INTO last_sequence, sealed
        FROM public.esd_signedcopy WHERE version_id = NEW.version_id;
    IF sealed OR NEW.sequence <> last_sequence + 1 THEN
        RAISE EXCEPTION USING MESSAGE = 'esd_signedcopy: wrong order', ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.esd_signed_copy_truncate_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $function$
BEGIN
    -- Test bazasının təmizlənməsi (superuser) istisnadır; tətbiq rolu superuser deyil.
    IF COALESCE((SELECT usesuper FROM pg_user WHERE usename = session_user), false) THEN
        RETURN NULL;
    END IF;
    RAISE EXCEPTION USING MESSAGE = 'esd_signedcopy is append-only: TRUNCATE', ERRCODE = '23514';
END;
$function$;
"""
#: trigger → əməl və funksiya (``esd_same_org_fk`` 0002-dəndir)
_TRIGGERS = {
    "esd_signed_copy_guard": (
        "BEFORE INSERT OR UPDATE OR DELETE",
        "FOR EACH ROW EXECUTE FUNCTION public.esd_signed_copy_guard()",
    ),
    "esd_signed_copy_truncate_guard": (
        "BEFORE TRUNCATE",
        "FOR EACH STATEMENT EXECUTE FUNCTION public.esd_signed_copy_truncate_guard()",
    ),
    "esd_same_org_version": (
        "BEFORE INSERT",
        "FOR EACH ROW EXECUTE FUNCTION public.esd_same_org_fk('version_id', 'esd_documentversion')",
    ),
    "esd_same_org_step": (
        "BEFORE INSERT",
        "FOR EACH ROW EXECUTE FUNCTION public.esd_same_org_fk('step_id', 'esd_routestep')",
    ),
}
_FUNCTION_NAMES = ("esd_signed_copy_guard", "esd_signed_copy_truncate_guard")


def _apply(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    run = schema_editor.execute
    run(f"ALTER TABLE {_TABLE} ENABLE ROW LEVEL SECURITY")
    run(f"ALTER TABLE {_TABLE} FORCE ROW LEVEL SECURITY")
    run(f"DROP POLICY IF EXISTS rls_tenant_isolation ON {_TABLE}")
    run(
        f"CREATE POLICY rls_tenant_isolation ON {_TABLE} "
        f"USING ({_BYPASS} OR {_ORG}) WITH CHECK ({_BYPASS} OR {_ORG})"
    )
    run(_FUNCTIONS, params=None)
    for name in _FUNCTION_NAMES:
        run(f"REVOKE ALL ON FUNCTION public.{name}() FROM PUBLIC")
    for name, (when, action) in _TRIGGERS.items():
        run(f"DROP TRIGGER IF EXISTS {name} ON {_TABLE}")
        run(f"CREATE TRIGGER {name} {when} ON {_TABLE} {action}")


def _revert(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    run = schema_editor.execute
    for name in _TRIGGERS:
        run(f"DROP TRIGGER IF EXISTS {name} ON {_TABLE}")
    for name in _FUNCTION_NAMES:
        run(f"DROP FUNCTION IF EXISTS public.{name}()")
    run(f"DROP POLICY IF EXISTS rls_tenant_isolation ON {_TABLE}")
    run(f"ALTER TABLE {_TABLE} NO FORCE ROW LEVEL SECURITY")
    run(f"ALTER TABLE {_TABLE} DISABLE ROW LEVEL SECURITY")


class Migration(migrations.Migration):

    dependencies = [("esd", "0007_signed_copies")]

    operations = [migrations.RunPython(_apply, _revert)]
