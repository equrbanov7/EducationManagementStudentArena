"""
Protected media download view.

Private media files (submissions, exam uploads, lab files) must only be
accessible to authenticated users with verified ownership or organization
membership. This view enforces authentication and tenant/ownership checks
before serving files from MEDIA_ROOT.

In production with a properly configured nginx/caddy, set the X-Accel-Redirect
header and serve files from an internal location (e.g. ``/internal_media/``).
Set ``MEDIA_ACCEL_REDIRECT_URL`` to that internal prefix (e.g. ``/internal_media``).

Access-control model
--------------------
* Unauthenticated users are redirected to login for private paths.
* Superusers and Django staff may access all private files.
* For all other authenticated users access is verified by looking up the
  owning model record in the database and checking that the requester is
  either the file owner or has an active membership in the resource's
  organization at an appropriate role level.
* If ownership cannot be determined the request is **denied** (HTTP 403).

Access-checker registry (``_ACCESS_CHECKERS``)
-----------------------------------------------
Each private path prefix maps to a dedicated checker callable with the
signature ``(user, path: str) -> bool``.  Adding a new private prefix is a
two-step operation:

1. Register the path prefix in ``_PRIVATE_PREFIXES``.
2. Register a checker under the **same** prefix key in ``_ACCESS_CHECKERS``.

``_check_private_media_access`` iterates ``_ACCESS_CHECKERS`` in order and
dispatches to the first matching checker.  Unknown private prefixes are denied
by default.
"""

from __future__ import annotations

import mimetypes
import posixpath

from django.apps import apps as django_apps
from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.core.files.storage import default_storage
from django.db.models import Q
from django.http import FileResponse, Http404, HttpResponse
from django.shortcuts import redirect
from django.utils._os import safe_join
from django.views.decorators.http import require_GET

from core import media_policies
from core.upload_video import register_video_mimetypes

register_video_mimetypes()  # 2026-10-19: kurs videoları (.m4v slim image-də tanınmırdı) — düzgün Content-Type

# Geri uyğunluq: düzəliş sənədi siyasəti ``core.media_policies``-ə köçdü; köhnə
# ad (testlər/monkeypatch) eyni funksiyaya işarə edir.
_check_journal_correction_access = media_policies.check_journal_correction_access

# ⚠️ AĞ SİYAHI — yeganə İCTİMAİ səthlərin TAM siyahısı.
#
# 2026-09-10 (üçüncü eyni tipli P0-dan sonra): sinif təyini AĞ SİYAHIYA
# çevrildi. Əvvəl qayda «tanınmayan prefiks = ictimai» idi və bu, üç dəfə eyni
# nəticəni verdi — yeni model fayl sahəsi əlavə edən adam siyahını yeniləməyi
# unudurdu və sənəd autentifikasiyasız açılırdı (2026-09-02 imtahan yükləmələri,
# 2026-09-03 `student_movements/`, 2026-09-10 `workload_amendments/`).
# İndi əksinədir: BURADA olmayan HƏR prefiks məxfidir. Yeni ictimai səth
# əlavə etmək ŞÜURLU addım tələb edir; unutmaq isə səhv istiqamətdə — faylın
# bağlanması ilə — nəticələnir.
_PUBLIC_PREFIXES: tuple[str, ...] = (
    "post_images/",  # bloq şəkilləri — ictimai səhifədə görünür
    "course_covers/",  # kurs örtüyü — kataloqda görünür
    "org_logos/",  # təşkilat loqosu — giriş səhifəsində və PDF blankında
)

# Paths that always require authentication.
_PRIVATE_PREFIXES: tuple[str, ...] = (
    "avatars/",
    "course_resources/",
    "projects/submissions/",
    "exam_uploads/",
    "exam_paints/",
    "labs/",
    "question_media/",
    "bank_media/",
    "question_imports/",
    "import_jobs/",
    "trial_exams/",
) + media_policies.PRIVATE_PREFIXES

# Minimum role level considered "teacher-level" for access to sensitive files
# (lab_assistant = 50, teacher = 60; using 50 to include lab assistants).
_TEACHER_MIN_LEVEL = 50


def _is_private(path: str) -> bool:
    """Yol məxfidirmi? — DEFAULT **BƏLİ** (deny-by-default).

    ⚠️ Bu funksiya əvvəl əks istiqamətdə işləyirdi: yalnız `_PRIVATE_PREFIXES`
    və reyestrdəki prefikslər məxfi sayılırdı, QALANI isə ictimai. Nəticədə hər
    yeni fayl sahəsi siyahıya əlavə edilməyəndə sənəd sükutla açıq qalırdı — bu,
    üç ayrı P0 verdi (2026-09-02, 2026-09-03, 2026-09-10).

    İndi qayda tərsdir: yalnız `_PUBLIC_PREFIXES` ağ siyahısındakı yollar
    ictimaidir. `_PRIVATE_PREFIXES` və reyestr artıq təsnifat üçün deyil —
    onlar `_ACCESS_CHECKERS` ilə birlikdə KİMİN görəcəyini təyin edir; siyahıda
    olmayan məxfi yol isə `_check_private_media_access`-in son bəndində onsuz
    da RƏDD olunur.
    """
    clean = path.lstrip("/")
    return not clean.startswith(_PUBLIC_PREFIXES)


def _user_has_org_membership(user, organization, *, min_level: int = 0) -> bool:
    """Return True if *user* has an active membership in *organization*."""
    return user.memberships.filter(
        organization=organization,
        is_active=True,
        role__is_active=True,  # Təhlükəsizlik auditi 2026-12-12 (PLAT-03): deaktiv rol sənəd açmır
        role__level__gte=min_level,
    ).exists()


def _check_exam_upload_access(user, path: str) -> bool:
    """
    Verify access to ``exam_uploads/`` files.

    The student who submitted the file or any teacher-level member of the
    exam's organization may access it.
    """
    try:
        ExamAnswerFile = django_apps.get_model("exams", "ExamAnswerFile")

        af = ExamAnswerFile.objects.select_related(
            "answer__attempt__user",
            "answer__attempt__exam__organization",
        ).get(file=path)
        attempt = af.answer.attempt
        if attempt.user_id == user.id:
            return True
        org = attempt.exam.organization
        return _user_has_org_membership(user, org, min_level=_TEACHER_MIN_LEVEL)
    except ExamAnswerFile.DoesNotExist:
        return False


# Təhlükəsizlik auditi 2026-10-05: cəhd baxışı qaydası (EX28-09) — bax media_policies.
_check_exam_paint_access = media_policies.check_exam_paint_access


def _check_project_submission_access(user, path: str) -> bool:
    """
    Verify access to ``projects/submissions/`` files.

    The student who submitted, or any teacher-level member of the project's
    course organization, may access it.
    """
    try:
        ProjectSubmission = django_apps.get_model("projects", "ProjectSubmission")

        sub = ProjectSubmission.objects.select_related(
            "student",
            "project__course__organization",
        ).get(file=path)
        if sub.student_id == user.id:
            return True
        org = sub.project.course.organization
        return _user_has_org_membership(user, org, min_level=_TEACHER_MIN_LEVEL)
    except ProjectSubmission.DoesNotExist:
        return False


def _check_lab_file_access(user, path: str) -> bool:
    """
    Verify access to ``labs/`` files.

    Handles four storage sub-paths:
    * ``labs/teacher_files/`` – teacher-level org membership only.
    * ``labs/questions/``     – any member of the org (students may view).
    * ``labs/submissions/``   – student owner or teacher-level org membership.
    * ``labs/answers/``       – student owner or teacher-level org membership.
    """
    clean = path.lstrip("/")

    if clean.startswith("labs/teacher_files/"):
        try:
            Lab = django_apps.get_model("labs", "Lab")

            lab = Lab.objects.select_related("course__organization").get(teacher_files=path)
            return _user_has_org_membership(user, lab.course.organization, min_level=_TEACHER_MIN_LEVEL)
        except Lab.DoesNotExist:
            return False

    if clean.startswith("labs/questions/"):
        try:
            LabQuestion = django_apps.get_model("labs", "LabQuestion")

            lq = LabQuestion.objects.select_related("block__lab__course__organization").get(attachment=path)
            # Students who are members of the org may view question attachments.
            return _user_has_org_membership(user, lq.block.lab.course.organization, min_level=0)
        except LabQuestion.DoesNotExist:
            return False

    if clean.startswith("labs/submissions/"):
        try:
            LabSubmission = django_apps.get_model("labs", "LabSubmission")

            sub = LabSubmission.objects.select_related(
                "assignment__student",
                "assignment__lab__course__organization",
            ).get(submission_file=path)
            if sub.assignment.student_id == user.id:
                return True
            org = sub.assignment.lab.course.organization
            return _user_has_org_membership(user, org, min_level=_TEACHER_MIN_LEVEL)
        except LabSubmission.DoesNotExist:
            return False

    if clean.startswith("labs/answers/"):
        try:
            LabAnswer = django_apps.get_model("labs", "LabAnswer")

            ans = LabAnswer.objects.select_related(
                "student",
                "lab__course__organization",
            ).get(answer_file=path)
            if ans.student_id == user.id:
                return True
            return _user_has_org_membership(user, ans.lab.course.organization, min_level=_TEACHER_MIN_LEVEL)
        except LabAnswer.DoesNotExist:
            return False

    # Unknown labs/ sub-path — deny
    return False


def _check_question_media_access(user, path: str) -> bool:
    """Verify access to an exam question or option media file.

    Valid paths identify both the owning exam and the concrete question or
    option. Authors and teacher-level members may manage any valid target in
    that exam. A student may access a target only after an ``ExamAnswer`` for
    the target question has been created in one of their attempts on the same
    exam; an attempt alone must not expose undelivered random-pool questions.
    """
    clean = path.lstrip("/")
    parts = clean.split("/")
    if len(parts) < 4 or parts[0] != "question_media":
        return False

    exam_segment = parts[1]
    if not exam_segment.startswith("exam_"):
        return False
    exam_id_str = exam_segment[len("exam_") :]
    if not exam_id_str.isascii() or not exam_id_str.isdigit():
        return False

    target_segment = parts[2]
    target_kind, separator, target_id_str = target_segment.partition("_")
    if (
        separator != "_"
        or target_kind not in {"q", "opt"}
        or (target_id_str != "new" and (not target_id_str.isascii() or not target_id_str.isdigit()))
    ):
        return False

    exam_id = int(exam_id_str)
    ExamQuestion = django_apps.get_model("exams", "ExamQuestion")

    if target_kind == "q":
        questions = ExamQuestion.objects.select_related("exam__organization").filter(exam_id=exam_id)
        if target_id_str == "new":
            questions = questions.filter(Q(image=clean) | Q(video=clean))
        else:
            questions = questions.filter(pk=int(target_id_str))
        try:
            question = questions.get()
        except (ExamQuestion.DoesNotExist, ExamQuestion.MultipleObjectsReturned):
            return False
        media_names = {
            str(question.image.name or ""),
            str(question.video.name or ""),
        }
    else:
        ExamQuestionOption = django_apps.get_model("exams", "ExamQuestionOption")
        options = ExamQuestionOption.objects.select_related("question__exam__organization").filter(
            question__exam_id=exam_id
        )
        if target_id_str == "new":
            options = options.filter(image=clean)
        else:
            options = options.filter(pk=int(target_id_str))
        try:
            option = options.get()
        except (ExamQuestionOption.DoesNotExist, ExamQuestionOption.MultipleObjectsReturned):
            return False
        question = option.question
        media_names = {str(option.image.name or "")}
    if clean not in media_names:
        return False

    exam = question.exam
    if exam.organization_id is None:
        return False

    # The exam's author and teacher-level tenant members manage its media, but
    # only after the path target has been proven to belong to this exact exam.
    if getattr(exam, "author_id", None) == user.id:
        return True
    if _user_has_org_membership(user, exam.organization, min_level=_TEACHER_MIN_LEVEL):
        return True

    ExamAnswer = django_apps.get_model("exams", "ExamAnswer")
    return ExamAnswer.objects.filter(
        attempt__exam_id=exam.pk,
        attempt__user_id=user.id,
        question_id=question.pk,
    ).exists()


def _check_bank_media_access(user, path: str) -> bool:
    """Verify access to ``bank_media/bank_<id>/...`` files.

    The bank creator always has access. Tenant-owned banks are also visible to
    active teacher-level members of the same organization. Legacy banks
    without an organization remain private to their creator.
    """
    clean = path.lstrip("/")
    parts = clean.split("/")
    if len(parts) < 3 or parts[0] != "bank_media":
        return False

    bank_segment = parts[1]
    if not bank_segment.startswith("bank_"):
        return False
    bank_id = bank_segment[len("bank_") :]
    if not bank_id.isdigit():
        return False

    try:
        QuestionBank = django_apps.get_model("exams", "QuestionBank")
        bank = QuestionBank.objects.select_related("organization").get(pk=int(bank_id))
    except (QuestionBank.DoesNotExist, ValueError):
        return False

    if bank.created_by_id == user.id:
        return True
    if bank.organization_id is None or not bank.is_shared:
        return False
    # `accessible_banks()` imtahan mərkəzi istifadəçilərinə başqa müəllimin
    # shared bankını göstərmir; media endpoint-i də həmin görünürlükdən geniş
    # olmamalıdır. Property mərkəzləşdirilmiş rol həllindən gəlir.
    if getattr(user, "is_exam_center", False):
        return False
    # Bank sualları tələbəyə təqdim olunan imtahan mediası deyil; cavabları da
    # ehtiva edə bilər. Ona görə eyni tenant daxilində belə teacher-level RBAC
    # tələb olunur. Tələbə üçün seçilən sual ayrıca ``question_media/``-ya
    # köçürülür və onun öz imtahan/attempt icazəsi ilə qorunur.
    return _user_has_org_membership(
        user,
        bank.organization,
        min_level=_TEACHER_MIN_LEVEL,
    )


def _check_question_import_access(user, path: str) -> bool:  # noqa: ARG001
    """Deny direct HTTP access to temporary ``question_imports/`` files."""
    return False


def _check_import_job_access(user, path: str) -> bool:
    """Verify access to ``TextExtractionJob.file`` and ``result_file``.

    **Yalnız job sahibi.** Yüklənən fayl xam sual mənbəyidir (düzgün cavabları
    da daşıya bilər), ona görə eyni tenant daxilində belə paylaşılmır.
    Tapılmayan və dublikat uyğunluqlar da rədd olunur.
    """
    clean = path.lstrip("/")
    if not clean.startswith("import_jobs/") or clean == "import_jobs/":
        return False

    try:
        TextExtractionJob = django_apps.get_model("exams", "TextExtractionJob")
        job = TextExtractionJob.objects.get(Q(file=clean) | Q(result_file=clean))
    except (
        TextExtractionJob.DoesNotExist,
        TextExtractionJob.MultipleObjectsReturned,
    ):
        return False

    return job.user_id == user.id


def _check_course_resource_access(user, path: str) -> bool:
    """
    Verify access to ``course_resources/`` files.

    Any active member of the resource's course organization may access it.
    """
    try:
        CourseResource = django_apps.get_model("courses", "CourseResource")

        resource = CourseResource.objects.select_related("course__organization").get(file=path)
        return _user_has_org_membership(user, resource.course.organization, min_level=0)
    except CourseResource.DoesNotExist:
        return False


def _check_avatar_access(user, path: str) -> bool:
    """Profil şəkli — özü, superadmin və ya ortaq təşkilatın aktiv üzvü (URL auditi B5, 2026-10-10).

    Əvvəl istənilən daxil olmuş istifadəçiyə açıq idi; qayda ``accounts:profile_avatar``
    ilə eynidir (``core.people_visibility``). Sahibi tapılmayan fayl → rədd.
    """
    from core.people_visibility import can_view_avatar

    profile_model = django_apps.get_model("accounts", "UserProfile")
    owner_id = profile_model.objects.filter(avatar=path.lstrip("/")).values_list("user_id", flat=True).first()
    return owner_id is not None and can_view_avatar(user, owner_id)


def _check_trial_exam_access(user, path: str) -> bool:
    """
    Verify access to ``trial_exams/`` uploaded question PDFs.

    Only the student who submitted the request may download their own file.
    Staff/superusers are already granted earlier in
    ``_check_private_media_access`` (they review submissions via the admin).
    """
    try:
        TrialExamRequest = django_apps.get_model("trial_exams", "TrialExamRequest")

        req = TrialExamRequest.objects.only("user_id").get(questions_file=path)
        return req.user_id is not None and req.user_id == user.id
    except TrialExamRequest.DoesNotExist:
        return False


# ---------------------------------------------------------------------------
# Access-checker registry
# ---------------------------------------------------------------------------
# Maps a private path prefix to the callable that decides whether *user* may
# access a file under that prefix.  The dict is ordered (Python 3.7+) so the
# iteration in ``_check_private_media_access`` is deterministic.
#
# To add a new private prefix:
#   1. Add the prefix to ``_PRIVATE_PREFIXES`` above.
#   2. Register a checker here under the same prefix key.
# ---------------------------------------------------------------------------

_ACCESS_CHECKERS: dict[str, object] = {
    "avatars/": _check_avatar_access,
    "exam_uploads/": _check_exam_upload_access,
    "exam_paints/": _check_exam_paint_access,
    "projects/submissions/": _check_project_submission_access,
    "labs/": _check_lab_file_access,
    "course_resources/": _check_course_resource_access,
    "question_media/": _check_question_media_access,
    "bank_media/": _check_bank_media_access,
    "question_imports/": _check_question_import_access,
    "import_jobs/": _check_import_job_access,
    "trial_exams/": _check_trial_exam_access,
    # Jurnal düzəliş sənədləri, imtahan bal sübutu, köhnə üzrlü qayıb aktları
    # və müraciət qoşmaları ayrıca siyasət modulundadır (bax core/media_policies.py).
    **media_policies.ACCESS_CHECKERS,
}


def _check_private_media_access(request, path: str) -> bool:
    """
    Return True if the requesting user is authorised to access the private
    media file at *path*.

    Access is **denied by default** when the owning record cannot be found
    in the database or the path prefix is not registered in ``_ACCESS_CHECKERS``.

    Dispatches to the appropriate checker via the ``_ACCESS_CHECKERS`` registry
    so that every private prefix has an explicit, auditable access rule.
    """
    user = request.user
    if not user.is_authenticated:
        return False

    # Only superadmins get unrestricted access to private files.
    #
    # SECURITY: ``is_staff`` used to grant the same bypass, but it is Django's
    # admin-site flag — it carries no tenant scope and provisioning/seed paths
    # hand it to ordinary users. That let any staff-flagged member of tenant A
    # read tenant B's private uploads (journals, answer sheets, appeal files).
    from core.admin_auth import admin_2fa_verified
    from core.permissions import is_superadmin_user

    # Audit 2026-09-28 SA-07: hamısına-icazə yalnız admin 2FA təsdiqlənibsə
    # (``ADMIN_2FA_REQUIRED`` sönülüdürsə ``admin_2fa_verified`` True qaytarır).
    # Əks halda superadmin adi yoxlayıcılardan keçir.
    if is_superadmin_user(user) and admin_2fa_verified(request):
        return True

    clean = path.lstrip("/")

    for prefix, checker in _ACCESS_CHECKERS.items():
        if clean.startswith(prefix):
            # Runtime reyestrdəki qeyd (varsa) statik default-u əvəz edir.
            return media_policies.resolve_checker(prefix, checker)(user, path)

    for prefix in media_policies.registered_prefixes():
        if clean.startswith(prefix):
            return media_policies.resolve_checker(prefix)(user, path)

    # Unknown private path — deny by default.
    return False


@require_GET
def protected_media(request, path: str):
    """
    Serve a media file, requiring authentication and ownership/tenant checks
    for private paths.

    Supports X-Accel-Redirect for nginx: set ``MEDIA_ACCEL_REDIRECT_URL``
    in settings to the internal location prefix (e.g. ``/internal_media``).
    """
    # Normalize before classifying the prefix.  Otherwise a path such as
    # ``post_images/../bank_media/...`` could be classified as public but
    # resolve to a private file inside MEDIA_ROOT.
    clean_path = posixpath.normpath(path).lstrip("/")
    if clean_path == ".." or clean_path.startswith("../"):
        raise Http404("Invalid media path.")
    # FAQ uploads have a guide-level audience and must always pass through that endpoint.
    if clean_path.startswith("faq_guides/"):
        raise Http404("Media file not found.")
    # Sənəd dövriyyəsinin şifrəli faylları yalnız öz hüquq yoxlayan ünvanlarından açılır — superadmin də daxil.
    if clean_path == "esd" or clean_path.startswith("esd/"):
        raise Http404("Media file not found.")

    try:
        abs_path = safe_join(str(settings.MEDIA_ROOT), clean_path)
    except SuspiciousFileOperation:
        raise Http404("Invalid media path.")

    is_private = _is_private(clean_path)
    if is_private:
        if not request.user.is_authenticated:
            from django.contrib.auth.views import redirect_to_login

            return redirect_to_login(request.get_full_path())
        if not _check_private_media_access(request, clean_path):
            # 403 DEYİL, 404: icazəsiz aktora faylın MÖVCUDLUĞU da bildirilmir
            # (2026-09-02 audit, P0-1 — sənəd yolları UUID ilə qorunur).
            raise Http404("Media file not found.")

    if getattr(settings, "OBJECT_STORAGE_ENABLED", False):
        if not default_storage.exists(clean_path):
            raise Http404("Media file not found.")

        response = redirect(default_storage.url(clean_path))
        if is_private:
            response["Cache-Control"] = "private, no-store"
        else:
            response["Cache-Control"] = "public, max-age=3600"
        response["X-Content-Type-Options"] = "nosniff"
        return response

    # Support X-Accel-Redirect for production nginx setups
    accel_url = (getattr(settings, "MEDIA_ACCEL_REDIRECT_URL", None) or "").rstrip("/")
    if accel_url:
        # Delegate file serving to nginx via internal redirect.
        response = HttpResponse()
        response["X-Accel-Redirect"] = f"{accel_url}/{clean_path}"
        content_type = mimetypes.guess_type(path)[0] or "application/octet-stream"
        response["Content-Type"] = content_type
        response["X-Content-Type-Options"] = "nosniff"
        media_policies.apply_content_disposition(response, clean_path, content_type)
        if is_private:
            response["Cache-Control"] = "private, no-store"
        return response

    # Fall back to Django-based file serving (development / simple deployments)
    import os

    if not os.path.isfile(abs_path):
        raise Http404("Media file not found.")

    content_type = mimetypes.guess_type(abs_path)[0] or "application/octet-stream"
    response = FileResponse(open(abs_path, "rb"), content_type=content_type)
    response["X-Content-Type-Options"] = "nosniff"
    media_policies.apply_content_disposition(response, clean_path, content_type)
    if is_private:
        response["Cache-Control"] = "private, no-store"
    else:
        response["Cache-Control"] = "public, max-age=3600"
    return response
