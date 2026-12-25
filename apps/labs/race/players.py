"""Kim yarışır: tələbənin tanınması, qrupu, yarışa qoşulma, ləqəb və moderasiya.

İştirak könüllüdür: qoşulmayan tələbənin xalı yığılır, amma onu özündən başqa heç kim görmür. Heyət yarışmır.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.translation import pgettext

from apps.notifications.public import create_notification
from apps.organizations.models import Membership
from apps.organizations.public import create_audit_log, resolve_ancestor
from apps.registrar.public import active_student_group
from core.constants import AuditAction, OrgUnitType

from ..exhibition.service import Refused, Viewer
from ..models.race import NICKNAME_MAX, RacePlayer
from .catalog import CTX

STUDENT_ROLES = {"student", "lead_student"}
#: Rolu olsa da heyət sayılmayanlar.
NEUTRAL_ROLES = {"member", "alumni"}
WHO_TTL = 1800
NICKNAME_MIN = 3
#: Rəsmi şəxs təəssüratı yaradan və ya kobud ləqəblər; qalanını moderator sıfırlayır.
RESERVED = (
    "admin",
    "administrator",
    "moderator",
    "rektor",
    "prorektor",
    "dekan",
    "müəllim",
    "muellim",
    "imtahan mərkəzi",
    "wcu",
    "rim",
    "rəsmi",
    "sistem",
)
ROOT_WORDS = ("rektor", "dekan", "admin", "müəllim", "muellim")


@dataclass(frozen=True)
class Who:
    """Bir istifadəçinin yarışdakı yeri (keşlənir): tələbədirmi, qrupu və fakültəsi."""

    student: bool = False
    group_id: str = ""
    group: str = ""
    faculty_id: str = ""
    faculty: str = ""


def who(user, organization) -> Who:
    if organization is None or not getattr(user, "is_authenticated", False):
        return Who()
    key = f"labs:race:who:{organization.pk}:{user.pk}"
    cached = cache.get(key)
    if cached is not None:
        return Who(**cached)
    found = _lookup(user, organization)
    cache.set(key, found.__dict__, WHO_TTL)
    return found


def _lookup(user, organization) -> Who:
    roles = set(
        Membership.objects.filter(user=user, organization=organization, is_active=True).values_list(
            "role__name", flat=True
        )
    )
    if not roles & STUDENT_ROLES or roles - STUDENT_ROLES - NEUTRAL_ROLES:
        return Who()
    group = active_student_group(user, organization)
    if group is None:
        return Who(student=True)
    faculty = resolve_ancestor(group, OrgUnitType.FACULTY)
    return Who(
        True,
        str(group.pk),
        group.name,
        str(faculty.pk) if faculty else "",
        faculty.name if faculty else "",
    )


def locked_player(user, organization, person: Who) -> RacePlayer:
    """Oyunçunun sətri kilidlə; çağıran ``transaction.atomic`` içindədir. Qrup dəyişibsə təzələnir."""
    row, _created = RacePlayer.objects.get_or_create(
        organization=organization,
        user=user,
        defaults={"group_id": person.group_id or None, "faculty_id": person.faculty_id or None},
    )
    player = RacePlayer.objects.select_for_update().get(pk=row.pk)
    if (str(player.group_id or ""), str(player.faculty_id or "")) != (person.group_id, person.faculty_id):
        player.group_id, player.faculty_id = person.group_id or None, person.faculty_id or None
        player.save(update_fields=["group", "faculty", "updated_at"])
    return player


def find_player(user, organization) -> RacePlayer | None:
    if organization is None:
        return None
    return RacePlayer.objects.filter(organization=organization, user=user).select_related("user").first()


# ── görünən ad ───────────────────────────────────────────────────────────
def shown_name(player: RacePlayer) -> str:
    if player.display == RacePlayer.Display.NICK:
        return player.nickname or pgettext(CTX, "Adsız iştirakçı")
    return player.user.get_full_name() or pgettext(CTX, "Adsız iştirakçı")


def _fold(text: str) -> str:
    """Böyük-kiçik hərf və «ı/i» fərqi olmadan müqayisə üçün («RIM», «Rim», «rım» eynidir)."""
    return text.replace("İ", "i").replace("I", "i").lower().replace("ı", "i")


def clean_nickname(value) -> str:
    name = " ".join(str(value or "").replace("\x00", "").split())
    if not NICKNAME_MIN <= len(name) <= NICKNAME_MAX:
        raise Refused(pgettext(CTX, "Ləqəb 3–20 işarə olmalıdır."))
    if not all(ch.isalnum() or ch in " _-." for ch in name) or not any(ch.isalpha() for ch in name):
        raise Refused(pgettext(CTX, "Ləqəbdə yalnız hərf, rəqəm, boşluq, nöqtə, defis və alt xətt ola bilər."))
    folded = _fold(name)
    padded = f" {' '.join(re.split(r'[ _.-]+', folded))} "
    if any(f" {_fold(word)} " in padded for word in RESERVED) or any(_fold(word) in folded for word in ROOT_WORDS):
        raise Refused(pgettext(CTX, "Bu ləqəb rəsmi şəxsi xatırladır. Başqasını seçin."))
    return name


# ── görünmə versiyası: qoşulma / çıxma / ləqəb dərhal bütün siyahılara təsir edir ─────
def board_version(organization_id) -> int:
    return cache.get(f"labs:race:v:{organization_id}") or 0


def bump_board(organization_id) -> None:
    transaction.on_commit(lambda: cache.set(f"labs:race:v:{organization_id}", time.time_ns(), None))


def join(user, organization, data: dict) -> RacePlayer:
    """Yarışa qoşulmaq və ya görünüşü dəyişmək — yalnız istifadəçinin öz istəyi ilə."""
    person = who(user, organization)
    if not person.student:
        raise Refused(pgettext(CTX, "Yarışda yalnız tələbələr iştirak edir."), 403)
    display = data.get("display")
    if display not in RacePlayer.Display.values:
        raise Refused(pgettext(CTX, "Reytinqdə necə görünmək istədiyinizi seçin."))
    nickname = clean_nickname(data.get("nickname")) if display == RacePlayer.Display.NICK else None
    try:
        with transaction.atomic():
            player = locked_player(user, organization, person)
            before = (player.joined_at is not None, player.display, player.nickname)
            player.display = display
            if nickname is not None:
                player.nickname = nickname
            player.joined_at = player.joined_at or timezone.now()
            player.save(update_fields=["display", "nickname", "joined_at", "updated_at"])
    except IntegrityError:
        raise Refused(pgettext(CTX, "Bu ləqəb tutulub. Başqasını seçin.")) from None
    if before != (True, player.display, player.nickname):  # dəyişiklik yoxdursa hamının siyahısı köhnəlmir
        bump_board(organization.pk)
    player.user = user
    return player


def leave(user, organization) -> None:
    """Reytinqdən çıxmaq: xal qalır, ad heç bir siyahıda görünmür."""
    joined = RacePlayer.objects.filter(organization=organization, user=user, joined_at__isnull=False)
    if joined.update(joined_at=None, updated_at=timezone.now()):
        bump_board(organization.pk)


def reset_nickname(viewer: Viewer, player_id) -> None:
    """Moderator uyğunsuz ləqəbi silir; tələbə yenisini seçənədək «Adsız iştirakçı» görünür (tam ad AÇILMIR)."""
    if not viewer.holds_key:
        raise Refused(pgettext(CTX, "Ləqəbi sıfırlamaq icazəniz yoxdur."), 403)
    with transaction.atomic():
        player = (
            RacePlayer.objects.select_for_update(of=("self",))
            .filter(organization=viewer.organization, pk=player_id, joined_at__isnull=False)
            .select_related("user")
            .first()
        )
        if player is None or not player.nickname:
            raise Refused(pgettext(CTX, "Belə ləqəb yoxdur."), 404)
        old, player.nickname = player.nickname, ""
        player.save(update_fields=["nickname", "updated_at"])
        create_audit_log(
            viewer.user,
            viewer.organization,
            AuditAction.UPDATE,
            resource_type="RacePlayer",
            resource_id=str(player.pk),
            resource_repr=old,
            old_values={"nickname": old},
            new_values={"nickname": ""},
            request=viewer.request,
        )
        create_notification(
            recipient=player.user,
            title=pgettext(CTX, "Yarışdakı ləqəbiniz silindi"),
            message=pgettext(CTX, "Laboratoriya yarışında seçdiyiniz ləqəb uyğun sayılmadı. Yeni ləqəb seçin."),
            link="/accounts/profile/lab/",
            organization=viewer.organization,
        )
    bump_board(viewer.organization.pk)


__all__ = [
    "Refused",
    "Viewer",
    "Who",
    "board_version",
    "clean_nickname",
    "find_player",
    "join",
    "leave",
    "locked_player",
    "reset_nickname",
    "shown_name",
    "who",
]
