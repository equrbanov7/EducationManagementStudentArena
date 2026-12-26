"""Yolkanın əməlləri: səhnə (arzusuz), öz oyuncağım, asmaq / götürmək, ulduz və RİM rəhbəri üçün arzular.

MƏXFİLİK. Səhnə sorğusu ``wish`` sütununu ümumiyyətlə YÜKLƏMİR (``values_list``): brauzerə yalnız yer, növ, rəng və
asanın adı gedir (adı hamı görür). Arzu üç yerdə oxunur: :func:`mine` (müəllif), :func:`wishes` (adlarla — yalnız RİM
rəhbəri; icazəni çağıran view ``access.can_read_wishes`` ilə yoxlayır) və :func:`public_wishes` (hamı üçün, ADSIZ).
Audit jurnalına arzu yazılmır.
"""

from __future__ import annotations

import uuid
from decimal import Decimal

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils.translation import pgettext

from apps.registrar.public import student_averages
from core.moderation.detector import contains_profanity

from ..exhibition.service import Refused
from ..models.yolka import GRID, WISH_MAX, YolkaOrnament, YolkaStar
from ..race.players import who
from . import rules

CTX = rules.CTX
#: Ana səhifədəki kiçik yolkada çəkilən ən yeni oyuncaqların sayı; ümumi say ayrıca göstərilir.
TEASER_LIMIT = 160
#: Böyük yolkada çəkilən oyuncaqların yuxarı həddi (ən yeniləri).
SCENE_LIMIT = 15000
SCENE_TTL = 120
AVERAGES_TTL = 1800
WISH_PAGE = 50


# ── ortalama ───────────────────────────────────────────────────────────────────────────────────────────────────
def averages(organization) -> dict:
    """``{"scores": {tələbə_id: (ÜMG, kredit)}, "complete": bool}`` — yarım saat keşlənir (dəstlər böyükdür)."""
    key = f"labs:yolka:avg:{organization.pk}"
    table = cache.get(key)
    if table is None:
        table = student_averages(organization)
        cache.set(key, table, AVERAGES_TTL)
    return table


def profile(user, organization) -> dict:
    """İstifadəçinin yolkadakı yeri: tələbədirmi, ortalaması, aça bildiyi oyuncaqlar və ulduza haqqı."""
    student = who(user, organization).student
    average, leader = None, False
    if student:
        table = averages(organization)
        score = table["scores"].get(str(user.pk))
        average = score[0] if score else None
        leader = bool(table["complete"]) and str(user.pk) in rules.leaders(table["scores"])
    return {
        "student": student,
        "average": average,
        "kinds": rules.allowed_kinds(student=student, average=average),
        "leader": leader,
    }


# ── səhnə ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _scene_key(organization, season, limit) -> str:
    return f"labs:yolka:scene:{organization.pk}:{season}:{limit}"


def _forget(organization, season) -> None:
    cache.delete_many([_scene_key(organization, season, limit) for limit in (TEASER_LIMIT, SCENE_LIMIT)])


def _star(organization, season) -> dict | None:
    row = YolkaStar.objects.filter(organization=organization, season=season).select_related("user").first()
    if row is None:
        return None
    return {
        "name": row.user.get_full_name() or row.user.username,
        "group": who(row.user, organization).group,
        "average": f"{row.average:.2f}",
        "mine_id": str(row.user_id),
    }


def scene(organization, season, limit=SCENE_LIMIT) -> dict:
    """``{"items": [[x, y, növ, rəng, ad], …], "total": n, "star": {...} | None}`` — ən yenisi əvvəldə; qısa keşlənir.

    Oyuncağı kimin asdığını HAMI görür (sahib 2026-12-25). Arzu burada YOXDUR.
    """
    key = _scene_key(organization, season, limit)
    data = cache.get(key)
    if data is None:
        rows = YolkaOrnament.objects.filter(organization=organization, season=season)
        kinds = {name: index for index, name in enumerate(rules.KINDS)}
        colors = {name: index for index, name in enumerate(rules.COLORS)}
        fields = ("x", "y", "kind", "color", "user__first_name", "user__last_name")
        found = list(rows.order_by("-created_at").values_list(*fields)[:limit])
        items = [
            [x, y, kinds[kind], colors[color], f"{first} {last}".strip()]
            for x, y, kind, color, first, last in found
            if kind in kinds and color in colors
        ]
        # Hamısı sığıbsa say məlumdur — ana səhifədə artıq sorğu getmir.
        total = len(found) if len(found) < limit else rows.count()
        data = {"items": items, "total": total, "star": _star(organization, season)}
        cache.set(key, data, SCENE_TTL)
    return data


def public_star(star: dict | None, user) -> dict | None:
    """Ulduzun brauzerə gedən forması: kim taxıb (ad, qrup, ortalama) və «mənimdir» bayrağı — id getmir."""
    if star is None:
        return None
    return {key: star[key] for key in ("name", "group", "average")} | {"mine": star["mine_id"] == str(user.pk)}


def mine(user, organization, season, *, with_wish: bool) -> dict | None:
    row = YolkaOrnament.objects.filter(organization=organization, season=season, user=user).first()
    if row is None:
        return None
    data = {"kind": row.kind, "color": row.color, "x": row.x, "y": row.y}
    data.update(has_wish=bool(row.wish), wish_shared=row.wish_shared, wish_hidden=row.wish_hidden)
    if with_wish:
        data["wish"] = row.wish
    return data


# ── asmaq / götürmək ───────────────────────────────────────────────────────────────────────────────────────────
def _whole(value) -> int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return int(round(value)) if 0 <= value <= GRID else None


def clean_wish(value) -> str:
    text = " ".join(str(value or "").replace("\x00", "").split())
    if len(text) > WISH_MAX:
        raise Refused(pgettext(CTX, "Arzu çox uzundur: ən çoxu %(max)s işarə yazın.") % {"max": WISH_MAX})
    return text


def clean(user, organization, data: dict) -> dict:
    """Brauzerdən gələn oyuncaq — növ pilləyə, yer yolkanın üstünə uyğun olmalıdır; xətada :class:`Refused`."""
    kind, color = data.get("kind"), data.get("color")
    if kind not in rules.KINDS or color not in rules.COLORS:
        raise Refused(pgettext(CTX, "Oyuncağın növünü və rəngini seçin."))
    if kind not in profile(user, organization)["kinds"]:
        raise Refused(pgettext(CTX, "Bu oyuncaq sizin üçün hələ açıq deyil."), 403)
    x, y = _whole(data.get("x")), _whole(data.get("y"))
    if x is None or y is None or not rules.on_tree(x, y):
        raise Refused(pgettext(CTX, "Oyuncağı yolkanın budaqlarından birinə asın."))
    return {"kind": kind, "color": color, "x": x, "y": y, "wish": clean_wish(data.get("wish"))}


def hang(user, organization, season, data: dict) -> YolkaOrnament:
    """Oyuncağı asır və ya öz oyuncağını dəyişir / köçürür. Bir istifadəçiyə BİR sətir — qərarı baza verir."""
    fields = clean(user, organization, data)
    wish, mine_rows = fields["wish"], YolkaOrnament.objects.filter(organization=organization, season=season, user=user)
    with transaction.atomic():
        old = mine_rows.select_for_update().values("wish", "wish_shared").first()
        if old and old["wish"] == wish:
            # Mətn dəyişməyib (oyuncaq köçürülür, rəngi dəyişir): məxfi yazılmış arzu öz-özünə hamıya açılmır.
            fields["wish_shared"] = old["wish_shared"]
        else:
            # ``shared`` yalnız «hamı adsız oxuyur» izahı olan səhifədən gəlir — köhnə açıq vərəqdən yazılan məxfidir.
            fields["wish_shared"] = bool(wish) and data.get("shared") is True
            if fields["wish_shared"] and contains_profanity(wish):
                raise Refused(pgettext(CTX, "Arzunuzu hamı oxuyacaq: nalayiq ifadəni çıxarın."))
        row, _created = YolkaOrnament.objects.update_or_create(
            organization=organization, season=season, user=user, defaults=fields
        )
    _forget(organization, season)
    return row


def remove(user, organization, season) -> bool:
    deleted, _ = YolkaOrnament.objects.filter(organization=organization, season=season, user=user).delete()
    _forget(organization, season)
    return bool(deleted)


# ── ulduz ──────────────────────────────────────────────────────────────────────────────────────────────────────
def place_star(user, organization, season) -> YolkaStar:
    person = profile(user, organization)
    if not person["student"] or not person["leader"]:
        raise Refused(pgettext(CTX, "Ulduzu yalnız ən yüksək ortalamalı tələbə taxa bilər."), 403)
    try:
        with transaction.atomic():
            row = YolkaStar.objects.create(
                organization=organization, season=season, user=user, average=Decimal(str(person["average"]))
            )
    except IntegrityError:
        raise Refused(pgettext(CTX, "Ulduz artıq taxılıb."), 409) from None
    _forget(organization, season)
    return row


# ── arzular ────────────────────────────────────────────────────────────────────────────────────────────────────
def public_wishes(organization, season, page: int = 1) -> dict:
    """Hamının oxuduğu ADSIZ siyahı — yalnız mətn.

    Ad, istifadəçi adı, oyuncağın növü / rəngi və vaxt GETMİR: oyuncağı kimin asdığı hamıya açıqdır, bunlardan biri
    arzunu müəllifinə bağlayardı. Ona görə sıra da təsadüfi açar (UUID4) üzrədir, yazılma vaxtı üzrə deyil."""
    rows = (
        YolkaOrnament.objects.filter(organization=organization, season=season, wish_shared=True, wish_hidden=False)
        .exclude(wish="")
        .order_by("pk")
        .values_list("wish", flat=True)
    )
    return _paged(rows, page, lambda wish: {"wish": wish})


def _paged(rows, page, item) -> dict:
    total, page = rows.count(), max(1, page)
    start = (page - 1) * WISH_PAGE
    items = [item(row) for row in rows[start : start + WISH_PAGE]]
    return {"items": items, "total": total, "page": page, "pages": max(1, -(-total // WISH_PAGE))}


def wishes(organization, season, page: int = 1) -> dict:
    """ADLI siyahı — yalnız RİM rəhbəri (icazəni view yoxlayır)."""
    rows = (
        YolkaOrnament.objects.filter(organization=organization, season=season)
        .exclude(wish="")
        .select_related("user")
        .order_by("-updated_at")
    )
    return _paged(
        rows,
        page,
        lambda row: {
            "name": row.user.get_full_name() or row.user.username,
            "username": row.user.username,
            "kind": row.kind,
            "color": row.color,
            "wish": row.wish,
            "at": row.updated_at.isoformat(),
            "id": str(row.pk),
            "shared": row.wish_shared,
            "hidden": row.wish_hidden,
        },
    )


def set_wish_hidden(organization, season, pk, hidden: bool) -> None:
    """Arzunu ümumi siyahıdan çıxarır / qaytarır (icazəni view yoxlayır). ``update()`` — yazılma vaxtı dəyişmir."""
    try:
        rows = YolkaOrnament.objects.filter(organization=organization, season=season, pk=uuid.UUID(str(pk)))
    except ValueError:
        rows = YolkaOrnament.objects.none()
    if not rows.update(wish_hidden=hidden):
        raise Refused(pgettext(CTX, "Bu arzu artıq yolkada yoxdur."), 404)


__all__ = [
    "Refused",
    "WISH_MAX",
    "SCENE_LIMIT",
    "TEASER_LIMIT",
    "averages",
    "clean",
    "hang",
    "mine",
    "place_star",
    "profile",
    "public_star",
    "public_wishes",
    "remove",
    "scene",
    "set_wish_hidden",
    "wishes",
]
