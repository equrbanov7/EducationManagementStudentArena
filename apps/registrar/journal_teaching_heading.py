"""Read-only heading projection: current teaching share and retained journal history."""

from django.utils import timezone
from django.utils.translation import gettext

from core.group_identity import canonical_aliases

from .journal_assignment_sources import teacher_journal_group_hours
from .models import Lesson
from .practical_label import kind_choices

_PLAN_MEMO = "_ems_teacher_plans"


def current_plan(offering, user):
    """Müəllimin bu jurnaldakı CARİ planı (başlıqdakı rəqəm) — həmişə təzə oxunur, nəticə jurnal obyektində qalır."""
    plans = _read_plans(offering, user)
    if not hasattr(offering, _PLAN_MEMO):
        setattr(offering, _PLAN_MEMO, {})
    getattr(offering, _PLAN_MEMO)[user.pk] = plans
    return plans[0]


def teacher_plans(offering, user):
    """``(jurnal planı, bir alt qrupun planı)`` — növ üzrə saat həddi üçün. Eyni sorğuda başlıq artıq oxuyubsa
    (:func:`current_plan`), həmin nəticə götürülür: hədd ilə başlıq eyni rəqəmdir və əlavə sorğu yoxdur."""
    if user.pk not in getattr(offering, _PLAN_MEMO, {}):
        current_plan(offering, user)
    return getattr(offering, _PLAN_MEMO)[user.pk]


def _read_plans(offering, user):
    from .language_cohort_journal import hours_for_offering, teacher_assignments

    if (None, None, offering.pk) in teacher_assignments(organization=offering.organization, teacher_id=user.pk):
        hours = hours_for_offering(offering)
        return hours, hours
    plans, single = teacher_journal_group_hours(organization=offering.organization, teacher_id=user.pk)
    key = (None, None, offering.pk)
    if key not in plans:
        group = offering.group if offering.group_id else None
        group_id = canonical_aliases([group]).get(group.pk, group).pk if group is not None else None
        key = (offering.subject_id, offering.period_id, group_id)
    return plans.get(key, {}), single.get(key, {})


def _lessons(offering):
    return list(
        Lesson.objects.filter(organization_id=offering.organization_id, offering=offering)
        .select_related("instructor")
        .only(
            "kind",
            "hours",
            "date",
            "lab_group",
            "seminar_group",
            "is_passive",
            "instructor__first_name",
            "instructor__last_name",
            "instructor__username",
        )
    )


def summarize(offering, *, personal_actor=None, scope=None, joint_plan=True):
    """``joint_plan`` — ortaq jurnalın (:mod:`.journal_joint_teachers`) tam görünüşündə plan = yük paylarının cəmi;
    ``False`` yalnız «+ Yeni dərs» jurnal həddi üçündür (``hours_cap_error`` — hədd dəyişmir)."""
    from .journal_joint_teachers import apply_joint_plan, joint_teachers, strip_teachers
    from .lab_groups import is_split

    lessons = _lessons(offering)
    # «Passiv» dərs (sahib 2026-11-14): keçirilmiş / planlı saata, həddə düşmür — başlıqda ayrıca «Passiv: N saat».
    passive = [lesson for lesson in lessons if lesson.is_passive]
    lessons = [lesson for lesson in lessons if not lesson.is_passive]
    plan = current_plan(offering, personal_actor) if personal_actor is not None else None
    allowed = set(plan) if plan else (getattr(scope, "kinds", None) if personal_actor is not None else None)
    permitted = [lesson for lesson in lessons if scope is None or scope.allows_lesson(lesson)]
    visible = [lesson for lesson in permitted if allowed is None or lesson.kind in allowed]
    if personal_actor is not None and plan:
        visible = own_lessons(offering, lessons, personal_actor, plan, scope)
    result = _summary(
        offering,
        visible,
        total=sum(plan.values()) if plan else (None if personal_actor else offering.lesson_hours),
        # Fənnin (tələbə başına) saatı: Lab-1 və Lab-2 toplanmır; müəllimin şəxsi planı isə hər iki qrupu sayır.
        per_student=personal_actor is None,
    )
    result["personal"] = personal_actor is not None
    # Cari journal sahibinə təhvil verildikdən sonra əsas başlıq cari sahibin
    # adını göstərsin. Keçmiş dərslərin real müəllifləri ayrıca tarixçədə qalır.
    if personal_actor is not None and plan:
        current_name = (personal_actor.get_full_name() or "").strip() or personal_actor.username
        unknown = gettext("Müəllifi göstərilməyən tarixçə")
        for row in result["kinds"]:
            if row["kind"] in plan:
                # Müəllifsiz köhnə dərs heç vaxt cari sahibə yazılmır — işarə qalır.
                row["teachers"] = [current_name] + [name for name in row["teachers"] if name == unknown]
    today = timezone.localdate()
    result["passive_total"] = sum(
        int(lesson.hours or 0)
        for lesson in passive
        if (scope is None or scope.allows_lesson(lesson))
        and (allowed is None or lesson.kind in allowed)
        and (lesson.date is None or lesson.date <= today)
    )
    if plan:
        by_kind = {row["kind"]: row for row in result["kinds"]}
        for kind, hours in plan.items():
            row = by_kind.get(kind)
            if row is None:
                row = {"kind": kind, "label": dict(kind_choices(offering)).get(kind, kind), "held": 0, "teachers": []}
                result["kinds"].append(row)
            row["planned"] = hours
        result["kinds"].sort(key=lambda row: ("lecture", "seminar", "lab").index(row["kind"]))
    joint = joint_teachers(offering, lessons) if joint_plan else []
    if personal_actor is None and joint_plan and joint and not any(is_split(lesson) for lesson in visible):
        apply_joint_plan(offering, result, joint, visible)
    result["joint_teachers"] = strip_teachers(offering, joint)
    _split_parts(offering, result["kinds"], visible)
    if personal_actor is None and joint_plan:
        # Yalnız başlıq üçün — «+ Yeni dərs» həddi (``joint_plan=False``) növ planını oxumur, əlavə sorğu lazım deyil.
        _attach_official_plan(offering, result["kinds"])
        result["groups"] = _groups_total(offering, result["kinds"])
    if personal_actor is not None:
        result["history"] = _summary(offering, permitted, total=None)
        result["others"] = _other_shares(offering, plan, lessons) if plan else []
    if personal_actor is not None and not result["held_total"]:
        from .journal_prior_history_badge import available

        result["prior_history_available"] = offering.pk in available(
            personal_actor,
            [offering],
            organization=offering.organization,
            kinds={offering.pk: allowed},
            enrollment_ids={offering.pk: getattr(scope, "enrollment_ids", None)},
        )
    return result


def own_share_cap(offering, teacher):
    """«+ Yeni dərs» saat həddi üçün müəllimin ÖZ payı (``total`` / ``scheduled_total`` / ``remaining``) və ya ``None``.

    MR-000981 (2026-12-01, 236 SBİO / 236 KE «Azərbaycan dilində işgüzar və akademik kommunikasiya»): iki müəllim
    bir jurnalda hər biri öz payını keçir (yük: 45 + 45 saat, dərslər alt qrupsuz). Hədd jurnalın BÜTÜN dərslərini
    bir plana (45) sayırdı — «44 / 45», müəllimin öz payı isə ~26 / 45 idi və yeni dərs açılmırdı.

    Həmkar varsa (şəxsi başlıqla — MR-000879 — EYNİ tərif, :func:`_co_teacher_kinds`) yalnız bu müəllimin öz dərsləri
    (dərsin müəllimi üzrə; müəllifsiz köhnə dərslər də ona sayılır) onun öz planına qarşı sayılır. Müəllimin planı
    yoxdursa və ya jurnalda həmkar yoxdursa ``None`` — çağıran jurnalın ümumi həddini işlədir (tək müəllim, RİM)."""
    if getattr(teacher, "pk", None) is None:
        return None
    plan = current_plan(offering, teacher)
    if not plan:
        return None
    lessons = [lesson for lesson in _lessons(offering) if not lesson.is_passive and lesson.kind in plan]
    co_kinds = _co_teacher_kinds(offering, lessons, plan, teacher)
    if not co_kinds:
        return None
    mine = _without_co_teachers(lessons, co_kinds, share_rows(offering, teacher))
    result = _summary(offering, mine, total=sum(plan.values()))
    result["personal"] = True
    return result


def share_rows(offering, teacher):
    """Müəllimin bölünmüş jurnaldakı payının sətir id-ləri (``frozenset`` mətn) və ya ``None``.

    MR-001698 (2026-12-14, 935 BM): «+ Yeni dərs» göstəricisi / həddi həmkarın ORTAQ dərslərini (pay əhatəsindən
    əvvəl bütün qrupa keçilən, müəllimin öz tələbələrinə qeyd yazılan) saymırdı — başlıqda «Aytac 67 / 75», modalda
    «37 / 75». Başlıqla (:func:`own_lessons`) eyni sayım üçün payın sətirləri ötürülür. ``teacher`` yalnız ``pk``."""
    from .journal_shares import active_shares

    teacher_id = getattr(teacher, "pk", None)
    share = next((share for share in active_shares(offering) if share.teacher_id == teacher_id), None)
    return (share.enrollment_id_set or None) if share is not None else None


def own_lessons(offering, lessons, actor, plan, scope):
    """Müəllimin ŞƏXSİ başlığına sayılan dərslər: əhatədəki, planındakı növlər, həmkarların dərsləri çıxmaqla
    (:func:`_co_teacher_kinds`). Ortaq jurnalın tam görünüşündəki hər müəllim sayı da bununla hesablanır."""
    visible = [lesson for lesson in lessons if (scope is None or scope.allows_lesson(lesson)) and lesson.kind in plan]
    co_kinds = _co_teacher_kinds(offering, visible, plan, actor)
    return _without_co_teachers(visible, co_kinds, getattr(scope, "enrollment_ids", None))


def self_teacher(lesson_teacher, user):
    """``hours_cap_error(teacher=…)`` üçün: dərs aktorun ÖZ adına açılırsa aktor, başqasının adına (RİM, sahibin
    həmkar üçün açdığı dərs) — ``None``, yəni jurnalın ümumi həddi (köhnə davranış)."""
    pk = getattr(lesson_teacher, "pk", None)
    return user if pk is not None and pk == getattr(user, "pk", None) else None


def _co_teacher_kinds(offering, lessons, plan, actor) -> dict:
    """MR-000879 (2026-11-27, 435 R ing / 935 BM): bir jurnalda EYNİ növü iki müəllim öz tələbələrinə ayrıca keçir
    (hər birinin öz yük sətri var, məs. 105 + 105). Şəxsi başlıq yalnız öz dərslərini saymalıdır — əks halda
    «149 / 105 — hədd keçilib» və öz planı alt qruplara bölünürdü («75 / 52»).

    Həmkar = dərsin müəllimi HAZIRDA bu jurnalın həmin növünə öz planı olan başqa müəllimdir; cavab
    ``{həmkar_id: ortaq növlər}``. Təhvildən sonra köhnə müəllimin (cari planı yoxdur) və müəllifsiz köhnə dərslər
    əvvəlki kimi cari sahibin başlığında qalır."""
    others = {
        lesson.instructor_id
        for lesson in lessons
        if lesson.instructor_id and lesson.instructor_id != actor.pk and lesson.kind in plan
    }
    co_kinds = {}
    for teacher_id in others:
        kinds = set(teacher_plans(offering, _Teacher(teacher_id))[0]) & set(plan)
        if kinds:
            co_kinds[teacher_id] = kinds
    return co_kinds


def _without_co_teachers(lessons, co_kinds, enrollment_ids=None):
    """Həmkarların (:func:`_co_teacher_kinds`) dərsləri çıxır.

    MR-000902 (935 BM / 935 BM ing): iki müəllim EYNİ dərs sütununda öz tələbələrini yazır — dərsin «müəllimi» yalnız
    biridir. Həmkarın dərsində aktorun ÖZ tələbələrinin (pay əhatəsi, ``enrollment_ids``) qeydi varsa, o dərs aktorun
    da dərsidir. ``enrollment_ids`` yoxdursa — yalnız dərsin müəllimi üzrə."""
    if not co_kinds:
        return lessons
    # Alt qrupu işarələnmiş dərs (seminar/lab qrupu) həmkarın öz alt qrupunundur — köhnə sistemdən gələn qeydlər
    # orada aktorun tələbələrinə də yazılıb (435 R ing), ona görə yalnız işarəsiz ORTAQ sütunlar yoxlanır.
    foreign = [
        lesson
        for lesson in lessons
        if lesson.kind in co_kinds.get(lesson.instructor_id, ())
        and not getattr(lesson, "seminar_group", None)
        and not getattr(lesson, "lab_group", None)
    ]
    marked = _lessons_with_own_marks(foreign, enrollment_ids)
    return [
        lesson for lesson in lessons if lesson.kind not in co_kinds.get(lesson.instructor_id, ()) or lesson.pk in marked
    ]


def _lessons_with_own_marks(lessons, enrollment_ids) -> set:
    """Həmkarın dərslərindən aktorun öz tələbələrinə (pay əhatəsi) qeyd yazılanlar — bir sorğu. Pay yoxdursa boş."""
    if not lessons or not enrollment_ids:
        return set()
    from .models import LessonMark

    return set(
        LessonMark.objects.filter(lesson__in=[lesson.pk for lesson in lessons], enrollment_id__in=enrollment_ids)
        .values_list("lesson_id", flat=True)
        .distinct()
    )


class _Teacher:
    """``current_plan`` yalnız ``pk`` oxuyur — həmkarın istifadəçi sətrini ayrıca yükləmək lazım deyil."""

    def __init__(self, pk):
        self.pk = pk


def _split_parts(offering, kinds, lessons):
    """Sahib 2026-11-12 (135 TSPX): seminar alt qruplara / lab qruplarına bölünürsə, başlıqda hər biri ayrıca
    görünsün — «Seminar · 135TSPX-1 · 18 / 30», «Seminar · 135TSPX-2 · 14 / 30». Planlı saat bərabər bölünür.

    MR-001015 (2026-12-01, 234 BİO az «Mikrobiologiya»): bölgüdən ƏVVƏL bütün qrupla keçirilmiş (alt qrupsuz) eyni
    növ dərs hər alt qrupun tələbəsi üçün keçirilib — o, HƏR hissəyə sayılır (hissə = ortaq + öz). Cəmlər dəyişmir."""
    from . import lab_groups, seminar_groups

    today = timezone.localdate()
    fields = {"seminar": ("seminar_group", seminar_groups.label), "lab": ("lab_group", lab_groups.label)}
    for row in kinds:
        spec = fields.get(row["kind"])
        if spec is None:
            continue
        field, label = spec
        held: dict = {}
        shared = 0
        ahead: dict = {}  # gələcək tarixli dərslər: «keçirilib»ə düşmür, «qalan»dan çıxılır
        for lesson in lessons:
            if lesson.kind != row["kind"]:
                continue
            future = lesson.date is not None and lesson.date > today
            hours = 0 if future else int(lesson.hours or 0)
            number = getattr(lesson, field, None)
            if future:
                ahead[number] = ahead.get(number, 0) + int(lesson.hours or 0)
            if number:
                held[number] = held.get(number, 0) + hours
            elif not getattr(lesson, "lab_group", None) and not getattr(lesson, "seminar_group", None):
                shared += hours  # bütün qrupla keçirilib (``lab_groups.per_student_hours`` ilə eyni «ortaq» tərifi)
        if len(held) < 2:
            continue
        planned = row.get("planned")
        share = int(planned) // len(held) if planned else None
        row["parts"] = [
            {
                "label": label(number, offering),
                "held": shared + hours,
                "planned": share,
                "ahead": ahead.get(None, 0) + ahead.get(number, 0),
            }
            for number, hours in sorted(held.items())
        ]


def _attach_official_plan(offering, kinds):
    """MR-001342 (2026-12-09, 235 EKO «Biosfer və onun mühafizəsi»): tam görünüşdə (RİM, rəhbərlik) növ çipi yalnız
    keçirilmiş saatı göstərirdi — «Mühazirə · 34 saat / Seminar · 24 saat», yük isə 45 + 30 idi. Rəqəm yük kimi
    oxunur və səhv nəticəyə gətirirdi. İndi planı olmayan çipə fənnin rəsmi (bir qrup) saatı yazılır:
    «Mühazirə · keçirilib 34 / 45 saat». Ortaq jurnalın planı (:func:`apply_joint_plan`) toxunulmur. Bölünmüş
    seminar / lab hissələri tələbə başına sayıldığı üçün hər hissənin planı növün tam (bir qrup) planıdır."""
    from .lesson_hours_cap import planned_kind_hours

    # plan_hours_for_offering-in >0 növləri; açılışda keşlənir (dərs modalı da eyni hesabı oxuyur).
    official = planned_kind_hours(offering)
    if not official:
        return
    by_kind = {row["kind"]: row for row in kinds}
    labels = dict(kind_choices(offering))
    for kind, hours in official.items():
        row = by_kind.get(kind)
        if row is None:
            row = {"kind": kind, "label": labels.get(kind, kind), "held": 0, "teachers": []}
            kinds.append(row)
        if row.get("planned"):
            continue
        row["planned"] = hours
        for part in row.get("parts") or []:
            if not part.get("planned"):
                part["planned"] = hours
    kinds.sort(key=lambda row: {"lecture": 0, "seminar": 1, "lab": 2}.get(row["kind"], 9))


def _groups_total(offering, kinds):
    """Sahib 2026-12-15 (234 BİO az): çiplər 30 + 30 + 30 = 90 idi, sətir isə «50 / 60 · qalan 10» — 60 BİR TƏLƏBƏNİN
    saatıdır (Lab-1 və Lab-2 paraleldir). Bölünmüş jurnalda çiplərin cəmi də ayrıca göstərilir. Hissə və ya növ
    plansızdırsa, yaxud hansısa alt qrupun hələ dərsi (çipi) yoxdursa ``None`` — yarımçıq cəm yazılmır. «Qalan» hər
    qrup üçün ayrıca hesablanır: bir qrupun artıq saatı başqasının qalan saatını örtmür."""
    from . import lab_groups, seminar_groups

    if not any(row.get("parts") for row in kinds):
        return None
    for row in kinds:
        source = {"seminar": seminar_groups, "lab": lab_groups}.get(row["kind"])
        groups = source.offering_groups(offering) if source is not None else []
        if len(groups) > 1 and len(row.get("parts") or []) < len(groups):
            return None
    cells = [cell for row in kinds for cell in (row.get("parts") or [row])]
    if not all(cell.get("planned") for cell in cells):
        return None
    held, total = (sum(int(cell[key] or 0) for cell in cells) for key in ("held", "planned"))
    remaining = sum(
        max(0, int(cell["planned"]) - int(cell["held"] or 0) - int(cell.get("ahead") or 0)) for cell in cells
    )
    return {"held": held, "total": total, "remaining": remaining}


def _other_shares(offering, plan, lessons):
    """Sahib 2026-11-09: bölünmüş jurnalda mühazirəçi seminarın (və əksinə) KİMƏ təyin olunduğunu görsün.

    Fənnin rəsmi (bir qrup) planında olub bu müəllimin payına düşməyən növlər — yalnız OXU üçün başlıq çipi:
    növ, qrupun planlı saatı, keçirilmiş saat və pay sahibinin adı (``JournalShare``; pay yoxdursa dərsi
    aparan müəllim). Cəmlərə (``total`` / ``held_total``) qatılmır — onlar müəllimin öz payıdır.
    """
    from .journal_shares import active_shares
    from .plan_hours import plan_hours_for_offering

    official = {kind: int(hours) for kind, hours in plan_hours_for_offering(offering).items() if int(hours or 0)}
    missing = [kind for kind in ("lecture", "seminar", "lab") if kind in official and kind not in plan]
    if not missing:
        return []
    today = timezone.localdate()
    labels = dict(kind_choices(offering))
    rows = []
    for kind in missing:
        names = {}
        for share in active_shares(offering):
            if kind in (share.kinds or []) and share.teacher_id and share.teacher:
                names[share.teacher_id] = share.teacher.get_full_name().strip() or share.teacher.username
        held = 0
        for lesson in lessons:
            if lesson.kind != kind:
                continue
            if lesson.date is None or lesson.date <= today:
                held += int(lesson.hours or 0)
            if not names and lesson.instructor is not None:
                names[lesson.instructor_id] = lesson.instructor.get_full_name().strip() or lesson.instructor.username
        rows.append(
            {
                "kind": kind,
                "label": labels.get(kind, kind),
                "planned": official[kind],
                "held": held,
                "teachers": list(names.values()),
            }
        )
    return rows


def _summary(offering, lessons, *, total, per_student=False):
    from .lab_groups import is_split, per_student_hours

    today = timezone.localdate()
    labels = dict(kind_choices(offering))
    by_kind, scheduled_total = {}, 0
    for lesson in lessons:
        row = by_kind.setdefault(lesson.kind, {"held": 0, "ahead": 0, "teachers": {}})
        hours = int(lesson.hours or 0)
        scheduled_total += hours
        if lesson.date is None or lesson.date <= today:
            row["held"] += hours
        else:
            row["ahead"] += hours
        # Ownership and data-entry authorship never prove who actually taught an anonymous lesson.
        teacher = lesson.instructor
        name = (
            (teacher.get_full_name().strip() or teacher.username)
            if teacher
            else gettext("Müəllifi göstərilməyən tarixçə")
        )
        row["teachers"][teacher.pk if teacher else None] = name
    kinds = [
        {
            "kind": kind,
            "label": labels.get(kind, kind),
            "held": data["held"],
            "ahead": data["ahead"],
            "teachers": list(data["teachers"].values()),
        }
        for kind, data in by_kind.items()
    ]
    kinds.sort(key=lambda row: {"lecture": 0, "seminar": 1, "lab": 2}.get(row["kind"], 9))
    held_total = sum(row["held"] for row in kinds)
    if per_student and any(is_split(lesson) for lesson in lessons):
        # Lab qrupları / seminar alt qrupları (sahib 2026-11-06/07): tələbə yalnız öz qrupunun dərsindədir.
        held_lessons = [lesson for lesson in lessons if lesson.date is None or lesson.date <= today]
        scheduled_total = per_student_hours(lessons)
        held_total = per_student_hours(held_lessons)
        for row in kinds:
            row["held"] = per_student_hours([lesson for lesson in held_lessons if lesson.kind == row["kind"]])
    total = int(total or 0)
    return {
        "kinds": kinds,
        "held_total": held_total,
        "scheduled_total": scheduled_total,
        "total": total,
        "remaining": max(0, total - scheduled_total) if total else None,
        "over": bool(total and scheduled_total > total),
        "completed": bool(total and held_total >= total),
    }
