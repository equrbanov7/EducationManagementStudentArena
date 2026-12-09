"""GÜZƏŞT — İmtahan Mərkəzi / RİM rəhbərinin sənədli qərarı ilə mövcud bala əlavə bal (sahib 2026-12-08).

Sahib: «Güzəşt o balın üzərinə gəlir, yekunu keçməsin — tələbə 70 yığıb, güzəşt 2 → 72». Qaydalar:

* **Kim verir** — İmtahan Mərkəzinin rəhbəri / əməkdaşı və RİM rəhbəri (superadmin də): apellyasiya icazəsi ilə
  EYNİ açar (:func:`can_grant` = ``exam_score_period_lock.change_permissions(...)[1]``). Qalanlar yalnız görür.
* **«Kimin qərarı ilə»** — :func:`candidates`: təşkilatın həmin üç rolda AKTİV üzvləri (BİR sorğu) + cari aktor
  (defolt seçili). Server siyahıdan kənar ``decided_by``-ı rədd edir (saxta POST).
* **Harada** — midterm (jurnalın «Midterm» ``ComponentScore``-u) və final (``FinalGrade.exam_score``). Bal YALNIZ
  mövcud bala verilir; güzəşt effektiv bala BİŞİRİLİR — yekun bal, jurnal, transkript, analitika heç nəyi ayrıca
  hesablamır. Bölgü (imtahan / apellyasiya / güzəşt) append-only jurnaldan oxunur — ``exam_score_ledger``.
* **Tavan** — komponent + güzəşt ≤ komponentin maksimumu (midterm 30 / final 50) VƏ yekun (giriş + imtahan +
  bonus + güzəşt) ≤ 100; aşan məbləğ «Ən çox N bal güzəşt verilə bilər» ilə rədd olunur (UI eyni qaydanı göstərir).
* **Sənəd MƏCBURİDİR**, qeyd istəyə bağlı; ləğv (:func:`revoke_concession`) — mənfi deltalı YENİ güzəşt sətri,
  qeyd məcburi. Eyni anda bir güzəşt: dəyişmək üçün əvvəl ləğv edilir.
* **Dövr kilidi** — apellyasiya ilə eyni: bitmiş dövrdə yalnız RİM rəhbərinin düzəliş rejimində.
* **Midterm** jurnal bağlansa da yazılır (rəsmi sənədli qərar) — ``journal_unlock`` ilə, qiymət izi fail-closed.
* **Qoruyucu** — güzəşt qüvvədə olan sətirdə imtahan / apellyasiya xanası və fayl idxalı balı dəyişmir
  (:func:`guard_rows`: eyni bal səssizcə atılır, fərqli bal «Güzəşt verilib — əvvəl güzəşti ləğv edin»).
  Onlayn cəhdin yenidən hesablanması güzəşt sətrini «sonrakı rəsmi yazı» sayır (``exam_score_precedence``).

* **Ləğv** yalnız cari bal = ``bölgü.base + güzəşt`` olduqda — bal güzəştdən sonra jurnal xarici yolla dəyişibsə
  ləğv rədd olunur (kor çıxma yoxdur). Jurnalın sənədli Midterm düzəlişi güzəşt qüvvədəykən rədd olunur
  (:func:`assert_component_free`, ``item_corrections``).

Kilid sırası layihə boyu eynidir (midterm yazısı, ``correction_target_locks.lock_component``): açılış →
(midterm komponenti) → qeydiyyat → bal sətri. Heç bir
``apps.exams`` / ``apps.accounts`` importu yoxdur (module_deps).
"""

from __future__ import annotations

import uuid
from decimal import ROUND_FLOOR, Decimal, InvalidOperation

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import DatabaseError, transaction
from django.utils.translation import pgettext

from core.roles import ProfileRole

from . import exam_score_assessment as assessment_rules
from . import exam_score_period_lock as period_lock
from . import finals, grade_audit, gradebook
from .audit_write import AuditWriteFailed, audit_failure_message
from .corrections import correction_author_name
from .exam_score_ledger import ledger_for, split_history
from .models import (
    ComponentScore,
    CourseOffering,
    Enrollment,
    ExamAssessment,
    ExamScoreEntry,
    ExamScoreEntryKind,
    FinalGrade,
)

_CTX = "registrar.exam_score_entry"

CONCESSION = ExamScoreEntryKind.CONCESSION
SOURCE_NOTE = "imtahan mərkəzi · güzəşt"
#: Formanın əməl açarları (``accounts`` görünüşü ``exam_score_entry`` POST-unda paylayır).
GRANT_ACTION = "grant_concession"
REVOKE_ACTION = "revoke_concession"
#: «Kimin qərarı ilə» — bu rolların aktiv üzvləri (``exam_center`` köhnə ad = rəhbər).
DECIDER_ROLES = (
    ProfileRole.EXAM_CENTER_HEAD,
    ProfileRole.EXAM_CENTER_STAFF,
    ProfileRole.EXAM_CENTER,
    ProfileRole.IKT_REHBER,
)
_HUNDRED = Decimal(100)
_ZERO = Decimal(0)


# ── İcazə və qərar verənlər ─────────────────────────────────────────────────


def can_grant(user, organization) -> bool:
    """Güzəşti verə / ləğv edə bilərmi — apellyasiya açarı ilə eyni (RİM rəhbəri, İM rəhbəri / əməkdaşı)."""
    return bool(period_lock.change_permissions(user, organization)[1])


def _role_label(role_name) -> str:
    role = ProfileRole.normalize_membership_role_name(role_name)
    if role == ProfileRole.IKT_REHBER:
        return pgettext(_CTX, "RİM rəhbəri")
    if role == ProfileRole.EXAM_CENTER_STAFF:
        return pgettext(_CTX, "İmtahan Mərkəzinin əməkdaşı")
    return pgettext(_CTX, "İmtahan Mərkəzinin rəhbəri")


def _person(first, last, username) -> str:
    return f"{first or ''} {last or ''}".strip() or (username or "")


def candidates(organization, *, current_user=None) -> list:
    """``[{id, pk, name, role}]`` — qərar verə bilənlər (BİR sorğu); cari aktor siyahıda yoxdursa başa əlavə olunur."""
    result, seen = [], set()
    if organization is not None:
        from django.apps import apps as django_apps

        membership = django_apps.get_model("organizations", "Membership")
        rows = (
            membership.objects.filter(
                organization=organization,
                is_active=True,
                role__is_active=True,
                role__name__in=DECIDER_ROLES,
                user__is_active=True,
            )
            .order_by("user__last_name", "user__first_name", "user__username")
            .values_list("user_id", "user__first_name", "user__last_name", "user__username", "role__name")
        )
        for user_id, first, last, username, role in rows:
            key = str(user_id)
            if key in seen:
                continue
            seen.add(key)
            result.append({"id": key, "pk": user_id, "name": _person(first, last, username), "role": _role_label(role)})
    if current_user is not None and getattr(current_user, "pk", None) and str(current_user.pk) not in seen:
        name = current_user.get_full_name() or current_user.username
        result.insert(0, {"id": str(current_user.pk), "pk": current_user.pk, "name": name, "role": ""})
    return result


def _decider(organization, by_user, raw_id) -> dict:
    options = candidates(organization, current_user=by_user)
    wanted = str(raw_id or "").strip() or str(getattr(by_user, "pk", "") or "")
    for option in options:
        if option["id"] == wanted:
            return option
    raise ValidationError(pgettext(_CTX, "Qərarı verən şəxs siyahıdan seçilməlidir."))


# ── Məbləğ və tavan ─────────────────────────────────────────────────────────


def cap_message(limit) -> str:
    return pgettext(_CTX, "Ən çox %(n)s bal güzəşt verilə bilər.") % {"n": int(limit)}


def clean_amount(raw) -> int:
    """Güzəşt məbləği — müsbət tam ədəd."""
    try:
        value = Decimal(str(raw or "").strip().replace(",", "."))
    except (InvalidOperation, ValueError):
        value = None
    if value is None or not value.is_finite() or value != value.to_integral_value() or value < 1:
        raise ValidationError(pgettext(_CTX, "Güzəşt 1 və ya daha böyük tam ədəd olmalıdır."))
    return int(value)


def max_amount(*, current, cap, raw_total) -> int:
    """Verilə biləcək ən böyük güzəşt: komponent tavanı və yekun ≤ 100 (ikisinin kiçiyi, mənfi deyil)."""
    by_cap = Decimal(cap) - Decimal(current or 0)
    by_total = (_HUNDRED - Decimal(raw_total or 0)).to_integral_value(rounding=ROUND_FLOOR)
    return int(max(_ZERO, min(by_cap, by_total)))


def raw_total(result) -> Decimal:
    """Clamp-sız «giriş + əsas imtahan + bonus» (25 %-dən əvvəl) — tavan və önbaxış buna əsaslanır."""
    return (
        Decimal(result.get("entry_score") or 0)
        + Decimal(result.get("exam_score") or 0)
        + Decimal(result.get("bonus") or 0)
    )


def midterm_cap(offering, component) -> int:
    from .language_level_grading import MIDTERM_MAX, is_level

    return int(MIDTERM_MAX) if is_level(offering) else int(component.max_score)


# ── Oxu: qüvvədə olan güzəştlər ─────────────────────────────────────────────


def active_concessions(enrollment_ids, assessment) -> dict:
    """``{str(enrollment_id): ScoreSplit}`` — yalnız qüvvədə olan güzəşti olanlar (BİR sorğu)."""
    splits = ledger_for(enrollment_ids, assessments=(assessment,), only_changed=True)
    return {key[0]: split for key, split in splits.items() if split.concession}


def _history(enrollment, assessment) -> list:
    return list(
        ExamScoreEntry.objects.filter(enrollment=enrollment, assessment=assessment)
        .order_by("-created_at")
        .values("id", "kind", "old_score", "new_score")
    )


def preview_rows(offering, rows, assessment) -> None:
    """Dialoqun önbaxışı: güzəşt verilə bilən sətirlərə ``concession_current`` / ``_cap`` / ``_raw_total`` / ``_max``.

    Final sətri giriş / imtahan / bonusu onsuz da daşıyır (sorğusuz); midterm siyahısında yekun yoxdur — toplu dəst
    (``finals_batch``) bir dəfə qurulur, sorğu sayı siyahı ölçüsündən asılı deyil.
    """
    targets = [row for row in rows if row.get("has_score") and not row.get("concession_set")]
    if not targets:
        return
    results = {}
    if assessment == ExamAssessment.MIDTERM:
        from . import finals_batch

        enrollments = [row["enrollment"] for row in targets]
        batch = finals_batch.build(enrollments, organization=offering.organization)
        scheme = gradebook.ensure_assessment_scheme(offering=offering)
        for enrollment in enrollments:
            results[enrollment.pk] = finals.compute_final_result(enrollment=enrollment, scheme=scheme, batch=batch)
    for row in targets:
        result = results.get(row["enrollment"].pk, row)
        current, cap, total = Decimal(row["exam_score"]), int(row["exam_score_max"]), raw_total(result)
        row["concession_current"] = int(current)
        row["concession_cap"] = cap
        row["concession_raw_total"] = f"{total.normalize():f}"
        row["concession_max"] = max_amount(current=current, cap=cap, raw_total=total)


# ── Yazı ─────────────────────────────────────────────────────────────────────


def _lock(enrollment, assessment):
    """Açılış → (midterm komponenti) → qeydiyyat kilidi; ``(enrollment, offering, component|None)`` (təzə oxu)."""
    offering = CourseOffering.objects.select_for_update().get(pk=enrollment.offering_id)
    component = None
    if assessment == ExamAssessment.MIDTERM:
        from .exam_score_midterm import midterm_component
        from .models import AssessmentComponent

        component = AssessmentComponent.objects.select_for_update().get(pk=midterm_component(offering).pk)
    enrollment = (
        Enrollment.objects.select_for_update(of=("self",))
        .select_related("offering", "offering__period", "organization", "student")
        .get(pk=enrollment.pk, organization_id=enrollment.organization_id)
    )
    if enrollment.status != Enrollment.Status.ENROLLED:
        raise ValidationError(pgettext(_CTX, "Bu qeydiyyat aktiv deyil — bal yazılmadı."))
    assessment_rules.assert_assessment_allowed(enrollment.offering, assessment)
    return enrollment, enrollment.offering, component


def _guard_actor(by_user, offering, correction_mode):
    if not can_grant(by_user, offering.organization):
        raise PermissionDenied(
            pgettext(_CTX, "Güzəşti yalnız İmtahan Mərkəzinin rəhbəri / əməkdaşı və RİM rəhbəri verə bilər.")
        )
    policy = period_lock.write_policy(user=by_user, offering=offering, correction_mode=correction_mode)
    if policy.changes_blocked:
        raise period_lock.change_blocked_error()


class _Target:
    """Bir qeydiyyat × imtahanın cari balı (kilidli) və onu yazan üsul."""

    def __init__(self, enrollment, offering, assessment, component=None):
        self.enrollment, self.offering, self.assessment = enrollment, offering, assessment
        self.cell, self.component = None, component
        if assessment == ExamAssessment.MIDTERM:  # komponent ``_lock``-da qeydiyyatdan ƏVVƏL kilidlənib
            self.cell = (
                ComponentScore.objects.select_for_update()
                .filter(component=self.component, enrollment=enrollment)
                .first()
            )
            self.current = self.cell.score if self.cell is not None else None
            self.cap = midterm_cap(offering, self.component)
        else:
            grade = FinalGrade.objects.filter(enrollment=enrollment).first()
            self.current = grade.exam_score if grade is not None else None
            self.cap = assessment_rules.cap_for(offering, ExamAssessment.FINAL)

    def write(self, new_score, *, by_user, request):
        if self.assessment != ExamAssessment.MIDTERM:
            grade = finals.set_exam_score(
                enrollment=self.enrollment, score=new_score, by_user=by_user, source_note=SOURCE_NOTE
            )
            if grade is None:
                raise ValidationError(pgettext(_CTX, "Bu qeydiyyat aktiv deyil — bal yazılmadı."))
            return
        from core.rls import journal_unlock

        from .exam_score_midterm import AUDIT_KIND

        old = self.cell.score
        with journal_unlock():  # rəsmi sənədli qərar — bağlı jurnalda da (2026-12-08)
            self.cell.score, self.cell.entered_by = new_score, by_user
            self.cell.save(update_fields=["score", "entered_by", "updated_at"])
        grade_audit.log_grade_changes(
            offering=self.offering,
            by_user=by_user,
            kind=AUDIT_KIND,
            changes=[
                {
                    "student": grade_audit.student_label(self.enrollment),
                    "item": self.component.name,
                    "old": grade_audit.score_repr(old),
                    "new": grade_audit.score_repr(new_score),
                    "source": "exam_score_concession",
                    "note": SOURCE_NOTE,
                }
            ],
            fail_closed=True,
            request=request,
        )
        finals.evaluate_resit(enrollment=self.enrollment, by_user=by_user)


def _log(entry, *, by_user, request, amount):
    from core.audit import log_action
    from core.constants import AuditAction

    try:
        with transaction.atomic():
            log_action(
                action=AuditAction.UPDATE,
                user=by_user,
                organization=entry.enrollment.organization,
                obj=entry,
                reason=f"exam score concession: {entry.assessment} {amount:+d} · decided by {entry.decided_by_name}",
                request=request,
                resource_type="registrar.exam_score_entry",
                resource_id=str(entry.pk),
                changes=[
                    {"field": "exam_score", "old": str(int(entry.old_score)), "new": str(int(entry.new_score))},
                    {"field": "concession", "old": "—", "new": f"{amount:+d}"},
                    {"field": "decided_by", "old": "—", "new": entry.decided_by_name},
                ],
            )
    except DatabaseError as exc:
        raise AuditWriteFailed("exam score concession audit") from exc


def _invalidate(offering) -> None:
    """«Yekun nəticələr»: bu açılış commit-dən sonra çirkli — növbəti oxu (hər prosesdə) onu yerində yeniləyir.
    (2026-12-09: əvvəl yalnız Redis açarı silinirdi — proses yaddaşındakı köhnə dəst göstərilməyə davam edirdi.)"""
    from . import final_results

    final_results.invalidate(offering.organization_id, offering.period_id, offering_ids=[offering.pk])


def _entry(enrollment, assessment, *, old, new, note, evidence, by_user, request, decider):
    entry = ExamScoreEntry(
        organization=enrollment.organization,
        enrollment=enrollment,
        kind=CONCESSION,
        assessment=assessment,
        old_score=old,
        new_score=new,
        note=(note or "").strip(),
        evidence=evidence or "",
        entered_by=by_user,
        entered_by_name=correction_author_name(by_user, request),
        decided_by_id=decider["pk"],
        decided_by_name=decider["name"],
    )
    entry.full_clean(exclude=["entered_by", "sheet", "decided_by"], validate_unique=False, validate_constraints=False)
    return entry


@transaction.atomic
def record_concession(
    *, enrollment, assessment, amount, evidence, by_user, decided_by_id="", note="", request=None, correction_mode=False
):
    """Güzəşti yaz → yaradılan ``ExamScoreEntry(kind=concession)``; qayda pozulursa ``ValidationError``."""
    assessment = assessment_rules.clean_assessment(assessment)
    enrollment, offering, component = _lock(enrollment, assessment)
    _guard_actor(by_user, offering, correction_mode)
    amount = clean_amount(amount)
    decider = _decider(offering.organization, by_user, decided_by_id)
    if not evidence:
        raise ValidationError(pgettext(_CTX, "Güzəşt qərarının sənədi yüklənməlidir."))
    if split_history(_history(enrollment, assessment)).concession:
        raise ValidationError(pgettext(_CTX, "Bu tələbəyə artıq güzəşt verilib — dəyişmək üçün əvvəl onu ləğv edin."))
    target = _Target(enrollment, offering, assessment, component)
    if target.current is None:
        raise ValidationError(pgettext(_CTX, "Güzəşt yalnız yazılmış bala verilir — əvvəlcə balı daxil edin."))
    result = finals.compute_final_result(enrollment=enrollment)
    limit = max_amount(current=target.current, cap=target.cap, raw_total=raw_total(result))
    if amount > limit:
        raise ValidationError(cap_message(limit))
    new_score = Decimal(target.current) + amount
    entry = _entry(
        enrollment,
        assessment,
        old=target.current,
        new=new_score,
        note=note,
        evidence=evidence,
        by_user=by_user,
        request=request,
        decider=decider,
    )
    target.write(new_score, by_user=by_user, request=request)
    entry.save()
    _log(entry, by_user=by_user, request=request, amount=amount)
    _invalidate(offering)
    return entry


@transaction.atomic
def revoke_concession(*, enrollment, assessment, note, by_user, request=None, evidence=None, correction_mode=False):
    """Qüvvədə olan güzəşti ləğv et — mənfi deltalı yeni güzəşt sətri (qeyd məcburi)."""
    assessment = assessment_rules.clean_assessment(assessment)
    enrollment, offering, component = _lock(enrollment, assessment)
    _guard_actor(by_user, offering, correction_mode)
    if not (note or "").strip():
        raise ValidationError(pgettext(_CTX, "Güzəştin ləğvi üçün qeyd (səbəb) yazılmalıdır."))
    split = split_history(_history(enrollment, assessment))
    active = split.concession
    if not active:
        raise ValidationError(pgettext(_CTX, "Bu tələbənin qüvvədə olan güzəşti yoxdur."))
    target = _Target(enrollment, offering, assessment, component)
    if target.current is None:
        raise ValidationError(pgettext(_CTX, "Bu tələbənin qüvvədə olan güzəşti yoxdur."))
    if split.base is None or Decimal(target.current) != split.base + active:
        # Bal güzəştdən sonra jurnal xarici yolla dəyişib — kor çıxma tələbədən bal ala bilər.
        raise ValidationError(
            pgettext(_CTX, "Bal güzəştdən sonra başqa yolla dəyişdirilib — güzəşt avtomatik ləğv edilə bilməz.")
        )
    new_score = Decimal(target.current) - active
    decider = {"pk": by_user.pk, "name": by_user.get_full_name() or by_user.username}
    entry = _entry(
        enrollment,
        assessment,
        old=target.current,
        new=new_score,
        note=note,
        evidence=evidence,
        by_user=by_user,
        request=request,
        decider=decider,
    )
    target.write(new_score, by_user=by_user, request=request)
    entry.save()
    _log(entry, by_user=by_user, request=request, amount=int(new_score - Decimal(target.current)))
    _invalidate(offering)
    return entry


# ── Toplu yazının qoruyucusu (imtahan / apellyasiya xanası, fayl idxalı) ──────


def locked_message() -> str:
    return pgettext(_CTX, "Güzəşt verilib — əvvəl güzəşti ləğv edin.")


def assert_component_free(component, enrollment) -> None:
    """Jurnalın sənədli komponent düzəlişi: Midterm balında güzəşt qüvvədədirsə ``ValidationError``.

    ``item_corrections.apply_component_correction`` komponent + qeydiyyat kilidindən SONRA çağırır.
    """
    if not split_history(_history(enrollment, ExamAssessment.MIDTERM)).concession:
        return
    from .exam_score_midterm import midterm_component

    try:
        is_midterm = midterm_component(component.offering).pk == component.pk
    except ValidationError:  # açılış Midterm rejimində deyil
        return
    if is_midterm:
        raise ValidationError(locked_message())


def enrollment_for(offering, raw_id):
    """Açılışdakı qeydiyyat (``organization`` / ``student`` ilə) və ya ``None`` — səhv / yad id."""
    key = _uuid(raw_id)
    if key is None:
        return None
    return (
        Enrollment.objects.filter(offering=offering, pk=key)
        .select_related("offering", "organization", "student")
        .first()
    )


def _uuid(raw):
    try:
        return uuid.UUID(str(raw))
    except (TypeError, ValueError, AttributeError):
        return None


def _num(raw):
    text = str(raw).strip() if raw is not None else ""
    if not text:
        return None
    try:
        return Decimal(text.replace(",", "."))
    except (InvalidOperation, ValueError):
        return None


def _questions(values) -> list:
    """Sual siyahısı → tam ədəd mətnləri (sondakı boşlar atılır); boş → ``[]``."""
    cleaned = [str(value).strip() if value is not None else "" for value in (values or [])]
    while cleaned and not cleaned[-1]:
        cleaned.pop()
    result = []
    for value in cleaned:
        number = _num(value)
        result.append(str(int(number)) if number is not None else value)
    return result


def concession_tails(enrollment_ids, assessment) -> dict:
    """``{str(enrollment_id): (ScoreSplit, sual balları)}`` — ən son sətri güzəşt olanlar (BİR sorğu)."""
    ids = [value for value in (_uuid(raw) for raw in enrollment_ids) if value is not None]
    if not ids:
        return {}
    grouped: dict = {}
    rows = (
        ExamScoreEntry.objects.filter(enrollment_id__in=ids, assessment=assessment)
        .order_by("enrollment_id", "-created_at")
        .values("id", "enrollment_id", "kind", "old_score", "new_score", "question_scores")
    )
    for row in rows:
        grouped.setdefault(str(row["enrollment_id"]), []).append(row)
    result = {}
    for key, history in grouped.items():
        if history[0]["kind"] != CONCESSION:
            continue
        base = next((row for row in history if row["kind"] not in (CONCESSION, ExamScoreEntryKind.APPEAL)), None)
        result[key] = (split_history(history), _questions(base["question_scores"] if base else None))
    return result


def _unchanged(row, split, questions) -> bool:
    submitted = _questions(row.get("question_scores"))
    if submitted:
        return submitted == questions
    value = _num(row.get("score"))
    if row.get("appeal_cell"):
        return (
            value is None
            or value == split.appeal
            or (split.appeal is not None and value == split.base + split.concession)
        )
    current = split.base + split.concession if split.base is not None else None
    return value is None or value in (split.exam, split.base, current)


def guard_rows(rows, assessment) -> tuple:
    """``(qalan sətirlər, rədd olunan {enrollment_id: mesaj})`` — güzəşt quyruğu olan sətirlər üçün.

    Qüvvədə olan güzəşt: eyni bal səssizcə atılır, fərqli bal rədd olunur. Ləğv olunmuş güzəşt (cəm 0): eyni
    bal / bölgü atılır (sonuncu sətir güzəştdir — sual bölgüsü müqayisəsi yanlış «dəyişiklik» verməsin), fərqli bal
    adi qayda ilə keçir.
    """
    tails = concession_tails([row.get("enrollment_id") for row in rows], assessment)
    if not tails:
        return list(rows), {}
    kept, rejected = [], {}
    for row in rows:
        key = str(row.get("enrollment_id") or "")
        if key not in tails:
            kept.append(row)
            continue
        split, questions = tails[key]
        if _unchanged(row, split, questions):
            continue
        if split.concession:
            rejected[key] = locked_message()
        else:
            kept.append(row)
    return kept, rejected


__all__ = [
    "AuditWriteFailed",
    "CONCESSION",
    "DECIDER_ROLES",
    "GRANT_ACTION",
    "REVOKE_ACTION",
    "SOURCE_NOTE",
    "active_concessions",
    "assert_component_free",
    "audit_failure_message",
    "can_grant",
    "candidates",
    "cap_message",
    "clean_amount",
    "concession_tails",
    "enrollment_for",
    "guard_rows",
    "locked_message",
    "max_amount",
    "midterm_cap",
    "preview_rows",
    "raw_total",
    "record_concession",
    "revoke_concession",
]
