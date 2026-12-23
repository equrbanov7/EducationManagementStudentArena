"""Dərs redaktə pəncərəsinin «gördüyüm dəyər» yoxlaması (sahib 2026-12-23: «jurnala yazılan səssiz itməsin»).

Pəncərə dərsin BÜTÜN sahələrini göndərir: əvvəl açılmış vərəqdə yalnız saat dəyişəndə başqa yerdə yazılmış yeni mövzu
köhnəsi ilə əvəz olunurdu. İndi pəncərə açılanda gördüyü dəyərləri ``lesson_seen`` (JSON) aparır:

* istifadəçinin toxunmadığı sahə POST-dan çıxarılır — «sahə göndərilməyib» = dəyişmə, bazadakı dəyər qalır;
* istifadəçi dəyişib, baza hələ gördüyüdür (və ya onsuz da yeni dəyərdir) — yazılır;
* istifadəçi dəyişib, bazada isə başqası başqa dəyər yazıb — heç nə yazılmır, sahə və cari dəyəri göstərilir.

``lesson_seen`` gəlməyibsə (köhnə açıq vərəq, API) əvvəlki davranış qalır.
"""

from __future__ import annotations

import json

from django.utils.translation import pgettext

from .journal_topics import attach_syllabus_topics, posted_topic, posted_topic_week, shown_topic
from .models import LessonKind

FIELD = "lesson_seen"
_CTX = "registrar.lesson_edit"
#: açar → POST sahələri. Sıra — toqquşma mesajında göstərilmə sırası.
_POST_FIELDS = {
    "topic": ("lesson_topic", "lesson_topic_custom"),
    "date": ("lesson_date",),
    "time": ("lesson_time",),
    "kind": ("lesson_kind",),
    "hours": ("lesson_hours",),
    "instructor": ("lesson_instructor",),
    "room": ("lesson_room",),
    "lab_group": ("lesson_lab_group",),
    "seminar_group": ("lesson_seminar_group",),
}


def _labels() -> dict:
    return {
        "topic": pgettext(_CTX, "mövzu"),
        "date": pgettext(_CTX, "tarix"),
        "time": pgettext(_CTX, "dərs saatı"),
        "kind": pgettext(_CTX, "dərsin növü"),
        "hours": pgettext(_CTX, "saat"),
        "instructor": pgettext(_CTX, "müəllim"),
        "room": pgettext(_CTX, "otaq"),
        "lab_group": pgettext(_CTX, "laboratoriya qrupu"),
        "seminar_group": pgettext(_CTX, "seminar alt qrupu"),
    }


def _squash(value) -> str:
    return " ".join(str(value or "").split())


def _stored(lesson) -> dict:
    """Bazadakı dəyərlər — redaktə düyməsinin data-atributları ilə EYNİ mətn (``_jd_grid.html``)."""
    time = f"{lesson.start_time:%H:%M}|{lesson.end_time:%H:%M}" if lesson.start_time and lesson.end_time else ""
    return {
        "topic": _squash(shown_topic(lesson)),
        "date": lesson.date.isoformat(),
        "time": time,
        "kind": lesson.kind,
        "hours": f"{'p' if lesson.is_passive else ''}{lesson.hours}",
        "instructor": str(lesson.instructor_id or ""),
        "room": str(lesson.room_id or ""),
        "lab_group": str(lesson.lab_group or ""),
        "seminar_group": str(lesson.seminar_group or ""),
    }


def _seen(post) -> dict | None:
    try:
        data = json.loads(post.get(FIELD) or "")
    except ValueError:
        return None
    return {key: _squash(data.get(key)) for key in _POST_FIELDS} if isinstance(data, dict) and data else None


def _display(lesson, field, value) -> str:
    if not value:
        return "—"
    if field == "topic":
        return f"«{value}»"
    if field == "date":
        return lesson.date.strftime("%d.%m.%Y")
    if field == "time":
        return value.replace("|", "–")
    if field == "kind":
        return str(dict(LessonKind.choices).get(value, value))
    if field == "hours":
        return pgettext(_CTX, "%(n)s (passiv)") % {"n": lesson.hours} if lesson.is_passive else str(lesson.hours)
    if field == "instructor":
        return lesson.instructor.get_full_name() or lesson.instructor.username
    return str(lesson.room) if field == "room" else value


def merge(post, lesson):
    """``(POST, xəta mətni)`` — toxunulmamış sahələr POST-dan çıxarılır; toqquşma varsa mətn doludur."""
    seen = _seen(post)
    if seen is None:
        return post, ""
    attach_syllabus_topics([lesson], offering=lesson.offering)
    stored = _stored(lesson)
    merged = post.copy()
    conflicts = []
    for field, names in _POST_FIELDS.items():
        if not any(name in post for name in names):
            continue
        value = _squash(posted_topic(post) if field == "topic" else post.get(names[0]))
        untouched = value == seen[field]
        if field == "topic" and posted_topic_week(post):
            untouched = False  # təkrar başlığın BAŞQA plan sətri seçilib (MR-000377)
        elif field == "instructor" and not seen[field]:
            untouched = value == str(lesson.offering.instructor_id or "")  # boş müəllim — modal sahibi göstərir
        elif field in ("time", "hours", "date", "kind") and not value:
            untouched = True  # məcburi sahədir: boş dəyər «seçim siyahısında yoxdur» deməkdir, «sil» yox
        if untouched:
            for name in names:
                merged.pop(name, None)
        elif stored[field] not in (seen[field], value):
            conflicts.append(field)
    if not conflicts:
        return merged, ""
    labels = _labels()
    fields = "; ".join(f"{labels[field]} — {_display(lesson, field, stored[field])}" for field in conflicts)
    return merged, pgettext(
        _CTX,
        "Dərs yenilənmədi: siz pəncərəni açandan sonra bu sahə başqa vərəqdə dəyişdirilib. İndi: %(fields)s. "
        "Dərsi yenidən açıb yoxlayın, lazım olsa dəyişikliyi təkrar edin.",
    ) % {"fields": fields}


def ensure_unchanged(lesson) -> None:
    """Tranzaksiya içində: açılışı kilidləyir; sorğunun əvvəlində oxunan dərs bu arada dəyişibsə ``LessonRuleError``."""
    from .gradebook import LessonRuleError

    type(lesson.offering).objects.select_for_update().filter(pk=lesson.offering_id).exists()
    current = type(lesson).objects.filter(pk=lesson.pk).first()
    names = ("date", "start_time", "end_time", "kind", "hours", "is_passive", "topic", "syllabus_week")
    names += ("instructor_id", "room_id", "lab_group", "seminar_group")
    if current is None or any(getattr(current, name) != getattr(lesson, name) for name in names):
        raise LessonRuleError(
            pgettext(_CTX, "Dərs elə indi başqa vərəqdə dəyişdirildi — yenidən açıb təkrar yoxlayın.")
        )


__all__ = ["FIELD", "ensure_unchanged", "merge"]
