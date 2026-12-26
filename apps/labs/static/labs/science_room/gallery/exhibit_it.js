// Hazır sərgi «Rəqəmsal əsr»: kompüter elminin on iki dönüş nöqtəsi (lövhələr brauzerdə çəkilir).
import {drawCover, photoOf} from "./photos.js";
import {wrapText} from "./themes.js";

const TAU = Math.PI * 2, W = 1200, H = 900, MONO = "ui-monospace, Menlo, Consolas, monospace", SANS = 'system-ui, "Segoe UI", Roboto, sans-serif';
const C = "#5fe6ff", V = "#a78bff", G = "#6ef0a8", A = "#ffc857", R = "#ff7a8a", INK = "#e9f3ff";
const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const line = (g, c, lw, ...p) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const box = (g, x, y, w, h, stroke, fill, r = 12) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 4; g.stroke(); } };
const say = (g, text, x, y, size, c, font = MONO, align = "center") => { g.fillStyle = c; g.font = `700 ${size}px ${font}`; g.textAlign = align; g.textBaseline = "middle"; g.fillText(text, x, y); };

// Sabit açar (portraits/<açar>.webp, material yeri) və az.wikipedia məqaləsinin adı.
const KEYS = [["xarezmi", "Əl-Xarəzmi"], ["ada", "Ada Lavleys"], ["turing", "Alan Türinq"], ["transistor", "Tranzistor"], ["shannon", "Klod Şennon"], ["hopper", "en:Grace Hopper"], ["zadeh", "Lütfi Zadə"], ["arpanet", "en:ARPANET"],
    ["rsa", "en:RSA (cryptosystem)"], ["www", "Ümumdünya hörümçək toru"], ["linux", "Linux"], ["neyron", "Süni neyron şəbəkələr"]];

export function panel(name, years, hue, art, photo) {
    return g => {
        const f = g.createLinearGradient(0, 0, W, H); f.addColorStop(0, `hsl(${hue} 55% 15%)`); f.addColorStop(1, `hsl(${hue + 34} 60% 8%)`); g.fillStyle = f; g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(160,200,255,.07)"; g.lineWidth = 1; for (let i = 60; i < W; i += 60) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, H); g.moveTo(0, i); g.lineTo(W, i); g.stroke(); }
        const face = photoOf(photo);
        if (face) { drawCover(g, face, 0, 0, 450, 706); g.save(); g.translate(470, 140); g.scale(0.59, 0.59); art(g); g.restore(); } else art(g);
        g.fillStyle = "rgba(5,10,24,.72)"; g.fillRect(0, 706, W, 194); g.fillStyle = `hsl(${hue + 10} 90% 68%)`; g.fillRect(0, 706, W, 5);
        g.textAlign = "left"; g.textBaseline = "alphabetic"; g.font = `700 58px ${MONO}`; const room = years ? Math.max(234, g.measureText(years).width) : 0;
        g.fillStyle = INK; g.font = `800 66px ${SANS}`; g.fillText(wrapText(g, name, W - 96 - room, 1)[0], 48, 826);
        g.textAlign = "right"; g.fillStyle = `hsl(${hue + 10} 90% 74%)`; g.font = `700 58px ${MONO}`; g.fillText(years, W - 48, 826);
    };
}

const stops = [
    ["Əl-Xarəzmi: alqoritm", "IX əsr", "Riyaziyyatçı", "Bağdadda yazdığı hesab və cəbr kitabları addım-addım həll qaydasını öyrədirdi. «Alqoritm» sözü onun adından, «cəbr» sözü kitabının adından gəlir.", 24, g => {
        box(g, 430, 60, 340, 100, A); say(g, "x² + 10x = 39", 600, 112, 38, INK); line(g, A, 4, [600, 160], [600, 210]);
        g.strokeStyle = A; g.lineWidth = 4; g.beginPath(); g.moveTo(600, 210); g.lineTo(790, 300); g.lineTo(600, 390); g.lineTo(410, 300); g.closePath(); g.stroke(); say(g, "kvadrat tamdır?", 600, 302, 30, INK);
        line(g, G, 4, [790, 300], [960, 300], [960, 440]); line(g, R, 4, [410, 300], [240, 300], [240, 440]); say(g, "bəli", 870, 270, 28, G); say(g, "yox", 330, 270, 28, R);
        box(g, 90, 440, 300, 110, R); say(g, "+ 25", 240, 497, 44, INK); box(g, 810, 440, 300, 110, G); say(g, "x = 3", 960, 497, 44, INK); line(g, R, 4, [390, 495], [600, 495], [600, 400]);
    }],
    ["Ada Lavleys", "1843", "Riyaziyyatçı (1815–1852)", "Çarlz Bebbicin analitik maşını üçün Bernulli ədədlərini hesablayan addımlar cədvəlini dərc etdirib. Bu, maşın üçün yazılmış ilk alqoritmlərdən biri sayılır.", 286, g => {
        for (let k = 0; k < 3; k++) { const x = 130 + k * 60, y = 70 + k * 64; box(g, x, y, 820, 460, V, ["#2a1d52", "#33245f", "#3e2d73"][k], 18); }
        for (let r = 0; r < 7; r++) for (let c = 0; c < 18; c++) { const on = (r * 7 + c * c * 3 + c * r) % 5 < 2; g.fillStyle = on ? A : "rgba(255,255,255,.12)"; g.fillRect(290 + c * 41, 240 + r * 58, 20, 36); }
    }],
    ["Alan Türinq", "1936", "Riyaziyyatçı (1912–1954)", "Sonsuz lent, oxuyan başlıq və sadə qaydalar cədvəli: Türinq maşını nəyin hesablana bildiyini dəqiq təsvir etdi. 1950-ci ildə «maşın düşünə bilərmi?» sualını imtahana çevirdi.", 190, g => {
        "10110100101".split("").forEach((b, i) => { box(g, 26 + i * 105, 380, 98, 118, i === 5 ? A : C, i === 5 ? "#3b3416" : "#0f2a3d", 8); say(g, b, 75 + i * 105, 442, 66, i === 5 ? A : INK); });
        g.fillStyle = A; g.beginPath(); g.moveTo(600, 372); g.lineTo(560, 310); g.lineTo(640, 310); g.fill(); box(g, 440, 90, 320, 220, A, "#2a2512"); say(g, "q₁", 600, 160, 70, INK, SANS); say(g, "0 → 1, sağa", 600, 246, 36, A);
        g.setLineDash([14, 12]); line(g, C, 4, [0, 560], [W, 560]); g.setLineDash([]); dot(g, 600, 560, 14, C);
    }],
    ["Transistor", "1947", "Bell laboratoriyası", "Bardin, Bratteyn və Şokli yarımkeçiricidə siqnalı gücləndirən ilk transistoru göstərdilər. Bu gün bir mikrosxemdə milyardlarla transistor var.", 150, g => {
        for (let i = 0; i < 13; i++) for (const s of [0, 1]) { line(g, G, 5, [330 + i * 45, s ? 500 : 200], [330 + i * 45, s ? 590 + (i % 3) * 30 : 110 - (i % 3) * 26]); line(g, G, 5, [s ? 900 : 300, 214 + i * 23], [s ? 990 + (i % 4) * 34 : 210 - (i % 4) * 34, 214 + i * 23]); dot(g, 330 + i * 45, s ? 590 + (i % 3) * 30 : 110 - (i % 3) * 26, 8, A); }
        box(g, 300, 200, 600, 300, G, "#0c2a20", 20); for (let r = 0; r < 5; r++) for (let c = 0; c < 12; c++) { g.fillStyle = `hsl(${140 + ((r * c) % 5) * 12} 70% ${26 + ((r * 3 + c) % 4) * 9}%)`; g.fillRect(326 + c * 46, 226 + r * 50, 38, 42); }
    }],
    ["Klod Şennon", "1948", "Mühəndis (1916–2001)", "«Rabitənin riyazi nəzəriyyəsi» məqaləsində məlumatı bitlə ölçdü və küylü kanaldan səhvsiz ötürmənin həddini göstərdi. Sıxma, Wi-Fi və kosmik rabitə bu fikrə söykənir.", 210, g => {
        g.lineJoin = "round"; let y = 230; const p = [[40, y]]; "1011001110100101".split("").forEach((b, i) => { const n = b === "1" ? 150 : 300; p.push([40 + i * 70, n], [110 + i * 70, n]); say(g, b, 75 + i * 70, 90, 40, INK); y = n; }); line(g, C, 7, ...p);
        g.strokeStyle = R; g.lineWidth = 3; g.beginPath(); for (let x = 40; x < 1160; x += 6) g.lineTo(x, 420 + Math.sin(x * 0.11) * 22 + Math.sin(x * 0.47) * 16 + Math.sin(x * 1.3) * 12); g.stroke();
        say(g, "H = −Σ p·log₂ p", 600, 590, 74, A);
    }],
    ["Qreys Hopper", "1952", "Proqramçı (1906–1992)", "A-0 sistemi ilə proqramı maşın koduna çevirən ilk kompilyatorlardan birini yazdı. Onun ideyaları COBOL dilinin əsasında durur: insan dilinə yaxın yaz, qalanını maşın çevirsin.", 330, g => {
        box(g, 60, 110, 430, 460, V, "#241a3f"); ["ADD qiymət", "TO cəmi", "IF cəmi > 100", "  PRINT endirim"].forEach((t, i) => say(g, t, 90, 180 + i * 92, 36, [INK, INK, A, G][i], MONO, "left"));
        box(g, 710, 110, 430, 460, C, "#0f2a3d"); for (let i = 0; i < 9; i++) say(g, ((i * 73 + 37) % 256).toString(2).padStart(8, "0") + " " + ((i * 151 + 90) % 256).toString(2).padStart(8, "0"), 925, 150 + i * 48, 32, C);
        g.fillStyle = A; g.beginPath(); g.moveTo(520, 300); g.lineTo(610, 300); g.lineTo(610, 262); g.lineTo(686, 340); g.lineTo(610, 418); g.lineTo(610, 380); g.lineTo(520, 380); g.fill();
    }],
    ["Lütfi Zadə", "1965", "Alim (1921–2017)", "Bakıda doğulub, Berklidə işləyib. «Qeyri-səlis çoxluqlar» məqaləsi «isti» və «soyuq» arasındakı keçidi ədədlə ifadə etdi. Qeyri-səlis məntiq məişət texnikasında, metroda və idarəetmədə işləyir.", 265, g => {
        const x0 = 110, y0 = 560, tri = (a, b, c, d, color, name) => { g.globalAlpha = 0.24; g.fillStyle = color; g.beginPath(); [[a, y0], [b, 170], [c, 170], [d, y0]].forEach(([x, y]) => g.lineTo(x, y)); g.fill(); g.globalAlpha = 1; line(g, color, 7, [a, y0], [b, 170], [c, 170], [d, y0]); say(g, name, (b + c) / 2, 122, 44, color, SANS); };
        tri(x0, x0, 300, 560, C, "soyuq"); tri(330, 600, 640, 880, G, "ilıq"); tri(650, 930, 1100, 1100, R, "isti"); line(g, INK, 4, [x0, 90], [x0, y0], [1120, y0]);
        g.setLineDash([12, 10]); line(g, A, 4, [740, y0], [740, 260]); g.setLineDash([]); dot(g, 740, 333, 13, G); dot(g, 740, 435, 13, R); for (let i = 0; i <= 5; i++) say(g, `${i * 8}°`, x0 + i * 198, 610, 34, INK);
    }],
    ["ARPANET", "1969", "İnternetin başlanğıcı", "29 oktyabr 1969: Los-Ancelesdən Stenforda «LOGIN» göndərilirdi, sistem iki hərfdən sonra dayandı. Şəbəkədə ötürülən ilk mesaj «LO» oldu.", 170, g => {
        const n = [[230, 480, "UCLA"], [300, 200, "SRI"], [560, 380, "UCSB"], [900, 200, "UTAH"]]; for (const [a, b] of [[0, 1], [0, 2], [1, 2], [1, 3]]) line(g, C, 7, n[a].slice(0, 2), n[b].slice(0, 2));
        n.forEach(([x, y, t], i) => { dot(g, x, y, 66, i < 2 ? A : C); dot(g, x, y, 56, "#0a2030"); say(g, t, x, y + 2, 34, INK); }); for (let i = 1; i < 5; i++) dot(g, 230 + 14 * i, 480 - 56 * i, 9, A); say(g, "LO_", 860, 500, 150, G);
    }],
    ["Açıq açarlı şifrə", "1977", "Rivest, Şamir, Adleman", "RSA-da bağlayan açar hamıya açıqdır, açan açar yalnız sahibindədir. Bank köçürməsi və hər «https» səhifəsi açıq açarlı şifrələmə ideyasına söykənir.", 40, g => {
        g.strokeStyle = A; g.lineWidth = 46; g.beginPath(); g.arc(600, 260, 118, Math.PI, 0); g.stroke(); box(g, 420, 260, 360, 300, A, "#5a4312", 26); dot(g, 600, 380, 42, "#160f02"); g.fillStyle = "#160f02"; g.fillRect(584, 390, 32, 100);
        say(g, "n = p · q", 215, 330, 50, G); say(g, "c = mᵉ mod n", 215, 410, 38, INK); say(g, "açıq", 215, 490, 36, G, SANS); say(g, "d = ?", 985, 330, 50, R); say(g, "m = cᵈ mod n", 985, 410, 38, INK); say(g, "gizli", 985, 490, 36, R, SANS);
    }],
    ["Ümumdünya hörümçək toru", "1989", "Tim Berners-Li", "CERN-də alimlərin sənədlərini bir-birinə bağlamaq üçün təklif etdi. HTML, HTTP və ünvan (URL) üçlüyü bu gün də vebin əsasıdır. Texnologiyanı hamıya pulsuz verdilər.", 200, g => {
        const p = [[600, 340]]; for (let i = 0; i < 7; i++) p.push([600 + Math.cos((i / 7) * TAU) * 400, 340 + Math.sin((i / 7) * TAU) * 230]); p.forEach((a, i) => p.forEach((b, j) => { if (j > i && (i === 0 || (i + j) % 3 === 0 || j === i + 1)) line(g, "rgba(95,230,255,.55)", 4, a, b); }));
        p.forEach(([x, y], i) => { const k = i ? 1 : 1.6; box(g, x - 62 * k, y - 46 * k, 124 * k, 92 * k, i ? C : A, "#0d2336", 10); g.fillStyle = i ? C : A; g.fillRect(x - 62 * k, y - 46 * k, 124 * k, 18 * k); if (i) for (let q = 0; q < 3; q++) { g.fillStyle = "rgba(233,243,255,.5)"; g.fillRect(x - 46, y - 14 + q * 18, 92 - q * 22, 7); } else say(g, "www", x, y + 16, 58, INK); });
    }],
    ["Linux və açıq kod", "1991", "Linus Torvalds və icma", "Tələbənin «sadəcə hobbi» adlandırdığı nüvə bu gün serverlərin çoxunda, Android telefonlarda və superkompüterlərdə işləyir. Kodu hamı oxuya və yaxşılaşdıra bilər.", 135, g => {
        const lanes = [[420, G], [280, C], [540, V], [150, A]], x = i => 90 + i * 93; line(g, G, 8, [40, 420], [1160, 420]); for (const [l, a, b] of [[1, 1, 6], [2, 3, 8], [3, 5, 10]]) { const [y, c] = lanes[l]; g.strokeStyle = c; g.lineWidth = 8; g.beginPath(); g.moveTo(x(a), 420); g.bezierCurveTo(x(a) + 60, 420, x(a) + 40, y, x(a + 1), y); g.lineTo(x(b - 1), y); g.bezierCurveTo(x(b) - 40, y, x(b) - 60, 420, x(b), 420); g.stroke(); for (let i = a + 1; i < b; i++) { dot(g, x(i), y, 19, c); dot(g, x(i), y, 9, "#0b1a18"); } }
        for (let i = 0; i < 12; i++) { dot(g, x(i), 420, 19, G); dot(g, x(i), 420, 9, "#0b1a18"); } say(g, "$ git merge dünya", 600, 640, 46, INK);
    }],
    ["Neyron şəbəkələr", "2012–2017", "Süni intellekt", "2012-ci ildə dərin şəbəkə şəkil tanıma yarışında rəqiblərini böyük fərqlə keçdi, 2017-ci ildə «Transformer» quruluşu dil modellərinə yol açdı. Şəbəkə qaydanı yazılı almır, onu nümunələrdən öyrənir.", 300, g => {
        const L = [4, 7, 8, 7, 3].map((n, l) => Array.from({length: n}, (_, i) => [150 + l * 225, 350 + (i - (n - 1) / 2) * 76])); L.slice(1).forEach((layer, l) => layer.forEach(([x, y], j) => L[l].forEach(([a, b], i) => { const w = ((i * 5 + j * 3 + l) % 7) / 7; line(g, w > 0.5 ? `rgba(95,230,255,${w * 0.6})` : `rgba(255,122,138,${0.1 + w * 0.5})`, 1 + w * 4, [a, b], [x, y]); })));
        L.forEach((layer, l) => layer.forEach(([x, y], i) => { dot(g, x, y, 27, [A, C, V, C, G][l]); dot(g, x, y, 27 * (1 - ((i * 3 + l) % 4) * 0.2), "#fff8"); }));
    }],
];

export const itHall = {id: "it", title: "Rəqəmsal əsr", theme: "tech", unit_name: "Hazır sərgi",
    description: "Alqoritmdən süni intellektə qədər on iki dönüş nöqtəsi. Tuneldə irəlilədikcə hər ideya əvvəlkinin üstündə qurulur. Lövhəyə yaxınlaşın və hekayəsini oxuyun."};
export const itWorks = stops.map(([title, years, role, description, hue, art], i) => ({key: KEYS[i][0], wiki: KEYS[i][1], title, years, role, description, photo: KEYS[i][0], width_cm: 210, size: [W, H], draw: panel(title.split(":")[0], years, hue, art, KEYS[i][0]), remake: (t, y) => panel(t.split(":")[0], y, hue, art, KEYS[i][0])}));
