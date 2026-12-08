"""«Siz dediniz — biz etdik» (sahib 2026-12-08) — qurucunun «Görülən tədbirlər» tab-ının POST ucu.

``/sorgu/qurucu/<id>/tedbirler/`` — ``op`` = ``add`` / ``update`` / ``delete`` / ``move`` / ``notify``.
İcazə qurucu ilə EYNİDİR və hər çağırışda FAIL-CLOSED yoxlanılır: ``survey.manage`` (org-wide) +
``can_manage_survey`` (ümumi sorğuda yalnız yaradan / RİM / superadmin; başqasına sorğu 404).
Müəllim qiymətləndirmə dəstinə tədbir bağlanmır (404). JS-siz forma POST-u → yönləndirmə + mesaj.
"""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ValidationError
from django.http import Http404
from django.shortcuts import redirect
from django.utils.translation import pgettext
from django.views.decorators.http import require_POST

from ..services import survey_actions as actions
from .builder import _forbidden, _guard, _next, _survey, editor_url

_CTX = "surveys.actions"


def _run(request, survey, op) -> str:
    post, kwargs = request.POST, {"by_user": request.user, "request": request}
    if op == "add":
        actions.add_item(survey, post, **kwargs)
        return pgettext(_CTX, "Tədbir əlavə olundu.")
    if op == "update":
        actions.update_item(survey, actions.item_for(survey, post.get("item")), post, **kwargs)
        return pgettext(_CTX, "Tədbir yadda saxlanıldı.")
    if op == "delete":
        actions.delete_item(survey, actions.item_for(survey, post.get("item")), **kwargs)
        return pgettext(_CTX, "Tədbir silindi.")
    if op == "move":
        actions.move_item(survey, actions.item_for(survey, post.get("item")), post.get("direction"), **kwargs)
        return pgettext(_CTX, "Sıra dəyişdi.")
    if op == "notify":
        count = actions.notify_published(survey, **kwargs)
        return pgettext(_CTX, "Bildiriş göndərildi, alıcı sayı: %(n)s.") % {"n": count}
    raise ValidationError(pgettext(_CTX, "Naməlum əməliyyat."))


@login_required
@require_POST
def manage_actions(request, survey_id):
    organization = _guard(request)
    if organization is None:
        return _forbidden()
    survey = _survey(organization, survey_id, request)
    if not actions.supports_actions(survey):
        raise Http404
    op = (request.POST.get("op") or "").strip()
    try:
        messages.success(request, _run(request, survey, op))
    except ValidationError as exc:
        messages.error(request, " ".join(exc.messages))
    return redirect(_next(request, editor_url(survey, "actions")))
