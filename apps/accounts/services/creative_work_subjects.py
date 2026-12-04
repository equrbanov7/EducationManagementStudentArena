"""«Fərdi yaradıcılıq işi fənləri» — RİM-in fənn siyahısı (sahib 2026-12-04).

Sahib: «Bir də bunu aktiv etmək üçün də yer olsun, əlavə fənn olarsa əlavə edə bilək.» Siyahı ``RuntimeSetting``
cədvəlində bir sətirdir (:data:`core.creative_work_rule.SUBJECTS_KEY`, dəyər ``{"subjects": ["<uuid>", …]}``) — hesab
yolları onu ``runtime_settings.overrides()`` keşindən oxuyur (sorğu yoxdur). Qayda: :mod:`core.creative_work_rule`.

Qapı «Sistem tənzimləmələri» ilə EYNİDİR (``runtime_settings_admin.can_manage`` — view-dadır). Hər yazı sətri
``select_for_update`` ilə kilidləyir (paralel iki «əlavə et» bir-birini silməsin), audit jurnalına köhnə → yeni
siyahı düşür, keş commit-dən sonra da sıfırlanır.
"""

from __future__ import annotations

from django.db import IntegrityError, transaction

from core import creative_work_rule as rule
from core import runtime_settings as rs
from core.audit import log_action
from core.constants import AuditAction

AUDIT_RESOURCE = "core.creative_work_subjects"
MAX_SUBJECTS = 500


class CreativeSubjectsError(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _row_model():
    from apps.accounts.models import RuntimeSetting

    return RuntimeSetting


def stored_ids() -> list[str]:
    """Bazadakı siyahı (keşsiz — idarə səhifəsi üçün), saxlanma sırası ilə."""
    row = _row_model().objects.filter(key=rule.SUBJECTS_KEY).values_list("value", flat=True).first()
    ids = rule.parse_subject_ids(row)
    raw = row.get("subjects") if isinstance(row, dict) else row
    ordered = [str(item).strip().lower() for item in (raw or []) if isinstance(item, str) and item.strip()]
    return [value for index, value in enumerate(ordered) if value in ids and value not in ordered[:index]]


def _subject_model():
    from django.apps import apps

    return apps.get_model("registrar", "Subject")


def _subjects(ids, organization=None):
    Subject = _subject_model()

    qs = Subject.objects.filter(pk__in=list(ids)).select_related("chair_unit")
    if organization is not None:
        qs = qs.filter(organization=organization)
    return qs


def _label(subject) -> str:
    return f"{subject.name} ({subject.code})" if subject.code else subject.name


def listed_rows(organization=None) -> tuple[list[dict], int]:
    """Siyahıdakı fənlər (ada görə) + kataloqda artıq tapılmayan id sayı (silinib / başqa təşkilat)."""
    ids = stored_ids()
    subjects = list(_subjects(ids, organization).order_by("name", "code"))
    rows = [
        {
            "id": str(subject.pk),
            "name": subject.name,
            "code": subject.code,
            "chair": getattr(subject.chair_unit, "name", "") or "",
            "archived": bool(getattr(subject, "is_archived", False) or not subject.is_active),
        }
        for subject in subjects
    ]
    return rows, max(0, len(ids) - len(rows))


def candidates(organization, query: str, *, offset: int, limit: int, listed_hint: str = "") -> tuple[list[dict], bool]:
    """Axtarışlı seçici: kataloqdakı aktiv fənlər (ad / kod üzrə dözümlü axtarış)."""
    Subject = _subject_model()
    from core.search_text import tolerant_q

    qs = Subject.objects.filter(is_active=True, is_archived=False).select_related("chair_unit")
    if organization is not None:
        qs = qs.filter(organization=organization)
    condition = tolerant_q(query or "", ("name", "code"), compact_fields=("code",))
    if condition is not None:
        qs = qs.filter(condition)
    page = list(qs.order_by("name", "code", "pk")[offset : offset + limit + 1])
    has_more = len(page) > limit
    listed = set(stored_ids())
    rows = []
    for subject in page[:limit]:
        row = {
            "id": str(subject.pk),
            "text": _label(subject),
            "label": subject.name,
            "meta": " · ".join(part for part in (subject.code, getattr(subject.chair_unit, "name", "")) if part),
        }
        if str(subject.pk).lower() in listed:
            row.update(disabled=True, hint=listed_hint)
        rows.append(row)
    return rows, has_more


# ── Yazı ────────────────────────────────────────────────────────────────────


def _locked_row():
    model = _row_model()
    try:
        with transaction.atomic():
            model.objects.get_or_create(key=rule.SUBJECTS_KEY, defaults={"value": {"subjects": []}})
    except IntegrityError:  # paralel yaradılıb — aşağıda kilidlə oxunur
        pass
    return model.objects.select_for_update().get(key=rule.SUBJECTS_KEY)


def _after_commit() -> None:
    rs.invalidate()
    transaction.on_commit(rs.invalidate)


def _clean(subject_ids) -> list[str]:
    wanted: list[str] = []
    for value in subject_ids:
        text = str(value or "").strip().lower()
        if text and text not in wanted:
            wanted.append(text)
    if len(wanted) > MAX_SUBJECTS:
        raise CreativeSubjectsError("too_many")
    return wanted


def _write(*, actor, change, request, organization, reason: str) -> dict:
    """Yeni siyahı KİLİDİN İÇİNDƏ, kilidlə oxunmuş siyahıdan hesablanır (``change(before) → ids``) — paralel iki
    yazı bir-birinin dəyişikliyini silmir. ``change`` ``CreativeSubjectsError`` ata bilər (heç nə yazılmır)."""
    with transaction.atomic():
        row = _locked_row()
        before = stored_ids()
        wanted = _clean(change(list(before)))
        added = [value for value in wanted if value not in before]
        removed = [value for value in before if value not in wanted]
        if not added and not removed:
            return {"added": [], "removed": []}
        user = actor if getattr(actor, "pk", None) else None
        row.value = {"subjects": wanted}
        row.updated_by = user
        row.save(update_fields=["value", "updated_by", "updated_at"])
        log_action(
            AuditAction.UPDATE,
            user=user,
            organization=organization,
            request=request,
            resource_type=AUDIT_RESOURCE,
            resource_id="system",
            resource_repr="Fərdi yaradıcılıq işi fənləri",
            reason=reason,
            old_values={"subjects": before},
            new_values={"subjects": wanted},
            changes={"added": added, "removed": removed},
        )
        _after_commit()
    return {"added": added, "removed": removed}


def set_subjects(*, actor, subject_ids, request=None, organization=None, reason: str) -> dict:
    """Siyahını ``subject_ids`` ilə əvəzləyir (sıra saxlanır). ``{"added": [...], "removed": [...]}``."""
    wanted = _clean(subject_ids)
    return _write(actor=actor, change=lambda _before: wanted, request=request, organization=organization, reason=reason)


def extend(*, actor, subject_ids, request=None, organization=None, reason: str) -> dict:
    """Siyahıya ƏLAVƏ edir (mövcudlar qalır) — seed əmri üçün; kilidli oxu ilə birləşdirilir."""
    extra = _clean(subject_ids)
    return _write(
        actor=actor,
        change=lambda before: [*before, *extra],
        request=request,
        organization=organization,
        reason=reason,
    )


def add(*, actor, subject_id, request=None, organization=None):
    """Fənni siyahıya əlavə edir; fənn (təşkilatda, aktiv) tapılmasa ``not_found``, artıq varsa ``already``."""
    subject = _subjects([subject_id], organization).filter(is_active=True).first() if _uuid_ok(subject_id) else None
    if subject is None:
        raise CreativeSubjectsError("not_found")
    value = str(subject.pk).lower()

    def change(before):
        if value in before:
            raise CreativeSubjectsError("already")
        return [*before, value]

    _write(actor=actor, change=change, request=request, organization=organization, reason="creative work subject added")
    return subject


def remove(*, actor, subject_id, request=None, organization=None) -> str:
    """Fənni siyahıdan çıxarır (yazılmış ballar silinmir). Qaytarır fənnin adı (və ya id)."""
    value = str(subject_id or "").strip().lower()

    def change(before):
        if value not in before:
            raise CreativeSubjectsError("not_listed")
        return [item for item in before if item != value]

    _write(
        actor=actor, change=change, request=request, organization=organization, reason="creative work subject removed"
    )
    subject = _subjects([value]).first() if _uuid_ok(value) else None
    return subject.name if subject is not None else value


def _uuid_ok(value) -> bool:
    import uuid

    try:
        uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        return False
    return True


__all__ = [
    "AUDIT_RESOURCE",
    "CreativeSubjectsError",
    "add",
    "candidates",
    "extend",
    "listed_rows",
    "remove",
    "set_subjects",
    "stored_ids",
]
