"""Şəxsi imza cədvəlləri: RLS + dəyişməzlik (``0002`` naxışı).

* **RLS / FORCE RLS** — dörd yeni cədvəldə;
* ``digital_signatures_guard`` yenilənir: ləğvin növü və dayandırma sütunları dəyişə bilir, dayandırılmış şəxsi
  sertifikat bir daha aktiv olmur, şəxsi sertifikat yalnız iki nəfərin təsdiqlədiyi müraciət üzrə yaranır;
* ``digital_signatures_enrolment_guard``: müraciətin açarı, sahibi və təsdiqləri sonradan dəyişmir, bağlanmış
  müraciət yekundur, sətir silinmir;
* ``digital_signatures_evidence_guard``: imza qeydi yalnız əlavə olunur (istifadəçi FK-sının boşalması istisna).

Qeyri-PostgreSQL backend-lərdə no-op; tam geri qaytarılandır.
"""

from importlib import import_module

from django.db import migrations

_BASE = import_module("apps.digital_signatures.migrations.0002_rls_and_guards")

_ENROL = "digital_signatures_personalsignaturerequest"
_CHALLENGE = "digital_signatures_keychallenge"
_TRANSACTION = "digital_signatures_signingtransaction"
_SIGNATURE = "digital_signatures_personsignature"
_TABLES = (_ENROL, _CHALLENGE, _TRANSACTION, _SIGNATURE)
_TRIGGERS = (
    (_ENROL, "digital_signatures_enrolment_guard"),
    (_SIGNATURE, "digital_signatures_evidence_guard"),
)

_OLD_MUTABLE = "'key_blob', 'key_wrap', 'key_params'];"
_NEW_MUTABLE = (
    "'key_blob', 'key_wrap', 'key_params', 'revocation_type', 'revocation_cause', 'compromised_from', "
    "'suspended_at', 'suspension_cause', 'suspected_from'];"
)
_OLD_INSERT = "        RETURN NEW;\n    END IF;\n    o := to_jsonb(OLD);"
_NEW_INSERT = """        IF n ->> 'kind' = 'person' AND NOT EXISTS (
            SELECT 1 FROM public.digital_signatures_personalsignaturerequest r
            WHERE r.organization_id = NEW.organization_id
              AND r.public_key_fingerprint = n ->> 'public_key_fingerprint'
              AND r.applicant_id::text = n ->> 'owner_id'
              AND r.status = 'id_checked'
              AND r.id_checked_by_id IS NOT NULL
              AND r.approved_by_id IS NOT NULL
              AND r.approved_by_id <> r.id_checked_by_id
        ) THEN
            RAISE EXCEPTION '%: a personal certificate needs an approved request', TG_TABLE_NAME
                USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;
    o := to_jsonb(OLD);
    IF o ->> 'suspended_at' IS NOT NULL AND (
        n ->> 'status' NOT IN ('suspended', 'revoked')
        OR n ->> 'suspended_at' IS DISTINCT FROM o ->> 'suspended_at'
    ) THEN
        RAISE EXCEPTION '%: a suspended personal certificate cannot be reactivated', TG_TABLE_NAME
            USING ERRCODE = '23514';
    END IF;"""


def _guard_sql() -> str:
    sql = _BASE._GUARD_SQL
    for old, new in ((_OLD_MUTABLE, _NEW_MUTABLE), (_OLD_INSERT, _NEW_INSERT)):
        if sql.count(old) != 1:
            raise RuntimeError("digital_signatures/0002: qoruyucunun mətni gözlənilən kimi deyil")
        sql = sql.replace(old, new)
    return sql


_ENROLMENT_GUARD_SQL = r"""
CREATE OR REPLACE FUNCTION public.digital_signatures_enrolment_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
    user_fks text[] := ARRAY['applicant_id', 'id_checked_by_id', 'approved_by_id', 'refused_by_id'];
    mutable text[] := ARRAY['status', 'key_blob', 'key_params', 'certificate_id',
        'id_checked_by_name', 'id_checked_at', 'approved_by_name', 'approved_at',
        'refused_by_name', 'refused_at', 'refuse_reason'];
    o jsonb;
    n jsonb;
    fk text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION '%: DELETE is not allowed', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'pending' OR NEW.id_checked_by_id IS NOT NULL OR NEW.approved_by_id IS NOT NULL
           OR NEW.id_checked_at IS NOT NULL OR NEW.approved_at IS NOT NULL OR NEW.certificate_id IS NOT NULL THEN
            RAISE EXCEPTION '%: a request starts without approvals', TG_TABLE_NAME USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;
    o := to_jsonb(OLD);
    n := to_jsonb(NEW);
    IF (n - user_fks - mutable) IS DISTINCT FROM (o - user_fks - mutable) THEN
        RAISE EXCEPTION '%: request columns are immutable', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF n ->> 'applicant_id' IS NOT NULL AND n ->> 'applicant_id' IS DISTINCT FROM o ->> 'applicant_id' THEN
        RAISE EXCEPTION '%: the applicant cannot change', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF OLD.status IN ('issued', 'refused', 'withdrawn') THEN
        IF (n - user_fks) IS DISTINCT FROM (o - user_fks) THEN
            RAISE EXCEPTION '%: a closed request is final', TG_TABLE_NAME USING ERRCODE = '23514';
        END IF;
        FOREACH fk IN ARRAY user_fks LOOP
            IF n ->> fk IS NOT NULL AND n ->> fk IS DISTINCT FROM o ->> fk THEN
                RAISE EXCEPTION '%: a closed request is final', TG_TABLE_NAME USING ERRCODE = '23514';
            END IF;
        END LOOP;
        RETURN NEW;
    END IF;
    IF OLD.id_checked_at IS NOT NULL AND (
        n ->> 'id_checked_at' IS DISTINCT FROM o ->> 'id_checked_at'
        OR n ->> 'id_checked_by_name' IS DISTINCT FROM o ->> 'id_checked_by_name'
        OR (NEW.id_checked_by_id IS NOT NULL AND NEW.id_checked_by_id IS DISTINCT FROM OLD.id_checked_by_id)
    ) THEN
        RAISE EXCEPTION '%: a recorded confirmation cannot change', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'issued' AND NOT EXISTS (
        SELECT 1 FROM public.digital_signatures_signingcertificate c
        WHERE c.id = NEW.certificate_id AND c.organization_id = NEW.organization_id AND c.kind = 'person'
          AND c.public_key_fingerprint = NEW.public_key_fingerprint
    ) THEN
        RAISE EXCEPTION '%: the certificate does not match the request', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$function$;
"""

_EVIDENCE_GUARD_SQL = r"""
CREATE OR REPLACE FUNCTION public.digital_signatures_evidence_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.signer_id IS NULL AND (to_jsonb(NEW) - 'signer_id') = (to_jsonb(OLD) - 'signer_id') THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION '%: append-only', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION '%: append-only', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.digital_signatures_signingcertificate c
        WHERE c.id = NEW.certificate_id AND c.organization_id = NEW.organization_id AND c.kind = 'person'
          AND c.owner_id = NEW.signer_id
    ) THEN
        RAISE EXCEPTION '%: the certificate does not belong to the signer', TG_TABLE_NAME USING ERRCODE = '23514';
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
    USING ({_BASE._BYPASS_EXPR} OR {_BASE._ORG_EXPR})
    WITH CHECK ({_BASE._BYPASS_EXPR} OR {_BASE._ORG_EXPR});
""",
            params=None,
        )
    for sql in (_guard_sql(), _ENROLMENT_GUARD_SQL, _EVIDENCE_GUARD_SQL):
        schema_editor.execute(sql, params=None)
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
    schema_editor.execute(_BASE._GUARD_SQL, params=None)
    for table, function in _TRIGGERS:
        schema_editor.execute(f"DROP TRIGGER IF EXISTS {function} ON public.{table}", params=None)
        schema_editor.execute(f"DROP FUNCTION IF EXISTS public.{function}()", params=None)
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

    dependencies = [("digital_signatures", "0003_personal_signatures")]

    operations = [migrations.RunPython(_apply, _revert)]
