"""
URL patterns for accounts app.
"""

from django.contrib.auth import views as auth_views
from django.urls import include, path

from . import views
from .journal_remote_access import journal_remote_auth
from .views import academic_records as academic_records_views
from .views import account_password_reset as password_reset_views
from .views import account_username_change as username_change_views
from .views import accounting as accounting_views
from .views import accounting_rates as accounting_rates_views
from .views import application_stats as application_stats_views
from .views import cabinet_film as cabinet_film_views
from .views import cabinet_film_watch as cabinet_film_watch_views
from .views import change_oversight_detail as change_oversight_detail_views
from .views import creative_work_subjects as creative_work_subjects_views
from .views import exam_score_chance as exam_score_chance_views
from .views import exam_score_draft as exam_score_draft_views
from .views import exam_score_entry_changes as exam_score_changes_views
from .views import exam_score_import as exam_score_import_views
from .views import group_lead as group_lead_views
from .views import hr_analytics as hr_analytics_views
from .views import journal_hygiene as journal_hygiene_views
from .views import journal_removals as journal_removals_views
from .views import lessons_log_lazy as lessons_log_lazy_views
from .views import login_stats as login_stats_views
from .views import network_zone_page
from .views import remote_journal_access as remote_journal_access_views
from .views import schedule_download
from .views import science_room_page as science_room_page_views
from .views import science_room_saves as science_room_views
from .views import session_ping as session_ping_views
from .views import subgroup_students as subgroup_students_views
from .views import subgroup_students_export as subgroup_students_export_views
from .views.auth import privileged_otp as privileged_otp_views
from .views.auth import totp as totp_views
from .views.auth import totp_enroll as totp_enroll_views
from .views.auth import two_step as two_step_views
from .views.profile import publish_notification_count as publish_notification_count_views
from .views.profile import statistics_export_metrics as statistics_export_metrics_views
from .views.profile.faq import login_help
from .views.profile.faq_editor import edit_guide, editor, upload_guide
from .views.profile.faq_media import faq_media, login_media
from .views.profile.faq_section_help import section_help
from .views.student_group_graduate import student_group_graduate

app_name = "accounts"

urlpatterns = [
    path("sebeke/jurnal-auth/", journal_remote_auth, name="journal_remote_auth"),
    path("faq/video-upload/yeni/", upload_guide, name="faq_video_upload_create"),
    path("faq/video-upload/<slug:key>/", upload_guide, name="faq_video_upload_edit"),
    path("faq/idarə/", editor, name="faq_video_editor"),
    path("faq/idarə/yeni/", edit_guide, name="faq_video_create"),
    path("faq/idarə/<slug:key>/", edit_guide, name="faq_video_edit"),
    # Authentication
    # Şəbəkə zonası izah səhifəsi — nginx kənardan /jurnal/ və /manage/ sorğularını bura yönləndirir.
    path("sebeke/<slug:area>/", network_zone_page.network_zone_denied, name="network_zone_denied"),
    # Sahib 2026-10-10 (URL auditi A5/B8): açıq qeydiyyat axını SİLİNDİ — `register/`,
    # `verify-code/`, `verify-email/`, `resend-code/`. Hesabları universitet yaradır.
    # Audit 2026-09-28 SA-01/SA-02: köhnə JSON OTP marşrutları (`send-otp/`,
    # `verify-otp/`, `resend-otp/`) silindi — heç bir UI istifadə etmirdi, amma
    # parolsuz giriş (yalnız e-poçt OTP) və hesab orakulu yaradırdı.
    # First-login: provisioned users set their own password + verify email.
    path("login/help/", login_help, name="login_help"),
    path("login/help/media/<slug:key>/<str:extension>/", login_media, name="faq_public_media"),
    path("faq/section/<slug:section>/", section_help, name="faq_section_help"),
    path("faq/media/<slug:key>/<str:extension>/", faq_media, name="faq_media"),
    path("set-password/", views.set_initial_password_view, name="set_initial_password"),
    # 2026-12-12 (PLAT-05): kənardan girən ``*`` rollu hesab — e-poçt kodu ilə «Giriş təsdiqi».
    path("giris-tesdiqi/", privileged_otp_views.privileged_otp_view, name="privileged_otp"),
    # 2026-12-19 (sərtləşdirmə): kənardan superadmin / RİM rəhbəri — Authenticator kodu (TOTP) və qoşulma.
    path("giris-totp/", totp_views.totp_verify_view, name="totp_verify"),
    path("totp-qosul/", totp_enroll_views.totp_enroll_view, name="totp_enroll"),
    # 2026-12-24 (sahib): könüllü iki addımlı giriş — istəyən hər hesab özü qoşur.
    path("iki-addimli-giris/", two_step_views.two_step_settings_view, name="two_step"),
    path("giris-kodu/", two_step_views.two_step_verify_view, name="two_step_verify"),
    # 2026-10-17: girişdən sonra boş FİN / telefon / e-poçtun məcburi tamamlanması (apps/accounts/profile_completion.py).
    path("complete-profile/", views.complete_profile_view, name="complete_profile"),
    # 2026-12-21 (sahib): məcburi kabinet videosu — səhifə, baxış siqnalı, «sonra» / möhlət, film faylı, RİM izləməsi.
    path("video-telimat/", cabinet_film_views.cabinet_film_page, name="cabinet_film"),
    path("video-telimat/baxis/", cabinet_film_views.cabinet_film_beat, name="cabinet_film_beat"),
    path("video-telimat/sonra/", cabinet_film_views.cabinet_film_later, name="cabinet_film_later"),
    path("video-telimat/film.<str:extension>", cabinet_film_views.cabinet_film_media, name="cabinet_film_media"),
    path("video-izleme/azad/", cabinet_film_watch_views.cabinet_film_exempt, name="cabinet_film_exempt"),
    path("video-izleme/export/", cabinet_film_watch_views.cabinet_film_export, name="cabinet_film_export"),
    # Login: generic /login/ artıq PORTAL SEÇİMİ (tələbə vs müəllim/əməkdaş);
    # əsl login formaları ayrı, ROL-QAPILI URL-lərdədir.
    path(
        "login/",
        views.login_portal,
        name="login",
    ),
    path(
        "login/muellim/",
        views.CustomLoginView.as_view(audience="staff"),
        name="staff_login",
    ),
    path(
        "login/telebe/",
        views.CustomLoginView.as_view(audience="student"),
        name="student_login",
    ),
    path("logout/", views.logout_view, name="logout"),
    # Açıq səhifənin «buradayam» pingi + təzə CSRF tokeni (sahib 2026-10-27; static/js/core/session_keepalive.js).
    path("session/ping/", session_ping_views.session_ping, name="session_ping"),
    # Password reset
    path(
        "password-reset/",
        views.NamespacedPasswordResetView.as_view(),
        name="password_reset",
    ),
    path(
        "password-reset/done/",
        views.NamespacedPasswordResetDoneView.as_view(),
        name="password_reset_done",
    ),
    path(
        "reset/<uidb64>/<token>/",
        views.NamespacedPasswordResetConfirmView.as_view(),
        name="password_reset_confirm",
    ),
    path(
        "reset/done/",
        auth_views.PasswordResetCompleteView.as_view(template_name="accounts/password_reset_complete.html"),
        name="password_reset_complete",
    ),
    # Cabinet entries — canonical role-aware entry plus visible audience aliases.
    path("kabinet/", views.cabinet_entry, name="cabinet"),
    path("kabinet/telebe/", views.student_cabinet_entry, name="student_cabinet"),
    path("kabinet/muellim/", views.staff_cabinet_entry, name="staff_cabinet"),
    # Dashboards
    path("dashboard/", views.dashboard, name="dashboard"),
    path("dashboard/student/", views.student_dashboard, name="student_dashboard"),
    path("dashboard/teacher/", views.teacher_dashboard, name="teacher_dashboard"),
    # Global search (⌘K command palette) — role/tenant-aware JSON.
    path("search/", views.global_search, name="global_search"),
    # Profile
    path("profile/", views.user_profile, name="profile"),
    path("profile/statistics/export-csv/", views.statistics_export_csv, name="statistics_export_csv"),
    # Sahib 2026-12-19: «Bildiriş göndər»də seçilən qruplarda neçə nəfər var.
    path(
        "profile/publish-notification/count/",
        publish_notification_count_views.publish_notification_recipient_count,
        name="publish_notification_recipient_count",
    ),
    # Sahib 2026-12-22: «Bildiriş göndər» → «Bir nəfərə» — şəxs axtarışı.
    path(
        "profile/publish-notification/people/",
        publish_notification_count_views.publish_notification_person_search,
        name="publish_notification_person_search",
    ),
    # Codex audit §7 (2026-09-13): ekranda görünən rol-aware göstəricilərin CSV-si
    # (köhnə «Göndərişlər (CSV)» köhnə selector xülasəsini verir — ikisi də qalır).
    path(
        "profile/statistics/export-metrics-csv/",
        statistics_export_metrics_views.statistics_export_metrics_csv,
        name="statistics_export_metrics_csv",
    ),
    # Staff iyerarxik akademik-qeyd icmalı ("Akademik qeydlər" profil bölməsi) —
    # cross-domain (registrar nəticələr + organizations strukturu) inteqrasiya
    # endpoint-ləri accounts-dadır (modul-sərhəd dövrünü önləmək üçün).
    path("profile/academic-records/data/", academic_records_views.records_overview_data, name="records_overview_data"),
    path(
        "profile/academic-records/summary/",
        academic_records_views.records_overview_summary,
        name="records_overview_summary",
    ),
    path(
        "profile/academic-records/student/",
        academic_records_views.records_student_detail,
        name="records_student_detail",
    ),
    path(
        "profile/academic-records/search/faculty/", academic_records_views.faculty_search, name="records_faculty_search"
    ),
    path(
        "profile/academic-records/search/department/",
        academic_records_views.department_search,
        name="records_department_search",
    ),
    path(
        "profile/academic-records/search/program/", academic_records_views.program_search, name="records_program_search"
    ),
    path("profile/academic-records/search/group/", academic_records_views.group_search, name="records_group_search"),
    path(
        "profile/academic-records/search/student/", academic_records_views.student_search, name="records_student_search"
    ),
    # Elektron jurnal siyahısının müəllim filtri (İKT rəhbəri/admin) — searchable picker.
    path(
        "profile/academic-records/search/teacher/",
        academic_records_views.journal_teacher_search,
        name="journal_teacher_search",
    ),
    # P3.1 + P3.2 — progressive enhancement endpoints. Heç bir mövcud URL
    # toxunulmur; bunlar JS-li klientlər üçün lazy-load üçündür.
    path(
        "profile/api/sections/<str:section>/",
        views.profile_section_fragment,
        name="profile_section_fragment",
    ),
    # «Keçilmiş dərslər» — tənbəl KPI / «qeydə alınmayıb» və gün siyahısının növbəti səhifəsi (PERF 2026-11-11).
    path("profile/api/lessons-log/insights/", lessons_log_lazy_views.lessons_log_insights, name="lessons_log_insights"),
    path("profile/api/lessons-log/rows/", lessons_log_lazy_views.lessons_log_rows, name="lessons_log_rows"),
    path(
        "profile/api/badges/",
        views.profile_badges_api,
        name="profile_badges_api",
    ),
    # «Akademik fəaliyyət» qeydləri (profil redaktəsi) + şifrə-dəyişmə OTP.
    path(
        "profile/api/academic-items/",
        views.academic_items_api,
        name="academic_items_api",
    ),
    path(
        "profile/api/password-otp/",
        views.change_password_otp_request,
        name="change_password_otp_request",
    ),
    path("profile-avatar/<int:user_id>/", views.profile_avatar, name="profile_avatar"),
    # 2026-10-01: profil şəklini yerində yüklə / dəyiş / sil (JSON).
    path("profile/api/avatar/", views.profile_avatar_api, name="profile_avatar_api"),
    # Laboratoriya otağı — tam pəncərəli səhifə (2026-12-04; dərin keçid: ?room=<fənn>&open=<təcrübə>).
    path("profile/lab/", science_room_page_views.science_room_page, name="science_room_page"),
    # Laboratoriya otağı (2026-11-29) — istifadəçinin saxladığı təcrübələr (model: apps.labs).
    path("profile/api/science-room/saves/", science_room_views.science_saves, name="science_saves"),
    path(
        "profile/api/science-room/saves/<int:pk>/",
        science_room_views.science_save_detail,
        name="science_save_detail",
    ),
    path(
        "profile/api/science-room/saves/<int:pk>/delete/",
        science_room_views.science_save_delete,
        name="science_save_delete",
    ),
    path("profile/api/grades-notice/ack/", views.grades_notice_ack, name="grades_notice_ack"),
    # "View as" — səlahiyyətli rolların başqa istifadəçinin profilinə baxışı
    path("view-as/search/", views.view_as_search, name="view_as_search"),
    path("view-as/start/", views.view_as_start, name="view_as_start"),
    path("view-as/stop/", views.view_as_stop, name="view_as_stop"),
    path("users/<str:username>/", views.public_user_profile, name="public_profile"),
    # Role management
    path("manage-roles/", views.manage_roles, name="manage_roles"),
    # URL auditi A6 (2026-10-10): köhnə `grading-queue/` səhifəsi silindi — kabinetin
    # `?section=pending-review` bölməsi onu əvəz edir. `dashboard/student/` isə
    # `dashboard/teacher/` kimi kabinetə yönləndirir.
    # Assigned items
    path("assigned-exams/", views.assigned_exams, name="assigned_exams"),
    path("assigned-courses/", views.assigned_courses, name="assigned_courses"),
    path("my-results/", views.my_results, name="my_results"),
    path("pending-answers/", views.pending_answers, name="pending_answers"),
    path("my-results/<str:item_type>/<int:item_id>/", views.my_result_detail, name="my_result_detail"),
    # Pending review
    path("pending-review/", views.pending_review, name="pending_review"),
    path(
        "pending-review/<str:item_type>/<int:item_id>/",
        views.pending_review_detail,
        name="pending_review_detail",
    ),
    path("review-results/", views.review_results, name="review_results"),
    path("review-results/export.xlsx", views.review_results_export, name="review_results_export"),
    path(
        "review-results/<str:item_type>/<int:item_id>/",
        views.review_result_detail,
        name="review_result_detail",
    ),
    # RBAC management
    path("role-assignment/", views.role_assignment, name="role_assignment"),
    path(
        "student-organization-management/",
        views.student_organization_management,
        name="student_organization_management",
    ),
    path(
        "student-organization-invitation/",
        views.student_org_invitation_action,
        name="student_org_invitation_action",
    ),
    # URL auditi B3/A7 (2026-10-10): `student-leave-organization/` (özbaşına təşkilatdan
    # çıxış) və `student-organization-request/` (istənilən təşkilata qoşulma müraciəti)
    # SİLİNDİ — reyestr hərəkəti iş axınını yan keçirdilər.
    path("permission-editor/", views.permission_editor, name="permission_editor"),
    # Superadmin oversight
    path("superadmin/organizations/", views.superadmin_organizations, name="superadmin_organizations"),
    path("superadmin/ai-settings/", views.superadmin_ai_settings, name="superadmin_ai_settings"),
    path("superadmin/exam-rooms/", views.superadmin_exam_rooms, name="superadmin_exam_rooms"),
    path("kollokvium-windows/", views.kollokvium_windows, name="kollokvium_windows"),
    path("exam-chance/", views.exam_chance, name="exam_chance"),
    # İmtahan Mərkəzi — kağız (yazılı/praktiki) imtahan balının daxil edilməsi
    path("imtahan-bali/", views.exam_score_entry, name="exam_score_entry"),
    # 2026-10-25 — qaralama (avtomatik saxlanma): səhifə yenilənsə də daxil edilən ballar itməsin.
    path("imtahan-bali/qaralama/", exam_score_draft_views.exam_score_draft, name="exam_score_draft"),
    # 2026-12-09 — tələbənin adına klik: 25% / yeni imtahan şansı dialoqu (yalnız final).
    path("imtahan-bali/sans/", exam_score_chance_views.exam_score_chance, name="exam_score_chance"),
    # 2026-09-12 — balların FAYLDAN (XLSX/CSV) köçürülməsi: doldurulmuş şablon,
    # quru icra (heç nə yazmır) və tətbiq (yazı yalnız registrar servisindən).
    path(
        "imtahan-bali/sablon/",
        exam_score_import_views.exam_score_import_template,
        name="exam_score_import_template",
    ),
    path(
        "imtahan-bali/idxal/yoxla/",
        exam_score_import_views.exam_score_import_preview,
        name="exam_score_import_preview",
    ),
    path(
        "imtahan-bali/idxal/tetbiq/",
        exam_score_import_views.exam_score_import_apply,
        name="exam_score_import_apply",
    ),
    # 2026-09-14 (W2 `w2paper`) — «Dəyişən nəticələr» (apellyasiya / sənədli
    # düzəliş) CSV ixracı; bölmənin `?ese_view=changes` cədvəli ilə eyni filtrlər.
    path(
        "imtahan-bali/deyisen-neticeler.csv",
        exam_score_changes_views.exam_score_changes_export,
        name="exam_score_changes_export",
    ),
    # RİM — semestr sonu toplu jurnal bağlaması + bağlanma xəbərdarlığı
    path("jurnal-baglama/", views.journal_close, name="journal_close"),
    # Account management — `delete-account/` (özünü silmə) URL auditi B6 ilə silindi.
    path("superadmin/users/", views.superadmin_user_management, name="superadmin_user_management"),
    # RİM mərkəzi — hesab idarəetməsi (icazə-qapılı: `user.*`, bax
    # apps/organizations/permissions.py «users» kateqoriyası). Superadmin
    # bölməsindən FƏRQLİ: burada rol icazəsi olan istənilən əməkdaş işləyir.
    path("rim/search/", views.rim_user_search, name="rim_user_search"),
    path("rim/user/<int:user_id>/", views.rim_user_detail, name="rim_user_detail"),
    path("rim/action/", views.rim_action, name="rim_action"),
    # «Arxivdən çıxar» (sahib 2026-10-27) — səhv arxivlənmiş cari tələbə; `member.edit`, YALNIZ POST + CSRF.
    path("rim/archive-restore/", views.rim_archive_restore, name="rim_archive_restore"),
    # «Yeni hesab» — tək-tək tələbə/müəllim yaratma. QAPI toplu idxalla EYNİDİR
    # (`user.import`), ona görə bir universitet birini verib digərini unutmur.
    path("rim/create/", views.rim_create_account, name="rim_create_account"),
    path("rim/create/catalog/", views.rim_create_catalog, name="rim_create_catalog"),
    # «Parol sıfırlama» (2026-09-30) — `account.password_reset`; YALNIZ POST + CSRF.
    # Bölmə: `/accounts/profile/?section=account-password-reset`.
    path(
        "password-reset-admin/lookup/",
        password_reset_views.account_password_reset_lookup,
        name="account_password_reset_lookup",
    ),
    path(
        "password-reset-admin/suggest/",
        password_reset_views.account_password_reset_suggest,
        name="account_password_reset_suggest",
    ),
    path(
        "password-reset-admin/reset/",
        password_reset_views.account_password_reset_perform,
        name="account_password_reset_perform",
    ),
    # «İstifadəçi adını dəyiş» (sahib 2026-10-26) — eyni bölmə və icazə; parol toxunulmur. YALNIZ POST + CSRF.
    path(
        "password-reset-admin/username/",
        username_change_views.account_username_change_perform,
        name="account_username_change_perform",
    ),
    path(
        "password-reset-admin/username/suggest/",
        username_change_views.account_username_change_suggest,
        name="account_username_change_suggest",
    ),
    # «Müəllimlər» / «Tələbələr» kataloqu — icazə-qapılı (`people.*`) VƏ struktur
    # scope-una tabe. RİM-dən FƏRQİ: burada dekan/kafedra müdiri yalnız öz
    # alt-ağacını görür (bax apps/accounts/services/people/permissions.py).
    path("people/<str:kind>/list/", views.people_list, name="people_list"),
    path("people/<str:kind>/options/", views.people_options, name="people_options"),
    path("people/person/<int:user_id>/", views.people_detail, name="people_detail"),
    # «Ətraflı» — tam səhifə (yeni tabda), eyni kataloq qapısı ilə (2026-09-08).
    path("people/person/<int:user_id>/page/", views.people_person_page, name="people_person_page"),
    path("people/action/", views.people_action, name="people_action"),
    # Tələbə idarəetməsi (`people.manage_academic`) — kataloqun ÜSTÜNDƏ oturur,
    # paralel ikinci siyahı yaratmır. Hədəf: kart → user id, ön baxış → akademik
    # QEYD id-si (bir tələbənin bir neçə proqram qeydi ola bilər).
    path("people/student/<int:user_id>/card/", views.people_student_card, name="people_student_card"),
    path("people/academic/groups/", views.people_academic_groups, name="people_academic_groups"),
    path(
        "people/academic/<uuid:record_id>/transfer-preview/",
        views.people_transfer_preview,
        name="people_transfer_preview",
    ),
    # Analitika — cədvəldən AYRI endpoint (qrafik + göstəricilər eyni filtrlə).
    path("people/<str:kind>/analytics/", views.people_analytics, name="people_analytics"),
    path("people/<str:kind>/analytics/ai/", views.people_analytics_ai, name="people_analytics_ai"),
    # «Fənn təhvili» (`journal.reassign`) — dərs açılışının başqa müəllimə
    # verilməsi. Domen məntiqi registrar-dadır (apps/registrar/handover*.py);
    # burada yalnız profil bölməsinin JSON səthi var. Hamısı fail-closed:
    # icazəsiz aktor `has_access: false` alır, POST isə 403.
    path("handover/teachers/", views.handover_teachers, name="handover_teachers"),
    path("handover/offerings/", views.handover_offerings, name="handover_offerings"),
    path("handover/options/", views.handover_options, name="handover_options"),
    # Sahib 2026-12-18: təsdiq pəncərəsinin saat + yük bloku (fənnin saatı, bölünmə, yeni müəllimin yükü).
    path("handover/preview/", views.handover_preview, name="handover_preview"),
    path("handover/history/", views.handover_history, name="handover_history"),
    path("handover/action/", views.handover_action, name="handover_action"),
    # «Cədvəl idarəetməsi» (`schedule.manage`) — proqram koordinatoru / RİM /
    # dekanlıq həftəlik cədvəl slotlarını qurur. Domen məntiqi registrar-dadır
    # (apps/registrar/schedule_manage*.py); burada yalnız JSON səthi var:
    # `check` saxlamadan əvvəl konflikti göstərir, `action` yazır/silir.
    # «Müraciətlərim» — YALNIZ «Təyin et» dialoqunun namizəd siyahısı; qalan
    # bütün əməllər apps.applications-ın öz JSON səthinə (/muracietler/api/) gedir.
    path("applications/assignees/", views.applications_assignees, name="applications_assignees"),
    path("schedule-manage/check/", views.schedule_manage_check, name="schedule_manage_check"),
    path("schedule-manage/action/", views.schedule_manage_action, name="schedule_manage_action"),
    # Cədvəl REDAKTORU (matris + hüceyrə dialoqu + drag&drop + park + tövsiyə).
    # Köhnə iki marşrut toxunulmur (registrar səthi hələ onları işlədir);
    # redaktorun bütün əməlləri allow-list ilə TƏK giriş nöqtəsindədir.
    path("my-schedule/export/", schedule_download.download, {"personal": True}, name="my_schedule_export"),
    path("schedule-manage/export/", schedule_download.download, {"personal": False}, name="schedule_manage_export"),
    path("schedule-manage/editor/", views.schedule_editor_action, name="schedule_editor_action"),
    # «Registrar (kataloq)» — kabinet bölməsinin dialoq əməlləri (2026-09-09).
    path("registrar-catalog/action/", views.registrar_catalog_action, name="registrar_catalog_action"),
    # «Tələbə idxalı» (`user.import`) — şablon + quru icra + tətbiq. Panel
    # server-render-lidir; bu üç marşrut yalnız fayl/JSON səthidir.
    path("student-intake/template/", views.student_intake_template, name="student_intake_template"),
    path("student-intake/preview/", views.student_intake_preview, name="student_intake_preview"),
    path("student-intake/apply/", views.student_intake_apply, name="student_intake_apply"),
    # Müəllim idxalı (toplu Excel) — eyni `user.import` qapısı (2026-09-08).
    path("teacher-intake/template/", views.teacher_intake_template, name="teacher_intake_template"),
    path("teacher-intake/preview/", views.teacher_intake_preview, name="teacher_intake_preview"),
    path("teacher-intake/apply/", views.teacher_intake_apply, name="teacher_intake_apply"),
    # «Tələbə qəbulu» (ekran 08) — idxal endpoint-lərini TƏKRAR İSTİFADƏ edir;
    # yalnız qrup yaratma ayrıca açardır (`student.assign_group`).
    path(
        "student-admission/groups/create/",
        views.student_admission_create_group,
        name="student_admission_create_group",
    ),
    # «Tələbə reyestri» (ekran 09) — kart/çekmecə, hədəf seçiciləri, hərəkət
    # əmri, CSV ixracı və əmr sənədinin icazə-qapılı endirilməsi.
    path("student-registry/card/<uuid:record_id>/", views.student_registry_card, name="student_registry_card"),
    path("student-registry/programs/", views.student_registry_programs, name="student_registry_programs"),
    path("student-registry/action/", views.student_registry_action, name="student_registry_action"),
    # «Qrupu məzun et» — qrupun qeydiyyatlı tələbələrinə bir əmrlə məzuniyyət (sahib 2026-11-25; `student.movement`).
    path("student-registry/group-graduate/", student_group_graduate, name="student_group_graduate"),
    path("student-registry/export/", views.student_registry_export, name="student_registry_export"),
    # 2026-10-13 (gecə): «Starosta təyin et / dəyiş / götür» — qrup reyestri çekmecəsi (JSON POST).
    path("groups/lead/", group_lead_views.group_lead_action, name="group_lead_action"),
    # 2026-10-03: «Sistem tənzimləmələri» — saxlama (yalnız RİM rəhbəri / superadmin).
    path("system-settings/save/", views.system_settings_save, name="system_settings_save"),
    # 2026-11-20: «Kənardan jurnal girişi» — namizəd axtarışı (GET) + ver / geri al (JSON POST); RİM rəhbəri.
    path(
        "system-settings/remote-journal/candidates/",
        remote_journal_access_views.remote_journal_access_candidates,
        name="remote_journal_access_candidates",
    ),
    path(
        "system-settings/remote-journal/action/",
        remote_journal_access_views.remote_journal_access_action,
        name="remote_journal_access_action",
    ),
    # 2026-12-04: «Fərdi yaradıcılıq işi fənləri» — fənn axtarışı (GET) + əlavə et / çıxar (JSON POST); RİM rəhbəri.
    path(
        "system-settings/creative-work/candidates/",
        creative_work_subjects_views.creative_work_subjects_candidates,
        name="creative_work_subjects_candidates",
    ),
    path(
        "system-settings/creative-work/action/",
        creative_work_subjects_views.creative_work_subjects_action,
        name="creative_work_subjects_action",
    ),
    # 2026-10-10: «Jurnal təmizliyi» — siyahı (GET) + önizləmə/tətbiq/bərpa (tək JSON POST); RİM rəhbəri.
    path("journal-hygiene/rows/", journal_hygiene_views.journal_hygiene_rows, name="journal_hygiene_rows"),
    path("journal-hygiene/action/", journal_hygiene_views.journal_hygiene_action, name="journal_hygiene_action"),
    # 2026-11-04: «Jurnaldan çıxarılmalar» — Excel ixracı (RİM rəhbəri / superadmin; audit olunur).
    path(
        "journal-removals/export/",
        journal_removals_views.journal_removals_export,
        name="journal_removals_export",
    ),
    # 2026-12-19 (sahib): «Giriş statistikası» — Excel ixracı (RİM rəhbəri / superadmin, audit olunur).
    path(
        "login-stats/export/",
        login_stats_views.login_stats_export,
        name="login_stats_export",
    ),
    path(
        "application-stats/export/",
        application_stats_views.application_stats_export,
        name="application_stats_export",
    ),
    # 2026-12-15: «Dəyişikliklərə nəzarət» — sətrin ətraflı izahı (əvvəl → sonra; JSON, yalnız oxu).
    path(
        "change-oversight/detail/",
        change_oversight_detail_views.change_oversight_detail,
        name="change_oversight_detail",
    ),
    # 2026-11-05: «Alt qrup tələbələri» — Excel ixracı (audit olunur) + əlavə modalının hədəf jurnal axtarışı (GET).
    path(
        "subgroup-students/export/",
        subgroup_students_export_views.subgroup_students_export,
        name="subgroup_students_export",
    ),
    path(
        "subgroup-students/journals/",
        subgroup_students_views.subgroup_students_journals,
        name="subgroup_students_journals",
    ),
    # «Alt qrupa tələbə əlavə et» (sahib 2026-10-18) — `retake.manage`; adlar `accounts:subgroup_placement_*`.
    path("alt-qrup-yerlesdirme/", include("apps.accounts.views.subgroup_placement.urls")),
    # 2026-10-11: «Kadr analitikası» — Excel ixracı (HR / rektor / RİM rəhbəri; audit olunur).
    path("hr-analytics/export/", hr_analytics_views.hr_analytics_export, name="hr_analytics_export"),
    # 2026-10-18: «Mühasibatlıq» — Excel ixracı (`accounting.view`; audit olunur).
    path("accounting/export/", accounting_views.accounting_export, name="accounting_export"),
    # 2026-10-19: «Mühasibatlıq» — müəllim pəncərəsi (modal, JSON; eyni qapı və əhatə).
    path(
        "accounting/teacher/<int:teacher_id>/",
        accounting_views.accounting_teacher_detail,
        name="accounting_teacher_detail",
    ),
    # 2026-10-19: «Dərs saatının ödəniş dərəcələri» — yazı yalnız `accounting.manage_fees` (org əhatəsi), audit olunur.
    path("accounting/rates/", accounting_rates_views.accounting_rate_save, name="accounting_rate_save"),
    path(
        "accounting/rates/<uuid:rate_id>/archive/",
        accounting_rates_views.accounting_rate_archive,
        name="accounting_rate_archive",
    ),
    # 2026-10-03: qrupun «ilk giriş» çap vərəqi (QR + təlimat + aktivləşdirməyənlər, PAROLSUZ).
    path(
        "student-registry/activation-sheet/",
        views.student_activation_sheet,
        name="student_activation_sheet",
    ),
    path(
        "student-registry/document/<uuid:movement_id>/",
        views.student_registry_document,
        name="student_registry_document",
    ),
    # «Köçürülmüş imtahan nəticələrinin dəqiqləşdirilməsi» (İmtahan Mərkəzi).
    # Növbə bazadakı sübut qatından (LegacyGradeFact + canlı FinalGrade güzgüsü)
    # hesablanır — domen məntiqi registrar-dadır (legacy_grade_review*.py).
    # Qərar/düzəliş qapısı `final_score.entry`; `journal.correct` yalnız OXU verir.
    path("legacy-review/queue/", views.legacy_review_queue, name="legacy_review_queue"),
    path("legacy-review/options/", views.legacy_review_options, name="legacy_review_options"),
    path("legacy-review/units/<str:kind>/", views.legacy_review_units, name="legacy_review_units"),
    path("legacy-review/groups/", views.legacy_review_groups, name="legacy_review_groups"),
    path("legacy-review/subjects/", views.legacy_review_subjects, name="legacy_review_subjects"),
    path("legacy-review/teachers/", views.legacy_review_teachers, name="legacy_review_teachers"),
    path("legacy-review/action/", views.legacy_review_action, name="legacy_review_action"),
    # Sillabus (müəllim səthi) — profil bölməsinin JSON endpoint-ləri.
    # Cross-domain glue accounts-dadır: `apps.syllabus` registrar/organizations
    # modullarını import etmir (modul-sərhəd dövrü yaranmır).
    path("profile/syllabus/action/", views.syllabus_action, name="syllabus_action"),
    path(
        "profile/syllabus/version/<uuid:version_id>/section/",
        views.syllabus_section_save,
        name="syllabus_section_save",
    ),
    path("profile/syllabus/<uuid:syllabus_id>/preview/", views.syllabus_preview, name="syllabus_preview"),
    # Təkrar istifadə (2026-10-08): «Bu fənnin bu semestr üçün artıq sillabusu var» —
    # bağla / kopyala / hamısına tətbiq et / ayır / sinxronla.
    path("profile/syllabus/reuse/", views.syllabus_reuse_options, name="syllabus_reuse_options"),
    path("profile/syllabus/reuse/action/", views.syllabus_reuse_action, name="syllabus_reuse_action"),
    # Sillabusun AYRICA TAM SƏHİFƏSİ — siyahıdan/təsdiq növbəsindən
    # `target="_blank"` ilə yeni tabda açılır. Profil bölməsi DEYİL, ona görə
    # `profile/` prefiksi yoxdur və `SECTION_PARTIALS`-a qeyd olunmur.
    path("syllabus/<uuid:syllabus_id>/", views.syllabus_detail, name="syllabus_detail"),
    path("syllabus/<uuid:syllabus_id>/pdf/", views.syllabus_detail_pdf, name="syllabus_detail_pdf"),
    # Kafedra təsdiq səthi: baxışı açmaq (SUBMITTED → REVIEW) və qərar yazmaq.
    path(
        "profile/syllabus/version/<uuid:version_id>/review/",
        views.syllabus_review_open,
        name="syllabus_review_open",
    ),
    path(
        "profile/syllabus/version/<uuid:version_id>/decision/",
        views.syllabus_decision,
        name="syllabus_decision",
    ),
    # Sahib 2026-10-25: kafedra / tədris şöbəsi sillabusun plan saatını (bir qrup üçün) əl ilə düzəldir.
    path(
        "profile/syllabus/version/<uuid:version_id>/plan-hours/",
        views.syllabus_plan_hours_override,
        name="syllabus_plan_hours_override",
    ),
    # Post management
    path("superadmin/post-management/", views.superadmin_post_management, name="superadmin_post_management"),
    path(
        "superadmin/post-management/<int:post_id>/delete/",
        views.superadmin_delete_post,
        name="superadmin_delete_post",
    ),
    path("org-post-management/", views.org_post_management, name="org_post_management"),
    path(
        "org-post-management/<int:post_id>/moderate/",
        views.org_moderate_post,
        name="org_moderate_post",
    ),
]
