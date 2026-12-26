from .exhibition import free_wall, materials
from .exhibition import music as exhibition_music
from .exhibition import portfolio as exhibition_portfolio
from .exhibition import service as exhibition
from .exhibition import tours as exhibition_tours
from .exhibition import vote as exhibition_vote
from .race import service as race
from .science import code_tasks, ctf
from .science import progress as science_progress
from .selectors import labs_with_student_target
from .yolka import access as yolka_access
from .yolka import rules as yolka_rules
from .yolka import service as yolka

__all__ = [
    "code_tasks",
    "ctf",
    "exhibition",
    "exhibition_music",
    "exhibition_portfolio",
    "exhibition_tours",
    "exhibition_vote",
    "free_wall",
    "labs_with_student_target",
    "materials",
    "race",
    "science_progress",
    "yolka",
    "yolka_access",
    "yolka_rules",
]
