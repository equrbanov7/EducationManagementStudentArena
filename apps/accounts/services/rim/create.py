"""RİM «yeni hesab» — TƏK-TƏK hesab yaratma (tələbə / müəllim).

NİYƏ RİM-DƏ? Mərkəz hesabın bütün həyat dövrünü idarə edir (parol, blok,
soft-delete, bərpa, şəxsi məlumat) — YARATMAQ isə yeganə eksik həlqə idi:
tək bir müəllim və ya sonradan gələn bir tələbə üçün operator ya 1 sətirlik
Excel faylı düzəldirdi, ya da server aləti tələb edirdi.

İCAZƏ QAPISI — hesab NÖVÜNƏ görə (rol auditi 2026-10-13 B3)
-----------------------------------------------------------
Yeni kimlik yaratmaq toplu idxalla EYNİ səlahiyyətdir, ona görə EYNİ açardan
keçir — amma növə görə: TƏLƏBƏ ``user.import`` (tələbə qəbulu, ``intake.policy.
PERM_IMPORT``), MÜƏLLİM / heyət ``user.import_staff`` (müəllim idxalı, HR).
Ayrıca `user.create` açarı QƏSDƏN YARADILMIR: «RİM-dən yarada bilirəm, fayldan
yox» kimi izahsız fərq çıxmasın. 2026-10-13-ə qədər hər iki növ `user.import`-dan
keçirdi və tələbə qəbulu üçün açarı alan Tələbə xidmətləri müəllim hesabı da
yarada bilirdi.

Qapı İKİ şərtdən keçir (fail-closed):

1. RİM aktoru həll olunmalıdır (AKTİV təşkilat konteksti + AKTİV üzvlük) —
   bax `policy.resolve_actor`;
2. Aktorun həmin NÖVÜN açarı olmalıdır — bax `intake.policy.can_import`
   (superadmin və təşkilat sahibi istisnadır). UI yalnız aktorun yarada
   bildiyi növləri təklif edir (``creatable_kinds``).

⚠️ ``rim_staff`` (RİM ƏMƏKDAŞI, səviyyə 60) bu açarları DAŞIMIR və burada ona
səssiz güzəşt EDİLMİR — yeni kimlik yaratmaq mərkəzin RƏHBƏRİNİN
(`ikt_rehber`) və HR-in səlahiyyətidir (bax `default_roles_rim.py`).

PAROL: ``intake.create_account`` birdəfəlik parol qaytarır; o, YALNIZ bu
əməliyyatın cavabında görünür — nə DB-də, nə audit-də, nə log-da saxlanılır.
Hesab ``password_change_required=True`` ilə gəlir → ilk girişdə OTP + öz parolu.
"""

from __future__ import annotations

import logging

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils.translation import pgettext

from core.rate_limit import is_rate_limited, record_rate_limit_hit

from ..intake import create as intake_create
from ..intake.policy import PERM_IMPORT, PERM_IMPORT_STAFF, can_import
from .create_form import build_draft
from .create_staff import can_assign_staff, validate_staff_assignment
from .create_units import teacher_unit_allowed
from .policy import RimAccessError, RimActor
from .positions import canonical_position

logger = logging.getLogger(__name__)

_CTX = "profile.rim"

#: Yaratma səlahiyyətinin açarları — toplu idxalla EYNİ (yuxarıdakı izaha bax).
PERM_CREATE = PERM_IMPORT
PERM_CREATE_STAFF = PERM_IMPORT_STAFF
#: Hesab növü → açar (B3, 2026-10-13). Naməlum növ — açar yoxdur → fail-closed.
KIND_PERMISSIONS = {
    intake_create.KIND_STUDENT: PERM_CREATE,
    intake_create.KIND_TEACHER: PERM_CREATE_STAFF,
    intake_create.KIND_STAFF: PERM_CREATE_STAFF,
}

#: Rate-limit: bir aktor saatda neçə hesab yarada bilər (tək-tək səth üçün).
#: Toplu idxal bundan KƏNARDIR — o, öz faylını bir əməliyyatda tətbiq edir.
DEFAULT_CREATE_RATE = "60/h"
RATE_LIMIT_SCOPE = "rim_create_account"

#: Audit qeydinin (opsional) yuxarı həddi.
MAX_NOTE_LENGTH = 300

#: Kanonik e-poçt unikal indeksi (0013) — yarış/drift qalığı 500 yox, sahə xətası olur.
EMAIL_UNIQUE_INDEX = "accounts_auth_email_canon_uniq"


class RimCreateError(RimAccessError):
    """Yaratma əməliyyatı sahə validasiyasından və ya ön şərtdən keçmədi.

    ``fields`` — ``{sahə adı: mesaj}``; UI onu sahələrin ALTINDA göstərir.

    ⚠️ Öz ``__init__``-i QƏSDƏN yoxdur (flake8-bugbear B042: istisna sinfi
    əlavə kwarg qəbul etməməlidir, əks halda `pickle`/`copy.copy()` bərpası
    sınır). Sahə xətaları konstruksiyadan SONRA `field_error()` köməkçisi ilə
    yazılır — sinif `args` müqaviləsini valideyndən olduğu kimi saxlayır.
    """

    #: Sinif səviyyəsində boş dəst — nüsxədə YALNIZ əvəz olunur, dəyişdirilmir.
    fields: dict = {}


def field_error(message: str, fields: dict, *, code: str = "validation_failed", status: int = 400):
    """Sahə xətaları daşıyan ``RimCreateError`` qurur (B042-yə uyğun yol)."""

    error = RimCreateError(code, message, status=status)
    error.fields = dict(fields or {})
    return error


def creatable_kinds(actor: RimActor) -> tuple:
    """Aktorun bu təşkilatda yarada bildiyi hesab növləri (``ACCOUNT_KINDS`` sırası ilə; fail-closed)."""

    if actor is None or getattr(actor, "user", None) is None:
        return ()
    if getattr(actor, "organization", None) is None:
        return ()
    return tuple(
        kind
        for kind in intake_create.ACCOUNT_KINDS
        if actor.has(KIND_PERMISSIONS[kind])
        and can_import(actor.user, actor.organization, KIND_PERMISSIONS[kind])
        and (kind != intake_create.KIND_STAFF or can_assign_staff(actor))
    )


def can_create(actor: RimActor, kind: str | None = None) -> bool:
    """Aktor yeni hesab yarada bilərmi — ``kind`` verilməyibsə HƏR HANSI növ, verilibsə məhz o növ."""

    kinds = creatable_kinds(actor)
    return bool(kinds) if kind is None else kind in kinds


def require_create(actor: RimActor, kind: str | None = None) -> None:
    """İcazə yoxdursa ``RimAccessError`` (403). ``kind`` — bax ``can_create``."""

    if getattr(actor, "user", None) is None or getattr(actor, "organization", None) is None:
        raise RimAccessError(
            "no_organization_context",
            pgettext(_CTX, "Aktiv təşkilat konteksti yoxdur."),
        )
    if not can_create(actor, kind):
        raise RimAccessError(
            "permission_denied",
            pgettext(_CTX, "Yeni hesab yaratmaq üçün icazəniz yoxdur."),
        )


def _check_rate_limit(actor: RimActor):
    rate = getattr(settings, "RIM_ACCOUNT_CREATE_RATE_LIMIT", DEFAULT_CREATE_RATE)
    key_parts = (getattr(actor.user, "pk", "anonymous"),)
    limited, _retry_after = is_rate_limited(RATE_LIMIT_SCOPE, rate, *key_parts)
    if limited:
        raise RimCreateError(
            "rate_limited",
            pgettext(_CTX, "Çox sayda hesab yaradıldı. Bir az sonra yenidən cəhd edin."),
            status=429,
        )
    return rate, key_parts


def _audit_reason(kind: str, note: str) -> str:
    return "RİM: yeni hesab yaradıldı (%s). Qeyd: %s" % (kind, str(note or "-")[:MAX_NOTE_LENGTH])


def _screen_draft_names(request, draft, organization, user=None) -> None:
    """Sahib 2026-09-30: ad / soyad / ata adında nalayiq ifadə → audit qeydi + sahə xətası."""
    from core.moderation.enforcement import screen_names

    rejection = screen_names(
        request,
        {
            f"accounts.rim.create.{name}": draft.values.get(name, "")
            for name in ("first_name", "last_name", "patronymic")
        },
        organization=organization,
        user=user,
    )
    if rejection is not None:
        raise field_error(
            rejection.message,
            {rejection.field_name: rejection.message},
            code="name_inappropriate",
            status=rejection.status,
        )


def create_account(actor: RimActor, *, kind: str, data: dict, request=None, note: str = "") -> dict:
    """Bir hesab yaradır və birdəfəlik parolu **bir dəfə** qaytarır.

    Returns:
        dict — ``user_id`` / ``username`` / ``password`` / ``full_name`` /
        ``email`` / ``kind`` / ``warnings``. Parolu çağıran YALNIZ cavabda
        göstərməli, heç yerdə saxlamamalıdır.

    Raises:
        RimAccessError — icazə qapısı; ``RimCreateError`` — sahə validasiyası,
        rate-limit və ya rol kataloqunun natamamlığı.
    """

    require_create(actor)
    kind = str(kind or "").strip()
    if kind not in intake_create.ACCOUNT_KINDS:
        raise field_error(
            pgettext(_CTX, "Naməlum hesab növü."),
            {"kind": pgettext(_CTX, "Naməlum hesab növü.")},
            code="account_kind_unknown",
        )
    # B3: növün öz açarı — `user.import` (tələbə) müəllim hesabı yaratmağa icazə VERMİR və əksinə.
    require_create(actor, kind)

    rate, key_parts = _check_rate_limit(actor)
    organization = actor.organization

    draft = build_draft(organization, kind, data)
    _apply_position(draft, kind, data)
    staff_role = validate_staff_assignment(actor, data, draft) if kind == intake_create.KIND_STAFF else None
    # 2026-11-04: müəllim kafedrası da yaradıcının `user.import_staff` əhatəsində olmalıdır (əməkdaşla eyni qayda).
    if kind == intake_create.KIND_TEACHER and draft.scope_unit is not None:
        if not teacher_unit_allowed(actor, draft.scope_unit):
            draft.errors["unit"] = pgettext(_CTX, "Bölmə tapılmadı və ya icazə əhatənizdən kənardadır.")
    # Sahib 2026-11-25: tələbənin qrupu da yaradıcının `user.import` əhatəsində (əcnəbi şöbəsi — yalnız öz qrupları).
    if kind == intake_create.KIND_STUDENT and draft.targets.get("group") is not None:
        from ..intake.scope import group_allowed

        if not group_allowed(actor.user, organization, draft.targets["group"]):
            draft.errors["group"] = pgettext(_CTX, "Qrup tapılmadı və ya icazə əhatənizdən kənardadır.")
    if not draft.ok:
        raise field_error(pgettext(_CTX, "Formda düzəliş tələb olunan sahələr var."), draft.errors)
    _screen_draft_names(request, draft, organization, user=actor.user)

    try:
        role = staff_role if kind == intake_create.KIND_STAFF else intake_create.account_role(organization, kind)
    except intake_create.IntakeApplyError as exc:
        # Rol kataloqu natamamdır — bu, sahə xətası deyil, KONFİQURASİYA xətasıdır.
        raise RimCreateError(exc.code, exc.message, status=409) from exc

    try:
        with transaction.atomic():  # savepoint: IntegrityError yalnız bu bloku geri qaytarır
            user, password = _create(organization, kind, draft, role, actor, request, note)
    except IntegrityError as exc:
        if EMAIL_UNIQUE_INDEX not in str(exc):
            raise
        message = pgettext(_CTX, "Bu e-poçt artıq başqa hesabdadır. Başqa ünvan yazın və ya boş saxlayın.")
        raise field_error(message, {"email": message}, code="email_taken") from None

    record_rate_limit_hit(RATE_LIMIT_SCOPE, rate, *key_parts)
    logger.info(
        "RİM: account created by actor=%s kind=%s target=%s",
        getattr(actor.user, "pk", None),
        kind,
        user.pk,
    )
    return {
        "user_id": user.pk,
        "username": user.username,
        # DİQQƏT: parol YALNIZ burada qayıdır — saxlanılmır.
        "password": password,
        "full_name": (user.get_full_name() or user.username).strip(),
        "email": user.email,
        "kind": kind,
        "group": draft.group_name,
        "warnings": list(draft.warnings),
    }


def _apply_position(draft, kind, data) -> None:
    """Sahib 2026-12-18: «Vəzifə» axtarışlı SİYAHIDIR (``positions.POSITIONS``) — sərbəst mətn qəbul olunmur."""
    if kind not in (intake_create.KIND_TEACHER, intake_create.KIND_STAFF):
        return
    position = canonical_position(data.get("title"))
    if position is None:
        draft.errors["title"] = pgettext(_CTX, "Vəzifəni siyahıdan seçin.")
        return
    draft.values["title"] = position


def _create(organization, kind, draft, role, actor, request, note):
    return intake_create.create_account(
        organization=organization,
        kind=kind,
        values=draft.values,
        role=role,
        actor=actor.user,
        request=request,
        student_targets=draft.targets or None,
        group_name=draft.group_name,
        specialization=draft.specialization,
        scope_unit=draft.scope_unit,
        audit_reason=_audit_reason(kind, note),
        membership_title=draft.values.get("title", "") if kind != intake_create.KIND_STUDENT else "",
        employee_id=draft.values.get("student_code", "") if kind != intake_create.KIND_STUDENT else "",
    )


__all__ = [
    "DEFAULT_CREATE_RATE",
    "KIND_PERMISSIONS",
    "MAX_NOTE_LENGTH",
    "PERM_CREATE",
    "PERM_CREATE_STAFF",
    "RATE_LIMIT_SCOPE",
    "RimCreateError",
    "can_create",
    "create_account",
    "creatable_kinds",
    "field_error",
    "require_create",
]
