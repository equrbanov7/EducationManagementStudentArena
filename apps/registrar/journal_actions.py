"""Jurnal iş sahəsinin POST əməliyyatları (yenidən-dizayn dalğası).

``views.journal_detail`` GET renderini saxlayır; buradakı view-lar yalnız
yazma əməliyyatlarıdır: dərs sütunu redaktə/silmə (2 saat pəncərəsi),
kollokvium tarixləri+balları, sərbəst iş mövzu/işarələri, kurs işi.
Hamısı ``_can_edit_journal`` + tenant RLS + servis-qatı kilidləri ilə qorunur.
"""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404, redirect
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.utils.translation import gettext as _
from django.utils.translation import pgettext
from django.views.decorators.http import require_POST

from core.http_ids import parse_uuid

from . import gradebook, journal_extras, journal_full_edit, journal_share_guard
from .audit_write import AuditWriteFailed, audit_failure_message
from .journal_access import offering_or_404 as scoped_offering_or_404
from .journal_access import writable_offering_or_404
from .journal_topics import posted_topic, posted_topic_week
from .models import Lesson, LessonKind, SelfWorkTopic
from .views import _can_edit_journal, _is_direct_editor

_FE_CTX = "registrar.journal_full_edit"


def _offering_or_404(request, offering_id):
    """Tenant-scope-lu yükləmə + redaktə səlahiyyəti yoxlaması."""
    offering = scoped_offering_or_404(request, offering_id)
    if not _can_edit_journal(request.user, offering):
        raise Http404
    # J-09 (audit 2026-09-28): bu moduldakı hər view YAZIDIR — ləğv edilmiş açılışda 404.
    return writable_offering_or_404(offering)


def _back(offering, tab=""):
    """Jurnala qayıdış — TAB SERVER TƏRƏFDƏ render olunur (QA 2026-09-05 P1-8).

    Əvvəl yalnız hash (`#serbest`) qaytarılırdı, çünki bütün tablar eyni səhifədə
    render olunurdu. İndi səhifə yalnız aktiv tabı qurur, ona görə `?jt=` sorğu
    parametri də lazımdır (hash JS-in scroll/bərpa məntiqi üçün qalır).
    """
    url = reverse("registrar:journal_detail", args=[offering.pk])
    if not tab or tab == "grid":
        return redirect(url)
    return redirect(f"{url}?jt={tab}#{tab}")


def _can_write_documented_correction(request) -> bool:
    """Aktor sənədli (PDF + audit) düzəliş edə bilirmi — ``journal.correct``.

    Kilid bağlananda dəyişikliyi yalnız bu icazə daşıyan aktor (RİM/İKT rəhbəri,
    superadmin və ya icazə redaktorundan ``journal.correct`` almış istənilən rol)
    apara bilər. Adi müəllim sadəcə «pəncərə bitib» cavabı alır."""
    from apps.registrar import corrections as corrections_service

    return corrections_service.can_correct_journal(request)


def _corrector_direct_write_blocked(request, offering, tab=""):
    """Korrektor (İKT) birbaşa (audit-siz) yazmağa cəhd edirsə RƏDD et — normal tab-lardan yalnız birbaşa redaktor yazır.

    Qaytarır: redirect (bloklandı) və ya None (icazə var)."""
    if _is_direct_editor(request.user, offering):
        return None
    messages.error(
        request,
        _(
            "Dəyişiklik üçün yuxarıdan «Jurnal düzəlişi» rejimini aktivləşdirin — RİM rəhbəri yalnız sənədli düzəliş edə bilər."
        ),
    )
    return _back(offering, tab)


def _resolve_instructor(offering, raw_id):
    """POST-dakı ``lesson_instructor`` id-ni istifadəçiyə çevir (boş → None).

    Bu dərsin müəllimi (fənn 2 müəllim arasında bölünübsə); boşdursa dəyişmə
    (None → update_lesson toxunmur, açılışın müəllimi qalır)."""
    raw_id = (raw_id or "").strip()
    if not raw_id:
        return None
    from django.contrib.auth import get_user_model
    from django.core.exceptions import ValidationError

    from apps.registrar.integrity import validate_instructor_assignment

    try:
        instructor = get_user_model().objects.filter(pk=raw_id).first()
    except (ValueError, TypeError) as exc:  # "abc" kimi id → 500 deyil, 404
        raise Http404 from exc
    if instructor is None:
        raise Http404
    try:
        validate_instructor_assignment(
            organization=offering.organization,
            instructor=instructor,
        )
    except ValidationError as exc:
        raise Http404 from exc
    return instructor


@login_required
@require_POST
def lesson_action(request, offering_id, lesson_id):
    """Dərs sütunu: redaktə və ya silmə — yalnız yaranışdan 2 saat içində."""
    offering = _offering_or_404(request, offering_id)
    lesson = get_object_or_404(Lesson, pk=lesson_id, offering=offering)
    # Bölünmüş jurnal (sahib 2026-10-26): pay sahibi yalnız öz növündəki / öz adına olan dərsə toxunur.
    denied = journal_share_guard.lesson_post_guard(request, offering, lesson)
    if denied is not None:
        return denied
    action = request.POST.get("action")
    # Silmə düyməsi redaktə formasının içindədir (eyni MƏCBURİ PDF-i paylaşır) →
    # do_delete=1 gələndə action-i silməyə çevir.
    if request.POST.get("do_delete") == "1":
        action = "delete_lesson"
    # İKT Rəhbəri / superuser: 2 saatlıq pəncərə DAXİLİNDƏ keçmiş-tarix qadağasını
    # keçir (səhv açılmış dərsin tarixini/növünü düzəltmək üçün).
    override = bool(getattr(request.user, "is_superuser", False) or getattr(request.user, "is_ikt_rehber", False))
    # «Data bərpası» (sahib 2026-10-27): rejim açıqdırsa pəncərəsi bitmiş / bağlı jurnaldakı / köhnə tarixə keçən dərs
    # sənədsiz, YALNIZ SƏBƏB ilə redaktə olunur və ya silinir (birbaşa redaktor; pay əhatəsi yuxarıda yoxlanıb).
    posted_date = request.POST.get("lesson_date") if action == "update_lesson" else None
    full_bypass = journal_full_edit.active_for(request.user, offering) and journal_full_edit.lesson_edit_needs_bypass(
        offering, lesson, posted_date, allow_past=override
    )
    full_reason = journal_full_edit.posted_reason(request) if full_bypass else ""
    if full_bypass and not full_reason:
        messages.error(request, journal_full_edit.reason_required_message())
        return _back(offering)
    # Sənədli (PDF) yol MƏCBURİDİR, iki haldan biri varsa:
    #   * aktor birbaşa redaktor DEYİL (korrektor/İKT — normal görünüş read-only), VƏ YA
    #   * 2 saatlıq redaktə pəncərəsi bağlanıb / jurnal kilidlidir.
    #
    # 2026-08 auditi: əvvəl yalnız BİRİNCİ şərt vardı və `allow_locked=override`
    # kilidi eyni anda həm superuser-ə, həm də İKT/RİM rəhbərinə SƏNƏDSİZ keçməyə
    # imkan verirdi (məsələn, həm həmin fənnin müəllimi, həm də RİM rəhbəri olan
    # istifadəçi «birbaşa redaktor» sayılırdı). İndi pəncərə bağlananda dəyişiklik
    # yalnız səbəb + qeyd + PDF ilə — audited correction yolundan — keçir.
    window_open = gradebook.can_edit_lesson(lesson) and not gradebook.journal_is_locked(offering)
    corrector_only = ((not _is_direct_editor(request.user, offering)) or (not window_open)) and not full_bypass
    if corrector_only and not _can_write_documented_correction(request):
        # Pəncərə bitib, sənədli düzəliş icazəsi (journal.correct) da yoxdur →
        # mövcud davranışla eyni rədd mesajı.
        messages.error(request, _("Dərs dəyişdirilmədi — 2 saatlıq düzəliş pəncərəsi bitib."))
        return _back(offering)

    # Sahib 2026-11-27: kilidli xanası olan dərsi müəllim silə / tarixini / növünü dəyişə bilməz (yalnız RİM).
    if not corrector_only and (
        refusal := journal_full_edit.locked_lesson_refusal(request.user, offering, lesson, action, request.POST)
    ):
        messages.error(request, refusal)
        return _back(offering)
    if action == "delete_lesson" and full_bypass:
        try:
            count = journal_full_edit.delete_lesson(
                offering=offering, lesson=lesson, by_user=request.user, reason=full_reason, request=request
            )
        except AuditWriteFailed:
            messages.error(request, audit_failure_message())
            return _back(offering)
        messages.success(request, pgettext(_FE_CTX, "Dərs %(n)s qeydi ilə birlikdə silindi.") % {"n": count})
        return _back(offering)

    if action == "delete_lesson":
        # Korrektor (İKT): silmə də bal/redaktə düzəlişi kimi rəsmi sənəd (səbəb +
        # qeyd + PDF) tələb edir; sənədsiz silmək OLMAZ.
        if corrector_only:
            from django.core.exceptions import ValidationError

            from apps.registrar import corrections as corrections_service

            try:
                corrections_service.apply_lesson_deletion(
                    lesson=lesson,
                    reason=request.POST.get("correction_reason") or "",
                    note=request.POST.get("correction_note") or "",
                    document=request.FILES.get("correction_document"),
                    by_user=request.user,
                    request=request,
                )
            except ValidationError as exc:
                messages.error(request, "; ".join(exc.messages))
                return _back(offering)
            messages.success(request, _("Dərs sənədli əsasla silindi."))
            return _back(offering)
        # Bura yalnız pəncərə AÇIQ olanda çatılır → `allow_locked` lazım deyil.
        if gradebook.delete_lesson(lesson=lesson, by_user=request.user, allow_locked=False):
            messages.success(request, _("Dərs silindi."))
        else:
            messages.error(request, _("Dərs silinmədi — 2 saatlıq düzəliş pəncərəsi bitib."))
        return _back(offering)

    if action == "update_lesson":
        from apps.registrar import schedule as schedule_service

        start_time, end_time = schedule_service.parse_time_slot(request.POST.get("lesson_time"))
        if "lesson_time" not in request.POST:  # sahə heç göndərilməyib → saat dəyişmir (2026-11-17, MR-000450)
            start_time, end_time = lesson.start_time, lesson.end_time
        elif start_time is None:  # cədvəl slotunun öz (standart olmayan) zəng saatı redaktədə silinmir (2026-10-10)
            from apps.registrar.journal_lesson_prefill import own_lesson_time

            start_time, end_time = own_lesson_time(lesson, request.POST.get("lesson_time"))
        # J-02 (audit 2026-09-28): «0»/«-5»/«abc» səssizcə qəbul/ignor olunmur — aralıq servisdə yoxlanır.
        # «p2» = passiv dərs (sahib 2026-11-14); sahə göndərilməyibsə passivlik dəyişmir.
        from apps.registrar.passive_lessons import parse_hours_choice

        hours_raw = (request.POST.get("lesson_hours") or "").strip()
        hours, passive, hours_ok = parse_hours_choice(hours_raw)
        if not hours_ok:
            messages.error(request, _("Dərs saatı müsbət tam ədəd olmalıdır."))
            return _back(offering)
        passive = passive if hours_raw else gradebook.UNSET
        # Dərs tipi (sahib 2026-11-15): kilid yoxdur — müəllim də mühazirə / seminar / laboratoriya arasında dəyişir.
        # Bölünmüş jurnalda yeni növ pay əhatəsindədir (``lesson_post_guard`` yuxarıda); naməlum dəyər nəzərə alınmır;
        # lab / seminar alt qrupu və qeydli dərsin qaydaları ``update_lesson``-da qalır.
        posted_kind = request.POST.get("lesson_kind") or None
        kind = posted_kind if posted_kind in dict(LessonKind.choices) else None
        instructor = _resolve_instructor(offering, request.POST.get("lesson_instructor"))

        # Korrektor (İKT): tarix/tip/saat/mövzu/müəllim dəyişikliyi — HƏR lock
        # vəziyyətində səbəb + qeyd + PDF MƏCBURİ və audit olunur.
        if corrector_only:
            from django.core.exceptions import ValidationError

            from apps.registrar import corrections as corrections_service

            if passive is not gradebook.UNSET and bool(passive) != lesson.is_passive:
                from apps.registrar.passive_lessons import locked_message

                messages.error(request, locked_message())
                return _back(offering)
            try:
                corrections_service.apply_lesson_correction(
                    lesson=lesson,
                    new_date=request.POST.get("lesson_date") or None,
                    new_kind=kind,
                    new_hours=hours,
                    new_start_time=start_time or "",
                    new_end_time=end_time or "",
                    new_topic=posted_topic(request.POST),
                    new_instructor=instructor,
                    reason=request.POST.get("correction_reason") or "",
                    note=request.POST.get("correction_note") or "",
                    document=request.FILES.get("correction_document"),
                    by_user=request.user,
                    request=request,
                )
            except ValidationError as exc:
                messages.error(request, "; ".join(exc.messages))
                return _back(offering)
            messages.success(request, _("Dərs sənədli düzəlişlə yeniləndi."))
            return _back(offering)

        # Otaq — yalnız sahə POST-da varsa toxunulur (boş dəyər = "otağı təmizlə").
        # Sahə ümumiyyətlə göndərilməyibsə mövcud otaq OLDUĞU KİMİ qalır.
        room = gradebook.UNSET
        if "lesson_room" in request.POST:
            from apps.registrar.lesson_rooms import resolve_lesson_room

            room = resolve_lesson_room(offering.organization, request.POST.get("lesson_room"))
        # Laboratoriya qrupu (sahib 2026-11-06) — yalnız sahə POST-da varsa (bölünmüş jurnalın modalı).
        lab_group = gradebook.UNSET
        if "lesson_lab_group" in request.POST:
            from apps.registrar import lab_groups

            try:
                lab_group = lab_groups.parse(request.POST.get("lesson_lab_group"))
                # Redaktədə qrup MƏCBURİ deyil: köhnə (bütün qruplu) lab dərsi qrupsuz qala bilər.
                lab_groups.validate(offering, kind=kind or lesson.kind, lab_group=lab_group)
            except lab_groups.LabGroupError as exc:
                messages.error(request, str(exc))
                return _back(offering)
        # Seminar alt qrupu (sahib 2026-11-07) — yalnız sahə POST-da varsa (alt qruplu jurnalın modalı).
        seminar_group = gradebook.UNSET
        if "lesson_seminar_group" in request.POST:
            from apps.registrar import seminar_groups

            try:
                seminar_group = seminar_groups.parse(request.POST.get("lesson_seminar_group"))
                seminar_groups.validate(offering, kind=kind or lesson.kind, seminar_group=seminar_group)
            except seminar_groups.SeminarGroupError as exc:
                messages.error(request, str(exc))
                return _back(offering)

        before = journal_full_edit.lesson_snapshot(lesson) if full_bypass else None
        try:
            with transaction.atomic():  # data bərpasında dərs + səbəbli audit sətri birlikdə
                ok = gradebook.update_lesson(
                    lesson=lesson,
                    date=request.POST.get("lesson_date") or None,
                    kind=kind,
                    topic=posted_topic(request.POST),
                    syllabus_week=posted_topic_week(request.POST),  # təkrar başlığın seçilmiş sətri (MR-000377)
                    hours=hours,
                    start_time=start_time or "",
                    end_time=end_time or "",
                    instructor=instructor,
                    room=room,
                    lab_group=lab_group,
                    seminar_group=seminar_group,
                    passive=passive,
                    allow_past=override,
                    # Pəncərə açıqdır (yuxarıda yoxlanıb) — kilid keçidi lazım deyil; data bərpası öz yolu ilə.
                    allow_locked=False,
                    by_user=request.user,
                    audit=not full_bypass,
                    full_edit=full_bypass,
                    day_rule=True,  # sahib 2026-12-19: tarix bazar / bayram gününə köçürülmür
                )
                if ok and full_bypass:
                    journal_full_edit.log(
                        offering=offering,
                        by_user=request.user,
                        reason=full_reason,
                        action="lesson-edit",
                        changes=journal_full_edit.lesson_changes(lesson, before),
                        request=request,
                    )
        except gradebook.LessonRuleError as exc:
            messages.error(request, str(exc))
            return _back(offering)
        except AuditWriteFailed:
            messages.error(request, audit_failure_message())
            return _back(offering)
        if ok:
            messages.success(request, _("Dərs yeniləndi."))
        else:
            messages.error(request, _("Dərs yenilənmədi — 2 saatlıq düzəliş pəncərəsi bitib."))
        return _back(offering)

    raise Http404


@login_required
@require_POST
def kollokvium_save(request, offering_id):
    """Kollokvium / midterm balları — YALNIZ İmtahan Mərkəzi pəncərəsi AÇIQ olan sütunlar üçün (aralığı Mərkəz qoyur).

    Açıq pəncərədə 2 saat kilidi bypass olunur; Midterm rejimində tək sütun (tavan — ``max_score``). 2026-12-09: köhnə
    vərəq / qaralama daha yeni balı silmir və üzərinə yazmır — «gördüyüm dəyər» ``korig__`` (``kollokvium_version``)."""
    from apps.registrar import interim_assessment, journal_unwritten
    from apps.registrar import kollokvium_version as kv
    from apps.registrar import kollokvium_windows as kw
    from apps.registrar import language_business_grading

    offering = _offering_or_404(request, offering_id)
    if (denied := journal_unwritten.midterm_gate(request, offering)) is not None:
        return denied  # hesab dəyişib; əks halda yazılmayan ballar serverdə saxlanır (sahib 2026-12-23)
    spec = interim_assessment.spec_for_offering(offering)
    title = spec.title
    blocked = _corrector_direct_write_blocked(request, offering, "kollokvium")
    if blocked:
        return blocked
    denied = journal_share_guard.rows_post_guard(request, offering)  # bölünmüş jurnal: yalnız öz sətirləri
    if denied is not None:
        return denied
    components = list(journal_extras.ensure_kollokviums(offering))
    idx_by_id = {str(c.id): idx for idx, c in enumerate(components)}
    today = timezone.localdate()

    entries, teacher = [], []
    # Pəncərə vəziyyəti K üzrə BİR dəfə (əvvəl hər xana üçün pəncərə + əlavə gün SELECT-i).
    open_by_index = {}

    def _window_open(k_index):
        if k_index not in open_by_index:
            open_by_index[k_index] = kw.is_open(offering, k_index, today)
        return open_by_index[k_index]

    for key, raw in request.POST.items():
        if not key.startswith("kscore__"):
            continue
        parts = key.split("__", 2)
        if len(parts) != 3 or parts[1] not in idx_by_id:
            continue
        entry = {"component_id": parts[1], "enrollment_id": parts[2], "score": raw, **kv.seen(request.POST, *parts[1:])}
        # Midterm dövründə yalnız əsas sütun (k_index=0) yazılır; balı olan köhnə qalıq oxu-rejimlidir.
        if idx_by_id[parts[1]] >= spec.count or not _window_open(idx_by_id[parts[1]]):
            teacher.append(entry)
            continue  # pəncərə bağlı / aktiv deyil — yalnız işgüzar kommunikasiya profilində müəllim yazısı (aşağıda)
        entries.append(entry)
    entries, blocked = language_business_grading.merge_midterm_entries(offering, components, entries, teacher)

    from apps.registrar import journal_autosave  # sahib 2026-10-14: eyni yazı yolu, JSON cavab

    autosave = journal_autosave.requested(request)
    if not entries:
        closed = _("%(title)s bal-yazma pəncərəsi açıq deyil — İmtahan Mərkəzi aralığı aktivləşdirməlidir.") % {
            "title": title
        }
        if autosave:  # QA 2026-12-18: kilidli Midterm xanası — forma dayanmır, xana bazadakı bala qayıdır
            cells = language_business_grading.refused_cells(offering, teacher, entries, closed_message=closed)
            code, text = ("mark_locked", cells[0]["message"]) if cells else ("window_closed", closed)
            return journal_autosave.refused(text, code=code, locked_cells=cells)
        messages.error(request, closed)
        return _back(offering, "kollokvium")

    result = kv.save(offering, entries, by_user=request.user)  # «gördüyüm dəyər» yoxlaması + yazı, bir kilid altında
    written, rejected, conflicts = result["written"], result["rejected"], result["conflict_cells"]
    if autosave:
        extra = language_business_grading.autosave_extra(offering, components, teacher, entries)
        return journal_autosave.saved(blocked=blocked, **extra, **result)
    if conflicts:
        messages.warning(request, kv.conflict_message(len(conflicts)))
    from .journal_finals import warn_rejected_scores

    warn_rejected_scores(request, rejected)  # J-03: rəqəm olmayan xana 0-a çevrilmir
    if blocked:
        messages.warning(request, _("Pəncərəsi bağlı olan sütunların balı yazılmadı."))
    messages.success(request, _("%(title)s balları yadda saxlanıldı (%(n)s xana).") % {"title": title, "n": written})
    return _back(offering, "kollokvium")


@login_required
@require_POST
def selfwork_action(request, offering_id):
    """Sərbəst iş tabı: struktur tətbiqi, mövzu əlavə/sil və işarə (1/0) / bal dəyişiklikləri.

    Xana sahələri: ``sw__<topic>__<enrollment>`` = 0|1 (çeklist mövzusu) və
    ``swp__<topic>__<enrollment>`` = «» | 1…max (bal strukturlu mövzu; lövhə TAM bal
    təklif edir — kəsr yalnız fənn qovluğundan / sənədli düzəlişdən gəlir)."""
    from apps.registrar import selfwork_marks, selfwork_structure
    from core.academic_rules import selfwork_active_for_offering

    offering = _offering_or_404(request, offering_id)
    # Sahib 2026-10-10: sərbəst iş ləğv olunan dövrdə (RİM tənzimləməsi) bu səth YOXDUR — gizli tabdan yan
    # keçən birbaşa POST da 404 alır (struktur, mövzu, bal yazılmır; mövcud data toxunulmur).
    if not selfwork_active_for_offering(offering):
        raise Http404
    blocked = _corrector_direct_write_blocked(request, offering, "serbest")
    if blocked:
        return blocked
    action = request.POST.get("action")
    structural = action in ("ensure_structure", "add_topic", "delete_topic")
    denied = journal_share_guard.rows_post_guard(request, offering, structural=structural)
    if denied is not None:
        return denied
    # 2026-08 auditi: burada əvvəl `allow_locked = is_superuser or is_ikt_rehber`
    # vardı — yəni RİM/İKT rəhbəri (və superuser) 2 saatlıq geri-alma pəncərəsini
    # SƏNƏDSİZ keçirdi. Artıq keçmir: pəncərə bağlananda dəyişiklik yalnız
    # «Jurnal düzəlişi» rejimindən (``correction_apply`` → PDF + audit) keçir.

    if action == "ensure_structure":
        plan = selfwork_structure.ensure_structure(offering)
        if plan.applied:
            messages.success(
                request,
                pgettext("registrar.selfwork", "Sərbəst iş strukturu sillabusdan quruldu: %(label)s bal.")
                % {"label": plan.structure.label},
            )
        elif plan.state == selfwork_structure.STATE_MISMATCH:
            messages.error(request, selfwork_structure.mismatch_message(plan))
        elif plan.state == selfwork_structure.STATE_NONE:
            messages.error(
                request, pgettext("registrar.selfwork", "Təsdiqlənmiş sillabusda sərbəst iş strukturu yoxdur.")
            )
        else:
            messages.info(request, pgettext("registrar.selfwork", "Sərbəst iş strukturu artıq qurulub."))
        return _back(offering, "serbest")

    if action == "add_topic":
        topic = journal_extras.add_selfwork_topic(offering=offering, title=request.POST.get("topic_title"))
        if topic is None:
            messages.error(request, _("Mövzu əlavə olunmadı (boş ad və ya limit doldu)."))
        else:
            messages.success(request, _("Sərbəst iş mövzusu əlavə edildi."))
        return _back(offering, "serbest")

    if action == "delete_topic":
        # F-01 (2026-09-14): pozuq UUID → 404 (əvvəl `ValidationError` → 500).
        topic = get_object_or_404(SelfWorkTopic, pk=parse_uuid(request.POST.get("topic_id")), offering=offering)
        if selfwork_marks.topic_delete_block_reason(topic):
            messages.error(
                request,
                pgettext(
                    "registrar.selfwork",
                    "Mövzu silinmədi — ona «Fənn qovluğu»ndan bal yazılıb (dəyişiklik yalnız sənədli düzəlişlə).",
                ),
            )
        elif journal_extras.delete_selfwork_topic(topic=topic, by_user=request.user):
            messages.success(request, _("Mövzu (və üzrə balları) silindi."))
        else:
            messages.error(request, _("Mövzu silinmədi — jurnal bağlıdır."))
        return _back(offering, "serbest")

    # İşarə / bal dəyişiklikləri: sw__<topic_id>__<enrollment_id> = 0|1, swp__… = «»|1…max
    # Lövhə bütün xanaları göndərir — TƏK paketdə yazılır (qayda xana-xana eynidir).
    cells = []
    for key, raw in request.POST.items():
        parts = key.split("__", 2)
        if len(parts) != 3 or parts[0] not in ("sw", "swp"):
            continue
        # Lövhə yalnız TAM bal təklif edir (+ cari kəsr bal dəyişməz qalsın deyə);
        # dəyər servis qatında yoxlanır (0 < bal ≤ max, ən çoxu bir onluq).
        cell = {
            "topic_id": parts[1],
            "enrollment_id": parts[2],
            "done": raw == "1" if parts[0] == "sw" else bool((raw or "").strip()),
        }
        if parts[0] == "swp":
            cell["points"] = (raw or "").strip()
        cells.append(cell)
    # allow_locked=False — pəncərə bitibsə → sənədli düzəliş rejimi
    _changed, skipped = journal_extras.set_selfwork_marks(
        offering=offering, cells=cells, by_user=request.user, allow_locked=False
    )
    if skipped:
        messages.warning(
            request,
            pgettext(
                "registrar.selfwork",
                "Bəzi xanalar dəyişilmədi — geri alma pəncərəsi bitib, bal fənn qovluğundandır və ya bal etibarsızdır.",
            ),
        )
    else:
        messages.success(request, _("Sərbəst iş işarələri yadda saxlanıldı."))
    return _back(offering, "serbest")


@login_required
@require_POST
def coursework_save(request, offering_id):
    """Kurs işi tabı.

    İki format dəstəklənir: mockup formu (``cw_enrollment``/``cw_topic``/
    ``cw_score``/``cw_date`` — bir tələbə) və toplu ``cwtopic__<id>`` sahələri."""
    from core.academic_rules import coursework_active_for_offering

    offering = _offering_or_404(request, offering_id)
    # Sahib 2026-10-11: kurs işi söndürülən dövrdə gizli UI-dan yan keçən yazı da yoxdur (data toxunulmur).
    if not coursework_active_for_offering(offering):
        raise Http404
    blocked = _corrector_direct_write_blocked(request, offering, "kurs-isi")
    if blocked:
        return blocked
    denied = journal_share_guard.rows_post_guard(request, offering)  # bölünmüş jurnal: yalnız öz sətirləri
    if denied is not None:
        return denied
    enrollments = {str(e.id): e for e in offering.enrollments.all()}
    saved = 0
    frozen = 0
    # 2026-08 auditi: İKT/superuser üçün sənədsiz `allow_locked` güzəşti ləğv edildi —
    # 2 saatlıq pəncərə bitibsə kurs işi yalnız sənədli düzəlişlə dəyişir.

    single = enrollments.get(request.POST.get("cw_enrollment") or "")
    if single is not None:
        ok = journal_extras.save_course_work(
            enrollment=single,
            topic=request.POST.get("cw_topic"),
            score=request.POST.get("cw_score"),
            submitted_on=parse_date(request.POST.get("cw_date") or ""),
            by_user=request.user,
            allow_locked=False,
        )
        if ok:
            messages.success(request, _("Kurs işi yadda saxlanıldı."))
        else:
            messages.error(request, _("Kurs işi dəyişilmədi — 2 saatlıq pəncərə bitib."))
        return _back(offering, "kurs-isi")

    for key, raw in request.POST.items():
        if not key.startswith("cwtopic__"):
            continue
        enrollment_id = key[len("cwtopic__") :]
        enrollment = enrollments.get(enrollment_id)
        if enrollment is None:
            continue
        topic = (raw or "").strip()
        score = request.POST.get(f"cwscore__{enrollment_id}")
        submitted = parse_date(request.POST.get(f"cwdate__{enrollment_id}") or "")
        if not topic and not (score or "").strip():
            continue  # boş sətir — toxunma
        if journal_extras.save_course_work(
            enrollment=enrollment,
            topic=topic,
            score=score,
            submitted_on=submitted,
            by_user=request.user,
            allow_locked=False,
        ):
            saved += 1
        else:
            frozen += 1
    if frozen:
        messages.warning(request, _("Bəzi kurs işləri dəyişilmədi — 2 saatlıq pəncərə bitib."))
    if saved:
        messages.success(request, _("Kurs işi qeydləri yadda saxlanıldı (%(n)s sətir).") % {"n": saved})
    return _back(offering, "kurs-isi")
