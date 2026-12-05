"""Dərs (Lesson) CRUD — gradebook-un davamı.

Dərs sütununun yaradılması, redaktəsi və silinməsi üçün ictimai API ``gradebook``-dan re-eksport olunur.

Otaq (``room``) sahəsi opsionaldır: köhnə dərslərdə yoxdur, boş qala bilər.
Redaktədə ``None`` MƏNALI dəyərdir ("otağı təmizlə"), ona görə "verilməyib"
halı ``UNSET`` sentineli ilə ayrılır.
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from apps.registrar import grade_audit, journal_edit_windows, passive_autofill
from apps.registrar.models import CourseOffering, Lesson, LessonKind, LessonMark
from core import academic_rules

from .gradebook import (  # noqa: F401
    DEFAULT_LESSON_HOURS,
    LESSON_SCORE_MAX,
    UNSET,
    LessonRuleError,
    can_edit_lesson,
    ensure_assessment_scheme,
    journal_is_locked,
    recompute_absence_hours,
)

_CTX = "registrar.journal_lessons"

# ── Lesson (dərs) CRUD ───────────────────────────────────────────────────────


class SlotTakenError(LessonRuleError):
    """Eyni saat tutulub. Yeganə uyğun sütun olduqda onu ünvan üçün saxla."""

    @property
    def lesson(self):
        return self.args[1] if len(self.args) > 1 else None

    def __str__(self):
        return str(self.args[0])


def _coerce_date(value):
    import datetime

    if isinstance(value, datetime.date):
        return value
    try:
        return datetime.date.fromisoformat(str(value))
    except (TypeError, ValueError):
        return None


#: Dərs mövzusunun SAĞLAMLIQ həddi (həm yaratma, həm yeniləmə yolu buradan keçir).
#: Sahib 2026-11-03: «mövzu adında uzunluq məsələsi olmasın» — `Lesson.topic` artıq TextField-dir,
#: hədd sillabus mətn sahəsinin həddi ilə eynidir (`apps.syllabus.constants.MAX_TEXT_CHARS`), yəni
#: sillabusda yazıla bilən istənilən mövzu jurnalda da qəbul olunur. Əvvəl 255 idi (CharField).
MAX_TOPIC_LENGTH = 20000


def parse_lesson_score(raw):
    """Xana balı — düzgün deyilsə ``None`` (SƏSSİZ 0 YAZILMIR).

    QA 2026-09-05 (P3-10): `'abc'` → 0, `-3` → 0, `11` → 10, `7.5` → 7.50 kimi
    səssiz çevrilirdi; yazı səhvi tələbəyə SIFIR bal yazırdı. Bal tam ədəddir
    (bax akademik qayda: bütöv qiymətlər) və 0..``LESSON_SCORE_MAX`` aralığındadır;
    kənar dəyər YAZILMIR — çağıran tərəf istifadəçiyə xəbər verir.
    """
    try:
        value = Decimal(str(raw).strip())
    except (InvalidOperation, TypeError, ValueError, AttributeError):
        return None
    if value != value.to_integral_value():
        return None
    if value < 0 or value > LESSON_SCORE_MAX:
        return None
    return value.to_integral_value()


def clean_topic(topic) -> str:
    text = topic.strip() if isinstance(topic, str) else ""
    if len(text) > MAX_TOPIC_LENGTH:
        raise LessonRuleError(f"Dərs mövzusu ən çox {MAX_TOPIC_LENGTH} simvol ola bilər ({len(text)} göndərildi).")
    return text


def _syllabus_week_for(offering, topic, *, current=None, kind=None, exclude=None):
    """Mövzunun təsdiqlənmiş sillabus planındakı sətri (``journal_topics.resolve_syllabus_week``).

    Başlıq planda TƏKRARLANIRSA (MR-000377: «Test», «Hauslektüre») bu növün dərsi artıq olan sətirlər
    keçilir — ikinci «Test» dərsi ikinci «Test» sətrinə bağlanır. Sorğu yalnız təkrar başlıqda işləyir;
    ``exclude`` — redaktə olunan dərsin özü."""
    if not topic:
        return None
    from apps.registrar import journal_topics

    def taken(weeks):
        first = min(weeks)
        key = journal_topics.normalize_topic(topic)
        rows = Lesson.objects.filter(offering=offering, kind=kind).exclude(pk=exclude)
        busy = set()
        for week, title in rows.values_list("syllabus_week", "topic"):
            if week in weeks:
                busy.add(week)
            elif not week and journal_topics.normalize_topic(title) == key:
                busy.add(first)  # bağsız köhnə dərs başlığın İLK sətrinə sayılır (``lesson_row_matcher``)
        return busy

    return journal_topics.resolve_syllabus_week(
        offering, topic, current=current, kind=kind, taken=taken if kind else None
    )


#: Dövr bitibsə üst hədd: bu gündən bir tədris ili irəli (sağlamlıq qapısı).
MAX_FUTURE_LESSON_DAYS = 365


def ensure_date_within_period(offering, parsed) -> None:
    """Dərs tarixinin ÜST həddi (QA 2026-09-05 P2-11).

    Əvvəl yalnız keçmiş tarix yoxlanılırdı — 2099-cu ilə dərs açmaq mümkün idi
    və başlıqdakı «keçirilmiş saat» hesabı pozulurdu.

    * Dövr HƏLƏ BİTMƏYİBSƏ üst hədd dövrün ``end_date``-idir.
    * Dövr artıq bitibsə (köhnə jurnala sonradan qeyd aparmaq normal axındır —
      semestr kilidləri onsuz da ayrıca işləyir) hədd bu gündən bir il irəlidir.

    RİM/superuser override-i (``allow_past``) bu qapını da keçir.
    """
    from apps.registrar.intensive import lesson_date_error as intensive_date_error

    error = intensive_date_error(offering, parsed)  # intensiv kurs: yalnız öz tarix aralığı (sahib 2026-10-25)
    if error:
        raise LessonRuleError(error)
    # `end_date` obyektdə hələ sətir ola bilər (yeni yaradılmış, refresh olunmamış dövr).
    end_date = _coerce_date(getattr(getattr(offering, "period", None), "end_date", None))
    today = timezone.localdate()
    if end_date and end_date >= today:
        if parsed > end_date:
            raise LessonRuleError(f"Dərs tarixi dövrün sonundan ({end_date:%d.%m.%Y}) sonra ola bilməz.")
        return
    if parsed > today + timedelta(days=MAX_FUTURE_LESSON_DAYS):
        raise LessonRuleError("Dərs tarixi bir ildən artıq irəlidə ola bilməz.")


def ensure_not_before_period(offering, parsed) -> None:
    """Sahib 2026-11-08: «ayın 15-dən tez jurnala nə isə yazıla bilməz» — dərs tarixi dövrün başlanğıcından əvvəl
    OLA BİLMƏZ; RİM / superuser override-i (``allow_past``) və tam redaktə rejimi də bu həddi keçmir."""
    start = _coerce_date(getattr(getattr(offering, "period", None), "start_date", None))
    if start and parsed < start:
        raise LessonRuleError(f"Dərs tarixi semestrin başlanğıcından ({start:%d.%m.%Y}) əvvəl ola bilməz.")


def _ensure_full_edit_date(offering, parsed) -> None:
    from apps.registrar.journal_full_edit import date_error

    error = date_error(offering, parsed)
    if error:
        raise LessonRuleError(error)


@transaction.atomic
def create_lesson(
    *,
    offering,
    date,
    kind=LessonKind.LECTURE,
    topic="",
    hours=None,
    start_time=None,
    end_time=None,
    created_by=None,
    instructor=None,
    room=None,
    allow_past=False,
    slot=None,
    off_schedule_reason="",
    full_edit=False,
    lab_group=None,
    seminar_group=None,
    passive=False,
    syllabus_week=None,
):
    """Add a held session. ``syllabus_week`` — modalda seçilmiş TƏKRAR başlıqlı plan sətri
    (``journal_topics.posted_topic_week``); başlığı mövzu ilə uyğun gəlmirsə nəzərə alınmır. ``instructor`` bu dərsin müəllimi (boşdursa açılışınkı);
    ``passive`` — «Passiv» dərs (saat hesabına düşmür, sahib 2026-11-14; :mod:`apps.registrar.passive_lessons`);
    ``room`` dərsin otağı (opsional — köhnə dərslərdə yoxdur);
    ``allow_past`` İKT rəhbəri/seed/backfill üçün keçmiş tarixi (gecikmiş yazı həddini də) keçir.

    ``slot`` — cədvəl slotu yolu: «Aktivləşdir» (UNEC P1-1, bax ``journal_activation``) və slotdan
    doldurulmuş «Yeni dərs» modalı (gizli ``slot_id``, bax ``journal_lesson_prefill``): saat və
    növ HƏMİŞƏ slotdan, otaq / müəllim / akademik saat açıq verilməyibsə slotdan köçürülür;
    slot bu açılışın olmalı və həmin TARİXDƏ keçirilməlidir. Qalan bütün qaydalar (kilid,
    sillabus qapısı, keçmiş tarix, dövr sərhədi, dublikat) dəyişmədən tətbiq olunur.
    ``off_schedule_reason`` — cədvəldən kənar dərsin səbəbi; yazılırsa audit izinə də düşür.
    ``full_edit`` — «Data bərpası» rejimi (``journal_full_edit``; çağıran səbəbi yoxlayıb auditə yazır): bağlı
    jurnal və yazma pəncərəsi keçilir, tarix yalnız semestr aralığında və gələcəkdə olmayaraq yoxlanır.
    ``lab_group`` — yalnız lab dərsində: dərs bu laboratoriya qrupunundur (:mod:`apps.registrar.lab_groups`);
    məcburiliyi «Yeni dərs» qatı yoxlayır, burada yalnız düzgünlüyü.
    ``seminar_group`` — yalnız seminar dərsində: dərs bu seminar alt qrupunundur (:mod:`apps.registrar.seminar_groups`,
    sahib 2026-11-07); boş = bütün qrup."""
    if journal_is_locked(offering) and not full_edit:
        raise LessonRuleError("Jurnal kilidlidir — dərs əlavə etmək olmaz.")
    # README §8/2 — «jurnal təsdiqlənmiş sillabus olmadan bloklanır».  Qayda
    # ORG SİYASƏTİDİR və default SÖNDÜRÜLÜDÜR (köçürülmüş data qorunur);
    # açıq olduqda `SyllabusGateError` (səbəb kodu ilə) atılır.
    from apps.registrar import journal_policy

    journal_policy.ensure_lesson_allowed(offering)
    parsed = _coerce_date(date)
    if parsed is None:
        raise LessonRuleError("Dərs tarixi düzgün deyil.")
    ensure_not_before_period(offering, parsed)
    if full_edit:
        _ensure_full_edit_date(offering, parsed)
    elif not allow_past:
        # Yazma pəncərəsi (``journal.late_entry_days``, defolt 7 gün geriyə; «Sistem tənzimləmələri»ndə keçmiş
        # tarixli dərs başlanğıcı yandırılıbsa o tarixdən; gələcək tarix olmaz).
        error = journal_edit_windows.lesson_date_error(parsed)
        if error:
            raise LessonRuleError(error)
        ensure_date_within_period(offering, parsed)
    if slot is not None:
        from apps.registrar import journal_activation

        fields = journal_activation.slot_lesson_fields(
            offering, slot, parsed, last_instructor={} if instructor is not None else None
        )
        kind, start_time, end_time = fields["kind"], fields["start_time"], fields["end_time"]
        room = room if room is not None else fields["room"]
        instructor = instructor or fields["instructor"]
        hours = hours or fields["hours"]
    new_hours = hours or DEFAULT_LESSON_HOURS
    # L-3 (2026-09-25): «yoxla → yarat» yarışı — iki redaktor (müəllim + İKT) eyni slotu eyni anda
    # aktivləşdirəndə dublikat sütun yaranırdı. Açılış sətri kilidlənir: EYNİ açılışa dərs yaratma
    # seriyalaşır, dublikat yoxlaması kilid altında gedir (başqa açılışlar gözləmir).
    CourseOffering.objects.select_for_update().filter(pk=offering.pk).values_list("pk", flat=True).first()
    from .journal_slot_selection import creation_collision
    from .lesson_share_scope import has_slot_collision

    instructor_id = getattr(instructor, "pk", None) or offering.instructor_id
    if start_time and has_slot_collision(
        offering=offering,
        date=parsed,
        start_time=start_time,
        instructor_id=instructor_id,
        kind=kind,
        lab_group=lab_group,
        seminar_group=seminar_group,
        hours=new_hours,
    ):
        existing, warning = creation_collision(
            offering,
            created_by,
            slot=slot,
            date=parsed,
            start_time=start_time,
            end_time=end_time,
            kind=kind,
            instructor_id=instructor_id,
            hours=new_hours,
            room_id=getattr(room, "pk", None),
            lab_group=lab_group,
            seminar_group=seminar_group,
            passive=passive,
        )
        raise SlotTakenError(warning or _slot_taken_message(parsed, start_time), existing)
    from .language_cohort_journal import validate_lesson
    from .passive_lessons import available, not_available_message

    if passive and not available(offering):
        raise LessonRuleError(not_available_message())
    validate_lesson(offering=offering, kind=kind, hours=new_hours)
    _validate_lab_group(offering, kind=kind, lab_group=lab_group)
    _validate_seminar_group(offering, kind=kind, seminar_group=seminar_group)
    ensure_assessment_scheme(offering=offering)
    topic = clean_topic(topic)
    lesson = Lesson.objects.create(
        organization=offering.organization,
        offering=offering,
        date=parsed,
        kind=kind,
        topic=topic,
        # Plandan seçilmiş (və ya plan başlığı ilə DƏQİQ eyni yazılmış) mövzu sillabus sətrinə bağlanır.
        syllabus_week=_syllabus_week_for(offering, topic, current=syllabus_week, kind=kind),
        hours=new_hours,
        start_time=start_time,
        end_time=end_time,
        created_by=created_by,
        instructor=instructor or offering.instructor,
        room=room,
        # «Cədvəldən kənar» işarəsi söndürülüdə (sahib 2026-11-14) səbəb yazılmır — heç kimə düşmür.
        off_schedule_reason=(
            (off_schedule_reason or "").strip()[:255] if academic_rules.off_schedule_flag_enabled() else ""
        ),
        lab_group=lab_group,
        seminar_group=seminar_group,
        is_passive=bool(passive),
    )
    if lesson.off_schedule_reason:
        # «Dəyişiklik tarixçəsi» panelində və audit hesabatlarında görünsün (kim, nə vaxt, niyə).
        grade_audit.log_grade_changes(
            offering=offering,
            by_user=created_by,
            kind="mark",
            changes=[
                {
                    "student": "—",
                    "item": f"{lesson.date} · {lesson.get_kind_display()}",
                    "old": "—",
                    "new": f"cədvəldən kənar dərs açıldı — {lesson.off_schedule_reason}",
                }
            ],
        )
    return lesson


@transaction.atomic
def update_lesson(
    *,
    lesson,
    date=None,
    kind=None,
    topic=None,
    hours=None,
    start_time=None,
    end_time=None,
    instructor=None,
    room=UNSET,
    allow_past=False,
    allow_locked=False,
    by_user=None,
    audit=True,
    full_edit=False,
    lab_group=UNSET,
    seminar_group=UNSET,
    passive=UNSET,
    syllabus_week=None,
) -> bool:
    """Səhv açılmış dərsi düzəlt (``lesson_edit_window`` içində, defolt 120 dəqiqə). ``allow_locked``/``allow_past``
    pəncərəni + keçmiş-tarixi keçir (İKT/superuser); yayımlanmış jurnal yenə kilidli.

    Audit 2026-09-28 J-02: ``create_lesson`` ilə EYNİ qaydalar — saat 1..``MAX_LESSON_HOURS`` (dəyişəndə)
    və fənnin saat həddi (``hours_cap_error``), eyni gün + eyni başlanğıc saatında ikinci
    dərs yoxdur (açılış sətri kilidi altında); tarix/saat/növ dəyişikliyi qiymət audit
    izinə yazılır (``by_user``; öz auditini yazan sənədli düzəliş yolları ``audit=False``
    ötürür). Əvvəl ``hours=0`` qayıb saatını silir, dublikat slot
    yaranır və heç bir iz qalmırdı."""
    if not full_edit and (journal_is_locked(lesson.offering) or (not can_edit_lesson(lesson) and not allow_locked)):
        return False  # ``full_edit`` — «Data bərpası»: bağlı jurnal + pəncərə keçilir, tarix semestr aralığında
    offering = lesson.offering
    # «yoxla → yaz» yarışı: create_lesson ilə eyni kilid (açılış sətri) — dublikat yoxlaması seriyalaşır.
    CourseOffering.objects.select_for_update().filter(pk=offering.pk).values_list("pk", flat=True).first()
    before = {"date": lesson.date, "hours": lesson.hours, "kind": lesson.kind, "is_passive": lesson.is_passive}
    fields = []
    if passive is not UNSET and bool(passive) != lesson.is_passive:
        from .passive_lessons import ensure_can_switch

        ensure_can_switch(lesson, bool(passive))  # qeydli dərs passiv olmur; adi dərsə qayıdış saat həddindən keçir
        lesson.is_passive = bool(passive)
        fields.append("is_passive")
    if date is not None:
        parsed = _coerce_date(date)
        if parsed is None:
            raise LessonRuleError("Dərs tarixi düzgün deyil.")
        ensure_not_before_period(lesson.offering, parsed)
        if full_edit:
            _ensure_full_edit_date(lesson.offering, parsed)
        elif not allow_past:
            error = journal_edit_windows.lesson_date_error(parsed)
            if error:
                raise LessonRuleError(error)
            ensure_date_within_period(lesson.offering, parsed)
        lesson.date = parsed
        fields.append("date")
    if kind is not None and kind in dict(LessonKind.choices):
        lesson.kind = kind
        fields.append("kind")
    if topic is not None:
        new_topic = clean_topic(topic)
        if new_topic != lesson.topic or (syllabus_week and syllabus_week != lesson.syllabus_week):
            # Mövzu DƏYİŞİBSƏ (və ya modalda təkrar başlığın BAŞQA sətri seçilibsə — MR-000377) bağ yenidən həll
            # olunur (eyni başlıqlı cari sətir saxlanılır); mövzu dəyişməyibsə köçürülmüş dərsin ``syllabus_week``
            # bağına toxunulmur (mövzusuz dərsin saatı düzələndə itməsin).
            lesson.syllabus_week = _syllabus_week_for(
                offering,
                new_topic,
                current=syllabus_week or lesson.syllabus_week,
                kind=lesson.kind,
                exclude=lesson.pk,
            )
            fields.append("syllabus_week")
        lesson.topic = new_topic
        fields.append("topic")
    if hours is not None or (passive is not UNSET and "is_passive" in fields and not lesson.is_passive):
        lesson.hours = _validated_hours(offering, lesson, lesson.hours if hours is None else hours, before=before)
        fields.append("hours")
    if start_time is not None:
        lesson.start_time = start_time or None
        fields.append("start_time")
    if end_time is not None:
        lesson.end_time = end_time or None
        fields.append("end_time")
    if instructor is not None:
        lesson.instructor = instructor
        fields.append("instructor")
    # Otaq TƏMİZLƏNƏ də bilər (None = "otaq seçilməyib"), ona görə "verilməyib"
    # halı ayrıca sentinel ilə fərqləndirilir — None-u "dəyişmə" saymırıq.
    if room is not UNSET:
        lesson.room = room
        fields.append("room")
    if lab_group is not UNSET and lab_group != lesson.lab_group:
        # Modal qrupu HƏR redaktədə göndərir; dəyişməyibsə yoxlanmır — tələbə başqa qrupa köçürülübsə köhnə
        # dərsdəki qeydi «başqa qrupun qeydi» sayılıb mövzu redaktəsini bağlamasın (sahib 2026-11-07).
        lesson.lab_group = lab_group
        fields.append("lab_group")
    if lesson.lab_group is not None and lesson.kind != LessonKind.LAB and "kind" in fields:
        lesson.lab_group = None  # növ lab-dan dəyişibsə qrup bağı düşür (qrup yalnız lab dərsinə aiddir)
        fields.append("lab_group")
    if seminar_group is not UNSET and seminar_group != lesson.seminar_group:
        lesson.seminar_group = seminar_group
        fields.append("seminar_group")
    if lesson.seminar_group is not None and lesson.kind != LessonKind.SEMINAR and "kind" in fields:
        lesson.seminar_group = None  # növ seminardan dəyişibsə alt qrup bağı düşür
        fields.append("seminar_group")
    if lesson.start_time and (
        {"date", "start_time", "instructor", "kind", "lab_group", "seminar_group", "hours"} & set(fields)
    ):
        from .lesson_share_scope import has_slot_collision

        CourseOffering.objects.select_for_update().get(pk=offering.pk)
        if has_slot_collision(
            offering=offering,
            date=lesson.date,
            start_time=lesson.start_time,
            instructor_id=lesson.instructor_id,
            kind=lesson.kind,
            exclude=lesson.pk,
            lab_group=lesson.lab_group,
            seminar_group=lesson.seminar_group,
            hours=lesson.hours,
        ):
            raise SlotTakenError(_slot_taken_message(lesson.date, lesson.start_time))
    if fields:
        from .language_cohort_journal import validate_lesson

        validate_lesson(offering=offering, kind=lesson.kind, hours=lesson.hours, exclude_id=lesson.pk)
        if "lab_group" in fields:
            _validate_lab_group(offering, kind=lesson.kind, lab_group=lesson.lab_group, lesson=lesson)
        if "seminar_group" in fields:
            _validate_seminar_group(offering, kind=lesson.kind, seminar_group=lesson.seminar_group, lesson=lesson)
        lesson.save(update_fields=sorted(set(fields)))
        if "hours" in fields and before["hours"] != lesson.hours:
            # Saat dəyişibsə qayıb saatı (25 % buraxılış həddi) bu dərsin işarələri üzrə yenidən hesablanır.
            from .gradebook_marks import recompute_absence_hours_many

            marks = LessonMark.objects.filter(lesson=lesson).select_related("enrollment")
            recompute_absence_hours_many([mark.enrollment for mark in marks])
        if audit:
            _audit_lesson_update(offering, lesson, before, by_user)
        if lesson.off_schedule_reason:
            # 2026-11-03: «cədvəldən kənar» işarəsi yaradılanda qoyulur — dərs indi cədvələ uyğundursa təmizlənir.
            from .off_schedule_flags import reevaluate_lesson

            reevaluate_lesson(lesson, by_user=by_user)
    return True


def _slot_taken_message(day, start_time) -> str:
    """Eyni jurnalda eyni gün + saat — nə edilməli olduğu açıq (sahib 2026-11-11 / 2026-11-15, patok).

    «Yeni dərs» bu xətadan sonra jurnalı HƏMİN dərsin sütununda açır (``journal_detail_posts``) — müəllim xanaları
    oraya yazır (köçürülmüş və ya əvvəl açılmış dərs görünən pəncərədən kənarda ola bilərdi, MR-000125)."""
    return pgettext(
        _CTX,
        "Bu jurnalda %(date)s, saat %(time)s üçün dərs artıq var — qeydləri həmin dərsin sütununa yazın. "
        "Patok dərsində hər qrupun dərsi öz jurnalına yazılır; alt qrupların (Lab / seminar) dərsi üçün alt "
        "qrupu seçin.",
    ) % {
        "date": day.strftime("%d.%m.%Y") if hasattr(day, "strftime") else str(day),
        "time": start_time.strftime("%H:%M") if hasattr(start_time, "strftime") else str(start_time)[:5],
    }


def _validate_lab_group(offering, *, kind, lab_group, lesson=None) -> None:
    """Lab qrupu düzgündür; mövcud dərsin qrupu dəyişirsə başqa qrupun tələbəsinə yazılmış xana olmamalıdır."""
    from . import lab_groups

    try:
        lab_groups.validate(offering, kind=kind, lab_group=lab_group)
    except lab_groups.LabGroupError as exc:
        raise LessonRuleError(str(exc)) from exc
    if lesson is not None and lab_group is not None:
        foreign = LessonMark.objects.filter(lesson=lesson).exclude(enrollment__lab_group=lab_group)
        if foreign.exists():
            raise LessonRuleError(
                pgettext(
                    "registrar.lab_groups",
                    "Bu dərsdə başqa laboratoriya qrupunun tələbələrinə qeyd yazılıb — qrupu dəyişmək olmaz.",
                )
            )


def _validate_seminar_group(offering, *, kind, seminar_group, lesson=None) -> None:
    """Seminar alt qrupu düzgündür; mövcud dərsin alt qrupu dəyişirsə başqa alt qrupun tələbəsinə xana olmamalıdır."""
    from . import seminar_groups

    try:
        seminar_groups.validate(offering, kind=kind, seminar_group=seminar_group)
    except seminar_groups.SeminarGroupError as exc:
        raise LessonRuleError(str(exc)) from exc
    if lesson is not None and seminar_group is not None:
        foreign = LessonMark.objects.filter(lesson=lesson).exclude(enrollment__seminar_group=seminar_group)
        if foreign.exists():
            raise LessonRuleError(
                pgettext(
                    "registrar.seminar_groups",
                    "Bu dərsdə başqa alt qrupun tələbələrinə qeyd yazılıb — alt qrupu dəyişmək olmaz.",
                )
            )


def _validated_hours(offering, lesson, hours, *, before=None) -> int:
    """J-02: dərs saatı 1..``MAX_LESSON_HOURS`` (2 — sahib 2026-11-15) tam ədəddir və fənnin saat həddini keçmir.

    Saatı DƏYİŞMƏYƏN redaktə yoxlanmır — köhnə 3–4 saatlıq dərsin mövzusu / tipi düzəldiləndə xəta olmur.
    Passiv dərs həddə düşmür (yoxlanmır); passivdən adi dərsə qayıdanda bütün saatı həddə əlavə olunur."""
    from apps.registrar.journal_activation import MAX_LESSON_HOURS, hours_cap_error
    from apps.registrar.journal_lesson_prefill import hours_range_message

    try:
        value = int(hours)
    except (TypeError, ValueError):
        raise LessonRuleError(pgettext(_CTX, "Dərs saatı müsbət tam ədəd olmalıdır."))
    was_passive = bool((before or {}).get("is_passive", lesson.is_passive))
    if value == lesson.hours and (lesson.is_passive or not was_passive):
        return value  # dəyişməyib (köhnə dərsin saatı tavandan böyük olsa belə toxunulmur)
    if value < 1 or value > MAX_LESSON_HOURS:
        raise LessonRuleError(hours_range_message())
    extra = value - (0 if was_passive else int((before or {}).get("hours", lesson.hours) or 0))
    if extra > 0 and not lesson.is_passive:
        error = hours_cap_error(offering, extra, lab_group=lesson.lab_group, seminar_group=lesson.seminar_group)
        if error:
            raise LessonRuleError(error)
    return value


def _audit_lesson_update(offering, lesson, before, by_user):
    """J-02: tarix / saat / növ dəyişikliyi «Dəyişiklik tarixçəsi»nə düşür (qayıb həddinə təsir edir)."""
    labels = dict(LessonKind.choices)
    after = {"date": lesson.date, "hours": lesson.hours, "kind": lesson.kind, "is_passive": lesson.is_passive}
    item = f"{lesson.date} · {lesson.get_kind_display()}"
    changes = []
    for field, label in (("date", "tarix"), ("hours", "saat"), ("kind", "növ"), ("is_passive", "passiv")):
        old, new = before.get(field), after[field]
        if old == new:
            continue
        if field == "kind":
            old, new = labels.get(old, old), labels.get(new, new)
        elif field == "is_passive":
            old, new = ("passiv" if old else "adi"), ("passiv" if new else "adi")
        changes.append({"student": "—", "item": f"{item} · dərs {label}", "old": str(old), "new": str(new)})
    if changes:
        grade_audit.log_grade_changes(offering=offering, by_user=by_user, kind="mark", changes=changes)


@transaction.atomic
def delete_lesson(*, lesson, by_user=None, allow_locked=False, full_edit=False) -> bool:
    """Səhv açılmış dərsi sil (``lesson_edit_window`` içində; ``allow_locked`` İKT/superuser üçün keçir).
    İşarələr kaskadla silinir; əməliyyat audit tarixçəsinə düşür."""
    if not full_edit and (journal_is_locked(lesson.offering) or (not can_edit_lesson(lesson) and not allow_locked)):
        return False  # ``full_edit`` — «Data bərpası» (səbəb + xanaların köhnə dəyəri: journal_full_edit.delete_lesson)
    offering = lesson.offering
    label = f"{lesson.date} · {lesson.get_kind_display()}"
    touched = [m.enrollment for m in LessonMark.objects.filter(lesson=lesson).select_related("enrollment")]
    passive_autofill.delete_lesson_row(lesson)  # sahib 2026-12-05: + rəsmi saata qədər passiv balans (commit-dən sonra)
    for enrollment in touched:
        recompute_absence_hours(enrollment=enrollment)
    grade_audit.log_grade_changes(
        offering=offering,
        by_user=by_user,
        kind="mark",
        changes=[{"student": "—", "item": label, "old": "dərs sütunu", "new": "silindi"}],
    )
    return True


# Köhnə ad — mövcud çağırışlar üçün (yalnız tarix dəyişən variant).
def update_lesson_date(*, lesson, date) -> bool:
    try:
        return update_lesson(lesson=lesson, date=date)
    except LessonRuleError:
        return False
