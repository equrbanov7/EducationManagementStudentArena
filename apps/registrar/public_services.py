"""Registrar public service exports; implementation ownership stays in registrar."""

from . import analytics  # noqa: F401
from . import at_risk_read  # noqa: F401 — «Risk altında olan tələbələr» kabinet siyahısı (2026-12-08)
from . import catalog_console  # noqa: F401
from . import cohort_plans  # noqa: F401 — qrupun öz qəbul ili planı (workload generation, 2026-10-19)
from . import course_groups  # noqa: F401
from . import credit_recognition_read  # noqa: F401 — «Xarici nəticənin tanınması»: açar + əhatə (2026-10-25)
from . import credit_source  # noqa: F401 — tələbənin fənn krediti: plan (fənn + semestr) → kataloq (R01, 2026-10-21)
from . import dashboard_data  # noqa: F401
from . import entry_standard  # noqa: F401
from . import exam_chance_lookup  # noqa: F401 — «Yenidən imtahan cəhdi» bölməsinin jurnal sorğuları (2026-12-23)
from . import exam_journal_scope  # noqa: F401 — əkiz fənn kartı + sahibin «eyni fənn» cütləri (2026-11-16)
from . import exam_score_appeals  # noqa: F401 — kağız apellyasiyaları: «Apellyasiya statistikası» (2026-12-07)
from . import exam_score_concession  # noqa: F401 — güzəşt: imtahan balının daxil edilməsi ekranı (2026-12-08)
from . import exam_score_concession_retake  # noqa: F401 — 25 % balına güzəşt (2026-12-24)
from . import exam_score_labels  # noqa: F401 — rədd olunan sətrin adı (QA 2026-12-19)
from . import exam_score_ledger  # noqa: F401 — imtahan / apellyasiya / güzəşt / 25% bölgüsü (2026-12-25)
from . import exam_score_oversight  # noqa: F401 — «Dəyişikliklərə nəzarət»: imtahan balı dəyişiklikləri (2026-12-12)
from . import exam_score_retake  # noqa: F401 — 25% təkrar imtahan xanaları: oxu (2026-12-09)
from . import exam_score_retake_write  # noqa: F401 — 25% təkrar imtahan xanaları: yazı (2026-12-09)
from . import exam_score_stale  # noqa: F401 — köhnə səhifə qoruyucusu (`orig__…`, 2026-12-09)
from . import exam_score_verify  # noqa: F401 — yadda saxlamadan sonra bazadan yoxlama (2026-12-12)
from . import exam_taker_placement_2026_11_11  # noqa: F401 — imtahan verib jurnalda olmayan tələbə (2026-11-11)
from . import exempt_final  # noqa: F401 — fəndən azad tələbənin 100 üzərindən yekun balı: oxu (2026-12-08)
from . import exempt_final_write  # noqa: F401 — eyni bal: İmtahan Mərkəzinin yazısı (2026-12-08)
from . import gradebook  # noqa: F401
from . import grading_scale  # noqa: F401
from . import handover  # noqa: F401
from . import handover_actions  # noqa: F401
from . import handover_query  # noqa: F401
from . import interim_assessment  # noqa: F401
from . import journal_close  # noqa: F401
from . import journal_hygiene  # noqa: F401
from . import journal_hygiene_actions  # noqa: F401
from . import journal_hygiene_rows  # noqa: F401
from . import journal_removal_read  # noqa: F401 — «Jurnaldan çıxarılmalar» mərkəzi siyahısı (2026-11-04)
from . import journal_scope  # noqa: F401
from . import journal_transfer  # noqa: F401 — jurnal/növ köçürməsi: «Fənn təhvili» + «Yük bölgüsü» (2026-11-11)
from . import kollokvium_notifications  # noqa: F401
from . import kollokvium_windows  # noqa: F401
from . import lab_groups_manage  # noqa: F401 — «Lab qrupları» bölməsi: qrup paneli + qapı (2026-11-07)
from . import lab_groups_section  # noqa: F401 — «Lab qrupları» bölməsi: jurnal seçimi (2026-11-07)
from . import language_levels  # noqa: F401 — xarici dil səviyyə fənləri (paylar / səviyyə birləşməsi, 2026-10-27)
from . import legacy_grade_review  # noqa: F401
from . import legacy_grade_review_actions  # noqa: F401
from . import legacy_grade_review_counts  # noqa: F401
from . import legacy_grade_review_page  # noqa: F401
from . import legacy_grade_review_rows  # noqa: F401
from . import lesson_author_freeze  # noqa: F401 — tarixi reviewed_* bərpaları üçün suspended() (2026-11-13)
from . import lessons_log  # noqa: F401
from . import movements  # noqa: F401
from . import offering_chairs  # noqa: F401 — açılışın kafedrası (kafedra jurnal sağlamlığı hesabatı, 2026-10-27)
from . import oversight_cells  # noqa: F401 — «Dəyişikliklərə nəzarət»: sətrin xanaları, əvvəl → sonra (2026-12-15)
from . import part_time  # noqa: F401 — qiyabi əlaməti (fəallıqda 1 qiymət, sahib 2026-12-03)
from . import records_correction  # noqa: F401 — «Akademik qeydlər»də «Düzəlt» (2026-12-25)
from . import result_semesters  # noqa: F401 — nəticənin tədris ili / semestri + 25% əlaməti (2026-12-23)
from . import retake_access  # noqa: F401 — 25% / alt qrup müraciəti: açar + əhatə (2026-10-18)
from . import retake_chance  # noqa: F401 — «İmtahan şansı ver» rəsmi qeydi (2026-10-18)
from . import retake_exam_roster  # noqa: F401 — «Təkrar imtahan (25%)» imtahan növü: kəsilənlər + şans (2026-12-22)
from . import retake_fees  # noqa: F401 — 25% təxmini məbləği + təhsil haqqı cədvəli (2026-10-19)
from . import retake_window  # noqa: F401 — 25% müraciət pəncərəsi (İmtahan mərkəzi, 2026-10-19)
from . import schedule  # noqa: F401
from . import schedule_alias  # noqa: F401
from . import schedule_buildings  # noqa: F401 — slotun korpusu, «203 (Korpus 1)» (2026-12-23)
from . import schedule_conflicts  # noqa: F401
from . import schedule_docx_match  # noqa: F401 — cədvəl → tapşırıq sətri (workload, 2026-10-15)
from . import schedule_docx_parse  # noqa: F401
from . import schedule_editor  # noqa: F401
from . import schedule_editor_actions  # noqa: F401
from . import schedule_exports  # noqa: F401
from . import schedule_grid  # noqa: F401
from . import schedule_lock  # noqa: F401
from . import schedule_manage  # noqa: F401
from . import schedule_manage_actions  # noqa: F401
from . import schedule_publish  # noqa: F401
from . import schedule_rooms  # noqa: F401 — dialoqun «Korpus → Otaq» kataloqu (2026-10-17)
from . import schedule_stale_teachers  # noqa: F401 — jurnalı/yükü qalmayan slot müəllimi (2026-11-05)
from . import schedule_suggest  # noqa: F401 — «Uyğun vaxtlar» + otaq tövsiyəsi (2026-10-17)
from . import selfwork_points  # noqa: F401
from . import services  # noqa: F401
from . import status  # noqa: F401
from . import student_group_journals  # noqa: F401 — tələbəni öz qrupunun cari jurnallarına (2026-11-15 bərpa)
from . import student_group_names  # noqa: F401 — tələbənin cari reyestr qrupunun adı (süzgəclər, 2026-10-25)
from . import student_results_read  # noqa: F401 — tələbə nəticələri səhifəsi (2026-12-25)
from . import subgroup_rollup  # noqa: F401
from . import subgroup_students_journals  # noqa: F401 — «Alt qrup tələbələri» hədəf jurnal axtarışı (2026-11-05)
from . import subgroup_students_read  # noqa: F401 — «Alt qrup tələbələri» reyestri (2026-11-05)
from . import subgroup_students_stats  # noqa: F401 — «Alt qrup tələbələri» statistikası (2026-11-05)
from . import subject_codes  # noqa: F401 — vahid QKU-N kod ayırıcısı (legacy delta, 2026-11-11)
from . import subject_merge_apply  # noqa: F401 — açılışın fənn düzəlişi icazəsi (legacy kod toqquşması, 2026-10-26)
from . import subject_recode  # noqa: F401 — köhnə fənn kodu → kart (legacy delta, 2026-11-11)
from . import syllabus_subject_2026_12_01  # noqa: F401 — dosyenin fənn bağı (2026-12-24)
from . import teacher_journal_list  # noqa: F401
from . import transcript  # noqa: F401
from . import transfer  # noqa: F401
from . import twins_repair_2026_11_05b  # noqa: F401 — əkiz jurnallar MR-190/MR-161 (2026-11-05, workload əmri)
from . import (  # noqa: F401 — dublikat fənlər: jurnal + kataloq + kod (2026-11-11, exams əmri)
    duplicate_subjects_2026_11_11,
    duplicate_subjects_similar_2026_11_12,
)
from . import exam_eligibility as eligibility_rules  # noqa: F401
from .absence_credit_read import credit_hours_map, effective_hours  # noqa: F401
from .absence_evidence import absence_counter_preview  # noqa: F401
from .attendance import DEFAULT_ABSENCE_LIMIT_PERCENT  # noqa: F401
from .attendance import attendance_score  # noqa: F401
from .cabinet_policy import transcript_policy  # noqa: F401
from .catalog_registry import build_programs_registry  # noqa: F401
from .catalog_registry import build_subject_catalog  # noqa: F401
from .catalog_registry import can_manage_catalog, can_merge_subjects  # noqa: F401
from .correction_reversals import revert_last_lesson_correction  # noqa: F401
from .corrections import CORRECT_PERMISSION  # noqa: F401
from .corrections import apply_correction, apply_lesson_correction  # noqa: F401
from .curriculum_registry import build_curriculum_editor  # noqa: F401
from .curriculum_registry import can_edit_plans  # noqa: F401
from .finals import effective_exam_score  # noqa: F401
from .gradebook import recompute_absence_hours  # noqa: F401
from .grading_scale import bands_text  # noqa: F401
from .grading_scale import is_custom  # noqa: F401
from .guest_merge import carry_over_map  # noqa: F401
from .guest_roster import add_guest_student  # noqa: F401
from .handover_actions import REVERT_BLOCKER_CODES  # noqa: F401
from .integrity import is_authorized_instructor  # noqa: F401
from .integrity import validate_active_member as validate_active_student_member  # noqa: F401
from .journal_assignment_sources import register_joint_journal_candidates  # noqa: F401
from .journal_assignment_sources import register_teacher_journal_assignments  # noqa: F401
from .journal_assignment_sources import register_teacher_journal_group_hours  # noqa: F401
from .journal_assignment_sources import register_teacher_journal_plan_hours  # noqa: F401
from .journal_workload_shares import sync_workload_journal_shares  # noqa: F401
from .movements import RULES  # noqa: F401
from .page_contexts import _season_label as season_label  # noqa: F401
from .plan_hours import curriculum_hours_for_offering  # noqa: F401
from .plan_hours import plan_hours_for_offering  # noqa: F401
from .plan_hours import program_for_offering  # noqa: F401
from .plan_hours import workload_hours_for_offering  # noqa: F401
from .reaudit_final_projection import inspect_reaudit_exam_target  # noqa: F401
from .reviewed_onomastics_roster import (  # noqa: F401
    append_reviewed_onomastics_roster,
    reviewed_onomastics_access_snapshot,
    reviewed_onomastics_spec,
    undo_reviewed_onomastics_roster,
    validate_reviewed_onomastics_roster,
)
from .reviewed_workload_share import (  # noqa: F401
    create_reviewed_workload_share,
    reviewed_share_preserves_owner,
    undo_reviewed_workload_share,
)
from .semester_open import build_semester_opening  # noqa: F401
from .semester_open import can_open_semester  # noqa: F401
from .semester_open import offering_counts_by_chair  # noqa: F401
from .syllabus_carry import choose_source as choose_syllabus_carry_source  # noqa: F401
from .syllabus_carry import group_language as syllabus_group_language  # noqa: F401
from .syllabus_pdf import render_syllabus_pdf  # noqa: F401
from .syllabus_plan_hours_sync import refresh_offering_syllabus_plan_hours  # noqa: F401
from .syllabus_reuse_targets import instructor_offering  # noqa: F401
from .syllabus_reuse_targets import instructor_offerings  # noqa: F401
from .syllabus_reuse_targets import plan_hours_by_offering  # noqa: F401
from .syllabus_reuse_targets import programs_by_offering  # noqa: F401
from .teaching_activity import instructor_activity  # noqa: F401 — «Kadr analitikası» (2026-10-11)

__all__ = [
    "is_authorized_instructor",
    "language_cohort_navigation",
    "absence_counter_preview",
    "credit_hours_map",
    "effective_hours",
    "carry_over_map",
    "validate_active_student_member",
    "create_reviewed_subject",
    "exact_title_candidates",
    "register_teacher_journal_assignments",
    "register_teacher_journal_group_hours",
    "register_teacher_journal_plan_hours",
    "register_joint_journal_candidates",
    "add_guest_student",
    "CORRECT_PERMISSION",
    "DEFAULT_ABSENCE_LIMIT_PERCENT",
    "REVERT_BLOCKER_CODES",
    "RULES",
    "analytics",
    "apply_correction",
    "apply_lesson_correction",
    "revert_last_lesson_correction",
    "attendance_score",
    "bands_text",
    "build_curriculum_editor",
    "can_manage_catalog",
    "can_merge_subjects",
    "can_edit_plans",
    "can_open_semester",
    "build_programs_registry",
    "build_semester_opening",
    "build_subject_catalog",
    "catalog_console",
    "course_groups",
    "credit_source",
    "dashboard_data",
    "eligibility_rules",
    "entry_standard",
    "exam_score_appeals",
    "exam_score_concession",
    "exam_score_concession_retake",
    "exam_score_retake",
    "exam_score_retake_write",
    "exam_score_oversight",
    "exam_score_stale",
    "exam_score_labels",
    "exam_score_verify",
    "exam_score_ledger",
    "records_correction",
    "student_results_read",
    "gradebook",
    "grading_scale",
    "handover",
    "handover_actions",
    "handover_query",
    "journal_transfer",
    "lesson_author_freeze",
    "instructor_activity",
    "instructor_offering",
    "instructor_offerings",
    "interim_assessment",
    "is_custom",
    "journal_close",
    "journal_hygiene",
    "journal_hygiene_actions",
    "journal_hygiene_rows",
    "journal_removal_read",
    "journal_scope",
    "lab_groups_manage",
    "lab_groups_section",
    "subgroup_students_journals",
    "subgroup_students_read",
    "at_risk_read",
    "subgroup_students_stats",
    "teacher_journal_list",
    "sync_workload_journal_shares",
    "append_reviewed_onomastics_roster",
    "reviewed_onomastics_access_snapshot",
    "reviewed_onomastics_spec",
    "undo_reviewed_onomastics_roster",
    "validate_reviewed_onomastics_roster",
    "create_reviewed_workload_share",
    "reviewed_share_preserves_owner",
    "undo_reviewed_workload_share",
    "kollokvium_notifications",
    "kollokvium_windows",
    "language_levels",
    "legacy_grade_review",
    "legacy_grade_review_actions",
    "legacy_grade_review_counts",
    "legacy_grade_review_page",
    "legacy_grade_review_rows",
    "lessons_log",
    "movements",
    "student_group_journals",
    "offering_chairs",
    "oversight_cells",
    "offering_counts_by_chair",
    "part_time",
    "plan_hours_by_offering",
    "refresh_offering_syllabus_plan_hours",
    "plan_hours_for_offering",
    "curriculum_hours_for_offering",
    "inspect_reaudit_exam_target",
    "effective_exam_score",
    "choose_syllabus_carry_source",
    "syllabus_group_language",
    "cohort_plans",
    "programs_by_offering",
    "workload_hours_for_offering",
    "program_for_offering",
    "recompute_absence_hours",
    "render_syllabus_pdf",
    "retake_access",
    "credit_recognition_read",
    "exempt_final",
    "exempt_final_write",
    "exam_chance_lookup",
    "retake_chance",
    "retake_exam_roster",
    "result_semesters",
    "retake_fees",
    "retake_window",
    "schedule",
    "schedule_alias",
    "schedule_buildings",
    "schedule_conflicts",
    "schedule_docx_match",
    "schedule_docx_parse",
    "schedule_editor",
    "schedule_editor_actions",
    "schedule_exports",
    "schedule_grid",
    "schedule_lock",
    "schedule_manage",
    "schedule_manage_actions",
    "schedule_publish",
    "schedule_rooms",
    "schedule_stale_teachers",
    "schedule_suggest",
    "season_label",
    "selfwork_points",
    "services",
    "status",
    "student_group_names",
    "subgroup_rollup",
    "subject_merge_apply",
    "transcript",
    "transcript_policy",
    "transfer",
    "twins_repair_2026_11_05b",
    "duplicate_subjects_2026_11_11",
    "duplicate_subjects_similar_2026_11_12",
    "exam_journal_scope",
    "exam_taker_placement_2026_11_11",
    "subject_codes",
    "syllabus_subject_2026_12_01",
    "subject_recode",
]

from .plan_hours_load import official_hours_for_offering  # noqa: E402,F401
from .practical_label import offering_is_practical  # noqa: E402,F401

__all__.append("offering_is_practical")
__all__.append("official_hours_for_offering")  # sahib 2026-12-05: «Dərs yükü» sətrinin rəsmi saatı (sillabus)

from .journal_assignment_sources import register_history_restore_actions  # noqa: E402,F401
from .reviewed_catalog import create_reviewed_subject, exact_title_candidates  # noqa: E402,F401

__all__.append("register_history_restore_actions")

# SYS-1 (2026-11-03): köçürülmüş giriş balını köhnə rəsmi vərəqə bərabərləşdirmək — legacy_import delta fazası.
from .legacy_entry_alignment import EntryAlignment, EntryTarget, align_archive_entries  # noqa: E402,F401

__all__ += ["EntryAlignment", "EntryTarget", "align_archive_entries"]

# 2026-11-26: qrupa yeni yaradılan tələbə qrupun cari jurnallarına (accounts qəbul yolu çağırır).
from .student_group_journals import enroll_new_student as enroll_new_student_in_group_journals  # noqa: E402,F401

__all__.append("enroll_new_student_in_group_journals")


def language_cohort_navigation(request, capabilities):
    """Use the same cached visibility and URL as the cabinet sidebar."""
    from .templatetags.language_cohort_links import language_cohort_nav

    return language_cohort_nav({"request": request, "role_capabilities": capabilities})


# Sahib 2026-12-05: rəsmi saata qədər «Passiv» dərslərin avto-doldurulması — dərs yükü hədəfləri qoşur və tətikləyir.
from .passive_autofill import register_passive_targets  # noqa: E402,F401
from .passive_autofill import schedule as schedule_passive_autofill  # noqa: E402,F401

__all__ += ["register_passive_targets", "schedule_passive_autofill"]

# Sahib 2026-12-09: kilidli jurnal xanasından «RİM-ə müraciət yaz» — müraciət formasının mövzu + mətni (id-lərdən).
from .journal_cell_application import cell_application_prefill as journal_cell_application_prefill  # noqa: E402,F401

__all__.append("journal_cell_application_prefill")

# Sahib 2026-12-18: «İmtahan statistikaları» — Midterm (0–30 / köhnə K1–K3 0–10) və yekun nəticə analitikası.
from . import result_analytics, result_analytics_common  # noqa: E402,F401

__all__ += ["result_analytics", "result_analytics_common"]

# QA 2026-12-19: silinən yük sətrinin tək başına açdığı BOŞ jurnal söndürülür (workload ``delete_row``).
from . import load_row_journal_retire  # noqa: E402,F401

__all__.append("load_row_journal_retire")

# Laboratoriya yarışı (2026-12-25): tələbənin aktiv akademik qrupu.
from .student_group_read import active_student_group  # noqa: E402,F401

__all__.append("active_student_group")
from .uomg_overall import student_averages  # noqa: E402,F401

__all__.append("student_averages")
