"""View-as SİYASƏT datası — hansı marşrut, hansı rol, hansı hədəf.

`view_as.py` bu siyasəti TƏTBİQ edir; burada isə yalnız siyasətin özü saxlanılır.
Bölgünün səbəbi praktikdir: siyasət siyahıları (imtahan əməliyyatları, mutasiya
edən GET-lər, qadağan olunmuş hədəf rolları) tez-tez dəyişir və hər dəyişiklik
servis məntiqini oxumağı çətinləşdirirdi; modul da ölçü büdcəsini keçmişdi.

Bütün adlar `view_as`-dan re-export olunur — mövcud importlar qırılmır.
"""

from ..models import ProfileRole

#: İmtahan Mərkəzinin LIMITED rejimdə YAZA bildiyi marşrutlar.
#:
#: Siyahı təxminlə deyil, layihənin BÜTÜN mutasiya marşrutlarının (128 ədəd)
#: təsnifatından çıxarılıb: hər marşrutun view-u oxunub, sonra ayrıca əks-yoxlama
#: (red team) keçidində «imtahandan kənar akademik nəticəyə, HR/şəxsi məlumata
#: və ya rol/icazəyə toxunanlar» geri endirilib. Təsnifat arxivi:
#: ``docs/audits/2026-08-emsarena-tam-audit/faza6-view-as-marsrut-tesnifati.json``.
#:
#: Siyahıya DAXİL EDİLMƏYƏNLƏRDƏN bilinməli olanlar:
#:  * ``exams:exam_center_ticket_remove`` — tələbəni imtahandan çıxarır və
#:    ``sync_attempt_to_journal`` körpüsü ilə jurnala 0 (F) yazır; bu, imtahan
#:    əməliyyatı deyil, akademik nəticədir.
#:  * ``accounts:exam_chance`` — final biletinin proktorinq sübutunu (removed_by,
#:    removal_reason, reconnect_count) snapshot-suz silir.
#:  * ``exams:question_submission_*`` (müəllim tərəfi) — göndərişi qəbul edən
#:    marşrutla birlikdə verilsə, eyni aktor həm göndərişi uydurar, həm qəbul edər.
EXAM_OPERATION_URL_NAMES = frozenset(
    {
        "exams:add_exam_question",
        "exams:ai_generate_bank_questions",
        "exams:ai_generate_question_bank",
        "exams:bank_question_add",
        "exams:bank_question_edit",
        "exams:create_exam",
        "exams:delete_exam",
        "exams:delete_exam_question",
        "exams:duplicate_exam",
        "exams:edit_exam",
        "exams:edit_exam_question",
        "exams:exam_bank_picker",
        "exams:exam_center_room_end_all",
        "exams:exam_center_room_open_all",
        "exams:exam_center_room_start_all",
        "exams:exam_center_session_cancel",
        "exams:exam_center_session_end",
        "exams:exam_center_session_open_entry",
        "exams:exam_center_session_start",
        "exams:exam_center_ticket_readmit",
        "exams:exam_center_ticket_reentry",
        "exams:exam_center_ticket_resume",
        "exams:exam_center_ticket_seat",
        "exams:exam_language_manager",
        "exams:grant_extra_attempt",
        "exams:grant_extra_attempt_group",
        "exams:permanent_delete_exam",
        "exams:process_question_bank",
        "exams:question_bank_bulk_add",
        "exams:question_bank_detail",
        "exams:question_bank_list",
        "exams:question_bank_update",
        "exams:question_submission_decide",
        "exams:restore_exam",
        "exams:start_text_extraction",
        "exams:teacher_questions_bank",
        "exams:test_question_bank",
        "exams:toggle_exam_active",
        "exams:toggle_exam_archive",
        "exams:toggle_exam_results_visibility",
    }
)

#: RİM (İKT) rəhbərinin LIMITED rejimdə yaza bildiyi marşrutlar.
#:
#: SAHİB QƏRARI (2026-09-06): «RİM başqasının yerinə yaza bilər, amma RİM izi
#: düşsün ki, bunu RİM edib». Əvvəl siyahı BOŞ idi — yəni RİM baxış rejimində
#: heç bir düymə işləmirdi və istifadəçi «məni jurnaldan atır» deyirdi.
#:
#: Qərarın şərti İZDİR, səlahiyyət deyil. İki qat iz yazılır:
#:   1. middleware hər icazəli yazma üçün ƏSL aktor adına audit sətri yazır
#:      (``_audit_view_as_write``);
#:   2. `core.audit.log_action` və jurnalın öz bal auditi
#:      (`registrar.grade_audit.log_grade_changes`) sətrə ``impersonation``
#:      möhürü (RİM-in id/username + rejim) qoyur.
#: Yəni jurnal tarixçəsində dəyişikliyin arxasında RİM-in durduğu görünür.
#:
#: Sənədli düzəliş axını (`journal.correct` → PDF) YENƏ DƏ RİM-in ÖZ kimliyi
#: ilə işləyir; bu siyahı gündəlik jurnal əməliyyatları üçündür.
#:
#: SAHİB 2026-11-27 bunu bal/davamiyyət/dərs üçün ƏVƏZ edir: «baxış icazəsi olanlar da edə bilməsin» — jurnalın
#: xana və dərs yazısı (:data:`JOURNAL_MARK_WRITE_URL_NAMES`) view-as-in HEÇ BİR rejimində işləmir; RİM onu öz
#: hesabı ilə edir (izi onsuz da RİM-in adınadır). Siyahıda yalnız alt-qrup siyahısı qalır.
IKT_TECHNICAL_URL_NAMES = frozenset(
    {
        "registrar:journal_guest_add",
        "registrar:journal_guest_remove",
    }
)

#: Jurnalın xana (q/b, i/e, bal) və dərs yazma səthləri — view-as altında (FULL / LIMITED / READONLY) BAĞLIDIR
#: (sahib 2026-11-27). Hədəf müəllimin adından yazılan qeyd müəllimin yazısı kimi görünürdü.
JOURNAL_MARK_WRITE_URL_NAMES = frozenset(
    {
        "registrar:journal_detail",
        "registrar:joint_journal",
        "registrar:journal_lesson_action",
        "registrar:journal_kollokvium_save",
        "registrar:journal_selfwork_action",
        "registrar:journal_coursework_save",
        "registrar:journal_activate_slot",
        "registrar:journal_practical_toggle",
        # Təhlükəsizlik auditi 2026-12-12 (JOURNAL-02): bal / i-e / üzrlü / siyahı yazan qalan marşrutlar.
        # FULL rejimdə (rektor, təşkilat sahibi …) bunlar hədəfin adı ilə yazılırdı. Yeni jurnal yazma
        # marşrutu əlavə olunanda bura da salın — `test_secaudit_20261212_view_as_journal_routes` yıxılır.
        "registrar:journal_creative_work_save",
        "registrar:journal_unwritten_action",  # yazılmamış qeydin bərpası (2026-12-23)
        "registrar:journal_unwritten_withdraw",
        "registrar:correction_apply",
        "registrar:correction_delete",
        "registrar:excused_management",
        "registrar:absence_credit_apply",
        "registrar:journal_subject_exempt",
        "registrar:journal_subject_exempt_restore",
        "registrar:journal_roster_restore_apply",
        "registrar:journal_lab_groups_action",
        "registrar:rubric_grade",
        "accounts:journal_close",
    }
)

#: Təhlükəsizlik auditi 2026-12-12 (PLAT-02): imtahan / Midterm / apellyasiya / güzəşt / 25% nəticə balı
#: view-as altında HEÇ BİR rejimdə yazılmır. Əvvəl FULL rejimli prorektor İmtahan Mərkəzi rəhbərinin
#: adından ``final_score.entry`` yazırdı (öz rolunda bu açar yoxdur). Bal yalnız öz hesabla dəyişir.
EXAM_SCORE_WRITE_URL_NAMES = frozenset(
    {
        "accounts:records_student_correct",  # «Akademik qeydlər» → «Düzəlt» (2026-12-25)
        "accounts:exam_score_entry",
        "accounts:exam_score_draft",
        "accounts:exam_score_chance",
        "accounts:exam_score_import_preview",
        "accounts:exam_score_import_apply",
        "accounts:kollokvium_windows",
        "appeals:review_appeal",
        "retake:result",
        "retake:result_appeal",
        "retake:decision",
        # İmtahan cavabının yoxlanması / ləğv / bərpa / açar düzəlişi — cəhd balını dəyişir, jurnala körpü ilə düşür.
        "exams:teacher_check_attempt",
        "exams:ai_grade_answer",
        "exams:exam_center_attempt_annul",
        "exams:exam_center_ticket_annul",
        "exams:exam_center_attempt_restore",
        "appeals:key_correction_apply",
        "appeals:key_correction_revoke",
    }
)

#: Eyni qayda yol prefiksi ilə — ``/accounts/imtahan-bali/`` altındakı hər yeni POST marşrutu da tutulsun.
EXAM_SCORE_WRITE_PATH_PREFIXES = ("/accounts/imtahan-bali/",)


def is_exam_score_write(url_name, path) -> bool:
    return url_name in EXAM_SCORE_WRITE_URL_NAMES or str(path or "").startswith(EXAM_SCORE_WRITE_PATH_PREFIXES)


#: LIMITED rejimdə rol → icazəli yazma marşrutları.
LIMITED_WRITE_ALLOWLIST = {
    ProfileRole.EXAM_CENTER: EXAM_OPERATION_URL_NAMES,
    ProfileRole.EXAM_CENTER_HEAD: EXAM_OPERATION_URL_NAMES,
    ProfileRole.EXAM_CENTER_STAFF: EXAM_OPERATION_URL_NAMES,
    ProfileRole.IKT_REHBER: IKT_TECHNICAL_URL_NAMES,
}

#: LIMITED aktor bu rollardakı istifadəçini hədəf seçə bilməz.
#:
#: Qayda: «Heç biri avtomatik olaraq bütün məxfi akademik, HR və ya şəxsi
#: məlumatlara məhdudiyyətsiz giriş almamalıdır.» İdarəçi və HR hesabları məhz
#: o məlumatın toplandığı yerdir.
#:
#: DİQQƏT — bu siyahı ƏL İLƏ YAZILMIR. Əvvəllər yazılırdı və beş ad saxlayırdı
#: (org_owner, org_admin, hr, rector, vice_rector). Problem odur ki, «idarəçi
#: kimdir» sualının cavabı BAŞQA YERDƏ verilir: `ProfileRole` istənilən rola
#: `org_admin` aliasını `ADMIN_EQUIVALENT_ROLE_NAMES`-ə görə VƏ ya `level >= 80`
#: şərtinə görə verir. Yəni `department_head` (80), `senior_instructor` (80),
#: `vice_dean` (85) faktiki olaraq org-admin oxu səthinə sahibdir, amma əl ilə
#: yazılmış siyahıda yox idi — imtahan mərkəzi (85) kafedra müdirinə keçib
#: bütün tenant idarəetmə bölmələrini aça bilirdi.
#:
#: İndi siyahı həmin mənbədən TÖRƏDİLİR, ona görə mənbə dəyişəndə burası da
#: dəyişir. Səviyyə şərti isə ayrıca tətbiq olunur (aşağıda), çünki tenant öz
#: adı ilə yeni rol yarada bilər.
LIMITED_FORBIDDEN_TARGET_ROLES = frozenset(ProfileRole.ADMIN_EQUIVALENT_ROLE_NAMES | {ProfileRole.HR})

#: `org_admin` aliasının səviyyə əsaslı verildiyi hədd. `aliases_for_membership_role`
#: ilə eyni mənbədən oxunur.
ADMIN_ALIAS_LEVEL = ProfileRole.LEVELS.get(ProfileRole.ORG_ADMIN, 80)

#: GET ilə çağırılsa da SERVER VƏZİYYƏTİNİ dəyişən marşrutlar.
#:
#: View-as qapısı HTTP metoduna bağlı idi (`GET/HEAD/OPTIONS/TRACE` = təhlükəsiz),
#: yəni bu marşrutlar həm rejim yoxlamasından, həm də audit qeydindən qaçırdı:
#: READONLY aktor sadəcə linkə keçməklə İŞLƏYƏN CANLI İMTAHANI bitirə bilirdi
#: (`live_create_session_by_slug` əvvəlcə aktiv sessiyaları `finish_session` edir,
#: sonra yenisini yaradır) və audit-də heç bir iz qalmırdı.
#:
#: Siyahının köhnəlməməsi `apps/accounts/tests/test_view_as.py`-dakı skan testi
#: ilə qorunur: marşrut cədvəlində metod qapısı olmayan YENİ mutasiya edən view
#: peyda olarsa test düşür.
MUTATING_GET_URL_NAMES = frozenset(
    {
        "liveExam:create_session_slug",
    }
)

#: İcazənin tam yenidən yoxlanma intervalı (saniyə). Aralıq sorğularda yalnız


#: Axtarış panelinin rol süzgəci (``?role=``) → normallaşdırılmış rol adları.
ROLE_FILTER_MAP = {
    "teacher": {
        ProfileRole.TEACHER,
        ProfileRole.ASSISTANT_TEACHER,
        "instructor",
        "professor",
        "associate_professor",
        "assistant",
        "lab_assistant",
    },
    "student": {ProfileRole.STUDENT, ProfileRole.LEAD_STUDENT},
    # Sahib 2026-10-26: məzun / xaric (arxiv üzvlüyü). Süzgəc YALNIZ arxiv hədəfləri görən
    # aktora (``ARCHIVE_VIEWER_ROLE_NAMES`` + superadmin) mənalıdır — başqasında boş siyahıdır.
    "alumni": {"alumni"},
    "admin": {ProfileRole.ORG_OWNER, ProfileRole.ORG_ADMIN, "board_chair", "rector", "vice_rector"},
    # «Əməkdaşlar» = inzibati vəzifəlilər də daxil (sahib 2026-09-21): tədris
    # şöbəsi, RİM, imtahan mərkəzi, inzibati şöbə, tələbə xidmətləri, dekanlıq,
    # kafedra müdiri, koordinator, qəyyum, HR, tyutor, adi üzv.
    "staff": {
        "lab_assistant",
        ProfileRole.HR,
        ProfileRole.MEMBER,
        ProfileRole.IKT_REHBER,
        ProfileRole.RIM_STAFF,
        ProfileRole.EXAM_CENTER,
        ProfileRole.EXAM_CENTER_HEAD,
        ProfileRole.EXAM_CENTER_STAFF,
        "tutor",
        "dean",
        "vice_dean",
        "department_head",
        "chair_head",
        "teaching_office_head",
        "teaching_office_staff",
        "admin_unit_head",
        "student_services",
        "program_coordinator",
        "trustee",
        "quality_control_head",
        "quality_control_staff",
        # Monitorinq şöbəsi (sahib 2026-11-19) — «Əməkdaşlar» süzgəcində HƏDƏF; view-as AKTORU deyil (keyfiyyət kimi).
        "monitoring_head",
        "monitoring_staff",
        # Əcnəbi tələbələrlə iş şöbəsi (sahib 2026-11-25) — «Əməkdaşlar» süzgəcində HƏDƏF.
        "foreign_students_head",
        "foreign_students_staff",
        "foreign_level_staff",
        # Dekanlıq laborantı (sahib 2026-11-27).
        "dean_office_assistant",
    },
}


#: ARXİV hədəfi (məzun / xaric — ``access_state='archived'``, `alumni` üzvlüyü) görə bilən
#: rollar — sahib 2026-10-26: «məzun olsa da nəticələrinə, giriş-çıxışına profilə bax-dan
#: baxa bilim». RİM rəhbəri (`ikt_rehber`) və RİM əməkdaşı; superadmin həmişə (kodda).
#: Arxiv hədəfinə baxış rejimdən ASILI OLMAYARAQ YALNIZ-OXUDUR (READONLY) — bax
#: ``view_as.validate_target``; hesabın öz girişi isə bağlı qalır (``identity``).
ARCHIVE_VIEWER_ROLE_NAMES = frozenset({ProfileRole.IKT_REHBER, ProfileRole.RIM_STAFF})
