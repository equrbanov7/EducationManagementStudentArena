"""Çəkili qiymətləndirmə komponentləri (U7.1) — gradebook-un davamı.

``gradebook.py`` modul-ölçü büdcəsinə görə bölünüb: giriş balının kanonik
hesablanması və komponent CRUD-u buradadır. Bütün ictimai adlar
``gradebook``-dan re-eksport olunur — çağıranlar üçün API dəyişməyib.
"""

from __future__ import annotations

from collections.abc import Mapping
from decimal import ROUND_HALF_UP, Decimal

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models.deletion import ProtectedError
from django.utils import timezone

from apps.registrar import entry_standard, final_results_store, grade_audit, language_level_grading
from apps.registrar import selfwork_points as selfwork_points_rules
from apps.registrar.models import (
    AssessmentComponent,
    ComponentKind,
    ComponentScore,
    CriterionScore,
    LessonMark,
)

from .gradebook import _to_decimal, journal_is_locked, mark_edit_window  # noqa: F401

_INTEGER = Decimal("1")


def round_score(value) -> Decimal:
    """Görünən yekun bal TAM ƏDƏDDİR (sahibin qaydası, 2026-08-30): 72.5 → 73, 72.4 → 72.

    ⚠️ Python ``round()`` İŞLƏTMƏ — o, bankir yuvarlaqlaşdırmasıdır (72.5 → 72);
    burada həmişə ``Decimal.quantize(…, ROUND_HALF_UP)`` işlədilir.  Köhnə
    sistemin çap olunmuş bal vərəqləri də PHP ``round()`` (yarım-yuxarı) ilə
    yuvarlaqlaşdırırdı — qayda tarixi çap həqiqətinə uyğundur.
    """
    return Decimal(value).quantize(_INTEGER, rounding=ROUND_HALF_UP)


# ── Çəkili qiymətləndirmə komponentləri (U7.1) ───────────────────────────────


def entry_score_for(
    enrollment,
    cap,
    *,
    marks=None,
    components=None,
    component_scores=None,
    selfwork_points=None,
    selfwork_done=None,
    rule=None,
    absence_count=None,
    absence_hours=None,
):
    """Canonical semester entry score, capped at ``cap`` (≈ entry_score_max).

    MIDTERM REJİMİ (2026/2027-dən, sahibin qərarı 2026-09-25): giriş balı sillabus
    standartıdır — davamiyyət 10 + aktivlik 10 + midterm 30 (sahib 2026-10-10: sərbəst iş ləğv;
    RİM-də açılsa midterm 20 + sərbəst iş 10) — TƏK düstur
    :mod:`apps.registrar.entry_standard`.  ``rule`` (:class:`entry_standard.EntryRule`) rejimi
    və davamiyyət girişlərini daşıyır; verilməsə rejim açılışın dövründən həll olunur (dövr +
    təşkilat keşdədirsə sorğusuz).  Aşağıdakı qayda YALNIZ keçmiş (kollokvium) dövrlərə aiddir
    və DƏYİŞMƏYİB.

    Qayda (analytics._evaluate ilə GÜZGÜ saxlanmalıdır):
    * GENERIC komponentlər varsa → onların cəmi lesson-cəmi ƏVƏZ edir
      (köhnə çəkili-komponent davranışı); yoxdursa seminar/lab dərs ballarının
      cəmi işlədilir;
    * KOLLOKVIUM komponent balları həmişə ÜSTƏGƏLdir;
    * SƏRBƏST İŞ BALI (≤10, :mod:`apps.registrar.selfwork_points`) həmişə
      ÜSTƏGƏLdir — hər SELF_WORK komponenti üçün onun ``max_score``-u ilə kəsilir;
    * yekun ``cap`` ilə clamp olunur və TAM ƏDƏDƏ yuvarlaqlaşdırılır
      (:func:`round_score` — yarım-yuxarı; legacy kəsirli arxiv qalıqları
      görünüşdə tam ədəd olmalıdır).

    Performans: ``marks`` (bu enrollment-in LessonMark-ları), ``components``
    (offering-in AssessmentComponent-ləri), ``component_scores`` (bu
    enrollment-in ComponentScore sətirləri — həm GENERIC, həm KOLLOKVIUM) və
    ``selfwork_points`` (sərbəst iş CƏMİ — BAL, ``selfwork_points`` qaydası ilə)
    əvvəlcədən verilə bilər — toplu (batch) çağırışlarda sətir başına 4 sorğunu
    SIFIRA endirir (:mod:`apps.registrar.finals_batch` hamısını bir dəfə oxuyur).
    Verilməsə əvvəlki kimi ayrıca sorğulanır (geriyə-uyğun).

    ``selfwork_done`` — KÖHNƏ ad («təhvil SAYI» idi), geriyə uyğunluq üçün ``selfwork_points`` kimi (BAL) qəbul
    olunur (köhnə çeklistdə say == bal). Yeni kod ``selfwork_points`` işlətməlidir."""
    if language_level_grading.is_level(enrollment.offering):
        parts = language_level_grading.parts_for(
            enrollment,
            components=components,
            component_scores=component_scores,
            marks=marks,
            rule=rule,
            absence_count=absence_count,
            absence_hours=absence_hours,
            selfwork_points=selfwork_points if selfwork_points is not None else selfwork_done,
        )
        return parts.total
    cap = Decimal(cap)
    if components is None:
        components = list(AssessmentComponent.objects.filter(offering=enrollment.offering))
    if rule is None:
        rule = entry_standard.rule_for(enrollment)
    if rule.midterm:
        return entry_parts_for(
            enrollment,
            cap,
            rule=rule,
            components=components,
            marks=marks,
            component_scores=component_scores,
            selfwork_points=selfwork_points if selfwork_points is not None else selfwork_done,
        ).total
    generic = [c for c in components if c.kind == ComponentKind.GENERIC]
    kollokvium = [c for c in components if c.kind == ComponentKind.KOLLOKVIUM]
    selfwork = [c for c in components if c.kind == ComponentKind.SELF_WORK]

    def _scores_for(ids):
        """Verilmiş komponentlərin balları — toplu dəst varsa sorğusuz."""
        if component_scores is None:
            return ComponentScore.objects.filter(component_id__in=list(ids), enrollment=enrollment)
        return [cs for cs in component_scores if cs.component_id in ids]

    if generic:
        max_by = {c.id: Decimal(c.max_score) for c in generic}
        total = sum(
            (min(cs.score or Decimal("0"), max_by[cs.component_id]) for cs in _scores_for(max_by)),
            Decimal("0"),
        )
    else:
        mark_iter = marks if marks is not None else LessonMark.objects.filter(enrollment=enrollment)
        total = sum((m.score for m in mark_iter if m.score is not None), Decimal("0"))

    if kollokvium:
        kmax_by = {c.id: Decimal(c.max_score) for c in kollokvium}
        total += sum(
            (min(cs.score or Decimal("0"), kmax_by[cs.component_id]) for cs in _scores_for(kmax_by)),
            Decimal("0"),
        )
    if selfwork:
        # ⚠️ SƏRBƏST İŞ BURADA YALNIZ ``SelfWorkMark`` İŞARƏLƏRİNİN BALIDIR
        # (:mod:`apps.registrar.selfwork_points` — effektiv bal = ``points``, yoxdursa
        # təhvil × mövzunun ``max_points``-u; köhnə çeklistdə bu, TƏHVİL SAYIDIR).
        # SELF_WORK komponentinin ``ComponentScore`` BALINI BURAYA ƏLAVƏ ETMƏYİN.
        # Köçürülmüş (legacy) datada həmin bal köhnə "si" xanasıdır və o, ARTIQ
        # giriş balının içindədir: J5b fazası köhnə ``girish``-i
        # ``residual = clamp(girish − Σkollokvium − çeklist, 0, cap)`` düsturu
        # ilə GENERIC komponent kimi yazır, çeklist isə 0-dır. Yəni bura
        # GENERIC(residual) + kollokvium + 0 = girish çıxır və DÜZGÜNDÜR.
        # Arxiv balını üstəgəl etmək ``girish + si`` verər — İKİQAT SAYMA,
        # hər tələbənin balı şişər. "Məntiqli görünür" tələsi budur.
        # Arxiv balı YALNIZ görünmə üçündür: bax ``selfwork_board`` modulu.
        # Eyni qayda güzgü hesablamaya da (``analytics._selfwork_map``) aiddir.
        points = selfwork_points if selfwork_points is not None else selfwork_done
        if points is None:
            points = selfwork_points_rules.selfwork_total_for(enrollment)
        points = Decimal(points)
        for comp in selfwork:
            total += min(points, Decimal(comp.max_score))
    return round_score(min(total, cap))


def entry_parts_for(
    enrollment,
    cap,
    *,
    marks=None,
    components=None,
    component_scores=None,
    selfwork_points=None,
    selfwork_done=None,
    rule=None,
    absence_count=None,
    absence_hours=None,
):
    """Midterm rejimində giriş balının dörd hissəsi (:class:`entry_standard.EntryParts`);
    keçmiş (kollokvium) dövrdə ``None``.  Arqumentlər :func:`entry_score_for` ilə eynidir və
    ``parts.total == entry_score_for(...)`` — UI bölgüsü ilə kanonik bal ayrıla bilməz."""
    if language_level_grading.is_level(enrollment.offering):
        parts = language_level_grading.parts_for(
            enrollment,
            components=components,
            component_scores=component_scores,
            marks=marks,
            rule=rule,
            absence_count=absence_count,
            absence_hours=absence_hours,
            selfwork_points=selfwork_points if selfwork_points is not None else selfwork_done,
        )
        return parts
    if rule is None:
        rule = entry_standard.rule_for(enrollment)
    if not rule.midterm:
        return None
    if components is None:
        components = list(AssessmentComponent.objects.filter(offering=enrollment.offering))
    return entry_standard.parts_for(
        enrollment,
        Decimal(cap),
        rule=rule,
        components=components,
        marks=marks,
        component_scores=component_scores,
        selfwork_points=selfwork_points if selfwork_points is not None else selfwork_done,
    )


def get_components(offering):
    """Ordered assessment components of an offering."""
    return list(AssessmentComponent.objects.filter(offering=offering).order_by("order", "name"))


@transaction.atomic
def save_components(*, offering, definitions, by_user=None):
    """Upsert/delete an offering's assessment components from ``definitions``.

    ``definitions`` = list of ``{"id"?, "name", "max_score", "rubric_id"?}``.
    Rows with an id not present are deleted. Blocked once the journal is locked."""
    if journal_is_locked(offering):
        return get_components(offering)

    from apps.registrar.models import Rubric

    org_rubrics = {str(r.id): r for r in Rubric.objects.filter(organization=offering.organization, is_active=True)}
    existing = {str(c.id): c for c in AssessmentComponent.objects.select_for_update().filter(offering=offering)}
    existing_by_name = {c.name.strip().lower(): c for c in existing.values()}
    seen: set = set()
    for order, defn in enumerate(definitions):
        name = (defn.get("name") or "").strip()
        if not name:
            continue
        max_score = max(1, min(100, int(_to_decimal(defn.get("max_score")))))
        # Match by explicit id, else by (case-insensitive) name so a re-save
        # without ids upserts instead of colliding with the unique (offering, name).
        rubric = org_rubrics.get(str(defn.get("rubric_id") or ""))  # U22: meyar şablonu (opsional)
        component = existing.get(str(defn.get("id") or "")) or existing_by_name.get(name.lower())
        if component is not None and str(component.id) not in seen:
            rubric_evidence = CriterionScore.objects.filter(component=component).exists()
            has_evidence = rubric_evidence or ComponentScore.objects.filter(component=component).exists()
            # İstisna (sahib 2026-10-10: midterm 20 → 30): rubriksiz aralıq (Midterm/kollokvium) komponentinin
            # tavanını QALDIRMAQ sübut olsa da olar — heç bir yazılmış bal etibarsız olmur (DB qoruyucusu 0087).
            raise_allowed = (
                max_score > component.max_score
                and component.kind == ComponentKind.KOLLOKVIUM
                and component.rubric_id is None
                and rubric is None
                and not rubric_evidence
            )
            if has_evidence and (
                component.name != name
                or component.rubric_id != getattr(rubric, "id", None)
                or (max_score != component.max_score and not raise_allowed)
            ):
                raise ValidationError(
                    "Qiymətləndirmə sübutu olan komponentin adı, rubriki və tavanı dəyişdirilə bilməz.",
                    code="component_evidence_protected",
                )
            component.name = name
            component.max_score = max_score
            component.order = order
            component.rubric = rubric
            component.save(update_fields=["name", "max_score", "order", "rubric"])
            seen.add(str(component.id))
        elif component is None:
            created = AssessmentComponent.objects.create(
                organization=offering.organization,
                offering=offering,
                name=name,
                max_score=max_score,
                order=order,
                rubric=rubric,
            )
            seen.add(str(created.id))
    # Drop components the teacher removed from the form.
    for cid, component in existing.items():
        if cid not in seen:
            if (
                CriterionScore.objects.filter(component=component).exists()
                or ComponentScore.objects.filter(component=component).exists()
            ):
                # Köhnə forma çağıranları silinməyən sətri nəticədə görür;
                # qiymət/correction sübutunu qorumaq üçün onu səssiz saxla.
                continue
            try:
                component.delete()
            except ProtectedError:
                # Sənədli correction evidence komponentin silinməsinə üstün gəlir.
                continue
    return get_components(offering)


@transaction.atomic
def save_component_scores(
    *,
    offering,
    entries,
    by_user=None,
    bypass_edit_window=False,
    require_all=False,
    fail_closed_audit=False,
    report=False,
):
    """Persist per-(component, enrollment) scores. ``entries`` = list of
    ``{"component_id", "enrollment_id", "score"}``. Lock-aware + tenant-safe.

    ``bypass_edit_window``: kollokvium İmtahan Mərkəzi pəncərəsi AÇIQ olduqda True
    verilir — 2 saat kilidini HƏM servis-səviyyəsində, HƏM DB trigger-ində
    (``journal_unlock`` GUC) bypass edir ki, müəllim aralıq boyu balı dəyişsin.

    ``require_all`` rubrik roll-up kimi atomik çağıranlar üçündür: hər entry
    qəbul edilməzsə bütün transaction ``ValidationError`` ilə geri qaytarılır.
    Mövcud UI çağıranları üçün default best-effort davranış dəyişmir.

    Audit 2026-09-28 J-03: best-effort yolda rəqəm olmayan / sonsuz dəyər
    («abc», «NaN», «Infinity») əvvəl 0-a, 500-ə və ya maksimuma çevrilirdi. İndi
    həmin xana YAZILMIR (mövcud bal toxunulmaz qalır) və ``rejected`` sayına düşür;
    ``report=True`` → ``{"written", "rejected"}``.
    """
    from contextlib import nullcontext

    from core.rls import journal_unlock

    try:
        entries = list(entries or [])
    except (TypeError, ValueError):
        if require_all:
            raise ValidationError(
                "Komponent balı paketi siyahı olmalıdır.",
                code="component_score_batch_rejected",
            ) from None
        return {"written": 0, "rejected": 0} if report else 0
    if journal_is_locked(offering):
        if require_all:
            raise ValidationError(
                "Jurnal kilidli olduğu üçün komponent balları tam yazılmadı.",
                code="component_score_batch_rejected",
            )
        return {"written": 0, "rejected": 0} if report else 0

    # Tutum 2026-10-07: «oxu → toplu yaz» (``save_marks`` naxışı). Əvvəl hər xana üçün
    # mövcud bal SELECT + ``update_or_create`` (SELECT FOR UPDATE + INSERT/UPDATE) +
    # audit üçün tələbə SELECT-i gedirdi — 40 tələbəlik midterm yazısı ~420 sorğu.
    # Açılış sətri ``FOR UPDATE`` ilə kilidlənir: eyni açılışın yazıları ardıcıllaşır
    # (toplu INSERT yarışı / toplu UPDATE-lərin fərqli sıra ilə kilid tutması yoxdur;
    # kilid sırası: açılış → komponent → qeydiyyat → xana, bax ``correction_target_locks``).
    type(offering).objects.select_for_update().filter(pk=offering.pk).exists()
    component_query = AssessmentComponent.objects.filter(offering=offering)
    enrollment_query = offering.enrollments.filter(status=offering.enrollments.model.Status.ENROLLED).select_related(
        "student"
    )
    if require_all:
        component_query = component_query.select_for_update()
        enrollment_query = enrollment_query.select_for_update(of=("self",))
    valid_components = {str(c.id): c for c in component_query}
    valid_enrollments = {str(e.id): e for e in enrollment_query}
    existing_query = ComponentScore.objects.filter(
        organization=offering.organization,
        component__in=valid_components.values(),
        enrollment__in=valid_enrollments.values(),
    )
    if require_all:
        existing_query = existing_query.select_for_update()
    # (component_id, enrollment_id) → mövcud sətir | yeni (hələ yazılmamış) sətir | None (silinəcək).
    state = {(cs.component_id, cs.enrollment_id): cs for cs in existing_query} if entries else {}
    fresh = set()  # bu çağırışda yaradılan hədəflər (2 saat pəncərəsi onlara aid deyil)
    to_update = {}  # mövcud sətirlər (hədəf → sətir) — update_or_create-in yeniləmə qolu
    to_delete = set()
    written = 0
    processed = 0
    rejected = 0
    seen_targets = set()
    audit_changes = []
    notify_events = []
    now = timezone.now()
    with journal_unlock() if bypass_edit_window else nullcontext():
        for entry in entries:
            if not isinstance(entry, Mapping):
                if require_all:
                    raise ValidationError(
                        "Komponent balı sətri açar-dəyər formatında olmalıdır.",
                        code="component_score_batch_rejected",
                    )
                continue
            component = valid_components.get(str(entry.get("component_id")))
            enrollment = valid_enrollments.get(str(entry.get("enrollment_id")))
            if component is None or enrollment is None:
                if require_all:
                    raise ValidationError(
                        "Komponent balı sətrinin hədəfi bu jurnal üçün etibarlı deyil.",
                        code="component_score_batch_rejected",
                    )
                continue
            target = (component.id, enrollment.id)
            if require_all:
                if target in seen_targets:
                    raise ValidationError(
                        "Eyni komponent balı sətri paketdə təkrarlana bilməz.",
                        code="component_score_batch_rejected",
                    )
                seen_targets.add(target)
            # Kollokvium YALNIZ pəncərə-yoxlanışlı yolla (journal_actions.kollokvium_save,
            # bypass_edit_window=True) yazıla bilər — generic cscore__/rubrik yolları
            # İmtahan Mərkəzi pəncərəsini YAN KEÇMƏMƏLİDİR.
            if component.kind == ComponentKind.KOLLOKVIUM and not bypass_edit_window:
                if require_all:
                    raise ValidationError(
                        "Midterm/kollokvium balı yalnız İmtahan Mərkəzinin açıq pəncərəsindən yazıla bilər.",
                        code="component_score_batch_rejected",
                    )
                continue
            existing = state.get(target)
            if existing is not None and existing.exam_source:
                # Sahib 2026-10-21: test midterm balı imtahandan AVTOMATİKDİR — müəllim / generic yol dəyişmir
                # (düzəliş yalnız apellyasiya / sənədli düzəliş ilə, bax ``midterm_bridge``).
                if require_all:
                    raise ValidationError(
                        "Midterm balı imtahandan avtomatik yazılıb — əl ilə dəyişmək olmaz.",
                        code="component_score_batch_rejected",
                    )
                continue
            if (
                not bypass_edit_window
                and existing is not None
                and target not in fresh
                and (now - existing.created_at) > mark_edit_window()
            ):
                if require_all:
                    raise ValidationError(
                        "Komponent balının redaktə müddəti bitib.",
                        code="component_score_batch_rejected",
                    )
                continue  # komponent balı da 2 saatdan sonra toxunulmazdır (kollokvium istisna — pəncərə)
            old_score = existing.score if existing else None
            raw = entry.get("score")
            policy_input = language_level_grading.component_input_state(
                component, offering, raw, existing, require_all=require_all
            )
            if policy_input == "unchanged":
                processed += 1
                continue
            if policy_input == "rejected":
                rejected += 1
                continue
            if raw in (None, ""):
                if existing is not None:
                    if target in fresh:
                        fresh.discard(target)
                    else:
                        to_delete.add(existing.pk)
                        to_update.pop(target, None)
                    state[target] = None
                    audit_changes.append(_component_change(component, enrollment, old_score, None))
                processed += 1
                continue
            if require_all:
                try:
                    score = Decimal(str(raw))
                except (ArithmeticError, TypeError, ValueError):
                    raise ValidationError(
                        "Komponent balı ədəd olmalıdır.",
                        code="component_score_batch_rejected",
                    ) from None
                if not score.is_finite() or score < 0 or score > Decimal(component.max_score):
                    raise ValidationError(
                        "Komponent balı 0 ilə komponentin maksimum balı arasında olmalıdır.",
                        code="component_score_batch_rejected",
                    )
            else:
                score = _parse_finite(raw)
                if score is None:
                    rejected += 1
                    continue
                score = max(Decimal("0"), min(score, Decimal(component.max_score)))
            if existing is None:
                # ``update_or_create``-in yaratma qolu (sətir yox idi və ya bu paketdə silindi).
                state[target] = ComponentScore(
                    organization_id=offering.organization_id,
                    component=component,
                    enrollment=enrollment,
                    score=score,
                    entered_by=by_user,
                )
                fresh.add(target)
            else:
                existing.score = score
                existing.entered_by = by_user
                if target not in fresh:
                    to_update[target] = existing
            if old_score != score:
                audit_changes.append(_component_change(component, enrollment, old_score, score))
                from apps.registrar import journal_notifications as jn

                kind = jn.EVENT_KOLLOKVIUM if component.kind == ComponentKind.KOLLOKVIUM else jn.EVENT_SCORE
                notify_events.append({"enrollment": enrollment, "kind": kind, "score": score, "label": component.name})
            written += 1
            processed += 1
        _flush_component_scores(
            to_delete=to_delete,
            to_create=[state[target] for target in fresh],
            to_update=list(to_update.values()),
            now=now,
        )
    if require_all and processed != len(entries):
        raise ValidationError(
            "Komponent balları paketinin hamısı yazılmadı.",
            code="component_score_batch_rejected",
        )
    grade_audit.log_grade_changes(
        offering=offering,
        by_user=by_user,
        kind="component",
        changes=audit_changes,
        fail_closed=fail_closed_audit,
    )

    if notify_events:
        from django.db import transaction as _tx

        from apps.registrar import journal_notifications as jn

        _tx.on_commit(lambda: jn.send_journal_events(offering=offering, events=notify_events))
    return {"written": written, "rejected": rejected} if report else written


def _flush_component_scores(*, to_delete, to_create, to_update, now):
    """Toplu yazı: silinənlər → yeni sətirlər (bir INSERT) → mövcud sətirlər (bir UPDATE).

    ``update_or_create`` mövcud sətri HƏR dəfə yenidən yazırdı (bal dəyişməsə də —
    ``entered_by``/``updated_at``); bu davranış saxlanılır, sadəcə bir sorğu ilə.
    ``bulk_update`` ``auto_now``-u özü qoymur — ``updated_at`` burada təyin olunur."""
    if to_delete:
        ComponentScore.objects.filter(pk__in=to_delete).delete()
    if to_create:
        ComponentScore.objects.bulk_create(to_create)
    if to_update:
        for score in to_update:
            score.updated_at = now
        ComponentScore.objects.bulk_update(to_update, ["score", "entered_by", "updated_at"])
    final_results_store.touch_enrollments({score.enrollment_id for score in [*to_create, *to_update]})


def _parse_finite(raw):
    """J-03: bal mətni → sonlu ``Decimal``; rəqəm olmayan / NaN / Infinity → ``None``."""
    try:
        value = Decimal(str(raw).strip())
    except (ArithmeticError, TypeError, ValueError):
        return None
    return value if value.is_finite() else None


def _component_change(component, enrollment, old_score, new_score):
    return {
        "student": grade_audit.student_label(enrollment),
        "item": component.name,
        "old": grade_audit.score_repr(old_score),
        "new": grade_audit.score_repr(new_score),
    }


def get_component_grid(offering):
    """Teacher grid: components (columns) × enrolled students (rows) + scores."""
    components = get_components(offering)
    enrollments = list(
        offering.enrollments.filter(status=offering.enrollments.model.Status.ENROLLED)
        .select_related("student")
        .order_by("student__last_name", "student__username")
    )
    comp_ids = [c.id for c in components]
    score_map: dict = {}
    if comp_ids:
        for cs in ComponentScore.objects.filter(component_id__in=comp_ids, enrollment__offering=offering):
            score_map[(cs.enrollment_id, cs.component_id)] = cs.score
    rows = [
        {
            "enrollment": e,
            "student": e.student,
            "cells": [{"component": c, "score": score_map.get((e.id, c.id))} for c in components],
        }
        for e in enrollments
    ]
    total_max = sum(c.max_score for c in components)
    return {"components": components, "rows": rows, "total_max": total_max}


def get_component_breakdown(enrollment):
    """Student-facing per-component breakdown (name, score, max)."""
    components = get_components(enrollment.offering)
    if not components:
        return []
    comp_ids = [c.id for c in components]
    score_by = {
        cs.component_id: cs.score
        for cs in ComponentScore.objects.filter(component_id__in=comp_ids, enrollment=enrollment)
    }
    return [{"name": c.name, "score": score_by.get(c.id), "max": c.max_score} for c in components]
