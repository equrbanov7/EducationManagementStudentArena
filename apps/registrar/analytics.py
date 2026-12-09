"""Dekan/kafedra analitika paneli (U10) — read-only batched aggregation.

Aggregates one academic period's results into faculty-level metrics: pass rate
(keçid %), credit-weighted average GPA, attendance (qayıb %) — overall and per
program / group — plus the highest-fail-rate "at-risk" subjects.

**Performance contract:** the whole dashboard is built from a FIXED number of
queries (~7) regardless of enrollment count — per-enrollment results are
recomputed here from bulk maps instead of calling
:func:`finals.compute_final_result` N times (which issues several queries per
enrollment). The math intentionally mirrors ``compute_final_result`` /
``gradebook.entry_score_for``; ``test_analytics.py`` contains a consistency
test that locks the two implementations together.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal
from functools import partial

from django.db.models import Count, DecimalField, F, Sum
from django.db.models.functions import Cast, Least

from apps.registrar import (
    credit_source,
    entry_standard,
    exam_eligibility,
    finals,
    gradebook,
    grading_scale,
    language_level_analytics,
    part_time,
)
from apps.registrar.models import (
    AssessmentComponent,
    AssessmentScheme,
    ComponentScore,
    CourseOffering,
    FinalGrade,
    LessonMark,
    ResitRecord,
    ResitStatus,
    StudentAcademicRecord,
)

_TWO = Decimal("0.01")
_DEFAULT_ENTRY_MAX = 50
_DEFAULT_PASS = 51
_DEFAULT_MIN_EXAM = 17
_DEFAULT_ABSENCE_LIMIT = 25
_AT_RISK_LIMIT = 8


def _round2(value) -> Decimal:
    return Decimal(value).quantize(_TWO, rounding=ROUND_HALF_UP)


def _pct(part, whole) -> Decimal:
    if not whole:
        return Decimal("0.00")
    return _round2(Decimal(part) * 100 / Decimal(whole))


# ── Bulk maps (one query each) ───────────────────────────────────────────────


def _scheme_map(offering_ids):
    return {
        s.offering_id: s
        for s in AssessmentScheme.objects.filter(offering_id__in=offering_ids).only(
            "offering_id", "entry_score_max", "pass_threshold", "min_final_exam_score"
        )
    }


def _component_offerings(offering_ids) -> tuple[set, set]:
    """``(GENERIC-li, SELF_WORK-lu)`` offering dəstləri — TƏK sorğu.

    Yalnız GENERIC komponentli offering-lər lesson-cəmi əvəz edir (kollokvium/sərbəst iş
    ÜSTƏGƏLdir — gradebook.entry_score_for güzgüsü); SELF_WORK komponenti isə Midterm
    rejimində sərbəst iş hissəsinin sayılıb-sayılmadığını həll edir (``entry_standard``)."""
    generic: set = set()
    selfwork: set = set()
    rows = AssessmentComponent.objects.filter(offering_id__in=offering_ids, kind__in=("generic", "self_work"))
    for offering_id, kind in rows.values_list("offering_id", "kind").distinct():
        (generic if kind == "generic" else selfwork).add(offering_id)
    return generic, selfwork


def _capped_component_sum(enrollment_ids, *, kinds):
    decimal_field = DecimalField(max_digits=8, decimal_places=2)
    capped = Least(F("score"), Cast(F("component__max_score"), decimal_field), output_field=decimal_field)
    rows = (
        ComponentScore.objects.filter(enrollment_id__in=enrollment_ids, component__kind__in=kinds)
        .values("enrollment_id")
        .annotate(total=Sum(capped))
    )
    return {r["enrollment_id"]: r["total"] or Decimal("0") for r in rows}


def _component_sum_map(enrollment_ids):
    return _capped_component_sum(enrollment_ids, kinds=["generic"])


def _kollokvium_sum_map(enrollment_ids):
    return _capped_component_sum(enrollment_ids, kinds=["kollokvium"])


def _entry_sum_maps(enrollment_ids, creative_out: dict | None = None):
    """Generic və Midterm cəmləri bir sorğuda; hər bal öz komponent tavanı ilə.

    ``creative_out`` verilibsə «Fərdi yaradıcılıq işi» cəmləri də EYNİ sorğudan ora yazılır (sahib 2026-12-04)."""
    field = DecimalField(max_digits=8, decimal_places=2)
    capped = Least(F("score"), Cast(F("component__max_score"), field), output_field=field)
    rows = (
        ComponentScore.objects.filter(
            enrollment_id__in=enrollment_ids,
            component__kind__in=(
                ("generic", "kollokvium") if creative_out is None else ("generic", "kollokvium", "creative_work")
            ),
        )
        .values("enrollment_id", "component__kind")
        .annotate(total=Sum(capped))
    )
    generic, interim = {}, {}
    for row in rows:
        kind = row["component__kind"]
        target = generic if kind == "generic" else interim if kind == "kollokvium" else creative_out
        target[row["enrollment_id"]] = row["total"] or Decimal("0")
    return generic, interim


def _selfwork_map(enrollment_ids):
    """enrollment_id → sərbəst iş BALI (≤10) — kanonik qayda :mod:`apps.registrar.selfwork_points`.

    Köhnə çeklist datasında bu, təhvil verilmiş iş SAYIDIR (hər biri 1 bal);
    bal strukturlu mövzuda (2 × 5 / 1 × 10) real bal. TƏK aqreqat sorğu.

    ⚠️ SELF_WORK komponentinin ``ComponentScore`` balını (köçürülmüş köhnə "si")
    BURAYA ƏLAVƏ ETMƏYİN — o, giriş balının içində artıq var; üstəgəl etmək
    ikiqat sayma olar. Bax ``gradebook_components.entry_score_for`` və
    ``selfwork_board`` modulu."""
    from apps.registrar import selfwork_points

    return selfwork_points.selfwork_totals(enrollment_ids)


def _lesson_sum_map(enrollment_ids) -> dict:
    """``{enrollment_id: LessonTotals}`` — balı olan dərs işarələri, dərs növü üzrə, TƏK sorğu.

    Köhnə qol yalnız birgə cəmi (``.total``) oxuyur — növlərin cəmi əvvəlki tək cəmlə eynidir; Midterm
    aktivliyi say + seminar/lab bölgüsünü (5 + 5, :mod:`apps.registrar.activity_kinds`) işlədir."""
    rows = (
        LessonMark.objects.filter(enrollment_id__in=enrollment_ids, score__isnull=False)
        .values_list("enrollment_id", "lesson__kind")
        .annotate(total=Sum("score"), scored=Count("score"))
    )
    return entry_standard.lesson_totals_by_key(rows)


def _exam_map(enrollment_ids):
    """enrollment_id → (exam_score, bonus) — bir sorğuda hər ikisi (U15)."""
    return {
        e_id: (score, bonus)
        for e_id, score, bonus in FinalGrade.objects.filter(enrollment_id__in=enrollment_ids).values_list(
            "enrollment_id", "exam_score", "bonus"
        )
    }


def _resit_map(enrollment_ids):
    return {
        e_id: score
        for e_id, score in ResitRecord.objects.filter(
            enrollment_id__in=enrollment_ids, status=ResitStatus.COMPLETED, resit_score__isnull=False
        ).values_list("enrollment_id", "resit_score")
    }


def _records(organization, student_ids) -> list:
    return list(
        StudentAcademicRecord.objects.filter(organization=organization, student_id__in=student_ids).select_related(
            "program", "group"
        )
    )


def _record_map(organization, student_ids, records=None):
    records = _records(organization, student_ids) if records is None else records
    return {r.student_id: r for r in records}


def _credit_resolver(records, offering_ids, offerings=None):
    """Tələbənin fənn krediti (plan → kataloq, :mod:`credit_source`) — qeydlər hazırdır, +1 sorğu (plan sətirləri)."""
    if offerings is not None:
        subject_ids = {o.subject_id for o in offerings}
    else:
        subject_ids = CourseOffering.objects.filter(id__in=offering_ids).values("subject_id")
    return credit_source.resolver_from_records(records, subject_ids=subject_ids)


# ── Per-enrollment result (mirrors finals.compute_final_result) ─────────────


def _creative_points(enrollment, maps):
    """«Fərdi yaradıcılıq işi» fənnində həmin bal (sahib 2026-12-04), adi fəndə ``None`` — ``entry_standard`` güzgüsü."""
    sums = maps.get("creative_sums")
    if sums is None or not maps["rule_flags"].is_creative(enrollment.offering.subject_id):
        return None
    return sums.get(enrollment.id, Decimal("0"))


def _evaluate(enrollment, maps):
    override = language_level_analytics.evaluation_override(enrollment, maps)
    if override is not None:
        return override
    offering = enrollment.offering
    scheme = maps["schemes"].get(offering.id)
    entry_max = scheme.entry_score_max if scheme else _DEFAULT_ENTRY_MAX
    pass_threshold = scheme.pass_threshold if scheme else _DEFAULT_PASS
    min_exam = scheme.min_final_exam_score if scheme else _DEFAULT_MIN_EXAM

    record = maps["records"].get(enrollment.student_id)
    limit = record.program.absence_limit_percent if record and record.program_id else _DEFAULT_ABSENCE_LIMIT
    # Məxrəc TƏK tərifdən (bax exam_eligibility.lesson_hours_for) — xam sahəyə
    # baxmaq jurnal qridindən ayrılmaq demək idi.  Toplu map → əlavə sorğu yox.
    lesson_hours = exam_eligibility.lesson_hours_for(offering, hours_map=maps.get("lesson_hours", {}))

    lesson_totals = maps["lesson_totals"].get(enrollment.id)
    if offering.id in maps.get("midterm_offerings", ()):
        # Midterm rejimi (2026/2027-dən): sillabus standartı — TƏK düstur ``entry_standard``-da,
        # davamiyyət bu güzgünün öz buraxılış girişləri ilə (saat, hədd, istisna); RİM bayraqları və
        # açılışın seminar/lab maskası map-lardan (bir dəfə oxunub — sahib 2026-10-10).
        entry = entry_standard.compose_from_totals(
            cap=entry_max,
            lesson_hours=lesson_hours,
            absence_hours=enrollment.absence_hours,
            limit_percent=limit,
            exempt=bool(record and record.national_athlete_exemption),
            lesson_totals=lesson_totals or entry_standard.LessonTotals(),
            activity_bits=maps["activity_bits"].get(offering.id, 0),
            interim_total=maps["kollokvium_sums"].get(enrollment.id, Decimal("0")),
            selfwork_points=maps["selfwork_sums"].get(enrollment.id, Decimal("0")),
            selfwork_counted=offering.id in maps["selfwork_offerings"],
            flags=maps["rule_flags"],
            # Qiyabi tələbədə fəallıq üçün 1 qiymət kifayətdir (sahib 2026-12-03) — yalnız lazım olanda, toplu.
            part_time=_part_time(enrollment, maps),
            creative_points=_creative_points(enrollment, maps),
        ).total
    else:
        if offering.id in maps["component_offerings"]:
            raw_entry = maps["component_sums"].get(enrollment.id, Decimal("0"))
        else:
            raw_entry = lesson_totals.total if lesson_totals is not None else Decimal("0")
        # Kollokvium + sərbəst iş həmişə üstəgəl (gradebook.entry_score_for güzgüsü).
        raw_entry += maps["kollokvium_sums"].get(enrollment.id, Decimal("0"))
        raw_entry += maps["selfwork_sums"].get(enrollment.id, Decimal("0"))
        # Giriş balı tam ədəddir (gradebook.entry_score_for güzgüsü — round_score).
        entry = gradebook.round_score(min(raw_entry, Decimal(entry_max)))

    exam, bonus = maps["exams"].get(enrollment.id, (None, Decimal("0")))
    resit = maps["resits"].get(enrollment.id)
    resit_done = resit is not None
    frozen = offering.id in maps.get("frozen_offerings", frozenset())
    effective = finals.effective_exam_score(exam, resit, legacy=frozen)
    # TƏK MƏNBƏ: buraxılış qərarı burada TƏKRARLANMIR (2026-08-31 auditi —
    # eyni müqayisə doqquz yerdə dublikat idi). Tarixi/köçürülmüş semestrdə
    # ``barred`` heç vaxt qalxmır, köhnə sistemin faktiki nəticəsi (aşağıdakı
    # ``effective`` balı) olduğu kimi göstərilir.
    eligibility = exam_eligibility.resolve(
        absence_hours=enrollment.absence_hours,
        lesson_hours=lesson_hours,
        limit_percent=limit,
        # İdmançı-tələbə istisnası (milli yığma) ARTIQ ötürülür. Əvvəl qəsdən
        # ötürülmürdü — «yalnız burada ötürsək iki mühərrik ayrılar» məntiqi ilə —
        # amma nəticə tam əksi oldu: ``services.get_student_cabinet_data`` onu
        # ötürdüyü üçün istisna qoyulmuş tələbə kabinetdə «buraxılır», analitikada
        # «buraxılmır/kəsilib» görünürdü (2026-08-31 düşmən baxışı, 3-cü bloker).
        # İndi istisna BİR yerdən — resolver-dən — həll olunur və hər səth onu
        # eyni cür alır. Əlavə sorğu yaranmır: ``records`` map onsuz da yüklüdür.
        exempt=bool(record and record.national_athlete_exemption),
        resit_done=resit_done,
        frozen=frozen,
    )
    barred = eligibility["barred"] or finals.legacy_attendance_fail(enrollment, frozen=frozen, effective_exam=effective)

    graded = effective is not None
    total = entry + (effective or Decimal("0")) + (bonus or Decimal("0"))
    total = max(Decimal("0"), min(Decimal("100"), total))  # compute_final_result güzgüsü (U15)
    # Yekun tam ədəddir — hərf/keçid yuvarlaqlaşdırılmış total-dan (finals güzgüsü).
    total = gradebook.round_score(total)
    exam_ok = graded and effective >= min_exam
    passed = graded and not barred and total >= pass_threshold and exam_ok
    failed = barred or (graded and not passed)
    # Kəsilmiş nəticə → F (finals güzgüsü, ``grading_scale.result_letter``).
    gpa = grading_scale.result_letter(total, failed=failed, organization=maps.get("organization"))[1]
    _status = exam_eligibility.status_code(eligibility, graded=graded)

    return {
        "graded": graded,
        "entry_score": entry,
        "total": total,
        "gpa": gpa,
        "passed": passed,
        "failed": failed,
        "barred": barred,
        "eligibility": eligibility,
        # Şəffaflıq: status hansı mənbədən gəlir (canlı qayda / köhnə sistem /
        # köhnə sistemdə nəticə YAZILMAYIB). UI etiketi bunu oxuyur.
        "status_code": _status,
        "status_label": exam_eligibility.status_label(_status),
        "status_notice": exam_eligibility.status_notice(_status),
        # Görünən sahələr də resolver-dən — çağıran heç nə yenidən hesablamır.
        "attendance_score": eligibility["attendance_score"],
        "exempt": eligibility["exempt"],
        # R01 (2026-10-21): tələbənin TƏDRİS PLANI krediti (fənn + semestr), yoxdursa kataloq — ``credit_source``.
        "credit": (
            maps["credits"].for_enrollment(enrollment)
            if maps.get("credits") is not None
            else int(getattr(offering.subject, "ects", 0) or 0)
        ),
        "absence_hours": enrollment.absence_hours or 0,
        "lesson_hours": lesson_hours,
    }


# ── Bucketed aggregation ─────────────────────────────────────────────────────


class _Bucket:
    __slots__ = (
        "key",
        "label",
        "sublabel",
        "students",
        "enrollments",
        "graded",
        "passed",
        "failed",
        "barred",
        "quality_points",
        "gpa_credits",
        "total_sum",
        "absence_hours",
        "lesson_hours",
    )

    def __init__(self, key, label, sublabel=""):
        self.key = key
        self.label = label
        self.sublabel = sublabel
        self.students = set()
        self.enrollments = 0
        self.graded = 0
        self.passed = 0
        self.failed = 0
        self.barred = 0
        self.quality_points = Decimal("0")
        self.gpa_credits = 0
        self.total_sum = Decimal("0")
        self.absence_hours = 0
        self.lesson_hours = 0

    def add(self, student_id, result):
        """``_evaluate`` nəticəsindən yığım — 18 açarlı dictin YALNIZ 8-i oxunur."""
        self.add_row(
            student_id,
            result["absence_hours"],
            result["lesson_hours"],
            result["barred"],
            result["graded"],
            result["total"],
            result["passed"],
            result["failed"],
            result["credit"],
            in_gpa=(result["passed"] or result["failed"]) and not result.get("uomg_excluded", False),
        )

    def add_row(
        self, student_id, absence_hours, lesson_hours, barred, graded, total, passed, failed, credit, *, in_gpa=None
    ):
        """Yığımın TƏK gövdəsi — dict qurmadan da çağırıla bilir.

        ``analytics_fast`` sürətli yolu məhz bunu çağırır: nəticə dicti
        ümumiyyətlə yaranmır, amma düstur ikiləşmir (:meth:`add` bura
        yönləndirir)."""
        self.students.add(student_id)
        self.enrollments += 1
        self.absence_hours += absence_hours
        self.lesson_hours += lesson_hours
        if barred:
            self.barred += 1
        if graded:
            self.graded += 1
            self.total_sum += total
        if (passed or failed) if in_gpa is None else in_gpa:
            # ÜOMG 100 bal üzərindən: Σ(yekun_bal × kredit) / Σ(kredit) (transcript ilə eyni);
            # köçürülmüş imtahansız səviyyə kursu (``uomg_excluded``) məxrəcə düşmür.
            self.quality_points += total * credit
            self.gpa_credits += credit
        if passed:
            self.passed += 1
        elif failed:
            self.failed += 1

    def summary(self) -> dict:
        definite = self.passed + self.failed
        # ⚠️ Qəti nəticəli fənn yoxdursa orta ÜOMG ``0.00`` DEYİL, hesablana
        # bilmir — kartda «Hesablana bilmir» göstərilir (2026-08-31, 1-ci bloker).
        avg_gpa, avg_gpa_available = exam_eligibility.uomg_from(self.quality_points, self.gpa_credits)
        return {
            "key": self.key,
            "label": self.label,
            "sublabel": self.sublabel,
            "students": len(self.students),
            "enrollments": self.enrollments,
            "graded": self.graded,
            "passed": self.passed,
            "failed": self.failed,
            "in_progress": self.enrollments - definite,
            "barred": self.barred,
            "pass_rate": _pct(self.passed, definite),
            "fail_rate": _pct(self.failed, definite),
            "definite": definite,
            "avg_gpa": avg_gpa,
            "avg_gpa_available": avg_gpa_available,
            "avg_gpa_unavailable_label": exam_eligibility.UOMG_UNAVAILABLE_LABEL,
            "avg_total": _round2(self.total_sum / self.graded) if self.graded else Decimal("0.00"),
            "absence_rate": _pct(self.absence_hours, self.lesson_hours),
        }


def build_evaluation_maps(organization, enrollments) -> dict:
    """Verilmiş enrollment siyahısı üçün bütün bulk map-ları qurur (sabit sorğu
    sayı — hər map bir sorğu). Həm :func:`build_period_analytics` (dövr analitikası),
    həm də akademik-qeyd icmalı (:mod:`apps.registrar.records_overview`) eyni
    riyaziyyatı (``_evaluate``) bölüşsün deyə çıxarılıb — beləcə iki kod yolu
    ``compute_final_result``-dan fərqlənmir (``test_analytics.py`` konsistensiya
    testi ilə kilidlənib)."""
    return build_evaluation_maps_for(
        organization,
        enrollment_ids=[e.id for e in enrollments],
        offering_ids=list({e.offering_id for e in enrollments}),
        student_ids=list({e.student_id for e in enrollments}),
        # Rejim (Midterm/kollokvium) — açılış obyektlərinin keşlənmiş dövründən, əlavə sorğusuz.
        offerings=[e.offering for e in enrollments],
    )


def build_evaluation_maps_for(organization, *, enrollment_ids, offering_ids, student_ids, offerings=None) -> dict:
    """:func:`build_evaluation_maps`-in id-kolleksiyalı variantı — EYNİ map-lar.

    Fərq yalnız girişdədir: id-lər hazır siyahı ƏVƏZİNƏ **queryset** (məs.
    ``qs.values("id")``) kimi də verilə bilər. O zaman Django ``IN (SELECT …)``
    alt-sorğusu yazır və 100 000+ elementli parametr siyahısı ümumiyyətlə
    yaranmır — böyük miqyasda (universitet üzrə icmal) həm sorğu hazırlığı, həm
    də PostgreSQL planlaması qat-qat ucuzlaşır. Riyaziyyat dəyişmir; map-ları
    quran köməkçilər eynidir.

    ``offerings`` — açılış OBYEKTLƏRİ əldədirsə (dövr keşlənib) rejim onlardan sorğusuz həll
    olunur; yalnız id-lər verilibsə açılışların dövr sahələri TƏK sorğu ilə oxunur
    (:func:`entry_standard.midterm_offering_ids`).
    """
    generic_offerings, selfwork_offerings = _component_offerings(offering_ids)
    # Yeni qayda (sahib 2026-10-10): RİM bayraqları bir dəfə (sahib 2026-12-04: «Fərdi yaradıcılıq işi» fənləri də).
    rule_flags = entry_standard.rule_flags()
    creative_sums: dict | None = {} if rule_flags.creative_subjects else None
    component_sums, kollokvium_sums = _entry_sum_maps(enrollment_ids, creative_sums)
    if offerings is not None:
        flags = entry_standard.midterm_flags(offerings, organization=organization)
        midterm_offerings = frozenset(oid for oid, flag in flags.items() if flag)
    else:
        midterm_offerings = entry_standard.midterm_offering_ids(offering_ids)
    # Midterm açılışlarının seminar/lab maskası (5 + 5 aktivlik) — yalnız bölgü açıqdırsa, TƏK sorğu.
    activity_bits = (
        entry_standard.activity_bits_map(midterm_offerings) if rule_flags.activity_split and midterm_offerings else {}
    )
    records = _records(organization, student_ids)
    return {
        "language_enrollment_ids": enrollment_ids,
        "schemes": _scheme_map(offering_ids),
        # Buraxılış statusu DONDURULMUŞ açılışlar (tarixi/köçürülmüş + bağlı
        # jurnal). Toplu dəst — per-enrollment yoxlama N+1 olardı; bax
        # :func:`exam_eligibility.frozen_offering_ids`.
        "frozen_offerings": exam_eligibility.frozen_offering_ids(offering_ids),
        # Məxrəc fallback-ı (``lesson_hours=0`` olan açılışlar üçün) — tək sorğu.
        "lesson_hours": exam_eligibility.lesson_hours_map(offering_ids),
        "component_offerings": generic_offerings,
        "selfwork_offerings": selfwork_offerings,
        "midterm_offerings": midterm_offerings,
        "rule_flags": rule_flags,
        "activity_bits": activity_bits,
        "component_sums": component_sums,
        "kollokvium_sums": kollokvium_sums,
        "creative_sums": creative_sums,
        "selfwork_sums": _selfwork_map(enrollment_ids),
        "lesson_totals": _lesson_sum_map(enrollment_ids),
        "exams": _exam_map(enrollment_ids),
        "resits": _resit_map(enrollment_ids),
        "records": _record_map(organization, student_ids, records),
        "part_time": part_time.PendingPartTime({getattr(organization, "pk", organization): student_ids}),
        "credits": _credit_resolver(records, offering_ids, offerings),
        "organization": organization,  # U17: tenant hərf şkalası
    }


def _part_time(enrollment, maps):
    """Tələbə qiyabidirmi — map-ın tənbəl toplu oxusu (yalnız 1 qiymətli tələbədə sorğu, hamısına TƏK); intensiv
    jurnal (sahib 2026-12-07) yüklənmiş açılışdan, sorğusuz."""
    pending = maps.get("part_time")
    if pending is None:
        return part_time.intensive_or(enrollment, partial(part_time.student_is_part_time, enrollment))
    return part_time.intensive_or(enrollment, pending.lazy(enrollment.student_id))


def evaluate_enrollment(enrollment, maps) -> dict:
    """Bir enrollment-in nəticəsi (``compute_final_result`` güzgüsü) — public ad
    (records_overview modulu üçün). Bax :func:`_evaluate`."""
    return _evaluate(enrollment, maps)


def assemble_payload(period, overall, programs, groups, subjects) -> dict:
    """Bucket-lərdən panel payload-u — sıralama və «risk fənləri» seçimi BURADA.

    Ayrıca funksiyadır ki, sürətli yol (:mod:`apps.registrar.analytics_fast`) və
    qiymətləndirici-əsaslı yol EYNİ yekun formasını qursun."""
    at_risk = [b.summary() for b in subjects.values()]
    at_risk = sorted(
        (s for s in at_risk if s["definite"] and s["fail_rate"] > 0),
        key=lambda s: (s["fail_rate"], s["failed"]),
        reverse=True,
    )[:_AT_RISK_LIMIT]

    return {
        "has_data": True,
        "period": period,
        "totals": overall.summary(),
        "programs": sorted((b.summary() for b in programs.values()), key=lambda s: s["label"]),
        "groups": sorted((b.summary() for b in groups.values()), key=lambda s: s["label"]),
        "at_risk": at_risk,
    }


def build_period_analytics(*, organization, period, scope_q=None) -> dict:
    """Full dashboard payload for one org + period (fixed query count).

    ``scope_q`` — aktorun unit alt-ağacı üzrə filtr (``None`` = org-səviyyəli
    aktor, filtr yoxdur).

    NİYƏ VAR (2026-07-31 auditi): panel bütün təşkilat üzrə aqreqasiya edirdi,
    giriş qapısı isə yalnız «kafedra müdiri/dekan/admin?» sualını verirdi. Yəni
    20 nəfərlik bir kafedranın müdiri bütün universitetin keçid faizini, orta
    GPA-sını və fənn üzrə kəsr statistikasını görürdü. Təsdiq axını artıq
    offering-səviyyəli scope-la məhdudlaşdırılmışdı; panel isə həmin
    məhdudiyyətdən kənarda qalmışdı.

    NİYƏ GÖVDƏ BURADA DEYİL (2026-09 QA P2-2): panel bir semestrin bütün
    yazılışlarını ``select_related`` ilə model obyekti kimi materiallaşdırıb hər
    biri üçün 18 açarlı :func:`_evaluate` nəticəsi qururdu — rektorda 19 643
    sətir, 3.0–3.9 s.  Bucket-lər isə həmin nəticənin yalnız səkkiz sahəsini
    oxuyur.  Obyektsiz (``values_list`` + mətn açar) yol
    :mod:`apps.registrar.analytics_fast`-dədir; riyaziyyat KÖÇÜRÜLÜB,
    DƏYİŞMƏYİB və ``test_analytics_fast_path.py`` iki yolu eyni fikstura
    üzərində müqayisə edərək kilidləyir.
    """
    # Modul-səviyyəli idxal DÖVR yaradardı (``analytics_fast`` bu modulun
    # ``_Bucket``/hədlərini oxuyur) — ona görə funksiya daxilində.
    from apps.registrar import analytics_fast

    return analytics_fast.build_period_analytics(organization=organization, period=period, scope_q=scope_q)
