"""İcazəli IP-lər — sifarişli təhlükəsizlik yoxlaması aparan ünvanlar (sahib 2026-12-23).

İcazə YALNIZ IP blokundan azad edir: avtomatik blok (bütün siqnallar, data mərkəzi qaydası daxil) və əl ilə / şəbəkə
bloku — HTTP və WebSocket. Giriş kilidi, sorğu limitləri, TOTP, icazələr, CSRF və kəşfiyyat yollarının 404 cavabı
olduğu kimi qalır.

İzləmə itmir: hadisələr yenə yazılır və mətninə icazənin adı əlavə olunur (``mark``). Bloklanmayan skaner saniyədə
minlərlə sorğu göndərə bilər — ona görə sorğu başına yaranan hadisələr keşdə sayılır və bazaya ünvan + növ üzrə ən çox
``RECORD_INTERVAL`` saniyədə bir yazılır (``take_hits``); sorğu-sorğu tarixçə nginx logundadır (``ip_allow_activity``).

Baza oxunmasa heç kim icazəli sayılmır (qalxan adi qaydada işləyir).
"""

from __future__ import annotations

import ipaddress
import logging
import time
import uuid
from datetime import timedelta
from typing import NamedTuple

from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from . import blocklist, manual
from .manual import BlockRuleError

logger = logging.getLogger(__name__)

_CTX = "monitoring.ipallow"
_RULES_KEY = "shield:v1:allow_rules"
_RULES_TTL = 60
_MIN_PREFIX = {4: 24, 6: 64}
#: ``manual`` qoruma siyahısına əlavə: müştəri ünvanı ola bilməyən aralıqlar.
_PROTECTED = manual._PROTECTED + tuple(
    ipaddress.ip_network(net) for net in ("0.0.0.0/8", "224.0.0.0/4", "240.0.0.0/4", "ff00::/8")
)

#: Müddət seçimləri → gün; ``None`` = daimi.
DURATION_CHOICES: dict[str, int | None] = {"1d": 1, "7d": 7, "30d": 30, "permanent": None}
DEFAULT_DURATION = "7d"

RECORD_INTERVAL = 10
_PENDING_TTL = 24 * 3600
_MARK_LABEL_MAX = 120

_compiled: tuple[str, list] = ("", [])


class AllowMatch(NamedTuple):
    pk: int
    label: str


def _plain(network):
    """IPv4-mapped IPv6 (``::ffff:1.2.3.4``) → IPv4: eyni ünvan iki yazılışla qaydadan yayınmasın."""
    if network.version == 6 and network.prefixlen >= 96 and network.network_address.ipv4_mapped is not None:
        return ipaddress.ip_network((int(network.network_address.ipv4_mapped), network.prefixlen - 96))
    return network


def parse_network(raw: str):
    # «%» — IPv6 zona identifikatoru: ``ipaddress`` ondan sonrakı istənilən mətni olduğu kimi saxlayır.
    if "%" in (raw or ""):
        raise BlockRuleError(pgettext(_CTX, "Yanlış IP ünvanı və ya şəbəkə."))
    return _plain(manual.parse_network(raw))


def canonical(network) -> str:
    return str(network.network_address) if network.num_addresses == 1 else str(network)


def validate_target(raw: str) -> str:
    """Normallaşdırılmış ünvan / şəbəkə; icazə verilə bilməzsə ``BlockRuleError``."""
    network = parse_network(raw)
    widest = _MIN_PREFIX[network.version]
    if network.prefixlen < widest:
        text = pgettext(_CTX, "Şəbəkə çox genişdir: IPv%(version)s üçün ən geniş /%(prefix)s olar.")
        raise BlockRuleError(text % {"version": network.version, "prefix": widest})
    for protected in _PROTECTED:
        if protected.version == network.version and network.overlaps(protected):
            raise BlockRuleError(
                pgettext(_CTX, "Bu ünvan serverin daxili xidmətlərinə aiddir və ya istifadə olunmur — əlavə olunmur.")
            )
    return canonical(network)


def expires_for(duration: str):
    duration = duration or DEFAULT_DURATION
    if duration not in DURATION_CHOICES:
        raise BlockRuleError(pgettext(_CTX, "Müddəti seçin."))
    days = DURATION_CHOICES[duration]
    return None if days is None else timezone.now() + timedelta(days=days)


def active_queryset(now=None):
    from ..ip_allow_models import IpAllowRule

    return IpAllowRule.objects.filter(revoked_at__isnull=True).exclude(expires_at__lte=now or timezone.now())


def refuse_block(target: str) -> None:
    """Əl ilə blok icazəli ünvanı (və ya onun bir hissəsini) hədəfləyirsə rədd et — belə blok işləməzdi.

    Daha geniş şəbəkənin bloku mümkündür: içindəki icazəli ünvan yenə açıq qalır."""
    network = parse_network(target)
    for allowed in active_queryset():
        allowed_network = ipaddress.ip_network(allowed.network, strict=False)
        if allowed_network.version == network.version and network.subnet_of(allowed_network):
            text = pgettext(
                _CTX,
                "%(target)s icazəli IP-lər siyahısındadır (%(label)s). Bloklamaq üçün əvvəlcə onu siyahıdan çıxarın.",
            )
            raise BlockRuleError(text % {"target": target, "label": allowed.label})


def lift_auto_blocks(target: str) -> list[str]:
    """İcazə veriləndə həmin ünvan(lar)ın aktiv avtomatik blokunu dərhal aç."""
    network = ipaddress.ip_network(target, strict=False)
    lifted = []
    for block in blocklist.active_blocks():
        address = ipaddress.ip_address(block.ip)
        if address.version == network.version and address in network:
            lifted.append(block.ip)
    if network.num_addresses == 1 and target not in lifted and blocklist.get_block(target) is not None:
        lifted.append(target)
    for ip in lifted:
        blocklist.unblock_ip(ip)
    return lifted


def _forget() -> None:
    try:
        cache.delete(_RULES_KEY)
    except Exception:  # pragma: no cover
        logger.warning("shield: icazəli IP keşi silinmədi", exc_info=True)


def invalidate() -> None:
    """Dərhal VƏ commit-dən sonra: arada başqa proses köhnə siyahını yenidən keşə yaza bilər."""
    _forget()
    transaction.on_commit(_forget)


def _load() -> dict:
    from core.rls_pooling import rls_worker_atomic

    with rls_worker_atomic():
        rows = list(active_queryset().values_list("pk", "network", "expires_at", "label"))
    items = [[pk, network, expires.timestamp() if expires else None, label] for pk, network, expires, label in rows]
    return {"token": uuid.uuid4().hex, "rules": items}


def _snapshot() -> dict:
    try:
        data = cache.get(_RULES_KEY)
    except Exception:  # pragma: no cover
        data = None
    if data is None:
        try:
            data = _load()
        except Exception:
            logger.warning("shield: icazəli IP-lər oxunmadı", exc_info=True)
            return {"token": "", "rules": []}
        try:
            cache.set(_RULES_KEY, data, _RULES_TTL)
        except Exception:  # pragma: no cover
            pass
    return data


def rules() -> list:
    """Aktiv qaydalar (keşdən). Çox ünvan yoxlananda bir dəfə alıb ``match(ip, compiled)``-ə verin."""
    global _compiled
    data = _snapshot()
    token = data.get("token", "")
    if token and token == _compiled[0]:
        return _compiled[1]
    compiled = []
    for pk, network, expires, label in data.get("rules", []):
        try:
            compiled.append((ipaddress.ip_network(network, strict=False), AllowMatch(pk, label), expires))
        except ValueError:
            continue
    _compiled = (token, compiled)
    return compiled


def match(ip: str | None, compiled: list | None = None) -> AllowMatch | None:
    """Ünvan hazırda icazəlidirsə qaydası, əks halda ``None``."""
    try:
        address = ipaddress.ip_address(str(ip or "").strip())
    except ValueError:
        return None
    address = getattr(address, "ipv4_mapped", None) or address
    now = time.time()
    for network, found, expires in rules() if compiled is None else compiled:
        if network.version == address.version and address in network and (expires is None or expires > now):
            return found
    return None


def is_effectively_blocked(ip: str | None) -> bool:
    """Ünvan HƏQİQƏTƏN bloklanıb: əl ilə və ya avtomatik blok var və icazəli siyahıda deyil."""
    return (manual.match(ip) is not None or blocklist.get_block(ip) is not None) and match(ip) is None


def mark(message: str, found: AllowMatch) -> str:
    """Hadisə mətninə «icazəli IP» işarəsi — 500 simvol həddində işarə kəsilmir, mətn qısalır."""
    suffix = f" [İcazəli IP: {found.label[:_MARK_LABEL_MAX]}]"
    return message[: 500 - len(suffix)] + suffix


def _pending_key(ip: str, event_type: str) -> str:
    return f"shield:v1:allowhits:{event_type}:{ip}"


def take_hits(ip: str, event_type: str) -> int:
    """Hadisəni say; indi bazaya yazılmalı olan sayı qaytar (0 — hələ yalnız sayılır)."""
    pending = _pending_key(ip, event_type)
    try:
        if not cache.add(pending, 1, _PENDING_TTL):
            cache.incr(pending)
        if not cache.add(f"{pending}:gate", 1, RECORD_INTERVAL):
            return 0
        total = int(cache.get(pending) or 0)
        if total:
            cache.decr(pending, total)
        return max(1, total)
    except Exception:  # keş açarı bu an itdi və ya keş əlçatmazdır — hadisə birbaşa yazılsın
        return 1


def pending_hits(pairs) -> dict[tuple[str, str], int]:
    """Sayılıb hələ bazaya yazılmamış hadisələr: ``(ip, növ)`` → say."""
    keys = {_pending_key(ip, event_type): (ip, event_type) for ip, event_type in pairs}
    try:
        found = cache.get_many(list(keys))
    except Exception:  # pragma: no cover
        return {}
    return {keys[key]: int(value) for key, value in found.items() if value}


__all__ = [
    "DEFAULT_DURATION",
    "DURATION_CHOICES",
    "AllowMatch",
    "BlockRuleError",
    "active_queryset",
    "invalidate",
    "is_effectively_blocked",
    "lift_auto_blocks",
    "mark",
    "match",
    "pending_hits",
    "refuse_block",
    "rules",
    "take_hits",
    "validate_target",
]
