"""Browser script payload builders for student exam pages.

Sahib 2026-12-05: oflayn bitirmə (take_exam/offline_finish.js) mətnləri və daha aydın «bağlantı yoxdur»
bannerı — yazmağa davam et, cavablar bu kompüterdədir, səhifəni bağlama/yeniləmə.
"""

from django.utils.translation import pgettext


def take_exam_script_data(remaining_seconds, extra_time_seconds=0):
    return {
        "remainingSeconds": remaining_seconds,
        # Sahib 2026-11-17: nəzarətçinin verdiyi əlavə vaxtın cəmi — sonrakı artım WS/status/autosave ilə gəlir.
        "extraTimeSeconds": int(extra_time_seconds or 0),
        "i18n": {
            "autosaveSaving": pgettext("exams.template.take_exam", "autosave_saving"),
            "autosaveSaved": pgettext("exams.template.take_exam", "autosave_saved"),
            "draftSaved": pgettext("exams.template.take_exam", "draft_saved"),
            "draftSavedWithCheck": pgettext("exams.template.take_exam", "draft_saved_with_check"),
            "saveError": pgettext("exams.template.take_exam", "save_error"),
            "saveErrorRetry": pgettext("exams.template.take_exam", "save_error_retry"),
            "autosaveBusy": pgettext(
                "exams.template.take_exam",
                "Server hazırda çox yüklüdür. Cavablarınız brauzerdə saxlanılır və avtomatik yenidən göndəriləcək — səhifəni bağlamayın.",
            ),
            "autosaveOffline": pgettext(
                "exams.template.take_exam",
                "İnternet bağlantısı yoxdur. Yazmağa davam edin — cavablarınız bu kompüterdə saxlanılır və "
                "bağlantı bərpa olunan kimi avtomatik göndəriləcək. Səhifəni bağlamayın və yeniləməyin.",
            ),
            # 2026-12-24: 403 (imtahan bağlanıb / tələbə çıxarılıb / sessiya bitib) — internet problemi deyil.
            "accessDenied": pgettext(
                "exams.template.take_exam",
                "İmtahana giriş bağlanıb və ya sessiya bitib — cavablarınız serverə yazılmır. Yazdıqlarınız bu "
                "səhifədə saxlanılır. Nəzarətçiyə müraciət edin, sonra səhifəni yeniləyin.",
            ),
            "autosaveRecovered": pgettext(
                "exams.template.take_exam", "Bağlantı bərpa olundu — cavablarınız serverə yazıldı."
            ),
            # 2026-10-21: yalnız HƏQİQİ konflikt (başqa tab/kompüter eyni sualı fərqli cavablayıb) bloklayır.
            "autosaveConflict": pgettext(
                "exams.template.take_exam",
                "Bu imtahan başqa tabda və ya kompüterdə də yenilənib: eyni suallara fərqli cavab verilib. "
                "Digər cavablar saxlanıldı. Davam etmək üçün səhifəni yeniləyin.",
            ),
            "autosaveShared": pgettext(
                "exams.template.take_exam",
                "Bu imtahan başqa tabda və ya kompüterdə də açıqdır. Cavablar birləşdirilir — yalnız bir tabda davam edin.",
            ),
            "autosaveSecondTab": pgettext(
                "exams.template.take_exam",
                "Bu imtahan artıq başqa tabda açıqdır — bu tabdan cavablar yazılmır. "
                "İmtahanı həmin tabda davam etdirin və ya onu bağlayıb bu səhifəni yeniləyin.",
            ),
            "btnSaving": pgettext("exams.template.take_exam", "btn_saving"),
            "btnSaved": pgettext("exams.template.take_exam", "btn_saved"),
            "btnDraftSaved": pgettext("exams.template.take_exam", "btn_draft_saved"),
            "finishUnansweredCount": pgettext("exams.template.take_exam", "confirm_finish_unanswered_count"),
            "finishAllAnswered": pgettext("exams.template.take_exam", "confirm_finish_all_answered"),
            "timeUpMessage": pgettext("exams.template.take_exam", "time_up_auto_submit"),
            "timeExtended": pgettext("exams.time_extension", "Sizə %(minutes)s dəqiqə əlavə vaxt verildi."),
            # Sahib 2026-12-05: oflayn bitirmə paneli (#examOfflineFinish, offline_finish.js).
            "offlineFinishTitle": pgettext("exams.template.take_exam", "İnternet bağlantısı yoxdur"),
            "offlineFinishTimeUpTitle": pgettext("exams.template.take_exam", "İmtahan vaxtı bitdi"),
            "offlineFinishSending": pgettext("exams.template.take_exam", "Cavablar göndərilir…"),
            "offlineFinishWaiting": pgettext(
                "exams.template.take_exam", "Bağlantı gözlənilir. Növbəti cəhd: %(seconds)s saniyə sonra."
            ),
            "offlineFinishWaitingServer": pgettext(
                "exams.template.take_exam", "Server hələ cavab vermir. Növbəti cəhd: %(seconds)s saniyə sonra."
            ),
            "offlineFinishRefusedTitle": pgettext("exams.template.take_exam", "Cavablar qəbul edilmədi"),
            "offlineFinishRefused": pgettext(
                "exams.template.take_exam",
                "Cavablarınız vaxt bitdikdən sonra qəbul edilə bilmədi. Zəhmət olmasa, nəzarətçiyə xəbər verin.",
            ),
            "mark": pgettext("exams.template.take_exam", "Mark"),
            "marked": pgettext("exams.template.take_exam", "Marked"),
        },
    }
