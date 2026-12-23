"""Avtomatik müvəqqəti IP bloku — «xal» (strike) sistemi (SOC 2026-12-15).

Hər hücum siqnalı IP-yə xal yazır (kəşfiyyat yolu 3, anonim zərərli yük 2, mövcud olmayan «admin»
hesabına giriş 2, 404 seli 3). ``ATTACK_SHIELD_STRIKE_WINDOW`` ərzində cəm ``ATTACK_SHIELD_BLOCK_THRESHOLD``-a
çatanda IP bloklanır; müddət hər təkrarda artır (defolt 15 dəq → 1 saat → 24 saat, yaddaş 7 gün).
Data mərkəzi (bulud/hostinq) IP-si isə İLK şübhəli siqnalda bloklanır — ``shield/datacenter.py`` (sahib 2026-12-22).

Təhlükəsizlik toru (yanlış blok qarşısı):

* Universitet şəbəkəsi (``INTERNAL_NETWORKS``), ``ATTACK_SHIELD_ALLOWLIST`` və istənilən özəl/loopback ünvan
  HEÇ VAXT bloklanmır — hadisə yazılır, amma giriş kəsilmir. IP-ni səhv təyin etsək (məs. NAT arxasında hamı
  bir daxili ünvan kimi görünsə) sistem açıq qalır, bağlanmır.
* ``ATTACK_SHIELD_BLOCK_ENABLED=False`` blokları söndürür (aşkarlama və hadisələr qalır).
* Blok yalnız keşdədir (Redis): müddət bitəndə özü düşür; «Sistem Monitorinqi → Təhlükəsizlik» və
  ``manage.py security_shield unblock`` ilə dərhal açılır.

* «İcazəli IP-lər» (``shield/allow.py``, sahib 2026-12-23): sifarişli yoxlama aparan ünvana xal yazılmır və avtomatik
  blok qoyulmur; hadisələr və 404 sayğacı işləyir.

Bu modul DB-yə toxunmur — hər sorğuda yalnız bir keş oxusu (``is_blocked``).
"""

from __future__ import annotations

import ipaddress
import logging
import time
from dataclasses import asdict, dataclass

from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

_PREFIX = "shield:v1"
_INDEX_KEY = f"{_PREFIX}:index"
_LEVEL_MEMORY = 7 * 24 * 3600
_MAX_INDEX = 500

#: Siqnal → xal. Hədd defolt 6: iki kəşfiyyat yolu və ya üç anonim zərərli yük bloklayır.
WEIGHTS = {
    "probe": 3,
    "payload": 2,
    "decoy_login": 2,
    "scan_404_flood": 3,
}


@dataclass(frozen=True)
class Block:
    ip: str
    reason: str
    level: int
    blocked_at: float
    until: float
    manual: bool = False

    @property
    def seconds_left(self) -> int:
        return max(0, int(self.until - time.time()))

    def as_dict(self) -> dict:
        data = asdict(self)
        data["seconds_left"] = self.seconds_left
        return data


def _setting(name: str, default):
    return getattr(settings, name, default)


def enabled() -> bool:
    return bool(_setting("ATTACK_SHIELD_ENABLED", True))


def blocking_enabled() -> bool:
    return enabled() and bool(_setting("ATTACK_SHIELD_BLOCK_ENABLED", True))


def strike_window() -> int:
    return int(_setting("ATTACK_SHIELD_STRIKE_WINDOW", 600))


def block_threshold() -> int:
    return max(1, int(_setting("ATTACK_SHIELD_BLOCK_THRESHOLD", 6)))


def block_durations() -> tuple[int, ...]:
    raw = _setting("ATTACK_SHIELD_BLOCK_DURATIONS", (900, 3600, 86400))
    values = tuple(int(item) for item in raw if int(item) > 0)
    return values or (900,)


def _key(kind: str, ip: str) -> str:
    return f"{_PREFIX}:{kind}:{ip}"


def normalize_ip(ip) -> str | None:
    try:
        return str(ipaddress.ip_address(str(ip or "").strip()))
    except ValueError:
        return None


def is_exempt(ip: str | None) -> bool:
    """Bloklanmayan ünvan: etibarsız, özəl/loopback, universitet şəbəkəsi və ya allowlist."""
    from core.admin_security import ip_is_allowed

    normalized = normalize_ip(ip)
    if normalized is None:
        return True
    address = ipaddress.ip_address(normalized)
    if address.is_private or address.is_loopback or address.is_link_local or address.is_reserved:
        return True
    if address.is_unspecified or address.is_multicast:
        return True
    internal = list(_setting("INTERNAL_NETWORKS", []) or [])
    allow = list(_setting("ATTACK_SHIELD_ALLOWLIST", []) or [])
    return ip_is_allowed(normalized, internal + allow)


def _allowlisted(ip: str) -> bool:
    from .allow import match

    return match(ip) is not None


def get_block(ip: str | None) -> Block | None:
    normalized = normalize_ip(ip)
    if normalized is None:
        return None
    try:
        raw = cache.get(_key("block", normalized))
    except Exception:  # pragma: no cover - keş düşübsə sistem açıq qalır (fail-open)
        logger.warning("shield: blok keşi oxunmadı", exc_info=True)
        return None
    if not raw:
        return None
    try:
        block = Block(**raw)
    except TypeError:
        return None
    return block if block.until > time.time() else None


def is_blocked(ip: str | None) -> Block | None:
    if not blocking_enabled() or is_exempt(ip):
        return None
    return get_block(ip)


def _index_update(ip: str, until: float | None) -> None:
    try:
        index = dict(cache.get(_INDEX_KEY) or {})
        now = time.time()
        index = {key: value for key, value in index.items() if value > now}
        if until is None:
            index.pop(ip, None)
        else:
            index[ip] = until
        if len(index) > _MAX_INDEX:
            index = dict(sorted(index.items(), key=lambda item: item[1], reverse=True)[:_MAX_INDEX])
        cache.set(_INDEX_KEY, index, max(block_durations()) + 60)
    except Exception:  # pragma: no cover
        logger.warning("shield: blok indeksi yenilənmədi", exc_info=True)


def block_ip(ip: str, *, reason: str, seconds: int | None = None, manual: bool = False) -> Block | None:
    """IP-ni blokla. Avtomatik blokda müddət pilləlidir; əl ilə blokda ``seconds`` verilir.

    İstisna ünvan (daxili şəbəkə/allowlist, «İcazəli IP-lər») bloklanmır → ``None``.
    """
    normalized = normalize_ip(ip)
    if normalized is None or is_exempt(normalized) or _allowlisted(normalized):
        return None
    level_key = _key("level", normalized)
    level = int(cache.get(level_key) or 0)
    durations = block_durations()
    duration = int(seconds) if seconds else durations[min(level, len(durations) - 1)]
    now = time.time()
    block = Block(
        ip=normalized,
        reason=(reason or "")[:200],
        level=level + 1,
        blocked_at=now,
        until=now + duration,
        manual=manual,
    )
    cache.set(_key("block", normalized), asdict(block), duration)
    cache.set(level_key, level + 1, _LEVEL_MEMORY)
    cache.delete(_key("strikes", normalized))
    _index_update(normalized, block.until)
    return block


def unblock_ip(ip: str) -> bool:
    normalized = normalize_ip(ip)
    if normalized is None:
        return False
    existed = cache.get(_key("block", normalized)) is not None
    cache.delete_many([_key("block", normalized), _key("strikes", normalized), _key("level", normalized)])
    _index_update(normalized, None)
    return existed


def add_strike(ip: str | None, signal: str, *, reason: str = "") -> Block | None:
    """Siqnalın xalını yaz; hədd keçilibsə IP-ni blokla və yeni ``Block``-u qaytar.

    Data mərkəzi IP-si (``shield/datacenter.py``, sahib 2026-12-22) üçün xal gözlənilmir: ilk şübhəli siqnal
    (``credential_spray`` daxil — onun adi xalı yoxdur) dərhal eyni pilləli bloku verir, səbəbdə provayder yazılır."""
    weight = WEIGHTS.get(signal, 0)
    normalized = normalize_ip(ip)
    if normalized is None or not blocking_enabled() or is_exempt(normalized) or _allowlisted(normalized):
        return None
    provider = _datacenter_provider(normalized, signal)
    if provider is not None:
        if get_block(normalized) is not None:
            return None
        return block_ip(normalized, reason=f"data mərkəzi IP-si ({provider}) — {reason or signal}")
    if not weight:
        return None
    key = _key("strikes", normalized)
    try:
        if cache.add(key, weight, strike_window()):
            total = weight
        else:
            total = cache.incr(key, weight)
    except ValueError:  # açar pəncərə bitən an itdi
        cache.set(key, weight, strike_window())
        total = weight
    except Exception:  # pragma: no cover - keş əlçatmazdırsa bloklamırıq
        logger.warning("shield: xal yazılmadı", exc_info=True)
        return None
    if total < block_threshold() or get_block(normalized) is not None:
        return None
    return block_ip(normalized, reason=reason or signal)


def _datacenter_provider(ip: str, signal: str) -> str | None:
    try:
        from .datacenter import first_strike_provider

        return first_strike_provider(ip, signal)
    except Exception:  # pragma: no cover - diapazon faylı/tənzimləmə xətası köhnə xal qaydasına düşür
        logger.warning("shield: datacenter yoxlaması alınmadı", exc_info=True)
        return None


def count_404(ip: str | None) -> bool:
    """Anonim 404 sayğacı; pəncərədə hədd keçiləndə ``True`` (bir dəfə).

    İstisna ünvan sayılmır — «İcazəli IP-lər»də olan ünvandan başqa: onun nə etdiyi qeydə alınmalıdır."""
    normalized = normalize_ip(ip)
    if normalized is None or (is_exempt(normalized) and not _allowlisted(normalized)):
        return False
    limit = int(_setting("ATTACK_SHIELD_404_THRESHOLD", 60))
    if limit <= 0:
        return False
    key = _key("404", normalized)
    try:
        if cache.add(key, 1, 300):
            return limit == 1
        return cache.incr(key) == limit
    except Exception:  # pragma: no cover
        return False


def active_blocks() -> list[Block]:
    index = dict(cache.get(_INDEX_KEY) or {})
    blocks = [block for block in (get_block(ip) for ip in index) if block is not None]
    return sorted(blocks, key=lambda block: block.until, reverse=True)
