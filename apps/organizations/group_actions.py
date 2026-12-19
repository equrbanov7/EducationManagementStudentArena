"""Ekran 06 «Qruplar» ƏMƏLLƏRİ — tək JSON POST endpoint-i.

Əməllər: qrup yarat/redaktə et · ARXİVLƏ (səbəb ≥20) · arxivdən qaytar ·
**toplu «kursa keçir»** (promote).

──────────────────────────────────────────────────────────────────────────────
SİLMƏ YOXDUR (handoff §8 qayda 5)
──────────────────────────────────────────────────────────────────────────────
Qrup ``OrgUnit``-dur: arxivləmə ``is_active=False``-dur. Tələbənin qeydiyyatı,
jurnal və qiymət tarixçəsi TOXUNULMUR. Tələbəsi olan qrup arxivlənmir — əvvəlcə
tələbələr köçürülməlidir (Mərhələ 3 «Tələbə hərəkəti» ekranı).

──────────────────────────────────────────────────────────────────────────────
«KURSA KEÇİR» — TOPLU, AMMA AUDİTLİ
──────────────────────────────────────────────────────────────────────────────
Kurs nömrəsi ``OrgUnit.settings["course_year"]``-dədir; promote onu +1 edir.
Hər qrup üçün AYRICA audit yazısı düşür (köhnə → yeni kurs), yəni toplu əməl
sonradan sətir-sətir izlənə bilir. Məzun kursu (>` MAX_COURSE_YEAR`) keçmir —
məzunluq ayrı əməldir (tələbə hərəkəti), qrup nömrəsi ilə həll olunmur.

QAPI ÜÇ QAT: tenant + ``unit.group_manage`` açarı + görünən (scope daxilində)
hədəf — əhatədən kənar id 404 alır (IDOR).
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils.translation import pgettext
from django.views.decorators.http import require_POST

from core.audit import log_action
from core.constants import AuditAction, OrgUnitType
from core.http_ids import parse_uuid

from .group_archive_guard import has_active_students
from .group_education_form import group_rule_form
from .groups_registry import (
    can_manage_groups,
    can_view_groups,
    education_form_choices,
    group_manage_scope,
    group_meta,
    group_scope,
    student_record_scope_q,
)
from .groups_registry import visible_group as _visible_group
from .models import Organization, OrgUnit
from .scoping import scope_org_units
from .self_conflict import REASON_CODE, deny_self_conflict
from .subgroup_targets import bind_parent, eligible_records_q
from .university_wide_scope import candidate_scope
from .views.shared._helpers import _unique_unit_slug

_CTX = "accounts.groups"

#: Səbəb tələb edən əməllərin minimum uzunluğu (handoff §8 qayda 6).
REASON_MIN_LENGTH = 20

#: Kurs nömrəsinin yuxarı həddi — bundan sonrası MƏZUNLUQDUR (ayrı əməl).
MAX_COURSE_YEAR = 6

#: Toplu əməlin bir sorğuda emal etdiyi maksimum qrup (UI-da seçim onsuz da
#: səhifə ilə məhduddur; server tərəfdə də bağlanır).
MAX_BULK = 200


def _error(message, *, status=400, code="invalid", field=""):
    payload = {"ok": False, "error": code, "message": message}
    if field:
        payload["field"] = field
    return JsonResponse(payload, status=status)


def _reason_or_none(request):
    reason = (request.POST.get("reason") or "").strip()
    if len(reason) < REASON_MIN_LENGTH:
        return None, _error(
            pgettext(_CTX, "Səbəb ən azı 20 simvol olmalıdır — qısa qeyd audit üçün yetərli deyil."),
            code="reason_too_short",
            field="reason",
        )
    return reason, None


def _int_or(value, default, *, low, high):
    try:
        number = int(str(value).strip())
    except (TypeError, ValueError):
        return default
    return max(low, min(high, number))


def _apply_meta(unit, request, *, previous_kind=""):
    """`settings` JSON-u yerində yeniləyir — MÖVCUD açarlar silinmir."""
    settings_blob = dict(unit.settings) if isinstance(unit.settings, dict) else {}
    settings_blob["language_sector"] = (request.POST.get("language_sector") or "").strip()[:16]
    settings_blob["course_year"] = _int_or(request.POST.get("course_year"), 1, low=1, high=MAX_COURSE_YEAR)
    settings_blob["admission_year"] = _int_or(request.POST.get("admission_year"), 0, low=0, high=2100)
    settings_blob["capacity"] = _int_or(request.POST.get("capacity"), 0, low=0, high=500)
    # Təhsil forması (əyani/qiyabi/distant) — yalnız registrar-ın tanıdığı dəyər.
    education_form = (request.POST.get("education_form") or "").strip()
    allowed_forms = {option["value"] for option in education_form_choices()}
    settings_blob["education_form"] = education_form if education_form in allowed_forms else ""
    # Sahib 2026-10-25: birmənalı bakalavr kodunda forma ADDAN gəlir (3 rəqəm əyani, 4 rəqəm qiyabi) — qayda
    # formadakı seçimdən üstündür (yeni qrup da, adı dəyişən qrup da). Magistr/kollec/qeyri-standart ad → seçim qalır.
    rule_form, _reason = group_rule_form(unit)
    if rule_form in allowed_forms:
        settings_blob["education_form"] = rule_form
    # 2026-10-19: forma `curriculum_id` GÖNDƏRMİR — əvvəl hər yazı bağlantını "" edirdi.
    # İndi «tutor» kimi: yalnız sahə POST-da VARSA dəyişir (boş dəyər = bağlantını sil).
    if "curriculum_id" in request.POST:
        settings_blob["curriculum_id"] = _known_curriculum_id(unit.organization, request.POST.get("curriculum_id"))
    from .group_kind import apply_kind  # «Qrup növü» — adi / əcnəbi; dəyişmək yalnız org-wide idarəçiyə (2026-11-25)

    allowed = group_manage_scope(request, unit.organization).is_org_wide
    apply_kind(settings_blob, request.POST, allowed=allowed, previous=previous_kind)
    unit.settings = settings_blob


def _known_curriculum_id(organization, raw) -> str:
    """Tenant daxilində mövcud planın id-si, əks halda "" (yanlış UUID də "")."""
    curriculum_id = (raw or "").strip()
    if not curriculum_id:
        return ""
    Curriculum = django_apps.get_model("registrar", "Curriculum")
    try:
        exists = Curriculum.objects.filter(organization=organization, pk=curriculum_id).exists()
    except (ValueError, ValidationError):
        exists = False
    return curriculum_id if exists else ""


def _save_group(request, organization, scope):
    unit_id = (request.POST.get("id") or "").strip()
    instance = None
    if unit_id:
        instance = _visible_group(organization, scope, unit_id, include_archived=True)
        if instance is None:
            return _error(pgettext(_CTX, "Qrup tapılmadı."), status=404, code="not_found")

    name = (request.POST.get("name") or "").strip()[:255]
    if not name:
        return _error(pgettext(_CTX, "Qrupun adı boş ola bilməz."), code="name_required", field="name")
    code = (request.POST.get("code") or "").strip()[:50]

    # UNİKALLIQ (sahib, 2026-09-07): eyni adda / eyni kodda ikinci qrup olmasın —
    # arxivdəkilər də sayılır (bərpa olunanda toqquşma yaranmasın).
    siblings = OrgUnit.objects.filter(organization=organization, unit_type=OrgUnitType.GROUP)
    if instance is not None:
        siblings = siblings.exclude(pk=instance.pk)
    if siblings.filter(name__iexact=name).exists():
        return _error(
            pgettext(_CTX, "Bu adda qrup artıq mövcuddur — qrup adı unikal olmalıdır."),
            code="name_taken",
            field="name",
        )
    if code and siblings.filter(code__iexact=code).exists():
        return _error(
            pgettext(_CTX, "Bu kodla qrup artıq mövcuddur — qrup kodu unikal olmalıdır."),
            code="code_taken",
            field="code",
        )

    specialty = None
    raw_specialty = (request.POST.get("specialty") or "").strip()
    specialty_id = parse_uuid(raw_specialty)
    if raw_specialty and specialty_id is None:
        return _error(pgettext(_CTX, "İxtisas bölməsi tapılmadı."), status=404, code="not_found", field="specialty")
    if specialty_id:
        specialty = (
            scope_org_units(
                OrgUnit.objects.filter(
                    organization=organization,
                    is_active=True,
                    unit_type__in=(OrgUnitType.SPECIALTY, OrgUnitType.CHAIR, OrgUnitType.DEPARTMENT),
                ),
                scope,
            )
            .filter(pk=specialty_id)
            .first()
        )
        if specialty is None:
            return _error(pgettext(_CTX, "İxtisas bölməsi tapılmadı."), status=404, code="not_found", field="specialty")
    if instance is None and specialty is None:
        return _error(
            pgettext(_CTX, "Yeni qrup üçün ixtisas seçilməlidir."), code="specialty_required", field="specialty"
        )

    is_create = instance is None
    if is_create:
        instance = OrgUnit(
            organization=organization,
            unit_type=OrgUnitType.GROUP,
            slug=_unique_unit_slug(organization, name, "group"),
        )
    old_values = (
        {} if is_create else {"name": instance.name, "code": instance.code, "settings": dict(instance.settings or {})}
    )

    from .group_kind import kind_of

    previous_kind = "" if is_create else kind_of(instance)  # ad dəyişikliyi növü çevirməsin (adın «əcnəbi» qaydası)
    instance.name = name
    instance.code = code
    if specialty is not None:
        instance.parent = specialty
    _apply_meta(instance, request, previous_kind=previous_kind)

    tutor_id = (request.POST.get("tutor") or "").strip()
    if tutor_id:
        Membership = django_apps.get_model("organizations", "Membership")
        membership = (
            Membership.objects.filter(organization=organization, is_active=True, user_id=tutor_id)
            .select_related("user")
            .first()
        )
        if membership is None:
            return _error(
                pgettext(_CTX, "Seçilmiş şəxs bu təşkilatın aktiv üzvü deyil."), code="bad_tutor", field="tutor"
            )
        instance.head = membership.user
    elif "tutor" in request.POST:
        instance.head = None

    instance.save()
    log_action(
        action=AuditAction.CREATE if is_create else AuditAction.UPDATE,
        user=request.user,
        organization=organization,
        obj=instance,
        request=request,
        reason="groups: group created" if is_create else "groups: group updated",
        old_values=old_values or None,
        new_values={"name": instance.name, "code": instance.code, "settings": dict(instance.settings or {})},
    )
    from .foreign_office_sync import sync_for_group

    sync_for_group(organization, instance, actor=request.user)  # əcnəbi qrupu → şöbəyə əhatə (sahib 2026-11-25)
    return JsonResponse({"ok": True, "id": str(instance.id), "created": is_create})


def _archive(request, organization, scope, *, restore: bool):
    unit = _visible_group(organization, scope, request.POST.get("id"), include_archived=True)
    if unit is None:
        return _error(pgettext(_CTX, "Qrup tapılmadı."), status=404, code="not_found")

    reason, failure = _reason_or_none(request)
    if failure is not None:
        return failure

    if not restore and has_active_students(organization, unit):
        return _error(
            pgettext(_CTX, "Tələbəsi olan qrup arxivlənmir — əvvəlcə tələbələri köçürün."),
            code="has_students",
        )

    unit.is_active = restore
    unit.save(update_fields=["is_active", "updated_at"])
    log_action(
        action=AuditAction.UPDATE,
        user=request.user,
        organization=organization,
        obj=unit,
        request=request,
        reason=("groups: restored from archive — " if restore else "groups: archived — ") + reason,
        old_values={"is_active": not restore},
        new_values={"is_active": restore, "reason": reason},
    )
    return JsonResponse({"ok": True, "id": str(unit.id), "is_active": unit.is_active})


@transaction.atomic
def _promote(request, organization, scope):
    """Toplu «kursa keçir» — hər qrup üçün AYRICA audit yazısı."""
    ids = [value for value in request.POST.getlist("ids") if value][:MAX_BULK]
    if not ids:
        return _error(pgettext(_CTX, "Qrup seçilməyib."), code="ids_required")

    reason, failure = _reason_or_none(request)
    if failure is not None:
        return failure

    units = list(
        scope_org_units(
            OrgUnit.objects.filter(organization=organization, is_active=True, unit_type=OrgUnitType.GROUP), scope
        ).filter(pk__in=ids)
    )
    promoted, graduated = 0, 0
    for unit in units:
        meta = group_meta(unit)
        current = meta["course_year"] or 1
        if current >= MAX_COURSE_YEAR:
            # Məzunluq qrup nömrəsi ilə həll olunmur — sətir toxunulmaz qalır.
            graduated += 1
            continue
        settings_blob = dict(unit.settings) if isinstance(unit.settings, dict) else {}
        settings_blob["course_year"] = current + 1
        unit.settings = settings_blob
        unit.save(update_fields=["settings", "updated_at"])
        promoted += 1
        log_action(
            action=AuditAction.UPDATE,
            user=request.user,
            organization=organization,
            obj=unit,
            request=request,
            reason=f"groups: promoted to next course year — {reason}",
            old_values={"course_year": current},
            new_values={"course_year": current + 1, "reason": reason},
        )
    return JsonResponse({"ok": True, "promoted": promoted, "graduated": graduated, "requested": len(ids)})


def _record_ids(request) -> list:
    """`record_ids` — həm təkrarlanan sahə, həm vergüllü sətir kimi qəbul olunur."""
    raw = []
    for value in request.POST.getlist("record_ids"):
        raw.extend(str(value).split(","))
    from .group_add_other import clean_record_id  # «x:» — başqa qrupdakı tələbə (sahib 2026-11-18)

    cleaned = (parse_uuid(clean_record_id(value)) for value in raw if value and value.strip())
    # Pozuq id (``"abc"``) süzülür — əvvəl ``pk__in`` ``ValidationError`` → 500 verirdi (QA 2026-12-19).
    return [str(value) for value in cleaned if value is not None][:MAX_BULK]


@transaction.atomic
def _add_students(request, organization, scope):
    """Qrupsuz tələbələri qrupa əlavə et — RƏSMİ köçürmə xidməti ilə.

    Qrup dəyişikliyi DB qapısı ilə yalnız `transfer_student_group`-a buraxılır
    (bax apps/registrar/reference_identity.py); ona görə burada sadə FK yazısı
    YOXDUR — hər tələbə üçün köçürmə çağırılır (audit + jurnal tarixçəsi qorunur).
    Namizədlər qrupsuz/arxiv qruplu tələbələr və hədəf alt qrupun doğrulanmış
    ana qrupundakı tələbələrdir. Başqa aktiv qrupdakı tələbə (sahib 2026-11-18) yalnız açıq
    ``other_mode`` ilə: «əlavə olaraq» (öz qrupu qalır) və ya «məcburi köçür» — bax ``group_add_other``.
    """
    unit = _visible_group(organization, scope, request.POST.get("id"))
    if unit is None:
        return _error(pgettext(_CTX, "Qrup tapılmadı."), status=404, code="not_found")

    unit = OrgUnit.objects.select_for_update().get(pk=unit.pk, organization=organization)

    # Sahib (2026-09-08): əlavə üçün səbəb yazmaq TƏLƏB OLUNMUR — audit sətri
    # aktor + vaxt + qrup ilə onsuz da düşür; yazılıbsa auditə əlavə olunur.
    reason = (request.POST.get("reason") or "").strip()[:500] or pgettext(_CTX, "Qrup reyestrindən tələbə əlavə edildi")

    ids = _record_ids(request)
    if not ids:
        return _error(pgettext(_CTX, "Tələbə seçilməyib."), code="students_required", field="record_ids")

    eligible, parent = eligible_records_q(unit)
    if parent is not None and _visible_group(organization, scope, str(parent.pk)) is None:
        eligible, parent = Q(group__isnull=True) | Q(group__is_active=False), None
    StudentAcademicRecord = django_apps.get_model("registrar", "StudentAcademicRecord")
    requested = (
        StudentAcademicRecord.objects.select_for_update(of=("self",))
        .filter(organization=organization, is_active=True, status="enrolled", pk__in=ids)
        # Audit 2026-09-28 S3: yalnız aktorun idarə əhatəsindəki tələbələr; universitet əhatəli kafedranın
        # qrupunda bütün təşkilat (sahib 2026-11-22, ``university_wide_scope``).
        .filter(student_record_scope_q(candidate_scope(organization, scope, unit)))
        .select_related("student", "program", "organization", "group")
    )
    eligible_ids = set(requested.filter(eligible).values_list("pk", flat=True))
    records, others = [], []
    for record in requested:
        if record.pk in eligible_ids:
            records.append(record)
        elif record.group_id != unit.pk:
            others.append(record)  # sahib 2026-11-18: başqa qrupdakı tələbə — əlavə üzv və ya məcburi köçürmə
    if not records and not others:
        return _error(
            pgettext(_CTX, "Seçilmiş tələbələr arasında qrupa əlavə edilə bilən (qeydiyyatlı) tələbə yoxdur."),
            code="no_candidates",
            field="record_ids",
        )
    from .group_add_other import OTHER_MODES, add_other_group_students, result_message

    other_mode = (request.POST.get("other_mode") or "").strip()
    if others and other_mode not in OTHER_MODES:
        return _error(
            pgettext(_CTX, "Başqa qrupdakı tələbə üçün seçin: əlavə olaraq (öz qrupunda qalır) və ya məcburi köçür."),
            code="other_mode_required",
            field="other_mode",
        )
    # Sahib 2026-11-25: əcnəbi qrupunun genişlənmiş namizəd əhatəsi yalnız «əlavə olaraq» üçündür — aktorun ÖZ idarə
    # əhatəsindən kənar tələbə (başqa qrupda, qrupsuz və ya arxiv qrupunda) bu qrupa KÖÇÜRÜLMÜR. Universitet əhatəli
    # kafedranın (2026-11-22) qaydası dəyişmir.
    from .group_kind import is_foreign

    if not scope.is_org_wide and is_foreign(unit):
        own = set(requested.filter(student_record_scope_q(scope)).values_list("pk", flat=True))
        moving = records + (others if other_mode != "extra" else [])
        if any(record.pk not in own for record in moving):
            return _error(
                pgettext(_CTX, "Başqa bölmənin tələbəsini yalnız «əlavə olaraq» qoşmaq olar — öz qrupu dəyişmir."),
                code="transfer_outside_scope",
                field="other_mode",
            )

    from django.core.exceptions import ValidationError

    from . import student_transfer as group_transfer

    period = organization.academic_periods.filter(is_current=True, is_active=True).first()
    added = []
    try:
        if parent is not None and any(record.group_id == parent.pk for record in records):
            bind_parent(unit, parent)
        for record in records:
            group_transfer.transfer_student_group(
                record=record, new_group=unit, period=period, by_user=request.user, reason=reason, sync_journals=True
            )
            added.append(record)
        other = add_other_group_students(
            records=others,
            unit=unit,
            mode=other_mode,
            period=period,
            by_user=request.user,
            reason=(request.POST.get("reason") or "").strip()[:500],
        )
        if others and not (added or other["transferred"] or other["extra"]):
            raise ValidationError(" ".join(other["warnings"]) or pgettext(_CTX, "Heç bir tələbə əlavə olunmadı."))
    except ValidationError as exc:
        transaction.set_rollback(True)
        messages = getattr(exc, "messages", None) or [str(exc)]
        return _error(" ".join(str(message) for message in messages), status=409, code="transfer_rejected")

    log_action(
        action=AuditAction.UPDATE,
        user=request.user,
        organization=organization,
        obj=unit,
        request=request,
        reason=f"groups: students added to group — {reason}",
        new_values={
            "added": [str(record.pk) for record in added],
            "students": [record.student.username for record in added],
            "transferred": [record.student.username for record in other["transferred"]],
            "extra": [record.student.username for record in other["extra"]],
            "reason": reason,
        },
    )
    return JsonResponse(
        {
            "ok": True,
            "id": str(unit.id),
            "added": len(added),
            "transferred": len(other["transferred"]),
            "extra": len(other["extra"]),
            "requested": len(ids),
            "message": result_message(
                added=len(added), transferred=len(other["transferred"]), extra=len(other["extra"])
            ),
            "warnings": other["warnings"],
        }
    )


@transaction.atomic
def _move_student(request, organization, scope):
    """«Qrupu dəyiş» — tələbəni BAŞQA qrupa köçür (səbəb ilə, əmr sənədsiz).

    Sahib (2026-09-07/08): qrupu dəyişərkən sadəcə səbəb yazılsın. Rəsmi əmrli
    hərəkət («Tələbə reyestri» → köçürmə) ayrıca qalır; burada isə eyni DB-qapılı
    köçürmə xidməti (`transfer_student_group`) çağırılır — jurnal tarixçəsi qorunur.
    Hər iki qrup (cari və hədəf) aktorun əhatəsində olmalıdır; qrupsuz tələbə isə ixtisas bölməsi ilə.
    """
    target = _visible_group(organization, scope, request.POST.get("id"))
    if target is None:
        return _error(pgettext(_CTX, "Hədəf qrup tapılmadı."), status=404, code="not_found", field="id")

    reason = (request.POST.get("reason") or "").strip()
    if len(reason) < 3:
        return _error(pgettext(_CTX, "Səbəb yazılmalıdır (ən azı 3 simvol)."), code="reason_required", field="reason")

    record_id = parse_uuid(request.POST.get("record_id"))
    StudentAcademicRecord = django_apps.get_model("registrar", "StudentAcademicRecord")
    record = (
        StudentAcademicRecord.objects.filter(organization=organization, is_active=True, pk=record_id)
        .select_related("student", "program", "organization", "group")
        .first()
        if record_id
        else None
    )
    if record is None:
        return _error(pgettext(_CTX, "Tələbə qeydi tapılmadı."), status=404, code="not_found", field="record_id")
    if record.group_id and _visible_group(organization, scope, str(record.group_id), include_archived=True) is None:
        return _error(pgettext(_CTX, "Tələbənin cari qrupu sizin əhatənizdə deyil."), status=404, code="not_found")
    # Qrupsuz tələbənin yeri ixtisas bölməsidir (2026-11-29): əvvəl yalnız hədəf qrup yoxlanırdı — qrup idarəçisi
    # istənilən qrupsuz tələbəni id ilə çəkə bilirdi. Namizəd əhatəsi «Tələbə əlavə et» ilə eynidir (universitet
    # əhatəli kafedra genişlənir); əcnəbi qrupuna isə köçürmə yalnız öz əhatəsindən (sahib 2026-11-25).
    if not record.group_id:
        from .group_kind import is_foreign

        record_scope = scope if is_foreign(target) else candidate_scope(organization, scope, target)
        if not StudentAcademicRecord.objects.filter(pk=record.pk).filter(student_record_scope_q(record_scope)).exists():
            return _error(pgettext(_CTX, "Tələbə qeydi tapılmadı."), status=404, code="not_found", field="record_id")
    if str(record.group_id or "") == str(target.pk):
        return _error(pgettext(_CTX, "Tələbə onsuz da bu qrupdadır."), code="same_group", field="id")

    from django.core.exceptions import ValidationError

    from . import student_transfer as group_transfer

    period = organization.academic_periods.filter(is_current=True, is_active=True).first()
    try:
        result = group_transfer.transfer_student_group(
            record=record, new_group=target, period=period, by_user=request.user, reason=reason, sync_journals=True
        )
    except ValidationError as exc:
        messages = getattr(exc, "messages", None) or [str(exc)]
        return _error(" ".join(str(message) for message in messages), status=409, code="transfer_rejected")

    log_action(
        action=AuditAction.UPDATE,
        user=request.user,
        organization=organization,
        obj=target,
        request=request,
        reason=f"groups: student moved between groups — {reason}",
        old_values={"group": str(getattr(record, "group_id", "") or "")},
        new_values={"group": str(target.pk), "student": record.student.username, "moved": result.get("moved", 0)},
    )
    return JsonResponse({"ok": True, "id": str(target.id), "moved": result.get("moved", 0)})


_HANDLERS = {
    "save_group": lambda request, organization, scope: _save_group(request, organization, scope),
    "add_students": lambda request, organization, scope: _add_students(request, organization, scope),
    "move_student": lambda request, organization, scope: _move_student(request, organization, scope),
    "archive": lambda request, organization, scope: _archive(request, organization, scope, restore=False),
    "restore": lambda request, organization, scope: _archive(request, organization, scope, restore=True),
    "promote": lambda request, organization, scope: _promote(request, organization, scope),
    # Ana qrupu alt qruplara bölmə (sahib 2026-09-20) — ayrı modul (ölçü büdcəsi).
    "split_group": lambda request, organization, scope: _split_group(request, organization, scope),
    # «Qrupdan çıxar» (sahib 2026-11-25): tələbə qrupsuz qalır / əlavə üzv qrupun jurnallarından çıxır.
    "remove_student": lambda request, organization, scope: _removal("remove_student", request, organization, scope),
    "remove_extra": lambda request, organization, scope: _removal("remove_extra", request, organization, scope),
}


def _removal(name, request, organization, scope):
    from . import group_remove

    return getattr(group_remove, name)(request, organization, scope)


def _split_group(request, organization, scope):
    from .group_split import split_group

    return split_group(request, organization, scope)


@login_required
@require_POST
def group_action(request, slug):
    """Akademik qrup əməlləri — tək JSON endpoint (`unit.group_manage` qapısı)."""
    organization = get_object_or_404(Organization, slug=slug, is_active=True)
    if not can_view_groups(request):
        return _error(pgettext(_CTX, "Qrup reyestrinə səlahiyyətiniz yoxdur."), status=403, code="forbidden")

    if not group_scope(request, organization).has_structure_access:
        return _error(pgettext(_CTX, "Struktur əhatəniz yoxdur."), status=403, code="forbidden")
    if not can_manage_groups(request):
        return _error(pgettext(_CTX, "Qrupları idarə etmək səlahiyyətiniz yoxdur."), status=403, code="forbidden")
    # Audit 2026-09-28 S4: yazı əməlləri `unit.view` deyil, `unit.group_manage`
    # əhatəsi ilə — hədəf qrup/ixtisas/tələbə bu əhatədən kənardadırsa 404.
    scope = group_manage_scope(request, organization)
    if not scope.has_structure_access:
        return _error(pgettext(_CTX, "Struktur əhatəniz yoxdur."), status=403, code="forbidden")

    handler = _HANDLERS.get((request.POST.get("action") or "").strip())
    if handler is None:
        return _error(pgettext(_CTX, "Naməlum əməl."), code="unknown_action")
    conflict = _self_conflict(request, organization)
    if conflict:
        return _error(conflict, status=403, code=REASON_CODE)
    return handler(request, organization, scope)


def _self_conflict(request, organization):
    """Tələbə + heyət rolu (sahib 2026-11-08): öz qrupu / özü / qrup yoldaşı hədəfdirsə mətn (audit yazılır)."""
    action = "organizations.group_action:" + (request.POST.get("action") or "").strip()[:40]
    targets = [{"group_id": (request.POST.get(key) or "").strip() or None} for key in ("id", "parent")]
    targets += [{"record_id": record_id} for record_id in [request.POST.get("record_id"), *_record_ids(request)]]
    for target in targets:
        message = deny_self_conflict(request.user, organization, action=action, request=request, **target)
        if message:
            return message
    return None


__all__ = ["MAX_COURSE_YEAR", "REASON_MIN_LENGTH", "group_action"]
