"""Elektron jurnal əlavə bölmələri: aralıq qiymətləndirmə + Sərbəst iş + Kurs işi.

Aralıq qiymətləndirmə keçmiş dövrlərdə 3 kollokvium, 2026/2027-dən isə TƏK 20 ballıq
midterm-dir (rejim :mod:`apps.registrar.interim_assessment`, komponentlər və tab grid-i
:mod:`apps.registrar.interim_components`). Hər ikisi mövcud komponent mexanizmi üzərində
işləyir (``AssessmentComponent`` kind=KOLLOKVIUM; ballar ``ComponentScore``-da — bal yazma
İmtahan Mərkəzinin pəncərəsi ilə idarə olunur). Sərbəst iş sillabusun strukturunu
izləyir (1 × 10 / 2 × 5 / 10 × 1; köhnə jurnallarda mövzu-çeklisti): cəm (≤10)
avtomatik giriş balına ÜSTƏGƏL olunur — kanonik qayda ``selfwork_points``; lövhə —
köçürülmüş "arxiv" balı da daxil — ``selfwork_board``, yazı servisləri
``selfwork_marks``, struktur ``selfwork_structure`` modulundadır. Kurs işi
giriş balından kənar ayrıca 0-100 qiymətdir.

Kilid qaydaları: jurnal kilidli (təsdiqdə/yekunlaşıb) → heç nə yazılmır; sərbəst
işdə boş xanaya təhvil/bal hər zaman yazılır, GERİ ALMA/DƏYİŞMƏ yalnız 2 saat içində
(bal silmə saxtakarlığına qarşı); kurs işi yazılışdan 2 saat sonra dondurulur.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from apps.registrar import absence_limit, coursework_save, exam_eligibility, grade_audit, read_memo
from apps.registrar.gradebook import journal_is_locked, mark_edit_window

# Keçmiş dövrlərin kollokvium sabitləri (geriyə uyğunluq) — rejim qərarı ``interim_assessment``-dədir.
from apps.registrar.interim_assessment import KOLLOKVIUM_COUNT, KOLLOKVIUM_MAX  # noqa: F401

# Aralıq qiymətləndirmə (kollokvium K1-K3 / midterm): rejimə görə komponent qurulması və
# müəllim tabının grid-i modul-ölçü büdcəsinə görə ``interim_components``-dədir; adlar
# buradan re-eksport olunur — çağıranlar üçün API dəyişməyib.
from apps.registrar.interim_components import (  # noqa: F401
    display_components,
    ensure_kollokviums,
    get_kollokvium_grid,
    interim_score_options,
    kollokvium_columns_only,
    set_kollokvium_date,
)
from apps.registrar.models import ComponentScore, CourseWork, Enrollment

# Sərbəst iş lövhəsi + yazı servisləri modul-ölçü büdcəsinə görə ayrıca
# modullardadır; adlar buradan re-eksport olunur — çağıranlar üçün API dəyişməyib.
from apps.registrar.selfwork_board import (  # noqa: F401
    SELF_WORK_MAX_TOPICS,
    get_selfwork_board,
)
from apps.registrar.selfwork_marks import (  # noqa: F401
    add_selfwork_topic,
    delete_selfwork_topic,
    set_selfwork_mark,
    set_selfwork_marks,
)
from apps.registrar.selfwork_structure import ensure_selfwork_component  # noqa: F401
from core.person_names import person_label

COURSE_WORK_MAX = Decimal("100")


def _to_decimal(raw):
    try:
        return Decimal(str(raw))
    except (InvalidOperation, TypeError, ValueError):
        return None


# ── Sərbəst iş (sillabus strukturu / çeklist) ────────────────────────────────
#
# Yazı servisləri (mövzu əlavə/sil, işarə/bal) modul-ölçü büdcəsinə görə
# ``selfwork_marks``-dadır, struktur + SELF_WORK komponenti ``selfwork_structure``-da;
# adlar yuxarıda re-eksport olunur — çağıranlar üçün API dəyişməyib.


# ── Kurs işi (0-100, giriş balından kənar) ───────────────────────────────────


@transaction.atomic
def save_course_work(
    *, enrollment, topic, score, submitted_on=None, by_user=None, allow_locked=False, request=None
) -> bool:
    """Kurs işini yaz/yenilə — mövcud qeyd yalnız 2 saat içində (İKT keçir)."""
    if not Enrollment.objects.filter(pk=enrollment.pk, status=Enrollment.Status.ENROLLED).exists():
        return False
    offering = enrollment.offering
    if journal_is_locked(offering):
        return False
    existing = CourseWork.objects.filter(enrollment=enrollment).first()
    now = timezone.now()
    if existing is not None and not allow_locked and (now - existing.created_at) > mark_edit_window():
        return False
    value = _to_decimal(score)
    if value is not None:
        value = min(max(Decimal("0"), value), COURSE_WORK_MAX)
    old = existing.score if existing else None
    old_topic = existing.topic if existing else ""
    new_topic = (topic or "").strip()[:255]
    CourseWork.objects.update_or_create(
        organization=offering.organization,
        enrollment=enrollment,
        defaults={
            "topic": new_topic,
            "score": value,
            "submitted_on": submitted_on or None,
            "entered_by": by_user,
        },
    )
    if old_topic and old_topic != new_topic:  # əvəz olunan mövzu tarixçədə qalır (sahib 2026-12-23)
        change = {"item": "Kurs işi · mövzu", "old": old_topic, "new": new_topic or "—"}
        change["student"] = grade_audit.student_label(enrollment)
        grade_audit.log_grade_changes(
            offering=offering, by_user=by_user, kind="component", changes=[change], request=request
        )
    if old != value:
        grade_audit.log_grade_changes(
            offering=offering,
            by_user=by_user,
            kind="component",
            changes=[
                {
                    "student": grade_audit.student_label(enrollment),
                    "item": "Kurs işi",
                    "old": grade_audit.score_repr(old),
                    "new": grade_audit.score_repr(value),
                }
            ],
            request=request,
        )
        if value is not None:
            from django.db import transaction as _tx

            from apps.registrar import journal_notifications as jn

            events = [{"enrollment": enrollment, "kind": jn.EVENT_COURSEWORK, "score": value}]
            _tx.on_commit(lambda: jn.send_journal_events(offering=offering, events=events))
    return True


def get_course_work_rows(offering):
    """Kurs işi tabı: tələbə → (mövzu, bal, tarix, kilid bayrağı)."""
    enrollments = read_memo.enrolled_roster(offering)  # jurnal GET-də tablar arasında bir sorğu (PERF-1 F-06)
    works = {w.enrollment_id: w for w in CourseWork.objects.filter(enrollment__offering=offering)}
    now = timezone.now()
    rows = []
    for e in enrollments:
        work = works.get(e.id)
        rows.append(
            {
                "enrollment": e,
                "student": e.student,
                "work": work,
                "seen": coursework_save.version(work),
                "locked": bool(work and (now - work.created_at) > mark_edit_window()),
            }
        )
    return rows


# ── Yekun qiymət (imtahana qədər bal) breakdown cədvəli ─────────────────────


def get_final_breakdown(offering):
    """ "Yekun qiymət" tabı: mockup sütunları — Davamiyyət/10, K1-K3 + orta (keçmiş dövrlər)
    və ya Midterm/30 (2026/2027-dən; sərbəst iş açıqdırsa /20), Seminar orta, Sərbəst iş/10, Lab orta, Kurs işi/100,
    İmtahana qədər bal.

    UNEC «Yekun qiymət» kimi audit sütunları (2026-09-25): Auditoriya saatı (plan =
    buraxılış qərarının KANONİK məxrəci ``exam_eligibility.lesson_hours_for``, keçirilib =
    bu günə qədərki dərslərin saatı) və buraxılan üzrsüz q/b SAYI (sahib 2026-12-05: saat yox, q/b sayı; «Qayıb %»
    sütunu çıxarılıb) — hamısı artıq oxunmuş datadan, ƏLAVƏ SORĞU YOXDUR.  Sətrə klik «niyə bu bal?» modalını açır
    (:mod:`apps.registrar.final_breakdown_explain`).

    İmtahana qədər bal KANONİK :func:`gradebook.entry_score_for`-dan gəlir —
    sütunlar informativdir, cəm mənbəyi dəyişmir.

    MIDTERM REJİMİ (2026/2027-dən, ``standard=True``): sütunlar sillabus standartının hissələridir —
    Davamiyyət /10 · Aktivlik /10 · Midterm /30 (sahib 2026-10-10; sərbəst iş açıqdırsa /20 + Sərbəst iş /10)
    (sətirdə ``parts``, :mod:`apps.registrar.entry_standard`) və «İmtahana qədər bal» = onların cəmi (tavan ilə).
    Fəndə seminar VƏ laboratoriya varsa (``activity_split``) aktivlik sütunu seminar / lab ortası + 5 + 5 payı
    ilə açılır; sərbəst iş sütunu yalnız ``selfwork_active`` olanda (söndürülübsə lövhə oxunmur da).
    Hissələr giriş balının ÖZÜNDƏN gəlir (``entry_parts_for`` — eyni toplu dəst, eyni
    davamiyyət girişləri), yəni cəm ilə bölgü ayrıla bilməz; keçmiş dövrlər köhnə sütunlarla."""
    from apps.registrar import (
        final_breakdown_explain,
        finals_batch,
        gradebook,
        gradebook_components,
        language_business_grading,
    )
    from apps.registrar import language_level_grading as levels
    from apps.registrar import practical_label
    from apps.registrar.models import LessonKind, LessonMark

    level = levels.is_level(offering)
    scheme = gradebook.ensure_assessment_scheme(offering=offering)
    interim, kolls = display_components(offering)
    enrollments = read_memo.enrolled_roster(offering)  # jurnal GET-də tablar arasında bir sorğu (PERF-1 F-06)
    kscore_map = {}
    if kolls:
        for cs in ComponentScore.objects.filter(component__in=kolls, enrollment__offering=offering):
            kscore_map[(cs.enrollment_id, cs.component_id)] = cs.score
    marks = LessonMark.objects.filter(enrollment__offering=offering).select_related("lesson")
    per_student: dict = {}
    entry_marks: dict = {}
    for m in marks:
        entry_marks.setdefault(m.enrollment_id, []).append(m)
        agg = per_student.setdefault(m.enrollment_id, {"absent": 0, "sem": [], "lab": []})
        if m.status == "absent":
            agg["absent"] += 1
        if m.score is not None:
            if m.lesson.kind == LessonKind.SEMINAR:
                agg["sem"].append(m.score)
            elif m.lesson.kind == LessonKind.LAB:
                agg["lab"].append(m.score)
    entry_batch = finals_batch.entry_batch(enrollments, marks_by_enrollment=entry_marks)
    standard = entry_batch.is_midterm(offering)
    # Sərbəst iş sütunu lövhənin CƏMİ-dir (arxiv qaydası daxil) — struktur/sillabus oxunmur; söndürülmüş
    # Midterm dövründə (sahib 2026-10-10) sütun yoxdur, lövhə də oxunmur.
    # «Xarici dildə işgüzar kommunikasiya» (sahib 2026-11-22): praktiki məşğələ + sərbəst iş BİR sütundadır (/10).
    business = level and language_business_grading.is_business(offering)
    creative = standard and not level and entry_batch.flags.is_creative(offering.subject_id)
    selfwork_active = (not standard or entry_batch.flags.selfwork) and not business
    selfwork_totals = (
        {r["enrollment"].id: r["total"] for r in get_selfwork_board(offering, with_structure=False)["rows"]}
        if selfwork_active
        else {}
    )
    works = {w.enrollment_id: w for w in CourseWork.objects.filter(enrollment__offering=offering)}
    lessons_all = list(offering.lessons.filter(is_passive=False))  # «Passiv» dərs auditoriya saatı deyil (2026-11-14)
    # Məxrəc də TƏK yerdən (bax :func:`exam_eligibility.lesson_hours_for`); başlıq həddi açılış-
    # səviyyəli, SƏTİR qərarı isə TƏLƏBƏNİN ÖZ həddi ilə (F-06 / 2026-09-14) — tək toplu sorğu.
    allowed = exam_eligibility.lesson_hours_for(offering, lessons_all)
    today = timezone.localdate()
    held_hours = sum(int(lesson.hours or 0) for lesson in lessons_all if lesson.date is None or lesson.date <= today)
    allowed_absence = absence_limit.allowed_absence_hours(offering, lessons_all)
    org_id = offering.organization_id
    row_limits = absence_limit.row_limits(organization_id=org_id, enrollments=enrollments, total_hours=allowed)
    # TƏK MƏNBƏ (bax :mod:`apps.registrar.exam_eligibility`) — açılış üzrə bir dəfə.
    frozen = exam_eligibility.is_frozen(offering)
    exempt_ids = exam_eligibility.exempt_student_ids(offering.organization, [e.student_id for e in enrollments])
    # Giriş balı üçün komponent/bal/sərbəst-iş oxumaları BİR dəfə (sətir-sətir
    # 4 sorğu idi — bax :mod:`apps.registrar.finals_batch`).  Midterm davamiyyəti buraxılış
    # qərarının EYNİ məxrəci/həddi/istisnası ilə (sorğusuz).
    entry_batch.provide_attendance(hours_map={offering.id: allowed}, limits=row_limits, exempt_ids=exempt_ids)

    def _avg(values):
        return (sum(values) / len(values)).quantize(Decimal("0.1")) if values else None

    rows = []
    for e in enrollments:
        agg = per_student.get(e.id, {"absent": 0, "sem": [], "lab": []})
        kvals = [kscore_map.get((e.id, c.id)) for c in kolls]
        entered = [v for v in kvals if v is not None]
        absence_hours = Decimal(e.absence_hours)
        row_limit = row_limits[e.student_id]
        eligibility = exam_eligibility.resolve(
            absence_hours=absence_hours,
            lesson_hours=allowed,
            allowed_hours=row_limit.allowed_hours,
            limit_percent=row_limit.percent,
            exempt=e.student_id in exempt_ids,
            frozen=frozen,
        )
        barred = eligibility["barred"]
        warning = absence_limit.near_limit(absence_hours, row_limit, frozen=frozen, barred=barred)
        entry_kwargs = entry_batch.entry_kwargs(e)
        parts = gradebook_components.entry_parts_for(e, scheme.entry_score_max, **entry_kwargs) if standard else None
        entry = (
            parts.total if parts is not None else gradebook.entry_score_for(e, scheme.entry_score_max, **entry_kwargs)
        )
        rows.append(
            {
                "enrollment": e,
                "student": e.student,
                # Rəsmi "DAVAMİYYƏT BALININ HESABLANMASI" cədvəli — resolver-dən.
                # ⚠️ ``attendance.attendance_score``-u BURADA çağırmayın: istisna /
                # təkrar imtahan / donma qaydası ikinci dəfə yazılmış olur və
                # tələbənin öz ekranı ilə ayrılır (2026-08-31, 2-ci bloker).
                "dav": eligibility["attendance_score"],
                "kvals": kvals,
                "korta": _avg(entered),
                "sorta": _avg(agg["sem"]),
                "lab_orta": _avg(agg["lab"]),
                "selfwork": selfwork_totals.get(e.id, 0),
                "coursework": works.get(e.id),
                "entry": entry,
                # Midterm rejimi: standartın dörd hissəsi (keçmiş dövrdə None).
                "parts": parts,
                "entry_pct": (
                    min(100, int(entry / Decimal(scheme.entry_score_max) * 100)) if scheme.entry_score_max else 0
                ),
                "barred": barred,
                "eligibility": eligibility,
                "warning": warning,
                "absence_hours": e.absence_hours,
                # Üzrsüz q/b SAYI (sahib 2026-12-05) — müəllim qridinin «QAYIB» sütunu ilə eyni rəqəm: saat ÷ 2
                # (``attendance.qb_display``, 2026-11-18); səviyyə jurnalında qayda say əsaslıdır — q/b xanalarının sayı.
                "qb_count": agg["absent"] if level else eligibility["absence_count"],
                "marks": entry_marks.get(e.id, ()),  # modal üçün; ``final_breakdown_explain.attach`` götürür
                "allowed_absence": row_limit.allowed_hours,  # tələbənin ÖZ həddi (F-06)
            }
        )
    activity_split = standard and not business and not creative and entry_batch.activity_split_for(offering)
    result = {
        "interim": interim,
        "kolls": kolls,
        "rows": rows,
        # Giriş balı sillabus standartı ilədir (Midterm rejimi) — şablon dörd hissəli sütunları seçir.
        "standard": standard,
        # Yeni qayda (sahib 2026-10-10): sərbəst iş sütunu, 5 + 5 aktivlik sütunları, midterm tavanı.
        "selfwork_active": selfwork_active,
        "activity_split": activity_split,
        # Fənnin seminar / lab maskası — aktivlik sütununun adı (sahib 2026-12-05: «Aktivlik» yox, fənnə görə).
        "activity_bits": (
            final_breakdown_explain.subject_bits(entry_batch, offering, lessons_all)
            if standard and not business and not creative
            else 0
        ),
        "level": level,
        "business": business,
        # Sahib 2026-12-04: «Fərdi yaradıcılıq işi» fənni — aktivlik sütunu bu baldır (seminar/lab ortası yox).
        "creative": creative,
        # Səviyyə fənni (``core.language_level_rule``, sahib 2026-11-08): midterm /10, seminar = «Praktiki məşğələ».
        "midterm_max": Decimal(levels.MIDTERM_MAX) if level else entry_batch.flags.midterm_max,
        "practical": practical_label.offering_is_practical(offering),
        "entry_max": scheme.entry_score_max,
        "allowed_absence": allowed_absence,
        "lesson_hours": allowed,  # Auditoriya saatı — plan (buraxılışın kanonik məxrəci)
        "held_hours": held_hours,  # Auditoriya saatı — bu günə qədər keçirilib
    }
    result["activity_label"] = final_breakdown_explain.activity_label(result)
    # «Yekun bal vərəqi»nin altlığı (sahib 2026-12-08): «Laboratoriya işi var / yoxdur» — oxunmuş dərslərdən, sorğusuz.
    result["has_lab"] = result["activity_label"] in ("lab", "both") or any(
        lesson.kind == LessonKind.LAB for lesson in lessons_all
    )
    from apps.registrar.final_sheet import annotate_limits  # «3/6» q/b + limit başlığı (sahib 2026-12-07)

    annotate_limits(result, offering)
    return final_breakdown_explain.attach(result, offering, kolls=kolls, kscore_map=kscore_map)


# ── Yeni-dərs modalının köməkçiləri (views-dən köçürülüb — modul büdcəsi) ────


def locked_lesson_kind(offering):
    """Dərs tipi kilidi YOXDUR (sahib 2026-11-15: müəllim mühazirə / seminar / laboratoriya arasında seçə bilsin) —
    həmişə ``None``. Cədvəlin tək növü yalnız DEFOLT seçimdir: :func:`default_lesson_kind`. Ad köhnə çağıranlar
    (``journal_share_guard``) üçün qalır — orada POST-un növü pay əhatəsi ilə yoxlanır."""
    return None


def default_lesson_kind(offering):
    """«Yeni dərs» modalının defolt növü: cədvəldə TƏK növ slot varsa (başqa növə sübut yoxdursa) həmin növ —
    bax ``lesson_kind_lock.default_lesson_kind``."""
    from .lesson_kind_lock import default_lesson_kind as _default

    return _default(offering)


# Mövzu mənbəyi (təsdiqlənmiş sillabus → LMS kursu) ayrıca modula köçürülüb ki,
# bu fayl modul-ölçü büdcəsində (600 sətir) qalsın; adlar geriyə uyğunluq üçün
# buradan da import oluna bilər.
from .journal_topics import (  # noqa: E402,F401  (modulun sonunda — dövr yoxdur)
    SYLLABUS_HOUR_KINDS,
    attach_syllabus_topics,
    lesson_topic_choices,
    lesson_topic_meta,
    lesson_topic_rows,
    posted_topic,
    posted_topic_week,
    syllabus_topic_rows,
)

# Qeyd: dərs saatı artıq STANDARD_LESSON_TIMES-dan seçilir (schedule.py) —
# köhnə slot-əsaslı seçici silinib.


def _plan_item(title, lessons, today):
    """Plan sətri: ``lessons`` — sətrə sayılan BÜTÜN dərslər (xronoloji); ``days`` hər dərsin tarixi + növü.

    Sahib 2026-11-18 (müəllim şikayəti): mövzu mühazirə + seminarla keçilir, panel isə yalnız İLK dərsin tarixini
    göstərirdi — 03.11 / 12.11 dərsləri solda heç yerdə görünmürdü. İndi sətrin yanında hər dərsin tarixi var."""
    first = lessons[0] if lessons else None
    return {
        "title": title,
        "lesson": first,
        "days": [
            {"date": lesson.date, "kind": lesson.get_kind_display(), "planned": lesson.date > today}
            for lesson in lessons
        ],
        # Gələcək tarixli dərs hələ «keçirilməyib» — yalnız planlaşdırılıb (QA-1 F13).
        "covered": any(lesson.date <= today for lesson in lessons),
        "planned": bool(lessons) and all(lesson.date > today for lesson in lessons),
        "is_today": any(lesson.date == today for lesson in lessons),
    }


def calendar_plan(offering, lessons, today):
    """Sol panel "TƏQVİM PLANI — MÖVZULAR": kursun mövzu planı + hansının
    keçirildiyi (yanında tarix). Planda olmayan mövzulu/mövzusuz dərslər sona
    xronoloji əlavə olunur — müəllim nəyi keçdiyini bir baxışda görür.

    Plan SƏTİR üzrədir (MR-000377): təkrar başlıq («Test») hər sətri ilə görünür, dərs sətrə
    ``journal_topics.lesson_row_matcher`` ilə sayılır (``syllabus_week``, bağsız — başlığın ilk sətri).
    Sətrə sayılan HƏR dərs (mühazirə, seminar, lab) sətrin yanında tarixi ilə görünür (sahib 2026-11-18)."""
    from .journal_topics import lesson_row_matcher, row_key, shown_topic

    chrono = sorted(lessons, key=lambda item: (item.date, item.created_at))
    rows = lesson_topic_rows(offering)
    match = lesson_row_matcher(rows)
    lessons_by_row: dict = {}
    free: dict = {}
    for lesson in chrono:
        # Mövzusu boş, amma sillabus sətrinə bağlı (köçürülmüş) dərs sətrin mövzusu ilə sayılır (2026-10-25).
        key = match(lesson)
        if key is not None:
            lessons_by_row.setdefault(key, []).append(lesson)
            continue
        # Mövzu qeyd olunmayan dərs: panel MÖVZULAR-dır — dərs tipini (Lecture/Seminar) BAŞLIQ kimi
        # göstərmirik. Eyni sərbəst mövzunun dərsləri bir sətirdə; mövzusuz dərs öz sətrində.
        topic = shown_topic(lesson)
        free.setdefault(topic or ("lesson", lesson.pk, id(lesson)), []).append(lesson)

    plan = [_plan_item(row["title"], lessons_by_row.get(row_key(row), []), today) for row in rows]
    for key, group in free.items():
        plan.append(_plan_item(key if isinstance(key, str) else _("Mövzu qeyd olunmayıb"), group, today))
    return plan


def journal_teaching_summary(offering, *, personal_actor=None, scope=None, joint_plan=True):
    """Full journal by default; explicit editor context projects its current teaching share."""
    from .journal_teaching_heading import summarize

    return summarize(offering, personal_actor=personal_actor, scope=scope, joint_plan=joint_plan)


def has_lesson_teacher_choices(offering) -> bool:
    """Jurnal səhifəsi üçün: dərs modalında «müəllim» seçicisi göstərilsinmi.

    Tutum testi 2026-10-05: səhifə əvvəl bütün namizəd siyahısını (təşkilatın
    bütün dərs deyən müəllimləri — yüzlərlə `auth_user` sətri) hər açılışda
    yükləyirdi, şablon isə yalnız boş olub-olmadığına baxır; siyahı lazy
    `journal_lesson_teacher_search` endpoint-indən gəlir.
    """
    from apps.registrar.models import CourseOffering

    if offering.instructor_id:
        return True
    return CourseOffering.objects.filter(organization=offering.organization, instructor__isnull=False).exists()


def lesson_teacher_choices(offering):
    """Dərs modalı üçün müəllim namizədləri — açılışın müəllimi + təşkilatın digər
    dərs deyən müəllimləri (fənn 2 müəllim arasında bölünə bilər — mühazirə/seminar)."""
    from django.contrib.auth import get_user_model

    from apps.registrar.models import CourseOffering

    ids = set(
        CourseOffering.objects.filter(organization=offering.organization, instructor__isnull=False).values_list(
            "instructor_id", flat=True
        )
    )
    if offering.instructor_id:
        ids.add(offering.instructor_id)
    users = (
        get_user_model()
        .objects.filter(pk__in=ids)
        .select_related("profile")
        .order_by("last_name", "first_name", "username")
    )
    # Sahib 2026-11-15: «Soyad Ad Ata adı» — eyni adlı müəllimlər ata adı ilə seçilir (axtarış da ona görə tapır).
    return [{"id": str(u.id), "name": person_label(u)} for u in users]
