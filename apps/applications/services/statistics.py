"""«Müraciət statistikası» — RİM-in bütün müraciətlərə baxdığı hesabat (sahib 2026-12-19).

Sahib: «müraciət statistikası … ancaq RİM görəcək. ən çox nədən şikayət gəlib, həll etmə müddəti, fakültə, kafedraya
qədər, adamına qədər, müəllim, tələbə, heyət … filterləmək olsun. cavab verməyənləri hamısını ordan göstərmək. hər şeyə
baxmaq olan bir hissə olsun».

Bu modul süzgəc + sorğu + cədvəl sətirləridir; yekunlar :mod:`.statistics_summary`-dədir. Görünüş qapısı burada DEYİL
(kabinet bölməsinin özündədir — RİM rəhbəri / superadmin); funksiyalar verilən təşkilatın HƏR silinməmiş müraciətini
oxuyur.

Anlayışlar:

* **cavab** — müraciətə emalçı tərəfindən YAZILAN, göndərənə görünən (daxili olmayan) sətir: qeyd, həll, rədd, məlumat
  istəyi, düzəlişə qaytarma (:data:`ANSWER_KINDS`). Yönləndirmə cavab sayılmır — müraciət sadəcə əl dəyişib. Göndərənin
  öz qeydi də cavab deyil.
* **cavabsız** — AÇIQ müraciət ki, hələ bir dəfə də cavab almayıb.
* **gecikən** — açıq, «məlumat gözlənilir» olmayan və müddəti (``sla_due_on``) keçmiş (``queries`` ilə eyni qayda).
* **cavab müddəti** — göndərilmədən ilk cavaba qədər; **həll müddəti** — göndərilmədən həll / rədd / bağlanmaya qədər
  (göndərənin özünün ləğv etdiyi müraciət həll sayılmır).
"""

from __future__ import annotations

import datetime as dt
import uuid
from dataclasses import dataclass, replace

from django.db.models import Exists, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext

from core.search_text import tolerant_q

from ..constants import CLOSED_STATUSES, OPEN_STATUSES, ApplicationStatus, EventKind, SenderFamily
from ..models import Application, ApplicationEvent, ApplicationKind, ApplicationUnit
from . import oversight, queries

CTX = "applications.statistics"
PREFIX = "as_"
PAGE_SIZE = 50
MAX_PAGE = 400
MAX_EXPORT_ROWS = 20000

STATE_OPEN = "open"
STATE_UNANSWERED = "unanswered"
STATE_OVERDUE = "overdue"
STATE_CLOSED = "closed"
STATES = (STATE_OPEN, STATE_UNANSWERED, STATE_OVERDUE, STATE_CLOSED)

ANSWER_KINDS = (
    EventKind.COMMENT.value,
    EventKind.RESOLVED.value,
    EventKind.REJECTED.value,
    EventKind.INFO_REQUESTED.value,
    EventKind.RETURNED.value,
)
#: Həll müddətinə daxil olan sonluqlar (ləğv — göndərənin öz qərarıdır, həll deyil).
FINISHED_STATUSES = (ApplicationStatus.RESOLVED.value, ApplicationStatus.REJECTED.value, ApplicationStatus.CLOSED.value)


# ── Süzgəclər ────────────────────────────────────────────────────────────────


def academic_year_start(today: dt.date) -> dt.date:
    """Cari tədris ilinin başlanğıcı — 1 sentyabr (sentyabrdan əvvəl keçən ilin)."""
    return dt.date(today.year if today.month >= 9 else today.year - 1, 9, 1)


@dataclass(frozen=True)
class Filters:
    date_from: dt.date | None = None
    date_to: dt.date | None = None
    state: str = ""
    family: str = ""
    kind: str = ""
    unit: str = ""
    sender_unit: str = ""
    handler: str = ""
    q: str = ""
    page: int = 1

    @property
    def is_filtered(self) -> bool:
        return any((self.state, self.family, self.kind, self.unit, self.sender_unit, self.handler, self.q))

    def as_params(self, page=None) -> dict:
        params = {
            f"{PREFIX}from": self.date_from.isoformat() if self.date_from else "",
            f"{PREFIX}to": self.date_to.isoformat() if self.date_to else "",
            f"{PREFIX}state": self.state,
            f"{PREFIX}family": self.family,
            f"{PREFIX}kind": self.kind,
            f"{PREFIX}unit": self.unit,
            f"{PREFIX}sender_unit": self.sender_unit,
            f"{PREFIX}handler": self.handler,
            f"{PREFIX}q": self.q,
        }
        if page is not None and page > 1:
            params[f"{PREFIX}page"] = str(page)
        # «Tarixdən» boş buraxılıbsa açar YENƏ ötürülür — yoxdursa default (tədris ili) geri qayıdardı.
        return {key: value for key, value in params.items() if value or key == f"{PREFIX}from"}

    def with_params(self, **changes) -> Filters:
        return replace(self, page=1, **changes)


def _parse_date(raw):
    try:
        return dt.date.fromisoformat(str(raw or "").strip()[:10]) if raw else None
    except ValueError:
        return None


def _uuid_text(raw) -> str:
    try:
        return str(uuid.UUID(str(raw or "").strip())) if raw else ""
    except (TypeError, ValueError):
        return ""


def parse_filters(get) -> Filters:
    """GET → :class:`Filters`. «Tarixdən» açarı YOXDURSA cari tədris ilinin əvvəli; boş göndərilibsə — hədsiz."""

    def text(name, limit=120):
        return " ".join(str(get.get(f"{PREFIX}{name}", "") or "").split())[:limit]

    def pick(name, allowed):
        value = text(name, 40)
        return value if value in allowed else ""

    if f"{PREFIX}from" in get:
        date_from = _parse_date(get.get(f"{PREFIX}from"))
    else:
        date_from = academic_year_start(timezone.localdate())
    try:
        page = max(1, min(MAX_PAGE, int(get.get(f"{PREFIX}page") or 1)))
    except (TypeError, ValueError):
        page = 1
    return Filters(
        date_from=date_from,
        date_to=_parse_date(get.get(f"{PREFIX}to")),
        state=pick("state", STATES),
        family=pick("family", tuple(SenderFamily.values)),
        kind=_uuid_text(get.get(f"{PREFIX}kind")),
        unit=text("unit", 40),
        sender_unit=_uuid_text(get.get(f"{PREFIX}sender_unit")),
        handler=text("handler"),
        q=text("q"),
        page=page,
    )


# ── Sorğu ────────────────────────────────────────────────────────────────────


def _answers(application_ref="pk", sender_ref="created_by_id"):
    return ApplicationEvent.objects.filter(
        application=OuterRef(application_ref), kind__in=ANSWER_KINDS, is_internal=False
    ).exclude(actor_id=OuterRef(sender_ref))


def annotated(organization):
    """Təşkilatın silinməmiş müraciətləri + ilk cavab vaxtı + bitmə vaxtı."""
    first_answer = _answers().order_by("created_at").values("created_at")[:1]
    return Application.objects.filter(organization=organization, deleted_at__isnull=True).annotate(
        first_answer_at=Subquery(first_answer), finished_at=Coalesce("resolved_at", "closed_at")
    )


def _state_q(state: str) -> Q:
    if state == STATE_OPEN:
        return Q(status__in=OPEN_STATUSES)
    if state == STATE_UNANSWERED:
        return Q(status__in=OPEN_STATUSES, first_answer_at__isnull=True)
    if state == STATE_OVERDUE:
        return (
            Q(status__in=OPEN_STATUSES)
            & ~Q(status=ApplicationStatus.WAITING_INFO)
            & Q(sla_due_on__lt=timezone.localdate())
        )
    if state == STATE_CLOSED:
        return Q(status__in=CLOSED_STATUSES)
    return Q()


_PERSON_FIELDS = ("first_name", "last_name", "username")


def _handler_q(text: str) -> Q:
    """İcraçı: təyin olunan şəxs və ya müraciətə cavab yazan. ``@login`` — dəqiq hesab (izləmə linkləri)."""
    if not text:
        return Q()
    if text.startswith("@"):
        username = text[1:].strip()
        answered = _answers().filter(actor__username__iexact=username)
        return Q(assigned_to__username__iexact=username) | Q(Exists(answered))
    assigned = tolerant_q(text, tuple(f"assigned_to__{field}" for field in _PERSON_FIELDS))
    actor = tolerant_q(text, tuple(f"actor__{field}" for field in _PERSON_FIELDS) + ("actor_name",))
    query = Q(Exists(_answers().filter(actor))) if actor is not None else Q(pk__in=[])
    return query | assigned if assigned is not None else query


def filtered_queryset(organization, filters: Filters):
    queryset = annotated(organization).filter(queries.date_q(filters.date_from, filters.date_to))
    queryset = queryset.filter(_state_q(filters.state))
    if filters.family:
        queryset = queryset.filter(sender_family=filters.family)
    if filters.kind:
        queryset = queryset.filter(kind_id=filters.kind)
    if filters.unit:
        queryset = queryset.filter(oversight.unit_q(filters.unit))
    if filters.sender_unit:
        queryset = queryset.filter(oversight.sender_unit_q(organization, filters.sender_unit))
    if filters.handler:
        queryset = queryset.filter(_handler_q(filters.handler))
    if filters.q:
        queryset = queryset.filter(queries.search_q(filters.q))
    return queryset


# ── Struktur: göndərənin fakültəsi / kafedrası ──────────────────────────────


class UnitIndex:
    """Bir sorğu ilə təşkilatın fakültə və kafedraları; vahidin ``path``-ından ən yaxın fakültə / kafedra."""

    def __init__(self, organization):
        from django.apps import apps as django_apps

        from core.constants import OrgUnitType

        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        faculty_types = {OrgUnitType.FACULTY}
        chair_types = {OrgUnitType.CHAIR, OrgUnitType.DEPARTMENT}
        self.faculties, self.chairs = {}, {}
        rows = OrgUnit.objects.filter(organization=organization, unit_type__in=faculty_types | chair_types)
        for pk, name, unit_type in rows.values_list("id", "name", "unit_type"):
            (self.faculties if unit_type in faculty_types else self.chairs)[str(pk)] = name

    def resolve(self, path) -> tuple[str, str, str, str]:
        """``(fakültə_id, fakültə, kafedra_id, kafedra)`` — tapılmayan hissə boş sətirdir."""
        faculty = chair = ("", "")
        for part in reversed(str(path or "").split("/")):
            if not chair[0] and part in self.chairs:
                chair = (part, self.chairs[part])
            if not faculty[0] and part in self.faculties:
                faculty = (part, self.faculties[part])
        return (*faculty, *chair)


# ── Müddət ───────────────────────────────────────────────────────────────────


def hours_between(start, end) -> float | None:
    if not start or not end:
        return None
    return max(0.0, (end - start).total_seconds() / 3600)


def duration_label(hours) -> str:
    if hours is None:
        return "—"
    if hours < 1:
        return pgettext(CTX, "1 saatdan az")
    if hours < 48:
        return pgettext(CTX, "%(n)s saat") % {"n": int(round(hours))}
    return pgettext(CTX, "%(n)s gün") % {"n": f"{hours / 24:.1f}".replace(".", ",")}


# ── Cədvəl sətirləri ────────────────────────────────────────────────────────


def _person(user) -> str:
    if user is None:
        return ""
    return user.get_full_name().strip() or user.username


def _rows(organization, applications) -> list:
    index = UnitIndex(organization)
    now = timezone.now()
    today = timezone.localdate()
    # Lazy etiketlər sətrə çevrilir — Excel hüceyrəsi lazy obyekti qəbul etmir.
    families = {value: str(label) for value, label in SenderFamily.choices}
    statuses = {value: str(label) for value, label in ApplicationStatus.choices}
    base = reverse("accounts:profile")
    rows = []
    for item in applications:
        is_open = item.status in OPEN_STATUSES
        scope_path = getattr(item.sender_scope_unit, "path", "")
        faculty_id, faculty, chair_id, chair = index.resolve(scope_path)
        response_hours = hours_between(item.submitted_at, item.first_answer_at)
        finished = item.finished_at if item.status in FINISHED_STATUSES else None
        resolution_hours = hours_between(item.submitted_at, finished)
        waiting_hours = hours_between(item.submitted_at, now) if is_open else None
        overdue = (
            is_open
            and item.status != ApplicationStatus.WAITING_INFO
            and item.sla_due_on is not None
            and item.sla_due_on < today
        )
        rows.append(
            {
                "id": str(item.pk),
                "number": item.number,
                "url": f"{base}?section=applications&application={item.pk}",
                "kind": item.kind.label if item.kind_id else "",
                "subject": item.subject,
                "sender": _person(item.created_by),
                "sender_username": getattr(item.created_by, "username", ""),
                "family": item.sender_family,
                "family_label": families.get(item.sender_family, ""),
                "sender_unit": getattr(item.sender_scope_unit, "name", ""),
                "faculty": faculty,
                "chair": chair,
                "unit": getattr(item.current_unit, "name", ""),
                "scope_unit": getattr(item.current_scope_unit, "name", ""),
                "assigned": _person(item.assigned_to),
                "assigned_username": getattr(item.assigned_to, "username", ""),
                "status": item.status,
                "status_label": statuses.get(item.status, str(item.status)),
                "is_open": is_open,
                "is_answered": item.first_answer_at is not None,
                "is_overdue": overdue,
                "submitted_at": item.submitted_at,
                "sla_due_on": item.sla_due_on,
                "first_answer_at": item.first_answer_at,
                "finished_at": finished,
                "response_hours": response_hours,
                "response_label": duration_label(response_hours),
                "resolution_hours": resolution_hours,
                "resolution_label": duration_label(resolution_hours),
                "waiting_label": duration_label(waiting_hours),
                "_ids": (faculty_id, chair_id),
            }
        )
    return rows


def _ordered(queryset, filters):
    # Cavabsız / gecikən siyahısı ən uzun gözləyəndən başlayır — «kim nə vaxtdan cavabsızdır» oxunsun.
    if filters.state in (STATE_UNANSWERED, STATE_OVERDUE):
        return queryset.order_by("submitted_at", "number")
    return queryset.order_by("-submitted_at", "-number")


def _related(queryset):
    return queryset.select_related(
        "kind", "current_unit", "current_scope_unit", "created_by", "assigned_to", "sender_scope_unit"
    )


def page(organization, filters: Filters) -> dict:
    queryset = filtered_queryset(organization, filters)
    total = queryset.count()
    last_page = max(1, min(MAX_PAGE, (total + PAGE_SIZE - 1) // PAGE_SIZE))
    number = min(filters.page, last_page)
    start = (number - 1) * PAGE_SIZE
    items = list(_related(_ordered(queryset, filters))[start : start + PAGE_SIZE])
    return {
        "rows": _rows(organization, items),
        "total": total,
        "page": number,
        "first_index": start + 1 if total else 0,
        "last_index": start + len(items),
    }


def export_rows(organization, filters: Filters):
    items = list(_related(_ordered(filtered_queryset(organization, filters), filters))[: MAX_EXPORT_ROWS + 1])
    truncated = len(items) > MAX_EXPORT_ROWS
    return _rows(organization, items[:MAX_EXPORT_ROWS]), truncated


# ── Seçimlər ─────────────────────────────────────────────────────────────────


def state_options() -> list:
    return [
        {"value": STATE_OPEN, "label": pgettext(CTX, "Açıq")},
        {"value": STATE_UNANSWERED, "label": pgettext(CTX, "Cavabsız (heç cavab verilməyib)")},
        {"value": STATE_OVERDUE, "label": pgettext(CTX, "Müddəti keçmiş")},
        {"value": STATE_CLOSED, "label": pgettext(CTX, "Bağlı (həll / rədd / ləğv)")},
    ]


def family_options() -> list:
    return [{"value": value, "label": str(label)} for value, label in SenderFamily.choices]


def kind_options(organization) -> list:
    rows = ApplicationKind.objects.filter(organization=organization).order_by("label")
    return [{"value": str(pk), "label": label} for pk, label in rows.values_list("id", "label")]


def unit_options(organization) -> list:
    rows = ApplicationUnit.objects.filter(organization=organization).order_by("name")
    return [{"value": code, "label": name} for code, name in rows.values_list("code", "name")]


def sender_unit_options(organization) -> list:
    """Fakültə / kafedra / mərkəz — düz siyahı, qrup adı ön şəkilçi kimi («Fakültələr · …»)."""
    options = []
    for group in oversight.unit_option_groups(organization):
        options.extend({"value": unit["id"], "label": f"{group['label']} · {unit['name']}"} for unit in group["units"])
    return options


__all__ = [
    "ANSWER_KINDS",
    "CTX",
    "FINISHED_STATUSES",
    "Filters",
    "MAX_EXPORT_ROWS",
    "PAGE_SIZE",
    "PREFIX",
    "STATES",
    "STATE_CLOSED",
    "STATE_OPEN",
    "STATE_OVERDUE",
    "STATE_UNANSWERED",
    "UnitIndex",
    "academic_year_start",
    "annotated",
    "duration_label",
    "export_rows",
    "family_options",
    "filtered_queryset",
    "hours_between",
    "kind_options",
    "page",
    "parse_filters",
    "sender_unit_options",
    "state_options",
    "unit_options",
]
