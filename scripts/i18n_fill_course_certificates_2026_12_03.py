#!/usr/bin/env python3
"""Sertifikatlı kurs (2026-12-03): yalnız yeni msgid-ləri dörd dilə əlavə edir. Mövcud tərcümələrə toxunmur."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")


def t(en, ru, tr, de):
    return dict(zip(LANGS[1:], (en, ru, tr, de)))


def quote(text):
    return json.dumps(text, ensure_ascii=False)


SENTENCE = t(
    "has successfully completed the course “%(course)s” and achieved a result of %(score)s in the final certification exam.",
    "успешно завершил(а) курс «%(course)s» и показал(а) результат %(score)s на итоговом сертификационном экзамене.",
    "«%(course)s» kursunu başarıyla tamamlamış ve final sertifika sınavında %(score)s sonuç elde etmiştir.",
    "hat den Kurs „%(course)s“ erfolgreich abgeschlossen und in der abschließenden Zertifikatsprüfung %(score)s erreicht.",
)
CERT = t("Certificate", "Сертификат", "Sertifika", "Zertifikat")
RESULT = t("Result", "Результат", "Sonuç", "Ergebnis")

ENTRIES = {
    "courses.certificate": {
        "70–100 arası, defolt 80.": t(
            "Between 70 and 100, default 80.",
            "От 70 до 100, по умолчанию 80.",
            "70 ile 100 arası, varsayılan 80.",
            "Zwischen 70 und 100, Standard 80.",
        ),
        "Bax": t("View", "Открыть", "Görüntüle", "Ansehen"),
        "Bu kurs QR möhürlü rəsmi sertifikat verir": t(
            "This course awards an official certificate with a QR seal",
            "Этот курс выдаёт официальный сертификат с QR-печатью",
            "Bu kurs QR mühürlü resmi sertifika verir",
            "Dieser Kurs vergibt ein offizielles Zertifikat mit QR-Siegel",
        ),
        "Bu kurs sertifikat vermir.": t(
            "This course does not award a certificate.",
            "Этот курс не выдаёт сертификат.",
            "Bu kurs sertifika vermiyor.",
            "Dieser Kurs vergibt kein Zertifikat.",
        ),
        "Hələ heç kim sertifikat almayıb.": t(
            "No one has received a certificate yet.",
            "Сертификаты ещё никому не выданы.",
            "Henüz kimse sertifika almadı.",
            "Bisher hat niemand ein Zertifikat erhalten.",
        ),
        "Keçid kopyalandı": t("Link copied", "Ссылка скопирована", "Bağlantı kopyalandı", "Link kopiert"),
        "Kod": t("Code", "Код", "Doğrulama kodu", "Code"),
        "Kurs sertifikatı: %(title)s": t(
            "Course certificate: %(title)s",
            "Сертификат курса: %(title)s",
            "Kurs sertifikası: %(title)s",
            "Kurszertifikat: %(title)s",
        ),
        "Kurs yayımlananda tələbələr sertifikat ala biləcək.": t(
            "Students will be able to receive certificates once the course is published.",
            "Студенты смогут получить сертификат после публикации курса.",
            "Kurs yayımlandığında öğrenciler sertifika alabilecek.",
            "Studierende können Zertifikate erhalten, sobald der Kurs veröffentlicht ist.",
        ),
        "Kursu yaratdıqdan sonra «İmtahanlar» bölməsində test imtahanı qurun və «Redaktə et» pəncərəsində onu sertifikat imtahanı kimi seçin.": t(
            "After creating the course, build a test exam in the “Exams” section and select it as the certification exam in the “Edit” window.",
            "После создания курса настройте тестовый экзамен в разделе «Экзамены» и выберите его как сертификационный в окне «Редактировать».",
            "Kursu oluşturduktan sonra «Sınavlar» bölümünde bir test sınavı hazırlayın ve «Düzenle» penceresinde onu sertifika sınavı olarak seçin.",
            "Erstellen Sie nach dem Anlegen des Kurses im Bereich „Prüfungen“ eine Testprüfung und wählen Sie sie im Fenster „Bearbeiten“ als Zertifikatsprüfung aus.",
        ),
        "Kursun sertifikat imtahanı hələ hazır deyil.": t(
            "The course certification exam is not ready yet.",
            "Сертификационный экзамен курса ещё не готов.",
            "Kursun sertifika sınavı henüz hazır değil.",
            "Die Zertifikatsprüfung des Kurses ist noch nicht bereit.",
        ),
        "Minimum nəticə (%)": t(
            "Minimum result (%)", "Минимальный результат (%)", "Minimum sonuç (%)", "Mindestergebnis (%)"
        ),
        "Minimum nəticə 70 ilə 100 arasında olmalıdır.": t(
            "The minimum result must be between 70 and 100.",
            "Минимальный результат должен быть от 70 до 100.",
            "Minimum sonuç 70 ile 100 arasında olmalıdır.",
            "Das Mindestergebnis muss zwischen 70 und 100 liegen.",
        ),
        "Mövzuları və video dərsləri keçin": t(
            "Study the topics and video lessons",
            "Пройдите темы и видеоуроки",
            "Konuları ve video dersleri tamamlayın",
            "Bearbeiten Sie die Themen und Videolektionen",
        ),
        "Nəticə": RESULT,
        "Nəticə hələ kifayət deyil": t(
            "The result is not sufficient yet",
            "Результата пока недостаточно",
            "Sonuç henüz yeterli değil",
            "Das Ergebnis reicht noch nicht aus",
        ),
        "Nəticə: %(score)s · %(date)s": t(
            "Result: %(score)s · %(date)s",
            "Результат: %(score)s · %(date)s",
            "Sonuç: %(score)s · %(date)s",
            "Ergebnis: %(score)s · %(date)s",
        ),
        "PDF yüklə": t("Download PDF", "Скачать PDF", "PDF indir", "PDF herunterladen"),
        "QR kod — sertifikatın yoxlama səhifəsi": t(
            "QR code — certificate verification page",
            "QR-код — страница проверки сертификата",
            "QR kod — sertifika doğrulama sayfası",
            "QR-Code – Seite zur Zertifikatsprüfung",
        ),
        "Rəsmi sertifikat · QR ilə yoxlanılır": t(
            "Official certificate · verified by QR",
            "Официальный сертификат · проверяется по QR",
            "Resmi sertifika · QR ile doğrulanır",
            "Offizielles Zertifikat · per QR überprüfbar",
        ),
        "Sertifikat": CERT,
        "Sertifikat bir dəfə verilir, sahibinin adı ilə möhürlənir və istənilən şəxs QR kodla həqiqiliyini yoxlaya bilər.": t(
            "The certificate is issued once, sealed with the holder’s name, and anyone can verify it with the QR code.",
            "Сертификат выдаётся один раз, заверяется именем владельца, и любой может проверить его подлинность по QR-коду.",
            "Sertifika bir kez verilir, sahibinin adıyla mühürlenir ve herkes QR kodla gerçekliğini doğrulayabilir.",
            "Das Zertifikat wird einmal ausgestellt, mit dem Namen des Inhabers versiegelt und kann von jedem per QR-Code überprüft werden.",
        ),
        "Sertifikat imtahanı": t(
            "Certification exam", "Сертификационный экзамен", "Sertifika sınavı", "Zertifikatsprüfung"
        ),
        "Sertifikat imtahanı hələ açılmayıb": t(
            "The certification exam is not open yet",
            "Сертификационный экзамен ещё не открыт",
            "Sertifika sınavı henüz açılmadı",
            "Die Zertifikatsprüfung ist noch nicht geöffnet",
        ),
        "Sertifikat imtahanı seçilməyib — «Redaktə et» pəncərəsindən kursun test imtahanını seçin.": t(
            "No certification exam selected — choose the course test exam in the “Edit” window.",
            "Сертификационный экзамен не выбран — выберите тестовый экзамен курса в окне «Редактировать».",
            "Sertifika sınavı seçilmedi — «Düzenle» penceresinden kursun test sınavını seçin.",
            "Keine Zertifikatsprüfung ausgewählt – wählen Sie im Fenster „Bearbeiten“ die Testprüfung des Kurses.",
        ),
        "Sertifikat imtahanı yalnız TEST tipli ola bilər (bal avtomatik və obyektiv hesablanır).": t(
            "The certification exam must be a TEST exam (scores are calculated automatically and objectively).",
            "Сертификационный экзамен может быть только ТЕСТОМ (баллы считаются автоматически и объективно).",
            "Sertifika sınavı yalnızca TEST türünde olabilir (puan otomatik ve objektif hesaplanır).",
            "Die Zertifikatsprüfung muss eine TEST-Prüfung sein (Punkte werden automatisch und objektiv berechnet).",
        ),
        "Sertifikat imtahanı, tələb olunan nəticə və verilmiş sertifikatlar.": t(
            "Certification exam, required result and issued certificates.",
            "Сертификационный экзамен, требуемый результат и выданные сертификаты.",
            "Sertifika sınavı, gereken sonuç ve verilen sertifikalar.",
            "Zertifikatsprüfung, erforderliches Ergebnis und ausgestellte Zertifikate.",
        ),
        "Sertifikat imtahanını hələ verməmisiniz": t(
            "You have not taken the certification exam yet",
            "Вы ещё не сдавали сертификационный экзамен",
            "Sertifika sınavına henüz girmediniz",
            "Sie haben die Zertifikatsprüfung noch nicht abgelegt",
        ),
        "Sertifikat imtahanını verin": t(
            "Take the certification exam",
            "Сдайте сертификационный экзамен",
            "Sertifika sınavına girin",
            "Legen Sie die Zertifikatsprüfung ab",
        ),
        "Sertifikat istiqaməti": t(
            "Certificate track", "Направление сертификата", "Sertifika alanı", "Zertifikatsrichtung"
        ),
        "Sertifikat verilə bilmədi.": t(
            "The certificate could not be issued.",
            "Не удалось выдать сертификат.",
            "Sertifika verilemedi.",
            "Das Zertifikat konnte nicht ausgestellt werden.",
        ),
        "Sertifikat yalnız kursun tələbələrinə verilir.": t(
            "Certificates are issued only to students of the course.",
            "Сертификат выдаётся только студентам курса.",
            "Sertifika yalnızca kursun öğrencilerine verilir.",
            "Zertifikate werden nur an Studierende des Kurses ausgestellt.",
        ),
        "Sertifikata bax": t("View certificate", "Открыть сертификат", "Sertifikayı görüntüle", "Zertifikat ansehen"),
        "Sertifikatda iri hərflərlə yazılır. Boş qalsa istiqamətin adı yazılır (məs. «Frontend Developer»).": t(
            "Printed in capital letters on the certificate. If left empty, the track name is used (e.g. “Frontend Developer”).",
            "Печатается крупными буквами на сертификате. Если пусто — используется название направления (напр. «Frontend Developer»).",
            "Sertifikada büyük harflerle yazılır. Boş bırakılırsa alan adı kullanılır (ör. «Frontend Developer»).",
            "Wird in Großbuchstaben auf das Zertifikat gedruckt. Bleibt es leer, wird der Name der Richtung verwendet (z. B. „Frontend Developer“).",
        ),
        "Sertifikatda yazılacaq ad": t(
            "Name printed on the certificate",
            "Название на сертификате",
            "Sertifikada yazılacak ad",
            "Bezeichnung auf dem Zertifikat",
        ),
        "Sertifikatlı": t("Certified", "С сертификатом", "Sertifikalı", "Mit Zertifikat"),
        "Sertifikatlı kurs": t("Certified course", "Курс с сертификатом", "Sertifikalı kurs", "Zertifikatskurs"),
        "Sertifikatı al": t("Get certificate", "Получить сертификат", "Sertifikayı al", "Zertifikat erhalten"),
        "Sertifikatın həqiqiliyini istənilən şəxs QR kodu oxutmaqla və ya %(url)s ünvanında kodu yazmaqla yoxlaya bilər. Yoxlama səhifəsində sahibin adı qısaldılmış göstərilir.": t(
            "Anyone can verify this certificate by scanning the QR code or entering the code at %(url)s. The verification page shows the holder’s name abbreviated.",
            "Любой может проверить подлинность сертификата, отсканировав QR-код или введя код на %(url)s. На странице проверки имя владельца показано сокращённо.",
            "Herkes sertifikanın gerçekliğini QR kodu okutarak veya %(url)s adresinde kodu girerek doğrulayabilir. Doğrulama sayfasında sahibin adı kısaltılmış gösterilir.",
            "Jeder kann das Zertifikat durch Scannen des QR-Codes oder Eingabe des Codes unter %(url)s überprüfen. Auf der Prüfseite wird der Name des Inhabers abgekürzt angezeigt.",
        ),
        "Sertifikatın istiqamətini seçin.": t(
            "Select the certificate track.",
            "Выберите направление сертификата.",
            "Sertifika alanını seçin.",
            "Wählen Sie die Zertifikatsrichtung.",
        ),
        "Seçilmiş imtahan artıq bu kursa bağlı deyil və ya silinib — yenisini seçin.": t(
            "The selected exam is no longer linked to this course or was deleted — choose another one.",
            "Выбранный экзамен больше не связан с этим курсом или удалён — выберите другой.",
            "Seçilen sınav artık bu kursa bağlı değil veya silindi — yenisini seçin.",
            "Die ausgewählte Prüfung ist nicht mehr mit diesem Kurs verknüpft oder wurde gelöscht – wählen Sie eine andere.",
        ),
        "Tarix": t("Date", "Дата", "Tarih", "Datum"),
        "Təbriklər! Sertifikatınız hazırdır.": t(
            "Congratulations! Your certificate is ready.",
            "Поздравляем! Ваш сертификат готов.",
            "Tebrikler! Sertifikanız hazır.",
            "Herzlichen Glückwunsch! Ihr Zertifikat ist fertig.",
        ),
        "Təbriklər! Sertifikatınız verilib.": t(
            "Congratulations! Your certificate has been issued.",
            "Поздравляем! Ваш сертификат выдан.",
            "Tebrikler! Sertifikanız verildi.",
            "Herzlichen Glückwunsch! Ihr Zertifikat wurde ausgestellt.",
        ),
        "Tələb olunan nəticəyə doğru irəliləyiş": t(
            "Progress towards the required result",
            "Прогресс к требуемому результату",
            "Gereken sonuca doğru ilerleme",
            "Fortschritt zum erforderlichen Ergebnis",
        ),
        "Tələbə": t("Student", "Студент", "Öğrenci", "Studierende/r"),
        "Tələbə sertifikat imtahanından tələb olunan nəticəni göstərəndə QR kodlu rəsmi sertifikat alır.": t(
            "When a student reaches the required result in the certification exam, they receive an official certificate with a QR code.",
            "Набрав требуемый результат на сертификационном экзамене, студент получает официальный сертификат с QR-кодом.",
            "Öğrenci sertifika sınavında gereken sonucu aldığında QR kodlu resmi sertifika alır.",
            "Erreicht ein Studierender in der Zertifikatsprüfung das erforderliche Ergebnis, erhält er ein offizielles Zertifikat mit QR-Code.",
        ),
        "Verilmiş sertifikatlar": t(
            "Issued certificates", "Выданные сертификаты", "Verilen sertifikalar", "Ausgestellte Zertifikate"
        ),
        "Yalnız bu kursun TEST imtahanları. Tələbə ən azı 10 suallıq cəhddə minimum nəticəni göstərməlidir.": t(
            "Only TEST exams of this course. The student must reach the minimum result in an attempt with at least 10 questions.",
            "Только ТЕСТОВЫЕ экзамены этого курса. Студент должен набрать минимальный результат в попытке не менее чем из 10 вопросов.",
            "Yalnızca bu kursun TEST sınavları. Öğrenci en az 10 soruluk bir denemede minimum sonucu almalıdır.",
            "Nur TEST-Prüfungen dieses Kurses. Der Studierende muss das Mindestergebnis in einem Versuch mit mindestens 10 Fragen erreichen.",
        ),
        "Yoxlama keçidini kopyala": t(
            "Copy verification link",
            "Копировать ссылку проверки",
            "Doğrulama bağlantısını kopyala",
            "Prüflink kopieren",
        ),
        "məs. Frontend Developer (React)": t(
            "e.g. Frontend Developer (React)",
            "напр. Frontend Developer (React)",
            "ör. Frontend Developer (React)",
            "z. B. Frontend Developer (React)",
        ),
        "test imtahanı, ən azı %(n)s sual.": t(
            "a test exam with at least %(n)s questions.",
            "тестовый экзамен, не менее %(n)s вопросов.",
            "en az %(n)s soruluk test sınavı.",
            "eine Testprüfung mit mindestens %(n)s Fragen.",
        ),
        "«%(course)s» kursunu uğurla başa vurmuş və yekun sertifikat imtahanından %(score)s nəticə göstərmişdir.": SENTENCE,
        "«Digər» istiqamətdə sertifikatın adını yazın.": t(
            "For the “Other” track, enter the certificate name.",
            "Для направления «Другое» укажите название сертификата.",
            "«Diğer» alanı için sertifikanın adını yazın.",
            "Geben Sie für die Richtung „Sonstiges“ die Zertifikatsbezeichnung ein.",
        ),
        "«Kimi gör» rejimində sertifikat alınmır.": t(
            "Certificates cannot be claimed in “View as” mode.",
            "В режиме «Смотреть как» сертификат получить нельзя.",
            "«Farklı görüntüle» modunda sertifika alınamaz.",
            "Im Modus „Ansicht als“ können keine Zertifikate abgerufen werden.",
        ),
        "«Mövzular» və «Resurslar» bölmələrindəki materialları ardıcıl öyrənin, tapşırıqları icra edin.": t(
            "Work through the materials in the “Topics” and “Resources” sections and complete the tasks.",
            "Последовательно изучите материалы разделов «Темы» и «Ресурсы» и выполните задания.",
            "«Konular» ve «Kaynaklar» bölümlerindeki materyalleri sırayla çalışın, görevleri yapın.",
            "Bearbeiten Sie die Materialien in den Bereichen „Themen“ und „Ressourcen“ und erledigen Sie die Aufgaben.",
        ),
        "Bu kursa özünüz qoşula bilməzsiniz.": t(
            "You cannot join this course yourself.",
            "Вы не можете сами записаться на этот курс.",
            "Bu kursa kendiniz katılamazsınız.",
            "Sie können diesem Kurs nicht selbst beitreten.",
        ),
        "Kursa qoşuldunuz. Uğurlar — sertifikat sizi gözləyir!": t(
            "You have joined the course. Good luck — your certificate awaits!",
            "Вы записались на курс. Удачи — сертификат ждёт вас!",
            "Kursa katıldınız. Bol şans — sertifikanız sizi bekliyor!",
            "Sie sind dem Kurs beigetreten. Viel Erfolg – Ihr Zertifikat wartet!",
        ),
        "Bu sertifikat proqramı bütün universitet tələbələrinə açıqdır": t(
            "This certificate programme is open to all university students",
            "Эта сертификационная программа открыта для всех студентов университета",
            "Bu sertifika programı tüm üniversite öğrencilerine açıktır",
            "Dieses Zertifikatsprogramm steht allen Studierenden der Universität offen",
        ),
        "Qoşulduqdan sonra tapşırıqları icra edə və sertifikat imtahanını verə bilərsiniz.": t(
            "After joining you can complete the tasks and take the certification exam.",
            "После записи вы сможете выполнять задания и сдать сертификационный экзамен.",
            "Katıldıktan sonra görevleri yapabilir ve sertifika sınavına girebilirsiniz.",
            "Nach dem Beitritt können Sie die Aufgaben bearbeiten und die Zertifikatsprüfung ablegen.",
        ),
        "Sertifikat proqramına qoşul": t(
            "Join the certificate programme",
            "Записаться на сертификационную программу",
            "Sertifika programına katıl",
            "Dem Zertifikatsprogramm beitreten",
        ),
        "Sertifikatlarım": t("My certificates", "Мои сертификаты", "Sertifikalarım", "Meine Zertifikate"),
        "İmtahana keç": t("Go to the exam", "Перейти к экзамену", "Sınava geç", "Zur Prüfung"),
        "Çap et": t("Print", "Печать", "Yazdır", "Drucken"),
        "İmtahan nəticəniz sertifikat üçün tələb olunan həddən aşağıdır.": t(
            "Your exam result is below the level required for the certificate.",
            "Ваш результат ниже порога, необходимого для сертификата.",
            "Sınav sonucunuz sertifika için gereken eşiğin altında.",
            "Ihr Prüfungsergebnis liegt unter der für das Zertifikat erforderlichen Schwelle.",
        ),
        "İmtahan seçilməyib": t("No exam selected", "Экзамен не выбран", "Sınav seçilmedi", "Keine Prüfung ausgewählt"),
        "İstiqaməti seçin": t("Select a track", "Выберите направление", "Alan seçin", "Richtung auswählen"),
        "Şərtləri ödədiniz — sertifikatınızı ala bilərsiniz.": t(
            "You have met the requirements — you can claim your certificate.",
            "Условия выполнены — вы можете получить сертификат.",
            "Şartları sağladınız — sertifikanızı alabilirsiniz.",
            "Sie haben die Anforderungen erfüllt – Sie können Ihr Zertifikat abrufen.",
        ),
        "Ən azı %(pct)s%% nəticə göstərin": t(
            "Score at least %(pct)s%%",
            "Наберите не менее %(pct)s%%",
            "En az %%%(pct)s sonuç alın",
            "Erreichen Sie mindestens %(pct)s%%",
        ),
        "Ən yaxşı nəticəniz: %(score)s · tələb: %(pct)s%%": t(
            "Your best result: %(score)s · required: %(pct)s%%",
            "Ваш лучший результат: %(score)s · требуется: %(pct)s%%",
            "En iyi sonucunuz: %(score)s · gereken: %%%(pct)s",
            "Ihr bestes Ergebnis: %(score)s · erforderlich: %(pct)s%%",
        ),
        "Əvvəlcə sertifikat imtahanını tamamlayın.": t(
            "Complete the certification exam first.",
            "Сначала сдайте сертификационный экзамен.",
            "Önce sertifika sınavını tamamlayın.",
            "Schließen Sie zuerst die Zertifikatsprüfung ab.",
        ),
    },
    "courses.certificate.pdf": {
        "Bu sertifikat təsdiq edir ki,": t(
            "This is to certify that",
            "Настоящий сертификат подтверждает, что",
            "Bu sertifika şunu onaylar:",
            "Hiermit wird bestätigt, dass",
        ),
        "Həqiqiliyini yoxlayın": t(
            "Verify authenticity", "Проверьте подлинность", "Gerçekliğini doğrulayın", "Echtheit prüfen"
        ),
        "Kurs müəllimi": t("Course instructor", "Преподаватель курса", "Kurs eğitmeni", "Kursleitung"),
        "RƏSMİ": t("OFFICIAL", "ОФИЦИАЛЬНЫЙ", "RESMİ", "OFFIZIELLES"),
        "SERTİFİKAT": t("CERTIFICATE", "СЕРТИФИКАТ", "SERTİFİKA", "ZERTIFIKAT"),
        "Sertifikat": CERT,
        "TƏSDİQ": t("APPROVED", "УТВЕРЖДЕНО", "ONAY", "BESTÄTIGT"),
        "UĞURLU TAMAMLAMA HAQQINDA": t(
            "OF SUCCESSFUL COMPLETION",
            "ОБ УСПЕШНОМ ЗАВЕРШЕНИИ",
            "BAŞARIYLA TAMAMLAMA",
            "ÜBER DEN ERFOLGREICHEN ABSCHLUSS",
        ),
        "Verilmə tarixi": t("Date of issue", "Дата выдачи", "Veriliş tarihi", "Ausstellungsdatum"),
        "«%(course)s» kursunu uğurla başa vurmuş və yekun sertifikat imtahanından %(score)s nəticə göstərmişdir.": SENTENCE,
    },
    "courses.create_page": {
        "Fənn seçmək məcburi deyil: «Fənnə aid deyil» qalsa kurs ümumi (məs. sertifikatlı) kurs kimi yaranır və üzvləri sonra özünüz əlavə edirsiniz.": t(
            "Choosing a subject is optional: if you leave “Not tied to a subject”, the course is created as a general (e.g. certified) course and you add its members yourself later.",
            "Выбор дисциплины не обязателен: если оставить «Не относится к дисциплине», курс создаётся как общий (напр. с сертификатом), а участников вы добавите позже сами.",
            "Ders seçmek zorunlu değildir: «Derse bağlı değil» bırakılırsa kurs genel (ör. sertifikalı) kurs olarak oluşturulur ve üyeleri sonra kendiniz eklersiniz.",
            "Die Auswahl eines Fachs ist optional: Bleibt „Keinem Fach zugeordnet“ stehen, wird der Kurs als allgemeiner (z. B. Zertifikats-)Kurs angelegt und Sie fügen die Mitglieder später selbst hinzu.",
        ),
    },
    "organizations.permission.label": {
        "Sertifikatlı kurs yaratmaq (QR möhürlü sertifikat verən kurs)": t(
            "Create certified courses (courses that award QR-sealed certificates)",
            "Создавать курсы с сертификатом (курсы, выдающие сертификаты с QR-печатью)",
            "Sertifikalı kurs oluşturma (QR mühürlü sertifika veren kurslar)",
            "Zertifikatskurse anlegen (Kurse, die Zertifikate mit QR-Siegel vergeben)",
        ),
    },
    "courses.resource_embed": {
        "Videonu oynat: %(title)s": t(
            "Play video: %(title)s",
            "Воспроизвести видео: %(title)s",
            "Videoyu oynat: %(title)s",
            "Video abspielen: %(title)s",
        ),
        "YouTube və ya Vimeo linki kursda video dərs kimi oynadılır.": t(
            "A YouTube or Vimeo link is played inside the course as a video lesson.",
            "Ссылка YouTube или Vimeo воспроизводится в курсе как видеоурок.",
            "YouTube veya Vimeo bağlantısı kursta video ders olarak oynatılır.",
            "Ein YouTube- oder Vimeo-Link wird im Kurs als Videolektion abgespielt.",
        ),
    },
    "verification.doc_type": {
        "Kurs sertifikatı": t("Course certificate", "Сертификат курса", "Kurs sertifikası", "Kurszertifikat"),
    },
    "verification.fact": {
        "Nəticə": RESULT,
        "Sertifikat": CERT,
        "İstiqamət": t("Track", "Направление", "Alan", "Richtung"),
    },
}


def fill():
    counts = {}
    for lang in LANGS:
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for context, messages in ENTRIES.items():
            for msgid, translations in messages.items():
                if (context, msgid) in existing:
                    continue
                value = msgid if lang == "az" else translations[lang]
                lines = ["#, python-format"] if "%(" in msgid or "%%" in msgid else []
                lines.append("msgctxt " + quote(context))
                lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                blocks.append("\n".join(lines) + "\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
