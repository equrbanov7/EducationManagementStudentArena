"""Təhlükəsizlik metrikləri (SOC 2026-12-15) — Prometheus alertləri bunlardan qurulur (docker/prometheus/alerts.yml).

``prometheus_client`` yoxdursa (minimal test mühiti) köməkçilər no-op-dur — import heç vaxt sınmır.
Etiketlərdə IP / istifadəçi YOXDUR (kardinallıq + şəxsi məlumat): yalnız hadisə tipi, önəm, siqnal.
"""

from __future__ import annotations

try:
    from prometheus_client import Counter

    ems_security_events_total = Counter(
        "ems_security_events_total",
        "Təhlükəsizlik hadisələri (dedup-dan əvvəl, hər siqnal)",
        ["event_type", "severity"],
    )
    ems_shield_blocks_total = Counter(
        "ems_shield_blocks_total",
        "Avtomatik IP blokları (yeni blok)",
        ["signal"],
    )
    ems_shield_blocked_requests_total = Counter(
        "ems_shield_blocked_requests_total",
        "Bloklanmış IP-dən rədd edilən sorğular",
        ["kind"],
    )
    _ENABLED = True
except Exception:  # pragma: no cover
    _ENABLED = False


def record_shield_event(event_type: str, severity: str) -> None:
    if _ENABLED:
        try:
            ems_security_events_total.labels(event_type=event_type, severity=severity).inc()
        except Exception:  # pragma: no cover
            pass


def record_shield_block(signal: str) -> None:
    if _ENABLED:
        try:
            ems_shield_blocks_total.labels(signal=signal).inc()
        except Exception:  # pragma: no cover
            pass


def record_blocked_request(kind: str) -> None:
    if _ENABLED:
        try:
            ems_shield_blocked_requests_total.labels(kind=kind).inc()
        except Exception:  # pragma: no cover
            pass
