"""«Akademik qeydlər» icmalının qısa müddətli keş qatı.

NİYƏ AYRICA MODUL? İcmalın iki bahalı dəyəri var — xülasə box-ları və süzgəc
sahəsindəki TƏKRARSIZ tələbə sayı — və hər ikisi EYNİ suala cavab verir:
«bu aktor, bu süzgəclə nə görür?». Ona görə açar da eyni olmalıdır; açar
qurma qaydası iki yerdə təkrarlansa, pager-dəki yekun ilə «Tələbə» qutusundakı
rəqəm bir gün mütləq ayrılar. Qayda burada TƏKDİR
(:mod:`apps.accounts.academic_records` yalnız istifadə edir).

NƏ KEŞLƏNİR VƏ NİYƏ?

* **Box-lar** — tərifən bütün süzgəc sahəsi üzrə aqreqatdır: org-səviyyəli
  aktorda 7 800 tələbənin bütün yazılışları qiymətləndirilir (7.8–9.5 s, QA
  2026-09-05 P2-19). Səhifədən-səhifəyə DƏYİŞMİR.
* **Tələbə sayı** — ``COUNT(DISTINCT student_id)``; scope-un ölçüsü ilə böyüyür,
  amma səhifə çevrilişində yenə dəyişmir. Əvvəl HƏR səhifə sorğusunda təkrar
  icra olunurdu.

AÇAR: aktorun **əhatəsi** (scope növü + unit id-ləri) + aktiv süzgəclər —
istifadəçi adı YOX. Eyni əhatəli iki dekan eyni rəqəmi görür, ona görə onları
ayrı-ayrı hesablamağın mənası yoxdur.

TTL qəsdən qısadır: bal yazısı bir neçə dəqiqə gecikə bilər, amma «dünənki»
rəqəm göstərilməməlidir.

KÖHNƏ NÜSXƏ (sahib 2026-12-25, «səhifə çox yavaş açılır»): qutular hesablananda
ikinci, uzunömürlü nüsxə də yazılır (:data:`STALE_TTL`). Təzə nüsxə bitibsə
istifadəçi 6–8 saniyə gözləmir: köhnə nüsxə DƏRHAL verilir, arxa fonda yenisi
hesablanır (``academic_records_refresh``) və brauzer rəqəmləri özü təzələyir.
"""

from __future__ import annotations

import hashlib
import json

from django.core.cache import cache

#: Keş müddəti (saniyə) — box-lar və sayğac üçün eyni.
TTL = 300

#: Köhnə nüsxənin ömrü — yalnız yenisi hesablanana qədər göstərilir.
STALE_TTL = 24 * 3600

_PREFIX = "academic_records:"


def scope_key(organization, scope, filters) -> str:
    """(təşkilat, əhatə, süzgəclər) → sabit keş açarı; qurula bilməsə boş sətir.

    Boş sətir «keşləmə» deməkdir (fail-open): serialize oluna bilməyən süzgəc
    dəyəri gəlsə, nəticə səhv keşlənməkdənsə hər dəfə hesablanır."""
    try:
        raw = json.dumps(
            {
                "org": str(getattr(organization, "pk", "")),
                "scope": [scope.scope_type, sorted(str(u) for u in (scope.unit_ids or ()))],
                "filters": {k: str(v) for k, v in sorted((filters or {}).items()) if v},
                # Tələbə + heyət rolu (sahib 2026-11-08): «öz qrupu» istisnası olan əhatə adi əhatə ilə eyni deyil —
                # açar ayrılmasa sayğaclar 300 s ərzində bir-birinə sızar.
                "excluded": sorted(str(u) for u in (getattr(scope, "excluded_unit_ids", None) or ())),
            },
            sort_keys=True,
        )
    except (TypeError, ValueError):
        return ""
    return hashlib.sha1(raw.encode("utf-8"), usedforsecurity=False).hexdigest()


def get_summary(organization, scope, filters):
    """Keşlənmiş box payload-u (yoxdursa ``None``)."""
    key = scope_key(organization, scope, filters)
    return cache.get(f"{_PREFIX}summary:{key}") if key else None


def set_summary(organization, scope, filters, payload) -> None:
    """Box payload-unu keşə yaz (açar qurulmadısa səssizcə keç)."""
    key = scope_key(organization, scope, filters)
    if key:
        cache.set(f"{_PREFIX}summary:{key}", payload, TTL)
        cache.set(f"{_PREFIX}summary-stale:{key}", payload, STALE_TTL)


def get_stale_summary(organization, scope, filters):
    """Son hesablanmış qutular (24 saata qədər köhnə ola bilər); yoxdursa ``None``."""
    key = scope_key(organization, scope, filters)
    return cache.get(f"{_PREFIX}summary-stale:{key}") if key else None


def claim_refresh(organization, scope, filters, seconds: int) -> bool:
    """Eyni əhatə + süzgəc üçün eyni anda yalnız BİR arxa fon hesablaması."""
    key = scope_key(organization, scope, filters)
    return bool(key) and bool(cache.add(f"{_PREFIX}summary-refresh:{key}", 1, seconds))


def student_total(organization, scope, filters, compute) -> int:
    """Təkrarsız tələbə sayı — keşdən, yoxdursa ``compute()`` ilə hesablanıb yazılır.

    ``compute`` sıfır arqumentli çağırılandır ki, keş isti olanda sorğu
    ÜMUMİYYƏTLƏ qurulmasın."""
    key = scope_key(organization, scope, filters)
    cache_key = f"{_PREFIX}count:{key}" if key else ""
    if cache_key:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached
    total = compute()
    if cache_key:
        cache.set(cache_key, total, TTL)
    return total


__all__ = [
    "STALE_TTL",
    "TTL",
    "claim_refresh",
    "get_stale_summary",
    "get_summary",
    "scope_key",
    "set_summary",
    "student_total",
]
