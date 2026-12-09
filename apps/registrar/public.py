"""Registrar fasadı: kabinet, dərs yükü, imtahan və tenant daxilində bərpa inteqrasiyaları."""

from __future__ import annotations

from django.apps import apps as django_apps

from apps.registrar import (
    absence_limit,
    analytics,
    exam_journal_gaps,
    exam_journal_link,
    exam_result_trace,
    exam_score_entry,
    exam_score_import,
    exam_score_sheets,
    final_results,
    final_results_query,
)
from apps.registrar.cabinet_policy import TRANSCRIPT_APPLICATION_KIND, transcript_policy
from apps.registrar.exam_bridge import (
    exam_eligibility,
    exam_eligibility_batch,
    exam_result_summary,
    record_exam_result,
    record_final_result,
    resolve_exam_result_target,
)
from apps.registrar.gradebook_marks import recompute_absence_hours_many
from apps.registrar.integrity import eligible_instructor_user_ids
from apps.registrar.journal_access_diagnostics import journal_access_diagnostics
from apps.registrar.midterm_bridge import record_midterm_result, student_interim_rows
from apps.registrar.models import ExamChanceReason, RetakeStatus, StudentAcademicRecord
from apps.registrar.services import enroll_student_in_subject
from apps.registrar.signals import enrollments_activated, student_group_changed
from apps.registrar.teaching_hours import recorded_teaching_hours

from . import student_display_policy as student_policy
from .student_display_policy import absence_usage  # noqa: F401 — query-free dashboard public contract

# İmtahan mərkəzi ↔ jurnal körpüsü — exams bu fasad üzərindən çağırır (exam_bridge.py).
__all__ = [
    "recorded_teaching_hours",
    "ExamChanceReason",
    "RetakeStatus",
    "eligible_instructor_user_ids",
    "journal_access_diagnostics",
    "enroll_student_in_subject",
    "recompute_absence_hours_many",
    "analytics",
    "exam_journal_gaps",
    "exam_journal_link",
    "exam_result_trace",
    "exam_score_entry",
    "exam_score_import",
    "exam_score_sheets",
    "final_results",
    "final_results_query",
    "STUDENT_TRANSCRIPT_SELF_SERVICE",
    "TRANSCRIPT_APPLICATION_KIND",
    "exam_eligibility",
    "exam_eligibility_batch",
    "exam_result_summary",
    "record_exam_result",
    "record_final_result",
    "resolve_exam_result_target",
    "record_midterm_result",
    "enrollments_activated",
    "student_group_changed",
]
#: Tələbənin kabinetdən ÖZ transkriptini görməsi/yükləməsi. 2026-08 qərarı (sahib): transkript tələbəyə
#: birbaşa verilmir — rəsmi sənəd kimi MÜRACİƏT (ərizə) pəncərəsindən keçməlidir. Müraciət axını hələ
#: qurulmayıb, ona görə səth tam bağlıdır. Bu bayraq İKİ qapının TƏK mənbəyidir və onların bir-birindən
#: ayrılmasının qarşısını alır:
#:   1) menyu/bölmə — ``apps.accounts.views._helpers.rbac`` ``my-transcript``
#:      bölməsini yalnız bayraq açıq olanda ``allowed_sections``-a qoyur
#:      (bölmə API-si də eyni siyahıya baxır → birbaşa URL də bağlıdır);
#:   2) PDF — ``apps.registrar.pdf_views.my_transcript_pdf`` bayraq bağlı ikən
#:      404 qaytarır (əks halda tələbə bölməni keçib faylı yükləyə bilərdi).
#:
#: DİQQƏT: bu YALNIZ tələbənin öz-özünə xidmətinə aiddir. Əməkdaş yolu (``registrar:student_transcript_pdf``
#: + RİM konsolu) toxunulmazdır — müəllim/dekan/RİM/imtahan mərkəzi transkripti əvvəlki kimi görür.
#: Müraciət axını hazır olanda: burada ``True`` + müraciət təsdiqi yoxlaması.
STUDENT_TRANSCRIPT_SELF_SERVICE = False

# ``AcademicPeriod`` (organizations) via the app registry — registrar never imports organizations statically.


def _academic_period_model():
    return django_apps.get_model("organizations", "AcademicPeriod")


def _empty_transcript() -> dict:
    from decimal import Decimal

    return {
        "has_record": False,
        "record": None,
        "semesters": [],
        # ÜOMG hesablana bilmir (qeydiyyat yoxdur) — sıfır DEYİL.
        "cumulative_gpa": None,
        "cumulative_gpa_available": False,
        "total_credits_earned": 0,
        "total_credits_gpa": 0,
        "quality_points": Decimal("0.00"),
        "ects_total": 0,
    }


def build_student_transcript_context(request, *, organization) -> dict:
    """Context for the student "Transkript" cabinet section (U5).

    Aggregates the requesting student's enrollments across all semesters into a
    credit-weighted GPA transcript (see :func:`transcript.build_student_transcript`).
    Degrades to a friendly empty state when the student has no academic record or
    no enrollments yet. Tenant/RLS scoping is inherited from the active request.
    """
    if organization is None or not getattr(request.user, "is_authenticated", False):
        return {"student_transcript_section": _empty_transcript()}

    record = (
        StudentAcademicRecord.objects.filter(organization=organization, student=request.user)
        .select_related("program")
        .first()
    )
    program = record.program if record else None

    from apps.registrar import transcript as transcript_service

    own_transcript = transcript_service.build_student_own_transcript  # kağız nəticə gecikməsi ilə (2026-10-25)
    data = own_transcript(student=request.user, organization=organization, program=program)
    data["record"] = record
    # Transkript siyasəti (README §10.1) — bax `cabinet_policy.transcript_policy`.
    data.update(transcript_policy(self_service=STUDENT_TRANSCRIPT_SELF_SERVICE))
    return {"student_transcript_section": data}


def _empty_overall_academic() -> dict:
    return {"has_record": False, "semesters": [], "year_options": [], "season_options": []}


def build_student_overall_academic_context(request, *, organization) -> dict:
    """Context for the student "Ümumi tədris məlumatı" cabinet section.

    Every subject the student has ever taken, grouped by semester (newest
    first) and decorated with the teacher name + fail-reason so the cabinet
    can offer search/filter over the full academic record (see
    :func:`transcript.build_student_overall_record`). Mirrors
    :func:`build_student_transcript_context`'s empty-state contract; does NOT
    duplicate the transcript's GPA aggregation.
    """
    if organization is None or not getattr(request.user, "is_authenticated", False):
        return {"overall_academic_section": _empty_overall_academic()}

    from apps.registrar import transcript as transcript_service

    data = transcript_service.build_student_own_record(student=request.user, organization=organization)
    return {"overall_academic_section": data}


def student_academic_record_rows(request, *, organization) -> dict:
    """Tələbənin akademik (jurnal) fənn nəticələri — "Nəticələrim" səthi üçün.

    ``build_student_overall_academic_context`` ilə EYNİ qurucunu çağırır, sadəcə
    profil kontekst açarına bükmür — çağıran (accounts "Nəticələrim" kolleksiyaçısı)
    xam strukturu kart sətirlərinə çevirir. Keçmə/kəsr/hərf/ÜOMG məntiqi burada
    TƏKRARLANMIR; "Ümumi tədris məlumatı" bölməsi ilə eyni rəqəmlər çıxır.
    """
    if organization is None or not getattr(request.user, "is_authenticated", False):
        return _empty_overall_academic()

    from apps.registrar import transcript as transcript_service

    # ⚠️ Xam faktlar üçün İKİNCİ sorğu dəsti AÇILMIR: qurucunun içindəki
    # ``legacy_grade_read.attach_legacy_provenance`` həm nişanı, həm
    # ``legacy_grade_facts`` / ``legacy_grade_review_required`` açarlarını EYNİ
    # oxumadan qoyur.  Əvvəl burada eyni sorğu ikinci dəfə işlədilirdi.
    return transcript_service.build_student_own_record(student=request.user, organization=organization)


def count_student_academic_record_rows(request, *, organization) -> int:
    """Yuxarıdakı sətirlərin sayı — ağır aqreqasiyasız, tək ``COUNT(*)``.

    Profil badge/tab sayğacları bunu çağırır (bax accounts ``cheap_counts``), ona
    görə sayğac ilə siyahı eyni qeydiyyat çoxluğundan çıxır.
    """
    if organization is None or not getattr(request.user, "is_authenticated", False):
        return 0

    from apps.registrar import transcript as transcript_service

    return transcript_service.count_student_record_rows(student=request.user, organization=organization)


def build_profile_registrar_section(request, *, organization, section: str) -> dict:
    """Context for the registrar cabinet sections rendered INSIDE the profile
    shell (U12): schedule, academic calendar, teacher journal list and analytics.
    Access is already gated by ``allowed_sections`` (rbac) + the AJAX-safe section
    whitelist; data scoping stays in the registrar service layer (RLS/tenant).

    QEYD: köhnə «grade-approvals» bölməsi LƏĞV edilib; yerini «journal-close»
    tutur (apps/accounts/views/journal_close.py).

    Built lazily — only for the ACTIVE section (performance: no wasted queries)."""
    from apps.registrar import page_contexts
    from apps.registrar.calendar_context import calendar_context as calendar_ctx

    if section in ("my-schedule", "academic-calendar", "analytics") and organization is None:
        return {"has_context": False}

    if section == "my-schedule":
        return page_contexts.schedule_context(request, organization, embedded=True)
    if section == "academic-calendar":
        from apps.registrar.calendar_holidays import holidays_context

        year = (request.GET.get("ac_year") or "").strip()
        context = calendar_ctx(organization, year=year)
        context["holidays"] = holidays_context(request, organization, year=year, years=context.get("years", ()))
        return context
    if section == "my-journal":
        # Rol-aware: tələbə → öz jurnal xülasəsi (yalnız-oxu); müəllim/admin → qrup
        # seçimi. Tələbə ailəsi HEÇ VAXT müəllim siyahısına düşmür — org konteksti
        # itəndə də (QA 2026-09-05 P2-31; sahib 2026-09-12: «tələbə ancaq özünə
        # aid jurnalı görsün»). Boş-hal göstərilir, kimlik tələbə qalır.
        student_context = build_student_journal_context(request, organization=organization)
        if student_context is not None:
            return student_context
        if page_contexts.is_student_family_user(organization, request.user):
            return {"journal_student_missing": True}
        return page_contexts.journal_list_context(request.user, request=request)
    if section == "analytics":
        from apps.registrar import journal_scope

        if not journal_scope.can_view_analytics(request.user, organization):
            return {"has_context": False}
        return page_contexts.analytics_context(request, organization, embedded=True)
    return {}


def _prime_record_fks(record, *, organization, user):
    """Qeyd məhz bu (təşkilat, tələbə) süzgəci ilə oxunub — FK keşinə həmin obyektlər qoyulur ki,
    sonrakı ``record.organization`` / ``record.student`` oxunuşları ayrıca SELECT etməsin (tutum 2026-10-06)."""
    record.organization = organization
    record.student = user


def build_student_journal_context(request, *, organization) -> dict | None:
    """Tələbənin öz elektron jurnal görünüşü (profil paneli, yalnız-oxu).

    ``None`` → istifadəçi bu orqda tələbə deyil (çağıran müəllim fallback-ına
    keçir). Detal rejimi ``?subject=<enrollment_id>`` ilə açılır — YALNIZ öz
    enrollment-i qəbul olunur (IDOR yoxdur). BU GÜNÜN dərsi gizlədilir:
    müəllim hələ 2 saatlıq düzəliş pəncərəsindədir; qeydlər sabah görünür."""
    from decimal import Decimal

    from apps.registrar import entry_standard, exam_eligibility, gradebook, gradebook_components, journal_extras
    from apps.registrar import student_journal_context as _jsc
    from apps.registrar import subject_exempt as _subject_exempt
    from apps.registrar.models import Enrollment, LessonMark

    if organization is None or not getattr(request.user, "is_authenticated", False):
        return None
    record = (
        StudentAcademicRecord.objects.filter(organization=organization, student=request.user)
        .select_related("program", "group")
        .first()
    )
    if record is None:
        return None
    _prime_record_fks(record, organization=organization, user=request.user)

    from apps.registrar.page_contexts import _season_label

    AcademicPeriod = _academic_period_model()
    # Tədris ili + yarım il (Payız/Yaz/Yay) seçicisi — MÜƏLLİM jurnalı ilə eyni
    # məntiq (semestr 1-10 YOX). Yalnız tələbənin qeydiyyatı olan dövrlər.
    # (Enrollment funksiyanın yuxarısında artıq import olunub.)
    period_ids = list(
        Enrollment.objects.filter(organization=organization, student=request.user)
        .values_list("offering__period_id", flat=True)
        .distinct()
    )
    all_periods = list(
        AcademicPeriod.objects.filter(organization=organization, id__in=period_ids).order_by("-start_date")
    )
    if not all_periods:  # heç bir qeydiyyat yoxdursa — cari dövrü göstər (boş kartlar)
        cur = (
            AcademicPeriod.objects.filter(organization=organization, is_current=True).first()
            or AcademicPeriod.objects.filter(organization=organization).order_by("-start_date").first()
        )
        all_periods = [cur] if cur else []
    for p in all_periods:
        p.year_label = p.year_display
        p.season_label = _season_label(p)

    requested_period = (request.GET.get("period") or "").strip()
    period = next((p for p in all_periods if str(p.id) == requested_period), None)
    if period is None:
        period = next((p for p in all_periods if getattr(p, "is_current", False)), None) or (
            all_periods[0] if all_periods else None
        )

    section = {"is_student_journal": True, "record": record, "period": period, "subjects": [], "detail": None}
    if period is None:
        return {"journal_student_section": _jsc.decorate(section)}

    # Tədris ili seçimləri (RAW academic_year → label) + dövr seçimləri (season).
    year_label_map = {p.academic_year: p.year_display for p in all_periods}
    section["year_choices"] = [{"value": y, "label": year_label_map[y]} for y in sorted(year_label_map, reverse=True)]
    section["period_choices"] = [
        {"id": str(p.id), "year": p.academic_year, "label": p.season_label} for p in all_periods
    ]
    section["selected_year"] = period.academic_year
    section["selected_period_id"] = str(period.id)
    section["academic_year"] = period.year_display
    section["season_label"] = getattr(period, "season_label", "")

    semester_number = _resolve_semester_number(request)
    summary = gradebook.get_student_journal_summary(record=record, period=period, semester_number=semester_number)
    # FAZA B: hər fənnin müəllimini kart üçün əlavə et (kiçik N — tələbənin fənləri).
    for row in summary["subjects"]:
        row["teacher"] = getattr(row["enrollment"].offering, "instructor", None)
    section["subjects"] = summary["subjects"]
    # «Fəndən azad» fənlər kartlarda yoxdur — boş-hal mətni «qeydiyyat yoxdur» deməsin (QA-1 F6).
    section["exempt_subjects"] = _subject_exempt.student_exempt_subjects(record, period)
    section["semester_number"] = semester_number
    # Limit xəbərdarlıqları, KPI, legend və status açarları `student_journal_context
    # .decorate` ilə (sorğusuz) əlavə olunur — bax həmin modulun docstring-i.

    # FAZA B: ?subject yoxdursa FƏNN KARTLARI göstərilir (avtomatik açılış yox) —
    # müəllim jurnalı kimi: kartlar → klik → cədvəl.
    selected = (request.GET.get("subject") or "").strip()
    if not selected:
        return {"journal_student_section": _jsc.decorate(section)}

    enrollment = (
        Enrollment.objects.filter(pk=selected, student=request.user, organization=organization)
        .select_related("offering", "offering__subject", "offering__assessment_scheme")
        .first()
    )
    if enrollment is None:
        return {"journal_student_section": _jsc.decorate(section)}

    offering = enrollment.offering
    # Tam şəxsi tarixçə — BU GÜN DAXİL (sahib 2026-10-15: «jurnala yazılış nəticə tələbənin kabinetində
    # həmin vaxt görünsün, 1 gün sonra yox»). Müəllim 2 saatlıq pəncərədə düzəltsə tələbə yenisini görür.
    marks = list(
        LessonMark.objects.filter(enrollment=enrollment)
        .select_related("lesson", "lesson__room", "lesson__offering__subject")  # «Praktiki məşğələ» sorğusuz
        .order_by("-lesson__date", "-lesson__created_at")
    )
    hidden_today = False
    journal_extras.attach_syllabus_topics([m.lesson for m in marks], offering=offering)  # sillabus mövzusu

    # Aralıq qiymətləndirmə: keçmiş dövrlərdə K1–K3, 2026/2027-dən tək Midterm (0–30; sərbəst iş açıqdırsa 0–20).
    interim, kcomps = journal_extras.display_components(offering)
    kollokviums = student_interim_rows(interim, kcomps, enrollment)  # ``auto`` — test midterm (2026-10-21)
    kollokviums, unreleased = exam_score_entry.exam_score_release.student_interim_view(enrollment, kollokviums)

    # Rəsmi düzəliş almış xanalar (tələbə tərəfdə sarı + tarixçə üçün, sənədsiz).
    from apps.registrar import corrections as _corrections
    from apps.registrar import legacy_excuse as _legacy_excuse
    from core.academic_rules import coursework_active_for_offering

    corr_map = _corrections.corrections_map_for_enrollment(enrollment)
    # Köhnə sistemdən köçürülmüş üzrlü-qayıb sənədi — eyni sarı + ✎ mexanizmi.
    excuse_map = _legacy_excuse.excuse_map_for_enrollment(enrollment)

    # Tarixçə sətirləri: paritet çipi + kollokvium markeri (held_on tarixinə görə).
    koll_by_date = {k["held_on"]: k for k in kollokviums if k["held_on"]}
    history = [
        {
            "mark": m,
            "parity": gradebook._lesson_parity(offering, m.lesson),
            "kollokvium": koll_by_date.get(m.lesson.date),
            "corrected": str(m.id) in corr_map,
            "legacy_excuse": str(m.id) in excuse_map,
            # Dərs tipi (mühazirə/seminar/lab) — cədvəldə sütun + filtr üçün.
            "kind": m.lesson.kind,
            "kind_display": m.lesson.get_kind_display(),
            "teacher": getattr(offering, "instructor", None),
            # Otaq/bina — YALNIZ ad + bina (müəllimin daxili qeydləri, `notes`,
            # heç vaxt tələbəyə ötürülmür). `Lesson.room` boşdursa `None`.
            "room_label": _lesson_room_label(m.lesson.room),
        }
        for m in marks
    ]
    # Bu fənndə mövcud dərs tipləri (filtr düymələri üçün).
    section_kinds = []
    _seen_kinds = set()
    for m in marks:
        if m.lesson.kind not in _seen_kinds:
            _seen_kinds.add(m.lesson.kind)
            section_kinds.append({"value": m.lesson.kind, "label": m.lesson.get_kind_display()})

    scheme = getattr(offering, "assessment_scheme", None)
    cap = student_policy.entry_cap(offering, scheme)
    journal_row = next((s for s in summary["subjects"] if s["enrollment"].id == enrollment.id), None)

    # TƏK MƏNBƏ: davamiyyət balı DA, buraxılış qərarı DA resolver-dən gəlir.
    # ⚠️ Məxrəc açılışın BÜTÜN dərslərindən götürülür — tələbənin öz
    # işarələrindən yığmaq (əvvəlki ``sum(m.lesson.hours for m in marks)``)
    # işarəsi az olan tələbədə məxrəci kiçildib balı süni qaldırırdı və eyni
    # sətri müəllim ekranından ayırırdı (2026-08-31 düşmən baxışı, 2-ci bloker).
    dav_lesson_hours = exam_eligibility.lesson_hours_for(offering, offering.lessons.all())
    # F-06 (2026-09-13): hədd tələbənin ÖZ qeydindən (``record`` artıq əldədir,
    # əlavə sorğu yoxdur) — imtahan qapısı ilə EYNİ mənbə (``absence_limit``).
    dav_limit_percent = absence_limit.limit_percent_for_record(record)
    # KPI + bal bölgüsü (real kompozisiya).  Midterm rejimində (2026/2027-dən) giriş balı
    # sillabus standartıdır — dörd hissə yuxarıdakı EYNİ davamiyyət girişləri ilə (sorğusuz).
    entry_rule = entry_standard.rule_for(enrollment, organization=organization)
    if entry_rule.midterm:
        exempt = bool(record.national_athlete_exemption)
        entry_rule = entry_standard.EntryRule(True, dav_lesson_hours, dav_limit_percent, exempt)
    standard = gradebook_components.entry_parts_for(enrollment, cap, rule=entry_rule, **unreleased)
    entry = standard.total if standard is not None else gradebook.entry_score_for(enrollment, cap, rule=entry_rule)
    # Sərbəst iş (sahib 2026-10-10): söndürülmüş Midterm dövründə nə bala düşür, nə görünür — lövhə oxunmur.
    # Tələbə görünüşü sillabusu OXUMUR (struktur yalnız qurulmuş mövzulardan) — sorğu büdcəsi sabit.
    selfwork_active = standard is None or standard.selfwork_active
    selfwork = journal_extras.get_selfwork_board(offering, with_structure=False) if selfwork_active else {}
    own_selfwork = next((r for r in selfwork.get("rows", []) if r["enrollment"].id == enrollment.id), None)
    dav_eligibility = student_policy.detail_eligibility(
        enrollment, journal_row, record, dav_lesson_hours, dav_limit_percent
    )
    dav_score = dav_eligibility["attendance_score"]
    dav_barred = dav_eligibility["barred"]
    koll_entered = [k["score"] for k in kollokviums if k["score"] is not None]
    koll_sum = student_policy.midterm_display_total(offering, standard, koll_entered)
    selfwork_total = own_selfwork["total"] if own_selfwork else 0
    koll_avg = (koll_sum / len(koll_entered)).quantize(Decimal("0.1")) if koll_entered else None
    # Bölgü hissələri KANONİK entry ilə uzlaşır: "dərs balları" qalıq kimi
    # hesablanır (generic komponent rejimində də cəm düz çıxır).
    lesson_sum = max(Decimal("0"), entry - koll_sum - Decimal(selfwork_total))

    def _pct(part):
        return min(100, int(part / Decimal(cap) * 100)) if cap else 0

    section["detail"] = {
        "enrollment": enrollment,
        "offering": offering,
        "subject": offering.subject,
        "marks": marks,
        "history": history,
        "lesson_kinds": section_kinds,
        "teacher": getattr(offering, "instructor", None),
        "hidden_today": hidden_today,
        "kollokviums": kollokviums,
        "interim": interim,
        "koll_avg": koll_avg,
        "dav_score": dav_score,
        "dav_barred": dav_barred,
        "selfwork_topics": selfwork.get("topics", []),
        "selfwork_row": own_selfwork,
        "selfwork_active": selfwork_active,
        # Sahib 2026-10-11: kurs işi söndürülən dövrdə tələbənin öz jurnalında da görünmür (data qalır).
        "coursework": getattr(enrollment, "course_work", None) if coursework_active_for_offering(offering) else None,
        "entry_score": entry,
        "entry_score_max": cap,
        "entry_pct": _pct(entry),
        # Midterm rejimi: standartın dörd hissəsi (davamiyyət/aktivlik/midterm/sərbəst iş) — şablon
        # «bal bölgüsü»nü bunlardan qurur; keçmiş dövrlərdə None (köhnə ``parts`` bölgüsü).
        "standard": standard,
        "parts": {
            "lesson_sum": lesson_sum,
            "lesson_pct": _pct(lesson_sum),
            "koll_sum": koll_sum,
            "koll_pct": _pct(koll_sum),
            "selfwork": selfwork_total,
            "selfwork_pct": _pct(Decimal(selfwork_total)),
        },
        "journal": journal_row["journal"] if journal_row else None,
        # «Sillabusa bax» + «PDF yüklə» düymələri — YALNIZ təsdiqlənmiş versiya
        # varsa (bax `_student_syllabus_available`).
        "syllabus_available": _student_syllabus_available(offering),
    }
    section["corrections_map"] = _legacy_excuse.merge_into(corr_map, excuse_map)
    return {"journal_student_section": _jsc.decorate(section)}


def _lesson_room_label(room) -> str | None:
    """Otaq adı + bina — tələbəyə göstərilən YEGANƏ otaq məlumatı.

    ``exams.ExamRoom.notes`` (müəllimin daxili qeydləri) BURAYA QƏSDƏN
    daxil edilmir — yalnız ad + bina. ``room`` yoxdursa ``None`` (şablon
    "—" göstərir).
    """
    if room is None:
        return None
    name = (getattr(room, "name", "") or "").strip()
    if not name:
        return None
    building = (getattr(room, "building", "") or "").strip()
    return f"{name} ({building})" if building else name


def _student_syllabus_available(offering) -> bool:
    """Bu açılış üçün tələbənin görə biləcəyi TƏSDİQLƏNMİŞ sillabus varmı.

    ⚠️ Tələbə yalnız ``APPROVED`` versiyanı görür: müəllim yeni versiya
    göndəribsə, o təsdiqlənənə qədər ƏVVƏLKİ təsdiqlənmiş nüsxə qüvvədə qalır.
    Endpoint (``registrar:offering_syllabus_json``) eyni qaydanı fail-closed
    təkrar yoxlayır — bu bayraq yalnız düyməni gizlətmək üçündür.
    """
    from apps.syllabus import public as syllabus_services

    return offering.id in syllabus_services.student_syllabus_map(offering.organization_id, [offering])


def _empty_section() -> dict:
    return {
        "has_record": False,
        "record": None,
        "period": None,
        "semester_number": 1,
        "subjects": [],
        "elective_blocks": {},
        "group_decisions": {},
        "credit_summary": None,
    }


def _resolve_semester_number(request, default=1) -> int:
    try:
        value = int(request.GET.get("semester") or default)
    except (TypeError, ValueError):
        return default
    return value if value > 0 else default


def build_student_subjects_context(request, *, organization, semester_number=None) -> dict:
    """Context for the student "Fənlərim" (my-subjects) cabinet section.

    Resolves the requesting user's :class:`StudentAcademicRecord` and the
    current :class:`AcademicPeriod` in *organization*, then delegates to
    :func:`services.get_student_cabinet_data`. Degrades to a friendly empty
    state (``has_record=False``) when the student has no academic record yet,
    so non-university tenants render a harmless placeholder.
    """
    section = _empty_section()
    if organization is None or not getattr(request.user, "is_authenticated", False):
        return {"student_subjects_section": section}

    record = (
        StudentAcademicRecord.objects.filter(organization=organization, student=request.user)
        .select_related("program", "curriculum", "group")
        .first()
    )
    if record is None:
        return {"student_subjects_section": section}
    _prime_record_fks(record, organization=organization, user=request.user)

    section["has_record"] = True
    section["record"] = record

    AcademicPeriod = _academic_period_model()
    period = (
        AcademicPeriod.objects.filter(organization=organization, is_current=True).first()
        or AcademicPeriod.objects.filter(organization=organization).order_by("-start_date").first()
    )
    if period is None:
        return {"student_subjects_section": section}

    if semester_number is None:
        semester_number = _resolve_semester_number(request)

    # 2026-09-12 (tələbə kabineti redizaynı): fənn sətirlərinin zənginləşdirilməsi
    # (yekun nəticə, komponentlər, cəhdlər, sillabus keçidləri, KPI, legend)
    # ayrıca modula çıxarıldı — həm bu fayl modul-ölçü büdcəsindədir, həm də köhnə
    # döngü fənn başına ~13 sorğu edirdi (N+1). Bax `student_subjects_context`.
    from apps.registrar import student_subjects_context

    section.update(
        student_subjects_context.build_section(
            request=request,
            organization=organization,
            record=record,
            period=period,
            semester_number=semester_number,
        )
    )
    return {"student_subjects_section": section}


# Cross-module callers use this explicit service surface.
from .public_services import *  # noqa: E402,F401,F403
from .public_services import __all__ as _service_exports  # noqa: E402

__all__ += [name for name in _service_exports if name not in __all__]
# Semestr kredit yükü + «Alt qrupa yerləşdirmə» (2026-10-18) — ayrıca səth modulu (ölçü büdcəsi).
from .public_subgroup import *  # noqa: E402,F401,F403
from .public_subgroup import __all__ as _subgroup_exports  # noqa: E402

__all__ += [name for name in _subgroup_exports if name not in __all__]
# Rəsmi sənəd buraxılışı — `transcript.issue` + «Təhsil aldığı yer haqqında arayış» (2026-10-19).
from .public_documents import *  # noqa: E402,F401,F403
from .public_documents import __all__ as _document_exports  # noqa: E402

__all__ += [name for name in _document_exports if name not in __all__]
from .public_intensive import *  # noqa: E402,F401,F403 — «İntensiv kurs» (2026-10-25)
from .public_intensive import __all__ as _intensive_exports  # noqa: E402

__all__ += [name for name in _intensive_exports if name not in __all__]
from .timetable_evidence_clock import timetable_clock_evidence  # noqa: E402,F401
