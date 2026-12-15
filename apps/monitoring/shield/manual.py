"""Əl ilə IP / şəbəkə bloku — qaydalar, təhlükəsizlik yoxlamaları, keş (sahib 2026-12-15).

Sahib: «müəyyən IP-dən gələn sorğuları özümüz seçib bloklayaq — saatlıq, günlük və ya daimi».
Qaydalar ``IpBlockRule`` cədvəlindədir; middleware hər sorğuda DB-yə getmir — aktiv qaydaların siyahısı
keşdədir (versiya nişanı ilə) və proses daxilində bir dəfə ``ip_network``-ə çevrilir.

Özünü kilidləmə qoruması (``validate_target``):

* loopback / link-local / konteyner şəbəkəsi (172.16.0.0/12) — server öz yoxlamalarını itirməsin;
* çox geniş şəbəkə (IPv4 /16-dan, IPv6 /48-dən geniş) — bütöv operatoru bağlamaq olmaz;
* universitet şəbəkəsinə (``INTERNAL_NETWORKS``) yalnız TƏK ünvan (bir kompüter) bloku;
* bloku qoyan şəxsin öz IP-si qaydaya düşürsə — rədd.

Sağlamlıq yolları (``/ping/``, ``/health…``, ``/metrics/``) heç vaxt bloklanmır (middleware-də).
"""

from __future__ import annotations

import ipaddress
import logging
import time
import uuid
from datetime import timedelta

from django.core.cache import cache
from django.utils import timezone

logger = logging.getLogger(__name__)

_RULES_KEY = "shield:v1:manual_rules"
_RULES_TTL = 60
_PROTECTED = tuple(
    ipaddress.ip_network(net)
    for net in ("127.0.0.0/8", "::1/128", "169.254.0.0/16", "fe80::/10", "172.16.0.0/12", "0.0.0.0/32", "::/128")
)
_MIN_PREFIX = {4: 16, 6: 48}

#: Müddət seçimləri (UI düymələri) → saniyə; ``None`` = daimi.
DURATION_CHOICES: dict[str, int | None] = {
    "1h": 3600,
    "6h": 6 * 3600,
    "24h": 24 * 3600,
    "7d": 7 * 24 * 3600,
    "30d": 30 * 24 * 3600,
    "permanent": None,
}

_compiled: tuple[str, list] = ("", [])


class BlockRuleError(ValueError):
    """İstifadəçiyə göstərilən izahlı xəta."""


def parse_network(raw: str):
    text = (raw or "").strip()
    if not text or len(text) > 64:
        raise BlockRuleError("IP ünvanı və ya şəbəkə yazın (məs. 203.0.113.7 və ya 203.0.113.0/24).")
    try:
        return ipaddress.ip_network(text, strict=False)
    except ValueError as error:
        raise BlockRuleError("Yanlış IP ünvanı və ya şəbəkə.") from error


def validate_target(raw: str, *, actor_ip: str | None, internal_networks) -> str:
    """Qaydanı yoxla və normallaşdırılmış mətni qaytar; təhlükəlidirsə ``BlockRuleError``."""
    network = parse_network(raw)
    if network.prefixlen < _MIN_PREFIX[network.version]:
        raise BlockRuleError(
            f"Şəbəkə çox genişdir: IPv{network.version} üçün ən geniş /{_MIN_PREFIX[network.version]} olar."
        )
    for protected in _PROTECTED:
        if protected.version == network.version and network.overlaps(protected):
            raise BlockRuleError("Bu ünvan serverin daxili xidmətlərinə aiddir — bloklamaq olmaz.")
    single = network.num_addresses == 1
    for raw_internal in internal_networks or []:
        try:
            internal = ipaddress.ip_network(str(raw_internal).strip(), strict=False)
        except ValueError:
            continue
        if internal.version == network.version and network.overlaps(internal) and not single:
            raise BlockRuleError(
                "Universitet şəbəkəsində yalnız tək kompüter (bir IP ünvanı) bloklana bilər, bütöv şəbəkə yox."
            )
    try:
        actor = ipaddress.ip_address(actor_ip) if actor_ip else None
    except ValueError:
        actor = None
    if actor is not None and actor in network:
        raise BlockRuleError("Bu qayda sizin öz IP ünvanınızı da bağlayır — özünüzü kilidləyərdiniz.")
    return str(network.network_address) if single else str(network)


def expires_for(duration: str):
    if duration not in DURATION_CHOICES:
        raise BlockRuleError("Müddəti seçin.")
    seconds = DURATION_CHOICES[duration]
    return None if seconds is None else timezone.now() + timedelta(seconds=seconds)


def invalidate() -> None:
    try:
        cache.delete(_RULES_KEY)
    except Exception:  # pragma: no cover
        logger.warning("shield: əl qaydaları keşi silinmədi", exc_info=True)


def _load() -> dict:
    from core.rls_pooling import rls_worker_atomic

    from ..ip_block_models import IpBlockRule

    now = timezone.now()
    with rls_worker_atomic():
        rows = list(
            IpBlockRule.objects.filter(revoked_at__isnull=True)
            .exclude(expires_at__lte=now)
            .values_list("pk", "network", "expires_at")
        )
    items = [[pk, network, expires.timestamp() if expires else None] for pk, network, expires in rows]
    return {"token": uuid.uuid4().hex, "rules": items}


def _snapshot() -> dict:
    try:
        data = cache.get(_RULES_KEY)
    except Exception:  # pragma: no cover
        data = None
    if data is None:
        try:
            data = _load()
        except Exception:  # pragma: no cover - DB əlçatmazdırsa bloklamırıq (fail-open)
            logger.warning("shield: əl qaydaları oxunmadı", exc_info=True)
            return {"token": "", "rules": []}
        try:
            cache.set(_RULES_KEY, data, _RULES_TTL)
        except Exception:  # pragma: no cover
            pass
    return data


def _rules() -> list:
    global _compiled
    data = _snapshot()
    token = data.get("token", "")
    if token and token == _compiled[0]:
        return _compiled[1]
    compiled = []
    for pk, network, expires in data.get("rules", []):
        try:
            compiled.append((ipaddress.ip_network(network, strict=False), pk, expires))
        except ValueError:
            continue
    _compiled = (token, compiled)
    return compiled


def match(ip: str | None):
    """IP-yə uyğun aktiv əl qaydası: ``(rule_id, expires_ts | None)`` və ya ``None``."""
    if not ip:
        return None
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return None
    now = time.time()
    for network, pk, expires in _rules():
        if network.version == address.version and address in network and (expires is None or expires > now):
            return pk, expires
    return None
