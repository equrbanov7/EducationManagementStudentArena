"""İmtahan balı köçürməsi — OXU köməkçiləri: dövr → fənn → qrup → tələbə siyahısı.

2026-09-14 (W2 `w2paper`): ``exam_score_entry``-dən (modul-ölçü büdcəsi,
SOFT_CAP=600) buraya köçürülüb; ``exam_score_entry`` eyni adları re-eksport
edir — çağıranlar üçün API dəyişməyib. Əlavə olaraq:

* siyahı sətrində SONUNCU daxiletmənin sual-sual balları (``question_scores``)
  və dəyişiklik işarəsi (``is_changed`` — ``kind != initial`` sətri varmı);
* :func:`filter_roster_rows` — tələbə axtarışı (ad / istifadəçi adı / FİN /
  tələbə №) və vəziyyət çipləri (hamısı · boş · yazılıb · dəyişdirilib) —
  YADDAŞDA süzülür, əlavə sorğu yoxdur (sorğu büdcəsi siyahı ölçüsündən asılı
  deyil);
* :func:`instructors_for_period` — dövrün açılışlarının müəllimləri (müəllim
  seçici üçün, BİR sorğu).

Heç bir ``apps.exams`` / ``apps.accounts`` importu yoxdur (module_deps).
"""

from __future__ import annotations

from django.utils.translation import pgettext

from core.search_text import tokens_of, tolerant_match

from . import exam_attempt_history, finals, gradebook
from .models import CourseOffering, Enrollment, ExamAssessment, ExamScoreEntry, ExamScoreEntryKind
from .models.exam_score_entry import ExamScoreSheetKind

_CTX = "registrar.exam_score_entry"

#: Vəziyyət çipləri (``ese_status`` parametri).
STATUS_ALL = "all"
STATUS_EMPTY = "empty"
STATUS_RECORDED = "recorded"
STATUS_CHANGED = "changed"
STATUS_CHOICES = (STATUS_ALL, STATUS_EMPTY, STATUS_RECORDED, STATUS_CHANGED)
#: İmtahan balının ÖZÜ olmayan sətirlər (bölgü ``exam_score_ledger``-dədir).
_NOT_EXAM_KINDS = (ExamScoreEntryKind.APPEAL, ExamScoreEntryKind.CONCESSION)


def subjects_for_period(*, organization, period):
    """Bu dövrdə açılışı olan fənlər (kod + ad ilə, təkrarsız)."""
    if organization is None or period is None:
        return []
    rows = (
        CourseOffering.objects.filter(organization=organization, period=period, is_active=True)
        .select_related("subject")
        .order_by("subject__code", "subject__name")
        .values("subject_id", "subject__code", "subject__name")
        .distinct()
    )
    return [{"id": str(row["subject_id"]), "code": row["subject__code"], "name": row["subject__name"]} for row in rows]


def offerings_for_subject(*, organization, period, subject_id):
    """Fənnin bu dövrdəki açılışları — QRUP seçimi üçün (qrup adı ilə)."""
    if organization is None or period is None or not subject_id:
        return []
    return list(
        CourseOffering.objects.filter(organization=organization, period=period, subject_id=subject_id, is_active=True)
        .select_related("subject", "group", "instructor")
        .order_by("group__name", "subject__code")
    )


def instructors_for_period(*, organization, period, group_ids=None):
    """Dövrün aktiv açılışlarının müəllimləri — müəllim seçicisi üçün (BİR sorğu, təkrarsız).

    ``group_ids`` verilərsə (unit-scoped aktor) yalnız həmin qrupların
    açılışları sayılır — seçici aktorun görmədiyi müəllimi göstərmir.
    """
    if organization is None or period is None:
        return []
    queryset = CourseOffering.objects.filter(
        organization=organization, period=period, is_active=True, instructor__isnull=False
    )
    if group_ids is not None:
        queryset = queryset.filter(group_id__in=list(group_ids))
    rows = (
        queryset.values("instructor_id", "instructor__first_name", "instructor__last_name", "instructor__username")
        .distinct()
        .order_by("instructor__last_name", "instructor__first_name", "instructor__username")
    )
    result = []
    for row in rows:
        name = f"{row['instructor__first_name'] or ''} {row['instructor__last_name'] or ''}".strip()
        result.append({"id": str(row["instructor_id"]), "name": name or row["instructor__username"]})
    return result


def teachers_for_organization(*, organization) -> list:
    """Təşkilatın müəllimləri (bal yazma icazəli aktiv üzvlər) — yoxlayan / nəzarətçi seçicisi üçün.

    Mənbə ``integrity.eligible_instructor_user_ids`` (açılış müəllimi ilə eyni
    meyar); ad sırası ilə, ``{id, name}``. İki sorğu, siyahı ölçüsündən asılı deyil.

    Soyadı olmayan superuser texniki hesabdır («superadmin»), müəllim seçicisində göstərilmir (sahib 2026-12-16);
    adı, soyadı yazılmış superuser real müəllim ola bilər və siyahıda qalır.
    """
    if organization is None:
        return []
    from django.contrib.auth import get_user_model

    from .integrity import eligible_instructor_user_ids

    ids = eligible_instructor_user_ids(organization=organization)
    if not ids:
        return []
    rows = (
        get_user_model()
        .objects.filter(pk__in=ids)
        .exclude(is_superuser=True, last_name="")
        .order_by("last_name", "first_name", "username")
        .values("id", "first_name", "last_name", "username")
    )
    return [
        {
            "id": str(row["id"]),
            "name": (f"{row['first_name'] or ''} {row['last_name'] or ''}".strip() or row["username"]),
        }
        for row in rows
    ]


def group_ids_for_instructor(*, organization, period, instructor_id) -> set:
    """Bu müəllimin dövrdə açılışı olan qrup id-ləri (str) — qrup seçicisini daraltmaq üçün, BİR sorğu."""
    if organization is None or period is None or not instructor_id:
        return set()
    return {
        str(pk)
        for pk in CourseOffering.objects.filter(
            organization=organization, period=period, is_active=True, instructor_id=instructor_id, group__isnull=False
        )
        .values_list("group_id", flat=True)
        .distinct()
    }


def offering_label(offering) -> str:
    """Açılışın qrup etiketi — qrup yoxdursa «(qrupsuz)»."""
    group = getattr(offering, "group", None)
    if group is not None:
        return group.name
    return pgettext(_CTX, "(qrupsuz açılış)")


def file_url(field) -> str:
    """FileField URL-i — storage yoxdursa səth sınmasın."""
    if not field:
        return ""
    try:
        return field.url
    except ValueError:
        return ""


def _delta_text(entry) -> str:
    """Güzəşt sətrinin deltası — «+2» / «-2» (ləğv)."""
    if entry.old_score is None or entry.new_score is None:
        return ""
    return f"{int(entry.new_score - entry.old_score):+d}"


def entry_row(entry) -> dict:
    """Tarixçə sətri — partiya (vərəq) metadatası ilə (2026-09-12).

    ``sheet`` select_related ilə gəlir; sətrin öz sənədi yoxdursa partiyanın
    skanı göstərilir (düzəliş sübutu partiya səviyyəsində də ola bilər).
    2026-09-14: ``is_change`` (``kind != initial``), ``kind_label`` və
    ``question_scores`` («S1…Sn» bölgüsü) əlavə olundu.
    """
    sheet = entry.sheet if entry.sheet_id else None
    return {
        "id": str(entry.id),
        "date": entry.created_at.strftime("%d.%m.%Y %H:%M"),
        "kind": entry.kind,
        "kind_label": str(entry.get_kind_display()),
        "is_correction": entry.kind == ExamScoreEntryKind.CORRECTION,
        "is_window_edit": entry.kind == ExamScoreEntryKind.WINDOW_EDIT,
        "assessment": entry.assessment,
        "assessment_label": str(entry.get_assessment_display()),
        "checked_on": sheet.checked_on.strftime("%d.%m.%Y") if sheet is not None and sheet.checked_on else "",
        "is_appeal": entry.kind == ExamScoreEntryKind.APPEAL,
        "is_concession": entry.kind == ExamScoreEntryKind.CONCESSION,  # 2026-12-08: «Güzəşt +2 · qərar: <ad>»
        "concession_delta": _delta_text(entry) if entry.kind == ExamScoreEntryKind.CONCESSION else "",
        "decided_by": entry.decided_by_name,
        "is_change": entry.kind != ExamScoreEntryKind.INITIAL,
        "old": str(int(entry.old_score)) if entry.old_score is not None else "—",
        "new": str(int(entry.new_score)) if entry.new_score is not None else "—",
        "question_scores": list(entry.question_scores) if entry.question_scores else [],
        "reason": entry.get_reason_display() if entry.reason else "",
        "note": entry.note,
        "by": entry.entered_by_name,
        "evidence_url": file_url(entry.evidence),
        "sheet_id": str(sheet.id) if sheet is not None else "",
        "sheet_exam_date": sheet.exam_date.strftime("%d.%m.%Y") if sheet is not None and sheet.exam_date else "",
        "sheet_protocol": sheet.protocol_number if sheet is not None else "",
        "sheet_examiner": sheet.examiner_name if sheet is not None else "",
        "sheet_source": sheet.source if sheet is not None else "",
        "sheet_exam_kind": sheet.exam_kind if sheet is not None else ExamScoreSheetKind.WRITTEN,
        "sheet_exam_kind_label": str(sheet.get_exam_kind_display()) if sheet is not None else "",
        "sheet_evidence_url": file_url(sheet.evidence) if sheet is not None else "",
    }


def roster_for_offering(*, offering):
    """Açılışın tələbə siyahısı — bal sahəsi, tarixçə və cəhd güzgüsü ilə.

    Hər sətir::

        {"enrollment", "student", "name", "exam_score", "exam_score_max", "entry_score",
         "total", "letter", "has_score", "is_changed", "question_scores",
         "entries": [...], "attempts": [...]}
    """
    scheme = gradebook.ensure_assessment_scheme(offering=offering)
    enrollments = list(
        offering.enrollments.filter(status=Enrollment.Status.ENROLLED)
        .select_related("student", "student__profile", "offering", "offering__subject")
        .order_by("student__last_name", "student__first_name", "student__username")
    )
    entries_by_enrollment: dict[str, list] = {}
    # Model ``ordering = ["-created_at"]`` → hər tələbənin siyahısı ən yenidən köhnəyə.
    for entry in ExamScoreEntry.objects.filter(
        enrollment__in=enrollments, assessment=ExamAssessment.FINAL
    ).select_related("entered_by", "sheet"):
        entries_by_enrollment.setdefault(str(entry.enrollment_id), []).append(entry)

    # Komponent/bal/FinalGrade/ResitRecord oxumaları BİR dəfə toplu (əvvəl hər
    # tələbə üçün ayrıca — 58 tələbə ≈ 170 sorğu; QA 2026-09-05 P2-5).
    from . import finals_batch

    batch = finals_batch.build(enrollments, organization=offering.organization)

    # Cəhd tarixçəsi də TOPLU oxunur: əvvəl hər sətir üçün ayrıca
    # `attempt_rows_for_enrollment` çağırılırdı (29 tələbəli açılışda ≈ 70 əlavə
    # sorğu — 2026-09-10 ölçməsi 120 → 63). Toplu güzgü onsuz da mövcud idi.
    attempts_by_student = exam_attempt_history.attempt_rows_by_student(
        student_ids=[enrollment.student_id for enrollment in enrollments],
        subject_id=offering.subject_id,
        organization=offering.organization,
    )

    rows = []
    for enrollment in enrollments:
        result = finals.compute_final_result(enrollment=enrollment, scheme=scheme, batch=batch)
        history = entries_by_enrollment.get(str(enrollment.id), [])
        # 2026-12-08: sual bölgüsü İMTAHAN sətrindəndir — apellyasiya / güzəşt sətrində bölgü yoxdur.
        latest = next((entry for entry in history if entry.kind not in _NOT_EXAM_KINDS), None)
        question_scores = list(latest.question_scores) if latest is not None and latest.question_scores else []
        student = enrollment.student
        rows.append(
            {
                "enrollment": enrollment,
                "student": student,
                # Göstərilən ad BİR dəfə (şablon sətir başına ~25 dəfə işlədir — 2026-10-08 tutum).
                "name": student.get_full_name() or student.username,
                "exam_score": result["exam_score"],
                "has_score": result["exam_score"] is not None,
                "is_changed": any(entry.kind != ExamScoreEntryKind.INITIAL for entry in history),
                "question_scores": question_scores,
                # Köhnə (köçürülmüş) sətir — balı var, amma sual (S1–Sn) bölgüsü yoxdur. «RİM təqdimatı» rejimində
                # yekun/imtahan balı birbaşa (komponentsiz) redaktə oluna bilər (sahib 2026-12-13); server onsuz da
                # sualsız düz balı qəbul edir (``clean_row_score`` → ``cleaned_questions=None``). Append-only + məcburi
                # səbəb korreksiya rejimindən gəlir (#711/#712).
                "direct_total": result["exam_score"] is not None and not question_scores,
                "exam_score_max": result["exam_score_max"],
                "entry_score": result["entry_score"],
                "total": result["total"],
                "letter": result["letter"],
                "graded": result["graded"],
                "passed": result["passed"],
                "failed": result["failed"],
                "barred": result["barred"],
                "bonus": result["bonus"],
                "entries": [entry_row(entry) for entry in history],
                "attempts": attempts_by_student.get(enrollment.student_id, []),
            }
        )
    from .grading_scale import bands_for

    return {
        "offering": offering,
        "scheme": scheme,
        "rows": mark_subgroup_rows(rows, offering=offering),
        "exam_score_max": finals.exam_score_max(scheme),
        # Təsdiq dialoqu hərf qiymətini SERVER şkalası ilə canlı hesablayır
        # (sahibin rəyi 2026-09-14: hədd uydurulmur — `grading_scale.bands_for`).
        "letter_bands": [[int(t), letter, str(gpa)] for t, letter, gpa in bands_for(offering.organization)],
        "pass_threshold": int(scheme.pass_threshold),
        "min_final_exam_score": int(scheme.min_final_exam_score),
    }


def mark_subgroup_rows(rows, *, offering) -> list:
    """«Alt qrup» sətirləri — jurnalla EYNİ qayda, siyahının SONUNDA (sahib 2026-11-18).

    Sahib: «imtahan nəticələri yüklənərkən midterm ya da final alt qrup nəticələri də jurnalda nədirsə orada da
    görünsün … ən aşağıda alt qrup yazısı gəlsin, balını oradan yazmaq olsun». Siyahı onsuz da açılışın BÜTÜN
    ``enrolled`` qeydiyyatlarıdır (jurnal sətirləri ilə eyni mənbə) — yəni alt qrup tələbəsi artıq buradadır;
    bu köməkçi yalnız onu jurnaldakı kimi işarələyir və aşağı köçürür (``gradebook.get_offering_journal``):
    sənədli yerləşdirmə (:mod:`subgroup_evidence`) VƏ tələbənin cari qrupu jurnalın qrupu deyil
    (:func:`guest_roster.row_is_guest`). Sıralama sabitdir — hər hissədə ad sırası qalır; hər tələbə BİR dəfə.
    Yazı yolu dəyişmir (eyni ``score__<enrollment>`` sahəsi). Sorğu: sənədli sətir yoxdursa 0, varsa ≤ 3.
    """
    from . import guest_roster
    from .subgroup_evidence import documented_subgroup_ids

    candidates = [row["enrollment"] for row in rows if row["enrollment"].source_group_id is not None]
    documented = documented_subgroup_ids([enrollment.pk for enrollment in candidates])
    current_groups = guest_roster.current_group_map(
        organization_id=offering.organization_id,
        student_ids=[enrollment.student_id for enrollment in candidates if enrollment.pk in documented],
    )
    other_groups = other_group_names(rows, offering=offering)
    for row in rows:
        enrollment = row["enrollment"]
        row["is_subgroup"] = enrollment.pk in documented and guest_roster.row_is_guest(
            enrollment, offering=offering, current_group_id=current_groups.get(enrollment.student_id)
        )
        row["other_group"] = other_groups.get(enrollment.student_id, "")
    rows.sort(key=lambda row: bool(row["is_subgroup"]))
    return rows


def other_group_names(rows, *, offering) -> dict:
    """``{student_id: cari qrup adı}`` — tələbənin cari qrupu jurnalın qrupu DEYİLSƏ (MR-534/555/558, 2026-11-19).

    İmtahan Mərkəzi başqa qrupdan gələn tələbəni (sənədsiz köhnə əlavələr də daxil) «Alt qrup» hissəsində axtarır,
    ümumi siyahıda isə onu tanıya bilmirdi. Burada yalnız NİŞAN verilir — «Alt qrup» başlığı və sıralama
    sənədli qaydada qalır (sahib 2026-11-18). Jurnalın öz ana/alt qrupu (``subgroup_rollup.is_subgroup_of``,
    «536 Bİ» ↔ «536 Bi 1») nişansızdır — birləşik jurnallar səs-küyə boğulmasın. Sorğu: ≤ 2 (qrupsuz açılışda 0).
    """
    from apps.organizations.models import OrgUnit

    from . import guest_roster
    from .subgroup_rollup import is_subgroup_of

    if offering.group_id is None or not rows:
        return {}
    current = guest_roster.current_group_map(
        organization_id=offering.organization_id,
        student_ids=[row["enrollment"].student_id for row in rows],
    )
    other_ids = {group_id for group_id in current.values() if group_id and group_id != offering.group_id}
    if not other_ids:
        return {}
    names = dict(OrgUnit.objects.filter(pk__in=other_ids | {offering.group_id}).values_list("pk", "name"))
    own = names.get(offering.group_id, "")
    result = {}
    for student_id, group_id in current.items():
        name = names.get(group_id, "") if group_id in other_ids else ""
        if name and not (own and (is_subgroup_of(own, name) or is_subgroup_of(name, own))):
            result[student_id] = name
    return result


def subgroup_result_links(rows, *, offering) -> dict:
    """``{student_id: {"score", "offering_id", "group_id", "period_id", "academic_year", "group_name"}}`` — sətirdəki
    tələbənin BAŞQA açılışda (eyni fənn) SƏNƏDLİ alt qrup yerləşdirməsi (host jurnal) varsa, oranın YEKUN balı +
    keçid hədəfi (sahib 2026-12-13, 7-ci tələb).

    Sahib: köhnə qrupun ekranında qiymət TOXUNULMUR; yalnız ayrıca «Alt qrup balı» sütununda alt qrupdan gələn
    yekun bal rəqəm kimi görünür, üzərinə kliklə balın yazıldığı (host) ekrana keçid olur. Bu ekrandan REDAKTƏ
    OLUNMUR. Yalnız bu açılışdan (A) fərqli, nəticəsi hesablanmış, sənədli placement götürülür (tələbənin öz home
    sətri sənədsizdir — ``subgroup_evidence``). Sorğu: alt qrup tələbəsi yoxdursa ≤ 2; varsa + host sayı qədər
    ``compute_final_result`` (adətən 0–bir neçə).
    """
    from . import finals
    from .subgroup_evidence import documented_subgroup_ids

    if offering.subject_id is None or not rows:
        return {}
    student_ids = [row["enrollment"].student_id for row in rows]
    others = list(
        Enrollment.objects.filter(
            organization_id=offering.organization_id,
            student_id__in=student_ids,
            offering__subject_id=offering.subject_id,
            status=Enrollment.Status.ENROLLED,
        )
        .exclude(offering_id=offering.pk)
        .select_related("offering", "offering__group", "offering__period")
    )
    documented = documented_subgroup_ids([enrollment.pk for enrollment in others])
    links: dict = {}
    for enrollment in others:
        if enrollment.pk not in documented:
            continue
        outcome = finals.compute_final_result(enrollment=enrollment)
        if not outcome["graded"] or outcome["total"] is None:
            continue
        group = enrollment.offering.group
        period = enrollment.offering.period
        links[enrollment.student_id] = {
            "score": int(outcome["total"]),
            "offering_id": str(enrollment.offering_id),
            "group_id": str(group.id) if group else "",
            "group_name": getattr(group, "name", "") or "",
            "period_id": str(period.id) if period else "",
            "academic_year": getattr(period, "academic_year", "") or "",
        }
    return links


def _row_matches_search(row, needle: str) -> bool:
    """Dözümlü (core.search_text): hər söz ad/istifadəçi adında VƏ YA FİN/tələbə №-də (kod rejimi)."""
    student = row["student"]
    profile = getattr(student, "profile", None)
    names = (student.get_full_name() or "", student.username or "")
    codes = (getattr(profile, "fin", "") or "", getattr(profile, "institutional_identifier", "") or "")
    return all(
        tolerant_match(token, *names) or tolerant_match(token, *codes, compact=True) for token in tokens_of(needle)
    )


def _row_matches_status(row, status: str) -> bool:
    if status == STATUS_EMPTY:
        return not row["has_score"]
    if status == STATUS_RECORDED:
        return bool(row["has_score"])
    if status == STATUS_CHANGED:
        return bool(row["is_changed"])
    return True


def filter_roster_rows(rows, *, search="", status=STATUS_ALL) -> list:
    """Siyahı sətirlərini axtarış + vəziyyət çipi ilə YADDAŞDA süz (sorğusuz).

    ``search`` — ad / istifadəçi adı / FİN / tələbə № (kiçik hərf, alt-sətir);
    ``status`` — :data:`STATUS_CHOICES`; naməlum → hamısı.
    """
    needle = (search or "").strip()
    status = status if status in STATUS_CHOICES else STATUS_ALL
    return [
        row for row in rows if (not needle or _row_matches_search(row, needle)) and _row_matches_status(row, status)
    ]


def status_counts(rows) -> dict:
    """Çiplərin sayğacları — süzülməmiş siyahı üzərindən."""
    return {
        STATUS_ALL: len(rows),
        STATUS_EMPTY: sum(1 for row in rows if not row["has_score"]),
        STATUS_RECORDED: sum(1 for row in rows if row["has_score"]),
        STATUS_CHANGED: sum(1 for row in rows if row["is_changed"]),
    }


def entries_for_offering(*, offering):
    """Açılış üzrə bütün daxiletmə tarixçəsi (ən yenidən köhnəyə)."""
    return list(
        ExamScoreEntry.objects.filter(enrollment__offering=offering)
        .select_related("enrollment", "enrollment__student", "entered_by", "sheet")
        .order_by("-created_at")
    )


__all__ = [
    "STATUS_ALL",
    "STATUS_CHANGED",
    "STATUS_CHOICES",
    "STATUS_EMPTY",
    "STATUS_RECORDED",
    "entries_for_offering",
    "entry_row",
    "file_url",
    "filter_roster_rows",
    "group_ids_for_instructor",
    "instructors_for_period",
    "mark_subgroup_rows",
    "other_group_names",
    "offering_label",
    "offerings_for_subject",
    "roster_for_offering",
    "status_counts",
    "subjects_for_period",
    "teachers_for_organization",
]
