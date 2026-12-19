"""Avtomatik təsdiq rejimində müəllifin təsdiqlənmiş sillabus düzəlişləri."""

from django.utils import timezone

from core import runtime_settings_syllabus
from core.audit import log_action
from core.constants import AuditAction

from .constants import SyllabusStatus
from .models import ApprovalSource


def approved_edits_enabled(version):
    return bool(
        version is not None
        and version.status == SyllabusStatus.APPROVED.value
        and not version.syllabus.reused_from_id
        and not runtime_settings_syllabus.approval_required()
    )


def revision_or_conflict(raw, row, conflict):
    """Autosave-in ``revision``-u: rəqəm deyilsə 500 yox, ``conflict`` (409 → redaktor yenidən yükləyir)."""
    try:
        return None if raw is None else int(raw)
    except (TypeError, ValueError):
        raise conflict(row.revision) from None


def section_ok(version, section_id, report) -> bool:
    """Təsdiqlənmiş versiyada bölmə yazıdan ƏVVƏL qaydaya uyğun idimi (``guard`` üçün)."""
    if version.status != SyllabusStatus.APPROVED.value:
        return False
    return bool(report(version).sections.get(section_id))


def guard(*, version, section_id, was_complete, report):
    """QA 2026-12-19 (H/B13): təsdiqlənmiş versiyada bölməni QAYDAYA UYĞUN halından natamam hala salan düzəliş qəbul
    edilmir — əvvəl versiya «Təsdiqlənib» qalırdı, amma jurnal/PDF qaydanı pozan məzmunla işləyirdi.
    Onsuz da natamam olan (köhnə köçürülmüş) bölmədə düzəliş bloklanmır. Rədd tranzaksiyanı geri qaytarır."""
    from .state_machine import TransitionDenied

    if was_complete and not report(version).sections.get(section_id):
        raise TransitionDenied("approved_edit.incomplete", params={"section": section_id})


def record_approved_edit(*, version, row, old_data, actor, request=None):
    """Status/pointer dəyişmir; əvvəlki məzmun və təsdiq mənşəyi auditdə saxlanılır."""
    old_approval = {
        "source": version.approval_source,
        "approved_by": version.approved_by_id,
        "approved_at": version.approved_at.isoformat() if version.approved_at else None,
    }
    version.approval_source = ApprovalSource.AUTO
    version.approved_by = None
    version.approved_at = timezone.now()
    version.locked_at = version.approved_at
    version.save(update_fields=["approval_source", "approved_by", "approved_at", "locked_at", "updated_at"])
    log_action(
        AuditAction.UPDATE,
        user=actor.user,
        organization=version.organization,
        obj=version,
        request=request,
        resource_type="syllabus.approved_edit",
        resource_id=f"{version.pk}:{row.section_id}",
        old_values={"data": old_data, "approval": old_approval},
        new_values={"data": row.data, "status": SyllabusStatus.APPROVED.value, "revision": row.revision},
        reason="Təsdiqlənmiş sillabusun müəllif düzəlişi — avtomatik təsdiq rejimi",
    )
