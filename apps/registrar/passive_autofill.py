"""Fənnin RƏSMİ saatına qədər «Passiv» dərslərin AVTOMATİK doldurulması (sahib 2026-12-05).

Sahib: «müəllim jurnal dərslərini yazıb öz maksimum saatına çatandan sonra sistem qalan saatı fənnin rəsmi saatına
qədər “Passiv” saatlarla özü doldursun — tarixləri semestrin əvvəlindən götürsün, bayram / qeyri-iş günlərini keçsin,
həm müəllimin, həm qrupun boş olduğu günləri seçsin (cədvəldə toqquşma olmasın), həftədə 2–3 dəfə, lazım olsa çox.
Avtomatik olsun ki, cəmlər tam çıxsın.»

HƏDƏFLƏR — dərs yükü modulundan (``register_passive_targets``; ``workload`` öz ``ready()``-sində qeydiyyatdan keçirir):
növ üzrə ``{"plan": müəllimin jurnal saatı, "official": fənnin rəsmi saatı, "teacher_id": növün müəllimi}`` (bir qrup).

HESAB (növ üzrə, bir tələbə üçün — lab / seminar alt qrupları ``lab_groups.per_student_hours`` qaydası ilə):
* ``counted`` — keçirilmiş SAYILAN (passiv olmayan) saat; ``manual`` — müəllimin əl ilə açdığı passiv saat;
  ``auto`` — sistemin əvvəl yaratdığı passiv saat (``Lesson.auto_passive``).
* Müəllim öz saatına ÇATIB (rəsmi saatı olan bütün növlərdə ``counted ≥ plan``) → hədəf avto-saat
  ``official − counted − manual`` (mənfi deyil). Çatmayıbsa yeni dərs YARADILMIR, yalnız artıq olan avto-dərs
  (rəsmi saat azalıb və s.) silinir.
* ``plan = 0`` olan növ (müəllimin o növdə yükü yoxdur — patok tərəfdaşı və s.) TOXUNULMUR.

İNTENSİV KURS (sahib 2026-12-06): qrupsuz intensiv jurnal da doldurulur — hədəf intensiv sətrindəndir (``plan`` =
intensivin saatı, ``official`` = fənnin adi saatı). Fərqlər: hədəfdə ``lab`` YOXDURSA (köhnə intensiv sətir — rəsmi lab
saatı yazılmayıb) laboratoriya dərsi seminar saatına sayılır; ``lab`` hədəfi varsa (2026-12-10, dialoqun «Laboratoriya»
sətri) adi jurnal kimi ayrıca sayılır; intensivdə saatı 0 olan növ də (məs. yalnız seminar keçilib) fənnin adi saatına qədər passiv dolur; tarixlər semestrin əvvəlindən intensivin SON (sayılan) DƏRS GÜNÜNƏ qədərdir; məşğulluq qrupun yox, kursun
TƏLƏBƏLƏRİNİN (qeydiyyatları + öz qrupları) və müəllimin cədvəlindən oxunur (:class:`.passive_autofill_calendar.BusyMap`).

TƏHLÜKƏSİZLİK
* Yalnız ``auto_passive`` dərslər yaradılır / silinir; müəllimin dərslərinə, qeydlərinə (i/e, q/b, bal) toxunulmur
  (passiv dərsdə xana yoxdur). Kilidli jurnal, dil səviyyə kohortu — keçilir.
* İdempotent: təkrar çağırış eyni vəziyyətdə heç nə etmir. ``dry_run`` — yalnız plan (``passive_autofill`` əmri).
* Hər real dəyişiklik auditə yazılır (``registrar.passive_autofill``) və jurnalın «Dəyişiklik tarixçəsi»nə düşür.

TƏTİK: dərs yaradılanda / dəyişəndə (``post_save``) və silinəndə (``delete_lesson``) — commit-dən SONRA, açılış başına bir
dəfə) və rəsmi saat dəyişəndə (``workload`` → :func:`schedule`). Açar: ``journal.passive_autofill``.
"""

from __future__ import annotations

import contextvars
import functools
import logging

from django.conf import settings
from django.db import transaction
from django.utils import translation
from django.utils.translation import pgettext

from core import academic_rules
from core.audit import log_action
from core.constants import AuditAction

from . import grade_audit
from .models import CourseOffering, Lesson, LessonMark
from .passive_autofill_calendar import BusyMap, pick_slots, working_days

logger = logging.getLogger(__name__)

_CTX = "registrar.passive_autofill"
KINDS = ("lecture", "seminar", "lab")
PAIR_HOURS = 2
_PROVIDERS: list = []
#: Avto-doldurma öz dərslərini yaradanda ``post_save`` tətiyi susur (özünü yenidən çağırmasın).
_APPLYING = contextvars.ContextVar("ems_passive_autofill_applying", default=False)


def register_passive_targets(provider) -> None:
    """``provider(offering) -> {növ: {"plan", "official", "teacher_id"}}`` — dərs yükü modulu qoşur."""
    if provider not in _PROVIDERS:
        _PROVIDERS.append(provider)


def targets_for(offering) -> dict:
    for provider in _PROVIDERS:
        result = provider(offering) or {}
        if result:
            return result
    return {}


def auto_topic() -> str:
    return pgettext(_CTX, "Passiv saat (avtomatik)")


@functools.lru_cache(maxsize=1)
def _auto_topics() -> frozenset:
    """Avtomatik mövzunun bütün dillərdəki mətni (dərs hansı dildə yaradılıbsa)."""
    topics = set()
    for code, _name in settings.LANGUAGES:
        with translation.override(code):
            topics.add(auto_topic())
    return frozenset(topics)


def touched_by_person(lessons) -> set:
    """Avtomatik passiv dərslərdən insanın toxunduqları: qeydi, öz mövzusu və ya otağı olanlar (sahib 2026-12-23).

    Belə dərs avtomatik SİLİNMİR və əllə açılmış passiv kimi sayılır. Yeni redaktə ``auto_passive``-i özü söndürür
    (``gradebook_lessons.update_lesson``); bu yoxlama əvvəl redaktə olunmuşları da qoruyur."""
    autos = [lesson for lesson in lessons if lesson.auto_passive]
    if not autos:
        return set()
    marked = set(LessonMark.objects.filter(lesson__in=[x.pk for x in autos]).values_list("lesson_id", flat=True))
    return {x.pk for x in autos if x.pk in marked or x.room_id or (x.topic.strip() and x.topic not in _auto_topics())}


def _hours_by_kind(lessons) -> dict:
    from .lab_groups import per_student_hours

    return {kind: per_student_hours([lesson for lesson in lessons if lesson.kind == kind]) for kind in KINDS}


def _student_hours(lessons) -> dict:
    """Passiv dərslərin TƏLƏBƏ BAŞINA saatı (alt qruplar paralel sayılır — :func:`per_student_hours` qaydası)."""
    from types import SimpleNamespace

    return _hours_by_kind(
        [
            SimpleNamespace(
                kind=x.kind, hours=x.hours, lab_group=x.lab_group, seminar_group=x.seminar_group, is_passive=False
            )
            for x in lessons
        ]
    )


def _passive_hours(lessons) -> dict:
    totals = dict.fromkeys(KINDS, 0)
    for lesson in lessons:
        if lesson.kind in totals:
            totals[lesson.kind] += int(lesson.hours or 0)
    return totals


def _skip_reason(offering) -> str:
    from .gradebook import journal_is_locked
    from .passive_lessons import available

    if not offering.is_active:
        return "inactive"
    if not offering.group_id and not offering.is_intensive:
        return "no_group"
    if not available(offering):
        return "language_cohort"
    if journal_is_locked(offering):
        return "locked"
    return ""


def plan_offering(offering, *, today=None) -> dict:
    """Nə ediləcək — ``{"offering_id", "skipped", "kinds": [{kind, plan, official, counted, manual, auto,
    target, add: [(tarix, başlanğıc, son, saat)], remove: [lesson_id]}]}``. Heç nə yazmır."""
    report = {"offering_id": str(offering.pk), "skipped": "", "kinds": []}
    targets = {kind: data for kind, data in targets_for(offering).items() if int(data.get("official") or 0) > 0}
    if not targets:
        report["skipped"] = "no_official_hours"
        return report
    reason = _skip_reason(offering)
    if reason:
        report["skipped"] = reason
        return report
    lessons = list(
        Lesson.objects.filter(organization_id=offering.organization_id, offering=offering).only(
            "kind", "hours", "date", "lab_group", "seminar_group", "is_passive", "auto_passive", "topic", "room"
        )
    )
    own = touched_by_person(lessons)
    autos = [lesson for lesson in lessons if lesson.auto_passive and lesson.pk not in own]
    held = [lesson for lesson in lessons if not lesson.is_passive]
    counted = _hours_by_kind(held)
    manual = _student_hours([x for x in lessons if x.is_passive and (not x.auto_passive or x.pk in own)])
    until = None
    if offering.is_intensive:
        if "lab" not in targets:  # köhnə intensiv sətir (rəsmi lab yoxdur) — lab dərsi seminar saatına sayılır
            counted["seminar"] += counted.pop("lab")
            counted["lab"] = 0
            manual["seminar"] += manual.pop("lab")  # əllə açılmış passiv lab da seminar hədəfindən çıxılır
            manual["lab"] = 0
        until = max((lesson.date for lesson in held), default=None)  # semestrin əvvəlindən son dərs gününə qədər
    auto = _passive_hours(autos)
    # İntensivdə ``plan = 0`` növ də doldurulur (yalnız seminar keçilən intensiv — fənnin mühazirəsi tam passiv olur);
    # adi jurnalda belə növ patok tərəfdaşınındır və toxunulmur. «Çatıb» yoxlaması yalnız saatı olan növlər üzrədir.
    active = {k: d for k, d in targets.items() if int(d.get("plan") or 0) > 0 or offering.is_intensive}
    planned = {k: d for k, d in active.items() if int(d.get("plan") or 0) > 0}
    reached = bool(planned) and all(counted[kind] >= int(data["plan"]) for kind, data in planned.items())
    busy = None
    days = []
    for kind, data in active.items():
        official = int(data["official"])
        target = max(0, official - counted[kind] - manual[kind])
        if not reached:
            target = min(target, auto[kind])  # müəllim hələ yazır — yeni dərs yox, yalnız artığı çıxar
        entry = {
            "kind": kind,
            "plan": int(data["plan"]),
            "official": official,
            "counted": counted[kind],
            "manual": manual[kind],
            "auto": auto[kind],
            "target": target,
            "add": [],
            "remove": [],
        }
        remaining = auto[kind]
        for lesson in sorted((x for x in autos if x.kind == kind), key=lambda x: (x.date, x.pk), reverse=True):
            if remaining <= target:
                break
            entry["remove"].append(str(lesson.pk))  # artıq avto-dərs (ən sonuncudan) — rəsmi saat azalıb və s.
            remaining -= int(lesson.hours or 0)
        missing = target - remaining  # 2 saatlıq silinib 1 saat əskik qalıbsa — 1 saatlıq yenisi
        if missing > 0:
            if busy is None:
                from apps.organizations.public import work_calendar

                teacher_ids = {d.get("teacher_id") for d in active.values()} | {offering.instructor_id}
                busy = BusyMap(offering, teacher_ids, auto_days=[x.date for x in autos])
                days = working_days(offering, work_calendar(offering.organization_id), today=today, until=until)
            count = (missing + PAIR_HOURS - 1) // PAIR_HOURS
            slots = pick_slots(busy, days, count)
            left = missing
            for day, start, end in slots:
                hours = min(PAIR_HOURS, left)
                entry["add"].append((day, start, end, hours))
                left -= hours
            entry["unplaced"] = max(0, left)
        report["kinds"].append(entry)
    return report


def _changed(report) -> bool:
    return any(entry["add"] or entry["remove"] for entry in report["kinds"])


def apply_offering(offering, *, dry_run=False, today=None, trigger="") -> dict:
    """Planı tətbiq edir (``dry_run`` — yalnız plan). Səhv olsa heç nə yazılmır (savepoint)."""
    report = plan_offering(offering, today=today)
    report["dry_run"] = bool(dry_run)
    if dry_run or not _changed(report):
        return report
    from django.contrib.auth import get_user_model

    targets = targets_for(offering)
    teacher_ids = {data.get("teacher_id") for data in targets.values()} - {None, ""}
    teachers = {user.pk: user for user in get_user_model().objects.filter(pk__in=teacher_ids)}
    token = _APPLYING.set(True)
    try:
        _apply(offering, report, targets, teachers, trigger=trigger)
    finally:
        _APPLYING.reset(token)
    return report


def _apply(offering, report, targets, teachers, *, trigger) -> None:
    from .gradebook_lessons import create_lesson

    with transaction.atomic():
        removed = [str(pk) for entry in report["kinds"] for pk in entry["remove"]]
        if removed:
            CourseOffering.objects.select_for_update().filter(pk=offering.pk).exists()
            rows = Lesson.objects.filter(offering=offering, auto_passive=True, is_passive=True, pk__in=removed)
            rows = list(rows.select_for_update(of=("self",)))
            own = touched_by_person(rows)  # plan ilə silinmə arasında redaktə olunubsa / qeyd yazılıbsa qalır
            removed = [str(row.pk) for row in rows if row.pk not in own]
            for entry in report["kinds"]:
                entry["remove"] = [pk for pk in entry["remove"] if str(pk) in removed]
            Lesson.objects.filter(pk__in=removed).delete()
        created = []
        for entry in report["kinds"]:
            teacher_id = targets.get(entry["kind"], {}).get("teacher_id") or offering.instructor_id
            for day, start, end, hours in entry["add"]:
                lesson = create_lesson(
                    offering=offering,
                    date=day,
                    kind=entry["kind"],
                    topic=auto_topic(),
                    hours=hours,
                    start_time=start,
                    end_time=end,
                    instructor=teachers.get(teacher_id),
                    allow_past=True,
                    passive=True,
                )
                created.append(lesson)
        if created:
            Lesson.objects.filter(pk__in=[lesson.pk for lesson in created]).update(auto_passive=True)
        _audit(offering, report, created, removed, trigger=trigger)


def _audit(offering, report, created, removed, *, trigger) -> None:
    summary = {
        entry["kind"]: {
            "official": entry["official"],
            "counted": entry["counted"],
            "manual": entry["manual"],
            "target": entry["target"],
            "added": [f"{day:%d.%m.%Y} {start:%H:%M}" for day, start, _end, _hours in entry["add"]],
            "removed": len(entry["remove"]),
        }
        for entry in report["kinds"]
    }
    log_action(
        AuditAction.UPDATE,
        user=None,
        organization=offering.organization,
        obj=offering,
        new_values={"passive_autofill": summary, "trigger": trigger, "created": [str(x.pk) for x in created]},
        reason="registrar.passive_autofill",
        resource_type="registrar.CourseOffering",
        resource_id=str(offering.pk),
    )
    kind_labels = dict(Lesson._meta.get_field("kind").choices)  # QA 2026-12-19: tarixçədə xam «lecture» görünürdü
    changes = []
    for entry in report["kinds"]:
        kind = str(kind_labels.get(entry["kind"], entry["kind"]))
        for day, _start, _end, hours in entry["add"]:
            changes.append({"student": "—", "item": f"{day} · {kind}", "old": "—", "new": f"passiv {hours} s"})
        if entry["remove"]:
            changes.append({"student": "—", "item": kind, "old": f"{len(entry['remove'])} passiv", "new": "silindi"})
    grade_audit.log_grade_changes(offering=offering, by_user=None, kind="mark", changes=changes)


# ── Tətik ────────────────────────────────────────────────────────────────────


def run(offering_id, *, trigger="") -> dict | None:
    """Commit-dən sonra bir açılış — heç vaxt istifadəçinin əməliyyatını pozmur (xəta loqa düşür)."""
    if not academic_rules.passive_autofill_enabled():
        return None
    try:
        offering = CourseOffering.objects.select_related("period", "organization").filter(pk=offering_id).first()
        if offering is None:
            return None
        return apply_offering(offering, trigger=trigger)
    except Exception:  # noqa: BLE001 — avto-doldurma yan təsirdir
        logger.exception("passive autofill failed for offering %s", offering_id)
        return None


def schedule(offering_ids, *, trigger="") -> None:
    """Commit-dən sonra hər açılış üçün BİR dəfə :func:`run`.

    Təkrar növbə yoxlaması Django-nun gözləyən ``on_commit`` siyahısındandır (geri qaytarılan tranzaksiyanın
    callback-ləri onunla birlikdə atılır — qlobal bayraq qalıb tətiyi susdurmur). Avtokommit rejimində dərhal işləyir.
    """
    connection = transaction.get_connection()
    queued = {getattr(item[1], "ems_passive_offering", None) for item in getattr(connection, "run_on_commit", [])}
    for offering_id in dict.fromkeys(str(pk) for pk in offering_ids if pk):
        if offering_id in queued:
            continue
        callback = functools.partial(run, offering_id, trigger=trigger)
        callback.ems_passive_offering = offering_id
        transaction.on_commit(callback)


def delete_lesson_row(lesson) -> None:
    """``gradebook_lessons.delete_lesson``: müəllimin dərsi silinir — passiv balans commit-dən sonra yoxlanır."""
    if not lesson.auto_passive and not _APPLYING.get():
        schedule([lesson.offering_id], trigger="lesson_deleted")
    lesson.delete()


def lesson_changed(sender, instance, raw=False, **kwargs) -> None:
    """``post_save(Lesson)`` (silinmə — ``gradebook_lessons.delete_lesson``): müəllimin dərsi dəyişdi — açılışın passiv balansı yenidən yoxlanır."""
    if raw or _APPLYING.get() or getattr(instance, "auto_passive", False) or not getattr(instance, "offering_id", None):
        return
    schedule([instance.offering_id], trigger="lesson")


__all__ = [
    "KINDS",
    "apply_offering",
    "delete_lesson_row",
    "lesson_changed",
    "plan_offering",
    "register_passive_targets",
    "run",
    "schedule",
    "targets_for",
]
