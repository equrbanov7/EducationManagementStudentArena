"""Midterm cəhdi → elektron jurnalın «Midterm» xanası (exams tərəf, sahib 2026-10-21 / 2026-10-24).

Sahib 2026-10-21: «Midterm test olaraq verənlərdə avtomatik olaraq jurnala da düşsün, tələbənin balı əl ilə
doldurulmasın, tələbədə görünsün». Bu, 2026-09-25 qərarının («midterm balını müəllim İmtahan Mərkəzinin
pəncərəsində özü yazır») TEST formatı üçün geri alınması idi. Sahib 2026-10-24: YAZILI və KODLAŞDIRMA
(praktiki) midtermi də eyni yolla jurnala düşür — cəhd TAM yoxlanılandan sonra (``grading_complete``).

Qərar zənciri (hamısı ``sync_midterm_attempt``-də, hər addım sayılan status qaytarır):

1. fənnə bağlı, sınaq olmayan (``is_trial`` HEÇ VAXT yazılmır), BİTMİŞ cəhd;
2. ``exam_type_extended == "midterm"`` (format: test / yazılı / kodlaşdırma — ``AUTO_MIDTERM_EXAM_TYPES``);
3. nəticə tələbədən GİZLƏDİLMƏYİB (``results_hidden_from_students``) — gizlidirsə jurnala da düşmür;
   müəllim nəticəni açanda (``lifecycle.set_results_hidden``) ``resync_exam`` bütün rəsmi cəhdləri yazır.
   Nəticə sonradan yenidən gizlədilsə jurnaldakı bal QALIR (artıq rəsmi jurnal qeydidir);
4. RƏSMİ cəhd — eyni tələbə + fənn üzrə balı DAHA YÜKSƏK (bərabərdə sonra başlamış) bitmiş midterm cəhdi yoxdur
   (sahib 2026-11-16: «2 nəticə varsa onun yuxarı olanını götür»; əvvəl ən son cəhd rəsmi idi; ən son
   uzaqlaşdırma isə qalibdir — 0, ``pick_official``);
5. yazılı / kodlaşdırma cəhdi TAM yoxlanılıb (``grading_complete``) — qismən yoxlanmış cəhd YAZILMIR
   (``grading_pending``, gözlənilən hal, sayılmır); qovulma → 0 yoxlamadan asılı deyil (yekun körpüsü kimi);
6. faiz yekun körpüsü ilə EYNİ mənbədən (``journal_sync._attempt_percent`` — test: apellyasiya bonusu
   daxil; yazılı / kodlaşdırma: ``teacher_score`` / çatdırılan sualların bal cəmi), qovulma → 0;
   registrar şkalaya çevirir (``midterm_bridge``).

Tətik nöqtələri ``journal_sync.sync_attempt_to_journal``-dan keçir (cəhdin bitməsi — kodlaşdırmanın avtomatik
balı da burada, əl ilə yoxlama — ``manual_grading._mark_attempt_graded``, apellyasiya qərarı və bal düzəlişi —
``appeals.services.decisions``, cavab açarı düzəlişi — ``appeals.services.key_corrections``); ona görə yenidən
qiymətləndirmə öz-özünə yenidən sinxronlaşır. Yazı best-effort-dur (imtahanı sındırmır).
"""

from __future__ import annotations

import logging

from django.db import transaction

logger = logging.getLogger(__name__)

#: Jurnala avtomatik düşən midterm formatları (2026-10-24: yazılı və kodlaşdırma da — yoxlanılandan sonra).
AUTO_MIDTERM_EXAM_TYPES = ("test", "written", "coding", "mixed")
#: Balı müəllimin yoxlamasından (və ya kodlaşdırmanın test keyslərindən) gələn formatlar.
GRADED_MIDTERM_EXAM_TYPES = frozenset({"written", "coding", "mixed"})

#: Exams tərəfinin statusları (registrar statusları ``midterm_bridge``-dədir).
UNLINKED = "unlinked"
TRIAL = "trial"
NOT_FINISHED = "not_finished"
NOT_AUTO_MIDTERM = "not_auto_midterm"
NO_ORGANIZATION = "no_organization"
RESULTS_HIDDEN = "results_hidden"
SUPERSEDED = "superseded"
PERCENT_UNAVAILABLE = "percent_unavailable"
#: Yazılı / kodlaşdırma cəhdi hələ TAM yoxlanılmayıb — normal gözləmə (sayılmır; yoxlama bitəndə yazılır).
GRADING_PENDING = "grading_pending"
WRITE_FAILED = "write_failed"

#: Sayğaca (``ems_journal_sync_skips_total``) yazılan midterm atlamaları — etiket ``midterm_<status>``.
_COUNTED = frozenset(
    {
        NOT_FINISHED,
        NO_ORGANIZATION,
        RESULTS_HIDDEN,
        SUPERSEDED,
        PERCENT_UNAVAILABLE,
        WRITE_FAILED,
        "no_enrollment",
        "not_midterm_period",
        "journal_locked",
        "overridden",
    }
)
#: Gözlənilən hallar (xəta deyil) INFO; qalanları WARNING.
_EXPECTED = frozenset({RESULTS_HIDDEN, SUPERSEDED, "overridden", "not_midterm_period"})


def is_auto_midterm_exam(exam) -> bool:
    """İmtahan midtermdirmi (test / yazılı / kodlaşdırma — balı jurnala avtomatik düşür)."""
    from apps.exams.services.journal_sync import MIDTERM_EXAM_CATEGORY

    category = str(getattr(exam, "exam_type_extended", None) or "").strip()
    return category == MIDTERM_EXAM_CATEGORY and getattr(exam, "exam_type", None) in AUTO_MIDTERM_EXAM_TYPES


def is_graded_midterm_exam(exam) -> bool:
    """Midterm yazılı / kodlaşdırma formatındadırmı (bal yoxlamadan SONRA jurnala düşür)."""
    return is_auto_midterm_exam(exam) and getattr(exam, "exam_type", None) in GRADED_MIDTERM_EXAM_TYPES


def _official_filter():
    """Rəsmi midterm formatları; eyni xana aşağıda canonical resolver ilə yoxlanır."""
    from apps.exams.constants import ATTEMPT_FINISHED_STATUSES
    from apps.exams.services.journal_sync import MIDTERM_EXAM_CATEGORY

    return {
        "exam__subject__isnull": False,
        "exam__exam_type_extended": MIDTERM_EXAM_CATEGORY,
        "exam__exam_type__in": AUTO_MIDTERM_EXAM_TYPES,
        "exam__is_deleted": False,
        "is_trial": False,
        "status__in": ATTEMPT_FINISHED_STATUSES,
    }


def attempt_rank(attempt) -> tuple:
    """Rəsmi midterm seçimi (sahib 2026-11-16: «2 nəticə varsa onun yuxarı olanını götür») → müqayisə açarı.

    ``(faiz, başlama, pk)`` — balı YÜKSƏK olan qalib, bərabərdə SONRAKI. Qovulma → 0; yoxlanmamış yazılı /
    kodlaşdırma cəhdi və faizi alınmayan cəhd → −1 (yoxlanmış nəticəni əvəz etmir; yoxlanandan sonra yenidən
    müqayisə olunur — ``manual_grading`` körpünü çağırır)."""
    from apps.exams.services import journal_sync

    if getattr(attempt, "supervision_status", "") == "removed":
        percent = 0.0
    elif is_graded_midterm_exam(attempt.exam) and not grading_complete(attempt):
        percent = -1.0
    else:
        try:
            with transaction.atomic():
                value = journal_sync._attempt_percent(attempt)
        except Exception:  # noqa: BLE001 — sıralama xətası yazını sındırmasın (fail-closed: −1)
            logger.exception("midterm_journal_sync: rank failed for attempt %s", getattr(attempt, "id", "?"))
            value = None
        percent = -1.0 if value is None or value is journal_sync.PERCENT_PENDING else float(value)
    started = getattr(attempt, "started_at", None)
    return (percent, started.timestamp() if started is not None else 0.0, attempt.pk)


def _started(attempt) -> tuple:
    started = getattr(attempt, "started_at", None)
    return (started.timestamp() if started is not None else 0.0, attempt.pk)


def pick_official(attempts):
    """Eyni jurnal xanasına yazılan cəhdlərdən RƏSMİ olanı (sahib 2026-11-16) → cəhd | ``None``.

    * ən son UZAQLAŞDIRMA (``supervision_status=removed``) özündən əvvəlki cəhdləri sıfırlayır — uzaqlaşdırılma
      cəzadır (jurnalda 0), köhnə yüksək bal onu əzmir; uzaqlaşdırmadan SONRA verilmiş cəhd yenə sayılır;
    * qalanlar arasında balı YÜKSƏK olan (bərabərdə sonra başlamış) — «2 nəticə varsa yuxarı olanını götür»."""
    rows = sorted(attempts, key=_started)
    if not rows:
        return None
    if getattr(rows[-1], "supervision_status", "") == "removed":
        return rows[-1]
    last_removed = max(
        (index for index, row in enumerate(rows) if getattr(row, "supervision_status", "") == "removed"), default=-1
    )
    return max(rows[last_removed + 1 :], key=attempt_rank)


def superseded_by_later_midterm(attempt, subject_id) -> bool:
    """Eyni jurnal qeydiyyatına yazılan cəhdlər arasında bu cəhd RƏSMİ deyilmi (:func:`pick_official`).

    Ad tarixə uyğunluq üçün qalıb (2026-11-16-dək ən SON cəhd rəsmi idi)."""
    from apps.exams.models import ExamAttempt
    from apps.exams.services.journal_sync_scope import has_same_target

    candidates = list(
        ExamAttempt.objects.filter(
            user_id=attempt.user_id,
            exam__organization_id=attempt.exam.organization_id,
            **_official_filter(),
        )
        .exclude(pk=attempt.pk)
        .select_related("exam", "exam__organization", "user")
        .prefetch_related("exam__journal_offerings")
    )
    if not candidates:
        return False
    same = [row for row in candidates if has_same_target(attempt, [row])]
    official = pick_official([attempt, *same])
    return official is not None and official.pk != attempt.pk


def _status(status, attempt, row=None):
    if status in _COUNTED:
        from apps.exams.services.journal_sync import journal_sync_skips_total

        journal_sync_skips_total.labels(reason=f"midterm_{status}").inc()
        level = logging.INFO if status in _EXPECTED else logging.WARNING
        logger.log(level, "midterm_journal_sync: attempt %s not written (%s)", getattr(attempt, "id", "?"), status)
    return status, row


def sync_midterm_attempt(attempt, *, actor=None, appeal_id=None, notify=True):
    """Midterm cəhdinin balını jurnala yaz → ``(status, ComponentScore | None)``. Heç vaxt istisna atmır.

    Yazılı / kodlaşdırma cəhdi TAM yoxlanılmayıbsa ``GRADING_PENDING`` (heç nə yazılmır, jurnaldakı əvvəlki
    bal toxunulmaz qalır); yoxlama bitəndə ``manual_grading`` körpünü yenidən çağırır."""
    exam = getattr(attempt, "exam", None)
    subject_id = getattr(exam, "subject_id", None)
    if exam is None or not subject_id:
        return UNLINKED, None
    if getattr(attempt, "is_trial", False):
        return TRIAL, None  # müəllimin «Sınaq keç» cəhdi heç vaxt jurnala düşmür
    if not attempt.is_finished:
        return _status(NOT_FINISHED, attempt)
    if not is_auto_midterm_exam(exam):
        return NOT_AUTO_MIDTERM, None
    organization = getattr(exam, "organization", None)
    if organization is None:
        return _status(NO_ORGANIZATION, attempt)
    if getattr(exam, "results_hidden_from_students", False):
        return _status(RESULTS_HIDDEN, attempt)
    try:
        with transaction.atomic():  # savepoint: DB xətası çağıranın tranzaksiyasını «aborted» qoymasın
            superseded = superseded_by_later_midterm(attempt, subject_id)
    except Exception:  # hədəf yoxlanmadan rəsmi balı dəyişmə
        logger.exception("midterm_journal_sync: target resolution failed for attempt %s", attempt.pk)
        return _status(WRITE_FAILED, attempt)
    if superseded:
        return _status(SUPERSEDED, attempt)

    from apps.exams.services import journal_sync

    is_expelled = getattr(attempt, "supervision_status", "") == "removed"
    if not is_expelled and is_graded_midterm_exam(exam) and not grading_complete(attempt):
        return GRADING_PENDING, None  # qismən / heç yoxlanmayıb — gözlənilən hal, sayılmır
    percent = 0 if is_expelled else journal_sync._attempt_percent(attempt)
    if percent is journal_sync.PERCENT_PENDING:
        return GRADING_PENDING, None
    if percent is None:
        return _status(PERCENT_UNAVAILABLE, attempt)
    try:
        from apps.registrar.public import record_midterm_result

        status, row = record_midterm_result(
            student=attempt.user,
            subject_id=subject_id,
            organization=organization,
            score_percent=percent,
            attempt_id=attempt.pk,
            exam_id=exam.pk,
            exam_title=getattr(exam, "title", ""),
            exam_slug=getattr(exam, "slug", ""),
            attempt_finished_at=getattr(attempt, "finished_at", None),
            is_expelled=is_expelled,
            by_user=journal_sync._resolve_actor(attempt, actor),
            appeal_id=appeal_id,
            notify=notify,
            # 2026-10-24: imtahanın açıq bağlandığı jurnallar (``exam_journal_link``) — tələbə onlarda olarsa.
            offering_ids=list(exam.journal_offerings.values_list("pk", flat=True)) if exam.pk else None,
        )
    except Exception:  # körpü heç vaxt imtahanı sındırmır
        logger.exception("midterm_journal_sync: failed to write attempt %s", getattr(attempt, "id", "?"))
        return _status(WRITE_FAILED, attempt)
    return _status(status, attempt, row)


def grading_note_state(exam):
    """Yoxlama ekranındakı «bal jurnala avtomatik yazılır» qeydi → ``None`` | ``"auto"`` | ``"hidden"``.

    Yalnız fənnə bağlı yazılı / kodlaşdırma midtermi üçün; nəticə tələbədən gizlidirsə (``"hidden"``) bal
    jurnala nəticə açılanda düşür (``resync_exam``)."""
    if not getattr(exam, "subject_id", None) or not is_graded_midterm_exam(exam):
        return None
    return "hidden" if getattr(exam, "results_hidden_from_students", False) else "auto"


def grading_complete(attempt) -> bool:
    """Yazılı / kodlaşdırma cəhdi TAM yoxlanılıbmı (yekun bal məlumdur) — bax ``manual_grading.grading_complete``."""
    from apps.exams.services.manual_grading import grading_complete as _complete

    try:
        with transaction.atomic():  # savepoint (yuxarıdakı kimi)
            return _complete(attempt)
    except Exception:  # noqa: BLE001 — yoxlanış xətası jurnala qismən bal yazdırmasın (fail-closed)
        logger.exception("midterm_journal_sync: grading state failed for attempt %s", getattr(attempt, "id", "?"))
        return False


def official_attempts(queryset):
    """Bitmiş midterm cəhdlərindən hər jurnal qeydiyyatı üzrə RƏSMİ olanı seç: balı ən yüksək, bərabərdə ən son.

    Sahib 2026-11-16: «2 nəticə varsa onun yuxarı olanını götür»; uzaqlaşdırma qalib (bax :func:`pick_official`)."""
    from apps.exams.constants import ATTEMPT_FINISHED_STATUSES
    from apps.exams.services.journal_sync import MIDTERM_EXAM_CATEGORY
    from apps.exams.services.journal_sync_scope import target_key

    rows = (
        queryset.filter(
            exam__subject__isnull=False,
            exam__exam_type_extended=MIDTERM_EXAM_CATEGORY,
            exam__exam_type__in=AUTO_MIDTERM_EXAM_TYPES,
            exam__is_deleted=False,
            is_trial=False,
            status__in=ATTEMPT_FINISHED_STATUSES,
        )
        .select_related("exam", "exam__organization", "user")
        .prefetch_related("exam__journal_offerings")
        .order_by("user_id", "pk")
    )
    groups: dict = {}
    for attempt in rows.iterator(chunk_size=500):
        groups.setdefault(target_key(attempt), []).append(attempt)
    for attempts in groups.values():
        official = pick_official(attempts)
        if official is not None:
            yield official


def resync_exam(exam, *, notify=True, scope=None) -> dict:
    """İmtahanın bütün rəsmi midterm cəhdlərini yenidən yaz (nəticə tələbəyə AÇILANDA). → status sayları.

    ``scope`` — worker-də hər DB addımının konteksti (öz tranzaksiyası + RLS, bax ``exams.tasks``): namizəd
    siyahısı bir addımda, hər cəhd ayrıca — kilidlər bütün imtahan boyu saxlanılmır."""
    from apps.exams.models import ExamAttempt

    counts: dict = {}
    if not is_auto_midterm_exam(exam) or not getattr(exam, "subject_id", None):
        return counts
    if scope is None:
        attempts = official_attempts(ExamAttempt.objects.filter(exam=exam))
    else:
        with scope():
            attempts = list(official_attempts(ExamAttempt.objects.filter(exam=exam)))
    for attempt in attempts:
        if scope is None:
            status, _row = sync_midterm_attempt(attempt, notify=notify)
        else:
            with scope():
                status, _row = sync_midterm_attempt(attempt, notify=notify)
        counts[status] = counts.get(status, 0) + 1
    return counts


def schedule_resync_exam(exam) -> None:
    """``resync_exam``-ı tranzaksiya təsdiqindən SONRA işlət (görünürlük keçidi geri qayıdarsa yazı olmasın).

    2026-10-27: cəhd başına ~30 sorğu request-dən çıxarıldı — Celery task-ı (``exams.resync_exam_journal``)."""
    from apps.exams.services.exam_journal_link import schedule_resync

    schedule_resync(exam, relink=False)


__all__ = [
    "AUTO_MIDTERM_EXAM_TYPES",
    "GRADING_PENDING",
    "grading_complete",
    "grading_note_state",
    "is_auto_midterm_exam",
    "is_graded_midterm_exam",
    "attempt_rank",
    "official_attempts",
    "pick_official",
    "resync_exam",
    "schedule_resync_exam",
    "superseded_by_later_midterm",
    "sync_midterm_attempt",
]
