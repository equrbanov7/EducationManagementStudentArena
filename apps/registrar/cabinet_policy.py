"""Tələbə kabineti (ekran 10) — sillabus və qiymətləndirmə köməkçiləri.

``apps/registrar/public.py`` modul-ölçü büdcəsinə (SOFT_CAP=600) dayandığı üçün
bu iki SAF köməkçi ayrıca modula çıxarıldı. Davranış eynidir.

* :func:`approved_syllabus_offerings` — «Sillabusa bax» keçidi üçün TOPLU
  (N+1-siz) yoxlama; README §8/9: YALNIZ ``APPROVED`` versiya sayılır;
* :func:`transcript_policy` — README §10.1 (`transcriptPolicy`); default
  ``request`` → kabinetdə PDF yox, «Transkript sorğusu» müraciətinə CTA;
* :func:`assessment_weights_view` — README §8/4-ün kilidli çəkiləri
  (davamiyyət 10 · sərbəst iş 10 · cari 30 · yekun 50); dəyərlər KODDA
  hardcode DEYİL, ``apps.syllabus.policy``-dən (org səviyyəsi) oxunur.
"""

from __future__ import annotations

from django.urls import reverse

#: «Transkript sorğusu» müraciət növünün kodu (``apps.applications.constants``).
TRANSCRIPT_APPLICATION_KIND = "transkript"


def transcript_policy(*, self_service: bool) -> dict:
    """Transkript bölməsinin siyasət açarları (README §10.1).

    ``self_service`` bağlı ikən kabinetdə «PDF yüklə» GÖSTƏRİLMİR (endpoint
    onsuz da 404 verirdi — düymə görünür, klik 404 idi); əvəzinə «Transkript
    sorğusu» növü ÖNCƏDƏN SEÇİLMİŞ halda Müraciətlər panelində açılır
    (Tələbə Xidmətləri Mərkəzi, SLA 3 iş günü). Sahib ``download``-a keçmək
    istəsə YALNIZ bayraq dəyişir — yeni UI lazım deyil.
    """
    return {
        "self_service": bool(self_service),
        "request_url": "%s?section=applications&new_kind=%s"
        % (reverse("accounts:profile"), TRANSCRIPT_APPLICATION_KIND),
    }


def approved_syllabus_offerings(organization, offerings) -> set:
    """Tələbəyə təsdiqlənmiş sillabusu GÖSTƏRİLƏN açılışların id dəsti — TƏK sorğu.

    Ekran 10 (tələbə kabineti) fənn kartlarında «Sillabus (təsdiqlənmiş)» keçidi. Qayda oxu səthi ilə EYNİDİR
    (``apps.syllabus.public.student_syllabus_map``, sahib 2026-10-26): açılış → fənn + dövr → fənn + müəllim →
    eyni müəllimin eyni dövrdəki başqa açılışı (ana qrup ↔ bölmə qrupu); yalnız təsdiqlənmiş versiya.
    """
    from apps.syllabus.public import student_syllabus_map

    return set(student_syllabus_map(organization, offerings))


def other_period_subject_rows(organization, record, period, semester_number, existing_rows):
    """Digər (CARİ olmayan) dövrlərdəki SİLİNMƏMİŞ qeydiyyatların fənn sətirləri.

    QA 2026-09-05 (P3-16 / SYLLABUS-07): «Fənlərim» yalnız cari dövrü göstərir
    — tələbənin paralel bir sessiyada (məs. Yay) aktiv qeydiyyatı olan fənn
    siyahıya heç düşmürdü, deməli «Sillabusa bax» keçidi də əlçatmaz idi.
    ``existing_rows`` — çağıranın ARTIQ yığdığı (əsas dövrün) sətirləri; onların
    ``enrollment`` id-ləri təkrar qaytarılmır. Qaytarılan sətirlər
    ``services.get_student_cabinet_data``-nın "subjects" formasındadır ki,
    çağıran tərəf onları elə eyni siyahıya əlavə etsin — aşağıdakı toplu
    syllabus/journal zənginləşdirməsi onları da əhatə edir. Tam period
    seçicisi (SYLLABUS-07-in özü) ayrıca (bahalı) qərardır.

    MR-001725 (2026-12-15): hələ BAŞLAMAMIŞ dövrün (məs. növbəti Yaz semestrinin əvvəlcədən açılmış
    jurnalları) və LƏĞV olunmuş açılışın qeydiyyatları buraya düşmür — tələbə «bu semestr» siyahısında
    gələn semestrin fənlərini (və KPI-da onların kreditini) görürdü. Paralel sessiya (başlamış Yay) qalır.
    """
    from django.utils import timezone

    from apps.registrar import exam_eligibility, services
    from apps.registrar.models import Enrollment

    seen = {row["enrollment"].id for row in existing_rows}
    # BİR sorğu: bütün digər dövrlərin aktiv yazılışları. Əvvəl hər dövr üçün
    # `get_student_cabinet_data` çağırılırdı (semestr planı + kredit tərəqqisi
    # yenidən) — 7 dövrlü tələbədə səhifə 171 sorğuya çıxırdı (QA 2026-09-06
    # ölçüsü). Burada YALNIZ fənn sətri lazımdır.
    extra = list(
        Enrollment.objects.filter(organization=organization, student=record.student, offering__is_active=True)
        .exclude(offering__period_id=period.id)
        .exclude(offering__period__start_date__gt=timezone.localdate())
        .exclude(status=Enrollment.Status.DROPPED)
        .exclude(id__in=seen)
        .select_related("offering__subject", "offering__course", "offering__instructor", "offering__period")
        .order_by("-offering__period__start_date", "offering__subject__code", "pk")
    )
    if not extra:
        return []

    offering_ids = [enrollment.offering_id for enrollment in extra]
    frozen_ids = exam_eligibility.frozen_offering_ids(offering_ids)
    hours_map = exam_eligibility.lesson_hours_map(offering_ids)
    limit_percent = record.program.absence_limit_percent
    # R01: hər dövrün öz plan semestri (açılışın dövrü keşdədir) — TƏK sorğu.
    from apps.registrar import credit_source

    credits = credit_source.credits_for_offerings_and_curriculum([e.offering for e in extra], record.curriculum_id)
    rows = []
    for enrollment in extra:
        subject = enrollment.offering.subject
        rows.append(
            {
                "enrollment": enrollment,
                "subject": subject,
                "ects": credits.get(enrollment.offering_id, subject.ects),
                "kind": enrollment.kind,
                "course": enrollment.offering.course,
                "offering": enrollment.offering,
                "teacher": enrollment.offering.instructor,
                "eligibility": services.get_exam_eligibility(
                    enrollment=enrollment,
                    limit_percent=limit_percent,
                    exempt=record.national_athlete_exemption,
                    frozen=enrollment.offering_id in frozen_ids,
                    hours_map=hours_map,
                ),
            }
        )
    return rows


def assessment_weights_view(organization, period=None) -> dict:
    """Qiymətləndirmə çəkiləri — ekran 10-un «struktur» zolağı.

    Yeni qayda dövrü (2026/2027+, ``core.academic_rules``; ``period`` yoxdursa da): giriş balının HESABDAKI
    hissələri (``standard=True``) — davamiyyət 10 · aktivlik 10 · midterm 30 · yekun imtahan 50 (sahib 2026-10-10;
    sərbəst iş RİM-də açılsa midterm 20 + sərbəst iş 10, ``show_selfwork``).  Keçmiş dövrdə köhnə siyasət zolağı
    (10/10/30/50; cari = 20 midterm/kollokvium + 10 seminar/lab)."""
    from apps.syllabus.public import assessment_weights, standard_midterm, standard_project
    from core import academic_rules

    if academic_rules.period_uses_new_rules(period, organization):
        weights = assessment_weights(organization)
        selfwork = academic_rules.selfwork_active_for_period(period, organization)
        parts = {
            "attendance": academic_rules.ATTENDANCE_MAX,
            "activity": academic_rules.ACTIVITY_MAX,
            "midterm": academic_rules.midterm_max(),
            "selfwork": academic_rules.SELFWORK_POINTS if selfwork else 0,
        }
        semester = sum(parts.values())
        return {
            **parts,
            "standard": True,
            "show_selfwork": selfwork,
            "current": parts["activity"] + parts["midterm"],
            "final": weights["final"],
            "total": semester + weights["final"],
        }
    # Keçmiş dövrdə sərbəst iş HƏMİŞƏ var — siyasət sərbəst işli variantda oxunur (cari RİM bayrağından asılı deyil).
    weights = assessment_weights(organization, selfwork=True)
    # «Cari» = midterm (20; keçmiş dövrlərdə kollokvium) + seminar/lab ədədi ortası (10) + qalıq flex (standartda 0).
    current = standard_midterm(weights) + standard_project(weights) + weights["flex"]
    return {
        "attendance": weights["attendance"],
        "selfwork": weights["selfwork"],
        "current": current,
        "final": weights["final"],
        "total": weights["attendance"] + weights["selfwork"] + current + weights["final"],
        "standard": False,
        "show_selfwork": True,
    }


def level_assessment_weights_view(rows) -> dict | None:
    """Xarici dil SƏVİYYƏ fənlərinin struktur zolağı (sahib 2026-11-08) — tələbənin belə fənni varsa, yoxsa ``None``.

    Tavanlar :mod:`core.language_level_rule`-dandır: davamiyyət 10 · praktiki məşğələ 10 · midterm 10 · imtahan 70."""
    from core import language_business_rule as business
    from core import language_level_rule as levels

    from .language_level_grading import part_time_offering

    # Qiyabi qrupun jurnalı standart qaydadadır (sahib 2026-12-18) — zolaq yalnız profil sətirlərindən qurulur.
    names = [
        getattr(row.get("subject"), "name", "")
        for row in rows or ()
        if not part_time_offering(getattr(row.get("enrollment"), "offering", None))
    ]
    names = [name for name in names if business.graded_level_name(name)]  # səviyyəsiz işgüzar kommunikasiya da
    if not names:
        return None
    # «Xarici dildə işgüzar kommunikasiya» (sahib 2026-11-22): davamiyyət 10 + praktiki / sərbəst iş 10 + midterm 10, 70.
    business_names = [name for name in names if business.applies_to_name(name)]
    return {
        "attendance": levels.ATTENDANCE_MAX,
        "activity": levels.ACTIVITY_MAX,
        "midterm": levels.MIDTERM_MAX,
        "final": levels.EXAM_MAX,
        "total": levels.ENTRY_MAX + levels.EXAM_MAX,
        "level": len(business_names) < len(names),
        "business": bool(business_names),
        "practical_selfwork": business.PRACTICAL_SELFWORK_MAX,
        "business_total": business.ENTRY_MAX + business.EXAM_MAX,
    }


def creative_assessment_weights_view(rows) -> dict | None:
    """«Fərdi yaradıcılıq işi» fənlərinin struktur zolağı (sahib 2026-12-04) — tələbənin belə fənni varsa, yoxsa ``None``.

    Fənn qərarı hesabın ÖZÜNDƏN gəlir (``EntryParts.creative`` — RİM siyahısı + açar + dövr): davamiyyət 10 · fərdi
    yaradıcılıq işi 10 · midterm 30 · yekun imtahan 50."""
    from core import academic_rules, creative_work_rule

    names = []
    for row in rows or ():
        parts = (row.get("final") or {}).get("entry_parts")
        name = getattr(row.get("subject"), "name", "")
        if getattr(parts, "creative", False) and name and name not in names:
            names.append(name)
    if not names:
        return None
    midterm = academic_rules.midterm_max()
    selfwork = academic_rules.selfwork_max()
    semester = academic_rules.ATTENDANCE_MAX + creative_work_rule.CREATIVE_MAX + midterm + selfwork
    return {
        "subjects": names,
        "attendance": academic_rules.ATTENDANCE_MAX,
        "creative": creative_work_rule.CREATIVE_MAX,
        "midterm": midterm,
        "selfwork": selfwork,
        "final": 100 - semester,
        "total": 100,
    }


__all__ = [
    "TRANSCRIPT_APPLICATION_KIND",
    "approved_syllabus_offerings",
    "assessment_weights_view",
    "creative_assessment_weights_view",
    "level_assessment_weights_view",
    "other_period_subject_rows",
    "transcript_policy",
]
