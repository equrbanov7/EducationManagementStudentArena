"""Dərs növü üzrə fənnin saat həddi + «balı olan dərs mühazirə olmur» (sahib 2026-12-11).

Sahib (öz sözləri ilə): fənnin seminarı 30 saatdırsa, müəllim 32-ci saatı əlavə edəndə sistem xəta versin, bildiriş
gəlsin ki, seminar üzrə dərs saatını doldurmusunuz; keçənlər heç — bundan sonra kimsə əlavə olaraq nə isə əlavə
edəndə desin ki, bu fənn üzrə 30 saat dərs nəzərdə tutulub; səliqəli, aydın, izahlı olsun ki, müəllim başa düşsün.

QAYDA (bir qapı — :func:`apps.registrar.gradebook_lessons.create_lesson` / ``update_lesson``; müəllim modalı, RİM,
«Aktivləşdir», cədvəldən toplu yaradılma, ortaq jurnal — hamısı oradan keçir):

* PLAN — növ üzrə fənnin BİR QRUP üçün saatı (:func:`.plan_hours.plan_hours_for_offering`: «Dərs yükü» sətrinin rəsmi
  saatı ``official_*`` üstündür, sonra dil kohortu, ixtisasın planı, yük payı). Fənnin heç bir növ planı yoxdursa —
  hədd yoxdur. MR-001747 (2026-12-17): yükü «mühazirə + laboratoriya» olan (seminarı olmayan) fənndə «Seminar»
  dərsi yaradılmır və növ ona dəyişdirilmir — səhv növ jurnalda boş seminar bölməsi açıb balı ikiyə bölürdü.
* SAYILAN — həmin növün passiv OLMAYAN dərslərinin TƏLƏBƏ BAŞINA saatı (alt qruplar paralel —
  :func:`.lab_groups.per_student_hours`; jurnalın ümumi həddi ilə eyni sayma). «Passiv» dərs (əl ilə və gecəki avto-
  doldurma) həddə düşmür və yoxlanmır — avto-doldurma rəsmi saata qədər yalnız passiv dərs yaradır.
* Həmkarlı jurnal (MR-000981 / MR-000879: iki müəllim bir jurnalda hər biri öz payını keçir) — DƏRSİN müəlliminin
  öz planı və öz dərsləri (``journal_teaching_heading`` ilə eyni tərif); əməli kimin etdiyindən (müəllim, RİM
  düzəlişi, İKT) asılı deyil.
* YALNIZ YENİ ARTIM bloklanır: yeni dərs, növü dəyişən dərs, saatı artan dərs, passivdən adi dərsə qayıdış. Artıq
  plandan çox yazılmış köhnə dərslərə toxunulmur — mövzu / tarix / otaq düzəlişi xətasız keçir.
* Açar: ``journal.kind_hours_cap`` (:func:`core.academic_rules.kind_hours_cap_enabled`, defolt yanılı).

MR-1411 (2026-12-11): balı olan seminar / lab dərsinin növünü mühazirəyə dəyişmək olmaz (mühazirədə bal yoxdur —
ballar «mühazirəyə» düşüb görünməz qalırdı). RİM daxil, açardan asılı deyil.
"""

from __future__ import annotations

from django.utils.translation import pgettext

from core import academic_rules

from .models import Lesson, LessonKind, LessonMark

_CTX = "registrar.lesson_hours_cap"
KINDS = ("lecture", "seminar", "lab")
PAIR_HOURS = 2


def _rule_error(message):
    from .gradebook import LessonRuleError

    return LessonRuleError(message)


_MEMO = "_ems_kind_plan_hours"


def planned_kind_hours(offering) -> dict:
    """Növ üzrə fənnin bir qrup üçün saatı ``{növ: saat}`` (yalnız > 0). Açılış obyektində keşlənir (bir sorğu
    dövrü — jurnal başlığının çipləri, modal göstəricisi və hədd eyni hesabı paylaşır)."""
    memo = getattr(offering, _MEMO, None)
    if memo is not None:
        return dict(memo)
    from .plan_hours import plan_hours_for_offering

    plan = plan_hours_for_offering(offering) or {}
    memo = {kind: int(plan.get(kind) or 0) for kind in KINDS if int(plan.get(kind) or 0) > 0}
    setattr(offering, _MEMO, memo)
    return dict(memo)


def _lessons(offering, *, exclude=None):
    rows = Lesson.objects.filter(organization_id=offering.organization_id, offering=offering, is_passive=False)
    if exclude is not None:
        rows = rows.exclude(pk=exclude)
    return list(rows.only("kind", "hours", "lab_group", "seminar_group", "is_passive", "instructor_id"))


def _scope(offering, kind, teacher, lessons):
    """``(plan, növün sayılan dərsləri)`` — həmkarlı jurnalda müəllimin öz payı, əks halda fənnin planı."""
    teacher_id = getattr(teacher, "pk", None)
    # Həmkar yalnız jurnalda BAŞQA müəllimin bu növdə dərsi varsa ola bilər — əks halda plan sorğusu lazım deyil.
    if teacher_id is not None and any(
        lesson.kind == kind and lesson.instructor_id not in (None, teacher_id) for lesson in lessons
    ):
        from .journal_teaching_heading import _co_teacher_kinds, _without_co_teachers, current_plan, share_rows

        own = current_plan(offering, teacher)
        if int(own.get(kind) or 0) > 0:
            mine = [lesson for lesson in lessons if lesson.kind in own]
            co_kinds = _co_teacher_kinds(offering, mine, own, teacher)
            if co_kinds:
                kept = _without_co_teachers(mine, co_kinds, share_rows(offering, teacher))
                return int(own[kind]), [lesson for lesson in kept if lesson.kind == kind]
    return planned_kind_hours(offering).get(kind, 0), [lesson for lesson in lessons if lesson.kind == kind]


def _per_student(lessons, **extra) -> int:
    from .lab_groups import per_student_hours

    return per_student_hours(lessons, **extra)


def _label(offering, kind) -> str:
    from .practical_label import kind_choices

    return str(dict(kind_choices(offering)).get(kind, kind))


def _lessons_phrase(planned: int) -> str:
    pairs, rest = divmod(planned, PAIR_HOURS)
    if rest and pairs:
        return pgettext(_CTX, "%(n)s dərs × 2 saat + 1 saat") % {"n": pairs}
    if rest:
        return pgettext(_CTX, "1 dərs × 1 saat")
    return pgettext(_CTX, "%(n)s dərs × 2 saat") % {"n": pairs}


def _lessons_left(hours: int) -> int:
    return (hours + PAIR_HOURS - 1) // PAIR_HOURS


def cap_message(offering, kind, *, planned, used, hours, changing=False) -> str:
    """Müəllimə izah: plan, yazılmış və qalan saat, nə etməli. Texniki termin yoxdur."""
    label = _label(offering, kind)
    data = {
        "label": label,
        "planned": planned,
        "used": used,
        "left": max(0, planned - used),
        "over": max(0, used - planned),
        "hours": hours,
        "lessons": _lessons_phrase(planned),
    }
    head = (
        pgettext(_CTX, "Bu fənn üzrə «%(label)s» dərsləri üçün %(planned)s saat nəzərdə tutulub (%(lessons)s).") % data
    )
    if used > planned:
        state = pgettext(_CTX, "Jurnalda bu növ üzrə artıq %(used)s saat yazılıb — plandan %(over)s saat çox.") % data
    elif used >= planned:
        state = pgettext(_CTX, "Bu saatların hamısı artıq jurnala yazılıb (%(used)s / %(planned)s).") % data
    else:
        state = (
            pgettext(
                _CTX,
                "Jurnala %(used)s saat yazılıb, yalnız %(left)s saat qalıb — %(hours)s saatlıq dərs bu həddi keçir. "
                "%(left)s saatlıq dərs seçin.",
            )
            % data
        )
    if changing:
        action = pgettext(_CTX, "Ona görə dərsin növünü və ya saatını belə dəyişmək olmaz.")
    else:
        action = pgettext(_CTX, "Ona görə yeni «%(label)s» dərsi əlavə etmək olmaz.") % data
    tail = pgettext(
        _CTX,
        "Səhv yazılmış dərs varsa (məsələn, növü səhv seçilib və ya dərs iki dəfə yazılıb), onu düzəldin və ya silin.",
    )
    return " ".join((head, state, action, tail))


def _kind_list(offering, kinds) -> str:
    return ", ".join(f"«{_label(offering, kind)}»" for kind in KINDS if kind in kinds)


def unplanned_message(offering, kind, *, changing=False) -> str:
    """MR-001747: fənnin planında bu növ yoxdur (digər növlər var) — müəllimə aydın izah."""
    data = {"label": _label(offering, kind), "kinds": _kind_list(offering, planned_kind_hours(offering))}
    head = (
        pgettext(
            _CTX,
            "Bu fənn üzrə «%(label)s» dərsi nəzərdə tutulmayıb — fənnin dərs yükündə yalnız %(kinds)s dərsləri var.",
        )
        % data
    )
    if changing:
        action = pgettext(_CTX, "Ona görə dərsin növünü «%(label)s» etmək olmaz.") % data
    else:
        action = pgettext(_CTX, "Ona görə yeni «%(label)s» dərsi əlavə etmək olmaz.") % data
    tail = pgettext(_CTX, "Dərsin növünü düzgün seçin.")
    return " ".join((head, action, tail))


def _unplanned(offering, kind) -> bool:
    """«Seminar» planda yoxdur, amma fənn laboratoriya ilə keçirilir (plan: laboratoriya var, seminar yox).

    Dar qayda: laboratoriya seminar saatına sayıla bilər (intensiv, praktiki) və mühazirə bal daşımır — ona görə
    yalnız balı ikiyə bölən hal (lab fənnində səhv «Seminar») bloklanır; planı olmayan jurnalda hədd yoxdur."""
    if kind != LessonKind.SEMINAR:
        return False
    plan = planned_kind_hours(offering)
    return LessonKind.LAB in plan and LessonKind.SEMINAR not in plan


def cap_error(offering, kind, hours, *, lab_group=None, seminar_group=None, teacher=None, lesson=None, before=None):
    """Xəta mətni və ya «». ``lesson`` + ``before`` — redaktə (dərsin özü çıxılır; dəyişiklik növün saatını
    ARTIRMIRSA — köhnə artıq saat olsa belə — xəta yoxdur)."""
    if kind not in KINDS or not academic_rules.kind_hours_cap_enabled():
        return ""
    others = _lessons(offering, exclude=getattr(lesson, "pk", None))
    planned, kind_lessons = _scope(offering, kind, teacher, others)
    if planned <= 0:
        if _unplanned(offering, kind) and not (before is not None and before.get("kind") == kind):
            return unplanned_message(offering, kind, changing=lesson is not None)
        return ""
    new_hours = int(hours or 0)
    after = _per_student(kind_lessons, extra_hours=new_hours, extra_group=lab_group, extra_seminar_group=seminar_group)
    if after <= planned:
        return ""
    current = _per_student(kind_lessons)
    if before is not None and before.get("kind") == kind and not before.get("is_passive"):
        previous = _per_student(
            kind_lessons,
            extra_hours=int(before.get("hours") or 0),
            extra_group=before.get("lab_group"),
            extra_seminar_group=before.get("seminar_group"),
        )
        if after <= previous:
            return ""
    return cap_message(offering, kind, planned=planned, used=current, hours=new_hours, changing=lesson is not None)


def ensure_create(offering, *, kind, hours, lab_group=None, seminar_group=None, teacher=None, passive=False):
    """``create_lesson`` qapısı: «Passiv» dərs yoxlanmır."""
    if passive:
        return
    error = cap_error(offering, kind, hours, lab_group=lab_group, seminar_group=seminar_group, teacher=teacher)
    if error:
        raise _rule_error(error)


def ensure_update(lesson, before, fields, *, cap=True):
    """``update_lesson`` qapısı (dəyişən sahələr ``fields`` yazılmazdan ƏVVƏL). Hədd yalnız növün saatı ARTA
    bilən dəyişiklikdə yoxlanır (növ, saat artımı, passivdən qayıdış, alt qrup); ``cap=False`` — düzəlişin geri
    alınması (əvvəlki vəziyyətin bərpası): yalnız «balı olan → mühazirə» qadağası qalır."""
    if "kind" in fields and before.get("kind") != lesson.kind:
        error = scored_kind_change_error(lesson, before.get("kind"), lesson.kind)
        if error:
            raise _rule_error(error)
    grew = (
        before.get("kind") != lesson.kind
        or int(lesson.hours or 0) > int(before.get("hours") or 0)
        or (before.get("is_passive") and not lesson.is_passive)
        or before.get("lab_group") != lesson.lab_group
        or before.get("seminar_group") != lesson.seminar_group
    )
    if not cap or lesson.is_passive or not grew:
        return
    from types import SimpleNamespace

    # Pay DƏRSİN müəllimi üzrədir (yalnız ``pk`` lazımdır — istifadəçi sətri yüklənmir).
    teacher = SimpleNamespace(pk=lesson.instructor_id) if lesson.instructor_id else None
    error = cap_error(
        lesson.offering,
        lesson.kind,
        lesson.hours,
        lab_group=lesson.lab_group,
        seminar_group=lesson.seminar_group,
        teacher=teacher,
        lesson=lesson,
        before=before,
    )
    if error:
        raise _rule_error(error)


def slot_error(offering, slot, lesson_teacher=None, cap_teacher=None) -> str:
    """«Aktivləşdir» (cədvəl slotundan bu günün dərsi): əvvəl növ üzrə izahlı hədd (dərsin müəlliminin payı), sonra
    jurnalın ümumi həddi (``cap_teacher`` — köhnə qayda: dərs aktorun öz adınadırsa aktor)."""
    from .journal_activation import hours_cap_error, lesson_hours_for_slot, slot_kind

    hours = lesson_hours_for_slot(slot)
    kind_error = cap_error(offering, slot_kind(slot), hours, teacher=lesson_teacher or offering.instructor)
    return kind_error or hours_cap_error(offering, hours, teacher=cap_teacher)


def scored_kind_change_error(lesson, old_kind, new_kind) -> str:
    """MR-1411: balı olan seminar / lab dərsi mühazirəyə çevrilmir (mühazirədə bal yoxdur)."""
    if new_kind != LessonKind.LECTURE or old_kind == LessonKind.LECTURE or lesson.pk is None:
        return ""
    count = LessonMark.objects.filter(lesson_id=lesson.pk, score__isnull=False).count()
    if not count:
        return ""
    data = {"kind": _label(lesson.offering, old_kind), "n": count}
    return (
        pgettext(
            _CTX,
            "Bu dərsə artıq bal yazılıb (%(n)s tələbə) — onu mühazirəyə çevirmək olmaz (mühazirədə bal yekuna "
            "düşmür). Dərsin növü səhvdirsə, əvvəl balları düzgün «%(kind)s» dərsinə yazın və bu dərsdəki balları "
            "silin, sonra növü dəyişin.",
        )
        % data
    )


def modal_budgets(offering, kinds, *, teacher=None) -> list:
    """«Yeni dərs» modalı üçün növ üzrə göstərici: «Seminar: 28 / 30 saat keçilib — qalan 2 saat (1 dərs)»."""
    if not academic_rules.kind_hours_cap_enabled():
        return []
    lessons = _lessons(offering)
    rows = []
    for kind in kinds:
        if kind not in KINDS:
            continue
        planned, kind_lessons = _scope(offering, kind, teacher, lessons)
        if planned <= 0:
            if _unplanned(offering, kind):
                text = pgettext(
                    _CTX, "%(label)s: bu fənn üzrə nəzərdə tutulmayıb — bu növdə yeni dərs əlavə olunmur."
                ) % {"label": _label(offering, kind)}
                rows.append({"kind": kind, "text": text, "full": True})
            continue
        used = _per_student(kind_lessons)
        left = max(0, planned - used)
        data = {"label": _label(offering, kind), "used": used, "planned": planned, "left": left}
        if used > planned:
            data["over"] = used - planned
            text = (
                pgettext(
                    _CTX,
                    "%(label)s: %(used)s / %(planned)s saat keçilib — plandan %(over)s saat çox, yeni dərs əlavə olunmur.",
                )
                % data
            )
        elif not left:
            text = (
                pgettext(
                    _CTX, "%(label)s: %(used)s / %(planned)s saat keçilib — hamısı doldurulub, yeni dərs əlavə olunmur."
                )
                % data
            )
        else:
            data["lessons"] = _lessons_left(left)
            text = (
                pgettext(
                    _CTX, "%(label)s: %(used)s / %(planned)s saat keçilib — qalan %(left)s saat (%(lessons)s dərs)."
                )
                % data
            )
        rows.append({"kind": kind, "text": text, "full": used >= planned})
    return rows


def validated_hours(offering, lesson, hours, *, before=None) -> int:
    """J-02: dərs saatı 1..``MAX_LESSON_HOURS`` (2 — sahib 2026-11-15) tam ədəddir və fənnin ÜMUMİ saat həddini keçmir
    (növ üzrə hədd — :func:`ensure_update`). Saatı DƏYİŞMƏYƏN redaktə yoxlanmır — köhnə 3–4 saatlıq dərsin mövzusu /
    tipi düzəldiləndə xəta olmur. Passiv dərs həddə düşmür; passivdən adi dərsə qayıdanda bütün saatı həddə əlavə olunur.
    """
    from .journal_activation import MAX_LESSON_HOURS, hours_cap_error
    from .journal_lesson_prefill import hours_range_message

    try:
        value = int(hours)
    except (TypeError, ValueError):
        raise _rule_error(pgettext("registrar.journal_lessons", "Dərs saatı müsbət tam ədəd olmalıdır.")) from None
    was_passive = bool((before or {}).get("is_passive", lesson.is_passive))
    if value == lesson.hours and (lesson.is_passive or not was_passive):
        return value  # dəyişməyib (köhnə dərsin saatı tavandan böyük olsa belə toxunulmur)
    if value < 1 or value > MAX_LESSON_HOURS:
        raise _rule_error(hours_range_message())
    extra = value - (0 if was_passive else int((before or {}).get("hours", lesson.hours) or 0))
    if extra > 0 and not lesson.is_passive:
        error = hours_cap_error(offering, extra, lab_group=lesson.lab_group, seminar_group=lesson.seminar_group)
        if error:
            raise _rule_error(error)
    return value


__all__ = [
    "cap_error",
    "cap_message",
    "ensure_create",
    "ensure_update",
    "modal_budgets",
    "planned_kind_hours",
    "scored_kind_change_error",
    "slot_error",
    "unplanned_message",
    "validated_hours",
]
