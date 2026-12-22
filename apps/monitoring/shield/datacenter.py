"""Data mərkəzi (bulud/hostinq) IP diapazonları — «ilk şübhəli hadisədə blok» qaydası (sahib 2026-12-22).

Tələbələr və müəllimlər sistemə ev provayderindən və mobil şəbəkədən girir — AWS, Google Cloud, Azure, Oracle,
DigitalOcean, Hetzner, OVH, Linode, Vultr, Contabo… serverlərindən yox. Ona görə belə ünvan ŞÜBHƏLİ hadisə yaradanda
(kəşfiyyat yolu, anonim zərərli yük, «admin» tələsi, 404 seli, parol çiləmə) xal gözlənilmir — IP dərhal mövcud
pilləli blok sistemi ilə (``blocklist.block_ip``: 15 dəq → 1 saat → 24 saat) bloklanır. Səbəbdə provayder adı
yazılır («data mərkəzi IP-si (Google Cloud) — …»), «IP blokları → Avtomatik blokların tarixçəsi» onu göstərir.

Nə DƏYİŞMİR:

* Adi sorğu (VPN ilə girən tələbə, Googlebot/Bingbot açıq səhifəni oxuyur) heç vaxt bloklanmır — yoxlama yalnız
  şübhəli hadisədə (``blocklist.add_strike``) işləyir, hər sorğuda yox.
* ``blocklist.is_exempt`` (universitet şəbəkəsi, ``ATTACK_SHIELD_ALLOWLIST``, özəl/loopback) əvvəlki kimi
  üstündür; sağlamlıq yolları (``/ping/`` — GitHub-hosted runner-dən, yəni Azure-dan gələn kənar əlçatanlıq
  yoxlaması) middleware-də heç yoxlanmır.
* Sessiyası olan istifadəçinin zərərli yük nümunəsi (axtarışda «union select») xal yazmır — burada da yox.

Məlumat: ``data/datacenter_ranges.txt`` (``CIDR<TAB>Provayder``), ``manage.py refresh_datacenter_ranges`` ilə
provayderlərin rəsmi siyahılarından yenilənir. Fayl prosesdə BİR dəfə oxunur, IPv4/IPv6 üçün kəsişməyən sıralı
interval massivlərinə çevrilir; axtarış ``bisect`` — O(log n), mikrosaniyələr. Fayl yoxdursa/pozulubsa qayda
heç nəyi bloklamır (açıq uğursuzluq).

Söndürmə: ``ATTACK_SHIELD_DATACENTER_ENABLED=False`` (env, sərt) və ya «Sistem tənzimləmələri → Giriş və parol
cəhdləri → Data mərkəzi IP-lərini ilk şübhəli hadisədə blokla» (``core/runtime_settings_shield_datacenter.py``).
"""

from __future__ import annotations

import ipaddress
import logging
from bisect import bisect_right
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from django.conf import settings

logger = logging.getLogger(__name__)

DATA_FILE = Path(__file__).resolve().parent / "data" / "datacenter_ranges.txt"

#: ``blocklist.add_strike`` siqnalları — datacenter IP-si üçün birincisi kifayətdir.
FIRST_STRIKE_SIGNALS = frozenset({"probe", "payload", "decoy_login", "scan_404_flood", "credential_spray"})


@dataclass(frozen=True)
class _Family:
    starts: tuple[int, ...]
    ends: tuple[int, ...]
    providers: tuple[str, ...]

    def lookup(self, value: int) -> str | None:
        index = bisect_right(self.starts, value) - 1
        if index >= 0 and value <= self.ends[index]:
            return self.providers[index]
        return None


@dataclass(frozen=True)
class RangeTable:
    v4: _Family
    v6: _Family

    def __len__(self) -> int:
        return len(self.v4.starts) + len(self.v6.starts)

    def lookup(self, address: ipaddress.IPv4Address | ipaddress.IPv6Address) -> str | None:
        family = self.v4 if address.version == 4 else self.v6
        return family.lookup(int(address))


def parse_lines(lines) -> list[tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, str]]:
    """``CIDR<TAB>Provayder`` sətirləri; ``#`` şərh, boş və pozuq sətirlər atlanır."""
    entries = []
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        cidr, _, provider = line.partition("\t")
        provider = provider.strip()
        if not provider:
            continue
        try:
            network = ipaddress.ip_network(cidr.strip(), strict=False)
        except ValueError:
            continue
        entries.append((network, provider))
    return entries


def _family(intervals: list[tuple[int, int, str]]) -> _Family:
    """Kəsişən intervalları kəsişməyən sıralı massivə çevir (ilk görünən provayder qalır, qonşu eyni provayder birləşir)."""
    starts: list[int] = []
    ends: list[int] = []
    providers: list[str] = []
    for start, end, provider in sorted(intervals, key=lambda item: (item[0], -item[1])):
        if ends and start <= ends[-1]:
            if end <= ends[-1]:
                continue
            start = ends[-1] + 1
        if ends and start == ends[-1] + 1 and providers[-1] == provider:
            ends[-1] = end
            continue
        starts.append(start)
        ends.append(end)
        providers.append(provider)
    return _Family(tuple(starts), tuple(ends), tuple(providers))


def build_table(entries) -> RangeTable:
    names: dict[str, str] = {}
    buckets: dict[int, list[tuple[int, int, str]]] = {4: [], 6: []}
    for network, provider in entries:
        name = names.setdefault(provider, provider)  # eyni sətir obyekti — yaddaş
        buckets[network.version].append((int(network.network_address), int(network.broadcast_address), name))
    return RangeTable(v4=_family(buckets[4]), v6=_family(buckets[6]))


def data_file() -> Path:
    return Path(getattr(settings, "ATTACK_SHIELD_DATACENTER_FILE", "") or DATA_FILE)


@lru_cache(maxsize=4)
def _table_for(path: str) -> RangeTable:
    try:
        with open(path, encoding="utf-8") as handle:
            table = build_table(parse_lines(handle))
    except OSError:
        logger.warning("shield: datacenter diapazonları oxunmadı (%s) — qayda heç nəyi bloklamır", path)
        table = build_table([])
    return table


def table() -> RangeTable:
    return _table_for(str(data_file()))


def cache_clear() -> None:
    _table_for.cache_clear()


def provider_for(ip) -> str | None:
    """IP data mərkəzi diapazonundadırsa provayder adı («AWS», «Google Cloud»…), əks halda ``None``."""
    try:
        address = ipaddress.ip_address(str(ip or "").strip())
    except ValueError:
        return None
    if address.version == 6 and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    if not address.is_global:
        return None
    return table().lookup(address)


def enabled() -> bool:
    """Env sərt açardır (False → həmişə söndürülü); açıqdırsa «Sistem tənzimləmələri» açarı qərar verir."""
    if not bool(getattr(settings, "ATTACK_SHIELD_DATACENTER_ENABLED", True)):
        return False
    from core import runtime_settings_shield_datacenter as switch

    return switch.enabled()


def first_strike_provider(ip, signal: str) -> str | None:
    """Bu siqnal bu IP üçün dərhal blok tələb edirmi? Edirsə provayder adı (qərarı ``blocklist`` verir)."""
    if signal not in FIRST_STRIKE_SIGNALS:
        return None
    provider = provider_for(ip)
    if provider is None or not enabled():
        return None
    return provider


__all__ = [
    "DATA_FILE",
    "FIRST_STRIKE_SIGNALS",
    "RangeTable",
    "build_table",
    "cache_clear",
    "enabled",
    "first_strike_provider",
    "parse_lines",
    "provider_for",
    "table",
]
