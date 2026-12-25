"""Təhlükəsizlik auditi 2026-12-12 — view-as yazı bloku üçün tələ testi (JOURNAL-02 / PLAT-01).

«Başqasının adından» rejimi jurnal xanası / imtahan balı yaza bilməz (sahib 2026-11-27). Blok URL adlarının əl ilə
yazılmış siyahısıdır; 2026-12-04-də əlavə olunan «Fərdi yaradıcılıq işi» marşrutu siyahıya düşmədiyi üçün rektor
hədəf müəllimin adı ilə bal yazırdı. Bu test bal / qərar sözləri olan HƏR marşrutun ya blok siyahısında, ya da
aşağıdakı «yoxlanıb, bal yazmır» siyahısında olmasını tələb edir — yeni marşrut əlavə edən ikisindən birini seçməlidir.
"""

from __future__ import annotations

import re

from django.test import SimpleTestCase
from django.urls import URLPattern, URLResolver, get_resolver

from apps.accounts.services.view_as_policy import JOURNAL_MARK_WRITE_URL_NAMES, is_exam_score_write

_NAMESPACES = ("registrar:", "accounts:", "appeals:", "retake:", "exams:")
_SUSPECT = re.compile(
    r"(save|apply|grade|mark|score|correct|bonus|final|kollokvium|exempt|absence|excus|rubric|restore|close|"
    r"reopen|unlock|appeal|result|decision|retake|annul|check|unwritten)"
)

#: Yoxlanıb (2026-12-12): bal / davamiyyət yazmır — oxu, ixrac, tələbənin öz əməli, ayarlar və ya başqa sahə.
REVIEWED_NOT_MARK_WRITES = frozenset(
    {
        "registrar:journal_unwritten",  # siyahı — yalnız GET
        "accounts:accounting_rate_save",
        "accounts:cabinet_film_exempt",  # videodan azad etmə — bal deyil; view-as-da view özü 403 verir
        "accounts:exam_score_changes_export",
        "accounts:exam_score_import_template",
        "accounts:grades_notice_ack",
        "accounts:my_result_detail",
        "accounts:my_results",
        "accounts:review_result_detail",
        "accounts:review_results",
        "accounts:review_results_export",
        "accounts:schedule_manage_check",
        "accounts:rim_archive_restore",
        "accounts:science_code_check",  # laboratoriya tapşırığı — bal yazmır (2026-12-25)
        "accounts:science_save_delete",
        "accounts:science_save_detail",
        "accounts:science_saves",
        "accounts:student_intake_apply",
        "accounts:syllabus_decision",
        "accounts:syllabus_section_save",
        "accounts:system_settings_save",
        "accounts:teacher_intake_apply",
        "appeals:appeal_create",
        "appeals:appeal_detail",
        "appeals:appeal_stats_ai",
        "appeals:appeal_stats_charts",
        "appeals:appeal_stats_data",
        "appeals:appeal_stats_filters",
        "appeals:appeal_stats_teacher_search",
        "appeals:hall_appeal_done",
        "appeals:manage_appeals",
        "appeals:my_appeals",
        "appeals:teaching_appeal_detail",
        "appeals:teaching_appeals",
        "appeals:teaching_appeals_export",
        "exams:coding_autosave",
        "exams:exam_center_annulment_document",
        "exams:exam_center_final_device_change",
        "exams:exam_center_results_data",
        "exams:exam_center_results_export",
        "exams:exam_center_stats_results",  # GET-only analitika (2026-12-18)
        "exams:exam_code_check",
        "exams:exam_result",
        "exams:export_exam_results_xlsx",
        "exams:final_exam_begin",
        "exams:final_exam_cancel",
        "exams:final_exam_entry",
        "exams:final_exam_waiting",
        "exams:final_ticket_state",
        "exams:restore_exam",
        "exams:retake_failed_students",  # GET-only siyahı: 25% imtahanının seçicisi (2026-12-23)
        "exams:teacher_exam_results",
        "exams:toggle_exam_results_visibility",
        "registrar:final_sheet_xlsx",
        "registrar:journal_roster_restore_list",
        "registrar:subject_merge_apply",
        "retake:apply",
        "retake:tuition_save",
        "retake:window_close",
    }
)


def _url_names():
    names = set()

    def walk(patterns, namespace):
        for pattern in patterns:
            if isinstance(pattern, URLResolver):
                inner = pattern.namespace
                walk(pattern.url_patterns, f"{namespace}:{inner}" if namespace and inner else inner or namespace)
            elif isinstance(pattern, URLPattern) and pattern.name:
                names.add(f"{namespace}:{pattern.name}" if namespace else pattern.name)

    walk(get_resolver().url_patterns, None)
    return names


class ViewAsJournalRouteClassificationTest(SimpleTestCase):
    def test_every_score_like_route_is_classified(self):
        unclassified = sorted(
            name
            for name in _url_names()
            if name.startswith(_NAMESPACES)
            and _SUSPECT.search(name.split(":")[-1])
            and name not in JOURNAL_MARK_WRITE_URL_NAMES
            and not is_exam_score_write(name, "/")
            and name not in REVIEWED_NOT_MARK_WRITES
        )
        self.assertEqual(
            unclassified,
            [],
            "Yeni bal/qərar marşrutu: ya view_as_policy blok siyahısına, ya REVIEWED_NOT_MARK_WRITES-ə əlavə edin.",
        )

    def test_block_lists_name_real_routes(self):
        names = _url_names()
        from apps.accounts.services.view_as_policy import EXAM_SCORE_WRITE_URL_NAMES

        missing = sorted((set(JOURNAL_MARK_WRITE_URL_NAMES) | set(EXAM_SCORE_WRITE_URL_NAMES)) - names)
        self.assertEqual(missing, [])
