"""Kurs işi tabının POST-u (``journal_actions``-dan ayrılıb, 2026-12-23) — yazı qaydaları ``coursework_save``-dədir."""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import Http404
from django.utils.translation import gettext as _
from django.utils.translation import pgettext
from django.views.decorators.http import require_POST

from core import form_drafts

from . import cell_save_report, coursework_save, grade_audit, journal_autosave, journal_share_guard
from .journal_actions import _back, _corrector_direct_write_blocked, _offering_or_404

_CTX = "registrar.coursework"
_TAB = "kurs-isi"


def _forms(post):
    """``(enrollment_id, topic, score, date, filled)`` — forma (bir tələbə) və ya toplu ``cwtopic__<id>`` sahələri."""
    single = post.get("cw_enrollment") or ""
    if single:
        filled = post.get("cw_filled") == single
        return [(single, post.get("cw_topic"), post.get("cw_score"), post.get("cw_date"), filled)]
    rows = []
    for key, topic in post.items():
        if key.startswith("cwtopic__"):
            enrollment_id = key[len("cwtopic__") :]
            score, date = post.get(f"cwscore__{enrollment_id}"), post.get(f"cwdate__{enrollment_id}")
            if (topic or "").strip() or (score or "").strip():  # boş sətir — toxunma
                rows.append((enrollment_id, topic, score, date, False))
    return rows


def _refusal(outcome, name, current) -> str:
    if outcome == coursework_save.CONFLICT:
        return pgettext(
            _CTX,
            "%(name)s — kurs işi başqa vərəqdə artıq dəyişdirilib, yazdığınız saxlanılmadı. İndi: %(current)s. "
            "Yoxlayıb lazım olsa yenidən yazın.",
        ) % {"name": name, "current": current}
    if outcome == coursework_save.CORRECTED:
        return pgettext(
            _CTX,
            "%(name)s — kurs işi dəyişdirilmədi: bu qeydə RİM rəsmi düzəliş edib. İndi: %(current)s. "
            "Dəyişiklik lazımdırsa, RİM-ə müraciət edin.",
        ) % {"name": name, "current": current}
    if outcome == coursework_save.LOCKED:
        return pgettext(
            _CTX, "%(name)s — kurs işi dəyişdirilmədi: redaktə müddəti bitib. Düzəliş üçün RİM-ə müraciət edin."
        ) % {"name": name}
    if outcome == coursework_save.INVALID:
        return pgettext(
            _CTX, "%(name)s — kurs işi yazılmadı: bal 0–100 arasında rəqəm, tarix isə düzgün tarix olmalıdır."
        ) % {"name": name}
    return pgettext(_CTX, "%(name)s artıq bu jurnalda yoxdur — kurs işi yazılmadı.") % {"name": name}


@login_required
@require_POST
def coursework_save_view(request, offering_id):
    """Kurs işi: mockup forması (``cw_enrollment``/``cw_topic``/``cw_score``/``cw_date``) və toplu ``cwtopic__<id>``."""
    from core.academic_rules import coursework_active_for_offering

    if (denied := journal_autosave.wrong_user(request)) is not None:
        return denied
    offering = _offering_or_404(request, offering_id)
    # Sahib 2026-10-11: kurs işi söndürülən dövrdə gizli UI-dan yan keçən yazı da yoxdur (data toxunulmur).
    if not coursework_active_for_offering(offering):
        raise Http404
    blocked = _corrector_direct_write_blocked(request, offering, _TAB)
    if blocked:
        return blocked
    denied = journal_share_guard.rows_post_guard(request, offering)  # bölünmüş jurnal: yalnız öz sətirləri
    if denied is not None:
        return denied
    enrollments = {str(row.id): row for row in offering.enrollments.select_related("student")}
    saved, refused = 0, False
    for enrollment_id, topic, score, date, filled in _forms(request.POST):
        enrollment = enrollments.get(enrollment_id)
        if enrollment is None:
            messages.warning(request, _refusal(coursework_save.GONE, "—", ""))
            refused = True
            continue
        name = grade_audit.student_label(enrollment)
        outcome, current = coursework_save.save(
            enrollment=enrollment,
            topic=topic,
            score=score,
            date=date,
            by_user=request.user,
            seen=request.POST.get(coursework_save.SEEN_PREFIX + enrollment_id),
            filled=filled,
            request=request,
        )
        if outcome == coursework_save.CLOSED:
            cell_save_report.closed(request)
            return _back(offering, _TAB)
        if outcome in (coursework_save.SAVED, coursework_save.KEPT):
            saved += 1
            if outcome == coursework_save.KEPT:
                messages.warning(
                    request,
                    pgettext(_CTX, "%(name)s — boş qoyduğunuz sahədə əvvəlki dəyər saxlanıldı.") % {"name": name},
                )
        else:
            messages.warning(request, _refusal(outcome, name, current))
            refused = True
    if saved:
        messages.success(
            request,
            (
                _("Kurs işi yadda saxlanıldı.")
                if request.POST.get("cw_enrollment")
                else _("Kurs işi qeydləri yadda saxlanıldı (%(n)s sətir).") % {"n": saved}
            ),
        )
        if not refused:
            form_drafts.mark_saved(request)
    elif not refused:
        messages.error(request, pgettext(_CTX, "Tələbə seçilməyib — heç nə yazılmadı."))
    return _back(offering, _TAB)


__all__ = ["coursework_save_view"]
