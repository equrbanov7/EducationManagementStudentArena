"""Məcburi profil məlumatları — siyasət (sahib 2026-10-17).

Sahib: «Daxil olan hər kəsə ilk dəfə — kimdəsə FİN kod xanası ya da hansı xana məlumatı vacibdir, yoxdursa —
məcburi doldurma et. Və izahda yaz ki nəyə görə lazımdır.»

Bu modul YEGANƏ mənbədir: hansı rola hansı sahə lazımdır, sahə «doludur» nə deməkdir, kim azaddır, dəyər necə
normallaşdırılır. Qapı (``middleware_profile_completion``), səhifə (``views/auth/profile_completion``), RİM
filtri («Məlumat natamam») və hesabat əmri hamısı buradan oxuyur.

QAYDALAR

* Rol → sahə xəritəsi ``ROLE_REQUIREMENTS``-dədir (tələbə / heyət). Rolu olmayan, yalnız məzun / valideyn /
  «member» hesabı heç nə doldurmur.
* «Dolu» sahə HEÇ VAXT yenidən soruşulmur — ATİS-dən (rəsmi mənbə) və ya RİM-dən gələn FİN, telefon, e-poçt
  olduğu kimi qalır; səhifə yalnız BOŞ sahələri göstərir və yalnız onları yazır.
* E-poçt «dolu» deyil: boşdursa və ya yer-tutucudursa (``…@placeholder.invalid``) — belə ünvana parol bərpası
  kodu getmir (bax ``forms/auth/login.CustomPasswordResetForm``).
* Azad: superuser, ``qa.*`` QA hesabları, müvəqqəti quiz test hesabları (``quiz_test_accounts``), aktiv olmayan /
  arxiv (məzun, xaric) / mərhələlənmiş hesablar, ilk-giriş axınındakı hesab (o axın üstündür) və başqasının adından
  baxış (view-as).
* Söndürmə: «Sistem tənzimləmələri» → ``profile.required_fields_enabled`` (qəza açarı) və hər sahə üçün ayrıca
  ``profile.require_<sahə>``. Testlərdə defolt ``PROFILE_COMPLETION_ENABLED=False`` (bax ``config/settings/test``).
* FİN və telefon DƏYƏRLƏRİ heç vaxt loga / audit-ə yazılmır — yalnız sahə adları.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db.models import Q
from django.utils.translation import pgettext, pgettext_lazy

from core import phone as phone_lib
from core import runtime_settings
from core.roles import ProfileRole
from core.validators import FIN_PATTERN, normalize_fin

from .quiz_test_accounts import EMAIL_DOMAIN as QUIZ_TEST_EMAIL_DOMAIN
from .quiz_test_accounts import USERNAMES as QUIZ_TEST_USERNAMES
from .quiz_test_accounts import is_quiz_test_account
from .quiz_test_accounts_az import EMAIL_DOMAIN as QUIZ_TEST_AZ_EMAIL_DOMAIN
from .quiz_test_accounts_az import USERNAMES as QUIZ_TEST_AZ_USERNAMES
from .quiz_test_accounts_az import is_quiz_test_account as is_quiz_test_az_account
from .quiz_test_accounts_u import EMAIL_DOMAIN as QUIZ_TEST_U_EMAIL_DOMAIN
from .quiz_test_accounts_u import USERNAMES as QUIZ_TEST_U_USERNAMES
from .quiz_test_accounts_u import is_quiz_test_account as is_quiz_test_u_account
from .quiz_test_accounts_w import EMAIL_DOMAIN as QUIZ_TEST_W_EMAIL_DOMAIN
from .quiz_test_accounts_w import USERNAMES as QUIZ_TEST_W_USERNAMES
from .quiz_test_accounts_w import is_quiz_test_account as is_quiz_test_w_account

_CTX = "accounts.profile_completion"

FIELD_FIN = "fin"
FIELD_PHONE = "phone"
FIELD_EMAIL = "email"

ROLE_STUDENT = "student"
ROLE_STAFF = "staff"

#: Tələbə ailəsi — eyni dəst sorğu qapısında da işlənir (``apps/surveys/services/gate``).
STUDENT_ROLE_NAMES = frozenset({ProfileRole.STUDENT, ProfileRole.LEAD_STUDENT})
#: Heyət sayılmayan rollar — məzun, valideyn, «member» heç nə doldurmur.
NON_STAFF_ROLE_NAMES = frozenset({ProfileRole.STUDENT, ProfileRole.LEAD_STUDENT, "alumni", "parent", "member"})

#: QA hesabları (``qa.teacher``, ``qa.student`` …) — bələdçi / avtomatik yoxlama hesablarıdır, qapıda dayanmır.
QA_USERNAME_PREFIX = "qa."

ENABLED_KEY = "profile.required_fields_enabled"
#: «Hələlik keç» (sahib 2026-10-17): ötürmə SESSİYAYA yazılır — çıxış / yeni giriş sessiyanı yeniləyir, ona görə
#: səhifə məlumatlar doldurulana qədər HƏR girişdə yenə gəlir.
SKIP_KEY = "profile.allow_skip"
SKIP_SESSION_KEY = "profile_completion_skipped"


@dataclass(frozen=True)
class FieldSpec:
    key: str
    setting_key: str
    label: object
    why: object
    placeholder: object
    input_type: str
    autocomplete: str
    inputmode: str
    max_length: int


FIELDS: dict[str, FieldSpec] = {
    spec.key: spec
    for spec in (
        FieldSpec(
            FIELD_FIN,
            "profile.require_fin",
            pgettext_lazy(_CTX, "FİN kod"),
            pgettext_lazy(
                _CTX,
                "Rəsmi sənədlər (arayış, diplom əlavəsi), dövlət sistemləri (ATİS/DİM) ilə uyğunlaşdırma və hesabınızın "
                "bərpasında kimliyinizi təsdiqləmək üçün. Şəxsiyyət vəsiqəsinin arxa üzündəki 7 simvoldur.",
            ),
            pgettext_lazy(_CTX, "məs: 5ABC12D"),
            "text",
            "off",
            "text",
            7,
        ),
        FieldSpec(
            FIELD_PHONE,
            "profile.require_phone",
            pgettext_lazy(_CTX, "Mobil telefon"),
            pgettext_lazy(_CTX, "Təcili xəbərdarlıqlar və hesabın bərpası üçün."),
            # Placeholder seçilmiş ölkədən gəlir (``core.phone.example_national``, sahə komponenti) — burada boşdur.
            "",
            "tel",
            "tel-national",
            "tel",
            24,
        ),
        FieldSpec(
            FIELD_EMAIL,
            "profile.require_email",
            pgettext_lazy(_CTX, "Şəxsi e-poçt"),
            pgettext_lazy(
                _CTX,
                "Parol bərpası kodu bu ünvana göndərilir. Hər gün istifadə etdiyiniz ünvanı yazın (məs. Gmail).",
            ),
            pgettext_lazy(_CTX, "məs: adiniz@gmail.com"),
            "email",
            "email",
            "email",
            254,
        ),
    )
}

#: Rol → məcburi sahələr (sıra = səhifədəki sıra). Yeni rol / sahə yalnız burada əlavə olunur.
ROLE_REQUIREMENTS: dict[str, tuple[str, ...]] = {
    ROLE_STUDENT: (FIELD_FIN, FIELD_PHONE, FIELD_EMAIL),
    ROLE_STAFF: (FIELD_FIN, FIELD_PHONE, FIELD_EMAIL),
}


# ── Açarlar ─────────────────────────────────────────────────────────────────────────────────────────────


def gate_enabled() -> bool:
    return runtime_settings.get_bool(ENABLED_KEY)


def skip_allowed() -> bool:
    return runtime_settings.get_bool(SKIP_KEY)


def skipped_in_session(request) -> bool:
    session = getattr(request, "session", None)
    return bool(session is not None and session.get(SKIP_SESSION_KEY)) and skip_allowed()


def mark_skipped(request) -> None:
    request.session[SKIP_SESSION_KEY] = True


def field_enabled(key: str) -> bool:
    return runtime_settings.get_bool(FIELDS[key].setting_key)


# ── Kim / nə ────────────────────────────────────────────────────────────────────────────────────────────


def role_family(memberships) -> str:
    """Aktiv üzvlüklərdən ``staff`` / ``student`` / ``""`` (heyət rolu varsa — heyət)."""
    names = set()
    for membership in memberships or ():
        role = getattr(membership, "role", None)
        if role is None or not getattr(membership, "is_active", True) or not getattr(role, "is_active", True):
            continue
        names.add(ProfileRole.normalize_membership_role_name(getattr(role, "name", "")))
    if names - NON_STAFF_ROLE_NAMES:
        return ROLE_STAFF
    if names & STUDENT_ROLE_NAMES:
        return ROLE_STUDENT
    return ""


def is_exempt_user(user) -> bool:
    """Qapının HEÇ VAXT dayandırmadığı hesab (request-dən asılı olmayan hissə)."""
    if user is None or not getattr(user, "is_authenticated", False):
        return True
    if getattr(user, "is_superuser", False) or not getattr(user, "is_active", False):
        return True
    if str(getattr(user, "username", "") or "").lower().startswith(QA_USERNAME_PREFIX):
        return True
    # Sahib 2026-11-20: müvəqqəti quiz test hesabları (``testuserN``, FİN-siz) dərhal quiz yazmalıdır.
    # + AZ dəsti (sahib 2026-12-03), W + U dəsti (sahib 2026-12-12)
    if (
        is_quiz_test_account(user)
        or is_quiz_test_az_account(user)
        or is_quiz_test_w_account(user)
        or is_quiz_test_u_account(user)
    ):
        return True
    profile = getattr(user, "profile", None)
    if profile is None:
        return True
    if getattr(profile, "access_state", "active") != "active" or getattr(profile, "is_deleted", False):
        return True
    # İlk-giriş axını (e-poçt OTP + öz parolu) üstündür — o bitənə qədər bu qapı gözləyir.
    return bool(getattr(profile, "password_change_required", False))


def has_value(user, key: str) -> bool:
    profile = getattr(user, "profile", None)
    if key == FIELD_FIN:
        return bool(str(getattr(profile, "fin", "") or "").strip())
    if key == FIELD_PHONE:
        return len(re.sub(r"\D", "", str(getattr(profile, "phone", "") or ""))) >= 7
    if key == FIELD_EMAIL:
        from .identity import email_is_placeholder

        email = str(getattr(user, "email", "") or "").strip()
        return bool(email) and not email_is_placeholder(email)
    return True


def required_fields(user, memberships) -> list[FieldSpec]:
    family = role_family(memberships)
    return [FIELDS[key] for key in ROLE_REQUIREMENTS.get(family, ()) if field_enabled(key)]


def missing_fields(user, memberships) -> list[FieldSpec]:
    """Doldurulmalı sahələr — qapı söndürülüdürsə və ya hesab azaddırsa ``[]``."""
    if not gate_enabled() or is_exempt_user(user):
        return []
    return [spec for spec in required_fields(user, memberships) if not has_value(user, spec.key)]


def request_memberships(request):
    """Cari təşkilatın üzvlükləri (middleware artıq yükləyib); yoxdursa bütün aktiv üzvlüklər."""
    memberships = getattr(request, "org_memberships", None)
    if memberships or getattr(request, "organization", None) is not None:
        # Təşkilat həll olunub — üzvlük siyahısı (boş olsa belə, məs. sahib) həqiqətdir; əlavə sorğu yoxdur.
        return memberships or []
    from apps.organizations.models import Membership

    user = getattr(request, "user", None)
    if user is None or not getattr(user, "is_authenticated", False):
        return []
    return list(Membership.objects.filter(user=user, is_active=True).select_related("role"))


def missing_for_request(request) -> list[FieldSpec]:
    if getattr(request, "is_view_as", False):
        return []
    user = getattr(request, "user", None)
    if not gate_enabled() or is_exempt_user(user):
        return []
    return missing_fields(user, request_memberships(request))


def exempt_users_q(prefix: str = "") -> Q:
    """``is_exempt_user``-in sorğu qarşılığı (məcburi kabinet videosunun izləmə siyahısı da bunu işlədir)."""
    # QA-2 F-13: ``is_exempt_user`` ilə eyni azadlıqlar — süzgəc yalnız qapının HƏQİQƏTƏN dayandıracağı hesabları
    # sayır (ilk-giriş axınındakı, aktiv olmayan / arxiv / silinmiş hesab burada da sayılmır).
    return (
        Q(**{f"{prefix}is_superuser": True})
        | Q(**{f"{prefix}username__istartswith": QA_USERNAME_PREFIX})
        | Q(**{f"{prefix}username__in": QUIZ_TEST_USERNAMES, f"{prefix}email__iendswith": "@" + QUIZ_TEST_EMAIL_DOMAIN})
        | Q(
            **{
                f"{prefix}username__in": QUIZ_TEST_AZ_USERNAMES,
                f"{prefix}email__iendswith": "@" + QUIZ_TEST_AZ_EMAIL_DOMAIN,
            }
        )
        | Q(
            **{
                f"{prefix}username__in": QUIZ_TEST_W_USERNAMES,
                f"{prefix}email__iendswith": "@" + QUIZ_TEST_W_EMAIL_DOMAIN,
            }
        )
        | Q(
            **{
                f"{prefix}username__in": QUIZ_TEST_U_USERNAMES,
                f"{prefix}email__iendswith": "@" + QUIZ_TEST_U_EMAIL_DOMAIN,
            }
        )
        | Q(**{f"{prefix}is_active": False})
        | ~Q(**{f"{prefix}profile__access_state": "active"})
        | Q(**{f"{prefix}profile__is_deleted": True})
        | Q(**{f"{prefix}profile__password_change_required": True})
    )


def missing_users_q(prefix: str = "") -> Q:
    """``User`` sorğusu üçün «məlumat natamam» şərti (RİM filtri, hesabat). Rol süzgəci çağırandadır."""
    from .identity import PLACEHOLDER_EMAIL_DOMAIN

    clauses = Q(pk__in=[])
    if field_enabled(FIELD_FIN):
        clauses |= Q(**{f"{prefix}profile__fin__isnull": True}) | Q(**{f"{prefix}profile__fin": ""})
    if field_enabled(FIELD_PHONE):
        clauses |= Q(**{f"{prefix}profile__phone": ""})
    if field_enabled(FIELD_EMAIL):
        clauses |= Q(**{f"{prefix}email": ""}) | Q(**{f"{prefix}email__iendswith": "@" + PLACEHOLDER_EMAIL_DOMAIN})
    return clauses & ~exempt_users_q(prefix)


# ── Dəyərin yoxlanması ──────────────────────────────────────────────────────────────────────────────────


def clean_fin(raw) -> str:
    value = normalize_fin(raw)
    if not value:
        raise ValidationError(pgettext(_CTX, "FİN kodunu yazın."), code="required")
    if not FIN_PATTERN.fullmatch(value):
        raise ValidationError(
            pgettext(_CTX, "FİN kod 7 simvoldur: yalnız latın hərfləri və rəqəmlər (məs. 5ABC12D)."), code="invalid"
        )
    return value


def clean_phone(raw, region=None) -> str:
    """Nömrəni ``region``-a (ISO-2, defolt Azərbaycan) görə yoxlayıb E.164-ə (``+994501234567``) gətirir.

    ``+`` ilə başlayan nömrə beynəlxalq oxunur və ölkə seçimini üstələyir. Uzunluq ölkəyə görə yoxlanır
    (``core.phone``); sahib 2026-10-25: xarici vətəndaşlar üçün ölkə seçilir, defolt Azərbaycandır.
    """
    return phone_lib.clean_phone(raw, region, required=True)


def clean_phone_post(data) -> str:
    """Forma verilənindən ``phone`` (yerli nömrə) + ``phone_country`` (ISO-2) oxuyub E.164 qaytarır."""
    return phone_lib.clean_phone_field(data, FIELD_PHONE, required=True)


def clean_email(raw) -> str:
    from .identity import email_is_placeholder
    from .models import EmailOTP

    value = EmailOTP.normalize_email(raw)
    if not value:
        raise ValidationError(pgettext(_CTX, "E-poçt ünvanını yazın."), code="required")
    try:
        validate_email(value)
    except ValidationError as exc:
        raise ValidationError(pgettext(_CTX, "Etibarlı e-poçt ünvanı yazın."), code="invalid") from exc
    if email_is_placeholder(value):
        raise ValidationError(pgettext(_CTX, "Etibarlı e-poçt ünvanı yazın."), code="invalid")
    return value


CLEANERS = {FIELD_FIN: clean_fin, FIELD_PHONE: clean_phone, FIELD_EMAIL: clean_email}


__all__ = [
    "CLEANERS",
    "ENABLED_KEY",
    "FIELDS",
    "FIELD_EMAIL",
    "FIELD_FIN",
    "FIELD_PHONE",
    "FieldSpec",
    "ROLE_REQUIREMENTS",
    "ROLE_STAFF",
    "ROLE_STUDENT",
    "SKIP_KEY",
    "SKIP_SESSION_KEY",
    "clean_phone_post",
    "field_enabled",
    "gate_enabled",
    "has_value",
    "is_exempt_user",
    "mark_skipped",
    "missing_fields",
    "missing_for_request",
    "missing_users_q",
    "request_memberships",
    "skip_allowed",
    "skipped_in_session",
    "required_fields",
    "role_family",
]
