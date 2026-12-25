"""«Akademik qeydlər» — tələbə səhifəsi, Excel, fənn axtarışı və bal düzəlişi (``apps/accounts/urls.py`` açır)."""

from django.urls import path

from .views import academic_records_page as academic_records_page_views

academic_records_urlpatterns = [
    # Tələbənin nəticələri — yeni tab, Excel və bal düzəlişi (sahib 2026-12-25).
    path(
        "profile/academic-records/student/<int:student_id>/",
        academic_records_page_views.student_results_page,
        name="records_student_page",
    ),
    path(
        "profile/academic-records/student/<int:student_id>/excel/",
        academic_records_page_views.student_results_download,
        name="records_student_download",
    ),
    path(
        "profile/academic-records/student/<int:student_id>/cehdler/",
        academic_records_page_views.student_exam_attempts,
        name="records_student_history",
    ),
    path(
        "profile/academic-records/student/<int:student_id>/duzelt/",
        academic_records_page_views.student_result_correct,
        name="records_student_correct",
    ),
    path("profile/academic-records/excel/", academic_records_page_views.records_download, name="records_download"),
    path(
        "profile/academic-records/search/subject/",
        academic_records_page_views.subject_search,
        name="records_subject_search",
    ),
]
