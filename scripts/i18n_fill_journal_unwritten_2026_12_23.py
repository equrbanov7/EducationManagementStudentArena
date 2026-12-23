#!/usr/bin/env python3
"""Jurnalda heç bir qeyd itmir: «Yazılmamış qeydlər», vəziyyət zolağı, tək vərəq — tərcümələr (2026-12-23).

Təkrar işə salmaq təhlükəsizdir (yalnız kataloqda olmayan giriş əlavə olunur).
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
# msgid: (en, ru, tr, de)
ENTRIES = {
    "registrar.journal_full_edit": {
        "Bəli, yazılmasın": ("Yes, do not save", "Да, не сохранять", "Evet, yazılmasın", "Ja, nicht speichern"),
        "Digər qeydlər yadda saxlanılıb. Pəncərəni bağlasanız, gözləyən qeydlər itmir — səbəbi sonra da yaza bilərsiniz. «İmtina et» onları jurnala yazmadan ləğv edir.": (
            "Your other marks have been saved. If you close this window, the waiting marks are not lost — you can give the reason later. “Cancel” discards them without writing them to the journal.",
            "Остальные отметки сохранены. Если закрыть окно, ожидающие отметки не пропадут — причину можно указать позже. «Отмена» удаляет их без записи в журнал.",
            "Diğer kayıtlar kaydedildi. Pencereyi kapatırsanız bekleyen kayıtlar kaybolmaz — gerekçeyi sonra da yazabilirsiniz. «Vazgeç» onları deftere yazmadan iptal eder.",
            "Ihre anderen Einträge wurden gespeichert. Wenn Sie das Fenster schließen, gehen die wartenden Einträge nicht verloren — Sie können die Begründung später eingeben. „Abbrechen“ verwirft sie, ohne sie ins Journal zu übernehmen.",
        ),
        "Geri qayıt": ("Go back", "Назад", "Geri dön", "Zurück"),
        "Qeydlər yazılmasın?": (
            "Discard the marks?",
            "Не сохранять отметки?",
            "Kayıtlar yazılmasın mı?",
            "Einträge verwerfen?",
        ),
        "Səbəb yaz ({n})": (
            "Give a reason ({n})",
            "Указать причину ({n})",
            "Gerekçe yaz ({n})",
            "Begründung eingeben ({n})",
        ),
        "{n} qeyd jurnala YAZILMAYACAQ və siyahıdan çıxarılacaq. Qeydləri saxlamaq üçün geri qayıdıb səbəb yazın.": (
            "{n} marks will NOT be written to the journal and will be removed from the list. To keep them, go back and give a reason.",
            "Отметок, которые НЕ будут внесены в журнал и исчезнут из списка: {n}. Чтобы сохранить их, вернитесь и укажите причину.",
            "{n} kayıt deftere YAZILMAYACAK ve listeden çıkarılacak. Kayıtları korumak için geri dönüp gerekçe yazın.",
            "{n} Einträge werden NICHT ins Journal übernommen und aus der Liste entfernt. Um sie zu behalten, gehen Sie zurück und geben Sie eine Begründung ein.",
        ),
    },
    "core.offline": {
        "{n} xananın dəyəri bu müddətdə başqa yerdə dəyişdirilib — həmin xanalara yazdığınız bərpa olunmadı, yoxlayın": (
            "{n} cells were changed elsewhere in the meantime — what you typed there was not restored, please check",
            "Ячеек, изменённых за это время в другом месте: {n} — введённое вами в них не восстановлено, проверьте",
            "{n} hücre bu sürede başka yerde değiştirildi — oraya yazdıklarınız geri yüklenmedi, kontrol edin",
            "{n} Zellen wurden inzwischen anderswo geändert – Ihre Eingaben dort wurden nicht wiederhergestellt, bitte prüfen",
        ),
    },
    "registrar.journal_autosave": {
        "{n} qeyd səbəb gözləyir — hələ yazılmayıb": (
            "{n} entries are waiting for a reason — not saved yet",
            "Записей, ожидающих причины: {n} — ещё не сохранены",
            "{n} kayıt gerekçe bekliyor — henüz yazılmadı",
            "{n} Einträge warten auf eine Begründung — noch nicht gespeichert",
        ),
        "Diqqət: {n} qeyd hələ jurnala yazılmayıb. Səbəb «Yadda saxla» düyməsinin yanında göstərilib.": (
            "Attention: {n} entries are not in the journal yet. The reason is shown next to the “Save” button.",
            "Внимание: {n} записей ещё не внесены в журнал. Причина указана рядом с кнопкой «Сохранить».",
            "Dikkat: {n} kayıt henüz deftere yazılmadı. Nedeni «Kaydet» düğmesinin yanında gösteriliyor.",
            "Achtung: {n} Einträge stehen noch nicht im Journal. Der Grund steht neben der Schaltfläche „Speichern“.",
        ),
        "Hamısı jurnala yazılıb": (
            "Everything is in the journal",
            "Всё записано в журнал",
            "Hepsi deftere yazıldı",
            "Alles steht im Journal",
        ),
        "Jurnal yüklənir… Bu yazı qalırsa, səhifəni yeniləyin.": (
            "The journal is loading… If this message stays, refresh the page.",
            "Журнал загружается… Если это сообщение не исчезает, обновите страницу.",
            "Defter yükleniyor… Bu yazı kaybolmazsa sayfayı yenileyin.",
            "Das Journal wird geladen… Bleibt diese Meldung stehen, laden Sie die Seite neu.",
        ),
        "Yoxlanıldı: bütün qeydlər jurnala yazılıb.": (
            "Checked: all entries are in the journal.",
            "Проверено: все записи внесены в журнал.",
            "Kontrol edildi: tüm kayıtlar deftere yazıldı.",
            "Geprüft: Alle Einträge stehen im Journal.",
        ),
        "{n} qeyd HƏLƏ YAZILMAYIB": (
            "{n} entries NOT SAVED YET",
            "{n} записей ЕЩЁ НЕ СОХРАНЕНО",
            "{n} kayıt HENÜZ YAZILMADI",
            "{n} Einträge NOCH NICHT GESPEICHERT",
        ),
        "{n} qeyd yazılmadı — «Yazılmamış qeydlər» siyahısında saxlanılıb": (
            "{n} entries were not written — they are kept in the “Unwritten entries” list",
            "{n} записей не внесено — они хранятся в списке «Незаписанные отметки»",
            "{n} kayıt yazılmadı — «Yazılmamış kayıtlar» listesinde saklanıyor",
            "{n} Einträge wurden nicht übernommen — sie stehen in der Liste „Nicht übernommene Einträge“",
        ),
        "{n} qeyd yazılır…": (
            "Saving {n} entries…",
            "Сохраняется записей: {n}…",
            "{n} kayıt yazılıyor…",
            "{n} Einträge werden gespeichert…",
        ),
        "· Bu brauzer məlumatı cihazda saxlaya bilmir: «Hamısı jurnala yazılıb» görünənədək səhifədən çıxmayın.": (
            "· This browser cannot keep data on the device: do not leave the page until you see “Everything is in the "
            "journal”.",
            "· Этот браузер не может хранить данные на устройстве: не покидайте страницу, пока не появится «Всё "
            "записано в журнал».",
            "· Bu tarayıcı veriyi cihazda saklayamıyor: «Hepsi deftere yazıldı» görünene kadar sayfadan çıkmayın.",
            "· Dieser Browser kann keine Daten auf dem Gerät speichern: Verlassen Sie die Seite erst, wenn „Alles "
            "steht im Journal“ angezeigt wird.",
        ),
    },
    "registrar.journal_idle": {
        "Bəzi qeydlər jurnala yazılmadı — onlar «Yazılmamış qeydlər» siyahısında saxlanılıb.": (
            "Some entries were not written to the journal — they are kept in the “Unwritten entries” list.",
            "Некоторые записи не внесены в журнал — они хранятся в списке «Незаписанные отметки».",
            "Bazı kayıtlar deftere yazılmadı — «Yazılmamış kayıtlar» listesinde saklanıyor.",
            "Einige Einträge wurden nicht ins Journal übernommen — sie stehen in der Liste „Nicht übernommene "
            "Einträge“.",
        ),
    },
    "registrar.journal_tablock": {
        "Bu jurnal başqa vərəqdə açıqdır": (
            "This journal is open in another tab",
            "Этот журнал открыт в другой вкладке",
            "Bu defter başka bir sekmede açık",
            "Dieses Journal ist in einem anderen Tab geöffnet",
        ),
        "Burada davam et": ("Continue here", "Продолжить здесь", "Burada devam et", "Hier fortfahren"),
        "Yazılanlar qarışmasın deyə jurnal eyni vaxtda yalnız bir vərəqdə doldurulur. «Burada davam et» basanda "
        "o biri vərəq yazdıqlarını yadda saxlayıb bağlanacaq.": (
            "To keep entries from getting mixed up, a journal is filled in only one tab at a time. When you press "
            "“Continue here”, the other tab saves its entries and closes the journal.",
            "Чтобы записи не перепутались, журнал заполняется одновременно только в одной вкладке. После нажатия "
            "«Продолжить здесь» другая вкладка сохранит свои записи и закроет журнал.",
            "Kayıtlar karışmasın diye defter aynı anda yalnızca bir sekmede doldurulur. «Burada devam et»e "
            "bastığınızda diğer sekme yazdıklarını kaydedip defteri kapatır.",
            "Damit nichts durcheinandergerät, wird ein Journal immer nur in einem Tab ausgefüllt. Wenn Sie „Hier "
            "fortfahren“ wählen, speichert der andere Tab seine Einträge und schließt das Journal.",
        ),
    },
    "registrar.journal_unwritten": {
        "Bu jurnalda yazılmamış qeyd var: {n}. Qeydlər itməyib — siyahıda saxlanılıb, xanalar qırmızı çərçivə ilə göstərilib.": (
            "Unwritten entries in this journal: {n}. Nothing is lost — they are kept in the list and the cells have a red frame.",
            "Незаписанных отметок в этом журнале: {n}. Они не потеряны — сохранены в списке, ячейки выделены красной рамкой.",
            "Bu defterde yazılmamış kayıt var: {n}. Kayıtlar kaybolmadı — listede saklanıyor, hücreler kırmızı çerçeveyle gösteriliyor.",
            "Nicht übernommene Einträge in diesem Journal: {n}. Nichts ist verloren — sie stehen in der Liste, die Felder sind rot umrandet.",
        ),
        "Dərslər və tələbələr": (
            "Lessons and students",
            "Занятия и студенты",
            "Dersler ve öğrenciler",
            "Stunden und Studierende",
        ),
        "Göndərmək alınmadı — qeydlər «Yazılmamış qeydlər» siyahısında qalır. Bir azdan yenidən cəhd edin.": (
            "Could not send — the entries stay in the “Unwritten entries” list. Try again in a moment.",
            "Не удалось отправить — записи остаются в списке «Незаписанные отметки». Повторите попытку чуть позже.",
            "Gönderilemedi — kayıtlar «Yazılmamış kayıtlar» listesinde kalıyor. Biraz sonra yeniden deneyin.",
            "Senden nicht möglich — die Einträge bleiben in der Liste „Nicht übernommene Einträge“. Versuchen Sie es gleich noch einmal.",
        ),
        "Səbəb yazıb yadda saxla ({n})": (
            "Give a reason and save ({n})",
            "Указать причину и сохранить ({n})",
            "Gerekçe yazıp kaydet ({n})",
            "Begründen und speichern ({n})",
        ),
        "{n} jurnal qeydi bir neçə cəhddən sonra da jurnala yazılmayıb. Qeyd bu brauzerdə saxlanılır — RİM-ə müraciət edin.": (
            "{n} journal entries are still not in the journal after several attempts. They are kept in this browser — contact the RIM centre.",
            "{n} записей журнала не внесены даже после нескольких попыток. Они хранятся в этом браузере — обратитесь в RİM.",
            "{n} defter kaydı birkaç denemeden sonra da yazılmadı. Kayıt bu tarayıcıda saklanıyor — RİM'e başvurun.",
            "{n} Journaleinträge wurden auch nach mehreren Versuchen nicht übernommen. Sie bleiben in diesem Browser gespeichert — wenden Sie sich an das RİM.",
        ),
        "{n} xananı boşaltmaq alınmadı — qeyd jurnalda qalıb. Silmək üçün RİM-ə müraciət edin.": (
            "{n} cells could not be cleared — the entry is still in the journal. To delete it, contact the RIM centre.",
            "Не удалось очистить ячеек: {n} — запись осталась в журнале. Для удаления обратитесь в RİM.",
            "{n} hücre boşaltılamadı — kayıt defterde kaldı. Silmek için RİM'e başvurun.",
            "{n} Zellen konnten nicht geleert werden – der Eintrag steht weiter im Journal. Zum Löschen wenden Sie sich an das RİM.",
        ),
        "%(n)s qeyd jurnal qaydası ilə yazılmadı.": (
            "%(n)s entries were not written because of a journal rule.",
            "%(n)s записей не внесено из-за правил журнала.",
            "%(n)s kayıt defter kuralı nedeniyle yazılmadı.",
            "%(n)s Einträge wurden wegen einer Journalregel nicht übernommen.",
        ),
        "%(n)s qeyd jurnala yazıldı.": (
            "%(n)s entries were written to the journal.",
            "В журнал внесено записей: %(n)s.",
            "%(n)s kayıt deftere yazıldı.",
            "%(n)s Einträge wurden ins Journal übernommen.",
        ),
        "%(n)s sətir bağlandı.": (
            "%(n)s rows closed.",
            "Закрыто строк: %(n)s.",
            "%(n)s satır kapatıldı.",
            "%(n)s Zeilen geschlossen.",
        ),
        "%(n)s xanada artıq başqa qeyd var — üzərinə yazılmadı.": (
            "%(n)s cells already hold a different entry — they were not overwritten.",
            "В %(n)s ячейках уже есть другая запись — она не перезаписана.",
            "%(n)s hücrede zaten başka bir kayıt var — üzerine yazılmadı.",
            "In %(n)s Feldern steht bereits ein anderer Eintrag — er wurde nicht überschrieben.",
        ),
        "Axtar": ("Search", "Найти", "Ara", "Suchen"),
        "Bağlanıb": ("Closed", "Закрыто", "Kapatıldı", "Geschlossen"),
        "Bu jurnala yazmaq icazəsi yoxdur": (
            "No permission to write in this journal",
            "Нет права вносить записи в этот журнал",
            "Bu deftere yazma izni yok",
            "Keine Berechtigung, in dieses Journal zu schreiben",
        ),
        "Bu jurnalda yazılmamış qeyd var: %(n)s. Qeydlər itməyib — siyahıda saxlanılıb, xanalar qırmızı çərçivə "
        "ilə göstərilib.": (
            "This journal has unwritten entries: %(n)s. They are not lost — they are kept in the list, and the "
            "cells have a red frame.",
            "В этом журнале есть незаписанные отметки: %(n)s. Они не потеряны — хранятся в списке, ячейки "
            "выделены красной рамкой.",
            "Bu defterde yazılmamış kayıt var: %(n)s. Kayıtlar kaybolmadı — listede saklanıyor, hücreler kırmızı "
            "çerçeveyle gösteriliyor.",
            "In diesem Journal gibt es nicht übernommene Einträge: %(n)s. Sie sind nicht verloren — sie stehen in "
            "der Liste, die Felder sind rot umrandet.",
        ),
        "Dərs": ("Lesson", "Занятие", "Ders", "Unterricht"),
        "Göndərdiyiniz, amma jurnala düşməyən qeydlər. Onlar itməyib — RİM bu siyahıdan bərpa edə bilər.": (
            "Entries you sent that did not reach the journal. They are not lost — the digital office (RİM) can "
            "restore them from this list.",
            "Отметки, которые вы отправили, но которые не попали в журнал. Они не потеряны — RİM может восстановить "
            "их из этого списка.",
            "Gönderdiğiniz ama deftere düşmeyen kayıtlar. Kaybolmadılar — RİM bu listeden geri yükleyebilir.",
            "Einträge, die Sie gesendet haben, die aber nicht im Journal stehen. Sie sind nicht verloren — RİM kann "
            "sie aus dieser Liste wiederherstellen.",
        ),
        "Göndərilən bütün qeydlər jurnaldadır.": (
            "All submitted entries are in the journal.",
            "Все отправленные отметки есть в журнале.",
            "Gönderilen tüm kayıtlar defterde.",
            "Alle gesendeten Einträge stehen im Journal.",
        ),
        "Hamısını seç": ("Select all", "Выбрать все", "Tümünü seç", "Alle auswählen"),
        "Jurnal": ("Journal", "Журнал", "Defter", "Journal"),
        "Jurnal bağlıdır": ("The journal is closed", "Журнал закрыт", "Defter kapalı", "Das Journal ist geschlossen"),
        "Jurnala yaz": ("Write to journal", "Внести в журнал", "Deftere yaz", "Ins Journal übernehmen"),
        "Jurnalda indi": ("In the journal now", "Сейчас в журнале", "Defterde şu an", "Jetzt im Journal"),
        "Jurnallar siyahısı": ("Journal list", "Список журналов", "Defter listesi", "Journalliste"),
        "Köhnə dərs üçün səbəb yazılmayıb": (
            "No reason given for a past lesson",
            "Не указана причина для прошедшего занятия",
            "Geçmiş ders için neden yazılmadı",
            "Kein Grund für eine vergangene Stunde angegeben",
        ),
        "Lazım deyil": ("Not needed", "Не требуется", "Gerekli değil", "Nicht erforderlich"),
        "Midterm balını İmtahan Mərkəzi yazır.": (
            "The Exam Center enters the Midterm score.",
            "Балл за Midterm вносит Экзаменационный центр.",
            "Midterm puanını Sınav Merkezi yazar.",
            "Die Midterm-Punkte trägt das Prüfungszentrum ein.",
        ),
        "Müəllim": ("Teacher", "Преподаватель", "Öğretim elemanı", "Lehrkraft"),
        "Müəllim, qrup, fənn və ya tələbə": (
            "Teacher, group, subject or student",
            "Преподаватель, группа, предмет или студент",
            "Öğretim elemanı, grup, ders veya öğrenci",
            "Lehrkraft, Gruppe, Fach oder Studierende",
        ),
        "Müəllimin göndərdiyi, amma jurnala düşməyən davamiyyət və ballar. Qeyd sonradan yazılanda sətir özü "
        "bağlanır.": (
            "Attendance and marks a teacher sent that did not reach the journal. A row closes by itself once the "
            "entry is written.",
            "Посещаемость и баллы, которые преподаватель отправил, но которые не попали в журнал. Строка закрывается "
            "сама, когда отметка внесена.",
            "Öğretim elemanının gönderdiği ama deftere düşmeyen yoklama ve puanlar. Kayıt sonradan yazılınca satır "
            "kendiliğinden kapanır.",
            "Anwesenheit und Punkte, die eine Lehrkraft gesendet hat, die aber nicht im Journal stehen. Die Zeile "
            "schließt sich von selbst, sobald der Eintrag übernommen ist.",
        ),
        "Müəllimin yazdığı": (
            "Entered by the teacher",
            "Записал преподаватель",
            "Öğretim elemanının yazdığı",
            "Von der Lehrkraft eingetragen",
        ),
        "Qayda ilə yazılmayıb": (
            "Not allowed by a journal rule",
            "Не внесено по правилам журнала",
            "Kural gereği yazılmadı",
            "Wegen einer Regel nicht übernommen",
        ),
        "Server xətası": ("Server error", "Ошибка сервера", "Sunucu hatası", "Serverfehler"),
        "Seçilib:": ("Selected:", "Выбрано:", "Seçildi:", "Ausgewählt:"),
        "Seçilən qeydlər müəllimin yazdığı kimi jurnala yazılacaq. Davam edilsin?": (
            "The selected entries will be written to the journal exactly as the teacher entered them. Continue?",
            "Выбранные отметки будут внесены в журнал так, как их записал преподаватель. Продолжить?",
            "Seçilen kayıtlar öğretim elemanının yazdığı gibi deftere yazılacak. Devam edilsin mi?",
            "Die ausgewählten Einträge werden so ins Journal übernommen, wie die Lehrkraft sie eingetragen hat. "
            "Fortfahren?",
        ),
        "Seçilən sətirlər jurnala yazılmadan bağlanacaq. Davam edilsin?": (
            "The selected rows will be closed without writing to the journal. Continue?",
            "Выбранные строки будут закрыты без внесения в журнал. Продолжить?",
            "Seçilen satırlar deftere yazılmadan kapatılacak. Devam edilsin mi?",
            "Die ausgewählten Zeilen werden geschlossen, ohne ins Journal übernommen zu werden. Fortfahren?",
        ),
        "Siyahıya bax": ("View list", "Открыть список", "Listeye bak", "Liste ansehen"),
        "Səbəb": ("Reason", "Причина", "Neden", "Grund"),
        "Sətir seçilməyib.": (
            "No row selected.",
            "Строки не выбраны.",
            "Satır seçilmedi.",
            "Keine Zeile ausgewählt.",
        ),
        "Tələbə": ("Student", "Студент", "Öğrenci", "Studierende/r"),
        "Vaxt": ("Time", "Время", "Zaman", "Zeit"),
        "Vəziyyət": ("Status", "Состояние", "Durum", "Status"),
        "Xana başqa vərəqdə və ya kompüterdə dəyişdirilib": (
            "The cell was changed in another tab or computer",
            "Ячейка изменена в другой вкладке или на другом компьютере",
            "Hücre başka bir sekmede veya bilgisayarda değiştirildi",
            "Das Feld wurde in einem anderen Tab oder an einem anderen Computer geändert",
        ),
        "Yazılmamış qeyd yoxdur": (
            "No unwritten entries",
            "Незаписанных отметок нет",
            "Yazılmamış kayıt yok",
            "Keine offenen Einträge",
        ),
        "Yazılmamış qeydin bərpası — müəllim: %(names)s": (
            "Restoring an unwritten entry — teacher: %(names)s",
            "Восстановление незаписанной отметки — преподаватель: %(names)s",
            "Yazılmamış kaydın geri yüklenmesi — öğretim elemanı: %(names)s",
            "Wiederherstellung eines nicht übernommenen Eintrags — Lehrkraft: %(names)s",
        ),
        "Yazılmamış qeydlər": (
            "Unwritten entries",
            "Незаписанные отметки",
            "Yazılmamış kayıtlar",
            "Nicht übernommene Einträge",
        ),
        "Yazılmayıb": ("Not written", "Не внесено", "Yazılmadı", "Nicht übernommen"),
        "Yazılmayıb: {value} — {author}, {at}. Səbəb: {reason}": (
            "Not written: {value} — {author}, {at}. Reason: {reason}",
            "Не внесено: {value} — {author}, {at}. Причина: {reason}",
            "Yazılmadı: {value} — {author}, {at}. Neden: {reason}",
            "Nicht übernommen: {value} — {author}, {at}. Grund: {reason}",
        ),
        "{n} jurnal qeydi qayda ilə yazılmadı, amma itməyib — «Yazılmamış qeydlər» siyahısında saxlanılıb.": (
            "{n} journal entries could not be written because of a rule, but they are not lost — they are kept in the "
            "“Unwritten entries” list.",
            "{n} отметок не внесено из-за правил, но они не потеряны — хранятся в списке «Незаписанные отметки».",
            "{n} defter kaydı kural nedeniyle yazılmadı ama kaybolmadı — «Yazılmamış kayıtlar» listesinde saklanıyor.",
            "{n} Journaleinträge wurden wegen einer Regel nicht übernommen, sind aber nicht verloren — sie stehen in "
            "der Liste „Nicht übernommene Einträge“.",
        ),
        "Əvvəl göndərilməmiş {n} jurnal qeydi indi jurnala yazıldı.": (
            "{n} journal entries that had not been sent earlier are now in the journal.",
            "Ранее не отправленные отметки ({n}) теперь внесены в журнал.",
            "Daha önce gönderilmemiş {n} defter kaydı şimdi deftere yazıldı.",
            "{n} zuvor nicht gesendete Einträge stehen jetzt im Journal.",
        ),
    },
    "registrar.model.journal_unwritten": {
        "Davamiyyət / bal": (
            "Attendance / mark",
            "Посещаемость / балл",
            "Yoklama / puan",
            "Anwesenheit / Punkte",
        ),
        "Lazım deyil": ("Not needed", "Не требуется", "Gerekli değil", "Nicht erforderlich"),
        "Midterm balı": ("Midterm score", "Балл за Midterm", "Midterm puanı", "Midterm-Punkte"),
        "Müəllim sonra başqa qeyd yazıb": (
            "The teacher later entered something else",
            "Преподаватель позже записал другое",
            "Öğretim elemanı sonradan başka kayıt yazdı",
            "Die Lehrkraft hat später etwas anderes eingetragen",
        ),
        "RİM bərpa edib": ("Restored by RİM", "Восстановлено RİM", "RİM geri yükledi", "Von RİM wiederhergestellt"),
        "Sonradan yazılıb": ("Written later", "Внесено позже", "Sonradan yazıldı", "Später übernommen"),
        "Müəllim özü imtina edib": (
            "Cancelled by the teacher",
            "Преподаватель сам отказался",
            "Öğretim elemanı kendisi vazgeçti",
            "Von der Lehrkraft selbst verworfen",
        ),
        "yazılmamış jurnal qeydi": (
            "unwritten journal entry",
            "незаписанная отметка журнала",
            "yazılmamış defter kaydı",
            "nicht übernommener Journaleintrag",
        ),
        "yazılmamış jurnal qeydləri": (
            "unwritten journal entries",
            "незаписанные отметки журнала",
            "yazılmamış defter kayıtları",
            "nicht übernommene Journaleinträge",
        ),
    },
}


def main():
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        known = {(entry.msgctxt, entry.msgid) for entry in polib.pofile(str(path))}
        with path.open("a", encoding="utf-8") as handle:
            for ctx, entries in ENTRIES.items():
                for msgid, values in entries.items():
                    if (ctx, msgid) in known:
                        continue
                    text = msgid if lang == "az" else values[index - 1]
                    flag = "#, python-format\n" if "%(" in msgid else ""
                    quoted = [json.dumps(item, ensure_ascii=False) for item in (ctx, msgid, text)]
                    handle.write("\n{}msgctxt {}\nmsgid {}\nmsgstr {}\n".format(flag, *quoted))


if __name__ == "__main__":
    main()
