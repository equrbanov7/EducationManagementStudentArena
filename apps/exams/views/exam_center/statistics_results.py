"""exam_center paketi — «Nəticə analitikası» (Midterm / yekun imtahan) uç nöqtəsi (sahib 2026-12-18).

«İmtahan statistikaları» əvvəl yalnız ONLAYN cəhdləri sayırdı — yazılı / praktiki (kağız) Midterm və yekun
nəticələri İmtahan Mərkəzinin köçürdüyü registrar ballarıdır, ona görə «Midterm + Yazılı» 0 göstərirdi. Bu uç
eyni filtrlərlə registrar nəticələrini verir:

* **Midterm** — jurnalın Midterm xanası (2026/2027-dən 0–30, köhnə dövrlərdə K1–K3 hər biri 0–10; şkala
  komponentin ``max_score``-u) — forma (test / yazılı / praktiki / jurnal), bal aralığı, sıralamalar
  (``registrar.result_analytics``);
* **Final** — «Yekun imtahan nəticələri»nin keşli semestr dəsti — A–F paylanması, forma müqayisəsi, ən çox
  A / F alan fənn və müəllimlər (``services.stats_final_analytics``).

İcazə statistika ilə eynidir (imtahan mərkəzi + superadmin).
"""

from __future__ import annotations

from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from apps.registrar.public import result_analytics, result_analytics_common

from .statistics import _stats_org


def _year_start(params):
    raw = str(params.get("year") or "").strip()
    return int(raw) if raw.isdigit() else None


def _period_labels(periods) -> list:
    return [f"{period.academic_year} — {period.name}" for period in periods]


@login_required
@require_GET
@never_cache
def exam_center_stats_results(request):
    """Midterm / yekun nəticə analitikası (JSON) — ``type`` filtrinə görə."""
    organization = _stats_org(request)
    params = request.GET
    exam_type = str(params.get("type") or "").strip()
    if exam_type == "midterm":
        periods = result_analytics_common.periods_for(
            organization, year_start=_year_start(params), semester=str(params.get("semester") or "").strip()
        )
        return JsonResponse(
            {
                "mode": "midterm",
                "periods": _period_labels(periods),
                "state": "ready",
                "midterm": result_analytics.midterm_analytics(organization, params),
                "final": None,
            }
        )
    if exam_type == "final":
        from apps.exams.services.stats_final_analytics import final_analytics

        result = final_analytics(organization, params)
        return JsonResponse(
            {
                "mode": "final",
                "periods": result.get("periods", []),
                "state": result.get("state", "ready"),
                "midterm": None,
                "final": result.get("final"),
            }
        )
    return JsonResponse({"mode": "idle", "periods": [], "state": "ready", "midterm": None, "final": None})


__all__ = ["exam_center_stats_results"]
