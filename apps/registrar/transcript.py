"""Transkript + GPA (U5) — read-only aggregation over the final results.

A transcript groups a student's enrollments by academic period (semester) and,
for each, reuses :func:`finals.compute_final_result` to get the letter grade +
GPA point. The cumulative GPA is **credit-weighted** (Boloniya/ECTS), matching
the official AZ university "ÜOMG" (Ümumi Orta Qiymət Göstəricisi):

    ÜOMG = Σ(gpa_point × credit) / Σ(credit)   over courses with a definite result

A course counts toward the GPA once its result is definite (``passed`` or
``failed`` — a bar counts as a failed attempt); a still-ungraded course is "in
progress" and excluded until it has an exam/resit score. Earned credits are the
credits of *passed* courses only. This layer is additive and pure-read — it adds
no models and never writes.

On top of the flat per-semester grouping (``semesters``, kept for backward
compatibility), the semesters are also folded into ``years`` — one bucket per
academic year (e.g. "2024-2025") holding its semesters (Payız / Yaz / Yay, in
chronological order) plus a year-level credit-weighted ÜOMG — so the official
"AKADEMİK TRANSKRİPT" layout (UNEC-style: one row of academic-year blocks, two
semester columns each) can be rendered directly off the returned structure.
"""

from __future__ import annotations

import datetime as dt
from decimal import ROUND_HALF_UP, Decimal

from django.utils import timezone

from apps.registrar import (
    analytics,
    credit_recognition_read,
    credit_source,
    exam_eligibility,
    exempt_final,
    finals,
    finals_batch,
    legacy_grade_read,
    record_duplicates,
    retake_queries,
    student_teacher_names,
)
from apps.registrar.models import Enrollment, StudentAcademicRecord

_TWO_PLACES = Decimal("0.01")


def _round2(value: Decimal) -> Decimal:
    return value.quantize(_TWO_PLACES, rounding=ROUND_HALF_UP)


def _credit_for(offering) -> int:
    """KATALOQ krediti (``Subject.ects``) — yalnız həlledici nəticəsi verilməyəndə geri çəkilmə.

    R01 (2026-10-21): transkriptin krediti tələbənin TƏDRİS PLANI sətrindəndir (fənn + semestr, > 0), yoxdursa
    kataloq — :func:`credit_source.credits_for_enrollments` (``build_student_transcript`` onu bir dəfə qurur)."""
    return int(getattr(offering.subject, "ects", 0) or 0)


def _grade_point(result) -> Decimal:
    return Decimal(str(result.get("gpa") or "0"))


def _build_row(enrollment, organization=None, *, exempt=False, hours_map=None, batch=None, credit=None):
    offering = enrollment.offering
    result = finals.compute_final_result(
        enrollment=enrollment, organization=organization, exempt=exempt, hours_map=hours_map, batch=batch
    )
    credit = _credit_for(offering) if credit is None else int(credit)
    # Definite outcome → contributes to GPA; still-open course is excluded.
    in_gpa = bool(result["passed"] or result["failed"]) and not result.get("uomg_excluded", False)
    return {
        "enrollment": enrollment,
        # Köçürülmüş qiymət nişanının SABİT qoşma açarı (bax
        # ``legacy_grade_read.attach_legacy_provenance``).  Sətri fənn adı ilə
        # uyğunlaşdırmaq həm yanlış nişan, həm IDOR riski yaradardı.
        "enrollment_id": enrollment.id,
        "offering": offering,
        "subject": offering.subject,
        "period": offering.period,
        "credit": credit,
        "result": result,
        "in_gpa": in_gpa,
        "quality_points": _grade_point(result) * credit if in_gpa else Decimal("0"),
    }


def _summarize(rows) -> dict:
    """Kredit-çəkili ÜOMG (100 bal) + kredit yekunları.

    AZ kredit sistemi (UNEC/AMU əsasnamələri): ÜOMG **100 bal** üzərindən hesablanır —

        ÜOMG = Σ(yekun_bal × kredit) / Σ(kredit)

    burada ``yekun_bal`` fənnin 100-lük yekun balıdır (``result["total"]``), cəm isə
    qəti nəticəli (keçmiş VƏ ya kəsilmiş) fənlər üzrədir — kəsilmiş fənn aşağı balı
    ilə ÜOMG-ni azaldır. Qazanılmış kredit yalnız KEÇİLMİŞ fənlərdir. (4.0-lıq GPA
    nöqtəsi ``finals.score_to_letter``-də hərf üçün qalır, amma ÜOMG artıq ondan
    asılı deyil.)"""
    gpa_credits = sum((r["credit"] for r in rows if r["in_gpa"]), 0)
    score_points = sum(
        (Decimal(str(r["result"]["total"])) * r["credit"] for r in rows if r["in_gpa"]),
        Decimal("0"),
    )
    earned_credits = sum((r["credit"] for r in rows if r["result"]["passed"]), 0)
    # ⚠️ Məxrəc sıfır olduqda ``0.00`` QAYTARILMIR — bax
    # :func:`exam_eligibility.uomg_from`.  Rəsmi transkriptdə sıfır «tələbə sıfır
    # bal aldı» kimi oxunur; halbuki bu, «məlumat yoxdur» halıdır (231 tələbənin
    # BÜTÜN ÜOMG-daşıyan sətirləri köhnə sistemdə nəticəsizdir).
    uomg, available = exam_eligibility.uomg_from(score_points, gpa_credits)
    return {
        "gpa": uomg,  # geriyə-uyğunluq: bütün "ÜOMG" göstəriciləri bu dəyəri oxuyur (indi 100 bal)
        "uomg": uomg,  # ÜOMG (100 bal) — açıq ad; ``None`` = hesablana bilmir
        "uomg_available": available,
        "quality_points": _round2(score_points),
        "credits_gpa": gpa_credits,
        "credits_earned": earned_credits,
    }


def _season_of(period) -> str:
    """Semestrin fəsil adı (Payız/Yaz/Yay) — başlanğıc ayından (page_contexts-in
    ``_season_label`` ilə eyni qayda, qısa forma: "semestri" şəkilçisiz, çünki
    rəsmi transkriptdə fəsil adı sütun/başlıq kimi tək başına göstərilir)."""
    start_date = getattr(period, "start_date", None)
    month = start_date.month if start_date else 9
    if month >= 8 or month == 12:
        return "Payız"
    if month <= 5:
        return "Yaz"
    return "Yay"


def _year_label(period) -> str:
    """Rəsmi transkript başlığı üçün "2024-2025" formatı (year_display-in
    defis-li variantı — UNEC nümunəsində "Akademik il 2025-2026" kimi göstərilir)."""
    return (getattr(period, "year_display", "") or "").replace("/", "-")


def _group_by_year(semesters: list[dict]) -> list[dict]:
    """Fold the chronological semester list into one bucket per academic year
    (each already carrying its ``season``/``year_key`` from the caller), with a
    year-level credit-weighted ÜOMG computed over all of that year's rows."""
    years: list[dict] = []
    by_year: dict = {}
    for bucket in semesters:
        year_key = bucket["year_key"]
        year_bucket = by_year.get(year_key)
        if year_bucket is None:
            year_bucket = {"year_key": year_key, "year_label": bucket["year_label"], "semesters": []}
            by_year[year_key] = year_bucket
            years.append(year_bucket)
        year_bucket["semesters"].append(bucket)

    for year_bucket in years:
        year_rows = [row for sem in year_bucket["semesters"] for row in sem["rows"]]
        year_bucket.update(_summarize(year_rows))
    return years


def student_record_enrollments(*, student, organization):
    """Akademik qeydə DAXİL OLAN qeydiyyatlar — TƏK mənbə.

    Həm ağır transkript aqreqasiyası (``build_student_transcript``), həm də ucuz
    sətir sayğacı (``count_student_record_rows``) məhz bu çoxluqdan çıxır. Beləcə
    kabinetdə göstərilən sətir sayı ilə tab/badge sayğacı heç vaxt ayrılmır —
    "hansı qeydiyyat sayılır?" qaydası tək yerdə yazılıb.
    """
    return Enrollment.objects.filter(organization=organization, student=student).exclude(
        status=Enrollment.Status.DROPPED
    )


def _exempt_items(organization, student, overridden, *, student_view=False) -> list:
    """Fəndən azad tələbənin İmtahan Mərkəzinin yazdığı yekun balı (100 üzərindən, sahib 2026-12-08).

    Tanınma ilə eyni qayda: (fənn, dövr) cütünün jurnal sətrini ƏVƏZ edir; tanınma varsa o üstündür."""
    items = exempt_final.student_items(organization, getattr(student, "pk", None), student_view=student_view)
    return [item for item in items if (item["subject"].pk, item["period"].pk) not in overridden]


def _pairs(items) -> set:
    return {(item["subject"].pk, item["period"].pk) for item in items}


def count_student_record_rows(*, student, organization) -> int:
    """``build_student_overall_record``-un qaytaracağı sətir sayı — tək ``COUNT(*)``.

    Ağır hesablamanı (hər qeydiyyat üçün giriş balı + yekun + təkrar imtahan
    sorğuları) işə salmadan sayğacı doldurmaq üçün; sətirlərin ÖZÜ lazım olanda
    ``build_student_overall_record`` çağırılır.
    """
    if organization is None or student is None:
        return 0
    today = timezone.localdate()
    rows = [
        (pk, subject_id, period_id, bool(end and end < today))
        for pk, subject_id, period_id, end in student_record_enrollments(
            student=student, organization=organization
        ).values_list("pk", "offering__subject_id", "offering__period_id", "offering__period__end_date")
    ]
    # Boş dublikat sətir siyahısında olmadığı kimi sayğacda da yoxdur (``record_duplicates``, SYS-1).
    hidden = record_duplicates.empty_duplicate_ids(rows)
    recognitions = credit_recognition_read.active_for_student(organization, getattr(student, "pk", None))
    overridden = credit_recognition_read.override_keys(recognitions)
    exempt_items = _exempt_items(organization, student, overridden)
    if not recognitions and not exempt_items:
        return len(rows) - len(hidden)
    # Tanınma / azad yekunu jurnal sətrini əvəz edir (``build_student_transcript``) — əvəzlənən sətir sayılmır.
    overridden = overridden | _pairs(exempt_items)
    kept = [(subject_id, period_id) for pk, subject_id, period_id, _ended in rows if pk not in hidden]
    return sum(1 for pair in kept if pair not in overridden) + len(recognitions) + len(exempt_items)


def _period_started(period, today) -> bool:
    """Semestr başlayıbmı — başlama tarixi yoxdursa başlamış sayılır (köhnə dövrlər)."""
    start = getattr(period, "start_date", None)
    return start is None or start <= today


def build_student_transcript(
    *, student, organization, program=None, student_view=False, started_only=False, today=None
):
    """Full transcript for one student: chronological semesters + cumulative GPA.

    Only the requesting student's own enrollments are read; tenant isolation is
    inherited from the active request (RLS). Returns ``has_record=False`` when the
    student has no enrollments yet so the cabinet renders a friendly placeholder.
    """
    enrollments = list(
        student_record_enrollments(student=student, organization=organization)
        .select_related(
            "offering",
            "offering__subject",
            "offering__period",
            "offering__assessment_scheme",
            "offering__instructor",
        )
        .order_by("offering__period__start_date", "offering__subject__code")
    )
    # «Xarici nəticə tanınıb» (2026-10-25): qüvvədə olan tanınma (fənn + semestr) həmin cütün jurnal sətrini
    # ƏVƏZ edir — sətir tanınmış balla aşağıda əlavə olunur, ÜOMG / kredit ondan hesablanır.
    # Eyni fənnin eyni semestrdə imtahansız BOŞ dublikatı göstərilmir (``record_duplicates``, SYS-1) — dublikat
    # yoxdursa sorğu da yoxdur.
    ended_before = timezone.localdate()
    hidden = record_duplicates.empty_duplicate_ids(
        [
            (e.pk, e.offering.subject_id, e.offering.period_id, bool(e.offering.period.end_date < ended_before))
            for e in enrollments
        ]
    )
    recognitions = credit_recognition_read.active_for_student(organization, getattr(student, "pk", None))
    overridden = credit_recognition_read.override_keys(recognitions)
    exempt_items = _exempt_items(organization, student, overridden, student_view=student_view)
    overridden = overridden | _pairs(exempt_items)
    enrollments = [
        e for e in enrollments if e.pk not in hidden and (e.offering.subject_id, e.offering.period_id) not in overridden
    ]
    if started_only:
        # Sahib 2026-10-26: rəsmi transkriptdə hələ BAŞLAMAMIŞ semestr (məs. payızda «Yaz 2026/2027») göstərilmir.
        today = today or timezone.localdate()
        enrollments = [e for e in enrollments if _period_started(e.offering.period, today)]
        recognitions = [item for item in recognitions if _period_started(item.period, today)]
        exempt_items = [item for item in exempt_items if _period_started(item["period"], today)]
    if not enrollments and not recognitions and not exempt_items:
        return {
            "has_record": False,
            "student": student,
            "semesters": [],
            "years": [],
            # Qeydiyyat yoxdursa ÜOMG də yoxdur — sıfır DEYİL (bax _summarize).
            "cumulative_gpa": None,
            "cumulative_gpa_available": False,
            "total_credits_earned": 0,
            "total_credits_gpa": 0,
            "quality_points": Decimal("0.00"),
            "ects_total": int(getattr(program, "ects_total", 0) or 0) if program else 0,
        }

    # İdmançı istisnası tələbə üzrə BİR dəfə oxunur və hər sətrə ötürülür —
    # ``compute_final_result`` onu sətir-sətir sorğulamasın (2026-08-31, 3-cü bloker).
    exempt = bool(
        StudentAcademicRecord.objects.filter(organization=organization, student=student)
        .values_list("national_athlete_exemption", flat=True)
        .first()
    )
    # Sətir-sətir oxumalar (komponent balları, sərbəst iş sayğacı,
    # ``FinalGrade``/``ResitRecord``, donma dəsti, qayıb həddi, məxrəc fallback-ı)
    # BİR dəfə: 59 fənnli real tələbədə ~690 sorğu idi (2026-09-02 ölçməsi).
    batch = finals_batch.build(enrollments, organization=organization) if enrollments else None
    if student_view and batch is not None:
        # Sahib 2026-10-25: kağız imtahan nəticəsi tələbəyə təsdiqdən ``exam.score_release_hours`` sonra görünür.
        from . import exam_score_release

        exam_score_release.mask_for_student(batch, enrollments)
    # ⚠️ 2026-09-10: ``hours_map`` ayrıca OXUNMUR. ``finals_batch.build`` eyni
    # açılış id-ləri üçün onsuz da ``lesson_hours_map``-i qurur və
    # ``compute_final_result`` ``hours_map=None`` olduqda ``batch.hours_map``-a
    # geri çəkilir — əvvəl eyni ``SUM(lesson.hours)`` sorğusu İKİ dəfə gedirdi
    # (transkript, transkript PDF-i və akademik-qeyd drill-down-u üçün).
    # Kredit: tələbənin planı (fənn + semestr) → kataloq — 2 sabit sorğu (R01, ``credit_source``).
    credits = credit_source.credits_for_enrollments(enrollments, organization=organization)
    rows = [_build_row(e, organization, exempt=exempt, batch=batch, credit=credits.get(e.pk)) for e in enrollments]
    # Köçürülmüş qiymət nişanı BURADA qoşulur — transkript ekranı, transkript
    # PDF-i və «Ümumi tədris məlumatı» üçün TƏK mənbə.  Hər səth özü qoşsaydı
    # eyni sətir bir ekranda nişanlı, digərində nişansız görünərdi (məhz bu
    # sürüşmə ``exam_eligibility`` docstring-indəki 2026-08-31 auditinin
    # mövzusudur).  Maliyyəti: tələbə başına bir toplu sorğu dəsti.
    legacy_grade_read.attach_legacy_provenance(rows, organization=organization)
    # 25% təkrar imtahan izi (2026-10-18): «Əsas imtahan: 32 → 25%: 61» — tək sorğu. Yekunun ÖZÜ dəyişmir:
    # ``compute_final_result`` tamamlanmış təkrar imtahan balını (``ResitRecord``) onsuz da qüvvədə olan sayır.
    lines = retake_queries.result_lines(
        organization=organization, enrollment_ids=[row["enrollment_id"] for row in rows]
    )
    for row in rows:
        row["retake"] = lines.get(row["enrollment_id"])
    rows.extend(credit_recognition_read.transcript_row(item, organization) for item in recognitions)
    if exempt_items:
        exempt_credits = credit_source.credits_for_enrollments(
            [item["enrollment"] for item in exempt_items], organization=organization
        )
        rows.extend(
            exempt_final.transcript_row(item, organization, credit=exempt_credits.get(item["enrollment"].pk))
            for item in exempt_items
        )
    rows.sort(key=lambda row: (row["period"].start_date or dt.date.min, row["subject"].code or ""))

    # Group into semesters, preserving the chronological (period) order.
    semesters: list[dict] = []
    by_period: dict = {}
    for row in rows:
        period = row["period"]
        bucket = by_period.get(period.id)
        if bucket is None:
            bucket = {"period": period, "rows": []}
            by_period[period.id] = bucket
            semesters.append(bucket)
        bucket["rows"].append(row)

    for bucket in semesters:
        bucket.update(_summarize(bucket["rows"]))
        # Köçürülmüş nəticənin OXUNAN qeydi semestr blokunda BİR dəfə çıxır
        # (sətir-sətir yox — ölçmə üçün bax ``LEGACY_SEMESTER_CHECK_NOTICE``).
        bucket.update(legacy_grade_read.semester_notice_flags(bucket["rows"]))
        period = bucket["period"]
        bucket["season"] = _season_of(period)
        bucket["year_label"] = _year_label(period)
        bucket["year_key"] = period.year_display

    overall = _summarize(rows)
    return {
        "has_record": True,
        "student": student,
        "semesters": semesters,
        "years": _group_by_year(semesters),
        "cumulative_gpa": overall["gpa"],
        "cumulative_gpa_available": overall["uomg_available"],
        "quality_points": overall["quality_points"],
        "total_credits_gpa": overall["credits_gpa"],
        "total_credits_earned": overall["credits_earned"],
        "ects_total": int(getattr(program, "ects_total", 0) or 0) if program else 0,
    }


def student_credit_totals(*, student, organization, today=None) -> dict:
    """Boloniya kredit yekunu: TOPLANMIŞ (keçilmiş) + hazırda DAVAM EDƏN ECTS.

    Niyə ayrıca funksiya (2026-08-24 QA): «Fənlərim» bölməsindəki ECTS qutusu
    krediti ``Enrollment.status``-dan oxuyurdu — ``COMPLETED`` isə istehsal
    kodunda heç vaxt təyin olunmur (yalnız demo seed yazır), ona görə *hər*
    tələbədə ``earned=0`` çıxırdı, «davam edən» isə tələbənin İNDİYƏ QƏDƏR
    keçdiyi bütün fənlərin cəmi olurdu (köçürülmüş tələbədə 294 kredit «davam
    edir»). Status DƏYİŞDİRİLMİR — o, layihədə həm də yazı/görünmə qapısıdır
    (``gradebook.save_marks``, ``journal_extras`` jurnal/sərbəst-iş siyahıları,
    ``exam_bridge`` yalnız ``ENROLLED`` süzür), tarixi qeydiyyatları
    ``COMPLETED`` etmək imtahan mərkəzinin doldurmalı olduğu köhnə jurnalları
    gizlədər və redaktə olunmaz edərdi. Ona görə kredit
    artıq QİYMƏTLƏRDƏN — transkriptlə EYNİ keçmə qaydası ilə — hesablanır.

    Performans (seçilmiş yol və NİYƏ): sadəcə ``build_student_transcript``
    çağırmaq olardı, amma o, sətir-sətir ``finals.compute_final_result``
    işlədir (fənn başına ~7 sorğu; 59 fənnli real tələbədə 517 sorğu ölçüldü),
    bu funksiya isə tələbə kabinetinin HƏR açılışında işləyir. Ona görə burada
    ``analytics.build_evaluation_maps`` + ``analytics.evaluate_enrollment``
    bulk yolu işlədilir: sabit ~10 sorğu, qeydiyyat sayından asılı deyil.
    Bu, riyaziyyatı TƏKRAR YAZMAQ demək deyil — ``analytics._evaluate``
    ``compute_final_result``-un rəsmi güzgüsüdür və ``test_analytics.py``
    konsistensiya testi ilə ona kilidlənib; üstəlik staff tərəfdəki akademik-
    qeyd icmalı (``apps.accounts.academic_records``) da eyni yolu işlədir.
    Hesablanmış dəyəri saxlamaq (miqrasiya) düşünülmədi: 517 → ~10 sorğu
    onsuz da kifayət qədər ucuzdur, denormallaşma isə yeni sinxronlaşma
    borcu yaradardı (bax hesabat).

    * ``earned``      — KEÇİLMİŞ fənlərin ECTS cəmi (``transcript``-in
      ``total_credits_earned``-i ilə eyni qayda: ``result["passed"]``).
    * ``in_progress`` — «davam edir» hərfi mənada: hələ BİTMƏMİŞ dövrdəki
      (``period.end_date >= bugün``) və hələ keçilməmiş qeydiyyatların ECTS-i.
      Bitmiş semestrdə kəsilmiş fənn nə toplanmışdır, nə də davam edən.
    """
    today = today or timezone.localdate()
    enrollments = list(
        Enrollment.objects.filter(organization=organization, student=student)
        .exclude(status=Enrollment.Status.DROPPED)
        .select_related("offering", "offering__subject", "offering__period")
    )
    # Tanınmış xarici nəticə (2026-10-25) — kredit TOPLANMIŞDIR; əvəz etdiyi jurnal sətri sayılmır.
    # Eyni fənnin eyni semestrdə imtahansız BOŞ dublikatı göstərilmir (``record_duplicates``, SYS-1) — dublikat
    # yoxdursa sorğu da yoxdur.
    ended_before = timezone.localdate()
    hidden = record_duplicates.empty_duplicate_ids(
        [
            (e.pk, e.offering.subject_id, e.offering.period_id, bool(e.offering.period.end_date < ended_before))
            for e in enrollments
        ]
    )
    recognitions = credit_recognition_read.active_for_student(organization, getattr(student, "pk", None))
    overridden = credit_recognition_read.override_keys(recognitions)
    exempt_items = _exempt_items(organization, student, overridden)
    overridden = overridden | _pairs(exempt_items)
    enrollments = [
        e for e in enrollments if e.pk not in hidden and (e.offering.subject_id, e.offering.period_id) not in overridden
    ]
    recognized = sum(int(item.credit or 0) for item in recognitions)
    passed_exempt = [item for item in exempt_items if item["score"] >= item["pass_threshold"]]
    if passed_exempt:  # azad yekunu keçid həddindədirsə kredit toplanmışdır (sahib 2026-12-08)
        credits = credit_source.credits_for_enrollments(
            [item["enrollment"] for item in passed_exempt], organization=organization
        )
        recognized += sum(int(credits.get(item["enrollment"].pk) or 0) for item in passed_exempt)
    if not enrollments:
        return {"earned": recognized, "in_progress": 0}

    maps = analytics.build_evaluation_maps(organization, enrollments)
    earned = recognized
    in_progress = 0
    for enrollment in enrollments:
        result = analytics.evaluate_enrollment(enrollment, maps)
        if result["passed"]:
            earned += result["credit"]
            continue
        end_date = getattr(enrollment.offering.period, "end_date", None)
        if end_date is None or end_date >= today:
            in_progress += result["credit"]
    return {"earned": earned, "in_progress": in_progress}


def _fail_reason_code(result) -> str:
    """Bir KƏSİLMİŞ nəticənin səbəb kodu — iki AYRI hal (q/b ≠ 25%):

    * ``"qb"``     — DAVAMİYYƏTDƏN kəsilib: qayıb dərs saatlarının 25%-ini keçdiyi
      üçün tələbə final imtahanına BURAXILMIR → fənn yenidən keçilməlidir (yenidən
      tədris). ``result["barred"]``.
    * ``"exam25"`` — İMTAHANDAN kəsilib: tələbə final imtahanına GİRİB, amma fənni
      keçə bilməyib → 25% (fənn haqqının 25%-i) ilə bir dəfə təkrar imtahan hüququ.
    * ``"total"``  — nadir/qeyri-müəyyən hal (imtahan qeyd olunmayıb).
    """
    return exam_eligibility.fail_reason_code(result)


def build_student_own_transcript(*, student, organization, program=None):
    """Tələbənin ÖZ transkripti — kağız imtahan nəticəsi gecikməsi ilə (``exam_score_release``, 2026-10-25)."""
    return build_student_transcript(student=student, organization=organization, program=program, student_view=True)


def build_student_own_record(*, student, organization):
    """Tələbənin ÖZ «Ümumi tədris məlumatı» / «Nəticələrim» — eyni gecikmə ilə."""
    return build_student_overall_record(student=student, organization=organization, student_view=True)


def _not_started(period) -> bool:
    start = getattr(period, "start_date", None)
    return bool(start and start > timezone.localdate())


def build_student_overall_record(*, student, organization, student_view=False):
    """Per-subject academic record for the "Ümumi tədris məlumatı" (overall
    academic record) cabinet section — every subject the student has ever
    taken, flattened + decorated with the teacher name and a fail-reason code,
    grouped by semester (newest first) for client-side search/filtering.

    Pure read; reuses :func:`build_student_transcript`'s enrollment
    aggregation instead of re-querying, so this layer never drifts from the
    transcript's pass/fail/letter logic. Also returns the distinct
    (year, season) option lists the cabinet's filter dropdowns need.
    """
    data = build_student_transcript(student=student, organization=organization, student_view=student_view)
    if not data["has_record"]:
        return {"has_record": False, "semesters": [], "year_options": [], "season_options": []}

    semesters: list[dict] = []
    year_options: list[str] = []
    season_options: list[str] = []
    # Bölünmüş jurnalda seminar müəllimi də (tələbənin öz payı) — MR-000490; bütün semestrlər üçün bir dəfə.
    teacher_names = student_teacher_names.teacher_names([row for sem in data["semesters"] for row in sem["rows"]])
    for sem in data["semesters"]:
        period = sem["period"]
        year_display = period.year_display
        # Fəsil AYRICA (Payız/Yaz/Yay) — period.name ("2024/2025 Payız semestri")
        # deyil; il artıq qrup başlığındadır, filtr yalnız fəsli süzsün.
        season = sem.get("season") or _season_of(period)
        if year_display not in year_options:
            year_options.append(year_display)
        if season not in season_options:
            season_options.append(season)

        rows = []
        for row in sem["rows"]:
            result = row["result"]
            teacher_name = teacher_names.get(row["enrollment_id"], "")
            if row.get("recognition"):  # tanınmış xarici nəticə — «Müəllim» sütununda qurum
                teacher_name = row["recognition"]["institution"]
            rows.append(
                {
                    # Legacy qiymət sübutları bu stabil FK ilə bulk şəkildə
                    # qoşulur; tələbə/tenant sərhədini subject adı ilə təxmin
                    # etmək həm yanlış uyğunlaşdırma, həm də IDOR riski yaradardı.
                    "enrollment_id": row["enrollment_id"],
                    # Nişan yuxarıdakı transkript qurucusundan gəlir — burada
                    # YENİDƏN sorğulanmır.  Xam faktlar da eyni oxumadan gəlir:
                    # «Nəticələrim» kartı onları açılan sübut panelində göstərir
                    # və İKİNCİ sorğu dəsti açmır (bax registrar.public).
                    "legacy": row.get("legacy"),
                    "legacy_grade_facts": row.get("legacy_grade_facts") or [],
                    "legacy_grade_review_required": row.get("legacy_grade_review_required", False),
                    "subject": row["subject"],
                    "credit": row["credit"],
                    "teacher_name": teacher_name,
                    "result": result,
                    "in_gpa": row["in_gpa"],
                    "fail_reason": _fail_reason_code(result) if result["failed"] else "",
                    "retake": row.get("retake"),
                    "recognition": row.get("recognition"),
                    # Başlamamış semestr (əvvəlcədən açılmış Yaz): dərs yoxdur, «giriş balı» yalnız boş davamiyyətin
                    # tam sayılmasıdır — göstərilmir (2026-11-27, MR-000867: «10 bal» kəsr kimi oxunurdu).
                    "not_started": _not_started(period),
                }
            )
        semesters.append(
            {
                "period": period,
                "season": season,
                "rows": rows,
                # Semestrdə TOPLANMIŞ kredit (yalnız keçilmiş fənlər) — cədvəldə göstərilir.
                "credits_earned": sem.get("credits_earned", 0),
                "credits_gpa": sem.get("credits_gpa", 0),
                "gpa": sem.get("gpa"),
                "uomg_available": sem.get("uomg_available", False),
                # Köçürülmüş nəticənin OXUNAN qeydi — blok başına BİR dəfə
                # (sətir-sətir yox; ölçmə üçün bax legacy_grade_read).
                "legacy_check_notice": sem.get("legacy_check_notice", ""),
                "legacy_missing_notice": sem.get("legacy_missing_notice", ""),
            }
        )

    # build_student_transcript orders semesters chronologically (ascending);
    # the cabinet wants the newest semester first, like the transcript screenshot.
    semesters.reverse()
    year_options.reverse()
    return {
        "has_record": True,
        "semesters": semesters,
        "year_options": year_options,
        "season_options": season_options,
        # Kumulyativ ÜOMG (100 bal) + kredit — bölmə başlığındakı xülasə üçün.
        "overall_uomg": data["cumulative_gpa"],
        "overall_uomg_available": data["cumulative_gpa_available"],
        "overall_uomg_label": exam_eligibility.UOMG_UNAVAILABLE_LABEL,
        "overall_uomg_notice": exam_eligibility.UOMG_UNAVAILABLE_NOTICE,
        "total_credits_earned": data["total_credits_earned"],
        "total_credits_gpa": data["total_credits_gpa"],
    }
