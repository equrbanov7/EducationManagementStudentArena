"""«RİM-ə müraciət yaz» — kilidli jurnal xanasının konteksti yeni müraciətə (sahib 2026-12-09).

Sahib: «kabinetdə kiminsə q/b-ni düzəltdirmək üçün RİM-ə müraciət et edəndə həmin tələbə ya da nəyə vurub edirsə
onun infosu da gəlmiş olsun — belə boş gəlir, müəllim elə bilir ki o data da gəlir, amma gəlmir».

Kilidli xana dialoqu (``journal_mark_lock.js``) Müraciətlər keçidinə YALNIZ id-ləri qoşur — ad, FİN və ya kod URL-ə
düşmür: ``jo`` (jurnal / açılış), ``jl`` (dərs), ``je`` (tələbənin jurnaldakı sətri). Mətni SERVER qurur:

* açılış aktiv təşkilatdadır və istifadəçi onu YAZA bilir (:func:`journal_access.can_edit_journal`) — başqasının
  jurnalının id-ləri ilə heç nə doldurulmur (``None``), dialoq adi boş formaya düşür;
* dərs bu açılışındır; sətir bu açılışındır və ya bu dərsdə həmin sətrin qeydi var;
* mövzu + mətn müəllimin dilindədir (texniki termin yoxdur) və göndərilməzdən əvvəl formada dəyişdirilə bilər.
"""

from __future__ import annotations

import uuid

from django.utils.translation import pgettext

_CTX = "registrar.journal_cell_application"

#: Müraciətlər keçidinin query açarları (``journal_mark_lock.js`` ilə EYNİ).
PARAM_OFFERING = "jo"
PARAM_LESSON = "jl"
PARAM_ENROLLMENT = "je"


def _uuid(value):
    try:
        return uuid.UUID(str(value or "").strip())
    except (TypeError, ValueError, AttributeError):
        return None


def _student_code(user) -> str:
    profile = getattr(user, "profile", None)
    return (getattr(profile, "institutional_identifier", None) or "").strip()


def _home_group_name(organization, enrollment, offering) -> str:
    from .student_academic_context import contexts_for_students

    context = contexts_for_students(organization_id=organization.id, student_ids=[enrollment.student_id]).get(
        enrollment.student_id
    )
    group = (context.home_group if context else None) or offering.group
    return getattr(group, "name", "") or "—"


def _current_value(mark) -> str:
    from .models import AttendanceStatus

    if mark is None:
        return pgettext(_CTX, "boş (—)")
    if mark.status == AttendanceStatus.ABSENT:
        return "q/b"
    if mark.status == AttendanceStatus.EXCUSED:
        return pgettext(_CTX, "üq (üzrlü qayıb)")
    if mark.score is not None:
        return pgettext(_CTX, "i/e, %(score)s bal") % {"score": f"{mark.score.normalize():f}"}
    return "i/e"


def _cell_label(lesson) -> str:
    from .gradebook import lesson_allows_score

    if lesson_allows_score(lesson):
        return pgettext(_CTX, "dərs xanası — davamiyyət və bal")
    return pgettext(_CTX, "dərs xanası — davamiyyət (q/b, i/e)")


def _resolve(user, organization, offering_id, lesson_id, enrollment_id):
    from .journal_access import can_edit_journal
    from .models import CourseOffering, Enrollment, Lesson, LessonMark

    offering = (
        CourseOffering.objects.select_related("subject", "group", "organization")
        .filter(organization=organization, pk=offering_id)
        .first()
    )
    if offering is None or not can_edit_journal(user, offering):
        return None
    lesson = Lesson.objects.filter(offering=offering, pk=lesson_id).first()
    enrollment = (
        Enrollment.objects.select_related("student", "student__profile")
        .filter(organization=organization, pk=enrollment_id)
        .first()
    )
    if lesson is None or enrollment is None:
        return None
    mark = LessonMark.objects.filter(lesson=lesson, enrollment=enrollment).first()
    if enrollment.offering_id != offering.id and mark is None:
        return None
    return offering, lesson, enrollment, mark


def cell_application_prefill(user, organization, params) -> dict | None:
    """``params`` (``request.GET``) → ``{"subject", "body"}``; id səhv, xana tapılmır və ya jurnal onun deyilsə ``None``."""
    ids = [_uuid(params.get(key)) for key in (PARAM_OFFERING, PARAM_LESSON, PARAM_ENROLLMENT)]
    if organization is None or not getattr(user, "is_authenticated", False) or None in ids:
        return None
    resolved = _resolve(user, organization, *ids)
    if resolved is None:
        return None
    offering, lesson, enrollment, mark = resolved

    from .journal_names import journal_student_name

    student = journal_student_name(enrollment.student)
    code = _student_code(enrollment.student)
    date = lesson.date.strftime("%d.%m.%Y")
    subject_name = offering.subject.name
    journal_group = getattr(offering.group, "name", "") or "—"
    subject = pgettext(_CTX, "Jurnal düzəlişi: %(student)s — %(subject)s, %(date)s") % {
        "student": student,
        "subject": subject_name,
        "date": date,
    }
    lines = [
        pgettext(_CTX, "Jurnalda dəyişdirilə bilməyən xananın düzəldilməsini xahiş edirəm."),
        "",
        pgettext(_CTX, "Tələbə: %(student)s") % {"student": student},
        pgettext(_CTX, "Tələbə kodu: %(code)s") % {"code": code or "—"},
        pgettext(_CTX, "Qrup: %(group)s") % {"group": _home_group_name(organization, enrollment, offering)},
        pgettext(_CTX, "Jurnal: %(subject)s — %(group)s") % {"subject": subject_name, "group": journal_group},
        pgettext(_CTX, "Dərs: %(date)s, %(kind)s") % {"date": date, "kind": lesson.get_kind_display()},
        pgettext(_CTX, "Xana: %(cell)s") % {"cell": _cell_label(lesson)},
        pgettext(_CTX, "Hazırkı qeyd: %(value)s") % {"value": _current_value(mark)},
        pgettext(_CTX, "Düzgün qeyd: "),
        "",
        pgettext(_CTX, "Səbəb: "),
    ]
    return {"subject": subject[:255], "body": "\n".join(lines)}


__all__ = ["PARAM_ENROLLMENT", "PARAM_LESSON", "PARAM_OFFERING", "cell_application_prefill"]
