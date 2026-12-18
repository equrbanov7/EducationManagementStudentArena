"""«Fənn təhvili» — təsdiq pəncərəsinin SAAT və YÜK bloku (JSON, GET; sahib 2026-12-18).

Sahib: «fənn təhvilində fənnin neçə saat olduğu yazılsın (mühazirə, seminar — bəzi fənlərdə praktiki məşğələ — lab);
fənn özü 60 saatdır, qruplar bölünəndə 90; müəllimin yükü nədir, nə qədər artacaq; yükdə səhv varsa (45 olmalıdır,
60 yazılıb) yük bölgüsünə keçid olsun».

Rəqəmlər yükdən gəlir (``apps.workload.public.handover_load_preview``), bu qat yalnız:

* əhatəni yoxlayır (``scoped_offerings`` — başqa fakültənin fənni sızmır, fail-closed);
* tədris planı ilə tutuşdurur (``curriculum_hours_for_offering``) və jurnalın faktiki sahibləri ilə yükü
  müqayisə edir (işdən çıxmış müəllimin «yetim» jurnalı, yükü başqasında olan jurnal);
* mətnləri cari dildə qurur (JS-də söz yoxdur — CSP/i18n: xarici JS şablondan keçmir).

Təhvil YÜKÜ DƏYİŞMİR — «sonra» sütunu yükün də dəyişəcəyi halın proqnozudur; bunu ekranda açıq deyirik.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from apps.registrar.public import handover as handover_read
from core.http_ids import parse_uuid
from core.person_names import person_label

from .labels import kind_labels
from .policy import period_label, resolve_actor

_CTX = "accounts.handover"
KINDS = ("lecture", "seminar", "lab")
#: Bir sorğuda ən çox açılış (toplu təhvilin həddi ilə eyni).
MAX_OFFERINGS = 100


def _int(value):
    text = str(value or "").strip()
    return int(text) if text.isdigit() else None


@never_cache
@login_required
@require_GET
def handover_preview(request):
    """``?offering_ids=…&target=…&kinds=…&from_teacher_id=…`` → saat + yük proqnozu."""
    actor = resolve_actor(request)
    if not actor.has_access:
        return JsonResponse({"has_access": False, "offerings": []})
    ids = [pk for raw in request.GET.getlist("offering_ids")[:MAX_OFFERINGS] if (pk := parse_uuid(raw))]
    offerings = list(
        handover_read.scoped_offerings(actor.user, actor.organization)
        .filter(pk__in=ids)
        .select_related("subject", "group", "period", "organization")
    )
    order = {pk: index for index, pk in enumerate(ids)}
    offerings.sort(key=lambda offering: order.get(offering.pk, 0))
    payload = build_preview(
        request,
        actor=actor,
        offerings=offerings,
        target_id=_int(request.GET.get("target")),
        kinds=request.GET.getlist("kinds"),
        from_teacher_id=_int(request.GET.get("from_teacher_id")),
    )
    return JsonResponse(payload, json_dumps_params={"ensure_ascii": False})


def build_preview(request, *, actor, offerings, target_id, kinds, from_teacher_id) -> dict:
    from apps.registrar.public import curriculum_hours_for_offering, journal_transfer, offering_is_practical
    from apps.workload.public import handover_load_preview

    data = handover_load_preview(
        user=actor.user,
        organization=actor.organization,
        offerings=offerings,
        target_id=target_id,
        kinds=kinds,
        from_teacher_id=from_teacher_id,
        request=request,
    )
    holders = journal_transfer.bulk_holders(offerings) if offerings else {}
    people = _people({t for by_kind in holders.values() for ids in by_kind.values() for t in ids})
    names = kind_labels()
    items = []
    for offering in offerings:
        load = data["offerings"][offering.pk]
        practical = bool(load["practical"]) or offering_is_practical(offering)
        labels = {**names, "seminar": _seminar_label(practical)}
        curriculum = curriculum_hours_for_offering(offering)
        items.append(
            {
                "id": str(offering.pk),
                "subject": getattr(offering.subject, "name", "") or getattr(offering.subject, "code", ""),
                "group": getattr(offering.group, "name", "") or "",
                "period": period_label(offering.period),
                "kind_labels": labels,
                "practical": practical,
                "hours": load["hours"],
                "hours_total": load["hours_total"],
                "official": load["official"],
                "official_total": load["official_total"],
                "effective": load["effective"],
                "effective_total": load["effective_total"],
                "split": load["split"],
                "curriculum": {kind: int(curriculum.get(kind, 0)) for kind in KINDS} if curriculum else None,
                "rows": load["rows"],
                "holders": load["holders"],
                "lines": [_line(line, labels) for line in load["lines"]],
                "notes": _notes(offering, load, curriculum, labels, holders.get(offering.pk, {}), people),
                "has_load": bool(load["rows"]),
                "lesson_hours": int(getattr(offering, "lesson_hours", 0) or 0),
            }
        )
    return {
        "has_access": True,
        "offerings": items,
        "target": data["target"],
        "sources": data["sources"],
        "vacant": data["vacant"],
        "kinds": data["kinds"],
        "text": texts(),
    }


def _seminar_label(practical: bool) -> str:
    return pgettext(_CTX, "Praktiki məşğələ") if practical else pgettext(_CTX, "Seminar")


def _people(ids) -> dict:
    if not ids:
        return {}
    users = get_user_model().objects.filter(pk__in=ids).select_related("profile")
    return {user.pk: user for user in users}


def _line(line: dict, labels: dict) -> dict:
    return {**line, "label": labels.get(line["kind"], line["kind"])}


def _hours_text(hours: dict, labels: dict) -> str:
    parts = [f"{labels[kind]} {hours.get(kind, 0)}" for kind in KINDS if hours.get(kind)]
    total = sum(int(hours.get(kind, 0) or 0) for kind in KINDS)
    return f"{' · '.join(parts)} = {total}" if parts else "0"


def _notes(offering, load, curriculum, labels, holders, people) -> list[dict]:
    """Xəbərdarlıqlar (``tone``: warning / info) — yükdə səhv ehtimalı və patok/bölünmə izahı."""
    notes = []
    if not load["rows"]:
        notes.append(
            {
                "tone": "warning",
                "text": pgettext(
                    _CTX,
                    "Bu fənn üçün «Yük bölgüsü»ndə sətir tapılmadı — saat və yük proqnozu yoxdur. "
                    "Kafedra yükü daxil etməlidir.",
                ),
            }
        )
        return notes
    plan = load["official"] if load["official_total"] else load["hours"]
    if curriculum and any(int(curriculum.get(kind, 0)) != int(plan.get(kind, 0)) for kind in KINDS):
        notes.append(
            {
                "tone": "warning",
                "text": pgettext(
                    _CTX,
                    "Tədris planında: %(plan)s; yükdə: %(load)s. Yükdə səhv varsa «Yük bölgüsü»ndə düzəldin.",
                )
                % {"plan": _hours_text(curriculum, labels), "load": _hours_text(plan, labels)},
            }
        )
    if load["official_total"] and load["official"] != load["hours"]:
        notes.append(
            {
                "tone": "info",
                "text": pgettext(
                    _CTX,
                    "Rəsmi saat: %(official)s; jurnalda keçiləcək plan: %(plan)s (fərqi «Passiv» dərslər doldurur).",
                )
                % {"official": _hours_text(load["official"], labels), "plan": _hours_text(load["hours"], labels)},
            }
        )
    for kind in load["overcount"]:
        notes.append(
            {
                "tone": "warning",
                "text": pgettext(
                    _CTX,
                    "%(kind)s: yükdə bu qrup üçün plandan çox saat bölünüb — təkrar sətir və ya səhv bölgü ola bilər.",
                )
                % {"kind": labels[kind]},
            }
        )
    for kind in KINDS:
        if load["unclear"][kind]:
            notes.append(
                {
                    "tone": "info",
                    "text": pgettext(
                        _CTX, "%(kind)s: %(hours)d saatlıq bölgünün hansı qrupa aid olduğu yükdə aydın yazılmayıb."
                    )
                    % {"kind": labels[kind], "hours": load["unclear"][kind]},
                }
            )
    if load["patok"]:
        notes.append(
            {
                "tone": "info",
                "text": pgettext(_CTX, "Patok: mühazirə %(groups)s ilə ortaqdır — yükdə bir dəfə sayılır.")
                % {"groups": load["patok"]},
            }
        )
    notes.extend(_holder_notes(load, labels, holders, people))
    return notes


def _holder_notes(load, labels, holders, people) -> list[dict]:
    """Jurnalda növü aparan müəllim yükdə həmin növdə yoxdursa — «yetim» jurnal və ya köhnə təyinat."""
    notes = []
    for kind in KINDS:
        load_ids = {entry["teacher_id"] for entry in load["holders"][kind] if entry["teacher_id"] is not None}
        journal_ids = set(holders.get(kind) or ())
        extra = [person_label(people[t]) for t in sorted(journal_ids - load_ids) if t in people]
        if extra and load["effective"][kind]:
            in_load = [entry["name"] for entry in load["holders"][kind] if entry["teacher_id"] is not None]
            notes.append(
                {
                    "tone": "warning",
                    "text": pgettext(_CTX, "%(kind)s: jurnalda %(journal)s aparır, yükdə isə %(load)s.")
                    % {
                        "kind": labels[kind],
                        "journal": ", ".join(extra),
                        "load": ", ".join(in_load) or pgettext(_CTX, "vakant"),
                    },
                }
            )
    return notes


def texts() -> dict:
    """JS-in göstərdiyi sabit sözlər (cari dildə)."""
    return {
        "subject_hours": pgettext(_CTX, "Fənnin saatı (bir qrup)"),
        "effective_hours": pgettext(_CTX, "Bu jurnalın yükü (bölünmə ilə)"),
        "hours": pgettext(_CTX, "saat"),
        "total": pgettext(_CTX, "Cəmi"),
        "who": pgettext(_CTX, "Yükdə kim aparır"),
        "vacant": pgettext(_CTX, "Vakant"),
        "unassigned": pgettext(_CTX, "bölünməyib"),
        "shared": pgettext(_CTX, "patok"),
        "target_kind": pgettext(_CTX, "Yeni müəllim bu jurnalda"),
        "target_load": pgettext(_CTX, "Yeni müəllimin illik yükü"),
        "source_load": pgettext(_CTX, "Köhnə müəllimin illik yükü"),
        "vacant_load": pgettext(_CTX, "Vakant saatdan çıxır"),
        "norm": pgettext(_CTX, "norma"),
        "over_norm": pgettext(_CTX, "normadan artıq"),
        "pick_target": pgettext(_CTX, "Yükün necə dəyişəcəyini görmək üçün yeni müəllimi seçin."),
        "load_row": pgettext(_CTX, "Yük bölgüsündə aç"),
        "load_row_readonly": pgettext(_CTX, "Yük sətri (redaktə icazəniz yoxdur)"),
        "projection_note": pgettext(
            _CTX,
            "Təhvil yalnız jurnalı köçürür; «sonra» rəqəmi bu pay yükdə də yeni müəllimə keçəndə olacaq cəmdir. "
            "Yükü «Yük bölgüsü»ndə dəyişin.",
        ),
        "no_load": pgettext(_CTX, "Yükdə sətir yoxdur"),
        "loading": pgettext(_CTX, "Saatlar hesablanır…"),
        "failed": pgettext(_CTX, "Saatları yükləmək alınmadı."),
    }


__all__ = ["MAX_OFFERINGS", "build_preview", "handover_preview", "texts"]
