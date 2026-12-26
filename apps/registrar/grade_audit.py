"""Qiymət dəyişikliyi audit izi — grade-change audit trail (U7.3).

Records *who* changed *which* grade, *when*, and *old → new* into the shared
``audit`` app (``AuditLog``, which already carries ``changes``/``old_values``/
``new_values`` JSON fields). Design goals:

* **Low noise** — one aggregated entry per save operation, not per cell.
* **Only real changes** — a cell is logged only when ``old != new`` (re-saving an
  unchanged grid produces zero audit entries).
* **Configurable failure policy** — ordinary grade entry remains best-effort,
  while formal correction workflows opt into fail-closed auditing so their
  domain mutation and audit evidence commit or roll back together.

The trail is queryable by ``resource_type`` (``registrar.grade.*``) +
``resource_id`` (the offering id) and is surfaced on the journal page
(:func:`get_grade_history`) so corrections are transparent to teachers/approvers.
"""

from __future__ import annotations

from decimal import Decimal

from apps.registrar.audit_write import create_audit_row
from apps.registrar.models import AttendanceStatus

# resource_type prefix — all grade-change kinds share it for a single-filter fetch.
_RESOURCE_PREFIX = "registrar.grade"


def student_label(enrollment) -> str:
    student = getattr(enrollment, "student", None)
    if student is None:
        return str(getattr(enrollment, "id", "?"))
    return student.get_full_name() or student.username


def score_repr(score) -> str:
    """Human/JSON-safe representation of a score cell (Decimal → str)."""
    if score is None or score == "":
        return "—"
    if isinstance(score, Decimal):
        return f"{score:.2f}".rstrip("0").rstrip(".")
    return str(score)


def _stamp_impersonation(changes, request):
    """«Başqasının adından» yazılıbsa siyahıya ƏSL aktorun möhürünü əlavə edir.

    `changes` burada SİYAHIDIR (core.audit-də lüğətdir), ona görə möhür ayrıca
    sətir kimi əlavə olunur — mövcud oxucular sətirləri gəzir, naməlum açar onları
    pozmur.
    """
    if request is None or not getattr(request, "is_view_as", False):
        return changes
    real_user = getattr(request, "real_user", None)
    if real_user is None or not getattr(real_user, "is_authenticated", False):
        return changes
    from core.audit import IMPERSONATION_KEY

    stamp = {
        IMPERSONATION_KEY: {
            "id": str(getattr(real_user, "pk", "")),
            "username": str(getattr(real_user, "username", ""))[:150],
            "mode": str(getattr(request, "view_as_mode", "") or ""),
        }
    }
    return list(changes) + [stamp]


def log_grade_changes(*, offering, by_user, kind, changes, fail_closed=False, request=None, reason=""):
    """Write one aggregated grade-change audit entry.

    ``kind``  — short slug (``mark`` / ``component`` / ``final`` / ``resit``).
    ``changes`` — list of ``{"student", "item", "old", "new"}`` (already filtered
    to actual changes; all values JSON-serialisable strings).
    ``fail_closed`` — re-raise storage errors for formal, transaction-bound
    workflows such as documented corrections.
    ``request`` — verilibsə və «başqasının adından» rejimi aktivdirsə sətrə ƏSL
    aktorun möhürü qoyulur (sahib qərarı, 2026-09-06: «RİM başqasının yerinə
    yaza bilər, amma RİM izi düşsün»). Möhür `core.audit` ilə EYNİ formadadır,
    ona görə hesabatlar bir açardan oxuyur.
    """
    if not changes:
        return
    # Audit 2026-09-28 DB-01: INSERT öz SAVEPOINT-ində (audit_write) — best-effort
    # rejimdə audit xətası artıq xarici jurnal tranzaksiyasını səssizcə geri
    # qaytarmır (əvvəl qiymətlər itir, müəllimə isə «yadda saxlanıldı» deyilirdi).
    create_audit_row(
        fail_closed=fail_closed,
        **grade_change_row(
            offering=offering, by_user=by_user, kind=kind, changes=changes, request=request, reason=reason
        ),
    )


def grade_change_row(*, offering, by_user, kind, changes, request=None, reason="") -> dict:
    """``log_grade_changes``-in yazdığı ``AuditLog`` sahələri (INSERT etmədən).

    2026-10-08: toplu imtahan balı yazısı (``exam_score_bulk``) eyni sətirləri bir
    INSERT-də yazır (``audit_write.create_audit_rows``) — forma burada, bir yerdədir.
    """
    changes = _stamp_impersonation(changes, request)
    from core.constants import AuditAction

    count = len(changes)
    new_values = {"count": count, **({"reason": reason} if reason else {})}
    actor_name = _actor_name(by_user)
    if actor_name:
        # Təhlükəsizlik auditi 2026-12-12 (OVERSIGHT-09): hesab sonra silinsə də (user → NULL)
        # dəyişikliyi kimin etdiyi sətirdə qalır.
        new_values["actor"] = actor_name
    return {
        "user": by_user if getattr(by_user, "pk", None) else None,
        "organization": offering.organization,
        "action": AuditAction.UPDATE,
        "resource_type": f"{_RESOURCE_PREFIX}.{kind}",
        "resource_id": str(offering.pk),
        "resource_repr": f"{offering.subject.code} — qiymət dəyişikliyi ({count})",
        "changes": changes,
        "new_values": new_values,
        "reason": f"{count} qiymət dəyişikliyi ({kind}).",
        **_request_fields(request),
    }


def _actor_name(user) -> str:
    if not getattr(user, "pk", None):
        return ""
    return ((user.get_full_name() or "").strip() or str(user.get_username() or ""))[:150]


def _valid_ip(value):
    import ipaddress

    try:
        return str(ipaddress.ip_address(str(value).strip())) if value else None
    except ValueError:
        return None


def _request_fields(request) -> dict:
    """Təhlükəsizlik auditi 2026-12-12 (OVERSIGHT-02): bal sətrinə IP / brauzer / sorğu id-si.

    ``core.audit.action_log_data`` ilə EYNİ mənbələr (etibarlı proxy IP qaydası) — kənar IP-dən
    və ya kampus xaricindən edilən dəyişikliklər sonradan nəzarət ekranında görünə bilsin.
    """
    if request is None or not hasattr(request, "META"):
        return {}
    from core.audit import audit_request_id
    from core.utils import get_client_ip

    fields = {"user_agent": (request.META.get("HTTP_USER_AGENT") or "")[:500]}
    ip = _valid_ip(get_client_ip(request))
    if ip:
        fields["ip_address"] = ip
    request_id = audit_request_id(request)
    if request_id:
        fields["request_id"] = request_id
    return fields


def deleted_lesson_labels(offering, lesson_ids) -> dict:
    """``{dərs id: «26.12.2026 · Seminar»}`` — silinmə sətrindən (``gradebook_lessons.delete_lesson``)."""
    from datetime import date

    from django.apps import apps as django_apps

    AuditLog = django_apps.get_model("audit", "AuditLog")
    found = {}
    for lesson_id in lesson_ids:
        changes = (
            AuditLog.objects.filter(
                organization=offering.organization,
                resource_type=f"{_RESOURCE_PREFIX}.mark",
                resource_id=str(offering.pk),
                changes__contains=[{"lesson_id": str(lesson_id)}],
            )
            .order_by("-created_at")
            .values_list("changes", flat=True)
            .first()
        )
        item = next((row["item"] for row in changes or () if row.get("lesson_id") == str(lesson_id)), "")
        day, _sep, rest = item.partition(" · ")
        if item:
            found[lesson_id] = f"{date.fromisoformat(day):%d.%m.%Y} · {rest}"[:120]
    return found


def log_backdated_lesson(*, offering, lesson, by_user, request=None):
    """Keçmiş tarixə açılan dərs sütununu audit izinə yaz (override əməliyyatı).

    2026-08 auditi: İKT/RİM rəhbəri və superuser ``allow_past`` ilə geriyə-dönük
    dərs aça bilir. Bu, qayıb limitinin MƏXRƏCİNİ (deməli imtahana buraxılışı)
    dəyişir, amma heç bir iz qoymurdu. Cari gündən əvvəlki tarix üçün iz yazılır."""
    from django.utils import timezone

    if lesson is None or lesson.date >= timezone.localdate():
        return
    log_grade_changes(
        offering=offering,
        by_user=by_user,
        kind="mark",
        changes=[
            {
                "student": "—",
                "item": f"{lesson.date} · {lesson.get_kind_display()}",
                "old": "—",
                "new": "keçmiş tarixə dərs açıldı (override)",
            }
        ],
        request=request,
    )


def log_selfwork_topic_removal(*, offering, topic_title, marks, by_user):
    """Silinmiş sərbəst iş mövzusunun apardığı təhvilləri audit izinə yaz.

    Mövzu silinəndə ``SelfWorkMark`` sətirləri CASCADE ilə gedir və tələbənin
    giriş balı düşür — yəni akademik nəticə dəyişir, amma əvvəl heç bir iz
    qalmırdı (2026-08 auditi). ``marks`` silmədən ƏVVƏL toplanır, qeyd isə
    silmə uğurlu olandan sonra yazılır."""
    title = (topic_title or "")[:60]
    log_grade_changes(
        offering=offering,
        by_user=by_user,
        kind="component",
        changes=[
            {"student": student_label(mark.enrollment), "item": f"Sərbəst iş · {title}", "old": "1", "new": "—"}
            for mark in marks
        ],
    )


_KIND_LABELS = {
    "mark": "Davamiyyət/bal",
    "component": "Komponent balı",
    "final": "Yekun imtahan",
    "resit": "Təkrar imtahan",
    "mark_refused": "Yazılmayan dəyişiklik (xana kilidli)",  # sahib 2026-12-07 — müəllimin rədd olunan cəhdi
}


def get_grade_history(*, offering, limit=20):
    """Recent grade-change entries for this offering (newest first)."""
    try:
        from django.apps import apps as django_apps

        AuditLog = django_apps.get_model("audit", "AuditLog")
        rows = (
            AuditLog.objects.filter(
                organization=offering.organization,
                resource_type__startswith=_RESOURCE_PREFIX,
                resource_id=str(offering.pk),
            )
            .select_related("user")
            .order_by("-created_at")[:limit]
        )
    except Exception:  # noqa: BLE001
        return []
    history = []
    for row in rows:
        kind = (row.resource_type or "").rsplit(".", 1)[-1]
        history.append(
            {
                "when": row.created_at,
                "user": row.user,
                "kind": kind,
                "kind_label": _KIND_LABELS.get(kind, kind),
                "changes": row.changes or [],
                "count": len(row.changes or []),
            }
        )
    return history


def mark_repr(status, score) -> str:
    """Compact attendance+score label for the audit trail (e.g. ``qb`` / ``iə 8``).

    2026-09-13: `gradebook._mark_repr`-dən köçürülüb (modul 600-sətir tavanında idi).
    """
    if status == AttendanceStatus.ABSENT:
        att = "qb"
    elif status == AttendanceStatus.EXCUSED:
        att = "üq"  # üzrlü qayıb (rəsmi düzəliş yolu ilə)
    else:
        att = "iə"
    return f"{att} {score_repr(score)}" if score is not None else att
