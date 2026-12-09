"""Yekun qiymət + təkrar imtahan (finals/resit) — services (U3+).

Yekun bal = jurnaldan "giriş balı" (semestr fəaliyyəti, ≈50) + yekun imtahan
balı (≈50). Tələbə kəsilir (qayıb limitini keçib, VƏ YA ümumi bal < keçid həddi,
VƏ YA imtahan < minimum) → ``ResitRecord`` (təkrar imtahan hüququ). Təkrar
imtahan balı daxil ediləndə yekun yenidən hesablanır (resit balı imtahan balını
əvəz edir və qayıb bloku aradan qalxır). Jurnal finalizasiyası yalnız təsdiq
zəncirində edilir və həmin tranzaksiyada auditə yazılır.
"""

from __future__ import annotations

import dataclasses
from decimal import Decimal, InvalidOperation

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from apps.registrar import (
    absence_limit,
    entry_standard,
    exam_eligibility,
    grade_audit,
    gradebook,
    gradebook_components,
    grading_scale,
    language_level_grading,
    legacy_entry_only,
    read_memo,
    services,
)
from apps.registrar.exam_eligibility import fail_reason_code as eligibility_reason
from apps.registrar.exam_eligibility import status_code as eligibility_status
from apps.registrar.exam_eligibility import status_label as eligibility_label
from apps.registrar.exam_eligibility import status_notice as eligibility_notice
from apps.registrar.models import ApprovalStatus, Enrollment, FinalGrade, ResitReason, ResitRecord, ResitStatus


def _is_current_enrollment(enrollment) -> bool:
    """Check persisted state so a stale pre-transfer instance cannot write."""
    return Enrollment.objects.filter(pk=enrollment.pk, status=Enrollment.Status.ENROLLED).exists()


def score_to_letter(total, organization=None) -> tuple[str, Decimal]:
    """0..100 ümumi bal → hərf + GPA — tenant şkalası (U17, ``grading_scale``)."""
    return grading_scale.score_to_letter(total, organization)


_CTX = "registrar.finals"


def _to_decimal(raw) -> Decimal:
    """Bal mətni → ``Decimal``; rəqəm olmayan / sonsuz dəyər ``ValidationError``.

    Audit 2026-09-28 J-01: əvvəl zibil («abc») səssizcə ``0`` olurdu (mövcud
    40 bal 0-a düşürdü), «NaN» isə müqayisədə 500 verirdi. İndi xana RƏDD olunur
    — çağıran onu buraxıb xəta kimi göstərir, heç vaxt 0-a çevirmir."""
    try:
        value = Decimal(str(raw).strip())
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationError(pgettext(_CTX, "Bal rəqəm olmalıdır."))
    if not value.is_finite():
        raise ValidationError(pgettext(_CTX, "Bal rəqəm olmalıdır."))
    return value


def _clamp(raw, ceiling) -> Decimal:
    value = _to_decimal(raw)
    top = Decimal(int(ceiling))
    if value < 0:
        return Decimal("0")
    return top if value > top else value


def entry_score_for(enrollment, cap) -> Decimal:
    """Semester entry score — delegates to the canonical component-aware
    computation in :func:`gradebook.entry_score_for` (weighted components when
    defined, otherwise the legacy per-lesson mark sum)."""
    return gradebook.entry_score_for(enrollment, cap)


def exam_score_max(scheme) -> int:
    return max(0, 100 - language_level_grading.normalized_scheme(scheme).entry_score_max)


def athlete_exemption(enrollment) -> bool:
    """Bu yazılışın tələbəsində rəsmi idmançı istisnası varmı (tək sorğu).

    ``compute_final_result`` sətir-sətir işlədiyi üçün toplu səthlər
    (``transcript``, ``analytics``) istisnanı ÖZLƏRİ həll edib ötürür —
    bu fallback yalnız tək-sətir çağırışları üçündür
    (:func:`exam_eligibility.exempt_student_ids` toplu variantdır).

    ⚠️ PUBLIC (adı alt-xətsizdir): imtahan **giriş qapısı** da
    (:func:`apps.registrar.exam_bridge.exam_eligibility`) məhz bunu çağırır.
    Qapı istisnanı ötürməyəndə idmançı-tələbə kabinetdə «buraxılır», imtahan
    qapısında isə «buraxılmır» görürdü — 3-cü blokerin ən bahalı halı, çünki
    orada söhbət ekran etiketindən yox, imtahana BURAXILMAMAQDAN gedirdi.
    """
    from apps.registrar.models import StudentAcademicRecord

    return bool(
        StudentAcademicRecord.objects.filter(
            organization_id=enrollment.organization_id, student_id=enrollment.student_id
        )
        .values_list("national_athlete_exemption", flat=True)
        .first()
    )


def effective_exam_score(exam, resit, *, legacy=False):
    """Yekuna girən imtahan balı — TƏK tərif (``analytics`` / ``analytics_fast`` güzgüləri bunu çağırır).

    Yeni sistemdə tamamlanmış 25 % təkrar imtahanı əsas imtahanı ƏVƏZ edir. Köçürülmüş (donmuş, tarixi) semestrdə
    isə köhnə sistemin qaydası qüvvədədir — İKİSİNDƏN YAXŞISI: rəsmi bal vərəqlərində təkrar imtahan əsasdan
    aşağı olanda yekun 375 haldan 364-də əsas imtahanla, ``T.imtahan = 0`` olanda 402-dən 390-da əsasla
    hesablanıb (SYS-1, 2026-11-03). Əks halda köçürmənin yazdığı ``0`` / aşağı ``im2`` tələbəni səbəbsiz
    «İmtahandan kəsilib — 25 %» göstərirdi (məs. 40+13=53 keçib → 41+6=47 kəsr).
    """
    if resit is None:
        return exam
    if legacy and exam is not None and exam > resit:
        return exam
    return resit


def total_for(entry, exam, bonus) -> Decimal:
    """Giriş + imtahan + bonus → 0..100 tam ədəd yekun (U15 clamp) — ``compute_final_result``-un TƏK düsturu.

    ``exam=None`` = imtahan balı yoxdur (0 sayılır). Bal vərəqinin «Yekun bal» (25 %-dən ƏVVƏL) sütunu da bunu
    işlədir (``main_total``)."""
    total = Decimal(entry or 0) + Decimal(exam or 0) + Decimal(bonus or 0)
    return gradebook.round_score(max(Decimal("0"), min(Decimal("100"), total)))


def legacy_attendance_fail(enrollment, *, frozen, effective_exam) -> bool:
    """Köhnə sistemin q/b qərarı (``Enrollment.legacy_qb_fail``, SYS-1) — TƏK tərif (analitika güzgüləri də çağırır).

    Yalnız donmuş (köçürülmüş) semestrdə və imtahan balı YOXDURSA: tarixi semestrdə buraxılış yenidən hesablanmır,
    köhnə rəsmi vərəqin «Davamiyyət … (Kəsr)» qərarı göstərilir — «Q/b-dan kəsilib», «nəticə yoxdur» deyil.
    """
    return bool(frozen) and effective_exam is None and bool(getattr(enrollment, "legacy_qb_fail", False))


#: Köçürülmüş imtahansız səviyyə kursunun «yekun = giriş» nəticəsi ÜOMG-yə daxil edilsinmi (sahib qərarı 2026-11-09).
LEGACY_LEVEL_ENTRY_IN_UOMG = False


def legacy_level_entry_only(enrollment, *, frozen, graded, barred) -> bool:
    """Köçürülmüş (donmuş) səviyyə adlı kurs, imtahan/25 % yoxdur, q/b qadağası yoxdur → yekun = giriş (sahib 2026-11-09).

    Köhnə sistem 2024/2025–2025/2026 səviyyə kurslarını imtahansız aparıb (bal vərəqində yalnız giriş); tələbə
    «nəticə yoxdur» əvəzinə giriş balını yekun kimi görür, fənn keçilmiş sayılır, ÜOMG-yə daxil edilmir.
    """
    if not frozen or graded or barred:
        return False
    subject = getattr(getattr(enrollment, "offering", None), "subject", None)
    return bool(subject is not None and language_level_grading.is_level_name(getattr(subject, "name", "")))


def _status(eligibility, *, graded, entry_only):
    if entry_only:
        return legacy_entry_only.STATUS_LEGACY_ENTRY_ONLY
    return eligibility_status(eligibility, graded=graded)


def compute_final_result(*, enrollment, scheme=None, organization=None, exempt=None, hours_map=None, batch=None):
    """Full result for one enrollment: entry + exam → total → letter → pass/fail.

    A completed resit supersedes the original exam score and lifts the absence
    bar. Until an exam (or resit) score exists the result is "not graded yet".
    ``organization`` feeds the tenant letter-band scale (U17); when omitted it
    is resolved from the scheme (FK-cached per instance).

    ``total`` TAM ƏDƏDDİR (sahibin qaydası, 2026-08-30): clamp-dan SONRA
    yarım-yuxarı yuvarlaqlaşdırılır (``gradebook.round_score``; 72.5 → 73,
    72.4 → 72) və hərf/keçid qərarı MƏHZ yuvarlaqlaşdırılmış dəyər üzərindən
    verilir (50.5 → 51 keçir).

    ``batch`` — :class:`apps.registrar.finals_batch.FinalsBatch`: roster
    səthləri (jurnalın «Yekun» tab-ı, transkript, «Nəticələrim») bu funksiyanı
    DÖNGÜDƏ çağırır, ona görə komponent/bal/sərbəst-iş/``FinalGrade``/
    ``ResitRecord``/donma/hədd/istisna oxumaları BİR dəfə toplu edilib buraya
    ötürülür.  Verilməsə davranış əvvəlki kimidir (sətir-sətir sorğu) — yazı
    yolları (``evaluate_resit``) məhz o yolla getməlidir ki, eyni tranzaksiyada
    təzəcə yazılmış bal görünsün."""
    scheme = scheme or getattr(enrollment.offering, "assessment_scheme", None)
    if scheme is None:
        scheme = gradebook.ensure_assessment_scheme(offering=enrollment.offering)
    scheme = language_level_grading.normalized_scheme(scheme, offering=enrollment.offering)
    if organization is None:
        organization = scheme.organization

    limit_percent = None
    if batch is None:
        # Midterm rejimi (2026/2027-dən): giriş balının davamiyyəti buraxılış qərarının EYNİ
        # girişlərindən — onlar burada BİR dəfə oxunur və aşağıda resolver-ə də ötürülür.
        entry_kwargs = {"rule": entry_standard.rule_for(enrollment, organization=organization)}
        if entry_kwargs["rule"].midterm or language_level_grading.is_level(enrollment.offering):
            limit_percent = absence_limit.limit_percent_for_enrollment(enrollment)
            exempt = athlete_exemption(enrollment) if exempt is None else bool(exempt)
            if hours_map is None and not (enrollment.offering.lesson_hours or 0) > 0:
                hours_map = exam_eligibility.lesson_hours_map([enrollment.offering_id])
            entry_kwargs["rule"] = entry_standard.EntryRule(
                midterm=True,
                lesson_hours=exam_eligibility.lesson_hours_for(enrollment.offering, hours_map=hours_map),
                limit_percent=limit_percent,
                exempt=exempt,
            )
    else:
        entry_kwargs = batch.entry_kwargs(enrollment)
        rule = entry_kwargs["rule"]
        if rule.midterm and exempt is not None and bool(exempt) != rule.exempt:
            # Çağıranın ötürdüyü istisna buraxılış qərarına da gedir — davamiyyət hissəsi onunla eyni.
            entry_kwargs["rule"] = dataclasses.replace(rule, exempt=bool(exempt))
    # Midterm rejimində dörd hissə (UI bölgüsü), keçmiş dövrdə ``None`` — cəm HƏR İKİ halda kanonikdir.
    entry_parts = gradebook_components.entry_parts_for(enrollment, scheme.entry_score_max, **entry_kwargs)
    if entry_parts is not None:
        entry_score = entry_parts.total
    else:
        entry_score = gradebook.entry_score_for(enrollment, scheme.entry_score_max, **entry_kwargs)
    frozen = None
    if batch is None:
        # Query fresh (avoid a stale cached reverse-O2O after an update in the same request).
        final_grade = FinalGrade.objects.filter(enrollment=enrollment).first()
        resit = ResitRecord.objects.filter(enrollment=enrollment).first()
        # F-06 (2026-09-14): hədd TƏLƏBƏNİN ÖZ proqramından — kabinet/imtahan qapısı ilə eyni mənbə.
        if limit_percent is None:
            limit_percent = absence_limit.limit_percent_for_enrollment(enrollment)
    else:
        final_grade = batch.final_grade_for(enrollment)
        resit = batch.resit_for(enrollment)
        limit_percent = batch.limit_percent_for_enrollment(enrollment)
        frozen = batch.frozen_for(enrollment.offering)
        if exempt is None:
            exempt = batch.exempt_for(enrollment)
        if hours_map is None:
            hours_map = batch.hours_map
    exam_score = final_grade.exam_score if (final_grade and final_grade.exam_score is not None) else None
    resit_done = bool(resit and resit.status == ResitStatus.COMPLETED and resit.resit_score is not None)
    legacy = False
    if resit_done and exam_score is not None and exam_score > resit.resit_score:
        # Donma yalnız lazım olanda soruşulur (toplu dəstdə onsuz da var, tək sətirdə memolu sorğu).
        legacy = frozen if frozen is not None else exam_eligibility.is_frozen(enrollment.offering)
    effective_exam = effective_exam_score(exam_score, resit.resit_score if resit_done else None, legacy=bool(legacy))
    main_exam = exam_score  # 25 %-dən əvvəlki (əsas) imtahan balı; varsa ``effective_exam`` də var
    if effective_exam is not None and language_level_grading.is_level(enrollment.offering):
        level_max = Decimal(language_level_grading.EXAM_MAX)
        effective_exam = min(level_max, max(Decimal(0), effective_exam))
        if main_exam is not None:
            main_exam = min(level_max, max(Decimal(0), main_exam))

    # TƏK MƏNBƏ: «tamamlanmış təkrar imtahan qadağanı qaldırır» qaydası da artıq
    # resolver-in içindədir (``resit_done=``), burada TƏKRARLANMIR.  Tarixi/
    # köçürülmüş semestrdə ``barred`` heç vaxt qalxmır — aşağıdakı ``passed``/
    # ``failed`` köhnə sistemin faktiki imtahan balından çıxır.
    # İdmançı-tələbə istisnası da resolver-dən keçir (2026-08-31, 3-cü bloker):
    # əvvəl yalnız kabinet onu ötürürdü, yəni eyni tələbə kabinetdə «buraxılır»,
    # yekun/analitika yolunda «buraxılmır» görünürdü.  ``exempt=None`` = özün tap.
    eligibility = services.get_exam_eligibility(
        enrollment=enrollment,
        limit_percent=limit_percent,
        exempt=athlete_exemption(enrollment) if exempt is None else bool(exempt),
        resit_done=resit_done,
        # Məxrəc fallback-ı: döngüdə çağıran (transkript) map-i əvvəlcədən qurur.
        hours_map=hours_map,
        # Donma dəsti də toplu gəlir — ``None`` olduqda açılış başına sorğu olur.
        frozen=frozen,
        absence_count=batch.level_absence_counts.get(enrollment.pk) if batch is not None else None,
        absence_hours=batch.level_absence_hours.get(enrollment.pk) if batch is not None else None,
    )
    barred = eligibility["barred"]
    legacy_qb = legacy_attendance_fail(enrollment, frozen=eligibility.get("frozen"), effective_exam=effective_exam)
    if legacy_qb:
        barred = True

    bonus = final_grade.bonus if final_grade is not None else Decimal("0")
    graded = effective_exam is not None
    total = total_for(entry_score, effective_exam, bonus)  # tam ədəd — hərf və keçid bundan hesablanır
    exam_ok = graded and effective_exam >= scheme.min_final_exam_score
    passed = graded and not barred and total >= scheme.pass_threshold and exam_ok
    # Failed once we can judge it: barred (no exam needed) or graded-but-not-passed.
    failed = barred or (graded and not passed)
    # Sahib 2026-12-09: kəsilmiş nəticə (imtahan < minimum da) yekundan asılı olmayaraq F — TƏK qayda.
    letter, gpa = grading_scale.result_letter(total, failed=failed, organization=organization)
    main_total = total_for(entry_score, main_exam, bonus) if main_exam is not None else None
    main_letter = grading_scale.main_letter(
        main_total, main_exam, barred=barred, scheme=scheme, organization=organization
    )
    entry_only = legacy_level_entry_only(enrollment, frozen=eligibility.get("frozen"), graded=graded, barred=barred)
    if entry_only:
        # Sahib 2026-11-09: köçürülmüş səviyyə kursu imtahansızdır — yekun = giriş balı, keçilmiş sayılır.
        passed, failed = True, False
        if not LEGACY_LEVEL_ENTRY_IN_UOMG:
            letter, gpa = "", None

    return {
        "entry_score": entry_score,
        # Midterm rejimi (2026/2027-dən): davamiyyət/aktivlik/midterm/sərbəst iş; keçmiş dövrdə None.
        "entry_parts": entry_parts,
        "exam_score": exam_score,
        "effective_exam": effective_exam,
        "total": total,
        # 2026-12-08: 25 %-dən ƏVVƏLKİ yekun — əsas imtahan balı ilə (təkrar imtahan yoxdursa ``total``-a bərabər);
        # əsas imtahan balı yoxdursa ``None``. Bal vərəqinin «Yekun bal» sütunu.
        "main_total": main_total,
        "main_letter": letter if entry_only else main_letter,
        "letter": letter,
        "gpa": gpa,
        "barred": barred,
        "graded": graded,
        "exam_ok": exam_ok,
        "passed": passed,
        "failed": failed,
        "resit": resit,
        "resit_done": resit_done,
        "pass_threshold": scheme.pass_threshold,
        "min_final_exam_score": scheme.min_final_exam_score,
        "exam_score_max": exam_score_max(scheme),
        "is_published": scheme.is_published,
        "eligibility": eligibility,
        # Şəffaflıq: status canlı qaydadan, köhnə sistemdən, yoxsa köhnə
        # sistemin BOŞLUĞUNDAN gəlir (bax exam_eligibility.status_code).
        # Köhnə q/b qərarı nəticədir (``legacy``) — «köhnə sistemdə nəticə yoxdur» DEYİL.
        "status_code": _status(eligibility, graded=graded or legacy_qb, entry_only=entry_only),
        "status_label": (
            legacy_entry_only.LABEL
            if entry_only
            else eligibility_label(eligibility_status(eligibility, graded=graded or legacy_qb))
        ),
        "status_notice": (
            legacy_entry_only.NOTICE
            if entry_only
            else eligibility_notice(eligibility_status(eligibility, graded=graded or legacy_qb))
        ),
        "legacy_entry_only": entry_only,
        "uomg_excluded": entry_only and not LEGACY_LEVEL_ENTRY_IN_UOMG,
        # Görünən sahələr də resolver-dən gəlir — çağıran yenidən hesablamır.
        "attendance_score": eligibility["attendance_score"],
        "exempt": eligibility["exempt"],
        "fail_reason": (eligibility_reason({"barred": barred, "graded": graded, "passed": passed}) if failed else ""),
        "bonus": bonus,
        "comment": final_grade.comment if final_grade is not None else "",
    }


def _resit_reason(result) -> str:
    if result["barred"]:
        return ResitReason.ABSENCE
    if result["graded"] and not result["exam_ok"]:
        return ResitReason.EXAM
    return ResitReason.TOTAL


@transaction.atomic
def evaluate_resit(*, enrollment, by_user=None):
    """Sync the enrollment's ResitRecord with the current result.

    Creates/keeps an ``eligible`` resit when the student is failing; removes a
    still-unused eligible resit once they pass."""
    if not _is_current_enrollment(enrollment):
        return enrollment.resit_records.first()
    result = compute_final_result(enrollment=enrollment)
    existing = enrollment.resit_records.first()
    action, reason = resit_action(result, existing)
    if action == RESIT_CREATE:
        return ResitRecord.objects.create(
            organization=enrollment.organization,
            enrollment=enrollment,
            reason=reason,
            status=ResitStatus.ELIGIBLE,
            decided_by=by_user,
        )
    if action == RESIT_UPDATE_REASON:
        existing.reason = reason
        existing.save(update_fields=["reason"])
        return existing
    if action == RESIT_DELETE:
        existing.delete()
        return None
    return existing


#: :func:`resit_action` nəticələri — ``evaluate_resit`` və toplu yazı (``exam_score_bulk``) EYNİ qərarı tətbiq edir.
RESIT_CREATE = "create"
RESIT_UPDATE_REASON = "update_reason"
RESIT_DELETE = "delete"


def resit_action(result, existing) -> tuple:
    """``evaluate_resit``-in QƏRARI (yazısız): ``(əməl, səbəb)``; dəyişiklik yoxdursa ``(None, None)``.

    Kəsilən tələbə: qeyd yoxdursa yarat, ``eligible`` qeydin səbəbi fərqlidirsə yenilə;
    keçən tələbə: istifadə olunmamış ``eligible`` qeyd silinir."""
    if result["failed"]:
        reason = _resit_reason(result)
        if existing is None:
            return RESIT_CREATE, reason
        if existing.status == ResitStatus.ELIGIBLE and existing.reason != reason:
            return RESIT_UPDATE_REASON, reason
        return None, None
    # Passed → an untouched eligibility is no longer needed.
    if existing and existing.status == ResitStatus.ELIGIBLE and existing.resit_score is None:
        return RESIT_DELETE, None
    return None, None


def _lock_enrollment(enrollment):
    """Qeydiyyat sətrini `FOR UPDATE` ilə kilidlə (Codex audit §14, 2026-09-13).

    `set_exam_score` / `set_resit_score` / `set_final_extras` «oxu → yaz»
    naxışlıdır və sonda `evaluate_resit` `ResitRecord`-u `first()` ilə yoxlayıb
    yaradır. İki paralel çağırış eyni qeydiyyat üçün `uniq_resit_per_enrollment`
    IntegrityError-u və ya itmiş yeniləmə verirdi. `exam_score_entry` ilə eyni
    kilid obyekti (qeydiyyat sətri) — iki yol bir-birinə qarşı da ardıcıllaşır.
    Kilid sırası layihə boyu eynidir: açılış → qeydiyyat → xana/bal sətri.
    """
    Enrollment.objects.select_for_update().filter(pk=enrollment.pk).exists()


@transaction.atomic
def set_exam_score(*, enrollment, score, by_user=None, source_note=""):
    """Record the final-exam score (teacher/exam centre), then re-evaluate resit.

    ⚠️ JURNAL KİLİDİ BURADA TƏTBİQ OLUNMUR (sahibin qərarı, 2026-08).

    Jurnal semestr SONUNDA bağlanır, imtahan isə ondan SONRA keçir — yəni yekun
    imtahan balı demək olar həmişə KİLİDLİ jurnala düşür. Əvvəllər bu yol kilidli
    jurnalda sükutla ``None`` qaytarırdı və nəticə İTİRDİ (körpü tərəfdə yalnız
    WARNING kimi loglanırdı). İndi bölgü belədir:

    * GİRİŞ balı (jurnal xanaları: davamiyyət, dərs balı, kollokvium, sərbəst iş)
      — kilidlidir; dəyişiklik yalnız sənədli düzəlişlə (``corrections``) olur;
    * ÇIXIŞ balı (yekun imtahan) — kilidə TABE DEYİL, çünki imtahan jurnal
      bağlandıqdan sonra keçir.

    ``set_resit_score`` və ``set_final_extras`` kilid yoxlamasını SAXLAYIR —
    onlar jurnal-daxili redaktədir.

    ``source_note`` — audit izində bal sətrinin yanına yazılan MƏNBƏ qeydi
    (məsələn "imtahan mərkəzi · avtomatik"): aktoru olmayan sistem yazılarının
    tarixçədə boş "kim?" xanası ilə qalmaması üçün (2026-08 auditi, G7).
    İDEMPOTENT: ``get_or_create`` + yalnız real dəyişiklikdə audit.

    AUDIT FAIL-CLOSED (rəy 2026-10-21, R08): bal, təkrar balı və bonus audit sətri yazılmasa
    ``audit_write.AuditWriteFailed`` atılır və bu funksiyanın tranzaksiyası (savepoint) geri qayıdır —
    rəsmi bal izsiz qalmır. İstifadəçi yolları xətanı göstərir, fon körpüləri loglayıb sayır."""
    _lock_enrollment(enrollment)
    if not _is_current_enrollment(enrollment):
        return None
    scheme = gradebook.ensure_assessment_scheme(offering=enrollment.offering)
    final_grade, _created = FinalGrade.objects.get_or_create(
        organization=enrollment.organization, enrollment=enrollment
    )
    old_score = final_grade.exam_score
    new_score = _clamp(score, exam_score_max(scheme)) if score not in (None, "") else None
    final_grade.exam_score = new_score
    final_grade.entered_by = by_user
    final_grade.save()
    if old_score != new_score:
        grade_audit.log_grade_changes(
            offering=enrollment.offering,
            by_user=by_user,
            kind="final",
            changes=[exam_score_change(enrollment, old_score, new_score, source_note=source_note)],
            fail_closed=True,  # R08 (2026-10-21): rəsmi bal audit sətri olmadan commit olunmur
        )
    evaluate_resit(enrollment=enrollment, by_user=by_user)
    return final_grade


def exam_score_change(enrollment, old_score, new_score, *, source_note="") -> dict:
    """``set_exam_score``-un qiymət audit izinə yazdığı bir dəyişiklik sətri (toplu yolla ortaq)."""
    return {
        "student": grade_audit.student_label(enrollment),
        "item": f"Yekun imtahan ({source_note})" if source_note else "Yekun imtahan",
        "old": grade_audit.score_repr(old_score),
        "new": grade_audit.score_repr(new_score),
    }


@transaction.atomic
def set_resit_score(*, enrollment, score, by_user=None):
    """Record a resit exam score → mark the resit completed + recompute."""
    _lock_enrollment(enrollment)
    if not _is_current_enrollment(enrollment):
        return None
    scheme = gradebook.ensure_assessment_scheme(offering=enrollment.offering)
    if gradebook.journal_is_locked(enrollment.offering):
        return None
    resit = enrollment.resit_records.first()
    if resit is None:
        return None  # not eligible for a resit
    old_score = resit.resit_score
    resit.resit_score = _clamp(score, exam_score_max(scheme)) if score not in (None, "") else None
    resit.status = ResitStatus.COMPLETED if resit.resit_score is not None else ResitStatus.ELIGIBLE
    resit.decided_by = by_user
    resit.save()
    if old_score != resit.resit_score:
        grade_audit.log_grade_changes(
            offering=enrollment.offering,
            by_user=by_user,
            kind="resit",
            changes=[
                {
                    "student": grade_audit.student_label(enrollment),
                    "item": "Təkrar imtahan",
                    "old": grade_audit.score_repr(old_score),
                    "new": grade_audit.score_repr(resit.resit_score),
                }
            ],
            fail_closed=True,
        )
    return resit


_BONUS_LIMIT = Decimal("20")


@transaction.atomic
def set_final_extras(*, enrollment, bonus=None, comment=None, by_user=None):
    """Bonus/cərimə (±%(limit)s) və yekun rəyi yaz (U15).

    Bonus bal düzəlişidir → dəyişikliyi qiymət audit izinə yazılır; rəy bal
    deyil, audit olunmur. Jurnal kilidlidirsə heç nə yazılmır.""" % {"limit": _BONUS_LIMIT}
    _lock_enrollment(enrollment)
    if not _is_current_enrollment(enrollment) or gradebook.journal_is_locked(enrollment.offering):
        return None
    final_grade, _created = FinalGrade.objects.get_or_create(
        organization=enrollment.organization, enrollment=enrollment
    )
    changed_fields = []
    if bonus is not None:
        value = _to_decimal(bonus)
        value = max(-_BONUS_LIMIT, min(_BONUS_LIMIT, value))
        if value != final_grade.bonus:
            grade_audit.log_grade_changes(
                offering=enrollment.offering,
                by_user=by_user,
                kind="final",
                changes=[
                    {
                        "student": grade_audit.student_label(enrollment),
                        "item": "Bonus/cərimə",
                        "old": grade_audit.score_repr(final_grade.bonus),
                        "new": grade_audit.score_repr(value),
                    }
                ],
                fail_closed=True,
            )
            final_grade.bonus = value
            changed_fields.append("bonus")
    if comment is not None:
        cleaned = comment.strip()[:500]
        if cleaned != final_grade.comment:
            final_grade.comment = cleaned
            changed_fields.append("comment")
    if changed_fields:
        final_grade.entered_by = by_user
        final_grade.save(update_fields=changed_fields + ["entered_by", "updated_at"])
        evaluate_resit(enrollment=enrollment, by_user=by_user)
    return final_grade


@transaction.atomic
def publish_offering(*, offering, by_user=None):
    """Compatibility guard: only the full approval chain may publish."""
    scheme = gradebook.ensure_assessment_scheme(offering=offering)
    if scheme.approval_status != ApprovalStatus.APPROVED or not scheme.is_published:
        raise PermissionDenied("Jurnal yalnız tam təsdiq zənciri ilə rəsmiləşdirilə bilər.")
    return scheme


def get_offering_results(*, offering, batch=None):
    """Per-student final result rows for the teacher's "Yekun/Nəticə" grid.

    ⚠️ TOPLU SƏTHDİR: sətir başına ~18 sorğu (555 tələbəlik açılışda 10 000)
    əvəzinə ``finals_batch`` ilə sabit ~11 sorğu edilir.  ``batch`` xaricdən
    verilə bilər — jurnal səhifəsi eyni dəsti qrid və «Yekun» tab-ı ilə bölüşür.
    """
    from apps.registrar import finals_batch

    scheme = gradebook.ensure_assessment_scheme(offering=offering)
    enrollments = read_memo.enrolled_roster(offering)  # jurnal GET-də tablar arasında bir sorğu (PERF-1 F-06)
    if batch is None:
        batch = finals_batch.build(enrollments)
    rows = [
        {
            "enrollment": e,
            "student": e.student,
            "result": compute_final_result(enrollment=e, scheme=scheme, batch=batch),
        }
        for e in enrollments
    ]
    return {"offering": offering, "scheme": scheme, "rows": rows}
