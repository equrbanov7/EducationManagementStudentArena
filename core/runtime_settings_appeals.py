"""Apellyasiya «imtahan sonunda» rejimi — «Sistem tənzimləmələri» açarı (sahib 2026-10-20).

Sahib: «Apellyasiyanı imtahan bitən kimi verirsə düzgün cavabları da görür; sonradan (evdən) verirsə
YALNIZ sualları görür». Açar MÖVCUD «exam» qrupuna düşür (yeni qrup yaradılmır). Oxu nöqtəsi
:func:`appeal_onsite_minutes` — ``apps.appeals.services.onsite`` və nəticə səhifəsinin izahı onu çağırır,
açarı birbaşa oxumur.

``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

#: Açarın düşdüyü MÖVCUD qrup (``runtime_settings.GROUPS``-da artıq var).
GROUP_CODE = "exam"
KEY_ONSITE_MINUTES = "exam.appeal_onsite_minutes"
ONSITE_MINUTES_DEFAULT = 15
ONSITE_MINUTES_MIN = 0
ONSITE_MINUTES_MAX = 120
#: 2026-10-21 (sahib): «Hələlik məcburi olmasa da sənəd yükləmə yeri olsun, sonra məcburi edəcəyik».
KEY_DOCUMENT_REQUIRED = "exam.appeal_document_required"
#: 2026-12-15 (sahib): «İmtahan balının daxil edilməsi» ekranında (midterm + final, 25 % apellyasiyası da) İmtahan
#: Mərkəzi / RİM apellyasiya balını yazanda sənəd — AYRI açar (Apellyasiyalar bölməsinin qərarından asılı deyil).
#: «Hələlik söndür, sonra məcburi edəcəyik» → defolt söndürülü.
KEY_SCORE_DOCUMENT_REQUIRED = "exam.appeal_score_document_required"
#: 2026-12-15 (sahib): «müəllim adı yazmaq qalsın, amma sənəd yükləmək məcburi olmasın, onu könüllü saxla» — eyni ekranda
#: GÜZƏŞT, RİM təqdimatı ilə düzəliş və bitmiş dövrün yazıları. Ad, səbəb və qeyd məcburi qalır. Defolt söndürülü.
KEY_CHANGE_DOCUMENT_REQUIRED = "exam.score_change_document_required"


def _default_onsite_minutes() -> int:
    return int(getattr(settings, "APPEAL_ONSITE_MINUTES", ONSITE_MINUTES_DEFAULT))


def _default_document_required() -> bool:
    return bool(getattr(settings, "APPEAL_DOCUMENT_REQUIRED", False))


def _default_score_document_required() -> bool:
    return bool(getattr(settings, "APPEAL_SCORE_DOCUMENT_REQUIRED", False))


def _default_change_document_required() -> bool:
    return bool(getattr(settings, "EXAM_SCORE_CHANGE_DOCUMENT_REQUIRED", False))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_ONSITE_MINUTES, GROUP_CODE, "int", _default_onsite_minutes,
            pgettext_lazy(_CTX, "İmtahan sonunda apellyasiya müddəti"),
            pgettext_lazy(
                _CTX,
                "Final/midterm bitdikdən sonra neçə dəqiqə ərzində, universitet şəbəkəsindən və imtahanı verdiyi "
                "sessiyadan verilən apellyasiyada tələbə sualla yanaşı variantları, öz cavabını və düzgün cavabı "
                "görür. Bundan sonra (məsələn, evdən) verilən apellyasiyada yalnız suallar göstərilir. "
                "0 — bu rejim söndürülür (həmişə yalnız suallar).",
            ),
            pgettext_lazy(_CTX, "dəqiqə"), min=ONSITE_MINUTES_MIN, max=ONSITE_MINUTES_MAX,
        ),
        spec_cls(
            KEY_DOCUMENT_REQUIRED, GROUP_CODE, "bool", _default_document_required,
            pgettext_lazy(_CTX, "Apellyasiya qərarında sənəd məcburidir"),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa apellyasiya qərarı (qəbul/rədd) əsaslandırıcı sənəd (PDF, JPG və ya PNG, 10 MB-dək) "
                "yüklənmədən yadda saxlanılmır. Söndürüləndə sənəd yükləmək opsionaldır. Qərarı verən müəllimin "
                "seçilməsi hər iki halda məcburidir.",
            ),
        ),
        spec_cls(
            KEY_SCORE_DOCUMENT_REQUIRED, GROUP_CODE, "bool", _default_score_document_required,
            pgettext_lazy(
                _CTX, "İmtahan balının daxil edilməsində apellyasiya balı üçün sənəd məcburidir (midterm və final)"
            ),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa İmtahan Mərkəzi və RİM «Apellyasiya balı»nı (midterm, final və 25% təkrar imtahan) "
                "apellyasiya sənədi (qərar / ərizə) yüklənmədən yadda saxlaya bilmir. Söndürüləndə təsdiq "
                "pəncərəsində sənəd sahəsi qalır, amma istəyə bağlıdır. «Qeyd»də səbəb hər iki halda məcburidir.",
            ),
        ),
        spec_cls(
            KEY_CHANGE_DOCUMENT_REQUIRED, GROUP_CODE, "bool", _default_change_document_required,
            pgettext_lazy(_CTX, "İmtahan balının daxil edilməsində güzəşt və düzəliş üçün sənəd məcburidir"),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa güzəşt, RİM təqdimatı ilə düzəliş və bitmiş dövrün balları sənəd yüklənmədən yadda "
                "saxlanılmır. Söndürüləndə sənəd sahəsi qalır, amma istəyə bağlıdır. Güzəşt edən şəxsin adı, səbəb "
                "və qeyd hər iki halda məcburidir.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarı ``SPECS``-ə əlavə edir; ``GROUPS`` DƏYİŞMİR (açar mövcud «exam» qrupundadır)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    return groups


def appeal_onsite_minutes() -> int:
    """«İmtahan sonunda» apellyasiya müddəti (dəqiqə, 0..120). Oxunmasa / yararsızdırsa defolt."""
    try:
        from core import runtime_settings

        value = int(runtime_settings.get_int(KEY_ONSITE_MINUTES))
    except Exception:  # noqa: BLE001 — tənzimləmə oxunmasa da apellyasiya işləməlidir
        try:
            value = _default_onsite_minutes()
        except (TypeError, ValueError):
            value = ONSITE_MINUTES_DEFAULT
    return max(ONSITE_MINUTES_MIN, min(ONSITE_MINUTES_MAX, value))


def appeal_document_required() -> bool:
    """Apellyasiya qərarında əsaslandırıcı sənəd məcburidirmi (defolt ``False``)."""
    try:
        from core import runtime_settings

        return bool(runtime_settings.get_bool(KEY_DOCUMENT_REQUIRED))
    except Exception:  # noqa: BLE001 — oxunmasa defolt
        return _default_document_required()


def appeal_score_document_required() -> bool:
    """İmtahan balının daxil edilməsində apellyasiya balı üçün sənəd məcburidirmi (midterm + final; defolt ``False``)."""
    try:
        from core import runtime_settings

        return bool(runtime_settings.get_bool(KEY_SCORE_DOCUMENT_REQUIRED))
    except Exception:  # noqa: BLE001 — oxunmasa defolt (söndürülü)
        return _default_score_document_required()


def score_change_document_required() -> bool:
    """Güzəşt / RİM düzəlişi / bitmiş dövr yazısı üçün sənəd məcburidirmi (defolt ``False``)."""
    try:
        from core import runtime_settings

        return bool(runtime_settings.get_bool(KEY_CHANGE_DOCUMENT_REQUIRED))
    except Exception:  # noqa: BLE001 — oxunmasa defolt (söndürülü)
        return _default_change_document_required()


__all__ = [
    "GROUP_CODE",
    "KEY_CHANGE_DOCUMENT_REQUIRED",
    "KEY_DOCUMENT_REQUIRED",
    "KEY_SCORE_DOCUMENT_REQUIRED",
    "appeal_document_required",
    "appeal_score_document_required",
    "KEY_ONSITE_MINUTES",
    "ONSITE_MINUTES_DEFAULT",
    "appeal_onsite_minutes",
    "build_specs",
    "register",
    "score_change_document_required",
]
