"""Təhlükəsizlik hadisələri üçün Prometheus sayğacı (sərtləşdirmə 2026-12-19).

Alert qaydaları (``docker/prometheus/alerts.yml``) ``ems_hardening_events_total`` sayğacının artım sürətinə baxır:
uğursuz girişlərin, TOTP səhvlərinin, zona rədlərinin, virus tapıntılarının kəskin artması.

Label kardinallığı sabitdir: ``event`` yalnız :data:`EVENTS` siyahısından gəlir (bilinməyən ad → ``other``).
IP, istifadəçi və ya yol label-ə YAZILMIR (2026-12-18 hadisəsi: xam yol label-ləri Prometheus-u OOM etdi).
"""

from __future__ import annotations

import logging

from prometheus_client import Counter

# DİQQƏT: ``core.metrics`` burada import EDİLMİR. O, import anında PROMETHEUS_MULTIPROC_DIR qovluğunu tələb edir;
# bu modul isə ``core.upload_security`` → model importları zəncirindədir və deploy preflight-ı (``check --deploy``,
# qovluq yoxdur) yıxırdı (2026-12-19). Sayğac defolt registry-yə yazılır — apps/monitoring/metrics.py kimi.

logger = logging.getLogger(__name__)

EVENTS = frozenset(
    {
        "login_failed",
        "login_locked",
        "privileged_otp_failed",
        "totp_failed",
        "totp_verified",
        "totp_enrolled",
        "totp_reset",
        "totp_blocked_unenrolled",
        "zone_denied",
        "superadmin_outside_login",
        "upload_malware",
        "upload_av_error",
    }
)

ems_hardening_events_total = Counter(
    "ems_hardening_events_total",
    "Security-relevant events (fixed event names, no per-user/IP labels)",
    ["event"],
)


def record_security_event(event: str) -> None:
    """Hadisəni say. Metrik xətası heç vaxt sorğunu sındırmır."""
    name = event if event in EVENTS else "other"
    try:
        ems_hardening_events_total.labels(event=name).inc()
    except Exception:  # noqa: BLE001
        logger.debug("security metric yazılmadı: %s", name, exc_info=True)


__all__ = ["EVENTS", "ems_hardening_events_total", "record_security_event"]
