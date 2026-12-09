"""«Yekun imtahan nəticələri» — keş qatı (2026-12-09: «açılış yavaşdır, nə baş verdiyi bilinmir»).

Ölçmə (``apps/exams/tests/test_exam_center_results_perf_2026_12_09.py``): uç sorğu sayı sətir sayından asılı deyil
(soyuq 40, isti 7 — N+1 yoxdur), cədvəl səhifələnir. Hər isti sorğuda isə **eyni iş təkrarlanırdı**: Redis-dən bütün
semestr dəsti (~30 000 sətir, ~3 MB pickle) çəkilib açılır, sonra bütün sətirlər süzülür / sıralanır, xülasə və ÜMG
yenidən hesablanırdı — səhifə vərəqləyəndə də. Bu modul o təkrarı aradan qaldırır:

* **data versiyası** (``versions`` / ``bump``) — tam etibarsızlaşdırma (``final_results.invalidate`` açılışsız)
  versiyanı dəyişir; köhnə versiyalı dəst köhnəlmiş sayılır (göstərilir, arxa planda yenidən qurulur — bax
  :mod:`final_results_store`). Versiya açarı itsə yenisi yaranır — köhnə token heç vaxt təkrarlanmır;
* **proses yaddaşı** (``memo_get`` / ``memo_put``) — eyni proses dəsti Redis-dən yenidən çəkib açmır; yalnız kiçik
  «versiya + möhür» açarları oxunur (bir gediş-gəliş). Möhür (``stamp_of``) yenidən qurulmada dəyişir, ona görə başqa
  prosesin «Yenilə»si də dərhal görünür;
* **törəmə keşlər** (``remember``) — sıralanmış sətir indeksləri və xülasə / ÜMG qısa müddət (``DERIVED_TTL``)
  ``(möhür, filtrlər)`` açarı ilə saxlanır: möhür dəyişəndə açar da dəyişir, ayrıca atmaq lazım deyil.

Keş əlçatmazdırsa (test: ``DummyCache``) token boşdur — proses yaddaşı və törəmə keşlər sönür, hər şey hesablanır.
"""

from __future__ import annotations

import hashlib
import threading
import uuid
from collections import OrderedDict

from django.core.cache import cache

VERSION_TTL = 7 * 24 * 3600
DERIVED_TTL = 300
#: Prosesdə saxlanan dəst sayı (hər biri ~30 000 sətir) — yaddaş sərhədi.
MEMO_SIZE = 2

_memo: OrderedDict = OrderedDict()
_memo_lock = threading.Lock()


def version_key(key: str) -> str:
    return f"{key}:ver"


def stamp_key(key: str) -> str:
    return f"{key}:stamp"


def versions(key: str) -> tuple[str, str]:
    """``(data versiyası, keşdəki dəstin möhürü)`` — bir gediş-gəliş; versiya yoxdursa yenisi yaradılır."""
    meta = cache.get_many([version_key(key), stamp_key(key)])
    token = meta.get(version_key(key))
    if not token:
        cache.add(version_key(key), uuid.uuid4().hex, VERSION_TTL)
        token = cache.get(version_key(key)) or ""
    return token, meta.get(stamp_key(key)) or ""


def bump(key: str) -> None:
    """Versiyanı dəyiş — əvvəlki versiya ilə qurulmuş dəst (və onun törəmə keşləri) artıq işlənmir."""
    cache.set(version_key(key), uuid.uuid4().hex, VERSION_TTL)


def stamp_of(data) -> str:
    """Dəstin möhürü: versiya + qurulma anı + yerində yeniləmə anı (hər qurulmada / yamaqda dəyişir)."""
    return f"{data.get('token') or ''}:{data.get('built_at')}:{data.get('patched_at') or ''}"


def memo_get(key: str, stamp: str):
    """Proses yaddaşındakı nüsxə — yalnız Redis-dəki son yazının möhürü ilə eynidirsə (başqa prosesin yazısı görünsün)."""
    if not stamp:
        return None
    with _memo_lock:
        data = _memo.get(key)
        if data is None or stamp_of(data) != stamp:
            return None
        _memo.move_to_end(key)
        return data


def memo_put(key: str, data) -> None:
    if not data.get("token"):
        return
    with _memo_lock:
        _memo[key] = data
        _memo.move_to_end(key)
        while len(_memo) > MEMO_SIZE:
            _memo.popitem(last=False)


def memo_clear() -> None:
    with _memo_lock:
        _memo.clear()


def store(key: str, data, ttl: int) -> None:
    """Dəsti və möhürünü birlikdə yaz, proses yaddaşına da qoy."""
    cache.set_many({key: data, stamp_key(key): stamp_of(data)}, ttl)
    cache.touch(
        version_key(key), VERSION_TTL
    )  # yaşayan dəstin versiyası vaxtından əvvəl itməsin (yeni token = köhnəlmə)
    memo_put(key, data)


def remember(kind: str, stamps, parts, compute):
    """Törəmə nəticə: ``(növ, möhürlər, filtr hissələri)`` açarı ilə ``DERIVED_TTL`` saniyə. Möhürsüz — hesabla."""
    if not stamps or not all(stamp.split(":", 1)[0] for stamp in stamps):
        return compute()
    digest = hashlib.sha1(repr((tuple(stamps), parts)).encode("utf-8"), usedforsecurity=False).hexdigest()[:32]
    key = f"finres:{kind}:{digest}"
    hit = cache.get(key)
    if hit is not None:
        return hit
    value = compute()
    cache.set(key, value, DERIVED_TTL)
    return value


__all__ = [
    "DERIVED_TTL",
    "MEMO_SIZE",
    "bump",
    "memo_clear",
    "memo_get",
    "memo_put",
    "remember",
    "stamp_of",
    "store",
    "versions",
]
