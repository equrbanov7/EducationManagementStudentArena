"""Giriş təhlükəsizliyi açarları — «Sistem tənzimləmələri» (sahib 2026-12-22).

İki qayda:

* **Yeni cihazdan giriş bildirişi** (:mod:`apps.accounts.new_device_notice`) — açarlar MÖVCUD «login» qrupuna
  («Giriş və parol cəhdləri») düşür: tələbələr və heyət üçün ayrıca yandırılır (defolt hər ikisi açıq).
* **Kənardan girişdə iki addımlı təsdiq — bal dəyişə bilən rollar** (:mod:`apps.accounts.outside_totp_roles`) — YENİ
  «outside_totp» qrupu: rol üzrə açarlar (defolt — balı dəyişə bilən rollar) + «bal dəyişmə səlahiyyəti olan digər
  rollar» açarı. RİM rəhbəri və superadmin bu siyahıdan asılı deyil (həmişə tələb olunur).

Oxu nöqtələri bu moduldakı funksiyalardır. ``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings``
onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

#: Yeni cihaz açarlarının düşdüyü MÖVCUD qrup.
LOGIN_GROUP = "login"
KEY_NOTICE_STUDENTS = "login.new_device_notice_students"
KEY_NOTICE_STAFF = "login.new_device_notice_staff"

GROUP = ("outside_totp", pgettext_lazy(_CTX, "Kənardan girişdə iki addımlı təsdiq"))
ROLE_PREFIX = "outside_totp.role."
KEY_SCORE_PERMISSION_ROLES = "outside_totp.score_permission_roles"

#: Balı dəyişə bilən rollar (sahib 2026-12-22: «dekanlıq, imtahan mərkəzi, kafedra müdiri kimi bal dəyişə bilən
#: rollar»). Siyahı RBAC açarlarından çıxarılıb — bax ``apps.accounts.outside_totp_roles`` docstring-i. Müəllim və
#: tələbə rolları QƏSDƏN yoxdur (öz jurnalını yazan müəllim üçün heç nə dəyişmir).
ROLES = (
    ("dean", pgettext_lazy(_CTX, "Dekan")),
    ("vice_dean", pgettext_lazy(_CTX, "Dekan müavini")),
    ("dean_office_assistant", pgettext_lazy(_CTX, "Dekanlıq laborantı")),
    ("exam_center_head", pgettext_lazy(_CTX, "İmtahan mərkəzinin rəhbəri")),
    ("exam_center_staff", pgettext_lazy(_CTX, "İmtahan mərkəzinin əməkdaşı")),
    ("exam_center", pgettext_lazy(_CTX, "İmtahan mərkəzi")),
    ("chair_head", pgettext_lazy(_CTX, "Kafedra müdiri")),
    ("teaching_office_head", pgettext_lazy(_CTX, "Tədris şöbəsinin rəhbəri")),
    ("teaching_office_staff", pgettext_lazy(_CTX, "Tədris şöbəsinin əməkdaşı")),
    ("rim_staff", pgettext_lazy(_CTX, "RİM əməkdaşı")),
)
ROLE_NAMES = tuple(role for role, _label in ROLES)


def _role_spec(spec_cls, role, label):
    return spec_cls(
        ROLE_PREFIX + role, GROUP[0], "bool", lambda: True, label,
        pgettext_lazy(
            _CTX,
            "Yandırılıbsa bu rolda olan şəxs universitet şəbəkəsindən kənardan girəndə parolla yanaşı telefonundakı "
            "Authenticator tətbiqinin kodunu da daxil edir. İlk dəfə kənardan girəndə e-poçt kodu ilə tətbiqi qoşur. "
            "Universitet daxilində heç nə dəyişmir.",
        ),
    )  # fmt: skip


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_NOTICE_STUDENTS, LOGIN_GROUP, "bool",
            lambda: bool(getattr(settings, "NEW_DEVICE_NOTICE_STUDENTS", True)),
            pgettext_lazy(_CTX, "Yeni cihazdan giriş bildirişi — tələbələr"),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa tələbə hesabına əvvəl görünməmiş cihazdan və ya yerdən giriş olanda tələbəyə sistem "
                "bildirişi gedir (tarix, brauzer, şəbəkə). Hər hesabın funksiya işə düşəndən sonrakı ilk girişi yalnız "
                "yadda saxlanır, bildiriş getmir.",
            ),
        ),
        spec_cls(
            KEY_NOTICE_STAFF, LOGIN_GROUP, "bool",
            lambda: bool(getattr(settings, "NEW_DEVICE_NOTICE_STAFF", True)),
            pgettext_lazy(_CTX, "Yeni cihazdan giriş bildirişi — müəllim və əməkdaşlar"),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa müəllim və əməkdaş hesabına əvvəl görünməmiş cihazdan və ya yerdən giriş olanda hesab "
                "sahibinə sistem bildirişi gedir. Hər hesabın funksiya işə düşəndən sonrakı ilk girişi yalnız yadda "
                "saxlanır, bildiriş getmir.",
            ),
        ),
        *(_role_spec(spec_cls, role, label) for role, label in ROLES),
        spec_cls(
            KEY_SCORE_PERMISSION_ROLES, GROUP[0], "bool", lambda: True,
            pgettext_lazy(_CTX, "Bal dəyişmə səlahiyyəti olan digər rollar"),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa yuxarıdakı siyahıda olmayan, amma jurnalda düzəliş, imtahan balının daxil edilməsi, "
                "apellyasiya qərarı və ya başqa müəllimin jurnalında birbaşa redaktə səlahiyyəti olan rollara da eyni "
                "qayda tətbiq olunur. Müəllim və tələbə rollarına aid deyil.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarları əlavə edir; «outside_totp» qrupunu bir dəfə qoşur (idempotent)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    if any(code == GROUP[0] for code, _label in groups):
        return groups
    return groups + (GROUP,)


def _get(key):
    from core import runtime_settings

    return runtime_settings.get(key)


def new_device_notice_enabled(kind: str) -> bool:
    """``kind`` — ``"student"`` | ``"staff"``."""
    return bool(_get(KEY_NOTICE_STUDENTS if kind == "student" else KEY_NOTICE_STAFF))


def enabled_score_roles() -> tuple:
    """Kənardan iki addımlı təsdiq tələb olunan (yandırılmış) rol adları — sabit sıra."""
    return tuple(role for role in ROLE_NAMES if bool(_get(ROLE_PREFIX + role)))


def score_permission_roles_enabled() -> bool:
    return bool(_get(KEY_SCORE_PERMISSION_ROLES))


__all__ = [
    "GROUP",
    "KEY_NOTICE_STAFF",
    "KEY_NOTICE_STUDENTS",
    "KEY_SCORE_PERMISSION_ROLES",
    "ROLES",
    "ROLE_NAMES",
    "ROLE_PREFIX",
    "build_specs",
    "enabled_score_roles",
    "new_device_notice_enabled",
    "register",
    "score_permission_roles_enabled",
]
