# QA KLON demo məlumatını hər yazılışdan əvvəl ilkin vəziyyətə qaytarır (reset-demo.sh çağırır).
# Rejim RESET_MODE mühit dəyişənindən: muraciet / sillabus / jurnal (vergüllə bir neçəsi).
import datetime as dt
import os

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

modes = set((os.environ.get("RESET_MODE") or "muraciet,sillabus").split(","))
U = get_user_model()

if "muraciet" in modes:
    from apps.applications.models import Application

    mgr = getattr(Application, "all_objects", Application.objects)
    qs = mgr.filter(created_by__username__startswith="video.")
    print("müraciət silinir:", qs.count())
    qs.delete()

if "sillabus" in modes:
    # 02.01: demo jurnalın (Demo-24 İT) sillabusu yoxdur → jurnal «Sillabus yarat» ilə başlayır.
    from apps.syllabus.models import Syllabus

    syl = Syllabus.objects.filter(author__username__startswith="video.")
    print("sillabus silinir:", syl.count())
    with transaction.atomic():
        for s in syl:
            Syllabus.objects.filter(pk=s.pk).update(current_version=None, approved_version=None)
            s.versions.all().delete()
            s.delete()

if "jurnal" in modes:
    # 03.01: demo jurnalda yalnız KEÇƏN HƏFTƏNİN bir mühazirəsi qalır (qeydləri artıq kilidlidir);
    # bu günün cədvəl dərsi (Çərşənbə axşamı 15:15) açılmamış olur.
    from apps.registrar.gradebook_lessons import create_lesson
    from apps.registrar.gradebook_marks import save_marks
    from apps.registrar.models import CourseOffering, Lesson, LessonMark

    vm = U.objects.get(username="video.muellim")
    # Qrupun bir neçə jurnalı var (Kompüter arxitekturası, lab) — 02.01/03.01 jurnalı sabit id ilə.
    o = CourseOffering.objects.get(pk="e25c70d1-7532-4b9a-a460-2776b82d9fff")
    from apps.syllabus.public import syllabus_for_offering_obj

    syllabus = syllabus_for_offering_obj(o)
    if syllabus is None or syllabus.approved_version_id is None:
        raise SystemExit("Demo jurnalın təsdiqlənmiş sillabusu yoxdur — əvvəl 02.01 videosunu yazın.")
    old = Lesson.objects.filter(offering=o)
    print("dərs silinir:", old.count())
    with transaction.atomic():
        LessonMark.objects.filter(lesson__offering=o).delete()
        old.delete()
    from apps.organizations.models import Membership
    from apps.registrar.models import TeachingHandover

    # Fənn təhvili nümunəsi: fənni əvvəl uydurma müəllim «Samir Quliyev» aparıb, sonra Leyla Həsənovaya verilib.
    prev, _ = U.objects.get_or_create(
        username="video.muellim2", defaults={"first_name": "Samir", "last_name": "Quliyev"}
    )
    if prev.has_usable_password():
        prev.set_unusable_password()
        prev.save(update_fields=["password"])
    role_id = Membership.objects.filter(user=vm).values_list("role_id", flat=True).first()
    Membership.objects.get_or_create(
        user=prev, organization_id=o.organization_id, role_id=role_id, defaults={"is_primary": True, "is_active": True}
    )
    today = timezone.localdate()
    rows = syllabus.approved_version.sections.get(section_id="week").data["rows"]

    def seed(day, teacher, week, absent):
        lesson = create_lesson(
            offering=o,
            date=day,
            kind="lecture",
            topic=rows[week - 1]["topic"],
            hours=2,
            start_time=dt.time(15, 15),
            end_time=dt.time(16, 45),
            created_by=teacher,
            instructor=teacher,
            allow_past=True,
            syllabus_week=week,
        )
        entries = [
            {
                "lesson_id": lesson.pk,
                "enrollment_id": e.pk,
                "status": "absent" if e.student.username in absent else "present",
                "score": None,
            }
            for e in o.enrollments.select_related("student")
        ]
        save_marks(offering=o, entries=entries, by_user=teacher, enforce_day=False)
        stamp = timezone.make_aware(dt.datetime.combine(day, dt.time(15, 30)))
        LessonMark.objects.filter(lesson=lesson).update(created_at=stamp, updated_at=stamp)
        Lesson.objects.filter(pk=lesson.pk).update(created_at=stamp, updated_at=stamp)
        return lesson

    seed(today - dt.timedelta(days=14), prev, 1, {"video.telebe4"})
    TeachingHandover.objects.filter(offering=o).delete()
    ho = TeachingHandover.objects.create(
        organization_id=o.organization_id,
        offering=o,
        from_instructor=prev,
        to_instructor=vm,
        from_instructor_name="Samir Quliyev",
        to_instructor_name="Leyla Həsənova",
        reason="Fənn kafedra müdirinin qərarı ilə təhvil verildi (demo)",
        notified=True,
    )
    hstamp = timezone.make_aware(dt.datetime.combine(today - dt.timedelta(days=12), dt.time(10, 0)))
    TeachingHandover.objects.filter(pk=ho.pk).update(created_at=hstamp, updated_at=hstamp)
    seed(today - dt.timedelta(days=7), vm, 2, {"video.telebe6"})
    print("demo jurnal: 2 keçmiş dərs + təhvil (Samir Quliyev → Leyla Həsənova)")


if "cedvel" in modes:
    # R01: Demo-24 İT cədvəli — Leyla: çərşənbə axşamı 15:15 mühazirə + cümə axşamı 11:50 seminar;
    # Samir Quliyev: bazar ertəsi 10:10 «Proqramlaşdırmanın əsasları» mühazirəsi (toqquşma nümunəsi üçün).
    from apps.organizations.models import Membership
    from apps.registrar.models import CourseOffering, ScheduleSlot, Subject
    from apps.registrar.schedule import create_slot

    vm = U.objects.get(username="video.muellim")
    o = CourseOffering.objects.get(group__slug="video-demo-24-it", instructor=vm)
    prev, _ = U.objects.get_or_create(
        username="video.muellim2", defaults={"first_name": "Samir", "last_name": "Quliyev"}
    )
    role_id = Membership.objects.filter(user=vm).values_list("role_id", flat=True).first()
    Membership.objects.get_or_create(
        user=prev, organization_id=o.organization_id, role_id=role_id, defaults={"is_primary": True, "is_active": True}
    )
    subj = Subject.objects.filter(organization_id=o.organization_id, name="Proqramlaşdırmanın əsasları").first()
    o2, _ = CourseOffering.objects.get_or_create(
        organization_id=o.organization_id,
        subject=subj,
        period_id=o.period_id,
        group_id=o.group_id,
        defaults={"instructor": prev, "lesson_hours": 30, "course_format": o.course_format},
    )
    mgr = getattr(ScheduleSlot, "all_objects", ScheduleSlot.objects)
    removed = mgr.filter(offering__in=[o, o2]).delete()
    print("cədvəl sıfırlanır:", removed[0])
    create_slot(offering=o, weekday=2, start_time=dt.time(15, 15), end_time=dt.time(16, 45), kind="lecture")
    create_slot(offering=o, weekday=4, start_time=dt.time(11, 50), end_time=dt.time(13, 20), kind="seminar")
    create_slot(offering=o2, weekday=1, start_time=dt.time(10, 10), end_time=dt.time(11, 40), kind="lecture")
    print("demo cədvəl: 3 dərs")


if "tehvil" in modes:
    # R02: «Proqramlaşdırmanın əsasları» (Demo-24 İT) yenə Samir Quliyevdədir, təhvil tarixçəsi təmiz.
    from apps.registrar.models import CourseOffering, TeachingHandover

    prev = U.objects.get(username="video.muellim2")
    o2 = CourseOffering.objects.get(group__slug="video-demo-24-it", subject__name="Proqramlaşdırmanın əsasları")
    TeachingHandover.objects.filter(offering=o2).delete()
    CourseOffering.objects.filter(pk=o2.pk).update(instructor=prev)
    print("təhvil sıfırlandı: Proqramlaşdırmanın əsasları → Samir Quliyev")


if "yuk" in modes:
    # R03: uydurma «Demo kafedrası» və onun 2026/2027 tədris tapşırığı — ekranda yalnız demo sətirlər görünsün.
    from django.utils import timezone as tz

    from apps.organizations.models import OrgUnit
    from apps.registrar.models import Subject
    from apps.workload.models import TeacherAssignment, TeachingTask, TeachingTaskRow

    vm = U.objects.get(username="video.muellim")
    prev = U.objects.get(username="video.muellim2")
    rim = U.objects.get(username="video.rim")
    base = TeachingTaskRow.objects.get(pk="ec96d939-907a-47f7-b371-24b17aaf2e4f")
    chair, _ = OrgUnit.objects.get_or_create(
        organization_id=base.organization_id,
        slug="video-demo-kafedra",
        defaults={
            "name": "Demo kafedrası",
            "unit_type": "chair",
            "parent_id": base.faculty_id,
            "settings": {"video_demo": True},
        },
    )
    task, _ = TeachingTask.objects.get_or_create(
        organization_id=base.organization_id,
        academic_year="2026/2027",
        chair=chair,
        defaults={
            "status": "distributed",
            "created_by": rim,
            "distributed_by": rim,
            "distributed_at": tz.now(),
            "note": "video demo",
        },
    )
    TeachingTask.objects.filter(pk=task.pk).update(status="distributed")
    group = base.groups.first()
    keep = {"Verilənlərin strukturu və alqoritmlər", "Proqramlaşdırmanın əsasları", "Diskret riyaziyyat"}
    extra = (
        (
            TeachingTaskRow.objects.filter(task=task).exclude(subject_text__in=keep)
            | TeachingTaskRow.objects.filter(task=task, subject_text__in=keep).exclude(groups=base.groups.first())
        )
        .exclude(pk=base.pk)
        .distinct()
    )
    TeacherAssignment.objects.filter(row__in=extra).delete()
    print("artıq sətir silinir:", extra.count())
    extra.delete()
    # Plan = tədris planında BİR qrupun saatı; cəmi = plan × birləşmə (mühazirə) / plan × qrup-yarımqrup (seminar).
    PLAN = dict(
        lecture_plan=15,
        lecture_total=15,
        seminar_plan=15,
        seminar_total=15,
        lab_plan=0,
        lab_total=0,
        union_count=1,
        subgroup_count=1,
        student_count=10,
        total_hours=30,
        # 2026-12-05 (PR #613): fənnin rəsmi saatı — 03.02 videosu onu boşdan yazır.
        official_lecture_hours=0,
        official_seminar_hours=0,
        official_lab_hours=0,
        seminar_is_practical=False,  # PR #625: «Seminarın növü»
    )
    TeachingTaskRow.objects.filter(pk=base.pk).update(task=task, **PLAN)

    def row(name, teacher):
        subj = Subject.objects.get(organization_id=base.organization_id, name=name)
        r = TeachingTaskRow.objects.filter(task=task, subject=subj, groups=group).first()
        if r is None:
            r = TeachingTaskRow.objects.get(pk=base.pk)
            r.pk = None
            r.id = None
            r.task = task
            r.subject = subj
            r.subject_text = name
            r.order = 1000
            r.save()
            r.groups.set([group])
        TeachingTaskRow.objects.filter(pk=r.pk).update(groups_text=group.name, **PLAN)
        r.groups.set([group])
        TeacherAssignment.objects.filter(row=r).delete()
        for act in ("lecture", "seminar") if teacher else ():
            TeacherAssignment.objects.create(
                organization_id=r.organization_id, row=r, teacher=teacher, activity=act, hours=15, note="video demo"
            )
        return r

    row("Proqramlaşdırmanın əsasları", prev)
    row("Diskret riyaziyyat", None)
    # 03.02 üçün ikinci demo qrup (sətrə «qrup əlavə etmək» nümunəsi); heç bir sətrə bağlı deyil.
    OrgUnit.objects.get_or_create(
        organization_id=base.organization_id,
        slug="video-demo-24-km",
        defaults={
            "name": "Demo-24 KM",
            "unit_type": "group",
            "parent_id": group.parent_id,
            "settings": {
                "sector": "az",
                "degree_level": "bachelor",
                "admission_year": 2024,
                "education_form": "full_time",
                "video_demo": True,
            },
        },
    )
    print("demo yük:", chair.name, task.status, TeachingTaskRow.objects.filter(task=task).count(), "sətir")


if "yukduz" in modes:
    # 03.02: «Proqramlaşdırmanın əsasları» sətrində seminar saatı səhvən 30 yazılıb (düzgünü 15).
    from apps.workload.models import TeachingTaskRow

    r = TeachingTaskRow.objects.get(task__chair__slug="video-demo-kafedra", subject_text="Proqramlaşdırmanın əsasları")
    TeachingTaskRow.objects.filter(pk=r.pk).update(seminar_total=30, total_hours=45)
    print("səhv saat qoyuldu: Proqramlaşdırmanın əsasları seminar 30")


if "qrup" in modes:
    # R04: demo tələbələrin reyestr qeydi (Demo-24 İT), qrupsuz bir tələbə («Fərid Demoyev») və
    # videoda yaradılan «Demo-25 İT» qrupunun silinməsi. Qrup dəyişikliyi yalnız rəsmi köçürmə xidməti ilə.
    from apps.organizations.models import AcademicPeriod, Membership, OrgUnit
    from apps.registrar.models import CourseOffering, Curriculum, Enrollment, Program, StudentAcademicRecord
    from apps.registrar.transfer import transfer_student_group

    g = OrgUnit.objects.get(slug="video-demo-24-it")
    prog = Program.objects.filter(specialty_unit_id=g.parent_id).first()
    cur = Curriculum.objects.get(pk="48e6f6fb-8de9-4972-a62b-0c376f65824f")
    period = AcademicPeriod.objects.get(is_current=True)
    rim = U.objects.get(username="video.rim")
    role_student = Membership.objects.filter(user__username="video.telebe1").values_list("role_id", flat=True).first()
    fe, _ = U.objects.get_or_create(username="video.telebe7", defaults={"first_name": "Fərid", "last_name": "Demoyev"})
    if fe.has_usable_password():
        fe.set_unusable_password()
        fe.save(update_fields=["password"])
    Membership.objects.get_or_create(
        user=fe,
        organization_id=g.organization_id,
        role_id=role_student,
        defaults={"is_primary": True, "is_active": True},
    )
    # «Fərid Demoyev» hər yazılışdan əvvəl yenidən qrupsuz olur. Köçürmə izi (GroupTransferEvidence) silinmir —
    # ona görə köhnə demo tələbə və «Demo-25 İT» qrupu arxiv adı ilə kənara çəkilir, yerinə təzəsi yaradılır.
    import time as _time

    stamp = str(int(_time.time()))[-6:]
    if StudentAcademicRecord.objects.filter(student=fe).exclude(group=None).exists():
        U.objects.filter(pk=fe.pk).update(
            username=f"video.arxiv{stamp}", first_name="Arxiv", last_name=f"Demo {stamp}", is_active=False
        )
        fe = U.objects.create(username="video.telebe7", first_name="Fərid", last_name="Demoyev")
        fe.set_unusable_password()
        fe.save(update_fields=["password"])
        Membership.objects.get_or_create(
            user=fe,
            organization_id=g.organization_id,
            role_id=role_student,
            defaults={"is_primary": True, "is_active": True},
        )
    for old in OrgUnit.objects.filter(organization_id=g.organization_id, unit_type="group", name="Demo-25 İT"):
        OrgUnit.objects.filter(pk=old.pk).update(
            name=f"Demo-arxiv {stamp}", slug=f"video-demo-arxiv-{stamp}", is_active=False
        )
        print("köhnə Demo-25 İT arxivə çəkildi")
    for i in range(1, 8):
        u = U.objects.get(username=f"video.telebe{i}")
        rec = StudentAcademicRecord.objects.filter(student=u, organization_id=g.organization_id).first()
        want = None if i == 7 else g
        if rec is None:
            rec = StudentAcademicRecord.objects.create(
                organization_id=g.organization_id,
                student=u,
                program=prog,
                curriculum=cur,
                admission_year=2024,
                status="enrolled",
                group=None,
            )
        if want is not None and rec.group_id != want.pk:
            transfer_student_group(
                record=rec, new_group=want, period=period, by_user=rim, reason="Video demo: ilkin vəziyyət"
            )
    # Arxivə çəkilmiş köhnə demo nüsxələr (video.arxiv*) Demo-24 İT-də qalmasın: rəsmi xidmətlə qrupdan çıxarılır, starostalığı bağlanır.
    from apps.organizations import student_transfer as _st

    for old_rec in StudentAcademicRecord.objects.filter(student__username__startswith="video.arxiv", group=g):
        try:
            _st.remove_student_from_group(
                record=old_rec,
                period=period,
                by_user=rim,
                reason="Video demo: köhnə arxiv nüsxəsi qrupdan çıxarılır",
                order_number="",
                order_date=None,
            )
            print("arxiv nüsxəsi qrupdan çıxarıldı:", old_rec.student.username)
        except Exception as exc:
            print("arxiv nüsxəsi çıxarılmadı:", old_rec.student.username, exc)
    Membership.objects.filter(user__username__startswith="video.arxiv", role__name="lead_student").update(
        is_active=False
    )
    print(
        "reyestr:",
        list(
            StudentAcademicRecord.objects.filter(student__username__startswith="video.").values_list(
                "student__username", "group__name"
            )
        ),
    )


if "altqrup" in modes:
    # R05: «Səbinə Demoyeva» (Demo-24 KM) — alt qrupa yerləşdirmə nümunəsi; əvvəlki yerləşdirmələr rəsmi yolla geri götürülür.
    from apps.organizations.models import AcademicPeriod, Membership, OrgUnit
    from apps.registrar.models import Curriculum, Program, StudentAcademicRecord
    from apps.registrar.models.subgroup_placement import SubgroupPlacementEvent
    from apps.registrar.subgroup_placement import undo_placement
    from apps.registrar.transfer import transfer_student_group

    km = OrgUnit.objects.get(slug="video-demo-24-km")
    rim = U.objects.get(username="video.rim")
    period = AcademicPeriod.objects.get(is_current=True)
    role_student = Membership.objects.filter(user__username="video.telebe1").values_list("role_id", flat=True).first()
    sb, _ = U.objects.get_or_create(
        username="video.telebe8", defaults={"first_name": "Səbinə", "last_name": "Demoyeva"}
    )
    if sb.has_usable_password():
        sb.set_unusable_password()
        sb.save(update_fields=["password"])
    Membership.objects.get_or_create(
        user=sb,
        organization_id=km.organization_id,
        role_id=role_student,
        defaults={"is_primary": True, "is_active": True},
    )
    rec = StudentAcademicRecord.objects.filter(student=sb).first()
    if rec is None:
        rec = StudentAcademicRecord.objects.create(
            organization_id=km.organization_id,
            student=sb,
            program=Program.objects.filter(specialty_unit_id=km.parent_id).first(),
            curriculum=Curriculum.objects.get(pk="48e6f6fb-8de9-4972-a62b-0c376f65824f"),
            admission_year=2024,
            status="enrolled",
        )
    if rec.group_id != km.pk:
        transfer_student_group(
            record=rec, new_group=km, period=period, by_user=rim, reason="Video demo: ilkin vəziyyət"
        )
    open_places = SubgroupPlacementEvent.objects.filter(student=sb, kind="place").exclude(undone_by__isnull=False)
    for ev in open_places:
        try:
            undo_placement(
                event_id=ev.pk,
                actor=rim,
                reason="Video demo sıfırlaması: yerləşdirmə geri götürülür",
                organization=km.organization,
            )
            print("yerləşdirmə geri götürüldü:", ev.offering)
        except Exception as exc:  # noqa: BLE001
            print("geri götürülmədi:", type(exc).__name__, str(exc)[:160])
    print("alt qrup demo hazırdır: Səbinə Demoyeva → Demo-24 KM")


if "retake" in modes:
    # R05.02: Kənan Rəhimov üçün «Verilənlərin strukturu» fənnindən 25% müraciəti — ödənişi təsdiqlənmiş vəziyyətdə.
    from django.utils import timezone as tz

    from apps.organizations.models import AcademicPeriod, OrgUnit
    from apps.registrar.models.retake import RetakeApplication

    vm = U.objects.get(username="video.muellim")
    o = CourseOffering.objects.get(group__slug="video-demo-24-it", instructor=vm)
    kenan = U.objects.get(username="video.telebe6")
    enr = Enrollment.objects.filter(offering=o, student=kenan).first()
    rim = U.objects.get(username="video.rim")
    mgr = RetakeApplication.objects
    old = mgr.filter(student=kenan)
    try:
        old.delete()
    except Exception as exc:  # noqa: BLE001
        print("köhnə 25% müraciəti silinmədi:", type(exc).__name__, str(exc)[:160])
        old.update(status="withdrawn")
    app = mgr.create(
        organization_id=o.organization_id,
        student=kenan,
        enrollment=enr,
        subject=o.subject,
        period=o.period,
        student_group=o.group,
        kind="retake_25",
        status="payment_verified",
        attempt_number=1,
        student_note="İmtahanda kəsilmişəm, 25% ödənişi etdim.",
        base_exam_score=12,
        base_total=38,
        payment_reference="QBZ-2026-0147",
        payment_verified_by=rim,
        payment_verified_at=tz.now(),
        eligibility={"failed": True, "absence_ok": True, "demo": True},
    )
    print("25% müraciəti:", app.pk, app.status)


if "midterm" in modes:
    # Müəllim 03.02: Payız 2026/2027 üçün Midterm (K1) bal-yazma pəncərəsi açıqdır (bu gündən 2 gün əvvəl → 12 gün sonra).
    import datetime as _dt

    from django.utils import timezone as tz

    from apps.organizations.models import AcademicPeriod
    from apps.registrar.models.kollokvium_window import KollokviumWindow

    period = AcademicPeriod.objects.get(is_current=True)
    today = tz.localdate()
    w, _ = KollokviumWindow.objects.update_or_create(
        organization_id=period.organization_id,
        period=period,
        k_index=0,
        defaults={
            "opens_on": today - _dt.timedelta(days=2),
            "closes_on": today + _dt.timedelta(days=12),
            "is_active": True,
        },
    )
    print("midterm pəncərəsi:", w.opens_on, "→", w.closes_on)


if "patok" in modes:
    # R07: «Diskret riyaziyyat» — Demo-24 İT və Demo-24 KM üçün iki ayrı sətir, ikisi də vakant, patok yoxdur.
    from apps.organizations.models import OrgUnit
    from apps.workload.models import TeacherAssignment, TeachingTaskRow

    it = OrgUnit.objects.get(slug="video-demo-24-it")
    km = OrgUnit.objects.get(slug="video-demo-24-km")
    rows = TeachingTaskRow.objects.filter(task__chair__slug="video-demo-kafedra", subject_text="Diskret riyaziyyat")
    base = rows.filter(groups=it).first()
    kmrow = rows.filter(groups=km).exclude(pk=base.pk).first()
    if kmrow is None:
        kmrow = TeachingTaskRow.objects.get(pk=base.pk)
        kmrow.pk = None
        kmrow.id = None
        kmrow.order = 1001
        kmrow.groups_text = km.name
        kmrow.save()
        kmrow.groups.set([km])
    for r in (base, kmrow):
        TeacherAssignment.objects.filter(row=r).delete()
    TeachingTaskRow.objects.filter(pk__in=[base.pk, kmrow.pk]).update(
        lecture_plan=15, lecture_total=15, seminar_total=15, lab_total=0, total_hours=30, patok_lead=None, union_count=1
    )
    TeachingTaskRow.objects.filter(pk=base.pk).update(groups_text=it.name)
    base.groups.set([it])
    # Əvvəlki yazılışlardan qalan jurnal açılışlarının sahibi təmizlənir — təsdiq onları yenidən mühazirəçiyə verir.
    from apps.registrar.models import CourseOffering

    CourseOffering.objects.filter(subject=base.subject, group__in=[it, km]).update(instructor=None)
    print("patok demo: Diskret riyaziyyat — İT + KM sətirləri vakant")


if "lab" in modes:
    # R07: «Kompüter arxitekturası» (Demo-24 İT) — mühazirə 15 + laboratoriya 30, müəllim Leyla; lab qrupları yoxdur.
    from apps.organizations.models import OrgUnit
    from apps.registrar.models import CourseOffering, Enrollment, Subject
    from apps.workload.models import TeacherAssignment, TeachingTask, TeachingTaskRow

    vm = U.objects.get(username="video.muellim")
    it = OrgUnit.objects.get(slug="video-demo-24-it")
    task = TeachingTask.objects.get(chair__slug="video-demo-kafedra")
    base = TeachingTaskRow.objects.get(pk="ec96d939-907a-47f7-b371-24b17aaf2e4f")
    subj = Subject.objects.get(organization_id=it.organization_id, name="Kompüter arxitekturası")
    r = TeachingTaskRow.objects.filter(task=task, subject=subj, groups=it).first()
    if r is None:
        r = TeachingTaskRow.objects.get(pk=base.pk)
        r.pk = None
        r.id = None
        r.task = task
        r.subject = subj
        r.subject_text = subj.name
        r.order = 1100
        r.save()
        r.groups.set([it])
    TeachingTaskRow.objects.filter(pk=r.pk).update(
        lecture_total=15, seminar_total=0, lab_total=30, total_hours=45, subgroup_count=2
    )
    TeacherAssignment.objects.filter(row=r).delete()
    for act, h in (("lecture", 15), ("lab", 30)):
        TeacherAssignment.objects.create(
            organization_id=r.organization_id, row=r, teacher=vm, activity=act, hours=h, note="video demo"
        )
    o, _ = CourseOffering.objects.get_or_create(
        organization_id=it.organization_id,
        subject=subj,
        period_id=base.period_id,
        group=it,
        defaults={"instructor": vm, "lesson_hours": 45, "course_format": "regular"},
    )
    CourseOffering.objects.filter(pk=o.pk).update(instructor=vm, is_active=True)
    for i in range(1, 7):
        Enrollment.objects.get_or_create(
            organization_id=it.organization_id, student=U.objects.get(username=f"video.telebe{i}"), offering=o
        )
    # Əvvəlki yazılışın lab qrupları silinir.
    from django.apps import apps as _apps

    try:
        LG = _apps.get_model("registrar", "LabGroup")
        n = LG.objects.filter(offering=o).count()
        LG.objects.filter(offering=o).delete()
        print("lab qrupu silindi:", n)
        print(
            "lab yerləşdirmələri təmizləndi:",
            Enrollment.objects.filter(offering=o).exclude(lab_group=None).update(lab_group=None),
        )
    except LookupError:
        print("LabGroup modeli tapılmadı")
    print("lab demo:", o.pk)


if "seminar" in modes:
    # R07.02: Demo-24 KM — 4 tələbə (Səbinə + 3 yeni), alt qrupu yoxdur; «Diskret riyaziyyat» KM jurnalı Leylanındır.
    import time as _time

    from apps.organizations.models import AcademicPeriod, Membership, OrgUnit
    from apps.registrar.models import CourseOffering, Curriculum, Enrollment, Program, StudentAcademicRecord
    from apps.registrar.transfer import transfer_student_group

    km = OrgUnit.objects.get(slug="video-demo-24-km")
    rim = U.objects.get(username="video.rim")
    vm = U.objects.get(username="video.muellim")
    period = AcademicPeriod.objects.get(is_current=True)
    role_student = Membership.objects.filter(user__username="video.telebe1").values_list("role_id", flat=True).first()
    prog = Program.objects.filter(specialty_unit_id=km.parent_id).first()
    cur = Curriculum.objects.get(pk="48e6f6fb-8de9-4972-a62b-0c376f65824f")
    people = {
        "video.telebe8": ("Səbinə", "Demoyeva"),
        "video.telebe9": ("Orxan", "Demoyev"),
        "video.telebe10": ("Lalə", "Demoyeva"),
        "video.telebe11": ("Elçin", "Demoyev"),
    }
    for uname, (fn, ln) in people.items():
        u, _ = U.objects.get_or_create(username=uname, defaults={"first_name": fn, "last_name": ln})
        if u.has_usable_password():
            u.set_unusable_password()
            u.save(update_fields=["password"])
        Membership.objects.get_or_create(
            user=u,
            organization_id=km.organization_id,
            role_id=role_student,
            defaults={"is_primary": True, "is_active": True},
        )
        rec = StudentAcademicRecord.objects.filter(student=u).first() or StudentAcademicRecord.objects.create(
            organization_id=km.organization_id,
            student=u,
            program=prog,
            curriculum=cur,
            admission_year=2024,
            status="enrolled",
        )
        if rec.group_id != km.pk:
            try:
                with transaction.atomic():
                    transfer_student_group(
                        record=rec,
                        new_group=km,
                        period=period,
                        by_user=rim,
                        reason="Video demo: ilkin vəziyyət (Demo-24 KM)",
                    )
            except Exception as exc:  # noqa: BLE001 — alt qrupdan ana qrupa qaytarma DB qaydasına ilişə bilər
                print("KM-ə qaytarılmadı:", uname, type(exc).__name__)
    stamp = str(int(_time.time()))[-6:]
    for child in OrgUnit.objects.filter(parent=km, unit_type="group"):
        OrgUnit.objects.filter(pk=child.pk).update(
            name=f"Demo-arxiv-alt {stamp}-{child.name[-1:]}",
            slug=f"video-alt-arxiv-{stamp}-{child.pk.hex[:4]}",
            is_active=False,
        )
        print("köhnə alt qrup arxivə çəkildi:", child.name)
    o = CourseOffering.objects.filter(group=km, subject__name="Diskret riyaziyyat").first()
    if o:
        CourseOffering.objects.filter(pk=o.pk).update(instructor=vm)
        for uname in people:
            Enrollment.objects.get_or_create(
                organization_id=km.organization_id, student=U.objects.get(username=uname), offering=o
            )
        print("Diskret KM jurnalı:", o.pk)
    print("KM:", list(StudentAcademicRecord.objects.filter(group=km).values_list("student__username", flat=True)))


if "saat" in modes:
    # R03.03: eyni fənn (Diskret riyaziyyat) — əyani Demo-24 İT 45 s (15+30), qiyabi Demo-24 İT Q 25 s (10+15);
    # ikisi də Leylanındır, jurnallar təsdiqlə yaranır, sillabusları yoxdur (müəllim videoda yaradır).
    from apps.organizations.models import AcademicPeriod, Membership, OrgUnit
    from apps.registrar.models import CourseOffering, StudentAcademicRecord
    from apps.registrar.transfer import transfer_student_group
    from apps.syllabus.models import Syllabus
    from apps.workload.models import TeacherAssignment, TeachingTaskRow
    from apps.workload.services.offering_sync import sync_task_offerings

    it = OrgUnit.objects.get(slug="video-demo-24-it")
    rim = U.objects.get(username="video.rim")
    vm = U.objects.get(username="video.muellim")
    period = AcademicPeriod.objects.get(is_current=True)
    qs = dict(it.settings or {})
    qs["education_form"] = "part_time"
    q, _ = OrgUnit.objects.get_or_create(
        organization_id=it.organization_id,
        slug="video-demo-24-it-q",
        defaults={"name": "Demo-24 İT Q", "unit_type": "group", "parent_id": it.parent_id, "settings": qs},
    )
    tmpl = StudentAcademicRecord.objects.filter(student__username="video.telebe1").first()
    role_student = Membership.objects.filter(user__username="video.telebe1").values_list("role_id", flat=True).first()
    for uname, (fn, ln) in {
        "video.telebe12": ("Nigar", "Demoyeva"),
        "video.telebe13": ("Rauf", "Demoyev"),
        "video.telebe14": ("Aytən", "Demoyeva"),
    }.items():
        u, _ = U.objects.get_or_create(username=uname, defaults={"first_name": fn, "last_name": ln})
        if u.has_usable_password():
            u.set_unusable_password()
            u.save(update_fields=["password"])
        Membership.objects.get_or_create(
            user=u,
            organization_id=it.organization_id,
            role_id=role_student,
            defaults={"is_primary": True, "is_active": True},
        )
        rec = StudentAcademicRecord.objects.filter(student=u).first() or StudentAcademicRecord.objects.create(
            organization_id=it.organization_id,
            student=u,
            program=tmpl.program,
            curriculum=tmpl.curriculum,
            admission_year=2024,
            status="enrolled",
        )
        if rec.group_id != q.pk:
            with transaction.atomic():
                transfer_student_group(
                    record=rec, new_group=q, period=period, by_user=rim, reason="Video demo: qiyabi qrup"
                )
    rows = TeachingTaskRow.objects.filter(task__chair__slug="video-demo-kafedra", subject_text="Diskret riyaziyyat")
    base = rows.filter(groups=it).first()
    qrow = rows.filter(groups=q).first()
    if qrow is None:
        qrow = TeachingTaskRow.objects.get(pk=base.pk)
        qrow.pk = None
        qrow.id = None
        qrow.order = 1002
        qrow.save()
        qrow.groups.set([q])
    TeachingTaskRow.objects.filter(pk=base.pk).update(
        lecture_plan=15,
        lecture_total=15,
        seminar_plan=30,
        seminar_total=30,
        official_lecture_hours=15,  # PR #613/#625: sillabus rəsmi saatdan
        official_seminar_hours=30,
        official_lab_hours=0,
        union_count=1,
        subgroup_count=1,
        total_hours=45,
        education_form="eyani",
        groups_text=it.name,
        patok_lead=None,
    )
    TeachingTaskRow.objects.filter(pk=qrow.pk).update(
        lecture_plan=10,
        lecture_total=10,
        seminar_plan=15,
        seminar_total=15,
        official_lecture_hours=10,
        official_seminar_hours=15,
        official_lab_hours=0,
        union_count=1,
        subgroup_count=1,
        total_hours=25,
        education_form="qiyabi",
        groups_text=q.name,
        student_count=3,
        patok_lead=None,
    )
    for r, hours in ((base, (15, 30)), (qrow, (10, 15))):
        TeacherAssignment.objects.filter(row=r).delete()
        for act, h in zip(("lecture", "seminar"), hours):
            TeacherAssignment.objects.create(
                organization_id=r.organization_id, row=r, teacher=vm, activity=act, hours=h, note="video demo"
            )
    rep = sync_task_offerings(base.task, create=True)
    print("sinxron:", {k: v for k, v in rep.items() if isinstance(v, int) and v})
    offs = CourseOffering.objects.filter(subject=base.subject, period=period, group__in=[it, q])
    offs.update(instructor=vm)
    for o in offs:
        for syl in Syllabus.objects.filter(offering=o):
            Syllabus.objects.filter(pk=syl.pk).update(current_version=None, approved_version=None)
            syl.versions.all().delete()
            syl.delete()
        print("jurnal:", o.group.name, o.lesson_hours, o.pk)


if "rimc" in modes:
    # R09: yeni şəxs — «RİM mərkəzi» → «Yeni yarat» yalnız RİM rəhbərində (ikt_rehber) / HR-da var; rim_staff yarada bilmir.
    # video.rehber (ikt_rehber) yaradılır; parol YALNIZ yeni hesaba, TUTORIAL_PASSWORD mühit dəyişənindən (fayla yazılmır).
    import re as _re
    import time as _time

    from apps.organizations.models import Membership, Role

    rim = U.objects.get(username="video.rim")
    org_id = Membership.objects.filter(user=rim).values_list("organization_id", flat=True).first()
    role = Role.objects.get(organization_id=org_id, name="ikt_rehber")
    u, created = U.objects.get_or_create(
        username="video.rehber", defaults={"first_name": "Demo", "last_name": "Rəhbər"}
    )
    if created or not u.has_usable_password():
        pw = os.environ.get("TUTORIAL_PASSWORD")
        if pw:
            u.set_password(pw)
            u.save(update_fields=["password"])
    Membership.objects.get_or_create(
        user=u, organization_id=org_id, role=role, defaults={"is_primary": True, "is_active": True}
    )
    # Əvvəlki çəkilişlərin yaratdığı demo şəxslər: ad dəyişib arxivə (ad.soyad yenidən boş qalsın).
    stamp = str(int(_time.time()))[-6:]
    for old in U.objects.filter(username__regex=r"^(rena\.demoyeva|ferid\.demoyev)"):
        if not _re.search(r"\.x[0-9]+$", old.username):
            old.username = f"{old.username}.x{stamp}"
        old.is_active = False
        old.email = f"arxiv.{old.username}@placeholder.invalid"  # yer tutucu e-poçt yeni hesabla toqquşmasın
        old.save(update_fields=["username", "is_active", "email"])
        Membership.objects.filter(user=old).update(is_active=False)
        print("köhnə demo şəxs arxivə:", old.username)
    print("video.rehber hazır:", created)


if "intensiv" in modes:
    # R08: Demo kafedrasında videoda açılan intensiv kurslar silinir (sətir + jurnal açılışı).
    from apps.registrar.models import CourseOffering, Enrollment, Lesson
    from apps.workload.models import TeacherAssignment, TeachingTaskRow

    rows = TeachingTaskRow.objects.filter(task__chair__slug="video-demo-kafedra", row_kind="intensive")
    offs = [r.intensive_offering_id for r in rows if r.intensive_offering_id]
    TeacherAssignment.objects.filter(row__in=rows).delete()
    n = rows.count()
    rows.delete()
    # «Adi jurnaldan intensivə köçür» — mənbə qeydiyyat dropped+superseded_by olur; geri qaytar.
    for src in Enrollment.objects.filter(superseded_by__offering_id__in=offs, status=Enrollment.Status.DROPPED):
        src.status = Enrollment.Status.ENROLLED
        src.superseded_by = None
        src.save(update_fields=["status", "superseded_by", "updated_at"])
        print("adi jurnal bərpa:", src.student.username)
    for oid in offs:
        try:
            with transaction.atomic():
                Lesson.objects.filter(offering_id=oid).delete()
                Enrollment.objects.filter(offering_id=oid).delete()
                CourseOffering.objects.filter(pk=oid).delete()
        except Exception as exc:  # noqa: BLE001
            CourseOffering.objects.filter(pk=oid).update(is_active=False)
            print("intensiv jurnal deaktiv edildi:", type(exc).__name__)
    print("intensiv sıfırlandı:", n, "sətir")


if "quiz" in modes or "canli" in modes:
    from apps.exams.models import Exam, ExamQuestion, ExamQuestionOption
    from apps.live_exam.models import LiveSession
    from apps.organizations.models import Membership
    from apps.registrar.models import CourseOffering

    vm = U.objects.get(username="video.muellim")
    mgr = getattr(Exam, "all_objects", Exam.objects)

if "quiz" in modes:
    # R09.01: videoda yaradılan «Diskret riyaziyyat — Quiz …» imtahanları silinir (zibil qutusu da).
    qs = mgr.filter(author=vm, title__startswith="Diskret riyaziyyat — Quiz")
    print("quiz silinir:", qs.count())
    for ex in qs:
        LiveSession.objects.filter(exam=ex).delete()
        ex.delete()

if "canli" in modes:
    # R09.02: aktiv, 5 suallı «Diskret riyaziyyat — Canlı test»; köhnə canlı sessiyalar silinir.
    TITLE = "Diskret riyaziyyat — Canlı test"
    QUESTIONS = [
        ("A = {1, 2, 3} çoxluğunun neçə alt çoxluğu var?", [("8", True), ("7", False), ("3", False), ("9", False)]),
        (
            "«p → q» ifadəsi nə vaxt YALANDIR?",
            [
                ("p doğru, q yalan", True),
                ("p yalan, q doğru", False),
                ("hər ikisi doğru", False),
                ("hər ikisi yalan", False),
            ],
        ),
        (
            "5 elementdən 2-li kombinasiyaların sayı C(5,2) = ?",
            [("10", True), ("20", False), ("5", False), ("25", False)],
        ),
        ("Tam qrafda (K4) neçə til var?", [("6", True), ("4", False), ("12", False), ("3", False)]),
        (
            "¬(p ∧ q) ifadəsi nəyə bərabərdir?",
            [("¬p ∨ ¬q", True), ("¬p ∧ ¬q", False), ("p ∨ q", False), ("p → q", False)],
        ),
    ]
    org_id = (
        Membership.objects.filter(user=vm, is_primary=True).values_list("organization_id", flat=True).first()
        or Membership.objects.filter(user=vm).values_list("organization_id", flat=True).first()
    )
    off = (
        CourseOffering.objects.filter(instructor=vm, subject__name__startswith="Diskret").first()
        or CourseOffering.objects.filter(group__slug="video-demo-24-it", subject__name__startswith="Diskret").first()
    )
    now = timezone.now()
    ex = mgr.filter(author=vm, title=TITLE).first()
    if ex is None:
        ex = Exam(author=vm, title=TITLE, exam_type="test", organization_id=org_id)
    ex.subject_id = off.subject_id if off else None
    ex.is_active = True
    ex.is_public = False
    if hasattr(ex, "is_deleted"):
        ex.is_deleted = False
    ex.start_datetime = now - dt.timedelta(hours=1)
    ex.end_datetime = now + dt.timedelta(days=30)
    ex.save()
    LiveSession.objects.filter(exam=ex).delete()
    if [q.text for q in ex.questions.order_by("order")] != [t for t, _ in QUESTIONS] or True:
        ex.questions.all().delete()
        for order, (text, opts) in enumerate(QUESTIONS, start=1):
            q = ExamQuestion.objects.create(exam=ex, order=order, text=text, points=1000, answer_mode="single")
            for label, (otext, ok) in zip("ABCD", opts):
                ExamQuestionOption.objects.create(question=q, label=label, text=otext, is_correct=ok)
    print("canlı imtahan:", ex.slug, "suallar:", ex.questions.count(), "fənn:", off.subject if off else None)


if "bolgu" in modes:
    # R03.04: «Bölgü sehrbazı» — Rəqəmli elektronika (mühazirə + seminar + lab), Demo-24 KM, 8 tələbə.
    # Başlanğıc: sətir 15/15/15, seminar və lab bölünməyib, müəllim yoxdur, jurnalda bölmə yoxdur.
    from apps.organizations.models import AcademicPeriod, Membership, OrgUnit
    from apps.registrar.models import CourseOffering, Enrollment, LabGroup, SeminarGroup, StudentAcademicRecord, Subject
    from apps.registrar.transfer import transfer_student_group
    from apps.workload.models import TeacherAssignment, TeachingTask, TeachingTaskRow
    from apps.workload.services.offering_sync import sync_task_offerings

    rim = U.objects.get(username="video.rim")
    km = OrgUnit.objects.get(slug="video-demo-24-km")
    period = AcademicPeriod.objects.get(is_current=True)
    task = TeachingTask.objects.get(chair__slug="video-demo-kafedra", academic_year="2026/2027")
    tmpl = StudentAcademicRecord.objects.filter(student__username="video.telebe1").first()
    role_student = Membership.objects.filter(user__username="video.telebe1").values_list("role_id", flat=True).first()
    people = {
        "video.telebe15": ("Aysel", "Abbasova"),
        "video.telebe16": ("Tural", "Bağırov"),
        "video.telebe17": ("Nərmin", "Cəfərova"),
        "video.telebe18": ("Kənan", "Dadaşov"),
        "video.telebe19": ("Ləman", "Əliyeva"),
        "video.telebe20": ("Orxan", "Fərzəliyev"),
        "video.telebe21": ("Səbinə", "Həsənli"),
        "video.telebe22": ("Murad", "İsmayılov"),
    }
    for uname, (fn, ln) in people.items():
        u, _ = U.objects.get_or_create(username=uname, defaults={"first_name": fn, "last_name": ln})
        if u.has_usable_password():
            u.set_unusable_password()
            u.save(update_fields=["password"])
        Membership.objects.get_or_create(
            user=u,
            organization_id=km.organization_id,
            role_id=role_student,
            defaults={"is_primary": True, "is_active": True},
        )
        rec = StudentAcademicRecord.objects.filter(student=u).first() or StudentAcademicRecord.objects.create(
            organization_id=km.organization_id,
            student=u,
            program=tmpl.program,
            curriculum=tmpl.curriculum,
            admission_year=2024,
            status="enrolled",
        )
        if rec.group_id != km.pk:
            with transaction.atomic():
                transfer_student_group(
                    record=rec, new_group=km, period=period, by_user=rim, reason="Video demo: KM qrupu"
                )
    subj = Subject.objects.filter(organization_id=km.organization_id, name="Rəqəmli elektronika").first()
    r = TeachingTaskRow.objects.filter(task=task, subject=subj).first()
    if r is None:
        r = TeachingTaskRow.objects.filter(task=task).first()
        r = TeachingTaskRow.objects.get(pk=r.pk)
        r.pk = None
        r.id = None
        r.subject = subj
        r.subject_text = subj.name
        r.order = 1003
        r.save()
    r.groups.set([km])
    TeacherAssignment.objects.filter(row=r).delete()
    TeachingTaskRow.objects.filter(pk=r.pk).update(
        lecture_plan=15,
        lecture_total=15,
        seminar_plan=15,
        seminar_total=15,
        lab_plan=15,
        lab_total=15,
        union_count=1,
        subgroup_count=1,
        lab_group_count=0,
        student_count=10,
        total_hours=45,
        education_form="eyani",
        groups_text=km.name,
        patok_lead=None,
        period=period,
        season="fall",
    )
    TeachingTask.objects.filter(pk=task.pk).update(status="distributed")
    rep = sync_task_offerings(task, create=True)
    print("sinxron:", {k: v for k, v in rep.items() if isinstance(v, int) and v})
    for o in CourseOffering.objects.filter(subject=subj, period=period, group=km):
        Enrollment.objects.filter(offering=o).update(seminar_group=None, lab_group=None)
        SeminarGroup.objects.filter(offering=o).delete()
        LabGroup.objects.filter(offering=o).delete()
        print(
            "jurnal:",
            o.group.name,
            o.subject.name,
            Enrollment.objects.filter(offering=o, status="enrolled").count(),
            "tələbə",
            o.pk,
        )


if "telebe" in modes:
    # T.00 tələbə icmalı: video.telebe1 (Aysel Məmmədova, demo) kabinetə girə bilsin. Parol YALNIZ parolu olmayan demo hesaba,
    # TUTORIAL_PASSWORD mühit dəyişənindən (fayla yazılmır); mövcud demo parollar dəyişdirilmir.
    st = U.objects.get(username="video.telebe1")
    if not st.has_usable_password():
        pw = os.environ.get("TUTORIAL_PASSWORD")
        if pw:
            st.set_password(pw)
            st.save(update_fields=["password"])
            print("video.telebe1 parolu qoyuldu")
    print("video.telebe1:", st.get_full_name(), st.has_usable_password())


if "rollar" in modes:
    # Rol icmalları üçün demo hesablar (uydurma «Demoyev» adları). Parol YALNIZ yeni / parolsuz hesaba,
    # TUTORIAL_PASSWORD mühit dəyişənindən (fayla yazılmır). Əhatə: Demo kafedrası və onun fakültəsi.
    from apps.organizations.models import Membership, OrgUnit, Role

    rim = U.objects.get(username="video.rim")
    org_id = Membership.objects.filter(user=rim).values_list("organization_id", flat=True).first()
    chair = OrgUnit.objects.get(name="Demo kafedrası", organization_id=org_id)
    faculty = chair.parent
    program = OrgUnit.objects.get(pk="bef8014e-0401-4a59-a337-6846f1d1a495").parent  # İnformasiya Texnologiyaları
    people = [
        ("video.kafedra", "Tofiq", "Demoyev", "chair_head", chair),
        ("video.laborant", "Gülnar", "Demoyeva", "lab_assistant", chair),
        ("video.dekan", "Ramil", "Demoyev", "dean", faculty),
        ("video.dekanmuavin", "Kamal", "Demoyev", "vice_dean", faculty),
        ("video.tyutor", "Sevda", "Demoyeva", "tutor", program),
        ("video.dekanlab", "Lalə", "Demoyeva", "dean_office_assistant", faculty),
        ("video.imtahan", "Elmira", "Demoyeva", "exam_center_head", None),
        ("video.tedris", "Fuad", "Demoyev", "teaching_office_head", None),
        ("video.muhasib", "Zaur", "Demoyev", "accountant", None),
        ("video.hr", "Nərgiz", "Demoyeva", "hr", None),
        ("video.monitorinq", "Vüqar", "Demoyev", "monitoring_head", None),
        ("video.keyfiyyet", "Aynur", "Demoyeva", "quality_control_head", None),
    ]
    pw = os.environ.get("TUTORIAL_PASSWORD")
    for uname, fn, ln, role_name, unit in people:
        role = Role.objects.filter(organization_id=org_id, name=role_name).first()
        if role is None:
            print("ROL YOXDUR:", role_name)
            continue
        u, created = U.objects.get_or_create(
            username=uname, defaults={"first_name": fn, "last_name": ln, "email": f"{uname}@placeholder.invalid"}
        )
        if (created or not u.has_usable_password()) and pw:
            u.set_password(pw)
            u.save(update_fields=["password"])
        m, _ = Membership.objects.get_or_create(
            user=u, organization_id=org_id, role=role, scope_unit=unit, defaults={"is_primary": True, "is_active": True}
        )
        if not m.is_active:
            m.is_active = True
            m.save(update_fields=["is_active"])
        print(uname, role_name, getattr(unit, "name", "—"), "yeni" if created else "var")
    # Müəllimlər Demo kafedrasına bağlanır: sual göndərişi / sillabus kafedra müdirinə (video.kafedra) getsin.
    t_role = Role.objects.get(organization_id=org_id, name="teacher")
    for uname in ("video.muellim", "video.muellim2"):
        tu = U.objects.get(username=uname)
        Membership.objects.get_or_create(
            user=tu,
            organization_id=org_id,
            role=t_role,
            scope_unit=chair,
            defaults={"is_primary": False, "is_active": True},
        )
    print("müəllimlər Demo kafedrasına bağlandı")


if "sual" in modes:
    # I.01: video.muellim-in sual göndərişləri və onlardan yaranan demo banklar silinir.
    from apps.exams.models import QuestionBank, QuestionSubmission

    subs = QuestionSubmission.objects.filter(teacher__username="video.muellim")
    bank_ids = [b for b in subs.values_list("accepted_bank_id", flat=True) if b]
    print("sual göndərişi silinir:", subs.count(), "bank:", len(bank_ids))
    with transaction.atomic():
        subs.delete()
        QuestionBank.objects.filter(pk__in=bank_ids).delete()
