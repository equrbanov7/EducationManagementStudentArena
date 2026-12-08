"""Elanlar marşrutları — ``/elanlar/``.

İstifadəçi ekranı kabinet bölməsidir (``/accounts/profile/?section=announcements``); burada
yalnız JSON/fayl uçları və menecerin idarə səhifələri var (WP9a 2026-10-10: heç nəyin
yaratmadığı `<uuid>/` qısa link yönləndirməsi silindi).
"""

from django.urls import path

from . import views

app_name = "announcements"

urlpatterns = [
    path("api/list/", views.list_fragment, name="list"),
    path("api/popup/seen/", views.popup_seen, name="popup_seen"),
    path("api/<uuid:announcement_id>/read/", views.mark_read, name="read"),
    path("api/<uuid:announcement_id>/ack/", views.ack, name="ack"),
    path("api/<uuid:announcement_id>/apply/", views.apply, name="apply"),
    path("api/<uuid:announcement_id>/image/", views.announcement_image, name="image"),
    path(
        "api/<uuid:announcement_id>/files/<uuid:attachment_id>/",
        views.attachment_download,
        name="attachment_download",
    ),
    path("idare/", views.manage_list, name="manage_list"),
    path("idare/api/rows/", views.manage_rows, name="manage_rows"),
    path("idare/api/audience-count/", views.manage_audience_count, name="manage_audience_count"),
    path("idare/yeni/", views.manage_create, name="manage_create"),
    path("idare/statistika/", views.stats_page, name="stats"),
    path("idare/statistika/api/summary/", views.stats_summary, name="stats_summary"),
    path("idare/statistika/api/people/", views.stats_people, name="stats_people"),
    path("idare/statistika/api/units/", views.stats_units, name="stats_units"),
    path("idare/statistika/ixrac/", views.stats_export, name="stats_export"),
    path("idare/<uuid:announcement_id>/", views.manage_edit, name="manage_edit"),
    path("idare/<uuid:announcement_id>/emel/", views.manage_action, name="manage_action"),
    path("idare/<uuid:announcement_id>/onizleme/", views.manage_preview, name="manage_preview"),
    path("idare/<uuid:announcement_id>/api/recipients/", views.manage_recipients, name="manage_recipients"),
]
