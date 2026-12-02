"""2026-12-02: köhnə vərəqlə silinmiş seminar/lab ballarının bərpası (``restore_wiped_scores_20261202``).

Müəllimlər: «qiymət yazmışam, itib». Səbəb (prod-da sübut olunub): köhnə jurnal səhifəsi / ikinci cihaz / bərpa
olunmuş brauzer qaralaması xanaları YENİDƏN göndərib və server yeni dəyərin üstünə köhnəni yazıb — məs. müəllim
16:17–16:20 xanaları bir-bir doldurur («iə → iə 7»), 16:24-də EYNİ müəllimin BİR yazısı 7 xananı «iə N → iə» edir.
Təkrarlanmanın qarşısı ayrıca düzəlişdədir; bu modul İTƏNİ qaytarır.

Mənbə — ``grade_audit.log_grade_changes`` sətirləri (``registrar.grade.mark`` + data bərpası
``registrar.grade.full-edit``; ``resource_id`` = açılış). Audit sabit id saxlamır: xana «tələbə etiketi» +
«<tarix> · <növ>» ilə tanınır (növ bütün dillərdə ``journal_history`` indeksi ilə). Açılışda bu açara TAM BİR xana
uyğun gəlmirsə — qeyri-müəyyən, toxunulmur.

QAYDA (ehtiyatlı) — xana bərpa olunur, əgər:

* ``mark`` yazısında U istifadəçisi xananı «iə N» → «iə» edib (status eyni, bal silinib);
* həmin xananın ƏVVƏLKİ dəyişikliyini də U edib, son 60 dəqiqədə, və o «… → iə N» olub (eyni N);
* silən yazı ≥ 2 xananı birdən dəyişib (köhnə vərəqin toplu yazısı);
* bundan sonra xana auditdə bir daha dəyişməyib və İNDİ də «iştirak, balsız»dır;
* dərs bal daşıyır (seminar/lab, passiv deyil), qeydiyyat aktivdir, xanada rəsmi düzəliş yoxdur, xananın son
  müəllifi hələ də U-dur, jurnal bağlı deyil.

Bərpa: ``score = N`` (status qalır), ``entered_by = U``; audit — data bərpası sətri (``journal_full_edit.log``,
səbəb :data:`REASON`) + ``batch`` sətri (xana id-ləri). Yalnız HESABAT (yazılmır): tək xanalı silinmə
(``review_single``) və eyni formada «qb → iə» geri dönüşü (``review_absent``).

Cari dövr(lər)in (``is_current``) bütün açılışları, Kollec jurnalları xaric. ``undo`` — yalnız həmin ``batch``-ın
xanaları, hələ də bərpa olunmuş dəyərdədirsə. Stdout-a YALNIZ saylar və açılış id + dərs tarixi (şəxs adı yox).
"""

from __future__ import annotations

import datetime as _dt
import re
import secrets
from collections import Counter, defaultdict
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from itertools import groupby

from django.apps import apps as django_apps
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction
from core.rls import journal_unlock

RESOURCE = "registrar.restore_wiped_scores_20261202"
REASON = "Avtomatik bərpa: köhnə vərəqlə silinmiş bal (2026-12-02)"
UNDO_REASON = "Avtomatik bərpanın geri alınması: köhnə vərəqlə silinmiş bal (2026-12-02)"

WINDOW = _dt.timedelta(minutes=60)
MIN_EVENT_CELLS = 2
#: Bir qaçışda çap olunan açılış+tarix sətirlərinin tavanı (qalan sayı ``detail_lines_hidden``-dədir).
DETAIL_CAP = 400

_MARK_KIND = "registrar.grade.mark"
_FULL_EDIT_KIND = "registrar.grade.full-edit"
_HISTORY_KINDS = (_MARK_KIND, _FULL_EDIT_KIND)
_CHUNK = 200

_PRESENT = "iə"
_ABSENT = "qb"
_SCORED = re.compile(r"^iə (\d{1,2}(?:\.\d{1,2})?)$")
_DATE_LABEL = re.compile(r"^\d{4}-\d{2}-\d{2}")

RESTORE = "restore"
REVIEW_SINGLE = "review_single"
REVIEW_ABSENT = "review_absent"


def _model(name: str, app: str = "registrar"):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"wipedfix-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


# ── Audit tarixçəsinin oxunması (saf məntiq) ────────────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Change:
    at: _dt.datetime
    user_id: int | None
    old: str
    new: str
    normal: bool  # adi jurnal yazısı (``mark``); data bərpası — False
    cells: int  # həmin yazının dəyişdirdiyi xana sayı


@dataclass(frozen=True)
class Finding:
    key: tuple  # (tələbə etiketi, ISO tarix, dərs növü)
    category: str
    user_id: int
    old: str  # «iə 7» / «qb»
    score: Decimal | None


def cell_key(change) -> tuple | None:
    """Audit sətri → ``(tələbə etiketi, "YYYY-MM-DD", LessonKind dəyəri)``; dərs səviyyəli / tanınmayan — ``None``."""
    from .journal_history import _LESSON_ITEM_RE, _PRACTICAL, _lesson_kind_index
    from .models import LessonKind

    if not isinstance(change, dict):
        return None
    student = str(change.get("student") or "").strip()
    if not student or student == "—" or _DATE_LABEL.match(student) or student == "academic-record":
        return None
    match = _LESSON_ITEM_RE.match(str(change.get("item") or ""))
    if not match:
        return None
    kind = _lesson_kind_index().get(match.group(2).strip().casefold())
    if kind is None:
        return None
    if kind == _PRACTICAL:
        kind = LessonKind.SEMINAR  # «praktiki» açılışın seminarı
    return (student, match.group(1), str(kind))


def _cell_changes(changes) -> list:
    """Xana sətirləri (impersonasiya möhürü və dərs səviyyəli sətirlər çıxılır)."""
    rows = []
    for change in changes or []:
        key = cell_key(change)
        if key is not None:
            rows.append((key, change))
    return rows


def build_history(rows) -> dict:
    """Bir açılışın xronoloji audit sətirləri → ``{xana açarı: [Change, …]}``."""
    history: dict = defaultdict(list)
    for row in rows:
        cells = _cell_changes(row.changes)
        normal = row.resource_type == _MARK_KIND
        for key, change in cells:
            history[key].append(
                Change(
                    at=row.created_at,
                    user_id=row.user_id,
                    old=str(change.get("old") if change.get("old") is not None else "—"),
                    new=str(change.get("new") if change.get("new") is not None else "—"),
                    normal=normal,
                    cells=len(cells),
                )
            )
    return history


def _shape(change: Change) -> str:
    """«iə N → iə» — ``score``; «qb → iə» — ``absent``; qalan — boş."""
    if change.new != _PRESENT:
        return ""
    if _SCORED.match(change.old):
        return "score"
    if change.old == _ABSENT:
        return "absent"
    return ""


def classify(history: dict, counts: Counter) -> list:
    """Qaydaya uyğun xanalar (``Finding``) — hər xananın YALNIZ son dəyişikliyinə baxılır."""
    findings = []
    for key, changes in history.items():
        for index, change in enumerate(changes):
            shape = _shape(change) if change.normal and change.user_id is not None else ""
            if not shape or index == 0:
                continue
            prior = changes[index - 1]
            if not (
                prior.user_id == change.user_id
                and prior.new == change.old
                and _dt.timedelta(0) <= change.at - prior.at <= WINDOW
            ):
                continue
            multi = change.cells >= MIN_EVENT_CELLS
            if shape == "absent" and not multi:
                continue
            if index != len(changes) - 1:
                counts["skip_changed_later"] += 1
                continue
            if shape == "absent":
                findings.append(Finding(key, REVIEW_ABSENT, change.user_id, change.old, None))
                continue
            score = Decimal(_SCORED.match(change.old).group(1))
            findings.append(Finding(key, RESTORE if multi else REVIEW_SINGLE, change.user_id, change.old, score))
    return findings


# ── Açılışlar və xanaların həlli ───────────────────────────────────────────────────────────────────────────────


def scope_offerings(organization) -> list:
    """Cari dövr(lər)in açılışları (Kollec qrupları xaric)."""
    from .college_journals_hide_2026_11_10 import college_group_ids

    periods = list(
        _model("AcademicPeriod", "organizations").objects.filter(
            organization=organization, is_current=True, is_active=True
        )
    )
    if not periods:
        return []
    college = college_group_ids(organization)
    return [
        row
        for row in _model("CourseOffering")
        .objects.filter(organization=organization, period__in=periods)
        .select_related("subject")
        .order_by("pk")
        if str(row.group_id) not in college
    ]


def _history_rows(organization, offering_ids):
    AuditLog = _model("AuditLog", "audit")
    return (
        AuditLog.objects.filter(
            organization=organization,
            resource_type__in=_HISTORY_KINDS,
            resource_id__in=[str(pk) for pk in offering_ids],
        )
        .only("id", "user_id", "resource_type", "resource_id", "created_at", "changes")
        .order_by("resource_id", "created_at", "id")
    )


def _resolve(offering, findings, counts: Counter) -> list:
    """``[(Finding, LessonMark)]`` — açara TAM BİR xana uyğun gəlirsə və qoruyucu şərtlər ödənirsə."""
    from . import grade_audit
    from .gradebook import lesson_allows_score
    from .models import AttendanceStatus, Enrollment, JournalCorrection, LessonMark

    dates = {_dt.date.fromisoformat(item.key[1]) for item in findings}
    kinds = {item.key[2] for item in findings}
    index: dict = defaultdict(list)
    for mark in LessonMark.objects.filter(
        lesson__offering=offering, lesson__date__in=dates, lesson__kind__in=kinds
    ).select_related("lesson", "enrollment__student"):
        label = grade_audit.student_label(mark.enrollment)
        index[(label, mark.lesson.date.isoformat(), mark.lesson.kind)].append(mark)
    candidates = {item: index.get(item.key, []) for item in findings}
    corrected = set(
        JournalCorrection.objects.filter(
            lesson_mark_id__in=[marks[0].pk for marks in candidates.values() if len(marks) == 1],
            reversal__isnull=True,
        ).values_list("lesson_mark_id", flat=True)
    )
    resolved = []
    for item, marks in candidates.items():
        prefix = "skip" if item.category == RESTORE else item.category
        if not marks:
            counts[f"{prefix}_cell_not_found"] += 1
            continue
        if len(marks) > 1:
            counts[f"{prefix}_ambiguous"] += 1
            continue
        mark = marks[0]
        if mark.status != AttendanceStatus.PRESENT or mark.score is not None:
            counts[f"{prefix}_not_empty_now"] += 1
            continue
        if item.category == RESTORE:
            if mark.lesson.is_passive or not lesson_allows_score(mark.lesson):
                counts["skip_lesson_without_score"] += 1
                continue
            if mark.enrollment.status != Enrollment.Status.ENROLLED:
                counts["skip_not_enrolled"] += 1
                continue
            if mark.pk in corrected:
                counts["skip_corrected"] += 1
                continue
            if mark.entered_by_id != item.user_id:
                counts["skip_author_changed"] += 1  # silən yazıdan sonra auditsiz yazı — toxunulmur
                continue
        resolved.append((item, mark))
    return resolved


def _journal_locked(offering) -> bool:
    from .gradebook import assessment_scheme_is_locked

    scheme = _model("AssessmentScheme").objects.filter(offering=offering).first()
    return scheme is not None and assessment_scheme_is_locked(scheme)


def scan(organization, counts: Counter) -> list:
    """``[(offering, [(Finding, LessonMark)])]`` — yazmadan; saylar ``counts``-a."""
    offerings = scope_offerings(organization)
    counts["offerings_scanned"] += len(offerings)
    if not offerings:
        counts["no_offerings_in_current_period"] += 1
        return []
    by_id = {str(row.pk): row for row in offerings}
    ids = list(by_id)
    plan = []
    for start in range(0, len(ids), _CHUNK):
        rows = _history_rows(organization, ids[start : start + _CHUNK])
        for offering_id, group in groupby(rows.iterator(chunk_size=2000), key=lambda row: row.resource_id):
            history = build_history(group)
            counts["cells_with_history"] += len(history)
            findings = classify(history, counts)
            if not findings:
                continue
            offering = by_id[offering_id]
            for item in findings:
                counts[f"{item.category}_candidates"] += 1
            resolved = _resolve(offering, findings, counts)
            if not resolved:
                continue
            if any(item.category == RESTORE for item, _mark in resolved) and _journal_locked(offering):
                kept = [(item, mark) for item, mark in resolved if item.category != RESTORE]
                counts["skip_journal_locked"] += len(resolved) - len(kept)
                resolved = kept
            if resolved:
                plan.append((offering, resolved))
    return plan


def detail_lines(plan) -> list:
    """``offering=<id> date=<dərs tarixi> restore=N review_single=N review_absent=N`` — şəxs adı YOX."""
    lines = []
    for offering, resolved in plan:
        per_date: dict = defaultdict(Counter)
        for item, mark in resolved:
            per_date[mark.lesson.date.isoformat()][item.category] += 1
        for date in sorted(per_date):
            tally = per_date[date]
            lines.append(
                f"offering={offering.pk} date={date} restore={tally[RESTORE]} "
                f"review_single={tally[REVIEW_SINGLE]} review_absent={tally[REVIEW_ABSENT]}"
            )
    return lines


# ── Yazı və geri qaytarma ──────────────────────────────────────────────────────────────────────────────────────


def _item(lesson) -> str:
    return f"{lesson.date} · {lesson.get_kind_display()}"


def _write(marks, fields) -> None:
    from .models import LessonMark

    with journal_unlock():  # 15 dəq. xana kilidi (DB trigger) — sənədli data bərpası yolu
        LessonMark.objects.bulk_update(marks, fields, batch_size=500)


def _restore_offering(*, organization, actor, offering, cells, batch, counts: Counter) -> None:
    from . import grade_audit, journal_full_edit

    type(offering).objects.select_for_update().filter(pk=offering.pk).exists()  # save_marks ilə eyni kilid sırası
    now = timezone.now()
    changed, changes, stored = [], [], []
    for item, mark in cells:
        stored.append(
            {
                "mark": str(mark.pk),
                "score": str(item.score),
                "author": item.user_id,
                "prev_author": mark.entered_by_id,
            }
        )
        mark.score = item.score
        mark.entered_by_id = item.user_id
        mark.updated_at = now
        changed.append(mark)
        changes.append(
            {
                "student": grade_audit.student_label(mark.enrollment),
                "item": _item(mark.lesson),
                "old": grade_audit.mark_repr(mark.status, None),
                "new": grade_audit.mark_repr(mark.status, item.score),
            }
        )
    _write(changed, ["score", "entered_by", "updated_at"])
    journal_full_edit.log(offering=offering, by_user=actor, reason=REASON, action="marks", changes=changes)
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        reason=REASON,
        resource_type=RESOURCE,
        resource_id=str(offering.pk),
        resource_repr=f"{offering.subject.code} — silinmiş balların bərpası ({len(changed)})",
        new_values={"batch": batch, "cells": stored},
    )
    counts["restored"] += len(changed)
    counts["offerings_restored"] += 1


def run(*, organization, actor, counts: Counter, batch: str = "", details: list | None = None) -> str:
    """Tap + (``RESTORE`` kateqoriyası) bərpa et. Dry-run-da da eyni kod işləyir (çağıran geri qaytarır)."""
    batch = batch or new_batch()
    plan = scan(organization, counts)
    lines = detail_lines(plan)
    if details is not None:
        details.extend(lines[:DETAIL_CAP])
        if len(lines) > DETAIL_CAP:
            counts["detail_lines_hidden"] += len(lines) - DETAIL_CAP
    for offering, resolved in plan:
        for item, _mark in resolved:
            counts[item.category] += 1
        cells = [(item, mark) for item, mark in resolved if item.category == RESTORE]
        if cells:
            _restore_offering(
                organization=organization, actor=actor, offering=offering, cells=cells, batch=batch, counts=counts
            )
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    """Yalnız ``batch``-ın xanaları — hələ də bərpa olunmuş dəyərdədirsə (iştirak + həmin bal) balsız qaytarılır."""
    from . import grade_audit, journal_full_edit
    from .models import AttendanceStatus, CourseOffering, LessonMark

    AuditLog = _model("AuditLog", "audit")
    rows = list(AuditLog.objects.filter(organization=organization, resource_type=RESOURCE, new_values__batch=batch))
    if not rows:
        counts["undo_batch_unknown"] += 1
        return
    for row in rows:
        offering = CourseOffering.objects.filter(organization=organization, pk=row.resource_id).first()
        if offering is None:
            counts["undo_offering_missing"] += 1
            continue
        stored = {str(cell.get("mark")): cell for cell in (row.new_values or {}).get("cells") or []}
        type(offering).objects.select_for_update().filter(pk=offering.pk).exists()
        marks = LessonMark.objects.filter(pk__in=list(stored), lesson__offering=offering).select_related(
            "lesson", "enrollment__student"
        )
        now = timezone.now()
        changed, changes = [], []
        for mark in marks:
            cell = stored[str(mark.pk)]
            try:
                expected = Decimal(str(cell.get("score")))
            except (InvalidOperation, ValueError):
                counts["undo_bad_row"] += 1
                continue
            if mark.status != AttendanceStatus.PRESENT or mark.score != expected:
                counts["undo_changed_since"] += 1
                continue
            mark.score = None
            mark.entered_by_id = cell.get("prev_author")
            mark.updated_at = now
            changed.append(mark)
            changes.append(
                {
                    "student": grade_audit.student_label(mark.enrollment),
                    "item": _item(mark.lesson),
                    "old": grade_audit.mark_repr(mark.status, expected),
                    "new": grade_audit.mark_repr(mark.status, None),
                }
            )
        counts["undo_mark_missing"] += len(stored) - len(list(marks))
        if not changed:
            continue
        _write(changed, ["score", "entered_by", "updated_at"])
        journal_full_edit.log(offering=offering, by_user=actor, reason=UNDO_REASON, action="marks", changes=changes)
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=organization,
            reason=UNDO_REASON,
            resource_type=f"{RESOURCE}.undo",
            resource_id=str(offering.pk),
            resource_repr=f"{offering.subject.code} — bərpanın geri alınması ({len(changed)})",
            old_values={"batch": batch, "marks": [str(mark.pk) for mark in changed]},
        )
        counts["undo_reverted"] += len(changed)


__all__ = [
    "DETAIL_CAP",
    "REASON",
    "RESOURCE",
    "REVIEW_ABSENT",
    "REVIEW_SINGLE",
    "RESTORE",
    "UNDO_REASON",
    "WINDOW",
    "build_history",
    "cell_key",
    "classify",
    "detail_lines",
    "new_batch",
    "run",
    "scan",
    "scope_offerings",
    "undo",
]
