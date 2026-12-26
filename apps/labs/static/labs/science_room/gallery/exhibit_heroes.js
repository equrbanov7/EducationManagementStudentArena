// «Şəhidlər və Milli Qəhrəmanlar» xatirə zalı. Məlumat az.wikipedia məqalələrindəndir, hər lövhədə mənbə keçidi var.
// Zalda oyun («Gizli buta») yoxdur. Portreti olmayan lövhədə qərənfil çəkilir; portreti «Materiallar» bölməsindən əlavə etmək olur.
import {plaque} from "./exhibit_history.js";
import {drawCover, photoOf} from "./photos.js";
import {wrapText} from "./themes.js";

const PW = 900, PH = 1200, W = 1200, H = 900, SERIF = 'Georgia, "Times New Roman", serif';
const STONE = ["#17191d", "#f3eee2", "#c9a24b"];
const MQ = "Azərbaycanın Milli Qəhrəmanı";

/** Qərənfil: xatirə simvolu. */
export function carnation(g, x, y, k) {
    g.save(); g.translate(x, y); g.scale(k, k); g.lineCap = "round";
    g.strokeStyle = "#3f7a4d"; g.lineWidth = 11; g.beginPath(); g.moveTo(0, 60); g.quadraticCurveTo(26, 230, -14, 420); g.stroke();
    g.lineWidth = 8; for (const [s, at] of [[-1, 215], [1, 285]]) { g.beginPath(); g.moveTo(8, at); g.quadraticCurveTo(s * 58, at - 30, s * 104, at - 104); g.stroke(); }
    g.fillStyle = "#4c8c5b"; g.beginPath(); g.moveTo(-36, 6); g.lineTo(36, 6); g.quadraticCurveTo(28, 78, 0, 92); g.quadraticCurveTo(-28, 78, -36, 6); g.fill();
    [["#8f1420", 132, 17], ["#b51d2b", 106, 15], ["#d3303b", 76, 13], ["#e8535a", 44, 9]].forEach(([c, r, n], row) => {
        g.fillStyle = c; g.beginPath();
        for (let i = 0; i <= n * 4; i++) { const a = Math.PI + (i / (n * 4)) * Math.PI, q = r * (i % 4 === 2 ? 0.86 : i % 2 ? 0.98 : 1.04); g.lineTo(Math.cos(a) * q, 14 - row * 8 + Math.sin(a) * q * 0.92); }
        g.quadraticCurveTo(0, 60 - row * 12, -r, 14 - row * 8); g.fill();
    });
    g.restore();
}
function remembrance(g) {
    const f = g.createRadialGradient(450, 380, 30, 450, 420, 560); f.addColorStop(0, "#343841"); f.addColorStop(1, "#15171b"); g.fillStyle = f; g.fillRect(0, 0, PW, 860);
    carnation(g, 450, 330, 1.05);
}
export const person = (name, years, photo) => plaque(name, years, STONE, remembrance, photo);

/** Hadisə lövhəsi: foto (112…812), altda ad və tarix. */
function event(name, date, photo) {
    return g => {
        g.fillStyle = STONE[0]; g.fillRect(0, 0, W, H);
        const face = photoOf(photo);
        g.save(); g.beginPath(); g.rect(44, 44, W - 88, 640); g.clip();
        if (face) drawCover(g, face, 44, 44, W - 88, 640); else { g.fillStyle = "#24272e"; g.fillRect(0, 0, W, 700); [330, 600, 870].forEach((x, i) => carnation(g, x, 230 - (i % 2) * 20, 0.9)); }
        g.restore(); g.strokeStyle = STONE[2]; g.lineWidth = 4; g.strokeRect(24, 24, W - 48, H - 48);
        g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = STONE[1]; g.font = `700 66px ${SERIF}`; g.fillText(wrapText(g, name, W - 120, 1)[0], W / 2, 774);
        g.fillStyle = STONE[2]; g.font = `400 42px ${SERIF}`; g.fillText(date, W / 2, 836);
    };
}

/** Adlar lövhəsi: hər sətir «ad | doğum–şəhid olduğu gün». */
function names(title, rows) {
    return g => {
        g.fillStyle = STONE[0]; g.fillRect(0, 0, W, H); g.strokeStyle = STONE[2]; g.lineWidth = 4; g.strokeRect(24, 24, W - 48, H - 48);
        g.textBaseline = "alphabetic"; g.textAlign = "center"; g.fillStyle = STONE[2]; g.font = `700 48px ${SERIF}`; g.fillText(title, W / 2, 104);
        g.fillRect(W / 2 - 60, 130, 120, 3);
        const half = Math.ceil(rows.length / 2);
        rows.forEach(([name, dates], i) => {
            const x = i < half ? 74 : 624, y = 200 + (i % half) * 75;
            g.textAlign = "left"; g.fillStyle = STONE[1]; g.font = `700 34px ${SERIF}`; g.fillText(name, x, y);
            g.fillStyle = "#b9ad93"; g.font = `400 25px ${SERIF}`; g.fillText(dates, x, y + 31);
        });
    };
}

// 9 dekabr 2020-ci il tarixli sərəncamla ölümündən sonra «Vətən Müharibəsi Qəhrəmanı» adı alan 34 nəfər (az.wikipedia siyahısı, əlifba sırası).
const FALLEN = [
    ["Adil İbrahimli", "09.09.1992 – 07.11.2020"], ["Amid Heydərov", "20.05.1988 – 03.10.2020"], ["Amin Novruzov", "16.08.1996 – 02.11.2020"], ["Anar Əliyev", "28.08.1980 – 21.10.2020"],
    ["Anar Şükürov", "20.01.1977 – 16.10.2020"], ["Azad Hümbətov", "24.01.1996 – 27.10.2020"], ["Azər Yusifli", "28.03.1994 – 21.10.2020"], ["Camal İsmayılov", "07.07.1984 – 21.10.2020"],
    ["Cavid Mahmudov", "06.02.1989 – 05.10.2020"], ["Ceyhun Həsənov", "29.10.1985 – 27.09.2020"], ["Elbrus Bayramov", "01.12.1986 – 02.10.2020"], ["Elçin Mansurov", "25.11.1984 – 27.09.2020"],
    ["Elyar Vəliyev", "17.10.1991 – 19.10.2020"], ["Əfqan Abdurahmanov", "25.05.1976 – 10.10.2020"], ["Faiq Qasımov", "10.02.1974 – 27.09.2020"], ["Fəqan Zalov", "01.04.1997 – 09.11.2020"],
    ["İntiqam Əsgərli", "16.08.1990 – 09.11.2020"], ["İsmayıl Səmədov", "09.08.1990 – 11.10.2020"], ["Mehrab Niftəliyev", "13.05.1985 – 08.11.2020"], ["Nail İbrahimli", "04.03.1994 – 08.11.2020"],
    ["Nihad Babayev", "30.08.1991 – 29.10.2020"], ["Orxan Cabbarov", "16.10.1995 – 08.11.2020"], ["Orxan Əkbərov", "12.12.1982 – 06.10.2020"], ["Ramiz Cəfərov", "10.12.1974 – 06.11.2020"],
    ["Ramiz Qasımov", "17.02.1975 – 22.10.2020"], ["Rəşad Abdullayev", "14.09.1988 – 29.09.2020"], ["Surxay Noçuyev", "19.12.1988 – 09.11.2020"], ["Sübhan Cəbrayılov", "23.10.1983 – 19.10.2020"],
    ["Şahin Allahyarov", "29.01.1993 – 01.11.2020"], ["Şixamir Qaflanov", "07.12.1986 – 19.10.2020"], ["Valeh Bədəlov", "10.10.1990 – 07.10.2020"], ["Veysəl Musibov", "15.02.1989 – 07.10.2020"],
    ["Vüqar Ağayev", "04.03.1973 – 01.11.2020"], ["Zaur Nudirəliyev", "01.09.1978 – 04.10.2020"],
];
const VMQ = "Vətən Müharibəsi Qəhrəmanlarının siyahısı", VMQ_TEXT = "«Vətən Müharibəsi Qəhrəmanı» adı 44 günlük müharibədən sonra təsis olunub. 9 dekabr 2020-ci il tarixli sərəncamla 83 hərbçi bu ada layiq görülüb, onlardan 34-ü ölümündən sonra. Lövhədə həmin 34 nəfərin adı əlifba sırası ilə yazılıb";

// [açar, növ, ad, illər / tarix, kim, mətn, məqalə]
const WCU_ST = "Universitetimizin şəhid tələbəsi", WCU_LIST = "İkinci Qarabağ müharibəsində həlak olan Azərbaycan hərbçilərinin siyahısı";
const rows = [
    // Qərbi Kaspi Universitetinin şəhidləri: zalın ən öndəki lövhələri. Faktlar universitetin öz siyahısından və memorial.az-dakı tərcümeyi-hallardan, təltiflər Prezident sərəncamlarının mətnindən (e-qanun.az) yoxlanıb (25.12.2026).
    ["wcuroyad", person, "Röyad Məmmədov", "2000–2020", `${WCU_ST}, əsgər`, "Röyad Famil oğlu Məmmədov 25 oktyabr 2000-ci ildə Masallı rayonunun Mahmudavar kəndində doğulub. Qərbi Kaspi Universitetinin Kollecində «Vergi və vergitutma» ixtisası üzrə təhsil alıb. Vətən müharibəsinə ilk gündən könüllü qatılıb, Füzuli və Şuşa uğrunda döyüşüb. 10 noyabr 2020-ci ildə şəhid olub. Ölümündən sonra 3-cü dərəcəli «Vətənə xidmətə görə» ordeni, «Vətən uğrunda», «Cəsur döyüşçü», «Füzulinin azad olunmasına görə», «Xocavəndin azad olunmasına görə» və «Şuşanın azad olunmasına görə» medalları ilə təltif edilib.", WCU_LIST],
    ["wcualirza", person, "Əlirza Rzayev", "2000–2020", `${WCU_ST}, əsgər`, "Əlirza Mehman oğlu Rzayev 29 sentyabr 2000-ci ildə Salyanda doğulub. 2018-ci ildə Qərbi Kaspi Universitetinin Kollecinə daxil olub, «Vergi və vergitutma» ixtisası üzrə oxuyub. Vətən müharibəsində topçu kimi Murov dağı yüksəkliyində, Kəlbəcər istiqamətində döyüşüb. 29 sentyabr 2020-ci ildə, iyirmi yaşının tamam olduğu gün şəhid olub. Ölümündən sonra 3-cü dərəcəli «Vətənə xidmətə görə» ordeni, «Vətən uğrunda», «Suqovuşanın azad olunmasına görə» və «Cəsur döyüşçü» medalları ilə təltif edilib.", WCU_LIST],
    ["wcupervin", person, "Pərvin Təhməzov", "1997–2020", "Universitetimizin şəhid məzunu, əsgər", "Pərvin İlqar oğlu Təhməzov 22 yanvar 1997-ci ildə Sumqayıtda doğulub. Qərbi Kaspi Universitetində «Tərcümə» ixtisası üzrə təhsilini başa vurub və 2020-ci ilin iyulunda hərbi xidmətə gedib. Vətən müharibəsinin ilk günündən Ağdərə və Suqovuşan istiqamətində döyüşüb. 1 oktyabr 2020-ci ildə şəhid olub. Ölümündən sonra 3-cü dərəcəli «Vətənə xidmətə görə» ordeni, «Vətən uğrunda», «Suqovuşanın azad olunmasına görə» və «Cəsur döyüşçü» medalları ilə təltif edilib.", WCU_LIST],
    ["wcuilkin", person, "İlkin Quliyev", "2002–2020", `${WCU_ST}, əsgər`, "İlkin Rəfail oğlu Quliyev 15 aprel 2002-ci ildə doğulub, Bakının Bakıxanov qəsəbəsində orta təhsil alıb. 2019-cu ildən Qərbi Kaspi Universitetinin Kollecində təhsil alıb, 2020-ci ilin aprelində hərbi xidmətə başlayıb. Füzuli istiqamətində döyüşlərdə 8 oktyabrda yaralanıb, 10 oktyabr 2020-ci ildə hospitalda şəhid olub. Ölümündən sonra 3-cü dərəcəli «Vətənə xidmətə görə» ordeni, «Vətən uğrunda», «Füzulinin azad olunmasına görə» və «Cəsur döyüşçü» medalları ilə təltif edilib.", WCU_LIST],
    ["wcucelal", person, "Cəlal İslamov", "2001–2020", `${WCU_ST}, əsgər`, "Cəlal Ağahüseyn oğlu İslamov 3 iyul 2001-ci ildə Xaçmaz rayonunun Çarxı kəndində doğulub. Qərbi Kaspi Universitetinin Kollecində «Kompüter şəbəkələrinin və hesablama texnikasının təmiri və servis xidməti» ixtisası üzrə oxuyub, birinci kursdan sonra hərbi xidmətə gedib. Suqovuşan və Talış istiqamətində döyüşüb, 2020-ci ilin oktyabrında Talış uğrunda döyüşlərdə şəhid olub. Ölümündən sonra 3-cü dərəcəli «Vətənə xidmətə görə» ordeni, «Vətən uğrunda», «Laçının azad olunmasına görə» və «Suqovuşanın azad olunmasına görə» medalları ilə təltif edilib. Doğma kəndində dəfn olunub.", WCU_LIST],
    ["xiyaban", event, "Şəhidlər xiyabanı", "Bakı", "Xatirə yeri", "Bakının yüksəkliyində, Qara Yanvar və Qarabağ müharibəsi şəhidlərinin uyuduğu yer. Buradakı «Əbədi məşəl» abidə kompleksi Heydər Əliyevin 5 avqust 1998-ci il tarixli sərəncamı ilə ucaldılıb.", "Şəhidlər Xiyabanı"],
    ["yanvar", event, "Qara Yanvar", "19–20 yanvar 1990", "Ümumxalq hüzn günü: 20 yanvar", "1990-cı il yanvarın 19-dan 20-nə keçən gecə sovet qoşunları Bakıya yeridilib və dinc əhaliyə atəş açılıb. Bakıdakı «20 Yanvar» abidə kompleksində həlak olmuş 147 nəfərin adı həkk olunub. Yüzlərlə insan yaralanıb.", "Qara Yanvar"],
    ["salatin", person, "Salatın Əsgərova", "1961–1991", MQ, "Jurnalist. Cəbhə xəttindən operativ yazılar hazırlayırdı. 9 yanvar 1991-ci ildə Laçından Şuşaya gedərkən Qaladərəsi kəndi yaxınlığında maşını atəşə tutulub. Birinci Qarabağ müharibəsində həlak olan ilk azərbaycanlı xanım jurnalistdir. Bakıda Şəhidlər xiyabanında dəfn olunub.", "Salatın Əsgərova"],
    ["riad", person, "Riad Əhmədov", "1956–1992", `${MQ}, polkovnik-leytenant`, "Hüquqşünas, kəşfiyyatçı. 26 yanvar 1992-ci ildə Daşaltı döyüşündə yaralanıb və itkin düşüb. Nəşinin tapıldığı 2023-cü ilin sentyabrında açıqlanıb, vida mərasimindən sonra İkinci Fəxri xiyabanda dəfn olunub. Bakıdakı 203 nömrəli məktəb onun adını daşıyır.", "Riad Əhmədov"],
    ["xocali", event, "Xocalı soyqırımı", "25–26 fevral 1992", "Soyqırımı qurbanlarının anım günü: 26 fevral", "Bir gecədə 613 Xocalı sakini qətlə yetirilib: onlardan 63-ü uşaq, 106-sı qadın, 70-i qoca idi. 8 ailə tamamilə məhv edilib, 487 nəfər yaralanıb, 1275 nəfər əsir götürülüb. 150 əsirin taleyi hələ də məlum deyil.", "Xocalı soyqırımı"],
    ["elif", person, "Əlif Hacıyev", "1953–1992", `${MQ}, mayor`, "Xocalı hava limanının komendantı. 26 fevral 1992-ci ildə Xocalı sakinlərini mühasirədən çıxararkən həlak olub. Bakıda Şəhidlər xiyabanında dəfn olunub. Milli Qəhrəman adı 6 iyun 1992-ci il tarixli fərmanla verilib.", "Əlif Hacıyev"],
    ["natiq", person, "Natiq Qasımov", "1971–1992", MQ, "Könüllü döyüşçü. Yoldaşları həlak olandan sonra Xocalının Pirlər kəndindəki kilsədə beş gün tək vuruşub. Şahidin dediyinə görə, əsir götürülmüş 22 xocalılı güllələnməsin deyə mövqedən çıxıb və Azərbaycan bayrağını sinəsinə sıxıb. Sonrakı taleyi bu günədək açıqlanmayıb. Milli Qəhrəman adı 25 iyun 2024-cü ildə verilib.", "Natiq Qasımov"],
    ["albert", person, "Albert Aqarunov", "1969–1992", `${MQ}, tank komandiri`, "Bakıda, dağ yəhudisi ailəsində doğulub, cəbhəyə könüllü gedib. 8 may 1992-ci ildə Şuşa uğrunda döyüşdə tankdan enib həlak olanların üstündən keçməmək üçün sürücüyə yol göstərərkən şəhid olub. Şəhidlər xiyabanında dəfn mərasimini molla və ravvin birgə aparıb.", "Albert Aqarunov"],
    ["bagirov", person, "Allahverdi Bağırov", "1946–1992", `${MQ}, tabor komandiri`, "Ağdamın «Qarabağ» futbol klubunun keçmiş oyunçusu və baş məşqçisi. Müharibədə Ağdamda özünümüdafiə taboruna komandirlik edib. Xocalı faciəsindən sonra apardığı danışıqlarla 1003 əsirin azad olunmasına nail olub. 12 iyun 1992-ci ildə şəhid olub, Ağdamda dəfn edilib.", "Allahverdi Bağırov"],
    ["cingiz", person, "Çingiz Mustafayev", "1960–1992", `${MQ}, jurnalist`, "Həkim, «215 KL» studiyasının yaradıcısı, müharibə reportyoru. Xocalı faciəsini lentə alıb və dünyaya çatdırıb. 15 iyun 1992-ci ildə Naxçıvanik kəndində döyüşü çəkərkən mərmi qəlpəsindən həlak olub. Bakıda Şəhidlər xiyabanında dəfn olunub.", "Çingiz Mustafayev"],
    ["sirin", person, "Şirin Mirzəyev", "1947–1992", `${MQ}, polkovnik-leytenant`, "Peşəkar hərbçi. 1991-ci ildə Ağdamda ilk nizami özünümüdafiə batalyonunu yaradıb və ona komandirlik edib. 18 iyun 1992-ci ildə döyüş əməliyyatı zamanı minaya düşərək həlak olub.", "Şirin Mirzəyev"],
    ["gultekin", person, "Gültəkin Əsgərova", "1960–1992", `${MQ}, hərbi həkim`, "Azərbaycan Tibb İnstitutunun məzunu. 1992-ci ilin aprelində könüllü cəbhəyə gedib, Şuşada və Ağdamda yaralılara yardım edib. Həmin ilin yayında Aranzəmin yüksəkliyi uğrunda döyüşdə həlak olub. Bakıda Şəhidlər xiyabanında dəfn olunub.", "Gültəkin Əsgərova"],
    ["mubariz", person, "Mübariz İbrahimov", "1988–2010", `${MQ}, gizir`, "Biləsuvarın Əliabad kəndində doğulub, orduda könüllü xidmət edib. 2010-cu il iyunun 18-dən 19-na keçən gecə Tərtər istiqamətində düşmən mövqeyinə təkbaşına gedib və döyüşdə həlak olub. Nəşi həmin ilin noyabrında qaytarılıb, Bakıda dəfn olunub.", "Mübariz İbrahimov"],
    ["polad", person, "Polad Həşimov", "1975–2020", `${MQ}, general-mayor`, "Qəbələnin Vəndam qəsəbəsində doğulub, Sumqayıtda böyüyüb. 14 iyul 2020-ci ildə Tovuz döyüşlərində ön xətdə, əsgərlərinin yanında şəhid olub. Milli Qəhrəman adı 9 dekabr 2020-ci il tarixli sərəncamla verilib.", "Polad Həşimov"],
    ["ilqar", person, "İlqar Mirzəyev", "1973–2020", `${MQ}, polkovnik`, "3-cü Ordu Korpusunun artilleriya rəisi. 14 iyul 2020-ci ildə Tovuz döyüşlərində general Polad Həşimovla birlikdə ön xətdə şəhid olub. Milli Qəhrəman adı 9 dekabr 2020-ci il tarixli sərəncamla verilib.", "İlqar Mirzəyev"],
    ["veten", event, "Vətən müharibəsi", "27 sentyabr – 10 noyabr 2020", "44 gün", "Müharibədə Cəbrayıl, Füzuli, Zəngilan, Qubadlı və Şuşa işğaldan azad edilib. Rəsmi məlumata görə 2 900-dən çox Azərbaycan hərbçisi şəhid olub. 27 sentyabr Anım Günüdür: hər il şəhidlərin xatirəsi yad edilir.", "İkinci Qarabağ müharibəsi"],
    ["xudayar", person, "Xudayar Yusifzadə", "1998–2020", "Vətən müharibəsi şəhidi, kiçik gizir", "Bərdədə doğulub. Zəngilan istiqamətində döyüşdə, 22 oktyabr 2020-ci ildə şəhid olub. İki gün əvvəl cəbhədə oxuduğu «Vətən yaxşıdır» təsnifi bütün ölkəyə yayılıb. Ölümündən sonra «Azərbaycan Bayrağı» ordeni ilə təltif edilib.", "Xudayar Yusifzadə"],
    ["adlar-1", () => names("Vətən Müharibəsi Qəhrəmanları", FALLEN.slice(0, 17)), "Vətən Müharibəsi Qəhrəmanları, I lövhə", "2020", "Ölümündən sonra bu ada layiq görülənlər", `${VMQ_TEXT} (birinci hissə).`, VMQ],
    ["adlar-2", () => names("Vətən Müharibəsi Qəhrəmanları", FALLEN.slice(17)), "Vətən Müharibəsi Qəhrəmanları, II lövhə", "2020", "Ölümündən sonra bu ada layiq görülənlər", `${VMQ_TEXT} (ikinci hissə).`, VMQ],
    ["zefer", event, "Zəfər Günü", "8 noyabr", "Şuşanın azad edildiyi gün", "8 noyabr 2020-ci ildə Şuşa azad edilib. Həmin gün hər il Zəfər Günü kimi qeyd olunur. Bu gün şəhidlərin və qazilərin sayəsində mümkün olub.", "Zəfər Günü (Azərbaycan)"],
];

export const heroesHall = {id: "heroes", title: "Şəhidlər və Milli Qəhrəmanlar", theme: "memorial", unit_name: "Xatirə zalı", solemn: true,
    description: "Allah bütün şəhidlərimizə rəhmət eləsin. Zalın ən önündə Qərbi Kaspi Universitetinin Vətən müharibəsində şəhid olmuş tələbələri və məzunu yer alır. Sonra Qara Yanvardan Zəfərə qədər olan yol və bu yolda canını vermiş insanların bir qismi var. Milli Qəhrəmanların və şəhidlərin tam siyahısı daha böyükdür; zal materiallarla tamamlanır."};
export const heroesWorks = rows.map(([key, kind, title, years, role, description, wiki]) => ({
    key, title, years, role, description, wiki, photo: key, width_cm: kind === person ? 135 : 210, size: kind === person ? [PW, PH] : [W, H], draw: kind(title, years, key), remake: (t, y) => kind(t, y, key),
}));
