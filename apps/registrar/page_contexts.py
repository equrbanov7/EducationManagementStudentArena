"""Paylaşılan səhifə kontekstləri (U12) — standalone səhifə + profil bölməsi.

Registrar kontekstləri həm `/jurnal/...` standalone səhifələrində,
həm profil kabinetində (``?section=...``) eyni data ilə istifadə olunur.

``embedded=True`` rejimində naviqasiya linkləri profil shell-inin içində qalır
(``/accounts/profile/?section=X&...``) — istifadəçi sidebar-ı itirmir.
Performans: hər kontekst yalnız aktiv bölmə üçün qurulur (lazy, stage4 gating).
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.core.paginator import Paginator
from django.urls import reverse
from django.utils import timezone

from apps.registrar import analytics_cache, analytics_display, journal_lab_view, journal_scope, schedule
from apps.registrar.journal_group_identity import attach_labels, filter_group
from apps.registrar.models import CourseOffering, StudentAcademicRecord

from . import student_display_policy as student_policy


def _profile_section_prefix(section: str) -> str:
    return f"{reverse('accounts:profile')}?section={section}&"


def attach_kind_labels(offerings, selected_kind: str = "", *, load_teachers=False) -> None:
    """Açılışlara dərs tipi etiketi + axşam bayrağı (+ geniş siyahıda cari bölgü) bağlayır; yalnız səhifə dilimi.

    ``selected_kind`` → etiket YALNIZ həmin tip (sahib 2026-09-06: süzgəcin nə etdiyi görünsün); ``slot_kinds``
    isə TAM qalır — jurnalın içindəki tip seçicisi bütün mövcud tipləri göstərməlidir.
    """
    from apps.registrar.journal_planned_kinds import planned_kinds_by_offering
    from apps.registrar.models import Lesson, ScheduleSlot, SlotKind
    from apps.registrar.practical_label import kind_choices
    from apps.registrar.schedule import EVENING_START

    offerings = list(offerings)
    if not offerings:
        return
    kind_labels = dict(SlotKind.choices)
    kind_order = {value: index for index, (value, _) in enumerate(SlotKind.choices)}
    kinds_by_offering: dict = planned_kinds_by_offering(offerings)
    evening_offerings: set = set()
    for offering_id, kind, start_time in ScheduleSlot.objects.filter(offering__in=offerings).values_list(
        "offering_id", "kind", "start_time"
    ):
        kinds_by_offering.setdefault(offering_id, set()).add(kind)
        if start_time >= EVENING_START:
            evening_offerings.add(offering_id)
    # Köçürülmüş (legacy) açılışların cədvəl slotu YOXDUR — tip yalnız ``Lesson.kind``-dadır.
    for offering_id, kind in (
        Lesson.objects.filter(offering__in=offerings).values_list("offering_id", "kind").distinct()
    ):
        if kind in kind_labels:
            kinds_by_offering.setdefault(offering_id, set()).add(kind)
    for offering in offerings:
        kinds = sorted(kinds_by_offering.get(offering.id, ()), key=lambda k: kind_order.get(k, len(kind_order)))
        offering.slot_kinds = kinds
        shown = [k for k in kinds if k == selected_kind] if selected_kind else kinds
        labels = offering.kind_labels_map = dict(kind_choices(offering, kind_labels))  # praktiki: seminar → etiket
        offering.kind_label = " · ".join(str(labels[k]) for k in shown) if shown else ""
        offering.is_evening = offering.id in evening_offerings
    if load_teachers:  # «müəllim — dərs növü» cari paylardan (sahib 2026-11-05; journal_list_load_teachers)
        from apps.registrar.journal_list_load_teachers import attach as attach_load_teachers

        attach_load_teachers(offerings, only_teacher_id=None if load_teachers is True else load_teachers)


def journal_list_context(user, request=None) -> dict:
    """The teacher's own offerings — entry points into each journal.

    Mockup filter zolağı TAM işləkdir: TƏDRİS İLİ (``?year=``), YARIM İL
    (``?period=``), dərs tipi pilləri (``?kind=`` — cədvəl slotlarından).
    Hər offering-ə dərs tipi etiketi və magistratura (axşam) bayrağı bağlanır.

    Bütün süzgəclər (il/fəsil/tip/müəllim/qrup/fakültə/kafedra/mətn) ORM
    səviyyəsində tətbiq olunur, səhifələmə isə queryset üzərində gedir (QA
    2026-09-05 P2-18 — bax :mod:`apps.registrar.journal_list_query`): əvvəllər
    BÜTÜN offering-lər (11 124-ə qədər) model instansiyası kimi yüklənib
    Python-da süzülürdü (İKT rəhbəri görünüşündə 1.96 s / 32 sorğu)."""
    from apps.registrar import journal_list_query as jlq
    from apps.registrar import journal_list_schedule as jls
    from apps.registrar import journal_list_student, journal_shares, teacher_journal_list
    from apps.registrar.journal_list_scope import journal_list_base
    from apps.registrar.models import SlotKind

    organization = getattr(request, "organization", None) if request is not None else None
    base_qs, is_broad = journal_list_base(user, request)

    # `group__parent*` zənciri artıq lazım DEYİL — fakültə/kafedra ata-axtarışı
    # `journal_list_query.faculty_department_choices_for`-da ``path``-dan gedir.
    base_qs = base_qs.select_related("subject", "period", "group", "instructor")
    # Geniş görünüşdə seçilmiş müəllim = həmin müəllimin ÖZ siyahısı (view-as ilə eyni; sahib 2026-11-04).
    from .journal_teacher_filters import filter_teacher, mirror

    mirrored, list_qs = mirror(base_qs, request.GET.get("teacher"), organization) if is_broad else (None, base_qs)

    # Dövr (il/fəsil) dropdown-u — TAM əhatədən (süzgəclərdən ƏVVƏL), amma yalnız
    # TƏKRARSIZ dövrlər üçün yüngül sorğu (bax P2-18: əvvəllər 11 124 model
    # instansiyasından `{o.period for o in offerings}` ilə çıxarılırdı).
    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    period_ids = list_qs.order_by().values_list("period_id", flat=True).distinct()
    periods = sorted(AcademicPeriod.objects.filter(pk__in=period_ids), key=lambda p: p.start_date, reverse=True)
    for p in periods:
        p.year_label = p.year_display  # "2025/2026" formatı (AcademicPeriod.format_year)
        p.season_label = _season_label(p)
    # Filtr üçün RAW academic_year dəyəri saxlanılır (GET matching xam mətnə görədir),
    # yalnız görünən etiket normallaşdırılır.
    year_label_map = {p.academic_year: p.year_display for p in periods}
    years = sorted(year_label_map, reverse=True)
    year_choices = [{"value": y, "label": year_label_map[y]} for y in years]

    # YARIM İL = fəsil (Payız/Yaz/Yay) — TƏKRAR YOX (çox il olsa da hər fəsil bir dəfə).
    # Sıra tədris ilinin axını ilə: Payız → Yaz → Yay. Açarlar `schedule.season_label`-ın TAM
    # etiketləridir (əvvəl «Payız» açarı «Payız semestri» ilə üst-üstə düşmür, sıra təsadüfi idi).
    _season_order = {label: index for index, label in enumerate(jlq.SEASON_MONTHS)}
    season_choices = sorted({p.season_label for p in periods}, key=lambda s: (_season_order.get(s, 9), s))

    selected_year = ""
    selected_season = ""
    selected_kind = ""
    explicit_filter = False
    if request is not None:
        explicit_filter = "year" in request.GET or "season" in request.GET
        selected_year = (request.GET.get("year") or "").strip()
        if selected_year not in years:
            selected_year = ""
        selected_season = (request.GET.get("season") or "").strip()
        if selected_season not in season_choices:
            selected_season = ""
        selected_kind = (request.GET.get("kind") or "").strip()
        if selected_kind not in dict(SlotKind.choices):
            selected_kind = ""

    # Avto-seçim: cari semestr — HƏR görünüşdə (sahib 2026-09-20); əvvəl geniş
    # görünüş default «Hamısı» açırdı. Boş `?year=` açıq seçimdir (explicit_filter).
    if not explicit_filter and periods:
        current = _current_semester(periods)
        if current is not None:
            selected_year = current.academic_year
            selected_season = current.season_label

    # ── Korrektor (geniş) görünüş üçün əlavə filtrlər: müəllim, qrup, fakültə,
    # kafedra, mətn axtarışı. Seçim siyahıları TAM əhatədən (illik süzgəcdən
    # əvvəl, ``base_qs``) yüngül `values_list` sorğuları ilə qurulur ki,
    # dropdown-lar həmişə mövcud variantları göstərsin (bax P2-18: əvvəllər
    # 11 124 model instansiyası üzərində əl ilə təkrarsızlaşdırılırdı).
    teacher_choices, group_choices, faculty_choices, dept_choices = [], [], [], []
    selected_teacher = selected_group = selected_faculty = selected_dept = ""
    query = ""
    if is_broad:
        teacher_choices = jlq.teacher_choices_for(base_qs)
        group_choices = jlq.group_choices_for(base_qs)
        faculty_choices, dept_choices = jlq.faculty_department_choices_for(base_qs)
        if request is not None:
            selected_teacher = (request.GET.get("teacher") or "").strip()
            selected_group = (request.GET.get("group") or "").strip()
            selected_faculty = (request.GET.get("faculty") or "").strip()
            selected_dept = (request.GET.get("department") or "").strip()
            query = (request.GET.get("q") or "").strip()

    # ── Süzgəclər ORM səviyyəsində (P2-18) — eyni nəticə, DB tərəfdə. ─────────
    qs, teaching_view = list_qs, ""
    if not is_broad or mirrored is not None:
        qs, teaching_view = teacher_journal_list.select_view(qs, request)
    if selected_year:
        qs = qs.filter(period__academic_year=selected_year)
    if selected_season:
        months = jlq.SEASON_MONTHS.get(selected_season)
        if months:
            qs = qs.filter(period__start_date__month__in=months)
    if selected_kind:
        qs = (
            jlq.apply_kind_filter(qs, selected_kind)
            if is_broad and mirrored is None
            else teacher_journal_list.filter_kind(qs, selected_kind)
        )
    if selected_teacher and mirrored is None:
        teacher_pk = jlq.int_or_none(selected_teacher)
        qs = filter_teacher(qs, teacher_pk) if teacher_pk is not None else qs.none()
    if selected_group:
        group_pk = jlq.uuid_or_none(selected_group)
        qs, selected_group = filter_group(qs, group_pk, within=base_qs)
    # Fakültə = qrupun alt-ağacı; kafedra = müəllim/fənn/qrup (bax `jlq.apply_unit_filters`).
    qs, selected_faculty, selected_dept = jlq.apply_unit_filters(qs, organization, selected_faculty, selected_dept)
    qs, student_context = journal_list_student.apply(qs, request, base_qs=base_qs, is_broad=is_broad)
    if query:
        qs = jlq.apply_text_query(qs, query)

    # `pk` — deterministik tiebreaker (LIMIT/OFFSET səhifələmədə sətir təkrarı/itməsi olmasın, P2-18);
    # `student_count` yalnız səhifə üçün (F-14). Cədvəl sırası (sahib 2026-09-27): hazırda gedən /
    # ən yaxın dərs ən yuxarıda — kimin cədvəli: seçilmiş müəllim, yoxsa istifadəçi (journal_list_schedule).
    schedule_ref = jlq.int_or_none(selected_teacher) if selected_teacher else user.pk
    occurrences = jls.next_occurrences(qs, schedule_ref, kind=selected_kind)
    qs = jls.order_by_schedule(qs, occurrences, ("-period__start_date", "subject__code", "pk"))

    def _sel_label(choices, val, *, kind=""):
        """Seçilmiş dəyərin ADI — əvvəl hazır siyahıdan, tapılmasa BAZADAN.

        Siyahılar açılışların qrup-yolundan qurulur; kafedra çox vaxt orada
        OLMUR (qruplar ixtisas altındadır) — nəticədə seçim edilsə də qutu boş
        görünürdü və istifadəçi «seçdim, gəlmir» deyirdi (sahib şikayəti
        2026-09-06). Fallback ilə etiket həmişə tapılır.
        """
        label = next((c["label"] for c in choices if c["value"] == val), "")
        if label or not val or not kind:
            return label
        return jlq.label_for_selection(kind, val)

    # "Sıfırla" yalnız istifadəçi filtri varsa (avto-seçilmiş cari semestr default-dur).
    has_filters = any(
        [
            explicit_filter or selected_kind,
            selected_teacher or selected_group,
            selected_faculty or selected_dept,
            student_context["journal_selected_student"],
            query,
        ]
    )

    # Səhifələmə (İKT rəhbəri bütün offering-ləri görür → çox sətir) birbaşa QUERYSET üzərində gedir (Paginator
    # siyahı DEYİL, queryset alır) — yalnız görünən 20 sətir DB-dən LIMIT/OFFSET ilə gəlir. Filtr querystring-i
    # qorunur (page istisna) ki, keçidlər filtri saxlasın.
    from . import joint_journal_list, journal_group_reach, journal_own_history

    if not is_broad and teaching_view == "current":
        qs = joint_journal_list.project(qs, organization=organization, user=user, selected_kind=selected_kind)
    elif is_broad and selected_teacher and teaching_view != "history":
        from .joint_journal_observation import project as project_observed

        qs = project_observed(
            qs,
            organization=organization,
            actor=user,
            teacher_id=selected_teacher,
            selected_kind=selected_kind,
            request=request,
        )
    paginator = Paginator(qs, 20)
    page_obj = paginator.get_page(request.GET.get("page") if request is not None else None)
    row_offset = page_obj.start_index() - 1 if page_obj else 0
    page_offerings = page_obj.object_list = list(page_obj.object_list)  # F-14: say yalnız səhifə üçün
    counts_map = journal_shares.scoped_student_counts(
        mirrored or user, page_offerings, _offering_student_counts(page_offerings)
    )
    for offering in page_offerings:
        offering.student_count = counts_map.get(offering.pk, 0)
    journal_lab_view.attach_list_rows(page_offerings, selected_kind)  # «236 SBİO · Lab-1» sətirləri (2026-11-08)
    attach_kind_labels(page_offerings, selected_kind, load_teachers=is_broad and (getattr(mirrored, "pk", 0) or True))
    if not is_broad or mirrored is not None:
        teacher_journal_list.attach(mirrored or user, page_offerings, selected_kind=selected_kind, links=not is_broad)
    from .journal_assignment_sources import attach_history_restore_actions

    attach_history_restore_actions(request, page_offerings, teacher_id=selected_teacher if is_broad else None)
    journal_own_history.gate_list_links(request, page_offerings)  # «Müəllimin yazdığı hissə»: tam əhatə (2026-11-26)
    attach_labels(page_offerings, within=base_qs)
    jls.attach(page_offerings, occurrences)
    joint_journal_list.attach(page_offerings, user=user)
    journal_group_reach.attach(page_offerings, user=user, organization=organization)  # sahib 2026-11-22
    querystring = ""
    if request is not None:
        params = request.GET.copy()
        params.pop("page", None)
        querystring = params.urlencode()

    return {
        "offerings": page_offerings,
        "page_obj": page_obj,
        "is_paginated": page_obj.has_other_pages(),
        "row_offset": row_offset,
        "journal_querystring": querystring,
        "journal_has_filters": has_filters,
        "journal_years": year_choices,
        "journal_selected_year": selected_year,
        "journal_seasons": season_choices,
        "journal_selected_season": selected_season,
        "journal_kinds": SlotKind.choices,
        "journal_selected_kind": selected_kind,
        "teacher_label": user.get_full_name() or user.username,
        # Korrektor (İKT rəhbəri/admin) geniş görünüşü + əlavə filtrlər.
        "journal_is_broad": is_broad,
        "journal_teaching_view": teaching_view,
        "journal_teacher_mirrored": mirrored is not None,
        "journal_my_teacher_id": str(user.pk) if is_broad else "",  # «Mənim jurnallarım» (sahib 2026-11-05)
        "journal_teachers": teacher_choices,
        "journal_selected_teacher": selected_teacher,
        "journal_groups": group_choices,
        "journal_selected_group": selected_group,
        "journal_faculties": faculty_choices,
        "journal_selected_faculty": selected_faculty,
        "journal_departments": dept_choices,
        "journal_selected_department": selected_dept,
        "journal_query": query,
        **student_context,
        # Searchable-picker preselection üçün cari seçimin adı (AJAX picker setValue).
        "journal_selected_teacher_label": _sel_label(teacher_choices, selected_teacher, kind="teacher"),
        "journal_selected_group_label": _sel_label(group_choices, selected_group, kind="unit"),
        "journal_selected_faculty_label": _sel_label(faculty_choices, selected_faculty, kind="unit"),
        "journal_selected_department_label": _sel_label(dept_choices, selected_dept, kind="unit"),
    }


def _season_label(period) -> str:
    """Yarımilin fəsil adı (Payız / Yaz / Yay) — tək mənbə `schedule.season_label`."""
    return schedule.season_label(period)


def _current_semester(periods):
    """Bu günə uyğun yarımil: tarixə düşən period; yoxdursa fəsil qaydası
    (sentyabr–yanvar → Payız, fevral–iyun → Yaz, iyul–avqust → Yay)."""
    today = timezone.localdate()
    containing = [p for p in periods if p.start_date <= today <= p.end_date]
    if containing:
        return containing[0]
    month = today.month
    if month >= 9 or month == 1:
        season = "Payız semestri"
    elif month <= 6:
        season = "Yaz semestri"
    else:
        season = "Yay semestri"
    matching = [p for p in periods if p.season_label == season and p.start_date <= today]
    return matching[0] if matching else periods[0]


def analytics_context(request, organization, *, embedded=False) -> dict:
    """Analytics dashboard: period picker + batched aggregation."""
    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    periods = list(AcademicPeriod.objects.filter(organization=organization).order_by("-start_date"))

    requested = (request.GET.get("period") or "").strip()
    period = None
    if requested:
        period = next((p for p in periods if str(p.id) == requested), None)
    if period is None:
        period = next((p for p in periods if p.is_current), periods[0] if periods else None)

    scope_q = journal_scope.analytics_scope_q(
        request.user,
        organization,
        path_field="offering__group__path",
        id_field="offering__group__id",
    )

    data = (
        analytics_cache.cached_period_analytics(organization, period, scope_q)
        if period is not None
        else {"has_data": False, "period": None, "totals": None, "programs": [], "groups": [], "at_risk": []}
    )
    return analytics_display.view_context(periods, data, embedded=embedded)


def _has_active_student_membership(organization, user) -> bool:
    """`student` rolu ilə AKTİV üzvlük varmı?

    `organizations` statik import edilmir (module_deps qapısı) — `get_model`.
    """
    Membership = django_apps.get_model("organizations", "Membership")
    # Tələbə ailəsi: adi tələbə, qrup nümayəndəsi, məzun — heç biri «müəllim» üzü görməməlidir
    # (QA 2026-09-05 P2-31: qeydsiz məzun/tələbə cədvəldə «Müəllim cədvəli» görürdü).
    return Membership.objects.filter(
        organization=organization, user=user, is_active=True, role__name__in=STUDENT_FAMILY_ROLE_NAMES
    ).exists()


STUDENT_FAMILY_ROLE_NAMES = ("student", "lead_student", "alumni")


def is_student_family_user(organization, user) -> bool:
    """Tələbə ailəsindəndirmi — bu orqda; org yoxdursa İSTƏNİLƏN aktiv orqda.

    2026-09-12 (sahib: «tələbə ancaq özünə aid jurnalı görsün»): org konteksti
    itəndə `_has_active_student_membership(None, user)` False verirdi və tələbə
    MÜƏLLİM qrup siyahısına (`journal_list_context`) düşürdü. Üzvlük
    `bypass_rls` ilə oxunur — tenant konteksti məhz itmiş ola bilər; sorğu
    `user` ilə süzülür, kirayəçi sızması yoxdur.
    """
    if not getattr(user, "is_authenticated", False):
        return False
    if organization is not None:
        return _has_active_student_membership(organization, user)
    from core.rls import bypass_rls

    Membership = django_apps.get_model("organizations", "Membership")
    with bypass_rls():
        return Membership.objects.filter(user=user, is_active=True, role__name__in=STUDENT_FAMILY_ROLE_NAMES).exists()


def schedule_context(request, organization, *, embedded=False) -> dict:
    """Role-aware weekly timetable context (student group / teacher own slots)."""
    from apps.registrar.models import WeekType

    # R-1/R-4: `is_current` bayrağı TƏK meyar deyil — bitmiş semestr cədvəli
    # görünməz edirdi.  Seçim məntiqi (və dövr seçicisinin siyahısı)
    # `schedule.resolve_display_period`-dədir.
    period_view = schedule.resolve_display_period(organization, requested=request.GET.get("period"))
    period = period_view["period"]
    try:
        week_offset = max(-8, min(16, int(request.GET.get("w") or 0)))
    except (TypeError, ValueError):
        week_offset = 0
    week_context = schedule.build_week_context(period, offset=week_offset)

    record = (
        StudentAcademicRecord.objects.filter(organization=organization, student=request.user)
        .select_related("group")
        .first()
    )
    teacher_offerings = []
    exam_author = None
    course_ids = []
    if record and record.group and period:
        role = "student"
        owner_label = record.group.name
        slots = schedule.get_student_schedule(organization, request.user, record.group, period)
        course_ids = list(
            CourseOffering.objects.filter(organization=organization, group=record.group, period=period).values_list(
                "course_id", flat=True
            )
        )
    elif _has_active_student_membership(organization, request.user):
        # Qrupu (və ya akademik qeydi) hələ olmayan TƏLƏBƏ — əvvəllər «müəllim»
        # qoluna düşür və başlıqda «Müəllim cədvəli» görürdü (klonda 102 hesab).
        # Cədvəli boş qalır, amma kimliyi tələbə olaraq qalmalıdır.
        role = "student"
        owner_label = request.user.get_full_name() or request.user.username
        slots = []
    else:
        role = "teacher"
        owner_label = request.user.get_full_name() or request.user.username
        exam_author = request.user
        if period:
            slots = schedule.get_teacher_schedule(organization=organization, teacher=request.user, period=period)
            teacher_offerings = list(
                CourseOffering.objects.filter(
                    organization=organization, instructor=request.user, period=period, is_active=True
                ).select_related("subject", "group")
            )
            course_ids = [off.course_id for off in teacher_offerings]
        else:
            slots = []

    exams_by_day = schedule.get_week_exams(
        organization=organization,
        course_ids=course_ids,
        monday=week_context["monday"],
        author=exam_author,
    )

    # Boş cədvəldə də nömrəli dərs saatları görünür. Matris redaktorla eyni şablonu və CSS-i işlədir.
    from apps.registrar import schedule_exports, schedule_grid

    time_grid = schedule.build_time_grid(slots, week_context=week_context, exams_by_day=exams_by_day)
    matrix = schedule_grid.build_matrix(
        slots=slots, organization=organization, week_context=week_context, exams_by_day=exams_by_day
    )
    schedule_grid.attach_slot_extras(
        matrix,
        stats_map=_student_offering_stats(request.user, organization, record, period) if role == "student" else None,
        counts_map=_offering_student_counts({slot.offering for slot in slots}) if role == "teacher" else None,
    )

    from apps.registrar.models import SlotKind

    # Həftə naviqasiyası: standalone-da `?w=N`, profil panelində shell daxilində qalır.
    # Seçilmiş dövr həftə pillələrində İTMİR (`?period=` müqaviləsi — my-journal ilə eyni).
    nav_prefix = _profile_section_prefix("my-schedule") if embedded else "?"
    if period_view["selected_id"]:
        nav_prefix = f"{nav_prefix}period={period_view['selected_id']}&"
    # ŞƏXSİ cədvəldə idarəetmə düymələri `schedule.manage` açarına bağlıdır
    # (2026-09). Adi müəllim burada yalnız-oxu rejimindədir — cədvəl qurmaq
    # koordinator/dekanlıq/RİM işidir və «Cədvəl idarəetməsi» bölməsindədir.
    from apps.registrar import schedule_manage

    can_manage = schedule_manage.can_manage(request.user, organization)
    return {
        "has_context": True,
        "role": role,
        "owner_label": owner_label,
        "record": record,
        "student_course_no": _course_number(record, period) if role == "student" else "",
        "period": period,
        "week": week_context,
        "time_grid": time_grid,
        "matrix": matrix,
        "matrix_role": role,
        "teacher_offerings": teacher_offerings,
        "weekdays": schedule.WEEKDAYS,
        "week_types": WeekType.choices,
        "slot_kinds": SlotKind.choices,
        "standard_times": schedule.STANDARD_LESSON_TIMES,
        "schedule_nav_prefix": nav_prefix,
        "schedule_embedded": embedded,
        "schedule_personal_export": role == "teacher" and schedule_exports.has_personal_teaching(request.user, slots),
        "schedule_can_manage": can_manage,
        "schedule_next_url": _profile_section_prefix("my-schedule").rstrip("&?") if embedded else "",
        "schedule_period_choices": period_view["choices"],
        "schedule_year_choices": period_view["years"],
        "schedule_selected_period_id": period_view["selected_id"],
        "schedule_selected_year": getattr(period, "academic_year", ""),
        "schedule_base_url": reverse("accounts:profile") if embedded else "",
    }


def _course_number(record, period) -> str:
    """Tələbənin kursu (rum rəqəmi ilə, məs. III) — qəbul ilindən hesablanır."""
    if record is None or period is None or not getattr(period, "start_date", None):
        return ""
    start = period.start_date
    years = start.year - record.admission_year + (1 if start.month >= 8 else 0)
    romans = {1: "I", 2: "II", 3: "III", 4: "IV", 5: "V", 6: "VI"}
    return romans.get(max(1, years), "")


def _student_offering_stats(user, organization, record, period) -> dict:
    """Tələbənin fənn-fənn jurnal xülasəsi (cədvəl modalı üçün, yüngül).

    Qayıb saatı ``Enrollment.absence_hours``-dan; giriş balı kanonik ``gradebook.entry_score_for``
    (Midterm rejimində davamiyyət hissəsi aşağıdakı buraxılış girişləri ilə — ``entry_standard``)."""
    from decimal import Decimal

    from apps.registrar import exam_eligibility, finals_batch, gradebook
    from apps.registrar.models import Enrollment, LessonMark

    if record is None or period is None:
        return {}
    limit_percent = record.program.absence_limit_percent if record.program else exam_eligibility.DEFAULT_LIMIT_PERCENT
    stats: dict = {}
    enrollments = list(
        Enrollment.objects.filter(
            organization=organization,
            student=user,
            offering__period=period,
            status=Enrollment.Status.ENROLLED,
        ).select_related("offering", "offering__subject", "offering__assessment_scheme")
    )
    # Buraxılış statusu donmuş açılışlar — toplu dəst (iki sabit sorğu), sətir başına sorğu YOX.
    offering_ids = [e.offering_id for e in enrollments]
    frozen_ids = exam_eligibility.frozen_offering_ids(offering_ids)
    hours_map = exam_eligibility.lesson_hours_map(offering_ids)
    # Giriş balı girişləri TOPLU (fənn başına 2 sorğu idi, PERF-1 F-04) — «Qiymətlərim» ilə eyni dəst və davamiyyət.
    marks = finals_batch.group_marks(LessonMark.objects.filter(enrollment__in=enrollments).select_related("lesson"))
    batch = finals_batch.student_entry_batch(enrollments, record, period, marks, hours_map, organization)
    for enrollment in enrollments:
        offering = enrollment.offering
        scheme = getattr(offering, "assessment_scheme", None)
        cap = student_policy.entry_cap(offering, scheme)
        total_hours = exam_eligibility.lesson_hours_for(offering, hours_map=hours_map)
        allowed = total_hours * Decimal(limit_percent) / Decimal(100)
        entry_kwargs = batch.entry_kwargs(enrollment)
        eligibility = student_policy.eligibility(
            enrollment,
            absence_count=entry_kwargs.get("absence_count"),
            absence_hours=entry_kwargs.get("absence_hours", enrollment.absence_hours),
            lesson_hours=total_hours,
            allowed_hours=allowed,
            limit_percent=limit_percent,
            # İdmançı istisnası burada da ötürülür — cədvəl modalı ilə kabinet
            # eyni sətirdə fərqli cavab verməsin (2026-08-31, 3-cü bloker).
            exempt=bool(record.national_athlete_exemption),
            frozen=offering.id in frozen_ids,
        )
        stats[offering.id] = {
            "absence_hours": eligibility["absence_hours"],
            "allowed_absence": eligibility["allowed_hours"],
            "entry_score": gradebook.entry_score_for(enrollment, cap, **entry_kwargs),
            "entry_score_max": cap,
            "barred": eligibility["barred"],
            "attendance_score": eligibility["attendance_score"],
            "eligibility": eligibility,
        }
    return stats


def _offering_student_counts(offerings) -> dict:
    """Müəllim modalı üçün: hər offering-in aktiv tələbə sayı (tək sorğu)."""
    from django.db.models import Count

    from apps.registrar.models import Enrollment

    if not offerings:
        return {}
    rows = (
        Enrollment.objects.filter(offering__in=list(offerings), status=Enrollment.Status.ENROLLED)
        .values("offering_id")
        .annotate(n=Count("id"))
    )
    return {row["offering_id"]: row["n"] for row in rows}


def _current_period(organization):
    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    return (
        AcademicPeriod.objects.filter(organization=organization, is_current=True).first()
        or AcademicPeriod.objects.filter(organization=organization).order_by("-start_date").first()
    )
