"""Qaralama həyat dövrü: yaratma, köçürmə, yeni versiya, bölmə autosave.

Bütün yazı əməliyyatları BURADADIR — view qatı modelə birbaşa toxunmur.
Audit üçün mövcud sistem (``core.audit.log_action`` → ``audit_auditlog``)
işlədilir; yeni jurnal cədvəli YARADILMIR.
"""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

from .. import completion as completion_rules
from .. import editing as approved_edits
from ..constants import (
    LESSON_HOUR_KINDS,
    OPEN_STATUSES,
    PERM_EDIT,
    SECTION_ORDER,
    SELFWORK_OPTIONS,
    WEEK_ROWS,
    SectionKey,
    SyllabusStatus,
)
from ..models import ApprovalSource, ChangeKind, Syllabus, SyllabusSection, SyllabusVersion
from ..policy import assessment_weights, standard_midterm, standard_project, standard_splits
from ..rules import for_version as rule_for_version
from ..state_machine import TransitionDenied
from .copy_into import copy_from_previous  # noqa: F401 — geriyə-uyğunluq (köhnə idxal yolu)
from .offering_scope import validate_offering_scope
from .scoping import is_editor
from .section_shape import normalize_section_data
from .units import ensure_chair_unit, resolve_syllabus_chair_unit

#: Bölmələrin BOŞ məzmun sxemi — autosave müqaviləsinin (public.py) əsasıdır.
BLANK_SECTION_DATA = {
    SectionKey.INFO.value: {"teacher": "", "office_hours": "", "prerequisites": ""},
    SectionKey.DESC.value: {"description": "", "goal": ""},
    SectionKey.OUT.value: {"outcomes": []},
    SectionKey.WEEK.value: {"rows": []},
    SectionKey.METHOD.value: {"methods": [], "note": ""},
    SectionKey.ASSESS.value: {"midterm": 0, "project": 0, "note": ""},
    SectionKey.SELF.value: {"option": "", "topics": [], "archived": []},
    SectionKey.LIT.value: {"primary": [], "additional": []},
    SectionKey.PREV.value: {},
    SectionKey.SEND.value: {},
}


def default_assess_data(organization=None, *, selfwork=None) -> dict:
    """Qiymətləndirmənin BAŞLANĞIC bölgüsü — ``flex`` balı bərabər bölür.

    README §8/4 bölünməmiş bal qoymağa icazə vermir (cəm 100 olmalıdır), ona görə
    boş sxem 0/0 DEYİL: yeni qaralama dərhal etibarlı bölgü ilə açılır, müəllim
    isə sürüşdürücü ilə nisbəti dəyişir. ``selfwork`` — versiyanın qaydası (sahib
    2026-10-10: sərbəst işsiz standart midterm 30); ``None`` — CARİ qayda.
    """
    weights = assessment_weights(organization, selfwork=selfwork)
    return {"midterm": standard_midterm(weights), "project": standard_project(weights), "note": ""}


def assess_split_is_valid(data, organization=None, *, selfwork=None) -> bool:
    """Bölgü STANDARTA bərabərdirmi (sahib 2026-09-20: müəllim bal seçmir)."""
    weights = assessment_weights(organization, selfwork=selfwork)
    try:
        midterm = int((data or {}).get("midterm") or 0)
        project = int((data or {}).get("project") or 0)
    except (TypeError, ValueError):
        return False
    return midterm == standard_midterm(weights) and project == standard_project(weights)


def blank_section_data(section_id: str, organization=None, *, selfwork=None) -> dict:
    """Bölmənin boş sxemi (dərin kopya)."""
    import copy

    if section_id == SectionKey.WEEK.value:
        return {
            "rows": [{"topic": "", **{kind: 0 for kind in LESSON_HOUR_KINDS}, "outcome": ""} for _ in range(WEEK_ROWS)]
        }
    if section_id == SectionKey.ASSESS.value:
        return default_assess_data(organization, selfwork=selfwork)
    return copy.deepcopy(BLANK_SECTION_DATA.get(section_id, {}))


def _inherited_data(section_id: str, source_map: dict, organization, *, selfwork=None):
    """Köçürülən bölmə məzmunu — ``assess`` üçün siyasət yoxlaması ilə.

    Köçürülmüş (legacy) sillabusların ``assess`` bölməsi ``{midterm: 0,
    project: 0}`` daşıyır — cəmi 100-ə çatmayan, yəni bugünkü siyasətə görə
    ETİBARSIZ bölgü.  Onu olduğu kimi irs almaq yeni qaralamanı ilk andan
    «tamamlanmamış» edərdi, halbuki müəllim heç nə etməyib; ona görə etibarsız
    bölgü BAŞLANĞIC bölgüsü ilə əvəzlənir (məzmunun qalanı toxunulmur).
    """
    data = source_map.get(section_id)
    if not data:
        return blank_section_data(section_id, organization, selfwork=selfwork)
    if section_id == SectionKey.ASSESS.value and not assess_split_is_valid(data, organization, selfwork=selfwork):
        # YALNIZ bölgü açarları əvəzlənir — `note` və köçürmədən gələn digər
        # sahələr (`exam_questions`, …) TOXUNULMUR (R-1 data itkisi dərsi).
        split = default_assess_data(organization, selfwork=selfwork)
        return {**data, "midterm": split["midterm"], "project": split["project"]}
    return data


def _create_sections(version, *, source=None, actor_user=None):
    """10 bölməni yaradır; ``source`` verilibsə məzmunu ondan köçürür.

    ``self`` bölməsi sərbəst işi söndürülmüş qaydada da yaradılır/köçürülür (data saxlanılır —
    sahib 2026-10-10); qiymətləndirmə bölgüsü cari qaydanın standartıdır (semestrdən asılı deyil)."""
    source_map = {}
    if source is not None:
        source_map = {row.section_id: row.data for row in source.sections.all()}
    info = {**BLANK_SECTION_DATA[SectionKey.INFO.value], **(source_map.get(SectionKey.INFO.value) or {})}
    author = version.syllabus.author or actor_user
    if author is not None and not info.get("teacher"):
        info["teacher"] = author.get_full_name().strip() or author.username
    source_map[SectionKey.INFO.value] = info
    organization = version.organization
    selfwork = rule_for_version(version, organization).selfwork
    rows = [
        SyllabusSection(
            organization_id=version.organization_id,
            version=version,
            section_id=section_id,
            data=_inherited_data(section_id, source_map, organization, selfwork=selfwork),
            updated_by=actor_user,
        )
        for section_id in SECTION_ORDER
    ]
    SyllabusSection.objects.bulk_create(rows)
    return rows


def section_data_map(version) -> dict:
    """``{section_id: data}`` — tamamlanma hesablaması üçün."""
    return {row.section_id: (row.data or {}) for row in version.sections.all()}


def completion_report(version, organization=None):
    """Tamamlanma hesabatı — redaktor, göndərmə və keş EYNİ qaydanı oxusun deyə tək giriş.

    MR-000143: bal bölgüsü (``midterm``/``project``) SİSTEMİNDİR — ``save_section`` gələn dəyəri
    hər halda cari standartla əvəzləyir, redaktorda onun inputu yoxdur, xülasə «100 bal» göstərir.
    Köçürülmüş versiyanın saxlanan 0/0 cütü ona görə «40 bal paylanmayıb» kimi oxunmamalıdır:
    yoxlamaya ``_inherited_data``-nın qurduğu (cari qaydaya uyğun) bölgü verilir; data YAZILMIR.
    """
    organization = organization or version.organization
    rule = rule_for_version(version, organization)
    section_map = section_data_map(version)
    assess = SectionKey.ASSESS.value
    section_map[assess] = _inherited_data(assess, section_map, organization, selfwork=rule.selfwork)
    return completion_rules.evaluate(
        section_map,
        version.plan_hours or {},
        assessment_weights(organization, selfwork=rule.selfwork),
        selfwork=rule.selfwork,
        accepted_splits=standard_splits(organization),
    )


def recompute_completion(version, *, persist: bool = True):
    """Biznes qaydalarına görə tamamlanmanı yenidən hesablayır.

    Bölmə sətirlərinin ``is_complete`` bayrağı və versiyanın
    ``completion_percent`` sahəsi KEŞDİR — həqiqət mənbəyi
    :mod:`apps.syllabus.completion`-dır. Qayda cari RİM tənzimləməsidir — semestrdən asılı
    deyil (sahib 2026-10-10/11: sərbəst işsiz qaydada ``self`` faizə daxil deyil, keşi toxunulmur).
    """
    report = completion_report(version)
    if persist:
        for row in version.sections.all():
            if row.section_id not in report.sections:
                continue  # yoxlama (prev/send) və ya gizli (self) bölmə — keş toxunulmur
            expected = bool(report.sections[row.section_id])
            if row.is_complete != expected:
                SyllabusSection.objects.filter(pk=row.pk).update(is_complete=expected)
        if version.completion_percent != report.percent:
            SyllabusVersion.objects.filter(pk=version.pk).update(completion_percent=report.percent)
            version.completion_percent = report.percent
    return report


#: Dosye göstəricisinin seçim sırası — «üzərində işlənən / ən son versiya».
#: Model iki unikal məhdudiyyət daşıyır: bir dosyedə YALNIZ BİR açıq və YALNIZ
#: BİR təsdiqlənmiş versiya ola bilər, ona görə ilk iki addım TƏK nəticə verir.
def resolve_pointer_versions(syllabus):
    """``(current_version, approved_version)`` — YALNIZ statusdan çıxarılır.

    Sıra: açıq (qərar gözləyən) versiya → qüvvədə olan təsdiqlənmiş versiya →
    ən böyük nömrəli versiya.  Bu, ``offerings.offering_syllabus_state``-in
    banner seçimi ilə EYNİ sıradır; fərq yalnız odur ki, orada oxunur, burada
    dosyenin göstəricisinə yazılır.

    ⚠️ ARXİVLƏNMİŞ versiya heç vaxt ``current_version`` OLA BİLMƏZ (dosyedə
    arxivlənməmiş versiya varsa): ``current_version`` siyahının, redaktorun və
    ``coverage`` hesabatının oxuduğu göstəricidir, arxiv pilləsi isə «bu
    versiya bir vaxt qüvvədə idi» deməkdir.  Arxivlənmiş versiyaya ilişən
    göstərici dosyeni bütövlükdə «Arxivlənib» kimi göstərir.
    """
    versions = list(syllabus.versions.order_by("-major", "-minor"))
    open_version = next((row for row in versions if row.status in OPEN_STATUSES), None)
    approved = next((row for row in versions if row.status == SyllabusStatus.APPROVED.value), None)
    return (open_version or approved or (versions[0] if versions else None)), approved


def refresh_pointers(syllabus):
    """Dosyenin iki göstəricisini versiyaların STATUSU ilə uzlaşdırır.

    Status dəyişən HƏR yolun sonunda çağırılmalıdır.  Yazı ŞƏRTSİZDİR: çağıran
    ``syllabus`` obyekti çox vaxt keçiddən ƏVVƏL yüklənib, yəni onun
    ``*_version_id`` sahələri köhnədir — «dəyişibsə yaz» optimizasiyası məhz o
    köhnə dəyərə baxıb yazını buraxardı.  Bir ``UPDATE`` onsuz da əvvəlki
    davranışın qiymətidir və ``updated_at``-ə (auto_now) toxunmur.
    """
    current, approved = resolve_pointer_versions(syllabus)
    Syllabus.objects.filter(pk=syllabus.pk).update(current_version=current, approved_version=approved)
    syllabus.current_version = current
    syllabus.approved_version = approved
    return current


@transaction.atomic
def create_draft(
    *,
    organization,
    subject,
    period,
    actor,
    offering=None,
    program=None,
    chair_unit=None,
    author=None,
    plan_hours=None,
    request=None,
):
    """Yeni sillabus dosyesi + v1.0 qaralaması yaradır."""
    if not actor.has(PERM_EDIT):
        raise TransitionDenied("transition.permission_denied", params={"permission": PERM_EDIT})

    validate_offering_scope(organization=organization, subject=subject, period=period, offering=offering)
    # R-2: çağıran tərəf ixtisas (``offering.group.parent``) ötürə bilər — təsdiq
    # əhatəsi isə KAFEDRA-ya bağlıdır.  Normallaşdırma burada, bir yerdədir ki,
    # hər yeni çağıran səth qaydanı təkrar yazmasın.
    chair_unit = resolve_syllabus_chair_unit(unit=chair_unit, author=author or actor.user, organization=organization)

    syllabus = Syllabus.objects.create(
        organization=organization,
        subject=subject,
        period=period,
        offering=offering,
        program=program,
        chair_unit=chair_unit,
        author=author or actor.user,
    )
    if offering is not None:
        # Açılışın ÖZ dosyesi paylaşımdan üstündür (sahib 2026-10-27) — köhnə paylaşım bağı silinir (audit).
        from .sharing import release_offering

        release_offering(organization=organization, offering=offering, user=actor.user, request=request)
    version = SyllabusVersion.objects.create(
        organization=organization,
        syllabus=syllabus,
        major=1,
        minor=0,
        status=SyllabusStatus.DRAFT,
        change_kind=ChangeKind.INITIAL,
        applies_to_period=period,
        plan_hours=dict(plan_hours or {}),
        created_by=actor.user,
    )
    _create_sections(version, actor_user=actor.user)
    Syllabus.objects.filter(pk=syllabus.pk).update(current_version=version)
    syllabus.current_version = version
    recompute_completion(version)
    log_action(
        AuditAction.CREATE,
        user=actor.user,
        organization=organization,
        obj=version,
        request=request,
        resource_type="syllabus.version",
        resource_id=str(version.pk),
        resource_repr=f"{subject} {version.label}",
        new_values={"status": version.status, "version": version.label},
    )
    return syllabus, version


def open_version_for(syllabus):
    """Dosyenin açıq (qərar gözləyən / redaktədə olan) versiyası; yoxdursa ``None``."""
    return syllabus.versions.filter(status__in=sorted(OPEN_STATUSES)).first()


@transaction.atomic
def create_next_version(*, syllabus, actor, kind: str, applies_to_period=None, plan_hours=None, request=None):
    """Təsdiqlənmiş/rədd edilmiş dosyedən YENİ qaralama versiyası açır.

    ``kind``: ``minor`` — cari semestr (v1.1 → v1.2); ``major`` — növbəti
    semestr (v1.2 → v2.0). Köhnə təsdiqlənmiş versiya TOXUNULMUR: o, yeni
    versiya TƏSDİQLƏNƏNƏ QƏDƏR qüvvədə qalır və yalnız onda arxivlənir.
    """
    if not actor.has(PERM_EDIT):
        raise TransitionDenied("transition.permission_denied", params={"permission": PERM_EDIT})
    if not is_editor(actor, syllabus) and not actor.covers_unit(syllabus.chair_unit_id, PERM_EDIT):
        raise TransitionDenied("transition.out_of_scope", params={"transition": "new_version"})
    if kind not in {ChangeKind.MINOR.value, ChangeKind.MAJOR.value}:
        raise TransitionDenied("version.kind_unknown", params={"kind": kind})
    if syllabus.reused_from_id:
        # Bağlı dosyenin məzmunu mənbədən gəlir (services/reuse.py) — redaktə üçün əvvəl «Ayır».
        raise TransitionDenied("reuse.linked_unlink_first")

    # Struktur bağının SELF-HEALING-i (R-2): köçürmə vaxtı ixtisasa bağlanmış
    # köhnə dosye yeni versiya açılanda özü kafedraya çəkilir — əks halda
    # kafedra müdiri yenə qərar verə bilməzdi (`covers_chair_unit`).
    ensure_chair_unit(syllabus)

    # Audit 2026-09-28 SYL-6: ikiqat klik — dosye sətri kilidlənir ki, iki
    # paralel sorğu açıq versiya yoxlamasını eyni anda keçib 500 (IntegrityError)
    # ilə bitməsin; ikinci sorğu birincinin açdığı versiyanı görür.
    Syllabus.objects.select_for_update().filter(pk=syllabus.pk).first()
    open_version = open_version_for(syllabus)
    if open_version is not None:
        raise TransitionDenied("version.open_version_exists", params={"version": open_version.label})

    # Audit 2026-09-28 SYL-2: yeni versiya QÜVVƏDƏ OLAN təsdiqlənmiş nüsxədən
    # budaqlanır — rədd edilmiş (məs. MAJOR-a qaldırılmış) versiyadan yox; əks
    # halda struktur dəyişikliyi «kiçik» versiya kimi təsdiqə keçərdi.
    ordered = syllabus.versions.order_by("-major", "-minor")
    base = ordered.filter(status=SyllabusStatus.APPROVED.value).first() or ordered.first()
    if base is None:
        raise TransitionDenied("version.base_missing")

    numbers = list(syllabus.versions.values_list("major", "minor"))
    period = applies_to_period or base.applies_to_period or syllabus.period
    if kind == ChangeKind.MINOR.value:
        major = base.major
        minor = max((row_minor for row_major, row_minor in numbers if row_major == major), default=base.minor) + 1
    else:
        major, minor = max((row_major for row_major, _minor in numbers), default=base.major) + 1, 0

    version = SyllabusVersion.objects.create(
        organization=syllabus.organization,
        syllabus=syllabus,
        major=major,
        minor=minor,
        status=SyllabusStatus.DRAFT,
        change_kind=kind,
        applies_to_period=period,
        source_version=base,
        plan_hours=dict(plan_hours or base.plan_hours or {}),
        created_by=actor.user,
    )
    _create_sections(version, source=base, actor_user=actor.user)
    Syllabus.objects.filter(pk=syllabus.pk).update(current_version=version)
    syllabus.current_version = version
    recompute_completion(version)
    log_action(
        AuditAction.CREATE,
        user=actor.user,
        organization=syllabus.organization,
        obj=version,
        request=request,
        resource_type="syllabus.version",
        resource_id=str(version.pk),
        resource_repr=f"{syllabus.subject_id} {version.label}",
        new_values={"status": version.status, "version": version.label, "kind": kind},
        changes={"source_version": base.label},
    )
    return version


class SectionConflict(TransitionDenied):
    """Bölmə başqa sessiyada dəyişilib (redaktorun ``conflict`` vəziyyəti)."""

    def __init__(self, current_revision: int):
        super().__init__("section.conflict", "", {"revision": current_revision})
        self.current_revision = current_revision


@transaction.atomic
def save_section(*, version, section_id: str, data: dict, actor, expected_revision=None, request=None):
    """Bölmə autosave (**PATCH**) — optimistik kilid ilə.

    ``expected_revision`` verilibsə və serverdəki ``revision`` ondan fərqlidirsə
    ``SectionConflict`` atılır; redaktor bunu ``conflict`` banneri kimi göstərir.

    ⚠️ Yazı BÜTÖV ƏVƏZLƏMƏ DEYİL — göndərilən açarlar birləşdirilir
    =============================================================
    Səth adı «PATCH»dir, davranış isə PUT idi: ``row.data = data or {}``
    göndərilməyən HƏR açarı silirdi.  Bu, sübutlu data itkisi idi:

    * ``create_next_version``/``copy_from_previous`` bölmə məzmununu OLDUĞU
      KİMİ irs alır, yəni köçürülmüş sillabusun ``assess.note`` (canlı: 5,893
      sillabus), ``assess.exam_questions`` (685 uniqid), ``info.welcome``,
      ``info.research_interests``, ``info.certificates``, ``info.language`` və
      ``info.lesson_hours`` sahələri yeni qaralamaya keçir;
    * bugünkü redaktorun həmin sahələr üçün **input-u yoxdur**
      (``legacy_syllabus_*_unsurfaced`` kodları məhz bunu sayır), ona görə
      autosave gövdəsi onları DAŞIMIR;
    * nəticədə müəllimin İLK avtosave-i onları silirdi və növbəti versiya
      təsdiqlənəndə itki TƏLƏBƏNİN ekranına çatırdı.

    Ona görə birləşmə (merge) EDİLİR: yalnız göndərilən açarlar yenilənir,
    göndərilməyən açar toxunulmaz qalır.  **Silmək niyyəti yox olmur** — açar
    AÇIQ boş dəyərlə (``""``, ``[]``, ``{}``, ``0``) göndərilir, o da yazılır.
    Bu istiqamət qəsdən seçildi: sahə sxeminə gələcəkdə əlavə olunan hər açar
    avtomatik qorunur, halbuki «redaktor hər sahəni toplasın» yolu hər yeni
    sahədə YENİDƏN unudula bilər.

    ⚠️ Redaktor tərəfində tamamlayıcı qayda: panel öz DOM-unda olmayan açarı
    UYDURMAMALIDIR.  ``collectAssess`` ``note`` üçün input olmadığı halda
    ``note: ""`` göndərirdi — açıq boş dəyər, yəni birləşmə onu haqlı olaraq
    SİLƏRDİ.  Bax ``syllabus_editor_fields.js``.
    """
    # Audit 2026-09-28 SYL-3: status YADDAŞDAKI (köhnə) obyektdə yox, KİLİDLİ
    # sətirdə yoxlanılır — «Göndər» ilə yarışan autosave SUBMITTED versiyaya
    # yaza bilməsin (göndərmə də həmin sətri kilidləyir).
    caller, syllabus = version, version.syllabus
    version = SyllabusVersion.objects.select_for_update(of=("self",)).get(pk=version.pk)
    version.syllabus = syllabus
    if version.is_locked:
        raise TransitionDenied("version.locked", params={"status": version.status})
    if not actor.has(PERM_EDIT):
        raise TransitionDenied("transition.permission_denied", params={"permission": PERM_EDIT})
    # Sahib 2026-11-15: müəllif VƏ YA bağlı açılışın cari müəllimi (bölünmüş jurnalın payı, yük bölgüsü).
    if not is_editor(actor, syllabus):
        raise TransitionDenied("transition.author_only", params={"transition": "save_section"})
    # Sahib 2026-10-10: sərbəst işi söndürülmüş qaydada `self` bölməsi redaktorda YOXDUR — gizli
    # bölməyə yazı da qəbul edilmir (data toxunulmur, tənzimləmə yandırılanda geri qayıdır).
    rule = rule_for_version(version, version.organization)
    if section_id not in rule.section_order:
        raise TransitionDenied("section.unknown", params={"section": section_id})
    # Forma/uzunluq yoxlaması — ixtiyari JSON redaktoru 500 ilə kilidləyirdi (QA 2026-09-05 SYLLABUS-02/03).
    data = normalize_section_data(section_id, data or {})
    if section_id == SectionKey.WEEK.value and isinstance(data.get("rows"), list):
        # Sahib 2026-10-12: yükdə olmayan dərs növünə (məs. lab yoxdursa) saat yazılmır.
        from ..week_plan import drop_unplanned_hours

        data["rows"], _dropped = drop_unplanned_hours(data["rows"], version.plan_hours)
    if section_id == SectionKey.SELF.value:
        option = (data or {}).get("option") or ""
        if option and option not in SELFWORK_OPTIONS:
            raise TransitionDenied("self.option_not_allowed", params={"option": option})
    row = SyllabusSection.objects.select_for_update().get(version=version, section_id=section_id)
    old_data = row.data
    expected_revision = approved_edits.revision_or_conflict(expected_revision, row, SectionConflict)  # QA 12-19 H/B16
    approved_ok = approved_edits.section_ok(version, section_id, completion_report)  # QA 2026-12-19 H/B13
    # Merge, PUT deyil: göndərilməyən açar saxlanılır (bax docstring).
    merged = {**(old_data or {}), **(data or {})}
    if section_id == SectionKey.ASSESS.value:
        # SERVER kilidi (sahib 2026-09-20): bal bölgüsü universitet STANDARTIDIR,
        # müəllim seçmir.  HTTP səthi ixtiyari JSON qəbul etdiyi üçün gələn
        # `midterm`/`project` dəyərləri NƏZƏRƏ ALINMIR — həmişə standart yazılır;
        # `note`/`exam_questions` kimi mətn açarları isə birləşmə ilə qorunur.
        split = default_assess_data(version.organization, selfwork=rule.selfwork)
        merged["midterm"] = split["midterm"]
        merged["project"] = split["project"]
    if expected_revision is not None and int(expected_revision) != row.revision:
        # Audit 2026-12-09: cavabı itən autosave-in təkrarı (revision +1, məzmun artıq eyni) — yalançı 409 deyil, uğur.
        if int(expected_revision) != row.revision - 1 or merged != old_data:
            raise SectionConflict(row.revision)
        report = recompute_completion(version)
        caller.completion_percent = version.completion_percent
        return row, report
    row.data = merged
    row.revision += 1
    row.updated_by = actor.user
    row.save(update_fields=["data", "revision", "updated_by", "updated_at"])

    if version.status == SyllabusStatus.APPROVED.value and old_data != row.data:
        approved_edits.guard(version=version, section_id=section_id, was_complete=approved_ok, report=completion_report)
        approved_edits.record_approved_edit(version=version, row=row, old_data=old_data, actor=actor, request=request)

    report = recompute_completion(version)
    caller.completion_percent = version.completion_percent
    log_action(
        AuditAction.UPDATE,
        user=actor.user,
        organization=version.organization,
        obj=version,
        request=request,
        resource_type="syllabus.section",
        resource_id=f"{version.pk}:{section_id}",
        resource_repr=f"{version.label} · {section_id}",
        old_values={"revision": row.revision - 1},
        new_values={"revision": row.revision, "completion_percent": report.percent},
        changes={"section": section_id, "changed": old_data != row.data},
    )
    return row, report


#: Köçürmə borusunun yaza bildiyi YEGANƏ statuslar (bax migrasiya spesifikasiyası:
#: təkrarlar versiya kimi gəlir — sonuncusu APPROVED, əvvəlkilər ARCHIVED).
IMPORTABLE_STATUSES = (SyllabusStatus.APPROVED.value, SyllabusStatus.ARCHIVED.value)


@transaction.atomic
def import_migrated_version(
    *,
    organization,
    subject,
    approved_at,
    period=None,
    offering=None,
    program=None,
    chair_unit=None,
    author=None,
    plan_hours=None,
    section_data=None,
    major: int = 1,
    minor: int = 0,
    status: str = SyllabusStatus.APPROVED,
    note: str = "",
):
    """KÖÇÜRMƏ girişi — köhnə sistemin sillabusunu qərarı VERİLMİŞ kimi gətirir.

    ⚠️ Sahibin qərarı: köçürülən qeydlər «TƏSDİQLƏNMİŞ» statusla gəlir. SAXTA
    insan təsdiqi UYDURULMUR: ``approved_by`` NULL qalır, ``approval_source`` =
    ``migration`` damğalanır və UI təsdiqləyəni «sistem/köçürmə» kimi göstərir.
    DB ``syllabus_version_human_approval_has_approver`` check-i məhz bu istisnaya
    icazə verir (mənbə ``human`` olsa təsdiqləyən MƏCBURİDİR).

    ``period`` BOŞ ola bilər — köhnə bazada sillabusun semestri yoxdur, uydurmaq
    əvəzinə «baza sillabus» yaradılır (``docs/migration/SILLABUS_KOCURME_SPEC.md``).
    Təkrarlanan qeydlər ``major``/``minor`` ilə versiya kimi gəlir: adətən
    sonuncusu ``approved``, əvvəlkilər ``archived`` — AMMA HƏMİŞƏ YOX (mənbədə
    ``active`` bayrağı sonra sönə bilir).  Dosyenin göstəriciləri ona görə hər
    yazıdan sonra ``refresh_pointers`` ilə STATUSDAN yenidən çıxarılır.

    Bu funksiya İCAZƏ YOXLAMIR — yalnız idxal borusundan (management command)
    çağırılmalıdır; HTTP səthinə bağlanmamalıdır.
    """
    if status not in IMPORTABLE_STATUSES:
        raise TransitionDenied("import.status_not_allowed", params={"status": status})

    stamp = approved_at or timezone.now()
    syllabus, _created = Syllabus.objects.get_or_create(
        organization=organization,
        subject=subject,
        period=period,
        offering=offering,
        author=author,
        defaults={"program": program, "chair_unit": chair_unit},
    )
    version = SyllabusVersion.objects.create(
        organization=organization,
        syllabus=syllabus,
        major=major,
        minor=minor,
        status=status,
        change_kind=ChangeKind.IMPORTED,
        applies_to_period=period,
        plan_hours=dict(plan_hours or {}),
        approved_at=stamp,
        approved_by=None,
        approval_source=ApprovalSource.MIGRATION,
        locked_at=stamp,
        decided_at=stamp,
        decision_reason=note,
        archived_at=stamp if status == SyllabusStatus.ARCHIVED else None,
    )
    rows = _create_sections(version)
    if section_data:
        for row in rows:
            if row.section_id in section_data:
                row.data = section_data[row.section_id]
        SyllabusSection.objects.bulk_update([row for row in rows if row.section_id in section_data], ["data"])
    # ⚠️ ``current_version = version`` YAZILMIR.  Köçürmə bir dosyeyə birdən çox
    # pillə yazır və APPROVED pillə HƏMİŞƏ sonuncu deyil: canlı ölçmədə 44
    # dosyedə (48 quyruq versiyası) təsdiqlənmiş pillədən SONRA arxiv pilləsi
    # gəlir.  Sonuncu yazını kor-koranə göstərici etmək o dosyeləri
    # «Arxivlənib» kimi göstərərdi.  Göstərici ona görə STATUSDAN çıxarılır.
    refresh_pointers(syllabus)
    recompute_completion(version)
    return syllabus, version


__all__ = [
    "copy_from_previous",
    "BLANK_SECTION_DATA",
    "SectionConflict",
    "assess_split_is_valid",
    "blank_section_data",
    "completion_report",
    "create_draft",
    "create_next_version",
    "default_assess_data",
    "import_migrated_version",
    "open_version_for",
    "recompute_completion",
    "refresh_pointers",
    "resolve_pointer_versions",
    "save_section",
    "section_data_map",
]
