"""«Tələbə balları» — başqa semestrin qrupunu nömrəsi ilə tapmaq (sahib 2026-12-23).

Qrup siyahısı seçilmiş semestrin qruplarıdır; məzun qrupun jurnalı isə keçmiş semestrdədir. Ona görə siyahının
sonuna qalan qruplar da düşür: «705 (A) · 2024/2025 Yaz semestri». Dəyər ``<qrup>@<semestr>``-dir — seçiləndə
səhifə həmin semestrə keçir. Semestr dəyərin İÇİNDƏDİR ki, istifadəçi sonra ili / semestri özü dəyişə bilsin.
"""

from __future__ import annotations

SEPARATOR = "@"


def requested_group(request) -> tuple[str, str]:
    """``ese_group`` → ``(qrup_id, keçiləcək semestr_id)``."""
    group_id, _mark, period_id = (request.GET.get("ese_group") or "").strip().partition(SEPARATOR)
    return group_id, period_id


def jump_period(request, all_periods):
    """Başqa semestrin qrupu seçilibsə — həmin semestr."""
    period_id = requested_group(request)[1]
    return next((p for p in all_periods if str(p.id) == period_id), None) if period_id else None


def keep_group(request, sheets_service, organization, periods, period):
    """İl dəyişəndə semestr özü seçilir — qrupun jurnalı olan semestri götür ki, seçilmiş qrup itməsin."""
    group_id = requested_group(request)[0]
    asked = (request.GET.get("ese_period") or request.GET.get("period") or "").strip()
    if not group_id or not asked or period is None or str(period.id) == asked:
        return period
    ordered = [period, *(p for p in periods if p.id != period.id)]
    return sheets_service.period_with_group(organization=organization, group_id=group_id, periods=ordered) or period


def append_elsewhere(groups, selection, sheets_service, organization, period, all_periods, listed) -> tuple[list, list]:
    """``(bu semestrdə açılan qruplar, seçicinin variantları)`` — əhatə süzgəci buradakı qruplara da tətbiq olunur."""
    rows = selection.groups(
        sheets_service.groups_elsewhere(
            organization=organization, period=period, listed_ids=[row["id"] for row in listed]
        )
    )
    joint = [] if selection.teacher_id else [row for row in rows if not row["period_id"]]
    groups = sorted([*groups, *joint], key=lambda row: row["name"]) if joint else groups
    titles = {str(p.id): f"{p.year_display} {p.season_label}" for p in all_periods}
    options = [{"value": row["id"], "label": row["name"]} for row in groups]
    options += [
        {
            "value": f"{row['id']}{SEPARATOR}{row['period_id']}",
            "label": f"{row['name']} · {titles.get(row['period_id'], '')}",
        }
        for row in rows
        if row["period_id"]
    ]
    return groups, options


__all__ = ["append_elsewhere", "jump_period", "keep_group", "requested_group"]
