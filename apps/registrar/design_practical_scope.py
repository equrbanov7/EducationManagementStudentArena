"""Chair ownership limits the practical label (design + language chairs); never infer from student group.

Sahib 2026-11-05 (MR-198): «Praktiki məşğələ» düyməsi dil kafedralarının fənlərində də aktivdir. Dil fənlərinin
kataloq kartında kafedra çox vaxt BOŞDUR — onda açılışın RƏSMİ kafedrası (dəqiq yük sətri,
``offering_chairs.official_offering_chairs``) yoxlanılır; tələbə qrupundan/ştatdan ehtimal edilmir.
"""

from django.db.models import F, Q

#: Sahib 2026-12-05: kafedra «Dərs yükü» plan sətrində seminarı AÇIQ «Praktiki məşğələ» seçibsə — kafedra adından
#: asılı olmayaraq etiket işləyir (:func:`workload_declares_practical`). Köhnə köçürmə bayraqları (2026-11-02
#: məhdudiyyəti) isə əvvəlki kimi yalnız dizayn / dil kafedralarında.
WORKLOAD_MEMO = "_workload_practical_memo"

# Structural unit names, not role names or user-controlled subject-title substrings.
DESIGN_CHAIR_NAMES = ("Dizayn kafedrası", "Design department", "Department of Design")
LANGUAGE_CHAIR_NAMES = (
    "Xarici dillər kafedrası",
    "İngilis dili mərkəzi (Kafedra)",
    "İngilis dili və tərcümə, ingilis dili və ədəbiyyatı kafedrası",
    "İngilis dilçiliyi və ədəbiyyatı",
    "Azərbaycan dili və ədəbiyyatı kafedrası",
)
PRACTICAL_CHAIR_NAMES = DESIGN_CHAIR_NAMES + LANGUAGE_CHAIR_NAMES
MEMO = "_design_practical_label_memo"


def scope_q():
    names = Q()
    for name in PRACTICAL_CHAIR_NAMES:
        names |= Q(subject__chair_unit__name__iexact=name)
    return names & Q(
        subject__chair_unit__organization_id=F("organization_id"),
        subject__organization_id=F("organization_id"),
        subject__chair_unit__unit_type="chair",
    )


def is_design_offering(offering):
    if offering is None or not getattr(offering, "pk", None):
        return False
    if MEMO in offering.__dict__:
        return offering.__dict__[MEMO]
    from .models import CourseOffering

    if type(offering).subject.is_cached(offering) and type(offering.subject).chair_unit.is_cached(offering.subject):
        subject, chair = offering.subject, offering.subject.chair_unit
        value = bool(
            chair
            and chair.organization_id == offering.organization_id == subject.organization_id
            and chair.unit_type == "chair"
            and chair.name.casefold() in {name.casefold() for name in PRACTICAL_CHAIR_NAMES}
        )
        chairless = chair is None
    else:
        value = CourseOffering.objects.filter(
            scope_q(), pk=offering.pk, organization_id=offering.organization_id
        ).exists()
        chairless = not value and offering.subject_id and not _subject_chair_id(offering)
    if not value and chairless:
        value = _official_chair_is_practical(offering)
    offering.__dict__[MEMO] = value
    return value


def prime(offerings) -> None:
    """TOPLU memo: dizayn / dil kafedrası (:func:`_prime_design`) və yük sətrinin «praktiki» seçimi
    (:func:`_prime_workload`, sahib 2026-12-05) — sabit sayda sorğu."""
    offerings = [offering for offering in offerings if offering is not None and getattr(offering, "pk", None)]
    _prime_design(offerings)
    _prime_workload(offerings)


def _prime_workload(offerings) -> None:
    """Bayraqlı, dizayn / dil kafedrasına aid OLMAYAN açılışlar üçün :func:`workload_declares_practical` — BİR sorğu."""
    pending: dict = {}
    for offering in offerings:
        if WORKLOAD_MEMO in offering.__dict__ or not getattr(offering, "seminar_is_practical", False):
            continue
        if offering.__dict__.get(MEMO) is not False:
            continue  # dizayn / dil (True) — yük yoxlamasına ehtiyac yoxdur; həll olunmayıb — tək-tək yol
        pending.setdefault(offering.pk, []).append(offering)
    if not pending:
        return
    from django.apps import apps as django_apps

    first = next(iter(pending.values()))[0]
    keys, intensive = set(), set()
    try:
        row_model = django_apps.get_model("workload", "TeachingTaskRow")
    except LookupError:
        row_model = None
    if row_model is not None:
        subjects = {copies[0].subject_id for copies in pending.values()}
        rows = (
            row_model.objects.filter(organization_id=first.organization_id, seminar_is_practical=True)
            .filter(Q(subject_id__in=subjects) | Q(intensive_offering_id__in=list(pending)))
            .exclude(task__status="cancelled")
            .order_by()
        )
        for subject_id, period_id, group_id, intensive_id in rows.values_list(
            "subject_id", "period_id", "groups", "intensive_offering_id"
        ):
            keys.add((subject_id, period_id, group_id))
            if intensive_id:
                intensive.add(intensive_id)
    for offering_id, copies in pending.items():
        sample = copies[0]
        value = offering_id in intensive or (
            bool(sample.group_id) and (sample.subject_id, sample.period_id, sample.group_id) in keys
        )
        for offering in copies:
            offering.__dict__[WORKLOAD_MEMO] = value


def _prime_design(offerings) -> None:
    """TOPLU memo (PERF 2026-11-11): siyahının «praktiki» bayraqlı açılışları üçün :func:`is_design_offering`
    nəticəsini SABİT sayda sorğu ilə əvvəlcədən doldurur.

    «Keçilmiş dərslər» kimi siyahılarda hər seminar sətri öz açılış nüsxəsi ilə gəlirdi — kafedrası boş (dil)
    fənnin bayraqlı açılışı sətir başına 5 sorğu edirdi (EXISTS + fənnin kafedrası + rəsmi kafedranın 3 sorğusu;
    prod surətində 90 sətirdə 65 əlavə sorğu). Burada: fənn + kafedra keşdədirsə (``select_related(
    "offering__subject__chair_unit")``) kafedralı açılış sorğusuz həll olunur, kafedrasızların HAMISI üçün rəsmi
    kafedra BİR dəfə (``official_offering_chairs`` + bir ad sorğusu) oxunur. Qayda :func:`is_design_offering` ilə
    eynidir; fənn / kafedra keşdə deyilsə açılış toxunulmur (tək-tək yol işləyir)."""
    allowed = {name.casefold() for name in PRACTICAL_CHAIR_NAMES}
    chairless: dict = {}
    for offering in offerings:
        if offering is None or not getattr(offering, "pk", None) or MEMO in offering.__dict__:
            continue
        if not getattr(offering, "seminar_is_practical", False) or not offering.subject_id:
            continue
        if not type(offering).subject.is_cached(offering):
            continue
        subject = offering.subject
        if not type(subject).chair_unit.is_cached(subject):
            continue
        chair = subject.chair_unit
        if chair is None:
            chairless.setdefault(offering.pk, []).append(offering)
            continue
        offering.__dict__[MEMO] = bool(
            chair.organization_id == offering.organization_id == subject.organization_id
            and chair.unit_type == "chair"
            and chair.name.casefold() in allowed
        )
    if not chairless:
        return
    from django.apps import apps as django_apps

    from .models import CourseOffering
    from .offering_chairs import official_offering_chairs

    by_org: dict = {}
    for copies in chairless.values():
        by_org.setdefault(copies[0].organization_id, []).append(copies[0].pk)
    for organization_id, ids in by_org.items():
        chairs = official_offering_chairs(CourseOffering.objects.filter(pk__in=ids), organization_id)
        chair_ids = {str(pk) for values in chairs.values() for pk in values}
        practical_ids = set()
        if chair_ids:
            practical_ids = {
                str(pk)
                for pk, name in django_apps.get_model("organizations", "OrgUnit")
                .objects.filter(organization_id=organization_id, unit_type="chair", pk__in=chair_ids)
                .values_list("id", "name")
                if name.casefold() in allowed
            }
        for offering_id in ids:
            value = any(str(pk) in practical_ids for pk in chairs.get(offering_id, ()))
            for offering in chairless[offering_id]:
                offering.__dict__[MEMO] = value


def _subject_chair_id(offering):
    from .models import Subject

    return Subject.objects.filter(pk=offering.subject_id).values_list("chair_unit_id", flat=True).first()


def _official_chair_ids(offering) -> set:
    """Kafedrası boş fənnin açılışı üçün rəsmi kafedra(lar) — yalnız dəqiq yük sətri (ehtimalsız)."""
    from .models import CourseOffering
    from .offering_chairs import official_offering_chairs

    chairs = official_offering_chairs(CourseOffering.objects.filter(pk=offering.pk), offering.organization_id)
    return {str(pk) for pk in chairs.get(offering.pk, ())}


def _official_chair_is_practical(offering) -> bool:
    chair_ids = _official_chair_ids(offering)
    if not chair_ids:
        return False
    from django.apps import apps as django_apps

    names = (
        django_apps.get_model("organizations", "OrgUnit")
        .objects.filter(organization_id=offering.organization_id, unit_type="chair", pk__in=chair_ids)
        .values_list("name", flat=True)
    )
    allowed = {name.casefold() for name in PRACTICAL_CHAIR_NAMES}
    return any(name.casefold() in allowed for name in names)


def workload_declares_practical(offering) -> bool:
    """Açılışın yük sətri (fənn + semestr + qrup; intensiv — öz sətri) «Praktiki məşğələ» seçilibmi.

    Yalnız bayraqlı açılış üçün çağırılır (``offering_is_practical``) — adi açılışa sorğu əlavə olunmur. Nəticə
    nüsxədə və request memo-sunda (açılış başına BİR sorğu) saxlanılır. Model ``get_model`` ilə: registrar →
    workload Python importu yaranmır (modul-sərhəd qapısı)."""
    if offering is None or not getattr(offering, "pk", None):
        return False
    if WORKLOAD_MEMO in offering.__dict__:
        return offering.__dict__[WORKLOAD_MEMO]
    from . import read_memo

    memo = read_memo.bucket("workload_practical_offerings")
    if memo is not None and offering.pk in memo:
        value = memo[offering.pk]
    else:
        value = _workload_row_is_practical(offering)
        if memo is not None:
            memo[offering.pk] = value
    offering.__dict__[WORKLOAD_MEMO] = value
    return value


def _workload_row_is_practical(offering) -> bool:
    from django.apps import apps as django_apps

    try:
        row_model = django_apps.get_model("workload", "TeachingTaskRow")
    except LookupError:
        return False
    match = Q(intensive_offering_id=offering.pk)
    if offering.group_id and offering.subject_id and offering.period_id:
        match |= Q(subject_id=offering.subject_id, period_id=offering.period_id, groups=offering.group_id)
    return (
        row_model.objects.filter(match, organization_id=offering.organization_id, seminar_is_practical=True)
        .exclude(task__status="cancelled")
        .exists()
    )
