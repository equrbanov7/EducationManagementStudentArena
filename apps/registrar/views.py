"""Elektron jurnal — müəllim üzü (U3, UNEC modeli).

Müəllim öz tədris etdiyi offering-lərin siyahısını görür, birini seçib dərs
(``Lesson``) əlavə edir və hər tələbə üçün iştirak/qayıb (iə/qb), seminarda isə
bal yazır. Təhlükəsizlik: ``@login_required`` + hər offering üçün
``_can_edit_journal`` (müəllim / org sahibi / superuser) + tenant-izolyasiya RLS
→ başqa müəllimin/təşkilatın jurnalına giriş yoxdur (IDOR qorunması). Kilid və
klamp servis qatında (``gradebook.save_marks``) yenidən tətbiq olunur.
"""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import Http404
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import gettext as _
from django.views.decorators.cache import never_cache

from . import (
    campus,
    credit_recognition_read,
    exempt_final,
    finals,
    gradebook,
    journal_edit_windows,
    lab_groups,
    legacy_excuse,
    lesson_hours_cap,
    lesson_rooms,
    practical_label,
)
from . import practical_toggle as _practical_toggle
from . import schedule, seminar_groups
from .models import CorrectionReason
from .read_memo import scoped_get as _read_memo_get


def _current_period(organization):
    """Current AcademicPeriod for the org (app-registry lookup — no static import)."""
    from django.apps import apps as django_apps

    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    return (
        AcademicPeriod.objects.filter(organization=organization, is_current=True).first()
        or AcademicPeriod.objects.filter(organization=organization).order_by("-start_date").first()
    )


from . import journal_share_guard as _share_guard  # noqa: E402  (bölünmüş jurnal, sahib 2026-10-26)
from .handover import is_handover_observer as _is_handover_observer  # noqa: E402

# Redaktə/giriş hüquq köməkçiləri ayrıca modulda (modul-ölçü limiti). Köhnə `_can_edit_journal` /
# `_is_direct_editor` adları geriyə-uyğunluq üçün (journal_actions + pdf_views buradan idxal edir).
from .journal_access import can_edit_journal as _can_edit_journal  # noqa: E402
from .journal_access import can_observe_journal as _can_observe_journal  # noqa: E402
from .journal_access import is_direct_editor as _is_direct_editor  # noqa: E402

# POST işləyiciləri («Yeni dərs», davamiyyət/bal) ayrıca modulda — «Data bərpası» rejimi ilə (2026-10-27).
from .journal_detail_posts import handle_add_lesson as _handle_add_lesson  # noqa: E402
from .journal_detail_posts import handle_save_marks as _handle_save_marks  # noqa: E402
from .journal_read_memo import offering_for_detail as _offering_for_detail  # noqa: E402


@login_required
def journal_list(request):
    """Müəllimin öz offering-ləri; tələbə ailəsi öz kabinet jurnalına yönlənir (2026-09-12)."""
    from apps.registrar import corrections, page_contexts
    from apps.registrar.student_staff import has_staff_membership

    organization = getattr(request, "organization", None)
    # Tələbə + heyət rolu (MR-1129): heyət siyahısında qalır; öz qrupu detalda self-conflict ilə bağlıdır.
    if page_contexts.is_student_family_user(organization, request.user) and not has_staff_membership(
        organization, request.user
    ):
        return redirect(f"{reverse('accounts:profile')}?section=my-journal")
    context = page_contexts.journal_list_context(request.user, request=request)
    context["active_main_nav"] = "journal"
    context["can_correct_journal"] = corrections.can_correct_journal(request)  # korrektor keçidi
    return render(request, "registrar/journal_list.html", context)


#: Jurnalın tabları — hər biri AYRICA səhifə yükü ilə render olunur (P1-8).
_JOURNAL_TABS = ("grid", "kollokvium", "kurs-isi", "serbest", "yaradiciliq", "yekun")


@login_required
@never_cache  # sahib 2026-12-07: «Geri» köhnə grid-i (artıq kilidlənmiş / dəyişmiş xanalar) göstərməsin
@_read_memo_get  # PERF-1 F-06: GET-də toplu girişlər (donma, hədd, komponentlər) bir dəfə
def journal_detail(request, offering_id):
    """Lesson-by-lesson journal for one offering: view (GET) + edit (POST).

    Access: the offering instructor / org owner / superuser may edit; the
    corrector (İKT/RİM rəhbəri) may open it for a documented correction.

    TƏSDİQ ZƏNCİRİ YOXDUR (sahibin qərarı, 2026-08): müəllim balı yazır və bitir.
    Jurnalı semestr sonunda RİM toplu BAĞLAYIR — bax
    :mod:`apps.registrar.journal_close`."""
    from apps.organizations.public import guard_self_conflict

    from .journal_access import offering_or_404

    offering = offering_or_404(request, offering_id)
    # Tələbə + heyət rolu (sahib 2026-11-08): öz qrupunun / öz jurnalını heyət kimi açmaq — 403 + audit.
    guard_self_conflict(
        request.user,
        offering.organization,
        action="registrar.journal_detail",
        request=request,
        offering_id=offering.pk,
        group_id=offering.group_id,
    )
    if request.method == "GET" and request.GET.get("own_history") == "1":
        from .journal_own_history import detail

        return detail(request, offering)
    from apps.registrar import corrections as corrections_service
    from apps.registrar import guest_roster

    can_edit_perm = _can_edit_journal(request.user, offering)
    # Birbaşa redaktə (müəllim/sahib/superuser/RİM rəhbəri — sahibin qərarı 2026-09-14).
    is_direct_editor = _is_direct_editor(request.user, offering)
    can_correct = corrections_service.can_correct_journal(request)
    # Jurnal SİYAHISININ idarəsi (alt qrupdan əlavə/geri götürmə) — koordinator/dekanlıq:
    # jurnalı OXU rejimində açır, xanaya toxunmur (POST `is_direct_editor` ilə kəsilir).
    # İCAZƏ (səhifəni açmaq) ilə ƏMƏL (siyahını dəyişmək) AYRIDIR: bağlı jurnal /
    # keçmiş dövr səhifədən qovmur, amma «alt qrupdan əlavə et» səthini gizlədir.
    roster_scope = guest_roster.can_manage_offering_roster(request.user, offering)
    can_manage_roster = roster_scope and guest_roster.roster_is_open(offering)
    # Yalnız-oxu müşahidəçi: təhvil verən köhnə müəllim VƏ YA əhatəli `journal.view`
    # daşıyıcısı (bax journal_access) — səhifəni AÇIR, yazmır.
    observer = _can_observe_journal(request.user, offering)
    if not can_edit_perm and not can_correct and not roster_scope and not observer:
        from .journal_own_history import detail
        from .journal_unwritten import removed_teacher_gate

        if request.method == "POST" and (denied := removed_teacher_gate(request, offering)) is not None:
            return denied
        return detail(request, offering)
    if request.method == "GET":
        from .journal_read_memo import preload

        request.jd_seen_ms = str(
            int(timezone.now().timestamp() * 1000)
        )  # xanalar bundan SONRA oxunur (journal_mark_version)

        preload(offering)
    journal_locked = gradebook.journal_is_locked(offering)
    # «Təhvil verilib» bannerı YALNIZ köhnə müəllimə (2026-09-14: `journal.view`
    # daşıyıcısına — məs. RİM `*` — bu mətn yanlış çıxırdı).
    handover_observer = observer and not is_direct_editor and _is_handover_observer(request.user, offering)
    # Yerində düzəliş rejimi (kilid-aç toggle) — yalnız korrektor + ?correct=1.
    correction_mode = request.method == "GET" and request.GET.get("correct") == "1" and can_correct

    if request.method == "POST":
        action = request.POST.get("action")
        # Birbaşa redaktə əməliyyatları YALNIZ müəllim/sahib/superuser üçün. Korrektor
        # (İKT) buradan keçə bilməz — dəyişikliyi düzəliş rejimi (correction_apply,
        # sənədli) ilə edir. Beləcə düzəliş rejimi aktiv olmadan heç nə dəyişmir.
        from . import journal_autosave, journal_unwritten

        if (denied := journal_autosave.denial(request)) is not None:
            return denied
        if action == "save_marks":
            from . import journal_sheet

            # Jurnal başqa yerdə yazılıb — köhnə səhifə yazmır və «Yazılmamış qeydlər»ə düşmür (sahib 2026-12-25).
            if (denied := journal_sheet.gate(request, offering)) is not None:
                return denied
            journal_unwritten.watch(request, offering, "mark")  # yazılmayan hər xana serverdə də qalsın (2026-12-23)
        if not is_direct_editor:
            raise Http404
        if (denied := _share_guard.detail_post_guard(request, offering)) is not None:
            return denied
        if action == "add_lesson":
            return _handle_add_lesson(request, offering)
        if action == "save_finals":
            from .journal_finals import handle_save_finals  # J-01: ExamScoreEntry üzərindən

            return handle_save_finals(request, offering)
        if action == "save_components":
            return _handle_save_components(request, offering)
        if action == "save_component_scores":
            return _handle_save_component_scores(request, offering)
        if action == "publish":
            raise Http404
        return _handle_save_marks(request, offering)

    import datetime as _dt

    # Dərs pəncərəsi (QA 2026-09-05 P1-8): default olaraq bütün dərslər (sahib 2026-12-07); yalnız nəhəng açılışda
    # son N sütun — 555×226 açılışda səhifə 41.5 MB idi (``journal_window.default_size``). `?lw=0` → hamısı,
    # `?lo=` → pəncərənin başlanğıcı. Düzəliş rejimi də eyni pəncərədən keçir.
    from apps.registrar import journal_activation, journal_close_notices, journal_extras
    from apps.registrar import journal_lab_view as _lab_view
    from apps.registrar import journal_policy
    from apps.registrar import journal_window as _jw
    from apps.registrar import syllabus_notice

    window_size, window_offset = _jw.resolve_request_window(  # COUNT-lar yalnız grid tabında (digər tablar = 1 sütun)
        request, offering if request.GET.get("jt", "grid") == "grid" else None
    )

    # AKTİV TAB (P1-8): əvvəl beş tabın hamısı — hər biri 555 sətirlik cədvəl —
    # eyni HTML-ə render olunurdu. İndi yalnız aktiv tabın datası qurulur.
    active_tab = request.GET.get("jt", "grid")
    # Sahib 2026-10-10: sərbəst iş ləğv olunan dövrdə (RİM tənzimləməsi) «serbest» tabı YOXDUR — qrafikə düşür;
    # data və kod qalır, köhnə (K1–K3) semestrlərdə tab həmişə var (``core.academic_rules``).
    from core.academic_rules import coursework_active_for_offering, selfwork_active_for_offering

    selfwork_active = selfwork_active_for_offering(offering)
    coursework_active = coursework_active_for_offering(offering)  # sahib 2026-10-11: «Kurs işi» də açarla
    from apps.registrar import creative_work  # sahib 2026-12-04: «Fərdi yaradıcılıq işi» — RİM siyahısındakı fənlərdə

    creative_active = creative_work.is_creative(offering)
    if (
        active_tab not in _JOURNAL_TABS
        or (active_tab == "serbest" and not selfwork_active)
        or (active_tab == "kurs-isi" and not coursework_active)
        or (active_tab == creative_work.TAB and not creative_active)
    ):
        active_tab = "grid"
    # DƏRS TİPİ süzgəci (sahib tələbi 2026-09-06): siyahıdakı «Mühazirə/Seminar/
    # Laboratoriya» pilləsi jurnalın İÇİNDƏ də davam edir — müəllim seminar
    # seçəndə mühazirə sütunları qarışmır. Naməlum dəyər səssizcə «hamısı».
    lesson_kind = _jw.resolve_request_kind(request, offering)
    # Lab qrupunun ayrıca görünüşü (sahib 2026-11-08): siyahıdakı «236 SBİO · Lab-1» → ?kind=lab&lab=1.
    lab_view = _lab_view.resolve(request, offering) if active_tab == "grid" else None
    # Seminar alt qrupu da eyni yolla (sahib 2026-11-08): «Seminar» süzgəcində «536 Bİ · Bİ2» → ?kind=seminar&seminar=2.
    seminar_view = None if lab_view or active_tab != "grid" else _lab_view.resolve(request, offering, "seminar")
    lesson_kind = "lab" if lab_view else "seminar" if seminar_view else lesson_kind
    share_scope = _share_guard.scope(request.user, offering)  # bölünmüş jurnal: öz sətir/sütunları
    journal = gradebook.get_offering_journal(
        offering=offering,
        newest_first=True,
        # Grid-dən başqa tablarda sütunlar lazım deyil (sətir sayı/qonaq siyahısı üçün
        # yenə tam sətir dəsti qurulur, amma xanasız).
        lesson_limit=(window_size or None) if active_tab == "grid" else 1,
        lesson_offset=window_offset if active_tab == "grid" else 0,
        lesson_kind=lesson_kind if active_tab == "grid" else "",
        scope=share_scope,
    )
    if lab_view:
        _lab_view.apply(journal, lab_view)
    elif seminar_view:
        _lab_view.apply(journal, seminar_view, "seminar")
    corrections_map = corrections_service.corrections_map_for_offering(offering, include_document=correction_mode)
    legacy_excuse.attach_to_offering_journal(offering, journal, corrections_map)  # sarı üq sənədi
    # Ağır tab dataları YALNIZ lazım olanda (hər biri 555 sətirlik keçid idi).
    needs_coursework, needs_finals = active_tab in {"kurs-isi", "yekun"}, active_tab == "yekun"
    coursework_rows = journal_extras.get_course_work_rows(offering) if needs_coursework else []
    finals_data = finals.get_offering_results(offering=offering) if needs_finals else {"rows": []}
    work_by_enrollment = {row["enrollment"].id: row["work"] for row in coursework_rows}
    # Çox cəhd (sahibin qərarı M2): rəsmi SONUNCU cəhddir, əvvəlkilərin balı
    # itmir — müəllim görünüşündə «Yekun» tabının QEYD sütununda açıq göstərilir.
    from apps.registrar import exam_attempt_history

    # Toplu oxu (tək sorğu) — sətir-sətir ``attempt_rows_for_enrollment``
    # 555 tələbəli açılışda 555 sorğu edirdi (2026-09-02 performans ölçməsi).
    attempts_by_student = exam_attempt_history.attempt_rows_by_student(
        student_ids=[row["enrollment"].student_id for row in finals_data["rows"]],
        subject_id=offering.subject_id,
        organization=offering.organization,
    )
    attempts_map = {
        row["enrollment"].id: attempts_by_student.get(row["enrollment"].student_id, []) for row in finals_data["rows"]
    }
    for row in finals_data["rows"]:
        row["coursework"] = work_by_enrollment.get(row["enrollment"].id)
        row["attempts"] = attempts_map.get(row["enrollment"].id, [])

    today = timezone.localdate()
    today_parity = schedule.week_parity(offering.period, today - _dt.timedelta(days=today.weekday()))
    rooms = lesson_rooms.lesson_room_choices(offering)
    syllabus_gate = journal_policy.syllabus_gate(offering)

    context = {
        "offering": offering,
        "journal": journal,
        "corrections_map": corrections_map,
        "active_tab": active_tab,
        # Dərs tipi pillələri + pəncərə keçidlərində qorunan query (bax modul).
        **_jw.grid_nav_context(request, offering, selected_kind=lesson_kind, active_tab=active_tab),
        "finals": finals_data,
        "final_breakdown": (
            _with_attempts(journal_extras.get_final_breakdown(offering), attempts_map) if needs_finals else []
        ),
        # Kollokvium lenti (xəbərdarlıq zolağı) hər tabda görünür — sütun meta
        # ucuzdur, sətir grid-i isə yalnız öz tabında qurulur.
        "kollokvium_grid": (
            journal_extras.get_kollokvium_grid(offering)
            if active_tab == "kollokvium"
            else journal_extras.kollokvium_columns_only(offering)
        ),
        "selfwork_board": journal_extras.get_selfwork_board(offering) if active_tab == "serbest" else None,
        "selfwork_active": selfwork_active,  # tab, stepper addımı, düzəliş modalı (sahib 2026-10-10)
        "coursework_active": coursework_active,  # eyni üç yer — «Kurs işi» (sahib 2026-10-11)
        "coursework_rows": coursework_rows,
        "creative_active": creative_active,
        "creative_work": creative_work.tab_context(offering) if active_tab == creative_work.TAB else None,
        "org_rubrics": _org_rubrics(offering.organization),
        # Profilə baxış (view-as) altında jurnal yalnız-oxudur (sahib 2026-11-27) — yazını middleware də bağlayır.
        "can_edit": is_direct_editor
        and not journal_locked
        and not syllabus_gate["locked"]
        and not getattr(request, "is_view_as", False),
        "handover_observer": handover_observer,
        # «Fəndən azad — N bal» sətirləri grid-in ən aşağısında (sahib 2026-11-27; tanınma ilə azad edilənlər).
        "recognized_rows": (
            credit_recognition_read.journal_rows(offering)
            if active_tab == "grid" and not (lab_view or seminar_view)
            else []
        ),
        # Fəndən azad tələbələrin İmtahan Mərkəzinin yazdığı yekun balı — «Yekun qiymət» tabının altında (2026-12-08).
        "exempt_final_rows": exempt_final.journal_rows(offering) if active_tab == "yekun" else [],
        "journal_locked": journal_locked,
        # RİM xəbərdarlığı — kollokvium lenti ilə EYNİ dizayn (jd2-kmarquee).
        "journal_close_notice": journal_close_notices.journal_banner(offering, today),
        # Sillabus vəziyyəti: xəbərdarlıq zolağı + «Sillabusa bax» keçidi.
        # ⚠️ Jurnalı KİLİDLƏMİR — yalnız məlumat verir (bax syllabus_notice.py).
        "syllabus_notice": syllabus_notice.journal_syllabus_notice(
            offering, has_lessons=journal["has_lessons"], journal_closed=journal_locked, request=request
        ),
        # README §8/2 qapısı — ORG SİYASƏTİ (default söndürülü).  Açıq olduqda
        # təsdiqlənmiş sillabusu olmayan jurnal YALNIZ-OXU olur (`can_edit`
        # yuxarıda söndürülür) və panel kilid + CTA göstərir.
        "syllabus_gate": syllabus_gate,
        "lesson_kinds": practical_label.kind_choices(offering),  # «praktiki» açılışda seminar → «Praktiki məşğələ»
        "lab_group_choices": lab_groups.choices(offering),  # Lab-1 / Lab-2 (sahib 2026-11-06); bölünməyibsə boş
        "journal_lab_view": lab_view,  # ?lab=N — yalnız bir lab qrupu (sahib 2026-11-08)
        "journal_lab_label": (
            lab_groups.label(lab_view, offering)
            if lab_view
            else seminar_groups.label(seminar_view, offering) if seminar_view else ""
        ),
        "journal_seminar_view": seminar_view,  # ?seminar=N — yalnız bir seminar alt qrupu
        "seminar_group_choices": seminar_groups.choices(offering),  # 234 K1 / 234 K2 (sahib 2026-11-07)
        "practical_toggle": _practical_toggle.context(request.user, offering),
        "default_lesson_kind": journal_extras.default_lesson_kind(offering),  # defolt, kilid deyil (2026-11-15)
        "topic_choices": journal_extras.lesson_topic_choices(offering),
        "topic_choices_meta": journal_extras.lesson_topic_meta(offering, journal["lessons"]),
        "calendar_plan": journal_extras.calendar_plan(offering, journal["lessons"], today),
        "standard_times": schedule.STANDARD_LESSON_TIMES,
        "seminar_score_options": list(range(0, 11)),
        # Vaxt qaydaları «Sistem tənzimləmələri»ndən (dəqiqə, gecikmiş yazı günü, aktivləşdirmə) — mətnlər faktiki.
        **journal_edit_windows.template_context(today),
        "kollokvium_score_options": journal_extras.interim_score_options(offering),  # 0–10 / midterm 0–20
        "today_parity": today_parity,
        "active_main_nav": "journal",
        "correction_mode": correction_mode,
        "can_correct_journal": can_correct,
        # «Alt qrupdan tələbə əlavə et» düyməsi + sətir çipindəki geri götürmə.
        # Kilidli/keçmiş dövrdə False → düymə, modal və JS yüklənmir; «alt qrup»
        # çipi isə oxu-rejimində qalır (bax _jd_grid.html).
        "can_manage_roster": can_manage_roster,
        # Əhatəsi var, amma jurnal dondurulub — səbəbi göstərmək üçün.
        "roster_frozen_reason": guest_roster.roster_block_reason(offering) if roster_scope else "",
        "can_override_lessons": bool(
            getattr(request.user, "is_superuser", False) or getattr(request.user, "is_ikt_rehber", False)
        ),
        # Korrektor-only (İKT): dərs modalında PDF sahələri HƏMİŞƏ tələb olunur.
        "is_corrector_only": can_correct and not is_direct_editor,
        "correction_reasons": CorrectionReason.choices,
        # #7/#8/#9 keçirilmiş saat + növ-müəllimləri; dərs modalı üçün müəllim seçimləri.
        "teaching_summary": journal_extras.journal_teaching_summary(
            offering,
            # MR-651 (2026-11-23): tyutor/koordinator (``journal.roster``) öz dərs dediyi jurnalda da ÖZ payını
            # görür (seminar 30), jurnalın cəmini (mühazirə + seminar = 60) yox. Yalnız korrektor tam görünüşdədir.
            personal_actor=request.user if is_direct_editor and not can_correct else None,
            scope=share_scope,
        ),
        # Sahib 2026-12-11: modalda növ üzrə «Seminar: 28 / 30 saat keçilib — qalan 2 saat (1 dərs)». Başlıqdan
        # (``teaching_summary``) SONRA — müəllimin planını ikinci dəfə oxumur, rəqəmlər eynidir (2026-12-23).
        "lesson_kind_budgets": (
            lesson_hours_cap.modal_budgets(offering, lesson_hours_cap.KINDS, teacher=request.user)
            if is_direct_editor and active_tab == "grid"  # «+ Yeni dərs» jurnal cədvəlindədir
            else []
        ),
        "lesson_teacher_choices": journal_extras.has_lesson_teacher_choices(offering),
        # Dərs otağı: korpus → otaq kaskadı (korpus = otağın sahəsi); defolt korpus — campus.py.
        "lesson_rooms": rooms,
        "lesson_buildings": lesson_rooms.lesson_building_choices(rooms),
        "lesson_default_building": campus.default_building_for_offering(offering),
        "lesson_room_memory": lesson_rooms.remembered_rooms(offering),  # eyni növ + gün → son otaq
    }
    from apps.registrar import item_corrections, lesson_day_rules, rim_cell_locks

    # Sahib 2026-12-19 (QA I/B6): RİM-in yazdığı xana müəllim üçün kilidli («Data bərpası»nda RİM üçün yenə açılır).
    rim_cell_locks.lock_grid(journal, offering, request.user)
    if is_direct_editor or correction_mode:  # dərs modalının tarix seçicisi: bazar / bayram günü bağlı (D/B5)
        context.update(lesson_day_rules.modal_context(offering, today=today))
    context.update(item_corrections.annotate_view(offering, context, include_document=correction_mode))
    if correction_mode:
        from apps.registrar.correction_views import build_correction_context

        context.update(build_correction_context(offering, request))
    context.update(
        journal_activation.strip_context(offering, context, scope=share_scope)
    )  # «Bu günün cədvəl dərsləri» (UNEC P1-1)
    from apps.registrar import subject_exempt  # «Fəndən azad et» + «Azad edilənlər» (sahib 2026-10-15)

    context.update(subject_exempt.page_context(request.user, offering))
    from apps.registrar import lesson_kind_options  # müəllim yalnız fənnin öz dərs növlərini görür (sahib 2026-12-24)

    if is_direct_editor and active_tab == "grid":  # modal yalnız cədvəldədir — digər tablara sorğu əlavə olunmur
        lesson_kind_options.restrict_context(context, offering, corrector=can_correct)
    from apps.registrar.journal_lesson_prefill import modal_context as lesson_prefill  # «Yeni dərs» dolu (2026-10-10)

    context.update(lesson_prefill(offering, context, scope=share_scope))
    from apps.registrar import journal_full_edit  # «Data bərpası» rejimi — səbəb ilə tam redaktə (sahib 2026-10-27)

    context.update(journal_full_edit.page_context(request, offering, context))
    _share_guard.restrict_detail_context(context, share_scope)
    from .journal_reviewed_history import detail_context

    context.update(detail_context(request, offering, context))
    from .excused_management import page_context as excused_context

    context.update(excused_context(request, offering, context))
    from .lab_groups_views import link_context as lab_groups_link  # «Lab qrupları» ekranı (sahib 2026-11-06)

    context.update(lab_groups_link(request.user, offering))
    from .passive_lessons import available as passive_available  # «Passiv» dərs saatı seçimi (sahib 2026-11-14)

    context["passive_lessons_available"] = passive_available(offering)
    from .journal_lesson_timing import page_context as timing_context  # saat/başladılma — yalnız əməkdaşa (2026-11-17)

    context.update(timing_context(request.user, offering, context.get("journal")))  # + otaq (2026-11-19)
    return render(request, "registrar/journal_detail.html", context)


def _with_attempts(breakdown, attempts_map):
    """«Yekun» tabının sətirlərinə rəqəmsal cəhd tarixçəsini qoş (M2).

    ``journal_extras.get_final_breakdown`` modul-ölçü budcəsinin tam həddindədir,
    ona görə qoşma burada — view qatında — edilir (hesablama dəyişmir)."""
    for row in breakdown.get("rows", []):
        row["attempts"] = attempts_map.get(row["enrollment"].id, [])
    return breakdown


def _org_rubrics(organization):
    """Aktiv rubrik şablonları (komponent formasındakı select üçün, U22)."""
    from apps.registrar.models import Rubric

    return list(Rubric.objects.filter(organization=organization, is_active=True).order_by("name"))


@login_required
def rubric_grade_view(request, offering_id, component_id):
    """Meyar-meyar (rubrik) qiymətləndirmə səhifəsi (U22).

    Giriş jurnal detalı ilə eynidir; cədvəl = tələbələr (sətir) × meyarlar
    (sütun). Yazılan meyar cəmi komponent balına köçürülür (kilid + audit
    servis qatında)."""
    from apps.registrar import rubrics as rubrics_service
    from apps.registrar.models import AssessmentComponent
    from apps.registrar.rubric_flags import rubrics_enabled

    # Sahib 2026-10-10: rubrik qiymətləndirməsi gizlidir (bayraq söndürülü → səhifə yoxdur).
    if not rubrics_enabled():
        raise Http404
    offering = _offering_for_detail(request, offering_id)
    # Rubrik kriteriya balları ComponentScore yazır → yalnız birbaşa redaktor (İKT yox).
    if not _is_direct_editor(request.user, offering) or not _share_guard.scope(request.user, offering).full:
        raise Http404
    component = get_object_or_404(AssessmentComponent, pk=component_id, offering=offering)
    grid = rubrics_service.get_rubric_grid(component)
    if grid is None:
        messages.warning(request, _("Bu komponentə rubrik qoşulmayıb."))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]) + "#tab-components")

    if request.method == "POST":
        from django.core.exceptions import ValidationError

        entries = []
        for key, raw in request.POST.items():
            if not key.startswith("rpoints__"):
                continue
            parts = key.split("__")
            if len(parts) == 3:
                entries.append({"criterion_id": parts[1], "enrollment_id": parts[2], "points": raw})
        try:
            written = rubrics_service.save_criterion_scores(component=component, entries=entries, by_user=request.user)
        except ValidationError as exc:
            messages.error(request, " ".join(exc.messages))
            return redirect(reverse("registrar:rubric_grade", args=[offering.pk, component.pk]))
        if written or entries:
            messages.success(request, _("Rubrik balları yadda saxlanıldı."))
        return redirect(reverse("registrar:rubric_grade", args=[offering.pk, component.pk]))

    return render(
        request,
        "registrar/rubric_grade.html",
        {
            "offering": offering,
            "component": component,
            "grid": grid,
            "can_edit": not gradebook.journal_is_locked(offering),
            "active_main_nav": "journal",
        },
    )


def _handle_save_components(request, offering):
    """Define/upsert the offering's assessment components (name + max_score)."""
    if getattr(offering, "assessment_scheme", None) and offering.assessment_scheme.is_published:
        messages.warning(request, _("Jurnal yekunlaşdırılıb — komponent redaktəsi bağlıdır."))
        return redirect(reverse("registrar:journal_detail", args=[offering.pk]))

    definitions = []
    index = 0
    while f"comp_name__{index}" in request.POST:
        definitions.append(
            {
                "id": request.POST.get(f"comp_id__{index}") or None,
                "name": request.POST.get(f"comp_name__{index}"),
                "max_score": request.POST.get(f"comp_max__{index}"),
                "rubric_id": request.POST.get(f"comp_rubric__{index}") or None,
            }
        )
        index += 1
    gradebook.save_components(offering=offering, definitions=definitions, by_user=request.user)
    messages.success(request, _("Qiymətləndirmə komponentləri yadda saxlanıldı."))
    return redirect(reverse("registrar:journal_detail", args=[offering.pk]))


def _handle_save_component_scores(request, offering):
    """Persist per-(component, enrollment) component scores (cscore__C__E keys)."""
    entries = []
    for key, raw in request.POST.items():
        if not key.startswith("cscore__"):
            continue
        parts = key.split("__", 2)
        if len(parts) != 3:
            continue
        _prefix, component_id, enrollment_id = parts
        entries.append({"component_id": component_id, "enrollment_id": enrollment_id, "score": raw})
    from . import cell_save_report

    cell_save_report.notify(
        request,
        offering,
        cell_save_report.save_scores(offering, entries, by_user=request.user),
        lambda n: _("Komponent balları yadda saxlanıldı (%(n)s xana).") % {"n": n},
    )
    return redirect(reverse("registrar:journal_detail", args=[offering.pk]))


# Akademik kataloqun idarəetməsi ARTIQ registrar səhifəsi DEYİL: köhnə
# «Registrar idarəetməsi» konsolu (`console_views.py`) 2026-09-10-da silindi,
# yerini kabinet bölməsi tutdu — məntiq ``apps.registrar.catalog_console``-da,
# səth isə ``accounts:profile?section=registrar-catalog``-dadır.
# Həftəlik cədvəl (U4) və akademik təqvim (U11) modul ölçü büdcəsinə görə
# ``apps.registrar.schedule_views``-dadır.
