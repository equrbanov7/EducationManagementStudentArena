"""Birgə jurnalın göndərilən xanaları: toxunulmamış xana, xananın adı, serverdə saxlanan nüsxə (QA 2026-12-26).

* Forma BÜTÜN xanaları göndərir. Müəllimin dəyişmədiyi xana (dəyər = ``orig__``) yazıya getmir — açıq səhifədə başqa
  yerdə dəyişən (məs. üzrlü edilən) xana digər qrupların qeydlərini dayandırmır.
* Rədd mesajı hansı tələbənin hansı qeydi olduğunu deyir (:func:`describe`).
* Yazılmayan qeyd adi jurnaldakı kimi «Yazılmamış qeydlər»də qalır (:func:`watch`).
"""

from __future__ import annotations

import uuid
from collections import defaultdict

from django.utils.translation import pgettext

from . import journal_mark_version as mark_version
from . import journal_unwritten
from .journal_names import journal_student_name
from .models import Enrollment, Lesson

_CTX = "registrar.joint_journal"
_SHOWN = 5


def untouched(entry) -> bool:
    """Müəllim xananı dəyişməyib: göndərilən dəyər səhifənin serverdən aldığı dəyərdir.

    Cavabı itmiş göndərişi olan xana (``origsent__``) həmişə yoxlanılır; bal sahəsi yoxdursa əvvəlki bal qalır."""
    expected = entry.get("expected")
    if not expected or entry.get("expected_sent"):
        return False
    status, _sep, score = str(expected).partition("|")
    if status != entry.get("status"):
        return False
    if status == "absent" or "score" not in entry:
        return True
    return mark_version._score(score) == mark_version._score(entry.get("score"))


def _uuid(entry):
    try:
        return uuid.UUID(str(entry.get("enrollment_id")))
    except ValueError:
        return None


def _value(entry) -> str:
    return journal_unwritten.value_text("mark", f"{entry.get('status')}|{entry.get('score') or ''}")


def describe(offering_ids, entries) -> str:
    """«Məmmədov Əli (218 Mİ) — 11; …» — ən çox beş xana, qalanı say ilə."""
    entries = list(entries)
    students = {
        str(row.pk): row
        for row in Enrollment.objects.filter(
            offering_id__in=offering_ids, pk__in=[pk for pk in map(_uuid, entries[:_SHOWN]) if pk is not None]
        ).select_related("student__profile", "offering__group")
    }
    parts = []
    for entry in entries[:_SHOWN]:
        row = students.get(str(entry["enrollment_id"]))
        name = f"{journal_student_name(row.student)} ({row.offering.group.name})" if row is not None else "—"
        parts.append(f"{name} — {_value(entry)}")
    if len(entries) > _SHOWN:
        parts.append(f"+{len(entries) - _SHOWN}")
    return "; ".join(parts)


def rejected_message(offering_ids, entries) -> str:
    return pgettext(
        _CTX,
        "Birgə jurnalda heç bir xana yazılmadı. Bu qeydlər qəbul olunmadı: %(cells)s. Onları düzəldib yenidən yadda saxlayın.",
    ) % {"cells": describe(offering_ids, entries)}


def protected_message(offering_ids, entries) -> str:
    return pgettext(
        _CTX,
        "Birgə jurnalda heç bir xana yazılmadı. Üzrlü və ya qorunan davamiyyət qeydi burada dəyişmir: %(cells)s. "
        "Səhifəni yeniləyib qalan qeydləri yazın.",
    ) % {"cells": describe(offering_ids, entries)}


def outside_message(offering_ids, entries) -> str:
    return pgettext(
        _CTX,
        "Birgə jurnalda heç bir xana yazılmadı. Bu tələbə və ya dərs artıq bu jurnalda deyil: %(cells)s. "
        "Səhifəni yeniləyib qalan qeydləri yazın.",
    ) % {"cells": describe(offering_ids, entries)}


class _MemberPost:
    """Sorğunun bir qrupa aid xanaları — ``journal_unwritten.watch`` bir açılışla işləyir."""

    def __init__(self, request, post):
        self._request = request
        self.POST = post

    def __getattr__(self, name):
        return getattr(self._request, name)


def watch(request, joint) -> None:
    """Hər qrupun xanalarını öz açılışı üzrə izləyir: yazılmayan qeyd «Yazılmamış qeydlər»də qalır."""
    owner = {
        str(pk): offering_id
        for pk, offering_id in Lesson.objects.filter(offering_id__in=joint.offering_ids, kind=joint.kind).values_list(
            "pk", "offering_id"
        )
    }
    posts = defaultdict(dict)
    for name, value in request.POST.items():
        parts = name.split("__")
        if len(parts) == 3 and parts[1] in owner:
            posts[owner[parts[1]]][name] = value
    for offering in joint.offerings:
        if offering.pk in posts:
            journal_unwritten.watch(_MemberPost(request, posts[offering.pk]), offering, "mark")


__all__ = ["describe", "outside_message", "protected_message", "rejected_message", "untouched", "watch"]
