"""Elanlar view-ları: istifadəçi JSON səthi (``user``) + idarə səhifələri (``manage``) + idarə JSON-u (``manage_api``)."""

from .manage import manage_action, manage_create, manage_edit, manage_list, manage_preview, manage_rows
from .manage_api import manage_audience_count, manage_recipients
from .stats import stats_export, stats_page, stats_people, stats_summary, stats_units
from .user import ack, announcement_image, apply, attachment_download, list_fragment, mark_read, popup_seen

__all__ = [
    "ack",
    "announcement_image",
    "apply",
    "attachment_download",
    "list_fragment",
    "manage_action",
    "manage_audience_count",
    "manage_create",
    "manage_edit",
    "manage_list",
    "manage_preview",
    "manage_recipients",
    "manage_rows",
    "mark_read",
    "popup_seen",
    "stats_export",
    "stats_page",
    "stats_people",
    "stats_summary",
    "stats_units",
]
