"""«İmtahan balının daxil edilməsi» — YADDA SAXLAMADAN SONRA YOXLAMA (sahib 2026-12-12).

Sahib: «imtahan balı daxil edildikdən sonra 100 % əmin olmaq lazımdır ki, ballar bazaya yazılıb və heç bir bal
itməyib. Yadda saxlayandan sonra yoxlasın: göndərilən bal bazadakı ilə eynidirmi; deyilsə — bu tələbələrin balı
yadda saxlanmadı, yenidən daxil edin.»

Yazıdan SONRA (eyni sorğuda) göndərilən sətirlər bazadan YENİDƏN oxunur və müqayisə olunur. Qaydalar DƏYİŞMİR —
yazıcının öz mesajı ilə rədd etdiyi sətirlər (``failed_by_enrollment``) burada sayılmır (onların mesajı artıq var);
burada tutulan yalnız SƏSSİZ itkidir: yazıcı «yazıldı / dəyişmədi» deyib, bazada isə başqa dəyər qalıb.

Müqayisə olunan sətirlər — istifadəçinin DƏYİŞDİYİ xanalar:

* boş xana (toxunma) sayılmır;
* ``orig`` (səhifə açılandakı dəyər) göndərilibsə və göndərilən cəm ona bərabərdirsə — toxunulmayıb, sayılmır;
* imtahan xanası (``score__`` / ``q__`` cəmi): final → ``FinalGrade.exam_score``, midterm → jurnalın «Midterm»
  xanası; apellyasiya / güzəşt sətri olan qeydiyyatda isə jurnaldakı imtahan balı (``exam_score_ledger``) —
  effektiv bal apellyasiya / güzəştlidir, imtahan xanası ondan əvvəlkini göstərir;
* apellyasiya xanası (``appeal__``): jurnalda qüvvədə olan apellyasiya balı.

Müqayisə göstərişlə eyni yuvarlaqlaşdırma ilə (``exam_score_stale.same``). Sorğu sayı sətir sayından asılı deyil
(≤ 4 sorğu).
"""

from __future__ import annotations

import uuid

from django.core.exceptions import ValidationError

from . import exam_score_stale
from .exam_score_ledger import ledger_for
from .models import Enrollment


def _uuid(value):
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        return None


def _expected(row, *, sheet, cap):
    """Sətrin göndərilən balı (sual balları varsa onların cəmi); boş / etibarsız → ``None`` (yoxlanmır)."""
    from .exam_score_entry import clean_row_score

    try:
        return clean_row_score(
            score=row.get("score"), question_scores=row.get("question_scores"), sheet=sheet, cap=cap
        )[1]
    except ValidationError:
        return None  # yazıcı onsuz da rədd edib (öz mesajı ilə)


def _changed_rows(rows, *, refused, sheet, cap) -> list:
    """``[(sətir, gözlənilən bal)]`` — istifadəçinin dəyişdiyi, rədd olunmamış sətirlər."""
    picked = []
    for row in rows:
        key = str(row.get("enrollment_id") or "")
        if not key or key in refused or _uuid(key) is None:
            continue
        expected = _expected(row, sheet=sheet, cap=cap)
        if expected is None:
            continue
        orig = row.get("orig")
        if orig is not None and exam_score_stale.same(expected, orig):
            continue  # toxunulmayıb (forma hər sətrin cari dəyərini göndərir)
        picked.append((row, expected))
    return picked


def _matches(expected, *candidates) -> bool:
    return any(exam_score_stale.same(expected, value) for value in candidates if value is not None)


def unsaved_rows(*, offering, assessment, rows, refused=None, sheet=None) -> list:
    """Yazıdan sonra bazada OLMAYAN göndərişlər: ``[{"id", "name", "value"}]`` (ada görə sıralı, qeydiyyat başına bir).

    ``rows`` — ``save_roster_scores``-a verilən sətirlər (imtahan + apellyasiya xanaları); ``refused`` — yazıcının
    öz mesajı ilə rədd etdiyi qeydiyyatlar (``failed_by_enrollment``), sayılmır.
    """
    from .exam_score_assessment import cap_for

    refused = {str(key) for key in (refused or ())}
    picked = _changed_rows(rows, refused=refused, sheet=sheet, cap=cap_for(offering, assessment))
    if not picked:
        return []
    ids = sorted({str(row["enrollment_id"]) for row, _ in picked})
    current = exam_score_stale.current_exam_scores(offering, assessment, ids)
    splits = ledger_for(ids, assessments=(assessment,), only_changed=True)
    missing = {}
    for row, expected in picked:
        key = str(row["enrollment_id"])
        split = splits.get((key, str(assessment)))
        if row.get("appeal_cell"):
            appeal = split.appeal if split is not None else None
            # QA 2026-12-19 (E/C1): apellyasiya balı indiki balla EYNİDİRSƏ yazıcı sətir yaratmır (dəyişiklik yoxdur) —
            # bu «yadda saxlanmadı» deyil; əks halda istifadəçi qırmızı xəbərdarlıqla sonsuz təkrar dövrünə düşürdü.
            saved = _matches(expected, appeal) if appeal is not None else _matches(expected, current.get(key))
        elif split is not None:
            saved = _matches(expected, split.exam, split.base)
        else:
            saved = _matches(expected, current.get(key))
        if not saved:
            missing.setdefault(key, str(int(expected)) if expected == expected.to_integral_value() else str(expected))
    return _with_names(offering, missing)


def _with_names(offering, missing) -> list:
    names = {}
    enrollments = Enrollment.objects.filter(offering=offering, pk__in=[_uuid(key) for key in missing]).select_related(
        "student"
    )
    for enrollment in enrollments:
        student = enrollment.student
        names[str(enrollment.pk)] = student.get_full_name() or student.username
    items = [{"id": key, "name": names.get(key, key), "value": value} for key, value in missing.items()]
    return sorted(items, key=lambda item: (item["name"].casefold(), item["id"]))


__all__ = ["unsaved_rows"]
