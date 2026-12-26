"""Verilən təşkilatın RLS konteksti.

Publik səhifələrdə (sənəd yoxlaması, sertifikat ünvanları) sorğunun tenant-ı yoxdur, amma təşkilat məlumdur;
ona görə yalnız HƏMİN təşkilatın sətirləri görünən dar kontekst açılır və çıxışda əvvəlki dəyər qaytarılır.
RLS-i söndürən bayrağa toxunulmur; çağıran onu özü açıbsa belə, bu app-ın bütün sorğuları ``organization_id`` ilə
açıq süzülür.
"""

from __future__ import annotations

from contextlib import contextmanager

from django.db import connection, transaction

from core.rls import set_rls_tenant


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
            cursor.execute("SELECT current_setting('app.current_org_id', true)")
            previous = cursor.fetchone()[0]
        set_rls_tenant(org_id, local=True)
        yield
        set_rls_tenant(previous or "", local=True)


__all__ = ["organization_context", "organization_id"]
