"""question_bank paketi — yaratma/emal/AI view-ları."""

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.db.models import Prefetch
from django.http import JsonResponse
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils.translation import pgettext, pgettext_lazy
from django.views.decorators.http import require_POST

from apps.exams.constants import EXAM_LANGUAGE_CHOICES
from apps.exams.models import ExamQuestion, QuestionBlock
from apps.exams.services.access_policy import _ensure_teacher, ensure_can_manage_exam_questions
from apps.exams.services.coding_definition import sync_coding_questions_for_exam
from apps.exams.services.language_variants import ensure_default_variant
from apps.exams.services.mixed_split import total_count_error
from apps.exams.views.shared.breadcrumbs import exam_breadcrumbs
from apps.exams.views.shared.tenant import get_teacher_exam_or_404
from core import form_drafts
from core.http_ids import parse_int

from ._helpers import (
    _append_navigation_query,
    _default_exam_language,
    _normalize_exam_language,
    _optional_block_points,
    _optional_non_negative_int,
    _parse_written_questions,
    _question_bank_title_context,
    _resolve_question_bank_navigation,
    _sync_written_block_questions,
    written_bank_questions,
)


@login_required
@require_POST
def ai_generate_question_bank(request, slug):
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    ensure_can_manage_exam_questions(request.user, exam)

    if exam.exam_type not in {"test", "written", "coding", "mixed"}:
        return JsonResponse(
            {
                "ok": False,
                "error": pgettext(
                    "exams.view.question_bank.ai.error",
                    "Bu imtahan tipi üçün AI sual yaratma dəstəklənmir.",
                ),
            },
            status=400,
        )

    # P4 (2026-07-02): generasiya worker-də icra olunur (fayl-çıxarma daxil);
    # eager/sinxron halda cavab köhnə forma ilə birə-birdir.
    from apps.exams.views.teacher.extract_jobs import start_ai_generation_job

    ai_exam_type = "written" if exam.exam_type == "coding" else exam.exam_type
    if ai_exam_type == "mixed":
        # «Test + Yazılı»: hansı bank səhifəsindən çağırılıbsa, o növ sual (test bankı ``question_kind=test`` göndərir).
        ai_exam_type = "test" if request.POST.get("question_kind") == "test" else "written"
    payload = {
        "exam_title": exam.title,
        "exam_type": ai_exam_type,
        "prompt_text": request.POST.get("prompt", ""),
        "source_text": (request.POST.get("source_text") or "").strip(),
        "question_count": request.POST.get("question_count") or 5,
        "difficulty": request.POST.get("difficulty") or "medium",
        "block_name": request.POST.get("block_name") or "",
        "language_code": request.LANGUAGE_CODE,
        "user_id": request.user.pk,
    }
    return start_ai_generation_job(
        request,
        payload=payload,
        uploaded=request.FILES.get("source_file") or request.FILES.get("ai_source_file"),
        service_error_message=pgettext(
            "exams.view.question_bank.ai.error",
            "AI sual yaratma alınmadı. Bir az sonra yenidən yoxlayın.",
        ),
    )


@login_required
def create_question_bank(request, slug):
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    ensure_can_manage_exam_questions(request.user, exam)
    navigation_from_section, navigation_return_to, navigation_query = _resolve_question_bank_navigation(request)

    # Mövcud blokları gətiririk ki, ekranda görsənsin
    # Paket C 2026-10-17: bloklar sualları ilə BİR prefetch-də (əvvəl hər blok üçün ayrıca sorğu — N+1).
    blocks = exam.question_blocks.order_by("order").prefetch_related(
        Prefetch("questions", queryset=written_bank_questions(exam).order_by("order"))
    )

    # Hər blok üçün sualları mətn formatına çeviririk (Textarea üçün)
    # Məsələn: [ {block_obj: block, text_content: "1. Salam\n2. Necəsən"}, ... ]
    blocks_data = []
    for block in blocks:
        questions = block.questions.all()
        # Sualları "1. Sual mətni" formatında birləşdiririk
        text_content = "\n".join([f"{q.order}. {q.text}" for q in questions])

        blocks_data.append(
            {
                "obj": block,
                "text_content": text_content,
                "paint_enabled": block.enable_paint if block.enable_paint is not None else exam.enable_paint,
            }
        )

    return render(
        request,
        "exams/teacher/create_question_bank.html",
        {
            "exam": exam,
            "blocks_data": blocks_data,
            "exam_crumbs": exam_breadcrumbs(
                request,
                exam,
                navigation_query=navigation_query,
                current=_question_bank_title_context(exam)["question_bank_page_title"],
            ),
            "question_bank_navigation_query": navigation_query,
            "navigation_from_section": navigation_from_section,
            "navigation_return_to": navigation_return_to,
            # Sualların dili seçicisi (test bankı ilə eyni davranış).
            "language_choices": EXAM_LANGUAGE_CHOICES,
            "selected_language": _default_exam_language(exam),
            **_question_bank_title_context(exam),
        },
    )


@login_required
def process_question_bank(request, slug):
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    ensure_can_manage_exam_questions(request.user, exam)
    _, _, navigation_query = _resolve_question_bank_navigation(request)

    if request.method == "POST":
        # Backend auditi 2026-09-13, F-07: blok silmə + imtahan + blok/sual
        # yazıları döngüdədir və dublikat ad xətası DÖNGÜNÜN ORTASINDA qayıdır —
        # əvvəlki bloklar artıq yazılmış qalırdı. İndi bütün yazı bir
        # tranzaksiyadadır; xəta budağı ``set_rollback`` ilə hamısını geri alır.
        # AI çətinlik warmup-u (arxa plan thread-i) QƏSDƏN blokdan KƏNARDADIR —
        # commit-dən əvvəl sualları görməzdi.
        with transaction.atomic():
            error_response = _apply_question_bank_post(request, exam, navigation_query)
            if error_response is not None:
                transaction.set_rollback(True)
                return error_response

        from apps.exams.services.difficulty import schedule_ai_question_difficulty_warmup

        schedule_ai_question_difficulty_warmup(exam, force=True)

        messages.success(request, pgettext_lazy("exams.view.question_bank.message", "bank_saved"))
        form_drafts.mark_saved(request)
        return redirect(
            _append_navigation_query(
                reverse("exams:teacher_exam_detail", kwargs={"slug": exam.slug}),
                navigation_query,
            )
        )

    return redirect(
        _append_navigation_query(
            reverse("exams:create_question_bank", kwargs={"slug": exam.slug}),
            navigation_query,
        )
    )


def _apply_question_bank_post(request, exam, navigation_query):
    """POST gövdəsini bazaya tətbiq edir; validasiya xətasında redirect, uğurda ``None``.

    Çağıran (``process_question_bank``) bunu ``transaction.atomic()`` içində
    işlədir və xəta cavabında geri alır (F-07).
    """
    # 1. Silinməli olan blokları silirik
    # F-01 (2026-09-14): pozuq id («abc») sadəcə ötürülür (əvvəl `ValueError` → 500, atomic geri alırdı).
    deleted_ids = [parse_int(d_id) for d_id in request.POST.get("deleted_block_ids", "").split(",")]
    if any(d_id is not None for d_id in deleted_ids):
        QuestionBlock.objects.filter(id__in=[d_id for d_id in deleted_ids if d_id is not None], exam=exam).delete()

    # 2. Ümumi sual sayını yenilə
    random_count = _optional_non_negative_int(request.POST.get("random_question_count"))
    if random_count is not None:
        split_problem = total_count_error(exam, random_count)
        if split_problem:
            messages.error(request, split_problem)
            return redirect(
                _append_navigation_query(
                    reverse("exams:create_question_bank", kwargs={"slug": exam.slug}),
                    navigation_query,
                )
            )
        exam.random_question_count = random_count
        exam.save()

    # Seçilmiş dil — bütün yazılı suallar bu dil variantına bağlanacaq.
    selected_language = _normalize_exam_language(request.POST.get("language"), exam)
    selected_variant = ensure_default_variant(exam, selected_language)

    # Adların təkrar olub-olmadığını yoxlamaq üçün set
    used_names = set()

    # ✅ Order hesablamaq üçün counter
    current_order = 1

    # 3. Blokları emal edirik
    for key, value in request.POST.items():
        if key.startswith("block_name_"):
            ui_id = key.split("_")[-1]
            block_name = value.strip()

            # Validation: Eyni sorğuda dublikat ad varmı?
            if block_name.lower() in used_names:
                messages.error(
                    request,
                    pgettext("exams.view.question_bank.message", "duplicate_block_name_request").format(
                        block_name=block_name
                    ),
                )
                return redirect(
                    _append_navigation_query(
                        reverse("exams:create_question_bank", kwargs={"slug": exam.slug}),
                        navigation_query,
                    )
                )
            used_names.add(block_name.lower())

            content_key = f"block_content_{ui_id}"
            content_text = request.POST.get(content_key, "")
            time_key = f"block_time_{ui_id}"
            time_val = _optional_non_negative_int(request.POST.get(time_key))
            block_points = _optional_block_points(request.POST.get(f"block_points_{ui_id}"))
            block_paint_enabled = request.POST.get(f"block_enable_paint_{ui_id}") == "on"
            db_id_key = f"block_db_id_{ui_id}"
            db_id = request.POST.get(db_id_key)

            # Validation: Bazada başqa blok eyni adda varmı? (özü xaric)
            existing_check = QuestionBlock.objects.filter(exam=exam, name__iexact=block_name)
            if db_id:
                existing_check = existing_check.exclude(id=db_id)

            if existing_check.exists():
                messages.error(
                    request,
                    pgettext("exams.view.question_bank.message", "block_name_exists_db").format(block_name=block_name),
                )
                return redirect(
                    _append_navigation_query(
                        reverse("exams:create_question_bank", kwargs={"slug": exam.slug}),
                        navigation_query,
                    )
                )

            if block_name:
                # Blok Yaradılması/Yenilənməsi
                if db_id:
                    # Bazada yoxlayırıq ki, silinməyibsə (concurrency üçün)
                    block_qs = QuestionBlock.objects.filter(id=db_id, exam=exam)
                    if block_qs.exists():
                        block = block_qs.first()
                        block.name = block_name
                        block.time_limit_minutes = time_val
                        block.points = block_points
                        block.enable_paint = block_paint_enabled
                        block.order = current_order  # ✅ Düzgün order
                        block.save()
                    else:
                        continue  # Blok tapılmadısa keçirik
                else:
                    block = QuestionBlock.objects.create(
                        exam=exam,
                        name=block_name,
                        time_limit_minutes=time_val,
                        points=block_points,
                        enable_paint=block_paint_enabled,
                        order=current_order,  # ✅ Düzgün order (ui_id deyil)
                    )

                # ✅ Növbəti blok üçün order artır
                current_order += 1

                # Sualların Parse edilməsi
                questions = _parse_written_questions(content_text) if content_text.strip() else []
                _sync_written_block_questions(
                    block, questions, language=selected_language, language_variant=selected_variant
                )
                # Sahib 2026-12-03: bölmə balı təyin edilibsə bölmənin BÜTÜN aktiv sualları (mətndən
                # sinxronlananlar + tək-tək əlavə olunanlar) bu balı alır — bir UPDATE sorğusu.
                # Boş dəyər sualların balına toxunmur. Deaktiv köhnə versiyalar (``replaces``)
                # keçmiş cəhdlər üçün OLDUĞU KİMİ qalır; keçmiş cavabların balını snapshot qoruyur.
                if block.points:
                    ExamQuestion.objects.filter(block=block, is_active=True).exclude(points=block.points).update(
                        points=block.points
                    )

    if exam.exam_type == "coding":
        sync_coding_questions_for_exam(exam)

    return None
