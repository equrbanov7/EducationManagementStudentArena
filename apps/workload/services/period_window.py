"""«Plan sətri» üçün seçilə bilən semestrlər (sahib 2026-12-06).

Sahib: «semestr (dövr) olaraq əvvəlki illərə dərs əlavə etmək olmasın; maks. əvvəlki semestr olar, amma əvvəlki
dövrlərə olmasın». QAYDA: cari semestr, ondan sonrakı bütün semestrlər və cari semestrdən DƏRHAL əvvəlki BİR
semestr. Daha köhnə dövrlər sətir modalının siyahısında görünmür və ``row_save`` onları rədd edir.

* «Cari» — ``AcademicPeriod.is_current``; işarələnməyibsə bu gün daxil olan dövr, o da yoxdursa bu günə qədər
  başlamış ən son dövr. Cari dövr tapılmasa məhdudiyyət tətbiq olunmur (təqvim qurulmayıb — bloklamaq olmaz).
* Mövcud sətrin artıq yazılmış köhnə dövrü dəyişmədən saxlanılırsa (saat/müəllim redaktəsi) — bloklanmır;
  qayda yalnız dövr YENİDƏN SEÇİLƏNDƏ yoxlanır.
* Yalnız istifadəçi yolu (``row_save`` endpoint-i və seçim siyahısı): təmir/idxal servisləri ``save_row``-u
  birbaşa çağırır və tarixi dövrlərə yazmalı ola bilər.
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.utils import timezone

from core.http_ids import parse_uuid

from .scoping import WorkloadDenied

PERIOD_TOO_OLD = "workload.period_too_old"


def _periods(organization):
    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    return AcademicPeriod.objects.filter(organization=organization, is_active=True)


def current_period(organization, *, today=None):
    periods = _periods(organization)
    flagged = periods.filter(is_current=True).order_by("-start_date").first()
    if flagged is not None:
        return flagged
    today = today or timezone.localdate()
    running = periods.filter(start_date__lte=today, end_date__gte=today).order_by("-start_date").first()
    return running or periods.filter(start_date__lte=today).order_by("-start_date").first()


def earliest_allowed_start(organization, *, today=None):
    """Seçilə bilən ən erkən dövrün başlanğıc tarixi (``None`` — məhdudiyyət yoxdur)."""
    current = current_period(organization, today=today)
    if current is None:
        return None
    previous = (
        _periods(organization)
        .filter(start_date__lt=current.start_date)
        .order_by("-start_date")
        .values_list("start_date", flat=True)
        .first()
    )
    return previous or current.start_date


def allowed_periods(queryset, organization, *, today=None):
    """``queryset``-dən yalnız seçilə bilən dövrlər."""
    floor = earliest_allowed_start(organization, today=today)
    return queryset if floor is None else queryset.filter(start_date__gte=floor)


def ensure_period_allowed(organization, period_id, *, row=None, today=None) -> None:
    """Yeni seçilmiş dövr çox köhnədirsə ``WorkloadDenied``; sətrin mövcud dövrü dəyişmirsə — keçir."""
    period_pk = parse_uuid(period_id) if period_id else None
    if period_pk is None:
        return  # boş və ya pozuq id — ``save_row`` öz yoxlaması ilə cavab verir
    if row is not None and row.period_id == period_pk:
        return
    floor = earliest_allowed_start(organization, today=today)
    if floor is None:
        return
    period = _periods(organization).filter(pk=period_pk).only("start_date").first()
    if period is None or period.start_date >= floor:
        return  # tapılmayan dövrü ``save_row`` özü «Semestr tapılmadı» ilə rədd edir
    raise WorkloadDenied(
        PERIOD_TOO_OLD,
        "Keçmiş illərin semestrinə sətir yazmaq olmaz. Cari semestri, sonrakı semestrləri və ya "
        "yalnız bir əvvəlki semestri seçin.",
    )
