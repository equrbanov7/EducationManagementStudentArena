"""Verilən təşkilatın RLS konteksti — ``bypass_rls()`` İŞLƏDİLMİR.

Publik səhifələrdə (sənəd yoxlaması, sertifikat ünvanları) sorğunun tenant-ı yoxdur, amma təşkilat məlumdur;
ona görə yalnız HƏMİN təşkilatın sətirləri görünən dar kontekst açılır və çıxışda əvvəlki dəyər qaytarılır.
"""

from __future__ import annotations

from contextlib import contextmanager

from django.db import connection, transaction

from core.rls import set_rls_bypass, set_rls_tenant


def organization_id(organization):
    return getattr(organization, "pk", organization)


@contextmanager
def organization_context(organization):
    """``SET LOCAL`` tenant konteksti (atomic blok). Xəta olsa savepoint rollback-i köhnə dəyəri özü qaytarır."""
    org_id = str(organization_id(organization))
    with transaction.atomic():
        if connection.vendor != "postgresql":
            yield
            return
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT current_setting('app.current_org_id', true), current_setting('app.bypass_rls', true)"
            )
            previous_org, previous_bypass = cursor.fetchone()
        set_rls_tenant(org_id, local=True)
        set_rls_bypass(False, local=True)
        yield
        set_rls_tenant(previous_org or "", local=True)
        set_rls_bypass(previous_bypass == "on", local=True)


__all__ = ["organization_context", "organization_id"]
