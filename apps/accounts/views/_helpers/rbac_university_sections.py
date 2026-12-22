"""ROL-ƏSASLI universitet bölmə qapıları (menyu görünürlüyü).

Niyə ayrı modul? ``rbac.py`` modul ölçü büdcəsinə (SOFT_CAP=600) dayanmışdı və
``_role_capabilities`` içindəki iki blok — «universitet kabineti» (U12) və
«universitet strukturu» — saf hesablamadır: yalnız rol bayraqlarından asılıdır,
DB-yə getmir, request oxumur. Buraya köçürüldü; NƏTİCƏ EYNİDİR (blok-blok
köçürmə, şərtlər dəyişməyib) — ``test_sidebar_role_matrix.py`` bunu kilidləyir.

MÜQAVİLƏ:

* Funksiya SAFDIR: mutasiya etmir, yeni ``set`` qaytarır; çağıran onu
  ``allowed_sections``-a ``|=`` ilə birləşdirir.
* Bunlar YALNIZ GÖRÜNÜRLÜKDÜR — faktiki data qapısı registrar/organizations
  servis qatındadır və orada fail-closed yenidən yoxlanılır.
* İCAZƏ açarı ilə qapılan bölmələr burada DEYİL — onlar
  ``rbac_sections.apply_permission_section_gates``-dədir.
"""

from __future__ import annotations


def _members_registry_open(user, organization) -> bool:
    """«Struktur üzvləri» səhifəsi bu aktora AÇILARMI — səhifənin öz qapısı (``members_access_granted``).

    Sahib 2026-12-22: menyu «icazə yoxdur»-a aparan link göstərmir. İmtahan mərkəzi işçisi (səviyyə 60,
    org-scoped, ``member.view``) linki görürdü, ``resolve_members_access`` isə rədd edirdi (bölmə əhatəsi yox,
    səviyyə < 65). Açarlar menyunun digər qapıları ilə eyni mənbədən (``_collect_actor_permissions``).
    """
    if user is None or organization is None:
        return False
    from apps.organizations.public import members_access_granted

    from .rbac_memberships import _collect_actor_permissions

    permissions, _grantable = _collect_actor_permissions(user, organization)
    return members_access_granted(user, organization, permissions)


def university_role_sections(
    *,
    is_superadmin: bool,
    is_org_admin: bool,
    is_unit_manager: bool,
    is_hr: bool,
    is_tutor: bool,
    is_exam_center: bool,
    is_teacher: bool,
    is_student: bool,
    has_active_org_context: bool,
    can_manage_journal_roster: bool,
    can_close_journals: bool,
    can_enter_exam_scores: bool,
    can_view_unit_analytics: bool,
    user=None,
    organization=None,
) -> set:
    """Rol bayraqlarından törəyən universitet bölmələri (yeni dəst qaytarır).

    ``user`` / ``organization`` yalnız tyutor / imtahan mərkəzi qolunda «Struktur üzvləri» linkini səhifənin
    öz giriş qapısı ilə yoxlamaq üçündür (bax ``_members_registry_open``); verilməsə həmin link açılmır.
    """
    sections: set = set()

    # Universitet kabineti (U12): registrar səhifələri profil shell-inin İÇİNDƏ
    # bölmə kimi açılır (sidebar itmir — SPA panel). Faktiki data-icazə yenə də
    # registrar servis qatındadır; bunlar görünürlük + fragment gating üçündür.
    from django.conf import settings as _u12_settings

    if getattr(_u12_settings, "UNIVERSITY_MODE", True) and (has_active_org_context or is_superadmin):
        sections.update({"my-schedule", "academic-calendar"})
        if has_active_org_context and (
            is_student or is_teacher or is_tutor or is_unit_manager or is_org_admin or is_superadmin
        ):
            sections.add("science-room")
        # Müəllim/admin: sidebar linki jurnal iş sahəsini YENİ TABDA (/jurnal/) açır.
        # Tələbə: bölmə profil panelində öz jurnal xülasəsini göstərir (yalnız-oxu).
        if is_teacher or is_org_admin or is_superadmin or is_student or can_manage_journal_roster:
            sections.add("my-journal")
        # Ekran 21 «Keçilmiş dərslər» — müəllimin ÖZ dərs izi (OXU-ONLY).
        # Tələbədə QƏSDƏN YOXDUR. Nəzarətçi (`journal.roster`) bölməni ayrıca
        # `rbac_sections.apply_permission_section_gates`-dən alır.
        if is_teacher or is_org_admin or is_superadmin or can_manage_journal_roster:
            sections.add("lessons-log")
        if can_close_journals:
            sections.add("journal-close")
        if can_enter_exam_scores:
            sections.add("exam-score-entry")
        if can_view_unit_analytics:
            sections.add("analytics")
        # «academic-records» və `journal.view` ilə «my-journal» — 2026-10-13 (rol auditi B2/B5): rol adı ilə
        # yox, icazə açarının əhatəsi ilə `rbac_sections.apply_permission_section_gates`-də açılır.
        # «Fənn qovluğu» (apps.subject_folder): müəllimin qovluq redaktoru + tapşırıq
        # yoxlaması; tələbənin «Dərs materiallarım». Faktiki qapı servisdədir (sahib /
        # qrupun canlı müəllimi / auditoriya) — burada yalnız menyu görünürlüyü.
        if is_teacher or is_org_admin or is_superadmin:
            sections.update({"subject-folders", "subject-folder-review"})
        if is_student:
            sections.add("my-subject-folders")

    # Universitet strukturu (fakültə/kafedra) idarəetmə linkləri:
    # - rektor/prorektor/org admin → bütün təşkilat
    # - dekan/kafedra müdürü → yalnız öz alt-ağacı (data scoping organizations.scoping-də)
    # - HR → üzv siyahısı (vəzifə/unit təyinatları üçün)
    if is_superadmin or is_org_admin or is_unit_manager:
        sections.update({"org-structure", "org-faculties", "org-kafedras", "org-members"})
    elif is_hr:
        # HR struktur səhifələrini görür: `member.edit` icazəsi ilə müəllimin
        # kafedra təyinatını idarə edir; unit CRUD düymələri icazə flag-ları
        # ilə gizlənir (unit.create/edit/delete HR-da yoxdur).
        sections.update({"org-faculties", "org-kafedras", "org-members"})
    elif (is_tutor or is_exam_center) and _members_registry_open(user, organization):
        # İmtahan mərkəzi org-wide, tyutor isə yalnız öz alt-ağacı üzrə
        # üzv siyahısı görür (data scoping organizations.scoping-də tətbiq olunur).
        # Sahib 2026-12-22: link yalnız səhifə açılanda — imtahan mərkəzi İŞÇİSİ (60) «icazə yoxdur» alırdı;
        # rəhbər (85) və bölməyə bağlı tyutor saxlayır.
        sections.add("org-members")

    if is_superadmin or is_org_admin:
        sections.add("org-roles")

    # Dekan/kafedra müdürü: öz alt-ağacının imtahanlarına oxu-only baxış.
    if is_unit_manager:
        sections.add("unit-exams")

    return sections


__all__ = ["university_role_sections"]


def alumni_sections() -> set:
    """MƏZUNUN səthi (QA 2026-09-05 P2-32 — sahib qərarı).

    Məzun hesab sahibidir, amma tələbə DEYİL: təyinat/imtahan bölmələri
    verilmir. Yalnız ÖZ akademik izini oxuyur; transkript rəsmi sənəd olduğuna
    görə yalnız self-service bayrağı açıq olanda görünür (əks halda müraciət
    pəncərəsindən keçir — bax `registrar/public.py`).
    """
    from apps.registrar import public as _registrar_public

    sections = {"my-results", "overall-academic"}
    if _registrar_public.STUDENT_TRANSCRIPT_SELF_SERVICE:
        sections.add("my-transcript")
    return sections
