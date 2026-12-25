"""«Yazılmamış qeydlər»in müəllimə görünən izahı və köhnəlmiş nüsxənin ayrılması (sahib 2026-12-25).

* :func:`outdated` — müəllim xanaya bal yazıb, sonra ÖZ əvvəlki qeydinin (məs. «i/e») köhnə nüsxəsi başqa vərəqdən /
  brauzerdən gəlib. Jurnaldakı bal düzgündür və qorunub: xana qırmızı olmur, nüsxə bağlı siyahıda («replaced») qalır.
* :func:`note` — qalan yazılmayan xanalar üçün sadə dillə «niyə» və «nə etməli»: müəllim qırmızını bal itkisi sanmasın.
"""

from __future__ import annotations

from django.utils.translation import pgettext, pgettext_lazy

_CTX = "registrar.journal_unwritten"
_NO_ACCESS = pgettext_lazy(_CTX, "Bu jurnala yazmaq icazəsi yoxdur")

_REASONS = {
    "reason_required": pgettext_lazy(_CTX, "Köhnə dərs üçün səbəb yazılmayıb"),
    "conflict": pgettext_lazy(_CTX, "Xana başqa vərəqdə və ya kompüterdə dəyişdirilib"),
    "locked": pgettext_lazy(_CTX, "Jurnal bağlıdır"),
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
    "http_500": pgettext_lazy(_CTX, "Səhifəni bağlamayın: qeyd avtomatik yenidən göndəriləcək."),
}


def reason_text(code, text="") -> str:
    if code in _REASONS and (code != "locked" or not text):
        return str(_REASONS[code])
    if code == "moved":  # journal_sheet: köhnə səhifədən göndəriş — qeyd səhifə yenilənəndə özü göndərilir
        return pgettext("registrar.journal_sheet", "Jurnal başqa yerdə açılıb")
    return text or pgettext(_CTX, "Qayda ilə yazılmayıb")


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
    return note(code, text)


def outdated(offering, kind, lost, typed, reasons, user) -> set:
    """``lost``-dan (``{xana: göndərilən dəyər}``) köhnəlmiş nüsxələr — jurnaldakı qeyd düzgündür, xana qırmızı olmur.

    * toqquşub, bazadakı qeydi HƏMİN müəllim ondan SONRA yazıb (yazılma vaxtı bilinmirsə — ``typed`` = indi — yox);
    * gələn dəyər balsız «i/e»dir, jurnalda isə həmin xanada BAL var: bal iştirakı onsuz da bildirir, «i/e» nüsxəsi
      heç nə əlavə etmir (sahib 2026-12-25: «bir xananın iki fərqli dəyəri görünməsin»)."""
    from .models import LessonMark

    ids = [item for item in lost if reasons(item) == "conflict"] if kind == "mark" else []
    if not ids:
        return set()
    rows = LessonMark.objects.filter(
        lesson__offering=offering,
        lesson_id__in={item[0] for item in ids},
        enrollment_id__in={item[1] for item in ids},
    ).values_list("lesson_id", "enrollment_id", "updated_at", "entered_by_id", "status", "score")
    old = set()
    for lesson, enrollment, at, author, status, score in rows:
        item = (lesson, enrollment)
        if item not in lost or reasons(item) != "conflict":
            continue
        if (author == user.pk and at > typed[item]) or (
            lost[item] == "present|" and status == "present" and score is not None
        ):
            old.add(item)
    return old


__all__ = ["listed_note", "note", "outdated", "reason_text"]
