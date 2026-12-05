"""Plan sətrinin «Seminar / Praktiki məşğələ» seçimi → jurnal (açılış) bayrağı (sahib 2026-12-05).

Sahib: «bəzi fənlərdə seminar yox praktiki məşğələ gedir, onu da yaz».

Dizayn — YALNIZ AD (``registrar.practical_label`` ilə eyni qərar, 2026-10-28):

* saxlanan dərs / slot / bölgü növü ``seminar`` QALIR — bal, pay, yük, rəsmi saat, passiv avto-doldurma,
  ``row_warnings`` və DB CHECK-ləri dəyişmir;
* sətirdəki ``TeachingTaskRow.seminar_is_practical`` həmin sətrin açılışlarına (fənn + semestr + qrup; intensiv —
  öz açılışı) ``CourseOffering.seminar_is_practical`` kimi ötürülür. Jurnal / cədvəl / «Keçilmiş dərslər» /
  sillabus «Seminar» əvəzinə «Praktiki məşğələ» göstərir. Kafedra qapısı (dizayn / dil) yük sətrinin açıq seçimi
  üçün açılır: ``registrar.design_practical_scope.workload_declares_practical``.

Yazı qaydası (mövcud jurnal bayraqlarını səssizcə silməmək üçün):

* sətir «Praktiki»yə keçəndə — açılışlar bayraqlanır;
* sətir «Praktiki»dən «Seminar»a qayıdanda — bayraq yalnız həmin açılışı başqa «praktiki» sətir tutmursa düşür;
* dəyişməyən sətir (və ya yeni «Seminar» sətri) heç nəyə toxunmur — dizayn kafedrasının jurnaldan qoyduğu
  bayraq qalır;
* açılış sinxronu (:mod:`.offering_sync`) yeni / mövcud açılışı yalnız AÇIR (:func:`flag_offerings`).
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

from ..constants import RowKind

REASON = "workload: plan sətri «Praktiki məşğələ» — seminarın adı (sahib 2026-12-05)"


def _offering_model():
    return django_apps.get_model("registrar", "CourseOffering")


def row_offerings(row):
    """Sətrin açılışları (queryset) — passiv avto-doldurma ilə eyni açar (fənn + semestr + qruplar)."""
    CourseOffering = _offering_model()
    if row.row_kind == RowKind.INTENSIVE:
        if not row.intensive_offering_id:
            return CourseOffering.objects.none()
        return CourseOffering.objects.filter(organization_id=row.organization_id, pk=row.intensive_offering_id)
    if row.row_kind != RowKind.TEACHING or not (row.subject_id and row.period_id):
        return CourseOffering.objects.none()
    return CourseOffering.objects.filter(
        organization_id=row.organization_id,
        subject_id=row.subject_id,
        period_id=row.period_id,
        group__in=row.groups.all(),
    )


def _practical_rows(organization_id):
    from ..models import TeachingTaskRow

    return TeachingTaskRow.objects.filter(organization_id=organization_id, seminar_is_practical=True).exclude(
        task__status="cancelled"
    )


def _still_practical(offering, *, exclude_row_id) -> bool:
    rows = _practical_rows(offering.organization_id).exclude(pk=exclude_row_id)
    if rows.filter(intensive_offering_id=offering.pk).exists():
        return True
    if not offering.group_id:
        return False
    return rows.filter(subject_id=offering.subject_id, period_id=offering.period_id, groups=offering.group_id).exists()


def _write(offerings, wanted: bool, *, user=None, request=None, row=None) -> int:
    changed = [offering for offering in offerings if bool(offering.seminar_is_practical) != wanted]
    if not changed:
        return 0
    _offering_model().objects.filter(pk__in=[offering.pk for offering in changed]).update(
        seminar_is_practical=wanted, updated_at=timezone.now()
    )
    for offering in changed:
        log_action(
            action=AuditAction.UPDATE,
            user=user,
            organization=offering.organization,
            obj=offering,
            reason=REASON,
            old_values={"seminar_is_practical": not wanted},
            new_values={"seminar_is_practical": wanted, "row_id": str(row.pk) if row is not None else ""},
            request=request,
        )
    return len(changed)


def apply_row_practical(row, *, previous, user=None, request=None) -> int:
    """Sətrin seçimi DƏYİŞİBSƏ açılışlara yazır → dəyişən açılış sayı. ``previous`` — yeni sətirdə ``None``."""
    wanted = bool(row.seminar_is_practical)
    if bool(previous) == wanted:
        return 0
    offerings = list(row_offerings(row).select_related("organization"))
    if not wanted:
        offerings = [offering for offering in offerings if not _still_practical(offering, exclude_row_id=row.pk)]
    return _write(offerings, wanted, user=user, request=request, row=row)


def after_row_save(row, payload: dict, *, previous_practical, user=None, request=None) -> None:
    """Modalın ``row_save``-indən sonra: rəsmi saat göndərilibsə passiv avto-doldurma (commit-dən sonra), seçim
    göndərilibsə «Praktiki məşğələ» adı açılışlara (:func:`apply_row_practical`)."""
    from .official_hours import OFFICIAL_FIELDS
    from .passive_targets import schedule_for_row

    if "seminar_is_practical" in payload:
        apply_row_practical(row, previous=previous_practical, user=user, request=request)
    if any(field in payload for field, _plan in OFFICIAL_FIELDS.values()):
        schedule_for_row(row)


def flag_offerings(offering_ids, *, user=None, request=None) -> int:
    """Açılış sinxronu: «praktiki» sətri olan, hələ bayraqsız açılışları AÇIR (heç vaxt söndürmür)."""
    ids = [offering_id for offering_id in (offering_ids or ()) if offering_id]
    if not ids:
        return 0
    offerings = list(
        _offering_model()
        .objects.filter(pk__in=ids, seminar_is_practical=False)
        .select_related("organization")
        .only("pk", "organization", "subject_id", "period_id", "group_id", "seminar_is_practical")
    )
    if not offerings:
        return 0
    rows = (
        _practical_rows(offerings[0].organization_id)
        .filter(subject_id__in={offering.subject_id for offering in offerings})
        .order_by()
    )
    keys = set()
    intensive = set()
    for subject_id, period_id, group_id, intensive_id in rows.values_list(
        "subject_id", "period_id", "groups", "intensive_offering_id"
    ):
        keys.add((subject_id, period_id, group_id))
        if intensive_id:
            intensive.add(intensive_id)
    wanted = [
        offering
        for offering in offerings
        if offering.pk in intensive or (offering.subject_id, offering.period_id, offering.group_id) in keys
    ]
    return _write(wanted, True, user=user, request=request)


__all__ = ["REASON", "after_row_save", "apply_row_practical", "flag_offerings", "row_offerings"]
