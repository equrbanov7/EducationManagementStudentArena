"""Müraciətlər JSON səthi.

⚠️ Bu marşrutlar YALNIZ JSON/fayl endpoint-ləridir. Ekranın özü profil
kabinetinin bölməsi kimi açılır (sol sidebar qalır) — ayrıca tam səhifə YOXDUR.
"""

from django.urls import path

from . import views

app_name = "applications"

urlpatterns = [
    path("api/list/", views.application_list, name="list"),
    path("api/catalog/", views.application_catalog, name="catalog"),
    path("api/kpis/", views.application_kpis, name="kpis"),
    path("api/teachers/", views.application_teachers, name="teachers"),
    path("api/create/", views.application_create, name="create"),
    path("api/<uuid:application_id>/", views.application_detail, name="detail"),
    path("api/<uuid:application_id>/action/", views.application_action, name="action"),
    # «Konkret şəxsə yönləndir» — hədəf şöbənin emalçıları (sahib 2026-12-12).
    path("api/<uuid:application_id>/people/", views.application_forward_people, name="forward_people"),
    # «Arayış sorğusu» → arayışı hazırla və müraciətə əlavə et (2026-10-19).
    path("api/<uuid:application_id>/arayis/", views.application_issue_arayis, name="issue_arayis"),
    # «Transkript sorğusu» → transkripti hazırla və müraciətə əlavə et (sahib 2026-10-26).
    path("api/<uuid:application_id>/transkript/", views.application_issue_transcript, name="issue_transcript"),
    path(
        "api/<uuid:application_id>/attachments/<uuid:attachment_id>/download/",
        views.attachment_download,
        name="attachment_download",
    ),
]
