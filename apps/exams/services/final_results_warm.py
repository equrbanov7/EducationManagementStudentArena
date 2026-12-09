"""«Yekun imtahan nəticələri» — semestr dəstinin onlayn imtahan növləri və arxa plan qurulması (2026-12-06, 2026-12-09).

Tam qurulma (36 000 yazılış — saniyələr, prod-da ~30 san) HEÇ VAXT istifadəçi sorğusunun içində getmir:

* ``exams.warm_final_results`` (beat, iş saatlarında 10 dəqiqədən bir, ``heavy``) hər aktiv təşkilatın cari və
  əvvəlki semestrini və cari tədris ilinin bütün semestrlərini (illik ÜMG) ``RECENT_MAX_AGE``-dən köhnəlməmiş saxlayır,
  arada yazılanları calayır (:func:`final_results.ensure`);
* gecə (``scope="all"``) bütün semestrlər — heç açılmamış semestr də — ayrı-ayrı işlər kimi növbəyə verilir;
* ekran köhnəlmiş / olmayan dəsti görəndə :func:`schedule_rebuild` (eyni dəst üçün bir dəfə).

Hər iş idempotentdir (təzə dəstə toxunmur) və kilidlidir (eyni anda iki tam qurulma yoxdur). Hesablama
``apps.registrar.public.final_results``-dədir; burada yalnız ``Exam`` modelinə bağlı hissə (onlayn yekun imtahanın
növü) qalır — registrar onu idxal edə bilməz.
"""

from __future__ import annotations

import logging

from django.apps import apps as django_apps
from django.core.cache import cache

from apps.exams.models import Exam
from apps.registrar.public import final_results

logger = logging.getLogger(__name__)


def online_kinds(period):
    """``{açılış_id: exam_type}`` — semestrin onlayn YEKUN imtahanları (tənbəl, bir sorğu)."""

    def load():
        rows = (
            Exam.objects.filter(exam_type_extended="final", journal_offerings__period=period)
            .values_list("journal_offerings__id", "exam_type")
            .distinct()
        )
        return {str(offering_id): exam_type for offering_id, exam_type in rows if offering_id}

    return load


#: Beat dəsti bu yaşa çatanda yeniləyir — ``CACHE_TTL``-dən əvvəl, ekran köhnəlmiş dəst görməsin.
RECENT_MAX_AGE = final_results.CACHE_TTL - 900
#: Gecə: bundan köhnə dəstlər yenidən qurulur (saxlama müddəti də yenilənir).
NIGHTLY_MAX_AGE = 20 * 3600
WARM_LOCK_TTL = 1500


def recent_periods(organization) -> list:
    """Cari semestr, ondan əvvəlki semestr və cari tədris ilinin qalan semestrləri (illik ÜMG)."""
    current, items = final_results.resolve_period(organization)
    if current is None:
        return []
    picked = [current]
    older = [p for p in items if p.start_date and current.start_date and p.start_date < current.start_date]
    if older:
        picked.append(max(older, key=lambda p: p.start_date))
    picked += [p for p in items if p.academic_year == current.academic_year and p not in picked]
    return picked


def warm_periods(scope: str = "recent") -> list[str]:
    """Beat işi — ``recent``: :func:`recent_periods` yerində (qurur / calayır); ``all``: bütün semestrlər növbəyə.
    Eyni anda yalnız bir nüsxə işləyir (kilid) — üst-üstə düşən beat heç nə etmir."""
    lock = f"finres:warm:{scope}"
    if not cache.add(lock, 1, WARM_LOCK_TTL):
        return ["skip: busy"]
    Organization = django_apps.get_model("organizations", "Organization")
    done = []
    try:
        for organization in Organization.objects.filter(is_active=True).order_by("slug"):
            if scope == "all":
                periods, max_age, schedule = final_results.periods(organization), NIGHTLY_MAX_AGE, schedule_rebuild
            else:
                periods, max_age, schedule = recent_periods(organization), RECENT_MAX_AGE, None
            for period in periods:
                try:
                    outcome = final_results.ensure(
                        organization, period, online_kinds=online_kinds(period), max_age=max_age, schedule=schedule
                    )
                except Exception:  # bir semestrin xətası digərlərini saxlamasın
                    logger.exception("final_results warm failed org=%s period=%s", organization.slug, period.pk)
                    continue
                done.append(f"{organization.slug} {period.pk}: {outcome}")
    finally:
        cache.delete(lock)
    return done


def warm_current_periods() -> list[str]:
    return warm_periods("recent")


def _queued_key(organization_id, period_id) -> str:
    return f"{final_results.cache_key(organization_id, period_id)}:queued"


def schedule_rebuild(organization, period) -> bool:
    """Köhnəlmiş / olmayan dəsti arxa planda (``heavy`` növbəsi) qurdur — eyni dəst üçün bir dəfə (2026-12-09).

    Ekran əlindəki dəsti dərhal göstərir (yoxdursa «hazırlanır»), növbəti sorğu təzəsini alır."""
    from apps.exams.tasks import rebuild_final_results

    if not cache.add(_queued_key(organization.pk, period.pk), 1, final_results.BUILD_LOCK_TTL):
        return False
    rebuild_final_results.delay(str(organization.pk), str(period.pk))
    return True


#: Növbədə təkrarlanan iş: bu qədər təzə dəst yenidən qurulmur (idempotent).
REBUILD_MIN_AGE = 60


def rebuild_period(organization_id, period_id) -> str:
    """``schedule_rebuild``-in işi: dəst ``REBUILD_MIN_AGE``-dən köhnədirsə yenidən qurur (kilidli)."""
    Organization = django_apps.get_model("organizations", "Organization")
    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    try:
        organization = Organization.objects.get(pk=organization_id)
        period = AcademicPeriod.objects.get(pk=period_id, organization=organization)
    except (Organization.DoesNotExist, AcademicPeriod.DoesNotExist):
        return "skip"
    try:
        outcome = final_results.ensure(organization, period, online_kinds=online_kinds(period), max_age=REBUILD_MIN_AGE)
    finally:
        cache.delete(_queued_key(organization.pk, period.pk))
    return f"{organization.slug} {period.pk}: {outcome}"
