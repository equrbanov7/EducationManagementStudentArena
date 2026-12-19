"""İmtahan balının əl ilə sistemə daxil edilməsi — İmtahan Mərkəzi servisi.

SAHİBİN QƏRARI (2026-08, bağlayıcı): yazılı və praktiki imtahan KAĞIZ üzərində
(praktikidə kodda) keçir — sistemdən getmir. Balları sonradan İmtahan Mərkəzi
köçürür: dövr (tədris ili + semestr) → fənn → QRUP (açılış) → tələbə siyahısı →
hər tələbə üçün bal sahəsi; toplu yadda saxlama.

Qaydalar:

* **Qapı** — ``final_score.entry`` icazəsi (kateqoriya ``exams``). ``exam.*`` onu ƏHATƏ ETMİR
  (ayrıca prefiks); açar İM rəhbəri / işçisində açıq, RİM rəhbəri / rektorda ``*`` ilədir.
  Sahib 2026-12-19: RİM ƏMƏKDAŞI (``rim_staff``) bal daxil edə bilməz (``organizations 0101``).
* **Hədəf** — ``registrar.FinalGrade.exam_score``, ``finals.set_exam_score``
  üzərindən; audit izində mənbə «imtahan mərkəzi · əl ilə».
* **Cəhddən asılı deyil** — ENROLLMENT əsaslıdır (kağız imtahanda
  ``ExamAttempt`` yoxdur, spec E8).
* **Kilid** — jurnal kilidi bu yolu BLOKLAMIR: jurnal semestr sonunda bağlanır,
  imtahan ondan sonra keçir (bax ``finals.set_exam_score`` şərhi).
* **İdempotent** — eyni bal təkrar yazılsa nə dublikat sətir, nə audit yaranır.
* **İlk daxiletmə sərbəst, sonrakı dəyişiklik TƏQDİMATLI** — artıq yazılmış bal
  dəyişdirilirsə səbəb + qeyd + SƏNƏD üçü də məcburidir
  (``apps/registrar/corrections.py`` ilə eyni müqavilə).

Sübut sətirləri append-only ``ExamScoreEntry`` jurnalındadır. Tarixçə (qısa):

* 2026-09-12 — hər toplu yazı KÖÇÜRMƏ VƏRƏQİNƏ (``ExamScoreSheet``: tarix, yoxlayan,
  nəzarətçi, protokol №, skan) bağlanır; vərəqin skanı düzəliş SƏNƏDİ sayılır
  (``exam_score_sheets``, fayl idxalı ``exam_score_import`` — tək yazı yolu buradadır);
* 2026-09-14 — sual-sual ballar (``exam_score_questions``), giriş + imtahan ≤ 100,
  dəyişiklik növü ``correction`` / ``appeal``; oxu köməkçiləri ``exam_score_roster``-dədir;
* 2026-09-26 — BİTMİŞ dövr qaydası ``exam_score_period_lock.write_policy`` ilə;
* 2026-10-25 — MİDTERM / FİNAL (``exam_score_assessment``; midterm yazısı
  ``exam_score_midterm``), sütun-sütun tavan, 15 dəqiqə / RİM / apellyasiya qaydası.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction

from . import exam_score_appeal  # public fasad (accounts `service.exam_score_appeal.*`) + apellyasiya xanası
from . import exam_score_changes  # noqa: F401 — public fasad (`registrar.public`) üzərindən çatım
from . import exam_score_midterm  # noqa: F401 — eyni səbəb (midterm siyahısı, tələbə gecikməsi)
from . import exam_score_release  # noqa: F401 — eyni səbəb (tələbəyə görünmə gecikməsi — `registrar.public`)
from . import exam_score_assessment  # noqa: F401 — public fasad (accounts `service.exam_score_assessment.*`)
from . import exam_score_assessment as assessment_rules
from . import exam_score_period_lock  # noqa: F401 — eyni səbəb (accounts `service.exam_score_period_lock.*`)
from . import exam_score_period_lock as period_lock
from . import exam_score_questions  # noqa: F401 — eyni səbəb (accounts `service.exam_score_questions.*`)
from . import exam_score_questions as questions
from . import finals, gradebook
from .corrections import correction_author_name
from .exam_score_justification import fill as fill_justification
from .exam_score_justification import require_justification as _require_justification
from .exam_score_justification import waived as justification_waived
from .exam_score_roster import (  # noqa: F401 — re-eksport (public fasad `exam_score_entry` üzərindən)
    STATUS_ALL,
    STATUS_CHANGED,
    STATUS_CHOICES,
    STATUS_EMPTY,
    STATUS_RECORDED,
    entries_for_offering,
    entry_row,
    filter_roster_rows,
    group_ids_for_instructor,
    instructors_for_period,
    offering_label,
    offerings_for_subject,
    roster_for_offering,
    status_counts,
    subgroup_result_links,
    subjects_for_period,
    teachers_for_organization,
)
from .models import CorrectionReason, Enrollment, ExamAssessment, ExamScoreEntry, ExamScoreEntryKind, FinalGrade

#: Bu səthi açan icazə açarı (kataloq: ``organizations.permissions``).
ENTRY_PERMISSION = "final_score.entry"

#: Audit izində bal sətrinin yanına yazılan mənbə qeydi (spec E4).
SOURCE_NOTE = "imtahan mərkəzi · əl ilə"

_CTX = "registrar.exam_score_entry"


# ── İcazə ────────────────────────────────────────────────────────────────────


def _permission_scope(user, organization):
    from django.apps import apps as django_apps

    org_unit_model = django_apps.get_model("organizations", "OrgUnit")
    return org_unit_model.user_permission_scope(user, organization, ENTRY_PERMISSION)


def can_enter_exam_scores(user, organization) -> bool:
    """``final_score.entry`` icazəsi struktur əhatəsi verirmi (org və ya unit)."""
    if user is None or not getattr(user, "is_authenticated", False):
        return False
    if _is_superadmin(user):
        return True
    if organization is None:
        return False
    return _permission_scope(user, organization).has_structure_access


def _is_superadmin(user) -> bool:
    return bool(getattr(user, "is_superuser", False) or getattr(user, "is_superadmin", False))


def offering_in_actor_scope(user, organization, offering) -> bool:
    """Aktorun struktur alt-ağacı bu açılışı əhatə edirmi (fail-closed).

    Açar permission-editordan UNIT-scoped rola (dekan / kafedra müdiri) verilə bilər
    (``exam.*`` onu vermir) — onlar YALNIZ öz alt-ağaclarının qruplarına bal yaza
    bilməlidir. Org-səviyyə rollar (imtahan mərkəzi, RİM rəhbəri) hər açılışı görür.
    """
    if _is_superadmin(user):
        return True
    if organization is None or offering is None:
        return False
    from . import journal_scope

    return journal_scope.offering_in_actor_scope(user, organization, offering, permission=ENTRY_PERMISSION)


def offerings_in_actor_scope(user, organization, offerings):
    """``offerings`` siyahısını aktorun əhatəsinə görə BİR sorğu ilə süzür.

    Əvvəl seçici hər açılış üçün ``offering_in_actor_scope`` çağırırdı — 62 açılış
    = 62 əhatə + 62 təşkilat sorğusu (QA 2026-09-05 P2-5).
    """
    offerings = list(offerings)
    if not offerings:
        return []
    if _is_superadmin(user):
        return offerings
    if organization is None:
        return []
    from . import journal_scope

    scope = journal_scope.permission_scope_for(user, organization, ENTRY_PERMISSION)
    if not scope.has_structure_access:
        return []
    if scope.is_org_wide:
        return [o for o in offerings if not scope.excludes_unit(getattr(o, "group_id", None))]
    from django.apps import apps as django_apps

    group_ids = {getattr(o, "group_id", None) for o in offerings} - {None}
    org_unit_model = django_apps.get_model("organizations", "OrgUnit")
    allowed = set(
        org_unit_model.objects.filter(organization=organization, pk__in=group_ids)
        .filter(scope.unit_subtree_q())
        .values_list("pk", flat=True)
    )
    return [o for o in offerings if getattr(o, "group_id", None) in allowed]


def assert_offering_in_actor_scope(user, organization, offering):
    """Əhatədən kənar açılışda yazını fail-closed dayandır (öz qrupu / öz jurnalı — 403 + audit, 2026-11-08)."""
    from apps.organizations.public import guard_self_conflict

    guard_self_conflict(
        user, organization, action=ENTRY_PERMISSION, offering_id=offering.pk, group_id=offering.group_id
    )
    if not offering_in_actor_scope(user, organization, offering):
        raise PermissionDenied(pgettext(_CTX, "Bu açılış sizin struktur əhatənizdə deyil."))


# ── Yazı ─────────────────────────────────────────────────────────────────────


def _clean_score(raw, cap):
    """Bal TAM ədəddir (0..cap). Boş sətir → ``None`` (sətir buraxılır)."""
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    try:
        value = Decimal(text)
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationError(pgettext(_CTX, "Bal rəqəm olmalıdır."))
    if not value.is_finite() or value != value.to_integral_value():
        raise ValidationError(pgettext(_CTX, "Bal tam ədəd olmalıdır."))
    value = value.to_integral_value()
    if value < 0 or value > Decimal(int(cap)):
        raise ValidationError(pgettext(_CTX, "Bal 0 ilə %(max)s arasında olmalıdır.") % {"max": int(cap)})
    return value


def _same_score(old, new) -> bool:
    if old is None or new is None:
        return old is None and new is None
    return Decimal(old) == Decimal(new)


def assert_sheet_matches(sheet, *, organization_id, offering_id):
    """Partiya bu tenanta VƏ açılışa aiddirmi — deyilsə fail-closed ``ValidationError``.

    2026-09-13, Codex audit P2-09 (I3): eyni qayda modeldə
    (``ExamScoreEntry.clean``) və DB-də (``0073``
    ``registrar_exam_score_entry_sheet_guard`` trigger-i) təkrarlanır; burada
    məqsəd xətanın yazıdan ƏVVƏL, oxunaqlı mesajla çıxmasıdır — toplu yazıda
    bir dəfə (``save_roster_scores``), tək yazıda kilidin ardınca.
    """
    if sheet is None:
        return
    if sheet.offering_id != offering_id or sheet.organization_id != organization_id:
        raise ValidationError(pgettext(_CTX, "Köçürmə vərəqi bu açılışa aid deyil."))


def _change_kind(kind) -> str:
    """Dəyişiklik növü — dialoqda seçilən ``correction`` / ``appeal``; naməlum → ``correction``."""
    return kind if kind in ExamScoreEntryKind.change_kinds() else ExamScoreEntryKind.CORRECTION


def _latest_question_scores(enrollment, assessment=ExamAssessment.FINAL):
    """Sonuncu daxiletmənin sual balları (yoxdursa / tək bal rejimidirsə ``None``)."""
    row = (
        ExamScoreEntry.objects.filter(enrollment=enrollment, assessment=assessment)
        .exclude(kind=ExamScoreEntryKind.CONCESSION)  # 2026-12-08: güzəşt sətrində sual bölgüsü yoxdur
        .order_by("-created_at")
        .values_list("question_scores", flat=True)
        .first()
    )
    return row if row else None


def _entry_score_for(enrollment, scheme, entry_score):
    """Giriş balı — toplu yazıda çağıran verir (sorğusuz); tək yazıda burada oxunur."""
    if entry_score is not None:
        return entry_score
    return gradebook.entry_score_for(enrollment, scheme.entry_score_max)


@transaction.atomic
def record_exam_score(
    *,
    enrollment,
    score,
    by_user,
    reason="",
    note="",
    evidence=None,
    request=None,
    sheet=None,
    question_scores=None,
    kind="",
    entry_score=None,
    period_policy=None,
    rules=None,
):
    """Bir tələbənin imtahan balını yaz (ilkin daxiletmə və ya sənədli düzəliş / apellyasiya).

    Nəticə: yaradılan :class:`ExamScoreEntry` (bal dəyişibsə) və ya ``None``
    (dəyişiklik yoxdur — İDEMPOTENT təkrar daxiletmə).

    ``sheet`` — sətrin aid olduğu köçürmə partiyası (``ExamScoreSheet``);
    verilərsə sətir ona bağlanır və partiyanın skanı düzəliş sübutu sayılır.

    2026-09-14 (W2 `w2paper`):

    * ``question_scores`` — sual-sual xam ballar (siyahı). Verilərsə (və hamısı
      boş deyilsə) imtahan balı ONLARIN CƏMİDİR — ``score`` nəzərə alınmır
      (server avtoritetdir, JS-in canlı cəmi yalnız UX-dür). Şəbəkə
      (sual sayı / bir sualın tavanı) ``sheet``-dən, cəmin tavanı sxemdən;
    * ``kind`` — dəyişiklik növü: ``correction`` (sənədli düzəliş) və ya
      ``appeal`` (apellyasiya nəticəsi); ilkin daxiletmədə həmişə ``initial``;
    * ``entry_score`` — giriş balı (toplu yazıda çağıran batch ilə verir);
      giriş + imtahan ≤ 100 AÇIQ yoxlanır.

    2026-09-26: ``period_policy`` (``exam_score_period_lock.PeriodWritePolicy``,
    qapı ``save_roster_scores``-dadır) — bitmiş dövrdə yazılmış balın rejimsiz
    dəyişdirilməsi sətir xətasıdır; düzəliş rejimində HƏR yazı təqdimatlıdır və
    düzəliş növü ilə yazılır; «çox köhnə» dövrdə ilk daxiletmə də təqdimatlıdır.
    ``None`` = cari dövr qaydası (birbaşa çağıranlar, məs. köhnə nəticə baxışı).

    2026-10-25: ``rules`` (``exam_score_assessment.ChangeRules``) — «İmtahan balının daxil edilməsi»
    ekranının 15 dəqiqə / RİM / apellyasiya qaydası; ``None`` = köhnə sənədli düzəliş müqaviləsi.
    """
    # Lock the durable parent even when no FinalGrade exists yet. Concurrent
    # first writes must re-read the score and require correction evidence.
    enrollment = (
        Enrollment.objects.select_for_update(of=("self",))
        .select_related("offering", "organization")
        .get(pk=enrollment.pk, organization_id=enrollment.organization_id)
    )
    # Partiya başqa açılışa/tenanta aiddirsə sətir ona bağlana bilməz — hər
    # şeydən ƏVVƏL (boş və ya eyni bal olsa belə) fail-closed (P2-09, 2026-09-13).
    assert_sheet_matches(sheet, organization_id=enrollment.organization_id, offering_id=enrollment.offering_id)
    scheme = gradebook.ensure_assessment_scheme(offering=enrollment.offering)
    cap = finals.exam_score_max(scheme)
    cleaned_questions, new_score = clean_row_score(score=score, question_scores=question_scores, sheet=sheet, cap=cap)
    if new_score is None:
        return None  # boş sahə = toxunma (kütləvi silinmə riskini aradan qaldırır)
    # Sahibin sözü: «yekun bal 100-dən çox ola bilməz» — tavanlar örtsə də açıq yoxla.
    questions.assert_total_within_hundred(_entry_score_for(enrollment, scheme, entry_score), new_score)

    current = FinalGrade.objects.filter(enrollment=enrollment).first()
    old_score = current.exam_score if current is not None else None
    policy = period_policy or period_lock.CURRENT_PERIOD
    entry_kind = change_decision(
        old_score=old_score,
        new_score=new_score,
        cleaned_questions=cleaned_questions,
        latest_question_scores=lambda: _latest_question_scores(enrollment),
        policy=policy,
        reason=reason,
        note=note,
        evidence=evidence,
        sheet=sheet,
        kind=kind,
        rules=rules,
        enrollment_id=enrollment.pk,
        by_user=by_user,
    )
    if entry_kind is None:
        return None  # eyni bal → nə dublikat sətir, nə audit

    entry = new_entry(
        enrollment=enrollment,
        organization=enrollment.organization,
        entry_kind=entry_kind,
        old_score=old_score,
        new_score=new_score,
        cleaned_questions=cleaned_questions,
        reason=reason,
        note=note,
        evidence=evidence,
        by_user=by_user,
        author_name=correction_author_name(by_user, request),
        sheet=sheet,
    )
    # Fayl (şəkil/PDF) ölçü + tip validatorları BAL YAZILMAMIŞDAN ƏVVƏL işləsin.
    entry.full_clean(exclude=["entered_by", "sheet"], validate_constraints=False)  # CHECK-lər DB-dədir (0104)

    final_grade = finals.set_exam_score(
        enrollment=enrollment, score=new_score, by_user=by_user, source_note=SOURCE_NOTE
    )
    if final_grade is None:
        # Qeydiyyat artıq aktiv deyil (köçürülüb/ləğv olunub) — sətir yazılmır.
        raise ValidationError(inactive_enrollment_message())

    entry.save()
    log_action(
        **entry_log(
            entry,
            by_user=by_user,
            organization=enrollment.organization,
            policy=policy,
            request=request,
            cleaned_questions=cleaned_questions,
        )
    )
    return entry


# ── Ortaq qərar köməkçiləri (tək yazı + toplu yazı ``exam_score_bulk``) ──────


def inactive_enrollment_message() -> str:
    return pgettext(_CTX, "Bu qeydiyyat aktiv deyil — bal yazılmadı.")


def clean_row_score(*, score, question_scores, sheet, cap):
    """Sətrin balı → ``(sual balları | None, imtahan balı | None)``; boş sətir ``(None, None)``.

    Sual balları verilibsə (hamısı boş deyilsə) imtahan balı onların CƏMİDİR; şəbəkə
    vərəqdəndir, vərəqsiz tək yazıda (köhnə çağıranlar) defolt 5 × 10.
    """
    if not questions.is_blank_list(question_scores):
        grid = (
            {
                "question_count": sheet.question_count,
                "question_max": sheet.question_max,
                "question_maxes": sheet.question_maxes,  # 2026-10-25: sütun-sütun tavan
            }
            if sheet is not None
            else questions.question_defaults()
        )
        return questions.clean_question_scores(question_scores, cap=cap, **grid)
    return None, _clean_score(score, cap)


def change_decision(
    *,
    old_score,
    new_score,
    cleaned_questions,
    latest_question_scores,
    policy,
    reason,
    note,
    evidence,
    sheet,
    kind="",
    rules=None,
    enrollment_id=None,
    by_user=None,
    appeal_cell=False,
):
    """Yazı lazımdırmı: ``None`` — eyni bal (toxunma); əks halda yazılacaq sətrin NÖVÜ (``ExamScoreEntryKind``).

    Eyni cəm, fərqli sual bölgüsü də DƏYİŞİKLİKDİR (``latest_question_scores()`` yalnız onda); bitmiş dövr
    qaydası, təqdimat (səbəb + qeyd + sənəd) və apellyasiya xanası (``appeal_cell``) burada yoxlanır.

    2026-10-25: cari dövrdə yazılmış balın dəyişdirilməsi ``rules`` ilə — 15 dəqiqə pəncərəsi
    (``window_edit``), sonra apellyasiya (sənəd məcburi) və ya RİM rəhbərinin təqdimatı
    (``exam_score_assessment.decide_after_window``); ``rules=None`` köhnə təqdimatlı müqavilədir.
    """
    if _same_score(old_score, new_score):
        if cleaned_questions is None or questions.split_unchanged(latest_question_scores(), cleaned_questions):
            return None
    blank_appeal = appeal_cell and old_score is None  # sahib 2026-11-18: balsız tələbəyə də apellyasiya
    if old_score is not None and policy.changes_blocked:
        raise period_lock.change_blocked_error()
    if old_score is None and not policy.correction_mode and not blank_appeal:
        if policy.every_write_needs_submission and not justification_waived(by_user, evidence=evidence, sheet=sheet):
            period_lock.require_submission(  # «çox köhnə» dövrə ilk köçürmə — sənədlə (superadmin sənədsiz)
                reason=reason, note=note, evidence=evidence or (sheet.evidence if sheet is not None else None)
            )
        return ExamScoreEntryKind.INITIAL
    if (old_score is None and not blank_appeal) or policy.correction_mode or rules is None:
        _require_justification(reason=reason, note=note, evidence=evidence, sheet=sheet, by_user=by_user)
        return _change_kind(kind)
    return assessment_rules.decide_after_window(
        rules=rules,
        enrollment_id=enrollment_id,
        kind=kind,
        reason=reason,
        note=note,
        evidence=evidence,
        sheet=sheet,
        require_justification=_require_justification,
        appeal_cell=appeal_cell,
        by_user=by_user,
    )


def new_entry(
    *,
    enrollment,
    organization,
    entry_kind,
    old_score,
    new_score,
    cleaned_questions,
    reason,
    note,
    evidence,
    by_user,
    author_name,
    sheet,
    assessment=ExamAssessment.FINAL,
):
    """Yazılacaq (hələ saxlanmamış) ``ExamScoreEntry`` sətri (``entry_kind`` — ``change_decision`` nəticəsi)."""
    reason, note = fill_justification(
        by_user, entry_kind=entry_kind, reason=reason, note=note, evidence=evidence, sheet=sheet
    )
    if reason not in CorrectionReason.values:
        reason = CorrectionReason.APPEAL if entry_kind == ExamScoreEntryKind.APPEAL else ""
    return ExamScoreEntry(
        organization=organization,
        enrollment=enrollment,
        kind=entry_kind,
        assessment=assessment,
        old_score=old_score,
        new_score=new_score,
        question_scores=cleaned_questions,
        reason=reason,
        note=(note or "").strip(),
        evidence=evidence or "",
        entered_by=by_user,
        entered_by_name=author_name,
        sheet=sheet,
    )


def entry_log(entry, *, by_user, organization, policy, request, cleaned_questions) -> dict:
    """``log_action`` arqumentləri — daxiletmə sətrinin audit qeydi (tək və toplu yol eyni)."""
    return {
        "action": AuditAction.UPDATE,
        "user": by_user,
        "organization": organization,
        "obj": entry,
        "reason": f"exam score entry: {entry.assessment} {entry.kind}" + _period_audit_suffix(policy),
        "request": request,
        "resource_type": "registrar.exam_score_entry",
        "resource_id": str(entry.pk),
        "changes": [
            {
                "field": "exam_score",
                "old": str(entry.old_score) if entry.old_score is not None else "—",
                "new": str(entry.new_score),
            },
            *(
                [{"field": "question_scores", "old": "—", "new": ",".join(str(v) for v in cleaned_questions)}]
                if cleaned_questions is not None
                else []
            ),
        ],
    }


def record_appeal_score_change(*, enrollment, old_score, new_score, by_user, appeal_id, note=""):
    """Rəqəmsal apellyasiya qərarının jurnal balına təsirini ledger-ə yaz (Audit 2026-09-28 EXA-03).

    ``FinalGrade``-i YAZMIR (bunu ``exam_bridge.record_exam_result`` edir) — yalnız
    ``ExamScoreEntry(kind=appeal)`` sətri əlavə edir ki, «Dəyişən nəticələr» və cəhd
    tarixçəsi apellyasiya dəyişikliyini göstərsin. Sübut sənədi tələb olunmur:
    sübut rəqəmsal apellyasiyanın özüdür (``note``-da id). Bal dəyişməyibsə ``None``.
    """
    if new_score is None or _same_score(old_score, new_score):
        return None
    entry = ExamScoreEntry(
        organization=enrollment.organization,
        enrollment=enrollment,
        kind=ExamScoreEntryKind.APPEAL,
        old_score=old_score,
        new_score=new_score,
        reason=CorrectionReason.APPEAL,
        note=(note or f"Rəqəmsal apellyasiya #{appeal_id}").strip(),
        entered_by=by_user,
        entered_by_name=correction_author_name(by_user),
    )
    entry.save()
    return entry


def _period_audit_suffix(policy) -> str:
    if policy.correction_mode:
        return " · past-period correction"
    if policy.every_write_needs_submission:
        return " · past-period first entry (document)"
    return " · past-period first entry" if policy.locked else ""


def save_roster_scores(*, offering, rows, by_user, request=None, sheet=None, correction_mode=False, rules=None):
    """Formadan gələn sətirləri toplu yaz.

    ``rows`` — ``{"enrollment_id", "score", "reason", "note", "evidence",
    "question_scores", "kind"}`` lüğətləri (son ikisi opsional, 2026-09-14).
    Bir sətrin rədd olunması (məs. sənədsiz dəyişiklik) digərlərinin yazılmasını
    dayandırmır; xətalar toplanıb geri qaytarılır.

    ``sheet`` — bütün sətirlərin bağlandığı köçürmə partiyası (2026-09-12);
    sayğacları çağıran tərəf ``exam_score_sheets.finalize_sheet`` ilə yazır.

    Nəticə: ``{"written", "skipped", "failed", "total", "errors": [(ad, mesaj), …],
    "failed_by_enrollment": {enrollment_id: mesaj}}`` (sonuncu — eyni adlı iki
    tələbənin xətası qarışmasın deyə, fayl idxalı üçün).

    2026-09-26: bitmiş dövrdə yazı ``PermissionDenied`` ilə DAYANIR, əgər aktor
    RİM rəhbəri / superadmin deyilsə və ``correction_mode`` göndərilibsə; qalan
    qaydalar (dəyişiklik bağlıdır / təqdimat) sətir-sətir ``period_policy`` ilə.

    2026-10-08 (tutum): yazı TOPLUDUR, sorğu sayı sətir sayından asılı deyil — ``exam_score_bulk``.

    2026-10-25: vərəqin ``assessment``-i midterm-dirsə yazı jurnalın «Midterm» xanasına gedir
    (``exam_score_midterm``); dəyişiklik qaydası (15 dəqiqə / RİM / apellyasiya) hər ikisində
    ``ChangeRules`` ilə (``rules=None`` → bu sorğu üçün qurulur).
    """
    policy = period_lock.write_policy(user=by_user, offering=offering, correction_mode=correction_mode)
    # Yad partiya = bütün toplu yazı DAYANIR (sətir-sətir N eyni xəta əvəzinə
    # bir aydın xəta; heç bir savepoint açılmır) — P2-09, 2026-09-13.
    assert_sheet_matches(sheet, organization_id=offering.organization_id, offering_id=offering.pk)
    assessment = getattr(sheet, "assessment", None) or ExamAssessment.FINAL
    assessment_rules.assert_assessment_allowed(offering, assessment)
    if rules is None:
        rules = assessment_rules.ChangeRules.build(
            user=by_user,
            organization=offering.organization,
            enrollment_ids=[row.get("enrollment_id") for row in rows],
            assessment=assessment,
        )
    if assessment == ExamAssessment.MIDTERM:
        from . import exam_score_midterm as writer
    else:
        from . import exam_score_bulk as writer

    # 2026-11-17: imtahan + apellyasiya xanası — apellyasiya üstündür (``exam_score_appeal``).
    return exam_score_appeal.save_rows(
        writer, offering=offering, rows=rows, by_user=by_user, request=request, sheet=sheet, policy=policy, rules=rules
    )


def _student_label(enrollment) -> str:
    student = enrollment.student
    return student.get_full_name() or student.username
