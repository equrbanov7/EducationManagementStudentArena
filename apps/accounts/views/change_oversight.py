"""«Dəyişikliklərə nəzarət» kabinet bölməsi — panel konteksti (təhlükəsizlik auditi 2026-12-12).

Sahib: «nəzarətçilər və s. nələrsə olsun baxa bilək» — jurnalda i/e, q/b, bal və imtahan balı dəyişikliklərinin
qeyri-adi halları. Qaydalar və sorğular :mod:`apps.accounts.services.change_oversight_rules`-dadır; burada yalnız qapı, süzgəc və
ekran üçün sıralama. Panel YALNIZ OXUDUR (heç bir düymə xana dəyişmir) — «başqasının adından» rejimində də baxılır.

Qapı: superadmin, RİM rəhbəri və ya üzvlükdə ``oversight.view`` (qəyyum, monitorinq şöbəsi; org 0098). Menyu qapısı
``_helpers/rbac_sections.py``-dadır, data qapısı burada render vaxtı YENİDƏN yoxlanır (fail-closed).
"""

from __future__ import annotations

from datetime import date

from django.utils.translation import pgettext

from apps.accounts.services.change_oversight_detail import query_string as detail_query_string
from apps.accounts.services.change_oversight_rules import MAX_WINDOW_DAYS, THRESHOLDS, build_report, window_for
from apps.accounts.views.change_oversight_i18n import detail_i18n

SECTION = "change-oversight"
CTX = "accounts.change_oversight"
PREFIX = "ov_"
PERMISSION = "oversight.view"

JOURNAL_RULES = ("bulk", "many_journals", "after_hours", "override", "refused", "view_as")
EXAM_RULES = ("exam_change", "exam_pass")
EVENT_RULES = ("late_flush", "retake_appeal")


def _rule_texts() -> dict:
    t = THRESHOLDS
    return {
        "bulk": (
            pgettext(CTX, "Bir saatda çoxlu düzəliş"),
            pgettext(CTX, "Bir şəxs bir saat ərzində %(n)s və ya daha çox yazılmış xananı dəyişib.")
            % {"n": t["bulk_cells_per_hour"]},
        ),
        "many_journals": (
            pgettext(CTX, "Bir gündə çoxlu jurnal"),
            pgettext(CTX, "Bir şəxs bir gündə %(n)s və ya daha çox jurnalda yazılmış xananı dəyişib.")
            % {"n": t["journals_per_day"]},
        ),
        "after_hours": (
            pgettext(CTX, "Gecə və ya bazar günü"),
            pgettext(CTX, "Yazılmış xana %(late)s:00–%(early)s:00 arası və ya bazar günü dəyişdirilib.")
            % {"late": t["after_hours_start"], "early": f"{t['after_hours_end']:02d}"},
        ),
        "override": (
            pgettext(CTX, "«Data bərpası» ilə kilidli xana"),
            pgettext(CTX, "RİM-in kilidli xanaları səbəb göstərərək dəyişməsi — hamısı göstərilir."),
        ),
        "refused": (
            pgettext(CTX, "Kilidli xananı dəyişmə cəhdləri"),
            pgettext(CTX, "Sistem bir gündə %(n)s və ya daha çox kilidli xana dəyişikliyini rədd edib.")
            % {"n": t["refused_cells_per_day"]},
        ),
        "view_as": (
            pgettext(CTX, "«Başqasının adından» yazılmış bal"),
            pgettext(CTX, "Bal başqa istifadəçinin adından baxış rejimində yazılıb."),
        ),
        "exam_change": (
            pgettext(CTX, "İmtahan balında dəyişiklik"),
            pgettext(CTX, "İlk daxiletmədən sonrakı hər dəyişiklik: düzəliş, apellyasiya, 15 dəqiqə, güzəşt."),
        ),
        "exam_pass": (
            pgettext(CTX, "Keçid həddini aşan dəyişiklik"),
            pgettext(CTX, "Yekun imtahan balı keçid həddindən aşağıdan yuxarıya qaldırılıb."),
        ),
        "late_flush": (
            pgettext(CTX, "Vaxt bitəndən sonra qəbul olunan cavablar"),
            pgettext(
                CTX,
                "Tələbənin brauzeri «oflayn idim» bildirib və cavablar imtahan vaxtı bitəndən sonra "
                "%(minutes)s dəqiqə ərzində qəbul olunub. Bayraq brauzerdən gəlir — nəzarətçi ilə yoxlayın.",
            )
            % {"minutes": offline_window_minutes()},
        ),
        "retake_appeal": (
            pgettext(CTX, "25% təkrar imtahanın apellyasiya balı"),
            pgettext(CTX, "Təkrar imtahan nəticəsinin apellyasiya ilə dəyişməsi — səbəb və sənəd göstərilir."),
        ),
    }


def offline_window_minutes() -> int:
    from django.conf import settings

    seconds = int(getattr(settings, "EXAM_OFFLINE_SYNC_WINDOW_SECONDS", 0) or 0)
    return max(1, round(seconds / 60))


def _parse_date(value) -> date | None:
    try:
        return date.fromisoformat(str(value or "").strip()[:10])
    except ValueError:
        return None


def _has_access(request, organization) -> bool:
    from apps.accounts.views._helpers.rbac_sections import _is_rim_head
    from core.permissions import is_superadmin_user, request_has_permission

    user = getattr(request, "user", None)
    if user is None or not getattr(user, "is_authenticated", False) or organization is None:
        return False
    if is_superadmin_user(user) or _is_rim_head(user, organization):
        return True
    return request_has_permission(request, PERMISSION)


def _filter_fields(window, rule, rule_options) -> list:
    return [
        {
            "name": f"{PREFIX}from",
            "label": pgettext(CTX, "Tarixdən"),
            "kind": "date",
            "value": window.date_from.isoformat(),
        },
        {
            "name": f"{PREFIX}to",
            "label": pgettext(CTX, "Tarixədək"),
            "kind": "date",
            "value": window.date_to.isoformat(),
        },
        {
            "name": f"{PREFIX}rule",
            "label": pgettext(CTX, "Qayda"),
            "kind": "select",
            "options": [{"value": "", "label": pgettext(CTX, "Hamısı")}, *rule_options],
            "value": rule,
        },
    ]


def build_panel_context(request) -> dict:
    from apps.accounts.views._helpers.tenant import _get_active_organization

    organization = _get_active_organization(request)
    panel = {
        "has_access": _has_access(request, organization),
        "access_denied_message": pgettext(CTX, "Bu bölməyə baxmaq üçün «Dəyişikliklərə nəzarət» icazəsi lazımdır."),
    }
    if not panel["has_access"]:
        return panel
    texts = _rule_texts()
    rule = str(request.GET.get(f"{PREFIX}rule") or "")
    if rule not in texts:
        rule = ""
    window = window_for(_parse_date(request.GET.get(f"{PREFIX}from")), _parse_date(request.GET.get(f"{PREFIX}to")))
    report = build_report(organization, window)
    rules = []
    for name, (title, hint) in texts.items():
        if rule and name != rule:
            continue
        for row in report.get(name, []) if name in JOURNAL_RULES else ():
            row["detail_query"] = detail_query_string(name, row)
        rules.append(
            {
                "name": name,
                "title": title,
                "hint": hint,
                "rows": report.get(name, []),
                "count": report["counts"].get(name, 0),
                "is_exam": name in EXAM_RULES,
                "kind": name if name in EVENT_RULES else ("exam" if name in EXAM_RULES else "journal"),
            }
        )
    rule_options = [{"value": name, "label": title} for name, (title, _hint) in texts.items()]
    panel.update(
        rules=rules,
        window=window,
        total=sum(report["counts"].get(name, 0) for name in texts),
        max_days=MAX_WINDOW_DAYS,
        filter_fields=_filter_fields(window, rule, rule_options),
        filter_count_label=pgettext(CTX, "Tapıntı: %(n)s") % {"n": sum(item["count"] for item in rules)},
        detail_i18n=detail_i18n(),
    )
    return panel


__all__ = ["EVENT_RULES", "EXAM_RULES", "JOURNAL_RULES", "PERMISSION", "SECTION", "build_panel_context"]
