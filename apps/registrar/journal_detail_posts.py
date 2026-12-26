"""Jurnal səhifəsinin (``views.journal_detail``) POST işləyiciləri — «Yeni dərs» və davamiyyət/bal yazısı.

``views.py`` modul-ölçü büdcəsinə görə bölünüb (2026-10-27): məntiq dəyişmədən buraya köçürülüb, üstəgəl
«Data bərpası» rejimi (``journal.teacher_full_edit``, :mod:`apps.registrar.journal_full_edit`) — rejim açıq və
aktor bu jurnalın birbaşa redaktorudursa bağlı jurnala / yazma pəncərəsindən kənar tarixə dərs açmaq, kilidli
xananı dəyişmək və təmizləmək YALNIZ səbəb ilə (``full_edit_reason``) mümkündür; söndürülüdə davranış eynidir.
Hüquq (birbaşa redaktor) və bölünmüş jurnalın əhatəsi ``journal_detail``-də bu işləyicilərdən ƏVVƏL yoxlanır.
"""

from __future__ import annotations

from django.contrib import messages
from django.core.exceptions import ValidationError
from django.db import InternalError, transaction
from django.http import Http404, HttpResponseForbidden
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.translation import gettext as _
from django.utils.translation import pgettext

from core import form_drafts

from . import grade_audit, gradebook
from . import journal_mark_version as mark_version
from . import lesson_hours_cap, schedule
from .audit_write import AuditWriteFailed, audit_failure_message
from .journal_shares import journal_scope
from .journal_teaching_heading import self_teacher
from .models import AttendanceStatus, LessonKind, LessonMark


def handle_add_lesson(request, offering):
    """Create a new lesson column (date + type + topic + standart dərs saatı)."""
    # README §8/2 — siyasət açıqdırsa təsdiqlənmiş sillabussuz dərs açılmır:
    # 403 + SƏBƏB KODU (mesaj/redirect deyil, çünki qayda acceptance şərtidir).
    from apps.registrar import journal_activation, journal_full_edit, journal_lesson_prefill, journal_policy

    gate = journal_policy.syllabus_gate(offering)
    if gate["locked"]:
        return HttpResponseForbidden(gate["reason_code"], content_type="text/plain; charset=utf-8")
    # «Data bərpası» (sahib 2026-10-27): rejim açıqdırsa bağlı jurnala və keçmiş tarixə də — yalnız səbəb ilə.
    full_edit = journal_full_edit.active_for(request.user, offering)
    if not full_edit and getattr(offering, "assessment_scheme", None) and offering.assessment_scheme.is_published:
        messages.warning(request, _("Jurnal yekunlaşdırılıb — dərs əlavə etmək olmaz."))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))

    date = request.POST.get("lesson_date") or None
    # Dərs tipi (sahib 2026-11-15): kilid YOXDUR — müəllim mühazirə / seminar / laboratoriya seçir; cədvəlin tək
    # növü yalnız modalın defoltudur. Bölünmüş jurnalda növ pay əhatəsi ilə ``journal_share_guard``-da yoxlanıb.
    from apps.registrar import journal_extras as _je

    kind = request.POST.get("lesson_kind")
    if kind not in dict(LessonKind.choices):
        # QA 2026-09-05 (P3-9): naməlum dərs tipi səssizcə «mühazirə»yə çevrilmir.
        messages.error(request, _("Dərs tipi düzgün seçilməyib."))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    # Sahib 2026-12-24: müəllim yalnız fənnin öz növlərini yazır (RİM / «Data bərpası» — hamısını).
    from apps.registrar import corrections, lesson_kind_options

    corrector = full_edit or corrections.can_correct_journal(request)
    kind_error = lesson_kind_options.post_error(offering, kind, corrector=corrector)
    if kind_error:
        messages.error(request, kind_error)
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    if not date:
        messages.error(request, _("Dərs tarixi tələb olunur."))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))

    # QA 2026-09-05 (P3-9): «-5» / «abc» səssizcə standart saata çevrilirdi.
    # Boş dəyər normaldır (standart saat), amma YAZILMIŞ yanlış dəyər rədd olunur. «p2» = passiv dərs (sahib 2026-11-14).
    from apps.registrar.passive_lessons import parse_hours_choice

    hours, passive, hours_ok = parse_hours_choice(request.POST.get("lesson_hours"))
    if not hours_ok:
        messages.error(request, _("Dərs saatı müsbət tam ədəd olmalıdır."))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    # Sahib 2026-11-15: yeni dərsin saatı yalnız 1 və ya 2 (passiv də) — 3/4 seçimi yığışdırıldı.
    if hours is not None and hours > journal_activation.MAX_LESSON_HOURS:
        messages.error(request, journal_lesson_prefill.hours_range_message())
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    # Sahib 2026-12-19 (QA D/B5): modaldan mövzusuz dərs açılmır (müəllim, RİM, «Data bərpası»). 2026-12-20: passiv dərs
    # istisnadır («passiv mövzu məcburi olmasın»). Sistem yolları (aktivləşdirmə, passiv avtomatik doldurma, köçürmə)
    # toxunulmur; köhnə mövzusuz dərsin redaktəsi də.
    topic = (_je.posted_topic(request.POST) or "").strip()  # plan seçimi və ya sərbəst mətn
    if not topic and not passive:
        from .lesson_day_rules import topic_required_message

        messages.error(request, topic_required_message())
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    start_time, end_time = schedule.parse_time_slot(request.POST.get("lesson_time"))
    # Modal bu günün cədvəl slotundan doldurulubsa (gizli slot_id, sahib 2026-10-10) saat slotdandır — təşkilatın
    # öz zəng saatı da keçir, səbəb tələb olunmur; yad / başqa günün slotu rədd olunur (journal_lesson_prefill).
    try:
        slot = journal_lesson_prefill.posted_slot(offering, request.POST, date=date, kind=kind)
    except gradebook.LessonRuleError as exc:
        messages.error(request, str(exc))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    if slot is not None:
        start_time, end_time = slot.start_time, slot.end_time
    # Dərs saatı MƏCBURİDİR — standart saat seçilmədən dərs açılmasın.
    if not start_time or not end_time:
        messages.error(request, _("Dərs saatı seçilməlidir — standart dərs saatlarından birini seçin."))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))

    # Laboratoriya qrupu (sahib 2026-11-06): jurnal Lab-1 / Lab-2-yə bölünübsə lab dərsinin qrupu məcburidir.
    from apps.registrar import lab_groups

    try:
        lab_group = lab_groups.parse(request.POST.get("lesson_lab_group"))
        lab_groups.require_for_new(offering, kind=kind, lab_group=lab_group)
    except lab_groups.LabGroupError as exc:
        messages.error(request, str(exc))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    # Seminar alt qrupu (sahib 2026-11-07): istəyə bağlı — boş = bütün qrup.
    from apps.registrar import seminar_groups

    try:
        seminar_group = seminar_groups.parse(request.POST.get("lesson_seminar_group"))
        seminar_groups.validate(offering, kind=kind, seminar_group=seminar_group)
    except seminar_groups.SeminarGroupError as exc:
        messages.error(request, str(exc))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))

    # #9 — bu dərsin müəllimi (fənn 2 müəllim arasında bölünübsə); boşdursa açılışınkı.
    instructor = None
    _inst_id = (request.POST.get("lesson_instructor") or "").strip()
    if _inst_id:
        # Yeniləmə yolu ilə EYNİ həlledici: tip + təşkilat/rol yoxlaması (etibarsız
        # id və ya tələbə id-si əvvəl 500 ValueError/IntegrityError verirdi —
        # QA 2026-09-05 JOURNAL-TEACHER-02). Call-time import: journal_actions
        # views-dən idxal edir.
        from .journal_actions import _resolve_instructor

        try:
            instructor = _resolve_instructor(offering, _inst_id)
        except Http404:
            messages.error(request, _("Seçilmiş müəllim bu təşkilatın tədris heyətində deyil."))
            return redirect(reverse("registrar:journal_detail", args=[offering.pk]))

    # İKT/RİM Rəhbəri / superuser keçmiş tarixə də dərs aça bilər (tam override).
    allow_past = bool(getattr(request.user, "is_superuser", False) or getattr(request.user, "is_ikt_rehber", False))
    # #6 saat həddi + cədvəldən kənar dərsin SƏBƏBİ (UNEC P1-1) — «Aktivləşdir» yolu ilə ORTAQ qayda.
    # Data bərpasında cədvəldən kənar keçmiş dərsin səbəbi ayrıca yazılmayıbsa bərpa səbəbi götürülür.
    teacher = None if allow_past else self_teacher(instructor or offering.instructor, request.user)
    raw_off_reason = request.POST.get("off_schedule_reason") or (
        journal_full_edit.posted_reason(request) if full_edit else ""
    )
    off_reason, rule_error = journal_activation.check_manual_lesson(
        offering,
        date=date,
        start_time=start_time,
        hours=hours,
        raw_reason=raw_off_reason,
        lab_group=lab_group,
        seminar_group=seminar_group,
        passive=passive,
        # MR-000981: müəllim dərsi ÖZ adına açırsa (dərsin müəllimi = aktor; boş sahə — jurnal sahibi) həmkarlı
        # jurnalda hədd onun öz payıdır; RİM / İKT (keçmiş tarix override-ı) — jurnalın ümumi həddi.
        teacher=teacher,
    )
    if rule_error:
        # Sahib 2026-12-11: ümumi hədd də keçilirsə növ üzrə izahlı mesaj üstündür (yalnız növ həddi keçilirsə onu
        # ``create_lesson`` verir — «bu saatda dərs artıq var» yönləndirməsindən SONRA).
        kind_error = "" if passive else lesson_hours_cap.cap_error(
            offering, kind, hours or gradebook.DEFAULT_LESSON_HOURS, lab_group=lab_group, seminar_group=seminar_group,
            teacher=instructor or offering.instructor,
        )  # fmt: skip
        messages.error(request, kind_error or rule_error)
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))

    # Dərsin otağı (opsional; korpus yalnız UI süzgəcidir) — təşkilat daxilində həll olunur, boşdursa
    # həmin tarix/saatın cədvəl slotunun otağı (sahib 2026-10-17, journal_lesson_prefill.posted_room).
    room = journal_lesson_prefill.posted_room(
        offering, request.POST, date=date, start_time=start_time, kind=kind, slot=slot
    )

    bypass = full_edit and journal_full_edit.lesson_needs_bypass(offering, date, allow_past=allow_past)
    full_reason = journal_full_edit.posted_reason(request) if bypass else ""
    if bypass and not full_reason:
        messages.error(request, journal_full_edit.reason_required_message())
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    try:
        with transaction.atomic():  # dərs + data bərpası audit sətri birlikdə (audit yazılmasa dərs də yoxdur)
            lesson = _create(
                request,
                offering,
                bypass,
                full_reason,
                allow_past=allow_past,
                date=date,
                kind=kind,
                topic=topic,
                syllabus_week=_je.posted_topic_week(request.POST),  # təkrar başlığın seçilmiş sətri (MR-000377)
                hours=hours,
                start_time=start_time,
                end_time=end_time,
                instructor=instructor,
                room=room,
                slot=slot,
                off_schedule_reason=off_reason,
                lab_group=lab_group,
                seminar_group=seminar_group,
                passive=passive,
            )
        messages.success(request, _("Dərs əlavə edildi."))
        form_drafts.mark_saved(request)
    except gradebook.SlotTakenError as exc:
        messages.error(request, str(exc))
        return redirect(journal_lesson_prefill.lesson_url(offering, exc.lesson, journal_scope(request.user, offering)))
    except gradebook.LessonRuleError as exc:
        messages.error(request, str(exc))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    except AuditWriteFailed:
        messages.error(request, audit_failure_message())
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    # Keçmiş tarixli sütun jurnalın görünən «son 20 dərs» pəncərəsindən kənarda qala bilər (sahib 2026-11-15:
    # «əlavə etdim, görünmür») — jurnal yeni dərsin pəncərəsində və sütununda açılır.
    return redirect(journal_lesson_prefill.lesson_url(offering, lesson, journal_scope(request.user, offering)))


def _create(request, offering, bypass, full_reason, *, allow_past, **fields):
    from apps.registrar import journal_full_edit

    # Sahib 2026-12-19: bazar / bayram günü dərs yoxdur — müəllim, RİM, «Data bərpası» (``lesson_day_rules``).
    lesson = gradebook.create_lesson(
        offering=offering, created_by=request.user, allow_past=allow_past, full_edit=bypass, day_rule=True, **fields
    )
    if bypass:
        journal_full_edit.log_lesson_added(
            offering=offering, lesson=lesson, by_user=request.user, reason=full_reason, request=request
        )
    elif allow_past:  # geriyə-dönük sütun audit izinə düşür (2026-08 auditi)
        grade_audit.log_backdated_lesson(offering=offering, lesson=lesson, by_user=request.user, request=request)
    return lesson


def _frozen_message() -> str:
    return _("Xana kilidlənib — dəyişiklik yazılmadı. Düzəliş üçün RİM-ə müraciət edin.")


def _cleared_cell(lesson_id, enrollment_id, expected) -> dict:
    """Dolu xanaya «—» gəlib (köhnə vərəq / qaralama) — server silmir; klient xananı əvvəlki dəyərə qaytarır."""
    message = _(
        "Yazılmış qeydi «—» ilə silmək olmaz — xananı q/b, i/e və ya bala dəyişin. Düzəliş üçün RİM-ə müraciət edin."
    )
    return {
        "key": f"{lesson_id}__{enrollment_id}",
        "code": "clear",
        "value": expected,
        "written_at": "",
        "lock_at": "",
        "message": message,
    }


def _own_lost_write(request, offering, lesson_id, enrollment_id) -> str:
    """Cavabı itmiş ÖZ yazımız bazadadırsa onun dəyəri: vərəq xananı boş sanır, müəllim «—» seçib (2026-12-23)."""
    from apps.registrar.journal_cell_locks import mark_value

    if not request.POST.get(f"origsent__{lesson_id}__{enrollment_id}"):
        return ""
    try:
        mark = LessonMark.objects.filter(
            lesson_id=lesson_id, enrollment_id=enrollment_id, lesson__offering=offering
        ).first()
    except (ValueError, ValidationError):
        return ""
    return mark_value(mark) if mark is not None else ""


def handle_save_marks(request, offering):
    """Parse editable grid cells → save_marks.

    Yeni format (üç-vəziyyətli çip): ``att__L__E`` = '' | present | absent —
    boş dəyər GÖNDƏRİLMİR/yazılmır (müəllim toxunmadığı xana işarə almır).
    Köhnə format (cell__/absent__) geriyə-uyğunluq üçün saxlanır.
    «Data bərpası» rejimində (sahib 2026-10-27) ``att__L__E=clear`` xananı silir və qapını keçən hər yazı
    ``full_edit_reason`` tələb edir (yoxdursa avtomatik yadda saxlama 409 ``reason_required`` alır)."""
    from apps.registrar import journal_full_edit

    full_edit = journal_full_edit.active_for(request.user, offering)
    entries = []
    cleared = []  # «—» dolu xanaya — yazılmır, klientə bildirilir (sahib 2026-12-07: «səssiz itməsin»)
    tri_state = any(key.startswith("att__") for key in request.POST)
    if tri_state:
        for key, raw in request.POST.items():
            if not key.startswith("att__"):
                continue
            parts = key.split("__", 2)
            if len(parts) != 3:
                continue
            _prefix, lesson_id, enrollment_id = parts
            score = request.POST.get(f"score__{lesson_id}__{enrollment_id}")
            # 2026-12-02: vərəqin gördüyü dəyər (``journal_mark_version``) — bazada başqa dəyər varsa xana yazılmır.
            expected = request.POST.get(f"orig__{lesson_id}__{enrollment_id}")
            if raw == journal_full_edit.CLEAR and full_edit:
                entries.append(
                    {
                        "lesson_id": lesson_id,
                        "enrollment_id": enrollment_id,
                        "status": raw,
                        "score": "",
                        "expected": expected,
                        **mark_version.timing(request.POST, f"{lesson_id}__{enrollment_id}"),
                    }
                )
                continue
            if raw not in (AttendanceStatus.PRESENT, AttendanceStatus.ABSENT):
                # Bal yazılıbsa iştirak öz-özünə bəllidir (i/e) — ayrıca işarə lazım deyil.
                if (score or "").strip():
                    raw = AttendanceStatus.PRESENT
                else:
                    # Dolu xananı «—» ilə silmək müəllim yolunda yoxdur — yadda saxlanmış sayılmasın.
                    kept = _own_lost_write(request, offering, lesson_id, enrollment_id) or expected
                    if kept:
                        cleared.append(_cleared_cell(lesson_id, enrollment_id, kept))
                    continue  # boş xana — işarə yazılmır
            entry = {"lesson_id": lesson_id, "enrollment_id": enrollment_id, "status": raw, "expected": expected}
            # 2026-12-08: bu vərəqin cavabı itmiş göndərişi (internet kəsilməsi) — öz yazısı toqquşma sayılmasın.
            sent = request.POST.get(f"origsent__{lesson_id}__{enrollment_id}")
            if sent:
                entry["expected_sent"] = sent
            # Nə vaxt yazılıb (seyfdən gec gələn qeyd, 2026-12-23) və vərəq xananı nə vaxt görüb (2026-12-24).
            entry.update(mark_version.timing(request.POST, f"{lesson_id}__{enrollment_id}"))
            if score is not None:
                # Bal sahəsi GÖNDƏRİLMƏYİBSƏ açar yoxdur — ``save_marks`` mövcud balı saxlayır (2026-12-02).
                entry["score"] = score
            entries.append(entry)
    else:
        for key in request.POST:
            if not key.startswith("cell__"):
                continue
            parts = key.split("__", 2)
            if len(parts) != 3:
                continue
            _prefix, lesson_id, enrollment_id = parts
            absent = f"absent__{lesson_id}__{enrollment_id}" in request.POST
            entries.append(
                {
                    "lesson_id": lesson_id,
                    "enrollment_id": enrollment_id,
                    "status": AttendanceStatus.ABSENT if absent else AttendanceStatus.PRESENT,
                    "expected": request.POST.get(f"orig__{lesson_id}__{enrollment_id}"),
                    **mark_version.timing(request.POST, f"{lesson_id}__{enrollment_id}"),
                    "score": request.POST.get(f"score__{lesson_id}__{enrollment_id}"),
                }
            )

    from apps.registrar import journal_autosave  # sahib 2026-10-14: eyni yazı yolu, JSON cavab

    autosave = journal_autosave.requested(request)
    if gradebook.journal_is_locked(offering) and not full_edit:
        # Əvvəl «Jurnal yadda saxlanıldı (0 xana)» UĞUR mesajı gedirdi (QA 2026-09-05
        # JOURNAL-TEACHER-04) — kilidli jurnala yazı səssiz atılmamalıdır.
        if autosave:
            return journal_autosave.refused(_("Jurnal bağlıdır — dəyişikliklər yazılmadı."), code="locked")
        messages.error(request, _("Jurnal bağlıdır — dəyişikliklər yazılmadı."))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    try:
        result = gradebook.save_marks(
            offering=offering,
            entries=entries,
            by_user=request.user,
            report=True,
            request=request,
            full_edit=full_edit,
            full_reason=journal_full_edit.posted_reason(request) if full_edit else "",
            override_locks=full_edit and journal_full_edit.rim_override(request.user, offering),
            lock_info=autosave,  # sahib 2026-12-18: yazılmış xananın yeni kilid anı → grid onu vaxtında bağlayır
        )
    except InternalError:
        # Sahib 2026-12-07: DB trigger-i (xana kilidi) servisdən sərt çıxsa 500 + sonsuz təkrar yox — kilid cavabı.
        if autosave:
            return journal_autosave.refused(_frozen_message(), code="mark_locked")
        messages.error(request, _frozen_message())
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    except AuditWriteFailed:  # data bərpasının audit sətri yazılmadı — heç nə saxlanmadı (fail-closed)
        if autosave:
            return journal_autosave.refused(audit_failure_message(), code="audit_failed")
        messages.error(request, audit_failure_message())
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
    written, rejected = result["written"], result["rejected"]
    if cleared:
        if journal_full_edit.rim_override(request.user, offering):  # RİM-in özünə «RİM-ə müraciət edin» deyilmir
            text = pgettext(
                "registrar.journal_autosave",
                "Yazılmış qeydi «—» ilə silmək olmaz — xananı q/b, i/e və ya bala dəyişin.",
            )
            cleared = [{**cell, "message": text} for cell in cleared]
        result["locked_cells"] = [*result.get("locked_cells", []), *cleared]
        result["locked"] = result.get("locked", 0) + len(cleared)
        result["locked_reason"] = result.get("locked_reason") or cleared[0]["message"]
    if autosave and result.get("reason_required"):  # klient səbəb dialoqunu açıb təkrar göndərir
        message = journal_full_edit.reason_required_message()
        return journal_autosave.reason_response(result, message, sent=len(entries))
    if autosave:  # kilidli xanaya dəyişiklik → 409 + «RİM-ə müraciət» mətni (sahib 2026-10-25)
        return journal_autosave.marks_response(result, sent=len(entries))
    if result.get("reason_required"):
        messages.warning(request, journal_full_edit.reason_required_message())
    # dərs günü / yazma pəncərəsi / aktivləşdirmə pəncərəsi; kilidli xana (15 dəq. / köçürülmüş / düzəliş)
    blocked_reason = " ".join(filter(None, (result.get("blocked_reason"), result.get("locked_reason"))))
    if (entries or cleared) and not written:
        messages.warning(
            request,
            blocked_reason or _("Heç bir xana yazılmadı — dərs günü qaydası və ya xana kilidi buna imkan vermədi."),
        )
    else:
        messages.success(request, _("Jurnal yadda saxlanıldı (%(n)s xana).") % {"n": written})
        if blocked_reason:
            messages.warning(request, blocked_reason)
    if result.get("conflict"):
        # 2026-12-02: köhnə vərəq / başqa cihaz daha yeni dəyişikliyin üzərinə yazmır (``journal_mark_version``).
        messages.warning(
            request,
            _(
                "%(n)s xana başqa vərəqdə və ya cihazda artıq dəyişdirilib — köhnə dəyər üzərinə yazılmadı. "
                "Jurnal yenidən açıldı, xanaları yoxlayın."
            )
            % {"n": result["conflict"]},
        )
    if result.get("missing"):
        messages.warning(
            request,
            pgettext(
                "registrar.journal_save",
                "%(n)s xana yazılmadı — dərs silinib / passivdir və ya tələbə siyahıdan çıxıb.",
            )
            % {"n": result["missing"]},
        )
    if rejected:
        # QA 2026-09-05 (P3-10): səhv bal SƏSSİZ 0-a çevrilmirdi; xana yazılmır və
        # müəllim bunu görməlidir.
        messages.warning(
            request,
            _("%(n)s xana yazılmadı — bal 0–10 aralığında TAM ədəd olmalıdır.") % {"n": rejected},
        )
    return redirect(reverse("registrar:journal_detail", args=[offering.pk]))
