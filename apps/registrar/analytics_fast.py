"""Dövr analitikasının SÜRƏTLİ aqreqasiya yolu (2026-09 QA P2-2).

Niyə ayrıca yol var
-------------------
:func:`apps.registrar.analytics.build_period_analytics` bir semestrin BÜTÜN
yazılışlarını qiymətləndirir — rektor səviyyəsində bu, 19 643 sətirdir.  Sorğu
sayı onsuz da sabit idi (13 sorğu), amma ilk (keşsiz) açılış 3.0–3.9 s çəkirdi
və vaxtın demək olar hamısı **Python obyekt qurmağa** gedirdi (2026-09-05
profili, ``qa.rector``, kabinet səhifəsi):

* ``uuid.UUID.__init__`` 372 267 çağırış — psycopg2 hər UUID sütununu obyektə
  çevirir, sonra hər map axtarışı ``UUID.__hash__`` (435 033) + ``__eq__``
  (396 488) ödəyir;
* Django ``Model.__init__`` 91 255 çağırış — hər yazılış ``select_related``
  ilə açılış + fənn + qrup obyekti kimi materiallaşırdı;
* ``lookups.batch_process_rhs`` 0.57 s — map-lar ``id__in=[19 643 UUID]``
  siyahısı ilə çağırılırdı, hər sorğuda bütün siyahı yenidən hazırlanırdı;
* ``analytics._evaluate`` 19 643 çağırış — hər sətir üçün 18 açarlı nəticə
  dicti, ``exam_eligibility.resolve`` dicti, davamiyyət balı, status etiketləri
  və ``grading_scale.score_to_letter`` (hərf/GPA) hesablanırdı.

Panel isə həmin nəticənin YALNIZ doqquz sahəsini oxuyur (bax
:meth:`analytics._Bucket.add_row`): ``student``, ``absence_hours``,
``lesson_hours``, ``barred``, ``graded``, ``total``, ``passed``, ``failed``,
``credit``.  Hərf qiyməti, GPA, ``eligibility`` dicti, status etiketi/tooltip-i,
davamiyyət balı — heç biri panelə girmir.  Bu modul məhz o doqquz sahəni
hesablayır:

1. **Mətn açarlar.** Yazılış/tələbə/açılış birləşmə açarları SQL-də
   ``::text``-ə çevrilir (:func:`_text`), yəni psycopg2 UUID obyekti YARATMIR
   və map axtarışları sətir heşi ilə gedir.  UUID yalnız AÇILIŞ və PROQRAM
   səviyyəsində (bucket açarı, saat/donma körpüsü) qalır — 19 k əvəzinə ~2 k.
2. **Model obyekti yoxdur.** Yazılışlar ``values_list`` demətləri kimi gəzilir.
3. **Açılış-səviyyəli iş bir dəfə.** Sxem hədləri, komponent/dərs mənbəyi,
   auditoriya saatı, kredit, «donmuşdur?» bayrağı və bucket etiketləri hər
   AÇILIŞ üçün bir dəfə hesablanır (açılış sayı yazılış sayından ~13× azdır).
4. **Alt-sorğu, siyahı yox.** Map-lara id-lər ``qs.values("id")`` kimi verilir
   → Django ``IN (SELECT …)`` yazır, 19 643 elementli parametr siyahısı
   ümumiyyətlə yaranmır.
5. **Birləşdirilmiş skan.** ``ComponentScore`` iki dəfə (generic + kollokvium)
   yox, şərti ``FILTER`` ilə BİR dəfə gəzilir; dərs balı cəmi isə yalnız
   generic komponenti OLMAYAN açılışlar üçün hesablanır (nəticəsi yalnız orada
   oxunur).

⚠️ **Riyaziyyat dəyişmir.**  Aşağıdakı düstur :func:`analytics._evaluate` +
:meth:`analytics._Bucket.add` cütünün güzgüsüdür və
``tests/test_analytics_fast_path.py`` iki yolu eyni «çirkli» fikstura üzərində
müqayisə edərək kilidləyir.  Düsturun hər hansı qolu dəyişəndə HƏR İKİ yer
dəyişməlidir (test əks halda qırılır).

⚠️ Eyni playbook akademik-qeyd XÜLASƏSİ üçün ``apps.accounts.academic_summary``
modulunda tətbiq olunub (P2-19).  Oradakı köməkçilər bu modulun köməkçilərinin
əkizidir; ``apps.registrar`` ``apps.accounts``-u idxal EDƏ BİLMƏZ (modul sərhəd
qapısı), ona görə birləşdirmə yalnız əks istiqamətdə — accounts tərəfindən —
mümkündür və ayrıca işdir.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Count, DecimalField, F, IntegerField, Q, Sum, TextField, Value
from django.db.models.functions import Cast, Least

from apps.registrar import (
    analytics,
    credit_source,
    entry_standard,
    exam_eligibility,
    language_level_analytics,
    language_level_grading,
    part_time,
    selfwork_points,
)
from apps.registrar.finals import effective_exam_score
from apps.registrar.models import (
    AssessmentComponent,
    AssessmentScheme,
    ComponentScore,
    CourseOffering,
    Enrollment,
    FinalGrade,
    LessonMark,
    ResitRecord,
    ResitStatus,
    StudentAcademicRecord,
)
from core.program_codes import program_display_code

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

#: Giriş balına töhfə verən komponent növləri (generic = dərs cəmini ƏVƏZ edir,
#: kollokvium = həmişə ÜSTƏGƏL) — ``analytics.build_evaluation_maps_for`` güzgüsü.
_GENERIC_KIND = "generic"
_KOLLOKVIUM_KIND = "kollokvium"
_SELF_WORK_KIND = "self_work"
_ENTRY_KINDS = (_GENERIC_KIND, _KOLLOKVIUM_KIND)
_CREATIVE_KIND = "creative_work"  # «Fərdi yaradıcılıq işi» (sahib 2026-12-04, ``entry_standard``)

#: Tələbə qeydi olmayan sətir üçün defolt: (qayıb həddi, istisna, proqram yoxdur).
_NO_RECORD = (_DEFAULT_ABSENCE_LIMIT, False, None, "", "")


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

    ⚠️ Cəmi ``None`` olan açar lüğətə düşmür — çağıran onu ``_ZERO`` defolt ilə
    oxuyur, yəni nəticə ``analytics``-dəki ``total or Decimal("0")`` ilə eynidir."""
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

    Qayda TƏK yerdədir (:func:`apps.registrar.selfwork_points.selfwork_totals`);
    burada yalnız açar ``_text`` çevirməsi ilə verilir (UUID obyekti yaranmır)."""
    return selfwork_points.selfwork_totals(enrollment_ids, key=_text("enrollment_id"))


def _lesson_sum_map(enrollment_ids, offering_ids) -> dict:
    """Dərs balı ``{açar: LessonTotals}`` (cəm/say, seminar və lab ayrıca) — YALNIZ generic komponenti
    OLMAYAN açılışlar (və Midterm rejimində bütün açılışlar — aktivlik ortası üçün) üzrə, TƏK sorğu.

    ``analytics`` bunu bütün yazılışlar üçün hesablayır, amma nəticə yalnız
    ``use_components`` yanlış olan açılışlarda oxunur — komponentli açılışın
    dərs cəmi heç vaxt heç nəyə təsir etmir.  Süzgəc rəqəmləri dəyişmir, yalnız
    işi atır.  Dərs növü üzrə qruplaşma birgə cəmi dəyişmir (köhnə qol ``.total`` oxuyur)."""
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
    """``student_id`` (mətn) → (qayıb həddi %, istisna, proqram id/ad/şifr).

    ``analytics._record_map`` güzgüsü: HEÇ BİR ``is_active`` süzgəci yoxdur və
    eyni tələbənin birdən çox qeydi olsa SONUNCU qalır.  Fərq yalnız odur ki,
    burada model obyekti yox, skalyarlar oxunur; ``display_code`` isə modelin
    ``@property``-si deyil, onun altındakı saf funksiya ilə qurulur (eyni
    qayda — bax :func:`core.program_codes.program_display_code`)."""
    rows = (
        StudentAcademicRecord.objects.filter(organization=organization, student_id__in=student_ids)
        .annotate(key_text=_text("student_id"))
        .values_list(
            "key_text",
            "program__absence_limit_percent",
            "national_athlete_exemption",
            "program_id",
            "program__name",
            "program__official_code",
            "program__legacy_official_code",
        )
    )
    return {
        key: (limit, exempt, program_id, name, program_display_code(official, legacy))
        for key, limit, exempt, program_id, name, official, legacy in rows
    }


# ── Açılış-səviyyəli sabitlər (yazılış başına DEYİL, açılış başına bir dəfə) ──


def _offering_info(offering_ids, *, midterm=False, with_bits=False) -> tuple[dict, list]:
    """``offering_id`` (mətn) → açılışın bütün sabitləri, tək demət halında.

    Demət: ``(entry_max, pass_threshold, min_exam, komponentlidir?,
    auditoriya_saatı, kredit, donmuşdur?, offering_id, group_id, qrup_adı,
    fənn_adı, fənn_şifri, sərbəst_iş_komponenti_var?, seminar/lab maskası, fənn_id, intensivdir?)``. ``kredit`` KATALOQ
    dəyəridir — tələbənin plan krediti dövrə (R01) :mod:`credit_source` ilə döngüdə həll olunur.  ``midterm`` — dövr Midterm
    rejimindədir (:mod:`apps.registrar.entry_standard`): dərs balları bütün açılışlar üçün oxunur.
    ``with_bits`` — 5 + 5 aktivlik üçün açılışın maskası EYNİ açılış sorğusunda (sahib 2026-10-10; əlavə sorğu yox).

    ``analytics._evaluate`` bunların hamısını HƏR yazılış üçün yenidən açırdı
    (sxem axtarışı, dəst üzvlüyü, ``lesson_hours_for``, ``ects`` çevirmə), bucket
    etiketlərini isə ``select_related`` ilə gələn model obyektlərindən oxuyurdu.

    İkinci qaytarma dəyəri — dərs balı cəmi LAZIM olan açılışların id-ləri
    (generic komponenti olmayanlar); bax :func:`_lesson_sum_map`."""
    # Açılış sətirləri ƏVVƏL oxunur: əhatəsi boş olan aktorda (məs. altında
    # açılış olmayan kafedra) qalan beş sorğu ümumiyyətlə getmir — köhnə yolun
    # «yazılış yoxdursa dərhal qayıt» qısa-qapanması ilə eyni ucuzluq.
    bits = entry_standard.activity_bits_expression() if with_bits else Value(0, output_field=IntegerField())
    rows = list(
        CourseOffering.objects.filter(id__in=offering_ids)
        .annotate(key_text=_text("id"), ems_activity_bits=bits)
        .values_list(
            "id",
            "key_text",
            "lesson_hours",
            "subject__ects",
            "subject__name",
            "subject__code",
            "group_id",
            "group__name",
            "ems_activity_bits",
            "subject_id",
            "course_format",
        )
    )
    if not rows:
        return {}, []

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
    # açılış sayı qədər UUID (yazılış səviyyəsində 19× çox olardı).
    hours_fallback = exam_eligibility.lesson_hours_map(offering_ids)
    frozen = exam_eligibility.frozen_offering_ids(offering_ids)

    info: dict = {}
    lesson_source_ids: list = []
    for (
        offering_id,
        key,
        lesson_hours,
        ects,
        subject_name,
        subject_code,
        group_id,
        group_name,
        activity_bits,
        subject_id,
        course_format,
    ) in rows:
        entry_max, pass_threshold, min_exam = schemes.get(key, _DEFAULT_SCHEME)
        # ``exam_eligibility.lesson_hours_for`` güzgüsü: kanonik saat 0/None
        # olduqda açılışın bütün dərslərinin saat cəmi işlədilir.
        hours = Decimal(lesson_hours or 0)
        if hours <= 0:
            hours = Decimal(hours_fallback.get(offering_id, 0) or 0)
        use_components = key in with_components
        if midterm or not use_components:
            lesson_source_ids.append(offering_id)
        info[key] = (
            Decimal(entry_max),
            pass_threshold,
            min_exam,
            use_components,
            hours,
            int(ects or 0),
            offering_id in frozen,
            offering_id,
            group_id,
            group_name,
            subject_name,
            subject_code,
            key in with_selfwork,
            int(activity_bits or 0),
            subject_id,
            part_time.graded_as_intensive(course_format, offering_id),
        )
    return info, lesson_source_ids


# ── Aqreqasiya ───────────────────────────────────────────────────────────────


def build_period_analytics(*, organization, period, scope_q=None) -> dict:
    """:func:`analytics.build_period_analytics`-in obyektsiz gövdəsi.

    Eyni payload-u qaytarır (``totals`` / ``programs`` / ``groups`` / ``at_risk``);
    aqreqasiya ``analytics._Bucket`` üzərində gedir ki, xülasə düsturu (keçid
    faizi, ÜOMG, qayıb faizi) TƏK yerdə qalsın."""
    enrollment_qs = Enrollment.objects.filter(organization=organization, offering__period=period)
    if scope_q is not None:
        enrollment_qs = enrollment_qs.filter(scope_q)
    flat = enrollment_qs.exclude(status=Enrollment.Status.DROPPED)

    # ⚠️ İd-lər ALT-SORĞU kimi ötürülür (siyahı kimi yox) — bax modul
    # docstring-i, 4-cü bənd.
    enrollment_ids = flat.values("id")
    # Dövrün rejimi BİR dəfə (bütün yazılışlar bu dövrdədir) — Midterm-də sillabus standartı.
    midterm = entry_standard.period_is_midterm(period, organization)
    # Yeni qaydanın RİM bayraqları BİR dəfə (sətir başına oxu yox — sahib 2026-10-10).
    flags = entry_standard.rule_flags()
    info, lesson_source_ids = _offering_info(
        flat.values("offering_id"), midterm=midterm, with_bits=midterm and flags.activity_split
    )
    if not info:
        # Yazılış yoxdursa açılış da yoxdur (FK NOT NULL) — köhnə yolun
        # ``if not enrollments`` qolu ilə eyni payload.
        return {"has_data": False, "period": period, "totals": None, "programs": [], "groups": [], "at_risk": []}

    creative_sums: dict | None = {} if midterm and flags.creative_subjects else None
    component_sums, kollokvium_sums = _component_sum_maps(enrollment_ids, creative_sums)
    # Sərbəst iş söndürülmüş Midterm dövründə sayılmır — cəmi oxunmur da (keçmiş dövrdə həmişə sayılır).
    selfwork_sums = _selfwork_map(enrollment_ids) if not midterm or flags.selfwork else {}
    lesson_totals = _lesson_sum_map(enrollment_ids, lesson_source_ids)
    exams = _exam_map(enrollment_ids)
    resits = _resit_map(enrollment_ids)
    records = _record_map(organization, flat.values("student_id"))
    # Qiyabi tələbədə fəallıq üçün 1 qiymət kifayətdir (sahib 2026-12-03) — yalnız 1 qiymətli tələbə olanda TƏK sorğu.
    part_time_students = part_time.PendingPartTime({organization.pk: flat.values("student_id")})
    # R01: tələbənin plan krediti (fənn + semestr → kataloq) — 2 sabit sorğu, sətir başına lüğət axtarışı.
    credits = credit_source.resolver_for_students(
        organization, flat.values("student_id"), subject_ids={row[14] for row in info.values()}
    )

    # Səviyyə qaydası donmuş (köçürülmüş) açılışa aid deyil (``language_level_grading.is_level`` güzgüsü, 2026-11-09).
    level_ids = [row[7] for row in info.values() if language_level_grading.is_graded_name(row[10]) and not row[6]]
    level_results = (
        language_level_analytics.results_for(flat, organization=organization, offering_ids=level_ids)
        if level_ids
        else {}
    )
    overall = analytics._Bucket("overall", "")
    programs: dict = {}
    groups: dict = {}
    subjects: dict = {}

    # (açılış, hədd%) → icazəli saat — ``resolve``-un arifmetikası açılış başına
    # təkrarlanmasın deyə yaddaşda saxlanılır.
    allowed_memo: dict = {}

    rows = flat.annotate(
        enrollment_text=_text("id"),
        student_text=_text("student_id"),
        offering_text=_text("offering_id"),
    ).values_list("enrollment_text", "student_text", "offering_text", "absence_hours", "legacy_qb_fail")

    for enrollment_key, student_key, offering_key, absence_hours, legacy_qb in rows.iterator(chunk_size=5000):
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
            offering_id,
            group_id,
            group_name,
            subject_name,
            subject_code,
            has_selfwork,
            activity_bits,
            subject_id,
            intensive,
        ) = info[offering_key]
        limit, exempt, program_id, program_name, program_code = records.get(student_key, _NO_RECORD)
        credit = credits.credit(student_key, subject_id, period=period, catalogue=credit)

        # ── Giriş balı (gradebook.entry_score_for güzgüsü) ────────────────────
        totals = lesson_totals.get(enrollment_key)
        if midterm:
            # Sillabus standartı — TƏK düstur ``entry_standard``-da (analytics._evaluate ilə eyni).
            entry = entry_standard.compose_from_totals(
                cap=entry_max,
                lesson_hours=lesson_hours,
                absence_hours=absence_hours,
                limit_percent=limit,
                exempt=exempt,
                lesson_totals=totals or entry_standard.LessonTotals(),
                activity_bits=activity_bits,
                interim_total=kollokvium_sums.get(enrollment_key, _ZERO),
                selfwork_points=selfwork_sums.get(enrollment_key, _ZERO),
                selfwork_counted=has_selfwork,
                flags=flags,
                # Intensiv jurnalda da 1 qiymət kifayətdir (sahib 2026-12-07) — açılış sorğusundan, əlavə sorğusuz.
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
            # faktiki nəticəsi göstərilir) — ``resolve(frozen=True)`` güzgüsü; köhnə q/b qərarı istisnadır
            # (``finals.legacy_attendance_fail`` güzgüsü, SYS-1).
            barred = bool(legacy_qb) and effective is None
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
        absent = absence_hours or 0

        if enrollment_key in level_results:
            level_result = level_results[enrollment_key]
            barred, graded, total, passed, failed = (
                level_result[k] for k in ("barred", "graded", "total", "passed", "failed")
            )
        # Köçürülmüş imtahansız səviyyə kursu (``finals.legacy_level_entry_only`` güzgüsü): keçilmiş, ÜOMG-dən xaric.
        entry_only = bool(frozen) and not graded and not barred and language_level_grading.is_level_name(subject_name)
        if entry_only:
            passed, failed = True, False
        in_gpa = False if entry_only else None
        overall.add_row(student_key, absent, lesson_hours, barred, graded, total, passed, failed, credit, in_gpa=in_gpa)

        if program_id is not None:
            bucket = programs.get(program_id)
            if bucket is None:
                bucket = programs[program_id] = analytics._Bucket(program_id, program_name, program_code)
            bucket.add_row(
                student_key, absent, lesson_hours, barred, graded, total, passed, failed, credit, in_gpa=in_gpa
            )

        if group_id is not None:
            bucket = groups.get(group_id)
            if bucket is None:
                bucket = groups[group_id] = analytics._Bucket(group_id, group_name)
            bucket.add_row(
                student_key, absent, lesson_hours, barred, graded, total, passed, failed, credit, in_gpa=in_gpa
            )

        bucket = subjects.get(offering_id)
        if bucket is None:
            bucket = subjects[offering_id] = analytics._Bucket(offering_id, subject_name, subject_code)
        bucket.add_row(student_key, absent, lesson_hours, barred, graded, total, passed, failed, credit, in_gpa=in_gpa)

    return analytics.assemble_payload(period, overall, programs, groups, subjects)


__all__ = ["build_period_analytics"]
