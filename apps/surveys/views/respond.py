"""Sorğu qurucusu (2026-09-30) — ümumi sorğunun respondent səhifələri (``/sorgu/s/<id>/…``).

Kabinet qabığından KƏNAR, mobil-birinci forma: bölmələr, irəliləyiş zolağı, avtomatik saxlama
(şəxsli sorğu — server qaralaması; anonim sorğu — yalnız brauzerin ``sessionStorage``-ı),
server yoxlaması, «təşəkkür» səhifəsi. View-as altında BAĞLIDIR (aktor istifadəçinin adından
nə doldura, nə də keçə bilər). Keç / möhlət POST-ları qapı vəziyyətini təzələyir.
"""

from __future__ import annotations

import json
import uuid

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import Http404, JsonResponse
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.http import require_http_methods, require_POST

from ..constants import SHORT_TEXT_MAX_LENGTH, TEXT_MAX_LENGTH, QuestionKind, SurveyKind
from ..defaults import TEXT_PRIVACY_HINT
from ..models import Survey
from ..services import survey_gate
from ..services.access import can_manage_campaigns
from ..services.answers import (
    choice_keys,
    field_name,
    matrix_allows_na,
    matrix_rows,
    matrix_values,
    row_field_name,
    validate_answers,
)
from ..services.survey_i18n import nps_anchors, page_text, question_text, respond_language, scale_labels
from ..services.survey_respond import (
    AlreadyAnswered,
    RespondError,
    can_take,
    defer,
    load_draft,
    save_draft,
    skip_once,
    submit,
    survey_for,
)

_CTX = "surveys.respond"


def _unavailable(request, reason, status=403):
    return render(request, "surveys/unavailable.html", {"reason": reason}, status=status)


def _load(request, survey_id):
    """``(survey, None)`` və ya ``(None, cavab)``."""
    if getattr(request, "is_view_as", False):
        return None, _unavailable(request, "view_as")
    organization = getattr(request, "organization", None)
    if organization is None:
        return None, _unavailable(request, "no_org", status=404)
    try:
        survey_id = uuid.UUID(str(survey_id))
    except (TypeError, ValueError, AttributeError) as exc:
        raise Http404 from exc
    survey = survey_for(organization, survey_id)
    if survey is None:
        raise Http404
    return survey, None


def _row(question, value, error, lang=""):
    options = question.options if isinstance(question.options, dict) else {}
    # Sahib 2026-12-07: respondentin dili sorğunun dillərindəndirsə tərcümə (boş sahə — az); açarlar eynidir.
    shown = question_text(question, lang)
    row = {
        "question": question,
        "name": field_name(question),
        "text": shown["text"],
        "help": shown["help"],
        "kind": question.kind,
        "value": value,
        "values": value if isinstance(value, list) else ([value] if value else []),
        "error": error,
    }
    if question.kind == QuestionKind.LIKERT5:
        row["choices"] = [
            (str(score), label) for score, label in zip(range(1, 6), scale_labels(question, lang), strict=True)
        ]
    elif question.kind == QuestionKind.NPS:
        row["choices"] = [str(score) for score in range(0, 11)]
        # 2026-12-02 (sahib): standart uclar neytraldır — «Ən aşağı / Ən yüksək». Xüsusi uclar olduğu kimi
        # qalır; 2026-12-07: çoxdilli sorğuda uc etiketin tərcüməsi önə keçir (``survey_i18n.nps_anchors``).
        row["anchor_low"], row["anchor_high"] = nps_anchors(question, lang)
    elif question.kind in (QuestionKind.SINGLE, QuestionKind.MULTI):
        row["choices"] = [
            (item["key"], shown["choices"].get(item["key"]) or item.get("label", ""))
            for item in options.get("choices") or []
        ]
        row["min"], row["max"] = options.get("min"), options.get("max")
    elif question.kind == QuestionKind.YESNO:
        row["choices"] = [("1", pgettext(_CTX, "Bəli")), ("0", pgettext(_CTX, "Xeyr"))]
    elif question.kind == QuestionKind.MATRIX:
        # Sahib 2026-12-03: meyarlar cədvəli — hər sətir öz radio qrupudur (1–5 + «İstifadə etmirəm»).
        picked = value if isinstance(value, dict) else {}
        row["scale"] = [str(score) for score in matrix_values(question) if score != "na"]
        row["na"] = matrix_allows_na(question)
        row["matrix"] = [
            {
                "key": item["key"],
                "label": shown["rows"].get(item["key"]) or item.get("label", ""),
                "name": row_field_name(question, item["key"]),
                "value": picked.get(item["key"], ""),
            }
            for item in matrix_rows(question)
        ]
    row["maxlength"] = SHORT_TEXT_MAX_LENGTH if question.kind == QuestionKind.SHORT_TEXT else TEXT_MAX_LENGTH
    return row


def _sections(survey, questions, values=None, errors=None):
    values, errors = values or {}, errors or {}
    lang = respond_language(survey.languages)
    pages = {page.pk: page for page in survey.template.pages.all()}
    sections, index = [], {}
    for question in questions:
        key = question.page_id
        if key not in index:
            page = pages.get(key)
            index[key] = len(sections)
            sections.append(
                {
                    "title": page_text(page, "title", lang),
                    "description": page_text(page, "description", lang),
                    "rows": [],
                }
            )
        empty = [] if question.kind == QuestionKind.MULTI else ({} if question.kind == QuestionKind.MATRIX else "")
        value = values.get(question.code, empty)
        sections[index[key]]["rows"].append(_row(question, value, errors.get(question.code, ""), lang))
    return sections


def _draft_to_values(questions, draft) -> dict:
    values = {}
    for question in questions:
        if question.kind == QuestionKind.MATRIX:
            allowed = matrix_values(question)
            values[question.code] = {
                item["key"]: draft.get(row_field_name(question, item["key"]))
                for item in matrix_rows(question)
                if draft.get(row_field_name(question, item["key"])) in allowed
            }
            continue
        raw = draft.get(field_name(question))
        if question.kind == QuestionKind.MULTI:
            keys = choice_keys(question)
            values[question.code] = [item for item in (raw if isinstance(raw, list) else []) if item in keys]
        elif isinstance(raw, str):
            values[question.code] = raw
    return values


def _questions(survey):
    return list(survey.template.questions.select_related("page").order_by("page__order", "order", "code"))


def _storage_key(request, survey) -> str:
    """Cavabların cihazdakı nüsxəsinin açarı (localStorage, sahib 2026-12-09) — yalnız brauzerdə qalır,
    serverə qayıtmır; anonim sorğuda da kimliyi açmır. «Təşəkkür» səhifəsi eyni açarla nüsxəni silir."""
    return f"ems-survey-{survey.pk}-{request.user.pk}"


def _form_context(request, survey, questions, values=None, errors=None):
    required = sum(1 for question in questions if question.required)
    return {
        "survey": survey,
        "sections": _sections(survey, questions, values, errors),
        "errors": errors or {},
        "total": len(questions),
        "required_total": required,
        "privacy_hint": pgettext("surveys.question", TEXT_PRIVACY_HINT),
        "draft_url": reverse("surveys:draft", args=[survey.pk]) if not survey.anonymous else "",
        "storage_key": _storage_key(request, survey),
        "inbox_url": reverse("accounts:profile") + "?section=surveys-inbox",
    }


@login_required
@require_http_methods(["GET", "POST"])
def take(request, survey_id):
    survey, denied = _load(request, survey_id)
    if denied:
        return denied
    ok, reason = can_take(survey, request.user, getattr(request, "org_memberships", None))
    if not ok:
        if reason == "done":
            return redirect("surveys:survey_thanks", survey_id=survey.pk)
        status = 403 if reason == "not_audience" else 200
        return render(request, "surveys/respond/closed.html", {"survey": survey, "reason": reason}, status=status)
    questions = _questions(survey)
    if request.method == "POST":
        cleaned, errors, values = validate_answers(questions, request.POST)
        if errors:
            return render(
                request,
                "surveys/respond/form.html",
                _form_context(request, survey, questions, values, errors),
                status=400,
            )
        try:
            submit(survey, request.user, cleaned)
        except AlreadyAnswered:
            return redirect("surveys:survey_thanks", survey_id=survey.pk)
        except RespondError as exc:
            messages.warning(request, exc.messages[0])
            return redirect("surveys:home")
        survey_gate.invalidate_state(request)
        return redirect("surveys:survey_thanks", survey_id=survey.pk)
    values = _draft_to_values(questions, load_draft(survey, request.user))
    return render(request, "surveys/respond/form.html", _form_context(request, survey, questions, values))


@login_required
@require_http_methods(["GET"])
def preview(request, survey_id):
    """Sahib 2026-12-04: idarəçinin önbaxışı — formanı tələbənin görəcəyi kimi göstərir (qaralama da daxil).

    Yalnız ``survey.manage`` (təşkilat miqyası); auditoriya / tarix / iştirak yoxlanmır, cavab GÖNDƏRİLMİR
    (yalnız GET, forma ``data-svr-preview`` ilə kilidlidir), qaralama / sessionStorage yazılmır."""
    if getattr(request, "is_view_as", False):
        return _unavailable(request, "view_as")
    organization = getattr(request, "organization", None)
    if organization is None or not can_manage_campaigns(request.user, organization, request=request):
        raise Http404
    try:
        pk = uuid.UUID(str(survey_id))
    except (TypeError, ValueError, AttributeError) as exc:
        raise Http404 from exc
    survey = (
        Survey.objects.filter(organization=organization, pk=pk)
        .exclude(kind=SurveyKind.TEACHER_EVALUATION)
        .select_related("template")
        .first()
    )
    from ..services.survey_access import can_see_in_builder

    # Sahib 2026-12-05: başqasının sorğusunu (seçilməmisinizsə) önbaxışda da görmürsünüz.
    if survey is None or not can_see_in_builder(survey, request.user, request=request):
        raise Http404
    questions = _questions(survey)
    context = _form_context(request, survey, questions)
    context.update(preview=True, draft_url="", storage_key="", back_url=_builder_url(survey))
    return render(request, "surveys/respond/form.html", context)


def _builder_url(survey) -> str:
    return reverse("accounts:profile") + f"?section=surveys-builder&survey={survey.pk}"


@login_required
@require_POST
def draft(request, survey_id):
    """Avtomatik saxlama (yalnız şəxsli sorğu) — JSON ``{"data": {name: value}}``."""
    survey, denied = _load(request, survey_id)
    if denied:
        return JsonResponse({"ok": False}, status=403)
    ok, _reason = can_take(survey, request.user, getattr(request, "org_memberships", None))
    if not ok or survey.anonymous:
        return JsonResponse({"ok": False}, status=409)
    if len(request.body) > 64 * 1024:
        return JsonResponse({"ok": False}, status=413)
    try:
        payload = json.loads(request.body.decode("utf-8") or "{}")
    except ValueError:  # UnicodeDecodeError da ValueError-dur
        return JsonResponse({"ok": False}, status=400)
    save_draft(survey, request.user, payload.get("data") if isinstance(payload, dict) else {})
    return JsonResponse({"ok": True, "saved_at": timezone.localtime().strftime("%H:%M")})


@login_required
@require_POST
def skip(request, survey_id):
    survey, denied = _load(request, survey_id)
    if denied:
        return denied
    ok, _reason = can_take(survey, request.user, getattr(request, "org_memberships", None))
    if not ok:
        return redirect("surveys:home")
    try:
        skip_once(request, survey)
    except RespondError as exc:
        messages.warning(request, exc.messages[0])
        return redirect("surveys:home")
    survey_gate.invalidate_state(request)
    messages.info(
        request,
        pgettext(_CTX, "Bu dəfə keçdiniz. Növbəti girişdə sorğunu doldurmadan kabinetə daxil ola bilməyəcəksiniz."),
    )
    return redirect("accounts:profile")


@login_required
@require_POST
def defer_survey(request, survey_id):
    survey, denied = _load(request, survey_id)
    if denied:
        return denied
    try:
        defer(request, survey)
    except RespondError as exc:
        messages.warning(request, exc.messages[0])
        return redirect("surveys:home")
    messages.info(request, pgettext(_CTX, "Sorğunu 24 saat ərzində doldurmağı unutmayın."))
    return redirect("accounts:profile")


@login_required
def thanks(request, survey_id):
    survey, denied = _load(request, survey_id)
    if denied:
        return denied
    return render(
        request,
        "surveys/respond/thanks.html",
        {
            "survey": survey,
            "inbox_url": reverse("accounts:profile") + "?section=surveys-inbox",
            "home_url": reverse("surveys:home"),
            "storage_key": _storage_key(request, survey),
        },
    )
