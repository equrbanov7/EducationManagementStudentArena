#!/usr/bin/env python3
"""Məcburi kabinet videosu (sahib 2026-12-21): yalnız yeni msgid-ləri əlavə edir, mövcud tərcümələrə toxunmur."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

#: kontekst → sətir: az | en | ru | tr | de
ROWS = {
    "profile.section": """
Video izləmə | Video tracking | Просмотр видео | Video takibi | Videonachverfolgung
""",
    "accounts.cabinet_film": """
%(days)s gün qalıb | %(days)s days left | Осталось дней: %(days)s | %(days)s gün kaldı | Noch %(days)s Tage
%(hours)s saat möhlət al | Get %(hours)s more hours | Получить отсрочку, часов: %(hours)s | %(hours)s saat ek süre al | %(hours)s Stunden Aufschub nehmen
Baxılan hissə | Watched part | Просмотренная часть | İzlenen kısım | Angesehener Teil
Bu gün son gündür | Today is the last day | Сегодня последний день | Bugün son gün | Heute ist der letzte Tag
Davam etmək üçün videoya tam baxın | Watch the whole video to continue | Чтобы продолжить, посмотрите видео полностью | Devam etmek için videonun tamamını izleyin | Sehen Sie sich das Video vollständig an, um fortzufahren
Gələn ildən bütün işlər bu videodakı təlimat əsasında görüləcək. | From next year all work will be done according to the instructions in this video. | Со следующего года вся работа будет выполняться по инструкции из этого видео. | Gelecek yıldan itibaren tüm işler bu videodaki talimata göre yapılacak. | Ab dem nächsten Jahr werden alle Arbeiten nach der Anleitung in diesem Video erledigt.
Gələn ildən bütün işlər bu videodakı təlimat əsasında görüləcək. İşinizi düzgün və vaxtında görmək üçün ona diqqətlə baxın. | From next year all work will be done according to the instructions in this video. Watch it carefully so that you can do your work correctly and on time. | Со следующего года вся работа будет выполняться по инструкции из этого видео. Посмотрите его внимательно, чтобы делать свою работу правильно и вовремя. | Gelecek yıldan itibaren tüm işler bu videodaki talimata göre yapılacak. İşinizi doğru ve zamanında yapmak için videoyu dikkatle izleyin. | Ab dem nächsten Jahr werden alle Arbeiten nach der Anleitung in diesem Video erledigt. Sehen Sie es sich aufmerksam an, damit Sie Ihre Arbeit richtig und pünktlich erledigen.
Kabinetinizin videosu | Your cabinet video | Видео о вашем кабинете | Kabinetinizin videosu | Video zu Ihrem Kabinett
Kabinetinizin videosuna baxmaq üçün %(days)s gün qalıb | %(days)s days left to watch your cabinet video | Дней на просмотр видео о вашем кабинете: %(days)s | Kabinetinizin videosunu izlemek için %(days)s gün kaldı | Noch %(days)s Tage, um das Video zu Ihrem Kabinett anzusehen
Kabinetinizin videosuna baxmaq üçün bu gün son gündür | Today is the last day to watch your cabinet video | Сегодня последний день для просмотра видео о вашем кабинете | Kabinetinizin videosunu izlemek için bugün son gün | Heute ist der letzte Tag, um das Video zu Ihrem Kabinett anzusehen
Kabinetinizin videosuna baxın | Watch your cabinet video | Посмотрите видео о вашем кабинете | Kabinetinizin videosunu izleyin | Sehen Sie sich das Video zu Ihrem Kabinett an
Kabinetə keç | Go to the cabinet | Перейти в кабинет | Kabinete geç | Zum Kabinett
Möhlət yalnız bir dəfə verilir. | Extra time is given only once. | Отсрочка даётся только один раз. | Ek süre yalnızca bir kez verilir. | Der Aufschub wird nur einmal gewährt.
Möhlətiniz %(time)s-dək davam edir | Your extra time lasts until %(time)s | Ваша отсрочка действует до %(time)s | Ek süreniz %(time)s'e kadar | Ihr Aufschub gilt bis %(time)s
Möhlət bitənə qədər bu %(minutes)s dəqiqəlik videoya tam baxın. Sonra kabinet yalnız videodan sonra açılacaq. | Watch this %(minutes)s-minute video to the end before the extra time runs out. After that the cabinet opens only after the video. | Посмотрите это видео (%(minutes)s мин.) полностью до окончания отсрочки. После этого кабинет откроется только после видео. | Ek süre bitmeden bu %(minutes)s dakikalık videonun tamamını izleyin. Sonra kabinet yalnızca videodan sonra açılacak. | Sehen Sie sich dieses %(minutes)s-minütige Video vollständig an, bevor der Aufschub endet. Danach öffnet sich das Kabinett erst nach dem Video.
Niyə vacibdir? | Why is it important? | Почему это важно? | Neden önemli? | Warum ist das wichtig?
Sabah yenidən xatırladacağıq. | We will remind you again tomorrow. | Завтра мы напомним снова. | Yarın yeniden hatırlatacağız. | Wir erinnern Sie morgen wieder.
Sonra baxacağam | I will watch later | Посмотрю позже | Sonra izleyeceğim | Ich sehe es später an
Səhifədən çıxdığınız üçün video dayandı. Davam etmək üçün oynatma düyməsini basın. | The video paused because you left the page. Press play to continue. | Видео остановлено, потому что вы покинули страницу. Нажмите воспроизведение, чтобы продолжить. | Sayfadan ayrıldığınız için video durdu. Devam etmek için oynat düğmesine basın. | Das Video wurde angehalten, weil Sie die Seite verlassen haben. Drücken Sie auf Wiedergabe, um fortzufahren.
Təyin olunmuş imtahanlar bu səhifədən asılı deyil. Videoya baxa bilmirsinizsə, RİM-ə müraciət edin. | Assigned exams do not depend on this page. If you cannot watch the video, contact the Digital Development Centre. | Назначенные экзамены не зависят от этой страницы. Если вы не можете посмотреть видео, обратитесь в Центр цифрового развития. | Atanmış sınavlar bu sayfaya bağlı değildir. Videoyu izleyemiyorsanız Dijital Gelişim Merkezi'ne başvurun. | Zugewiesene Prüfungen hängen nicht von dieser Seite ab. Wenn Sie das Video nicht ansehen können, wenden Sie sich an das Zentrum für digitale Entwicklung.
Təşəkkür edirik! Videoya tam baxdınız, kabinetiniz açıqdır. | Thank you! You watched the whole video and your cabinet is open. | Спасибо! Вы посмотрели видео полностью, ваш кабинет открыт. | Teşekkür ederiz! Videonun tamamını izlediniz, kabinetiniz açık. | Danke! Sie haben das Video vollständig angesehen, Ihr Kabinett ist offen.
Vaxt bitib | Time is up | Время вышло | Süre doldu | Die Zeit ist abgelaufen
Vaxt bitəndən sonra kabinet yalnız videoya tam baxanda açılır. | After the deadline the cabinet opens only when the whole video is watched. | После окончания срока кабинет откроется только после полного просмотра видео. | Süre dolduktan sonra kabinet yalnızca videonun tamamı izlenince açılır. | Nach Ablauf der Frist öffnet sich das Kabinett erst, wenn das Video vollständig angesehen wurde.
Video açılmadı. İnternet bağlantınızı yoxlayın, bir neçə saniyədən sonra yenidən cəhd ediləcək. | The video did not open. Check your internet connection, we will try again in a few seconds. | Видео не открылось. Проверьте подключение к интернету, через несколько секунд попытка повторится. | Video açılmadı. İnternet bağlantınızı kontrol edin, birkaç saniye sonra yeniden denenecek. | Das Video wurde nicht geladen. Prüfen Sie Ihre Internetverbindung, in wenigen Sekunden wird es erneut versucht.
Videonu irəli çəkmək olmur. Geri qayıtmaq olar. | You cannot skip forward. You can go back. | Перематывать вперёд нельзя. Вернуться назад можно. | Videoyu ileri saramazsınız. Geri dönebilirsiniz. | Vorspulen ist nicht möglich. Zurückgehen ist erlaubt.
Videonun bir hissəsi baxılmış sayılmadı. Həmin yerdən davam edin. | Part of the video was not counted as watched. Continue from that point. | Часть видео не засчитана как просмотренная. Продолжите с этого места. | Videonun bir kısmı izlenmiş sayılmadı. O yerden devam edin. | Ein Teil des Videos wurde nicht als angesehen gezählt. Machen Sie dort weiter.
Videoya bax | Watch the video | Смотреть видео | Videoyu izle | Video ansehen
baxılıb | watched | просмотрено | izlendi | angesehen
bu %(minutes)s dəqiqəlik videoya baxmaq hamı üçün məcburidir. %(day)s tarixindən kabinet yalnız videoya tam baxandan sonra açılacaq. | everyone must watch this %(minutes)s-minute video. From %(day)s the cabinet will open only after the whole video is watched. | просмотр этого видео (%(minutes)s мин.) обязателен для всех. С %(day)s кабинет будет открываться только после полного просмотра. | bu %(minutes)s dakikalık videoyu izlemek herkes için zorunludur. %(day)s tarihinden itibaren kabinet yalnızca videonun tamamı izlendikten sonra açılacak. | dieses %(minutes)s-minütige Video ist für alle verpflichtend. Ab dem %(day)s öffnet sich das Kabinett erst, wenn das Video vollständig angesehen wurde.
kabinetiniz bu %(minutes)s dəqiqəlik videodan sonra açılacaq. Yarımçıq qalsa, növbəti dəfə həmin yerdən davam edəcək. | your cabinet will open after this %(minutes)s-minute video. If you stop halfway, it will continue from the same point next time. | ваш кабинет откроется после этого видео (%(minutes)s мин.). Если вы прервётесь, в следующий раз оно продолжится с того же места. | kabinetiniz bu %(minutes)s dakikalık videodan sonra açılacak. Yarıda kalırsa bir dahaki sefere aynı yerden devam eder. | Ihr Kabinett öffnet sich nach diesem %(minutes)s-minütigen Video. Wenn Sie unterbrechen, geht es beim nächsten Mal an derselben Stelle weiter.
Çıxış | Sign out | Выход | Çıkış | Abmelden
İmtahanlarım | My exams | Мои экзамены | Sınavlarım | Meine Prüfungen
""",
    "accounts.cabinet_film_watch": """
%(days)s gün qalıb | %(days)s days left | Осталось дней: %(days)s | %(days)s gün kaldı | Noch %(days)s Tage
%(name)s videodan azad edildi. | %(name)s is exempt from the video. | %(name)s: просмотр видео больше не требуется. | %(name)s videodan muaf tutuldu. | %(name)s ist vom Video befreit.
%(name)s üçün video yenidən məcburidir. | The video is required again for %(name)s. | %(name)s: видео снова обязательно. | %(name)s için video yeniden zorunlu. | Für %(name)s ist das Video wieder verpflichtend.
Ad və ya istifadəçi adı | Name or username | Имя или логин | Ad veya kullanıcı adı | Name oder Benutzername
Ad, soyad | First and last name | Имя, фамилия | Ad, soyad | Vor- und Nachname
Ad, soyad və ya istifadəçi adı | First name, last name or username | Имя, фамилия или логин | Ad, soyad veya kullanıcı adı | Vorname, Nachname oder Benutzername
Azad edilib | Exempt | Освобождён | Muaf | Befreit
Azad et | Exempt | Освободить | Muaf tut | Befreien
Azad etmə səbəbi | Reason for exemption | Причина освобождения | Muafiyet nedeni | Grund der Befreiung
Azadlıq ləğv edildi | Exemption cancelled | Освобождение отменено | Muafiyet kaldırıldı | Befreiung aufgehoben
Baxmalı olan | Must watch | Должны посмотреть | İzlemesi gereken | Müssen ansehen
Baxıb | Watched | Посмотрел | İzledi | Angesehen
Baxıb / azad edilib | Watched / exempted on | Посмотрел / освобождён | İzledi / muaf tutuldu | Angesehen / befreit am
Baxılan hissə | Watched part | Просмотренная часть | İzlenen kısım | Angesehener Teil
Baxılan hissə, % | Watched part, % | Просмотренная часть, % | İzlenen kısım, % | Angesehener Teil, %
Baxış məcburidir, %(days)s gün vaxt verilir. | Watching is required, the time limit is %(days)s days. | Просмотр обязателен, срок в днях: %(days)s. | İzleme zorunludur, %(days)s gün süre verilir. | Das Ansehen ist Pflicht, die Frist beträgt %(days)s Tage.
Bu bölmə yalnız RİM rəhbəri və superadmin üçündür. | This section is only for the head of the Digital Development Centre and the superadmin. | Этот раздел только для руководителя Центра цифрового развития и суперадмина. | Bu bölüm yalnızca Dijital Gelişim Merkezi yöneticisi ve süper yönetici içindir. | Dieser Bereich ist nur für die Leitung des Zentrums für digitale Entwicklung und den Superadmin.
Bu istifadəçi videoya artıq tam baxıb. | This user has already watched the whole video. | Этот пользователь уже полностью посмотрел видео. | Bu kullanıcı videonun tamamını zaten izledi. | Diese Person hat das Video bereits vollständig angesehen.
Bu istifadəçi videoya baxmalı olanlar siyahısında deyil. | This user is not on the list of people who must watch the video. | Этого пользователя нет в списке тех, кто должен посмотреть видео. | Bu kullanıcı videoyu izlemesi gerekenler listesinde değil. | Diese Person steht nicht auf der Liste derer, die das Video ansehen müssen.
Excel-ə ixrac | Export to Excel | Экспорт в Excel | Excel'e aktar | Nach Excel exportieren
Fakültə | Faculty | Факультет | Fakülte | Fakultät
Fakültə göstərilməyib | No faculty | Факультет не указан | Fakülte belirtilmemiş | Keine Fakultät angegeben
Fakültə üzrə baxanlar | Watched by faculty | Просмотры по факультетам | Fakülteye göre izleyenler | Angesehen nach Fakultät
Hamısı | All | Все | Tümü | Alle
Hələ başlamayıb | Not started yet | Ещё не начал | Henüz başlamadı | Noch nicht begonnen
Hər kəs öz kabinetinin videosuna tam baxmalıdır. Burada kimin baxdığını, kimin yarımçıq qoyduğunu və kimin kabinetinin bağlandığını görürsünüz. Texniki səbəbdən baxa bilməyən əməkdaşı və ya tələbəni azad edə bilərsiniz. | Everyone must watch the whole video of their own cabinet. Here you see who has watched it, who stopped halfway and whose cabinet is closed. You can exempt an employee or student who cannot watch it for a technical reason. | Каждый должен полностью посмотреть видео о своём кабинете. Здесь видно, кто посмотрел, кто остановился на середине и чей кабинет закрыт. Сотрудника или студента, который не может посмотреть видео по технической причине, можно освободить. | Herkes kendi kabinetinin videosunun tamamını izlemelidir. Burada kimin izlediğini, kimin yarıda bıraktığını ve kimin kabinetinin kapandığını görürsünüz. Teknik nedenle izleyemeyen çalışanı veya öğrenciyi muaf tutabilirsiniz. | Alle müssen das Video zu ihrem Kabinett vollständig ansehen. Hier sehen Sie, wer es angesehen hat, wer unterbrochen hat und wessen Kabinett geschlossen ist. Wer es aus technischen Gründen nicht ansehen kann, lässt sich befreien.
Kabinet dərhal açılır və video bu istifadəçidən bir daha tələb olunmur. | The cabinet opens at once and the video is no longer required from this user. | Кабинет откроется сразу, и видео больше не будет требоваться от этого пользователя. | Kabinet hemen açılır ve bu kullanıcıdan video bir daha istenmez. | Das Kabinett öffnet sich sofort und das Video wird von dieser Person nicht mehr verlangt.
Kabineti bağlıdır | Cabinet closed | Кабинет закрыт | Kabineti kapalı | Kabinett geschlossen
Kabinetə girməyib | Has not signed in | Не заходил в кабинет | Kabinete girmedi | Nicht im Kabinett gewesen
Ləğv et | Cancel | Отменить | İptal et | Aufheben
Müddəti və rolları dəyiş | Change the period and roles | Изменить срок и роли | Süreyi ve rolleri değiştir | Frist und Rollen ändern
Müddətin başlanğıcı | Period start | Начало срока | Sürenin başlangıcı | Beginn der Frist
Məcburi baxış hazırda söndürülüb, heç kimin kabineti bağlanmır. | Required watching is switched off now, nobody's cabinet is closed. | Обязательный просмотр сейчас отключён, ничей кабинет не закрывается. | Zorunlu izleme şu anda kapalı, kimsenin kabineti kapanmıyor. | Das Pflichtvideo ist derzeit ausgeschaltet, kein Kabinett wird geschlossen.
Məcburi et | Make it required | Сделать обязательным | Zorunlu yap | Verpflichtend machen
Nəticə: %(n)s nəfər | Result: %(n)s people | Найдено человек: %(n)s | Sonuç: %(n)s kişi | Ergebnis: %(n)s Personen
Qrup / bölmə | Group / unit | Группа / подразделение | Grup / birim | Gruppe / Einheit
Rol | Role | Роль | Rol | Rolle
Rol üzrə baxanlar | Watched by role | Просмотры по ролям | Role göre izleyenler | Angesehen nach Rolle
Süzgəcləri dəyişin və ya «Sıfırla» basın. | Change the filters or press “Reset”. | Измените фильтры или нажмите «Сбросить». | Filtreleri değiştirin veya «Sıfırla»ya basın. | Ändern Sie die Filter oder klicken Sie auf „Zurücksetzen“.
Süzgəcə uyğun istifadəçi yoxdur | No users match the filter | Нет пользователей по этому фильтру | Filtreye uyan kullanıcı yok | Keine Personen entsprechen dem Filter
Səbəb | Reason | Причина | Neden | Grund
Səbəbi yazın. | Write the reason. | Укажите причину. | Nedeni yazın. | Geben Sie den Grund an.
Tamamlanma | Completion | Выполнение | Tamamlanma | Abschlussquote
Video izləmə siyahısının ixracı | Export of the video tracking list | Экспорт списка просмотров видео | Video takip listesinin dışa aktarımı | Export der Videoliste
Video yenidən məcburi olsun? | Make the video required again? | Сделать видео снова обязательным? | Video yeniden zorunlu olsun mu? | Video wieder verpflichtend machen?
Videodan azad et | Exempt from the video | Освободить от видео | Videodan muaf tut | Vom Video befreien
Vəziyyət | Status | Состояние | Durum | Status
Yarımçıq baxıb | Watched partly | Посмотрел частично | Yarıda bıraktı | Teilweise angesehen
məs. eşitmə məhdudiyyəti var | e.g. has a hearing impairment | напр. нарушение слуха | örn. işitme engeli var | z. B. Hörbeeinträchtigung
Əməl | Action | Действие | İşlem | Aktion
Əməl alınmadı. Yenidən cəhd edin. | The action failed. Try again. | Действие не выполнено. Попробуйте снова. | İşlem başarısız oldu. Yeniden deneyin. | Die Aktion ist fehlgeschlagen. Versuchen Sie es erneut.
Əməl tanınmadı. | Unknown action. | Неизвестное действие. | Bilinmeyen işlem. | Unbekannte Aktion.
İstifadəçi adı | Username | Логин | Kullanıcı adı | Benutzername
""",
    "core.runtime_settings": """
Bir dəfəlik möhlət | One-time extra time | Разовая отсрочка | Tek seferlik ek süre | Einmaliger Aufschub
Dekan | Dean | Декан | Dekan | Dekan/in
Dekan müavini | Deputy dean | Заместитель декана | Dekan yardımcısı | Prodekan/in
Dekanlıq laborantı | Dean's office assistant | Лаборант деканата | Dekanlık laborantı | Dekanatsassistenz
Kabinet bağlananda istifadəçi bir dəfə bu qədər saat vaxt ala bilər (məsələn, dərsin ortasında). 0 — möhlət düyməsi olmur. | When the cabinet closes, the user can take this many extra hours once (for example, in the middle of a lesson). 0 means no extra-time button. | Когда кабинет закрывается, пользователь может один раз взять столько часов отсрочки (например, посреди занятия). 0 — кнопки отсрочки нет. | Kabinet kapandığında kullanıcı bir kez bu kadar saat ek süre alabilir (örneğin dersin ortasında). 0 — ek süre düğmesi olmaz. | Wenn das Kabinett geschlossen wird, kann die Person einmal so viele Stunden Aufschub nehmen (z. B. mitten im Unterricht). 0 bedeutet: keine Aufschub-Schaltfläche.
Kabinet videosuna baxmaq məcburidir | Watching the cabinet video is required | Просмотр видео о кабинете обязателен | Kabinet videosunu izlemek zorunludur | Das Kabinettvideo ist verpflichtend
Kafedra müdiri | Head of department | Заведующий кафедрой | Bölüm başkanı | Lehrstuhlleitung
Keyfiyyətə nəzarət şöbəsinin rəhbəri | Head of quality control | Руководитель отдела контроля качества | Kalite kontrol birimi yöneticisi | Leitung der Qualitätskontrolle
Keyfiyyətə nəzarət əməkdaşı | Quality control employee | Сотрудник отдела контроля качества | Kalite kontrol çalışanı | Mitarbeitende der Qualitätskontrolle
Laborant və assistent | Lab assistant and assistant | Лаборант и ассистент | Laborant ve asistan | Laborassistenz und Assistenz
Monitorinq şöbəsinin müdiri | Head of monitoring | Начальник отдела мониторинга | İzleme birimi müdürü | Leitung des Monitorings
Monitorinq şöbəsinin əməkdaşı | Monitoring employee | Сотрудник отдела мониторинга | İzleme birimi çalışanı | Mitarbeitende des Monitorings
Mühasib | Accountant | Бухгалтер | Muhasebeci | Buchhaltung
Müəllim | Teacher | Преподаватель | Öğretim elemanı | Lehrkraft
Məcburi video təlimat | Required video guide | Обязательное видеоруководство | Zorunlu video kılavuz | Verpflichtende Videoanleitung
Neçə gün vaxt verilir | How many days are given | Сколько дней даётся | Kaç gün süre verilir | Frist in Tagen
Proqram koordinatoru | Programme coordinator | Координатор программы | Program koordinatörü | Programmkoordination
Prorektor | Vice-rector | Проректор | Rektör yardımcısı | Prorektor/in
Qəyyumlar Şurası üzvü | Member of the Board of Trustees | Член Попечительского совета | Mütevelli Heyeti üyesi | Mitglied des Kuratoriums
Qəyyumlar Şurasının sədri | Chair of the Board of Trustees | Председатель Попечительского совета | Mütevelli Heyeti başkanı | Vorsitz des Kuratoriums
Rektor | Rector | Ректор | Rektör | Rektor/in
RİM rəhbəri | Head of the Digital Development Centre | Руководитель Центра цифрового развития | Dijital Gelişim Merkezi yöneticisi | Leitung des Zentrums für digitale Entwicklung
RİM əməkdaşı | Digital Development Centre employee | Сотрудник Центра цифрового развития | Dijital Gelişim Merkezi çalışanı | Mitarbeitende des Zentrums für digitale Entwicklung
Tyutor | Tutor | Тьютор | Danışman (tyutor) | Tutor/in
Tədris şöbəsinin rəhbəri | Head of the teaching office | Руководитель учебного отдела | Öğretim birimi yöneticisi | Leitung der Studienabteilung
Tədris şöbəsinin əməkdaşı | Teaching office employee | Сотрудник учебного отдела | Öğretim birimi çalışanı | Mitarbeitende der Studienabteilung
Tələbə | Student | Студент | Öğrenci | Studierende
Tələbə Xidmətləri Mərkəzi | Student Services Centre | Центр обслуживания студентов | Öğrenci Hizmetleri Merkezi | Zentrum für Studierendenservice
Yandırılıbsa bu rolda olanlar öz kabinetinin videosuna tam baxmalıdır. Rolun yeni videosu hələ yoxdursa, video yüklənənə qədər heç kim saxlanmır. | When on, people in this role must watch the whole video of their cabinet. If the role has no new video yet, nobody is held until it is uploaded. | Если включено, сотрудники с этой ролью должны полностью посмотреть видео о своём кабинете. Если нового видео для роли ещё нет, до его загрузки никто не ограничивается. | Açıksa bu roldeki kişiler kabinet videosunun tamamını izlemelidir. Rolün yeni videosu henüz yoksa, yüklenene kadar kimse engellenmez. | Wenn eingeschaltet, müssen Personen mit dieser Rolle das Video zu ihrem Kabinett vollständig ansehen. Gibt es noch kein neues Video, wird bis zum Hochladen niemand aufgehalten.
Yandırılıbsa hər kəs öz kabinetinin videosuna tam baxmalıdır; vaxt bitəndə kabinet yalnız videodan sonra açılır. Söndürüləndə heç kim saxlanmır, baxış qeydləri isə qalır. | When on, everyone must watch the whole video of their cabinet; after the deadline the cabinet opens only after the video. When off, nobody is held and the viewing records are kept. | Если включено, каждый должен полностью посмотреть видео о своём кабинете; после окончания срока кабинет открывается только после видео. Если выключено, никто не ограничивается, а записи о просмотре сохраняются. | Açıksa herkes kendi kabinet videosunun tamamını izlemelidir; süre dolunca kabinet yalnızca videodan sonra açılır. Kapatılınca kimse engellenmez, izleme kayıtları ise kalır. | Wenn eingeschaltet, müssen alle das Video zu ihrem Kabinett vollständig ansehen; nach Ablauf der Frist öffnet sich das Kabinett erst nach dem Video. Ausgeschaltet wird niemand aufgehalten, die Aufzeichnungen bleiben erhalten.
gün | days | дн. | gün | Tage
saat | hours | ч | saat | Stunden
İlk giriş günü də sayılır. Məsələn 4: dörd gün hər gün xatırlatma çıxır, beşinci gün kabinet yalnız videoya baxandan sonra açılır. Dəyişiklik artıq başlamış müddətlərə də aiddir. | The first sign-in day counts too. For example 4: a reminder appears daily for four days, and on the fifth day the cabinet opens only after the video. A change also applies to periods that have already started. | День первого входа тоже считается. Например, 4: четыре дня каждый день появляется напоминание, на пятый день кабинет открывается только после видео. Изменение действует и на уже начавшиеся сроки. | İlk giriş günü de sayılır. Örneğin 4: dört gün her gün hatırlatma çıkar, beşinci gün kabinet yalnızca video izlendikten sonra açılır. Değişiklik başlamış süreler için de geçerlidir. | Der Tag der ersten Anmeldung zählt mit. Beispiel 4: Vier Tage lang erscheint täglich eine Erinnerung, am fünften Tag öffnet sich das Kabinett erst nach dem Video. Eine Änderung gilt auch für bereits laufende Fristen.
İmtahan mərkəzinin rəhbəri | Head of the exam centre | Руководитель экзаменационного центра | Sınav merkezi yöneticisi | Leitung des Prüfungszentrums
İmtahan mərkəzinin əməkdaşı | Exam centre employee | Сотрудник экзаменационного центра | Sınav merkezi çalışanı | Mitarbeitende des Prüfungszentrums
İnsan resursları | Human resources | Отдел кадров | İnsan kaynakları | Personalabteilung
İnzibati şöbə müdiri | Head of an administrative unit | Начальник административного отдела | İdari birim müdürü | Leitung einer Verwaltungsabteilung
Əcnəbi tələbələrlə iş şöbəsinin müdiri | Head of the international students office | Начальник отдела по работе с иностранными студентами | Yabancı öğrenciler birimi müdürü | Leitung des Büros für internationale Studierende
Əcnəbi tələbələrlə iş şöbəsinin əməkdaşı | International students office employee | Сотрудник отдела по работе с иностранными студентами | Yabancı öğrenciler birimi çalışanı | Mitarbeitende des Büros für internationale Studierende
""",
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def entries():
    for context, block in ROWS.items():
        for line in block.strip().splitlines():
            values = [part.strip() for part in line.split(" | ")]
            if len(values) != len(LANGS):
                raise SystemExit(f"{len(values)} dil: {line[:80]}")
            yield context, dict(zip(LANGS, values))


def fill():
    counts = {}
    for lang in LANGS:
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for context, values in entries():
            msgid = values["az"]
            if (context, msgid) in existing:
                continue
            lines = ["#, python-format"] if "%(" in msgid else []
            lines += ["msgctxt " + quote(context), "msgid " + quote(msgid), "msgstr " + quote(values[lang])]
            blocks.append("\n".join(lines) + "\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, sort_keys=True))


if __name__ == "__main__":
    fill()
