"""State maşınının İCRASI — bütün status keçidləri BURADAN keçir.

View qatı heç bir yerdə ``version.status = ...`` yazmır: o, buradakı funksiyanı
çağırır, funksiya isə :mod:`apps.syllabus.state_machine`-dən icazə alır. Beləliklə
qayda bir yerdə qalır və HTTP səthi artsa da pozula bilmir.

Hər keçid: (1) state maşını yoxlaması → (2) atomik DB yazısı → (3) domen qeydi
(``SyllabusReview``) → (4) mövcud audit jurnalına (``audit_auditlog``) yazı.
"""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone

from core import runtime_settings_syllabus
from core.audit import log_action
from core.constants import AuditAction

from ..constants import (
    PERM_APPROVE,
    PERM_MANAGE,
    PERM_REJECT,
    PERM_REVIEW,
    PERM_REVISE,
    SyllabusStatus,
)
from ..models import ApprovalSource, ReviewDecision, Syllabus, SyllabusReview, SyllabusVersion
from ..state_machine import TRANSITIONS, Transition, TransitionDenied, check
from . import approval_hooks
from . import notifications as syllabus_notifications
from . import versioning
from .drafts import recompute_completion, refresh_pointers
from .scoping import is_author, is_editor

#: Keçid → domen qeydinin qərar dəyəri.
_DECISION_BY_TRANSITION = {
    Transition.REVIEWED_SUBMIT: ReviewDecision.SUBMITTED.value,
    Transition.SUBMIT: ReviewDecision.SUBMITTED.value,
    Transition.WITHDRAW: ReviewDecision.WITHDRAWN.value,
    Transition.START_REVIEW: ReviewDecision.OPENED.value,
    Transition.APPROVE: ReviewDecision.APPROVED.value,
    Transition.REQUEST_REVISION: ReviewDecision.REVISION.value,
    Transition.REJECT: ReviewDecision.REJECTED.value,
}

#: Kafedra tərəfindən icra olunan keçidlərdə əhatə hansı icazə üzrə yoxlanılır.
_SCOPE_PERMISSION = {
    Transition.REVIEWED_SUBMIT: PERM_APPROVE,
    Transition.START_REVIEW: PERM_REVIEW,
    Transition.APPROVE: PERM_APPROVE,
    Transition.REQUEST_REVISION: PERM_REVISE,
    Transition.REJECT: PERM_REJECT,
    Transition.ARCHIVE: PERM_MANAGE,
}

#: SAHİBİN QƏRARI (2026-09-03): təsdiq/düzəliş/rədd üçün əhatə KAFEDRA
#: SƏVİYYƏSİNDƏ olmalıdır — dekanın fakültə alt-ağacı bəs etmir.  Baxışın
#: AÇILMASI (``START_REVIEW``) və arxivləmə bu siyahıda QƏSDƏN yoxdur: dekan
#: növbəni açıb oxuya və şərh yaza bilir, sadəcə qərar verə bilmir.  QA 2026-12-19 (H/B9): baxışın açılması
#: versiyanı REVIEW-a keçirib rəyçi yazdığı üçün KEÇİD yalnız qərar verə bilən aktora açıqdır (``_guard``).
_CHAIR_LEVEL_TRANSITIONS = frozenset(
    {
        Transition.REVIEWED_SUBMIT,
        Transition.APPROVE,
        Transition.REQUEST_REVISION,
        Transition.REJECT,
    }
)


#: Qərar keçidləri — baxışı (``START_REVIEW``) yalnız bunlardan birini verə bilən aktor aça bilər.
_DECISION_TRANSITIONS = (Transition.APPROVE, Transition.REQUEST_REVISION, Transition.REJECT)


def _in_scope(actor, syllabus, name: str) -> bool:
    """Müəllif öz sillabusunda həmişə «əhatədədir»; kafedra tərəfi scope ilə.

    Sahib 2026-12-19 (QA H/B9): qərar YALNIZ kafedra səviyyəli (və ya org-wide) əhatə ilə verilir — kafedra
    müdirinin öz sillabusu da dekana/rektora ESKALASİYA OLUNMUR, müdir onu özü təsdiqləyir (bax ``_author_flag``).
    """
    permission = _SCOPE_PERMISSION.get(name)
    if permission is None:
        return _author_flag(actor, syllabus, name)
    if name in _CHAIR_LEVEL_TRANSITIONS:
        return actor.covers_chair_unit(syllabus.chair_unit_id, permission)
    return actor.covers_unit(syllabus.chair_unit_id, permission)


def _is_unit_decider(actor, syllabus, name: str) -> bool:
    """Aktor bu kafedranın bu keçid üzrə qərarvericisidirmi (açar + kafedra səviyyəli / org-wide əhatə)."""
    permission = _SCOPE_PERMISSION.get(name)
    return bool(permission and actor.has(permission) and actor.covers_chair_unit(syllabus.chair_unit_id, permission))


def _author_flag(actor, syllabus, name: str) -> bool:
    """Müəllif əməlləri (göndər / geri çağır / düzəlişə başla) — müəllif VƏ YA bağlı açılışın cari müəllimi
    (sahib 2026-11-15).

    ``forbid_author`` qərar qaydası yalnız dosyenin müəllifinə / açılışın müəlliminə baxır.  Sahib 2026-12-19
    (QA H/B9: «özü-özünə təsdiqlənsin, ekstra bir şey olmasın»): müəllif bu kafedranın ÖZ qərarvericisidirsə
    (kafedra müdiri fənni / bölünmüş jurnalın mühazirəsini özü tədris edir) qərarı ÖZÜ verir — qadağa ona
    tətbiq olunmur.  Adi müəllimin qərar açarı / kafedra əhatəsi yoxdur, ona görə öz sillabusunu təsdiqləyə bilmir.
    """
    rule = TRANSITIONS.get(name)
    if rule is not None and rule.author_only:
        return is_editor(actor, syllabus)
    if name in _DECISION_TRANSITIONS and _is_unit_decider(actor, syllabus, name):
        return False
    return is_author(actor, syllabus)


def _can_decide(actor, version) -> bool:
    """Aktor bu versiya üzrə ən azı BİR qərar (təsdiq / düzəliş / rədd) verə bilərmi."""
    syllabus = version.syllabus
    for name in _DECISION_TRANSITIONS:
        try:
            check(
                name=name,
                status=SyllabusStatus.SUBMITTED.value,
                permissions=actor.permissions if not actor.is_superadmin else ["*"],
                reason="probe",
                is_author=_author_flag(actor, syllabus, name),
                in_scope=_in_scope(actor, syllabus, name),
            )
        except TransitionDenied:
            continue
        return True
    return False


def _guard(*, version, actor, name: str, reason: str = ""):
    syllabus = version.syllabus
    rule = check(
        name=name,
        status=version.status,
        permissions=actor.permissions if not actor.is_superadmin else ["*"],
        reason=reason,
        is_author=_author_flag(actor, syllabus, name),
        completion_percent=version.completion_percent,
        in_scope=_in_scope(actor, syllabus, name),
    )
    # QA 2026-12-19 (H/B9): qərar verə bilməyən aktor (məs. dekan — yalnız oxuyur) versiyanı REVIEW-a keçirib
    # özünü rəyçi yaza bilməz; panel ona keçidsiz, yalnız oxu rejimində açılır.
    if name == Transition.START_REVIEW and not _can_decide(actor, version):
        raise TransitionDenied("transition.out_of_scope", params={"transition": name})
    return rule


def _guard_self_conflict(*, version, actor, name: str, request=None) -> None:
    """Tələbə + heyət rolu (sahib 2026-11-08): öz qrupunun / özünün oxuduğu fənnin sillabusu üzrə QƏRAR yoxdur.

    Yalnız qərar keçidləri (baxış, təsdiq, düzəliş, rədd); qeyri-qarışıq aktor üçün sorğusuz.
    """
    if name not in _SCOPE_PERMISSION or name == Transition.ARCHIVE or actor.is_superadmin:
        return
    from apps.organizations.public import guard_self_conflict, own_scope

    syllabus = version.syllabus
    if not syllabus.offering_id or not own_scope(actor.user, actor.organization):
        return
    offering = syllabus.offering
    guard_self_conflict(
        actor.user,
        actor.organization,
        action=f"syllabus.{name}",
        request=request,
        offering_id=offering.pk,
        group_id=offering.group_id,
    )


def _record(*, version, actor, name: str, reason: str, comment: str, section_comments):
    decision = _DECISION_BY_TRANSITION.get(name)
    if decision is None:
        return None
    return SyllabusReview.objects.create(
        organization_id=version.organization_id,
        version=version,
        decision=decision,
        reason=reason or "",
        comment=comment or "",
        section_comments=dict(section_comments or {}),
        actor=actor.user,
    )


def _audit(*, version, actor, name: str, old_status: str, reason: str, request):
    log_action(
        AuditAction.UPDATE,
        user=actor.user,
        organization=version.organization,
        obj=version,
        request=request,
        resource_type="syllabus.version",
        resource_id=str(version.pk),
        resource_repr=f"{version.syllabus_id} {version.label}",
        old_values={"status": old_status},
        new_values={"status": version.status},
        changes={"transition": name},
        reason=reason or "",
    )


def _apply(
    *,
    version,
    actor,
    name: str,
    reason="",
    comment="",
    section_comments=None,
    request=None,
    before_save=None,
    **updates,
):
    """Ortaq icra gövdəsi: yoxla → (hazırlıq) → yaz → qeyd et → audit.

    ``before_save`` yoxlamadan SONRA, yazıdan ƏVVƏL, EYNİ tranzaksiyada işləyir —
    təsdiq zamanı köhnə APPROVED versiyanın arxivlənməsi məhz burada baş verir,
    əks halda ``uniq_syllabus_approved_version`` məhdudiyyəti pozulardı.
    """
    _guard_self_conflict(version=version, actor=actor, name=name, request=request)
    with transaction.atomic():
        locked = SyllabusVersion.objects.select_for_update(of=("self",)).get(pk=version.pk)
        locked.syllabus = version.syllabus
        rule = _guard(version=locked, actor=actor, name=name, reason=reason)
        old_status = locked.status
        if before_save is not None:
            before_save(locked)
        locked.status = rule.target
        for field, value in updates.items():
            setattr(locked, field, value)
        locked.save()
        _record(
            version=locked,
            actor=actor,
            name=name,
            reason=reason,
            comment=comment,
            section_comments=section_comments,
        )
        _audit(version=locked, actor=actor, name=name, old_status=old_status, reason=reason, request=request)
    return locked


def submit(*, version, actor, request=None):
    """DRAFT/REVISION → SUBMITTED. Versiya kilidlənir.

    ⚠️ Göndərmədən ƏVVƏL versiya təsnifatı yoxlanılır (README §10.3): müəllim
    «kiçik» seçsə də, həftəlik mövzular / qiymətləndirmə çəkiləri / sərbəst iş
    strukturu dəyişibsə versiya avtomatik MAJOR-a qaldırılır — çünki kiçik
    versiya CARİ semestrə tətbiq olunur və artıq açılmış jurnalın strukturunu
    dəyişərdi.  Qaldırma :mod:`apps.syllabus.services.versioning`-dədir.
    """
    # Audit 2026-09-28 SYL-4: icazə/müəllif/əhatə/status YOXLAMASI yazıdan
    # ƏVVƏLDİR, qaldırma + tamamlanma + keçid isə TƏK kilidli tranzaksiyadadır —
    # uğursuz göndərmə (məs. natamam qaralama, kənar aktor) heç bir iz qoymur:
    # versiya MAJOR-a qalxmır, audit sətri yazılmır.
    with transaction.atomic():
        locked = SyllabusVersion.objects.select_for_update(of=("self",)).get(pk=version.pk)
        locked.syllabus = version.syllabus
        syllabus = locked.syllabus
        check(
            name=Transition.SUBMIT,
            status=locked.status,
            permissions=actor.permissions if not actor.is_superadmin else ["*"],
            is_author=_author_flag(actor, syllabus, Transition.SUBMIT),
            # Tamamlanma qaldırma/yenidən hesablamadan SONRA `_apply`-da yoxlanılır.
            completion_percent=100,
            in_scope=_in_scope(actor, syllabus, Transition.SUBMIT),
        )
        locked, escalated = versioning.escalate_if_structural(locked, actor=actor, request=request)
        recompute_completion(locked)
        now = timezone.now()
        updated = _apply(
            version=locked,
            actor=actor,
            name=Transition.SUBMIT,
            request=request,
            submitted_at=now,
            submitted_by=actor.user,
            locked_at=now,
            decision_reason="",
            reviewer=None,
            review_started_at=None,
        )
        # Sahib 2026-10-25: «Sillabus təsdiqi tələb olunur» SÖNÜLÜdürsə (defolt) göndərmə EYNİ tranzaksiyada
        # sistem tərəfindən təsdiqlənir — kafedra növbəsində heç vaxt gözləyən qalmır.
        auto_approved = not runtime_settings_syllabus.approval_required()
        if auto_approved:
            updated = auto_approve(version=updated, request=request, notify=False)
    if auto_approved:
        syllabus_notifications.notify_approved(updated)
    else:
        Syllabus.objects.filter(pk=updated.syllabus_id).update(current_version=updated)
        syllabus_notifications.notify_submitted(updated)
    # UI mesajı üçün: qaldırma baş veribsə hansı bölmələr səbəb olub.
    updated.escalated_sections = tuple(escalated)
    return updated


def withdraw(*, version, actor, reason: str, request=None):
    """SUBMITTED/REVIEW → DRAFT. Səbəb MƏCBURİDİR (README §3.1 dialoqu)."""
    # `_apply` keçiddən sonra `reviewer`-i None yazır — bildiriş üçün ƏVVƏLKİ
    # rəyçini keçiddən ƏVVƏL tutmaq lazımdır, əks halda alıcı itər.
    previous_reviewer = version.reviewer
    updated = _apply(
        version=version,
        actor=actor,
        name=Transition.WITHDRAW,
        reason=reason,
        request=request,
        submitted_at=None,
        submitted_by=None,
        review_started_at=None,
        reviewer=None,
        locked_at=None,
    )
    syllabus_notifications.notify_withdrawn(updated, reviewer=previous_reviewer)
    return updated


def start_review(*, version, actor, request=None):
    """SUBMITTED → REVIEW (kafedra müdiri təsdiq növbəsindən açır)."""
    updated = _apply(
        version=version,
        actor=actor,
        name=Transition.START_REVIEW,
        request=request,
        review_started_at=timezone.now(),
        reviewer=actor.user,
    )
    syllabus_notifications.notify_review_opened(updated)
    return updated


def approve(*, version, actor, comment: str = "", section_comments=None, request=None):
    """SUBMITTED/REVIEW → APPROVED. Versiya ƏBƏDİ kilidlənir.

    Köhnə təsdiqlənmiş versiya bu anda ARXİVLƏNİR və dosyenin
    ``approved_version`` göstəricisi yenisinə keçir.
    """
    now = timezone.now()

    def _supersede(locked):
        _archive_superseded(locked, actor=actor, request=request, now=now)

    updated = _apply(
        version=version,
        actor=actor,
        name=Transition.APPROVE,
        comment=comment,
        section_comments=section_comments,
        request=request,
        before_save=_supersede,
        approved_at=now,
        approved_by=actor.user,
        approval_source=ApprovalSource.HUMAN,
        decided_at=now,
        locked_at=now,
        decision_reason="",
    )
    Syllabus.objects.filter(pk=updated.syllabus_id).update(approved_version=updated, current_version=updated)
    approval_hooks.fire(updated.syllabus_id)
    syllabus_notifications.notify_approved(updated)
    return updated


#: «Avtomatik təsdiq» keçidinin tarixçə (``SyllabusReview``) və audit izahı.
AUTO_APPROVAL_COMMENT = "Avtomatik təsdiq (sistem tənzimləməsi)"


def auto_approve(*, version, request=None, notify: bool = True):
    """SUBMITTED/REVIEW → APPROVED SİSTEM adından (kafedra qərarı YOX).

    Mövcud təsdiq qaydasını (state maşını + köhnə APPROVED-un arxivlənməsi + göstəricilər + audit)
    təkrarlayır, lakin aktor yoxdur: ``approved_by`` NULL qalır, ``approval_source = auto``,
    tarixçədə (``SyllabusReview``) və auditdə :data:`AUTO_APPROVAL_COMMENT` görünür. Çağıran
    ``runtime_settings_syllabus.approval_required()`` yoxlamasına cavabdehdir (``submit`` və
    ``syllabus_auto_approve_pending`` əmri). ``notify=False`` — çağıran bildirişi özü göndərir.
    """
    now = timezone.now()
    with transaction.atomic():
        locked = SyllabusVersion.objects.select_for_update(of=("self",)).get(pk=version.pk)
        locked.syllabus = version.syllabus
        # Sistem aktoru: bütün icazələr, əhatə ödənmiş, müəllif qadağası tətbiq edilmir (aktor müəllif deyil).
        rule = check(name=Transition.APPROVE, status=locked.status, permissions=["*"], is_author=False, in_scope=True)
        old_status = locked.status
        _archive_superseded(locked, actor=None, request=request, now=now)
        locked.status = rule.target
        locked.approved_at = now
        locked.approved_by = None
        locked.approval_source = ApprovalSource.AUTO
        locked.decided_at = now
        locked.locked_at = now
        locked.decision_reason = ""
        locked.save()
        SyllabusReview.objects.create(
            organization_id=locked.organization_id,
            version=locked,
            decision=ReviewDecision.APPROVED.value,
            reason=AUTO_APPROVAL_COMMENT,  # xronologiya (``version_timeline``) məhz ``reason``-u göstərir
            comment=AUTO_APPROVAL_COMMENT,
            actor=None,
        )
        log_action(
            AuditAction.UPDATE,
            user=None,
            organization=locked.organization,
            obj=locked,
            request=request,
            resource_type="syllabus.version",
            resource_id=str(locked.pk),
            resource_repr=f"{locked.syllabus_id} {locked.label}",
            old_values={"status": old_status},
            new_values={"status": locked.status, "approval_source": ApprovalSource.AUTO.value},
            changes={"transition": Transition.APPROVE, "approval_source": ApprovalSource.AUTO.value},
            reason=AUTO_APPROVAL_COMMENT,
        )
        Syllabus.objects.filter(pk=locked.syllabus_id).update(approved_version=locked, current_version=locked)
        approval_hooks.fire(locked.syllabus_id)
    if notify:
        syllabus_notifications.notify_approved(locked)
    return locked


def request_revision(*, version, actor, reason: str, comment: str = "", section_comments=None, request=None):
    """SUBMITTED/REVIEW → REVISION. Səbəb MƏCBURİDİR (DB check ilə də)."""
    updated = _apply(
        version=version,
        actor=actor,
        name=Transition.REQUEST_REVISION,
        reason=reason,
        comment=comment,
        section_comments=section_comments,
        request=request,
        decided_at=timezone.now(),
        decision_reason=reason,
        locked_at=None,
        reviewer=actor.user,  # QA 2026-12-19 (H/B10): siyahıda baxışı AÇAN yox, qərarı VERƏN göstərilsin
    )
    syllabus_notifications.notify_revision_requested(updated)
    return updated


def reject(*, version, actor, reason: str, comment: str = "", section_comments=None, request=None):
    """SUBMITTED/REVIEW → REJECTED. Səbəb MƏCBURİDİR (DB check ilə də)."""
    updated = _apply(
        version=version,
        actor=actor,
        name=Transition.REJECT,
        reason=reason,
        comment=comment,
        section_comments=section_comments,
        request=request,
        decided_at=timezone.now(),
        decision_reason=reason,
        reviewer=actor.user,  # QA 2026-12-19 (H/B10)
    )
    syllabus_notifications.notify_rejected(updated)
    return updated


def resume_editing(*, version, actor, request=None):
    """REVISION → DRAFT (müəllim düzəlişə başlayır)."""
    return _apply(
        version=version,
        actor=actor,
        name=Transition.RESUME_EDITING,
        request=request,
        locked_at=None,
        decision_reason="",
    )


def archive(*, version, actor, request=None):
    """APPROVED → ARCHIVED (əl ilə; adətən sistem yeni təsdiqdə çağırır).

    Arxivlənən versiya adətən dosyenin ``current_version``/``approved_version``
    göstəricisidir — ``approve`` onu məhz oraya yazmışdı.  Göstəricini olduğu
    kimi qoymaq dosyeni «Arxivlənib» kimi dondurardı, ona görə keçiddən sonra
    göstəricilər statusa görə YENİDƏN həll olunur.
    """
    updated = _apply(
        version=version,
        actor=actor,
        name=Transition.ARCHIVE,
        request=request,
        archived_at=timezone.now(),
    )
    refresh_pointers(updated.syllabus)
    return updated


def _archive_superseded(new_version, *, actor, request=None, now=None):
    """Yeni versiya təsdiqlənəndə köhnə APPROVED-ları arxivləyir (``actor=None`` — sistem)."""
    stale = SyllabusVersion.objects.filter(syllabus_id=new_version.syllabus_id, status=SyllabusStatus.APPROVED).exclude(
        pk=new_version.pk
    )
    now = now or timezone.now()
    for old in stale:
        old_status = old.status
        old.status = SyllabusStatus.ARCHIVED
        old.archived_at = now
        old.save(update_fields=["status", "archived_at", "updated_at"])
        log_action(
            AuditAction.UPDATE,
            user=getattr(actor, "user", None),
            organization=old.organization,
            obj=old,
            request=request,
            resource_type="syllabus.version",
            resource_id=str(old.pk),
            resource_repr=f"{old.syllabus_id} {old.label}",
            old_values={"status": old_status},
            new_values={"status": old.status},
            changes={"transition": Transition.ARCHIVE, "superseded_by": new_version.label},
        )


def can_decide(*, version, actor) -> bool:
    """UI üçün: aktor bu versiya üzrə qərar verə bilərmi (baxışı açmaq da yalnız bu halda keçiddir)."""
    return _can_decide(actor, version)


def available_actions(*, version, actor) -> tuple:
    """Aktorun bu versiyada icra edə biləcəyi keçidlər (UI düymələri üçün)."""
    names = []
    for name in (
        Transition.SUBMIT,
        Transition.WITHDRAW,
        Transition.START_REVIEW,
        Transition.APPROVE,
        Transition.REQUEST_REVISION,
        Transition.REJECT,
        Transition.RESUME_EDITING,
        Transition.ARCHIVE,
    ):
        try:
            _guard(version=version, actor=actor, name=name, reason="probe")
        except TransitionDenied:
            continue
        names.append(name)
    return tuple(names)


__all__ = [
    "AUTO_APPROVAL_COMMENT",
    "approve",
    "auto_approve",
    "archive",
    "available_actions",
    "can_decide",
    "reject",
    "request_revision",
    "resume_editing",
    "start_review",
    "submit",
    "withdraw",
]
