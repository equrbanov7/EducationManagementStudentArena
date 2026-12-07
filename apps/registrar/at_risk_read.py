"""«Risk altında olan tələbələr» kabinet siyahısı — oxu qatı (sahib 2026-12-08).

Sətirlər :func:`apps.registrar.at_risk.collect`-dəndir (bildirişlərlə EYNİ qayda); burada yalnız əhatə, süzgəc,
statistika və səhifələmə var. Əhatə: ``student.records_view`` açarının struktur əhatəsi
(``get_permission_scope`` — tyutor / dekanlıq üçün üzvlüyün ``scope_unit`` alt-ağacı, RİM / rektorluq üçün bütün
universitet). Tələbənin qrupu: öz (yeganə aktiv) qrupu, yoxdursa jurnalın qrupu.

Təşkilatın tam siyahısı qısa müddət keşlənir (:data:`CACHE_SECONDS`) — böyük universitetdə hər süzgəc klikində
semestrin bütün yazılışları yenidən oxunmasın; həddlər dəyişəndə açar da dəyişir.
"""

from __future__ import annotations

from dataclasses import dataclass, replace

from django.core.cache import cache
from django.core.paginator import Paginator
from django.utils.translation import pgettext

from . import at_risk
from .at_risk_notify import SCOPE_PERMISSION

PREFIX = "ar_"
PAGE_SIZE = 50
CACHE_SECONDS = 600
_CTX = "registrar.at_risk"

REASON_NEAR = "qb_near"
REASON_OVER = "qb_over"
REASON_MIDTERM = "midterm"


def reason_choices() -> list:
    return [
        (REASON_NEAR, pgettext(_CTX, "Q/b limitinə yaxın")),
        (REASON_OVER, pgettext(_CTX, "Q/b limiti keçib")),
        (REASON_MIDTERM, pgettext(_CTX, "Aşağı midterm")),
    ]


@dataclass(frozen=True)
class Filters:
    q: str = ""
    group: str = ""
    subject: str = ""
    reason: str = ""
    page: int = 1

    @classmethod
    def parse(cls, params) -> "Filters":
        def text(name, limit=100):
            return " ".join(str(params.get(f"{PREFIX}{name}") or "").split())[:limit]

        try:
            page = max(1, int(params.get(f"{PREFIX}page") or 1))
        except (TypeError, ValueError):
            page = 1
        reason = text("reason", 20)
        return cls(
            q=text("q"),
            group=text("group", 40),
            subject=text("subject", 40),
            reason=reason if reason in {REASON_NEAR, REASON_OVER, REASON_MIDTERM} else "",
            page=page,
        )

    @property
    def is_filtered(self) -> bool:
        return bool(self.q or self.group or self.subject or self.reason)

    def as_params(self, **changes) -> dict:
        current = replace(self, **changes)
        params = {
            f"{PREFIX}{name}": value
            for name, value in (
                ("q", current.q),
                ("group", current.group),
                ("subject", current.subject),
                ("reason", current.reason),
            )
            if value
        }
        if current.page > 1:
            params[f"{PREFIX}page"] = current.page
        return params


def viewer_scope(user, organization, request=None):
    """``student.records_view`` struktur əhatəsi (``UnitScope``) — boşdursa bölmə bağlıdır (fail-closed)."""
    from apps.organizations.public import get_permission_scope

    return get_permission_scope(user, organization, SCOPE_PERMISSION, request=request)


def cached_rows(organization) -> list:
    limits = at_risk.thresholds()
    key = f"emsarena:registrar:at_risk:v1:{organization.pk}:{limits.qb_remaining}:{limits.midterm_percent}"
    rows = cache.get(key)
    if rows is None:
        rows = at_risk.collect(organization, limits=limits)
        cache.set(key, rows, CACHE_SECONDS)
    return rows


def _matches(row, filters: Filters) -> bool:
    if filters.group and str(row.group_id) != filters.group:
        return False
    if filters.subject and str(row.subject_id) != filters.subject:
        return False
    if filters.reason == REASON_NEAR and row.qb_level != at_risk.LEVEL_NEAR:
        return False
    if filters.reason == REASON_OVER and row.qb_level != at_risk.LEVEL_OVER:
        return False
    if filters.reason == REASON_MIDTERM and not row.midterm_low:
        return False
    if filters.q:
        needle = filters.q.casefold()
        if needle not in row.student_name.casefold() and needle not in row.username.casefold():
            return False
    return True


def _options(pairs) -> list:
    return [{"value": str(value), "label": label} for value, label in sorted(pairs, key=lambda p: (p[1], str(p[0])))]


def stats(rows) -> dict:
    return {
        "students": len({row.student_id for row in rows}),
        "near": sum(1 for row in rows if row.qb_level == at_risk.LEVEL_NEAR),
        "over": sum(1 for row in rows if row.qb_level == at_risk.LEVEL_OVER),
        "midterm": sum(1 for row in rows if row.midterm_low),
    }


def page(organization, scope, filters: Filters) -> dict:
    """Əhatədəki sətirlər → süzgəc seçimləri (yalnız əhatədəkilər) → süzgəc → səhifə."""
    scoped = at_risk.rows_in_scope(cached_rows(organization), scope)
    groups = _options({(row.group_id, row.group_name) for row in scoped if row.group_id is not None})
    subjects = _options({(row.subject_id, row.subject_name) for row in scoped})
    matched = [row for row in scoped if _matches(row, filters)]
    paginator = Paginator(matched, PAGE_SIZE)
    current = paginator.get_page(filters.page)
    return {
        "rows": list(current.object_list),
        "page_obj": current,
        "total": paginator.count,
        "stats": stats(scoped),
        "group_options": groups,
        "subject_options": subjects,
        "scope_limited": not scope.is_org_wide,
    }


__all__ = [
    "PAGE_SIZE",
    "PREFIX",
    "REASON_MIDTERM",
    "REASON_NEAR",
    "REASON_OVER",
    "Filters",
    "cached_rows",
    "page",
    "reason_choices",
    "stats",
    "viewer_scope",
]
