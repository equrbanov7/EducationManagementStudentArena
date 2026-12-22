"""İmtahan mərkəzi → elektron jurnal sinxronizasiyası (exams tərəf).

Registrar ``public`` fasadına (``apps.registrar.public``) LAZY çağırışlarla
körpü qurur — modul-səviyyə asılılığı yaratmır, RLS/tenant konteksti aktiv
request-dən miras alınır. Bütün yazılar BEST-EFFORT-dur: jurnal körpüsü heç
vaxt imtahan axınını sındırmır (registrar tərəf yoxdursa/xəta olarsa sükutla
keçir, loglanır).

AKTOR QAYDASI (2026-08 auditi, G7): jurnala yazan ``by_user`` HEÇ VAXT imtahan
verən tələbənin özü ola bilməz. Əvvəl `request.user or attempt.user` yazılırdı
və heç bir çağıran `request` ötürmədiyi üçün rəsmi qiymət «tələbənin öz adına»
düşürdü. İndi:

* əl ilə yoxlanan yazılı imtahan → aktor YOXLAYAN MÜƏLLİM (``grader`` / ``graded_by``);
* avtomatik qiymətlənən test və proctor qovulması → aktor SİSTEM (``None``),
  audit izində «avtomatik» qeydi ilə (``FinalGrade.entered_by`` NULL-a icazə
  verir və PG ``registrar_guard_same_org_actor`` triggeri NULL-u buraxır).

İDEMPOTENTLİK: ``registrar.finals.set_exam_score`` ``FinalGrade``-i
``get_or_create`` ilə tapır və audit izini yalnız bal DƏYİŞƏNDƏ yazır — eyni
cəhdin təkrar sinxronizasiyası nə dublikat sətir, nə dublikat audit yaradır.

KATEQORİYA QAYDASI (2026-09-25, M2): ``FinalGrade.exam_score`` YALNIZ yekun
imtahanın balıdır. Əvvəl fənnə bağlı HƏR bitmiş cəhd ora yazılırdı — onlayn
«midterm» (və ya müəllimin fənnə bağladığı quiz) tələbənin YEKUN imtahan balını
əzirdi. İndi kateqoriyası açıq-aşkar final OLMAYAN cəhd (bax
``final_grade_skip_reason``) görünən skip kodu + sayğac + log ilə atlanır.
Midterm balı ``FinalGrade``-ə HEÇ VAXT yazılmır. Sahib 2026-10-21: TEST formatlı midtermin balı
jurnalın «Midterm» xanasına avtomatik düşür (``midterm_journal_sync`` — bu körpü ora yönləndirir);
sahib 2026-10-24: yazılı / kodlaşdırma midtermi də — cəhd TAM yoxlanılandan sonra (``manual_grading``).
"""

from __future__ import annotations

import logging

from prometheus_client import Counter

from apps.exams.services.absence_gate import absence_gate_applies
from apps.exams.services.retake_exam import block_reasons as retake_block_reasons
from apps.exams.services.retake_exam import is_retake_exam

logger = logging.getLogger(__name__)

# Backend auditi 2026-09-13, F-08: bal tavanı / faiz hesabında istisna SƏSSİZ
# ``[]``/``0``/``None``-a çevrilirdi → cəhd jurnala YAZILMIR və heç bir iz
# qalmırdı (Codex «bal itkisi» remediasiyası bu yolu əhatə etmirdi). Fail-soft
# davranış QALIR (körpü imtahanı sındırmır), amma hər atlanan cəhd indi
# ``logger.exception``/``warning`` + sayğacla görünür ki, monitorinq tutsun.
journal_sync_skips_total = Counter(
    "ems_journal_sync_skips_total",
    "İmtahan cəhdinin jurnala yazılmadığı hallar (səbəb üzrə)",
    ["reason"],
)

#: ``sync_attempt_to_journal``-ın sayılan atlama səbəbləri (sayğac etiketi).
SKIP_NO_ORGANIZATION = "no_organization"
SKIP_PERCENT_UNAVAILABLE = "percent_unavailable"
SKIP_WRITE_FAILED = "write_failed"
#: Midterm (aralıq imtahan) cəhdi yekun imtahan balına (``FinalGrade.exam_score``) yazılmır.
SKIP_MIDTERM_CATEGORY = "midterm_category"
#: Final olmayan digər kateqoriyalar (quiz / placement / practice) — eyni səbəbdən yazılmır.
SKIP_NON_FINAL_CATEGORY = "non_final_category"
#: Kateqoriyasız / tanınmayan kateqoriyalı imtahan — ``FinalGrade``-ə yazılmır (H-1).
SKIP_UNCATEGORIZED = "uncategorized_category"
#: Audit 2026-09-28 EX28-02: cəhd hələ bitməyib (draft / in_progress) — qismən bal rəsmi jurnala düşməsin.
SKIP_NOT_FINISHED = "attempt_not_finished"
#: Audit EXA-01 / F01: eyni jurnal qeydiyyatı üzrə DAHA SONRAKI bitmiş final cəhdi var —
#: rəsmi nəticə ən son bitmiş (sınaq olmayan) final cəhdidir; köhnə cəhdin gecikmiş yoxlaması
#: və ya apellyasiyası yeni cəhdin jurnal balını əzmir.
SKIP_SUPERSEDED_ATTEMPT = "superseded_attempt"
#: 2026-10-26 (sahib: «tələbənin imtahan nəticəsi sistemə düşəcəkmi?»): tələbənin imtahanın fənni üzrə
#: qeydiyyatı (bağlı jurnalda da) yoxdur — bal HEÇ YERƏ yazılmadı. Əvvəl bu hal səssiz no-op idi; midterm
#: körpüsü kimi (``midterm_no_enrollment``) indi WARNING + sayğac. Bərpa: ``manage.py sync_final_scores``.
SKIP_NO_ENROLLMENT = "no_enrollment"
#: 2026-12-22: 25% imtahanının cəhdi üçün şans qeydi yoxdur (məs. çıxarılıb) — əsas imtahan balına da YAZILMIR.
SKIP_RETAKE_WITHOUT_CHANCE = "retake_without_chance"
#: Cəhddən sonra yazılmış rəsmi manual/sənədli nəticə avtomatik təkrar yazıdan qorunur.
SKIP_OVERRIDDEN_RESULT = "overridden"

#: ``Exam.exam_type_extended`` → ``FinalGrade``-ə yazılırmı (tək təsnifat mənbəyi):
#:
#: * ``"final"`` → YAZILIR — YALNIZ bu (final kateqoriyasını yalnız İmtahan Mərkəzi seçə bilər);
#: * boş / ``None`` / tanınmayan dəyər → ATLANIR (``SKIP_UNCATEGORIZED``). Təhlükəsizlik
#:   (2026-09-25, H-1): əvvəl kateqoriyasız imtahan da yazılırdı — istənilən müəllim boş
#:   kateqoriyalı testi istənilən fənnə bağlayıb tələbənin RƏSMİ yekun imtahan balını
#:   (kilidli jurnalda belə) əzə bilirdi; unudulmuş kateqoriya da eyni zərəri verirdi.
#:   Fənnə bağlanan imtahanda kateqoriya formada məcburidir (``ExamForm.clean``);
#: * ``"midterm"`` → ATLANIR (``SKIP_MIDTERM_CATEGORY``);
#: * ``"quiz"`` / ``"placement"`` / ``"practice"`` → ATLANIR (``SKIP_NON_FINAL_CATEGORY``).
#:
#: ``exam_type`` (test / written / coding) imtahanın FORMATIDIR, kateqoriyası deyil —
#: qərara təsir etmir (praktiki kodlaşdırma da final ola bilər). Final dəyəri:
#: ``services.access_policy.FINAL_EXAM_CATEGORY``.
MIDTERM_EXAM_CATEGORY = "midterm"
NON_FINAL_EXAM_CATEGORIES = frozenset({MIDTERM_EXAM_CATEGORY, "quiz", "placement", "practice"})


def final_grade_skip_reason(exam):
    """Kateqoriya cəhdin ``FinalGrade``-ə yazılmasına mane olursa skip kodu, yoxsa ``None``."""
    from apps.exams.services.access_policy import FINAL_EXAM_CATEGORY

    category = str(getattr(exam, "exam_type_extended", None) or "").strip()
    if category == FINAL_EXAM_CATEGORY:
        return None
    if category == MIDTERM_EXAM_CATEGORY:
        return SKIP_MIDTERM_CATEGORY
    if category in NON_FINAL_EXAM_CATEGORIES:
        return SKIP_NON_FINAL_CATEGORY
    return SKIP_UNCATEGORIZED


def _skip(reason, attempt, *, level=logging.WARNING):
    """Atlamanı sayğaca və loga yaz; çağıran ``None`` qaytarır (fail-soft)."""
    journal_sync_skips_total.labels(reason=reason).inc()
    if level is not None:
        logger.log(level, "journal_sync: attempt %s skipped (%s)", getattr(attempt, "id", "?"), reason)
    return None


def _test_attempt_percent(attempt):
    """Test cəhdinin faizi — TƏLƏBƏYƏ GÖRÜNƏN apellyasiya bonusu ilə.

    Bonus ``ScoreAdjustment``-da saxlanılır (cavab açarı dəyişmir), ona görə
    xam ``attempt.score_percent`` qəbul olunmuş apellyasiyanı görmür. Sahib 2026-12-19:
    5 dəqiqəlik redaktə pəncərəsindəki qərar jurnala düşmür — bonus apellyasiyanın
    «student_visible» qaydası ilə alınır (``journal_visible_score``; appeals qoşulmayıbsa
    neytral ``None`` → xam faizə düşürük)."""
    from apps.exams.services.journal_visible_score import visible_test_percent

    # Hesab xətası xam balı yazmağa icazə vermir: yuxarı qat bunu
    # percent_unavailable kimi loglayır/sayır; bərpa eyni effektiv hesabı təkrar edir.
    visible = visible_test_percent(attempt)
    if visible is not None:
        return visible
    return float(attempt.score_percent)


def _written_attempt_max_score(attempt, exam):
    """Yazılı cəhdin bal tavanı — ÇATDIRILAN sual dəstindən.

    Randomizer hər cəhdə bankın yalnız bir alt-dəstini çatdırır
    (``random_question_count``, dil variantı override-ı) və manual grading hər
    cavabı ``answer_max_points`` (çatdırılma snapshot-u) ilə clamp edir. Buna
    görə məxrəc BÜTÜN bank deyil, məhz çatdırılan cavabların cəmidir — əks
    halda 20 suallıq bankdan 10 sual alan tələbənin faizi İKİ DƏFƏ aşağı
    düşürdü. Cavab sətri yoxdursa (köhnə cəhdlər) bank cəminə düşürük."""
    from apps.exams.services.manual_grading import answer_max_points

    try:
        answers = list(attempt.answers.select_related("question"))
    except Exception:  # noqa: BLE001 — F-08: fail-soft qalır, amma artıq səssiz deyil
        logger.exception("journal_sync: answers could not be read for attempt %s", getattr(attempt, "id", "?"))
        answers = []
    if answers:
        return sum(answer_max_points(answer) for answer in answers)
    try:
        return sum(q.points for q in exam.questions.all()) or 0
    except Exception:  # noqa: BLE001 — F-08
        logger.exception("journal_sync: max score could not be computed for attempt %s", getattr(attempt, "id", "?"))
        return 0


#: Yazılı cəhd hələ yoxlanmayıb — normal gözləmə (xəta deyil, sayılmır).
PERCENT_PENDING = object()


def _attempt_percent(attempt):
    """İmtahan cəhdinin normallaşdırılmış faizi (0–100) — test və ya yazılı.

    Yazılı imtahan hələ yoxlanmayıbsa ``PERCENT_PENDING`` (körpü gözləyir;
    manual-grading bitəndə yenidən çağırılır); faiz HESABLANA BİLMƏYƏNDƏ
    ``None`` (F-08 — çağıran bunu sayğaca yazır)."""
    exam = attempt.exam
    if getattr(exam, "exam_type", None) == "test":
        try:
            return _test_attempt_percent(attempt)
        except Exception:  # noqa: BLE001 — F-08
            logger.exception("journal_sync: test percent failed for attempt %s", getattr(attempt, "id", "?"))
            return None
    if getattr(attempt, "teacher_score", None) is None:
        return PERCENT_PENDING
    from apps.exams.services.mixed_grading import review_incomplete

    if review_incomplete(attempt):  # «Test + Yazılı»: test balları var, yazılı cavab hələ yoxlanmayıb
        return PERCENT_PENDING
    max_score = _written_attempt_max_score(attempt, exam)
    if not max_score:
        logger.warning(
            "journal_sync: written attempt %s has no max score (delivered answers/bank empty) — not synced",
            getattr(attempt, "id", "?"),
        )
        return None
    try:
        # Sahib 2026-12-19: apellyasiya qəbulu teacher_score-u dərhal dəyişir — jurnala yalnız görünən bal.
        from apps.exams.services.journal_visible_score import visible_teacher_score

        teacher_score = visible_teacher_score(attempt)
    except Exception:  # noqa: BLE001 — F-08: xam bal yazılmır, görünən atlama
        logger.exception("journal_sync: visible written score failed for attempt %s", getattr(attempt, "id", "?"))
        return None
    return round(float(teacher_score) * 100.0 / float(max_score), 1)


def _superseded_by_later_final_attempt(attempt, subject_id) -> bool:
    """Eyni tələbənin eyni fənn üzrə bu cəhddən SONRA başlamış bitmiş final cəhdi varmı.

    Rəsmi nəticə eyni jurnal qeydiyyatına yazılan ən son bitmiş, sınaq olmayan
    final cəhdidir. «Sonra» — ``started_at`` (bərabərdirsə ``pk``). Başqa semestr
    və ya açılışın cəhdi köhnə jurnalın apellyasiyasını bloklamır."""
    from django.db.models import Q

    from apps.exams.constants import ATTEMPT_FINISHED_STATUSES
    from apps.exams.models import ExamAttempt
    from apps.exams.services.access_policy import FINAL_EXAM_CATEGORY
    from apps.exams.services.journal_sync_scope import has_same_target

    started_at = getattr(attempt, "started_at", None)
    if started_at is None:
        return False
    later = Q(started_at__gt=started_at) | Q(started_at=started_at, pk__gt=attempt.pk)
    candidates = (
        ExamAttempt.objects.filter(
            later,
            user_id=attempt.user_id,
            exam__organization_id=attempt.exam.organization_id,
            exam__subject__isnull=False,
            exam__exam_type_extended=FINAL_EXAM_CATEGORY,
            exam__is_deleted=False,
            is_trial=False,
            status__in=ATTEMPT_FINISHED_STATUSES,
        )
        .exclude(pk=attempt.pk)
        .select_related("exam", "exam__organization", "user")
        .prefetch_related("exam__journal_offerings")
    )
    return has_same_target(attempt, candidates)


def _resolve_actor(attempt, actor):
    """Jurnal yazısının aktoru — tələbənin özü ASLA qaytarılmır.

    Sıra: açıq verilmiş ``actor`` (yoxlayan müəllim / apellyasiya reviewer-i) →
    cəhdin ``graded_by``-ı → ``None`` (sistem, avtomatik qiymətləndirmə)."""
    student_id = getattr(attempt, "user_id", None)
    for candidate in (actor, getattr(attempt, "graded_by", None)):
        candidate_id = getattr(candidate, "pk", None)
        if candidate_id is None or candidate_id == student_id:
            continue
        return candidate
    return None


def sync_attempt_to_journal(attempt, *, actor=None, appeal_id=None, visible_at=None):
    """Bitmiş imtahan cəhdinin nəticəsini registrar ``FinalGrade``-ə yaz.

    Bal TƏLƏBƏYƏ GÖRÜNƏN baldır (redaktə pəncərəsindəki apellyasiya qərarı xaric, bax
    ``journal_visible_score``); ``visible_at`` — görünmə anı (``None`` = indi).

    İmtahan bir jurnal fənninə bağlı deyilsə (``exam.subject`` null) no-op.
    Midterm (test; 2026-10-24-dən yazılı / kodlaşdırma da — tam yoxlanılandan sonra) jurnalın «Midterm»
    xanasına yazılır (``midterm_journal_sync``, sahib 2026-10-21).
    Kateqoriyası final OLMAYAN digər imtahan (quiz, kateqoriyasız, …) YAZILMIR — görünən
    skip kodu ilə atlanır (bax ``final_grade_skip_reason``); qovulma da daxil, yəni
    midtermdən qovulma yekun imtahan balını 0-a endirmir.
    Proctordan qovulan (``supervision_status == "removed"``) → 0 = avtomatik F.
    Bitməmiş cəhd (EX28-02) və sonrakı bitmiş final cəhdi ilə əvəzlənmiş cəhd
    (EXA-01 / EX28-06) sayılan skip kodu ilə atlanır.
    ``actor`` — yazını edən müəllim/reviewer; verilmirsə cəhdin ``graded_by``-ı,
    o da yoxdursa sistem (``None``) aktor kimi yazılır (bax modul docstring-i).
    """
    exam = getattr(attempt, "exam", None)
    subject_id = getattr(exam, "subject_id", None)
    if not exam or not subject_id:
        return None  # jurnal fənninə bağlı deyil — gözlənilən no-op, sayılmır
    if getattr(attempt, "is_trial", False):
        return None  # müəllimin "Sınaq keç" cəhdi nəticələrə sayılmır
    if not attempt.is_finished:
        # Audit 2026-09-28 EX28-02: yazmaqda olan tələbənin qismən balı rəsmi jurnala yazılmır.
        return _skip(SKIP_NOT_FINISHED, attempt)
    if visible_at is not None:
        from apps.exams.services.journal_visible_score import visible_at as visible_at_scope

        with visible_at_scope(visible_at):
            return sync_attempt_to_journal(attempt, actor=actor, appeal_id=appeal_id)
    from apps.exams.services import midterm_journal_sync

    if midterm_journal_sync.is_auto_midterm_exam(exam):
        # Sahib 2026-10-21 / 2026-10-24: midterm (test / yazılı / kodlaşdırma) → jurnalın «Midterm» xanası.
        return midterm_journal_sync.sync_midterm_attempt(attempt, actor=actor, appeal_id=appeal_id)[1]
    return sync_final_attempt(attempt, actor=actor, appeal_id=appeal_id)[1]


#: ``sync_final_attempt`` statusları (skip kodlarından əlavə): yazılı cəhd hələ yoxlanmayıb (sayılmır).
STATUS_GRADING_PENDING = "grading_pending"


def _skipped(reason, attempt, *, level=logging.WARNING):
    _skip(reason, attempt, level=level)
    return reason, None


def _has_retake_chance(attempt, subject_id, organization) -> bool:
    """25% imtahanının cəhdi şans qeydinə bağlanırmı (bağlanmırsa balı əsas imtahan xanasına düşərdi)."""
    from apps.registrar.public import retake_exam_roster

    try:
        return retake_exam_roster.attempt_has_chance(
            student=attempt.user, subject_id=subject_id, organization=organization, attempt=attempt
        )
    except Exception:  # fail-closed: yoxlanmayan bal rəsmi xanaya yazılmır
        logger.exception("journal_sync: retake chance lookup failed for attempt %s", getattr(attempt, "id", "?"))
        return False


def sync_final_attempt(attempt, *, actor=None, appeal_id=None):
    """Fənnə bağlı, sınaq olmayan, BİTMİŞ cəhdin yekun balı → ``(status, FinalGrade | ResitRecord | None)``.

    Status: skip kodu (``SKIP_*`` — sayğac + log), ``grading_pending`` və ya registrar statusu
    (``written`` / ``retake`` / ``retake_closed``). Canlı körpü (``sync_attempt_to_journal``) və bərpa əmri
    (``sync_final_scores``) EYNİ yoldan keçir."""
    exam = attempt.exam
    subject_id = exam.subject_id
    category_skip = final_grade_skip_reason(exam)
    if category_skip is not None:
        # Gözlənilən hal (xəta deyil) → INFO; sayğac etiketi monitorinqdə görünür.
        return _skipped(category_skip, attempt, level=logging.INFO)
    organization = getattr(exam, "organization", None)
    if organization is None:
        return _skipped(SKIP_NO_ORGANIZATION, attempt)
    try:
        superseded = _superseded_by_later_final_attempt(attempt, subject_id)
    except Exception:  # hədəf yoxlanmadan rəsmi balı dəyişmə
        logger.exception("journal_sync: target resolution failed for attempt %s", getattr(attempt, "id", "?"))
        return _skipped(SKIP_WRITE_FAILED, attempt, level=None)
    if is_retake_exam(exam) and not _has_retake_chance(attempt, subject_id, organization):
        return _skipped(SKIP_RETAKE_WITHOUT_CHANCE, attempt)
    if superseded:
        # Audit 2026-09-28 EXA-01 / EX28-06: köhnə cəhdin apellyasiyası / gecikmiş
        # yoxlaması sonrakı (rəsmi) cəhdin balını əzməsin — gözlənilən hal, INFO.
        return _skipped(SKIP_SUPERSEDED_ATTEMPT, attempt, level=logging.INFO)

    is_expelled = getattr(attempt, "supervision_status", "") == "removed"
    percent = 0 if is_expelled else _attempt_percent(attempt)
    if percent is PERCENT_PENDING:
        return STATUS_GRADING_PENDING, None  # yazılı imtahan hələ yoxlanılmayıb — körpü sonra yenidən çağırılır
    if percent is None:
        return _skipped(SKIP_PERCENT_UNAVAILABLE, attempt)  # F-08: faiz alınmadı → görünən atlama

    by_user = _resolve_actor(attempt, actor)
    try:
        from apps.exams.services.exam_journal_link import linked_offering_ids
        from apps.registrar.public import record_final_result

        status, row = record_final_result(
            student=attempt.user,
            subject_id=subject_id,
            organization=organization,
            score_percent=percent,
            is_expelled=is_expelled,
            by_user=by_user,
            # Audit 2026-09-28 EXA-03: apellyasiya qərarı → ledger-də «apellyasiya» sətri.
            appeal_id=appeal_id,
            # 2026-10-18: 25% cəhdi (şans qeydindən sonra) ResitRecord-a gedir, əsas imtahan balına yox.
            attempt=attempt,
            # 2026-10-26: imtahanın bağlı jurnalları — midterm körpüsü ilə EYNİ qayda (tələbə oradadırsa oraya).
            offering_ids=linked_offering_ids(exam),
        )
    except Exception:  # körpü heç vaxt imtahanı sındırmır
        logger.exception("journal_sync: failed to write attempt %s to FinalGrade", getattr(attempt, "id", "?"))
        return _skipped(SKIP_WRITE_FAILED, attempt, level=None)
    if status == SKIP_OVERRIDDEN_RESULT:
        return _skipped(status, attempt, level=logging.INFO)
    if status == SKIP_NO_ENROLLMENT:
        # 2026-10-26: əvvəl səssiz no-op idi — tələbə jurnalda yoxdur, bal itir → WARNING + sayğac.
        return _skipped(SKIP_NO_ENROLLMENT, attempt)
    return status, row


def official_final_attempts(queryset):
    """Bitmiş final cəhdlərindən hər jurnal qeydiyyatı üzrə ən son başlamış rəsmi cəhdi seç (bərpa yolları üçün)."""
    from django.db.models import F

    from apps.exams.constants import ATTEMPT_FINISHED_STATUSES
    from apps.exams.services.access_policy import FINAL_EXAM_CATEGORY
    from apps.exams.services.journal_sync_scope import target_key

    rows = (
        queryset.filter(
            exam__subject__isnull=False,
            exam__exam_type_extended=FINAL_EXAM_CATEGORY,
            exam__is_deleted=False,
            is_trial=False,
            status__in=ATTEMPT_FINISHED_STATUSES,
        )
        .select_related("exam", "exam__organization", "user")
        .prefetch_related("exam__journal_offerings")
        .order_by("user_id", F("started_at").desc(nulls_last=True), "-pk")
    )
    seen = set()
    for attempt in rows.iterator(chunk_size=500):
        key = target_key(attempt)
        if key in seen:
            continue
        seen.add(key)
        yield attempt


def schedule_journal_sync(attempt, *, actor=None, appeal_id=None):
    """Jurnal yazısını TRANZAKSİYA TƏSDİQİNDƏN SONRAYA planla.

    Cəhd/bal yazısı geri qayıdarsa (rollback) jurnala yalan nəticə düşməsin;
    həmçinin körpünün gecikməsi imtahan sorğusunu bloklamasın. ``on_commit``
    atomik blok yoxdursa callback-i dərhal işlədir — hər iki halda doğru."""
    from django.db import transaction

    transaction.on_commit(lambda: sync_attempt_to_journal(attempt, actor=actor, appeal_id=appeal_id))


def registrar_block_reason(request, exam):
    """Tələbə bu fənn üzrə qayıba görə imtahandan kəsilibsə səbəb mətni, yoxsa ``None``.

    İmtahan jurnal fənninə bağlı deyilsə həmişə ``None`` (qapı tətbiq olunmur).
    """
    subject_id = getattr(exam, "subject_id", None)
    if not subject_id or not absence_gate_applies(exam):
        # Perf 2026-10-06: fənnsiz imtahan üçün `exam.organization` yüklənmir.
        # Sahib 2026-11-04: midterm qayıb limitinə görə kəsilmir (``absence_gate``).
        return None
    organization = getattr(exam, "organization", None)
    user = getattr(request, "user", None)
    if organization is None or user is None or not user.is_authenticated:
        return None
    if is_retake_exam(exam):
        return retake_block_reasons([exam], user).get(exam.pk)
    try:
        from apps.registrar.public import exam_eligibility

        elig = exam_eligibility(student=user, subject_id=subject_id, organization=organization)
    except Exception:
        logger.exception("journal_sync: eligibility check failed for exam %s", getattr(exam, "id", "?"))
        return None
    return elig.get("reason") if elig.get("barred") else None


def registrar_block_reasons(request, exams):
    """``registrar_block_reason``-un səhifə üzrə TOPLU variantı: ``{exam.id: səbəb | None}``.

    P1-3 (2026-09-10 auditi, 2026-09-12): tələbə imtahan siyahısı hər kart üçün
    qapını ayrıca çağırırdı (kart başına 5–8 sorğu).  Burada səhifənin fənləri
    təşkilat üzrə qruplaşdırılır və ``exam_eligibility_batch`` bir dəfə çağırılır;
    hər imtahan üçün cavab tək variantla eynidir (fənnsiz imtahan → ``None``,
    xəta → loglanıb ``None``).  Fasad qaydası qorunur: registrar tərəfi çağırış
    anında (lazy) import edilir.
    """
    exams = list(exams)
    reasons = {getattr(exam, "id", None): None for exam in exams}
    user = getattr(request, "user", None)
    if user is None or not user.is_authenticated:
        return reasons

    # 25% imtahanı qayıba yox, şans qeydinə baxır (qayıb qaydası şans veriləndə yoxlanıb).
    reasons.update(retake_block_reasons(exams, user))
    exams = [exam for exam in exams if not is_retake_exam(exam)]

    by_organization = {}
    for exam in exams:
        subject_id = getattr(exam, "subject_id", None)
        organization = getattr(exam, "organization", None)
        if not subject_id or organization is None or not absence_gate_applies(exam):
            continue
        by_organization.setdefault(organization.pk, (organization, set()))[1].add(subject_id)

    for organization, subject_ids in by_organization.values():
        try:
            from apps.registrar.public import exam_eligibility_batch

            eligibility = exam_eligibility_batch(student=user, subject_ids=subject_ids, organization=organization)
        except Exception:
            logger.exception("journal_sync: batch eligibility check failed for organization %s", organization.pk)
            continue
        for exam in exams:
            if getattr(exam, "organization_id", None) != organization.pk or not absence_gate_applies(exam):
                continue
            elig = eligibility.get(getattr(exam, "subject_id", None))
            if elig is None:
                continue
            reasons[exam.id] = elig.get("reason") if elig.get("barred") else None
    return reasons
