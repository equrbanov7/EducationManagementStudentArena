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
    return text or pgettext(_CTX, "Qayda ilə yazılmayıb")


def note(code, text="") -> str:
    """«Niyə yazılmayıb. Nə etməli.» — bir sətir mətn."""
    advice = _ADVICE.get(code) or pgettext(_CTX, "Qeydi dəyişmək lazımdırsa, RİM-ə müraciət göndərin.")
    return f"{reason_text(code, text).rstrip(' .')}. {advice}"


def outdated(offering, kind, lost, typed, reasons, user) -> set:
    """``lost``-dan köhnəlmiş nüsxələr: toqquşub, bazadakı qeydi HƏMİN müəllim ondan SONRA yazıb.

    Yazılma vaxtı bilinmirsə (``typed`` = indi) və ya qeydi başqası yazıbsa xana əvvəlki kimi qırmızı qalır."""
    from .models import LessonMark

    ids = [item for item in lost if reasons(item) == "conflict"] if kind == "mark" else []
    if not ids:
        return set()
    rows = LessonMark.objects.filter(
        lesson__offering=offering,
        entered_by_id=user.pk,
        lesson_id__in={item[0] for item in ids},
        enrollment_id__in={item[1] for item in ids},
    ).values_list("lesson_id", "enrollment_id", "updated_at")
    written = {(lesson, enrollment): at for lesson, enrollment, at in rows}
    return {item for item in ids if item in written and written[item] > typed[item]}


__all__ = ["note", "outdated", "reason_text"]
