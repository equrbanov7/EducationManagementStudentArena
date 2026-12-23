"""Optional canonical assignment source; absent workload integration grants nothing."""

import contextvars
from contextlib import contextmanager

_provider = None
_joint_provider = None
_plan_provider = None


def register_teacher_journal_assignments(provider):
    global _provider
    _provider = provider


def teacher_journal_assignments(*, organization, teacher_id):
    from .language_cohort_journal import teacher_assignments

    result = dict(_provider(organization=organization, teacher_id=teacher_id)) if _provider is not None else {}
    result.update(teacher_assignments(organization=organization, teacher_id=teacher_id))
    return result


def register_joint_journal_candidates(provider):
    global _joint_provider
    _joint_provider = provider


def joint_journal_candidates(*, organization, teacher_id):
    """Official row identities only; registrar must independently check access and timetable."""
    if _joint_provider is None:
        return []
    return _joint_provider(organization=organization, teacher_id=teacher_id)


def register_teacher_journal_plan_hours(provider):
    global _plan_provider
    _plan_provider = provider


def teacher_journal_plan_hours(*, organization, teacher_id):
    if _plan_provider is None:
        return {}
    return _plan_provider(organization=organization, teacher_id=teacher_id)


_group_hours_provider = None
#: Yalnız toplu OXU hesabatı üçün (:func:`cached_group_hours`) — adi sorğuda ``None``, plan həmişə təzə oxunur.
_group_hours_cache = contextvars.ContextVar("ems_teacher_group_hours_cache", default=None)


def register_teacher_journal_group_hours(provider):
    global _group_hours_provider
    _group_hours_provider = provider


def teacher_journal_group_hours(*, organization, teacher_id):
    """``(jurnal planı, bir alt qrupun planı)`` — açarlar :func:`teacher_journal_plan_hours` ilə eynidir."""
    if _group_hours_provider is None:
        plans = teacher_journal_plan_hours(organization=organization, teacher_id=teacher_id)
        return plans, plans
    cache = _group_hours_cache.get()
    if cache is None:
        return _group_hours_provider(organization=organization, teacher_id=teacher_id)
    key = (organization.pk, teacher_id)
    if key not in cache:
        cache[key] = _group_hours_provider(organization=organization, teacher_id=teacher_id)
    return cache[key]


@contextmanager
def cached_group_hours():
    """Hesabat dövrü: hər müəllimin yükü bir dəfə oxunur (minlərlə jurnal, yüzlərlə müəllim)."""
    token = _group_hours_cache.set({})
    try:
        yield
    finally:
        _group_hours_cache.reset(token)


_restore_provider = None


def register_history_restore_actions(provider):
    global _restore_provider
    _restore_provider = provider


def attach_history_restore_actions(request, offerings, *, teacher_id=None):
    """``teacher_id`` — geniş (admin) siyahıda MÜƏLLİM süzgəci; yoxdursa siyahının sahibi (``request.user``)."""
    if _restore_provider is not None:
        _restore_provider(request, offerings, teacher_id=teacher_id)
