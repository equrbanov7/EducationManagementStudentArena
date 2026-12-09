"""Kurs sertifikat imtahanının GÖSTƏRİLƏN adı (sahib 2026-12-09: «mövcud olanlardan da götür»).

Seed edilmiş sertifikat imtahanlarının adı «Frontend Developer — sertifikat imtahanı» kimidir. «Sistem tənzimləmələri»
→ «Kurslar» açarı sönülüdürsə ad «— sertifikat imtahanı» SONLUĞU olmadan göstərilir («Frontend Developer»).

Yalnız GÖSTƏRİŞ: ``Exam.title`` nümunədə də, bazada da dəyişmir (heç bir yazı yolu qısa adı saxlaya bilməz).
Əhatə — yalnız KURSUN SERTİFİKAT İMTAHANI (``exam.course.certificate_exam_id == exam.pk``); imtahan mərkəzinin
eyni sonluqlu imtahanı (məs. «İngilis dili B2 — sertifikat imtahanı») toxunulmur.

* şablonlarda: ``{% load course_resources %}`` + ``{{ exam|exam_title }}``;
* Python-da: :func:`display_exam_title` (``apps.courses.public`` ilə ixrac olunur);
* ``values()`` sətirlərində: :func:`display_title_text` (``certificate_exam_id`` sütunu ilə).
"""

from __future__ import annotations

import re

from .switch import certificates_enabled

#: « — sertifikat imtahanı» sonluğu (az + 4 dil), tire / defis / en-tire ilə.
_SUFFIX = re.compile(
    r"\s*[—–-]\s*(?:s[eə]rt[iİıI]f[iİıI]kat\s+imtahan[ıi]|certificate\s+exam(?:ination)?|"
    r"сертификационный\s+экзамен|экзамен\s+на\s+сертификат|sertifika\s+sınavı|zertifikatsprüfung)\s*$",
    re.IGNORECASE,
)


def strip_certificate_suffix(title: str) -> str:
    """«X — sertifikat imtahanı» → «X»; sonluq yoxdursa (və ya ad yalnız sonluqdan ibarətdirsə) dəyişməz."""
    if not title:
        return title or ""
    stripped = _SUFFIX.sub("", title)
    return stripped if stripped.strip() else title


def has_certificate_suffix(title) -> bool:
    return bool(title) and _SUFFIX.search(str(title)) is not None


def display_title_text(title, *, is_certificate_exam: bool) -> str:
    """Xam ad + «kursun sertifikat imtahanıdırmı» → göstəriləcək ad (``values()`` sətirləri üçün)."""
    title = title or ""
    if not is_certificate_exam or not has_certificate_suffix(title) or certificates_enabled():
        return title
    return strip_certificate_suffix(title)


def is_course_certificate_exam(exam) -> bool:
    """İmtahan kursa bağlıdır və həmin kursun seçilmiş sertifikat imtahanıdır."""
    if exam is None or not getattr(exam, "pk", None) or not getattr(exam, "course_id", None):
        return False
    course = exam.course
    return course is not None and course.certificate_exam_id == exam.pk


def display_exam_title(exam) -> str:
    """``Exam`` nümunəsinin göstəriləcək adı. Ucuz yoxlamalar əvvəl — kurs yalnız sonluqlu adda oxunur."""
    if exam is None:
        return ""
    if isinstance(exam, dict):  # şablonda lüğət sətri gələrsə — adı olduğu kimi
        return str(exam.get("title") or "")
    title = getattr(exam, "title", "") or ""
    if not has_certificate_suffix(title) or certificates_enabled():
        return title
    return display_title_text(title, is_certificate_exam=is_course_certificate_exam(exam))


__all__ = [
    "display_exam_title",
    "display_title_text",
    "has_certificate_suffix",
    "is_course_certificate_exam",
    "strip_certificate_suffix",
]
