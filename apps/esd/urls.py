"""ESD JSON API-si və fayl yükləmə ünvanları (ekranlar ayrıca mərhələdədir)."""

from django.urls import path

from . import views

app_name = "esd"

_DOCUMENT = "api/documents/<uuid:document_id>/"

urlpatterns = [
    path("api/documents/", views.document_list, name="list"),
    path("api/documents/create/", views.document_create, name="create"),
    path("api/kinds/", views.kind_list, name="kinds"),
    path("api/people/", views.people_search, name="people"),
    path("api/search/", views.search_remember, name="search"),
    path("api/digest/", views.digest_view, name="digest"),
    path("api/steps/<uuid:step_id>/decide/", views.step_decide, name="step_decide"),
    path("api/steps/<uuid:step_id>/sign/prepare/", views.step_sign_prepare, name="step_sign_prepare"),
    path("api/steps/<uuid:step_id>/reassign/", views.step_reassign, name="step_reassign"),
    path(_DOCUMENT, views.document_view, name="detail"),
    path(f"{_DOCUMENT}update/", views.document_update, name="update"),
    path(f"{_DOCUMENT}file/", views.main_file_upload, name="main_file"),
    path(f"{_DOCUMENT}attachments/", views.attachment_add, name="attachment_add"),
    path(f"{_DOCUMENT}attachments/<uuid:attachment_id>/remove/", views.attachment_remove, name="attachment_remove"),
    path(
        f"{_DOCUMENT}attachments/<uuid:attachment_id>/download/", views.attachment_download, name="attachment_download"
    ),
    path(f"{_DOCUMENT}versions/<uuid:version_id>/download/", views.version_download, name="version_download"),
    path(f"{_DOCUMENT}versions/<uuid:version_id>/signatures/", views.version_signatures, name="signatures"),
    path(f"{_DOCUMENT}signed/<uuid:copy_id>/download/", views.signed_download, name="signed_download"),
    path(f"{_DOCUMENT}route/", views.route_set, name="route"),
    path(f"{_DOCUMENT}submit/", views.document_submit, name="submit"),
    path(f"{_DOCUMENT}register/", views.document_register, name="register"),
    path(f"{_DOCUMENT}seal/", views.document_seal, name="seal"),
    path(f"{_DOCUMENT}close/", views.document_close, name="close"),
    path(f"{_DOCUMENT}cancel/", views.document_cancel, name="cancel"),
    path(f"{_DOCUMENT}verify/", views.document_verify, name="verify"),
]
