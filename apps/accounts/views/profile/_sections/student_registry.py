"""Ekran 09 «Tələbə reyestri və hərəkəti» — bölmə context-i (GLUE qatı).

Bütün məntiq servislərdədir:

* oxu  → ``apps.accounts.services.people.registry``
* yazı → ``apps.accounts.services.people.movements`` (JSON endpoint-i ayrıdır)

Burada yalnız context-in ``ems_ui`` komponent müqavilələrinə (KPI sırası,
filtr paneli, cədvəl, çekmecə, səbəb dialoqu) uyğun forması var.

FİLTR SEMANTİKASI (handoff §8/14): `applied` state URL sorğu parametrləridir
(`sr_` prefiksi); draft dəyər sorğu göndərmir. Sıralama və səhifələmə də
SERVER tərəfdədir — sütun başlığı adi linkdir.
"""

from __future__ import annotations

from urllib.parse import urlencode

from django.urls import reverse
from django.utils.translation import pgettext

from apps.accounts.services import account_block_reasons, people
from apps.accounts.services.people import movements as movement_service
from apps.accounts.services.people import registry as registry_service
from apps.registrar.public import (
    ENROLLMENT_CERTIFICATE_PLACE_MAX,
    can_issue_documents,
    documents_blocked_by_view_as,
)

from . import student_activation

_CTX = "accounts.student_registry"
REGISTRY_GROUP_CELL = "accounts/profile/sections/student_services/_registry_group_cell.html"


def _sort_url(base_params: dict, *, key: str, current: str) -> str:
    params = dict(base_params)
    params["sr_sort"] = f"-{key}" if current == key else key
    query = urlencode({name: value for name, value in params.items() if value not in ("", None)})
    return f"{reverse('accounts:profile')}?{query}"


def _sort_dir(current: str, key: str):
    if current == key:
        return "ascending"
    if current == f"-{key}":
        return "descending"
    return None


def _columns(base_params, current, *, can_actions):
    # ⚠️ BİRİNCİ spec sətir başlığıdır (`row_head` = tələbə kodu). Onsuz bütün
    # başlıqlar bir xana SÜRÜŞÜRDÜ: «Tələbə» kodun üstündə, «Əməllər» isə əmr
    # sayğacının üstündə oturur, əməl sütunu isə başlıqsız qalırdı.
    specs = [
        ("", pgettext(_CTX, "Tələbə kodu")),
        ("name", pgettext(_CTX, "Tələbə")),
        ("program", pgettext(_CTX, "İxtisas və qrup")),
        ("", pgettext(_CTX, "Kurs")),
        ("", pgettext(_CTX, "Forma")),
        ("", pgettext(_CTX, "Təhsil haqqı")),
        ("year", pgettext(_CTX, "Qəbul ili")),
        ("status", pgettext(_CTX, "Statusu")),
        ("", pgettext(_CTX, "Əmr")),
    ]
    # ⚠️ Əməl sütunu ƏN SONDA — `_data_table.html` müqaviləsi (sətir başlığı ən
    # əvvəl). Başlıq sətir əməlləri ilə birlikdə görünməlidir: yalnız «Transkript»
    # daşıyan aktorda da sütun var, əks halda başlıqlar bir xana sürüşür.
    if can_actions:
        specs.append(("", pgettext(_CTX, "Əməllər")))
    return [
        {
            "key": key,
            "label": label,
            "sortable": bool(key),
            "sort_url": _sort_url(base_params, key=key, current=current) if key else "",
            "sort_dir": _sort_dir(current, key) if key else None,
        }
        for key, label in specs
    ]


def _table_row(row, *, can_actions):
    """`_data_table.html` müqaviləsi — birinci sütun `th scope="row"`."""
    return {
        "row_head": row["student_code"] or "—",
        "cells": [
            {"text": row["name"]},
            {
                "text": " · ".join(part for part in (row["program_label"], row["group_name"]) if part) or "—",
                # «alt qrup» nişanı — cari semestrdə başqa (alt) qrupun jurnalında oxuyursa (sahib 2026-10-25).
                "include": REGISTRY_GROUP_CELL if row.get("subgroup_names") else "",
                "subgroups": row.get("subgroup_names") or [],
            },
            {"text": row["course_label"] or "—"},
            {"text": row["form_label"]},
            {"text": row["funding_label"]},
            {"text": row["admission_year"], "num": True},
            # 2026-10-02: rəsmi status köçürmədə hamıda «enrolled» qaldı → hesablanan vəziyyət göstərilir.
            {"badge_family": "student_study_state", "badge_key": row["study_state"]},
            {"text": row["movement_count"], "num": True},
        ],
        "actions_include": ("accounts/profile/sections/student_services/_registry_actions.html" if can_actions else ""),
        "data": row,
    }


def _movable_record_ids(actor, rows, *, request) -> frozenset:
    """Səhifənin sətirlərindən hərəkət (YAZI) əhatəsində olanlar — «Hərəkət əmri» düyməsi yalnız onlarda.

    Oxu əhatəsi (``student.registry_view``) tyutor / koordinatorda fakültəyə genişlənir, yazı əhatəsi
    (``people.manage_academic``) isə üzvlüyün ``scope_unit`` alt-ağacında qalır (sahib 2026-11-29): kafedraya və ya
    bir qrupa bağlı tyutor fakültənin bütün sətirlərini görür, amma yalnız öz qruplarının tələbəsinə əmr yazır.
    Endpoint (``movements.load_record``) hər halda eyni əhatə ilə 404 verir — bu, düymənin boşuna görünməməsi üçündür.
    """
    ids = [row["record_id"] for row in rows if row.get("record_id")]
    if not ids:
        return frozenset()
    from apps.accounts.services.people.academic import scoped_records_qs

    movable = scoped_records_qs(actor, request=request).filter(pk__in=ids).values_list("pk", flat=True)
    return frozenset(str(pk) for pk in movable)


def build_student_registry_section(request, section, *, active_organization, allowed_sections, active_section):
    """«Tələbə reyestri» bölməsi (yerində mutasiya)."""
    if "student-registry" not in allowed_sections or active_section != "student-registry":
        return
    if active_organization is None:
        section["has_access"] = False
        return

    actor = people.resolve_actor(request)
    values = registry_service.parse_registry_filters(request)
    payload = registry_service.build_registry_page(actor=actor, request=request, values=values)
    section.update(payload)
    if not payload.get("has_access"):
        section["access_denied_message"] = pgettext(
            _CTX, "Tələbə reyestrinə baxış üçün icazəniz yoxdur — administratorla əlaqə saxlayın."
        )
        return

    can_move = bool(actor.can_move_students and actor.can_manage_academic)
    section["can_move"] = can_move
    # «Transkript yüklə» / «Arayış ver» — rəsmi, möhürlü sənədlər. Qapı görünüşlərin öz qapısı ilə EYNİDİR
    # (`registrar.document_access`: `transcript.issue` və ya təşkilat üzrə `course.edit`; dekan — öz
    # fakültəsi, əhatədən kənar sətir server tərəfdə 404). Buraxılış möhür YAZIR → view-as rejimində gizlidir.
    can_transcript = can_issue_documents(
        request.user, active_organization, request=request
    ) and not documents_blocked_by_view_as(request)
    section["can_transcript"] = can_transcript
    section["can_arayis"] = can_transcript
    section["options"] = registry_service.registry_options(actor, request=request)
    section["movement_kinds"] = movement_service.movement_kinds()
    # Dondurma səbəbinin kateqoriyası (sahib 2026-11-04) — «Akademik məzuniyyət» növündə məcburi.
    section["leave_reason_options"] = movement_service.leave_reason_options()

    base_params = {
        "section": "student-registry",
        "sr_q": values["search"],
        "sr_faculty": values["faculty"],
        "sr_program": values["program"],
        "sr_group": values["group"],
        "sr_year": values["year"],
        "sr_sector": values["sector"],
        "sr_form": values["form"],
        "sr_funding": values["funding"],
        "sr_status": values["status"],
        "sr_state": values["state"],
        "sr_account": values["account"],
        "sr_view": values["view"],
    }
    section["base_params"] = base_params
    section["view"] = values["view"]
    section.update(student_activation.view_toggle_urls(base_params))
    # Sahib 2026-12-19: «Kart» (çekmecə) reyestrə baxan HƏR kəsə görünsün — RİM əməkdaşı / dekan kartı aça bilmirdi.
    # Kart endpoint-i reyestrin öz oxu əhatəsini yoxlayır (``load_registry_record``); digər düymələr öz qapısındadır.
    can_actions = True
    section["columns"] = _columns(base_params, values["sort"], can_actions=can_actions)
    movable = _movable_record_ids(actor, payload["rows"], request=request) if can_move else frozenset()
    for row in payload["rows"]:
        row["can_move"] = row.get("record_id") in movable
    section["table_rows"] = [_table_row(row, can_actions=can_actions) for row in payload["rows"]]
    section["table_state"] = "ready" if payload["rows"] else "empty"
    section["pagination_query"] = urlencode(
        {key: value for key, value in base_params.items() if value not in ("", None)}
    )
    section["card_url_base"] = reverse("accounts:student_registry_card", args=["00000000-0000-0000-0000-000000000000"])
    section["action_url"] = reverse("accounts:student_registry_action")
    section["export_url"] = "%s?%s" % (
        reverse("accounts:student_registry_export"),
        section["pagination_query"],
    )
    section["programs_url"] = reverse("accounts:student_registry_programs")
    # 2026-10-03: kartdan hesabı dayandır / bərpa et — kataloqun eyni endpoint-i və səbəb kataloqu.
    section["people_action_url"] = reverse("accounts:people_action")
    section["block_options"] = (
        account_block_reasons.form_options(account_block_reasons.AUDIENCE_STUDENT) if actor.can_manage_status else {}
    )
    section["block_note_max"] = account_block_reasons.MAX_NOTE_LENGTH
    section["groups_url"] = reverse("accounts:people_academic_groups")
    section["document_url_base"] = reverse(
        "accounts:student_registry_document", args=["00000000-0000-0000-0000-000000000000"]
    )
    # Çekmecə linki JS-dən qurulur (kart JSON-la gəlir) — şablona yalnız baza URL.
    section["transcript_url_base"] = (
        reverse("registrar:student_transcript_pdf", args=["00000000-0000-0000-0000-000000000000"])
        if can_transcript
        else ""
    )
    # «Təhsil aldığı yer haqqında arayış» (2026-10-19) — dialoq POST edir (student_registry_documents.js).
    section["arayis_url_base"] = (
        reverse("registrar:student_enrollment_certificate_pdf", args=["00000000-0000-0000-0000-000000000000"])
        if can_transcript
        else ""
    )
    section["arayis_place_max"] = ENROLLMENT_CERTIFICATE_PLACE_MAX

    kpis = payload["kpis"]
    section["kpi_tiles"] = [
        {"label": pgettext(_CTX, "CƏMİ TƏLƏBƏ"), "value": kpis.get("total", 0)},
        {"label": pgettext(_CTX, "ƏYANİ"), "value": kpis.get("full_time", 0)},
        {"label": pgettext(_CTX, "QİYABİ"), "value": kpis.get("part_time", 0)},
        {
            "label": pgettext(_CTX, "XÜSUSİ STATUSLU"),
            "value": kpis.get("special", 0),
            "tone": "warning" if kpis.get("special") else None,
            "note": pgettext(_CTX, "Məzuniyyət / xaric / məzun"),
        },
        {"label": pgettext(_CTX, "DÖVLƏT SİFARİŞİ"), "value": kpis.get("state_funded", 0)},
    ]
    section["state_tiles"] = _state_tiles(kpis, values)
    section["account_tiles"] = _account_tiles(kpis, values)
    section["form_options"] = _form_options()
    # Gizli sahələr: DƏYƏRLƏR sətirdən (JS `data-tof-prefill` naxışı ilə),
    # ADLAR isə yalnız serverdən — şablona xam GET dəyəri düşmür.
    section["movement_hidden"] = [{"name": "record_id"}]
    # Form atributları YALNIZ serverdən gəlir (şablon müqaviləsi) — JS həmin
    # seçici ilə formu tapır və `FormData` kimi (multipart: sənəd faylı) göndərir.
    section["movement_form_data"] = {"data-sr-form": "1", "data-sr-url": section["action_url"]}
    if payload.get("has_scope"):
        section["state_title"] = pgettext(_CTX, "Filtrə uyğun tələbə yoxdur")
        section["state_body"] = pgettext(_CTX, "Süzgəcləri dəyişin və ya axtarış sözünü qısaldın.")
    else:
        # §8/8 — əhatəsiz istifadəçiyə data QAYTARILMIR; boş vəziyyət + kanal.
        section["state_title"] = pgettext(_CTX, "Sizə təyin olunmuş əhatə yoxdur")
        section["state_body"] = pgettext(
            _CTX,
            "Rolunuzda struktur əhatəsi (fakültə/ixtisas) təyin edilməyib — "
            "administratorla əlaqə saxlayın. Əhatəsiz rol bütün universiteti görmür.",
        )
    section["filter_fields"] = _filter_fields(values, section["options"])
    section["filter_count_label"] = pgettext(_CTX, "Nəticə: %(count)d sətir") % {"count": payload["total"]}
    if values["view"] == "activation":
        student_activation.build_activation_view(request, section, actor=actor, values=values, base_params=base_params)


def _state_tiles(kpis, values) -> list:
    """Sahib 2026-10-02: «hamını aktiv göstərməsin» — real vəziyyət plitələri (klik = filtr)."""
    current = values.get("state", "")
    tiles = [
        ("studying", pgettext(_CTX, "OXUYUR"), pgettext(_CTX, "Oxu müddəti bitməyib"), "accent-success"),
        (
            "period_ended",
            pgettext(_CTX, "OXU MÜDDƏTİ BİTİB"),
            pgettext(_CTX, "Çox güman məzundur — rəsmiləşdirin"),
            "accent-warning",
        ),
        ("archived", pgettext(_CTX, "ARXİV: MƏZUN / XARİC"), pgettext(_CTX, "Köhnə sistemdə «azad edilib»"), None),
        ("year_unknown", pgettext(_CTX, "QƏBUL İLİ BİLİNMİR"), pgettext(_CTX, "Köçürmədə il tapılmayıb"), None),
    ]
    return [
        {
            "label": label,
            "value": kpis.get(f"state_{key}", 0),
            "note": note,
            "tone": tone,
            "filter": key,
            "pressed": current == key,
        }
        for key, label, note, tone in tiles
    ]


def _account_tiles(kpis, values) -> list:
    """Sahib 2026-10-02: parolunu bərpa etmiş / öz parolunu qurmuş tələbələrin sayı (klik = filtr)."""
    current = values.get("account", "")
    return [
        {
            "label": pgettext(_CTX, "PAROLUNU QURUB / BƏRPA EDİB"),
            "value": kpis.get("account_activated", 0),
            "note": pgettext(_CTX, "Öz parolu + təsdiqli e-poçt"),
            "tone": "accent-primary",
            "filter": "account:activated",
            "pressed": current == "activated",
        },
        {
            "label": pgettext(_CTX, "HƏLƏ İLKİN PAROLDA"),
            "value": kpis.get("account_initial", 0),
            "note": pgettext(_CTX, "Daxil olub parolunu dəyişməyib"),
            "filter": "account:initial",
            "pressed": current == "initial",
        },
    ]


def _filter_fields(values, options) -> list:
    everything = [{"value": "", "label": pgettext(_CTX, "Hamısı")}]
    return [
        {
            "name": "sr_q",
            "label": pgettext(_CTX, "Axtarış"),
            "kind": "search",
            "value": values["search"],
            "placeholder": pgettext(_CTX, "Ad, FİN, vəsiqə № və ya tələbə kodu"),
            "wide": True,
        },
        {
            "name": "sr_faculty",
            "searchable": True,
            "label": pgettext(_CTX, "Fakültə"),
            "kind": "select",
            "value": values["faculty"],
            "options": everything + options["faculties"],
        },
        {
            "name": "sr_program",
            "searchable": True,
            "label": pgettext(_CTX, "İxtisas"),
            "kind": "select",
            "value": values["program"],
            "options": everything + options["programs"],
        },
        {
            "name": "sr_group",
            "searchable": True,
            "label": pgettext(_CTX, "Qrup"),
            "kind": "select",
            "value": values["group"],
            "options": everything + options["groups"],
        },
        {
            "name": "sr_year",
            "label": pgettext(_CTX, "Qəbul ili"),
            "kind": "select",
            "value": values["year"],
            "options": everything + options["years"],
        },
        {
            "name": "sr_sector",
            "label": pgettext(_CTX, "Dil bölməsi"),
            "kind": "select",
            "value": values["sector"],
            "options": everything + options["sectors"],
        },
        {
            "name": "sr_form",
            "label": pgettext(_CTX, "Təhsil forması"),
            "kind": "select",
            "value": values["form"],
            "options": everything + _form_options(),
        },
        {
            "name": "sr_funding",
            "label": pgettext(_CTX, "Təhsil haqqı"),
            "kind": "select",
            "value": values["funding"],
            "options": everything + _funding_options(),
        },
        {
            "name": "sr_state",
            "label": pgettext(_CTX, "Vəziyyət"),
            "kind": "select",
            "value": values["state"],
            "options": everything + _state_options(),
        },
        {
            "name": "sr_account",
            "label": pgettext(_CTX, "Hesab"),
            "kind": "select",
            "value": values["account"],
            "options": everything
            + [
                {"value": "activated", "label": pgettext(_CTX, "Parolunu qurub / bərpa edib")},
                {"value": "initial", "label": pgettext(_CTX, "Hələ ilkin parolda")},
            ],
        },
        {
            "name": "sr_status",
            "label": pgettext(_CTX, "Rəsmi status"),
            "kind": "select",
            "value": values["status"],
            "options": everything + _status_options(),
        },
        # ATİS qəbul sütunları (sahibin qərarı 2026-09-19).
        {
            "name": "sr_admission_status",
            "label": pgettext(_CTX, "Qəbul növü"),
            "kind": "select",
            "value": values.get("admission_status", ""),
            "options": everything + _enum_options("AdmissionStatus"),
        },
        {
            "name": "sr_channel",
            "label": pgettext(_CTX, "Qəbul xətti"),
            "kind": "select",
            "value": values.get("channel", ""),
            "options": everything + _enum_options("AdmissionChannel"),
        },
        {
            "name": "sr_language",
            "label": pgettext(_CTX, "Tədris dili"),
            "kind": "select",
            "value": values.get("language", ""),
            "options": everything + _enum_options("InstructionLanguage"),
        },
    ]


def _enum_options(name: str) -> list:
    from apps.registrar.models import admission_meta

    return [{"value": key, "label": str(label)} for key, label in getattr(admission_meta, name).choices]


def _form_options() -> list:
    from apps.registrar.models.catalog_meta import EducationForm

    return [{"value": key, "label": str(label)} for key, label in EducationForm.choices]


def _funding_options() -> list:
    from apps.registrar.models import FundingType

    return [{"value": key, "label": str(label)} for key, label in FundingType.choices]


def _status_options() -> list:
    from apps.accounts.services.people.academic import STATUS_LABELS

    return [{"value": key, "label": str(label)} for key, label in STATUS_LABELS.items()]


__all__ = ["build_student_registry_section"]


def _state_options() -> list:
    from core.ui import status_catalog

    return [{"value": item.key, "label": str(item.label)} for item in status_catalog.family("student_study_state")]
