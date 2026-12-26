"""«Fərdi yaradıcılıq işi» — registrar tərəfi (sahib 2026-12-04).

Qayda, RİM açarı və fənn siyahısı :mod:`core.creative_work_rule`-dadır. Siyahıdakı fənnin jurnalında (yalnız «midterm
rejimi» semestrləri, 2026/2027+) «Fərdi yaradıcılıq işi» tabı açılır: müəllim hər tələbəyə 0–10 bal yazır. Bal
``AssessmentComponent(kind=CREATIVE_WORK)`` komponentinin ``ComponentScore``-udur — yazı yolu, redaktə müddəti
(``journal.mark_edit_minutes``), DB kilid triggeri, audit və bildirişlər digər jurnal balları ilə EYNİDİR
(``gradebook_components.save_component_scores``).

Giriş balı (:mod:`apps.registrar.entry_standard`) = davamiyyət 10 + midterm 30 + bu bal (≤ 10); fəallıq (seminar /
laboratoriya ortası) bu fənlərdə hesablanmır. Hissə ``EntryParts.activity`` yerindədir, ``creative=True`` — bütün
görünüş yolları (jurnalın «Yekun qiymət»i, xlsx, tələbə kabineti, yekun nəticələr) adı oradan dəyişir.

Bu modul ``entry_standard``-ın idxal etdiyi yeganə registrar modulu olduğu üçün modul səviyyəsində yalnız ``core``-dan
oxuyur (dövri idxal olmasın); model / servis idxalları funksiyaların içindədir.
"""

from __future__ import annotations

from decimal import Decimal

from core import creative_work_rule as rule

ZERO = Decimal("0")
CREATIVE_MAX = Decimal(rule.CREATIVE_MAX)
#: Komponent növü (``ComponentKind.CREATIVE_WORK``) və bazadakı adı (sabit — tərcümə olunmur, UI adı şablondadır).
KIND = "creative_work"
COMPONENT_NAME = "Fərdi yaradıcılıq işi"
#: Jurnal tabının açarı (``?jt=``).
TAB = "yaradiciliq"
#: Forma sahələri: yazılan bal və vərəqin gördüyü bal (``kollokvium_version`` qaydası).
SCORE_PREFIX, SEEN_PREFIX = "crscore__", "crorig__"


# ── Hesab köməkçiləri (``entry_standard`` və SQL güzgüləri) ──────────────────


def clamp(points) -> Decimal:
    """Bal → 0–10 (mənfi / tavanı keçən dəyər kəsilir)."""
    value = points if isinstance(points, Decimal) else Decimal(str(points or 0))
    return max(ZERO, min(value, CREATIVE_MAX))


def subject_listed(subject_id, active_ids) -> bool:
    return rule.applies_to_subject(subject_id, active_ids)


def creative_caps(flags, enrollment, offering, components):
    """Açılış «fərdi yaradıcılıq işi» fənnidirsə ``{komponent_id: tavan}`` (komponent hələ yoxdursa boş lüğət), deyilsə
    ``None``. Siyahı boşdursa (adi hal / testlər) heç nə oxunmur — sorğu yoxdur."""
    if not flags.creative_subjects:
        return None
    if offering is None:
        offering = enrollment.offering
    if not flags.is_creative(getattr(offering, "subject_id", None)):
        return None
    return {c.id: Decimal(c.max_score) for c in components if c.kind == KIND}


def capped_sum(caps: dict, component_scores) -> Decimal:
    """``CREATIVE_WORK`` ballarının cəmi (hər biri öz tavanı ilə; yekun kəsmə ``clamp``-dadır)."""
    return sum(
        (min(cs.score or ZERO, caps[cs.component_id]) for cs in component_scores if cs.component_id in caps), ZERO
    )


# ── Açılış qərarı (UI, yazı yolları) ─────────────────────────────────────────


def is_creative(offering) -> bool:
    """Bu açılışın jurnalında «Fərdi yaradıcılıq işi» var: fənn siyahıda + RİM açarı yanılı + midterm rejimi.

    Xarici dil səviyyə fənləri öz qaydası ilə hesablanır (``language_level_grading``) — onlara aid deyil."""
    if offering is None or not getattr(offering, "pk", None):
        return False
    from core import academic_rules

    if not subject_listed(getattr(offering, "subject_id", None), academic_rules.creative_work_subjects()):
        return False
    from . import entry_standard, language_level_grading

    return entry_standard.offering_is_midterm(offering) and not language_level_grading.is_level(offering)


def existing_component(offering):
    """Açılışın «Fərdi yaradıcılıq işi» komponenti (yoxdursa ``None``) — YALNIZ oxu (GET yolları yazmır)."""
    from .models import AssessmentComponent

    return AssessmentComponent.objects.filter(offering=offering, kind=KIND).order_by("order", "name").first()


def ensure_component(offering):
    """Komponent (yoxdursa yaradılır, max 10) — idempotent; YALNIZ yazı yolunda (``save``) çağırılır.

    Ad unikallığı ``(offering, name)`` üzrədir: eyni adlı BAŞQA növ komponent varsa ada « (10)» əlavə olunur."""
    from django.db import IntegrityError, transaction

    from .models import AssessmentComponent

    existing = existing_component(offering)
    if existing is not None:
        return existing
    taken = set(AssessmentComponent.objects.filter(offering=offering).values_list("name", flat=True))
    name = COMPONENT_NAME if COMPONENT_NAME not in taken else f"{COMPONENT_NAME} ({int(CREATIVE_MAX)})"
    order = max(AssessmentComponent.objects.filter(offering=offering).values_list("order", flat=True), default=0)
    try:
        with transaction.atomic():
            return AssessmentComponent.objects.create(
                organization=offering.organization,
                offering=offering,
                name=name,
                kind=KIND,
                max_score=int(CREATIVE_MAX),
                order=(order or 0) + 1,
            )
    except IntegrityError:  # paralel yazı — artıq yaradılıb (və ya ad yenə məşğuldur → None, yazı edilmir)
        return existing_component(offering)


def tab_context(offering) -> dict:
    """Jurnal tabı: tələbə → bal + kilid. Kilid digər jurnal balları kimi — boş xana açıq, yazılmış xana
    ``journal.mark_edit_minutes`` ərzində dəyişir; sonra yalnız sənədli düzəliş (``component`` hədəfi, «Jurnal düzəlişi»).
    """
    from django.utils import timezone

    from . import item_corrections, read_memo
    from .journal_edit_windows import mark_edit_window
    from .models import ComponentScore

    component = existing_component(offering)  # GET yazmır: komponent ilk «Yadda saxla»da yaranır
    enrollments = read_memo.enrolled_roster(offering)
    scores = (
        {cs.enrollment_id: cs for cs in ComponentScore.objects.filter(component=component)}
        if component is not None
        else {}
    )
    corrected = item_corrections.component_corrections_map(offering)
    now, window = timezone.now(), mark_edit_window()
    rows = []
    for enrollment in enrollments:
        row = scores.get(enrollment.id)
        key = f"{component.id}:{enrollment.id}" if component is not None else ""
        rows.append(
            {
                "enrollment": enrollment,
                "student": enrollment.student,
                "score": row.score if row is not None else None,
                "locked": key in corrected
                or bool(row is not None and (row.exam_source or (now - row.created_at) > window)),
                "corr_key": key,
                "corrected": key in corrected,
            }
        )
    entered = [r["score"] for r in rows if r["score"] is not None]
    return {
        "component": component,
        "rows": rows,
        "max": CREATIVE_MAX,
        # Bal seçicisi (Midterm xanası ilə eyni rəqəm şəbəkəsi, sahib 2026-12-04: «select option kimi olsun»): 0–10.
        "options": [str(n) for n in range(int(CREATIVE_MAX) + 1)],
        "entered": len(entered),
        "mean": (sum(entered, ZERO) / len(entered)).quantize(Decimal("0.01")) if entered else None,
    }


def save(*, offering, post, by_user, request=None):
    """POST ``crscore__<enrollment_id>`` + ``crorig__`` («gördüyüm dəyər») → ``cell_save_report.save_scores``.

    Qaytarır ``cell_save_report.empty`` açarları. Boş xana balı yalnız vərəq həmin xanada DOLU dəyər görübsə silir
    (müddət ərzində); toxunulmamış xana heç nəyi dəyişmir (sahib 2026-12-23)."""
    from . import cell_save_report
    from .gradebook import journal_is_locked

    keys = [key for key in post if key.startswith(SCORE_PREFIX)]
    if journal_is_locked(offering):
        return cell_save_report.empty(sent=len(keys), closed=True)  # kilidli jurnalda komponent də yaradılmır
    if not keys:
        return cell_save_report.empty()
    component = ensure_component(offering)
    if component is None:
        rows = [{"enrollment_id": key[len(SCORE_PREFIX) :], "reason": "gone"} for key in keys if post[key].strip()]
        return cell_save_report.empty(sent=len(keys), skipped=rows)
    entries = []
    for key in keys:
        enrollment_id = key[len(SCORE_PREFIX) :]
        entry = {
            "component_id": str(component.id),
            "enrollment_id": enrollment_id,
            "score": str(post[key] or "").strip().replace(",", "."),
        }
        seen = post.get(SEEN_PREFIX + enrollment_id)
        if seen is not None:
            entry["expected"] = seen
        entries.append(entry)
    return cell_save_report.save_scores(offering, entries, by_user=by_user, request=request)


__all__ = [
    "COMPONENT_NAME",
    "CREATIVE_MAX",
    "KIND",
    "TAB",
    "capped_sum",
    "clamp",
    "creative_caps",
    "ensure_component",
    "existing_component",
    "is_creative",
    "save",
    "subject_listed",
    "tab_context",
]
