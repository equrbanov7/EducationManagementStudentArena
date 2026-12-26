"""Qrup köçürmə (group transfer, U6.1) — audited, history-preserving.

Moving a student to a new group updates their :class:`StudentAcademicRecord`
group and creates current-period enrollments for the new group's offerings.
Old group-specific enrollments are marked ``dropped`` and linked to their
successors; their journal, final-grade and correction provenance remains
queryable as history and is excluded from normal grade-write services.
All-specialty offerings (``group=None``) are left untouched.  Audit is
fail-closed inside the same database transaction.

Ana qrup ↔ alt qrup (sahib 2026-11-07/08, :mod:`apps.registrar.transfer_family`): «ana qrupu alt qruplara böl»
``keep_parent_journal=True`` ilə çağırır — rəsmi köçürmə (DB qapısı + tarixçə) adi qaydada gedir, sonra ana
jurnalın sətri geri aktivləşir, alt qrupun boş açılışı passivləşir; ailə daxilindəki hər köçürmədən sonra ana
jurnaldakı seminar alt qrupu yenilənir.
"""

from __future__ import annotations

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from apps.registrar import integrity, services
from apps.registrar import transfer_family as family
from apps.registrar.models import CourseOffering, Enrollment, StudentAcademicRecord
from apps.registrar.reference_identity import (
    begin_authorized_group_transfer,
    finalize_authorized_group_transfer,
)
from apps.registrar.signals import student_group_changed
from apps.registrar.transfer_future import join_new_group_journals, move_future_rows
from core import audit as audit_service
from core.constants import AuditAction, OrgUnitType


def _recount_absences(sources) -> None:
    """Köhnə jurnaldakı q/b yeni sətrin sayğacına dərhal düşür (2026-12-26): əvvəl növbəti yazıya qədər 0 qalırdı.

    Hər köçən sətirin əvəzləmə zənciri boyu varisləri (bölmədə ana jurnalın sətri də) hesablanır; köhnə sətirlərin
    öz sayğacına toxunulmur (köhnə sistemdən gələn sayğacın arxasında xana olmaya bilər)."""
    from apps.registrar.gradebook_marks import recompute_absence_hours_many

    old = {row.pk for row in sources}
    found, ids = {}, old
    while ids:
        rows = list(Enrollment.objects.filter(pk__in=ids))
        found.update((row.pk, row) for row in rows)
        ids = {row.superseded_by_id for row in rows if row.superseded_by_id} - set(found)
    recompute_absence_hours_many([row for pk, row in found.items() if pk not in old])


def _validate_scope(record, new_group, period):
    """Reject cross-tenant references before any academic row is changed."""
    organization_id = record.organization_id
    if getattr(new_group, "organization_id", None) != organization_id:
        raise ValidationError(pgettext("registrar.transfer", "Yeni qrup tələbənin təşkilatına aid deyil."))
    if (getattr(new_group, "settings", None) or {}).get("language_level_cohort") is True:
        raise ValidationError(pgettext("registrar.transfer", "Səviyyə qrupu akademik əsas qrup kimi seçilə bilməz."))
    if getattr(new_group, "unit_type", None) != OrgUnitType.GROUP:
        raise ValidationError(pgettext("registrar.transfer", "Yeni struktur vahidi akademik qrup olmalıdır."))
    if period is not None and getattr(period, "organization_id", None) != organization_id:
        raise ValidationError(pgettext("registrar.transfer", "Akademik dövr tələbənin təşkilatına aid deyil."))
    if period is None:
        if record.organization.academic_periods.filter(is_current=True, is_active=True).exists():
            raise ValidationError(
                pgettext("registrar.transfer", "Aktiv cari akademik dövr qrup köçürməsində göstərilməlidir.")
            )
    elif not getattr(period, "is_current", False) or not getattr(period, "is_active", False):
        raise ValidationError(
            pgettext("registrar.transfer", "Qrup köçürməsi yalnız aktiv cari akademik dövr üçün aparıla bilər.")
        )


def _audit(
    record, old_group, new_group, moved, created, by_user, reason, old_ids, new_ids, reactivated_ids=(), temporary=()
):
    changes = {
        "moved_enrollment_ids": [str(value) for value in old_ids],
        "successor_enrollment_ids": [str(value) for value in new_ids],
        "created_count": created,
    }
    if reactivated_ids:
        # QA 2026-10-17 F-06: son köçürmənin geri qaytarılması — tarixçə sətri
        # bərpa olundu (silinmədi); izi audit qeydində qalır.
        changes["reactivated_enrollment_ids"] = [str(value) for value in reactivated_ids]
    if temporary:
        # Passiv alt qrup açılışının boş varisi DB sübutu üçün müvəqqəti aktiv oldu, yekundan sonra yenidən tarixçə.
        changes["temporarily_reactivated_ids"] = [str(value) for value in temporary]
    return audit_service.log_action(
        user=by_user if getattr(by_user, "pk", None) else None,
        organization=record.organization,
        obj=record,
        action=AuditAction.UPDATE,
        resource_type="registrar.group_transfer",
        resource_id=str(record.pk),
        resource_repr=f"{record.student_id} · {record.program.display_label}",
        old_values={"group_id": str(getattr(old_group, "pk", "") or "")},
        new_values={"group_id": str(new_group.pk)},
        changes=changes,
        reason=reason
        or f"Qrup köçürmə: {getattr(old_group, 'name', '—')} → {new_group.name} "
        f"({moved} qeydiyyat tarixçəyə keçirildi)",
    )


def _is_subgroup_of(group, parent) -> bool:
    """Qrup ``parent``-in bölgüsündən yaranmış alt qrupdurmu (``settings.parent_group``)."""
    if group is None or parent is None:
        return False
    settings_blob = group.settings if isinstance(getattr(group, "settings", None), dict) else {}
    return str(settings_blob.get("parent_group") or "") == str(parent.pk)


def _inherit_teaching_config(target, source) -> None:
    """Audit 2026-09-28 S2: yeni (alt) qrupun açılışı ana açılışın tədris ayarını alır.

    Bölmə / köçürmə zamanı yaranan açılış əvvəl müəllimsiz (``instructor=None``,
    ``lesson_hours=0``, ``course=None``) qalırdı — köçürülən tələbələr müəllimin
    jurnalından «sahibsiz» jurnala düşürdü. Yalnız BOŞ sahələr doldurulur: hədəf
    açılışın öz müəllimi / saatı / LMS kursu varsa, toxunulmur. Yalnız açılış bu
    köçürmədə YARANIBSA və ya hədəf ana qrupun alt qrupudursa çağırılır — adi
    köçürmədə mövcud (hələ müəllim təyin olunmamış) qrup açılışına başqa qrupun
    müəllimi yazılmır. Mənbə müəllimin artıq qiymət-daxiletmə səlahiyyəti
    yoxdursa (DB qapısı onsuz da rədd edərdi) müəllim köçürülmür, qalan sahələr
    yenə doldurulur.
    """
    if target is None or source is None or target.pk == source.pk:
        return
    fields = []
    if (
        target.instructor_id is None
        and source.instructor_id is not None
        and integrity.is_authorized_instructor(organization=target.organization, instructor=source.instructor)
    ):
        target.instructor_id = source.instructor_id
        fields.append("instructor")
    if not target.lesson_hours and source.lesson_hours:
        target.lesson_hours = source.lesson_hours
        fields.append("lesson_hours")
    if target.course_id is None and source.course_id is not None:
        target.course_id = source.course_id
        fields.append("course")
    if fields:
        target.save(update_fields=[*fields, "updated_at"])


def _is_undo_of_last_move(successor, current) -> bool:
    """QA 2026-10-17 F-06: hədəf sətir məhz BU cari sətirlə əvəzlənmiş tarixçədirmi.

    Yanlış köçürmə (A → B) dərhal geri qaytarılanda (B → A) A-dakı köhnə sətir
    ``dropped`` + ``superseded_by = B-sətri`` olur. Bu, son köçürmənin birbaşa
    tərsidir — tarixçə sətri yenidən aktivləşdirilə bilər. Başqa səbəbdən
    tarixçəyə düşmüş (və ya daha uzaq zəncirdəki) sətir üçün qayda dəyişmir:
    inzibati yoxlama tələb olunur.
    """
    return (
        successor.status == Enrollment.Status.DROPPED
        and successor.superseded_by_id is not None
        and successor.superseded_by_id == current.pk
    )


def _reactivate_predecessor(enrollment) -> None:
    """Son köçürmənin tərsi: əvvəlki sətir bərpa olunur (silinmir, yeni sətir yaranmır).

    ``superseded_by`` əvvəl boşaldılır ki, cari sətir ona bağlananda DB tetikləyicisi
    (``registrar_enrollment_supersession_guard``) dövr görməsin.
    """
    enrollment.status = Enrollment.Status.ENROLLED
    enrollment.superseded_by = None
    enrollment.full_clean(validate_unique=False, validate_constraints=False)
    enrollment.save(update_fields=["status", "superseded_by", "updated_at"])


@transaction.atomic
def transfer_student_group(
    *,
    record,
    new_group,
    period,
    by_user=None,
    reason="",
    keep_parent_journal=False,
    sync_journals=False,
    history=False,
):
    """Move a student without deleting or reactivating enrollment history.

    Yeganə istisna (QA 2026-10-17 F-06): son köçürmənin dərhal tərsi (A → B → A)
    — A-dakı sətir məhz B-sətri ilə əvəzlənibsə, o, yenidən aktivləşdirilir
    (bax :func:`_is_undo_of_last_move`); B-sətri adi qaydada tarixçəyə keçir.
    Ana qrup ↔ alt qrup ailəsində zəncirin tərsi də belədir (A → A1 → A2 → A).

    Alt qrup ailəsi (bax :mod:`apps.registrar.transfer_family`): alt qrupun bu fənn üzrə açılışı
    passivdirsə tələbə ana qrupun jurnalına qaytarılır; ailədən kənar qrupa köçəndə ana jurnaldakı
    sətirlər də köçür. ``keep_parent_journal`` (yalnız «ana qrupu alt qruplara böl»): alt qrupun
    canlı jurnalı yoxdursa ana jurnalın sətirləri ``enrolled`` qalır; canlı köhnə jurnal varsa
    bölmə ``ValidationError`` ilə dayanır.

    Returns ``{"moved": <historical old enrollments>, "created": <new enrollments>,
    "kept": <rows returned to the parent journal>, "record": record}``.
    A no-op (moved=0) when the group is unchanged or None.

    ``history`` (sahib 2026-12-19, qrup reyestrinin əmrsiz «Qrupu dəyiş» / «Tələbə əlavə et» yolları): tələbənin
    «Tarixçə»sinə əmr nömrəsiz ``group_transfer`` sətri yazılır (:func:`apps.registrar.movements.record_group_change`;
    qrupsuz tələbənin yerləşdirilməsi istisna). Rəsmi hərəkət əmri öz sətrini ``create_movement``-də yazır — açmır.
    """
    if new_group is None:
        return {"moved": 0, "created": 0, "record": record}
    _validate_scope(record, new_group, period)

    # Serialise concurrent/retried transfers and use the database's current
    # group rather than a potentially stale caller instance.
    record = (
        StudentAcademicRecord.objects.select_for_update(of=("self",))
        .select_related("organization", "student", "program", "group")
        .get(pk=record.pk, organization_id=record.organization_id)
    )
    old_group = record.group
    if new_group is None or (old_group is not None and new_group.id == old_group.id):
        return {"moved": 0, "created": 0, "record": record}
    integrity.validate_same_organization_actor(
        organization=record.organization,
        user=by_user,
        field_name="by_user",
        require_active=True,
    )
    if by_user is None:
        raise ValidationError({"by_user": "Qrup köçürməsi üçün icraçı tələb olunur."})

    old_enrollments = []
    carried = []
    if old_group is not None and period is not None:
        old_enrollments = list(
            Enrollment.objects.select_for_update(of=("self",))
            .filter(
                organization=record.organization,
                student=record.student,
                offering__period=period,
                offering__group=old_group,
                status=Enrollment.Status.ENROLLED,
            )
            .select_related("offering__subject", "offering__instructor")
        )
        # Sahib 2026-11-08: bölünmüş alt qrupun tələbəsinin aktiv sətirləri ANA qrupun jurnalındadır — ailədən kənar
        # qrupa köçəndə onlar da köçür (DB sübutu yalnız köhnə qrupun açılışlarını yoxlayır; ayrıca audit açarları).
        carried = family.carry_rows(record=record, old_group=old_group, new_group=new_group, period=period)

    evidence_id = begin_authorized_group_transfer(
        record=record,
        new_group=new_group,
        period=period,
        actor_id=by_user.pk,
    )

    created = 0
    successors = []
    reactivated = []
    temporary = []
    inherit_from_parent = _is_subgroup_of(new_group, old_group)
    keep_parent = bool(keep_parent_journal) and inherit_from_parent
    in_family = bool(family.family_parent_id(old_group, new_group))
    carried_ids = {row.pk for row in carried}
    redirects = []  # (varis, ana qrupun açılışı, açılış bu köçürmədə yarandı) — yekundan sonra ana jurnala
    for enrollment in [*old_enrollments, *carried]:
        target = (
            CourseOffering.objects.filter(
                organization=record.organization,
                subject_id=enrollment.offering.subject_id,
                period=period,
                group=new_group,
            )
            .select_related("subject")
            .first()
        )
        offering_is_new = target is None
        parent = family.redirect_target(
            record=record,
            new_group=new_group,
            subject_id=enrollment.offering.subject_id,
            period=period,
            target=target,
            keep_parent=keep_parent,
        )
        successor, was_created = services.enroll_student_in_subject(
            record=record,
            subject=enrollment.offering.subject,
            period=period,
            kind=enrollment.kind,
            allow_inactive=True,  # aktiv sətir 1:1 daşınır — yeni fantom yaranmır (jurnal təmizliyi qapısı)
        )
        undo = _is_undo_of_last_move(successor, enrollment) or (
            (in_family or parent is not None or enrollment.pk in carried_ids)
            and family.is_chain_undo(successor, enrollment)
        )
        if undo:
            _reactivate_predecessor(successor)
            (temporary if parent is not None else reactivated).append(successor.pk)
        elif successor.status != Enrollment.Status.ENROLLED:
            if parent is None:
                raise ValidationError(
                    "Yeni qrupun açılışında bu tələbəyə aid tarixi qeydiyyat var; "
                    "tarixçəni yenidən aktivləşdirmədən əvvəl inzibati yoxlama tələb olunur."
                )
            # Passiv alt qrup açılışının boş varisi: DB sübutu üçün müvəqqəti aktiv, yekundan sonra ana jurnala.
            _reactivate_predecessor(successor)
            temporary.append(successor.pk)
        if parent is not None:
            redirects.append((successor, parent, offering_is_new))
        elif offering_is_new or inherit_from_parent:
            _inherit_teaching_config(successor.offering, enrollment.offering)
        enrollment.status = Enrollment.Status.DROPPED
        enrollment.superseded_by = successor
        enrollment.full_clean(validate_unique=False, validate_constraints=False)
        enrollment.save(update_fields=["status", "superseded_by", "updated_at"])
        if enrollment.pk not in carried_ids:
            successors.append(successor)
        created += int(was_created)

    moved = len(old_enrollments)
    audit = _audit(
        record,
        old_group,
        new_group,
        moved + len(carried),  # yalnız səbəb mətni üçün; DB sübutu id siyahılarını yoxlayır
        created,
        by_user,
        reason,
        [enrollment.pk for enrollment in old_enrollments],
        [enrollment.pk for enrollment in successors],
        reactivated,
        temporary,
    )
    finalize_authorized_group_transfer(
        evidence_id=evidence_id,
        audit_id=audit.pk,
    )
    # Sahib 2026-11-08: «ana qrup alt qrupların cəmidir» — köçürmə yekunlaşdıqdan sonra ana jurnal tək jurnal qalır.
    family.after_transfer(
        record=record,
        old_group=old_group,
        new_group=new_group,
        period=period,
        by_user=by_user,
        redirects=redirects,
        carried=carried,
    )
    _recount_absences([*old_enrollments, *carried])
    # QA 2026-12-19 (``sync_journals`` — istifadəçi yolları: qrup reyestri, hərəkət əmri, çekmecə): köhnə qrupun
    # SONRAKI semestr jurnallarındakı boş sətirlər də köçür və tələbə yeni qrupun mövcud jurnallarına qoşulur (bax
    # ``transfer_future``). Dəqiq vəziyyət yoxlayan birdəfəlik təmir əmrləri bunu açmır (yeni sətir gözləmirlər).
    future = {}
    if sync_journals:
        future = move_future_rows(
            record=record, old_group=old_group, new_group=new_group, period=period, by_user=by_user
        )
        future["joined"] = join_new_group_journals(record=record, period=period, by_user=by_user)
    if history:
        from apps.registrar.movements import record_group_change

        record_group_change(record=record, from_group=old_group, to_group=new_group, actor=by_user, reason=reason)
    # 2026-09-14 (W5 `w5left`, tapşırıq 3): qrup yazısı DB funksiyası ilə gedir
    # (`post_save` yoxdur) → törəmə artefaktlar (imtahan PIN-ləri, `exams`)
    # bu siqnalla xəbər tutur; abunəçi `on_commit`-də işləyir.
    student_group_changed.send(
        sender=StudentAcademicRecord,
        record=record,
        old_group=old_group,
        new_group=new_group,
        organization=record.organization,
    )
    return {"moved": moved + len(carried), "created": created, "kept": len(redirects), "record": record, **future}
