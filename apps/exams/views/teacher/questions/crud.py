"""teacher questions paketi — crud."""

import logging

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils.translation import pgettext

from apps.exams.domain.question_kinds import is_choice_question
from apps.exams.forms import ExamQuestionCreateForm
from apps.exams.models import ExamQuestion
from apps.exams.services.access_policy import _ensure_teacher, ensure_can_manage_exam_questions
from apps.exams.services.coding_definition import ensure_coding_question_for_exam_question
from apps.exams.services.language_variants import ensure_default_variant
from apps.exams.services.question_invariants import MODE_DELETE
from apps.exams.services.question_versioning import save_question_as_new_version, versioning_applies
from apps.exams.views.shared.tenant import get_teacher_exam_or_404
from core import form_drafts

from ._mutations import finish_mutation_request, run_question_mutation, wants_partial
from ._shared import (
    _append_navigation_query,
    _is_question_modal_request,
    _question_form_blocks,
    _question_post_data_with_default_block,
    _render_question_form_html,
    _resolve_question_bank_navigation,
)

logger = logging.getLogger(__name__)


def _invalidate_question_ids_cache(exam):
    """Canlı sessiyalar sual ID siyahısını keşdən oxuyur — dəyişiklikdən sonra köhnəlsin (best-effort)."""
    try:
        from core.cache import invalidate_exam_question_ids_cache

        invalidate_exam_question_ids_cache(exam.pk)
    except Exception:
        logger.warning("Exam question-ids cache invalidation failed for exam %s", exam.pk, exc_info=True)


def _detail_url_with_question_modal(exam, navigation_query, mode, question_id=None):
    """Detal səhifəsi + `?question_modal=create|edit[&question=<id>]` — JS modalı açır."""
    url = _append_navigation_query(reverse("exams:teacher_exam_detail", kwargs={"slug": exam.slug}), navigation_query)
    joiner = "&" if "?" in url else "?"
    url = f"{url}{joiner}question_modal={mode}"
    if question_id is not None:
        url = f"{url}&question={question_id}"
    return url


@login_required
def add_exam_question(request, slug):
    """
    Müəllim imtahana sual əlavə edir.
    Test imtahanı üçün variantlar da eyni formda daxil olunur.
    Yazılı imtahan üçün yalnız sual mətni + ideal cavab hissəsi istifadə edilir.
    """
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    ensure_can_manage_exam_questions(request.user, exam)
    blocks, created_default_block = _question_form_blocks(exam)
    is_modal_request = _is_question_modal_request(request)
    _, _, navigation_query = _resolve_question_bank_navigation(request)

    if request.method == "POST":
        form = ExamQuestionCreateForm(
            _question_post_data_with_default_block(request, created_default_block),
            request.FILES,
            exam_type=exam.exam_type,
            subject_blocks=blocks,
            exam=exam,
        )
        if form.is_valid():
            # Sualı yaradıq
            last_q = exam.questions.order_by("-order").first()
            next_order = (last_q.order + 1) if last_q else 1

            question = form.save(commit=False)
            question.exam = exam
            question.order = next_order

            # Seçilmiş dilin variantını təmin et (çoxdilli imtahan + student dil axını).
            question.language_variant = ensure_default_variant(exam, question.language)

            # Yazılı/praktiki imtahan üçün answer_mode-u zorla "single" edə bilərik
            if exam.exam_type in {"written", "coding"}:
                question.answer_mode = "single"
                if exam.exam_type == "written":
                    question.set_paint_enabled(form.cleaned_data.get("enable_paint"))
            elif exam.exam_type == "mixed" and question.answer_mode == "written":
                question.set_paint_enabled(form.cleaned_data.get("enable_paint"))

            # Audit 2026-09-13 backend F-07 (2026-09-14): sual + kodlaşdırma alt-qeydi +
            # variantlar BİR tranzaksiyada — variant yazısı sınsa variantsız sual qalmasın.
            with transaction.atomic():
                question.save()
                if exam.exam_type == "coding":
                    ensure_coding_question_for_exam_question(question, sync_existing=True)
                # Əgər exam tipi testdirsə → variantları yarat
                if is_choice_question(question, exam.exam_type):
                    form.create_options(question)

            # Invalidate the cached question ID list so live sessions see the change.
            try:
                from core.cache import invalidate_exam_question_ids_cache

                invalidate_exam_question_ids_cache(exam.pk)
            except Exception:
                # Best-effort: the cached ID list self-heals on its next TTL, so
                # a cache failure must not break question creation — but log it.
                logger.warning(
                    "Exam question-ids cache invalidation failed for exam %s",
                    exam.pk,
                    exc_info=True,
                )

            from apps.exams.services.difficulty import schedule_ai_question_difficulty_warmup

            schedule_ai_question_difficulty_warmup(exam, force=True)

            if is_modal_request:
                return JsonResponse({"success": True, "question_id": question.id})

            form_drafts.mark_saved(request)
            # hansı düyməyə basıldığını yoxlayaq
            if "save_and_continue" in request.POST:
                # eyni imtahan üçün yenidən boş formada aç
                return redirect(
                    _append_navigation_query(
                        reverse("exams:add_exam_question", kwargs={"slug": exam.slug}), navigation_query
                    )
                )
            else:
                # Sadəcə imtahan detalına qayıt
                return redirect(
                    _append_navigation_query(
                        reverse("exams:teacher_exam_detail", kwargs={"slug": exam.slug}),
                        navigation_query,
                    )
                )
        if is_modal_request:
            return JsonResponse(
                {
                    "success": False,
                    "html": _render_question_form_html(
                        request,
                        exam=exam,
                        form=form,
                        editing=False,
                        navigation_query=navigation_query,
                    ),
                },
                status=400,
            )
    else:
        if not is_modal_request:
            # SAHİB (2026-09-21): ayrıca «sual əlavə et» səhifəsi yoxdur — detal
            # səhifəsi açılır və modal avtomatik göstərilir (teacher_exam_detail.js).
            return redirect(_detail_url_with_question_modal(exam, navigation_query, "create"))
        form = ExamQuestionCreateForm(exam_type=exam.exam_type, subject_blocks=blocks, exam=exam)

    if is_modal_request:
        return render(
            request,
            "exams/teacher/partials/_question_form.html",
            {
                "exam": exam,
                "form": form,
                "editing": False,
                "is_modal": True,
                "question_navigation_query": navigation_query,
            },
        )

    return render(
        request,
        "exams/teacher/add_exam_question.html",
        {
            "exam": exam,
            "form": form,
            "editing": False,
            "is_modal": False,
            "question_navigation_query": navigation_query,
        },
    )


@login_required
def edit_exam_question(request, slug, question_id):
    """
    Mövcud sualı redaktə etmək (text, blok, cavab rejimi, vaxt, variantlar və s.).
    """
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    ensure_can_manage_exam_questions(request.user, exam)
    question = get_object_or_404(ExamQuestion, id=question_id, exam=exam)
    is_modal_request = _is_question_modal_request(request)
    _, _, navigation_query = _resolve_question_bank_navigation(request)

    blocks, created_default_block = _question_form_blocks(exam)
    # Sahib 2026-11-11: cavablanmış sual YERİNDƏ dəyişmir — forma «yeni versiya» yaradır, köhnə sual
    # deaktiv olunub keçmiş cəhdlər üçün olduğu kimi qalır (bax services/question_versioning.py).
    creates_version = versioning_applies(exam, question)
    version_context = {
        "creates_version": creates_version,
        "key_correction_url": reverse("appeals:manage_appeals") if creates_version else "",
    }

    if request.method == "POST":
        form = ExamQuestionCreateForm(
            _question_post_data_with_default_block(request, created_default_block),
            request.FILES,
            instance=question,
            exam_type=exam.exam_type,
            exam=exam,
            subject_blocks=blocks,  # <--- Vacib: Blokları formaya ötürürük
        )
        if form.is_valid():

            def prepare(q):
                # Seçilmiş dilin variantını təmin et (çoxdilli imtahan).
                q.language_variant = ensure_default_variant(exam, q.language)
                if exam.exam_type in {"written", "coding"}:
                    q.answer_mode = "single"
                    if exam.exam_type == "written":
                        q.set_paint_enabled(form.cleaned_data.get("enable_paint"))
                elif exam.exam_type == "mixed" and q.answer_mode == "written":
                    q.set_paint_enabled(form.cleaned_data.get("enable_paint"))

            replaced_id = None
            if creates_version:
                q, replaced_id = save_question_as_new_version(
                    exam, form, by_user=request.user, request=request, prepare=prepare
                )
                _invalidate_question_ids_cache(exam)
            else:
                q = form.save(commit=False)
                q.exam = exam
                prepare(q)
                with transaction.atomic():  # F-07 (2026-09-14) — bax `add_exam_question`
                    q.save()
                    if exam.exam_type == "coding":
                        ensure_coding_question_for_exam_question(q, sync_existing=True)
                    if is_choice_question(q, exam.exam_type):
                        form.save_options(q)
                    elif exam.exam_type == "mixed":
                        q.options.all().delete()  # variantlı sual yazılıya çevrilib

            from apps.exams.services.difficulty import schedule_ai_question_difficulty_warmup

            schedule_ai_question_difficulty_warmup(exam, force=True)

            version_message = ""
            if replaced_id is not None:
                version_message = pgettext(
                    "exams.view.questions.version",
                    "Sualın yeni versiyası yaradıldı. Köhnə sual deaktiv edildi — keçmiş cəhdlərdə olduğu "
                    "kimi qalır, ballar dəyişmədi.",
                )
                # Səhifəni yeniləməyən klient (sual bankı, X-QB-Partial) mesajı JSON-dan toast edir; qalanları
                # növbəti səhifə yüklənişində Django mesajı kimi görür.
                if not (is_modal_request and wants_partial(request)):
                    messages.success(request, version_message)
            if is_modal_request:
                return JsonResponse(
                    {
                        "success": True,
                        "question_id": q.id,
                        "new_version": replaced_id is not None,
                        "replaced_id": replaced_id,
                        "message": version_message,
                    }
                )

            form_drafts.mark_saved(request)
            if "save_and_continue" in request.POST:
                return redirect(
                    _append_navigation_query(
                        reverse("exams:add_exam_question", kwargs={"slug": exam.slug}), navigation_query
                    )
                )

            return redirect(
                _append_navigation_query(
                    reverse("exams:teacher_exam_detail", kwargs={"slug": exam.slug}),
                    navigation_query,
                )
            )
        if creates_version:
            # Forma yoxlaması yaddaşdakı instansı dəyişib — xəta formasında köhnə sualın bazadakı halı lazımdır.
            question = ExamQuestion.objects.get(pk=question.pk)
        if is_modal_request:
            return JsonResponse(
                {
                    "success": False,
                    "html": _render_question_form_html(
                        request,
                        exam=exam,
                        form=form,
                        editing=True,
                        question=question,
                        navigation_query=navigation_query,
                        extra_context=version_context,
                    ),
                },
                status=400,
            )
    else:
        if not is_modal_request:
            # SAHİB (2026-09-21): redaktə də modalda — ayrıca səhifə açılmır.
            return redirect(_detail_url_with_question_modal(exam, navigation_query, "edit", question.pk))
        form = ExamQuestionCreateForm(
            instance=question,
            exam_type=exam.exam_type,
            exam=exam,
            subject_blocks=blocks,  # <--- Vacib: Blokları formaya ötürürük
        )

    if is_modal_request:
        return render(
            request,
            "exams/teacher/partials/_question_form.html",
            {
                "exam": exam,
                "form": form,
                "editing": True,
                "question": question,
                "is_modal": True,
                "question_navigation_query": navigation_query,
                **version_context,
            },
        )

    return render(
        request,
        "exams/teacher/add_exam_question.html",
        {
            "exam": exam,
            "form": form,
            "editing": True,
            "question": question,
            "is_modal": False,
            "question_navigation_query": navigation_query,
            **version_context,
        },
    )


@login_required
def delete_exam_question(request, slug, question_id):
    """
    Sualı silmək – əvvəlcə təsdiq istənilir.
    """
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    ensure_can_manage_exam_questions(request.user, exam)
    question = get_object_or_404(ExamQuestion, id=question_id, exam=exam)
    _, _, navigation_query = _resolve_question_bank_navigation(request)

    if request.method == "POST":
        detail_url = _append_navigation_query(
            reverse("exams:teacher_exam_detail", kwargs={"slug": exam.slug}),
            navigation_query,
        )
        # QB 2026-09-30: son aktiv sual → təsdiq (imtahan deaktiv edilsin?) və ya
        # «imtahan istifadədədir» imtinası; bax _mutations.run_question_mutation.
        stop_response = run_question_mutation(
            request,
            exam,
            mode=MODE_DELETE,
            question_ids=[question.pk],
            redirect_url=detail_url,
        )
        if stop_response is not None:
            return stop_response
        # Invalidate the cached question ID list for this exam.
        try:
            from core.cache import invalidate_exam_question_ids_cache

            invalidate_exam_question_ids_cache(exam.pk)
        except Exception:
            # Best-effort: the cached ID list self-heals on its next TTL, so a
            # cache failure must not break question deletion — but log it.
            logger.warning(
                "Exam question-ids cache invalidation failed for exam %s",
                exam.pk,
                exc_info=True,
            )
        return finish_mutation_request(request, detail_url)

    # JS-siz geri düşmə (bax exams/teacher/confirm_delete.html şərhinə).
    detail_url = _append_navigation_query(
        reverse("exams:teacher_exam_detail", kwargs={"slug": exam.slug}),
        navigation_query,
    )
    return render(
        request,
        "exams/teacher/confirm_delete.html",
        {
            "confirm_title": pgettext("exams.view.questions.confirm", "delete_question_title"),
            "confirm_message": pgettext("exams.view.questions.confirm", "delete_question_message"),
            "confirm_target": question.text,
            "confirm_action": reverse(
                "exams:delete_exam_question",
                kwargs={"slug": exam.slug, "question_id": question.id},
            ),
            "cancel_url": detail_url,
        },
    )
