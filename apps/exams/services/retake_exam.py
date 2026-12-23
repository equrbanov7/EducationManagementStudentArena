"""«Təkrar imtahan (25%)» imtahan növü — tələbə siyahısı, şans, giriş qapısı (sahib 2026-12-22).

Sahib: «fənn seçiləcək, 25% təkrar imtahan seçiləcək, o fəndən kəsilən uşaqlar seçiləcək». İmtahan əslində
``final`` kateqoriyasıdır (``Exam.is_retake=True``) — zal, fərdi PIN, kompüter qapısı və apellyasiya dəyişmir. Fərq:

* alıcılar yalnız fəndən kəsilənlər siyahısından seçilir (``registrar.retake_exam_roster``) və ``allowed_users``-ə
  yazılır; qrup / hamıya açıq təyinat yoxdur;
* seçilmək üçün tələbənin əvvəlcədən 25% icazəsi olmalıdır (sahib 2026-12-23: «Yenidən imtahan cəhdi» bölməsi);
  icazəsi olmayan siyahıda görünür, sehrbaz xəbərdarlıq pəncərəsi ilə həmin bölməyə yönəldir (:func:`permit_links`);
* saxlananda icazə bu imtahana bağlanır (şans qeydi); şansı olmayan tələbə imtahana girə bilmir (:func:`block_reason`);
* bal yalnız «Təkrar imtahan (25%)» xanasına düşür — şans qeydi tapılmasa heç yerə yazılmır (``journal_sync``);
* tələbənin həmin fəndən əvvəl gördüyü suallar mümkün qədər düşmür (:func:`seen_question_ids`).

Registrar çağırış anında (lazy) import olunur — modulun qalan hissəsi ilə eyni qayda.
"""

from __future__ import annotations

import logging
from urllib.parse import urlencode

from django.contrib.auth import get_user_model
from django.db import transaction
from django.urls import reverse
from django.utils.translation import pgettext

from .formal_retake import EXAM_CHANCE_SECTION, FOCUS_PARAM_VALUE

logger = logging.getLogger(__name__)

#: Sehrbazın «Kateqoriya» seçimindəki virtual dəyər — bazada ``final`` + ``is_retake`` kimi saxlanır.
RETAKE_CATEGORY = "retake_25"

_CTX = "exams.retake_exam"


def is_retake_exam(exam) -> bool:
    return bool(getattr(exam, "is_retake", False))


def _roster_module():
    from apps.registrar.public import retake_exam_roster

    return retake_exam_roster


# ── siyahı ───────────────────────────────────────────────────────────────────


def _finished_or_open_attempt_ids(exam) -> set:
    from apps.exams.models import ExamAttempt

    return set(ExamAttempt.objects.filter(exam=exam, is_trial=False).values_list("user_id", flat=True))


def selected_ids(exam) -> set:
    """Saxlanmış 25% imtahanının tələbələri."""
    if not getattr(exam, "pk", None):
        return set()
    return set(exam.allowed_users.values_list("pk", flat=True))


def _other_retake_exams(organization, student_ids, exam) -> dict:
    """``student_id`` → seçildiyi, hələ vermədiyi BAŞQA 25% imtahanının adı (iki imtahan bir xanaya yazmasın)."""
    from apps.exams.models import Exam

    pending = _roster_module().pending_exam_ids(organization=organization, student_ids=student_ids)
    exam_ids = {pk for ids in pending.values() for pk in ids}
    exams = Exam.objects.filter(
        pk__in=exam_ids, organization=organization, is_retake=True, is_deleted=False, is_archived=False
    )
    if getattr(exam, "pk", None):
        exams = exams.exclude(pk=exam.pk)
    # Tələbə imtahandan çıxarılıbsa şans qeydi qala bilər — təyinatın özü yoxlanır.
    assigned = {}
    for exam_id, title, student_id in exams.filter(allowed_users__in=list(student_ids)).values_list(
        "pk", "title", "allowed_users"
    ):
        if exam_id in pending.get(student_id, ()):
            assigned.setdefault(student_id, title)
    return assigned


def failed_rows(organization, subject_id, *, exam=None, student_ids=None) -> list:
    """Fəndən kəsilənlər — sehrbazın siyahısı; ``block`` doludursa tələbə seçilə bilmir."""
    rows = _roster_module().roster(organization=organization, subject_id=subject_id, student_ids=student_ids)
    taken = _other_retake_exams(organization, [row["student_id"] for row in rows], exam) if rows else {}
    for row in rows:
        title = taken.get(row["student_id"])
        if title and not row["block"]:
            row["block"] = pgettext(_CTX, "Artıq başqa 25% imtahanına seçilib: «{title}».").format(title=title)
    return rows


def _existing_row(user, *, locked) -> dict:
    return {
        "id": user.pk,
        "name": (user.get_full_name() or "").strip() or user.username,
        "username": user.username,
        "group": "",
        "period": "",
        "subject_code": "",
        "main_score": "",
        "retake_score": "",
        "reason": "",
        "block": "",
        "selected": True,
        "locked": locked,
        "permitted": True,
        "journal": "",
    }


def permit_links(rows) -> dict:
    """Jurnal id → ``{"label", "url"}``: icazəsi olmayan tələbələrin «Yenidən imtahan cəhdi»ndəki siyahısı.

    Keçid jurnalı dəqiq açır (il, semestr, qrup, fənn); tələbə id-lərini (``chance_student``) klient əlavə edir."""
    links = {}
    for row in rows:
        offering = row["enrollment"].offering
        if row["permission"] is not None or row["block"] or str(offering.pk) in links:
            continue
        params = {
            "section": EXAM_CHANCE_SECTION,
            "chance_year": offering.period.year_display,
            "chance_period": str(offering.period_id),
            "chance_group": str(offering.group_id or ""),
            "chance_offering": str(offering.pk),
            "chance_assessment": "final",
            "chance_focus": FOCUS_PARAM_VALUE,
            "chance_reason": "retake_25",
        }
        links[str(offering.pk)] = {
            "label": " · ".join(part for part in (row["group"], row["period"]) if part),
            "url": f"{reverse('accounts:profile')}?{urlencode(params)}",
        }
    return links


def picker_rows(organization, subject_id, *, exam=None, rows=None) -> list:
    """Sehrbazın JSON sətirləri. Redaktədə imtahanın öz tələbələri həmişə görünür (sonradan keçmiş olsalar da);
    imtahana başlamış tələbə siyahıdan çıxarıla bilmir (``locked``)."""
    text = _roster_module().score_text
    chosen = selected_ids(exam) if exam is not None else set()
    started = _finished_or_open_attempt_ids(exam) if chosen else set()
    out = []
    for row in failed_rows(organization, subject_id, exam=exam) if rows is None else rows:
        student_id = row["student_id"]
        selected = student_id in chosen
        out.append(
            {
                "id": student_id,
                "name": row["name"],
                "username": row["username"],
                "group": row["group"],
                "period": row["period"],
                "subject_code": row["subject_code"],
                "main_score": text(row["exam_score"]),
                "retake_score": text(row["retake_score"]),
                "reason": row["reason"],
                "block": "" if selected else row["block"],
                "selected": selected,
                "locked": selected and student_id in started,
                "permitted": selected or row["permission"] is not None,
                "journal": str(row["enrollment"].offering_id),
            }
        )
    missing = chosen - {row["id"] for row in out}
    if missing:
        users = get_user_model().objects.filter(pk__in=missing).order_by("last_name", "first_name", "pk")
        out = [_existing_row(user, locked=user.pk in started) for user in users] + out
    return out


# ── saxlama ──────────────────────────────────────────────────────────────────


def _unpermitted_message(names) -> str:
    shown = ", ".join(names[:10])
    if len(names) > 10:
        shown += pgettext(_CTX, " və daha {n} nəfər").format(n=len(names) - 10)
    return pgettext(
        _CTX, "Əvvəlcə «Yenidən imtahan cəhdi» bölməsində 25% icazəsi verilməlidir. İcazəsi olmayanlar: {names}."
    ).format(names=shown)


def validate_selection(organization, subject_id, student_ids, *, exam=None) -> tuple:
    """``(yeni sətirlər, xəta mətni)`` — seçimi server siyahısı ilə yoxla (klientə etibar yoxdur)."""
    wanted = set(student_ids)
    if not wanted:
        return [], pgettext(_CTX, "Ən azı bir tələbə seçin.")
    existing = selected_ids(exam)
    removed = existing - wanted
    if removed and removed & _finished_or_open_attempt_ids(exam):
        return [], pgettext(_CTX, "İmtahana başlamış tələbəni siyahıdan çıxarmaq olmaz.")
    fresh = wanted - existing
    if not fresh:
        return [], ""
    rows = {row["student_id"]: row for row in failed_rows(organization, subject_id, exam=exam, student_ids=list(fresh))}
    if fresh - set(rows):
        return [], pgettext(_CTX, "Seçilmiş tələbələrdən biri bu fəndən kəsilənlər siyahısında deyil.")
    blocked = [row for row in rows.values() if row["block"]]
    if blocked:
        return [], "{name}: {why}".format(name=blocked[0]["name"], why=blocked[0]["block"])
    unpermitted = [row["name"] for row in rows.values() if row["permission"] is None]
    if unpermitted:
        return [], _unpermitted_message(unpermitted)
    return list(rows.values()), ""


def _exam_info(exam) -> dict:
    return {
        "id": exam.pk,
        "title": exam.title,
        "exam_type": exam.exam_type or "",
        "category": exam.exam_type_extended or "",
        "subject_id": exam.subject_id,
    }


@transaction.atomic
def apply_selection(exam, *, student_ids, new_rows, actor, request=None) -> list:
    """Alıcıları yaz, yenilərin icazəsini imtahana bağla, çıxarılanları burax → istifadəçiyə göstərilən xəbərdarlıqlar.

    PIN-ləri çağıran yaradır (``provision_exam_student_pins`` — alıcı siyahısından)."""
    roster = _roster_module()
    wanted = set(student_ids)
    # Paralel saxlama / bal ekranının şans dialoqu eyni tələbə üçün növbəyə düzülür.
    list(
        get_user_model()
        .objects.select_for_update()
        .filter(pk__in=wanted | selected_ids(exam))
        .order_by("pk")
        .values_list("pk", flat=True)
    )
    removed = selected_ids(exam) - wanted
    if removed:
        roster.release(
            organization=exam.organization, exam_id=exam.pk, student_ids=removed, actor=actor, request=request
        )
    refused = roster.grant(
        organization=exam.organization, exam=_exam_info(exam), rows=new_rows, actor=actor, request=request
    )
    refused_ids = {row["student_id"] for row, _why in refused}
    exam.allowed_users.set(wanted - refused_ids)
    exam.excluded_users.clear()
    exam.allowed_groups.clear()
    return [
        pgettext(_CTX, "{name} imtahana əlavə olunmadı: {why}").format(name=row["name"], why=why)
        for row, why in refused
    ]


# ── giriş qapısı ─────────────────────────────────────────────────────────────


def _no_chance_message() -> str:
    return pgettext(_CTX, "Bu fənn üzrə 25% təkrar imtahan şansınız yoxdur — İmtahan Mərkəzinə müraciət edin.")


def _check_failed_message() -> str:
    return pgettext(_CTX, "25% şansı yoxlanıla bilmədi — nəzarətçiyə və ya İmtahan Mərkəzinə müraciət edin.")


def block_reasons(exams, student) -> dict:
    """``{exam.pk: səbəb | None}`` — yalnız 25% imtahanları üçün, tək sorğu. Registrar xətası = buraxılmır."""
    ids = [exam.pk for exam in exams if is_retake_exam(exam)]
    if not ids:
        return {}
    try:
        opened = _roster_module().open_chance_exam_ids(student=student, exam_ids=ids)
    except Exception:  # noqa: BLE001 — fail-closed (``final_center.eligibility`` ilə eyni qayda)
        logger.exception("retake_exam: chance check failed for student %s", getattr(student, "pk", "?"))
        return {pk: _check_failed_message() for pk in ids}
    return {pk: None if pk in opened else _no_chance_message() for pk in ids}


def block_reason(exam, student):
    """25% şansı yoxdursa səbəb mətni, varsa ``None`` (yeni cəhdin bütün giriş yolları)."""
    return block_reasons([exam], student).get(exam.pk)


# ── suallar ──────────────────────────────────────────────────────────────────


def seen_question_ids(attempt, questions) -> set:
    """``questions``-dan tələbənin həmin fəndən əvvəlki imtahanlarında gördükləri (25% imtahanı deyilsə — boş).

    Eyni sual bank mənbəyi (``source_bank_question``) və ya eyni mətnlə tanınır; tək sorğu."""
    from apps.exams.models import ExamAnswer
    from apps.exams.services.question_bank import normalize_question_text

    exam = attempt.exam
    if not is_retake_exam(exam) or not exam.subject_id:
        return set()
    seen = (
        ExamAnswer.objects.filter(
            attempt__user_id=attempt.user_id,
            attempt__is_trial=False,
            attempt__exam__organization_id=exam.organization_id,
            attempt__exam__subject_id__in=_roster_module().subject_ids(exam.organization, exam.subject_id),
        )
        .exclude(attempt_id=attempt.pk)
        .values_list("question__source_bank_question_id", "question__text")
    )
    keys = set()
    for bank_id, text in seen:
        keys.update((("bank", bank_id), ("text", normalize_question_text(text or ""))))
    keys -= {("bank", None), ("text", "")}
    return {
        question.pk
        for question in questions
        if ("bank", question.source_bank_question_id) in keys
        or ("text", normalize_question_text(question.text or "")) in keys
    }


def prefer_unseen(questions, needed, seen) -> list:
    """Görülmüş sualları çıxar; qalan ``needed``-dən azdırsa çatışmayan qədərini geri qaytar (imtahan yarımçıq qalmır)."""
    if not seen:
        return questions
    fresh = [question for question in questions if question.pk not in seen]
    if len(fresh) >= needed:
        return fresh
    old = [question for question in questions if question.pk in seen]
    return fresh + old[: needed - len(fresh)]


__all__ = [
    "RETAKE_CATEGORY",
    "apply_selection",
    "block_reason",
    "block_reasons",
    "failed_rows",
    "is_retake_exam",
    "permit_links",
    "picker_rows",
    "prefer_unseen",
    "seen_question_ids",
    "selected_ids",
    "validate_selection",
]
