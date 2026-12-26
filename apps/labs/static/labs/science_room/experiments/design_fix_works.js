// Əvvəl və sonra · dörd zəif iş. Mətnin x-i onun düzülmə xəttidir (sola — sol kənar, ortaya — mərkəz, sağa — sağ kənar).
// lvl: 1 — əsas, 2 — ikinci, 3 — köməkçi mətn; grp — mənaca bir yerdə duran mətnlər. Adlar və qiymətlər uydurmadır.
const T = (id, name, lvl, grp, text, x, y, size, font, bold, color, align) => ({id, name, lvl, grp, text, x, y, size, font, bold, color, align});
export const WORKS = {
    poster: {
        name: "Tədbir elanı", w: 600, h: 840, margin: 30, gap: 6, size: [15, 90], large: 24, image: {kind: "stage", x: 0, y: 0, w: 600, h: 340},
        papers: ["#f6efe0", "#ffffff", "#1d1630"], inks: ["#fffaf0", "#1d1630", "#b3261e", "#8d8798", "#f0c24b", "#e9d9b8"], bg: 0, veil: 0,
        els: [
            T("title", "Başlıq", 1, "a", ["Tələbə teatrı", "festivalı"], 70, 60, 34, "hand", false, 3, "left"),
            T("sub", "Alt başlıq", 2, "a", ["Beş tamaşa, bir səhnə"], 120, 190, 38, "serif", false, 2, "left"),
            T("date", "Tarix", 2, "b", ["12 aprel, 18:30"], 330, 400, 20, "mono", false, 5, "left"),
            T("place", "Yer", 3, "b", ["Böyük akt zalı"], 44, 520, 32, "wide", false, 1, "left"),
            T("body", "Təsvir", 3, "c", ["Fakültələrin beş truppası bir axşamda", "çıxış edir. Tamaşadan sonra aktyorlarla", "söhbət və münsiflərin rəyi olacaq."], 90, 556, 19, "sans", false, 3, "left"),
            T("entry", "Giriş", 3, "c", ["Giriş pulsuzdur, yerlər məhduddur"], 594, 800, 16, "sans", false, 4, "right"),
        ],
    },
    menu: {
        name: "Menyu", w: 600, h: 840, margin: 30, gap: 6, size: [15, 90], large: 24, image: null,
        papers: ["#fdf6e6", "#ffffff", "#23392f"], inks: ["#23392f", "#b3452a", "#e3b96a", "#b9b39f", "#fffaf0", "#3b2a1a"], bg: 0, veil: 0,
        els: [
            T("name", "Kafenin adı", 1, "a", ["Kafe Narınc"], 40, 24, 30, "wide", false, 2, "left"),
            T("hours", "İş saatı", 3, "a", ["Hər gün 09:00–22:00"], 590, 40, 22, "mono", false, 3, "right"),
            T("s1", "Bölmə 1", 2, "b", ["Şorbalar"], 60, 120, 22, "hand", false, 0, "left"),
            T("l1", "Siyahı 1", 3, "b", ["Mərci şorbası   4 ₼", "Düşbərə   6 ₼", "Dovğa   3 ₼"], 60, 176, 24, "sans", false, 0, "left"),
            T("s2", "Bölmə 2", 2, "c", ["İsti yeməklər"], 300, 272, 22, "hand", false, 1, "center"),
            T("l2", "Siyahı 2", 3, "c", ["Plov   12 ₼", "Dolma   9 ₼", "Göy qutabı   5 ₼"], 96, 330, 24, "serif", false, 0, "left"),
            T("s3", "Bölmə 3", 2, "d", ["İçkilər"], 480, 420, 22, "hand", false, 2, "left"),
            T("l3", "Siyahı 3", 3, "d", ["Çay   2 ₼", "Qəhvə   5 ₼", "Limonad   4 ₼"], 130, 474, 24, "serif", false, 3, "left"),
            T("foot", "Qeyd", 3, "e", ["Allergiyanız varsa, ofisianta deyin"], 20, 570, 26, "sans", true, 1, "left"),
        ],
    },
    card: {
        name: "Vizit kartı", w: 900, h: 500, margin: 45, gap: 8, size: [25, 130], large: 63, image: null,
        papers: ["#f4f1ea", "#ffffff", "#17324d"], inks: ["#17324d", "#c4552d", "#9fb4c4", "#d8cfbd", "#ffffff", "#2b2b2b"], bg: 0, veil: 0,
        els: [
            T("name", "Ad", 1, "a", ["Nigar Əliyeva"], 450, 40, 48, "hand", false, 2, "center"),
            T("job", "Vəzifə", 2, "a", ["Qrafik dizayner"], 90, 92, 54, "serif", false, 1, "left"),
            T("org", "Studiya", 2, "a", ["«Naxış» studiyası"], 860, 190, 36, "wide", false, 3, "right"),
            T("tel", "Telefon", 3, "b", ["+994 00 000 00 00"], 20, 300, 40, "mono", false, 0, "left"),
            T("mail", "E-poçt", 3, "b", ["nigar@naxis.example"], 130, 340, 34, "sans", false, 2, "left"),
            T("addr", "Ünvan", 3, "b", ["Bakı, Sahil küçəsi 5"], 480, 440, 40, "serif", true, 0, "left"),
        ],
    },
    post: {
        name: "Paylaşım", w: 720, h: 720, margin: 36, gap: 8, size: [18, 130], large: 24, image: {kind: "hills", x: 0, y: 0, w: 720, h: 720},
        papers: null, inks: ["#ffffff", "#1c1b30", "#ffd866", "#c4552d", "#e8c79a", "#6f5a6a"], bg: 0, veil: 0,
        els: [
            T("title", "Başlıq", 1, "a", ["Dağ yürüşü"], 80, 70, 46, "serif", false, 0, "left"),
            T("date", "Tarix", 2, "a", ["Şənbə, saat 08:00"], 400, 190, 44, "hand", false, 4, "left"),
            T("place", "Yer", 3, "b", ["Görüş yeri: universitetin qapısı"], 360, 360, 30, "mono", false, 5, "center"),
            T("take", "Nə götürməli", 3, "b", ["Su, papaq və rahat", "ayaqqabı götürün"], 40, 392, 34, "sans", false, 3, "left"),
            T("reg", "Qeydiyyat", 3, "c", ["Qeydiyyat: tələbə klubu"], 712, 650, 28, "wide", false, 5, "right"),
        ],
    },
};
