"""
courses/urls.py
───────────────
Kurs modulu üçün URL routları.

Nə üçün:
- /courses/create_course/ → Kurs yaratma
- /courses/<id>/dashboard/ → Kurs dashboard (accordion)
- /courses/<id>/topic/add/ → Mövzu əlavə et (modal)
- /courses/resource-upload/<id>/ → Resurs əlavə et (modal; nginx-də ayrıca böyük gövdə limiti)
- ... və s.

Namespace: courses:
- reverse('courses:create_course') → /courses/create_course/
- reverse('courses:course_dashboard', args=[1]) → /courses/1/dashboard/
"""

from django.urls import path

from . import views
from .certificates import template_views as certificate_template_views
from .certificates import views as certificate_views

app_name = "courses"

urlpatterns = [
    # ════════════════════════════════════════════════════════════════════════
    # Kurs Yaratma & Görüntüləmə
    # ════════════════════════════════════════════════════════════════════════
    # GET /courses/create_course/ → Kurs yaratma forması
    # POST /courses/create_course/ → Kurs yaradılır → Redirect dashboard-a
    path("create_course/", views.CreateCourseView.as_view(), name="create_course"),
    # «Kurs kataloqu» (2026-12-01): yayımlanmış kurslar — hamıya açıq + nəzarət əhatəsi + öz kurslarım (yalnız oxu)
    path("catalog/", views.CourseCatalogView.as_view(), name="catalog"),
    # «Kurs statistikası» (2026-12-02): bütün kurslarım + nəzarət əhatəsi (baxan, baxış, bəyənmə, açma faizi, CSV)
    path("stats/", views.CourseAnalyticsView.as_view(), name="analytics"),
    # WP9a (2026-10-10): `my-courses/` və `my-enrolled/` siyahı səhifələri silindi — kabinet
    # bölmələri `?section=my-courses` / `?section=assigned-courses` əvəz edir.
    # GET /courses/<id>/dashboard/ → Kurs profil səhifəsi (accordion)
    path(
        "<int:course_id>/dashboard/",
        views.CourseDashboardView.as_view(),
        name="course_dashboard",
    ),
    # Bir kursun statistikası (sahib / idarə edən / nəzarət) + «Bəyən» (JSON, sahibdən başqa hər baxan)
    path("<int:course_id>/stats/", views.CourseStatsView.as_view(), name="course_stats"),
    path("<int:course_id>/like/", views.CourseLikeView.as_view(), name="course_like"),
    # «Sertifikatlı kurs» (2026-12-03): tələbə sertifikatı alır → HTML sertifikat + möhürlü PDF (QR → /yoxla/<kod>/)
    path("<int:course_id>/certificate/claim/", certificate_views.claim_certificate, name="certificate_claim"),
    path("<int:course_id>/certificate/join/", certificate_views.join_certified_course, name="certificate_join"),
    path("certificate/sample/", certificate_views.certificate_sample, name="certificate_sample"),
    path("certificate/sample/pdf/", certificate_views.certificate_sample_pdf, name="certificate_sample_pdf"),
    path("certificate/texts/", certificate_template_views.certificate_texts, name="certificate_texts"),
    path("certificate/<uuid:certificate_id>/", certificate_views.certificate_detail, name="certificate_detail"),
    path("certificate/<uuid:certificate_id>/pdf/", certificate_views.certificate_pdf, name="certificate_pdf"),
    # GET /courses/<id>/edit/ → Kurs redaksiya
    path("<int:course_id>/edit/", views.EditCourseView.as_view(), name="edit_course"),
    # POST /courses/<id>/delete/ → Kurs sil
    path(
        "<int:course_id>/delete/",
        views.DeleteCourseView.as_view(),
        name="delete_course",
    ),
    path(
        "<int:course_id>/status/update/",
        views.update_course_status,
        name="update_course_status",
    ),
    # AI ilə kurs qur — plan (yazmır) + təsdiqlənənləri tətbiq et
    path("<int:course_id>/ai/plan/", views.CourseAIPlanView.as_view(), name="ai_plan"),
    path("<int:course_id>/ai/apply/", views.CourseAIApplyView.as_view(), name="ai_apply"),
    # ════════════════════════════════════════════════════════════════════════
    # Mövzular (Topics)
    # ════════════════════════════════════════════════════════════════════════
    # POST /courses/<id>/topic/add/ (AJAX/Modal)
    # Mövzu əlavə etmə
    path("<int:course_id>/topic/add/", views.AddTopicView.as_view(), name="add_topic"),
    # Mövzu redaktə etmə
    path("topic/<int:topic_id>/edit/", views.EditTopicView.as_view(), name="edit_topic"),
    # POST /courses/<id>/topic/<topic_id>/delete/ (AJAX)
    # Mövzu silmə
    path(
        "<int:course_id>/topic/<int:topic_id>/delete/",
        views.DeleteTopicView.as_view(),
        name="delete_topic",
    ),
    # «Sillabusdan mövzuları götür» (2026-10-18): seçici → ön baxış (yazmır) → tək POST ilə idxal
    path("<int:course_id>/syllabus/options/", views.CourseSyllabusOptionsView.as_view(), name="syllabus_options"),
    path("<int:course_id>/syllabus/preview/", views.CourseSyllabusPreviewView.as_view(), name="syllabus_preview"),
    path("<int:course_id>/syllabus/import/", views.CourseSyllabusImportView.as_view(), name="syllabus_import"),
    # ════════════════════════════════════════════════════════════════════════
    # Resurslar (Resources)
    # ════════════════════════════════════════════════════════════════════════
    # POST /courses/resource-upload/<id>/ (AJAX/Modal) — Resurs əlavə et.
    # 2026-10-19: sabit prefiks (əvvəl `<id>/resource/add/`) ki, nginx `location ^~ /courses/resource-upload/`
    # yalnız bu yola böyük gövdə (video ≤ 200 MB) versin — bax docker/nginx/nginx.conf, apps/courses/resource_upload.py.
    path(
        "resource-upload/<int:course_id>/",
        views.AddResourceView.as_view(),
        name="add_resource",
    ),
    # POST /courses/<id>/resource/<resource_id>/delete/ (AJAX)
    # Resurs sil
    path(
        "<int:course_id>/resource/<int:resource_id>/delete/",
        views.DeleteResourceView.as_view(),
        name="delete_resource",
    ),
    # ════════════════════════════════════════════════════════════════════════
    # Üzvlük & Qruplar (Membership & Groups)
    # ════════════════════════════════════════════════════════════════════════
    # Kurs üzvləri
    path(
        "<int:course_id>/members/",
        views.CourseMembersView.as_view(),
        name="course_members",
    ),
    path(
        "<int:course_id>/available-students/",
        views.AvailableStudentsView.as_view(),
        name="available_students",
    ),
    # Qrup seçicisinin mənbəyi (reyestr qrupları, JSON)
    path(
        "<int:course_id>/available-groups/",
        views.AvailableGroupsView.as_view(),
        name="available_groups",
    ),
    # Tələbə əlavə et (AJAX)
    path("<int:course_id>/members/add/", views.AddMemberView.as_view(), name="add_member"),
    # Qrup əlavə et (Bulk)
    path(
        "<int:course_id>/members/add-bulk/",
        views.AddMembersBulkView.as_view(),
        name="add_members_bulk",
    ),
    # Üzv sil
    path(
        "<int:course_id>/members/<int:member_id>/delete/",
        views.DeleteMemberView.as_view(),
        name="delete_member",
    ),
    path(
        "<int:course_id>/members/delete-group/",
        views.DeleteGroupFromCourseView.as_view(),
        name="delete_group_from_course",
    ),
    # ═══════════════════════════════════════════════════════════════════════
    # İmtahanlar ilə əlaqələndirmə
    # ═══════════════════════════════════════════════════════════════════════
    path("<int:pk>/link-exam/", views.link_exam_to_course, name="link_exam"),
    path("<int:pk>/unlink-exam/", views.unlink_exam_from_course, name="unlink_exam"),
]
