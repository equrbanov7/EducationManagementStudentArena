"""
courses/views/dashboard.py
───────────────────────────
Course dashboard view - the main course page showing all course content.

Contains:
- CourseDashboardView (large view with role-based context building)
"""

from collections import defaultdict
from urllib.parse import urlencode

from django.contrib.auth import get_user_model
from django.contrib.auth.mixins import LoginRequiredMixin
from django.db.models import Count, F, Window
from django.db.models.functions import RowNumber
from django.urls import reverse
from django.utils.translation import pgettext
from django.views.generic import DetailView

from apps.courses import dashboard_sources
from apps.courses.access import resolve_course_access
from apps.courses.certificates.access import can_manage_certificates, certificate_form_kwargs
from apps.courses.certificates.panel import build_panel as build_certificate_panel
from apps.courses.engagement import course_engagement, record_course_view
from apps.courses.forms import CourseForm, CourseResourceForm, CourseTopicForm
from apps.courses.group_attach import subject_rows_for_course
from apps.courses.models import Course, CourseMembership
from apps.courses.oversight import can_oversee_course
from apps.courses.presentation import course_identity
from apps.exams.models import Exam, ExamAttempt
from apps.exams.public import (
    DEFAULT_EXAM_LANGUAGE,
    StudentExamListBatch,
    without_disabled_practical_exams,
)
from apps.registrar.public import course_groups
from core.helpers import (
    ASSIGNED_TASK_FILTER_CHOICES,
    _safe_same_origin_redirect_path,
    _tenant_scoped_courses,
)
from core.tenancy import scoped_by_organization

User = get_user_model()


def _build_exam_language_modal_context(exam, language_options):
    options = [
        {
            "language": option["language"],
            "display_name": option["display_name"],
        }
        for option in language_options
    ]
    codes = {option["language"] for option in options}
    default_language = ""
    if DEFAULT_EXAM_LANGUAGE in codes:
        default_language = DEFAULT_EXAM_LANGUAGE
    elif options:
        default_language = options[0]["language"]

    return {
        "language_options": options,
        "language_options_id": f"course-exam-language-options-{exam.id}",
        "default_language": default_language,
    }


def _course_group_summaries(course):
    """Kursdakı qruplar (``CourseMembership.group_name`` üzrə) — reyestr qrupu ilə zənginləşdirilir.

    2026-09-28: əvvəl müəllim/fənn məlumatı köhnə ``exams.StudentGroup``-dan gəlirdi
    (real bazada boş). İndi eyni adlı reyestr qrupunun ixtisası göstərilir.
    """
    memberships = list(
        CourseMembership.objects.filter(course=course, role="student")
        .select_related("user")
        .exclude(group_name="")
        .order_by("group_name", "user__first_name", "user__last_name", "user__username")
    )
    grouped_memberships = defaultdict(list)
    for membership in memberships:
        group_name = (membership.group_name or "").strip()
        if group_name:
            grouped_memberships[group_name].append(membership)
    if not grouped_memberships:
        return []

    specialty_by_name = course_groups.specialty_by_group_name(
        organization=course.organization, names=grouped_memberships.keys()
    )

    summaries = []
    for group_name, group_memberships in sorted(grouped_memberships.items()):
        students = [membership.user for membership in group_memberships]
        summaries.append(
            {
                "name": group_name,
                "student_count": len(students),
                "students_preview": students[:12],
                "students_more_count": max(0, len(students) - 12),
                "specialty": specialty_by_name.get(group_name.casefold(), ""),
            }
        )
    return summaries


# Panel tabları (2026-09-28 redizayn): tablar SERVERDƏ qurulur — əvvəl JS
# akkordeon başlıqlarından oxuyub sonradan çəkirdi (ilk boyada tab-bar yox idi,
# izah mətnləri JS-də sərt kodlanmış AZ idi). Etiketlər bölmə partial-larının
# mövcud tərcümə açarlarıdır; izahlar `courses.dashboard` kontekstindədir.
_TAB_META = (
    ("topics", "book", ("courses.partial.topic_accordion", "title_topics"), "hint_topics"),
    ("assignments", "clip", ("assignment.section", "title"), "hint_assignments"),
    ("labs", "flask", ("labs.template.lab_section", "section_title"), "hint_labs"),
    ("exams", "doc", ("exams.partial.exam_section", "section_exams"), "hint_exams"),
    ("projects", "flow", ("projects.section", "section_title"), "hint_projects"),
    ("resources", "folder", ("courses.partial.resource_accordion", "Resources"), "hint_resources"),
    ("members", "users", ("courses.partial.member_accordion", "title_members"), "hint_members"),
)


def _build_dashboard_tabs(context):
    manage = context["can_manage_course"]
    certificate_panel = context.get("certificate_panel")
    counts = {
        "topics": len(context["topics"]),
        "assignments": len(context["assignments"] if manage else context["assignments_with_user_data"]),
        "labs": len(context["labs"] if manage else context["labs_with_user_data"]),
        "exams": len(context["course_exams"] if manage else context["exams_with_data"]),
        "projects": len(context["projects"] if manage else context["projects_with_user_data"]),
        "resources": len(context["resources"]),
        "members": len(context["members"]),
        "certificate": (certificate_panel.get("manage") or {}).get("issued_count", 0) if certificate_panel else 0,
    }
    tabs = []
    for key, icon, (label_ctx, label_id), hint_id in _TAB_META:
        if key == "members" and not context["can_view_members"]:
            continue
        tabs.append(
            {
                "key": key,
                "icon": icon,
                "label": pgettext(label_ctx, label_id),
                "hint": pgettext("courses.dashboard", hint_id),
                "count": counts[key],
            }
        )
    if certificate_panel:
        # 2026-12-03: sertifikatlı kursda ikinci tab — tələbəyə imtahan/nəticə yolu, idarə edənə verilənlər.
        tabs.insert(
            1,
            {
                "key": "certificate",
                "icon": "award",
                "label": pgettext("courses.certificate", "Sertifikat"),
                "hint": pgettext(
                    "courses.certificate", "Sertifikat imtahanı, tələb olunan nəticə və verilmiş sertifikatlar."
                ),
                "count": counts["certificate"],
            },
        )
    return tabs, counts


# ════════════════════════════════════════════════════════════════════════════
# Course Dashboard
# ════════════════════════════════════════════════════════════════════════════


class CourseDashboardView(LoginRequiredMixin, DetailView):
    """
    ┌─────────────────────────────────────────────────────────────────────────┐
    │ Kurs Dashboard View                                                     │
    │ GET /courses/<course_id>/dashboard/                                     │
    │                                                                         │
    │ Tələbə yalnız özünə təyin olunmuş işləri görür.                         │
    │ Müəllim bütün işləri görür və idarə edir.                               │
    └─────────────────────────────────────────────────────────────────────────┘
    """

    model = Course
    template_name = "courses/course_dashboard.html"
    context_object_name = "course"
    pk_url_kwarg = "course_id"

    def get_queryset(self):
        # 2026-10-18: bağlı sillabus (başlıq çipi + aksent tonu) eyni SELECT-də gəlir — əlavə sorğu yoxdur.
        return _tenant_scoped_courses(self.request).select_related(
            "owner",
            "owner__profile",
            "syllabus__subject",
            "subject",
            "syllabus__approved_version",
            "syllabus__current_version",
        )

    def get_object(self, queryset=None):
        course = super().get_object(queryset=queryset)
        # Giriş qaydası (sahib / üzv / «ziyarətçi») — `apps.courses.access` (Bəyən və statistika ilə ortaq).
        access = resolve_course_access(self.request, course)
        self._is_visitor = access.is_visitor
        self._membership = access.membership
        return course

    def get(self, request, *args, **kwargs):
        response = super().get(request, *args, **kwargs)
        # 2026-12-02: kursa baxış qeydi — tam səhifə açılışında bir UPSERT (sahib, view-as, AJAX sayılmır).
        record_course_view(request, self.object)
        return response

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        # `DetailView.get()` obyekti artıq `self.object`-ə qoyub — ikinci `get_object()` kursu və üzvlüyü
        # (2 sorğu) yenidən oxuyurdu (Paket E ölçümü: kurs paneli 4× `courses_course` + 4× `coursemembership`).
        course = self.object
        user = self.request.user

        # ═══════════════════════════════════════════════════════════════════
        # 1. İSTİFADƏÇİ ROLUNU TƏYİN ET
        # ═══════════════════════════════════════════════════════════════════
        membership = getattr(self, "_membership", None)
        user_role = membership.role if membership else None

        # ─────────────────────────────────────────────────────────────────────
        # Context-ə rol məlumatlarını əlavə et
        # ─────────────────────────────────────────────────────────────────────
        context["is_owner"] = course.owner_id == user.id
        context["is_teacher"] = context["is_owner"] or user_role in {"teacher", "assistant"}
        context["is_student"] = user_role == "student"
        context["is_assistant"] = user_role == "assistant"
        context["can_manage_course"] = context["is_owner"] or context["is_assistant"] or user_role == "teacher"
        context["can_view_members"] = context["can_manage_course"]
        context["user_role"] = user_role
        context["membership"] = membership
        context["is_visitor"] = getattr(self, "_is_visitor", False)

        requested_profile_section = (self.request.GET.get("from_section") or "").strip()
        valid_profile_sections = {"my-courses", "assigned-courses", "courses", "assigned-exams"}
        if requested_profile_section not in valid_profile_sections:
            requested_profile_section = "assigned-courses" if context["is_student"] else "my-courses"

        profile_return_params = {"section": requested_profile_section}
        if requested_profile_section == "assigned-exams":
            assigned_type = (self.request.GET.get("assigned_type") or "").strip().lower()
            if assigned_type in ASSIGNED_TASK_FILTER_CHOICES:
                profile_return_params["assigned_type"] = assigned_type

        fallback_profile_return_url = f"{reverse('accounts:profile')}?{urlencode(profile_return_params)}"
        explicit_return_url = _safe_same_origin_redirect_path(
            self.request,
            self.request.GET.get("return_to") or self.request.GET.get("next"),
        )
        if explicit_return_url == self.request.get_full_path():
            explicit_return_url = ""

        if context["is_visitor"]:
            # Üzv olmayan baxan kursu kataloqdan açır — «geri» kataloqa aparır (kabinet bölməsinə yox).
            fallback_profile_return_url = reverse("courses:catalog")
        context["profile_return_section"] = requested_profile_section
        context["profile_return_url"] = explicit_return_url or fallback_profile_return_url

        # ═══════════════════════════════════════════════════════════════════
        # 2. MÖVZULAR & RESURSLAR (Hamı görür)
        # ═══════════════════════════════════════════════════════════════════
        # prefetch_related("resources"): _topic_accordion.html hər topic üçün
        # resources-i həm sayır (badge), həm iterate edir — prefetch olmasa hər
        # ikisi topic başına ayrı sorğu idi (N+1).
        context["topics"] = course.topics.prefetch_related("resources").order_by("order")
        context["resources"] = course.resources.select_related("topic").order_by("-created_at")

        # ═══════════════════════════════════════════════════════════════════
        # 3. ÜZVLƏR (Yalnız owner və assistant görür)
        # ═══════════════════════════════════════════════════════════════════
        if context["can_view_members"]:
            context["members"] = course.memberships.select_related("user").order_by("group_name", "joined_at")
        else:
            context["members"] = []
        context["course_group_summaries"] = _course_group_summaries(course) if context["can_manage_course"] else []

        # ═══════════════════════════════════════════════════════════════════
        # 4-6. TASK BÖLMƏLƏRİ (assignments / projects / labs)
        # ───────────────────────────────────────────────────────────────────
        # M2 (2026-07-02): hər task modulu öz bölmə kontekstini
        # dashboard_sources registry-si ilə verir (AppConfig.ready()-də
        # qeydiyyat) — courses artıq task modellərini import etmir.
        # ═══════════════════════════════════════════════════════════════════
        context.update(
            {
                "assignments": [],
                "assignments_with_user_data": [],
                "projects": [],
                "projects_with_user_data": [],
                "labs": [],
                "labs_with_user_data": [],
            }
        )
        context.update(
            dashboard_sources.build_context(
                course=course,
                user=user,
                membership=membership,
                can_manage=context["can_manage_course"],
                is_student=context["is_student"],
            )
        )

        # ═══════════════════════════════════════════════════════════════════
        # 7. İMTAHANLAR
        # ───────────────────────────────────────────────────────────────────

        if context["can_manage_course"]:
            # MÜƏLLİM - bu kursa bağlı bütün imtahanları görür.
            # questions_total annotate: exam_section.html course_exams loop-unda
            # hər imtahanın sual sayını göstərir — annotate olmasa N+1.
            context["course_exams"] = (
                without_disabled_practical_exams(
                    scoped_by_organization(
                        Exam.objects.filter(course=course, is_deleted=False),
                        self.request,
                    )
                )
                .annotate(questions_total=Count("questions", distinct=True))
                # Sahib 2026-10-26: başqasının imtahanında «Yaradan» göstərilir — N+1-siz.
                .select_related("author")
                .order_by("-created_at")
            )

            # Müəllimin bütün imtahanları (kurs ilə əlaqələndirmək üçün).
            # questions_total annotate: _exam_modals.html teacher_exams loop-unda
            # hər imtahan üçün sual sayını göstərir — annotate olmasa N+1.
            context["teacher_exams"] = (
                without_disabled_practical_exams(
                    scoped_by_organization(
                        Exam.objects.filter(author=user, is_deleted=False).exclude(course=course),
                        self.request,
                    )
                )
                .annotate(questions_total=Count("questions", distinct=True))
                .order_by("-created_at")[:10]
            )

        elif context["is_student"]:
            # TƏLƏBƏ - yalnız aktiv və ona icazəli imtahanları görür
            all_course_exams = list(
                without_disabled_practical_exams(
                    scoped_by_organization(
                        Exam.objects.filter(course=course, is_active=True, is_deleted=False),
                        self.request,
                    )
                ).annotate(questions_total=Count("questions", distinct=True))
            )

            exam_batch = StudentExamListBatch(all_course_exams, user)
            all_course_exams = [exam for exam in all_course_exams if exam_batch.can_user_see(exam)]

            # The cards show only the latest non-draft attempt and the full non-draft count.
            latest_attempts = (
                ExamAttempt.objects.filter(exam_id__in=[exam.pk for exam in all_course_exams], user=user)
                .exclude(status="draft")
                .annotate(
                    course_attempt_count=Window(Count("pk"), partition_by="exam_id"),
                    attempt_rank=Window(
                        RowNumber(), partition_by="exam_id", order_by=[F("started_at").desc(), F("pk").desc()]
                    ),
                )
                .filter(attempt_rank=1)
                .order_by()
            )
            latest_by_exam = {attempt.exam_id: attempt for attempt in latest_attempts}

            exams_with_data = []
            for exam in all_course_exams:
                last_attempt = latest_by_exam.get(exam.pk)
                attempt_count = last_attempt.course_attempt_count if last_attempt else 0
                attempts_left = (
                    max(exam.max_attempts_per_user - attempt_count, 0) if exam.max_attempts_per_user else None
                )
                can_start_without_code, _ = exam_batch.can_user_start(exam)
                is_exam_window_open = not exam.is_before_start() and not exam.is_after_end()
                has_attempts_left = attempts_left is None or attempts_left > 0
                requires_code = bool(exam.access_code and is_exam_window_open and has_attempts_left)

                exams_with_data.append(
                    {
                        "exam": exam,
                        "last_attempt": last_attempt,
                        "attempt_count": attempt_count,
                        "attempts_left": attempts_left,
                        "can_start": can_start_without_code or requires_code,
                        "requires_code": requires_code,
                        **_build_exam_language_modal_context(exam, exam_batch.available_language_options(exam)),
                    }
                )

            context["course_exams"] = []
            context["exams_with_data"] = exams_with_data
        else:
            context["course_exams"] = []
            context["exams_with_data"] = []

        # ═══════════════════════════════════════════════════════════════════
        # 7. FORMALAR VƏ MODAL ÜÇÜN DATA (Yalnız owner üçün)
        # ═══════════════════════════════════════════════════════════════════
        if context["is_owner"]:
            # ─────────────────────────────────────────────────────────────────
            # Form instance-ları
            # ─────────────────────────────────────────────────────────────────
            context["topic_form"] = CourseTopicForm()
            context["edit_course_form"] = CourseForm(
                instance=course,
                subject_rows=subject_rows_for_course(course),
                **certificate_form_kwargs(self.request, course),
            )
            context["resource_form"] = CourseResourceForm()

            # ─────────────────────────────────────────────────────────────────
            # Kursdakı qruplar (modal-da seçim üçün)
            # ─────────────────────────────────────────────────────────────────
            context["assignment_groups"] = list(
                course.memberships.filter(role="student")
                .exclude(group_name__isnull=True)
                .exclude(group_name__exact="")
                .values_list("group_name", flat=True)
                .distinct()
                .order_by("group_name")
            )

        else:
            # Owner deyilsə boş saxla
            context["assignment_groups"] = []

        # 2026-10-18: kursun aksent tonu / fənn ikonu («Kurslarım» kartı ilə eyni) + bağlı sillabus çipi.
        context["course_identity"] = course_identity(course)
        linked = course.syllabus if course.syllabus_id else None
        context["linked_syllabus"] = linked if (linked is not None and linked.is_active) else None
        context["linked_syllabus_version"] = (
            (linked.approved_version or linked.current_version) if context["linked_syllabus"] is not None else None
        )

        # 2026-12-02: baxış / bəyənmə sayları (hamıya) + «Bəyən» düyməsi + statistika keçidi (sahib, idarə edən, nəzarət).
        context["engagement"] = course_engagement(course, user)
        if getattr(self.request, "is_view_as", False):
            context["engagement"]["can_like"] = False
        context["can_view_stats"] = context["can_manage_course"] or (
            context["is_visitor"] and can_oversee_course(self.request, course)
        )

        context["certificate_panel"] = build_certificate_panel(
            course=course,
            user=user,
            is_student=context["is_student"],
            # Verilmiş sertifikatlar siyahısı yalnız kurs SAHİBİNƏ və açar daşıyana (ikinci müəllim baxa bilməz — review).
            can_manage=context["is_owner"],
            can_certify=can_manage_certificates(self.request),
            is_visitor=context["is_visitor"],
        )
        context["dashboard_tabs"], context["tab_counts"] = _build_dashboard_tabs(context)
        members = context["members"]
        context["student_member_count"] = sum(1 for m in members if m.role == "student")
        context["task_total"] = sum(context["tab_counts"][key] for key in ("assignments", "labs", "exams", "projects"))
        return context
