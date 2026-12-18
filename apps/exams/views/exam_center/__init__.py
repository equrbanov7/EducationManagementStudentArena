"""exam_center view paketi — FASAD (AGENTS §6 rol-qovluq konvensiyası)."""

from .device_change import exam_center_final_device_change
from .duties import exam_center_attempt_note, exam_center_room_duty_create, exam_center_room_duty_revoke
from .extra_time import exam_center_room_extra_time, exam_center_session_extra_time, exam_center_ticket_extra_time
from .final_results import exam_center_results_data, exam_center_results_export
from .halls import exam_center_room_exam_hall
from .monitor import (
    exam_center_session_cancel,
    exam_center_session_end,
    exam_center_session_monitor,
    exam_center_session_open_entry,
    exam_center_session_snapshot,
    exam_center_session_start,
    exam_center_ticket_reentry,
    exam_center_ticket_remove,
    exam_center_ticket_resume,
    exam_center_ticket_snapshot,
)
from .pin_lookup import exam_center_pin_search, exam_center_student_pins
from .reports import exam_center_reports
from .result_annul import exam_center_annulment_document, exam_center_attempt_annul, exam_center_attempt_restore
from .room_monitor import (
    exam_center_attempt_violations,
    exam_center_room_assign_invigilators,
    exam_center_room_end_all,
    exam_center_room_monitor,
    exam_center_room_open_all,
    exam_center_room_snapshot,
    exam_center_room_start_all,
)
from .room_violations import exam_center_room_violation_feed
from .rooms import exam_center_room_list
from .sessions import (
    exam_center_session_detail,
    exam_center_session_history,
    exam_center_ticket_annul,
    exam_center_ticket_readmit,
    exam_center_ticket_seat,
)
from .statistics import (
    exam_center_stats_data,
    exam_center_stats_export,
    exam_center_stats_filters,
    stats_department_search,
    stats_faculty_search,
    stats_teacher_search,
)
from .statistics_charts import exam_center_stats_ai, exam_center_stats_charts
from .statistics_results import exam_center_stats_results
from .ticket_pin import exam_center_ticket_device_release, exam_center_ticket_pin_reissue, exam_center_ticket_pin_reveal

__all__ = [
    "exam_center_stats_results",
    "exam_center_annulment_document",
    "exam_center_attempt_annul",
    "exam_center_attempt_restore",
    "exam_center_ticket_extra_time",
    "exam_center_room_extra_time",
    "exam_center_session_extra_time",
    "exam_center_attempt_note",
    "exam_center_room_duty_create",
    "exam_center_room_duty_revoke",
    "exam_center_final_device_change",
    "exam_center_pin_search",
    "exam_center_student_pins",
    "exam_center_stats_ai",
    "exam_center_stats_charts",
    "exam_center_stats_data",
    "exam_center_results_data",
    "exam_center_results_export",
    "exam_center_stats_export",
    "exam_center_stats_filters",
    "stats_faculty_search",
    "stats_department_search",
    "stats_teacher_search",
    "exam_center_reports",
    "exam_center_room_assign_invigilators",
    "exam_center_room_exam_hall",
    "exam_center_room_list",
    "exam_center_room_monitor",
    "exam_center_room_end_all",
    "exam_center_room_open_all",
    "exam_center_room_snapshot",
    "exam_center_room_violation_feed",
    "exam_center_attempt_violations",
    "exam_center_room_start_all",
    "exam_center_session_cancel",
    "exam_center_session_detail",
    "exam_center_session_end",
    "exam_center_session_history",
    "exam_center_session_monitor",
    "exam_center_session_open_entry",
    "exam_center_session_snapshot",
    "exam_center_session_start",
    "exam_center_ticket_annul",
    "exam_center_ticket_readmit",
    "exam_center_ticket_reentry",
    "exam_center_ticket_remove",
    "exam_center_ticket_resume",
    "exam_center_ticket_seat",
    "exam_center_ticket_snapshot",
    "exam_center_ticket_device_release",
    "exam_center_ticket_pin_reissue",
    "exam_center_ticket_pin_reveal",
]
