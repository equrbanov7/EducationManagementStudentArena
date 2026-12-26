from .documents import application_issue_arayis, application_issue_transcript
from .downloads import attachment_download
from .endpoints import (
    application_action,
    application_catalog,
    application_create,
    application_detail,
    application_kpis,
    application_list,
)
from .people import application_forward_people, application_teachers

__all__ = [
    "application_action",
    "application_catalog",
    "application_create",
    "application_detail",
    "application_forward_people",
    "application_issue_arayis",
    "application_issue_transcript",
    "application_kpis",
    "application_list",
    "application_teachers",
    "attachment_download",
]
