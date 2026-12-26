"""«Yazılmamış qeydlər» səhifəsi — siyahı (RİM: hamısı, müəllim: özününkü) + bərpa / bağlama (yalnız RİM)."""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.db.models import Q
from django.http import Http404, JsonResponse
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from core.audit import log_action
from core.constants import AuditAction
from core.tenancy import get_request_organization, request_has_active_organization_context

from . import journal_autosave
from . import journal_unwritten as service

_CTX = "registrar.journal_unwritten"
PAGE_SIZE = 50
MAX_SELECTED = 200


def _organization(request):
    organization = get_request_organization(request)
    if organization is None or not request_has_active_organization_context(request):
        raise Http404
    return organization


def _gate(request, organization) -> bool:
    """RİM → True, müəllim → False, qalanlar (tələbə…) → 404."""
    if service.can_manage(request.user, organization):
        return True
    from .models import CourseOffering

    if service.visible_rows(request.user, organization).exists():
        return False
    if CourseOffering.objects.filter(organization=organization, instructor=request.user).exists():
        return False
    raise Http404


def _current_values(rows) -> dict:
    from .models import ComponentScore, LessonMark

    marks = LessonMark.objects.filter(
        lesson_id__in=[row.target_id for row in rows if row.kind == "mark"],
        enrollment_id__in=[row.enrollment_id for row in rows],
    )
    scores = ComponentScore.objects.filter(
        component_id__in=[row.target_id for row in rows if row.kind == "midterm"],
        enrollment_id__in=[row.enrollment_id for row in rows],
    )
    from .journal_cell_locks import mark_value

    values = {("mark", m.lesson_id, m.enrollment_id): mark_value(m) for m in marks}
    values.update(
        {
            ("midterm", s.component_id, s.enrollment_id): "" if s.score is None else f"{s.score.normalize():f}"
            for s in scores
        }
    )
    return values


@login_required
@never_cache
@require_GET
def index(request):
    organization = _organization(request)
    manages = _gate(request, organization)
    state = "bagli" if request.GET.get("veziyyet") == "bagli" else "aciq"
    query = (request.GET.get("q") or "").strip()[:80]
    rows = service.visible_rows(request.user, organization).filter(resolved_at__isnull=state == "aciq")
    for word in query.split():
        rows = rows.filter(
            Q(author__first_name__icontains=word)
            | Q(author__last_name__icontains=word)
            | Q(offering__group__name__icontains=word)
            | Q(offering__subject__name__icontains=word)
            | Q(enrollment__student__first_name__icontains=word)
            | Q(enrollment__student__last_name__icontains=word)
        )
    rows = rows.select_related(
        "author", "resolved_by", "offering__group", "offering__subject", "enrollment__student"
    ).order_by("-last_at", "pk")
    page = Paginator(rows, PAGE_SIZE).get_page(request.GET.get("page"))
    current = _current_values(page.object_list)
    for row in page.object_list:
        now = current.get((row.kind, row.target_id, row.enrollment_id), "")
        row.sent_text = service.value_text(row.kind, row.value)
        row.now_text = service.value_text(row.kind, now)
        row.reason_label = service.reason_label(row)
        row.restorable = manages and row.kind == "mark" and row.resolved_at is None
    return render(
        request,
        "registrar/journal_unwritten.html",
        {"page_obj": page, "state": state, "query": query, "manages": manages, "total": page.paginator.count},
    )


@login_required
@require_POST
def withdraw(request):
    """Müəllim səbəb pəncərəsində «İmtina et» seçib və ya xananı geri qaytarıb — öz açıq sətri bağlanır.

    Əks halda ləğv etdiyi qeyd RİM-in bərpa siyahısında qalıb jurnala yazıla bilərdi. Başqasının sətrinə toxunmur."""
    if (denied := journal_autosave.wrong_user(request)) is not None:
        return denied
    organization = _organization(request)
    offering, kind = request.POST.get("offering") or "", request.POST.get("kind") or ""
    age = request.POST.get("age") or ""
    count = service.withdraw(
        request.user,
        organization,
        offering,
        kind,
        request.POST.getlist("cell")[: service.MAX_CELLS],
        age=int(age) if age.isascii() and age.isdigit() and len(age) < 7 else 0,
    )
    return JsonResponse({"ok": True, "closed": count})


@login_required
@require_POST
def action(request):
    organization = _organization(request)
    if not service.can_manage(request.user, organization):
        raise Http404
    ids = [pk for pk in request.POST.getlist("row") if pk.isdigit()][:MAX_SELECTED]
    rows = list(
        service.visible_rows(request.user, organization)
        .filter(pk__in=ids, resolved_at__isnull=True)
        .select_related("author", "offering__organization", "offering__group", "offering__subject", "offering__period")
    )
    back = redirect(reverse("registrar:journal_unwritten"))
    if not rows:
        messages.warning(request, pgettext(_CTX, "Sətir seçilməyib."))
        return back
    if request.POST.get("action") == "restore":
        result = service.restore(rows, by_user=request.user, request=request)
        if result["restored"]:
            messages.success(request, pgettext(_CTX, "%(n)s qeyd jurnala yazıldı.") % {"n": result["restored"]})
        if result["occupied"]:
            messages.warning(
                request,
                pgettext(_CTX, "%(n)s xanada artıq başqa qeyd var — üzərinə yazılmadı.") % {"n": result["occupied"]},
            )
        if result["refused"]:
            messages.warning(
                request, pgettext(_CTX, "%(n)s qeyd jurnal qaydası ilə yazılmadı.") % {"n": result["refused"]}
            )
        if result["deleted"]:
            messages.warning(
                request,
                pgettext(
                    _CTX,
                    "%(n)s qeydin dərsi silinib — jurnala yazılmadı. Lazımdırsa, dərs yenidən açılıb qeyd orada "
                    "yazılmalıdır.",
                )
                % {"n": result["deleted"]},
            )
        if not any(result.values()):
            messages.warning(request, pgettext(_CTX, "Midterm balını İmtahan Mərkəzi yazır."))
        return back
    if request.POST.get("action") == "dismiss":
        count = service.close_rows([row.pk for row in rows], by_user=request.user, resolution="dismissed")
        log_action(
            action=AuditAction.UPDATE,
            user=request.user,
            organization=organization,
            resource_type="registrar.journal.unwritten",
            changes={"dismissed": [f"{r.offering_id}:{r.target_id}:{r.enrollment_id}={r.value}" for r in rows]},
            request=request,
        )
        messages.success(request, pgettext(_CTX, "%(n)s sətir bağlandı.") % {"n": count})
        return back
    raise Http404
