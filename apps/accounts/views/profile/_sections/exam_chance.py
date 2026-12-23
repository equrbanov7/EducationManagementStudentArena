"""Profil "exam-chance" bölməsi — İmtahan Mərkəzi «Yenidən imtahan cəhdi».

``section`` dict-ini YERİNDƏ mutasiya edir. 2026-12-23 (sahib): bölmə «İmtahan balının daxil edilməsi» quruluşundadır —
tədris ili və semestr avtomatik gəlir, qrup → fənn → imtahan növü seçilir, altda qrupun tələbələri nəticələri ilə
görünür; bir neçəsi işarələnib «Şansı ver» pəncərəsindən birlikdə şans verilir (25% yalnız final).

Seçicilər bal ekranının öz köməkçiləridir (dövr heuristikası, məzun qruplar, midterm / final defoltu): onlar ``ese_*``
parametrlərini oxuyur, burada isə ünvan ``chance_*``-dir — :class:`_EntryParams` tərcümə edir.

Ünvan parametrləri: ``chance_year``, ``chance_period``, ``chance_group``, ``chance_offering``, ``chance_assessment``,
``chance_status``, ``chance_student_q``. Ön-doldurma (nəticələr səhifəsi, «Son verilən» sətri): ``chance_exam`` +
``chance_student`` (və ya ``chance_student_q`` = qrup adı) — qrup, fənn və növ imtahanın özündən tapılır
(``exam_chance_prefill``); istifadəçi süzgəci dəyişən kimi (``chance_group`` ünvandadır) onun seçimi üstündür.
"""

from types import SimpleNamespace

from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext

from apps.accounts.views._helpers.formatting import _append_query_params

from .exam_chance_people import identity_map, search_students, selected_student_ids, student_links
from .exam_chance_prefill import resolve_prefill
from .exam_chance_recent import decorate_recent, grant_value, recent_rows
from .exam_chance_roster import STATUS_ALL, fill_roster, filter_rows, status_options

SECTION = "exam-chance"
_CTX = "accounts.exam_chance"
_ENTRY_NAMES = ("year", "period", "group", "offering", "assessment")


def _params(request) -> dict:
    found = {key[len("chance_") :]: value.strip() for key, value in request.GET.items() if key[:7] == "chance_"}
    # Tələbə id-ləri imtahan sehrbazından bütün qrup kimi gələ bilər (≤ ``MAX_SELECTED``); qalan dəyərlər qısadır.
    return {key: value if key == "student" else value[:100] for key, value in found.items()}


def _entry_params(request, params):
    """Bal ekranının köməkçiləri üçün sorğu görünüşü (``chance_group`` → ``ese_group`` …)."""
    return SimpleNamespace(GET={f"ese_{name}": params.get(name, "") for name in _ENTRY_NAMES}, user=request.user)


def _period_fields(section, view, organization, all_periods, today):
    """Tədris ili + semestr — defolt cari semestrdir."""
    from apps.registrar.public import exam_score_sheets

    from .exam_score_entry import _resolve_period, _select_field
    from .exam_score_entry_groups import jump_period, keep_group

    years, year, periods, period = _resolve_period(view, all_periods, today, jump=jump_period(view, all_periods))
    period = keep_group(view, exam_score_sheets, organization, periods, period)
    section["filter_fields"] = [
        _select_field(
            "chance_year", pgettext(_CTX, "Tədris ili"), [{"value": y, "label": y} for y in years], year or ""
        ),
        _select_field(
            "chance_period",
            pgettext(_CTX, "Semestr"),
            [{"value": str(p.id), "label": f"{p.season_label} — {p.name}"} for p in periods],
            str(period.id) if period is not None else "",
        ),
    ]
    return period


def _journal_fields(section, view, organization, all_periods, period):
    """Qrup → fənn (müəllim adı ilə) → seçilmiş jurnal."""
    from apps.registrar.public import exam_score_sheets as sheets

    from .exam_score_entry import _offering_option_label, _resolve_group, _resolve_offering, _select_field, _Selection
    from .exam_score_entry_groups import append_elsewhere

    listed = sheets.groups_for_period(organization=organization, period=period)
    groups, options = append_elsewhere(
        listed, _Selection(allowed_group_ids=None, teacher_id=""), sheets, organization, period, all_periods, listed
    )
    group_id = _resolve_group(view, groups)
    offerings = list(sheets.offerings_for_group(organization=organization, period=period, group_id=group_id))
    for offering in offerings:
        offering.subject_label = sheets.subject_label(offering)
        offering.instructor_label = sheets.instructor_label(offering)
    offering = _resolve_offering(view, offerings)
    section["groups"] = groups
    section["filter_fields"] += [
        _select_field("chance_group", pgettext(_CTX, "Qrup"), options, group_id, searchable=True),
        _select_field(
            "chance_offering",
            pgettext(_CTX, "Fənn"),
            [{"value": str(o.id), "label": _offering_option_label(o)} for o in offerings],
            str(offering.id) if offering is not None else "",
            searchable=True,
            wide=True,
        ),
    ]
    return offering


def _assessment_field(section, view, organization, offering, period):
    """İmtahan növü — yalnız bu jurnalda mövcud olanlar; defolt semestr təqviminə görə."""
    from apps.registrar.public import exam_score_entry as service

    from .exam_score_entry import _select_field
    from .exam_score_entry_assessment import resolve_assessment

    selected, _default, available = resolve_assessment(
        view, offering=offering, period=period, organization=organization, service=service
    )
    labels = {"midterm": pgettext(_CTX, "Midterm"), "final": pgettext(_CTX, "Final")}
    section["filter_fields"].append(
        _select_field(
            "chance_assessment",
            pgettext(_CTX, "İmtahan növü"),
            [{"value": value, "label": labels[value]} for value in ("final", "midterm") if value in available],
            selected,
        )
    )
    return selected


def _tail_fields(section, params, *, is_final):
    from .exam_score_entry import _select_field

    options = status_options(is_final=is_final)
    status = params.get("status", "")
    status = status if status in {option["value"] for option in options} else STATUS_ALL
    query = params.get("student_q", "")
    section["filter_fields"] += [
        _select_field("chance_status", pgettext(_CTX, "Nəticə"), options, status),
        {
            "name": "chance_student_q",
            "label": pgettext(_CTX, "Tələbə axtarışı"),
            "kind": "search",
            "value": query,
            "placeholder": pgettext(_CTX, "Ad, ata adı, istifadəçi adı və ya qrup…"),
        },
    ]
    return status, query


def _fill_recent(section, organization, extra_ids=()) -> dict:
    """«Son verilən cəhd hüquqları» + KPI cəmləri; qaytarır: kimlik xəritəsi."""
    from apps.registrar.public import retake_chance

    rows, legacy = recent_rows(organization)
    identities = identity_map(organization, [*extra_ids, *(grant_value(row, "student").pk for row in rows)])
    section["recent_grants"] = decorate_recent(rows, identities)
    totals = retake_chance.totals(organization=organization)
    section["grant_count"] = totals["count"] + legacy["count"]
    section["grant_students"] = totals["students"] + legacy["new_students"]
    section["grant_attempts"] = totals["attempts"] + legacy["attempts"]
    return identities


def build_exam_chance_section(request, section, *, active_organization, allowed_sections, active_section):
    if SECTION not in allowed_sections or active_section != SECTION:
        return

    from apps.accounts.services.exam_center_decide import can_exam_center_decide
    from apps.organizations.models import AcademicPeriod

    from .kollokvium_windows import _season_label

    section.setdefault("rows", [])
    organization = active_organization
    section["selected_org"] = organization
    # 2026-10-13 (rol auditi B1): bölmə mərkəz istifadəçisinə görünür, şans vermək isə yalnız `exam_center.decide`
    # açarı ilədir (POST da eyni açarla qapılıdır — bax views/exam_chance.py).
    section["can_decide"] = can_exam_center_decide(request)
    if organization is None:
        return

    params = _params(request)
    prefill = resolve_prefill(organization, params)
    params.update(prefill)
    section["selected_exam_id"] = params.get("exam", "") if params.get("exam", "").isdigit() else ""
    section["selected_student_ids"] = selected_student_ids(params.get("student"))
    section["focus_grant"] = params.get("focus") == "grant"
    section["selected_reason"] = params.get("reason", "")

    all_periods = list(AcademicPeriod.objects.filter(organization=organization).order_by("-start_date"))
    for item in all_periods:
        item.season_label = _season_label(item)
    view = _entry_params(request, params)
    period = _period_fields(section, view, organization, all_periods, timezone.localdate())
    offering = _journal_fields(section, view, organization, all_periods, period) if period is not None else None
    assessment = _assessment_field(section, view, organization, offering, period) if offering is not None else "final"
    status, query = _tail_fields(section, params, is_final=assessment == "final")

    found = search_students(organization, query) if query else []
    identities = _fill_recent(section, organization, [user.pk for user in found])
    section["period"] = period
    section["offering"] = offering
    section["assessment"] = assessment
    section["is_final"] = assessment == "final"
    if offering is not None:
        fill_roster(section, organization=organization, offering=offering, assessment=assessment, user=request.user)
    listed = {row["student"].pk for row in section["rows"]}
    links = student_links(organization, [user.pk for user in found], all_periods, period)
    section["student_results"] = [
        {
            "user": user,
            "patronymic": identities.get(user.pk, {}).get("patronymic", ""),
            "group_name": identities.get(user.pk, {}).get("group", ""),
            "listed": user.pk in listed,
            "url": (
                _append_query_params(reverse("accounts:profile"), section=SECTION, **links[user.pk])
                if user.pk in links
                else ""
            ),
        }
        for user in found
    ]
    section["elsewhere"] = [row for row in section["student_results"] if not row["listed"]]
    section["rows"] = filter_rows(
        section["rows"], status=status, student_ids={user.pk for user in found} if query else None
    )


__all__ = ["build_exam_chance_section"]
