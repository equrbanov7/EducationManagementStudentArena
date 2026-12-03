"""Toplu (batch) primitivlər — yekun/jurnal səthlərində N+1-in qarşısını alır.

``finals.compute_final_result`` və ``gradebook.entry_score_for`` TƏK sətir üçün
yazılıb: hər çağırışda komponentləri, komponent ballarını, sərbəst iş sayğacını,
``FinalGrade``/``ResitRecord`` sətrini, davamiyyət həddini və idmançı istisnasını
AYRICA sorğulayır.  Roster səthləri (müəllim jurnalı, transkript, «Nəticələrim»,
«Ümumi tədris məlumatı») isə həmin funksiyaları DÖNGÜDƏ çağırır — 555 yazılışlı
açılışda bu, 10 000-dən çox sorğu deməkdir (2026-09-02 performans ölçməsi).

Bu modul həmin sorğuları BİR dəfə, sabit sayda (≈11) edir və nəticəni sətir-sətir
paylayır.  Riyaziyyat BURADA TƏKRAR YAZILMIR — dəyərlər eyni funksiyalara
arqument kimi ötürülür, yəni nəticə bayt-bayt eynidir (bax
``apps/registrar/tests/test_finals_batch.py`` — hər sətri toplu və tək-sətir
yolu ilə hesablayıb müqayisə edir).

⚠️ YAZI YOLLARINDA İŞLƏTMƏYİN.  Toplu dəst sorğunun ƏVVƏLİNDƏ oxunur; eyni
tranzaksiyada bal dəyişən yollar (``finals.set_exam_score`` → ``evaluate_resit``)
köhnə dəyəri görməsin deyə batch OLMADAN çağırılır (``compute_final_result``-un
batch-siz davranışı dəyişməyib).
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Mapping
from functools import partial

from django.db.models import F

from apps.registrar import activity_kinds, entry_standard, exam_eligibility, part_time, read_memo, selfwork_points
from apps.registrar.models import (
    AssessmentComponent,
    ComponentKind,
    ComponentScore,
    FinalGrade,
    LessonMark,
    ResitRecord,
    StudentAcademicRecord,
)

#: ``gradebook._DEFAULT_ABSENCE_LIMIT`` ilə eyni dəyər — dövri importdan
#: qaçmaq üçün burada təkrarlanır (``gradebook`` bu modulu import edir).
DEFAULT_ABSENCE_LIMIT = 25


def absence_limit_percent_map(offerings) -> dict:
    """``(organization_id, group_id)`` → qayıb həddi (%) — **tək sorğu**.

    :func:`gradebook.absence_limit_percent_for`-un toplu güzgüsü: o, qrupun
    İLK akademik qeydinin proqramına baxır (``.first()`` sıralanmamış queryset-də
    ``pk`` ilə sıralayır — burada da eyni sıra saxlanılır).
    """
    keys = {(o.organization_id, o.group_id) for o in offerings if getattr(o, "group_id", None)}
    if not keys:
        return {}
    rows = (
        StudentAcademicRecord.objects.filter(
            organization_id__in={k[0] for k in keys}, group_id__in={k[1] for k in keys}
        )
        .select_related("program")
        .order_by("pk")
    )
    result: dict = {}
    for record in rows:
        key = (record.organization_id, record.group_id)
        if key in keys and key not in result:
            result[key] = record.program.absence_limit_percent if record.program else DEFAULT_ABSENCE_LIMIT
    return result


class FinalsBatch:
    """Bir roster (yazılış siyahısı) üçün əvvəlcədən oxunmuş xəritələr.

    :meth:`entry_kwargs` → ``gradebook.entry_score_for``-un ``components`` /
    ``component_scores`` / ``selfwork_points`` (sərbəst iş BALI — kanonik
    :mod:`apps.registrar.selfwork_points` qaydası) / ``marks`` arqumentləri;
    qalan metodlar ``finals.compute_final_result``-un sətir-sətir sorğularını
    əvəz edir.  ``with_finals=False`` olduqda yalnız giriş balı hissəsi yüklənir
    (jurnal qridi və «Yekun» tab-ı onsuz da donma/istisna dəstini özü qurur).

    MIDTERM REJİMİ (2026/2027-dən, :mod:`apps.registrar.entry_standard`): hər açılışın
    rejimi (``midterm_by_offering``) komponent sorğusunun ÖZÜNDƏN (dövr sahələri JOIN-lə)
    və ya keşlənmiş dövr/təşkilatdan oxunur — əlavə sorğu yoxdur.  Midterm açılışında
    :meth:`entry_kwargs` davamiyyət girişlərini də (buraxılış qərarının saatı / həddi /
    istisnası) ``rule`` kimi ötürür: ``with_finals=True``-da hazır xəritələrdən, yalnız giriş
    balı dəstində isə çağıranın :meth:`provide_attendance` ilə verdiyi dəyərlərdən (verməyibsə
    — Midterm açılışları üçün BİR dəfə toplu oxunur).

    YENİ QAYDA (sahib 2026-10-10): RİM bayraqları (``flags``) dəst qurulanda BİR dəfə oxunur; açılışın
    seminar/lab maskası (``activity_bits``, 5 + 5 aktivlik) komponent sorğusunun ÖZÜNDƏN gəlir, komponenti
    olmayan Midterm açılışları üçün isə yalnız lazım olanda hamısına TƏK sorğu (``pending_bits``).
    Sərbəst iş sayılmayan (söndürülmüş) Midterm açılışlarının sərbəst iş cəmi ümumiyyətlə oxunmur.

    QİYABİ (sahib 2026-12-03): fəallığın minimum qiymət sayı qiyabi tələbədə 1-dir — əlamət yalnız 1 qiymətli tələbə
    olanda dəstin BÜTÜN tələbələri üçün TƏK sorğu ilə oxunur (``pending_part_time``, :mod:`apps.registrar.part_time`).
    """

    __slots__ = (
        "components_by_offering",
        "scores_by_enrollment",
        "selfwork_points",
        "marks_by_enrollment",
        "final_grades",
        "resits",
        "frozen_ids",
        "hours_map",
        "exempt_student_ids",
        "limit_percent_by_group",
        "limit_percent_by_student",
        "with_finals",
        "midterm_by_offering",
        "enrollments",
        "attendance_ready",
        "attendance_provided",
        "flags",
        "activity_bits",
        "pending_bits",
        "level_absence_counts",
        "level_absence_hours",
        "pending_part_time",
    )

    def __init__(self, **kwargs):
        for name in self.__slots__:
            setattr(self, name, kwargs.get(name))

    # ── Giriş balı ───────────────────────────────────────────────────────────

    def entry_kwargs(self, enrollment) -> dict:
        """``gradebook.entry_score_for`` üçün hazır (sorğusuz) arqumentlər."""
        offering_id = enrollment.offering_id
        kwargs = {
            "components": self.components_by_offering.get(offering_id, []),
            "component_scores": self.scores_by_enrollment.get(enrollment.id, []),
            "selfwork_points": self.selfwork_points.get((enrollment.id, offering_id), 0),
            "rule": self.rule_for(enrollment),
        }
        if self.level_absence_counts and enrollment.pk in self.level_absence_counts:
            kwargs["absence_count"] = self.level_absence_counts[enrollment.pk]
            kwargs["absence_hours"] = self.level_absence_hours[enrollment.pk]
        if self.marks_by_enrollment is not None:
            kwargs["marks"] = self.marks_by_enrollment.get(enrollment.id, [])
        return kwargs

    # ── Giriş balı standartı (Midterm rejimi) ────────────────────────────────

    def is_midterm(self, offering) -> bool:
        flag = self.midterm_by_offering.get(offering.id)
        if flag is None:  # dəstdə olmayan açılış — kanonik tək yol
            flag = self.midterm_by_offering[offering.id] = entry_standard.offering_is_midterm(offering)
        return flag

    def rule_for(self, enrollment):
        """Açılışın rejimi + (Midterm-də) buraxılış qərarının İŞLƏTDİYİ davamiyyət girişləri."""
        offering = enrollment.offering
        if not self.is_midterm(offering) and enrollment.pk not in (self.level_absence_counts or {}):
            return entry_standard.LEGACY
        if not self.attendance_ready:
            self._load_attendance()
        return entry_standard.EntryRule(
            midterm=True,
            lesson_hours=exam_eligibility.lesson_hours_for(offering, hours_map=self.hours_map),
            limit_percent=self.limit_percent_for_enrollment(enrollment),
            exempt=self.exempt_for(enrollment),
            activity_bits=self.activity_bits_for(offering.id),
            flags=self.flags,
            part_time=self.part_time_for(enrollment),
        )

    def part_time_for(self, enrollment):
        """Tələbə qiyabidirmi — tənbəl toplu çağırış (ilk ehtiyacda dəstin bütün tələbələri üçün TƏK sorğu)."""
        if self.pending_part_time is None:
            self.pending_part_time = part_time.PendingPartTime.for_enrollments(self.enrollments)
        if not self.pending_part_time.covers(enrollment.organization_id, enrollment.student_id):
            return partial(part_time.student_is_part_time, enrollment)  # dəstdə olmayan sətir — tək-sətir yolu
        return self.pending_part_time.lazy(enrollment.student_id)

    def activity_bits_for(self, offering_id):
        """Açılışın seminar/lab maskası: hazır ədəd, tənbəl toplu çağırış və ya ``None`` (tək-sətir yolu oxuyur)."""
        bits = (self.activity_bits or {}).get(offering_id)
        if bits is None and self.pending_bits is not None:
            return self.pending_bits.lazy(offering_id)
        return bits

    def activity_split_for(self, offering) -> bool:
        """Bu açılışda 5 + 5 aktivlik qaydası tətbiq olunurmu (başlıq/sütun qərarı üçün)."""
        if not (self.flags and self.flags.activity_split and self.is_midterm(offering)):
            return False
        bits = self.activity_bits_for(offering.id)
        return activity_kinds.splits(bits if bits is not None else activity_kinds.bits_for_offering(offering))

    def provide_attendance(self, *, hours_map=None, limits=None, exempt_ids=None) -> None:
        """Çağıranın buraxılış qərarında ONSUZ DA işlətdiyi girişlər — giriş balının davamiyyəti
        EYNİ dəyərlərdən çıxsın və sorğu olmasın.

        ``hours_map`` — ``offering_id → saat`` (``lesson_hours_map`` nəticəsi və ya
        ``{offering.id: lesson_hours_for(...)}``); ``limits`` — ``student_id → faiz`` (və ya
        ``absence_limit.RowLimit``) xəritəsi, ya da bir tələbəlik səthdə tək faiz; ``exempt_ids`` —
        idmançı ``student_id`` dəsti, ya da tək tələbəlik səthdə ``bool``.  Verilməyən hissə
        lazım olanda toplu oxunur (:meth:`_load_attendance`)."""
        student_ids = {e.student_id for e in self.enrollments or ()}
        provided = set(self.attendance_provided or ())
        if hours_map is not None:
            self.hours_map = dict(hours_map)
            provided.add("hours")
        if isinstance(limits, Mapping):
            self.limit_percent_by_student = {sid: getattr(v, "percent", v) for sid, v in limits.items()}
            provided.add("limits")
        elif limits is not None:
            self.limit_percent_by_student = {sid: int(limits) for sid in student_ids}
            provided.add("limits")
        if isinstance(exempt_ids, bool):
            exempt_ids = student_ids if exempt_ids else ()
        if exempt_ids is not None:
            self.exempt_student_ids = frozenset(exempt_ids)
            provided.add("exempt")
        self.attendance_provided = provided
        self.attendance_ready = bool(self.with_finals) or provided >= _ATTENDANCE_PARTS

    def _load_attendance(self) -> None:
        """Yalnız giriş balı dəstində Midterm açılışı var, çağıran girişləri verməyib → TOPLU oxu
        (``with_finals=True`` ilə EYNİ mənbələr, yalnız Midterm açılışlarının sətirləri üçün)."""
        provided = self.attendance_provided or set()
        rows = [
            e
            for e in self.enrollments or ()
            if self.midterm_by_offering.get(e.offering_id) or e.pk in (self.level_absence_counts or {})
        ]
        if "hours" not in provided:
            missing = {e.offering_id for e in rows if not (e.offering.lesson_hours or 0) > 0}
            self.hours_map = exam_eligibility.lesson_hours_map(list(missing)) if missing else {}
        if "limits" not in provided:
            self.limit_percent_by_student = _student_limits(rows)
        if "exempt" not in provided:
            self.exempt_student_ids = _exempt_ids(rows)
        self.attendance_ready = True

    # ── Yekun sətri ──────────────────────────────────────────────────────────

    def final_grade_for(self, enrollment):
        return self.final_grades.get(enrollment.id)

    def resit_for(self, enrollment):
        return self.resits.get(enrollment.id)

    def frozen_for(self, offering) -> bool:
        return offering.id in self.frozen_ids

    def exempt_for(self, enrollment) -> bool:
        return enrollment.student_id in (self.exempt_student_ids or ())

    def limit_percent_for(self, offering) -> int:
        """Açılış-səviyyəli (qrupun ilk qeydi) hədd — yalnız başlıq/etiket üçün qalır."""
        if self.limit_percent_by_group is None:
            self.limit_percent_by_group = absence_limit_percent_map(e.offering for e in self.enrollments)
        key = (offering.organization_id, getattr(offering, "group_id", None))
        return self.limit_percent_by_group.get(key, DEFAULT_ABSENCE_LIMIT)

    def limit_percent_for_enrollment(self, enrollment) -> int:
        """TƏLƏBƏNİN ÖZ həddi (F-06, 2026-09-14) — ``compute_final_result`` bunu işlədir."""
        return (self.limit_percent_by_student or {}).get(enrollment.student_id, DEFAULT_ABSENCE_LIMIT)


#: :meth:`FinalsBatch.provide_attendance` hissələri — hamısı verilibsə toplu oxu lazım deyil.
_ATTENDANCE_PARTS = frozenset({"hours", "limits", "exempt"})


def _student_limits(enrollments) -> dict:
    """``student_id → hədd %`` — təşkilat başına TƏK sorğu, tək mənbə (``absence_limit``)."""
    from apps.registrar import absence_limit

    students_by_org: dict = defaultdict(set)
    for enrollment in enrollments:
        students_by_org[enrollment.organization_id].add(enrollment.student_id)
    return {
        sid: pct
        for org_id, sids in students_by_org.items()
        for sid, pct in absence_limit.limit_percent_map_for_students(organization_id=org_id, student_ids=sids).items()
    }


def _exempt_ids(enrollments) -> frozenset:
    """İdmançı istisnalı tələbələr — təşkilat başına TƏK sorğu."""
    exempt: set = set()
    by_org: dict = defaultdict(list)
    for enrollment in enrollments:
        by_org[enrollment.organization_id].append(enrollment.student_id)
    # ``organization`` yerinə pk ötürülür — FK-nı obyekt kimi oxumaq
    # açılış başına bir sorğu yaradardı (``exempt_student_ids`` onu yalnız
    # ``filter(organization=…)``-da işlədir, pk tamamilə kifayətdir).
    for org_id, student_ids in by_org.items():
        if org_id is None:
            continue
        exempt |= set(exam_eligibility.exempt_student_ids(org_id, student_ids))
    return frozenset(exempt)


def _components_with_period(offering_ids, *, with_bits=False):
    """:func:`_load_components` — açıq oxu sahəsində (``read_memo``) açılış-başına memo ilə (PERF-1 F-06).

    Jurnal səhifəsi eyni açılışın komponentlərini qrid, «Yekun» nəticələri və bölgü üçün üç dəfə
    oxuyurdu; indi bir dəfə. Komponent yazısı (``ensure_kollokviums``) sahəni təmizləyir."""
    memo = read_memo.bucket(("components", bool(with_bits)))
    ids = read_memo.plain_ids(offering_ids) if memo is not None else None
    if ids is None:
        return _load_components(offering_ids, with_bits=with_bits)
    ids = list(dict.fromkeys(ids))
    missing = [oid for oid in ids if oid not in memo]
    if missing:
        loaded, loaded_carried, loaded_bits = _load_components(missing, with_bits=with_bits)
        for oid in missing:
            memo[oid] = (loaded.get(oid, []), loaded_carried.get(oid), loaded_bits.get(oid))
    components: dict = defaultdict(list)
    carried: dict = {}
    bits: dict = {}
    for oid in ids:
        comps, carry, bit = memo[oid]
        if comps:
            components[oid] = list(comps)
        if carry is not None:
            carried[oid] = carry
        if bit is not None:
            bits[oid] = bit
    return components, carried, bits


def _component_scores(component_ids, enr_ids) -> list:
    """Komponent balları — açıq oxu sahəsində EYNİ (komponent, yazılış) dəsti üçün bir dəfə (PERF-1 F-06).

    Jurnal səhifəsi qrid, «Yekun» nəticələri və bölgü üçün eyni dəsti üç dəfə oxuyurdu. Açar dəqiq
    dəstdir (fərqli dəst → yeni sorğu); bal/komponent yazısı sahəni təmizləyir (``read_memo``)."""
    memo = read_memo.bucket("component_scores")
    key = (frozenset(component_ids), frozenset(enr_ids)) if memo is not None else None
    if key is not None and key in memo:
        return memo[key]
    rows = list(ComponentScore.objects.filter(component_id__in=component_ids, enrollment_id__in=enr_ids))
    if key is not None:
        memo[key] = rows
    return rows


def preload_components(offering_ids) -> None:
    """Açıq oxu sahəsində komponent memo-sunu bir sorğu ilə doldur (sonrakı toplu dəstlər ondan oxuyur).

    Sahə yoxdursa heç nə etmir; ``with_bits`` :func:`build`-in işlətdiyi RİM bayrağı ilə eynidir."""
    if read_memo.active() and offering_ids:
        _components_with_period(offering_ids, with_bits=entry_standard.rule_flags().activity_split)


def _load_components(offering_ids, *, with_bits=False):
    """Açılışların komponentləri + (JOIN) dövr sahələri və təşkilatın ``midterm_from_year`` açarı.

    Rejim (``entry_standard``) üçün lazım olan hər şey EYNİ sorğudan gəlir — ayrıca dövr
    oxunuşu yoxdur.  ``with_bits`` — açılışın seminar/lab maskası da eyni sorğuda
    (:func:`activity_kinds.bits_expression`).  Qaytarır ``(komponentlər, {offering_id: (tədris ili,
    başlanğıc, xam il)}, {offering_id: maska})``."""
    rows = AssessmentComponent.objects.filter(offering_id__in=offering_ids).annotate(
        ems_period_year=F("offering__period__academic_year"),
        ems_period_start=F("offering__period__start_date"),
        ems_from_year=F("offering__organization__settings__registrar__midterm_from_year"),
    )
    if with_bits:
        rows = rows.annotate(**{activity_kinds.BITS_ATTR: activity_kinds.bits_expression("offering__")})
    components: dict = defaultdict(list)
    carried: dict = {}
    bits: dict = {}
    for comp in rows:
        components[comp.offering_id].append(comp)
        carried.setdefault(comp.offering_id, (comp.ems_period_year, comp.ems_period_start, comp.ems_from_year))
        if with_bits:
            bits.setdefault(comp.offering_id, int(getattr(comp, activity_kinds.BITS_ATTR) or 0))
    return components, carried, bits


def build(
    enrollments,
    *,
    marks_by_enrollment=None,
    with_finals=True,
    selfwork_loader=None,
    organization=None,
    period=None,
) -> FinalsBatch:
    """Yazılış siyahısı üçün toplu dəsti qur — sabit sayda sorğu.

    ``marks_by_enrollment`` — çağıran ``LessonMark``-ları ONSUZ DA oxuyubsa
    (jurnal qridi) təkrar sorğu edilmir. ``selfwork_loader(enrollment_ids,
    offering_ids) -> {(enrollment_id, offering_id): bal}`` — sərbəst iş cəmini
    oxuyan TƏK sorğu çağıranın öz sorğusu ilə əvəz olunur (məs. «Fənlərim» slot-slot
    göstərişi üçün mövzuları da oxuyur; qayda eynidir — :mod:`apps.registrar.selfwork_points`).
    Yalnız SELF_WORK komponentli açılış varsa çağırılır — sorğu sayı dəyişmir.  Əks halda dərs balları YALNIZ GENERIC
    komponenti OLMAYAN açılışlar üçün oxunur (komponent varsa onlar dərs
    cəmini əvəz edir — bax ``gradebook_components.entry_score_for``); Midterm rejimli açılışda
    dərs balları HƏMİŞƏ oxunur (aktivlik ortası — ``entry_standard``).

    ``organization`` / ``period`` — rejim üçün çağıranın əlindəki obyektlər (id uyğun gəlsə
    işlədilir); komponenti olmayan və dövrü keşdə olmayan açılışlar üçün yalnız o halda TƏK sorğu.
    """
    enrollments = list(enrollments)
    enr_ids = [e.id for e in enrollments]
    from . import language_business_grading, language_level_grading

    offerings = {}
    for enrollment in enrollments:
        offering = enrollment.offering
        if offering is not None:
            offerings.setdefault(offering.id, offering)
    offering_ids = list(offerings)
    # Səviyyə qaydası dövr-qapılıdır (``is_level``: cari / Midterm dövrü) — köçürülmüş səviyyə kursu adi fənn kimi oxunur.
    level_ids = {o.pk for o in offerings.values() if language_level_grading.is_level(o)}
    # «Xarici dildə işgüzar kommunikasiya» (sahib 2026-11-22): sərbəst iş RİM açarından asılı olmadan sayılır.
    business_ids = {oid for oid in level_ids if language_business_grading.is_business(offerings[oid])}
    # Yeni qaydanın RİM bayraqları BİR dəfə (sətir başına oxu yox) — bütün sətirlərin qaydası eynidir.
    flags = entry_standard.rule_flags()

    components_by_offering: dict = defaultdict(list)
    carried: dict = {}
    activity_bits: dict = {}
    if offering_ids:
        components_by_offering, carried, activity_bits = _components_with_period(
            offering_ids, with_bits=flags.activity_split
        )
    component_ids = [c.id for comps in components_by_offering.values() for c in comps]
    # Rejim — komponent sorğusunun daşıdığı dövr sahələrindən / keşdən (bax ``entry_standard``).
    midterm_by_offering = entry_standard.midterm_flags(
        [e.offering for e in enrollments], organization=organization, period=period, carried=carried
    )
    # Hazır maskası olmayan Midterm açılışlarını hesab və ya başlıq tələb edəndə toplu oxu.
    missing_bits = [oid for oid in offering_ids if midterm_by_offering.get(oid) and oid not in activity_bits]
    pending_bits = activity_kinds.PendingBits(missing_bits) if missing_bits else None

    scores_by_enrollment: dict = defaultdict(list)
    if component_ids and enr_ids:
        for score in _component_scores(component_ids, enr_ids):
            scores_by_enrollment[score.enrollment_id].append(score)

    selfwork_totals: dict = {}
    # Sərbəst iş söndürülübsə (sahib 2026-10-10) Midterm açılışlarında sayılmır — cəmi oxunmur da;
    # keçmiş (kollokvium) dövrlərdə həmişə sayılır.
    selfwork_offerings = [
        oid
        for oid, comps in components_by_offering.items()
        if any(c.kind == ComponentKind.SELF_WORK for c in comps)
        and (flags.selfwork or not midterm_by_offering.get(oid) or oid in business_ids)
    ]
    if selfwork_offerings and enr_ids:
        loader = selfwork_loader or selfwork_points.selfwork_totals_by_offering
        selfwork_totals = loader(enr_ids, selfwork_offerings)

    if marks_by_enrollment is None:
        lesson_sum_offerings = [
            oid
            for oid in offering_ids
            if oid in level_ids
            or midterm_by_offering.get(oid)
            or not any(c.kind == ComponentKind.GENERIC for c in components_by_offering.get(oid, []))
        ]
        if lesson_sum_offerings:
            wanted = [e.id for e in enrollments if e.offering_id in set(lesson_sum_offerings)]
            marks = LessonMark.objects.filter(enrollment_id__in=wanted)
            if level_ids:
                marks = marks.select_related("lesson")
            if level_ids or (
                flags.activity_split and any(midterm_by_offering.get(oid) for oid in lesson_sum_offerings)
            ):
                marks = activity_kinds.annotate_kind(marks)  # 5 + 5 üçün dərs növü — eyni sorğu
            marks_by_enrollment = defaultdict(list)
            for mark in marks:
                marks_by_enrollment[mark.enrollment_id].append(mark)
            marks_by_enrollment = {eid: marks_by_enrollment.get(eid, []) for eid in wanted}

    data = {
        "components_by_offering": components_by_offering,
        "scores_by_enrollment": scores_by_enrollment,
        "selfwork_points": selfwork_totals,
        "marks_by_enrollment": marks_by_enrollment,
        "with_finals": with_finals,
        "final_grades": {},
        "resits": {},
        "frozen_ids": frozenset(),
        "hours_map": {},
        "exempt_student_ids": frozenset(),
        "limit_percent_by_group": None,
        "limit_percent_by_student": {},
        "midterm_by_offering": midterm_by_offering,
        "enrollments": enrollments,
        "attendance_ready": bool(with_finals),
        "attendance_provided": set(),
        "flags": flags,
        "activity_bits": activity_bits,
        "pending_bits": pending_bits,
    }

    if with_finals and enr_ids:
        data["final_grades"] = {fg.enrollment_id: fg for fg in FinalGrade.objects.filter(enrollment_id__in=enr_ids)}
        data["resits"] = {r.enrollment_id: r for r in ResitRecord.objects.filter(enrollment_id__in=enr_ids)}
        data["frozen_ids"] = exam_eligibility.frozen_offering_ids(offering_ids)
        data["hours_map"] = exam_eligibility.lesson_hours_map(offering_ids)
        # Tələbə üzrə hədd (təşkilat başına tək sorğu, tək mənbə — `absence_limit`).
        data["limit_percent_by_student"] = _student_limits(enrollments)
        data["exempt_student_ids"] = _exempt_ids(enrollments)

    level_enrollments = [e for e in enrollments if e.offering_id in level_ids]
    level_metrics = language_level_grading.absence_metrics(level_enrollments) if level_enrollments else {}
    data["level_absence_counts"] = {pk: metric["count"] for pk, metric in level_metrics.items()}
    data["level_absence_hours"] = {pk: metric["hours"] for pk, metric in level_metrics.items()}
    return FinalsBatch(**data)


def group_marks(marks) -> dict:
    """Artıq oxunmuş işarələri yazılışa görə qruplaşdırır; təkrar DB oxunuşu yoxdur."""
    grouped = defaultdict(list)
    for mark in marks:
        grouped[mark.enrollment_id].append(mark)
    return grouped


def entry_batch(enrollments, *, marks_by_enrollment=None, organization=None, period=None) -> FinalsBatch:
    """Yalnız GİRİŞ BALI üçün toplu dəst (donma/istisna yüklənmir).

    Midterm açılışının davamiyyət girişlərini çağıran :meth:`FinalsBatch.provide_attendance`
    ilə verir (onsuz da əlindədir); verməsə onlar lazım olanda toplu oxunur."""
    return build(
        enrollments,
        marks_by_enrollment=marks_by_enrollment,
        with_finals=False,
        organization=organization,
        period=period,
    )


def student_entry_batch(enrollments, record, period, marks_by_enrollment, hours_map, organization=None) -> FinalsBatch:
    """BİR tələbənin fənləri üçün giriş balı dəsti («Qiymətlərim», ana səhifə) — davamiyyət
    girişləri tələbənin öz qeydindən (hədd, istisna) və çağıranın saat xəritəsindən, sorğusuz.

    ``organization`` verilməsə qeydin ARTIQ keşlənmiş təşkilatı işlədilir (FK sorğusu edilmir)."""
    from apps.registrar import absence_limit

    if organization is None:
        organization = getattr(getattr(record, "_state", None), "fields_cache", {}).get("organization")
    batch = entry_batch(
        enrollments,
        marks_by_enrollment=marks_by_enrollment,
        organization=organization,
        period=period,
    )
    batch.provide_attendance(
        hours_map=hours_map,
        limits=absence_limit.limit_percent_for_record(record),
        exempt_ids=bool(record is not None and record.national_athlete_exemption),
    )
    return batch


__all__ = [
    "FinalsBatch",
    "absence_limit_percent_map",
    "build",
    "entry_batch",
    "preload_components",
    "student_entry_batch",
    "DEFAULT_ABSENCE_LIMIT",
]
