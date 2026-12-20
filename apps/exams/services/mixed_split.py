"""«Test + Yazılı» imtahanın BÖLGÜSÜ — neçə sual test, neçəsi yazılı (yoxlama rəyi 2026-12-20).

Qayda bir yerdədir, çünki ümumi sual sayı dörd yerdən dəyişir: imtahan forması, test bankı, yazılı bank və dil
variantının öz sayı. Əvvəl yalnız forma yoxlayırdı — bankdan say azaldılanda imtahan testsiz qalırdı.

* :func:`total_count_error` — yeni ümumi say bu imtahanın yazılı sayına uyğundurmu (0 = «hamısı», həmişə keçərli);
* :func:`exam_type_change_error` / :func:`convert_questions_to_written` — başqa növdən «Test + Yazılı»ya keçid;
* :func:`question_supply_error` — dərc qapısı: hər iki növdən kifayət qədər aktiv sual varmı (dil variantları daxil).
"""

from __future__ import annotations

from django.db.models import Count, Exists, OuterRef, Q
from django.utils.translation import pgettext

from apps.exams.domain.question_kinds import ANSWER_MODE_WRITTEN, CHOICE_ANSWER_MODES, MIXED_EXAM_TYPE


def split_error(*, total, written) -> str:
    """``1 ≤ yazılı < ümumi`` pozulubsa mesaj; ümumi say 0 / boşdursa («hamısı») bölgü bankdan gəlir → ``""``."""
    total = int(total or 0)
    if total <= 0 or 1 <= int(written or 0) < total:
        return ""
    return pgettext(
        "exams.form.exam.error",
        "Yazılı sual sayı ən azı 1 və ümumi sual sayından (%(total)s) az olmalıdır.",
    ) % {"total": total}


def total_count_error(exam, total) -> str:
    """Bu imtahanın ümumi sual sayını ``total`` etmək olarmı (yalnız «Test + Yazılı»da məhdudiyyət var)."""
    if exam.exam_type != MIXED_EXAM_TYPE:
        return ""
    return split_error(total=total, written=exam.written_question_count)


def _optionless(questions):
    """Variantlı rejimdə yazılmış, amma heç bir variantı olmayan suallar (yazılı / praktiki imtahandan qalan)."""
    from apps.exams.models import ExamQuestionOption

    return questions.filter(answer_mode__in=CHOICE_ANSWER_MODES).filter(
        ~Exists(ExamQuestionOption.objects.filter(question_id=OuterRef("pk")))
    )


def exam_type_change_error(exam, *, old_type, new_type) -> str:
    """Yazılmış cəhdi olan imtahanda «Test + Yazılı» ilə başqa növ arasında keçid olmaz.

    Cəhdin sualları çatdırılma anındakı növlə dondurulub (``question_snapshot``), imtahanın növü isə canlıdır:
    keçiddən sonra köhnə yazılı cavab «variantlı» sayılır, avtomatik 0 alır və müəllim onu düzəldə bilmir."""
    if not exam.pk or old_type == new_type or MIXED_EXAM_TYPE not in (old_type, new_type):
        return ""
    count = exam.attempts.filter(is_trial=False).count()
    if not count:
        return ""
    return pgettext(
        "exams.service.mixed_split",
        "Bu imtahanı artıq tələbələr yazıb (cəhd sayı: {count}) — növünü «Test + Yazılı» ilə başqa növ arasında "
        "dəyişmək olmaz. Yeni imtahan yaradın.",
    ).format(count=count)


def convert_questions_to_written(exam) -> int:
    """Variantsız köhnə sualları yazılı rejimə keçirir; dəyişən sual sayı.

    Yazılı / praktiki imtahanın suallarında ``answer_mode`` həmişə «single» saxlanılır. İmtahan «Test + Yazılı»
    olanda onlar variantsız test sualına çevrilirdi və hər tələbə 0 alırdı. Variantı olan suala toxunulmur."""
    return _optionless(exam.questions.all()).update(answer_mode=ANSWER_MODE_WRITTEN)


def _supply_by_language(exam) -> dict:
    """``{dil: (variantlı, yazılı)}`` — aktiv suallar; variantsız «test» sualı sayılmır."""
    from apps.exams.models import ExamQuestionOption

    has_options = Exists(ExamQuestionOption.objects.filter(question_id=OuterRef("pk")))
    rows = (
        exam.questions.filter(is_active=True)
        .order_by()
        .values("language")
        .annotate(
            choice=Count("pk", filter=Q(answer_mode__in=CHOICE_ANSWER_MODES) & Q(has_options)),
            written=Count("pk", filter=Q(answer_mode=ANSWER_MODE_WRITTEN)),
        )
    )
    return {row["language"]: (row["choice"], row["written"]) for row in rows}


def _scope_error(exam, *, total, choice, written) -> str:
    error = split_error(total=total, written=exam.written_question_count)
    if error:
        return error
    # «Hamısı» (0): say məhdudiyyəti yoxdur, amma hər növdən ən azı bir sual olmalıdır.
    written_needed = exam.written_question_count if total > 0 else 1
    choice_needed = total - written_needed if total > 0 else 1
    if choice >= choice_needed and written >= written_needed:
        return ""
    return pgettext(
        "exams.service.mixed_split",
        "«Test + Yazılı» imtahan üçün aktiv sual çatmır. Test: {choice} (lazımdır: {choice_needed}), "
        "yazılı: {written} (lazımdır: {written_needed}).",
    ).format(choice=choice, choice_needed=choice_needed, written=written, written_needed=written_needed)


def question_supply_error(exam) -> str:
    """Dərc qapısı: seçilmiş bölgü üçün hər iki növdən kifayət qədər aktiv sual yoxdursa səbəb, əks halda ``""``.

    Dil variantları varsa hər biri ayrıca yoxlanır (tələbə yalnız öz dilinin suallarını alır); sualsız variant
    tələbəyə göstərilmir və burada da sayılmır."""
    if exam.exam_type != MIXED_EXAM_TYPE:
        return ""
    from apps.exams.services.language_variants import active_variants, language_label

    supply = _supply_by_language(exam)
    exam_total = exam.random_question_count or 0
    variants = [variant for variant in active_variants(exam) if variant.language in supply]
    if not variants:
        choice = sum(counts[0] for counts in supply.values())
        written = sum(counts[1] for counts in supply.values())
        return _scope_error(exam, total=exam_total, choice=choice, written=written)
    for variant in variants:
        choice, written = supply[variant.language]
        # Ümumi say 0-dırsa seçim «hamısı»dır və variantın öz sayı işləmir (``randomizer._select_mixed_questions``).
        total = (variant.question_count_override or exam_total) if exam_total > 0 else 0
        error = _scope_error(exam, total=total, choice=choice, written=written)
        if error:
            if len(variants) == 1:
                return error
            return f"{variant.display_name or language_label(variant.language)}: {error}"
    return ""


def deactivate_if_short(exam, *, by_user=None, request=None) -> str:
    """Növü dəyişdirilmiş aktiv imtahan dərc qapısından keçmirsə onu deaktiv et və səbəbi qaytar.

    Bu anda imtahanı yazan yoxdur: cəhdi olan imtahanın növü dəyişmir (:func:`exam_type_change_error`)."""
    error = question_supply_error(exam)
    if error:
        from apps.exams.services.lifecycle import unpublish_exam

        unpublish_exam(exam, by_user=by_user, request=request)
    return error


__all__ = [
    "convert_questions_to_written",
    "deactivate_if_short",
    "exam_type_change_error",
    "question_supply_error",
    "split_error",
    "total_count_error",
]
