"""«Ayın tələbə işi» — tələbələr istifadəçi zallarındakı təsdiqlənmiş tələbə işinə səs verir.

* Ayda bir səs (Bakı vaxtı), ay bitənə qədər dəyişmək olar; öz işinə səs yoxdur.
* Səslərin sayı cari ay üçün heç kimə verilmir. Qalib keçən ayın səslərindən sorğu anında hesablanır (cron yoxdur):
  ən azı ``MIN_VOTES`` səs, bərabərlikdə hamısı. Bağlanmış və ya təsdiqi götürülmüş iş qalib kimi görünmür.
* Səs verənin kimliyi heç bir cavabda yoxdur; audit qeydi hansı işə səs verildiyini yazmır.
* Xatirə görünüşlü zalda səsvermə yoxdur.
"""

from __future__ import annotations

from datetime import date, timedelta
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Count
from django.utils import timezone
from django.utils.translation import pgettext

from apps.organizations.models import Membership
from core.constants import AuditAction

from ..models.exhibition import Exhibition, ExhibitionWork
from ..models.exhibition_social import ExhibitionVote
from ..race.players import NEUTRAL_ROLES, STUDENT_ROLES
from . import service
from .service import CTX, Refused, Status, Viewer

MIN_VOTES = 3
BAKU = ZoneInfo("Asia/Baku")


def month_of(moment=None) -> date:
    return timezone.localtime(moment or timezone.now(), BAKU).date().replace(day=1)


def _previous(month: date) -> date:
    return (month - timedelta(days=1)).replace(day=1)


def _students(organization):
    """Tələbələrin id-ləri: heyət rolu da olan istifadəçi tələbə sayılmır (yarışla eyni qayda)."""
    rows = Membership.objects.filter(organization=organization, is_active=True)
    staff = rows.exclude(role__name__in=STUDENT_ROLES | NEUTRAL_ROLES).values("user")
    return rows.filter(role__name__in=STUDENT_ROLES).exclude(user__in=staff).values("user")


def _on_the_wall(organization):
    """Hamının gördüyü işlər: təsdiqlənib, zal açıq və təsdiqlidir."""
    return ExhibitionWork.objects.filter(
        organization=organization,
        status=Status.APPROVED,
        exhibition__is_open=True,
        exhibition__is_approved=True,
        exhibition__is_archived=False,
    ).exclude(exhibition__theme=Exhibition.Theme.MEMORIAL)


def can_vote(viewer: Viewer) -> bool:
    if viewer.organization is None or viewer.read_only:
        return False
    return _students(viewer.organization).filter(user=viewer.user).exists()


def votable(viewer: Viewer, hall_pk) -> list[str]:
    """Zalın səs verilə bilən işləri (istifadəçinin öz işi daxil deyil)."""
    if not can_vote(viewer):
        return []
    rows = _on_the_wall(viewer.organization).filter(exhibition=hall_pk, submitted_by__in=_students(viewer.organization))
    return [str(pk) for pk in rows.exclude(submitted_by=viewer.user).values_list("pk", flat=True)]


def _mine(viewer: Viewer, month: date) -> dict | None:
    """İstifadəçinin öz səsi. Başqasının adından baxanda verilmir: səs məxfidir."""
    if viewer.read_only:
        return None
    row = ExhibitionVote.objects.filter(organization=viewer.organization, user=viewer.user, month=month).first()
    if row is None:
        return None
    work = _on_the_wall(viewer.organization).filter(pk=row.work_id).first()
    return {"work": str(work.pk), "title": work.title} if work else {"work": "", "title": ""}


def winner(viewer: Viewer) -> dict | None:
    """Keçən ayın qalibi (bərabərlikdə qalibləri); səs azdırsa ``None``."""
    if viewer.organization is None:
        return None
    month = _previous(month_of())
    rows = ExhibitionVote.objects.filter(
        organization=viewer.organization, month=month, work__in=_on_the_wall(viewer.organization)
    )
    counts = list(
        rows.values("work").annotate(total=Count("pk")).filter(total__gte=MIN_VOTES).order_by("-total", "work")
    )
    if not counts:
        return None
    top = counts[0]["total"]
    best = [row["work"] for row in counts if row["total"] == top]
    works = ExhibitionWork.objects.filter(organization=viewer.organization, pk__in=best).select_related("exhibition")
    return {
        "month": f"{month:%Y-%m}",
        "votes": top,
        "works": [_winner_data(work) for work in works.order_by("title", "pk")],
    }


def _winner_data(work: ExhibitionWork) -> dict:
    return {
        "id": str(work.pk),
        "title": work.title,
        "author": work.author,
        "technique": work.technique,
        "year": work.year,
        "ratio": round(work.image_height / max(1, work.image_width), 4),
        "version": int(work.updated_at.timestamp()),
        "hall": str(work.exhibition_id),
        "hall_title": work.exhibition.title,
    }


def state(viewer: Viewer) -> dict:
    month = month_of()
    allowed = can_vote(viewer)
    return {
        "month": f"{month:%Y-%m}",
        "can_vote": allowed,
        "mine": _mine(viewer, month) if allowed else None,
        "winner": winner(viewer),
    }


def cast(viewer: Viewer, work_pk) -> dict:
    if viewer.read_only:
        raise Refused(pgettext(CTX, "Başqa istifadəçinin adından baxarkən səs vermək olmur."), 403)
    if not can_vote(viewer):
        raise Refused(pgettext(CTX, "Yalnız tələbələr səs verə bilər."), 403)
    work = None
    if service.is_uuid(work_pk):
        rows = _on_the_wall(viewer.organization).filter(submitted_by__in=_students(viewer.organization))
        work = rows.filter(pk=work_pk).first()
    if work is None:
        raise Refused(pgettext(CTX, "Bu işə səs vermək olmur: yalnız divardakı tələbə işləri seçilir."), 404)
    if work.submitted_by_id == viewer.user.pk:
        raise Refused(pgettext(CTX, "Öz işinizə səs vermək olmur."), 403)
    month = month_of()
    with transaction.atomic():
        # Paralel sorğuda ikinci sətir yarana bilməz: unikal məhdudiyyət, sonra kilidli yeniləmə.
        vote, created = ExhibitionVote.objects.select_for_update().get_or_create(
            organization=viewer.organization, user=viewer.user, month=month, defaults={"work": work}
        )
        if not created and vote.work_id != work.pk:
            vote.work = work
            vote.save(update_fields=["work", "updated_at"])
        elif not created:
            return {"work": str(work.pk), "title": work.title}
        action = AuditAction.CREATE if created else AuditAction.UPDATE
        service._audit(viewer, action, vote, month=f"{month:%Y-%m}")
    return {"work": str(work.pk), "title": work.title}


__all__ = ["MIN_VOTES", "can_vote", "cast", "month_of", "state", "votable", "winner"]
