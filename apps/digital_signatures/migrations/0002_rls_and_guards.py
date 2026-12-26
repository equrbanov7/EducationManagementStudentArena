"""RLS + dəyişməzlik qoruyucuları (``verification/0001`` naxışı).

* **RLS / FORCE RLS** — üç cədvəldə birbaşa ``organization_id`` izolyasiyası;
* ``digital_signatures_guard`` (mərkəz və sertifikat): DELETE qadağandır; UPDATE yalnız vəziyyət / ləğv / şifrli
  açar sütunlarını dəyişə bilər; ləğv edilmiş sətir bir daha dəyişmir (hesab silinəndə istifadəçi FK-larının
  NULL olması istisna); silinmiş açar geri yazıla bilməz; ``parent`` / ``issuer`` eyni təşkilatdan olmalıdır;
* ``digital_signatures_crl_guard``: ləğv siyahısı yalnız əlavə olunur.

Qeyri-PostgreSQL backend-lərdə no-op; tam geri qaytarılandır.
"""

from django.db import migrations

_CA = "digital_signatures_certificateauthority"
_CERT = "digital_signatures_signingcertificate"
_CRL = "digital_signatures_revocationlist"
_TABLES = (_CA, _CERT, _CRL)
_TRIGGERS = (
    (_CA, "digital_signatures_guard"),
    (_CERT, "digital_signatures_guard"),
    (_CRL, "digital_signatures_crl_guard"),
)
_BYPASS_EXPR = "current_setting('app.bypass_rls', true) = 'on'"
_ORG_EXPR = "organization_id::text = NULLIF(current_setting('app.current_org_id', true), '')"

_GUARD_SQL = r"""
CREATE OR REPLACE FUNCTION public.digital_signatures_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
    user_fks text[] := ARRAY['owner_id', 'revoked_by_id', 'created_by_id'];
    mutable text[] := ARRAY['status', 'revoked_at', 'revoke_reason', 'key_blob', 'key_wrap', 'key_params'];
    o jsonb;
    n jsonb;
    authority_id text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION '%: DELETE is not allowed', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    n := to_jsonb(NEW);
    IF TG_OP = 'INSERT' THEN
        authority_id := coalesce(n ->> 'issuer_id', n ->> 'parent_id');
        IF authority_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.digital_signatures_certificateauthority a
            WHERE a.id = authority_id::uuid AND a.organization_id = NEW.organization_id
        ) THEN
            RAISE EXCEPTION '%: authority belongs to another organization', TG_TABLE_NAME USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;
    o := to_jsonb(OLD);
    IF (n - user_fks - mutable) IS DISTINCT FROM (o - user_fks - mutable) THEN
        RAISE EXCEPTION '%: certificate columns are immutable', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF (n ->> 'owner_id' IS NOT NULL AND n ->> 'owner_id' IS DISTINCT FROM o ->> 'owner_id')
       OR (n ->> 'created_by_id' IS NOT NULL AND n ->> 'created_by_id' IS DISTINCT FROM o ->> 'created_by_id') THEN
        RAISE EXCEPTION '%: user links may only be cleared', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'revoked' AND (
        (n - user_fks) IS DISTINCT FROM (o - user_fks)
        OR (n ->> 'revoked_by_id' IS NOT NULL AND n ->> 'revoked_by_id' IS DISTINCT FROM o ->> 'revoked_by_id')
    ) THEN
        RAISE EXCEPTION '%: a revoked row is final', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'revoked' AND length(btrim(NEW.revoke_reason)) < 10 THEN
        RAISE EXCEPTION '%: revocation needs a reason', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF NEW.key_wrap <> OLD.key_wrap AND NEW.key_wrap <> 'none' THEN
        RAISE EXCEPTION '%: a removed key cannot be replaced', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$function$;
"""

_CRL_GUARD_SQL = r"""
CREATE OR REPLACE FUNCTION public.digital_signatures_crl_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'digital_signatures_revocationlist is append-only' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.digital_signatures_certificateauthority a
        WHERE a.id = NEW.authority_id AND a.organization_id = NEW.organization_id
    ) THEN
        RAISE EXCEPTION 'digital_signatures_revocationlist: authority belongs to another organization'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$function$;
"""


def _apply(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    # ⚠️ `params=None`: plpgsql gövdəsindəki `%` psycopg interpolyasiyasına düşməsin.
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
    schema_editor.execute(_GUARD_SQL, params=None)
    schema_editor.execute(_CRL_GUARD_SQL, params=None)
    for table, function in _TRIGGERS:
        schema_editor.execute(f"DROP TRIGGER IF EXISTS {function} ON public.{table}", params=None)
        schema_editor.execute(
            f"CREATE TRIGGER {function} BEFORE INSERT OR UPDATE OR DELETE ON public.{table} "
            f"FOR EACH ROW EXECUTE FUNCTION public.{function}()",
            params=None,
        )


def _revert(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    for table, function in _TRIGGERS:
        schema_editor.execute(f"DROP TRIGGER IF EXISTS {function} ON public.{table}", params=None)
    schema_editor.execute("DROP FUNCTION IF EXISTS public.digital_signatures_guard()", params=None)
    schema_editor.execute("DROP FUNCTION IF EXISTS public.digital_signatures_crl_guard()", params=None)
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

    dependencies = [("digital_signatures", "0001_initial")]

    operations = [migrations.RunPython(_apply, _revert)]
