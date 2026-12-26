"""Müraciət məzmununun idarə edilməsi üçün tərcümələr."""

from django.utils.translation import pgettext


def content_i18n():
    return {
        "selectChair": pgettext("applications.content", "Məktəbə aid kafedranı seçin"),
        "selectAnyChair": pgettext("applications.content", "Kafedranı seçin"),
        "selectSchool": pgettext("applications.content", "Dekanlığı (məktəbi) seçin"),
        "editApplication": pgettext("applications.content", "Müraciəti redaktə et"),
        "deleteApplication": pgettext("applications.content", "Müraciəti sil"),
        "restoreApplication": pgettext("applications.content", "Müraciəti bərpa et"),
        "closeApplication": pgettext("applications.content", "Müraciəti bağla"),
        "closeReasonLabel": pgettext(
            "applications.content", "Müraciət niyə bağlanır? Səbəb yazışmada müəllif və vaxtla görünəcək."
        ),
        "editReply": pgettext("applications.content", "Cavabı redaktə et"),
        "deleteReply": pgettext("applications.content", "Cavabı sil"),
        "restoreReply": pgettext("applications.content", "Cavabı bərpa et"),
        "edited": pgettext("applications.content", "Redaktə edilib"),
        "deletedBanner": pgettext(
            "applications.content", "Bu müraciət silinib. Bərpa olunduqda əvvəlki vəziyyəti saxlanılacaq."
        ),
        "restorePrompt": pgettext("applications.content", "Müraciət əvvəlki qərarı və yazışması ilə bərpa edilsin?"),
        "deletePrompt": pgettext(
            "applications.content", "Müraciət siyahıdan çıxarılsın? Onu «Silinənlər» bölməsindən bərpa edə bilərsiniz."
        ),
        "replyVisibilityPrompt": pgettext(
            "applications.content", "Əməliyyatı təsdiqləyin. Cavab audit tarixçəsində saxlanılır."
        ),
        "selectRecipient": pgettext("applications.content", "Prorektoru seçin"),
        "selectTeacher": pgettext("applications.content", "Müəllimi seçin"),
        "addressedTeacher": pgettext("applications.content", "Ünvanlanan müəllim"),
        "teachersFailed": pgettext("applications.content", "Müəllim siyahısı açılmadı — növü yenidən seçin."),
        "personalLabel": pgettext("applications.content", "Konkret şəxsə göndər (istəyə bağlı)"),
        "personalAll": pgettext("applications.content", "Şöbənin bütün əməkdaşları"),
        "personalHint": pgettext(
            "applications.content", "Şəxs seçsəniz, bu şöbədə müraciəti yalnız həmin şəxs görəcək və cavablandıracaq."
        ),
        "personalBadge": pgettext("applications.content", "Yalnız ünvanlanan şəxs görür"),
        "trash": pgettext("applications.content", "Silinənlər"),
        "edit": pgettext("applications.content", "Redaktə et"),
        "subject": pgettext("applications.content", "Mövzu"),
        "text": pgettext("applications.content", "Mətn"),
        "historyNote": pgettext(
            "applications.content", "Əvvəlki mətn tarixçədə saxlanılır. Müraciətin ünvanı və qərarı dəyişmir."
        ),
        "cancel": pgettext("applications.content", "Ləğv et"),
        "save": pgettext("applications.content", "Yadda saxla"),
    }
