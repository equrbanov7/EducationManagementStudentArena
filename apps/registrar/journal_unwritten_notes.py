"""«Yazılmamış qeydlər»in müəllimə görünən izahı və köhnəlmiş nüsxənin ayrılması (sahib 2026-12-25).

* :func:`outdated` — müəllim xanaya bal yazıb, sonra ÖZ əvvəlki qeydinin (məs. «i/e») köhnə nüsxəsi başqa vərəqdən /
  brauzerdən gəlib. Jurnaldakı bal düzgündür və qorunub: xana qırmızı olmur, nüsxə bağlı siyahıda («replaced») qalır.
* :func:`note` — qalan yazılmayan xanalar üçün sadə dillə «niyə» və «nə etməli»: müəllim qırmızını bal itkisi sanmasın.
"""

from __future__ import annotations

from django.utils.translation import pgettext, pgettext_lazy

_CTX = "registrar.journal_unwritten"
LESSON_DELETED = "lesson_deleted"
_NO_ACCESS = pgettext_lazy(_CTX, "Bu jurnala yazmaq icazəsi yoxdur")

_REASONS = {
    "reason_required": pgettext_lazy(_CTX, "Köhnə dərs üçün səbəb yazılmayıb"),
    "conflict": pgettext_lazy(_CTX, "Xana başqa vərəqdə və ya kompüterdə dəyişdirilib"),
    "locked": pgettext_lazy(_CTX, "Jurnal bağlıdır"),
    LESSON_DELETED: pgettext_lazy(_CTX, "Dərs silinib"),
    "http_403": _NO_ACCESS,
    "http_404": _NO_ACCESS,
    "http_500": pgettext_lazy(_CTX, "Server xətası"),
}
_ADVICE = {
    "reason_required": pgettext_lazy(_CTX, "Səbəbi yazıb yenidən yadda saxlayın."),
    "conflict": pgettext_lazy(
        _CTX,
        "Xanada görünən qeyd düzgündürsə, heç nə etmək lazım deyil. Düzgün deyilsə, qeydi yenidən yazın; xana "
        "bağlıdırsa, RİM-ə müraciət göndərin.",
    ),
    LESSON_DELETED: pgettext_lazy(_CTX, "Qeyd lazımdırsa, dərsi yenidən açıb qeydi orada yazın."),
    "http_500": pgettext_lazy(_CTX, "Səhifəni bağlamayın: qeyd avtomatik yenidən göndəriləcək."),
}


def reason_text(code, text="") -> str:
    if code in _REASONS and (code != "locked" or not text):
        return str(_REASONS[code])
    if code == "moved":  # journal_sheet: köhnə səhifədən göndəriş — qeyd səhifə yenilənəndə özü göndərilir
        return pgettext("registrar.journal_sheet", "Jurnal başqa yerdə açılıb")
    return text or pgettext(_CTX, "Qayda ilə yazılmayıb")


def listed_reason(code, text="") -> str:
    """Siyahıdakı sətrin səbəbi OXUYANIN dilində (QA 2026-12-26): ``reason_text`` yazılan anın dilində saxlanıb.

    Mətn elə bu dildədirsə (saatı və müddəti ilə) olduğu kimi qalır, başqa dildədirsə kilidin kodundan qurulur;
    kodu tanınmayan köhnə mətnə toxunulmur."""
    from . import journal_cell_locks as locks
    from . import journal_edit_windows as windows

    known = {*locks.TIMED_CODES, windows.LOCK_LEGACY, windows.LOCK_CORRECTED, windows.LOCK_ENTRY}
    if text and code in known | {windows.LOCK_UNSUPPORTED_SCORE} and text != windows.lock_message(code):
        start = locks._sentence(code, reason="@@", when="").split("@@")[0]  # «Bu xana kilidlənib: » — bu dildə
        if not text.startswith(start):
            return windows.lock_message(code)
    return reason_text(code, text)


def note(code, text="") -> str:
    """«Niyə yazılmayıb. Nə etməli.» — bir sətir mətn."""
    if code == "moved":
        from . import journal_sheet

        return text or journal_sheet.message()
    advice = _ADVICE.get(code) or pgettext(_CTX, "Qeydi dəyişmək lazımdırsa, RİM-ə müraciət göndərin.")
    return f"{reason_text(code, text).rstrip(' .')}. {advice}"


def listed_note(code, text="") -> str:
    """Siyahıdakı sətrin izahı TƏZƏ açılan səhifədə (QA 2026-12-25).

    ``moved`` sətrinin saxlanmış mətni köhnə səhifəyə deyilib («bu səhifə köhnədir — yeniləyin»); yenilənmiş səhifədə
    bu artıq doğru deyil. Burada səbəb qalır, məsləhət isə xananın indiki vəziyyətinə uyğundur (yeni mətn yoxdur —
    toqquşmanın məsləhəti). Qeyd bu brauzerin seyfindədirsə özü göndərilir və zolaq «yazılır» deyir (journal_savebar.js).
    """
    if code == "moved":
        return f"{reason_text(code).rstrip(' .')}. {_ADVICE['conflict']}"
    return note(code, listed_reason(code, text))


def deleted_lessons(targets) -> set:
    """Bu id-lərdən dərsi artıq heç bir jurnalda olmayanlar (başqa jurnala keçən dərs silinmiş sayılmır)."""
    from .models import Lesson

    targets = set(targets)
    return targets - set(Lesson.objects.filter(pk__in=targets).values_list("pk", flat=True)) if targets else set()


def labels(offering, kind, targets) -> tuple[dict, set]:
    """``({hədəf: «26.12.2026 · Seminar» / komponentin adı}, silinmiş dərslər)``.

    Silinmiş dərsin tarixi və növü silinmənin tarixçə sətrindən, orada id yoxdursa (2026-12-26-dan əvvəl silinib)
    bu dərsin əvvəl siyahıya düşmüş sətrindən götürülür."""
    from . import grade_audit
    from .models import AssessmentComponent, JournalUnwrittenCell, Lesson

    if kind != "mark":
        rows = AssessmentComponent.objects.filter(offering=offering, pk__in=targets)
        return {row.pk: str(row.name)[:120] for row in rows}, set()
    lessons = Lesson.objects.filter(offering=offering, pk__in=targets)
    names = {row.pk: f"{row.date:%d.%m.%Y} · {row.get_kind_display()}"[:120] for row in lessons}
    deleted = deleted_lessons(set(targets) - set(names))
    if deleted:
        listed = JournalUnwrittenCell.objects.filter(offering=offering, kind=kind, target_id__in=deleted)
        names.update(listed.exclude(target_label="").values_list("target_id", "target_label"))
        names.update(grade_audit.deleted_lesson_labels(offering, deleted))
    return names, deleted


def outdated(offering, kind, lost, typed, reasons, user) -> set:
    """``lost``-dan (``{xana: göndərilən dəyər}``) köhnəlmiş nüsxələr — jurnaldakı qeyd düzgündür, xana qırmızı olmur.

    * toqquşub, bazadakı qeydi HƏMİN müəllim ondan SONRA yazıb (yazılma vaxtı bilinmirsə — ``typed`` = indi — yox);
    * gələn dəyər balsız «i/e»dir, jurnalda isə həmin xanada BAL var: bal iştirakı onsuz da bildirir, «i/e» nüsxəsi
      heç nə əlavə etmir (sahib 2026-12-25: «bir xananın iki fərqli dəyəri görünməsin»)."""
    from .models import JournalCorrection, LessonMark

    ids = [item for item in lost if reasons(item) == "conflict"] if kind == "mark" else []
    if not ids:
        return set()
    rows = LessonMark.objects.filter(
        lesson__offering=offering,
        lesson_id__in={item[0] for item in ids},
        enrollment_id__in={item[1] for item in ids},
    ).values_list("lesson_id", "enrollment_id", "updated_at", "entered_by_id", "status", "score", "pk")
    rows = list(rows)
    # Rəsmi düzəliş xananın vaxtını yeniləyir, müəllifi isə müəllim qalır — bu, müəllimin «sonrakı qeydi» deyil.
    corrected = set(
        JournalCorrection.objects.filter(
            lesson_mark_id__in=[row[-1] for row in rows], reversal__isnull=True
        ).values_list("lesson_mark_id", flat=True)
        if rows
        else ()
    )
    old = set()
    for lesson, enrollment, at, author, status, score, pk in rows:
        item = (lesson, enrollment)
        if item not in lost or reasons(item) != "conflict":
            continue
        if (author == user.pk and at > typed[item] and pk not in corrected) or (
            lost[item] == "present|" and status == "present" and score is not None
        ):
            old.add(item)
    return old


__all__ = [
    "LESSON_DELETED",
    "deleted_lessons",
    "labels",
    "listed_note",
    "listed_reason",
    "note",
    "outdated",
    "reason_text",
]
