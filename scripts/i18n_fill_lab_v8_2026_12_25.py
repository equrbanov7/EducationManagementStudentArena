#!/usr/bin/env python3
"""Laboratoriya v8 (2026-12-25): tələbə yarışı, reytinq və «Günün viktorinası»; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Adsız iştirakçı": (
            "Unnamed participant",
            "Участник без имени",
            "İsimsiz katılımcı",
            "Teilnehmer ohne Namen",
        ),
        "Ləqəb 3–20 işarə olmalıdır.": (
            "A nickname must be 3–20 characters long.",
            "Псевдоним должен содержать от 3 до 20 знаков.",
            "Takma ad 3–20 karakter olmalıdır.",
            "Ein Spitzname muss 3–20 Zeichen lang sein.",
        ),
        "Ləqəbdə yalnız hərf, rəqəm, boşluq, nöqtə, defis və alt xətt ola bilər.": (
            "A nickname may contain only letters, digits, spaces, dots, hyphens and underscores.",
            "В псевдониме допустимы только буквы, цифры, пробел, точка, дефис и подчёркивание.",
            "Takma adda yalnızca harf, rakam, boşluk, nokta, tire ve alt çizgi olabilir.",
            "Ein Spitzname darf nur Buchstaben, Ziffern, Leerzeichen, Punkte, Binde- und Unterstriche enthalten.",
        ),
        "Bu ləqəb rəsmi şəxsi xatırladır. Başqasını seçin.": (
            "This nickname looks like an official role. Choose another one.",
            "Этот псевдоним похож на должность. Выберите другой.",
            "Bu takma ad resmî bir görevi çağrıştırıyor. Başka birini seçin.",
            "Dieser Spitzname klingt nach einer offiziellen Funktion. Wählen Sie einen anderen.",
        ),
        "Yarışda yalnız tələbələr iştirak edir.": (
            "Only students take part in the competition.",
            "В соревновании участвуют только студенты.",
            "Yarışmaya yalnızca öğrenciler katılır.",
            "Am Wettbewerb nehmen nur Studierende teil.",
        ),
        "Reytinqdə necə görünmək istədiyinizi seçin.": (
            "Choose how you want to appear in the ranking.",
            "Выберите, как вы будете показаны в рейтинге.",
            "Sıralamada nasıl görünmek istediğinizi seçin.",
            "Wählen Sie, wie Sie in der Rangliste erscheinen möchten.",
        ),
        "Ləqəbi sıfırlamaq icazəniz yoxdur.": (
            "You do not have permission to reset a nickname.",
            "У вас нет права сбрасывать псевдонимы.",
            "Takma adı sıfırlama izniniz yok.",
            "Sie dürfen Spitznamen nicht zurücksetzen.",
        ),
        "Bu ləqəb tutulub. Başqasını seçin.": (
            "This nickname is taken. Choose another one.",
            "Этот псевдоним занят. Выберите другой.",
            "Bu takma ad alınmış. Başka birini seçin.",
            "Dieser Spitzname ist vergeben. Wählen Sie einen anderen.",
        ),
        "Belə ləqəb yoxdur.": (
            "There is no such nickname.",
            "Такого псевдонима нет.",
            "Böyle bir takma ad yok.",
            "Diesen Spitznamen gibt es nicht.",
        ),
        "Yarışdakı ləqəbiniz silindi": (
            "Your competition nickname was removed",
            "Ваш псевдоним в соревновании удалён",
            "Yarışmadaki takma adınız silindi",
            "Ihr Spitzname im Wettbewerb wurde entfernt",
        ),
        "Laboratoriya yarışında seçdiyiniz ləqəb uyğun sayılmadı. Yeni ləqəb seçin.": (
            "The nickname you chose for the lab competition was found unsuitable. Please choose a new one.",
            "Псевдоним, выбранный вами в соревновании лаборатории, признан неподходящим. Выберите новый.",
            "Laboratuvar yarışmasında seçtiğiniz takma ad uygun bulunmadı. Yeni bir takma ad seçin.",
            "Ihr Spitzname im Laborwettbewerb wurde als unpassend eingestuft. Bitte wählen Sie einen neuen.",
        ),
        "Viktorinada yalnız tələbələr iştirak edir.": (
            "Only students take part in the quiz.",
            "В викторине участвуют только студенты.",
            "Bilgi yarışmasına yalnızca öğrenciler katılır.",
            "Am Quiz nehmen nur Studierende teil.",
        ),
        "Viktorina başlanmayıb.": (
            "The quiz has not been started.",
            "Викторина не начата.",
            "Bilgi yarışması başlatılmadı.",
            "Das Quiz wurde noch nicht gestartet.",
        ),
        "Bu suala artıq cavab vermisiniz.": (
            "You have already answered this question.",
            "Вы уже ответили на этот вопрос.",
            "Bu soruyu zaten yanıtladınız.",
            "Sie haben diese Frage bereits beantwortet.",
        ),
        "Variantlardan birini seçin.": (
            "Choose one of the options.",
            "Выберите один из вариантов.",
            "Seçeneklerden birini seçin.",
            "Wählen Sie eine der Antworten.",
        ),
        "Laboratoriya yarışı": (
            "Lab competition",
            "Соревнование лаборатории",
            "Laboratuvar yarışması",
            "Laborwettbewerb",
        ),
        "Bu, oyundur: xallar qiymətə və davamiyyətə təsir etmir.": (
            "This is a game: points do not affect grades or attendance.",
            "Это игра: баллы не влияют на оценки и посещаемость.",
            "Bu bir oyundur: puanlar notları ve devam durumunu etkilemez.",
            "Das ist ein Spiel: Punkte beeinflussen weder Noten noch Anwesenheit.",
        ),
        "Bağla": (
            "Close",
            "Закрыть",
            "Kapat",
            "Schließen",
        ),
        "Məlumat yüklənmədi. Bir az sonra yenidən yoxlayın.": (
            "The data did not load. Try again in a moment.",
            "Данные не загрузились. Повторите чуть позже.",
            "Veriler yüklenemedi. Biraz sonra yeniden deneyin.",
            "Die Daten wurden nicht geladen. Versuchen Sie es gleich noch einmal.",
        ),
        "Yenidən yoxla": (
            "Try again",
            "Повторить",
            "Yeniden dene",
            "Erneut versuchen",
        ),
        "Yüklənir…": (
            "Loading…",
            "Загрузка…",
            "Yükleniyor…",
            "Wird geladen…",
        ),
        "{n} xal": (
            "{n} points",
            "{n} баллов",
            "{n} puan",
            "{n} Punkte",
        ),
        "Reytinq": (
            "Ranking",
            "Рейтинг",
            "Sıralama",
            "Rangliste",
        ),
        "Viktorina": (
            "Quiz",
            "Викторина",
            "Bilgi yarışması",
            "Quiz",
        ),
        "Statistikam": (
            "My statistics",
            "Моя статистика",
            "İstatistiğim",
            "Meine Statistik",
        ),
        "İlk tapanlar": (
            "First finders",
            "Первые решившие",
            "İlk bulanlar",
            "Die Ersten",
        ),
        "Yekunlar": (
            "Totals",
            "Итоги",
            "Toplamlar",
            "Übersicht",
        ),
        "Xalım": (
            "My points",
            "Мои баллы",
            "Puanım",
            "Meine Punkte",
        ),
        "Bu həftə: {n} xal": (
            "This week: {n} points",
            "За неделю: {n} баллов",
            "Bu hafta: {n} puan",
            "Diese Woche: {n} Punkte",
        ),
        "yeriniz: {n}": (
            "your place: {n}",
            "ваше место: {n}",
            "sıranız: {n}",
            "Ihr Platz: {n}",
        ),
        "İlk tapşırığı bitirin — 10 xal sizindir.": (
            "Finish your first task and get 10 points.",
            "Выполните первое задание — получите 10 баллов.",
            "İlk görevi bitirin, 10 puan sizin.",
            "Lösen Sie die erste Aufgabe und erhalten Sie 10 Punkte.",
        ),
        "Günün viktorinası": (
            "Quiz of the day",
            "Викторина дня",
            "Günün bilgi yarışması",
            "Quiz des Tages",
        ),
        "10 sual, 100 xala qədər": (
            "10 questions, up to 100 points",
            "10 вопросов, до 100 баллов",
            "10 soru, 100 puana kadar",
            "10 Fragen, bis zu 100 Punkte",
        ),
        "{done}/{total} suala cavab vermisiniz": (
            "You answered {done} of {total}",
            "Отвечено {done} из {total}",
            "{total} sorudan {done} tanesini yanıtladınız",
            "{done} von {total} beantwortet",
        ),
        "{correct}/{total} düzgün, {points} xal": (
            "{correct}/{total} correct, {points} points",
            "{correct}/{total} верно, {points} баллов",
            "{correct}/{total} doğru, {points} puan",
            "{correct}/{total} richtig, {points} Punkte",
        ),
        "Başla": (
            "Start",
            "Начать",
            "Başlat",
            "Starten",
        ),
        "Cavablara bax": (
            "View answers",
            "Посмотреть ответы",
            "Yanıtlara bak",
            "Antworten ansehen",
        ),
        "Həftənin liderləri": (
            "Leaders of the week",
            "Лидеры недели",
            "Haftanın liderleri",
            "Beste der Woche",
        ),
        "Bu həftə hələ heç kim yoxdur. Birinci siz olun.": (
            "No one is here yet this week. Be the first.",
            "На этой неделе пока никого нет. Станьте первым.",
            "Bu hafta henüz kimse yok. İlk siz olun.",
            "Diese Woche ist noch niemand dabei. Machen Sie den Anfang.",
        ),
        "Dövr": (
            "Period",
            "Период",
            "Dönem",
            "Zeitraum",
        ),
        "Bu həftə": (
            "This week",
            "Эта неделя",
            "Bu hafta",
            "Diese Woche",
        ),
        "Bu ay": (
            "This month",
            "Этот месяц",
            "Bu ay içinde",
            "Dieser Monat",
        ),
        "Bütün dövr": (
            "All time",
            "Всё время",
            "Tüm zamanlar",
            "Gesamt",
        ),
        "Kimlər arasında": (
            "Among whom",
            "Среди кого",
            "Kimler arasında",
            "Unter wem",
        ),
        "Universitet": (
            "University",
            "Университет",
            "Üniversite",
            "Universität",
        ),
        "Fakültəm": (
            "My faculty",
            "Мой факультет",
            "Fakültem",
            "Meine Fakultät",
        ),
        "Qrupum": (
            "My group",
            "Моя группа",
            "Grubum",
            "Meine Gruppe",
        ),
        "Otaq": (
            "Room",
            "Кабинет",
            "Oda",
            "Raum",
        ),
        "Bütün otaqlar": (
            "All rooms",
            "Все кабинеты",
            "Tüm odalar",
            "Alle Räume",
        ),
        "Yer": (
            "Place",
            "Место",
            "Sıra",
            "Platz",
        ),
        "Tələbə": (
            "Student",
            "Студент",
            "Öğrenci",
            "Studierende",
        ),
        "Xal": (
            "Points",
            "Баллы",
            "Puan",
            "Punkte",
        ),
        "Siz": (
            "You",
            "Вы",
            "Kendiniz",
            "Sie",
        ),
        "{n} yer irəli": (
            "Up {n}",
            "Выше на {n}",
            "{n} sıra yukarı",
            "{n} Plätze vor",
        ),
        "{n} yer geri": (
            "Down {n}",
            "Ниже на {n}",
            "{n} sıra aşağı",
            "{n} Plätze zurück",
        ),
        "Burada hələ heç kim yoxdur.": (
            "No one is here yet.",
            "Здесь пока никого нет.",
            "Burada henüz kimse yok.",
            "Hier ist noch niemand.",
        ),
        "İştirakçı: {n}": (
            "Participants: {n}",
            "Участников: {n}",
            "Katılımcı: {n}",
            "Teilnehmende: {n}",
        ),
        "Növbəti yerə {n} xal qalıb": (
            "{n} points to the next place",
            "До следующего места: {n} баллов",
            "Bir üst sıraya {n} puan kaldı",
            "Noch {n} Punkte bis zum nächsten Platz",
        ),
        "Hazırda birincisiniz": (
            "You are currently first",
            "Сейчас вы первый",
            "Şu anda birincisiniz",
            "Sie liegen derzeit vorn",
        ),
        "Bu bölmədə hələ xalınız yoxdur": (
            "You have no points here yet",
            "Здесь у вас пока нет баллов",
            "Bu bölümde henüz puanınız yok",
            "Hier haben Sie noch keine Punkte",
        ),
        "Siyahıda görünmürsünüz": (
            "You are not shown in the list",
            "Вас нет в списке",
            "Listede görünmüyorsunuz",
            "Sie erscheinen nicht in der Liste",
        ),
        "Qoşulsanız, yeriniz: {n}": (
            "If you join, your place: {n}",
            "Если вступите, ваше место: {n}",
            "Katılırsanız sıranız: {n}",
            "Wenn Sie mitmachen, Ihr Platz: {n}",
        ),
        "Ləqəbi sil": (
            "Remove nickname",
            "Удалить псевдоним",
            "Takma adı sil",
            "Spitznamen entfernen",
        ),
        "Silinsin?": (
            "Remove it?",
            "Удалить?",
            "Silinsin mi?",
            "Entfernen?",
        ),
        "Yarışa qoşul": (
            "Join the competition",
            "Участвовать",
            "Yarışmaya katıl",
            "Mitmachen",
        ),
        "Qoşulsanız, seçdiyiniz ad, qrupunuz və xalınız universitetdə laboratoriyaya daxil olan hər kəsə görünür. İstədiyiniz vaxt çıxa bilərsiniz.": (
            "If you join, the name you choose, your group and your points are visible to everyone at the university who opens the lab. You can leave at any time.",
            "Если вы вступите, выбранное имя, группа и баллы будут видны всем в университете, кто открывает лабораторию. Выйти можно в любой момент.",
            "Katılırsanız seçtiğiniz ad, grubunuz ve puanınız üniversitede laboratuvara giren herkese görünür. İstediğiniz zaman çıkabilirsiniz.",
            "Wenn Sie mitmachen, sehen alle an der Universität, die das Labor öffnen, Ihren gewählten Namen, Ihre Gruppe und Ihre Punkte. Sie können jederzeit aussteigen.",
        ),
        "Necə görünmək istəyirsiniz?": (
            "How do you want to appear?",
            "Как вас показывать?",
            "Nasıl görünmek istersiniz?",
            "Wie möchten Sie erscheinen?",
        ),
        "Adımla": (
            "By name",
            "Под именем",
            "Kendi adımla",
            "Mit Namen",
        ),
        "Ləqəblə": (
            "By nickname",
            "Под псевдонимом",
            "Takma adla",
            "Mit Spitznamen",
        ),
        "Ləqəb": (
            "Nickname",
            "Псевдоним",
            "Takma ad",
            "Spitzname",
        ),
        "3–20 işarə: hərf, rəqəm, boşluq. Qrupunuz yenə görünür.": (
            "3–20 characters: letters, digits, spaces. Your group is still shown.",
            "3–20 знаков: буквы, цифры, пробел. Группа всё равно видна.",
            "3–20 karakter: harf, rakam, boşluk. Grubunuz yine görünür.",
            "3–20 Zeichen: Buchstaben, Ziffern, Leerzeichen. Ihre Gruppe bleibt sichtbar.",
        ),
        "Yadda saxla": (
            "Save",
            "Сохранить",
            "Kaydet",
            "Speichern",
        ),
        "Görünüşü dəyiş": (
            "Change appearance",
            "Изменить имя",
            "Görünümü değiştir",
            "Anzeige ändern",
        ),
        "Yarışdan çıx": (
            "Leave the competition",
            "Выйти из соревнования",
            "Yarışmadan çık",
            "Aussteigen",
        ),
        "Adınız siyahılardan silinsin?": (
            "Remove your name from the lists?",
            "Убрать ваше имя из списков?",
            "Adınız listelerden silinsin mi?",
            "Ihren Namen aus den Listen entfernen?",
        ),
        "Yarışa qoşuldunuz": (
            "You joined the competition",
            "Вы участвуете в соревновании",
            "Yarışmaya katıldınız",
            "Sie machen mit",
        ),
        "Yarışdan çıxdınız. Xallarınız qalır.": (
            "You left the competition. Your points are kept.",
            "Вы вышли из соревнования. Баллы сохранены.",
            "Yarışmadan çıktınız. Puanlarınız duruyor.",
            "Sie sind ausgestiegen. Ihre Punkte bleiben erhalten.",
        ),
        "Ləğv et": (
            "Cancel",
            "Отмена",
            "İptal",
            "Abbrechen",
        ),
        "Hər suala bir cavab, gündə bir cəhd. Düzgün cavab 6 xaldır, tez cavab 10-a qədər artırır.": (
            "One answer per question, one attempt a day. A correct answer is 6 points, a quick one up to 10.",
            "Один ответ на вопрос, одна попытка в день. Верный ответ — 6 баллов, быстрый — до 10.",
            "Her soruya bir yanıt, günde bir deneme. Doğru yanıt 6 puan, hızlı yanıt 10 puana kadar.",
            "Eine Antwort pro Frage, ein Versuch pro Tag. Richtig: 6 Punkte, schnell: bis zu 10.",
        ),
        "Sual {n}/{total}": (
            "Question {n}/{total}",
            "Вопрос {n}/{total}",
            "Soru {n}/{total}",
            "Frage {n}/{total}",
        ),
        "Tez cavab: +{n}": (
            "Quick answer: +{n}",
            "Быстрый ответ: +{n}",
            "Hızlı yanıt: +{n}",
            "Schnelle Antwort: +{n}",
        ),
        "Tələsməyin, düzgün cavab yenə 6 xaldır": (
            "Take your time, a correct answer is still 6 points",
            "Не спешите, верный ответ всё равно 6 баллов",
            "Acele etmeyin, doğru yanıt yine 6 puan",
            "Keine Eile, richtig bringt weiterhin 6 Punkte",
        ),
        "Düzgündür": (
            "Correct",
            "Верно",
            "Doğru",
            "Richtig",
        ),
        "Düzgün deyil": (
            "Incorrect",
            "Неверно",
            "Yanlış",
            "Falsch",
        ),
        "Düzgün cavab": (
            "Correct answer",
            "Верный ответ",
            "Doğru yanıt",
            "Richtige Antwort",
        ),
        "Sizin cavabınız": (
            "Your answer",
            "Ваш ответ",
            "Sizin yanıtınız",
            "Ihre Antwort",
        ),
        "Növbəti sual": (
            "Next question",
            "Следующий вопрос",
            "Sonraki soru",
            "Nächste Frage",
        ),
        "Nəticəyə bax": (
            "See the result",
            "Посмотреть результат",
            "Sonuca bak",
            "Ergebnis ansehen",
        ),
        "Yeni suallar sabah açılır.": (
            "New questions open tomorrow.",
            "Новые вопросы откроются завтра.",
            "Yeni sorular yarın açılıyor.",
            "Neue Fragen gibt es morgen.",
        ),
        "Klaviatura ilə: 1–4": (
            "Keyboard: 1–4",
            "С клавиатуры: 1–4",
            "Klavyeyle: 1–4",
            "Tastatur: 1–4",
        ),
        "Son 28 günün xalları": (
            "Points over the last 28 days",
            "Баллы за последние 28 дней",
            "Son 28 günün puanları",
            "Punkte der letzten 28 Tage",
        ),
        "Ardıcıl gün": (
            "Days in a row",
            "Дней подряд",
            "Art arda gün",
            "Tage in Folge",
        ),
        "ən uzun: {n}": (
            "longest: {n}",
            "максимум: {n}",
            "en uzun: {n}",
            "längste Serie: {n}",
        ),
        "Bitmiş təcrübə": (
            "Finished labs",
            "Завершено опытов",
            "Biten deney",
            "Fertige Versuche",
        ),
        "tapşırıq: {n}": (
            "tasks: {n}",
            "заданий: {n}",
            "görev: {n}",
            "Aufgaben: {n}",
        ),
        "Viktorina dəqiqliyi": (
            "Quiz accuracy",
            "Точность в викторине",
            "Bilgi yarışması doğruluğu",
            "Quiz-Trefferquote",
        ),
        "viktorina: {n}": (
            "quizzes: {n}",
            "викторин: {n}",
            "yarışma: {n}",
            "Quizze: {n}",
        ),
        "Ümumi xal": (
            "Total points",
            "Всего баллов",
            "Toplam puan",
            "Punkte gesamt",
        ),
        "Otaqlar üzrə": (
            "By room",
            "По кабинетам",
            "Odalara göre",
            "Nach Räumen",
        ),
        "Nişanlar": (
            "Badges",
            "Значки",
            "Rozetler",
            "Abzeichen",
        ),
        "qazanılıb": (
            "earned",
            "получен",
            "kazanıldı",
            "erhalten",
        ),
        "İlk addım: bir tapşırıq": (
            "First step: one task",
            "Первый шаг: одно задание",
            "İlk adım: bir görev",
            "Erster Schritt: eine Aufgabe",
        ),
        "İlk təcrübə bitdi": (
            "First lab finished",
            "Первый опыт завершён",
            "İlk deney bitti",
            "Erster Versuch fertig",
        ),
        "On təcrübə": (
            "Ten labs",
            "Десять опытов",
            "On deney",
            "Zehn Versuche",
        ),
        "Beş otaqda tapşırıq": (
            "Tasks in five rooms",
            "Задания в пяти кабинетах",
            "Beş odada görev",
            "Aufgaben in fünf Räumen",
        ),
        "Bütöv bir otaq": (
            "A whole room",
            "Весь кабинет",
            "Bütün bir oda",
            "Ein ganzer Raum",
        ),
        "Birinci tapan": (
            "First finder",
            "Первый решивший",
            "İlk bulan",
            "Als Erste fertig",
        ),
        "Beş dəfə ilk üçlükdə": (
            "Five times in the top three",
            "Пять раз в первой тройке",
            "Beş kez ilk üçte",
            "Fünfmal unter den ersten drei",
        ),
        "Yeddi gün ardıcıl": (
            "Seven days in a row",
            "Семь дней подряд",
            "Art arda yedi gün",
            "Sieben Tage in Folge",
        ),
        "On viktorina": (
            "Ten quizzes",
            "Десять викторин",
            "On bilgi yarışması",
            "Zehn Quizze",
        ),
        "Səhvsiz viktorina": (
            "Perfect quiz",
            "Викторина без ошибок",
            "Hatasız yarışma",
            "Fehlerfreies Quiz",
        ),
        "Üç CTF bölməsi": (
            "Three CTF sections",
            "Три раздела CTF",
            "Üç CTF bölümü",
            "Drei CTF-Bereiche",
        ),
        "Min xal": (
            "A thousand points",
            "Тысяча баллов",
            "Bin puan",
            "Tausend Punkte",
        ),
        "Təcrübəni ilk bitirən üç tələbəyə əlavə xal: +50, +30, +20. Həddən artıq tez bitirilən iş sayılmır.": (
            "The first three students to finish a lab get extra points: +50, +30, +20. Work finished implausibly fast does not count.",
            "Первые три студента, завершившие опыт, получают дополнительные баллы: +50, +30, +20. Слишком быстрое завершение не засчитывается.",
            "Deneyi ilk bitiren üç öğrenciye ek puan: +50, +30, +20. Aşırı hızlı bitirilen çalışma sayılmaz.",
            "Die ersten drei, die einen Versuch abschließen, erhalten Zusatzpunkte: +50, +30, +20. Unglaubwürdig schnelle Abschlüsse zählen nicht.",
        ),
        "Hələ heç bir təcrübədə ilk tapan yoxdur.": (
            "No lab has a first finder yet.",
            "Первых решивших пока нет ни в одном опыте.",
            "Henüz hiçbir deneyde ilk bulan yok.",
            "Noch hat kein Versuch einen Ersten.",
        ),
        "İlk üç yer hələ boşdur: birinciyə +50 xal": (
            "The top three places are still free: +50 points for the first",
            "Первые три места ещё свободны: первому +50 баллов",
            "İlk üç sıra henüz boş: birinciye +50 puan",
            "Die ersten drei Plätze sind noch frei: +50 Punkte für den ersten",
        ),
        "boş yer: {n}": (
            "places left: {n}",
            "свободных мест: {n}",
            "boş sıra: {n}",
            "freie Plätze: {n}",
        ),
        "yerlər tutulub, adlar gizlidir": (
            "places are taken, names are hidden",
            "места заняты, имена скрыты",
            "sıralar dolu, adlar gizli",
            "Plätze vergeben, Namen verborgen",
        ),
        "Xal toplayan": (
            "Collecting points",
            "Набирают баллы",
            "Puan toplayan",
            "Sammeln Punkte",
        ),
        "Reytinqə qoşulan": (
            "Joined the ranking",
            "Участвуют в рейтинге",
            "Sıralamaya katılan",
            "In der Rangliste",
        ),
        "Son 7 gündə aktiv": (
            "Active in the last 7 days",
            "Активны за 7 дней",
            "Son 7 günde etkin",
            "Aktiv in den letzten 7 Tagen",
        ),
        "Son 7 gündə viktorina": (
            "Quizzes in the last 7 days",
            "Викторины за 7 дней",
            "Son 7 günde bilgi yarışması",
            "Quizze in den letzten 7 Tagen",
        ),
        "Ən çox işlənən təcrübələr": (
            "Most used labs",
            "Самые популярные опыты",
            "En çok kullanılan deneyler",
            "Meistgenutzte Versuche",
        ),
        "Təcrübə": (
            "Lab",
            "Опыт",
            "Deney",
            "Versuch",
        ),
        "Bitirib": (
            "Finished",
            "Завершили",
            "Bitiren",
            "Abgeschlossen",
        ),
        "Yalnız saylar göstərilir, ad yoxdur.": (
            "Only counts are shown, no names.",
            "Показаны только числа, без имён.",
            "Yalnızca sayılar gösterilir, ad yoktur.",
            "Es werden nur Zahlen gezeigt, keine Namen.",
        ),
        "+{n} xal": (
            "+{n} points",
            "+{n} баллов",
            "+{n} puan",
            "+{n} Punkte",
        ),
        "Təcrübə tam bitdi": (
            "Lab fully completed",
            "Опыт полностью завершён",
            "Deney tamamen bitti",
            "Versuch vollständig abgeschlossen",
        ),
        "Bu təcrübəni universitetdə birinci siz bitirdiniz": (
            "You are the first at the university to finish this lab",
            "Вы первым в университете завершили этот опыт",
            "Bu deneyi üniversitede ilk siz bitirdiniz",
            "Sie haben diesen Versuch als Erste der Universität abgeschlossen",
        ),
        "Bu təcrübəni ikinci bitirən sizsiniz": (
            "You are the second to finish this lab",
            "Вы завершили этот опыт вторым",
            "Bu deneyi ikinci bitiren sizsiniz",
            "Sie haben diesen Versuch als Zweite abgeschlossen",
        ),
        "Bu təcrübəni üçüncü bitirən sizsiniz": (
            "You are the third to finish this lab",
            "Вы завершили этот опыт третьим",
            "Bu deneyi üçüncü bitiren sizsiniz",
            "Sie haben diesen Versuch als Dritte abgeschlossen",
        ),
        "Şəxsi statistika yalnız tələbələrdədir.": (
            "Personal statistics are only for students.",
            "Личная статистика есть только у студентов.",
            "Kişisel istatistik yalnızca öğrenciler içindir.",
            "Persönliche Statistik gibt es nur für Studierende.",
        ),
        "Bu yekunlara baxmaq icazəniz yoxdur.": (
            "You do not have permission to view these totals.",
            "У вас нет права смотреть эти итоги.",
            "Bu toplamları görme izniniz yok.",
            "Sie dürfen diese Übersicht nicht ansehen.",
        ),
        "Yarış hazırda söndürülüb.": (
            "The competition is currently switched off.",
            "Соревнование сейчас отключено.",
            "Yarışma şu anda kapalı.",
            "Der Wettbewerb ist derzeit ausgeschaltet.",
        ),
        "Yarış üçün universitet seçilməyib.": (
            "No university is selected for the competition.",
            "Для соревнования не выбран университет.",
            "Yarışma için üniversite seçilmedi.",
            "Für den Wettbewerb ist keine Universität ausgewählt.",
        ),
    },
    "core.runtime_settings": {
        "Laboratoriyada tələbə yarışı": (
            "Student competition in the lab",
            "Соревнование студентов в лаборатории",
            "Laboratuvarda öğrenci yarışması",
            "Studierendenwettbewerb im Labor",
        ),
        "Tapşırıqlara xal, «Günün viktorinası» və reytinq. Bu, oyundur, qiymətə təsir etmir. Söndürüləndə yarış heç kimdə görünmür və xal yazılmır; təcrübələr əvvəlki kimi işləyir, yığılmış xallar qalır.": (
            "Points for tasks, the quiz of the day and a ranking. It is a game and does not affect grades. When switched off, nobody sees the competition and no points are recorded; the labs work as before and collected points are kept.",
            "Баллы за задания, «Викторина дня» и рейтинг. Это игра, на оценки она не влияет. При отключении соревнование никому не видно и баллы не начисляются; опыты работают как прежде, набранные баллы сохраняются.",
            "Görevlere puan, «Günün bilgi yarışması» ve sıralama. Bu bir oyundur, notu etkilemez. Kapatıldığında yarışma kimsede görünmez ve puan yazılmaz; deneyler eskisi gibi çalışır, toplanan puanlar kalır.",
            "Punkte für Aufgaben, Quiz des Tages und Rangliste. Es ist ein Spiel und beeinflusst keine Noten. Ausgeschaltet ist der Wettbewerb für niemanden sichtbar und es werden keine Punkte vergeben; die Versuche laufen wie bisher, gesammelte Punkte bleiben.",
        ),
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(str(path)) if not e.obsolete}
        blocks = []
        for ctx, table in CONTEXTS.items():
            for msgid, tr in table.items():
                if (ctx, msgid) in existing:
                    continue
                value = msgid if lang == "az" else tr[i - 1]
                blocks.append(f"msgctxt {quote(ctx)}\nmsgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
