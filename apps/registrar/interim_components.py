"""Jurnalın aralıq qiymətləndirmə tabı — 3 kollokvium (keçmiş dövrlər) və ya 1 midterm (2026/2027-dən).

Rejim qərarı :mod:`apps.registrar.interim_assessment`-dədir; bu modul həmin rejimə görə
komponentləri idempotent qurur və müəllim tabının grid-ini hazırlayır. ``journal_extras``
modul-ölçü büdcəsinə görə bu hissəni buraya köçürüb və adları re-eksport edir — çağıranlar
üçün API dəyişməyib (``journal_extras.ensure_kollokviums`` və s.).

Kollokvium/midterm mövcud komponent mexanizmi üzərində işləyir (``AssessmentComponent``
kind=KOLLOKVIUM + ``held_on`` tarixi; ballar ``ComponentScore``-da). Bal yazmaq İmtahan
Mərkəzinin PƏNCƏRƏSİ ilə idarə olunur (``kollokvium_windows``): midterm rejimində yalnız
``k_index=0`` pəncərəsi var.
"""

from __future__ import annotations

import logging

from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.utils import timezone

from apps.registrar import interim_assessment, read_memo
from apps.registrar.gradebook import journal_is_locked
from apps.registrar.models import AssessmentComponent, ComponentKind, ComponentScore, CriterionScore

logger = logging.getLogger(__name__)

#: Açılış nümunəsində əsas aralıq komponentin (Midterm) faktiki tavanı — ``score_options`` sorğusuz oxuyur.
_PRIMARY_MAX_ATTR = "_ems_interim_primary_max"


def _has_evidence(component) -> bool:
    """Komponentin balı və ya rubrik sübutu varmı (belə komponent heç vaxt silinmir)."""
    return (
        ComponentScore.objects.filter(component=component).exists()
        or CriterionScore.objects.filter(component=component).exists()
    )


def _ensure_kollokvium_mode(offering, all_components, spec):
    """Keçmiş dövrlər: 3 kollokvium komponentini idempotent yarat (K1, K2, K3 · max 10).

    Köhnə məlumat uyğunluğu: "Kollokvium N" ADLI generic komponent artıq varsa
    (kind sahəsi yeni olduğundan köhnə sətirlər generic-dir), onu yenidən
    yaratmaq əvəzinə MƏNİMSƏYİRİK — kind=KOLLOKVIUM-a normalizə olunur
    (unique (offering, name) toqquşması da bununla aradan qalxır)."""
    by_name = {c.name: c for c in all_components}
    result = []
    base_order = len(all_components)
    for i, name in enumerate(spec.component_names, start=1):
        component = by_name.get(name)
        if component is not None:
            if component.kind != ComponentKind.KOLLOKVIUM:
                component.kind = ComponentKind.KOLLOKVIUM
                component.save(update_fields=["kind"])
            result.append(component)
            continue
        result.append(
            AssessmentComponent.objects.create(
                organization=offering.organization,
                offering=offering,
                name=name,
                kind=ComponentKind.KOLLOKVIUM,
                max_score=spec.max_score,
                order=base_order + i,
            )
        )
    return result


def _ensure_midterm_mode(offering, all_components, spec):
    """2026/2027-dən: TƏK «Midterm» komponenti (max 30; sərbəst iş açıqdırsa 20) + köhnə kodun qalıqlarının təmizlənməsi.

    Bu dövrdə köhnə kod (``ensure_kollokviums`` 3-K versiyası) jurnal açılanda «Kollokvium 1–3»
    komponentlərini yaratmış ola bilər. BALI/SÜBUTU OLMAYAN belə qalıqlar silinir; balı olan
    (nəzəri olaraq İKT keçidi ilə yazılmış) komponent heç vaxt silinmir — o, oxu-rejimli əlavə
    sütun kimi göstərilir və giriş balına əvvəlki kimi daxildir (data itmir).

    Tavan (sahib 2026-10-10) RİM bayrağını izləyir: QALDIRMAQ həmişə (bal olsa da — heç bir balı etibarsız
    etmir), ENDİRMƏK yalnız yeni tavandan böyük bal yoxdursa (əks halda tavan saxlanılır və log yazılır)."""
    name_key = spec.component_names[0].lower()
    midterm = next((c for c in all_components if c.name.strip().lower() == name_key), None)
    leftovers = []
    for component in all_components:
        if component is midterm or component.kind != ComponentKind.KOLLOKVIUM:
            continue
        if _has_evidence(component):
            leftovers.append(component)
            continue
        try:
            with transaction.atomic():
                component.delete()
        except ProtectedError:  # sənədli düzəliş sübutu komponenti qoruyur
            leftovers.append(component)
    if midterm is None:
        midterm = AssessmentComponent.objects.create(
            organization=offering.organization,
            offering=offering,
            name=spec.component_names[0],
            kind=ComponentKind.KOLLOKVIUM,
            max_score=spec.max_score,
            order=max((c.order for c in all_components), default=0) + 1,
        )
    else:
        if midterm.kind != ComponentKind.KOLLOKVIUM:
            midterm.kind = ComponentKind.KOLLOKVIUM
            midterm.save(update_fields=["kind"])
        if midterm.max_score != spec.max_score and max_change_allowed(midterm, spec.max_score):
            _save_max(midterm, spec.max_score)
    setattr(offering, _PRIMARY_MAX_ATTR, int(midterm.max_score))
    return [midterm, *sorted(leftovers, key=lambda c: (c.order, c.name))]


def max_change_allowed(component, new_max) -> bool:
    """Komponent tavanını ``new_max``-a dəyişmək olarmı — DB qoruyucusu ilə EYNİ qayda (miqrasiya ``0087``).

    Rubriksiz aralıq komponentində (Midterm / kollokvium): yazılmış BÜTÜN ballar yeni tavana sığırsa — qaldırmaq
    həmişə, endirmək yalnız ondan böyük bal yoxdursa.  Rubrikli / başqa növ komponentdə yalnız sübut yoxdursa.
    Olmursa tavan saxlanılır və log yazılır."""
    scores = ComponentScore.objects.filter(component=component)
    rubric_evidence = CriterionScore.objects.filter(component=component).exists()
    if rubric_evidence or component.rubric_id is not None or component.kind != ComponentKind.KOLLOKVIUM:
        allowed = not rubric_evidence and not scores.exists()
    else:
        allowed = not scores.filter(score__gt=new_max).exists()
    if not allowed:
        logger.warning(
            "interim max kept: component=%s max=%s target=%s (scores above target or rubric evidence)",
            component.pk,
            component.max_score,
            new_max,
        )
    return allowed


def _save_max(component, new_max) -> None:
    """Tavanı yaz.  DB qoruyucusu rədd etsə (məs. ``0087`` hələ tətbiq olunmayıb və ya eyni anda yeni tavandan
    böyük bal yazılıb) köhnə tavan qalır — jurnalın açılışı bu səbəbdən heç vaxt yıxılmır."""
    previous = component.max_score
    component.max_score = new_max
    try:
        with transaction.atomic():
            component.save(update_fields=["max_score"])
    except IntegrityError:
        component.max_score = previous
        logger.warning(
            "interim max kept: component=%s max=%s target=%s (database guard)", component.pk, previous, new_max
        )


@transaction.atomic
def ensure_kollokviums(offering):
    """Aralıq qiymətləndirmə komponentlərini rejimə görə idempotent qur və sıralı qaytar.

    * kollokvium rejimi (keçmiş dövrlər) → [Kollokvium 1, 2, 3] (hər biri max 10);
    * midterm rejimi (2026/2027-dən) → [Midterm] (max 30; sərbəst iş açıqdırsa 20) + balı olan köhnə qalıqlar (varsa).

    Qaytarılan siyahıdakı MÖVQE İmtahan Mərkəzi pəncərəsinin ``k_index``-idir."""
    spec = interim_assessment.spec_for_offering(offering)
    all_components = list(AssessmentComponent.objects.filter(offering=offering))
    if spec.is_midterm:
        return _ensure_midterm_mode(offering, all_components, spec)
    return _ensure_kollokvium_mode(offering, all_components, spec)


def set_kollokvium_date(*, component, held_on) -> bool:
    """Kollokviumun/midtermin keçirilmə tarixini yaz (tələbə tarixçəsində göstərilir)."""
    if component.kind != ComponentKind.KOLLOKVIUM or journal_is_locked(component.offering):
        return False
    component.held_on = held_on or None
    component.save(update_fields=["held_on"])
    return True


def score_options(offering) -> list[int]:
    """Müəllimin bal seçimi (tam ədədlər): kollokviumda 0–10, midtermdə «Midterm» komponentinin FAKTİKİ tavanı
    (0–30; endirmə bloklanıbsa saxlanılmış tavan) — seçim yazılmış balı həmişə əhatə etməlidir (yoxsa select
    boş görünər və saxlama balı silərdi). Tavan ``ensure_kollokviums``-un memo-sundan, yoxdursa bir sorğu."""
    spec = interim_assessment.spec_for_offering(offering)
    from .language_level_grading import MIDTERM_MAX, is_level

    if is_level(offering):
        return list(range(MIDTERM_MAX + 1))
    top = spec.max_score
    if spec.is_midterm:
        top = getattr(offering, _PRIMARY_MAX_ATTR, None)
        if top is None:
            top = (
                AssessmentComponent.objects.filter(
                    offering=offering, kind=ComponentKind.KOLLOKVIUM, name__iexact=spec.component_names[0]
                )
                .values_list("max_score", flat=True)
                .first()
            ) or spec.max_score
    return list(range(0, int(top) + 1))


#: ``journal_extras``/``views`` üçün aydın ad (``journal_extras.interim_score_options``).
interim_score_options = score_options


def get_kollokvium_grid(offering):
    """Aralıq qiymətləndirmə tabı: komponentlər × tələbələr + ballar.

    Redaktə edilə bilirlik İmtahan Mərkəzi PƏNCƏRƏSİNDƏN gəlir — kollokvium/midterm üçün
    2 saat kilidi YOXDUR (pəncərə onu əvəz edir). Hər sütun üçün vəziyyət
    ``kollokvium_windows.entry_state`` ilə hesablanır; midterm rejimində yalnız birinci
    sütunun (``k_index=0``) pəncərəsi ola bilər, qalıq sütunlar həmişə oxu-rejimlidir.
    """
    from apps.registrar import kollokvium_windows as kw

    spec = interim_assessment.spec_for_offering(offering)
    components = ensure_kollokviums(offering)
    today = timezone.localdate()
    states = [kw.entry_state(offering, idx, today) for idx in range(len(components))]
    columns = []
    for idx, component in enumerate(components):
        primary = idx < spec.count
        is_open = primary and states[idx]["status"] == "open"
        columns.append(
            {
                "component": component,
                "k_index": idx,
                "label": spec.label_for(idx) if primary else component.name,
                "is_primary": primary,
                "status": states[idx]["status"] if primary else "archived",
                "opens_on": states[idx].get("opens_on"),
                "deadline": states[idx].get("deadline"),
                "open": is_open,
            }
        )
    open_by_comp = {col["component"].id: col["open"] for col in columns}

    enrollments = read_memo.enrolled_roster(offering)  # jurnal GET-də tablar arasında bir sorğu (PERF-1 F-06)
    score_map = {}
    # Sahib 2026-10-21: test midterm cəhdindən avtomatik yazılmış xana (``exam_source``) müəllimə OXU-rejimlidir.
    auto_map = {}
    rows_map = {}
    for cs in ComponentScore.objects.filter(component__in=components, enrollment__offering=offering):
        score_map[(cs.enrollment_id, cs.component_id)] = cs.score
        rows_map[(cs.enrollment_id, cs.component_id)] = cs
        if cs.exam_source:
            auto_map[(cs.enrollment_id, cs.component_id)] = cs.exam_source
    from . import language_business_grading as business
    from .language_level_grading import MIDTERM_MAX, is_level

    level_policy = is_level(offering)
    # «Xarici dildə işgüzar kommunikasiya» (sahib 2026-11-22): pəncərə açıq deyilsə də müəllim əsas Midterm xanasını
    # yazır — boş xana həmişə, yazılmış xana jurnal balının redaktə müddəti ərzində (``language_business_grading``).
    teacher_write = bool(components) and not open_by_comp[components[0].id] and business.is_business(offering)
    now = timezone.now()
    if teacher_write:
        open_by_comp[components[0].id] = None  # «müəllim yazısı» — xana səviyyəsində həll olunur

    options = score_options(offering)

    def _extra_option(score):
        """Siyahıda olmayan yazılmış bal (məs. 7,5) — ayrıca seçim: yoxsa adi «Yadda saxla» onu silirdi (QA 2026-12-26)."""
        return score if score is not None and score not in options else None

    def _cell_open(enrollment_id, component):
        state = open_by_comp[component.id]
        if state is None:
            return business.teacher_cell_open(rows_map.get((enrollment_id, component.id)), now)
        return state

    rows = [
        {
            "enrollment": e,
            "student": e.student,
            "cells": [
                {
                    "component": c,
                    "score": score_map.get((e.id, c.id)),
                    "extra_option": _extra_option(score_map.get((e.id, c.id))),
                    "editable": _cell_open(e.id, c)
                    and (e.id, c.id) not in auto_map
                    and not (level_policy and (score_map.get((e.id, c.id)) or 0) > MIDTERM_MAX),
                    "level_raw_over_cap": level_policy and (score_map.get((e.id, c.id)) or 0) > MIDTERM_MAX,
                    "auto": auto_map.get((e.id, c.id)),
                    # QA 2026-12-18: müəllim xanasının son anı — ekran onu vaxtında bağlayır (journal_cell_lock_timer.js)
                    "lock_at": (
                        business.teacher_lock_at(rows_map.get((e.id, c.id))) if open_by_comp[c.id] is None else ""
                    ),
                }
                for c in components
            ],
        }
        for e in enrollments
    ]
    return {
        "spec": spec,
        "components": components,
        "columns": columns,
        "rows": rows,
        "any_open": any(col["open"] for col in columns),
        # Müəllimin pəncərəsiz Midterm yazısı (işgüzar kommunikasiya profili) — saxlama paneli bununla da görünür.
        "teacher_write": teacher_write,
        "any_writable": teacher_write or any(col["open"] for col in columns),
        "any_auto": bool(auto_map),
        # «CƏMİ» sütunu yalnız bir neçə sütun olanda mənalıdır (kollokvium: /30).
        "show_total": len(columns) > 1,
        "total_max": sum(int(c.max_score) for c in components),
        # Əsas sütunun (Midterm) faktiki şkalası — izah mətni «0–30 bal» (sahib 2026-10-10).
        "primary_max": int(components[0].max_score) if components else spec.max_score,
    }


def kollokvium_columns_only(offering):
    """Aralıq qiymətləndirmə XƏBƏRDARLIQ lenti üçün yalnız sütun meta (sətirsiz).

    Lent hər tabda görünür, amma 555 sətirlik grid yalnız öz tabında lazımdır.
    """
    grid = get_kollokvium_grid(offering)
    return {**grid, "rows": []} if isinstance(grid, dict) else grid


def display_components(offering):
    """Oxu səthləri (yekun cədvəl, tələbə görünüşü) üçün aralıq komponentlər — YAZMADAN.

    Midterm rejimində BALI OLMAYAN köhnə «Kollokvium N» qalıqları göstərilmir (onlar növbəti
    jurnal açılışında onsuz da silinir); balı olanlar görünür, çünki giriş balına daxildir."""
    spec = interim_assessment.spec_for_offering(offering)
    components = list(
        AssessmentComponent.objects.filter(offering=offering, kind=ComponentKind.KOLLOKVIUM).order_by("order", "name")
    )
    if not spec.is_midterm:
        return spec, components
    name_key = spec.component_names[0].lower()
    primary = [c for c in components if c.name.strip().lower() == name_key]
    others = [c for c in components if c.name.strip().lower() != name_key]
    if others:
        scored = set(
            ComponentScore.objects.filter(component__in=others).values_list("component_id", flat=True).distinct()
        )
        others = [c for c in others if c.id in scored]
    return spec, primary + others


__all__ = [
    "display_components",
    "ensure_kollokviums",
    "get_kollokvium_grid",
    "interim_score_options",
    "kollokvium_columns_only",
    "max_change_allowed",
    "score_options",
    "set_kollokvium_date",
]
