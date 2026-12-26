"""«Sərbəst otaq» — hamının birlikdə rənglədiyi və yazdığı divar (sahib 2026-12-27).

* Yazı təsdiq gözləmədən görünür, ona görə söz süzgəci (``word_guard``) serverdə məcburidir; brauzerə güvənilmir.
* Müəllif adını yalnız moderator görür: mövcud sərgi təsdiqi səlahiyyəti (``Viewer.is_approver``), yeni rol yoxdur.
  Divar bütün təşkilatındır, ona görə moderatorun bölməsi yoxlanmır.
* Üç fərqli şikayət yazını moderator baxana qədər gizlədir; moderator qaytarıbsa, şikayət daha gizlətmir.
* Heç nə bazadan silinmir: silinmiş, gizlədilmiş və rədd edilmiş hərəkət jurnalda qalır. Audit qeydində mətn yoxdur.
* Hər həftə (Bakı vaxtı) yeni təmiz divar; köhnə həftəyə yalnız baxmaq olar.
"""

from __future__ import annotations

import math
from datetime import date, timedelta
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Count, Max
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from django.utils.translation import pgettext

from core import runtime_settings
from core.constants import AuditAction
from core.runtime_settings_labs import KEY_FREE_WALL_ENABLED

from ..models.free_wall import WALL_TEXT_MAX, FreeWallMark, FreeWallReport, FreeWallRoom
from . import service, word_guard
from .service import CTX, Refused, Viewer
from .word_guard import Reason

Kind, State = FreeWallMark.Kind, FreeWallMark.State
COLORS = ("red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "white", "black")
SIZES = ("small", "medium", "large")
LOOKS = ("marker", "spray", "chalk")
#: Divarda görünən son hərəkətlər: cavab ~60 KB-dan böyümür, canvas bir kadra çəkilir.
MAX_SPLASHES, MAX_TEXTS = 250, 120
WEEKS_SHOWN = 12
REPORTS_TO_HIDE = 3
JOURNAL_PAGE = 50
BAKU = ZoneInfo("Asia/Baku")


class Blocked(Refused):
    """Süzgəcdən keçməyən yazı; ``reason`` yalnız növdür, tutulan söz deyilmir."""

    def __init__(self, reason: str):
        super().__init__(_reason_text(reason), 422)
        self.reason = reason


def _reason_text(reason: str) -> str:
    if reason == Reason.CARE:
        return pgettext(
            CTX,
            "Deyəsən, sizə indi çətindir. Tək qalmayın: yaxın bir adama deyin, universitetin psixoloquna və ya "
            "dekanlığınıza müraciət edin. Təhlükə varsa, dərhal təcili yardım çağırın. Bu yazı divara çıxmadı.",
        )
    return {
        Reason.INSULT: pgettext(CTX, "Yazıda söyüş və ya təhqir var. Başqa sözlərlə yazın."),
        Reason.HATE: pgettext(CTX, "Yazıda insanları milləti, dini və ya cinsinə görə alçaldan söz var."),
        Reason.VIOLENCE: pgettext(CTX, "Yazıda hədə və ya zorakılığa çağırış var."),
        Reason.LINK: pgettext(CTX, "Divara keçid (link) yazmaq olmaz."),
        Reason.CONTACT: pgettext(CTX, "Divara telefon, e-poçt və ya hesab adı yazmaq olmaz."),
        Reason.PERSONAL: pgettext(CTX, "Yazı FİN və ya kart nömrəsinə oxşayır. Şəxsi məlumat yazmaq olmaz."),
    }[reason]


def _missing() -> Refused:
    return Refused(pgettext(CTX, "Bu yazı artıq divarda yoxdur."), 404)


def _no_right() -> Refused:
    return Refused(pgettext(CTX, "Bunu yalnız moderator edə bilər."), 403)


def week_of(moment=None) -> date:
    today = timezone.localtime(moment or timezone.now(), BAKU).date()
    return today - timedelta(days=today.weekday())


def is_moderator(viewer: Viewer) -> bool:
    return viewer.organization is not None and not viewer.read_only and viewer.is_approver


def _marks(viewer: Viewer):
    return FreeWallMark.objects.filter(organization=viewer.organization)


def is_closed(viewer: Viewer) -> bool:
    return FreeWallRoom.objects.filter(organization=viewer.organization, is_closed=True).exists()


def _check_switch() -> None:
    if not runtime_settings.get_bool(KEY_FREE_WALL_ENABLED):
        raise Refused(pgettext(CTX, "Sərbəst otaq hazırda bağlıdır."), 403)


def _check_open(viewer: Viewer) -> None:
    """Bağlı otağa yalnız moderator baxır; yazmaq isə bağlı otaqda heç kimə olmaz."""
    _check_switch()
    if is_closed(viewer):
        raise Refused(pgettext(CTX, "Sərbəst otaq hazırda bağlıdır."), 403)


# ── baxış ────────────────────────────────────────────────────────────────
def _mark_data(viewer: Viewer, mark: FreeWallMark, moderator: bool) -> dict:
    data = {"id": str(mark.pk), "kind": mark.kind, "color": mark.color, "size": mark.size}
    data |= {"x": round(mark.x, 4), "y": round(mark.y, 4)}
    if mark.kind == Kind.TEXT:
        data |= {"look": mark.look, "text": mark.text, "mine": mark.author_id == viewer.user.pk}
    if moderator:
        data["author"] = _name(mark)
    return data


def _name(mark: FreeWallMark) -> str:
    return (mark.author.get_full_name() or mark.author.get_username()) if mark.author else ""


def _week(value) -> date:
    current = week_of()
    if not value:
        return current
    try:
        week = parse_date(str(value))
    except ValueError:
        week = None
    if week is None or week.weekday() or week > current:
        raise Refused(pgettext(CTX, "Belə həftə yoxdur."), 404)
    return week


def _version(viewer: Viewer, week: date, closed: bool) -> str:
    row = _marks(viewer).filter(week=week, state=State.VISIBLE).aggregate(last=Max("updated_at"), total=Count("pk"))
    last = row["last"].timestamp() if row["last"] else 0
    return f"{week:%Y%m%d}-{row['total']}-{last:.6f}-{int(closed)}"


def wall(viewer: Viewer, week=None, version: str = "") -> dict:
    """Divarın vəziyyəti; brauzerdəki versiya köhnəlməyibsə cavab bir sətirdir."""
    _check_switch()
    moderator, closed, week = is_moderator(viewer), is_closed(viewer), _week(week)
    if closed and not moderator:
        return {"closed": True, "moderator": False, "marks": []}
    now = _version(viewer, week, closed)
    if version and version == now:
        return {"unchanged": True, "version": now}
    rows = _marks(viewer).filter(week=week, state=State.VISIBLE).order_by("-created_at")
    if moderator:
        rows = rows.select_related("author")
    splashes = list(rows.filter(kind=Kind.SPLASH)[:MAX_SPLASHES])
    texts = list(rows.filter(kind=Kind.TEXT)[:MAX_TEXTS])
    current = week_of()
    weeks = _marks(viewer).filter(state=State.VISIBLE).order_by("-week").values_list("week", flat=True).distinct()
    return {
        "version": now,
        "closed": closed,
        "moderator": moderator,
        "can_write": not viewer.read_only and not closed and week == current,
        "week": week.isoformat(),
        "weeks": sorted({current.isoformat(), *(day.isoformat() for day in weeks[:WEEKS_SHOWN])}, reverse=True),
        "marks": [_mark_data(viewer, mark, moderator) for mark in [*reversed(splashes), *reversed(texts)]],
    }


# ── hərəkət ──────────────────────────────────────────────────────────────
def _choice(value, allowed: tuple[str, ...]) -> str:
    if not isinstance(value, str) or value not in allowed:
        raise Refused(pgettext(CTX, "Rəngi və ölçünü siyahıdan seçin."))
    return value


def _place(value) -> float:
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
        or not 0 <= value <= 1
    ):
        raise Refused(pgettext(CTX, "Divarda yer seçin."))
    return float(value)


def _raw_text(value) -> str:
    text = word_guard.clean(value) if isinstance(value, str) else ""
    if not text:
        raise Refused(pgettext(CTX, "Yazını daxil edin."))
    if len(text) > WALL_TEXT_MAX:
        raise Refused(pgettext(CTX, "Yazı ən çox 80 simvol ola bilər."))
    return text


def add_mark(viewer: Viewer, data: dict) -> dict:
    _check_open(viewer)
    kind = _choice(data.get("kind"), tuple(Kind.values))
    mark = FreeWallMark(
        organization=viewer.organization,
        author=viewer.user,
        week=week_of(),
        kind=kind,
        color=_choice(data.get("color"), COLORS),
        size=_choice(data.get("size"), SIZES),
        x=_place(data.get("x")),
        y=_place(data.get("y")),
    )
    if kind == Kind.TEXT:
        mark.look = _choice(data.get("look"), LOOKS)
        mark.text = _raw_text(data.get("text"))
        verdict = word_guard.check(mark.text)
        if not verdict.ok:
            _keep_rejected(viewer, mark, verdict.reason)
            raise Blocked(verdict.reason)
    mark.save()
    return _mark_data(viewer, mark, False)


def _keep_rejected(viewer: Viewer, mark: FreeWallMark, reason: str) -> None:
    mark.state, mark.reason = State.REJECTED, reason
    if reason in (Reason.CONTACT, Reason.PERSONAL):
        mark.text = word_guard.masked(mark.text)
    mark.save()
    service._audit(viewer, AuditAction.DENY, mark, reason=reason)


def _locked(viewer: Viewer, pk) -> FreeWallMark:
    mark = _marks(viewer).select_for_update().filter(pk=pk).first()
    if mark is None:
        raise _missing()
    return mark


def report(viewer: Viewer, pk) -> dict:
    """Şikayət. Yazının gizlənib-gizlənmədiyi şikayətçiyə deyilmir."""
    _check_open(viewer)
    with transaction.atomic():
        mark = _locked(viewer, pk)
        if mark.state != State.VISIBLE or mark.kind != Kind.TEXT:
            raise _missing()
        if mark.author_id == viewer.user.pk:
            raise Refused(pgettext(CTX, "Öz yazınızdan şikayət etmək olmur, onu silə bilərsiniz."))
        _row, created = FreeWallReport.objects.get_or_create(
            organization=viewer.organization, mark=mark, user=viewer.user
        )
        if created and mark.reviewed_at is None and mark.reports.count() >= REPORTS_TO_HIDE:
            mark.state = State.REPORTED
            mark.save(update_fields=["state", "updated_at"])
            service._audit(viewer, AuditAction.UPDATE, mark, state=mark.state, reports=REPORTS_TO_HIDE)
    return {}


def remove_own(viewer: Viewer, pk) -> dict:
    """Müəllif öz yazısını divardan götürür; jurnalda qalır. Bağlı otaqda da olar."""
    with transaction.atomic():
        mark = _locked(viewer, pk)
        if mark.author_id != viewer.user.pk or mark.kind != Kind.TEXT:
            raise _missing()
        if mark.state not in (State.VISIBLE, State.REPORTED):
            raise _missing()
        mark.state = State.REMOVED
        mark.save(update_fields=["state", "updated_at"])
        service._audit(viewer, AuditAction.DELETE, mark, state=mark.state)
    return {}


# ── moderator ────────────────────────────────────────────────────────────
def moderate(viewer: Viewer, pk, action) -> dict:
    if not is_moderator(viewer):
        raise _no_right()
    with transaction.atomic():
        mark = _locked(viewer, pk)
        if action == "hide_all":
            return {"hidden": _hide_all(viewer, mark)}
        moves = {
            "hide": ((State.VISIBLE, State.REPORTED), State.HIDDEN),
            "show": ((State.HIDDEN, State.REPORTED), State.VISIBLE),
        }
        if action not in moves:
            raise Refused(pgettext(CTX, "Qərarı seçin."))
        before, after = moves[action]
        if mark.state not in before:
            raise Refused(pgettext(CTX, "Bu hərəkətin vəziyyəti artıq dəyişib. Jurnalı yeniləyin."), 409)
        mark.state, mark.reviewed_at = after, timezone.now()
        mark.save(update_fields=["state", "reviewed_at", "updated_at"])
        service._audit(viewer, AuditAction.UPDATE, mark, state=after)
    return {"state": after}


def _hide_all(viewer: Viewer, mark: FreeWallMark) -> int:
    """Bu müəllifin divarlardakı bütün hərəkətləri (keçən həftələr də)."""
    if mark.author_id is None:
        raise _missing()
    now = timezone.now()
    rows = _marks(viewer).filter(author=mark.author_id, state__in=(State.VISIBLE, State.REPORTED))
    total = rows.update(state=State.HIDDEN, reviewed_at=now, updated_at=now)
    service._audit(viewer, AuditAction.UPDATE, mark, state=State.HIDDEN, author=str(mark.author_id), total=total)
    return total


def set_closed(viewer: Viewer, closed) -> dict:
    if not is_moderator(viewer):
        raise _no_right()
    if not isinstance(closed, bool):
        raise Refused(pgettext(CTX, "Qərarı seçin."))
    with transaction.atomic():
        room, _created = FreeWallRoom.objects.get_or_create(organization=viewer.organization)
        room.is_closed, room.closed_by = closed, viewer.user if closed else None
        room.save()
        service._audit(viewer, AuditAction.UPDATE, room, is_closed=closed)
    return {"closed": closed}


FILTERS = {
    "all": {},
    "reported": {"state": State.REPORTED},
    "rejected": {"state": State.REJECTED},
    "hidden": {"state": State.HIDDEN},
    "care": {"reason": Reason.CARE},
}


def journal(viewer: Viewer, kind: str = "all", before: str = "") -> dict:
    """Kim, nə vaxt, nə edib — rədd edilən cəhdlər də. Yalnız moderatora."""
    if not is_moderator(viewer):
        raise _no_right()
    rows = _marks(viewer).filter(**FILTERS.get(kind, {})).select_related("author")
    if before:
        try:
            moment = parse_datetime(before)
        except ValueError:
            moment = None
        if moment is None or timezone.is_naive(moment):
            raise Refused(pgettext(CTX, "Sorğu oxunmadı."))
        rows = rows.filter(created_at__lt=moment)
    page = list(rows.annotate(reported=Count("reports")).order_by("-created_at")[: JOURNAL_PAGE + 1])
    care = _marks(viewer).filter(reason=Reason.CARE, created_at__gte=timezone.now() - timedelta(days=14)).count()
    return {
        "rows": [
            {
                "id": str(row.pk),
                "at": row.created_at.isoformat(),
                "author": _name(row),
                "kind": row.kind,
                "color": row.color,
                "text": row.text,
                "state": row.state,
                "reason": row.reason,
                "reports": row.reported,
            }
            for row in page[:JOURNAL_PAGE]
        ],
        "more": len(page) > JOURNAL_PAGE,
        "care": care,
        "closed": is_closed(viewer),
    }


__all__ = [
    "Blocked",
    "COLORS",
    "LOOKS",
    "SIZES",
    "add_mark",
    "journal",
    "moderate",
    "remove_own",
    "report",
    "set_closed",
    "wall",
    "week_of",
]
