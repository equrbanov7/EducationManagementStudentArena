META = dict(
    name="M00-00-muellim-icmal",
    dir="M00-muellim",
    file="00-muellim-icmal.json",
    section="00 Müəllim kabineti",
    order="00.01",
    audience="Müəllim üçün",
    user="video.muellim",
    kicker="Müəllim üçün · Rol icmalı",
    title="Müəllim kabineti: hər şey bir videoda",
    sub="Hər bölmə nə üçündür və orada nə edirsiniz",
    summary="Müəllim üçün: ana səhifə, elektron jurnal, lab qrupları, cədvəl, keçilmiş dərslər, fənn qovluqları, dərs yükünün təsdiqi, sillabus, sual bankı və sualların İmtahan Mərkəzinə göndərilməsi, quiz və canlı imtahan, yoxlama, apellyasiya, bildiriş və müraciət.",
    toc=[
        "Hər dərsi jurnalda yazmaq",
        "Sillabusu yazıb təsdiqə göndərmək",
        "Midterm balını vaxtında yazmaq",
        "Dərs yükünü təsdiqləmək",
        "İmtahan suallarını göndərmək",
        "Quiz və canlı imtahan",
        "Tapşırıqları yoxlamaq",
        "Apellyasiyaya baxmaq",
    ],
    intro_say="[warmly] Salam! Bu videoda müəllim kabinetini başdan sona göstərəcəyik. Ekranda müəllimin əsas məsuliyyətləri var: hər dərsi jurnalda yazmaq, sillabusu hazırlamaq, midterm balını vaxtında yazmaq, dərs yükünü təsdiqləmək və imtahan suallarını göndərmək.",
    intro_ms=16000,
    outro_say="Bu qədər! Hər bölmənin ətraflı videosu da kitabxanadadır: jurnal, sillabus, quiz, canlı imtahan və müraciət. Uğurlar!",
    privacy_selectors=[],
    summary_bullets=[
        "Jurnal — hər dərs, davamiyyət və bal",
        "Sillabus — yaz, təsdiqə göndər",
        "Midterm — son tarixə qədər",
        "Dərs yüküm — təsdiqlə və ya etiraz et",
        "Sual göndərişi — kafedra, sonra İmtahan Mərkəzi",
        "Problem olsa — müraciət",
    ],
)
STEPS = [
    dict(
        id="home",
        chapter="1 · Ana səhifə",
        nav="dashboard",
        say="Ana səhifədə gününüzün xülasəsi var: gözləyən sillabuslar, bu günün və növbəti dərsləriniz, midterm balının yazılma vaxtı və son tarixi, jurnallarınız və illik dərs yükünüz. Kartdakı düymə sizi birbaşa lazımi bölməyə aparır.",
        extra=[{"hover": {"sel": "text=Midterm — bal yazma", "ms": 2500}, "optional": True}],
    ),
    dict(
        id="journal",
        chapter="2 · Elektron jurnal",
        goto="/jurnal/",
        say="«Elektron jurnal» bölməsində bu semestr sizə verilmiş bütün fənlər qrup-qrup görünür. Hər sətirdə dərs növləri, tələbə sayı və adınıza keçirilmiş saat yazılıb. Fənn burada yoxdursa, dərs yükünüzə yazılmayıb: müraciət göndərin.",
        extra=[{"hover": {"sel": "a:has-text('Jurnalı aç') >> nth=0", "ms": 2000}, "optional": True}],
    ),
    dict(
        id="journal2",
        say="Jurnalı açanda yuxarıda addımlar görünür: davamiyyət, yeni dərs və yekun qiymət. «Yeni dərs» ilə dərsi açır, iştirakı, qayıbı və seminar balını yazırsınız. «Midterm» səhifəsində ara imtahan balı, «Tarixçə»də isə hər dəyişiklik görünür. Bal və qayıb on beş dəqiqə, iştirak iyirmi dörd saat dəyişdirilə bilir.",
        extra=[
            {"click": {"sel": "a:has-text('Jurnalı aç') >> nth=0", "ring": True}},
            {"wait": 800},
            {"goto": "/jurnal/e25c70d1-7532-4b9a-a460-2776b82d9fff/"},
            {"wait": 2000},
            {"hover": {"sel": "[data-jd-open-lesson-modal] >> nth=0", "ms": 2200}, "optional": True},
            {"hover": {"sel": "#jd-tab-kollokvium", "ms": 2000}, "optional": True},
            {"hover": {"sel": "[data-jhist-open]", "ms": 1800}, "optional": True},
            {"goto": "/accounts/profile/?section=dashboard"},
            {"wait": 1200},
        ],
    ),
    dict(
        id="lab",
        nav="lab-groups",
        say="«Lab qrupları» laboratoriya saatı olan jurnallar üçündür. Jurnalı seçin, Lab-1 və Lab-2 kimi qruplar yaradın və tələbələri seçib qruplara köçürün. Sonra laboratoriya dərsini bir lab qrupu üçün açırsınız.",
        extra=[
            {"click": {"sel": "text=Kompüter arxitekturası >> nth=0", "ring": True}, "optional": True},
            {"wait": 2000},
        ],
    ),
    dict(
        id="schedule",
        chapter="3 · Cədvəl və keçilmiş dərslər",
        nav="my-schedule",
        say="«Dərs cədvəli» sizin şəxsi həftəlik cədvəlinizdir: hansı gün, hansı saat, hansı qrupda dərsiniz var.",
    ),
    dict(
        id="log",
        nav="lessons-log",
        say="«Keçilmiş dərslər» bölməsində keçdiyiniz dərslərin sayını, saatları və orta iştirakı görə bilərsiniz. Sarı xəbərdarlıq cədvəldə olan, jurnala yazılmamış dərsləri göstərir. «Hesabatı yüklə» düyməsi CSV faylı verir.",
        extra=[{"hover": {"sel": "text=Cədvəl var, qeydə alınmayıb", "ms": 2500}, "optional": True}],
    ),
    dict(
        id="folders",
        chapter="4 · Fənn qovluqları və tapşırıqlar",
        nav="subject-folders",
        say="«Fənn qovluqları»nda hər fənn üçün dərs materiallarını və ev tapşırıqlarını yerləşdirirsiniz. «Yeni qovluq» basanda mövzular təsdiqlənmiş sillabusdan avtomatik gəlir. Tələbələrin göndərdiyi işlər «Tapşırıq yoxlaması» bölməsinə düşür.",
        extra=[
            {
                "hover": {"sel": "button:has-text('Yeni qovluq'), a:has-text('Yeni qovluq')", "ms": 2000},
                "optional": True,
            }
        ],
    ),
    dict(
        id="workload",
        chapter="5 · Dərs yüküm",
        nav="my-workload",
        say="«Dərs yüküm» kafedranın sizə ayırdığı illik saatlardır: hər fənn, qrup, mühazirə və seminar saatı. Yük düzdürsə «Yükü təsdiqlə» basın, səhvdirsə «Etiraz bildir» ilə səbəbini yazın: etiraz kafedra müdirinə gedir.",
        extra=[
            {"hover": {"sel": "button:has-text('Yükü təsdiqlə')", "ms": 2200}, "optional": True},
            {"hover": {"sel": "button:has-text('Etiraz bildir')", "ms": 2200}, "optional": True},
        ],
    ),
    dict(
        id="calendar",
        nav="academic-calendar",
        say="«Akademik təqvim»də semestrin başlanğıcı, imtahan sessiyası və bayram günləri var.",
    ),
    dict(
        id="syllabus",
        chapter="6 · Sillabus",
        nav={"group": "Sillabus", "section": "syllabus-list"},
        say="«Sillabuslar» bölməsində hər fənniniz üçün sillabusun vəziyyəti görünür: qaralama, təsdiqdə, təsdiqlənib. Sillabus jurnaldakı «Sillabus yarat» düyməsi ilə yaradılır və mövzular jurnala, fənn qovluğuna buradan gəlir.",
    ),
    dict(
        id="qbank",
        chapter="7 · İmtahan sualları",
        nav="question-bank",
        say="İmtahan sualları «Sual Bankı»nda saxlanılır. «Yeni bank» ilə fənn üzrə bank yaradın və sualları əlavə edin: test, açıq sual və ya başqa format.",
        extra=[
            {"hover": {"sel": "button:has-text('Yeni bank'), a:has-text('Yeni bank')", "ms": 2000}, "optional": True}
        ],
    ),
    dict(
        id="qsub",
        nav="question-submissions",
        say="Final imtahanının suallarını «Sual göndərişləri» ilə göndərirsiniz. Yol belədir: əvvəl kafedra müdiri yoxlayır, sonra İmtahan Mərkəzi qəbul edir. Kafedra düzəliş istəsə, göndəriş «düzəliş gözləyən» statusuna düşür və siz yenidən göndərirsiniz.",
        extra=[{"hover": {"sel": "text=Göndərişin yolu", "ms": 3000}, "optional": True}],
    ),
    dict(
        id="exams",
        chapter="8 · Quiz, canlı imtahan, yoxlama",
        nav={"group": "İmtahan", "section": "my-exams"},
        say="«İmtahanlarım»da quiz və canlı imtahanlarınız var. «Yeni imtahan» ilə yaradırsınız, aktiv imtahandan canlı sessiya açırsınız və tələbələr PIN ilə qoşulur.",
        extra=[
            {
                "hover": {"sel": "button:has-text('Yeni imtahan'), a:has-text('Yeni imtahan') >> nth=0", "ms": 2000},
                "optional": True,
            }
        ],
    ),
    dict(
        id="review",
        nav="pending-review",
        say="Açıq sualların cavablarını sistem özü yoxlamır: onlar «Yoxlanılacaq» bölməsinə düşür, siz bal verirsiniz. Yoxlanmış nəticələr «Dəyərləndirilmiş nəticələr»də toplanır.",
    ),
    dict(
        id="appeals",
        nav="teaching-appeals",
        say="«Fənnimə aid apellyasiyalar» tələbələrin sizin fənn üzrə verdiyi apellyasiyalardır: gözləyən, baxılan, qəbul və rədd edilən. Qərarı İmtahan Mərkəzi verir, siz isə məlumat görürsünüz.",
    ),
    dict(
        id="notify",
        chapter="9 · Ünsiyyət",
        nav="publish-notification",
        say="«Bildiriş göndər» ilə öz qruplarınıza qısa xəbər göndərə bilərsiniz, məsələn dərsin otağı dəyişəndə.",
    ),
    dict(
        id="apps",
        nav="applications",
        say="Hər hansı texniki və ya tədris problemi olanda «Müraciətlərim» bölməsində «Yeni müraciət» göndərin. Kimin baxdığı və cavab bu bölmədə görünür.",
        extra=[{"hover": {"sel": "button:has-text('Yeni müraciət') >> nth=0", "ms": 2000}, "optional": True}],
    ),
]
