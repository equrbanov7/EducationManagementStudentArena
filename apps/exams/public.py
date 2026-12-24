"""exams modulunun PUBLIC API fasadı (M3-B, 2026-07-02).

Digər modullar imtahan datası/xidmətləri üçün YALNIZ bu fasadı istifadə
etməlidir (AGENTS §5). Genişlənmə nöqtəsi: apps.exams.score_adjustments
(bal düzəlişləri — appeals ready()-də qeydiyyat). Modellərə (Exam,
ExamAttempt, StudentGroup...) ehtiyac olduqda ORM əlaqələri və ya
django_apps.get_model istifadə edin.
"""

from apps.exams.constants import (  # noqa: F401
    ATTEMPT_FINISHED_STATUSES,
    DEFAULT_EXAM_LANGUAGE,
    EXAM_LANGUAGE_CHOICES,
    get_live_active_states,
    get_live_session_model,
)
from apps.exams.domain.ai_config import (  # noqa: F401
    get_ai_config,
)
from apps.exams.domain.final_center import (  # noqa: F401
    ExamRoom,
    ExamRoomComputer,
)
from apps.exams.features import (  # noqa: F401
    without_disabled_practical_exams,
)
from apps.exams.forms import (  # noqa: F401
    StudentGroupForm,
)
from apps.exams.services.access_policy import (  # noqa: F401
    can_assign_invigilators,
    can_create_question_bank,
    can_manage_exam_questions,
    can_manage_exam_rooms,
    can_manage_final_exam_content,
    center_overseen_exams_q,
    ensure_can_manage_exam_rooms,
    is_exam_center_member,
    is_exam_center_user,
    is_teacher_user,
    manageable_exams_q,
)
from apps.exams.services.ai_json import generate_ai_json  # noqa: F401
from apps.exams.services.ai_summary import _get_rate_limit as get_ai_rate_limit  # noqa: F401
from apps.exams.services.ai_summary import generate_exam_statistics_summary  # noqa: F401
from apps.exams.services.ai_summary import generate_people_analytics_summary  # noqa: F401
from apps.exams.services.final_center import (  # noqa: F401
    RoomAdminError,
    add_computer,
    bulk_add_computers,
    delete_room,
    student_final_exam_context,
    update_computer,
    user_supervises_final_sessions,
)
from apps.exams.services.final_center.halls import (  # noqa: F401
    can_designate_exam_halls,
    exam_hall_scope_q,
)
from apps.exams.services.grading import (  # noqa: F401
    calculate_attempt_score,
)
from apps.exams.services.journal_sync import (  # noqa: F401
    schedule_journal_sync,
    sync_attempt_to_journal,
)
from apps.exams.services.lab_runner import LANGUAGES as LAB_CODE_LANGUAGES  # noqa: F401
from apps.exams.services.lab_runner import MAX_CODE_BYTES as LAB_CODE_MAX_BYTES  # noqa: F401
from apps.exams.services.lab_runner import LabRunRefused  # noqa: F401
from apps.exams.services.lab_runner import pause_reason as lab_code_pause_reason  # noqa: F401
from apps.exams.services.lab_runner import run_lab_code
from apps.exams.services.language_step import language_step_options  # noqa: F401
from apps.exams.services.language_variants import (  # noqa: F401
    available_language_options,
    available_language_options_for_exams,
)
from apps.exams.services.open_attempts import user_has_open_exam_attempt  # noqa: F401
from apps.exams.services.question_bank_attach import (  # noqa: F401
    accessible_banks,
)
from apps.exams.services.result_answers import prefetch_score_answers
from apps.exams.services.result_calculation import (  # noqa: F401
    calculate_test_attempt_result,
)
from apps.exams.services.result_release import (  # noqa: F401
    attempt_answer_key_hidden,
    exam_answers_release_locked,
    secure_answer_key_hidden,
)
from apps.exams.services.review_visibility import (  # noqa: F401
    resolve_exam_attempt_name_visibility,
    resolve_exam_attempt_review_window_seconds,
)
from apps.exams.services.second_chance import (  # noqa: F401
    MAX_EXTRA_ATTEMPTS,
    SecondChanceError,
    grant_second_chance,
)
from apps.exams.services.second_chance_revoke import (  # noqa: F401
    RevokeBlocked,
    revoke_second_chance,
)
from apps.exams.services.start_intent import start_intent_token  # noqa: F401
from apps.exams.services.student_list_batch import StudentExamListBatch
from apps.exams.services.supervision import attach_attempt_interventions  # noqa: F401
from apps.exams.services.teacher_dashboard import (  # noqa: F401
    build_teacher_exam_dashboard,
)
from apps.exams.views.shared.tenant import (  # noqa: F401
    tenant_scoped_exams,
)

__all__ = [
    "ATTEMPT_FINISHED_STATUSES",
    "DEFAULT_EXAM_LANGUAGE",
    "ExamRoom",
    "exam_hall_scope_q",
    "ExamRoomComputer",
    "RoomAdminError",
    "StudentGroupForm",
    "StudentExamListBatch",
    "add_computer",
    "MAX_EXTRA_ATTEMPTS",
    "SecondChanceError",
    "bulk_add_computers",
    "delete_room",
    "grant_second_chance",
    "revoke_second_chance",
    "RevokeBlocked",
    "can_assign_invigilators",
    "update_computer",
    "get_ai_rate_limit",
    "generate_ai_json",
    "EXAM_LANGUAGE_CHOICES",
    "accessible_banks",
    "available_language_options",
    "available_language_options_for_exams",
    "language_step_options",
    "attach_attempt_interventions",
    "build_teacher_exam_dashboard",
    "calculate_attempt_score",
    "can_create_question_bank",
    "can_manage_exam_questions",
    "can_designate_exam_halls",
    "can_manage_exam_rooms",
    "can_manage_final_exam_content",
    "ensure_can_manage_exam_rooms",
    "attempt_answer_key_hidden",
    "exam_answers_release_locked",
    "secure_answer_key_hidden",
    "user_has_open_exam_attempt",
    "LAB_CODE_LANGUAGES",
    "LAB_CODE_MAX_BYTES",
    "LabRunRefused",
    "lab_code_pause_reason",
    "run_lab_code",
    "is_exam_center_user",
    "is_exam_center_member",
    "center_overseen_exams_q",
    "manageable_exams_q",
    "calculate_test_attempt_result",
    "generate_exam_statistics_summary",
    "generate_people_analytics_summary",
    "get_ai_config",
    "get_live_active_states",
    "get_live_session_model",
    "is_teacher_user",
    "resolve_exam_attempt_name_visibility",
    "schedule_journal_sync",
    "sync_attempt_to_journal",
    "resolve_exam_attempt_review_window_seconds",
    "student_final_exam_context",
    "prefetch_score_answers",
    "tenant_scoped_exams",
    "user_supervises_final_sessions",
    "without_disabled_practical_exams",
]


# Explicit exports keep external callers out of implementation modules.
from .public_exports import *  # noqa: E402,F401,F403
from .public_exports import __all__ as _api_exports  # noqa: E402

__all__ += [name for name in _api_exports if name not in __all__]

from .views.shared.breadcrumbs import exam_breadcrumbs  # noqa: E402,F401

# 2026-10-20: «imtahan sonunda» apellyasiya rejiminin «eyni sessiya» sübutu (apps.appeals.services.onsite).
from .views.student.results import post_finish_result_seen  # noqa: E402,F401

__all__ += ["post_finish_result_seen"]
