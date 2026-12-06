"""«Plan sətri» istifadəçi yolunun qaydaları (sahib 2026-12-06) — ``row_save`` view-u bunu bir çağırışla işlədir.

* semestr pəncərəsi: keçmiş illərin semestri seçilmir (:mod:`.period_window`);
* kredit məcburidir (:mod:`.row_credit`).
"""

from __future__ import annotations

from django.apps import apps as django_apps

from .period_window import PERIOD_TOO_OLD, allowed_periods, ensure_period_allowed
from .row_credit import CREDITS_REQUIRED, prepare_credit

ROW_RULE_CODES = (PERIOD_TOO_OLD, CREDITS_REQUIRED)


def period_choices(organization) -> list:
    """Sətir modalının semestr siyahısı: aktiv dövrlərdən cari, sonrakılar və bir əvvəlki (yenidən köhnəyə)."""
    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    queryset = allowed_periods(AcademicPeriod.objects.filter(organization=organization, is_active=True), organization)
    return list(queryset.order_by("-start_date").only("id", "name", "academic_year", "start_date")[:40])


def prepare_rules(organization, payload: dict, row=None) -> dict:
    """Dövr pəncərəsini yoxlayır (dövr göndərilibsə) və krediti hazırlayır; pozuntuda ``WorkloadDenied``."""
    if "period_id" in payload:
        ensure_period_allowed(organization, payload.get("period_id"), row=row)
    return prepare_credit(payload, row)


__all__ = ["ROW_RULE_CODES", "period_choices", "prepare_rules"]
