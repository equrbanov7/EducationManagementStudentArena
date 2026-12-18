"""RİM detal kartından tələbənin akademik qeydi: «Bərpa et» və «Qəbul ili» (sahib 2026-12-19).

Sahib: «məzun olub, bunu geri qaytarmaq istəyirəm, qəbul ilini dəyişmək istəyirəm — nə RİM mərkəzində edə bilirəm,
nə də tələbələr olan yerdən … RİM mərkəzi yerində etmək olsun». Kartda artıq «Məzun et» var (``graduation.py``);
bu modul onun TƏRSİNİ və köçürmədən qalmış ``1950`` yer-tutucu qəbul ilinin düzəlişini əlavə edir.

MEXANİZM TƏKRAR YARADILMIR:

* «Bərpa et» — reyestrin hərəkət əmridir (``people.movements.create_movement(kind="reinstatement")``): status
  «Oxuyur», seçilən qrupa yerləşdirmə, ledger + audit + bildiriş, girişin açılması və «Məzun / arxiv» → «Tələbə»
  rolu. Əmr № / tarix reyestrdəki kimidir (superadmin üçün avtomatik «SA-…»).
* «Redaktə et» — köçürmədə səhv düşmüş qeyd sahələri (qəbul ili, təhsil haqqı, forma, qəbul statusu/kanalı/turu,
  tədris dili). Arxivdən bərpa axınının (``archive_restore._fix_admission_year``) yazı üslubu: yalnız sahə,
  köhnə/yeni dəyər audit-ə, qəbul ili aralığı eyni (2000–2100). SƏBƏB MƏCBURİDİR (sahib 2026-12-19).

Qapı: hədəf RİM idarə sahəsindədir (``assert_can_manage``), qeyd hədəfin özünə aiddir və aktorun
``people.manage_academic`` əhatəsindədir; bərpa üçün əlavə ``student.movement``.
"""

from __future__ import annotations

from django.db import transaction
from django.utils.translation import pgettext

from apps.audit.public import log_action
from core.constants import AuditAction

from .graduation import _records, people_actor
from .policy import RimAccessError, RimActor, assert_can_manage

_CTX = "accounts.rim.student_record"
#: Bərpa əmrinin qəbul etdiyi statuslar (registrar ``RULES[REINSTATEMENT].from_statuses`` ilə eyni).
REINSTATABLE = ("graduated", "expelled", "academic_leave")
#: ``registrar.MovementKind.REINSTATEMENT`` dəyəri (accounts → registrar statik importu qəsdən yoxdur).
_REINSTATE_KIND = "reinstatement"
#: Hədəf qrup siyahısının yuxarı həddi (seçim axtarışlıdır; bütün universitet ~1 000 qrupdur).
_GROUP_LIMIT = 3000


def group_options(actor: RimActor) -> list:
    """Bərpa dialoqunun «Bərpa olunacağı qrup» siyahısı — aktorun İDARƏ əhatəsindəki aktiv qruplar."""
    from ..people.academic import scoped_groups_qs

    rows = scoped_groups_qs(people_actor(actor)).filter(is_active=True).order_by("name").values("id", "name")
    return [{"id": str(row["id"]), "name": row["name"]} for row in rows[:_GROUP_LIMIT]]


def _pick(records, record_id):
    wanted = str(record_id or "").strip()
    record = next((item for item in records if str(item.pk) == wanted), None) if wanted else None
    if record is None and not wanted and len(records) == 1:
        record = records[0]
    if record is None:
        raise RimAccessError("record_not_found", pgettext(_CTX, "Akademik qeyd tapılmadı."), status=404)
    return record


def reinstate(
    actor: RimActor, user, *, record_id="", target_group_id="", order_number="", order_date="", reason="", request=None
):
    """Məzun / xaric / dondurulmuş qeydi «Oxuyur»a qaytarır — reyestrin hərəkət servisi ilə."""
    from ..people import movements as movement_service

    assert_can_manage(actor, user)
    records = [record for record in _records(actor, user) if record.status in REINSTATABLE]
    if not records:
        raise RimAccessError(
            "no_reinstatable_record",
            pgettext(_CTX, "Tələbənin bərpa olunacaq (məzun, xaric və ya dondurulmuş) akademik qeydi yoxdur."),
            status=409,
        )
    record = _pick(records, record_id)
    if not str(target_group_id or "").strip():
        raise RimAccessError("target_group_required", pgettext(_CTX, "Bərpa olunacağı qrupu seçin."), status=400)
    # Reyestr görünüşü kimi BİR tranzaksiya: əmr + giriş + rol + jurnallar birlikdə (rol bərpası select_for_update edir).
    with transaction.atomic():
        return _reinstate_movement(
            movement_service, actor, record, target_group_id, order_number, order_date, reason, request
        )


def _reinstate_movement(movement_service, actor, record, target_group_id, order_number, order_date, reason, request):
    return movement_service.create_movement(
        people_actor(actor),
        record_id=str(record.pk),
        kind=_REINSTATE_KIND,
        order_number=order_number,
        order_date=order_date,
        reason=reason,
        request=request,
        target_group_id=str(target_group_id).strip(),
    )


#: Səhv köçürülmüş ola biləcək, RİM-in DÜZƏLİŞ kimi dəyişə bildiyi sahələr (sahib 2026-12-19: «burdakı digər
#: infoları da dəyişmək olsun, təhsil haqqı ödənişli və s. — ola bilər ki, şəv gedib; edit düyməsi olsun, dəyişmək
#: səbəb yazandan mümkün olsun»). Qrup / ixtisas / status BURADA DEYİL — onlar əmrdir (reyestrin hərəkət əmri,
#: kartdakı «Bərpa et» / «Məzun et»). ``education_form`` burada köçürmə düzəlişidir; rəsmi forma dəyişikliyi
#: reyestrdə «Təhsil formasının dəyişdirilməsi» əmridir.
CHOICE_FIELDS = (
    "education_form",
    "funding_type",
    "admission_status",
    "admission_channel",
    "admission_tour",
    "instruction_language",
)
EDITABLE_FIELDS = ("admission_year",) + CHOICE_FIELDS
REASON_MAX = 500


def _field(name):
    from django.apps import apps as django_apps

    return django_apps.get_model("registrar", "StudentAcademicRecord")._meta.get_field(name)


def field_options() -> dict:
    """Seçim sahələrinin variantları (dəyər + tərcümə olunmuş ad) — kartın redaktə formu üçün."""
    return {
        name: [{"value": str(value), "label": str(label)} for value, label in _field(name).choices]
        for name in CHOICE_FIELDS
    }


def field_labels() -> dict:
    return {
        "admission_year": pgettext(_CTX, "Qəbul ili"),
        "education_form": pgettext(_CTX, "Təhsil forması"),
        "funding_type": pgettext(_CTX, "Təhsil haqqı"),
        "admission_status": pgettext(_CTX, "Qəbul statusu"),
        "admission_channel": pgettext(_CTX, "Qəbul kanalı"),
        "admission_tour": pgettext(_CTX, "Qəbul turu"),
        "instruction_language": pgettext(_CTX, "Tədris dili"),
    }


def record_values(record) -> dict:
    """Redaktə olunan sahələrin cari dəyəri + göstəriş adı (``get_FOO_display``)."""
    values = {"admission_year": record.admission_year}
    labels = {}
    for name in CHOICE_FIELDS:
        values[name] = getattr(record, name, "") or ""
        labels[name] = str(getattr(record, f"get_{name}_display")() or "") if values[name] else ""
    return {"values": values, "labels": labels}


def _clean(name, raw):
    from ..archive_restore import ArchiveRestoreError, normalize_admission_year

    if name == "admission_year":
        try:
            year = normalize_admission_year(raw)
        except ArchiveRestoreError:
            year = None
        if year is None:
            raise RimAccessError(
                "admission_year_invalid", pgettext(_CTX, "Qəbul ili 2000–2100 aralığında olmalıdır."), status=400
            )
        return year
    value = str(raw or "").strip()
    field = _field(name)
    allowed = {str(item) for item, _label in field.choices}
    if value == "" and field.blank:
        return ""
    if value not in allowed:
        raise RimAccessError(
            "field_value_invalid",
            pgettext(_CTX, "«%(field)s» üçün yanlış dəyər.") % {"field": field_labels()[name]},
            status=400,
        )
    return value


def update_record(actor: RimActor, user, *, record_id="", data=None, reason="", request=None) -> dict:
    """Akademik qeydin köçürmə / qəbul sahələrini düzəldir — SƏBƏB MƏCBURİDİR, köhnə/yeni dəyər audit-ə."""
    data = data or {}
    assert_can_manage(actor, user)
    if not people_actor(actor).can_manage_academic:
        raise RimAccessError(
            "permission_denied", pgettext(_CTX, "Akademik qeydi dəyişmək üçün icazəniz yoxdur."), status=403
        )
    note = str(reason or "").strip()[:REASON_MAX]
    if not note:
        raise RimAccessError("reason_required", pgettext(_CTX, "Dəyişikliyin səbəbini yazın."), status=400)
    wanted = {name: _clean(name, data[name]) for name in EDITABLE_FIELDS if name in data}
    with transaction.atomic():
        record = _pick(list(_records(actor, user)), record_id)
        old = {name: getattr(record, name) for name in wanted}
        changes = {name: value for name, value in wanted.items() if old[name] != value}
        if not changes:
            return {"record_id": str(record.pk), "changed": []}
        type(record).objects.filter(pk=record.pk).update(**changes)
        labels = field_labels()
        summary = ", ".join(f"{labels[name]}: {old[name] or '—'} → {value or '—'}" for name, value in changes.items())
        log_action(
            action=AuditAction.UPDATE,
            user=actor.user,
            organization=record.organization,
            obj=record,
            old_values={name: old[name] for name in changes},
            new_values=dict(changes),
            reason=f"RİM düzəlişi: {summary}. Səbəb: {note}",
            changes={"operation": "rim_student_record_edit", "fields": sorted(changes), "reason_text": note},
            request=request,
        )
    return {"record_id": str(record.pk), "changed": sorted(changes)}


__all__ = [
    "CHOICE_FIELDS",
    "EDITABLE_FIELDS",
    "REINSTATABLE",
    "field_labels",
    "field_options",
    "group_options",
    "record_values",
    "reinstate",
    "update_record",
]
