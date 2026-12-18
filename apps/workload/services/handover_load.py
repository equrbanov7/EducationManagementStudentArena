"""«Fənn təhvili» təsdiq pəncərəsi üçün YÜK oxusu — fənnin saatı və jurnalın yükdəki payı (sahib 2026-12-18).

Sahib: «fənn təhvilində fənnin neçə saat olduğu da yazılsın — mühazirə, seminar (və ya praktiki məşğələ), lab;
eyni vaxtda fənn özü 60 saatdır, qruplar bölünəndə 90 saat; müəllimin yükü nədir, nə qədər artacaq».

Bu modul YALNIZ OXUYUR (yük dəyişmir). Açılış başına (:func:`offering_loads`) qaytarılır::

    {
        "hours":     {növ: saat},   # fənnin BİR QRUP üçün saatı (``*_plan``; sətirlər üzrə maksimum) → «60»
        "official":  {növ: saat},   # sətrin rəsmi saatı (``official_*``; 0 — yazılmayıb)
        "effective": {növ: saat},   # bu jurnalın yükdəki saatı: plan × qrupun alt/lab qrupları → «90»
        "split":     {"seminar": n, "lab": m},  # bu qrupun seminar / lab bölmələrinin sayı
        "entries":   {növ: [{teacher_id, teacher_name, hours, key, shared, vacant, unassigned, row_id}]},
        "rows":      [{id, chair_id, academic_year, season, label, kind, task_status}],
        "academic_year", "practical", "patok", "intensive", "unclear": {növ: saat}, "overcount": [növ],
    }

SAAT QAYDALARI (mövcud yük qaydaları ilə EYNİDİR, yenisi uydurulmur):

* qrup saatı — :func:`.offering_rules.per_group_hours` (plan; boşdursa cəm ÷ çarpan), bir neçə sətir → maksimum;
* jurnalın yükü — seminar/lab qrupun REAL bölmə sayına vurulur (tək qruplu sətirdə ``subgroup_count`` /
  ``lab_group_count``, axında :func:`.journal_assignments._group_subgroups` qaydası); mühazirə bir dəfədir;
* müəllimin payı — bölgü bu qrupa aiddirsə (:func:`.offering_shares._assignment_group`), sətrin həmin növ
  həddi ilə məhdud (çox qruplu sətirdə qrupa bağlanmamış 60 saatlıq seminar bu qrupa 30 kimi düşür);
* patok tərəfdaşı (``lecture_total = 0``) — mühazirə aparıcı sətrin müəllimindədir (:mod:`.patok`), açar aparıcı
  sətrindir: toplu təhvildə eyni patok mühazirəsi İKİ DƏFƏ sayılmır;
* bölünməmiş qalıq — «Vakant» (``unassigned``); qrupu aydın olmayan qeyd — ``unclear`` (pay sayılmır).

``key`` — toplu cəmdə təkrarı atmaq üçündür: ortaq (patok/axın) mühazirədə qrupsuz, qalanlarında qrupludur.
"""

from __future__ import annotations

from collections import defaultdict

from django.db.models import Prefetch

from core.person_names import person_label

from ..constants import RowKind, TaskStatus
from ..models import TeacherAssignment, TeachingTaskRow
from .offering_rules import multiplier, per_group_hours
from .offering_shares import _assignment_group
from .patok import partner_lectures

KINDS = ("lecture", "seminar", "lab")
_OFFICIAL = {"lecture": "official_lecture_hours", "seminar": "official_seminar_hours", "lab": "official_lab_hours"}
VACANT = "vacant"


def _zero() -> dict:
    return {kind: 0 for kind in KINDS}


def _empty() -> dict:
    return {
        "hours": _zero(),
        "official": _zero(),
        "effective": _zero(),
        "split": {"seminar": 1, "lab": 1},
        "entries": {kind: [] for kind in KINDS},
        "unclear": _zero(),
        "overcount": [],
        "rows": [],
        "academic_year": "",
        "practical": False,
        "patok": "",
        "intensive": False,
    }


def _parent_id(group):
    """Qeydiyyatlı alt qrupun (``settings.parent_group``) valideyn id-si; deyilsə ``None``."""
    settings = getattr(group, "settings", None) or {}
    value = settings.get("parent_group") if isinstance(settings, dict) else None
    return str(value) if value else None


def _is_intensive(offering) -> bool:
    return str(getattr(offering, "course_format", "") or "") == "intensive"


def _assignments() -> Prefetch:
    return Prefetch(
        "assignments",
        queryset=TeacherAssignment.objects.filter(hours__gt=0)
        .select_related("teacher__profile")
        .order_by("activity", "created_at"),
    )


def _base_rows():
    return (
        TeachingTaskRow.objects.exclude(task__status=TaskStatus.CANCELLED)
        .select_related("task")
        .prefetch_related("groups", "patok_partners", _assignments())
        .order_by("created_at", "pk")
    )


def _collect_rows(offerings) -> tuple[dict, dict]:
    """``({(fənn, dövr, qrup id): [sətir]}, {intensiv açılış id: [sətir]})`` — iki sorğu + prefetch."""
    regular = [o for o in offerings if not _is_intensive(o) and o.subject_id and o.period_id and o.group_id]
    intensive = [o for o in offerings if _is_intensive(o)]
    by_key: dict = defaultdict(list)
    if regular:
        group_ids = {str(o.group_id) for o in regular} | {p for o in regular if (p := _parent_id(o.group))}
        rows = (
            _base_rows()
            .exclude(row_kind=RowKind.INTENSIVE)
            .filter(
                organization_id__in={o.organization_id for o in regular},
                subject_id__in={o.subject_id for o in regular},
                period_id__in={o.period_id for o in regular},
                groups__in=group_ids,
            )
            .distinct()
        )
        for row in rows:
            for group in row.groups.all():
                by_key[(row.subject_id, row.period_id, str(group.pk))].append(row)
    by_intensive: dict = defaultdict(list)
    if intensive:
        for row in _base_rows().filter(intensive_offering_id__in=[o.pk for o in intensive]):
            by_intensive[row.intensive_offering_id].append(row)
    return by_key, by_intensive


def _sections(row, row_groups, group, kind: str, *, child: bool) -> int:
    """Bu qrupun sətirdəki seminar / lab bölmə sayı (mühazirə həmişə 1) — ``journal_assignments`` qaydası."""
    if kind == "lecture" or child:
        return 1
    total = multiplier(row, kind)
    if len(row_groups) <= 1:
        return max(total, 1)
    count = len(row_groups)
    return total // count if total >= count and total % count == 0 else 1


def _applies(assignment, row, row_groups, group, child_group) -> bool | None:
    if group is None:  # intensiv: sətrin bütün bölgüsü bu jurnalındır
        return True
    known = row_groups + ([child_group] if child_group is not None else [])
    applies = _assignment_group(assignment, row, group, known_groups=known)
    if child_group is not None:
        own = _assignment_group(assignment, row, child_group, known_groups=known)
        applies = True if (own is True or applies is True) else (None if None in (own, applies) else False)
    if applies is None and len(row_groups) == 1:
        return True  # tək qruplu sətirdə sərbəst qeyd həmin qrupun hissəsidir (MR123)
    return applies


def _row_link(row) -> dict:
    return {
        "id": str(row.pk),
        "chair_id": str(row.task.chair_id) if row.task.chair_id else "",
        "academic_year": row.task.academic_year or "",
        "season": row.season or "",
        "label": " / ".join(g.name for g in row.groups.all() if g.name) or row.groups_text or "",
        "kind": row.row_kind,
        "task_status": row.task.status,
    }


def _add_entry(result, kind, *, teacher, teacher_id, hours, key, shared, row_id, vacant=False, unassigned=False):
    result["entries"][kind].append(
        {
            "teacher_id": teacher_id,
            "teacher_name": person_label(teacher) if teacher is not None else "",
            "hours": int(hours),
            "key": key,
            "shared": shared,
            "vacant": vacant or teacher_id is None,
            "unassigned": unassigned,
            "row_id": row_id,
        }
    )


def _row_into(result, offering, row, *, patok, patok_leads, child_group, group) -> dict:
    """Bir sətrin bu jurnala düşən payını ``result``-a yazır; sətrin effektiv saatını qaytarır."""
    row_groups = list(row.groups.all())
    per = per_group_hours(row)
    child = child_group is not None
    sections = {kind: _sections(row, row_groups, group, kind, child=child) for kind in KINDS}
    effective = {kind: per[kind] * sections[kind] for kind in KINDS}
    for kind in KINDS:
        result["hours"][kind] = max(result["hours"][kind], per[kind])
        result["official"][kind] = max(result["official"][kind], int(getattr(row, _OFFICIAL[kind], 0) or 0))
    for kind in ("seminar", "lab"):
        result["split"][kind] = max(result["split"][kind], sections[kind]) if per[kind] else result["split"][kind]
    result["practical"] = result["practical"] or bool(row.seminar_is_practical)
    result["rows"].append(_row_link(row))
    if not result["academic_year"]:
        result["academic_year"] = row.task.academic_year or ""
    partner_names = patok_leads.get(str(row.pk), [])
    shared_lecture = len(row_groups) > 1 or bool(partner_names) or bool(list(row.patok_partners.all()))
    group_key = str(getattr(offering, "group_id", "") or offering.pk)

    totals: dict = {kind: defaultdict(int) for kind in KINDS}
    teachers: dict = {}
    for assignment in row.assignments.all():
        kind = assignment.activity
        if kind not in KINDS:
            continue
        applies = _applies(assignment, row, row_groups, group, child_group)
        if applies is None:
            result["unclear"][kind] += int(assignment.hours)
            continue
        if not applies:
            continue
        teacher_id = assignment.teacher_id
        totals[kind][teacher_id] += int(assignment.hours)
        teachers[teacher_id] = assignment.teacher

    info = patok.get(row.pk)
    if info and info["lead_id"]:
        teacher_id = int(info["teacher_id"]) if info["teacher_id"] else None
        _add_entry(
            result,
            "lecture",
            teacher=None,
            teacher_id=teacher_id,
            hours=per["lecture"],
            key=f"{info['lead_id']}:lecture:{teacher_id or VACANT}",
            shared=True,
            row_id=info["lead_id"],
        )
        result["entries"]["lecture"][-1]["teacher_name"] = info["teacher_name"]
        result["patok"] = info["groups"]
    for kind in KINDS:
        cap = effective[kind]
        shared = kind == "lecture" and shared_lecture
        for teacher_id, hours in totals[kind].items():
            suffix = "" if shared else f":{group_key}"
            _add_entry(
                result,
                kind,
                teacher=teachers.get(teacher_id),
                teacher_id=teacher_id,
                hours=min(hours, cap) if cap else hours,
                key=f"{row.pk}:{kind}:{teacher_id or VACANT}{suffix}",
                shared=shared,
                row_id=str(row.pk),
            )
    if shared_lecture and not result["patok"]:
        names = [g.name for g in row_groups if g.name] + partner_names
        result["patok"] = " / ".join(dict.fromkeys(names))
    return effective


def _finish(result, effective_rows, offering) -> None:
    """Effektiv saat (mühazirə — maksimum, seminar/lab — sətirlər üzrə cəm) + bölünməmiş qalıq + artıq sayım."""
    for kind in KINDS:
        values = [row_effective[kind] for row_effective in effective_rows]
        result["effective"][kind] = (max(values) if kind == "lecture" else sum(values)) if values else 0
        assigned = sum(entry["hours"] for entry in result["entries"][kind])
        rest = result["effective"][kind] - assigned
        if rest > 0:
            _add_entry(
                result,
                kind,
                teacher=None,
                teacher_id=None,
                hours=rest,
                key=f"{offering.pk}:{kind}:unassigned",
                shared=False,
                row_id="",
                unassigned=True,
            )
        elif rest < 0:
            result["overcount"].append(kind)


def _child_and_group(offering, rows):
    """``(qrup obyekti, alt qrup obyekti)``: açılışın qrupu sətirdədirsə özü; yoxsa valideyn + açılışın alt qrupu."""
    if _is_intensive(offering):
        return None, None
    for row in rows:
        for group in row.groups.all():
            if group.pk == offering.group_id:
                return group, None
    parent = _parent_id(offering.group)
    for row in rows:
        for group in row.groups.all():
            if str(group.pk) == parent:
                return group, offering.group
    return None, None


def offering_loads(offerings) -> dict:
    """``{açılış id: {...}}`` — bax modul başlığı. Sorğu sayı açılış sayından asılı deyil."""
    offerings = [o for o in offerings if o is not None]
    result = {offering.pk: _empty() for offering in offerings}
    if not offerings:
        return result
    by_key, by_intensive = _collect_rows(offerings)
    unique = {row.pk: row for rows in (*by_key.values(), *by_intensive.values()) for row in rows}
    patok = partner_lectures(list(unique.values()))  # BİR dəfə (tərəfdaş yoxdursa sorğu yoxdur)
    # Aparıcı sətir (açıq bağ və ya evristika) → tərəfdaş qrupların adları: aparıcının mühazirəsi də ORTAQDIR.
    patok_leads: dict = defaultdict(list)
    for partner_pk, info in patok.items():
        if info["lead_id"] and partner_pk in unique:
            patok_leads[info["lead_id"]].extend(g.name for g in unique[partner_pk].groups.all() if g.name)
    for offering in offerings:
        if _is_intensive(offering):
            rows = by_intensive.get(offering.pk, [])
        else:
            rows = list(by_key.get((offering.subject_id, offering.period_id, str(offering.group_id)), []))
            parent = _parent_id(offering.group) if offering.group_id else None
            if parent:
                rows += [r for r in by_key.get((offering.subject_id, offering.period_id, parent), []) if r not in rows]
        result[offering.pk]["intensive"] = _is_intensive(offering)
        if not rows:
            continue
        group, child = _child_and_group(offering, rows)
        effective = [
            _row_into(
                result[offering.pk], offering, row, patok=patok, patok_leads=patok_leads, child_group=child, group=group
            )
            for row in rows
        ]
        _finish(result[offering.pk], effective, offering)
    return result


__all__ = ["KINDS", "VACANT", "offering_loads"]
