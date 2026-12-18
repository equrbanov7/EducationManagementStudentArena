"""«Fənn təhvili» — yeni müəllimin yükü «indi → təhvildən sonra» (sahib 2026-12-18; :mod:`.handover_load` üzərində).

Təhvil YÜKÜ DƏYİŞMİR (yalnız jurnalın sahibliyi/payı köçür); burada göstərilən «sonra» — həmin pay yükdə də yeni
müəllimə keçəndə onun illik cəminin nə olacağıdır. Qaydalar:

* yalnız SEÇİLMİŞ növlər sayılır (yalnız «Seminar» → yalnız seminar payı);
* mənbə — «Kimdən» seçilibsə yalnız o müəllimin payı, seçilməyibsə hədəfdən başqa hamının (vakant daxil) payı;
* hədəfin bu jurnalda artıq olan payı köçmür (Lab-1 onda, Lab-2 gəlir → yalnız Lab-2);
* toplu seçimdə eyni pay (patok/axın mühazirəsi) BİR dəfə sayılır (``key`` üzrə);
* illik cəm və norma — «Mənim dərs yüküm» ilə eyni mənbədən (``teacher_workload_summaries``), tədris ili üzrə.
"""

from __future__ import annotations

from collections import defaultdict

from .handover_load import KINDS, VACANT


def normalize_kinds(kinds) -> tuple:
    picked = {str(kind) for kind in (kinds or ()) if str(kind) in KINDS}
    return tuple(kind for kind in KINDS if kind in picked) or KINDS


def _is_source(entry, *, target_id, from_teacher_id) -> bool:
    if entry["teacher_id"] == target_id:
        return False
    if from_teacher_id is None:
        return True
    return entry["teacher_id"] == from_teacher_id


def project_offering(load: dict, *, target_id, kinds, from_teacher_id=None) -> list[dict]:
    """Bir açılışın növ üzrə xətləri: fənnin saatı, jurnalın yükü, kimdən nə qədər, hədəf əvvəl → sonra."""
    lines = []
    for kind in normalize_kinds(kinds):
        entries = load["entries"][kind]
        before = sum(e["hours"] for e in entries if target_id is not None and e["teacher_id"] == target_id)
        sources = [
            e
            for e in entries
            if target_id is not None and _is_source(e, target_id=target_id, from_teacher_id=from_teacher_id)
        ]
        moved = sum(e["hours"] for e in sources)
        lines.append(
            {
                "kind": kind,
                "subject_hours": load["hours"][kind],
                "official_hours": load["official"][kind],
                "effective_hours": load["effective"][kind],
                "sections": load["split"].get(kind, 1),
                "holders": [_holder(e) for e in entries],
                "sources": [_holder(e) for e in sources],
                "target_before": before,
                "target_after": before + moved,
                "moved": moved,
            }
        )
    return lines


def _holder(entry) -> dict:
    return {
        "teacher_id": entry["teacher_id"],
        "name": entry["teacher_name"],
        "hours": entry["hours"],
        "vacant": entry["vacant"],
        "unassigned": entry["unassigned"],
        "shared": entry["shared"],
        "key": entry["key"],
    }


def project(loads: dict, *, target_id, kinds, from_teacher_id=None) -> dict:
    """Toplu proyeksiya: ``{"lines": {açılış: [...]}, "gain": {il: saat}, "loss": {müəllim|VACANT: {il: saat}}}``.

    Eyni ``key`` (ortaq mühazirə) bir dəfə sayılır — həm hədəfin artımında, həm mənbənin azalmasında.
    """
    lines, seen = {}, set()
    gain: dict = defaultdict(int)
    loss: dict = defaultdict(lambda: defaultdict(int))
    for offering_id, load in loads.items():
        lines[offering_id] = project_offering(load, target_id=target_id, kinds=kinds, from_teacher_id=from_teacher_id)
        year = load["academic_year"]
        for line in lines[offering_id]:
            for source in line["sources"]:
                if source["key"] in seen:
                    continue
                seen.add(source["key"])
                gain[year] += source["hours"]
                loss[source["teacher_id"] if source["teacher_id"] is not None else VACANT][year] += source["hours"]
    return {"lines": lines, "gain": dict(gain), "loss": {key: dict(value) for key, value in loss.items()}}


def load_totals(*, organization, teacher_ids, years) -> dict:
    """``{(müəllim, il): {"total", "norm", "fill"}}`` — illik cəm və norma (il başına BİR toplu sorğu)."""
    from .queries import teacher_workload_summaries

    ids = [teacher_id for teacher_id in teacher_ids if teacher_id is not None]
    out = {}
    for year in sorted({value for value in years if value}):
        for teacher_id, summary in teacher_workload_summaries(
            organization=organization, teacher_ids=ids, academic_year=year
        ).items():
            out[(teacher_id, year)] = {"total": summary["total_hours"], "norm": summary["norm_hours"]}
    return out


def percent(total: int, norm: int) -> int:
    return int(round(total * 100 / norm)) if norm else 0


__all__ = ["load_totals", "normalize_kinds", "percent", "project", "project_offering"]
