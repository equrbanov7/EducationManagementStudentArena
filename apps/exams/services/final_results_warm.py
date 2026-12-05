"""«Yekun imtahan nəticələri» — semestr dəstinin onlayn imtahan növləri və keş isitməsi (2026-12-06).

Prod-da cari semestrin dəsti (~30 000 yazılış) soyuq halda ~30 saniyəyə qurulur. İmtahan mərkəzi bölməni açanda
gözləməsin deyə ``exams.warm_final_results`` (Celery beat, iş saatlarında 10 dəqiqədən bir, ``heavy`` növbəsi)
hər aktiv təşkilatın cari semestrini əvvəlcədən qurub keşə yazır. Hesablama ``apps.registrar.public.final_results``-
dədir; burada yalnız ``Exam`` modelinə bağlı hissə (onlayn yekun imtahanın növü) qalır — registrar onu idxal edə
bilməz.
"""

from __future__ import annotations

import logging

from django.apps import apps as django_apps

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


def warm_current_periods() -> list[str]:
    """Hər aktiv təşkilatın cari semestr dəstini yenidən qurub keşə yazır — xülasə sətirləri."""
    Organization = django_apps.get_model("organizations", "Organization")
    done = []
    for organization in Organization.objects.filter(is_active=True).order_by("slug"):
        period, _items = final_results.resolve_period(organization)
        if period is None:
            continue
        try:
            data = final_results.dataset(organization, period, online_kinds=online_kinds(period), refresh=True)
        except Exception:  # bir təşkilatın xətası digərlərini saxlamasın
            logger.exception("final_results warm failed org=%s period=%s", organization.slug, period.pk)
            continue
        done.append(f"{organization.slug}: {len(data['rows'])} sətir, {data['seconds']} san")
    return done
