"""Bir Excel faylı ilə BÜTÜN kafedraların dərs yükü (sahib 2026-12-20: «yükləri topluca yükləyə bilmək»).

Axın: ``load_upload`` (``chair=bulk``) faylı oxuyub kafedralara bölür → səhifə ``load_bulk_step`` sorğularını bir-bir
göndərir (hər sorğu = BİR kafedranın önizləməsi, tək kafedralı yükləmənin eyni :func:`run_load_upload` axını) →
``load_apply`` fazanı «yazılma»ya keçirir və eyni addımlar bu dəfə yazır. Niyə addım-addım: bir kafedra bir neçə on
saniyə çəkə bilir — bütün universitet bir sorğuda vaxt limitinə düşərdi; hər kafedra öz tranzaksiyasındadır, birinin
xətası qalanları geri qaytarmır və səhifə bağlansa qaldığı yerdən davam edir.

Oxunmuş sətirlər keşdə (sessiya hər sorğuda oxunur — minlərlə sətir orada saxlanmır), sessiyada yalnız kafedra
siyahısı + qısa hesabat qalır. Hər addımda kafedraya icazə YENİDƏN yoxlanır.
"""

from __future__ import annotations

import logging
import uuid

from django.core.cache import cache
from django.http import JsonResponse

from .center_registry import is_archive_year
from .services.load_bulk_parsing import parse_bulk_upload, split_by_chair
from .services.load_upload import run_load_upload
from .services.load_upload_parsing import LoadEntry, LoadFileError
from .services.scoping import WorkloadDenied
from .state_machine import IllegalTransition

logger = logging.getLogger(__name__)

#: «Kafedra» seçimindəki xüsusi dəyər.
BULK_VALUE = "bulk"
PENDING, READY, APPLIED, ERROR, EXCLUDED = "pending", "ready", "applied", "error", "excluded"
_CACHE_SECONDS = 12 * 60 * 60
_PROBLEM_LINES = 30
_ORPHANS = 100
_BAD_CHAIR = ("chair_unknown", "chair_missing", "chair_ambiguous")
_BAD_TEACHER = ("ambiguous", "review", "blocked", "name_unreadable")
_BAD_ROW = ("group_not_found", "subject_unresolved", "row_blocked", "no_task_row")


def _key(token: str, chair_id: str) -> str:
    return f"workload:load-bulk:{token}:{chair_id}"


def _helpers():
    from . import load_actions

    return load_actions


def _stored(request) -> dict:
    stored = request.session.get(_helpers().LOAD_SESSION_KEY) or {}
    return stored if stored.get("bulk") else {}


def _save(request, stored) -> None:
    request.session[_helpers().LOAD_SESSION_KEY] = stored
    request.session.modified = True


def forget(stored) -> None:
    """Ləğv / yeni fayl: keşdəki sətirlər silinir."""
    if stored and stored.get("bulk"):
        cache.delete_many([_key(stored["bulk"], item["id"]) for item in stored.get("chairs", [])])


def bulk_upload(request, organization, actor):
    load = _helpers()
    load.require_load_access(actor)
    year = load._year(request, organization)
    upload = request.FILES.get("file")
    if upload is None:
        return load._error("Fayl seçilməyib.", code="file_required", field="file")
    allowed = set(load.load_chairs(actor).values_list("pk", flat=True))
    try:
        entries, skipped = parse_bulk_upload(upload)
        buckets, orphans = split_by_chair(entries, skipped, load.organization_chairs(organization), allowed=allowed)
    except LoadFileError as exc:
        return load._error(exc.message, code=exc.code, field="file")
    if not buckets:
        if any(item["reason"] == "chair_denied" for item in orphans):
            raise WorkloadDenied("workload.load_chair_denied", "Fayldakı kafedralara icazəniz yoxdur.")
        message = "Faylda dərs saatı olan sətir tapılmadı."
        unknown = next((item for item in orphans if item["reason"] in _BAD_CHAIR), None)
        if unknown:
            message = (
                f"Heç bir sətrin kafedrası tanınmadı (məsələn: «{unknown['chair'] or unknown['sheet']}»). "
                "«Kafedra» sütununu şablondakı siyahıdan seçin."
            )
        return load._error(message, code="no_rows", field="file")
    forget(request.session.get(load.LOAD_SESSION_KEY))
    token = uuid.uuid4().hex
    items = []
    for bucket in buckets:
        chair_id = str(bucket["chair"].pk)
        payload = {"entries": [entry.to_dict() for entry in bucket["entries"]], "skipped": bucket["skipped"]}
        cache.set(_key(token, chair_id), payload, _CACHE_SECONDS)
        items.append({"id": chair_id, "name": bucket["chair"].name, "rows": len(bucket["entries"]), "state": PENDING})
    _save(
        request,
        {
            "bulk": token,
            "phase": "preview",
            "year": year,
            "file_name": (getattr(upload, "name", "") or "")[:120],
            "chairs": items,
            "orphans": orphans[:_ORPHANS],  # göstəriş həddi; həqiqi say ayrıca
            "orphans_total": len(orphans),
        },
    )
    return JsonResponse({"ok": True, "chairs": len(items), "entries": sum(item["rows"] for item in items)})


def _is_problem(line) -> bool:
    return line.get("teacher_status") in _BAD_TEACHER or str(line.get("row", "")).split(":")[0] in _BAD_ROW


def _run(request, organization, actor, stored, item, *, apply: bool) -> None:
    """Bir kafedra — nəticə ``item``-ə yazılır; biznes rəddi və gözlənilməz xəta yalnız BU kafedranı dayandırır."""
    payload = cache.get(_key(stored["bulk"], item["id"]))
    if not payload:
        item.update(state=ERROR, error="Faylın oxunmuş məlumatı köhnəlib — faylı yenidən yükləyin.")
        return
    try:
        chair = _helpers()._chair(actor, item["id"])
        report = run_load_upload(
            organization=organization,
            chair=chair,
            actor_user=request.user,
            entries=[LoadEntry.from_dict(entry) for entry in payload["entries"]],
            skipped=payload["skipped"],
            year=stored["year"],
            apply=apply,
        )
    except (WorkloadDenied, IllegalTransition) as exc:
        item.update(state=ERROR, error=exc.message)
        return
    except Exception:  # noqa: BLE001 — axın atomikdir: bu kafedra tam geri qayıdıb, növbə davam etməlidir
        logger.exception("load_bulk: chair %s failed (apply=%s)", item["id"], apply)
        item.update(state=ERROR, error="Gözlənilməz xəta — bu kafedranı ayrıca yükləyib yoxlayın.")
        return
    problems = [line for line in report["lines"] if _is_problem(line)]
    item.update(
        state=APPLIED if apply else READY,
        error="",
        counters=report["counters"],
        new_teachers=len(report["new_teachers"]),
        problems=len(problems),
        problem_lines=problems[:_PROBLEM_LINES],
        skipped=payload["skipped"][:_PROBLEM_LINES],
        skipped_total=len(payload["skipped"]),
    )


def bulk_step(request, organization, actor):
    """Növbədəki BİR kafedra. Cavab: ``done``, ``processed`` / ``total`` və növbəti kafedranın adı."""
    _helpers().require_load_access(actor)
    stored = _stored(request)
    if not stored:
        return _helpers()._error("Önizləmə tapılmadı — faylı yenidən yükləyin.", code="no_preview")
    if is_archive_year(organization, stored.get("year") or ""):
        raise WorkloadDenied("workload.archive_readonly", "Keçmiş tədris ili yalnız oxunuş üçün açıqdır.")
    pending = [item for item in stored["chairs"] if item["state"] == PENDING]
    if pending:
        _run(request, organization, actor, stored, pending[0], apply=stored["phase"] == "apply")
        _save(request, stored)
        pending = pending[1:]
    total = len(stored["chairs"])
    return JsonResponse(
        {
            "ok": True,
            "done": not pending,
            "processed": total - len(pending),
            "total": total,
            "next": pending[0]["name"] if pending else "",
        }
    )


def bulk_toggle(request, organization, actor):
    """Önizləmədə kafedranı yazılmadan çıxar / geri qaytar."""
    stored = _stored(request)
    item = next((row for row in stored.get("chairs", []) if row["id"] == request.POST.get("chair")), None)
    if item is None or stored.get("phase") != "preview" or item["state"] not in (READY, EXCLUDED):
        return _helpers()._error("Bu kafedranın seçimi indi dəyişdirilə bilməz.", code="bad_state")
    item["state"] = EXCLUDED if item["state"] == READY else READY
    _save(request, stored)
    return JsonResponse({"ok": True, "state": item["state"]})


def bulk_apply(request, organization, actor):
    """Yoxlanmış kafedralar yazılma növbəsinə keçir; yazmanı ``load_bulk_step`` edir."""
    stored = _stored(request)
    if stored.get("phase") != "preview" or any(item["state"] == PENDING for item in stored["chairs"]):
        return _helpers()._error("Önizləmə hələ bitməyib və ya fayl artıq yazılıb.", code="bad_state")
    if not any(item["state"] == READY for item in stored["chairs"]):
        return _helpers()._error("Yazılacaq kafedra yoxdur.", code="no_rows")
    for item in stored["chairs"]:
        if item["state"] == READY:
            item["state"] = PENDING
    stored["phase"] = "apply"
    _save(request, stored)
    return JsonResponse({"ok": True})


__all__ = ["BULK_VALUE", "bulk_apply", "bulk_step", "bulk_toggle", "bulk_upload", "forget"]
