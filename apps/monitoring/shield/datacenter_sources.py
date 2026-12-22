"""Data mərkəzi diapazonlarının mənbələri və təhliledicilər — ``manage.py refresh_datacenter_ranges`` üçün.

Hər mənbə: provayder adı (tarixçədə görünən), rəsmi URL və mətnini CIDR siyahısına çevirən təmiz funksiya
(şəbəkə yoxdur — testlər kiçik nümunə ilə yoxlayır). Endirmə yalnız komandadadır.

Rəsmi siyahılar (provayderin özü dərc edir):

* AWS — ``ip-ranges.json`` (bütün xidmətlər, IPv4 + IPv6);
* Google Cloud — ``cloud.json`` (yalnız müştəri bulud ünvanları; ``goog.json`` / Googlebot DAXİL DEYİL);
* Microsoft Azure — «Service Tags – Public Cloud» JSON-u, ``AzureCloud`` teqi (fayl adı həftəlik dəyişir,
  ona görə yükləmə səhifəsindən link tapılır). GitHub-hosted runner-lər buradadır — kənar əlçatanlıq yoxlaması
  yalnız ``/ping/`` açır, o yol qalxandan keçmir;
* Oracle Cloud — ``public_ip_ranges.json``;
* DigitalOcean, Linode (Akamai), Vultr — RFC 8805 geofeed CSV.

Hetzner, OVH, Contabo, Scaleway, Alibaba Cloud, Tencent Cloud öz siyahısını dərc etmir — onların hostinq ASN-ləri
üçün RIPE NCC RIPEstat «announced-prefixes» (BGP elanları) işlədilir.

Cloudflare DAXİL EDİLMİR (proksi/CDN — arxasında real istifadəçilər var).
"""

from __future__ import annotations

import csv
import io
import ipaddress
import json
import re
from dataclasses import dataclass
from typing import Callable

AZURE_DETAILS_URL = "https://www.microsoft.com/en-us/download/details.aspx?id=56519"
_AZURE_JSON_RE = re.compile(r"https://download\.microsoft\.com/download/[^\"'\s\\]+?ServiceTags_Public_\d+\.json")
RIPESTAT_URL = "https://stat.ripe.net/data/announced-prefixes/data.json?resource=AS{asn}"


def _clean(values) -> list[str]:
    """Etibarlı, qlobal CIDR-lər (normallaşdırılmış, təkrarsız, sıralı)."""
    networks = set()
    for value in values:
        try:
            network = ipaddress.ip_network(str(value).strip(), strict=False)
        except ValueError:
            continue
        if network.is_global:
            networks.add(network)
    v4 = ipaddress.collapse_addresses(n for n in networks if n.version == 4)
    v6 = ipaddress.collapse_addresses(n for n in networks if n.version == 6)
    return [str(n) for n in v4] + [str(n) for n in v6]


def parse_aws(text: str) -> list[str]:
    data = json.loads(text)
    values = [item.get("ip_prefix") for item in data.get("prefixes", [])]
    values += [item.get("ipv6_prefix") for item in data.get("ipv6_prefixes", [])]
    return _clean(value for value in values if value)


def parse_google_cloud(text: str) -> list[str]:
    data = json.loads(text)
    values = []
    for item in data.get("prefixes", []):
        values.append(item.get("ipv4Prefix") or item.get("ipv6Prefix") or "")
    return _clean(value for value in values if value)


def azure_json_url(details_html: str) -> str | None:
    found = _AZURE_JSON_RE.findall(details_html or "")
    return sorted(set(found))[-1] if found else None


def parse_azure(text: str) -> list[str]:
    data = json.loads(text)
    for item in data.get("values", []):
        if item.get("name") == "AzureCloud":
            return _clean((item.get("properties") or {}).get("addressPrefixes") or [])
    return []


def parse_oracle(text: str) -> list[str]:
    data = json.loads(text)
    values = []
    for region in data.get("regions", []):
        values += [item.get("cidr") for item in region.get("cidrs", []) if item.get("cidr")]
    return _clean(values)


def parse_geofeed(text: str) -> list[str]:
    """RFC 8805 CSV: ``prefix,country,region,city,postal`` — ``#`` şərhdir."""
    values = []
    for row in csv.reader(io.StringIO(text)):
        if row and not row[0].lstrip().startswith("#"):
            values.append(row[0])
    return _clean(values)


def parse_ripestat(text: str) -> list[str]:
    data = json.loads(text)
    return _clean(item.get("prefix") for item in (data.get("data") or {}).get("prefixes", []) if item.get("prefix"))


@dataclass(frozen=True)
class Source:
    provider: str
    urls: tuple[str, ...]
    parse: Callable[[str], list[str]]
    note: str


def _asn(provider: str, *asns: int) -> Source:
    return Source(
        provider,
        tuple(RIPESTAT_URL.format(asn=asn) for asn in asns),
        parse_ripestat,
        "RIPEstat BGP: " + ", ".join(f"AS{asn}" for asn in asns),
    )


#: Sıra vacibdir: kəsişmədə faylda birinci gələn provayder adı qalır (rəsmi siyahılar əvvəldə).
SOURCES: tuple[Source, ...] = (
    Source("AWS", ("https://ip-ranges.amazonaws.com/ip-ranges.json",), parse_aws, "ip-ranges.json"),
    Source("Google Cloud", ("https://www.gstatic.com/ipranges/cloud.json",), parse_google_cloud, "cloud.json"),
    Source("Microsoft Azure", (AZURE_DETAILS_URL,), parse_azure, "Service Tags (AzureCloud)"),
    Source(
        "Oracle Cloud",
        ("https://docs.oracle.com/en-us/iaas/tools/public_ip_ranges.json",),
        parse_oracle,
        "public_ip_ranges.json",
    ),
    Source("DigitalOcean", ("https://digitalocean.com/geo/google.csv",), parse_geofeed, "geofeed"),
    Source("Linode (Akamai)", ("https://geoip.linode.com/",), parse_geofeed, "geofeed"),
    Source("Vultr", ("https://geofeed.constant.com/?text",), parse_geofeed, "geofeed"),
    # cloud.json bütün GCP ünvanlarını vermir (34.32.0.0/11, 34.96.0.0/12 — 2026-12-22 skanerləri); Google Cloud
    # ASN-i onları tamamlayır. Googlebot (AS15169) burada DEYİL.
    _asn("Google Cloud", 396982),
    _asn("Hetzner", 24940, 212317, 213230),
    _asn("OVH", 16276),
    _asn("Contabo", 51167, 141995, 40021),
    _asn("Scaleway", 12876),
    _asn("Alibaba Cloud", 45102),
    _asn("Tencent Cloud", 132203),
)


__all__ = [
    "AZURE_DETAILS_URL",
    "SOURCES",
    "Source",
    "azure_json_url",
    "parse_aws",
    "parse_azure",
    "parse_geofeed",
    "parse_google_cloud",
    "parse_oracle",
    "parse_ripestat",
]
