"""Cədvəl redaktoru — «Uyğun vaxtlar» şəbəkəsi + otaq tövsiyəsi (YALNIZ OXU, SERVER AVTORİTETDİR).

──────────────────────────────────────────────────────────────────────────────
SAHİBİN TƏLƏBİ (2026-10-17)
──────────────────────────────────────────────────────────────────────────────
«Cədvəl yaradarkən otaq tövsiyəsi də et. Burda həm müəllimin, həm də qrupun ortaq vaxtı
görünsün, ya da seçim olsun ki müəllim üçün uyğun / qrup üçün uyğun vaxt — sistem təkliflər
verə bilsin. Bir də qrupdakı uşaq sayı limitinə görə də otaq təklifi dəyişsin. Bir də korpus
məsələsi var.»

NƏ QAYTARIR (:func:`plan`)
--------------------------
* ``cells`` — gün × nömrələnmiş dərs saatı şəbəkəsi; hər xananın statusu:
  ``free`` (ortaq boş), ``room`` (müəllim + qrup boş, amma otaq problemi), ``teacher``
  (müəllim məşğul), ``group`` (qrup məşğul), ``both`` (hər ikisi məşğul) + səbəb mətnləri;
* ``mode`` — «Hər ikisi üçün» (defolt) / «Müəllim üçün» / «Qrup üçün»: hansı xanaların
  TƏKLİF olunduğunu dəyişir (``suggested``);
* ``top`` — sıralanmış qısa siyahı (yığcam gün, boşluqsuz, qrupun növbəsi — bax :func:`_rank_key`);
* ``rooms`` — seçilmiş gün + saat üçün BOŞ otaqlar: tutum ≥ qrup sayı (ən kiçik uyğun əvvəl),
  qrupun korpusu əvvəl, laboratoriya dərsinə laboratoriya; kiçik otaq xəbərdarlıqla sonda.

TOQQUŞMA QAYDALARI TƏKRARLANMIR
-------------------------------
Müəllim/qrup məşğulluğu :func:`apps.registrar.schedule_conflicts.detect` ilə hesablanır — eyni
semestr süzgəci, üst/alt həftə pariteti, axın (birləşmiş mühazirə) və paralel alt qrup qaydası.
Ona görə «boş» göstərilən xana saxlamada toqquşma VERMİR (otaq sütunu ayrıca yoxlanır).
Əhatədən kənar dərsin səbəbi minimal açıqlama ilə gəlir (``visible``).

SƏMƏRƏLİLİK
-----------
Qrupun/müəllimin canlı slotları BİR sorğu ilə (tam obyekt), semestrin otaq məşğulluğu bir yüngül
``values_list`` sorğusu ilə (PERF-1 F-07), otaqlar bir, qrup sayları iki aqreqat sorğu ilə gəlir;
qalan hər şey Python-dadır (48 xana × yalnız müəllim/qrupa aid slotlar).

OTAQ = MƏTN
-----------
``ScheduleSlot.room`` sərbəst mətndir (``exams.ExamRoom`` reyestrinin adı və ya kodu yazılır), korpusu
``room_building``-dir; boş / tutulmuş otaqların hesabı və sıralaması — :mod:`apps.registrar.schedule_room_status`.
"""

from __future__ import annotations

from collections import Counter

from django.utils.translation import pgettext, pgettext_lazy

from apps.registrar import campus, schedule_conflicts, schedule_grid
from apps.registrar.models import SlotKind, WeekType
from apps.registrar.schedule_buildings import BuildingIndex, room_label
from apps.registrar.schedule_joint import effective_instructor_id, is_joint_lecture, same_id
from apps.registrar.schedule_room_status import (
    busy_rooms,
    foreign_slots,
    group_sizes,
    load_rooms,
    overlaps,
    rank_rooms,
    room_fits,
    slot_holders,
    taken_rooms,
)

_CTX = "registrar.schedule_suggest"

MODE_BOTH = "both"
MODE_TEACHER = "teacher"
MODE_GROUP = "group"
MODES = (MODE_BOTH, MODE_TEACHER, MODE_GROUP)

STATUS_FREE = "free"
STATUS_ROOM = "room"
STATUS_TEACHER = "teacher"
STATUS_GROUP = "group"
STATUS_BOTH = "both"

#: Qısa siyahıda göstərilən sətir sayı.
TOP_LIMIT = 6
#: Gündə bu qədər (və çox) dərs varsa həmin gün «yüklü» sayılır — ora əlavə təklif sonra gəlir.
DAY_OVERLOAD = 4

SHORT_DAYS = {
    1: pgettext_lazy(_CTX, "B.e."),
    2: pgettext_lazy(_CTX, "Ç.a."),
    3: pgettext_lazy(_CTX, "Ç."),
    4: pgettext_lazy(_CTX, "C.a."),
    5: pgettext_lazy(_CTX, "C."),
    6: pgettext_lazy(_CTX, "Ş."),
    7: pgettext_lazy(_CTX, "B."),
}


# ── Şəbəkə ───────────────────────────────────────────────────────────────────


class _Plan:
    """Bir sorğunun girişləri + bir dəfə yüklənmiş slot dəsti (xanalar arasında paylaşılır)."""

    def __init__(
        self,
        *,
        organization,
        group,
        teacher_id,
        period_id,
        subject_id,
        kind,
        week_type,
        offering_id,
        exclude,
        buildings,
    ):
        self.buildings = buildings
        self.organization = organization
        self.group = group
        self.group_id = getattr(group, "pk", None)
        self.teacher_id = teacher_id or None
        self.period_id = period_id
        self.subject_id = subject_id or None
        # Patok (dublikat fənn adı): bir sorğu, slot sayından asılı olmayaraq (sorğu büdcəsi sabit qalsın).
        self.subject_name = schedule_conflicts.subject_name_lookup(self.subject_id)
        self.subject_name()
        self.kind = kind if kind in dict(SlotKind.choices) else SlotKind.LECTURE
        self.week_type = week_type if week_type in dict(WeekType.choices) else WeekType.ALL
        self.offering_id = offering_id
        self.exclude = tuple(str(pk) for pk in exclude if pk)
        # PERF-1 F-07 (2026-10-17): tam obyekt YALNIZ qrupun/müəllimin slotları üçün; otaq
        # məşğulluğu bütün semestrdən yüngül ``values_list`` sətirləri ilə (iki sorğu).
        mine = schedule_conflicts.owner_slots(
            organization, period_id=period_id, group_id=self.group_id, instructor_id=self.teacher_id
        )
        self.mine = [slot for slot in mine if str(slot.pk) not in self.exclude]
        self.room_rows: dict = {}
        for slot in schedule_conflicts.room_rows(organization, period_id=period_id, exclude_ids=self.exclude):
            self.room_rows.setdefault(slot.weekday, []).append(slot)

    def busy_rooms(self, weekday, start, end, skip_ids):
        rows = self.room_rows.get(weekday, ())
        return busy_rooms(rows, weekday, start, end, self.week_type, buildings=self.buildings, skip_ids=skip_ids)

    def is_group(self, slot) -> bool:
        return same_id(self.group_id, slot.offering.group_id)

    def is_teacher(self, slot) -> bool:
        return same_id(self.teacher_id, effective_instructor_id(slot))

    def clashes(self, weekday, period, visible):
        return schedule_conflicts.detect(
            organization=self.organization,
            weekday=weekday,
            start_time=period["start"],
            end_time=period["end"],
            week_type=self.week_type,
            group_id=self.group_id,
            instructor_id=self.teacher_id,
            exclude_ids=self.exclude,
            candidates=self.mine,
            period_id=self.period_id,
            subject_id=self.subject_id,
            kind=self.kind,
            offering_id=self.offering_id,
            visible=visible,
            subject_name=self.subject_name,
            buildings=self.buildings,
        )

    def partners(self, weekday, start, end):
        """Axın yoldaşları: eyni müəllim + fənn + EYNİ növ, BAŞQA qrup (``is_joint_lecture``)."""
        return [
            slot
            for slot in self.mine
            if not self.is_group(slot)
            and overlaps(slot, weekday, start, end, self.week_type)
            and is_joint_lecture(
                kind=self.kind,
                subject_id=self.subject_id,
                teacher_id=self.teacher_id,
                room="",
                slot=slot,
                subject_name=self.subject_name,
            )
        ]

    def day_lessons(self, owner) -> dict:
        """Gün → sahibin (qrup / müəllim) dərs saatlarının nömrələri (pariteti fərq etmədən)."""
        test = self.is_group if owner == MODE_GROUP else self.is_teacher
        periods = schedule_grid.lesson_periods(self.organization)
        out: dict = {}
        for slot in self.mine:
            if not test(slot):
                continue
            for row in periods:
                if schedule_conflicts.time_ranges_overlap(row["start"], row["end"], slot.start_time, slot.end_time):
                    out.setdefault(slot.weekday, set()).add(row["no"])
        return out

    def dominant_shift(self) -> str:
        shifts = Counter(schedule_grid.shift_of(slot.start_time) for slot in self.mine if self.is_group(slot))
        return shifts.most_common(1)[0][0] if shifts else ""


def _status(teacher_busy, group_busy, room_issue) -> str:
    if teacher_busy and group_busy:
        return STATUS_BOTH
    if teacher_busy:
        return STATUS_TEACHER
    if group_busy:
        return STATUS_GROUP
    return STATUS_ROOM if room_issue else STATUS_FREE


def _suggested(mode, status) -> bool:
    if mode == MODE_TEACHER:
        return status in (STATUS_FREE, STATUS_ROOM, STATUS_GROUP)
    if mode == MODE_GROUP:
        return status in (STATUS_FREE, STATUS_ROOM, STATUS_TEACHER)
    return status in (STATUS_FREE, STATUS_ROOM)


def _day_cost(numbers, no):
    """``(xərc, növ)`` — 0 bitişik/eyni saat, N saat boşluq = N, yeni gün = 2."""
    if not numbers:
        return 2, "new"
    distance = min(abs(no - other) for other in numbers)
    if distance == 0:
        return 0, "pair"
    if distance == 1:
        return 0, "adjacent"
    return distance - 1, "gap"


def _day_note(owner, kind, gap) -> str:
    if owner == MODE_TEACHER:
        notes = {
            "new": pgettext(_CTX, "Müəllimin bu gün dərsi yoxdur"),
            "adjacent": pgettext(_CTX, "Müəllimin dərsinə bitişik"),
            "pair": pgettext(_CTX, "Müəllimin digər həftədəki dərsi ilə eyni saat"),
            "gap": pgettext(_CTX, "Müəllimin dərsləri arasında %(gap)s saat boşluq"),
        }
    else:
        notes = {
            "new": pgettext(_CTX, "Qrupun bu gün dərsi yoxdur — yeni gün"),
            "adjacent": pgettext(_CTX, "Qrupun dərsinə bitişik — boşluq yoxdur"),
            "pair": pgettext(_CTX, "Qrupun digər həftədəki dərsi ilə eyni saat"),
            "gap": pgettext(_CTX, "Qrupun dərsləri arasında %(gap)s saat boşluq"),
        }
    return notes[kind] % {"gap": gap} if kind == "gap" else notes[kind]


def _rank_key(cell, *, days, other_days, shift):
    """Kiçik = yaxşı: otaq problemi yox → qrupun növbəsi → yüklü gün deyil → yığcam gün (boşluqsuz) → erkən saat."""
    primary = days.get(cell["weekday"], set())
    cost, _kind = _day_cost(primary, cell["lesson_no"])
    other_cost, _other = _day_cost(other_days.get(cell["weekday"], set()), cell["lesson_no"])
    return (
        {STATUS_FREE: 0, STATUS_ROOM: 1}.get(cell["status"], 2),
        bool(shift) and cell["shift"] != shift,
        len(primary) >= DAY_OVERLOAD,
        cost,
        other_cost,
        cell["lesson_no"],
        cell["weekday"],
    )


def _room_issue(context, rooms, sizes, *, weekday, period, room, room_building, building):
    """Müəllim + qrup boş olan xananın OTAQ problemi (mətn) və ``building`` daxilində uyğun boş otaq sayı."""
    partners = context.partners(weekday, period["start"], period["end"])
    busy = context.busy_rooms(weekday, period["start"], period["end"], [slot.pk for slot in partners])
    stream = next((slot for slot in partners if slot.room), None)
    if room and stream is not None and not context.buildings.holds(room, room_building, stream):
        stream_room = room_label(stream.room, context.buildings.of_slot(stream))
        return (
            pgettext(_CTX, "Axın mühazirəsi %(room)s otağındadır — eyni otaq seçilməlidir.") % {"room": stream_room},
            0,
        )
    if room and busy.holds(room, room_building):
        return pgettext(_CTX, "%(room)s otağı bu saatda tutulub.") % {"room": room_label(room, room_building)}, 0
    size = _joint_size(context, sizes, partners)
    home = campus.normalize_unit_name(building)
    free = [
        r
        for r in rooms
        if not busy.holders(r)
        and room_fits(r, size) is not False
        and (not home or campus.normalize_unit_name(r["building"]) == home)
    ]
    if rooms and not room and stream is None and not free:
        return pgettext(_CTX, "Bu saatda qrupa uyğun boş otaq yoxdur."), 0
    return "", len(free)


def _joint_size(context, sizes, partners) -> int:
    own = sizes.get(str(context.group_id), 0)
    seen = {str(context.group_id)}
    total = own
    for slot in partners:
        key = str(slot.offering.group_id)
        if key not in seen:
            seen.add(key)
            total += sizes.get(key, 0)
    return total


def scope_visible(actor, organization):
    """Toqquşan dərsin redaktorun əhatəsində olub-olmadığı.

    Sürətli yol — BİR sorğu: əhatə qruplarının id-ləri (48 xana × onlarla açılış üçün hər açılışa ayrıca icazə
    sorğusu getməsin). Review 2026-10-17: yalnız sərt ``scoped_groups`` kafedranın öz fənninin başqa qrupdakı
    dərsini «əhatədən kənar» sayırdı, saxlama-öncəsi yoxlama (``schedule_editor.scope_filter``) isə əhatədə — indi
    əhatə qrupunda OLMAYAN dərs üçün açılış səviyyəsində ``can_manage_offering`` (açılış üzrə keşlə) soruşulur.
    Fail-closed: əhatədə deyilsə səbəb minimal açıqlama ilə gəlir."""
    if actor is None:
        return None
    from apps.registrar import schedule_manage
    from apps.registrar.schedule_editor import scope_filter

    ids = {str(pk) for pk in schedule_manage.scoped_groups(actor, organization).values_list("pk", flat=True)}
    by_offering = scope_filter(actor, organization)
    return lambda slot: str(slot.offering.group_id) in ids or by_offering(slot)


def plan(
    *,
    organization,
    group,
    period_id,
    teacher_id=None,
    subject_id=None,
    kind=SlotKind.LECTURE,
    week_type=WeekType.ALL,
    offering_id=None,
    exclude_ids=(),
    mode=MODE_BOTH,
    weekday=None,
    time_slot="",
    room="",
    building="",
    room_building=None,
    visible=None,
) -> dict:
    """«Uyğun vaxtlar» paneli + seçilmiş vaxt üçün otaq tövsiyəsi (bax modul başlığı).

    ``building`` — dialoqda SEÇİLMİŞ korpus (boşdursa qrupun korpusu): otaqlar ona görə sıralanır.
    ``room_building`` — seçilmiş OTAĞIN korpusu (verilməyibsə ``building``)."""
    mode = mode if mode in MODES else MODE_BOTH
    rooms = load_rooms(organization)
    index = BuildingIndex(organization, rooms=rooms)
    context = _Plan(
        organization=organization,
        group=group,
        teacher_id=teacher_id,
        period_id=period_id,
        subject_id=subject_id,
        kind=kind,
        week_type=week_type,
        offering_id=offering_id,
        exclude=exclude_ids,
        buildings=index,
    )
    periods = schedule_grid.lesson_periods(organization)
    buildings = index.buildings
    room_building = index.canonical(room, building if room_building is None else room_building)
    only_building = campus.match_building(buildings, building)
    home = campus.default_building_for_group(organization, group)
    home = campus.match_building(buildings, home) or home
    building = only_building or home
    partner_offerings = {slot.offering_id for slot in context.mine if not context.is_group(slot)}
    group_ids = {context.group_id} | {slot.offering.group_id for slot in context.mine if not context.is_group(slot)}
    sizes = group_sizes(organization, group_ids, {offering_id, *partner_offerings})

    cells = []
    for day, _label in schedule_grid.TEACHING_WEEKDAYS:
        for period in periods:
            found = context.clashes(day, period, visible)
            teacher_busy = any(row["kind"] == schedule_conflicts.KIND_TEACHER for row in found)
            group_busy = any(row["kind"] == schedule_conflicts.KIND_GROUP for row in found)
            issue, free_rooms = ("", 0)
            if not teacher_busy and not group_busy:
                issue, free_rooms = _room_issue(
                    context,
                    rooms,
                    sizes,
                    weekday=day,
                    period=period,
                    room=room,
                    room_building=room_building,
                    building=building,
                )
            status = _status(teacher_busy, group_busy, issue)
            cells.append(
                {
                    "weekday": day,
                    "lesson_no": period["no"],
                    "time_slot": period["key"],
                    "shift": period["shift"],
                    "status": status,
                    "suggested": _suggested(mode, status),
                    "reasons": [row["message"] for row in found] + ([issue] if issue else []),
                    "free_rooms": free_rooms,
                }
            )

    owner = MODE_TEACHER if mode == MODE_TEACHER else MODE_GROUP
    days = context.day_lessons(owner)
    other_days = context.day_lessons(MODE_GROUP if owner == MODE_TEACHER else MODE_TEACHER)
    shift = context.dominant_shift()
    ranked = sorted(
        (cell for cell in cells if cell["suggested"]),
        key=lambda cell: _rank_key(cell, days=days, other_days=other_days, shift=shift),
    )
    by_no = {row["no"]: row for row in periods}
    labels = dict(schedule_grid.TEACHING_WEEKDAYS)
    top = []
    for rank, cell in enumerate(ranked[:TOP_LIMIT], start=1):
        cell["rank"] = rank
        period = by_no[cell["lesson_no"]]
        cost, kind_ = _day_cost(days.get(cell["weekday"], set()), cell["lesson_no"])
        top.append(
            {
                "weekday": cell["weekday"],
                "weekday_label": str(labels.get(cell["weekday"], "")),
                "time_slot": cell["time_slot"],
                "start_time": period["start_text"],
                "end_time": period["end_text"],
                "status": cell["status"],
                "note": _day_note(owner, kind_, cost),
                "shift_label": str(schedule_grid.SHIFT_LABELS.get(cell["shift"], "")),
            }
        )

    return {
        "mode": mode,
        "week_type": context.week_type,
        "has_teacher": bool(context.teacher_id),
        "days": [
            {"weekday": num, "label": str(label), "short": str(SHORT_DAYS.get(num, label))}
            for num, label in schedule_grid.TEACHING_WEEKDAYS
        ],
        "periods": [
            {"no": row["no"], "key": row["key"], "start_time": row["start_text"], "end_time": row["end_text"]}
            for row in periods
        ],
        "cells": cells,
        "top": top,
        "campus": home,
        "campus_selected": building,
        "group_size": sizes.get(str(context.group_id), 0),
        "rooms": _rooms_for_time(
            context,
            rooms,
            sizes,
            periods,
            weekday,
            time_slot,
            room=room,
            room_building=room_building,
            building=building,
            only_building=only_building,
        ),
    }


def _rooms_for_time(context, rooms, sizes, periods, weekday, time_slot, **chosen):
    """Seçilmiş gün + saat üçün otaq tövsiyəsi — vaxt seçilməyibsə ``None``."""
    period = next((row for row in periods if row["key"] == time_slot), None)
    try:
        weekday = int(weekday or 0)
    except (TypeError, ValueError):
        weekday = 0
    if period is None or not 1 <= weekday <= 7:
        return None
    result = _rooms_at(context, rooms, sizes, weekday, period["start"], period["end"], **chosen)
    return {**result, "time_slot": period["key"]}


def _rooms_at(context, rooms, sizes, weekday, start, end, *, room, room_building, building, only_building):
    """Bu vaxtda boş (sıralanmış) və tutulmuş (kim tutub) otaqlar."""
    partners = context.partners(weekday, start, end)
    shared = {slot.pk for slot in partners}
    held = [
        row.pk
        for row in context.room_rows.get(weekday, ())
        if row.pk not in shared and overlaps(row, weekday, start, end, context.week_type)
    ]
    holders = slot_holders(held)
    shared |= foreign_slots(context.organization, context.group_id, holders)
    busy = context.busy_rooms(weekday, start, end, shared)
    size = _joint_size(context, sizes, partners)
    stream = next((slot for slot in partners if slot.room), None)
    ranked = rank_rooms(
        rooms,
        busy=busy,
        size=size,
        building=building,
        kind=context.kind,
        current=room,
        current_building=room_building,
        only_building=only_building,
        shared=(lambda label, place: context.buildings.holds(label, place, stream)) if stream is not None else None,
    )
    ranked.update(
        {
            "taken": taken_rooms(rooms, busy=busy, holders=holders),
            "weekday": weekday,
            "size": size,
            "joint_groups": sorted({slot.offering.group.name for slot in partners if slot.offering.group_id}),
            "stream_room": stream.room if stream is not None else "",
            "stream_building": context.buildings.of_slot(stream) if stream is not None else "",
            "current_busy": busy.holds(room, room_building),
        }
    )
    return ranked


def free_rooms_for(*, organization, offering, cleaned, teacher_id=None, exclude_id=None, buildings=None) -> dict:
    """Otaq toqquşmasında (saxlama / köçürmə) təklif olunan boş otaqlar: ``{"rows": [...], "elsewhere": bool}``.

    ``cleaned`` — ``schedule_editor.parse_cell`` nəticəsi. Toqquşan otağın korpusu əvvəl gəlir."""
    rooms = load_rooms(organization)
    index = buildings or BuildingIndex(organization, rooms=rooms)
    context = _Plan(
        organization=organization,
        group=offering.group,
        teacher_id=teacher_id or offering.instructor_id,
        period_id=offering.period_id,
        subject_id=offering.subject_id,
        kind=cleaned["kind"],
        week_type=cleaned["week_type"],
        offering_id=None if offering._state.adding else offering.pk,
        exclude=(exclude_id,),
        buildings=index,
    )
    start, end = cleaned["start_time"], cleaned["end_time"]
    partners = context.partners(cleaned["weekday"], start, end)
    sizes = group_sizes(
        organization,
        {offering.group_id, *(slot.offering.group_id for slot in partners)},
        {context.offering_id, *(slot.offering_id for slot in partners)},
    )
    room_building = cleaned.get("room_building", "")
    result = _rooms_at(
        context,
        rooms,
        sizes,
        cleaned["weekday"],
        start,
        end,
        room=cleaned["room"],
        room_building=room_building,
        building=room_building or campus.default_building_for_group(organization, offering.group),
        only_building=room_building,
    )
    return {"rows": result["free"], "elsewhere": result["free_elsewhere"]}


__all__ = [
    "MODES",
    "MODE_BOTH",
    "MODE_GROUP",
    "MODE_TEACHER",
    "STATUS_BOTH",
    "STATUS_FREE",
    "STATUS_GROUP",
    "STATUS_ROOM",
    "STATUS_TEACHER",
    "free_rooms_for",
    "group_sizes",
    "load_rooms",
    "plan",
    "rank_rooms",
    "scope_visible",
]
