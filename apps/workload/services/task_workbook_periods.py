"""Yükləmə/idxal axınının semestrləri — MÖVCUD dövr tapılır, «cari» semestrə toxunulmur (2026-12-22).

KÖK SƏBƏB
---------
``Importer.ensure_periods`` dövrü yalnız DƏQİQ adla («Payız» / «Yaz») axtarırdı. Cari semestr
başqa adlansa («Payız semestri») tapılmır, eyni il üçün BOŞ «Payız» ``is_current=True`` ilə
yaradılırdı; ``AcademicPeriod.save`` isə əsl semestrdən «cari» bayrağını götürürdü → risk/analitika
səhifələri boşalır, yük sətirləri qırmızı, «Yük bölgüsü» boş ildə açılırdı.

QAYDA
-----
* Namizədlər — həmin tədris ilinin dövrləri (``AcademicPeriod.format_year`` ilə: «2026/2027»,
  «2026-2027», «2026» eynidir) və fəsli uyğun olanlar (:func:`plan_calendar._rank`: dəqiq ad →
  addakı fəsil sözü «payız/güz/fall/autumn», «yaz/bahar/spring» → adda fəsil yoxdursa başlanğıc ayı).
* Bir neçə namizəd — deterministik: cari → jurnalı (offering) olan → dəqiq ad → addakı söz →
  aktiv → ən erkən başlayan → pk. Dublikat YARADILMIR.
* Namizəd yoxdursa yaradılır (tarixlər tədris ilindən), amma ``is_current`` YALNIZ təşkilatda
  heç bir dövr olmayanda (ilk quraşdırma) qoyulur — mövcud semestrdən bayraq heç vaxt alınmır.
* Tapılan dövrün ``is_current`` bayrağı dəyişdirilmir.
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.db.models import Exists, OuterRef

from apps.organizations.models import AcademicPeriod
from apps.workload.services.plan_calendar import _rank
from apps.workload.services.task_workbook_parsing import PERIODS, period_dates


def find_season_period(organization, academic_year: str, season: str):
    """(tədris ili, fəsil) üzrə MÖVCUD dövr və ya ``None`` — adından asılı olmayaraq."""
    year = AcademicPeriod.format_year(academic_year)
    candidates = AcademicPeriod.objects.filter(organization=organization, academic_year__startswith=year[:4]).annotate(
        has_offerings=Exists(django_apps.get_model("registrar", "CourseOffering").objects.filter(period=OuterRef("pk")))
    )
    ranked = []
    for period in candidates:
        if AcademicPeriod.format_year(period.academic_year) != year:
            continue
        rank = _rank(period, season)
        if rank is None:
            continue
        key = (not period.is_current, not period.has_offerings, rank, not period.is_active, period.start_date)
        ranked.append((key, str(period.pk), period))
    return min(ranked, key=lambda item: item[:2])[-1] if ranked else None


def ensure_season_periods(organization, academic_year: str, *, apply: bool, counters) -> dict:
    """Fəsil → dövr (``fall``/``spring``); yoxdursa ``apply`` ilə yaradılır, əks halda ``None``."""
    bootstrap = not AcademicPeriod.objects.filter(organization=organization).exists()
    periods = {}
    for season, (name, _start, _end) in PERIODS.items():
        period = find_season_period(organization, academic_year, season)
        if period is None:
            counters["period_created"] += 1
            if apply:
                start, end = period_dates(season, academic_year)
                period = AcademicPeriod.objects.create(
                    organization=organization,
                    name=name,
                    period_type="semester",
                    academic_year=academic_year,
                    start_date=start,
                    end_date=end,
                    is_current=bootstrap and season == "fall",
                    is_active=True,
                )
        periods[season] = period
    return periods


__all__ = ["ensure_season_periods", "find_season_period"]
