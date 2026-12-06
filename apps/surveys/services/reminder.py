"""Kabinetdə «Sizin üçün doldurulmalı sorğu var» lenti (sahib 2026-12-02).

Məcburi sorğu kabinet qapısı ilə işləyir (``middleware`` + ``survey_gate``); könüllü sorğunu isə istifadəçi
yalnız «Sorğular» bölməsinə baxanda görürdü. Bu lent kabinet qabığının başında gözləyən sorğunu göstərir:
«Sorğunu doldur» (yeni tabda) və «Sonra» (brauzer kukisi — 24 saat həmin sorğular üçün gizlənir).

Kimə: auditoriyada olan, sorğunu hələ DOLDURMAMIŞ və KEÇMƏMİŞ (``SurveyGateSkip`` və ya bu sessiyadakı
«Bu dəfə keç»), «Sonra doldur» möhləti aktiv olmayan istifadəçiyə; view-as / superuser heç vaxt.
Tələbənin məcburi olmayan semestr kampaniyası da (gözləyən hədəfi varsa) bir bənd kimi sayılır.

Anonimlik: yalnız qapının artıq hesabladığı «doldurub / doldurmayıb» bayraqları oxunur (iştirak qəbzi),
cavablara toxunulmur, heç nə yazılmır.

Sorğu büdcəsi: aid aktiv sorğu yoxdursa SIFIR sorğu; varsa bayraqlar qapı middleware-inin sessiya keşindən
gəlir (``request.survey_gate_generic``) və başlıq üçün 1 sorğu; nəticə sorğu ömrü boyu yadda saxlanılır.
"""

from __future__ import annotations

from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext

from . import survey_gate
from .survey_respond import defer_active, skip_active

#: «Sonra» düyməsinin yazdığı kuki — gizlədilmiş sorğu/kampaniya id-ləri (nöqtə ilə — kuki dəyərində vergül olmur).
LATER_COOKIE = "ems_survey_later"
LATER_SECONDS = 24 * 60 * 60
_MAX_LATER_IDS = 40
_MEMO_ATTR = "_survey_pending_notice"


def _later_ids(request) -> set:
    raw = (getattr(request, "COOKIES", None) or {}).get(LATER_COOKIE) or ""
    return {part.strip() for part in raw.split(".")[:_MAX_LATER_IDS] if part.strip()}


def _excluded(request, row) -> bool:
    if row["skipped"] or skip_active(request, row["id"]):
        return True
    return bool(row["mandatory"] and defer_active(request, row["id"]))


def _generic_ids(request, today) -> list:
    rows = getattr(request, "survey_gate_generic", None)
    if rows is None:
        entries = survey_gate.generic_entries(request, today)
        if not entries:
            return []
        rows = survey_gate.compute_state(request, request.organization, entries)
    return [row["id"] for row in rows if row["eligible"] and not row["done"] and not _excluded(request, row)]


def _campaign_item(request, today, hidden):
    """Tələbənin semestr kampaniyası (məcburi olmayan və ya möhlətdə olan) — qapı vəziyyətindən, 0 sorğu."""
    from .gate import deferral_active

    state = getattr(request, "survey_gate", None)
    for item in getattr(state, "campaigns", None) or []:
        if not item["pending"] or item["id"] in hidden:
            continue
        if item["mandatory"] and deferral_active(request, item["id"], today):
            continue
        return {
            "id": item["id"],
            "title": pgettext("surveys.notice", "Müəllimin tədrisinin qiymətləndirilməsi"),
            "url": reverse("surveys:home"),
            "mandatory": bool(item["mandatory"]),
            "closes_on": None,
        }
    return None


def _title(row) -> str:
    """Sahib 2026-12-07: çoxdilli sorğu — respondentin dili sorğunun dillərindəndirsə tərcümə olunmuş ad."""
    from .survey_i18n import respond_language

    lang = respond_language(row.get("languages"))
    bucket = (row.get("translations") or {}).get(lang) if lang else None
    return (bucket.get("title") if isinstance(bucket, dict) else "") or row["title"]


def _survey_items(request, ids) -> list:
    from ..models import Survey

    rows = (
        Survey.objects.filter(organization=request.organization, pk__in=ids)
        .order_by("-mandatory", "closes_on", "created_at")
        .values("pk", "title", "mandatory", "closes_on", "languages", "translations")
    )
    return [
        {
            "id": str(row["pk"]),
            "title": _title(row),
            "url": reverse("surveys:take", args=[row["pk"]]),
            "mandatory": bool(row["mandatory"]),
            "closes_on": row["closes_on"],
        }
        for row in rows
    ]


def _build(request):
    user = getattr(request, "user", None)
    if user is None or not getattr(user, "is_authenticated", False) or getattr(request, "organization", None) is None:
        return None
    if getattr(user, "is_superuser", False) or getattr(request, "is_view_as", False):
        return None
    today = timezone.localdate()
    hidden = _later_ids(request)
    ids = [pk for pk in _generic_ids(request, today) if pk not in hidden]
    items = _survey_items(request, ids) if ids else []
    campaign = _campaign_item(request, today, hidden)
    if campaign is not None:
        items.insert(0, campaign)
    if not items:
        return None
    first = items[0]
    return {
        "first": first,
        "count": len(items),
        "more": len(items) - 1,
        "ids": ".".join(item["id"] for item in items),
        "inbox_url": reverse("accounts:profile") + "?section=surveys-inbox",
        "cookie": LATER_COOKIE,
        "max_age": LATER_SECONDS,
    }


def pending_notice(request):
    """Lentin konteksti və ya ``None`` (sorğu ömrü boyu keşli)."""
    if request is None:
        return None
    memo = getattr(request, _MEMO_ATTR, False)
    if memo is not False:
        return memo
    result = _build(request)
    try:
        setattr(request, _MEMO_ATTR, result)
    except AttributeError:  # pragma: no cover — dəyişməz request obyekti
        pass
    return result
