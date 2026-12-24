"""Jurnal siyahısının «TƏLƏBƏ» seçicisi və süzgəci (sahib 2026-12-24).

Sahib: «jurnal yerində tələbəni axtarmaq olsun; adını yazanda onun olduğu bütün jurnallar görünsün — alt qrupda
da ola bilər». Jurnalın tələbə siyahısı ``Enrollment``-dir: öz qrupu, alt qrupdan əlavə, dil səviyyə qrupu — hamısı
eyni cədvəldədir, ona görə süzgəc yalnız qeydiyyata baxır (qrup adına yox).

Əhatə siyahının özününküdür (``journal_list_base``) və yalnız geniş görünüşdə işləyir. FİN yalnız TAM yazılanda
tapır (hissə-hissə axtarış FİN-i hərf-hərf ifşa edərdi) və cavabda heç vaxt qaytarılmır.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.db.models import Q
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from core.person_names import person_label
from core.search_text import tolerant_q

from .journal_list_lookup import _bounds
from .journal_list_query import int_or_none
from .journal_list_scope import journal_list_base
from .models import Enrollment

_FIN_LENGTH = 7
_FIN_USERNAME = "st.fin."
_PERSON_FIELDS = ("first_name", "last_name", "profile__patronymic")


def _enrollments():
    return Enrollment.objects.exclude(status=Enrollment.Status.DROPPED)


def _label(user) -> str:
    """«Soyad Ad Ata adı · istifadəçi adı»; istifadəçi adı FİN-dən qurulubsa göstərilmir."""
    label = person_label(user)
    return label if user.username.lower().startswith(_FIN_USERNAME) else f"{label} · {user.username}"


def _search_q(query):
    search = tolerant_q(query, _PERSON_FIELDS)
    if search is None:
        return None
    # FİN-dən qurulan istifadəçi adı da FİN kimi yalnız TAM yazılanda tapır.
    search |= tolerant_q(query, ("username",)) & ~Q(username__istartswith=_FIN_USERNAME)
    search |= Q(username__iexact=query)
    if len(query) == _FIN_LENGTH:
        search |= Q(profile__fin__iexact=query)
    return search


@never_cache
@login_required
@require_GET
def student_search(request):
    """Siyahının əhatəsindəki jurnalların tələbələri — «Soyad Ad Ata adı · istifadəçi adı»."""
    empty = JsonResponse({"results": [], "has_more": False})
    if getattr(request, "organization", None) is None:
        return empty
    base_qs, is_broad = journal_list_base(request.user, request)
    if not is_broad:
        return empty
    student_ids = _enrollments().filter(offering_id__in=base_qs.order_by().values("pk")).values("student_id")
    users = get_user_model().objects.filter(pk__in=student_ids.distinct()).select_related("profile")
    search = _search_q((request.GET.get("q") or "").strip())
    if search is not None:
        users = users.filter(search)
    offset, limit = _bounds(request)
    window = list(users.order_by("last_name", "first_name", "username", "pk")[offset : offset + limit + 1])
    results = [{"id": str(user.pk), "text": _label(user)} for user in window[:limit]]
    return JsonResponse({"results": results, "has_more": len(window) > limit})


def apply(qs, request, *, base_qs, is_broad):
    """``?student=<id>`` → tələbənin olduğu jurnallar; ``(qs, şablon konteksti)``. Pozuq / kənar id → boş siyahı."""
    raw = (request.GET.get("student") or "").strip() if is_broad and request is not None else ""
    context = {"journal_selected_student": raw, "journal_selected_student_label": ""}
    if not raw:
        return qs, context
    student_id = int_or_none(raw)
    if student_id is None:
        return qs.none(), context
    offerings = _enrollments().filter(student_id=student_id).values("offering_id")
    # Ad yalnız istifadəçinin öz əhatəsindəki tələbə üçün göstərilir.
    if base_qs.filter(pk__in=offerings).exists():
        user = get_user_model().objects.filter(pk=student_id).select_related("profile").first()
        context["journal_selected_student_label"] = _label(user) if user else ""
    return qs.filter(pk__in=offerings), context


__all__ = ["apply", "student_search"]
