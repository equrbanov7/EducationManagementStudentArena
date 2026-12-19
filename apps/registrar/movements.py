"""Tələbə hərəkəti — DOMEN servisi (state maşını + append-only ledger yazısı).

Yer: niyə ``apps/registrar/services/movement.py`` DEYİL?
``apps/registrar/services.py`` MODULDUR (paket deyil) — eyni adda paket
yaradılsa idxal yolu ikiləşərdi. Ona görə modul adı ``movements.py``-dır.

Bu qat İCAZƏ YOXLAMIR və BİLDİRİŞ GÖNDƏRMİR — o iş
``apps/accounts/services/people/movements.py``-dədir (aktor + scope + kapasitet
+ bildiriş). Buradaki müqavilə: «keçid qanunidirmi → tətbiq et → ledger-ə yaz».

MEXANİZM TƏKRAR YARADILMIR:

* qrup dəyişikliyi → :func:`apps.registrar.transfer.transfer_student_group`
  (iki fazalı sübut axını, ``Enrollment.superseded_by`` ilə nəsil zənciri);
* status dəyişikliyi → :mod:`apps.registrar.status` (``is_active`` ardıcıllığı
  + audit sətri).

State maşını (handoff §5/09 + §6.2):

    enrolled ──group_transfer────> enrolled        (yeni qrup MƏCBURİ)
    enrolled ──program_transfer──> enrolled        (yeni ixtisas MƏCBURİ)
    enrolled ──form_change───────> enrolled        (yeni forma MƏCBURİ, fərqli)
    enrolled ──academic_leave────> academic_leave  (müddət + səbəb kateqoriyası MƏCBURİ, 2026-11-04)
    enrolled | academic_leave ──expulsion──> expelled
    enrolled ──graduation────────> graduated       (sahib 2026-10-25)
    academic_leave | expelled | graduated ──reinstatement──> enrolled  (qrup MƏCBURİ)

Məzun etmə xaric etmə ilə EYNİ yan təsirləri daşıyır: cari/gələcək dövrün açıq qeydiyyatları dondurulur
(``enrollment_suspension``), hesabın girişi bağlanır; bərpa əmri hər ikisini geri qaytarır (undo).

Qanunsuz keçid SƏSSİZ keçmir — :class:`MovementError` atılır.
"""

from __future__ import annotations

from dataclasses import dataclass

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import pgettext

from apps.registrar.enrollment_suspension import has_other_active_record, sync_enrollments_for_status
from apps.registrar.leave_reasons import NOTE_REQUIRED, LeaveReason, leave_reason_label, leave_reason_options
from apps.registrar.models import (
    AcademicStatus,
    MovementKind,
    StudentAcademicRecord,
    StudentMovement,
)
from core.ui import status_catalog

_CTX = "registrar.movements"  # istifadəçiyə gedən xəta mətnləri (5 dil, QA 2026-12-19)

#: Səbəbin yuxarı həddi — DB TextField-dir, amma UI/audit üçün kəsilir.
REASON_MAX_LENGTH = 2000

#: Əmr nömrəsinin yuxarı həddi (model sahəsi ilə eyni).
ORDER_NUMBER_MAX_LENGTH = 64


class MovementError(Exception):
    """İstifadəçiyə göstərilən hərəkət xətası (kod + mesaj + HTTP statusu)."""

    # Bütün arqumentlər `super().__init__()`-ə ötürülür və kwargs YOXDUR ki,
    # exception `pickle` / `copy.copy()` ilə düzgün bərpa olunsun (flake8 B042 —
    # `RimAccessError` ilə eyni naxış).
    def __init__(self, code: str, message: str, status: int = 400):
        super().__init__(code, message, status)
        self.code = code
        self.message = message
        self.status = status


@dataclass(frozen=True)
class MovementRule:
    """Bir hərəkət növünün qaydası."""

    kind: str
    #: Hansı akademik statuslardan başlaya bilər.
    from_statuses: tuple[str, ...]
    #: Nəticə statusu (``None`` — status dəyişmir).
    to_status: str | None
    requires_group: bool = False
    requires_program: bool = False
    requires_form: bool = False
    requires_until: bool = False
    #: Dondurma səbəbinin kateqoriyası (sahib 2026-11-04) — :mod:`apps.registrar.leave_reasons`.
    requires_leave_reason: bool = False


RULES: dict[str, MovementRule] = {
    MovementKind.GROUP_TRANSFER: MovementRule(
        kind=MovementKind.GROUP_TRANSFER,
        from_statuses=(AcademicStatus.ENROLLED,),
        to_status=None,
        requires_group=True,
    ),
    MovementKind.PROGRAM_TRANSFER: MovementRule(
        kind=MovementKind.PROGRAM_TRANSFER,
        from_statuses=(AcademicStatus.ENROLLED,),
        to_status=None,
        requires_program=True,
    ),
    MovementKind.FORM_CHANGE: MovementRule(
        kind=MovementKind.FORM_CHANGE,
        from_statuses=(AcademicStatus.ENROLLED,),
        to_status=None,
        requires_form=True,
    ),
    MovementKind.ACADEMIC_LEAVE: MovementRule(
        kind=MovementKind.ACADEMIC_LEAVE,
        from_statuses=(AcademicStatus.ENROLLED,),
        to_status=AcademicStatus.ACADEMIC_LEAVE,
        requires_until=True,
        requires_leave_reason=True,
    ),
    MovementKind.REINSTATEMENT: MovementRule(
        kind=MovementKind.REINSTATEMENT,
        # Məzun da bərpa oluna bilər — səhv/toplu məzun etmənin geri qaytarılması (sahib 2026-10-25).
        from_statuses=(AcademicStatus.ACADEMIC_LEAVE, AcademicStatus.EXPELLED, AcademicStatus.GRADUATED),
        to_status=AcademicStatus.ENROLLED,
        requires_group=True,
    ),
    MovementKind.EXPULSION: MovementRule(
        kind=MovementKind.EXPULSION,
        from_statuses=(AcademicStatus.ENROLLED, AcademicStatus.ACADEMIC_LEAVE),
        to_status=AcademicStatus.EXPELLED,
    ),
    MovementKind.GRADUATION: MovementRule(
        kind=MovementKind.GRADUATION,
        from_statuses=(AcademicStatus.ENROLLED,),
        to_status=AcademicStatus.GRADUATED,
    ),
}


def rule_for(kind: str) -> MovementRule:
    try:
        return RULES[kind]
    except KeyError as exc:
        raise MovementError("unknown_kind", pgettext(_CTX, "Naməlum hərəkət növü.")) from exc


def normalize_leave_reason(value, *, note="") -> str:
    """Dondurma kateqoriyası MƏCBURİDİR; «Digər» seçiləndə sərbəst qeyd (``note``) də (sahib 2026-11-04).

    Bütün insan səthləri (əmr dialoqları + «İnsanlar» status kartı) bu funksiyadan keçir — qayda
    bir yerdədir. Qaytarır: təmizlənmiş açar (``LeaveReason`` dəyəri).
    """
    key = str(value or "").strip()
    if not key:
        raise MovementError("leave_reason_required", pgettext(_CTX, "Dondurma səbəbinin kateqoriyası seçilməlidir."))
    if key not in LeaveReason.values:
        raise MovementError("leave_reason_unknown", pgettext(_CTX, "Naməlum dondurma səbəbi."))
    if key in NOTE_REQUIRED and not str(note or "").strip():
        raise MovementError(
            "leave_reason_note_required", pgettext(_CTX, "«Digər» seçiləndə səbəbin qısa izahı məcburidir.")
        )
    return key


def normalize_reason(reason, *, kind: str = "", order_number: str = "", order_date=None, detail: str = "") -> str:
    """Səbəb İSTƏYƏ BAĞLIDIR — hərəkətin rəsmi əsası ƏMRDİR (sahib 2026-10-15).

    Əvvəl ≥20 simvol (``MOVEMENT_REASON_MIN_LENGTH``) məcburi idi; sahib: «əmr
    yazma yerində 20 simvol lazım deyil». Əmr nömrəsi + tarixi hər növdə
    məcburidir (``normalize_order_number`` / ``create_movement``), ona görə boş
    səbəb ledger/audit sətrini BOŞ qoymur — əmrdən qurulan mətn yazılır.
    """
    text = str(reason or "").strip()
    if not text:
        label = str(status_catalog.label("student_movement", kind)) if kind else ""
        when = order_date.strftime("%d.%m.%Y") if hasattr(order_date, "strftime") else str(order_date or "")
        parts = [label, detail, f"Əmr № {order_number}" if order_number else "", when]
        text = " · ".join(part for part in parts if part)
    return text[:REASON_MAX_LENGTH]


def normalize_order_number(value) -> str:
    text = str(value or "").strip()
    if not text:
        raise MovementError("order_number_required", pgettext(_CTX, "Əmr nömrəsi məcburidir."))
    return text[:ORDER_NUMBER_MAX_LENGTH]


def _group_label(group) -> str:
    return str(getattr(group, "name", "") or "")


def _program_label(program) -> str:
    if program is None:
        return ""
    label = getattr(program, "display_label", None)
    return str(label or getattr(program, "name", "") or "")


def _status_label(value: str) -> str:
    """Akademik statusun etiketi — REGİSTRAR-ın öz enum-undan.

    ⚠️ ``apps.accounts...people.academic.STATUS_LABELS`` QƏSDƏN çağırılmır:
    ``registrar`` yuxarı qatı (accounts) statik import etməməlidir
    (``scripts/module_deps.py``). Etiket mətni orada daha zəngin ola bilər,
    amma ledger sətrinə yazılan mətn domen enum-undan gəlməlidir.
    """
    try:
        return str(AcademicStatus(value).label)
    except ValueError:
        return str(value)


def _apply_group(record, *, new_group, period, actor, reason):
    from apps.registrar import transfer as group_transfer

    return group_transfer.transfer_student_group(
        record=record,
        new_group=new_group,
        period=period,
        by_user=actor,
        reason=reason,
        sync_journals=True,
    )


def _apply_program(record, *, new_program):
    """İxtisas dəyişikliyi — kurikulum YENİ ixtisasdan bağlanır."""
    from apps.registrar.models import Curriculum

    if new_program.organization_id != record.organization_id:
        raise MovementError(
            "program_outside_tenant", pgettext(_CTX, "Yeni ixtisas tələbənin təşkilatına aid deyil."), status=404
        )
    if new_program.pk == record.program_id:
        raise MovementError("program_unchanged", pgettext(_CTX, "Tələbə onsuz da bu ixtisasdadır."), status=409)
    clash = (
        StudentAcademicRecord.objects.filter(
            organization_id=record.organization_id,
            student_id=record.student_id,
            program_id=new_program.pk,
        )
        .exclude(pk=record.pk)
        .exists()
    )
    if clash:
        raise MovementError(
            "program_record_exists",
            pgettext(_CTX, "Bu tələbənin həmin ixtisasda artıq akademik qeydi var — köçürmə yeni qeyd yaratmır."),
            status=409,
        )
    curriculum = (
        Curriculum.objects.filter(
            organization_id=record.organization_id,
            program_id=new_program.pk,
            admission_year=record.admission_year,
        )
        .only("id")
        .first()
    )
    if curriculum is None:
        raise MovementError(
            "curriculum_missing",
            pgettext(_CTX, "Yeni ixtisasın bu qəbul ili üçün tədris planı yoxdur — əvvəlcə plan bağlanmalıdır."),
            status=409,
        )
    record.program = new_program
    record.curriculum = curriculum
    # ⚠️ `update_fields` MƏCBURİDİR: tam save `group_id`-ni də yoxlayır və
    # rəsmi köçürmə sübutu olmadan `ValidationError` atır (bax
    # `reference_identity.validate_reference_identity`).
    record.save(update_fields=["program", "curriculum", "updated_at"])


def _apply_form(record, *, new_form):
    if new_form == record.education_form:
        raise MovementError("form_unchanged", pgettext(_CTX, "Tələbə onsuz da bu təhsil formasındadır."), status=409)
    record.education_form = new_form
    record.save(update_fields=["education_form", "updated_at"])


def _apply_status(record, *, to_status, actor, reason):
    from apps.registrar import status as academic_status

    previous = record.status
    if previous == to_status:
        raise MovementError("status_unchanged", pgettext(_CTX, "Tələbə onsuz da bu statusdadır."), status=409)
    record.status = to_status
    record.is_active = academic_status.is_active_for(to_status)
    record.save(update_fields=["status", "is_active", "updated_at"])
    academic_status.audit_status_change(record=record, previous=previous, by_user=actor, reason=reason)
    # Audit 2026-09-28 S1: xaric / məzuniyyət → cari dövr qeydiyyatları dondurulur,
    # bərpa → geri qaytarılır (eyni tranzaksiyada; qrup köçürməsi bundan SONRA gəlir).
    sync_enrollments_for_status(record=record, previous=previous, to_status=to_status, actor=actor, reason=reason)
    _sync_access_state(record, to_status=to_status)
    return previous


def _sync_access_state(record, *, to_status) -> None:
    """Xaric/məzun → hesabın girişi bağlanır (QA 2026-09-05 STUDENT-MGMT-08).

    Əvvəl yalnız akademik qeyd dəyişirdi — xaric edilmiş tələbə məhdudiyyətsiz giriş
    edib kabinetdə qrupun aktiv tələbəsi kimi görünürdü. `UserProfile.access_state`
    tərifən «ARCHIVED — məzun/xaric (giriş bağlıdır)»dır; portal qapısı onu yoxlayır.
    accounts modelinə Python-səviyyəli import yoxdur (dövr) — app registry ilə.

    BU FUNKSİYA YALNIZ BAĞLAYIR. `active → archived` məhdudlaşdırıcı olduğu üçün
    trigger-siz keçir; əks istiqamət (bərpa əmri) sübut tələb edir və kimlik
    sahibinin özündədir — `accounts/services/people/movements.py::_reopen_access`
    (registrar → accounts asılılığı yaratmamaq üçün çağırış accounts qatındadır).
    """
    from django.apps import apps as django_apps

    profile_model = django_apps.get_model("accounts", "UserProfile")
    if to_status not in (AcademicStatus.EXPELLED, AcademicStatus.GRADUATED):
        return
    # Tenant-əhatəli axtarış: profil sətri təşkilata bağlıdır. Köhnə idxaldan
    # qalan `organization IS NULL` sətirləri də tutulur (klonda 8 ədəd), yoxsa
    # onlar üçün giriş bağlanmazdı.
    profile = (
        profile_model.objects.filter(user_id=record.student_id)
        .filter(Q(organization_id=record.organization_id) | Q(organization__isnull=True))
        .first()
    )
    if profile is None or profile.access_state == profile_model.AccessState.ARCHIVED:
        return
    if has_other_active_record(record):
        # Eyni adamın BAŞQA aktiv qeydi var (məs. bakalavr bağlanır, magistrdə oxuyur) — giriş bağlanmır.
        return
    profile.access_state = profile_model.AccessState.ARCHIVED
    profile.save(update_fields=["access_state"])


def validate(record, *, kind, new_group=None, new_program=None, new_form=None, effective_until=None) -> MovementRule:
    """Keçidin qanuniliyini yoxlayır — HEÇ NƏ YAZMIR (ön baxış üçün də)."""
    rule = rule_for(kind)
    if record.status not in rule.from_statuses:
        raise MovementError(
            "illegal_transition",
            pgettext(_CTX, "«%(kind)s» əmri «%(status)s» statusundan verilə bilməz.")
            % {
                "kind": str(status_catalog.label("student_movement", rule.kind)),
                "status": _status_label(record.status),
            },
            status=409,
        )
    if rule.requires_group and new_group is None:
        raise MovementError("target_group_required", pgettext(_CTX, "Hədəf qrup seçilməlidir."))
    if (
        new_group is not None
        and record.group_id
        and new_group.pk == record.group_id
        and rule.kind != MovementKind.REINSTATEMENT
    ):
        # «229K → 229K» boş hərəkəti tarixçəyə yazılırdı (QA 2026-09-05 STUDENT-MGMT-06).
        # Audit 2026-09-13 tests F-T2: BƏRPA istisnadır — xaric edilmiş tələbə
        # köhnə (cari) qrupuna qaytarılır; qrup dəyişmir, status dəyişir
        # (`_apply_group` eyni qrupda onsuz da no-op-dur).
        raise MovementError("same_group", pgettext(_CTX, "Tələbə onsuz da bu qrupdadır."), status=409)
    if rule.requires_program and new_program is None:
        raise MovementError("target_program_required", pgettext(_CTX, "Hədəf ixtisas seçilməlidir."))
    if rule.requires_form and not new_form:
        raise MovementError("target_form_required", pgettext(_CTX, "Yeni təhsil forması seçilməlidir."))
    if rule.requires_until and effective_until is None:
        # Kod aktor qatı ilə EYNİDİR (`movements.parse_date` sahə adından qurur),
        # yəni UI eyni açarı iki fərqli mesajla görmür.
        raise MovementError(
            "effective_until_required", pgettext(_CTX, "Akademik məzuniyyətin bitmə tarixi məcburidir.")
        )
    if effective_until is not None and effective_until < timezone.localdate():
        # Keçmiş bitmə tarixi tələbəni dərhal «bitmiş» məzuniyyətdə qoyurdu (STUDENT-MGMT-07).
        raise MovementError(
            "effective_until_past", pgettext(_CTX, "Akademik məzuniyyətin bitmə tarixi keçmişdə ola bilməz.")
        )
    return rule


@transaction.atomic
def create_movement(
    *,
    record,
    kind: str,
    order_number: str,
    order_date,
    reason: str,
    actor,
    period=None,
    new_group=None,
    new_program=None,
    new_form: str = "",
    effective_until=None,
    document=None,
    leave_reason=None,
) -> StudentMovement:
    """Hərəkəti tətbiq edir və ledger sətrini yazır (bir tranzaksiyada).

    ⚠️ Sətir ƏVVƏLCƏ deyil, SONRA yazılır: domen dəyişikliyi uğursuz olarsa
    tarixçədə «olmuş» kimi görünən əmr qalmamalıdır. İkisi eyni atomik blokdadır.

    ``leave_reason`` — dondurma kateqoriyası. İnsan səthləri HƏMİŞƏ sətir ötürür (boş da olsa) və
    qayda tətbiq olunur (:func:`normalize_leave_reason`); ``None`` yalnız sistem çağırışlarıdır
    (köhnə idxal skriptləri) — sahə boş qalır, «göstərilməyib» deməkdir.
    """
    order_number = normalize_order_number(order_number)
    if order_date is None:
        raise MovementError("order_date_required", pgettext(_CTX, "Əmrin tarixi məcburidir."))
    record = (
        StudentAcademicRecord.objects.select_for_update(of=("self",))
        .select_related("organization", "student", "program", "group", "curriculum")
        .get(pk=record.pk, organization_id=record.organization_id)
    )
    rule = validate(
        record,
        kind=kind,
        new_group=new_group,
        new_program=new_program,
        new_form=new_form,
        effective_until=effective_until,
    )
    # Kateqoriya keçidin qanuniliyindən SONRA yoxlanılır — qanunsuz keçid öz 409-unu versin.
    leave_category = ""
    if leave_reason is not None and rule.requires_leave_reason:
        leave_category = normalize_leave_reason(leave_reason, note=reason)
    reason = normalize_reason(
        reason,
        kind=kind,
        order_number=order_number,
        order_date=order_date,
        detail=leave_reason_label(leave_category),
    )

    from_group = record.group
    from_program = record.program
    from_status = record.status
    from_parts = [_group_label(from_group)]
    to_parts: list = []

    if rule.kind == MovementKind.PROGRAM_TRANSFER:
        from_parts = [_program_label(from_program)]
        _apply_program(record, new_program=new_program)
        to_parts = [_program_label(new_program)]
        if new_group is not None:
            _apply_group(record, new_group=new_group, period=period, actor=actor, reason=reason)
            to_parts.append(_group_label(new_group))
    elif rule.kind == MovementKind.FORM_CHANGE:
        from_parts = [str(record.get_education_form_display()), _group_label(from_group)]
        _apply_form(record, new_form=new_form)
        to_parts = [str(record.get_education_form_display())]
        if new_group is not None:
            _apply_group(record, new_group=new_group, period=period, actor=actor, reason=reason)
            to_parts.append(_group_label(new_group))
        else:
            to_parts.append(_group_label(from_group))
    elif rule.kind in (MovementKind.GROUP_TRANSFER, MovementKind.REINSTATEMENT):
        if rule.to_status is not None:
            _apply_status(record, to_status=rule.to_status, actor=actor, reason=reason)
            from_parts = [_status_label(from_status)]
        _apply_group(record, new_group=new_group, period=period, actor=actor, reason=reason)
        to_parts = [_group_label(new_group)]
    else:
        # Akademik məzuniyyət / xaric etmə / məzun etmə — yalnız status dəyişir.
        from_parts = [_status_label(from_status)]
        _apply_status(record, to_status=rule.to_status, actor=actor, reason=reason)
        to_parts = [_status_label(record.status)]
        if leave_category:
            to_parts.append(leave_reason_label(leave_category))
        if rule.kind == MovementKind.ACADEMIC_LEAVE and effective_until is not None:
            to_parts.append(str(effective_until))

    movement = StudentMovement(
        organization=record.organization,
        record=record,
        kind=rule.kind,
        order_number=order_number,
        order_date=order_date,
        reason=reason,
        from_group=from_group,
        to_group=new_group if new_group is not None else from_group,
        from_program=from_program,
        to_program=new_program if new_program is not None else from_program,
        from_status=from_status,
        to_status=record.status,
        # Etiketlər DONDURULUR — qrup/ixtisas sonradan adını dəyişsə də əmr
        # öz mətnini saxlayır (§8/5 tarixçə səssizcə yenilənmir).
        from_label=" · ".join(part for part in from_parts if part)[:255],
        to_label=" · ".join(part for part in to_parts if part)[:255],
        effective_until=effective_until,
        leave_reason=leave_category,
        actor=actor if getattr(actor, "pk", None) else None,
        actor_name=str(getattr(actor, "get_full_name", lambda: "")() or getattr(actor, "username", "") or "")[:200],
    )
    if document is not None:
        movement.document = document
    movement.full_clean(validate_unique=False, validate_constraints=False)
    movement.save()
    return movement


def record_group_change(*, record, from_group, to_group, actor, reason="") -> StudentMovement | None:
    """Əmrsiz qrup dəyişikliyinin tarixçə sətri — qrup reyestri «Qrupu dəyiş» / «Tələbə əlavə et» (sahib 2026-12-19).

    Sahib: «Əmr nömrəsi ehtiyac yoxdu qrupunu dəyişərkən, amma tarixçə yazılsın». Sətir rəsmi əmrlə EYNİ ledger-dədir
    (``group_transfer``; drawer «Tarixçə» + reyestr kartı onu oxuyur), amma ``order_number`` BOŞDUR — əmr sənədi
    yoxdur; ``order_date`` hərəkət günüdür. Rəsmi :func:`create_movement` qaydası (əmr № məcburi) dəyişmir: boş
    nömrə yalnız bu yoldan yazılır (``full_clean``-də sahə istisnadır; DB səviyyəsində məhdudiyyət yoxdur — miqrasiya
    lazım deyil). Qrupsuz tələbənin qrupa yerləşdirilməsi qrup DƏYİŞİKLİYİ deyil — sətir yazılmır (``None``).
    """
    if from_group is None or to_group is None or from_group.pk == to_group.pk:
        return None
    from_label, to_label = _group_label(from_group)[:255], _group_label(to_group)[:255]
    text = str(reason or "").strip()[:REASON_MAX_LENGTH] or f"{from_label} → {to_label}"
    movement = StudentMovement(
        organization=record.organization,
        record=record,
        kind=MovementKind.GROUP_TRANSFER,
        order_number="",
        order_date=timezone.localdate(),
        reason=text,
        from_group=from_group,
        to_group=to_group,
        from_program=record.program,
        to_program=record.program,
        from_status=record.status,
        to_status=record.status,
        from_label=from_label,
        to_label=to_label,
        actor=actor if getattr(actor, "pk", None) else None,
        actor_name=str(getattr(actor, "get_full_name", lambda: "")() or getattr(actor, "username", "") or "")[:200],
    )
    movement.full_clean(exclude=["order_number"], validate_unique=False, validate_constraints=False)
    movement.save()
    return movement


def movements_for(record):
    """Bir tələbənin hərəkət tarixçəsi (ən yenidən köhnəyə)."""
    return (
        StudentMovement.objects.filter(organization_id=record.organization_id, record=record)
        .select_related("from_group", "to_group", "from_program", "to_program", "actor")
        .order_by("-order_date", "-created_at")
    )


__all__ = [
    "ORDER_NUMBER_MAX_LENGTH",
    "REASON_MAX_LENGTH",
    "RULES",
    "LeaveReason",
    "MovementError",
    "MovementRule",
    "create_movement",
    "leave_reason_label",
    "leave_reason_options",
    "movements_for",
    "normalize_leave_reason",
    "normalize_order_number",
    "normalize_reason",
    "record_group_change",
    "rule_for",
    "sync_enrollments_for_status",
    "validate",
]
