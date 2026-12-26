"""«Yekun imtahan nəticələri» — bir semestrin bütün yazılışlarının yekun cədvəli (sahib 2026-12-06).

İmtahan mərkəzi kabinetində (``exam-center-results``) filtr / sıralama / səhifələmə / Excel bu modulun
qurduğu **semestr dəstindən** işləyir: semestrdə ~30 000 yazılış var və hər birinin giriş balı jurnaldan
hesablanır, ona görə hər filtr dəyişikliyində yenidən hesablamaq olmaz (analitika paneli ilə eyni miqyas). Dəst
arxa planda qurulur və bal yazısından sonra yalnız toxunulan açılışlar yerində yenilənir (:mod:`final_results_store`
— 2026-12-09, «heç vaxt 2–3 saniyədən çox çəkməsin»).

Riyaziyyat TƏK mənbədən — :func:`analytics.evaluate_enrollment` (``finals.compute_final_result`` güzgüsü):
giriş balı, effektiv imtahan balı (təkrar imtahan daxil), yekun, hərf, keçdi / kəsildi, q/b. Burada heç bir
qayda təkrarlanmır; əlavə olunan yalnız göstərmə sahələridir:

* apellyasiya / güzəşt — ``exam_score_ledger.ledger_for`` (2026-12-08, TƏK qayda bal vərəqi ilə): əsas imtahan
  balı (apellyasiya / güzəştdən ƏVVƏL), apellyasiya balı, güzəşt «giriş / imtahan» (Midterm və yekun imtahan);
* 25 % təkrar imtahan — ``exam_score_ledger.retake_for``: təkrar imtahan balı, onun apellyasiyası və təkrar
  imtahandan ƏVVƏLKİ yekun (``finals.total_for`` — əsas imtahan balı ilə);
* imtahan növü — vərəqin növü (yazılı / praktiki), onlayn yekun imtahanda imtahanın növü (test / yazılı /
  praktiki — ``online_kinds`` çağırandan gəlir, çünki ``exams`` modulu buradan idxal oluna bilməz);
* tələbə (Soyad Ad Ata adı, istifadəçi adı, FİN, təhsil forması), qrup (kurs, fakültə, ixtisas), fənnin kafedrası.

Fəndən çıxarılan / azad edilən tələbə (sahib 2026-12-08): ``dropped`` qeydiyyat dəstə düşmür; NƏTİCƏSİZ sətir də
göstərilmir, əgər qeydiyyat dondurulubsa (``suspended``), jurnal ləğv olunubsa və ya tələbə bu dövrdə həmin fəndən
azad edilibsə (əkiz jurnaldakı boş sətri). Azad tələbənin İmtahan Mərkəzinin yazdığı yekun balı (100 üzərindən,
:mod:`exempt_final`) isə nəticədir — sətir giriş/imtahan balı olmadan, növ «Fəndən azad» ilə görünür.

Dəst kompakt saxlanır (ardıcıllıq: :data:`ROW_FIELDS`) — keş ölçüsü kiçik, açılışı sürətli olsun. Keş qatı:
:mod:`final_results_cache` (versiya, proses yaddaşı, törəmə keşlər) və :mod:`final_results_store` (yamaq, arxa plan).
"""

from __future__ import annotations

import time
from decimal import Decimal

from django.apps import apps as django_apps
from django.db.models import Q, TextField
from django.db.models.functions import Cast

from . import (
    analytics,
    exam_eligibility,
    exam_score_ledger,
    exempt_final,
    final_results_store,
    finals,
    grading_scale,
)
from .final_results_cache import remember, stamp_of  # noqa: F401 — exams fasaddan işlədir (törəmə keşlər)
from .final_results_store import (  # noqa: F401 — fasad: yazı qarmaqları + oxu yolu
    ensure,
    invalidate,
    is_stale,
    peek,
    touch_enrollments,
    touch_offerings,
    updating,
)
from .models import CourseOffering, Enrollment, ExamScoreEntry, ExamScoreEntryKind
from .models.catalog_meta import EducationForm

CACHE_TTL = 1800
#: Dəst Redis-də bu qədər saxlanır (``final_results_store.KEEP_TTL``) — köhnəlmiş də göstərilir, arxada yenilənir.
STALE_TTL = final_results_store.KEEP_TTL
#: Eyni dəsti paralel iki sorğu qurmasın (dogpile): ikinci gələn birincinin nəticəsini gözləyir.
BUILD_LOCK_TTL = 180
BUILD_WAIT_SECONDS = 90
#: 5 (2026-12-09): kəsilmiş nəticənin hərfi F (imtahan < minimum) — köhnə dəstlər işlənmir.
#: 6 (2026-12-09): + off_sheet, hədəfli yeniləmə (final_results_store).
#: 7 (2026-12-24): + con_resit (25 % balına güzəşt).
CACHE_VERSION = 7

#: Kompakt sətir: yazılış üzrə bir tuple.
ROW_FIELDS = (
    "id",  # yazılış (str)
    "student",  # tələbə id (str)
    "offering",  # açılış id (str)
    "entry",  # giriş balı (int)
    "exam",  # effektiv imtahan balı (float | None) — apellyasiya / təkrar daxil
    "exam_before",  # əsas imtahan balı — apellyasiya / güzəşt / təkrardan ƏVVƏL (float | None)
    "appeal",  # apellyasiya balı (float | None)
    "total",  # yekun (int)
    "letter",  # A–F ("" — nəticə yoxdur)
    "status",  # passed / failed / none
    "reason",  # q/b → "qb", imtahan → "exam25", "" (bax exam_eligibility.fail_reason_code)
    "credit",  # kredit (int)
    "uomg",  # ÜMG-yə daxildir (bool)
    "resit",  # təkrar imtahan balı ilə (bool)
    "kind",  # test / written / practical / exempt (fəndən azad — yekun 100 üzərindən) / ""
    "points",  # ÜMG üçün yekun (int) — q/b kəsilməsində də (giriş balı); göstərilmir
    # 2026-12-08 (sahib): güzəşt + 25 % təkrar imtahan — ``exam_score_ledger``-dən.
    "con_entry",  # Midterm güzəşti (giriş balına bişirilib) (float | None — güzəşt yoxdur)
    "con_exam",  # yekun imtahan güzəşti (imtahan balına bişirilib) (float | None)
    "resit_score",  # 25 % təkrar imtahan balı — apellyasiyadan ƏVVƏL (float | None)
    "resit_appeal",  # təkrar imtahanın apellyasiya balı (float | None)
    "total_before",  # təkrar imtahandan ƏVVƏLKİ yekun (int | None — təkrar imtahan yoxdur)
    "con_resit",  # 25 % balına güzəşt — ``resit_score`` / ``resit_appeal`` ondan ƏVVƏLKİdir (float | None)
)
IDX = {name: index for index, name in enumerate(ROW_FIELDS)}

#: Onlayn imtahanın ``exam_type``-ı → cədvəldəki növ.
#: «Test + Yazılı» (``mixed``) test sırasındadır: əsas hissəsi testdir və bal onlayn gəlir. Midterm tərəfi onlayn
#: cəhdi həmişə «test» sayır (``result_analytics.form_expression``) — ``FORMAT_TO_FORM`` ilə EYNİ qalmalıdır.
ONLINE_KIND = {"test": "test", "written": "written", "coding": "practical", "mixed": "test"}
KINDS = ("test", "written", "practical")
#: Fəndən azad tələbənin yekun sətri (sahib 2026-12-08) — süzgəc növü deyil, yalnız nişan.
EXEMPT_KIND = "exempt"

_FACULTY_TYPES = frozenset({"faculty"})
_SPECIALTY_TYPES = frozenset({"specialty"})


def _model(app_label, name):
    return django_apps.get_model(app_label, name)


def cache_key(organization_id, period_id) -> str:
    return f"finres:v{CACHE_VERSION}:{organization_id}:{period_id}"


def _num(value):
    if value is None:
        return None
    number = float(value)
    return int(number) if number == int(number) else round(number, 2)


# ── Semestr dəsti ───────────────────────────────────────────────────────────


def _enrollments(organization, period, exempt_scores=(), offering_ids=None):
    """Dəstin qeydiyyatları: ``dropped`` xaric — yalnız qüvvədə olan azad yekunu olanlar (``exempt_scores``) qalır.
    ``offering_ids`` — yalnız bu açılışlar (yerində yeniləmə, :mod:`final_results_store`)."""
    qs = Enrollment.objects.filter(organization=organization, offering__period=period).filter(
        ~Q(status=Enrollment.Status.DROPPED) | Q(pk__in=list(exempt_scores))
    )
    if offering_ids is not None:
        qs = qs.filter(offering_id__in=list(offering_ids))
    offerings = {
        offering.id: offering
        for offering in CourseOffering.objects.filter(id__in=qs.order_by().values("offering_id"))
        .select_related("subject")
        .only(
            "id",
            "lesson_hours",
            "credits_override",
            "subject__ects",
            "subject__name",
            "subject__chair_unit_id",
            "period",
            "group_id",
            "subject_id",
            "course_format",  # intensiv jurnalda fəallıq üçün 1 qiymət (sahib 2026-12-07) — sorğusuz
            "is_active",  # ləğv olunmuş jurnalın nəticəsiz sətri göstərilmir (sahib 2026-12-08)
        )
    }
    # ``legacy_qb_fail`` — donmuş açılışda ``finals.legacy_attendance_fail`` oxuyur (təxirə salınsa N+1).
    # Yazılış id-si üzrə sıra: yamaqla calanmış dəst tam qurulma ilə eyni sırada qalsın (``final_results_store.merge``).
    enrollments = list(
        qs.order_by("id").only("id", "student_id", "offering_id", "absence_hours", "legacy_qb_fail", "status")
    )
    for enrollment in enrollments:
        offering = offerings.get(enrollment.offering_id)
        if offering is not None:
            enrollment.offering = offering
    return qs, [e for e in enrollments if e.offering_id in offerings], offerings


_SKIP_SHEET_KINDS = (ExamScoreEntryKind.APPEAL.value, ExamScoreEntryKind.CONCESSION.value)


def _language_results(organization, qs, offerings) -> dict:
    """Səviyyəli dil fənlərinin kanonik nəticəsi (``language_level_analytics.results_for``) — YALNIZ o açılışların
    yazılışları üçün. ``evaluation_override`` özü bütün semestri (36 000 yazılış × 4 join) oxuyub Python-da süzürdü
    (2026-12-09 profili: soyuq qurulmanın ~70 %-i); nəticə eynidir — süzgəc (``is_graded_name``) eyni addır."""
    from . import language_level_analytics, language_level_grading

    level_ids = [pk for pk, o in offerings.items() if language_level_grading.is_graded_name(o.subject.name)]
    if not level_ids:
        return {}
    return language_level_analytics.results_for(qs.filter(offering_id__in=level_ids), organization=organization)


def _sheet_kinds(enrollment_qs) -> dict:
    """``{yazılış: vərəq növü}`` — ən son vərəqli imtahan sətri (apellyasiya / güzəşt sətri növü dəyişmir). 1 sorğu."""
    flat = enrollment_qs.order_by().values("id")
    return {
        enrollment_id: sheet_kind or ""
        for enrollment_id, sheet_kind in ExamScoreEntry.objects.filter(
            enrollment_id__in=flat, assessment="final", sheet__isnull=False
        )
        .exclude(kind__in=_SKIP_SHEET_KINDS)
        .order_by("enrollment_id", "-created_at")
        .distinct("enrollment_id")
        .values_list(Cast("enrollment_id", TextField()), "sheet__exam_kind")
    }


def _ledger_info(enrollments, maps) -> tuple[dict, dict]:
    """``(bal bölgüsü, 25 %)`` — ``exam_score_ledger``: apellyasiya / güzəşt olan cütlər (1 sorğu) + yalnız təkrar
    imtahanı olan yazılışların ``retake_for``-u (≤ 2 sorğu). Bal vərəqi ilə EYNİ qayda."""
    ledger = exam_score_ledger.ledger_for([e.id for e in enrollments], only_changed=True)
    resits = maps.get("resits") or {}
    retakes = exam_score_ledger.retake_for([e.id for e in enrollments if e.id in resits])
    return ledger, retakes


def _nonzero(value):
    return _num(value) if value else None


def _students(organization, student_ids) -> dict:
    """``{id: (Soyad Ad Ata adı, istifadəçi adı, FİN, təhsil forması)}`` — 2 sorğu."""
    from django.contrib.auth import get_user_model

    from core.person_names import person_label_from_parts

    rows = (
        get_user_model()
        .objects.filter(pk__in=student_ids)
        .values_list("pk", "last_name", "first_name", "username", "profile__patronymic", "profile__fin")
    )
    forms = {}
    Record = _model("registrar", "StudentAcademicRecord")
    for student_id, form, group_form in (
        Record.objects.filter(organization=organization, student_id__in=student_ids)
        .order_by("is_active")
        .values_list("student_id", "education_form", "group__settings__education_form")
    ):
        form = EducationForm.PART_TIME if group_form == EducationForm.PART_TIME else form
        forms[student_id] = form or EducationForm.FULL_TIME
    return {
        str(pk): (
            person_label_from_parts(last, first, patronymic or "", username),
            username or "",
            (fin or "").strip().upper(),
            forms.get(pk, EducationForm.FULL_TIME),
        )
        for pk, last, first, username, patronymic, fin in rows
    }


def _structure(organization, period, group_ids) -> tuple[dict, dict]:
    """``(qruplar, vahid adları)`` — qrup: ``(ad, kurs, fakültə_id, ixtisas_id)``."""
    from .services import group_course_year

    OrgUnit = _model("organizations", "OrgUnit")
    units = {
        str(pk): (name, unit_type)
        for pk, name, unit_type in OrgUnit.objects.filter(organization=organization).values_list(
            "pk", "name", "unit_type"
        )
    }
    groups = {}
    for group in OrgUnit.objects.filter(pk__in=group_ids).only("id", "name", "path", "settings"):
        faculty = specialty = ""
        for segment in (group.path or "").split("/"):
            unit_type = units.get(segment, ("", ""))[1]
            if unit_type in _FACULTY_TYPES:
                faculty = segment
            elif unit_type in _SPECIALTY_TYPES:
                specialty = segment
        groups[str(group.pk)] = (group.name, group_course_year(group, period.academic_year), faculty, specialty)
    return groups, {key: value[0] for key, value in units.items()}


def _offering_meta(organization, offerings, online_kinds) -> dict:
    """``{açılış: (fənn_id, fənn adı, qrup_id, (kafedra_id, …), onlayn növ)}``."""
    from .offering_chairs import offering_chairs

    chairs = offering_chairs(CourseOffering.objects.filter(id__in=list(offerings)), organization.pk)
    meta = {}
    for pk, offering in offerings.items():
        meta[str(pk)] = (
            str(offering.subject_id),
            offering.subject.name,
            str(offering.group_id or ""),
            tuple(sorted(str(chair) for chair in chairs.get(pk, ()))),
            ONLINE_KIND.get((online_kinds or {}).get(str(pk), ""), ""),
        )
    return meta


def _total_before(result, entry, exam, bonus):
    """Təkrar imtahandan ƏVVƏLKİ yekun (``exam`` = ``FinalGrade`` balı, apellyasiya / güzəşt daxil) —
    ``compute_final_result["main_total"]`` güzgüsü (``finals.total_for``)."""
    if "main_total" in result:  # səviyyəli dil fənni: kanonik nəticə (imtahan 70-ə qədər kəsilib)
        value = result.get("main_total")
        return int(value) if value is not None else None
    if exam is None:
        return None
    return int(finals.total_for(entry, exam, bonus))


def _row(enrollment, result, maps, kinds, ledger, offering_kind) -> tuple:
    key = str(enrollment.id)
    graded = bool(result.get("graded"))
    exam_value, bonus = maps["exams"].get(enrollment.id, (None, Decimal("0")))
    if "effective_exam" in result:
        # Səviyyəli dil fənni: kanonik nəticə ``compute_final_result``-dandır (imtahan 70-ə qədər kəsilir).
        effective = result.get("effective_exam")
    else:
        frozen = enrollment.offering_id in maps.get("frozen_offerings", frozenset())
        resit_value = maps["resits"].get(enrollment.id)
        effective = finals.effective_exam_score(exam_value, resit_value, legacy=frozen) if graded else None
    resit = maps["resits"].get(enrollment.id)
    final_split, midterm_split = ledger[0].get((key, "final")), ledger[0].get((key, "midterm"))
    if final_split is not None:
        final_split = exam_score_ledger.reconcile(final_split, exam_value)
    # Əsas imtahan balı apellyasiya / güzəştdən ƏVVƏL: jurnal sətri varsa ondan, yoxdursa ``FinalGrade``-dən.
    main_exam = final_split.exam if final_split is not None and final_split.exam is not None else exam_value
    appeal = final_split.appeal if final_split is not None else None
    retake = ledger[1].get(key) if resit is not None else None
    taken = retake is not None and retake.taken
    resit_score = retake.score if taken and retake.score is not None else resit
    if result.get("passed"):
        status, reason = "passed", ""
    elif result.get("failed"):
        status = "failed"
        code = exam_eligibility.fail_reason_code(result)
        reason = "qb" if code == exam_eligibility.FAIL_REASON_BARRED else "exam25"
    else:
        status, reason = "none", ""
    # Köçürülmüş «yalnız giriş» kursu: yekun = giriş balı (imtahan yoxdur) — göstərilir.
    shown = graded or bool(result.get("legacy_entry_only"))
    # ``evaluate_enrollment`` hərf qaytarmır (yalnız ``gpa``) — eyni yuvarlaqlaşdırılmış yekundan, TƏK qayda
    # (``grading_scale.result_letter``): kəsilmiş nəticə — q/b, imtahan < minimum (sahib 2026-12-09) — F.
    failed = status == "failed"
    letter = ""
    if shown or failed:
        letter, _gpa = grading_scale.result_letter(
            result.get("total"), failed=failed, organization=maps.get("organization")
        )
    entry = int(result.get("entry_score") or 0)
    return (
        key,
        str(enrollment.student_id),
        str(enrollment.offering_id),
        entry,
        _num(effective),
        _num(main_exam),
        _num(appeal),
        int(result.get("total") or 0) if shown else None,
        letter,
        status,
        reason,
        int(result.get("credit") or 0),
        bool((result.get("passed") or result.get("failed")) and not result.get("uomg_excluded", False)),
        resit is not None,
        kinds.get(key) or offering_kind or "",
        # ÜMG balı — kanonik ``analytics._Bucket``: q/b kəsilməsi də (giriş balı ilə) ortalamaya düşür.
        int(result.get("total") or 0),
        _nonzero(midterm_split.concession) if midterm_split is not None else None,
        _nonzero(final_split.concession) if final_split is not None else None,
        _num(resit_score),
        _num(retake.appeal) if taken else None,
        _total_before(result, result.get("entry_score") or 0, exam_value, bonus) if resit is not None else None,
        _nonzero(retake.concession) if taken else None,
    )


def _out_of_journal(enrollment, exempt_pairs) -> bool:
    """Nəticəsiz sətir jurnalda deyil: dondurulub, jurnal ləğv olunub və ya tələbə bu fəndən azad edilib."""
    offering = enrollment.offering
    return (
        enrollment.status == Enrollment.Status.SUSPENDED
        or not getattr(offering, "is_active", True)
        or (enrollment.student_id, offering.subject_id) in exempt_pairs
    )


def _exempt_row(enrollment, score, evaluated, maps, pass_threshold) -> tuple:
    """Fəndən azad tələbənin sətri: giriş / imtahan yoxdur, yekun = azad yekunu (100 üzərindən)."""
    result = exempt_final.result_for(score, organization=maps.get("organization"), pass_threshold=pass_threshold)
    total = int(result["total"])
    return (
        str(enrollment.id),
        str(enrollment.student_id),
        str(enrollment.offering_id),
        None,
        None,
        None,
        None,
        total,
        result["letter"] or "",
        "passed" if result["passed"] else "failed",
        "",
        int(evaluated.get("credit") or 0),
        True,
        False,
        EXEMPT_KIND,
        total,
        *(None,) * 6,
    )


def build_dataset(organization, period, *, online_kinds=None, offering_ids=None) -> dict:
    """Semestrin bütün yazılışlarının yekun dəsti (keşsiz). Sorğu sayı sabitdir (~40). ``offering_ids`` — yalnız bu
    açılışların sətirləri (eyni hesab; yerində yeniləmə üçün, :func:`final_results_store.merge` calayır)."""
    started = time.monotonic()
    exempt_scores = exempt_final.period_scores(organization, period)
    qs, enrollments, offerings = _enrollments(organization, period, exempt_scores, offering_ids)
    rows: list = []
    off_sheet: set = set()  # yazılış id-ləri — «Yekun bal vərəqi»ndə olmayan (dondurulmuş / tamamlanmış) sətirlər
    students: dict = {}
    groups: dict = {}
    unit_names: dict = {}
    meta: dict = {}
    if enrollments:
        flat = qs.order_by()
        maps = analytics.build_evaluation_maps_for(
            organization,
            enrollment_ids=flat.values("id"),
            offering_ids=flat.values("offering_id"),
            student_ids=flat.values("student_id"),
        )
        maps["language_results"] = _language_results(organization, qs, offerings)
        # 1 qiymətli qiyabi qaydası (``part_time``) tənbəl toplu oxuyur — bütün tələbələr üçün bir dəfə.
        kinds = _sheet_kinds(qs)
        ledger = _ledger_info(enrollments, maps)
        meta = _offering_meta(organization, offerings, online_kinds)
        offering_kinds = _offering_kinds(meta, kinds, enrollments)
        thresholds = exempt_final.pass_thresholds({e.offering_id for e in enrollments if e.pk in exempt_scores})
        exempt_pairs = exempt_final.exempt_subject_pairs(organization, period)
        kept = []
        for e in enrollments:
            result = analytics.evaluate_enrollment(e, maps)
            if e.pk in exempt_scores:
                rows.append(_exempt_row(e, exempt_scores[e.pk], result, maps, thresholds.get(e.offering_id)))
                kept.append(e)
                continue
            row = _row(e, result, maps, kinds, ledger, offering_kinds.get(str(e.offering_id)))
            if row[IDX["status"]] == "none" and _out_of_journal(e, exempt_pairs):
                continue
            if e.status != Enrollment.Status.ENROLLED:  # «Yekun bal vərəqi»ndə yoxdur — sətirdə vərəq linki olmasın
                off_sheet.add(row[0])
            rows.append(row)
            kept.append(e)
        enrollments = kept
        students = _students(organization, {e.student_id for e in enrollments})
        groups, unit_names = _structure(
            organization, period, {o.group_id for o in offerings.values() if o.group_id is not None}
        )
    return {
        "version": CACHE_VERSION,
        "period": {
            "id": str(period.pk),
            "year": period.academic_year,
            "label": f"{period.academic_year} — {period.name}",
        },
        "built_at": time.time(),
        "seconds": round(time.monotonic() - started, 2),
        "rows": rows,
        "off_sheet": off_sheet,
        "students": students,
        "groups": groups,
        "offerings": meta,
        "units": unit_names,
    }


def _offering_kinds(meta, kinds, enrollments) -> dict:
    """Açılışın növü: onlayn imtahan → onun növü; yoxdursa vərəqlərin çoxluğu (yazılı / praktiki)."""
    votes: dict = {}
    for enrollment in enrollments:
        kind = kinds.get(str(enrollment.id))
        if kind:
            bucket = votes.setdefault(str(enrollment.offering_id), {})
            bucket[kind] = bucket.get(kind, 0) + 1
    result = {}
    for offering_id, item in meta.items():
        online = item[4]
        if online:
            result[offering_id] = online
        elif offering_id in votes:
            result[offering_id] = max(votes[offering_id].items(), key=lambda pair: pair[1])[0]
    return result


def dataset(
    organization, period, *, online_kinds=None, refresh=False, stale_ok=False, missing="build", on_rebuild=None
):
    """Semestr dəsti (Redis + proses yaddaşı) — calanmamış bal yazıları YERİNDƏ calanmış (:mod:`final_results_store`).

    ``stale_ok`` — köhnəlmiş (``CACHE_TTL``) və ya versiyası dəyişmiş dəst dərhal qaytarılır, tam qurulma
    ``on_rebuild(organization, period)`` ilə arxa plana verilir (ekran heç vaxt tam qurulmanı gözləmir). ``missing``:
    dəst ümumiyyətlə yoxdursa ``"build"`` — qur (kilidli, Excel / arxa plan), ``"schedule"`` — ``None`` qaytar və
    qurulmanı arxa plana ver. ``refresh`` — tam qurulma (arxa plan işi; kilid başqasındadırsa keşdəkini qaytarır)."""
    return final_results_store.dataset(
        organization,
        period,
        online_kinds=online_kinds,
        refresh=refresh,
        stale_ok=stale_ok,
        missing=missing,
        on_rebuild=on_rebuild,
    )


# ── Dövr seçimi ─────────────────────────────────────────────────────────────


def periods(organization) -> list:
    """Təşkilatın dövrləri (ən yenisi əvvəl) — il / semestr seçiciləri üçün."""
    AcademicPeriod = _model("organizations", "AcademicPeriod")
    return list(AcademicPeriod.objects.filter(organization=organization).order_by("-start_date"))


def resolve_period(organization, *, year="", period_id=""):
    """Seçilmiş dövr; seçilməyibsə — bu gün düşən semestr (``dashboard_data.pick_current_period``)."""
    from django.utils import timezone

    from .dashboard_data import pick_current_period

    items = periods(organization)
    if period_id:
        found = next((p for p in items if str(p.pk) == str(period_id)), None)
        if found is not None:
            return found, items
    if year:
        in_year = [p for p in items if p.academic_year == year]
        if in_year:
            return pick_current_period(in_year, today=timezone.localdate()), items
    return pick_current_period(items, today=timezone.localdate()), items


__all__ = [
    "CACHE_TTL",
    "EXEMPT_KIND",
    "IDX",
    "KINDS",
    "ROW_FIELDS",
    "build_dataset",
    "cache_key",
    "dataset",
    "ensure",
    "invalidate",
    "is_stale",
    "periods",
    "remember",
    "resolve_period",
    "stamp_of",
    "touch_enrollments",
    "touch_offerings",
    "updating",
]
