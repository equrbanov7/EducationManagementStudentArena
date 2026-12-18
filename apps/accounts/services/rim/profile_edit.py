"""RİM tərəfindən şəxsi məlumatların redaktəsi (ad/soyad/ata adı/email/telefon/FİN).

Köhnə sistemin idxalında ad-soyad transliterasiyası, boş ata adı və səhv email
adi haldır. RİM operatoru bunları düzəldir; hər dəyişiklik audit-ə köhnə/yeni
dəyərlə düşür.

KRİTİK: email dəyişəndə ``email_verified=False`` olur. Səbəb — email parol
bərpasının kökündədir; təsdiqlənməmiş yeni ünvan üzərindən bərpa mümkün olsaydı,
operator (və ya ələ keçirilmiş operator hesabı) emaili öz ünvanına dəyişib
hesabı tam mənimsəyə bilərdi. İstifadəçi yeni ünvanı OTP ilə özü təsdiqləyir.
"""

from __future__ import annotations

import logging
import re

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction

from apps.audit.public import log_action
from core import phone as phone_lib
from core.constants import AuditAction

from .policy import (
    PERM_EDIT,
    RimAccessError,
    RimActor,
    assert_can_manage,
    assert_no_foreign_authority,
    require_permission,
)

logger = logging.getLogger(__name__)
User = get_user_model()

# HÜDUD (Əsasnamə X + Proqram inzibatçısı təlimatı §34 — «səlahiyyətində olmayan
# məlumat məzmununu özbaşına dəyişməmək»): bu allow-list yalnız ŞƏXSİ
# İDENTİFİKASİYA sahələrini əhatə edir. Akademik məzmun (qiymət, davamiyyət,
# jurnal, imtahan nəticəsi) buraya ƏLAVƏ EDİLMİR — onun sahibi dekanlıq/kafedradır
# və düzəlişi sənədli jurnal korreksiya axınından keçir.
#: User modelindəki sahələr.
#: Sahib 2026-10-26: «adını dəyişə bildiyim kimi username də dəyişə bilim» — parol / sessiya / OTP toxunulmur.
USER_FIELDS = ("username", "first_name", "last_name", "email")
#: UserProfile-dakı sahələr.
#: Sahib 2026-10-11: «Vəzifə» (profil kartındakı sərbəst mətn — heyət siyahısı idxalından gəlirdi, ekranda
#: dəyişmək mümkün deyildi). Rol/üzvlük DEYİL — yalnız görünən vəzifə adıdır.
#: Sahib 2026-12-19: «profildəki bu tip məlumatları redaktə etmək, doğum tarixi redaktə etmək də orda olsun».
PROFILE_FIELDS = ("patronymic", "phone", "fin", "staff_position", "birth_date")
EDITABLE_FIELDS = USER_FIELDS + PROFILE_FIELDS

FIELD_LABELS = {
    "username": "İstifadəçi adı",
    "first_name": "Ad",
    "last_name": "Soyad",
    "patronymic": "Ata adı",
    "email": "Email",
    "phone": "Telefon",
    "fin": "FİN",
    "staff_position": "Vəzifə",
    "birth_date": "Doğum tarixi",
}

_MAX_LENGTHS = {
    "first_name": 150,
    "last_name": 150,
    "email": 254,
    "patronymic": 100,
    "phone": 20,
    "fin": 7,
    "staff_position": 255,
}

#: FİN — kanonik forma `core.validators`-dadır (7 simvol, A-Z0-9, NULL-unique).
#: Buradakı naxış yalnız erkən istifadəçi rəyi üçündür; yekun yoxlama modeldədir.
_FIN_PATTERN = re.compile(r"^[A-Za-z0-9]{7}$")


def _clean_value(field_name: str, raw_value) -> str:
    value = " ".join(str(raw_value or "").strip().split())
    return value[: _MAX_LENGTHS.get(field_name, 150)]


def _validate(field_name: str, value: str) -> str:
    if field_name == "email" and value:
        try:
            validate_email(value)
        except ValidationError as exc:
            raise RimAccessError("invalid_email", "Email ünvanı düzgün deyil.", status=400) from exc
        return value.lower()
    if field_name == "fin" and value and not _FIN_PATTERN.match(value):
        raise RimAccessError("invalid_fin", "FİN 7 simvol olmalıdır (yalnız hərf və rəqəm).", status=400)
    if field_name == "fin":
        # Kanonik forma böyük hərfdir (`core.validators.validate_fin`, 2026-11-04).
        return value.upper()
    return value


def _assert_fin_available(fin: str, profile, actor: RimActor | None = None) -> None:
    """FİN NULL-unique-dir: başqa profildə olan FİN əvvəl IntegrityError (500) verirdi — indi 409 + aydın mətn.

    Sahib 2026-12-02: 409 cavabı FİN-in hazırkı sahibini (id, ad, istifadəçi adı, status, rollar, təşkilat) də
    daşıyır — YALNIZ ``user.edit`` aktoruna (``fin_holder.holder_summary``); UI oradan «FİN-i bu hesaba köçür»
    təklif edir (``fin_move``). Bağlı (tələbə + işçi) cüt eyni FİN-i daşıyır — toqquşma deyil (``shared_fin``).
    """
    if not fin:
        return
    from .fin_holder import fin_holders, holder_summary

    holders = fin_holders(fin, profile)
    if holders:
        exc = RimAccessError("fin_taken", "Bu FİN başqa hesabda qeydiyyatdadır.", status=409)
        if actor is not None and actor.has(PERM_EDIT):
            exc.extra = {"holder": holder_summary(actor, holders[0])}
        raise exc


def _validate_username(raw_value, target_user) -> str:
    """Yeni istifadəçi adı — istifadəçinin öz ad dəyişikliyi ilə EYNİ format / rezerv / unikallıq qaydası."""
    from ..username_change import UsernameChangeError, normalize_username, username_taken, validate_username

    value = normalize_username(raw_value)
    if value == normalize_username(target_user.username):
        return target_user.username  # dəyişməyib (böyük/kiçik hərf fərqi daxil)
    try:
        validate_username(value)
    except UsernameChangeError as exc:
        raise RimAccessError("invalid_username", exc.message, status=400) from exc
    if username_taken(value, exclude_pk=target_user.pk) or (
        User._default_manager.exclude(pk=target_user.pk).filter(email__iexact=value).exists()
    ):
        raise RimAccessError("username_taken", "Bu istifadəçi adı artıq istifadə olunur.", status=409)
    return value


def _validate_birth_date(raw) -> str:
    """Doğum tarixi ``YYYY-MM-DD`` (boş = sil); 1900-dən gələcəyə qədər deyil, 14 yaşdan kiçik olmaz."""
    import datetime

    text = str(raw or "").strip()
    if not text:
        return ""
    try:
        value = datetime.date.fromisoformat(text)
    except ValueError:
        raise RimAccessError("birth_date_invalid", "Doğum tarixi düzgün deyil (gg.aa.iiii).", status=400) from None
    today = datetime.date.today()
    if value.year < 1900 or value > today.replace(year=today.year - 14):
        raise RimAccessError("birth_date_invalid", "Doğum tarixi real aralıqda deyil.", status=400)
    return value.isoformat()


def _resolve_phone(data, profile) -> str:
    """Telefon: ``phone`` (yerli nömrə) + ``phone_country`` (ISO-2) → E.164 (``core.phone``, sahib 2026-10-25).

    Forma dəyişməyibsə köhnə (oxunmayan) dəyər toxunulmaz qalır — başqa sahənin redaktəsini bloklamasın.
    """
    try:
        return phone_lib.resolve_phone_update(data, "phone", getattr(profile, "phone", ""))
    except ValidationError as exc:
        raise RimAccessError("invalid_phone", exc.messages[0], status=400) from exc


def _assert_email_available(email: str, target_user) -> None:
    """Email başqa hesabda istifadə olunursa dəyişiklik rədd olunur.

    Django-nun `User.email` sahəsi unikal DEYİL, amma
    `EmailOrUsernameBackend` email ilə giriş verir — dublikat email iki hesabı
    eyni açara bağlayardı (backend `.first()` götürür, yəni digər hesab
    əlçatmaz qalar).
    """
    if not email:
        return
    clash = User.objects.filter(email__iexact=email).exclude(pk=target_user.pk).exists()
    if clash:
        raise RimAccessError(
            "email_taken",
            "Bu email ünvanı başqa hesabda istifadə olunur.",
            status=409,
        )


#: Nalayiq ifadə yoxlanan sahələr (sahib 2026-09-30).
NAME_FIELDS = ("first_name", "last_name", "patronymic")


def _screen_name_changes(actor: RimActor, target_user, changes: dict, *, request=None) -> None:
    """Dəyişən ad sahələrində nalayiq ifadə → audit qeydi + ``RimAccessError`` (heç nə saxlanmır)."""
    from core.moderation.enforcement import screen_names

    rejection = screen_names(
        request,
        {f"accounts.rim.edit.{name}": changes[name]["new"] for name in NAME_FIELDS if name in changes},
        organization=actor.organization,
        target=target_user,
        user=actor.user,
    )
    if rejection is not None:
        raise RimAccessError("name_inappropriate", rejection.message, status=rejection.status)


def can_edit_own_position(request) -> bool:
    """«Profili redaktə et»də ÖZ «Vəzifə»sini (``staff_position``) yaza bilərmi (sahib 2026-10-11).

    Başqasının vəzifəsini RİM «Məlumatları redaktə et» dəyişir (``user.edit``); özünü RİM siyahısında görməyən
    RİM rəhbəri / əməkdaşı öz vəzifəsini profil redaktəsindən yazır — eyni ``user.edit`` açarı ilə (superadmin,
    təşkilat sahibi daxil). Adi istifadəçi özünə vəzifə yaza BİLMƏZ (sahə yalnız oxunur).
    """
    from .policy import resolve_actor

    actor = resolve_actor(request)
    return bool(actor.user is not None and actor.has(PERM_EDIT))


def normalize_position(raw) -> str:
    return _clean_value("staff_position", raw)


def update_user_fields(actor: RimActor, target_user, *, data, request=None, reason=""):
    """Hədəfin şəxsi məlumatlarını yeniləyir.

    Args:
        data: ``{field_name: value}`` — yalnız ``EDITABLE_FIELDS`` nəzərə alınır.
              Göndərilməyən sahə DƏYİŞMİR (partial update).

    Returns:
        dict — ``{field: {"old": ..., "new": ...}}`` faktiki dəyişikliklər.
    """
    require_permission(actor, PERM_EDIT)
    assert_can_manage(actor, target_user)
    # SEC-02 (2026-10-07): ad/e-poçt/FİN hesabın QLOBAL sahələridir — e-poçt dəyişikliyi
    # parol bərpasının köküdür, ona görə hədəfin başqa təşkilatdakı rütbəsi də sayılır.
    assert_no_foreign_authority(actor, target_user)

    if not isinstance(data, dict):
        raise RimAccessError("invalid_payload", "Göndərilən məlumat düzgün deyil.", status=400)

    profile = getattr(target_user, "profile", None)
    if profile is None:
        from apps.accounts.models import UserProfile

        profile, _created = UserProfile.objects.get_or_create(user=target_user)

    changes: dict = {}
    email_changed = False

    for field_name in EDITABLE_FIELDS:
        if field_name not in data:
            continue
        if field_name == "phone":
            new_value = _resolve_phone(data, profile)
        elif field_name == "username":
            new_value = _validate_username(data[field_name], target_user)
        elif field_name == "birth_date":
            new_value = _validate_birth_date(data[field_name])
        else:
            new_value = _validate(field_name, _clean_value(field_name, data[field_name]))
        owner = target_user if field_name in USER_FIELDS else profile
        old_value = str(getattr(owner, field_name, "") or "")
        if field_name == "email":
            old_value = old_value.lower()
        if old_value == new_value:
            continue
        if field_name == "email":
            _assert_email_available(new_value, target_user)
            email_changed = True
        if field_name == "fin":
            _assert_fin_available(new_value, profile, actor)
        # FİN NULL-unique-dir: boş dəyər `""` yox, `None` yazılmalıdır, əks
        # halda ikinci boş FİN unikallıq pozuntusu verir (core/validators).
        setattr(owner, field_name, (new_value or None) if field_name in ("fin", "birth_date") else new_value)
        changes[field_name] = {"old": old_value, "new": new_value}

    if not changes:
        return {}

    _screen_name_changes(actor, target_user, changes, request=request)

    with transaction.atomic():
        user_updates = [name for name in USER_FIELDS if name in changes]
        if user_updates:
            target_user.save(update_fields=user_updates)

        profile_updates = [name for name in PROFILE_FIELDS if name in changes]
        if email_changed:
            # Yeni ünvan istifadəçi tərəfindən OTP ilə təsdiqlənməlidir.
            profile.email_verified = False
            profile_updates.append("email_verified")
            changes["email_verified"] = {"old": True, "new": False}
        if profile_updates:
            profile.save(update_fields=[*profile_updates, "updated_at"])

        log_action(
            action=AuditAction.UPDATE,
            user=actor.user,
            organization=actor.organization,
            obj=target_user,
            reason=f"RİM: şəxsi məlumat redaktəsi. Səbəb: {str(reason or '-')[:300]}",
            old_values={name: value["old"] for name, value in changes.items()},
            new_values={name: value["new"] for name, value in changes.items()},
            changes={
                "target_username": target_user.username,
                "target_user_id": str(target_user.pk),
                "operation": "edit_profile",
                "fields": sorted(changes),
                "reason_text": str(reason or "")[:300],
            },
            request=request,
            resource_type="User",
            resource_id=str(target_user.pk),
            resource_repr=target_user.username,
        )
        if "username" in changes:
            # İstifadəçiyə «adınız dəyişdirildi, parolunuz eynidir» (sistem + e-poçt) — RİM bölməsi ilə eyni.
            from ..username_change_notify import notify_username_changed

            notify_username_changed(target_user, profile, old_username=changes["username"]["old"], by_operator=True)

    logger.info(
        "RİM: profile fields %s updated by actor=%s for target=%s",
        sorted(changes),
        getattr(actor.user, "pk", None),
        target_user.pk,
    )
    return changes


__all__ = [
    "EDITABLE_FIELDS",
    "FIELD_LABELS",
    "PROFILE_FIELDS",
    "USER_FIELDS",
    "update_user_fields",
]
