"""«İmtahan balının daxil edilməsi» — QARALAMA (avtomatik saxlanma, sahib 2026-10-25).

Sahib: «səhifə yenilənsə də daxil edilən ballar itməsin (server-side qaralama — draft avtomatik saxlanma; ən azı
localStorage)». Qaralama SERVER keşindədir (Redis, ``CACHES["default"]``) — istifadəçi × açılış × imtahan növü
üzrə bir dəst, 14 gün yaşayır; brauzer eyni dəsti ``localStorage``-a da yazır (şəbəkə kəsiləndə ehtiyat).

* Qaralama RƏSMİ bal DEYİL: heç bir cədvələ yazmır, auditə düşmür, tələbə görmür. Sistemə yalnız
  «Yadda saxla» → təsdiq dialoqu yazır (``exam_score_entry`` view-u); uğurlu yazıdan sonra qaralama silinir.
* Qapı yazı ilə EYNİDİR: ``final_score.entry`` + açılış aktorun struktur əhatəsində (fail-closed); açar
  təşkilat + istifadəçi id-si ilə — başqasının qaralamasını oxumaq mümkün deyil.
* Ölçü həddi :data:`MAX_BYTES` (60 tələbə × 10 sütun ~ 10 KB) — böyük gövdə 413.

URL ``/accounts/imtahan-bali/qaralama/`` — ``/accounts/imtahan-bali/`` prefiksi ilə birlikdə yalnız daxili
şəbəkədə açıqdır (``network_zone.EXAM_SCORE_PREFIXES``).
"""

from __future__ import annotations

import json
import re
from uuid import UUID

from django.contrib.auth.decorators import login_required
from django.core.cache import cache
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from apps.registrar.public import exam_score_entry as service

from ._helpers import _get_active_organization, _is_superadmin_user
from .exam_score_entry import ExamScoreEntryError, _can_manage, _offering_or_error

TTL_SECONDS = 14 * 24 * 3600
MAX_BYTES = 64 * 1024
_ASSESSMENTS = ("midterm", "final")


def cache_key(*, organization_id, user_id, offering_id, assessment) -> str:
    return f"ese-draft:v1:{organization_id}:{user_id}:{offering_id}:{assessment}"


def _blank(item) -> bool:
    """Qaralama sətrində yazılmış dəyər yoxdur (yalnız silinmiş xanalar)."""
    if not isinstance(item, dict):
        return True
    rt = item.get("rt")
    cells = [item.get("score"), item.get("appeal"), *(item.get("q") or [])]
    cells += list(rt.values()) if isinstance(rt, dict) else [rt]
    return not any(str(cell or "").strip() for cell in cells if not isinstance(cell, dict))


def clear_draft(*, organization_id, user_id, offering_id, assessment, posted=None, touched=()) -> None:
    """Uğurlu yazıdan sonra (``exam_score_entry._handle_save``) qaralamanı sil.

    2026-12-24: ``posted`` (formada olan qeydiyyatlar) verilibsə yalnız YAZILAN sətirlər (``touched``) silinir — axtarışla
    süzülmüş vərəqdə görünməyən və ya başqa kompüterdə yazılmış, hələ saxlanmamış ballar qaralamada qalır."""
    key = cache_key(organization_id=organization_id, user_id=user_id, offering_id=offering_id, assessment=assessment)
    if posted is None:
        cache.delete(key)
        return
    posted, touched = {str(pk) for pk in posted}, {str(pk) for pk in touched}
    kept = {}
    for device, slot in _slots(cache.get(key)).items():
        payload = dict(slot["payload"])
        values = payload.get("values") if isinstance(payload.get("values"), dict) else {}
        payload["values"] = {
            pk: item for pk, item in values.items() if pk not in touched and not (pk in posted and _blank(item))
        }
        lost = [
            item
            for item in payload.pop("lost", None) or []
            if isinstance(item, dict) and str(item.get("row") or item.get("id")) not in posted
        ]
        if lost:
            payload["lost"] = lost
        if payload["values"] or lost:
            kept[device] = {**slot, "payload": payload}
    if kept:
        cache.set(key, {"devices": kept}, TTL_SECONDS)
    else:
        cache.delete(key)


MAX_DEVICES = 8
_DEVICE_RE = re.compile(r"^[a-z0-9]{1,32}$")


def _device(request) -> str:
    raw = str(request.GET.get("device") or "").strip().lower()
    return raw if _DEVICE_RE.match(raw) else ""


def _slots(stored) -> dict:
    """QA 2026-12-19 (J/B1): qaralama TAB/CİHAZ üzrə ayrıca saxlanılır. Əvvəl hamısı bir yerə yazılırdı — B cihazının
    yazdığı sətirlər A cihazının növbəti qaralaması ilə əvəzlənir, B yenilənəndə öz xanalarını boş görürdü.
    Köhnə formatlı (cihazsız) qaralama ``""`` yuvası sayılır."""
    if not isinstance(stored, dict):
        return {}
    if isinstance(stored.get("devices"), dict):
        return {
            k: v for k, v in stored["devices"].items() if isinstance(v, dict) and isinstance(v.get("payload"), dict)
        }
    if isinstance(stored.get("payload"), dict):
        return {"": {"payload": stored["payload"], "saved_at": stored.get("saved_at", "")}}
    return {}


def _row_times(previous, payload, saved_at) -> dict:
    """``{qeydiyyat: sətrin SON DƏYİŞDİYİ an}`` — bu yuvanın əvvəlki yazısı ilə eyni qalan sətir öz vaxtını saxlayır.

    2026-12-25: birləşmə yuvanın (cihazın) vaxtına görə idi — A cihazı X-i 10:00-da, B cihazı 10:05-də yazıb, A 10:10-da
    BAŞQA tələbəyə bal yazanda A-nın köhnə X-i «ən təzə» sayılır, B-nin sonra yazdığı X yenilənəndə əvəz olunurdu."""
    values = payload.get("values") if isinstance(payload.get("values"), dict) else {}
    before = previous.get("payload", {}).get("values") if isinstance(previous, dict) else None
    before = before if isinstance(before, dict) else {}
    times = previous.get("row_at") if isinstance(previous, dict) and isinstance(previous.get("row_at"), dict) else {}
    kept = str(previous.get("saved_at") or saved_at) if isinstance(previous, dict) else saved_at
    return {pk: str(times.get(pk) or kept) if before.get(pk) == item else saved_at for pk, item in values.items()}


def _merged(slots):
    """Bütün yuvaları sətir-sətir birləşdirir: eyni tələbə üçün ƏN SON YAZILAN sətir qalib gəlir, digərləri itmir."""
    ordered = sorted(slots.values(), key=lambda slot: str(slot.get("saved_at") or ""))
    if not ordered:
        return None, ""
    newest = ordered[-1]
    payload = dict(newest["payload"])
    values, stamps, lost = {}, {}, {}
    for slot in ordered:
        part = slot["payload"]
        row_at = slot.get("row_at") if isinstance(slot.get("row_at"), dict) else {}
        for pk, item in (part["values"] if isinstance(part.get("values"), dict) else {}).items():
            stamp = str(row_at.get(pk) or slot.get("saved_at") or "")
            if pk not in values or stamp >= stamps[pk]:
                values[pk], stamps[pk] = item, stamp
        for item in part.get("lost") or []:
            if isinstance(item, dict):
                lost[str(item.get("row") or item.get("id") or len(lost))] = item
    payload["values"] = values
    if lost:
        payload["lost"] = list(lost.values())
    return payload, newest.get("saved_at", "")


def _bad(message, status=400):
    return _json({"ok": False, "detail": message}, status=status)


def _json(data, status=200):
    """Hər cavabda ``server_now_ms`` — ekranın 15 dəq pəncərə saatı bununla dəqiqləşir (QA 2026-12-18)."""
    data["server_now_ms"] = int(timezone.now().timestamp() * 1000)
    return JsonResponse(data, status=status)


def _resolve(request, organization, params):
    offering_id = str(params.get("offering") or "").strip()
    assessment = str(params.get("assessment") or "").strip()
    try:
        UUID(offering_id)
    except (TypeError, ValueError):
        return None, assessment
    if assessment not in _ASSESSMENTS:
        return None, assessment
    if _is_superadmin_user(request.user):  # superadmin təşkilatı ``ese_org`` ilə seçir (kökün `data-org`-u)
        organization = _superadmin_org(params.get("org")) or organization
    if organization is None:
        return None, assessment
    try:  # açılış həmin təşkilatındır (yazı view-u ilə eyni köməkçi)
        offering = _offering_or_error(request, organization, offering_id)
    except ExamScoreEntryError:
        return None, assessment
    if not _is_superadmin_user(request.user) and not service.offering_in_actor_scope(
        request.user, organization, offering
    ):
        return None, assessment
    return offering, assessment


def _superadmin_org(raw):
    from apps.organizations.models import Organization

    try:
        return Organization.objects.filter(pk=UUID(str(raw or ""))).first()
    except (TypeError, ValueError):
        return None


@login_required
@require_http_methods(["GET", "POST", "DELETE"])
def exam_score_draft(request):
    """GET — qaralamanı oxu; POST (JSON) — yaz; DELETE — sil. Cavab həmişə JSON."""
    organization = _get_active_organization(request)
    if not _can_manage(request.user, organization):
        return _bad("forbidden", status=403)
    if request.method == "POST":
        if len(request.body or b"") > MAX_BYTES:
            return _bad("too_large", status=413)
        try:
            body = json.loads(request.body or b"{}")
        except ValueError:  # UnicodeDecodeError ValueError-un alt sinfidir
            return _bad("invalid_json")
        if not isinstance(body, dict):
            return _bad("invalid_json")
        params = body
    else:
        params = request.GET
    offering, assessment = _resolve(request, organization, params)
    if offering is None:
        return _bad("not_found", status=404)
    key = cache_key(
        organization_id=offering.organization_id,
        user_id=request.user.pk,
        offering_id=offering.pk,
        assessment=assessment,
    )
    device = _device(request)
    slots = _slots(cache.get(key))
    if request.method == "DELETE":
        slots.pop(device, None)
        if device and slots:
            cache.set(key, {"devices": slots}, TTL_SECONDS)  # yalnız bu tabın yuvası silinir
        else:
            cache.delete(key)
        return _json({"ok": True})
    if request.method == "POST":
        payload = body.get("payload")
        if not isinstance(payload, dict):
            return _bad("invalid_payload")
        saved_at = timezone.now().isoformat()
        slots[device] = {
            "payload": payload,
            "saved_at": saved_at,
            "row_at": _row_times(slots.get(device), payload, saved_at),
        }
        newest = sorted(slots, key=lambda k: str(slots[k].get("saved_at") or ""))[-MAX_DEVICES:]
        cache.set(key, {"devices": {k: slots[k] for k in newest}}, TTL_SECONDS)
        return _json({"ok": True, "saved_at": saved_at})
    draft, saved_at = _merged(slots)
    if draft is None:
        return _json({"ok": True, "draft": None})
    return _json({"ok": True, "draft": draft, "saved_at": saved_at})


__all__ = ["cache_key", "clear_draft", "exam_score_draft"]
