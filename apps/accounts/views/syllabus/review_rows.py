"""Təsdiq NÖVBƏSİNİN sətir view-modeli və RİSK çipləri (dizayn təhvili §3.3).

Burada domen sorğusu YOXDUR — :mod:`apps.syllabus.services` hazır versiyaları
verir, bu modul isə onları şablonun birbaşa dövr edə biləcəyi dict-lərə çevirir.

Risk çipləri dizayndakı dörd açarın BİRBAŞA qarşılığıdır və hər biri REAL
sahədən hesablanır (uydurma göstərici yoxdur):

===========  ==========================================================
``late``     ``submitted_at``-dən bəri ≥ 10 gün keçib (SLA pozuntusu)
``miss``     ``completion_percent < 100`` — bölmə çatışmır
``diff``     versiya BÖYÜKDÜR (``major``) və dosyenin təsdiqlənmişi var
``policy``   sərbəst iş strukturu universitet siyasətində YOXDUR (məs. 3×5)
===========  ==========================================================

Heç biri yoxdursa «risk yoxdur» yaşıl çipi göstərilir — dizayndakı davranış.
"""

from __future__ import annotations

from django.utils.translation import pgettext_lazy

from apps.syllabus.models import ChangeKind
from apps.syllabus.public import SyllabusStatus

from .labels import STATUS_TONES
from .rows import DETAIL_LABEL, detail_urls, offering_tags

_CTX = "accounts.syllabus"

_DASH = "—"

#: Gözləmə müddəti eşikləri — DEFAULT dəyərlər.
#:
#: ⚠️ HARDCODE DEYİL: həqiqi hədd təşkilat siyasətindən gəlir
#: (:mod:`apps.syllabus.policy` → ``sla_days`` = 5, ``escalation_days`` = 10).
#: Bu sabitlər yalnız təşkilat verilməyəndə (test/köhnə çağırış) fallback-dir.
LATE_DAYS = 10
WARN_DAYS = 5


def thresholds(organization=None) -> tuple:
    """``(warn, late)`` — SLA həddi və eskalasiya həddi (siyasətdən)."""
    from apps.syllabus.public import escalation_days, sla_days

    return sla_days(organization), escalation_days(organization)


RISK_LABELS = {
    "late": (pgettext_lazy(_CTX, "Eskalasiya həddini keçib"), "danger"),
    "miss": (pgettext_lazy(_CTX, "çatışmayan bölmə var"), "warning"),
    "policy": (pgettext_lazy(_CTX, "siyasət yoxlaması"), "warning"),
    "diff": (pgettext_lazy(_CTX, "böyük dəyişiklik"), "primary"),
    "none": (pgettext_lazy(_CTX, "risk yoxdur"), "success"),
}

_TODAY = pgettext_lazy(_CTX, "bugün gəlib")
_SLA_BREACH = pgettext_lazy(_CTX, "%(days)s gündür gözləyir — SLA %(sla)s gün")
_WAITING = pgettext_lazy(_CTX, "%(days)s gündür gözləyir")
_ACTIVE_VERSION = pgettext_lazy(_CTX, "%(version)s aktivdir")
_UNKNOWN_PERSON = pgettext_lazy(_CTX, "Müəllif göstərilməyib")
_NO_PROGRAM = pgettext_lazy(_CTX, "Proqram təyin edilməyib")
_NO_CHAIR = pgettext_lazy(_CTX, "Kafedra təyin edilməyib")


def person(user) -> str:
    """İnsanın göstəriş adı — boş qalmır (audit sətri «—» ilə oxunmur)."""
    if user is None:
        return str(_UNKNOWN_PERSON)
    full = (user.get_full_name() or "").strip() if hasattr(user, "get_full_name") else ""
    return full or getattr(user, "username", "") or str(_UNKNOWN_PERSON)


def waiting_days(version, *, now) -> int:
    moment = version.submitted_at
    if moment is None or now is None:
        return 0
    return max((now - moment).days, 0)


def wait_text(days: int, *, sla: int | None = None) -> str:
    """«bugün gəlib» / «N gündür gözləyir» — cədvəl və panel üçün EYNİ mətn.

    SLA verilibsə və aşılıbsa mətn həddi də göstərir («… — SLA 5 gün»), çünki
    rəng tək başına status daşıya bilməz (a11y: §7 «status yalnız rənglə deyil»).
    """
    if days == 0:
        return str(_TODAY)
    if sla and days > sla:
        return str(_SLA_BREACH) % {"days": days, "sla": sla}
    return str(_WAITING) % {"days": days}


def wait_tone(days: int, *, warn: int = WARN_DAYS, late: int = LATE_DAYS) -> str:
    if days >= late:
        return "danger"
    if days > warn:
        return "warning"
    return "muted"


def percent_tone(percent: int) -> str:
    """Dizayn: ≥90 % yaşıl, ≥70 % mavi, qalan sarı (növbə cədvəlinin eşikləri)."""
    if percent >= 90:
        return "success"
    if percent >= 70:
        return "primary"
    return "warning"


def risk_keys(version, *, days: int, policy_breach: bool, late: int = LATE_DAYS) -> list:
    keys = []
    if days >= late:
        keys.append("late")
    if (version.completion_percent or 0) < 100:
        keys.append("miss")
    if policy_breach:
        keys.append("policy")
    if version.change_kind == ChangeKind.MAJOR and version.syllabus.approved_version_id:
        keys.append("diff")
    return keys or ["none"]


def build_risks(version, *, days: int, policy_breach: bool, late: int = LATE_DAYS) -> list:
    rows = []
    for key in risk_keys(version, days=days, policy_breach=policy_breach, late=late):
        label, tone = RISK_LABELS[key]
        rows.append({"key": key, "label": label, "tone": tone})
    return rows


def build_queue_row(version, *, now, policy_breach: bool = False, warn: int = WARN_DAYS, late: int = LATE_DAYS) -> dict:
    """Bir təsdiq növbəsi sətri (dizayn §3.3 cədvəlinin 7 sütunu)."""
    syllabus = version.syllabus
    days = waiting_days(version, now=now)
    percent = version.completion_percent or 0
    approved = syllabus.approved_version
    urls = detail_urls(syllabus.pk)
    return {
        "version_id": str(version.pk),
        "syllabus_id": str(syllabus.pk),
        # «Baxışa keç» qərar panelini AÇIR (profil qabığında qalır); «Detallı
        # bax» isə sənədi AYRICA TABDA açır — ikisi fərqli səthlərdir.
        "detail_url": f"{urls['detail']}?version={version.pk}",
        "detail_label": DETAIL_LABEL,
        "code": syllabus.subject.code,
        "name": syllabus.subject.name,
        "program": syllabus.program.display_label if syllabus.program_id else str(_NO_PROGRAM),
        **offering_tags(syllabus.offering if syllabus.offering_id else None),
        "teacher": person(syllabus.author or version.submitted_by),
        "chair": syllabus.chair_unit.name if syllabus.chair_unit_id else str(_NO_CHAIR),
        "sent": version.submitted_at,
        "wait_days": days,
        "wait_text": wait_text(days, sla=warn),
        "wait_tone": wait_tone(days, warn=warn, late=late),
        "sla_breached": days > warn,
        "percent": percent,
        "percent_tone": percent_tone(percent),
        "version_label": version.label,
        "active_version": (str(_ACTIVE_VERSION) % {"version": approved.label} if approved is not None else _DASH),
        "risks": build_risks(version, days=days, policy_breach=policy_breach, late=late),
        "status_key": version.status,
        "status_label": SyllabusStatus(version.status).label,
        "status_tone": STATUS_TONES.get(version.status, "neutral"),
    }


__all__ = [
    "LATE_DAYS",
    "RISK_LABELS",
    "WARN_DAYS",
    "build_queue_row",
    "build_risks",
    "percent_tone",
    "person",
    "risk_keys",
    "thresholds",
    "wait_text",
    "wait_tone",
    "waiting_days",
]
