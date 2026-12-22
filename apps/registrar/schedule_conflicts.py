"""Cədvəl konflikt mühərriki + boş hüceyrə tövsiyəsi (SERVER AVTORİTETDİR).

──────────────────────────────────────────────────────────────────────────────
NƏYİ HƏLL EDİR (sahibin tələbi, 2026-09-09)
──────────────────────────────────────────────────────────────────────────────
«Əgər həmin vaxtda müəllimin başqa yerdə dərsi varsa yazsın ki, müəllimin filan
saatda filan qrupa dərsi var və göstərsin» + «proqram tövsiyə versin ki səhər
yaxud günorta növbəsinə uyğun hara boşdursa orada ola bilər».

Köhnə ``schedule.find_conflict`` yalnız BİRİNCİ toqquşan slotu qaytarırdı və
səbəbi sonradan təxmin edirdi (``conflict_reason``). Redaktorun ehtiyacı fərqli:
bir hərəkət eyni anda müəllimi DƏ, otağı DA tuta bilər, və istifadəçi hər ikisini
görməlidir. Ona görə burada BÜTÜN toqquşmalar növü ilə birlikdə qaytarılır və
UI yalnız serverin dediyini göstərir (klient heç nə hesablamır).

QAYDALAR
--------
* vaxt ARALIĞI kəsişməsi (yalnız eyni `start_time` deyil);
* üst/alt həftə: ``ALL`` hər ikisi ilə, ``ODD``/``EVEN`` yalnız özü və ``ALL``
  ilə toqquşur (``odd`` və ``even`` bir-birinə mane olmur);
* PARKLANMIŞ (``is_parked``) və yumşaq silinmiş slotlar heç bir hesabatda
  iştirak etmir — onlar cədvəldə deyil;
* müəllim/otaq yoxlaması TENANT genişliyindədir (başqa fakültənin dərsi də
  müəllimi tutur), qrup yoxlaması isə təbii olaraq qrupun özündədir;
* müəllim = slotun EFFEKTİV müəllimi (2026-09-25): ``ScheduleSlot.instructor``,
  boşdursa jurnal sahibi — seminarı aparan assistentin toqquşması da tutulur
  (``schedule.effective_instructor_id``); id-lər mətn kimi müqayisə olunur
  (JSON-dan gələn ``"12"`` ilə bazadakı ``12`` eyni müəllimdir);
* ``schedule.find_conflict`` ilə EYNİ iki qayda (2026-09-25, 4e0b986d-nin redaktora
  çatmayan hissəsi): (1) ``period_id`` verilibsə yalnız EYNİ semestrin slotları —
  keçən semestrin silinməmiş cədvəli bu semestrin saatını bloklamır (dövr yoxdursa
  köhnə davranış); (2) birləşmiş mühazirə (axın): eyni effektiv müəllim + eyni fənn +
  EYNİ növ (2026-10-25-dən birgə məşğələ də) + eyni (və ya boş) otaq, qruplar FƏRQLİ → toqquşma deyil
  (generatorun dərc etdiyi axınlar redaktorda «müəllim toqquşması» görünürdü);
  qrup toqquşması HƏMİŞƏ toqquşmadır (``schedule.is_joint_lecture``);
* PARALEL ALT QRUP (2026-10-14): EYNİ açılışın iki məşğələ/laboratoriya slotu eyni saatda,
  FƏRQLİ effektiv müəllimlərlə — qrup yarıya bölünüb (alt qruplar) paralel oturur; bu, qrup
  toqquşması deyil (müəllim və otaq yoxlaması yenə işləyir). ``offering_id`` verilməyibsə qayda
  işləmir (köhnə davranış). 2026-10-25: EYNİ fənn ailəsinin səviyyə variantları da (``subject_family``:
  «Xarici dil-1(elementary)» / «…(intermediate)») — qrup səviyyəyə görə bölünüb (``subject_id`` lazımdır);
* ƏHATƏDƏN KƏNAR toqquşma (2026-10-14): ``visible(slot)`` False qaytaran slot (redaktorun
  ``schedule.manage`` əhatəsindən kənar — başqa fakültə/kafedra) MİNİMAL açıqlama ilə qaytarılır:
  yalnız «fənn · qrup» (müəllim adı, otaq, slot id-si YOX) və ``can_force=False`` — onu parklamaq
  olmaz. Qrup toqquşması da (əhatədə olarsa) səbəblə məcburi keçilir — toqquşan dərs parklanır (sahib
  2026-11-07: «müəllim ya da qrup tərəfdən … başqa xana dolu olsa da məcbur edərək, səbəb yazaraq keçid olsun»);
* OTAQ = AD + KORPUS (sahib 2026-12-23): eyni adlı otaq bir neçə korpusda ola bilər — müqayisə
  ``schedule_buildings.BuildingIndex.same_room`` ilədir, korpusu bilinməyən köhnə sətir ehtiyatla eyni otaq sayılır.
  Otaq toqquşmasının mətni otağı tutan BÜTÜN qrupları və müəllimi göstərir (əhatədən kənar dərsdə də).
"""

from __future__ import annotations

import re
from collections import namedtuple

from django.core.exceptions import ValidationError
from django.db.models import Q
from django.utils.translation import pgettext

from apps.registrar.foreign_parallel import foreign_ids, foreign_parallel
from apps.registrar.models import ScheduleSlot, SlotKind, WeekType
from apps.registrar.schedule_buildings import BuildingIndex, room_label
from apps.registrar.schedule_joint import effective_instructor, effective_instructor_id, is_joint_lecture, same_id
from apps.registrar.schedule_room_text import (
    holder_of,
    merge_holders,
    person_name,
    taken_message,
    week_type_label,
    weekday_label,
)

_CTX = "registrar.schedule_conflicts"

KIND_TEACHER = "teacher"
KIND_GROUP = "group"
KIND_ROOM = "room"

#: Göstəriş sırası — müəllim ən vacibdir (sahibin nümunəsi məhz odur).
KIND_ORDER = (KIND_TEACHER, KIND_GROUP, KIND_ROOM)


def week_types_overlap(a, b) -> bool:
    """Üst və alt həftə bir-birinə mane OLMUR; qalan hər cütlük toqquşur."""
    return not ({a, b} == {WeekType.ODD, WeekType.EVEN})


def time_ranges_overlap(start_a, end_a, start_b, end_b) -> bool:
    return start_a < end_b and start_b < end_a


def _message(kind, slot, *, redacted=False) -> str:
    """Müəllim / qrup toqquşmasının açıq cümləsi (otağınkı — ``schedule_room_text.taken_message``).

    ``redacted`` — əhatədən kənar slot: yalnız «fənn · qrup» açılır."""
    offering = slot.offering
    params = {
        "day": weekday_label(slot.weekday),
        "time": slot.start_time.strftime("%H:%M"),
        "group": getattr(offering.group, "name", "") or pgettext(_CTX, "təyin edilməmiş qrup"),
        "subject": getattr(offering.subject, "code", "") or getattr(offering.subject, "name", "") or "",
    }
    if redacted:
        return pgettext(_CTX, "Müəllimin bu saatda başqa dərsi var: %(subject)s · %(group)s.") % params
    if kind == KIND_TEACHER:
        return pgettext(_CTX, "Müəllimin %(day)s %(time)s-da %(group)s qrupunda dərsi var (%(subject)s).") % params
    return pgettext(_CTX, "Qrupun %(day)s %(time)s-da artıq dərsi var (%(subject)s).") % params


def kind_label(kind) -> str:
    """Növ açarının İSTİFADƏÇİ etiketi — UI-da xam «teacher/group/room» görünməsin."""
    if kind == KIND_TEACHER:
        return pgettext(_CTX, "müəllim")
    if kind == KIND_GROUP:
        return pgettext(_CTX, "qrup")
    return pgettext(_CTX, "auditoriya")


def describe(slot, kind, *, in_scope=True, room_slots=(), buildings=None) -> dict:
    """Konflikt slotunun JSON müqaviləsi — UI açar adları DƏYİŞMƏZ (yalnız əlavə olunur).

    ``in_scope=False`` — redaktorun əhatəsindən kənar slot: minimal açıqlama (bax modul başlığı); otaq
    toqquşmasında müəllimin adı yenə görünür — «otaq kim üçün tutulub» (sahib 2026-12-23).
    ``room_slots`` — otağı eyni vaxtda tutan bütün dərslər (axının hər qrupu); ``holders`` ondan yığılır."""
    offering = slot.offering
    is_room = kind == KIND_ROOM
    building, holders = "", []
    if is_room or in_scope:
        building = buildings.of_slot(slot) if buildings else getattr(slot, "room_building", "")
    if is_room:
        holders = merge_holders(holder_of(row) for row in (room_slots or (slot,)))
    return {
        "kind": kind,
        "kind_label": kind_label(kind),
        "slot_id": str(slot.pk) if in_scope else "",
        "message": (
            taken_message(slot, holders, building=building) if is_room else _message(kind, slot, redacted=not in_scope)
        ),
        "subject_code": getattr(offering.subject, "code", "") or "",
        "subject_name": getattr(offering.subject, "name", "") or "",
        "group": getattr(offering.group, "name", "") or "",
        "instructor": person_name(effective_instructor(slot)) if in_scope or is_room else "",
        "room": (slot.room or "") if in_scope or is_room else "",
        "room_building": building,
        "holders": holders,
        "weekday": slot.weekday,
        "weekday_label": weekday_label(slot.weekday),
        "start_time": slot.start_time.strftime("%H:%M"),
        "end_time": slot.end_time.strftime("%H:%M"),
        "week_type": slot.week_type,
        "week_type_label": week_type_label(slot.week_type),
        "in_scope": bool(in_scope),
        "can_force": bool(in_scope),
    }


def subject_family(name) -> str:
    """Fənnin «ailəsi» — mötərizədəki səviyyə / variant atılır: «Xarici dil-1(elementary)» = «Xarici dil-1»."""
    return re.sub(r"\s*\(.*$", "", str(name or "")).strip().lower()


def is_parallel_subgroup(*, offering_id, kind, teacher_id, slot, family=None) -> bool:
    """Qrupun PARALEL məşğələ/laboratoriyası (alt qruplar), FƏRQLİ müəllimlə — qrup toqquşması deyil.

    * EYNİ açılış (qrup yarıya bölünüb, 2026-10-14);
    * EYNİ fənn ailəsinin səviyyə variantı (2026-10-25: xarici dil «elementary / pre-intermediate /
      intermediate» — qrupun tələbələri səviyyəyə görə eyni saatda fərqli müəllimlərdə oturur). ``family`` —
      yerləşdirilən fənnin ailəsi (mətn və ya onu qaytaran callable — yalnız lazım olanda hesablanır)."""
    if not (
        kind
        and kind != SlotKind.LECTURE
        and slot.kind != SlotKind.LECTURE
        and teacher_id
        and not same_id(teacher_id, effective_instructor_id(slot))
    ):
        return False
    if offering_id and same_id(offering_id, slot.offering_id):
        return True
    if family is None:
        return False
    own = family() if callable(family) else family
    return bool(own) and own == subject_family(getattr(slot.offering.subject, "name", ""))


def live_slots(organization, *, weekday=None, period_id=None):
    """Cədvəldə HƏQİQƏTƏN duran slotlar (silinməmiş + parklanmamış); ``period_id`` — yalnız o semestr."""
    queryset = ScheduleSlot.objects.filter(organization=organization, is_parked=False)
    if weekday is not None:
        queryset = queryset.filter(weekday=weekday)
    if period_id:
        queryset = queryset.filter(offering__period_id=period_id)
    return queryset.select_related(
        "offering", "offering__subject", "offering__group", "offering__instructor", "instructor"
    )


#: Otaq məşğulluğu üçün yüngül sətir (PERF-1 F-07, 2026-10-17): ``_busy_rooms`` / otaq toqquşması
#: yalnız bu sahələri oxuyur — bütün semestr üçün tam model obyekti qurulmur.
RoomRow = namedtuple("RoomRow", "pk weekday start_time end_time week_type room room_building")


def _sql_pk(field, value):
    """Süzgəc üçün pk dəyəri; yararsız id (``"abc"``) ``None`` — Python müqayisəsi onsuz da tutmur."""
    if not value:
        return None
    try:
        return field.target_field.to_python(value)
    except (ValidationError, TypeError, ValueError):
        return None


def owner_slots(organization, *, period_id=None, group_id=None, instructor_id=None) -> list:
    """Yalnız qrupun VƏ YA (effektiv) müəllimin canlı slotları — tam obyekt (``live_slots`` ilə eyni).

    SQL süzgəci üst-çoxluqdur; dəqiq seçim ``same_id`` ilə Python-da (``detect`` ilə EYNİ müqayisə),
    ona görə nəticə «bütün slotları yüklə + Python-da süz» ilə eynidir, sadəcə semestrin qalanı yüklənmir."""
    group_pk = _sql_pk(ScheduleSlot._meta.get_field("offering").related_model._meta.get_field("group"), group_id)
    teacher_pk = _sql_pk(ScheduleSlot._meta.get_field("instructor"), instructor_id)
    conditions = []
    if group_pk is not None:
        conditions.append(Q(offering__group_id=group_pk))
    if teacher_pk is not None:
        conditions.append(Q(instructor_id=teacher_pk) | Q(instructor__isnull=True, offering__instructor_id=teacher_pk))
    if not conditions:
        return []
    condition = conditions[0] if len(conditions) == 1 else conditions[0] | conditions[1]
    return [
        slot
        for slot in live_slots(organization, period_id=period_id).filter(condition)
        if same_id(group_id, slot.offering.group_id) or same_id(instructor_id, effective_instructor_id(slot))
    ]


def room_rows(organization, *, period_id=None, exclude_ids=()) -> list:
    """Otağı yazılmış canlı slotlar — yüngül :data:`RoomRow` (bir ``values_list`` sorğusu)."""
    excluded = {str(value) for value in (exclude_ids or ()) if value}
    queryset = ScheduleSlot.objects.filter(organization=organization, is_parked=False).exclude(room="")
    if period_id:
        queryset = queryset.filter(offering__period_id=period_id)
    return [RoomRow(*row) for row in queryset.values_list(*RoomRow._fields) if str(row[0]) not in excluded]


def _room_taken(rows, *, weekday, start_time, end_time, week_type, room, room_building, buildings) -> bool:
    return any(
        row.weekday == weekday
        and time_ranges_overlap(start_time, end_time, row.start_time, row.end_time)
        and week_types_overlap(week_type, row.week_type)
        and buildings.holds(room, room_building, row)
        for row in rows
    )


def detect(
    *,
    organization,
    weekday,
    start_time,
    end_time,
    week_type,
    room="",
    group_id=None,
    instructor_id=None,
    exclude_ids=(),
    candidates=None,
    period_id=None,
    subject_id=None,
    kind=None,
    offering_id=None,
    visible=None,
    subject_name=None,
    room_building="",
    buildings=None,
) -> list[dict]:
    """Bu yerləşdirmənin BÜTÜN toqquşmaları — növ + açıq mətn ilə.

    ``subject_name`` — :func:`subject_name_lookup` nəticəsi (çoxlu xana üçün TƏK sorğu); verilməyibsə yaradılır.

    ``candidates`` verilsə baza sorğusu təkrarlanmır (tövsiyə mühərriki eyni
    slot dəstini onlarla hüceyrə üçün yenidən istifadə edir).

    ``period_id`` — yerləşdirilən açılışın semestri (yalnız o semestrin slotları; boşdursa
    köhnə davranış); ``subject_id`` + ``kind`` — axın qaydası üçün (verilməyibsə qayda
    işləmir, köhnə davranış); ``offering_id`` — paralel alt qrup qaydası üçün; ``visible`` —
    ``callable(slot) -> bool`` (redaktorun əhatəsi; False = minimal açıqlama). Bax modul başlığı.

    ``room_building`` — otağın korpusu (boşdursa reyestrdən müəyyən edilir); ``buildings`` — hazır
    ``BuildingIndex`` (çoxlu xana üçün bir dəfə yüklənir), verilməyibsə yaradılır və yalnız lazım olanda yüklənir.
    """
    excluded = {str(value) for value in (exclude_ids or ()) if value}
    buildings = buildings or BuildingIndex(organization)
    rows = candidates if candidates is not None else live_slots(organization, weekday=weekday, period_id=period_id)

    if subject_name is None:
        subject_name = subject_name_lookup(subject_id)

    def family() -> str:
        return subject_family(subject_name())

    found: dict = {}
    room_slots = []
    foreign = foreign_ids(organization) if group_id else frozenset()  # sorğu sayı slotlardan asılı olmasın
    for slot in rows:
        if slot.weekday != weekday or str(slot.pk) in excluded:
            continue
        if period_id and not same_id(period_id, slot.offering.period_id):
            continue
        if not time_ranges_overlap(start_time, end_time, slot.start_time, slot.end_time):
            continue
        if not week_types_overlap(week_type, slot.week_type):
            continue
        same_group = same_id(group_id, slot.offering.group_id) and not is_parallel_subgroup(
            offering_id=offering_id, kind=kind, teacher_id=instructor_id, slot=slot, family=family
        )
        if not same_group and is_joint_lecture(
            kind=kind,
            subject_id=subject_id,
            teacher_id=instructor_id,
            room=room,
            slot=slot,
            subject_name=subject_name,
            building=room_building,
            buildings=buildings,
        ):
            continue
        if not same_group and foreign_parallel(organization, group_id, slot, ids=foreign):  # əcnəbi (2026-11-25)
            continue
        if same_id(instructor_id, effective_instructor_id(slot)):
            found.setdefault(KIND_TEACHER, slot)
        if same_group:
            found.setdefault(KIND_GROUP, slot)
        if buildings.holds(room, room_building, slot):
            found.setdefault(KIND_ROOM, slot)
            room_slots.append(slot)
    result = [
        describe(
            found[key],
            key,
            in_scope=visible is None or bool(visible(found[key])),
            room_slots=room_slots,
            buildings=buildings,
        )
        for key in KIND_ORDER
        if key in found
    ]
    for row in result:
        if row["kind"] == KIND_TEACHER:
            hint = patok_hint(
                found[KIND_TEACHER],
                kind=kind,
                subject_id=subject_id,
                name=subject_name,
                room=room if row["in_scope"] else "",
                building=room_building,
                buildings=buildings,
            )
            row["message"] = f"{row['message']} {hint}".strip()
    return result


def subject_name_lookup(subject_id):
    """Yerləşdirilən fənnin adı — callable, ilk çağırışda bir sorğu, sonra yaddaşdan (patok/ailə qaydası)."""
    memo: dict = {}

    def lookup() -> str:
        if "name" not in memo:
            from apps.registrar.models import Subject

            name = Subject.objects.filter(pk=subject_id).values_list("name", flat=True).first() if subject_id else ""
            memo["name"] = name or ""
        return memo["name"]

    return lookup


def patok_hint(slot, *, kind, subject_id, name, room, building="", buildings=None) -> str:
    """Müəllim toqquşması patoka (axına) NİYƏ çevrilmədi — istifadəçiyə açıq səbəb (sahib 2026-11-11).

    Patok = eyni müəllim + eyni fənn (və ya adı eyni dublikat) + eyni növ + eyni/boş otaq, qruplar fərqli
    (``schedule.is_joint_lecture``). Fənn fərqlidirsə izah yoxdur — bu, həqiqi toqquşmadır. ``room`` boşdursa
    otaq izahı verilmir (əhatədən kənar slotun otağı açılmır)."""
    from apps.registrar.subject_duplicates import same_subject_name

    if not kind or not (
        same_id(subject_id, slot.offering.subject_id) or same_subject_name(name(), slot.offering.subject.name)
    ):
        return ""
    if kind != slot.kind:
        return pgettext(_CTX, "Patok (birgə dərs) yalnız eyni dərs növü üçündür: orada %(kind)s keçirilir.") % {
            "kind": slot.get_kind_display()
        }
    buildings = buildings or BuildingIndex(slot.organization)
    if (room or "").strip() and (slot.room or "").strip() and not buildings.holds(room, building, slot):
        return pgettext(
            _CTX,
            "Bu, eyni fənnin patokudursa auditoriya eyni olmalıdır (%(room)s) və ya auditoriyanı boş saxlayın.",
        ) % {"room": room_label(slot.room, buildings.of_slot(slot))}
    return ""


# ── Tövsiyə: hara boşdur ─────────────────────────────────────────────────────


def _day_load(rows, weekday, group_id, instructor_id):
    """Həmin gün qrupun/müəllimin neçə dərsi var (sıxlıq üçün)."""
    total = 0
    for slot in rows:
        if slot.weekday != weekday:
            continue
        if same_id(group_id, slot.offering.group_id) or same_id(instructor_id, effective_instructor_id(slot)):
            total += 1
    return total


def suggest(
    *,
    organization,
    group_id=None,
    instructor_id=None,
    week_type=WeekType.ALL,
    room="",
    shift="",
    exclude_ids=(),
    weekdays=None,
    limit=8,
    period_id=None,
    subject_id=None,
    kind=None,
    offering_id=None,
    room_building="",
    buildings=None,
) -> list[dict]:
    """Həm müəllimin, həm qrupun BOŞ olduğu hüceyrələr — sıralanmış.

    Sahibin tələbi: «proqram tövsiyə versin ki səhər yaxud günorta növbəsinə
    uyğun hara boşdursa orada ola bilər». ``shift`` verilibsə yalnız həmin
    növbənin saatlarına baxılır. ``period_id`` / ``subject_id`` / ``kind`` —
    :func:`detect` ilə eyni (semestr süzgəci + axın qaydası).

    Sıralama (kiçik bal = yaxşı): əvvəlcə HƏMİN GÜN artıq dərsi olan günlər
    (tələbə üçün «bir dərs üçün gəlmək» pisdir), sonra günün erkən saatları.
    """
    from apps.registrar import schedule_grid

    weekdays = weekdays or schedule_grid.TEACHING_WEEKDAYS
    # PERF-1 F-07: tam obyekt yalnız qrupun/müəllimin slotları üçün; qalan slotlar yalnız OTAQ
    # toqquşması verə bilər (axın/paralel qayda müəllim/qrup tələb edir) — onlar yüngül sətirdir.
    rows = owner_slots(organization, period_id=period_id, group_id=group_id, instructor_id=instructor_id)
    buildings = buildings or BuildingIndex(organization)
    mine_ids = {str(slot.pk) for slot in rows}
    others = (
        [
            row
            for row in room_rows(organization, period_id=period_id, exclude_ids=exclude_ids)
            if str(row.pk) not in mine_ids
        ]
        if (room or "").strip()
        else []
    )
    periods = [row for row in schedule_grid.lesson_periods(organization) if not shift or row["shift"] == shift]

    name = subject_name_lookup(subject_id)
    out = []
    for weekday, day_label in weekdays:
        load = _day_load(rows, weekday, group_id, instructor_id)
        for period in periods:
            if others and _room_taken(
                others,
                weekday=weekday,
                start_time=period["start"],
                end_time=period["end"],
                week_type=week_type,
                room=room,
                room_building=room_building,
                buildings=buildings,
            ):
                continue
            clashes = detect(
                organization=organization,
                weekday=weekday,
                start_time=period["start"],
                end_time=period["end"],
                week_type=week_type,
                room=room,
                group_id=group_id,
                instructor_id=instructor_id,
                exclude_ids=exclude_ids,
                candidates=rows,
                period_id=period_id,
                subject_id=subject_id,
                kind=kind,
                offering_id=offering_id,
                subject_name=name,
                room_building=room_building,
                buildings=buildings,
            )
            if clashes:
                continue
            out.append(
                {
                    "weekday": weekday,
                    "weekday_label": str(day_label),
                    "lesson_no": period["no"],
                    "time_slot": period["key"],
                    "start_time": period["start_text"],
                    "end_time": period["end_text"],
                    "shift": period["shift"],
                    "shift_label": str(schedule_grid.SHIFT_LABELS.get(period["shift"], "")),
                    "day_load": load,
                    "score": (0 if load else 1, period["no"], weekday),
                }
            )
    out.sort(key=lambda row: row["score"])
    for row in out:
        row.pop("score", None)
    return out[: max(1, int(limit or 8))]


__all__ = [
    "KIND_GROUP",
    "kind_label",
    "KIND_ORDER",
    "KIND_ROOM",
    "KIND_TEACHER",
    "describe",
    "detect",
    "is_parallel_subgroup",
    "subject_family",
    "live_slots",
    "suggest",
    "time_ranges_overlap",
    "week_types_overlap",
]
