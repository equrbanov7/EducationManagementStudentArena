"""«Dərs yükü faylı» — Dərs yükü mərkəzinin ``load`` görünüşünün əməlləri (sahib 2026-10-23).

Üç addım (``actions.workload_action`` endpoint-i, ``action`` sahəsi ilə):

* ``load_upload`` — kafedra + fayl (Excel şablonu / Forma 1) → oxu → ÖNİZLƏMƏ (bütün axın savepoint-də işləyir və
  geri qaytarılır; saylar real tətbiqlə eynidir). Oxunmuş yazılar + hesabat sessiyada saxlanılır.
* ``load_apply`` — sessiyadakı yazılarla EYNİ axın, bu dəfə yazılır (fayl ikinci dəfə göndərilmir).
* ``load_cancel`` — önizləməni sil.

Bir faylda BİR NEÇƏ kafedra (sahib 2026-12-20: «yükləri topluca yükləyə bilmək») — ``load_bulk_actions``: kafedra
seçimi yerinə ``chair=bulk`` göndərilir, kafedralar növbə ilə (hərəsi ayrıca sorğuda) yoxlanır və yazılır.

Qapı: ``workload.load_import`` + aktorun bu açarla əhatəsi seçilmiş kafedranı tutmalıdır (fail-closed). Şablon
endirmə (``load_template``) eyni qapıdan keçir.
"""

from __future__ import annotations

from django.contrib.auth.decorators import login_required
from django.http import HttpResponse, JsonResponse
from django.views.decorators.http import require_GET

from .center_registry import current_academic_year, is_archive_year
from .constants import PERM_LOAD_IMPORT
from .services.load_bulk_parsing import resolve_chair
from .services.load_upload import run_load_upload
from .services.load_upload_parsing import LoadEntry, LoadFileError, build_template, parse_upload, safe_filename
from .services.scoping import WorkloadDenied, manageable_chairs, resolve_actor

#: Sessiyadakı önizləmənin açarı.
LOAD_SESSION_KEY = "workload_load_preview"
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def load_chairs(actor):
    """Aktorun fayl yükləyə bildiyi KAFEDRALAR (``workload.load_import`` əhatəsi; inzibati şöbələr yox)."""
    from core.constants import OrgUnitType

    return manageable_chairs(actor, permission=PERM_LOAD_IMPORT).filter(unit_type=OrgUnitType.CHAIR)


def require_load_access(actor) -> None:
    """İcazə HƏR addımda birinci yoxlanır — fayl və ya önizləmə olmasa da cavab 403-dür (QA 2026-12-20)."""
    if not load_chairs(actor).exists():
        raise WorkloadDenied("workload.load_chair_denied", "Dərs yükü faylı yükləmək üçün icazəniz yoxdur.")


def organization_chairs(organization) -> list:
    """Təşkilatın bütün aktiv kafedraları — fayldakı ad əvvəl bunların içində tanınır, icazə sonra yoxlanır."""
    from django.apps import apps as django_apps

    from core.constants import OrgUnitType

    return list(
        django_apps.get_model("organizations", "OrgUnit")
        .objects.filter(organization=organization, is_active=True, unit_type=OrgUnitType.CHAIR)
        .order_by("name", "pk")
    )


def _foreign_chair(entries, chair, organization) -> str:
    """Seçilmiş kafedradan başqasına yazılmış ilk sətrin kafedra mətni (yoxdursa boş)."""
    texts = {entry.chair_text: None for entry in entries if entry.chair_text}
    if not texts:
        return ""
    pairs = [(item.name, item.pk) for item in organization_chairs(organization)]
    return next((text for text in texts if resolve_chair(text, pairs)[0] != chair.pk), "")


def _chair(actor, chair_id):
    import uuid

    try:
        value = uuid.UUID(str(chair_id or "").strip())
    except (TypeError, ValueError):
        value = None
    chair = load_chairs(actor).filter(pk=value).first() if value else None
    if chair is None:
        raise WorkloadDenied("workload.load_chair_denied", "Kafedra seçilməyib və ya bu kafedraya icazəniz yoxdur.")
    return chair


def _year(request, organization) -> str:
    from .services import normalize_academic_year

    year = normalize_academic_year(request.POST.get("academic_year") or "") or current_academic_year(organization)
    if not year or is_archive_year(organization, year):
        raise WorkloadDenied("workload.archive_readonly", "Keçmiş tədris ili yalnız oxunuş üçün açıqdır.")
    return year


def _error(message, *, code, field=""):
    payload = {"ok": False, "error": code, "message": message}
    if field:
        payload["field"] = field
    return JsonResponse(payload, status=400)


def load_upload(request, organization, actor):
    from .load_bulk_actions import BULK_VALUE, bulk_upload

    if request.POST.get("chair") == BULK_VALUE:
        return bulk_upload(request, organization, actor)
    chair = _chair(actor, request.POST.get("chair"))
    year = _year(request, organization)
    upload = request.FILES.get("file")
    if upload is None:
        return _error("Fayl seçilməyib.", code="file_required", field="file")
    try:
        entries, skipped, file_format = parse_upload(upload)
    except LoadFileError as exc:
        return _error(exc.message, code=exc.code, field="file")
    if not entries:
        return _error("Faylda dərs saatı olan sətir tapılmadı.", code="no_rows", field="file")
    # Toplu fayl təsadüfən tək kafedraya yüklənərsə, başqa kafedraların sətirləri bu kafedraya YAZILMIR.
    foreign = _foreign_chair(entries, chair, organization)
    if foreign:
        return _error(
            "Faylda başqa kafedranın sətirləri də var (məsələn: «%s»). Bir neçə kafedra üçün siyahıdan "
            "«Bir neçə kafedra — faylda yazılıb» seçin." % foreign[:80],
            code="several_chairs",
            field="file",
        )
    report = run_load_upload(
        organization=organization,
        chair=chair,
        actor_user=request.user,
        entries=entries,
        skipped=skipped,
        year=year,
        apply=False,
    )
    request.session[LOAD_SESSION_KEY] = {
        "chair_id": str(chair.pk),
        "chair_name": chair.name,
        "year": year,
        "file_name": (getattr(upload, "name", "") or "")[:120],
        "format": file_format,
        "entries": [entry.to_dict() for entry in entries],
        "skipped": skipped,
        "report": report,
    }
    request.session.modified = True
    return JsonResponse({"ok": True, "entries": len(entries), "counters": report["counters"]})


def load_apply(request, organization, actor):
    require_load_access(actor)
    stored = request.session.get(LOAD_SESSION_KEY) or {}
    if stored.get("bulk"):
        from .load_bulk_actions import bulk_apply

        return bulk_apply(request, organization, actor)
    if not stored.get("entries"):
        return _error("Önizləmə tapılmadı — faylı yenidən yükləyin.", code="no_preview")
    chair = _chair(actor, stored.get("chair_id"))
    if is_archive_year(organization, stored.get("year") or ""):
        raise WorkloadDenied("workload.archive_readonly", "Keçmiş tədris ili yalnız oxunuş üçün açıqdır.")
    report = run_load_upload(
        organization=organization,
        chair=chair,
        actor_user=request.user,
        entries=[LoadEntry.from_dict(item) for item in stored["entries"]],
        skipped=stored.get("skipped") or [],
        year=stored["year"],
        apply=True,
    )
    request.session[LOAD_SESSION_KEY] = {**stored, "entries": [], "report": report}
    request.session.modified = True
    return JsonResponse({"ok": True, "applied": True, "counters": report["counters"]})


def load_cancel(request, organization, actor):
    from .load_bulk_actions import forget

    forget(request.session.pop(LOAD_SESSION_KEY, None))
    request.session.modified = True
    return JsonResponse({"ok": True})


def _bulk_step(request, organization, actor):
    from .load_bulk_actions import bulk_step

    return bulk_step(request, organization, actor)


def _bulk_toggle(request, organization, actor):
    from .load_bulk_actions import bulk_toggle

    return bulk_toggle(request, organization, actor)


LOAD_HANDLERS = {
    "load_upload": load_upload,
    "load_apply": load_apply,
    "load_cancel": load_cancel,
    "load_bulk_step": _bulk_step,
    "load_bulk_toggle": _bulk_toggle,
}


@login_required
@require_GET
def load_template(request):
    """Boş Excel şablonu (seçilmiş kafedranın adı «Təlimat» vərəqində)."""
    organization = getattr(request, "organization", None)
    if organization is None:
        return HttpResponse(status=403)
    actor = resolve_actor(request.user, organization, request=request)
    if not actor.has(PERM_LOAD_IMPORT):
        return HttpResponse(status=403)
    if request.GET.get("bulk"):
        names = sorted(load_chairs(actor).values_list("name", flat=True))
        if not names:
            return HttpResponse(status=403)
        return _xlsx_response(build_template(chair_names=names), "ders-yuku-butun-kafedralar.xlsx")
    chair_name = ""
    chair_id = request.GET.get("chair")
    if chair_id:
        try:
            chair_name = _chair(actor, chair_id).name
        except WorkloadDenied:
            return HttpResponse(status=403)
    return _xlsx_response(build_template(chair_name), safe_filename(chair_name))


def _xlsx_response(content: bytes, filename: str) -> HttpResponse:
    response = HttpResponse(content, content_type=_XLSX)
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    response["Cache-Control"] = "no-store"
    return response


__all__ = [
    "LOAD_HANDLERS",
    "LOAD_SESSION_KEY",
    "load_chairs",
    "load_template",
    "organization_chairs",
    "require_load_access",
]
