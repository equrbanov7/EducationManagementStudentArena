"""Dərs sətrinin «əvvəl → sonra» şəkli və audit izi (``gradebook_lessons``-dan ayrılıb, modul-ölçü büdcəsi).

Audit 2026-09-28 J-02: tarix / saat / növ dəyişikliyi «Dəyişiklik tarixçəsi»nə düşür. Sahib 2026-12-23: mövzu, dərs
saatı, otaq, müəllim və alt qrup da — əvəz olunan mövzu tarixçədən tapılıb qaytarıla bilsin.
"""

from __future__ import annotations

from . import grade_audit
from .models import LessonKind

_FIELDS = (
    ("date", "tarix"),
    ("hours", "saat"),
    ("kind", "növ"),
    ("is_passive", "passiv"),
    ("topic", "mövzu"),
    ("time", "vaxt"),
    ("room", "otaq"),
    ("instructor", "müəllim"),
    ("lab_group", "lab qrupu"),
    ("seminar_group", "seminar alt qrupu"),
)


def slot_key(lesson) -> tuple:
    """Dərsin cədvəl yerini müəyyən edən sahələr — dəyişməyibsə (yalnız mövzu düzəlişi) yer yoxlaması lazım deyil."""
    names = ("date", "start_time", "instructor_id", "kind", "lab_group", "seminar_group", "hours")
    return tuple(str(getattr(lesson, name, None)) for name in names)


def snapshot(lesson) -> dict:
    """Dərsin istifadəçi tərəfindən redaktə olunan sahələri (otaq və müəllim — id ilə, əlavə sorğu yoxdur)."""
    times = "-".join(f"{value:%H:%M}" for value in (lesson.start_time, lesson.end_time) if value)
    return {
        "date": lesson.date,
        "hours": lesson.hours,
        "kind": lesson.kind,
        "is_passive": lesson.is_passive,
        "topic": lesson.topic or "",
        "time": times,
        "room": lesson.room_id,
        "instructor": lesson.instructor_id,
        "lab_group": lesson.lab_group,
        "seminar_group": lesson.seminar_group,
    }


def _text(lesson, field, value) -> str:
    if value in (None, ""):
        return "—"
    if field == "kind":
        return str(dict(LessonKind.choices).get(value, value))
    if field == "is_passive":
        return "passiv" if value else "adi"
    if field == "room":
        room = type(lesson)._meta.get_field("room").related_model.objects.filter(pk=value).first()
        return str(room or value)
    if field == "instructor":
        user = type(lesson)._meta.get_field("instructor").related_model.objects.filter(pk=value).first()
        return (user.get_full_name() or user.username) if user else str(value)
    return str(value)


def log(offering, lesson, before, by_user, request=None) -> None:
    after = snapshot(lesson)
    item = f"{lesson.date} · {lesson.get_kind_display()}"
    changes = [
        {
            "student": "—",
            "item": f"{item} · dərs {label}",
            "old": _text(lesson, field, before.get(field)),
            "new": _text(lesson, field, after[field]),
        }
        for field, label in _FIELDS
        if before.get(field) != after[field]
    ]
    if changes:
        grade_audit.log_grade_changes(offering=offering, by_user=by_user, kind="mark", changes=changes, request=request)


__all__ = ["log", "snapshot"]
