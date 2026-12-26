"""«Xarici dildə işgüzar kommunikasiya» profili — registrar tərəfi (sahib 2026-11-22).

Qayda, ad şablonu və tavanlar :mod:`core.language_business_rule`-dadır. Profil xarici dil SƏVİYYƏ fənlərinin alt
dəstidir (:mod:`apps.registrar.language_level_grading` — midterm 10, imtahan 70, 11-ci q/b), ona görə buradakı
funksiyalar yalnız fərqi verir:

* :func:`is_business` — açılış profilə düşürmü (səviyyə dövr qapısı + ad + RİM açarı);
* :func:`entry_parts` — giriş balı = davamiyyət + midterm + praktiki məşğələ ortası (≤ 10; sahib 2026-12-07: bu fənlərdə
  sərbəst iş YOXDUR — əvvəl praktiki + sərbəst iş idi);
* :func:`teacher_cell_open` / :func:`teacher_entries` — İmtahan Mərkəzinin pəncərəsi açıq olmayanda müəllimin
  midterm xanası: boş xana həmişə, yazılmış xana jurnal balının redaktə müddəti ərzində
  (``gradebook.mark_edit_window``); imtahandan avtomatik yazılmış xana heç vaxt (əvvəlki qayda).
"""

from __future__ import annotations

from decimal import Decimal

from django.utils import timezone

from core import language_business_rule as rule

ZERO = Decimal("0")


def is_business(offering) -> bool:
    """Açılış «işgüzar kommunikasiya» profilindədirmi (səviyyə qaydası qüvvədədir + ad + RİM açarı)."""
    from .language_level_grading import is_level

    if offering is None or not is_level(offering):
        return False
    return rule.applies_to_name(rule.offering_subject_name(offering))


def selfwork_points_for(enrollment, selfwork_points=None) -> Decimal:
    """Sərbəst iş cəmi (≤ 10) — toplu dəst verməyibsə kanonik tək-sətir oxu (:mod:`selfwork_points`)."""
    if selfwork_points is None:
        from .selfwork_points import selfwork_total_for

        selfwork_points = selfwork_total_for(enrollment)
    value = Decimal(str(selfwork_points or 0))
    return max(ZERO, min(value, Decimal(rule.SELFWORK_MAX)))


def entry_parts(*, attendance, practical, midterm, selfwork=None, barred):
    """Profilin :class:`entry_standard.EntryParts`-ı: üçüncü hissə = praktiki məşğələ ortası (səviyyə qaydası kimi, /10).

    Sahib 2026-12-07 («bu fənndə sərbəst iş yoxdu, praktiki məşğələdi, adi elə gedir»): sərbəst iş bala DÜŞMÜR və
    görünmür — ``selfwork`` yalnız köhnə çağırışlarla uyğunluq üçün qəbul olunur və nəzərə alınmır."""
    from . import entry_standard
    from .gradebook_components import round_score

    del selfwork  # 2026-12-07: sərbəst iş bu profildə sayılmır
    practical = min(max(ZERO, practical), Decimal(rule.PRACTICAL_SELFWORK_MAX))
    return entry_standard.EntryParts(
        attendance=attendance,
        activity=practical,
        midterm=midterm,
        selfwork=ZERO,
        total=round_score(attendance + practical + midterm),
        attendance_barred=barred,
        midterm_max=Decimal(rule.MIDTERM_MAX),
        selfwork_active=False,
        practical=True,
    )


def teacher_cell_open(score_row, now=None) -> bool:
    """Pəncərəsiz müəllim xanası: boş → açıq; imtahandan avtomatik → bağlı; yazılmış → redaktə müddəti ərzində."""
    if score_row is None:
        return True
    if getattr(score_row, "exam_source", None):
        return False
    from .journal_edit_windows import mark_edit_window

    created = getattr(score_row, "created_at", None)
    return created is None or ((now or timezone.now()) - created) <= mark_edit_window()


def _chosen_in_time(row, entry, now) -> bool:
    """Bal vaxtında seçilib, serverə gec çatıb (sahib 2026-12-24; hədlər — :mod:`.journal_late_change`)."""
    from .journal_late_change import LATE_LIMIT

    typed = entry.get("typed_at")
    if typed is None or row is None or getattr(row, "exam_source", None):
        return False
    return now - LATE_LIMIT <= typed <= now and typed >= row.updated_at and teacher_cell_open(row, typed)


def backdate(offering, component, entries, *, since) -> None:
    """İndicə yaranan bal: 15 dəqiqə serverə çatdığı yox, SEÇİLDİYİ andan sayılır (ekrandakı kilidlə eyni)."""
    from core.rls import journal_unlock

    from .journal_late_change import LATE_LIMIT
    from .models import ComponentScore

    typed = {str(e["enrollment_id"]): e["typed_at"] for e in entries if e.get("typed_at")}
    if not typed:
        return
    rows = ComponentScore.objects.filter(
        component=component, enrollment__offering=offering, enrollment_id__in=typed, created_at__gte=since
    )
    late = []
    for row in rows.only("id", "enrollment_id", "created_at"):
        moment = max(typed[str(row.enrollment_id)], since - LATE_LIMIT)
        if moment < row.created_at:
            row.created_at = moment
            late.append(row)
    if late:
        with journal_unlock():
            ComponentScore.objects.bulk_update(late, ["created_at"])


def teacher_entries(offering, component, entries):
    """``kollokvium_save``-in pəncərəsiz yolu: redaktə müddəti bitmiş / avtomatik xanalar atılır.

    Qaytarır ``(qəbul olunan sətirlər, atılan var?)``. Yazı ``save_component_scores(bypass_edit_window=True)`` ilə
    gedir (KOLLOKVIUM növü yalnız o yolla yazılır), ona görə müddət qaydası burada tətbiq olunur."""
    from .models import ComponentScore

    rows = {
        str(cs.enrollment_id): cs
        for cs in ComponentScore.objects.filter(component=component, enrollment__offering=offering).only(
            "enrollment_id", "created_at", "updated_at", "exam_source", "score"
        )
    }
    now = timezone.now()
    kept = [
        entry
        for entry in entries
        if teacher_cell_open(row := rows.get(str(entry["enrollment_id"])), now) or _chosen_in_time(row, entry, now)
    ]
    return kept, len(kept) != len(entries)


def merge_midterm_entries(offering, components, entries, closed):
    """``kollokvium_save``: pəncərəsi açıq sütunların sətirləri (``entries``) + pəncərəsi bağlı sütunların sətirləri
    (``closed``). Profildə bağlı pəncərəli ƏSAS Midterm sütunu müəllimə açıqdır (:func:`teacher_entries`); qalanı
    əvvəlki kimi yazılmır. Qaytarır ``(yazılacaq sətirlər, nəsə yazılmadı?)``."""
    if not closed:
        return entries, False
    if not components or not is_business(offering):
        return entries, True
    primary = str(components[0].id)
    own = [entry for entry in closed if str(entry["component_id"]) == primary]
    kept, dropped = teacher_entries(offering, components[0], own) if own else ([], False)
    return [*entries, *kept], dropped or len(own) != len(closed)


def _score_text(score) -> str:
    """``korig__`` forması (``floatformat:'-2u'``): 6 → «6», 6.5 → «6.50»."""
    if score is None:
        return ""
    q = score.quantize(type(score)("0.01"))
    return str(int(q)) if q == q.to_integral_value() else f"{q:.2f}"


def _rows(component_ids, enrollment_ids):
    from .models import ComponentScore

    return {
        (str(cs.component_id), str(cs.enrollment_id)): cs
        for cs in ComponentScore.objects.filter(component_id__in=component_ids, enrollment_id__in=enrollment_ids).only(
            "component_id", "enrollment_id", "created_at", "exam_source", "score"
        )
    }


def refused_cells(offering, closed, kept, *, closed_message) -> list:
    """QA 2026-12-18: yazılmayan Midterm xanaları səssiz itmir — ``locked_cells`` (klient bazadakı bala qaytarır və
    xananı bağlayır; əvvəl 200 «yadda saxlanıldı» və ya formanı donduran «pəncərə bağlıdır» gedirdi).
    ``closed`` — pəncərəsi bağlı sütunların sətirləri, ``kept`` — onlardan yazılacaqlar."""
    from .journal_edit_windows import LOCK_TIME, lock_message

    if not closed or not is_business(offering):
        return []  # adi fənn: bütün sütunun pəncərəsi bağlıdır — formanın ümumi cavabı (``window_closed``) qalır
    taken = {id(entry) for entry in kept}
    dropped = [entry for entry in closed if id(entry) not in taken]
    if not dropped:
        return []
    rows = _rows({str(e["component_id"]) for e in dropped}, {str(e["enrollment_id"]) for e in dropped})
    out = []
    for entry in dropped:
        row = rows.get((str(entry["component_id"]), str(entry["enrollment_id"])))
        written = row is not None and row.created_at is not None and not row.exam_source
        out.append(
            {
                "key": f"{entry['component_id']}__{entry['enrollment_id']}",
                "code": LOCK_TIME if written else "entry",
                "value": _score_text(row.score) if row is not None else "",
                "written_at": timezone.localtime(row.created_at).isoformat() if written else "",
                "lock_at": "",
                "message": lock_message(LOCK_TIME) if written else str(closed_message),
            }
        )
    return out


def cell_locks(offering, components, entries) -> dict:
    """Pəncərəsiz müəllim yazısında (bu profil) yazılmış əsas Midterm xanasının son anı — grid onu vaxtında bağlayır."""
    if not components or not entries or not is_business(offering):
        return {}
    from .journal_edit_windows import mark_edit_window

    primary = str(components[0].id)
    own = [entry for entry in entries if str(entry["component_id"]) == primary]
    rows = _rows({primary}, {str(e["enrollment_id"]) for e in own})
    out = {}
    for entry in own:
        row = rows.get((primary, str(entry["enrollment_id"])))
        if row is not None and row.created_at is not None and not row.exam_source:
            at = timezone.localtime(row.created_at + mark_edit_window()).replace(microsecond=0).isoformat()
            out[f"{primary}__{entry['enrollment_id']}"] = {"lock_at": at, "lock_next": "time"}
    return out


def autosave_extra(offering, components, closed, kept) -> dict:
    """``kollokvium_save`` avtomatik yazı cavabına: yazılmayan xanalar + yazılmış xanaların son anı (QA 2026-12-18)."""
    from . import rim_item_locks

    return {
        # RİM-in rəsmi düzəliş etdiyi xanalar da bağlanır (bütün fənlər, QA 2026-12-26).
        "locked_cells": [
            *refused_cells(offering, closed, kept, closed_message=""),
            *rim_item_locks.locked_cells(kept),
        ],
        # Yalnız pəncərəsiz müəllim yolu ilə yazılan sətirlər: açıq pəncərədə server 15 dəq. qaydasını tətbiq etmir.
        "cell_locks": cell_locks(offering, components, [e for e in kept if id(e) in {id(c) for c in closed}]),
    }


def teacher_lock_at(score_row):
    """Render: yazılmış müəllim xanasının son anı (ISO) və ya ``""``."""
    if score_row is None or getattr(score_row, "exam_source", None) or getattr(score_row, "created_at", None) is None:
        return ""
    from .journal_edit_windows import mark_edit_window

    return timezone.localtime(score_row.created_at + mark_edit_window()).replace(microsecond=0).isoformat()


__all__ = [
    "entry_parts",
    "backdate",
    "merge_midterm_entries",
    "is_business",
    "selfwork_points_for",
    "teacher_cell_open",
    "teacher_entries",
    "refused_cells",
    "cell_locks",
    "teacher_lock_at",
    "autosave_extra",
]
