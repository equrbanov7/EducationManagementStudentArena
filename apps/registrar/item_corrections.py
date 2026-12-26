"""Sərbəst iş + kurs işi üçün sənədli düzəliş servisi (audited, geri alına bilər).

Bal xanası düzəlişi (:mod:`apps.registrar.corrections`) ilə eyni müqavilə:
korrektor (İKT rəhbəri) düzəliş rejimində xanaya klikləyir → səbəb + qeyd + PDF
sənəd (üçü də MƏCBURİ) → tətbiq. Dəyər ``journal_extras`` servisləri ilə
(``allow_locked=True`` — 2 saat pəncərəsi keçilir) yazılır; correction qeydi
snapshot + audit saxlayır; xana sarı işarələnir və geri alına bilər.

corrections.py 600 sətir limitinə yaxın olduğu üçün bu köməkçilər ayrıca modulda.
"""

from __future__ import annotations

from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction
from core.rls import journal_unlock

from . import grade_audit, journal_extras, selfwork_points
from .correction_reversals import (  # noqa: F401 — public compatibility facade
    revert_last_component_correction,
    revert_last_coursework_correction,
)
from .corrections import _require_basis, correction_author_name
from .models import (
    ComponentScore,
    ComponentScoreCorrection,
    CourseWork,
    CourseWorkCorrection,
    SelfWorkCorrection,
)


def _validate(reason, note, document, by_user):
    """Səbəb + qeyd + PDF — :func:`corrections._require_basis` ilə eyni qayda (superadmin sənədsiz keçir, 2026-10-27)."""
    return _require_basis(reason=reason, note=note, document=document, by_user=by_user)


def _audit(offering, by_user, kind, changes, correction, request):
    """Write both audit records; the caller's atomic block is fail-closed."""
    grade_audit.log_grade_changes(
        offering=offering,
        by_user=by_user,
        kind=kind,
        changes=changes,
        fail_closed=True,
    )
    log_action(
        action=AuditAction.UPDATE,
        user=by_user,
        organization=offering.organization,
        obj=correction,
        reason=f"{kind}",
        request=request,
        changes=[{"field": c.get("item", ""), "old": c.get("old", ""), "new": c.get("new", "")} for c in changes],
    )


# ── Sərbəst iş ───────────────────────────────────────────────────────────────


def ensure_selfwork_active(offering) -> None:
    """Sahib 2026-10-10: sərbəst iş ləğv olunan dövrdə (RİM tənzimləməsi) sənədli düzəliş də YOXDUR.

    Gizli UI-dan yan keçən sorğu bal yaza / geri ala bilməsin — xəta düzəliş axınının adi
    yolu ilə (JSON 400 / mesaj) qayıdır; mövcud data toxunulmur."""
    from core.academic_rules import selfwork_active_for_offering

    if not selfwork_active_for_offering(offering):
        raise ValidationError(
            pgettext("registrar.selfwork", "Bu semestrdə sərbəst iş tətbiq olunmur — düzəliş mümkün deyil.")
        )


#: ``apply_selfwork_correction(new_points=...)`` verilmədikdə — bal ``request.POST["new_points"]``-dən
#: oxunur (``correction_views`` yalnız ``new_done`` ötürür; bal mövzusunda modal ``new_points`` göndərir).
_FROM_REQUEST = object()


def _requested_points(new_points, request):
    if new_points is _FROM_REQUEST:
        new_points = request.POST.get("new_points") if request is not None else None
    try:
        return selfwork_points.parse_points(new_points)
    except ValueError:
        raise ValidationError(pgettext("registrar.selfwork", "Sərbəst iş üçün düzgün bal daxil edin.")) from None


@transaction.atomic
def apply_selfwork_correction(
    *, offering, topic, enrollment, new_done, reason, note, document, by_user, request=None, new_points=_FROM_REQUEST
):
    """Sərbəst iş xanasına (topic × tələbə) sənədli düzəliş.

    * çeklist xanası (``max_points=1``, real bal yoxdur): təhvil 0↔1 (əvvəlki müqavilə);
    * bal xanası (``max_points>1`` və ya fənn qovluğu balı): YENİ EFFEKTİV bal
      (``new_points``; boş = «—», qiymət silinir) — 2 saat pəncərəsi və fənn qovluğu
      balının oxu-only qorumasını YALNIZ bu sənədli yol keçir."""
    ensure_selfwork_active(offering)
    reason, note, document = _validate(reason, note, document, by_user)
    from .correction_target_locks import lock_selfwork

    topic, enrollment, mark = lock_selfwork(topic, enrollment)
    points_mode = topic.max_points > 1 or (mark is not None and mark.points is not None)
    old_done = bool(mark and mark.done)
    old_points = new_value = None
    if points_mode:
        old_points = selfwork_points.effective_points(mark, topic) if selfwork_points.is_graded(mark) else None
        new_value = _requested_points(new_points, request)
        if new_value is not None and not (0 < new_value <= topic.max_points):
            raise ValidationError(
                pgettext("registrar.selfwork", "Bal 0-dan böyük və ən çoxu %(max)s olmalıdır.")
                % {"max": topic.max_points}
            )
        new_done = new_value is not None
        changed = old_points != new_value
    else:
        new_done = bool(new_done)
        changed = old_done != new_done
    if not changed:
        raise ValidationError(pgettext("registrar.correction", "Nothing changed — adjust a field before saving."))
    ok = journal_extras.set_selfwork_mark(
        offering=offering,
        topic_id=topic.id,
        enrollment_id=enrollment.id,
        done=new_done,
        by_user=by_user,
        allow_locked=True,
        **({"points": selfwork_points.display(new_value) if new_done else ""} if points_mode else {}),
    )
    if not ok:
        raise ValidationError(pgettext("registrar.correction", "The journal is published — it can't be changed."))
    correction = SelfWorkCorrection(
        organization=offering.organization,
        topic=topic,
        enrollment=enrollment,
        old_done=old_done,
        new_done=new_done,
        old_points=old_points,
        new_points=new_value,
        reason=reason,
        note=note,
        document=document,
        corrected_by=by_user,
        corrected_by_name=correction_author_name(by_user, request),
    )
    correction.full_clean()
    correction.save()
    _audit(
        offering,
        by_user,
        "selfwork-correction",
        [
            {
                "student": grade_audit.student_label(enrollment),
                "item": f"{str(pgettext('registrar.correction', 'Self-work'))} · {topic.title[:60]}",
                "old": _sw_value(old_done, old_points, points_mode),
                "new": _sw_value(new_done, new_value, points_mode),
            }
        ],
        correction,
        request,
    )
    return correction


def _sw_value(done, points, points_mode) -> str:
    """Düzəliş izində xananın dəyəri: çeklist «1»/«0», bal «4»/«4.5»/«—»."""
    if points_mode:
        return selfwork_points.display(points)
    return "1" if done else "0"


@transaction.atomic
def revert_last_selfwork_correction(*, topic, enrollment, by_user, request=None, correction_id=None) -> bool:
    """Son sərbəst iş düzəlişini geri al — çeklist düzəlişi əvvəlki yolla, BAL düzəlişi köhnə bala.

    Çeklist (``old_points``/``new_points`` boş) → :func:`correction_reversals.revert_last_selfwork_correction`
    (dəyişməyib). Bal düzəlişi eyni fail-closed müqavilə ilə: aktiv son düzəliş seçilir,
    xana cari balı ``new_points`` deyilsə (araya yazı düşüb) → köhnəlmiş xəta."""
    from . import correction_reversals as reversals
    from .correction_target_locks import lock_selfwork

    ensure_selfwork_active(topic.offering)
    correction, already_reversed = reversals._select_active(
        SelfWorkCorrection, "selfwork_correction", {"topic": topic, "enrollment": enrollment}, correction_id
    )
    if correction is None:
        return False
    if already_reversed:
        return True
    if correction.old_points is None and correction.new_points is None:
        return reversals.revert_last_selfwork_correction(
            topic=topic, enrollment=enrollment, by_user=by_user, request=request, correction_id=correction.pk
        )
    topic, enrollment, mark = lock_selfwork(topic, enrollment)
    current = selfwork_points.effective_points(mark, topic) if selfwork_points.is_graded(mark) else None
    if current != correction.new_points:
        raise reversals._stale_error()
    actor = reversals._real_actor(by_user, request)
    reversal = reversals._create_reversal(correction=correction, target_field="selfwork_correction", actor=actor)
    old_points = correction.old_points
    ok = journal_extras.set_selfwork_mark(
        offering=topic.offering,
        topic_id=topic.id,
        enrollment_id=enrollment.id,
        done=old_points is not None,
        by_user=actor,
        allow_locked=True,
        points=selfwork_points.display(old_points) if old_points is not None else "",
    )
    if not ok:
        raise ValidationError(pgettext("registrar.correction", "The published journal cannot be changed."))
    reversals._write_audit(
        offering=topic.offering,
        actor=actor,
        request=request,
        reversal=reversal,
        kind="selfwork-correction-revert",
        item="self-work",
        old=selfwork_points.display(correction.new_points),
        new=selfwork_points.display(old_points),
        enrollment_id=enrollment.pk,
    )
    return True


# ── Kurs işi ─────────────────────────────────────────────────────────────────


def ensure_coursework_active(offering) -> None:
    """Sahib 2026-10-11: kurs işi söndürülən dövrdə (RİM tənzimləməsi) sənədli düzəliş/geri alma da YOXDUR.

    Sərbəst işdəki kimi: gizli UI-dan yan keçən sorğu adi düzəliş xətası (JSON 400 / mesaj) alır; data qalır."""
    from core.academic_rules import coursework_active_for_offering

    if not coursework_active_for_offering(offering):
        raise ValidationError(
            pgettext("registrar.correction", "Bu semestrdə kurs işi tətbiq olunmur — düzəliş mümkün deyil.")
        )


@transaction.atomic
def apply_coursework_correction(
    *, enrollment, new_score, new_topic, new_date, reason, note, document, by_user, request=None
):
    """Kurs işi xanasına (tələbə) sənədli düzəliş: bal / mövzu / tarix."""
    ensure_coursework_active(enrollment.offering)
    reason, note, document = _validate(reason, note, document, by_user)
    from .correction_target_locks import lock_coursework

    enrollment, existing = lock_coursework(enrollment)
    offering = enrollment.offering
    new_score = None if str(new_score if new_score is not None else "").strip() == "" else _to_decimal(new_score)
    old_score = existing.score if existing else None
    old_topic = existing.topic if existing else ""
    old_date = existing.submitted_on if existing else None
    ok = journal_extras.save_course_work(
        enrollment=enrollment,
        topic=new_topic,
        score=new_score,
        submitted_on=new_date,
        by_user=by_user,
        allow_locked=True,
    )
    if not ok:
        raise ValidationError(pgettext("registrar.correction", "The journal is published — it can't be changed."))
    fresh = CourseWork.objects.get(enrollment=enrollment)
    if old_score == fresh.score and old_topic == fresh.topic and old_date == fresh.submitted_on:
        raise ValidationError(pgettext("registrar.correction", "Nothing changed — adjust a field before saving."))
    correction = CourseWorkCorrection(
        organization=offering.organization,
        enrollment=enrollment,
        old_score=old_score,
        new_score=fresh.score,
        old_topic=old_topic,
        new_topic=fresh.topic,
        old_date=old_date,
        new_date=fresh.submitted_on,
        reason=reason,
        note=note,
        document=document,
        corrected_by=by_user,
        corrected_by_name=correction_author_name(by_user, request),
    )
    correction.full_clean()
    correction.save()
    _audit(
        offering,
        by_user,
        "coursework-correction",
        [
            {
                "student": grade_audit.student_label(enrollment),
                "item": str(pgettext("registrar.correction", "Course work")),
                "old": grade_audit.score_repr(old_score),
                "new": grade_audit.score_repr(fresh.score),
            }
        ],
        correction,
        request,
    )
    return correction


# ── Kollokvium / midterm / komponent balı ─────────────────────────────────


@transaction.atomic
def apply_component_correction(*, component, enrollment, new_score, reason, note, document, by_user, request=None):
    """Komponent balına (Kollokvium K1/K2/K3 və ya Midterm) sənədli düzəliş — 2 saat + pəncərə keçilir."""
    reason, note, document = _validate(reason, note, document, by_user)
    from .correction_target_locks import lock_component

    component, enrollment, existing = lock_component(component, enrollment)
    offering = component.offering
    from .exam_score_concession import assert_component_free

    assert_component_free(component, enrollment)  # 2026-12-08: güzəşt qüvvədədirsə Midterm düzəlişi rədd olunur
    if journal_extras.journal_is_locked(offering):
        raise ValidationError(pgettext("registrar.correction", "The journal is published — it can't be changed."))
    old_score = existing.score if existing else None
    if new_score in (None, ""):
        new_val = None
    else:
        from .language_level_grading import component_cap

        new_val = max(Decimal("0"), min(_to_decimal(new_score), Decimal(component_cap(component))))
    if old_score == new_val:
        raise ValidationError(pgettext("registrar.correction", "Nothing changed — adjust a field before saving."))
    with journal_unlock():  # ComponentScore-da da 2 saat DB trigger var — rəsmi yolda keçilir.
        if new_val is None:
            if existing is not None:
                existing.delete()
        else:
            ComponentScore.objects.update_or_create(
                organization=offering.organization,
                component=component,
                enrollment=enrollment,
                defaults={"score": new_val, "entered_by": by_user},
            )
    correction = ComponentScoreCorrection(
        organization=offering.organization,
        component=component,
        enrollment=enrollment,
        old_score=old_score,
        new_score=new_val,
        reason=reason,
        note=note,
        document=document,
        corrected_by=by_user,
        corrected_by_name=correction_author_name(by_user, request),
    )
    correction.full_clean()
    correction.save()
    _audit(
        offering,
        by_user,
        "component-correction",
        [
            {
                "student": grade_audit.student_label(enrollment),
                "item": str(getattr(component, "title", "") or getattr(component, "name", "") or "komponent"),
                "old": grade_audit.score_repr(old_score),
                "new": grade_audit.score_repr(new_val),
            }
        ],
        correction,
        request,
    )
    return correction


def _to_decimal(raw):
    """Düzəliş balı: «7,5» = 7.5; rəqəm olmayan dəyər aydın xəta verir (əvvəl bal silinir / 500 olurdu, QA 2026-12-26)."""
    value = journal_extras._to_decimal(str(raw).strip().replace(",", "."))
    if value is None or not value.is_finite():
        raise ValidationError(pgettext("registrar.finals", "Bal rəqəm olmalıdır."))
    return value


def _cm_entry(c, include_document):
    data = {
        "id": str(c.id),
        "date": c.created_at.strftime("%d.%m.%Y %H:%M"),
        # Komponentin öz adı («Midterm» / «Kollokvium 2») — ümumi «Kollokvium» sözü midterm dövründə yanlış idi.
        "field_display": getattr(c.component, "name", "") or str(pgettext("registrar.correction", "Kollokvium")),
        "old": grade_audit.score_repr(c.old_score),
        "new": grade_audit.score_repr(c.new_score),
        "reason": c.get_reason_display(),
        "note": c.note,
        "by": c.corrected_by_name,
    }
    if include_document and c.document:
        data["document_url"] = c.document.url
    return data


def component_corrections_map(offering, *, include_document=False):
    """{"<component_id>:<enrollment_id>": [düzəliş qeydləri]} — sarı xana + tarixçə."""
    result: dict[str, list[dict]] = {}
    qs = (
        ComponentScoreCorrection.objects.filter(component__offering=offering, reversal__isnull=True)
        .select_related("component")
        .order_by("created_at")
    )
    for c in qs:
        result.setdefault(f"{c.component_id}:{c.enrollment_id}", []).append(_cm_entry(c, include_document))
    return result


def annotate_kollokvium_grid(grid, cmap):
    """Kollokvium grid xanalarına `corr_key` + `corrected` (sarı) əlavə et; düzəlişli xana müəllimə bağlıdır."""
    for row in grid.get("rows", []):
        for cell in row.get("cells", []):
            comp = cell.get("component")
            if comp is not None:
                key = f"{comp.id}:{row['enrollment'].id}"
                cell["corr_key"] = key
                cell["corrected"] = key in cmap
                if cell["corrected"]:
                    cell["editable"] = False  # ``rim_item_locks`` — yazı da rədd edir
    return grid


# ── Oxu köməkçiləri (sarı xana + tarixçə) ────────────────────────────────────


def _sw_entry(c, include_document):
    points_mode = c.old_points is not None or c.new_points is not None
    data = {
        "id": str(c.id),
        "date": c.created_at.strftime("%d.%m.%Y %H:%M"),
        "field_display": str(pgettext("registrar.correction", "Self-work")),
        "old": _sw_value(c.old_done, c.old_points, points_mode),
        "new": _sw_value(c.new_done, c.new_points, points_mode),
        "reason": c.get_reason_display(),
        "note": c.note,
        "by": c.corrected_by_name,
    }
    if include_document and c.document:
        data["document_url"] = c.document.url
    return data


def _cw_entry(c, include_document):
    data = {
        "id": str(c.id),
        "date": c.created_at.strftime("%d.%m.%Y %H:%M"),
        "field_display": str(pgettext("registrar.correction", "Course work")),
        "old": grade_audit.score_repr(c.old_score),
        "new": grade_audit.score_repr(c.new_score),
        "reason": c.get_reason_display(),
        "note": c.note,
        "by": c.corrected_by_name,
    }
    if include_document and c.document:
        data["document_url"] = c.document.url
    return data


def annotate_selfwork_board(board, cmap):
    """Sərbəst iş board xanalarına `corr_key` + `corrected` (sarı) əlavə et."""
    for row in board.get("rows", []):
        for cell in row.get("cells", []):
            topic = cell.get("topic")
            if topic is not None:
                key = f"{topic.id}:{row['enrollment'].id}"
                cell["corr_key"] = key
                cell["corrected"] = key in cmap
                if cell["corrected"]:
                    cell["locked"] = True  # ``rim_item_locks`` — yazı da rədd edir
    return board


def annotate_coursework_rows(rows, cmap):
    """Kurs işi sətirlərinə `corr_key` + `corrected` (sarı) əlavə et."""
    for row in rows:
        key = str(row["enrollment"].id)
        row["corr_key"] = key
        row["corrected"] = key in cmap
        if row["corrected"]:
            row["locked"] = True  # ``rim_item_locks`` — yazı da rədd edir
    return rows


def selfwork_corrections_map(offering, *, include_document=False):
    """{"<topic_id>:<enrollment_id>": [düzəliş qeydləri]} — sarı xana + tarixçə."""
    result: dict[str, list[dict]] = {}
    qs = SelfWorkCorrection.objects.filter(
        topic__offering=offering,
        reversal__isnull=True,
    ).order_by("created_at")
    for c in qs:
        result.setdefault(f"{c.topic_id}:{c.enrollment_id}", []).append(_sw_entry(c, include_document))
    return result


def coursework_corrections_map(offering, *, include_document=False):
    """{"<enrollment_id>": [düzəliş qeydləri]} — sarı sətir + tarixçə."""
    result: dict[str, list[dict]] = {}
    qs = CourseWorkCorrection.objects.filter(
        enrollment__offering=offering,
        reversal__isnull=True,
    ).order_by("created_at")
    for c in qs:
        result.setdefault(str(c.enrollment_id), []).append(_cw_entry(c, include_document))
    return result


# COURSE_WORK_MAX re-export (validasiya üçün — journal_extras-dən).
COURSE_WORK_MAX = Decimal("100")


def annotate_view(offering, context, *, include_document=False):
    """Annotate the visible boards and include supporting documents only in correction mode."""
    sw = (
        selfwork_corrections_map(offering, include_document=include_document)
        if context.get("selfwork_active", True)
        else {}
    )
    cw = (
        coursework_corrections_map(offering, include_document=include_document)
        if context.get("coursework_active", True)
        else {}
    )
    cm = component_corrections_map(offering, include_document=include_document)
    if context.get("selfwork_board"):
        annotate_selfwork_board(context["selfwork_board"], sw)
    if context.get("coursework_rows") is not None:
        annotate_coursework_rows(context["coursework_rows"], cw)
    if context.get("kollokvium_grid"):
        annotate_kollokvium_grid(context["kollokvium_grid"], cm)
    return {
        "selfwork_corrections_map": sw,
        "coursework_corrections_map": cw,
        "component_corrections_map": cm,
    }


# Existing callers of the read-only annotation helper.
annotate_normal_view = annotate_view
