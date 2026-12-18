"""«Risk altında olan tələbələr» — bildirişlər (sahib 2026-12-08).

Kim nə alır:

* **Tələbə** — fənn başına, hər səviyyə üçün BİR DƏFƏ: «q/b limitinə yaxınlaşır» (``near``), «q/b limitini keçib»
  (``over``) və «midterm balı aşağıdır». Eyni fənn + eyni səviyyə üçün bildiriş heç vaxt təkrarlanmır
  (``AtRiskNotice`` açarı ``qb:near:<yazılış>`` …). Kağız midterm nəticəsi tələbəyə hələ açılmayıbsa
  (``exam_score_release``) midterm xəbəri açılandan sonrakı ilk işə qalır.
* **Tyutor, proqram koordinatoru, dekan, dekan müavini, dekanlıq laborantı** — həftədə bir dəfə
  (``at_risk.digest_weekday``, defolt bazar ertəsi) öz əhatəsindəki (üzvlüyün ``scope_unit`` alt-ağacı — kabinetdəki
  ``student.records_view`` yazı əhatəsi ilə eyni) risk altında olan tələbələrin siyahısı + kabinet bölməsinə keçid.
  Həftə ərzində ikinci dəfə getmir (``digest:<il>-W<həftə>``). Həftəlik gün buraxılıbsa (fon işi işləməyib) həmin
  həftənin növbəti günü göndərilir.

İdempotentlik: jurnal sətirləri və bildirişlər EYNİ tranzaksiyadadır; unikal indeks paralel ikinci işi dayandırır
(heç nə göndərilmir). «Sistem tənzimləmələri»ndə xəbərdarlıq söndürülübsə heç nə etmir.
"""

from __future__ import annotations

import logging

from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone

from core.permissions import has_permission

from . import at_risk
from .models import AtRiskNotice

logger = logging.getLogger(__name__)

_CTX = "registrar.at_risk"
#: Həftəlik siyahını alan rollar (sahib: «tyutor və dekanlıq»; tyutor = proqram koordinatoru, 2026-10-14).
DIGEST_ROLE_NAMES = ("tutor", "program_coordinator", "dean", "vice_dean", "dean_office_assistant")
#: Kabinet siyahısının və həftəlik siyahının əhatə açarı (tələbə reyestrinə baxış).
SCOPE_PERMISSION = "student.records_view"
#: Kabinet bölməsinin açarı (``apps/accounts`` — ``?section=at-risk-students``).
SECTION = "at-risk-students"
#: Həftəlik bildirişdə göstərilən sətir sayı — qalanı kabinet siyahısındadır.
DIGEST_LINES = 12


def _section_link(section: str) -> str:
    return f"{reverse('accounts:profile')}?section={section}"


def student_key(row, reason: str) -> str:
    if reason == at_risk.REASON_MIDTERM:
        return f"midterm:{row.enrollment_id}"
    return f"qb:{row.qb_level}:{row.enrollment_id}"


def digest_key(today) -> str:
    year, week, _day = today.isocalendar()
    return f"digest:{year}-W{week:02d}"


# ── Mətnlər (oxuyanın dilində — ``notifications.LText``) ─────────────────────


def _student_texts(row, reason: str):
    from apps.notifications.public import LText

    params = {"subject": row.subject_name, "count": at_risk._num(row.qb_count), "limit": at_risk._num(row.limit_qb)}
    if reason == at_risk.REASON_MIDTERM:
        title = LText("Midterm balınız aşağıdır", _CTX)
        message = LText(
            "%(subject)s fənnindən midterm balınız aşağıdır: %(score)s. Qalan dərslərdə fəal olun, sualınız varsa "
            "müəlliminizlə danışın.",
            _CTX,
            subject=row.subject_name,
            score=row.midterm_text(),
        )
    elif row.qb_level == at_risk.LEVEL_OVER:
        title = LText("Q/b limitini keçmisiniz", _CTX)
        message = LText(
            "%(subject)s fənnindən q/b limitini keçmisiniz (%(count)s/%(limit)s). Bu fəndən imtahana "
            "buraxılmırsınız. Sualınız varsa tyutorunuza müraciət edin.",
            _CTX,
            **params,
        )
    elif row.qb_left > 0:
        title = LText("Q/b limitinə az qalıb", _CTX)
        message = LText(
            "%(subject)s fənnindən q/b limitinə %(left)s qalıb (%(count)s/%(limit)s). Limiti keçsəniz, bu fəndən "
            "imtahana buraxılmayacaqsınız.",
            _CTX,
            left=at_risk._num(row.qb_left),
            **params,
        )
    else:
        title = LText("Q/b limiti dolub", _CTX)
        message = LText(
            "%(subject)s fənnindən q/b limiti dolub (%(count)s/%(limit)s). Daha bir q/b olsa, bu fəndən imtahana "
            "buraxılmayacaqsınız.",
            _CTX,
            **params,
        )
    return title, message


def _reason_text(row):
    from apps.notifications.public import LText, lformat

    parts = []
    if row.qb_level == at_risk.LEVEL_OVER:
        parts.append(LText("q/b limiti keçib (%(qb)s)", _CTX, qb=row.qb_text()))
    elif row.qb_level:
        parts.append(LText("q/b limitinə yaxın (%(qb)s)", _CTX, qb=row.qb_text()))
    if row.midterm_low:
        parts.append(LText("aşağı midterm (%(score)s)", _CTX, score=row.midterm_text()))
    return lformat("; ".join("{%d}" % index for index in range(len(parts))), *parts)


def _digest_texts(rows):
    from apps.notifications.public import LText, lformat

    students = len({row.student_id for row in rows})
    title = LText("Risk altında olan tələbələr: %(count)s", _CTX, count=students)
    lines = [
        lformat("• {0} ({1}) — {2}: {3}", row.student_name, row.group_name or "—", row.subject_name, _reason_text(row))
        for row in rows[:DIGEST_LINES]
    ]
    intro = LText(
        "Bu həftə sizin %(count)s tələbəniz risk altındadır: q/b limitinə yaxındır və ya onu keçib, ya da midterm "
        "balı aşağıdır.",
        _CTX,
        count=students,
    )
    parts = [intro, *lines]
    if len(rows) > DIGEST_LINES:
        parts.append(LText("… və daha %(more)s sətir — tam siyahı kabinetdədir.", _CTX, more=len(rows) - DIGEST_LINES))
    return title, lformat("\n".join("{%d}" % index for index in range(len(parts))), *parts)


# ── Alıcılar ─────────────────────────────────────────────────────────────────


def digest_recipients(organization) -> dict:
    """``user_id → {"user", "unit_ids", "unit_paths"}`` — UNIT rolu + aktiv ``scope_unit``, BİR sorğu."""
    from apps.organizations.models import Membership
    from core.constants import RoleScopeType

    memberships = Membership.objects.filter(
        organization=organization,
        is_active=True,
        user__is_active=True,
        role__organization=organization,
        role__is_active=True,
        role__name__in=DIGEST_ROLE_NAMES,
        role__scope_type=RoleScopeType.UNIT,
        scope_unit__isnull=False,
        scope_unit__is_active=True,
    ).select_related("user", "role", "scope_unit")
    result: dict = {}
    for membership in memberships:
        if not has_permission(list(membership.role.permissions or []), SCOPE_PERMISSION):
            continue
        slot = result.setdefault(membership.user_id, {"user": membership.user, "unit_ids": set(), "unit_paths": set()})
        slot["unit_ids"].add(membership.scope_unit_id)
        if membership.scope_unit.path:
            slot["unit_paths"].add(membership.scope_unit.path)
    return result


def _recipient_rows(rows, recipient_id, slot) -> list:
    return [
        row
        for row in rows
        if row.student_id != recipient_id  # tələbə + heyət: öz sətri öz siyahısına düşmür
        and at_risk.path_in_scope(row.group_path, row.group_id, slot["unit_ids"], slot["unit_paths"])
    ]


# ── Göndərmə ─────────────────────────────────────────────────────────────────


def _sent_keys(organization, recipient_ids) -> set:
    ids = sorted({pk for pk in recipient_ids if pk is not None})
    if not ids:
        return set()
    return set(
        AtRiskNotice.objects.filter(organization=organization, recipient_id__in=ids).values_list("recipient_id", "key")
    )


def _student_items(organization, rows, sent) -> list:
    from apps.notifications.models import NotificationType

    link = _section_link("my-subjects")
    items = []
    for row in rows:
        for reason in row.reasons:
            if reason == at_risk.REASON_MIDTERM and row.midterm_hidden_for_student:
                continue
            key = student_key(row, reason)
            if (row.student_id, key) in sent:
                continue
            title, message = _student_texts(row, reason)
            items.append(
                {
                    "recipient_id": row.student_id,
                    "key": key,
                    "title": title,
                    "message": message,
                    "link": link,
                    "notification_type": NotificationType.GRADE,
                    "metadata": {
                        "event": "at_risk",
                        "reason": key.rsplit(":", 1)[0],
                        "offering_id": str(row.offering_id),
                    },
                    "organization": organization,
                }
            )
    return items


def _digest_items(organization, rows, recipients, sent, today) -> list:
    from apps.notifications.models import NotificationType

    key = digest_key(today)
    link = _section_link(SECTION)
    items = []
    for recipient_id, slot in recipients.items():
        if (recipient_id, key) in sent:
            continue
        own = _recipient_rows(rows, recipient_id, slot)
        if not own:
            continue
        title, message = _digest_texts(own)
        items.append(
            {
                "recipient_id": recipient_id,
                "key": key,
                "title": title,
                "message": message,
                "link": link,
                "notification_type": NotificationType.SYSTEM,
                "metadata": {"event": "at_risk_digest", "week": key.split(":", 1)[1], "rows": len(own)},
                "organization": organization,
            }
        )
    return items


def _deliver(organization, items) -> int:
    """Jurnal sətirləri + bildirişlər BİR tranzaksiyada; paralel təkrar iş → unikal indeks → heç nə getmir."""
    from apps.notifications.public import create_notifications

    if not items:
        return 0
    from django.contrib.auth import get_user_model

    users = get_user_model().objects.in_bulk(sorted({item["recipient_id"] for item in items}))
    items = [item for item in items if item["recipient_id"] in users]
    try:
        with transaction.atomic():
            AtRiskNotice.objects.bulk_create(
                [AtRiskNotice(organization=organization, recipient_id=i["recipient_id"], key=i["key"]) for i in items]
            )
            create_notifications(
                [
                    {
                        **{k: v for k, v in item.items() if k not in ("recipient_id", "key")},
                        "recipient": users[item["recipient_id"]],
                    }
                    for item in items
                ]
            )
    except IntegrityError:
        logger.warning("at_risk: parallel run for org %s — nothing sent twice", organization.pk)
        return 0
    return len(items)


def digest_due(today, weekday: int, *, force: bool = False) -> bool:
    """Həftəlik gün gəlib (və ya keçib) — buraxılmış gün həftənin növbəti günü tamamlanır; ``force`` — əl ilə."""
    return force or today.isoweekday() >= weekday


def run_for_organization(organization, *, today=None, force_digest: bool = False) -> dict:
    """Bir təşkilat üçün: tələbə bildirişləri (hər dəfə) + həftəlik siyahı (gün gəlibsə). Söndürülübsə — heç nə."""
    from core import runtime_settings_at_risk as settings_at_risk

    result = {"rows": 0, "students": 0, "digests": 0}
    if not settings_at_risk.enabled():
        result["disabled"] = True
        return result
    today = today or timezone.localdate()
    rows = at_risk.collect(organization)
    result["rows"] = len(rows)
    if not rows:
        return result
    want_digest = digest_due(today, settings_at_risk.digest_weekday(), force=force_digest)
    recipients = digest_recipients(organization) if want_digest else {}
    sent = _sent_keys(organization, [row.student_id for row in rows] + list(recipients))
    result["students"] = _deliver(organization, _student_items(organization, rows, sent))
    if recipients:
        result["digests"] = _deliver(organization, _digest_items(organization, rows, recipients, sent, today))
    return result


def run_all(*, today=None, force_digest: bool = False) -> dict:
    """Bütün aktiv təşkilatlar — cari semestri olmayanlar öz-özünə boş keçir."""
    from apps.organizations.models import Organization
    from core import runtime_settings_at_risk as settings_at_risk

    if not settings_at_risk.enabled():
        return {"disabled": True}
    totals = {"organizations": 0, "rows": 0, "students": 0, "digests": 0}
    for organization in Organization.objects.filter(is_active=True).order_by("pk"):
        outcome = run_for_organization(organization, today=today, force_digest=force_digest)
        totals["organizations"] += 1
        for key in ("rows", "students", "digests"):
            totals[key] += outcome.get(key, 0)
    return totals


__all__ = [
    "DIGEST_ROLE_NAMES",
    "SCOPE_PERMISSION",
    "SECTION",
    "digest_due",
    "digest_key",
    "digest_recipients",
    "run_all",
    "run_for_organization",
    "student_key",
]
