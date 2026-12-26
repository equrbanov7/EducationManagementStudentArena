"""«Xarici nəticələrin tanınması» kabinet bölməsinin qeydiyyatı (apps.registrar, sahib 2026-10-25).

``sections_api.py`` 600-sətir tavanındadır — bölmə burada saxlanılır və ``SECTION_PARTIALS`` /
``AJAX_SAFE_SECTIONS``-a birləşdirilir (``sections_hr_contracts`` naxışı). Panel server-render olunur (data
``{% credit_recognition_desk %}`` tag-ı ilə — açar + əhatə render vaxtı yenidən yoxlanır); axtarış / tələbə seçimi
paneli yerində yeniləyir, yazılar ``/jurnal/xarici-netice/…`` multipart POST-larına gedir → AJAX-safe.
``profile.html`` ``data-ajax-sections``-da da qeyd olunub (``test_section_registry_consistency``).
"""

from .sections_hr_contracts import HR_CONTRACT_AJAX_SECTIONS, HR_CONTRACT_SECTION_PARTIALS

RECOGNITION_SECTION_PARTIALS: dict[str, str] = {
    "credit-recognition": "accounts/profile/sections/_credit_recognition.html",
}

RECOGNITION_AJAX_SECTIONS: frozenset[str] = frozenset(RECOGNITION_SECTION_PARTIALS)

#: «Fənnimə aid apellyasiyalar» (apps.appeals, sahib 2026-10-27) — panel server-render olunur (data
#: ``{% teaching_appeals_panel %}`` tag-ı ilə, əhatə render vaxtı yenidən yoxlanır); çekməcə və Excel ayrıca GET-dir.
TEACHING_APPEALS_SECTION_PARTIALS: dict[str, str] = {
    "teaching-appeals": "accounts/profile/sections/_teaching_appeals.html",
}

#: «Kafedra materialları» (apps.subject_folder, sahib 2026-10-27) — tyutor / laborant üçün YALNIZ-OXU panel (data
#: ``{% sf_unit_panel %}`` tag-ı ilə, açar + əhatə render vaxtı yenidən yoxlanır); süzgəc / qovluq linkləri yerində.
UNIT_MATERIALS_SECTION_PARTIALS: dict[str, str] = {
    "unit-subject-folders": "accounts/profile/sections/_unit_subject_folders.html",
}

#: «Jurnaldan çıxarılmalar» (apps.registrar, sahib 2026-11-04) — RİM rəhbəri / superadmin üçün TAM oxu-only siyahı (data
#: ``{% journal_removals_panel %}`` tag-ı ilə, qapı render vaxtı yenidən yoxlanır); süzgəc / səhifə linkləri yerində,
#: Excel ixracı ayrıca GET-dir.
JOURNAL_REMOVALS_SECTION_PARTIALS: dict[str, str] = {
    "journal-removals": "accounts/profile/sections/_journal_removals.html",
    # «Dəyişikliklərə nəzarət» (təhlükəsizlik auditi 2026-12-12) — yalnız oxu, qapı tag-da.
    "change-oversight": "accounts/profile/sections/_change_oversight.html",
    # «Giriş statistikası» (sahib 2026-12-19) — RİM rəhbəri / superadmin; eyni naxış ({% login_stats_panel %}).
    "login-stats": "accounts/profile/sections/_login_stats.html",
    # «Video izləmə» (sahib 2026-12-21) — eyni naxış ({% cabinet_film_watch_panel %}).
    "film-watch": "accounts/profile/sections/_film_watch.html",
    # «Müraciət statistikası» (sahib 2026-12-19) — eyni naxış ({% application_stats_panel %}).
    "application-stats": "accounts/profile/sections/_application_stats.html",
}

#: «Alt qrup tələbələri» (sahib 2026-11-05) — alt qrupdan əlavə olunmuş tələbələrin reyestri + statistikası (data
#: ``{% subgroup_students_panel %}`` tag-ı ilə, qapı render vaxtı yenidən yoxlanır); süzgəc / sıralama / səhifə linkləri
#: yerində, ixrac ayrıca GET, əlavə jurnal modalının rəsmi POST-una gedir.
SUBGROUP_STUDENTS_SECTION_PARTIALS: dict[str, str] = {
    "subgroup-students": "accounts/profile/sections/_subgroup_students.html",
    # «Risk altında olan tələbələr» (sahib 2026-12-08) — eyni naxış ({% at_risk_students_panel %}, əhatə tag-da).
    "at-risk-students": "accounts/profile/sections/_at_risk_students.html",
}

#: «Lab qrupları» (sahib 2026-11-07) — jurnalın laboratoriya qrupları (data ``{% lab_groups_panel %}`` tag-ı ilə, qapı
#: render vaxtı yenidən yoxlanır); jurnal seçimi / süzgəc / səhifə linkləri yerində, yazı JSON endpoint-inə gedir.
LAB_GROUPS_SECTION_PARTIALS: dict[str, str] = {
    "lab-groups": "accounts/profile/sections/_lab_groups.html",
}

#: «Kənardan jurnal girişi» (sahib 2026-11-20) — RİM rəhbəri / superadmin; data ``{% remote_journal_access_panel %}``
#: tag-ı ilə (qapı render vaxtı yenidən yoxlanır), əməllər JSON POST-dur (``accounts:remote_journal_access_action``).
REMOTE_JOURNAL_ACCESS_SECTION_PARTIALS: dict[str, str] = {
    "remote-journal-access": "accounts/profile/sections/_remote_journal_access.html",
    # «Fərdi yaradıcılıq işi fənləri» (sahib 2026-12-04) — eyni qapı və naxış ({% creative_work_subjects_panel %}).
    "creative-work-subjects": "accounts/profile/sections/_creative_work_subjects.html",
}

#: ``sections_api``-a birləşən əlavə bölmələr (Əmək müqavilələri + Xarici nəticələrin tanınması).
EXTRA_SECTION_PARTIALS: dict[str, str] = (
    {"science-room": "accounts/profile/sections/_science_room.html"}
    | {"esd-documents": "accounts/profile/sections/_esd_documents.html"}
    | HR_CONTRACT_SECTION_PARTIALS
    | RECOGNITION_SECTION_PARTIALS
    | TEACHING_APPEALS_SECTION_PARTIALS
    | UNIT_MATERIALS_SECTION_PARTIALS
    | JOURNAL_REMOVALS_SECTION_PARTIALS
    | SUBGROUP_STUDENTS_SECTION_PARTIALS
    | LAB_GROUPS_SECTION_PARTIALS
    | REMOTE_JOURNAL_ACCESS_SECTION_PARTIALS
)
EXTRA_AJAX_SECTIONS: frozenset[str] = (
    HR_CONTRACT_AJAX_SECTIONS
    | RECOGNITION_AJAX_SECTIONS
    | frozenset(TEACHING_APPEALS_SECTION_PARTIALS)
    | frozenset(UNIT_MATERIALS_SECTION_PARTIALS)
    | frozenset(JOURNAL_REMOVALS_SECTION_PARTIALS)
    | frozenset(SUBGROUP_STUDENTS_SECTION_PARTIALS)
    | frozenset(LAB_GROUPS_SECTION_PARTIALS)
    | frozenset(REMOTE_JOURNAL_ACCESS_SECTION_PARTIALS)
    # «Nəzarət» (sahib 2026-11-29) — panel AJAX-safe yenidən yazıldı (EMSDelegate, JSON POST, qapı tag-da).
    | frozenset({"journal-watch"})
    | frozenset({"esd-documents"})
)

__all__ = [
    "EXTRA_AJAX_SECTIONS",
    "EXTRA_SECTION_PARTIALS",
    "JOURNAL_REMOVALS_SECTION_PARTIALS",
    "LAB_GROUPS_SECTION_PARTIALS",
    "RECOGNITION_AJAX_SECTIONS",
    "RECOGNITION_SECTION_PARTIALS",
    "REMOTE_JOURNAL_ACCESS_SECTION_PARTIALS",
    "SUBGROUP_STUDENTS_SECTION_PARTIALS",
    "TEACHING_APPEALS_SECTION_PARTIALS",
    "UNIT_MATERIALS_SECTION_PARTIALS",
]
