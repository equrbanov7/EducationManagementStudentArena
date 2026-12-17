"""«RİM mərkəzi» profil bölməsinin context qurucusu.

Bölmə SPA panelidir: server yalnız çərçivəni (icazə xəritəsi, endpoint URL-ləri,
statistika) verir; siyahı və detal JSON endpoint-lərindən AJAX-la gəlir. Ona görə
burada ağır sorğu yoxdur — 766 qruplu tenantda seçicilər də type-ahead-dir
(bax `services/rim/create_options.py`).
"""

from __future__ import annotations

from datetime import date

from django.urls import reverse
from django.utils.translation import pgettext

from apps.accounts.services import intake
from apps.accounts.services.rim import (
    PERM_BLOCK,
    PERM_CREDENTIALS,
    PERM_EDIT,
    PERM_SEARCH,
    PERM_SOFT_DELETE,
    resolve_actor,
)
from apps.accounts.services.rim.activation import QUERY_PARAM as ACTIVATION_QUERY_PARAM
from apps.accounts.services.rim.activation import activation_counts
from apps.accounts.services.rim.archive import archive_restore_dialog_context
from apps.accounts.services.rim.create import MAX_NOTE_LENGTH, creatable_kinds
from apps.accounts.services.rim.create_unit import admin_unit_type_choices, can_create_unit
from apps.accounts.services.rim.create_units import unit_picker_options
from apps.accounts.services.rim.lifecycle import MAX_REASON_LENGTH, MIN_REASON_LENGTH
from apps.accounts.services.rim.positions import position_options, search_fold
from apps.accounts.services.rim.profile_edit import FIELD_LABELS
from apps.accounts.services.rim.search import normalize_query
from apps.organizations.public import get_permission_label as permission_label

_CTX = "profile.rim"

#: Qəbul ili seçicisinin əhatəsi — cari ildən neçə il geriyə göstərilir.
ADMISSION_YEAR_SPAN = 8


def _admission_years() -> list:
    """Yeni → köhnə sırada qəbul illəri (gələn il də daxil — erkən qeydiyyat)."""

    top = date.today().year + 1
    return [top - offset for offset in range(ADMISSION_YEAR_SPAN + 1)]


def _create_context(actor) -> dict:
    """«Yeni hesab» axınının çərçivəsi — tək-tək form + toplu fayl.

    TOPLU axın mövcud «Tələbə idxalı» endpoint-lərini çağırır (eyni `user.import`
    qapısı, eyni plan qurucusu) — RİM üçün ayrıca parser/validator yazılmır.
    """

    # B3 (2026-10-13): növ seçimində YALNIZ aktorun açarı olan növlər — tələbə (+ toplu tələbə siyahısı)
    # `user.import`, müəllim `user.import_staff`. Server `create_account`-da növü yenidən yoxlayır.
    kinds = creatable_kinds(actor)
    allowed = bool(kinds)
    return {
        "can_create": allowed,
        "can_create_student": "student" in kinds,
        "can_create_teacher": "teacher" in kinds,
        "can_create_staff": "staff" in kinds,
        # Sahib 2026-11-04: «Kafedra / bölmə» — axtarışlı seçici (variant hansı növdə görünür: `kinds`).
        "unit_options": unit_picker_options(actor, kinds),
        # Sahib 2026-12-18: «Vəzifə / rol» və «Vəzifə» — layihənin axtarışlı seçicisi (sərbəst mətn deyil).
        "staff_role_options": _staff_role_options(actor) if "staff" in kinds else [],
        "position_options": position_options(),
        "create_url": reverse("accounts:rim_create_account"),
        "create_catalog_url": reverse("accounts:rim_create_catalog"),
        "intake_template_url": reverse("accounts:student_intake_template"),
        "intake_preview_url": reverse("accounts:student_intake_preview"),
        "intake_apply_url": reverse("accounts:student_intake_apply"),
        "intake_max_rows": intake.MAX_ROWS,
        "intake_max_upload_mb": intake.MAX_UPLOAD_BYTES // (1024 * 1024),
        "intake_columns": [
            {"header": column.header, "hint": column.hint, "required": column.required} for column in intake.columns()
        ],
        "admission_years": _admission_years(),
        "max_note_length": MAX_NOTE_LENGTH,
        # Tələbə forması: təhsil forması / maliyyələşmə seçimləri (2026-09-08).
        "education_forms": _choices("catalog_meta", "EducationForm"),
        "funding_types": _choices("admission_meta", "FundingType"),
        # ATİS qəbul seçimləri (sahibin qərarı 2026-09-19).
        "admission_statuses": _choices("admission_meta", "AdmissionStatus"),
        "admission_channels": _choices("admission_meta", "AdmissionChannel"),
        "admission_tours": _choices("admission_meta", "AdmissionTour"),
        "instruction_languages": _choices("admission_meta", "InstructionLanguage"),
    }


def _staff_role_options(actor) -> list:
    """Əməkdaş formunun rol siyahısı — server ``validate_staff_assignment``-də eyni siyahını yoxlayır."""
    from apps.accounts.services.rim.create_staff import staff_roles
    from apps.accounts.services.role_catalog import role_label

    rows = []
    for role in staff_roles(actor):
        label = str(role_label(role))
        rows.append({"id": str(role.pk), "label": label, "search": search_fold(label)})
    return sorted(rows, key=lambda row: row["label"])


def _choices(module: str, name: str) -> list:
    import importlib

    enum = getattr(importlib.import_module("apps.registrar.models.%s" % module), name)
    return [{"value": value, "label": str(label)} for value, label in enum.choices]


def _unit_context(actor) -> dict:
    """«Yeni inzibati bölmə» axınının çərçivəsi — YAZI YOLU BURADA DEYİL.

    Bölməni mövcud struktur-ağac endpoint-i yaradır (``action=create_child``,
    `unit.tree_manage`); burada yalnız həmin endpoint-in URL-i, icazəli tiplər və
    düymənin görünüb-görünməməsi hesablanır (bax `services/rim/create_unit.py`).
    """

    allowed = can_create_unit(actor)
    organization = actor.organization
    profile_url = reverse("accounts:profile")
    return {
        "can_create_unit": allowed,
        "unit_action_url": (
            reverse("organizations:structure_tree_action", kwargs={"slug": organization.slug})
            if organization is not None
            else ""
        ),
        "unit_type_choices": admin_unit_type_choices(organization) if allowed else [],
        # Uğur vəziyyətindən «struktur ağacında aç» — rəhbər təyini, adın
        # dəyişdirilməsi və arxivləmə ORADA qalır (öz açarları ilə).
        "unit_tree_url": f"{profile_url}?section=org-structure-tree",
    }


def _activation_tiles(actor) -> list:
    """Sahib 2026-10-23: «neçə nəfər profilini aktivləşdirib» — cəmi + tələbə / müəllim / əməkdaş (TƏK sorğu)."""
    if not (actor.can_use_rim and actor.has(PERM_SEARCH)) or actor.organization is None:
        return []
    counts = activation_counts(actor.organization)
    total = counts["total"]
    tiles = [
        {
            "label": pgettext(_CTX, "PROFİLİNİ AKTİVLƏŞDİRİB"),
            "value": total["done"],
            "note": pgettext(_CTX, "%(total)d nəfərdən · %(pct)s%%")
            % {"total": total["total"], "pct": f"{total['pct']:g}".replace(".", ",")},
            "tone": "accent-primary",
            "has_bar": True,
            "pct": total["pct"],
        }
    ]
    labels = {
        "student": pgettext(_CTX, "TƏLƏBƏ"),
        "teacher": pgettext(_CTX, "MÜƏLLİM"),
        "staff": pgettext(_CTX, "ƏMƏKDAŞ"),
    }
    for kind, label in labels.items():
        row = counts[kind]
        tiles.append(
            {
                "label": label,
                "value": row["done"],
                "unit": f" / {row['total']}",
                "note": pgettext(_CTX, "aktivləşdirib · %(pct)s%%") % {"pct": f"{row['pct']:g}".replace(".", ",")},
            }
        )
    return tiles


def build_rim_center_section(request) -> dict:
    """«RİM mərkəzi» bölməsi üçün context (bax `context_builder/_stage3.py`)."""
    actor = resolve_actor(request)

    return {
        "can_search": actor.has(PERM_SEARCH),
        "can_set_password": actor.has(PERM_CREDENTIALS),
        "can_block": actor.has(PERM_BLOCK),
        "can_soft_delete": actor.has(PERM_SOFT_DELETE),
        "can_edit": actor.has(PERM_EDIT),
        "is_superadmin": actor.is_superadmin,
        "organization": actor.organization,
        # Aktorun faktiki RİM səlahiyyətləri — paneldə AZ etiketlə göstərilir ki,
        # operator nə edə biləcəyini əvvəlcədən görsün (səhv klik olmasın).
        "granted_permissions": [{"key": key, "label": permission_label(key)} for key in actor.rim_permissions],
        # Endpoint-lər data-atributla JS-ə ötürülür (xarici JS `{% url %}` görmür).
        "search_url": reverse("accounts:rim_user_search"),
        "action_url": reverse("accounts:rim_action"),
        "detail_url_template": reverse("accounts:rim_user_detail", kwargs={"user_id": 0}),
        "role_assignment_url": f"{reverse('accounts:profile')}?section=role-assignment",
        "editable_field_labels": FIELD_LABELS,
        "min_reason_length": MIN_REASON_LENGTH,
        "max_reason_length": MAX_REASON_LENGTH,
        "access_denied_message": ("" if actor.can_use_rim else "Bu bölmə üçün icazəniz yoxdur."),
        # Bildirişdən keçid (`?rim_q=<istifadəçi adı>`): axtarış sahəsi dolu açılır, JS ilk sorğunu onunla edir.
        "initial_query": normalize_query(request.GET.get(ACTIVATION_QUERY_PARAM, "")),
        "activation_tiles": _activation_tiles(actor),
        # Sahib 2026-10-27: «Arxivdən çıxar» dialoqu (yalnız `member.edit` / superadmin; düymə detal kartındadır).
        "archive_restore": archive_restore_dialog_context(actor),
        **_create_context(actor),
        **_unit_context(actor),
    }


__all__ = ["build_rim_center_section"]
