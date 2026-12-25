"""courses modulunun PUBLIC API fasadı (M3-B, 2026-07-02).

Genişlənmə nöqtəsi: apps.courses.dashboard_sources — task modulları kurs
dashboard-una bölmə provider-lərini ready()-də qeyd edir. Course/
CourseMembership modellərinə ehtiyac üçün ORM əlaqələri və ya get_model.
"""

from apps.courses.course_list import build_teacher_course_list  # noqa: F401
from apps.courses.dashboard_sources import (  # noqa: F401
    build_context,
    register,
    register_task_counter,
)
from apps.courses.engagement import annotate_card_engagement  # noqa: F401
from apps.courses.open_courses import open_courses_for  # noqa: F401
from apps.courses.presentation import course_identity  # noqa: F401
from apps.courses.profile_showcase import public_showcase_context  # noqa: F401
from apps.courses.video_embed import embed_for as video_embed_for  # noqa: F401

__all__ = [
    "annotate_card_engagement",
    "build_context",
    "build_teacher_course_list",
    "course_identity",
    "open_courses_for",
    "public_showcase_context",
    "register",
    "register_task_counter",
    "video_embed_for",
]


# Explicit exports keep external callers out of implementation modules.
from .public_exports import *  # noqa: E402,F401,F403
from .public_exports import __all__ as _api_exports  # noqa: E402

__all__ += [name for name in _api_exports if name not in __all__]
