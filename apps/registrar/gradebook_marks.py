"""Jurnal xanası (``LessonMark``) yazısı + qayıb sayğacı — ``gradebook``-un davamı.

``gradebook.py`` modul-ölçü büdcəsinə görə bölünüb (``gradebook_components`` /
``gradebook_lessons`` ilə eyni nümunə). Bütün ictimai adlar ``gradebook``-dan
re-eksport olunur — çağıranlar üçün API dəyişməyib.

TUTUM 2026-10-06 — yazı redaktə olunan xanalara MÜTƏNASİBDİR
──────────────────────────────────────────────────────────
Əvvəl hər grid yazısı (müəllim bir dərs günündə bir neçə xananı dəyişir)
açılışın BÜTÜN dərslərini və BÜTÜN işarələrini yükləyir, xananı xana-xana
yazır (mövcud xanaya 2 sorğu: kimlik SELECT + UPDATE) və hər toxunulmuş
qeydiyyat üçün qayıb saatını ayrıca hesablayırdı (2 sorğu). 25 xanalıq yazı
97 sorğu idi, 40 dərslik kursda 1 140 xana sətri yüklənirdi. İndi:

* oxu HƏDƏFLİDİR — yalnız göndərilən dərslər / qeydiyyatlar / xanalar
  (açılışa aidlik eyni süzgəclə qalır: başqa açılışın id-si heç vaxt tapılmır);
* yazı TOPLUDUR — yeni xanalar bir ``INSERT``, dəyişənlər bir ``UPDATE``;
  dəyişməyən (grid-in geri göndərdiyi) xana yenidən yazılmır;
* qayıb sayğacı TOPLUDUR (:func:`recompute_absence_hours_many`) — yalnız
  toxunulmuş qeydiyyatlar, bir aqreqat + bir ``UPDATE``.

Qaydalar dəyişməyib: kilidli jurnal, açılış ``FOR UPDATE`` kilidi (yarış),
rəsmi düzəlişli xana kilidi, xana pəncərəsi (DB trigger də qoruyur), yeni
işarə yalnız dərs günündə (+ gecikmiş yazı günləri, aktivləşdirmə pəncərəsi), bal yalnız seminar/lab-da (0..10, səhv dəyər
yazılmır), audit sətri, bildirişlər (``on_commit``), qayıb həddi keçidləri.

XANA KİLİDİ (sahib 2026-10-25): müəllimin yazdığı xana İLK yazılışdan ``journal.mark_edit_minutes`` (defolt 15)
sonra, köçürülmüş xana (``entered_by`` boş) isə həmişə kilidlidir (:func:`journal_edit_windows.mark_lock_reason`).
SAHİB 2026-10-26: kilid yalnız q/b və bala düşür — balsız i/e xanası pəncərədən sonra (köçürülmüş olsa da) YENİ
qeyd kimi dəyişir (:class:`~journal_edit_windows.EntryRule`; müddət bitibsə ``LOCK_ENTRY``), kilid saatı yenidən
başlayır (``created_at`` = dəyişiklik anı).
SAHİB 2026-11-21: balsız i/e də öz müddətindən (``journal.presence_edit_minutes``, defolt 1 gün; ilk yazılışdan,
köçürülmüş də) sonra donur — ``LOCK_PRESENCE`` (açar ``journal.presence_lock_enabled`` söndürülüdə 2026-10-26 qaydası).
SAHİB 2026-12-07 (:mod:`~apps.registrar.journal_cell_locks`): q/b yazılışdan 15 dəq., bal dərs sonuna kimi, i/e 24
saat, boş «—» xana dərsdən sonra 24 saat; müəllim dəyəri dəyişəndə ``created_at`` sıfırlanır (dəyərin yazılış anı).
Kilidli xanaya FƏRQLİ dəyər gəlsə yazılmır və ``report=True`` cavabında ``locked`` (say) + ``locked_reason``
(«RİM-ə müraciət edib təqdimat yazın» mətni) qayıdır — view avtomatik yadda saxlamada 409 verir. Grid-in geri
göndərdiyi DƏYİŞMƏYƏN dəyər kilid sayılmır. Toplu doldurma kilidli xanaya toxunmur (o, yalnız-oxu render olunur).
"""

from __future__ import annotations

import uuid
from contextlib import nullcontext
from decimal import Decimal

from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone

from apps.registrar import final_results_store, grade_audit, journal_cell_locks
from apps.registrar import journal_cleared_cells as cleared_cells
from apps.registrar import journal_edit_windows
from apps.registrar import journal_mark_version as mark_version
from apps.registrar import journal_write_race, lab_groups, rim_cell_locks, semester_start
from apps.registrar.journal_late_change import backdate as late_backdate
from apps.registrar.journal_late_change import block_reason as late_block_reason
from apps.registrar.journal_late_change import check as late_check
from apps.registrar.journal_late_change import fresh as late_fresh
from apps.registrar.journal_late_change import note as late_note
from apps.registrar.models import AttendanceStatus, Enrollment, Lesson, LessonMark
from core.rls import journal_unlock

#: Toplu INSERT/UPDATE partiyası — 555 tələbəli açılışda «hamısını göstər»
#: rejimində bir neçə min xana da bir neçə sorğuda gedir.
_BULK_BATCH = 500
_MARK_UPDATE_FIELDS = ["status", "score", "entered_by", "updated_at"]


def _as_uuid(value):
    """Grid açarı → UUID; yararsız / boş dəyər ``None`` (əvvəlki ``str`` müqayisəsi ilə eyni sərtlik)."""
    if isinstance(value, uuid.UUID):
        return value
    if value is None:
        return None
    text = str(value)
    try:
        parsed = uuid.UUID(text)
    except (TypeError, ValueError, AttributeError):
        return None
    return parsed if str(parsed) == text else None


def _requested_cells(entries) -> dict:
    """``{(lesson_id, enrollment_id): entry}`` — eyni xana iki dəfə gəlsə sonuncusu qalır."""
    cells: dict = {}
    for entry in entries or []:
        lesson_id = _as_uuid(entry.get("lesson_id"))
        enrollment_id = _as_uuid(entry.get("enrollment_id"))
        if lesson_id is None or enrollment_id is None:
            continue
        cells[(lesson_id, enrollment_id)] = entry
    return cells


def _load_targets(offering, cells):
    """Yalnız göndərilən xanaların dərsləri / qeydiyyatları / mövcud işarələri (3 hədəfli sorğu)."""
    lesson_ids = {key[0] for key in cells}
    enrollment_ids = {key[1] for key in cells}
    # Açılışa aidlik eyni süzgəcdədir — başqa açılışın / təşkilatın id-si tapılmır.
    # «Passiv» dərsə (sahib 2026-11-14) xana yazılmır — tapılmır, ötürülür.
    lessons = {
        lesson.id: lesson for lesson in Lesson.objects.filter(offering=offering, id__in=lesson_ids, is_passive=False)
    }
    enrollments = {
        enrollment.id: enrollment
        for enrollment in Enrollment.objects.filter(
            offering=offering, status=Enrollment.Status.ENROLLED, id__in=enrollment_ids
        ).select_related("student")
    }
    existing = {}
    if lessons and enrollments:
        existing = {
            (mark.lesson_id, mark.enrollment_id): mark
            for mark in LessonMark.objects.filter(lesson_id__in=list(lessons), enrollment_id__in=list(enrollments))
        }
    return lessons, enrollments, existing


def _corrected_mark_ids(existing) -> set:
    """Rəsmi (sənədli) düzəliş almış xanalar — müəllim DƏYİŞƏ BİLMƏZ (yalnız yeni rəsmi düzəliş)."""
    if not existing:
        return set()
    from .models import JournalCorrection

    return set(
        JournalCorrection.objects.filter(
            lesson_mark_id__in=[mark.pk for mark in existing.values()], reversal__isnull=True
        ).values_list("lesson_mark_id", flat=True)
    )


@transaction.atomic
def save_marks(
    *,
    offering,
    entries,
    by_user=None,
    enforce_day=True,
    report=False,
    request=None,
    full_edit=False,
    full_reason="",
    override_locks=False,
    lock_info=False,
):
    """Persist attendance/score cells for an offering (bulk, from the grid).

    ``entries``: iterable of ``{"lesson_id", "enrollment_id", "status", "score"}``.
    Each cell is validated against the offering's own lessons/enrollments
    (cross-offering/tenant injection rejected), honours the per-mark edit window
    (locked cells are skipped) and the lesson type (lecture cells never store a
    score). Blocked entirely when the journal is locked. Returns cells written.
    ``enforce_day=False`` YALNIZ seed/test/backfill üçündür — HTTP qatı heç vaxt ötürmür; dərs günü,
    gecikmiş yazı günləri (``journal.late_entry_days``) və aktivləşdirmə pəncərəsini keçir.
    ``report=True`` → ``{"written", "rejected"}`` (yazılmayan xanaların sayı ilə;
    çağıran istifadəçiyə xəbərdarlıq göstərir — bax P3-10); vaxt qaydası xananı saxlayıbsa
    əlavə ``blocked`` (say) + ``blocked_reason`` (istifadəçi mətni).

    ``full_edit`` — «Data bərpası» rejimi (``journal_full_edit``; çağıran aktorun hüququnu yoxlayıb): bağlı jurnal,
    xana kilidi (15 dəq. / köçürülmüş / yazma müddəti) və yeni qeyd qaydası keçilir, ``status="clear"`` xananı
    silir. Qapını keçən hər xana ``full_reason`` (təmizlənmiş səbəb) tələb edir — yoxdursa yazılmır və nəticədə
    ``reason_required`` (say) qayıdır; yazılanlar səbəblə ayrıca audit sətrinə düşür. Sənədli düzəlişli və üzrlü
    xana bu rejimdə də kilidlidir.

    ``override_locks`` (sahib 2026-11-27: «əvvəlki tarixdə yazılmış i/e-ni, balı ancaq və ancaq RİM rəhbəri və RİM
    işçisi dəyişə bilər») — çağıran ``journal_full_edit.rim_override`` ilə yoxlayıb. YALNIZ bu halda data bərpası
    KİLİDLİ mövcud xananı dəyişir / təmizləyir; müəllimin data bərpası boş xanaya yazır, kilidli xana kilidli qalır.
    """
    from apps.registrar import gradebook
    from apps.registrar import journal_notifications as jn
    from apps.registrar.gradebook_lessons import parse_lesson_score
    from apps.registrar.journal_full_edit import CLEAR

    if by_user is not None:
        # Tələbə + heyət rolu (sahib 2026-11-08): öz / öz qrupunun jurnalına bal yazmaq — 403 + audit.
        from apps.organizations.public import guard_self_conflict

        guard_self_conflict(
            by_user,
            offering.organization,
            action="registrar.save_marks",
            request=request,
            offering_id=offering.pk,
            group_id=offering.group_id,
            cached_only=True,
        )
    # Codex audit §14 (2026-09-13): «oxu → yaz» naxışı. Açılış sətri `FOR UPDATE`
    # ilə kilidlənir — eyni açılışın yazıları tranzaksiya səviyyəsində ardıcıllaşır
    # (kilid sırası: açılış → qeydiyyat → xana; bax `correction_target_locks`).
    type(offering).objects.select_for_update().filter(pk=offering.pk).exists()
    journal_locked = gradebook.journal_is_locked(offering)  # kiliddən SONRA: növbədə ikən RİM bağlaya bilər
    if journal_locked and not full_edit:
        return journal_write_race.closed_answer(entries, report)

    cells = _requested_cells(entries)
    lessons, enrollments, existing = _load_targets(offering, cells) if cells else ({}, {}, {})
    corrected_ids = _corrected_mark_ids(existing)
    revived = cleared_cells.revived(offering, cells, existing)  # RİM boşaldıb, köhnə nüsxə gec gəlir
    written = rejected = missing = 0
    touched: dict = {}
    prior_hours: dict = {}  # bildiriş keçidləri üçün yazıdan ƏVVƏLKİ qayıb saatları
    audit_changes = []
    watch_changes = []
    notify_events = []
    to_create = []
    to_update = []
    to_reopen = []
    now = timezone.now()
    # Yeni qeyd qaydası (dərs günü + gecikmiş yazı günləri + aktivləşdirmə pəncərəsi) — bir dəfə qurulur.
    entry_rule = journal_edit_windows.EntryRule.current(now=now) if enforce_day else None
    blocked, blocked_reason = 0, ""
    locked, locked_reason = 0, ""
    lock_window = journal_edit_windows.mark_edit_window()
    presence_window = journal_edit_windows.presence_edit_window()  # i/e müddəti (sahib 2026-11-21); söndürülü — None
    backdated_window = journal_edit_windows.backdated_edit_window()  # keçmiş tarixli dərs (sahib 2026-12-08)
    by_user_id = getattr(by_user, "pk", None)  # aşağıda (QA I/B6): RİM-in yazdığını yalnız RİM dəyişir
    rim_ids = rim_cell_locks.admin_mark_ids(offering, existing.values(), actor_id=by_user_id)
    reason_cells = {}  # «Data bərpası»: qapını keçməli, amma səbəbsiz gələn xanalar (açar → dərs tarixi)
    # Vərəqin gördüyü dəyər bazadakından fərqlidir — yazılmır (journal_mark_version); klientə bazadakı dəyər (I/B3).
    conflict_cells = {}
    unchanged = 0  # bazadakı ilə EYNİ dəyər (təkrar göndəriş) — yazılmır, «yazılmadı» da sayılmır (sahib 2026-12-08)
    full_changes, to_clear, unlock_db = [], [], False
    refused = journal_cell_locks.Refusals(now=now)  # yazılmayan xana səssiz itmir: klientə səbəb, RİM-ə audit
    for (lesson_id, enrollment_id), entry in cells.items():
        lesson = lessons.get(lesson_id)
        enrollment = enrollments.get(enrollment_id)
        if lesson is None or enrollment is None:
            missing += 1  # dərs silinib / passivdir və ya tələbə siyahıdan çıxıb
            continue
        mark = existing.get((lesson.id, enrollment.id))
        clearing = entry.get("status") == CLEAR
        if (lesson_id, enrollment_id) in revived or not cleared_cells.accepts(mark, entry, by_user_id):
            if mark is not None and not clearing and not _differs(mark, entry, lesson):
                unchanged += 1  # göndərilən dəyər onsuz da bazadakıdır (cavabı itən sorğunun təkrarı) — problem deyil
                continue
            conflict_cells[f"{lesson.id}__{enrollment.id}"] = journal_cell_locks.mark_value(mark)
            continue
        if clearing and (mark is None or not full_edit):
            continue  # «təmizlə» yalnız data bərpası rejimində və yalnız mövcud xanada
        if (
            not clearing
            and semester_start.before_start(offering, lesson.date)
            and (mark is None or _differs(mark, entry, lesson))
        ):
            blocked += 1  # sahib 2026-11-14: semestrdən əvvəlki dərsə xana yazılmır (data bərpası da keçmir)
            blocked_reason = blocked_reason or semester_start.mark_message(semester_start.period_start(offering))
            refused.add(lesson, enrollment, mark, entry, "semester", message=blocked_reason)
            continue
        if not clearing and not lab_groups.applies(lesson, enrollment):
            rejected += refused.reject(lesson, enrollment, mark, entry)  # başqa lab qrupunun dərsi (sahib 2026-11-06)
            continue
        if (
            mark is not None
            and mark.score is not None
            and not gradebook.lesson_allows_score(lesson)
            and not clearing
            and entry.get("score") not in (None, "")
            and parse_lesson_score(entry.get("score")) != mark.score
        ):
            rejected += refused.reject(
                lesson, enrollment, mark, entry
            )  # unsupported replacement ≠ erase the old number
            continue
        lock, rim_lock, moment = "", False, late_fresh(mark, entry, lesson, now=now)  # gec çatanın seçilmə anı
        reopened = False  # pəncərədən kənar balsız i/e — dəyişikliyi YENİ qeyd kimi yazılır (sahib 2026-10-26)
        if mark is not None and (mark.pk in corrected_ids or (full_edit and mark.status == AttendanceStatus.EXCUSED)):
            lock = journal_edit_windows.LOCK_CORRECTED  # rəsmi düzəlişli / üzrlü xana — müəllim üçün kilidli
        elif mark is not None and mark.pk in rim_ids:  # RİM yazısı (I/B6) — yalnız RİM data bərpasında dəyişir
            lock, rim_lock = journal_edit_windows.LOCK_CORRECTED, True
        elif mark is not None:
            reopened = journal_edit_windows.reopens_presence(mark, now=now, window=lock_window)
            entry_open = entry_rule.allows(lesson) if (reopened and entry_rule is not None) else True
            lock, moment = late_check(
                mark,
                entry,
                now=now,
                actor_id=by_user_id,
                lesson=lesson,
                window=lock_window,
                presence_window=presence_window,
                backdated_window=backdated_window,
                entry_open=entry_open,
                unsupported_score=mark.score is not None and not gradebook.lesson_allows_score(lesson),
            )
        bypass = journal_locked  # bağlı jurnalda hər yazı data bərpasıdır
        if lock:
            # Kilidli xana yazılmır. Grid-in geri göndərdiyi EYNİ dəyər səssiz keçir; fərqli dəyər — kilid cavabı.
            if not (clearing or _differs(mark, entry, lesson)):
                unchanged += 1
                continue
            if not (full_edit and override_locks) or (lock == journal_edit_windows.LOCK_CORRECTED and not rim_lock):
                locked += 1
                locked_reason = locked_reason or refused.add(lesson, enrollment, mark, entry, lock)
                continue
            bypass = True
        if mark_version.unversioned(entry, mark, full_edit and override_locks) and (
            clearing or _differs(mark, entry, lesson)
        ):
            conflict_cells[f"{lesson.id}__{enrollment.id}"] = journal_cell_locks.mark_value(mark)
            continue
        if entry_rule is not None and mark is None:
            reason = late_block_reason(entry_rule, lesson, moment)
            if reason and (not full_edit or lesson.date > entry_rule.today):  # gələcək dərs — səbəblə də yox
                blocked += 1
                blocked_reason = blocked_reason or reason
                refused.add(lesson, enrollment, mark, entry, refused.entry_code(entry_rule, lesson), message=reason)
                continue
            bypass = bypass or bool(reason)
        bypass = bypass or clearing
        if bypass and not clearing and mark is not None and not _differs(mark, entry, lesson):
            unchanged += 1
            continue  # dəyişməyən (geri göndərilən) xana — səbəb tələb olunmur
        if bypass and not full_reason:
            reason_cells[f"{lesson.id}__{enrollment.id}"] = lesson.date
            continue
        if clearing:
            to_clear.append(mark)
            old = grade_audit.mark_repr(mark.status, mark.score)
            full_changes.append(_change(enrollment, lesson, old, "—") | cleared_cells.tag(lesson, enrollment))
            watch_changes.append((lesson, enrollment, old, "—"))
            touched.setdefault(enrollment.id, enrollment)
            prior_hours.setdefault(enrollment.id, enrollment.absence_hours)
            written += 1
            continue

        status = entry.get("status")
        if status not in (AttendanceStatus.PRESENT, AttendanceStatus.ABSENT):
            status = AttendanceStatus.PRESENT
        score = None
        if (
            status != AttendanceStatus.ABSENT
            and gradebook.lesson_allows_score(lesson)
            and entry.get("score") not in (None, "")
        ):
            # Seminar/lab balı: tam ədəd, 0..10. Qayıb tələbəyə bal yazılmır —
            # «q/b + 8 bal» xanası mümkün idi (QA 2026-09-05 JOURNAL-TEACHER-09).
            score = parse_lesson_score(entry.get("score"))
            if score is None:
                # Səhv dəyər SƏSSİZ 0-a çevrilmir — xana toxunulmadan qalır (P3-10).
                rejected += refused.reject(lesson, enrollment, mark, entry)
                continue
        elif status != AttendanceStatus.ABSENT and "score" not in entry and mark is not None:
            # Bal sahəsi ümumiyyətlə GÖNDƏRİLMƏYİB (``score`` açarı yoxdur — məs. mühazirə kimi açılmış köhnə
            # vərəq) — mövcud bal saxlanır (sahib 2026-12-02). Boş sahə ("") / ``score=None`` — «bal yoxdur».
            score = mark.score

        old_status = mark.status if mark is not None else None
        old_score = mark.score if mark is not None else None
        old = grade_audit.mark_repr(old_status, old_score) if mark is not None else None
        new = grade_audit.mark_repr(status, score)
        if mark is None:
            to_create.append(
                LessonMark(
                    organization_id=offering.organization_id,
                    lesson=lesson,
                    enrollment=enrollment,
                    status=status,
                    score=score,
                    entered_by=by_user,
                )
            )
        elif mark.status != status or mark.score != score or (mark.entered_by_id is None and not reopened):
            # Dəyişməyən xana yenidən yazılmır; köçürülmüş açıq i/e də eyni dəyərlə «sahib» dəyişmir.
            # Sahib 2026-12-07: müəllimin YENİ dəyəri öz saatını alır (10:14-də yazılan q/b 10:29-dək) — RİM / data
            # bərpası yazısı saatı sıfırlamır (müəllimə pəncərə açılmasın).
            value_reopen = not reopened and not bypass and (mark.status != status or mark.score != score)
            if value_reopen and entry_rule is not None and not entry_rule.allows(lesson):
                # Təhlükəsizlik auditi 2026-12-12 (JOURNAL-04): dərsin yazı müddəti (dərs günü + gecikmə günləri)
                # bitəndən sonra dəyişən dəyər saatı YENİDƏN başlatmır — əks halda q/b → i/e → q/b … zənciri köhnə
                # xananı RİM-siz sonsuz açıq saxlayırdı. Dəyişiklik qəbul olunur, kilid köhnə saatla gəlir.
                value_reopen = False
            reopened = reopened or value_reopen
            mark.status = status
            mark.score = score
            mark.entered_by = by_user
            mark.updated_at = now  # bulk_update `auto_now`-u özü yeniləmir
            if reopened:
                # Dəyişən dəyər YENİ qeyddir — kilid saatı bu andan başlayır (sahib 2026-12-07; DB trigger-i 0133).
                mark.created_at = moment
                to_reopen.append(mark)
            else:
                to_update.append(mark)
            unlock_db = unlock_db or bypass or moment != now
        if old != new:
            # Data bərpası ilə yazılan xana səbəbli ayrıca audit sətrinə düşür (adi yazı — əvvəlki sətrə).
            change = _change(enrollment, lesson, old or "—", new) | late_note(moment, now)
            (full_changes if bypass else audit_changes).append(change)
            watch_changes.append((lesson, enrollment, old or "—", new))
            # Tələbə bildirişləri: q/b qeydi və yeni/dəyişmiş bal.
            if status == AttendanceStatus.ABSENT and old_status != AttendanceStatus.ABSENT:
                notify_events.append({"enrollment": enrollment, "kind": jn.EVENT_ABSENT, "lesson": lesson})
            if score is not None and score != old_score:
                notify_events.append({"enrollment": enrollment, "kind": jn.EVENT_SCORE, "score": score})
        if enrollment.id not in touched:
            touched[enrollment.id] = enrollment
            prior_hours[enrollment.id] = enrollment.absence_hours
        written += 1

    journal_write_race.keep_last_choice(cells, existing, corrected_ids | rim_ids)
    if to_create:
        LessonMark.objects.bulk_create(to_create, batch_size=_BULK_BATCH)
        late_backdate(to_create, cells, now=now)
    # Data bərpası köhnə xananı dəyişirsə DB trigger-i (15 dəq.) rəsmi yolla keçilir — sənədli düzəliş kimi.
    with journal_unlock() if unlock_db else nullcontext():
        if to_update:
            LessonMark.objects.bulk_update(to_update, _MARK_UPDATE_FIELDS, batch_size=_BULK_BATCH)
        if to_reopen:
            LessonMark.objects.bulk_update(to_reopen, [*_MARK_UPDATE_FIELDS, "created_at"], batch_size=_BULK_BATCH)
    if to_clear:
        LessonMark.objects.filter(pk__in=[mark.pk for mark in to_clear]).delete()
    final_results_store.touch_enrollments(touched)

    # Keep the denormalised Enrollment.absence_hours (used by the "Fənlərim"
    # exam-eligibility badge) in sync with the journal — the single source of truth.
    new_hours = recompute_absence_hours_many(touched.values())
    allowed = None  # açılış həddi YALNIZ sayğac artanda lazımdır (1–2 sorğu)
    for enrollment in touched.values():
        prev = Decimal(prior_hours.get(enrollment.id, 0))
        cur = Decimal(new_hours[enrollment.id])
        if cur <= prev:
            continue
        if allowed is None:
            # Məxrəc açılışın BÜTÜN dərsləridir — `lesson_hours` boşdursa tək SUM aqreqatı.
            allowed = gradebook._allowed_absence_hours(offering, None)
        if allowed <= 0:
            break
        warn_at = allowed * gradebook._WARN_RATIO
        if prev <= allowed < cur:
            notify_events.append({"enrollment": enrollment, "kind": jn.EVENT_BARRED})
        elif prev < warn_at <= cur <= allowed:
            notify_events.append(
                {"enrollment": enrollment, "kind": jn.EVENT_LIMIT_WARNING, "hours": new_hours[enrollment.id]}
            )

    # `request` → audit sətrinə «kim impersonasiya edib» möhürü (sahib qərarı).
    grade_audit.log_grade_changes(
        offering=offering, by_user=by_user, kind="mark", changes=audit_changes, request=request
    )
    if full_changes:
        from apps.registrar import journal_full_edit

        journal_full_edit.log(
            offering=offering,
            by_user=by_user,
            reason=full_reason,
            action="marks",
            changes=full_changes,
            request=request,
        )

    refused.log(offering=offering, by_user=by_user, request=request)
    if watch_changes:
        from core.journal_events import journal_cells_changed

        journal_cells_changed.send(
            sender=LessonMark, offering=offering, actor=by_user, changes=watch_changes, request=request
        )
    if notify_events:
        transaction.on_commit(lambda: jn.send_journal_events(offering=offering, events=notify_events))
    if not report:
        return written
    result = {"written": written, "rejected": rejected}
    if blocked:
        # Açar yalnız qayda xananı saxlayanda var (çağıranlar köhnə ``{"written", "rejected"}`` formasını gözləyir).
        result.update(blocked=blocked, blocked_reason=blocked_reason)
    if missing:
        result["missing"] = missing
    if locked:
        result.update(locked=locked, locked_reason=locked_reason)
    if refused.cells:
        result["locked_cells"] = refused.cells
    if lock_info:  # sahib 2026-12-18: yazılmış / dəyişməz təkrar xananın yeni kilid anı (grid vaxtında bağlasın)
        result["cell_locks"] = journal_cell_locks.reply(
            cells, existing, lessons, to_create, to_clear, refused, conflict_cells
        )
    if reason_cells:
        result.update(reason_required=len(reason_cells), reason_cells=reason_cells)
    if conflict_cells:
        result.update(conflict=len(conflict_cells), conflict_cells=list(conflict_cells), conflict_values=conflict_cells)
    if unchanged:
        result["unchanged"] = unchanged
    return result


def _change(enrollment, lesson, old, new) -> dict:
    return {
        "student": grade_audit.student_label(enrollment),
        "item": f"{lesson.date} · {lesson.get_kind_display()}",
        "old": old,
        "new": new,
    }


def _differs(mark, entry, lesson) -> bool:
    """Gələn dəyər kilidli xananın saxlanmış dəyərindən fərqlidirmi (status və ya bal)."""
    from apps.registrar import gradebook
    from apps.registrar.gradebook_lessons import parse_lesson_score

    status = entry.get("status")
    if status not in (AttendanceStatus.PRESENT, AttendanceStatus.ABSENT):
        status = AttendanceStatus.PRESENT
    if status != mark.status:
        return True
    if "score" not in entry:
        return False  # bal sahəsi göndərilməyib — mövcud bal saxlanır (yuxarıdakı qayda)
    raw = entry.get("score")
    if not gradebook.lesson_allows_score(lesson):
        # A lecture form has no score input. Omission must not turn a stored
        # legacy number (including zero) into empty. Explicit RIM clear/change
        # still follows the existing full-edit reason and audit gates.
        return mark.score is not None and raw not in (None, "") and parse_lesson_score(raw) != mark.score
    if status == AttendanceStatus.ABSENT or not gradebook.lesson_allows_score(lesson) or raw in (None, ""):
        score = None
    else:
        score = parse_lesson_score(raw)
    return score != mark.score


def recompute_absence_hours_many(enrollments) -> dict:
    """``{enrollment_id: saat}`` — bir neçə qeydiyyatın qayıb saatı TOPLU (sətir sayından asılı deyil).

    Sorğular: 1 aqreqat (öz q/b xanaları və dəqiq keçid) + əvvəlki qeydiyyat varsa
    birləşmə köçürməsi (:func:`guest_merge.carry_over_map`, 2 toplu) + dəyişən
    sayğaclar üçün 1 toplu ``UPDATE``. Qayda :func:`recompute_absence_hours` ilə
    birə-birdir (o, bunu tək sətirlə çağırır). Üzrlü güzəştlər bir toplu
    sorğuda çıxılır; tarixi mənbənin hədəf sayğacı da yenilənir.
    """
    from apps.registrar import guest_merge

    enrollments = [enrollment for enrollment in enrollments if enrollment is not None]
    if not enrollments:
        return {}
    # Historical source-cell changes also refresh their active target counter.
    # Use raw cells + credits below, never a predecessor's cached counter.
    from .enrollment_history import annotate_predecessor, predecessors

    by_id = {row.pk: row for row in enrollments}
    pending = list(enrollments)
    while pending:
        successor_ids = {
            row.superseded_by_id for row in pending if row.superseded_by_id and row.superseded_by_id not in by_id
        }
        pending = (
            list(
                Enrollment.objects.filter(
                    pk__in=predecessors()
                    .filter(pk__in=[row.pk for row in pending], superseded_by_id__in=successor_ids)
                    .values("superseded_by_id"),
                    organization_id__in={row.organization_id for row in pending},
                )
            )
            if successor_ids
            else []
        )
        by_id.update((row.pk, row) for row in pending)
    enrollments = list(by_id.values())
    # The existing own-hours aggregate also detects history: ordinary writes
    # retain one SELECT, including rows with no marks.
    aggregates = (
        annotate_predecessor(Enrollment.objects.filter(pk__in=by_id))
        .annotate(own_hours=Sum("lesson_marks__lesson__hours", filter=Q(lesson_marks__status=AttendanceStatus.ABSENT)))
        .values_list("pk", "own_hours", "has_exact_predecessor")
    )
    own = {}
    carry_ids = []
    for enrollment_id, hours, has_history in aggregates:
        own[enrollment_id] = hours
        if has_history:
            carry_ids.append(enrollment_id)
    carried = guest_merge.carry_over_map(carry_ids, with_entry_score=False) if carry_ids else {}

    from .absence_credit_read import credit_hours_map, effective_hours

    credits = credit_hours_map([row.pk for row in enrollments])
    result: dict = {}
    changed = []
    for enrollment in enrollments:
        summary = carried.get(enrollment.pk)
        hours = int(own.get(enrollment.pk) or 0) + (int(summary["absence_hours"]) if summary else 0)
        hours = effective_hours(hours, credits.get(enrollment.pk))
        result[enrollment.pk] = hours
        if enrollment.absence_hours != hours:
            enrollment.absence_hours = hours
            changed.append(enrollment)
    if changed:
        Enrollment.objects.bulk_update(changed, ["absence_hours"], batch_size=_BULK_BATCH)
        final_results_store.touch_enrollments([enrollment.pk for enrollment in changed])
    return result


def recompute_absence_hours(*, enrollment):
    """Recompute Enrollment.absence_hours from the student's lesson marks (qb).

    ALT QRUP BİRLƏŞMƏSİ: tələbə öz jurnalından azad edilib bura köçürülübsə,
    əvvəlki jurnalda yığdığı qayıb saatı da ÜSTƏGƏLdir — 25% buraxılış həddi
    dərsə yox, FƏNNƏ + SEMESTRƏ aiddir, birləşmə onu sıfırlamamalıdır
    (bax :mod:`apps.registrar.guest_merge`). Adi sətirlərdə ƏLAVƏ SORĞU OLMUR.
    """
    return recompute_absence_hours_many([enrollment])[enrollment.pk]
