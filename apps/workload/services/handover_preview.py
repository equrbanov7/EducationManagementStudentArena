"""«Fənn təhvili» təsdiq pəncərəsinin YÜK bloku — JSON-a hazır məlumat (sahib 2026-12-18).

Birləşdirir: :mod:`.handover_load` (fənnin saatı, jurnalın yükü, kim nə qədər) + :mod:`.handover_projection`
(yeni müəllim əvvəl → sonra) + «Yük bölgüsü» sətrinə keçid (yalnız aktorun açıb redaktə edə bildiyi kafedralar —
qalanında keçid yox, yalnız sətrin adı). Tərcümə olunan mətn BURADA YOXDUR — etiketləri accounts qatı qoyur.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model

from core.person_names import person_label

from .handover_load import KINDS, VACANT, offering_loads
from .handover_projection import load_totals, normalize_kinds, percent, project
from .row_edit import distributable_chair_ids, distribution_edit_url
from .scoping import resolve_actor


def _edit_chairs(user, organization, request) -> set:
    try:
        return distributable_chair_ids(resolve_actor(user, organization, request=request))
    except Exception:  # noqa: BLE001 — keçid bonusdur; aktor həll olunmasa sadəcə keçid verilmir
        return set()


def _rows(load, edit_chairs) -> list[dict]:
    out = []
    for row in load["rows"]:
        url = ""
        if row["chair_id"] and row["chair_id"] in edit_chairs:
            url = distribution_edit_url(chair_id=row["chair_id"], academic_year=row["academic_year"], row_id=row["id"])
        out.append({**row, "url": url})
    return out


def _person(people, teacher_id) -> str:
    user = people.get(teacher_id)
    return person_label(user) if user is not None else ""


def handover_load_preview(
    *, user, organization, offerings, target_id=None, kinds=(), from_teacher_id=None, request=None
):
    """``{"offerings": {id: {...}}, "target": {...} | None, "sources": [...], "vacant": {il: saat}, "kinds": [...]}``."""
    offerings = list(offerings)
    kinds = normalize_kinds(kinds)
    loads = offering_loads(offerings)
    projection = project(loads, target_id=target_id, kinds=kinds, from_teacher_id=from_teacher_id)
    edit_chairs = _edit_chairs(user, organization, request)

    result = {}
    for offering in offerings:
        load = loads[offering.pk]
        result[offering.pk] = {
            "hours": load["hours"],
            "official": load["official"],
            "effective": load["effective"],
            "split": load["split"],
            "hours_total": sum(load["hours"].values()),
            "official_total": sum(load["official"].values()),
            "effective_total": sum(load["effective"].values()),
            "holders": {kind: [_slim(e) for e in load["entries"][kind]] for kind in KINDS},
            "unclear": load["unclear"],
            "overcount": load["overcount"],
            "rows": _rows(load, edit_chairs),
            "academic_year": load["academic_year"],
            "practical": load["practical"],
            "patok": load["patok"],
            "intensive": load["intensive"],
            "lines": projection["lines"][offering.pk],
        }

    years = {load["academic_year"] for load in loads.values() if load["academic_year"]}
    teacher_ids = {target_id} | {key for key in projection["loss"] if key != VACANT}
    totals = load_totals(organization=organization, teacher_ids=teacher_ids, years=years)
    people = {
        user.pk: user
        for user in get_user_model().objects.filter(pk__in=[t for t in teacher_ids if t]).select_related("profile")
    }
    target = None
    if target_id is not None:
        target = {"id": target_id, "name": _person(people, target_id), "years": []}
        for year in sorted(years):
            target["years"].append(_year_line(totals, target_id, year, +projection["gain"].get(year, 0)))
    sources = []
    for teacher_id, by_year in projection["loss"].items():
        if teacher_id == VACANT:
            continue
        for year, hours in sorted(by_year.items()):
            line = _year_line(totals, teacher_id, year, -hours)
            sources.append({"id": teacher_id, "name": _person(people, teacher_id), **line})
    return {
        "offerings": result,
        "target": target,
        "sources": sources,
        "vacant": projection["loss"].get(VACANT, {}),
        "kinds": list(kinds),
    }


def _slim(entry) -> dict:
    return {
        "teacher_id": entry["teacher_id"],
        "name": entry["teacher_name"],
        "hours": entry["hours"],
        "vacant": entry["vacant"],
        "unassigned": entry["unassigned"],
        "shared": entry["shared"],
    }


def _year_line(totals, teacher_id, year, delta) -> dict:
    found = totals.get((teacher_id, year), {"total": 0, "norm": 0})
    before, norm = int(found["total"]), int(found["norm"])
    after = max(before + int(delta), 0)
    return {
        "year": year,
        "before": before,
        "after": after,
        "delta": int(delta),
        "norm": norm,
        "fill_before": percent(before, norm),
        "fill_after": percent(after, norm),
        "over_after": bool(norm and after > norm),
    }


__all__ = ["handover_load_preview"]
