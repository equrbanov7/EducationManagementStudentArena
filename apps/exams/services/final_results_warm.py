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


def _queued_key(organization_id, period_id) -> str:
    return f"{final_results.cache_key(organization_id, period_id)}:queued"


def schedule_rebuild(organization, period) -> bool:
    """Köhnəlmiş dəsti arxa planda (``heavy`` növbəsi) yenidən qurdur — eyni dəst üçün bir dəfə (2026-12-09).

    Ekran köhnə dəsti dərhal göstərir («hesablanıb HH:MM»), növbəti açılış təzəsini alır."""
    from apps.exams.tasks import rebuild_final_results

    if not cache.add(_queued_key(organization.pk, period.pk), 1, final_results.BUILD_LOCK_TTL):
        return False
    rebuild_final_results.delay(str(organization.pk), str(period.pk))
    return True


def rebuild_period(organization_id, period_id) -> str:
    """``schedule_rebuild``-in işi: dəsti ``refresh`` ilə yenidən qurub keşə yazır."""
    Organization = django_apps.get_model("organizations", "Organization")
    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    try:
        organization = Organization.objects.get(pk=organization_id)
        period = AcademicPeriod.objects.get(pk=period_id, organization=organization)
        data = final_results.dataset(organization, period, online_kinds=online_kinds(period), refresh=True)
        return f"{organization.slug}: {len(data['rows'])} sətir, {data['seconds']} san"
    except (Organization.DoesNotExist, AcademicPeriod.DoesNotExist):
        return "skip"
    finally:
        cache.delete(_queued_key(organization_id, period_id))
