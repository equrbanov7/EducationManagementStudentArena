"""Profil «exam-score-entry» — GÜZƏŞT xanası və dialoqu (sahib 2026-12-08).

Sahib: «Güzəşt o balın üzərinə gəlir, yekunu keçməsin — tələbə 70 yığıb, güzəşt 2 → 72». Qaydalar
``apps/registrar/exam_score_concession.py``-dadır (server avtoritetdir); bu modul yalnız səthin kontekstini qurur:

* ``can_grant_concession`` — apellyasiya açarı ilə eyni (``ChangeRules.can_appeal`` artıq hesablanıb — sorğusuz);
* sətirdə qüvvədə olan güzəşt (``concession_set`` / ``concession_display``) ``exam_score_appeal.attach_row``-dan;
* verə bilən aktor üçün: «kimin qərarı ilə» siyahısı (BİR sorğu, cari aktor defolt), sətir-sətir önbaxış
  (``concession_current`` / ``_cap`` / ``_raw_total`` / ``_max`` — JS canlı «İmtahan: 31 → 33 · Yekun: 70 → 72»)
  və iki ``_form_dialog`` (ver — multipart, ləğv et) üçün gizli sahələr.
"""

from django.urls import reverse

from apps.registrar.public import exam_score_concession as concession


def _hidden(section, action) -> list:
    fields = [
        {"name": "action", "value": action},
        {"name": "offering_id", "value": str(section["offering"].pk)},
        {"name": "assessment", "value": section.get("assessment", "")},
    ]
    if section.get("is_superadmin") and section.get("selected_org") is not None:
        fields.append({"name": "organization_id", "value": str(section["selected_org"].pk)})
    if section.get("correction_mode"):
        fields.append({"name": section.get("correction_mode_field", "correction_mode"), "value": "1"})
    return fields


def fill_concession(request, section, *, offering, organization, assessment) -> None:
    """``section``-a güzəşt açarlarını yaz (açılış seçilib, ``fill_assessment`` sətir vəziyyətlərini qurub)."""
    can_grant = bool(section.get("can_appeal"))
    section["can_grant_concession"] = can_grant
    section["concession_post_url"] = reverse("accounts:exam_score_entry")
    if not can_grant:
        return
    concession.preview_rows(offering, section.get("rows", []), assessment)
    section["concession_candidates"] = concession.candidates(organization, current_user=request.user)
    section["concession_default"] = str(request.user.pk)
    section["concession_grant_hidden"] = _hidden(section, concession.GRANT_ACTION)
    section["concession_revoke_hidden"] = _hidden(section, concession.REVOKE_ACTION)
    section["concession_grant_attrs"] = {"enctype": "multipart/form-data", "data-ese-concession-form": "grant"}
    section["concession_revoke_attrs"] = {"data-ese-concession-form": "revoke"}


__all__ = ["fill_concession"]
