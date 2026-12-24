"""Profil «exam-score-entry» — 25 % TƏKRAR İMTAHAN xanaları və tələbə «şans» dialoqu (sahib 2026-12-09).

Qaydalar ``apps/registrar/exam_score_retake.py``-dadır (server avtoritetdir); bu modul yalnız səthin kontekstini qurur.
25 % sütunları YALNIZ final siyahısında; «İmtahan şansı» dialoqu final + midterm (sahib 2026-12-09 düzəlişi):

* hər sətrə ``row["rt"]`` (``exam_score_retake.attach_rows`` — ≤ 5 sorğu, sətir sayından asılı deyil);
* ``retake_enabled`` — 25 % sütunları görünür (final); ``chance_enabled`` — ad düyməsi + dialoq (final / midterm); ``can_grant_chance`` — dialoqda «şans ver» formaları
  (``exam_center.decide`` — «İmtahan şansı ver» bölməsi ilə eyni qapı); ``chance_url`` — dialoqun JSON ucu.
"""

from django.urls import reverse


def fill_retake(request, section, *, service) -> None:
    """``fill_assessment``-dən SONRA çağırılır (``is_midterm``, ``can_appeal``, ``correction_mode`` hazırdır)."""
    from apps.accounts.services.exam_center_decide import can_exam_center_decide
    from apps.registrar.public import exam_score_retake

    has_offering = section.get("offering") is not None
    # «İmtahan şansı» dialoqu (adına klik) — final + midterm; 25 % sütunları — YALNIZ final.
    section["chance_enabled"] = has_offering
    if has_offering:
        section["can_grant_chance"] = bool(can_exam_center_decide(request))
        section["chance_url"] = reverse("accounts:exam_score_chance")
    enabled = has_offering and not section.get("is_midterm")
    section["retake_enabled"] = enabled
    if not enabled:
        return
    exam_score_retake.attach_rows(
        section.get("rows", []),
        user=request.user,
        can_appeal=bool(section.get("can_appeal")),
        correction_mode=bool(section.get("correction_mode")),
        window=service.exam_score_assessment.edit_window(),
        locked=bool(section.get("period_locked")) and not section.get("correction_mode"),
    )
    if section.get("can_grant_concession"):  # 25 % balına güzəşt (sahib 2026-12-24) — dialoq əsas güzəştlə ortaqdır
        from apps.registrar.public import exam_score_concession_retake

        from .exam_score_entry_concession import concession_tooltip

        for row in section.get("rows", []):
            rt = row["rt"]
            if rt["concession"]:
                rt["concession_tooltip"] = concession_tooltip(rt["concession_entry"])
            elif rt["completed"]:
                rt["con"] = exam_score_concession_retake.preview(row)
    # Apellyasiya modalı (sahib 2026-12-13): düzəlişi edən müəllim siyahısı — yalnız apellyasiya yaza bilənə lazımdır.
    # 2026-12-15: eyni modal əsas «Apellyasiya balı» xanasınadır; midtermdə modal yoxdur (sadə xana).
    section["appeal_modal"] = bool(section.get("can_appeal"))
    if section["appeal_modal"]:
        section["appeal_teachers"] = exam_score_retake.appeal_teacher_choices(section["offering"])


__all__ = ["fill_retake"]
