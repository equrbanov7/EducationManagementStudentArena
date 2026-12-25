"""``records_corrections/`` — «Akademik qeydlər»dəki bal düzəlişinin sənədi (sahib 2026-12-25).

Baxa bilər: balın sahibi olan tələbə, düzəlişi edən və düzəliş səlahiyyətli aktor. ``media_policies`` reyestrə
qatır; ortaq köməkçilər oradan gec (lazy) götürülür — dövri idxal olmasın.
"""

from __future__ import annotations

from django.apps import apps as django_apps


def can_review_documents(user, organization) -> bool:
    """Səhifədə «Sənəd» keçidi yalnız faylı aça biləcək adama göstərilir."""
    from .media_policies import _is_correction_reviewer

    return _is_correction_reviewer(user, organization)


def check_records_correction_access(user, path: str) -> bool:
    from .media_policies import _get_single, _is_correction_reviewer

    model = django_apps.get_model("registrar", "RecordsCorrectionEntry")
    entry = _get_single(model.objects.select_related("organization", "enrollment"), document=path)
    if entry is None:
        return False
    if user.id in (entry.enrollment.student_id, entry.corrected_by_id):
        return True
    return _is_correction_reviewer(user, entry.organization)
