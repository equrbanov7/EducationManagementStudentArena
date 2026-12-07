"""«Risk altında olan tələbələr» — «Sistem tənzimləmələri» qrupu (sahib 2026-12-08).

Sahib: «Risk altında olan tələbə xəbərdarlığı — edək bunu». Qaydalar :mod:`apps.registrar.at_risk`-dədir; burada
yalnız RİM rəhbərinin dəyişə bildiyi dörd açar və onların OXU NÖQTƏLƏRİ var (çağıranlar açarları birbaşa oxumur):

* ``at_risk.enabled`` — xəbərdarlıqlar ümumiyyətlə göndərilirmi (defolt yanılı);
* ``at_risk.qb_remaining`` — q/b limitinə bu qədər (və ya az) qalanda xəbərdarlıq (defolt 1: «limitə 1 qalıb»);
* ``at_risk.midterm_percent`` — midterm balı maksimumun bu faizindən AZDIRSA xəbərdarlıq (defolt 40%; 0 — söndürülü);
* ``at_risk.digest_weekday`` — tyutor və dekanlığa həftəlik siyahının göndərildiyi gün (defolt bazar ertəsi).

``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

GROUP = ("at_risk", pgettext_lazy(_CTX, "Risk altında olan tələbələr"))

KEY_ENABLED = "at_risk.enabled"
KEY_QB_REMAINING = "at_risk.qb_remaining"
KEY_MIDTERM_PERCENT = "at_risk.midterm_percent"
KEY_DIGEST_WEEKDAY = "at_risk.digest_weekday"

#: ISO həftə günü (1 = bazar ertəsi … 7 = bazar) — ``date.isoweekday()`` ilə eyni.
MONDAY = "1"


def _weekday_choices() -> list:
    return [
        ("1", pgettext_lazy(_CTX, "Bazar ertəsi")),
        ("2", pgettext_lazy(_CTX, "Çərşənbə axşamı")),
        ("3", pgettext_lazy(_CTX, "Çərşənbə")),
        ("4", pgettext_lazy(_CTX, "Cümə axşamı")),
        ("5", pgettext_lazy(_CTX, "Cümə")),
        ("6", pgettext_lazy(_CTX, "Şənbə")),
        ("7", pgettext_lazy(_CTX, "Bazar")),
    ]


def build_specs(spec_cls) -> tuple:
    group = GROUP[0]
    return (
        spec_cls(
            KEY_ENABLED, group, "bool", lambda: bool(getattr(settings, "AT_RISK_ALERTS_ENABLED", True)),
            pgettext_lazy(_CTX, "Risk altında olan tələbələr barədə xəbərdarlıq"),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa q/b limitinə yaxınlaşan və ya midterm balı aşağı olan tələbəyə fənn üzrə bir dəfə "
                "bildiriş gedir, tyutor və dekanlıq isə həftədə bir dəfə öz tələbələrinin siyahısını alır. "
                "Söndürüləndə heç bir bildiriş getmir, kabinetdəki siyahı isə görünməyə davam edir.",
            ),
        ),
        spec_cls(
            KEY_QB_REMAINING, group, "int", lambda: int(getattr(settings, "AT_RISK_QB_REMAINING", 1)),
            pgettext_lazy(_CTX, "Q/b limitinə neçə qalanda xəbərdarlıq"),
            pgettext_lazy(
                _CTX,
                "Tələbənin fəndə q/b sayı limitə bu qədər (və ya daha az) qalanda xəbərdarlıq edilir. Məsələn 1: "
                "limit 6-dırsa 5 q/b olanda. 0 — yalnız limit dolanda. Limit jurnaldakı kimi hesablanır.",
            ),
            pgettext_lazy(_CTX, "q/b"), min=0, max=10,
        ),
        spec_cls(
            KEY_MIDTERM_PERCENT, group, "int", lambda: int(getattr(settings, "AT_RISK_MIDTERM_PERCENT", 40)),
            pgettext_lazy(_CTX, "Aşağı midterm balı"),
            pgettext_lazy(
                _CTX,
                "Midterm balı yazılıbsa və maksimumun bu faizindən azdırsa xəbərdarlıq edilir. Məsələn 40%: 30 ballıq "
                "midtermdə 12-dən az. 0 — midterm balına görə xəbərdarlıq edilmir.",
            ),
            "%", min=0, max=100,
        ),
        spec_cls(
            KEY_DIGEST_WEEKDAY, group, "choice", lambda: str(getattr(settings, "AT_RISK_DIGEST_WEEKDAY", MONDAY)),
            pgettext_lazy(_CTX, "Həftəlik siyahının günü"),
            pgettext_lazy(
                _CTX,
                "Tyutor və dekanlıq öz tələbələrinin həftəlik siyahısını bu gün səhər alır. Tələbəyə bildiriş isə "
                "həddi keçdiyi ilk səhər gedir.",
            ),
            choices=_weekday_choices,
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Qrupu və açarları əlavə edir; yeni ``GROUPS``-u qaytarır (idempotent)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    if any(code == GROUP[0] for code, _label in groups):
        return groups
    return groups + (GROUP,)


def _read(key: str, fallback):
    try:
        from core import runtime_settings

        return runtime_settings.get(key)
    except Exception:  # noqa: BLE001 — tənzimləmə oxunmasa da fon işi defoltla davam edir
        return fallback


def enabled() -> bool:
    return bool(_read(KEY_ENABLED, getattr(settings, "AT_RISK_ALERTS_ENABLED", True)))


def qb_remaining() -> int:
    return int(_read(KEY_QB_REMAINING, getattr(settings, "AT_RISK_QB_REMAINING", 1)))


def midterm_percent() -> int:
    return int(_read(KEY_MIDTERM_PERCENT, getattr(settings, "AT_RISK_MIDTERM_PERCENT", 40)))


def digest_weekday() -> int:
    value = _read(KEY_DIGEST_WEEKDAY, getattr(settings, "AT_RISK_DIGEST_WEEKDAY", MONDAY))
    try:
        day = int(value)
    except (TypeError, ValueError):
        return int(MONDAY)
    return day if 1 <= day <= 7 else int(MONDAY)


__all__ = [
    "GROUP",
    "KEY_DIGEST_WEEKDAY",
    "KEY_ENABLED",
    "KEY_MIDTERM_PERCENT",
    "KEY_QB_REMAINING",
    "build_specs",
    "digest_weekday",
    "enabled",
    "midterm_percent",
    "qb_remaining",
    "register",
]
