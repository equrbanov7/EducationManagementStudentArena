"""Akademik-qeyd XÜLASƏ box-larının SÜRƏTLİ aqreqasiya yolu (2026-09 QA P2-19).

Niyə ayrıca yol var
-------------------
:func:`apps.accounts.academic_records.build_records_summary` box-ları tərifən
BÜTÜN süzgəc sahəsi üzrə hesablayır — org-səviyyəli aktorda bu, 148 634
yazılışdır.  Sorğu sayı onsuz da sabit idi (32 sorğu, ~1.8 s SQL), amma ilk
yüklənmə 7–13 s çəkirdi: vaxtın demək olar hamısı **Python obyekt qurmağa**
gedirdi (2026-09-05 profili, ``qa.rector``):

* ``uuid.UUID.__init__`` 969 162 çağırış — psycopg2 hər UUID sütununu obyektə
  çevirir, sonra hər map axtarışı ``UUID.__hash__`` (1.9 M) + ``__eq__`` (1.4 M)
  ödəyir;
* Django ``Model.__init__`` 203 515 çağırış — hər yazılış tam model obyekti
  kimi materiallaşırdı;
* ``analytics._evaluate`` 148 633 çağırış — hər sətir üçün 18 açarlı nəticə
  dicti, ``exam_eligibility.resolve`` dicti, davamiyyət balı və
  ``grading_scale.score_to_letter`` (hərf/GPA) hesablanırdı.

Box-lar isə həmin nəticənin YALNIZ altı sahəsini oxuyur: ``passed``, ``failed``,
``barred``, ``graded``, ``total``, ``credit``.  Hərf qiyməti, davamiyyət balı,
status etiketi, ``eligibility`` dicti — heç biri xülasəyə girmir.  Bu modul
məhz o altı sahəni hesablayır:

1. **Mətn açarlar.** Bütün birləşmə açarları SQL-də ``::text``-ə çevrilir
   (:func:`_text`), yəni psycopg2 UUID obyekti YARATMIR və map axtarışları
   sətir heşi ilə gedir.  Açar təmsili bir sorğudan digərinə keçmir — yeganə
   istisna ``frozen_offering_ids`` (UUID qaytarır) və o, açılış səviyyəsində
   (11 124 sətir) körpü ilə mətnə çevrilir (:func:`_offering_info`).
2. **Model obyekti yoxdur.** Yazılışlar ``values_list`` demətləri kimi gəzilir.
3. **Açılış-səviyyəli iş bir dəfə.** Sxem hədləri, komponent/dərs mənbəyi,
   auditoriya saatı, kredit və «donmuş?» bayrağı hər AÇILIŞ üçün bir dəfə
   hesablanır (11 124 dəfə, 148 634 yox).

⚠️ **Riyaziyyat dəyişmir.**  Aşağıdakı düstur :func:`apps.registrar.analytics._evaluate`
+ :func:`apps.accounts.academic_records._accumulate` cütünün güzgüsüdür və
``test_academic_summary_fast_path.py`` iki yolu eyni fikstura üzərində
müqayisə edərək kilidləyir.  Düsturun hər hansı qolu dəyişəndə HƏR İKİ yer
dəyişməlidir (test əks halda qırılır).
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Count, DecimalField, F, Q, Sum, TextField
from django.db.models.functions import Cast, Least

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
from apps.registrar.public import analytics, credit_source, effective_exam_score
from apps.registrar.public import eligibility_rules as exam_eligibility
from apps.registrar.public import entry_standard, part_time, selfwork_points
from core import language_level_rule

_ZERO = Decimal("0")
_ONE = Decimal("1")
_HUNDRED = Decimal("100")
_TEXT = TextField()

#: Sxem yoxdursa işləyən hədlər — ``analytics``-dən oxunur ki, iki yol arasında
#: sürüşmə mümkün olmasın (defolt dəyər İKİ yerdə yazılmır).
_DEFAULT_SCHEME = (
    analytics._DEFAULT_ENTRY_MAX,
    analytics._DEFAULT_PASS,
    analytics._DEFAULT_MIN_EXAM,
)
_DEFAULT_ABSENCE_LIMIT = analytics._DEFAULT_ABSENCE_LIMIT


class _PeriodFields:
    """Kredit həlledicisinin dövrdən oxuduğu iki sahə (``academic_year``, ``start_date``) — model obyekti yox."""

    __slots__ = ("academic_year", "start_date")

    def __init__(self, academic_year, start_date):
        self.academic_year = academic_year
        self.start_date = start_date


#: Giriş balına töhfə verən komponent növləri (generic = dərs cəmini ƏVƏZ edir,
#: kollokvium = həmişə ÜSTƏGƏL) — ``analytics.build_evaluation_maps_for`` güzgüsü.
_GENERIC_KIND = "generic"
_KOLLOKVIUM_KIND = "kollokvium"
_SELF_WORK_KIND = "self_work"
_ENTRY_KINDS = (_GENERIC_KIND, _KOLLOKVIUM_KIND)
_CREATIVE_KIND = "creative_work"  # «Fərdi yaradıcılıq işi» (sahib 2026-12-04, ``entry_standard``)


def _text(field: str):
    """``field``-in SQL-də mətnə çevrilmiş forması — açar kimi işlədilir.

    Təmsil (defisli vs defissiz) backend-dən asılıdır, amma BÜTÜN açarlar eyni
    çevirmədən keçdiyi üçün daxilən uyğundur.  ``str(uuid)`` ilə müqayisə
    ETMƏYİN — o, sqlite-da fərqli sətir verir."""
    return Cast(field, _TEXT)


# ── Yazılış-səviyyəli map-lar (``analytics.build_evaluation_maps_for`` güzgüsü) ──


def _component_sum_maps(enrollment_ids, creative_out: dict | None = None) -> tuple[dict, dict]:
    """(generic, kollokvium) cəmləri — ``analytics._capped_component_sum`` güzgüsü.

    Riyaziyyat eynidir (bal öz komponent tavanı ilə kəsilir), fərq yalnız
    sorğu sayındadır: ``analytics`` ``ComponentScore``-u İKİ dəfə gəzir, burada
    isə şərti aqreqasiya (``FILTER``) ilə bir keçiddə hər iki cəm çıxır.

    ⚠️ Cəmi ``None`` (və ya 0) olan açar lüğətə düşmür — çağıran onu ``_ZERO``
    defolt ilə oxuyur, yəni nəticə ``analytics``-dəki ``total or Decimal("0")``
    ilə eynidir."""
    decimal_field = DecimalField(max_digits=8, decimal_places=2)
    capped = Least(F("score"), Cast(F("component__max_score"), decimal_field), output_field=decimal_field)
    rows = (
        ComponentScore.objects.filter(
            enrollment_id__in=enrollment_ids,
            component__kind__in=_ENTRY_KINDS if creative_out is None else (*_ENTRY_KINDS, _CREATIVE_KIND),
        )
        .annotate(key_text=_text("enrollment_id"))
        .values_list("key_text")
        .annotate(
            generic_total=Sum(capped, filter=Q(component__kind=_GENERIC_KIND)),
            kollokvium_total=Sum(capped, filter=Q(component__kind=_KOLLOKVIUM_KIND)),
        )
    )
    if creative_out is not None:
        # Sahib 2026-12-04: «Fərdi yaradıcılıq işi» cəmi EYNİ keçiddə (yalnız siyahıda fənn olanda — sorğu sayı eyni).
        rows = rows.annotate(creative_total=Sum(capped, filter=Q(component__kind=_CREATIVE_KIND)))
    generic: dict = {}
    kollokvium: dict = {}
    for key, generic_total, kollokvium_total, *rest in rows:
        if generic_total is not None:
            generic[key] = generic_total
        if kollokvium_total is not None:
            kollokvium[key] = kollokvium_total
        if rest and rest[0] is not None:
            creative_out[key] = rest[0]
    return generic, kollokvium


def _selfwork_map(enrollment_ids) -> dict:
    """``analytics._selfwork_map`` güzgüsü — sərbəst iş BALI (≤10), mətn açarı ilə.

    Qayda TƏK yerdədir (registrar ``selfwork_points.selfwork_totals``, public fasad);
    burada yalnız açar ``_text`` çevirməsi ilə verilir (UUID obyekti yaranmır)."""
    return selfwork_points.selfwork_totals(enrollment_ids, key=_text("enrollment_id"))


def _lesson_sum_map(enrollment_ids, offering_ids) -> dict:
    """Dərs balı ``{açar: LessonTotals}`` (cəm/say, seminar və lab ayrıca) — YALNIZ generic komponenti
    OLMAYAN açılışlar (və Midterm rejimli açılışların HAMISI — aktivlik ortası və 5 + 5 üçün) üçün, TƏK sorğu.

    ``analytics`` bunu bütün yazılışlar üçün hesablayır, amma nəticə yalnız
    ``use_components`` yanlış olan açılışlarda oxunur — komponentli açılışın
    dərs cəmi heç vaxt heç nəyə təsir etmir.  Ölçülüb (QA klonu, 2026-09-05):
    223 837 ``LessonMark`` sətrinin 216 453-ü (97 %) məhz belə «boş yerə»
    aqreqasiya olunurdu.  Süzgəc rəqəmləri dəyişmir, yalnız işi atır.  Dərs növü üzrə qruplaşma birgə
    cəmi dəyişmir (köhnə qol ``.total`` oxuyur)."""
    if not offering_ids:
        return {}
    rows = (
        LessonMark.objects.filter(
            enrollment_id__in=enrollment_ids, score__isnull=False, enrollment__offering_id__in=offering_ids
        )
        .annotate(key_text=_text("enrollment_id"))
        .values_list("key_text", "lesson__kind")
        .annotate(total=Sum("score"), scored=Count("score"))
    )
    return entry_standard.lesson_totals_by_key(rows)


def _exam_map(enrollment_ids) -> dict:
    rows = (
        FinalGrade.objects.filter(enrollment_id__in=enrollment_ids)
        .annotate(key_text=_text("enrollment_id"))
        .values_list("key_text", "exam_score", "bonus")
    )
    return {key: (score, bonus) for key, score, bonus in rows}


def _resit_map(enrollment_ids) -> dict:
    rows = (
        ResitRecord.objects.filter(
            enrollment_id__in=enrollment_ids, status=ResitStatus.COMPLETED, resit_score__isnull=False
        )
        .annotate(key_text=_text("enrollment_id"))
        .values_list("key_text", "resit_score")
    )
    return dict(rows)


def _record_map(organization, student_ids) -> dict:
    """``student_id`` (mətn) → (qayıb həddi %, idmançı istisnası).

    ``analytics._record_map`` güzgüsü: HEÇ BİR ``is_active`` süzgəci yoxdur və
    eyni tələbənin birdən çox qeydi olsa SONUNCU qalır.  Fərq yalnız odur ki,
    burada model obyekti yox, iki skalyar oxunur (``program`` FK NOT NULL
    olduğu üçün ``program_id`` yoxlaması artıqdır)."""
    rows = (
        StudentAcademicRecord.objects.filter(organization=organization, student_id__in=student_ids)
        .annotate(key_text=_text("student_id"))
        .values_list("key_text", "program__absence_limit_percent", "national_athlete_exemption")
    )
    return {key: (limit, exempt) for key, limit, exempt in rows}


# ── Açılış-səviyyəli sabitlər (yazılış başına DEYİL, açılış başına bir dəfə) ──


def _offering_info(offering_ids, *, with_bits=False) -> tuple[dict, list, dict]:
    """``offering_id`` (mətn) → açılışın bütün sabitləri, tək demət halında.

    Demət: ``(entry_max, pass_threshold, min_exam, komponentlidir?,
    auditoriya_saatı, kredit, donmuşdur?, midterm_rejimi?, sərbəst_iş_komponenti_var?, fənn_id, dövr, səviyyə_kursu?,
    intensivdir?)``.
    ``kredit`` KATALOQ dəyəridir — tələbənin plan krediti (R01) döngüdə :mod:`credit_source` ilə həll olunur.
    Rejim (:mod:`apps.registrar.entry_standard`) açılış sətrinin ÖZÜNDƏN — dövr sahələri və
    təşkilatın ``midterm_from_year`` açarı eyni sorğuda JOIN-lə oxunur (əlavə sorğu yoxdur).

    ``analytics._evaluate`` bunların hamısını HƏR yazılış üçün yenidən açırdı
    (sxem axtarışı, dəst üzvlüyü, ``lesson_hours_for``, ``ects`` çevirmə);
    açılış sayı yazılış sayından ~13× azdır.

    İkinci qaytarma dəyəri — dərs balı cəmi LAZIM olan açılışların id-ləri
    (generic komponenti olmayanlar); bax :func:`_lesson_sum_map`.  Üçüncü — ``with_bits`` olanda Midterm
    açılışlarının seminar/lab maskası (5 + 5 aktivlik, sahib 2026-10-10), mətn açarı ilə; yalnız Midterm
    açılışları üçün TƏK sorğu (keçmiş dövrlərin açılışları sorğuya düşmür)."""
    schemes = {
        key: (entry_max, pass_threshold, min_exam)
        for key, entry_max, pass_threshold, min_exam in AssessmentScheme.objects.filter(offering_id__in=offering_ids)
        .annotate(key_text=_text("offering_id"))
        .values_list("key_text", "entry_score_max", "pass_threshold", "min_final_exam_score")
    }
    # GENERIC (dərs cəmini əvəz edir) + SELF_WORK (Midterm-də sərbəst iş hissəsi) — TƏK sorğu.
    kinds = set(
        AssessmentComponent.objects.filter(offering_id__in=offering_ids, kind__in=(_GENERIC_KIND, _SELF_WORK_KIND))
        .annotate(key_text=_text("offering_id"))
        .values_list("key_text", "kind")
        .distinct()
    )
    with_components = {key for key, kind in kinds if kind == _GENERIC_KIND}
    with_selfwork = {key for key, kind in kinds if kind == _SELF_WORK_KIND}
    # ⚠️ Bu iki köməkçi UUID ilə açarlanır (mətn açar bilmir), ona görə açılış
    # sətirlərində həm UUID, həm mətn açar oxunur və körpü BURADA qurulur —
    # 11 124 UUID obyekti (yazılış səviyyəsində 969 162 idi).
    hours_fallback = exam_eligibility.lesson_hours_map(offering_ids)
    frozen = exam_eligibility.frozen_offering_ids(offering_ids)

    info: dict = {}
    lesson_source_ids: list = []
    midterm_keys: dict = {}
    rows = (
        CourseOffering.objects.filter(id__in=offering_ids)
        .annotate(key_text=_text("id"))
        .values_list(
            "id",
            "key_text",
            "lesson_hours",
            "subject__ects",
            "period__academic_year",
            "period__start_date",
            "organization__settings__registrar__midterm_from_year",
            "subject_id",
            "period_id",
            "subject__name",
            "course_format",
        )
    )
    periods: dict = {}
    for (
        offering_id,
        key,
        lesson_hours,
        ects,
        academic_year,
        start_date,
        from_year_raw,
        subject_id,
        period_id,
        subject_name,
        course_format,
    ) in rows:
        entry_max, pass_threshold, min_exam = schemes.get(key, _DEFAULT_SCHEME)
        # ``exam_eligibility.lesson_hours_for`` güzgüsü: kanonik saat 0/None
        # olduqda açılışın bütün dərslərinin saat cəmi işlədilir.
        hours = Decimal(lesson_hours or 0)
        if hours <= 0:
            hours = Decimal(hours_fallback.get(offering_id, 0) or 0)
        use_components = key in with_components
        midterm = entry_standard.is_midterm_fields(academic_year, start_date, from_year_raw=from_year_raw)
        if midterm or not use_components:
            lesson_source_ids.append(offering_id)
        if midterm:
            midterm_keys[offering_id] = key
        info[key] = (
            Decimal(entry_max),
            pass_threshold,
            min_exam,
            use_components,
            hours,
            int(ects or 0),
            offering_id in frozen,
            midterm,
            key in with_selfwork,
            subject_id,
            # Dövrün iki sahəsi (kredit həlledicisinin semestr seçimi üçün) — sorğusuz obyekt-əvəzi, dövr başına bir.
            periods.setdefault(period_id, _PeriodFields(academic_year, start_date)),
            # Köçürülmüş imtahansız səviyyə kursu: yekun = giriş, keçilmiş, ÜOMG-dən xaric (finals güzgüsü, 2026-11-09).
            language_level_rule.is_level_name(subject_name or ""),
            part_time.graded_as_intensive(course_format, offering_id),  # fəallıqda 1 qiymət (sahib 2026-12-07)
        )
    bits = entry_standard.activity_bits_map(midterm_keys) if with_bits and midterm_keys else {}
    return info, lesson_source_ids, {midterm_keys[oid]: value for oid, value in bits.items()}


# ── Aqreqasiya ───────────────────────────────────────────────────────────────


def accumulate_summary(organization, enrollment_qs, acc) -> None:
    """``enrollment_qs``-dəki bütün yazılışları ``acc`` akkumulyatoruna yığır.

    ``acc`` — :func:`apps.accounts.academic_records._new_acc` / ``_empty_summary``
    lüğəti; yerində dəyişdirilir.  ``analytics.evaluate_enrollment`` +
    ``academic_records._accumulate`` cütünün nəticəsi ilə EYNİ rəqəmləri verir.
    """
    flat = enrollment_qs.order_by()  # alt-sorğuda ORDER BY lazım deyil
    enrollment_ids = flat.values("id")
    offering_ids = flat.values("offering_id")

    # Yeni qaydanın RİM bayraqları BİR dəfə (sətir başına oxu yox — sahib 2026-10-10).
    flags = entry_standard.rule_flags()
    info, lesson_source_ids, activity_bits = _offering_info(offering_ids, with_bits=flags.activity_split)
    if not info:
        return
    creative_sums: dict | None = {} if flags.creative_subjects else None
    component_sums, kollokvium_sums = _component_sum_maps(enrollment_ids, creative_sums)
    # Sərbəst iş yalnız keçmiş dövrlərdə və ya RİM-də açıq olanda sayılır — əks halda cəmi oxunmur.
    needs_selfwork = flags.selfwork or any(not row[7] for row in info.values())
    selfwork_sums = _selfwork_map(enrollment_ids) if needs_selfwork else {}
    lesson_totals = _lesson_sum_map(enrollment_ids, lesson_source_ids)
    exams = _exam_map(enrollment_ids)
    resits = _resit_map(enrollment_ids)
    records = _record_map(organization, flat.values("student_id"))
    # Qiyabi tələbədə fəallıq üçün 1 qiymət kifayətdir (sahib 2026-12-03) — yalnız 1 qiymətli tələbə olanda TƏK sorğu.
    part_time_students = part_time.PendingPartTime({organization.pk: flat.values("student_id")})
    # R01: tələbənin plan krediti (fənn + semestr → kataloq) — 2 sabit sorğu, sətir başına lüğət axtarışı.
    credits = credit_source.resolver_for_students(
        organization, flat.values("student_id"), subject_ids={row[9] for row in info.values()}
    )

    # (açılış, hədd%) → (icazəli saat, məxrəc yararlıdır?) — ``resolve``-un
    # arifmetikası açılış başına təkrarlanmasın deyə yaddaşda saxlanılır.
    allowed_memo: dict = {}
    credits_earned = fails = qb = exam25 = ungraded = gpa_credits = 0
    quality_points = _ZERO

    rows = flat.annotate(
        enrollment_text=_text("id"),
        student_text=_text("student_id"),
        offering_text=_text("offering_id"),
    ).values_list("enrollment_text", "student_text", "offering_text", "absence_hours")

    for enrollment_key, student_key, offering_key, absence_hours in rows.iterator(chunk_size=5000):
        # ``offering`` FK NOT NULL-dur və ``info`` məhz bu queryset-in
        # açılışlarından qurulub — açar həmişə var (``.get`` ilə səssizcə
        # ötürmək sətri rəqəmlərdən ITIRƏRDİ).
        (
            entry_max,
            pass_threshold,
            min_exam,
            use_components,
            lesson_hours,
            credit,
            frozen,
            midterm,
            has_selfwork,
            subject_id,
            period,
            level_name,
            intensive,
        ) = info[offering_key]
        limit, exempt = records.get(student_key, (_DEFAULT_ABSENCE_LIMIT, False))
        credit = credits.credit(student_key, subject_id, period=period, catalogue=credit)

        # ── Giriş balı (gradebook.entry_score_for güzgüsü) ────────────────────
        totals = lesson_totals.get(enrollment_key)
        if midterm:
            # Sillabus standartı (2026/2027-dən) — TƏK düstur ``entry_standard``-da.
            entry = entry_standard.compose_from_totals(
                cap=entry_max,
                lesson_hours=lesson_hours,
                absence_hours=absence_hours,
                limit_percent=limit,
                exempt=exempt,
                lesson_totals=totals or entry_standard.LessonTotals(),
                activity_bits=activity_bits.get(offering_key, 0),
                interim_total=kollokvium_sums.get(enrollment_key, _ZERO),
                selfwork_points=selfwork_sums.get(enrollment_key, _ZERO),
                selfwork_counted=has_selfwork,
                flags=flags,
                part_time=True if intensive else part_time_students.lazy(student_key),
                creative_points=(
                    creative_sums.get(enrollment_key, _ZERO)
                    if creative_sums is not None and flags.is_creative(subject_id)
                    else None
                ),
            ).total
        else:
            if use_components:
                raw_entry = component_sums.get(enrollment_key, _ZERO)
            else:
                raw_entry = totals.total if totals is not None else _ZERO
            kollokvium = kollokvium_sums.get(enrollment_key)
            if kollokvium is not None:
                raw_entry += kollokvium
            selfwork = selfwork_sums.get(enrollment_key)
            if selfwork is not None:
                raw_entry += selfwork
            entry = raw_entry if raw_entry < entry_max else entry_max
            entry = entry.quantize(_ONE, rounding=ROUND_HALF_UP)  # gradebook.round_score

        # ── İmtahan / təkrar imtahan ─────────────────────────────────────────
        exam, bonus = exams.get(enrollment_key, (None, _ZERO))
        resit = resits.get(enrollment_key)
        resit_done = resit is not None
        effective = effective_exam_score(exam, resit, legacy=bool(frozen))
        graded = effective is not None

        total = entry
        if effective is not None:
            total += effective
        if bonus:
            total += bonus
        if total < _ZERO:
            total = _ZERO
        elif total > _HUNDRED:
            total = _HUNDRED
        total = total.quantize(_ONE, rounding=ROUND_HALF_UP)

        # ── Buraxılış (exam_eligibility.resolve güzgüsü) ──────────────────────
        if frozen:
            # Donmuş dilimdə buraxılış qərarı HEÇ verilmir (köhnə sistemin
            # faktiki nəticəsi göstərilir) — ``resolve(frozen=True)`` güzgüsü.
            barred = False
        else:
            if limit is None:
                limit = exam_eligibility.DEFAULT_LIMIT_PERCENT
            memo_key = (offering_key, limit)
            allowed = allowed_memo.get(memo_key)
            if allowed is None:
                allowed = allowed_memo[memo_key] = lesson_hours * Decimal(limit) / _HUNDRED
            # ``hours_known`` = məxrəc yararlıdır (allowed > 0); strict ``>``.
            over_limit = allowed > 0 and (absence_hours or 0) > allowed
            barred = over_limit and not exempt and not resit_done

        exam_ok = graded and effective >= min_exam
        passed = graded and not barred and total >= pass_threshold and exam_ok
        failed = barred or (graded and not passed)

        # Köçürülmüş imtahansız səviyyə kursu (``finals.legacy_level_entry_only`` güzgüsü): keçilmiş, ÜOMG-dən xaric.
        entry_only = bool(frozen) and not graded and not barred and level_name
        if entry_only:
            passed, failed = True, False

        # ── Box-lar (academic_records._accumulate güzgüsü) ────────────────────
        if (passed or failed) and not entry_only:
            quality_points += total * credit
            gpa_credits += credit
        if passed:
            credits_earned += credit
        elif failed:
            fails += 1
            if barred:
                qb += 1
            elif graded:
                exam25 += 1
        else:
            ungraded += 1

    acc["credits_earned"] += credits_earned
    acc["fails"] += fails
    acc["qb"] += qb
    acc["exam25"] += exam25
    acc["ungraded"] += ungraded
    acc["quality_points"] += quality_points
    acc["gpa_credits"] += gpa_credits
