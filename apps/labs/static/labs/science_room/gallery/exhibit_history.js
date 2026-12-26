// Hazır sərgi «Tariximizin simaları»: portret (photos.js); şəkil yüklənməsə, şəxsin işini göstərən simvolik lövhə çəkilir.
import {figures, ornament} from "./exhibit_figures.js";
import {drawCover, photoOf} from "./photos.js";
import {wrapText} from "./themes.js";

const TAU = Math.PI * 2, W = 900, H = 1200, SERIF = 'Georgia, "Times New Roman", serif';
const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const ring = (g, x, y, r, c, lw = 3) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); };
const line = (g, c, lw, ...p) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const poly = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y]) => g.lineTo(x, y)); g.fill(); };
const star = (g, x, y, r, c, a0 = 0) => { g.fillStyle = c; for (const a of [0, Math.PI / 4]) { g.save(); g.translate(x, y); g.rotate(a + a0); g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); } };

/** Lövhənin sahəsi: çərçivə, simvol (0…900 × 0…820), altda ad və illər. */
export function plaque(name, years, [bg, ink, accent], art, photo) {
    return g => {
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.save(); g.beginPath(); g.rect(44, 44, W - 88, 800); g.clip(); const face = photoOf(photo); if (face) drawCover(g, face, 44, 44, W - 88, 800); else art(g, ink, accent, bg); g.restore();
        g.strokeStyle = accent; g.lineWidth = 5; g.strokeRect(24, 24, W - 48, H - 48); g.lineWidth = 1.5; g.strokeRect(38, 38, W - 76, H - 76);
        for (const [x, y] of [[24, 24], [W - 24, 24], [24, H - 24], [W - 24, H - 24]]) star(g, x, y, 12, accent);
        g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.font = `700 74px ${SERIF}`;
        const rows = wrapText(g, name, W - 150, 2), y0 = rows.length > 1 ? 940 : 985;
        rows.forEach((r, i) => g.fillText(r, W / 2, y0 + i * 82));
        g.fillStyle = accent; g.fillRect(W / 2 - 60, 1066, 120, 4); g.font = `400 44px ${SERIF}`; g.fillText(years, W / 2, 1128);
    };
}

/** Dövlət bayrağı. */
export function flag(g, ink) {
    const wave = x => Math.sin(x / 120) * 34, H3 = 165;
    [["#00a3dd", 170], ["#e4002b", 170 + H3], ["#00ae65", 170 + 2 * H3]].forEach(([c, y]) => { g.fillStyle = c; g.beginPath(); for (let x = 130; x <= 830; x += 10) g.lineTo(x, y + wave(x)); for (let x = 830; x >= 130; x -= 10) g.lineTo(x, y + H3 + wave(x)); g.fill(); });
    const cy = 170 + H3 * 1.5 + wave(450); dot(g, 450, cy, 62, "#fff"); dot(g, 468, cy, 51, "#e4002b");
    g.save(); g.translate(530, cy + 4); g.fillStyle = "#fff"; g.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = i % 2 ? 15 : 34; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.restore();
    g.fillStyle = ink; g.fillRect(112, 110, 16, 740); dot(g, 120, 104, 17, "#b07a1e");
}

const people = [
    ["Məhsəti Gəncəvi", "XII əsr", "Şairə", "Rübai janrının tanınmış ustadlarından biri. Gəncədə yaşayıb. Rübailərində şəhər həyatı, sənətkarlar və azad sevgi var; şahmatı yaxşı bildiyi də rəvayət olunur.", ["#f1e3c6", "#3b1f2b", "#a63446"], (g, ink, accent) => {
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const k = 0.55 + r * 0.075, x = 450 + (c - 4) * 88 * k, y = 330 + r * r * 5 + r * 26; poly(g, (r + c) % 2 ? accent : "#fbf4e2", [x, y], [x + 88 * k, y], [450 + (c - 3) * 88 * (k + 0.075), y + 31 + r * 10], [450 + (c - 4) * 88 * (k + 0.075), y + 31 + r * 10]); }
        poly(g, ink, [380, 560], [520, 560], [500, 520], [486, 380], [520, 300], [380, 300], [414, 380], [400, 520]); dot(g, 450, 262, 50, ink);
        for (let i = 0; i < 5; i++) dot(g, 450 + (i - 2) * 34, 208 - (2 - Math.abs(i - 2)) * 14, 11, accent);
    }],
    ["Nizami Gəncəvi", "1141–1209", "Şair və mütəfəkkir", "«Xəmsə»nin müəllifi: «Sirlər xəzinəsi», «Xosrov və Şirin», «Leyli və Məcnun», «Yeddi gözəl», «İsgəndərnamə».", ["#12304a", "#f4e7c4", "#e0a93b"], (g, ink, accent) => {
        ["#20242c", "#e3b341", "#2f8f5b", "#c0392b", "#2f7fc1", "#b5834a", "#f4f0e4"].forEach((c, i) => { const x = 120 + i * 110, y = 300 - Math.sin((i / 6) * Math.PI) * 110; g.fillStyle = c; g.beginPath(); g.moveTo(x - 46, y); g.bezierCurveTo(x - 62, y - 56, x - 18, y - 72, x, y - 112); g.bezierCurveTo(x + 18, y - 72, x + 62, y - 56, x + 46, y); g.fill(); line(g, accent, 4, [x, y - 112], [x, y - 138]); });
        for (let i = 0; i < 5; i++) { const x = 98 + i * 142; g.fillStyle = accent; g.fillRect(x, 420, 136, 390); g.fillStyle = "#0b2134"; g.beginPath(); g.moveTo(x + 16, 810); g.lineTo(x + 16, 560); g.quadraticCurveTo(x + 18, 490, x + 68, 450); g.quadraticCurveTo(x + 118, 490, x + 120, 560); g.lineTo(x + 120, 810); g.fill(); star(g, x + 68, 610, 21, ink); for (let k = 0; k < 4; k++) line(g, "rgba(244,231,196,.5)", 3, [x + 38, 690 + k * 24], [x + 98, 690 + k * 24]); }
    }],
    ["Nəsirəddin Tusi", "1201–1274", "Astronom və riyaziyyatçı", "Marağa rəsədxanasının qurucusu (1259). «Tusi cütü» göstərir ki, kiçik çevrə iki dəfə böyük çevrənin içində yuvarlananda üzərindəki nöqtə düz xətt boyunca hərəkət edir.", ["#0e1b3a", "#eaf0ff", "#d9b65b"], (g, ink, accent) => {
        for (let i = 0; i < 90; i++) dot(g, (i * 197) % 900, (i * 331) % 840, 1 + (i % 3), "rgba(234,240,255,.55)");
        ring(g, 450, 440, 310, accent, 7); line(g, "#ff8f6b", 6, [140, 440], [760, 440]);
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, x = 450 + Math.cos(a) * 155, y = 440 + Math.sin(a) * 155; ring(g, x, y, 155, "rgba(217,182,91,.36)", 2.5); dot(g, 450 + Math.cos(a) * 310, 440, 9, "#ff8f6b"); }
        ring(g, 450 + 155 * Math.cos(0.7), 440 + 155 * Math.sin(0.7), 155, ink, 6); dot(g, 450 + 310 * Math.cos(0.7), 440, 19, "#ff8f6b"); dot(g, 450, 440, 8, ink);
    }],
    ["İmadəddin Nəsimi", "1369–1417", "Şair və filosof", "Ana dilində fəlsəfi qəzəlin böyük ustadı. «Məndə sığar iki cahan, mən bu cahana sığmazam» misrası insanın dəyərini kainatın mərkəzinə qoyur. Hələbdə inancına görə edam olunub.", ["#2a1238", "#fbeedd", "#f0a95a"], (g, ink, accent) => {
        for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, r = i % 2 ? 420 : 560; line(g, `rgba(240,169,90,${i % 2 ? 0.7 : 0.3})`, i % 2 ? 5 : 3, [450 + Math.cos(a) * 215, 440 + Math.sin(a) * 215], [450 + Math.cos(a) * r, 440 + Math.sin(a) * r]); }
        dot(g, 450, 440, 205, accent); g.globalAlpha = 0.92; dot(g, 385, 440, 118, "#2a1238"); dot(g, 515, 440, 118, "#7b2f63"); g.globalAlpha = 1; ring(g, 385, 440, 118, ink, 4); ring(g, 515, 440, 118, ink, 4);
        poly(g, ink, [450, 342], [482, 440], [450, 538], [418, 440]);
    }],
    ["Şah İsmayıl Xətai", "1487–1524", "Hökmdar və şair", "1501-ci ildə Səfəvi dövlətini qurub, paytaxtı Təbriz olub. «Xətai» təxəllüsü ilə ana dilində yazıb, «Dəhnamə» poemasının müəllifidir.", ["#5a1420", "#f7e7c3", "#d9a441"], (g, ink, accent) => {
        for (let i = 0; i < 12; i++) { g.save(); g.translate(450, 440); g.rotate((i / 12) * TAU); g.fillStyle = i % 2 ? accent : "#8f2434"; g.beginPath(); g.moveTo(0, -90); g.bezierCurveTo(-95, -190, -60, -300, 0, -360); g.bezierCurveTo(60, -300, 95, -190, 0, -90); g.fill(); g.fillStyle = ink; g.beginPath(); g.ellipse(0, -215, 14, 44, 0, 0, TAU); g.fill(); g.restore(); }
        dot(g, 450, 440, 92, "#1f4e5f"); star(g, 450, 440, 44, ink); star(g, 450, 440, 26, accent);
    }],
    ["Məhəmməd Füzuli", "1494–1556", "Şair", "Ana dilində, ərəb və fars dillərində divan yaradıb. «Leyli və Məcnun» poeması (1536) eşqi ruhun kamilləşmə yolu kimi göstərir.", ["#e9d3a3", "#3a2612", "#9c3f24"], (g, ink, accent) => {
        dot(g, 450, 300, 150, accent); for (const [y, c] of [[560, "#d5a868"], [640, "#bd8648"], [730, "#94602f"]]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, 850); for (let x = 0; x <= 900; x += 30) g.lineTo(x, y + Math.sin(x / 130 + y) * 36); g.lineTo(900, 850); g.fill(); }
        for (const [x, lean] of [[290, 22], [610, -22]]) { g.fillStyle = "#1f4a3a"; g.beginPath(); g.moveTo(x + lean, 150); g.bezierCurveTo(x + 86, 380, x + 74, 620, x, 690); g.bezierCurveTo(x - 74, 620, x - 86, 380, x + lean, 150); g.fill(); g.fillStyle = ink; g.fillRect(x - 9, 680, 18, 80); }
    }],
    ["Xurşidbanu Natavan", "1832–1897", "Şairə və xeyriyyəçi", "Son Qarabağ xanının qızı. Şuşada «Məclisi-üns» ədəbi məclisini qurub, 1873-cü ildə şəhərə su kəməri çəkdirib. Rəsm və bədii tikmə işləri də qalıb.", ["#f6ecdf", "#3d2436", "#b04a6f"], (g, ink, accent) => {
        for (const [x, y, r, c] of [[450, 330, 118, accent], [270, 450, 84, "#d98aa5"], [630, 450, 84, "#d98aa5"], [350, 200, 62, "#e6b3c3"], [560, 200, 62, "#e6b3c3"]]) {
            line(g, "#4c7a55", 9, [x, y], [450, 790]); for (let k = 0; k < 3; k++) for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + k * 0.4, q = r * (1 - k * 0.3); g.fillStyle = c; g.globalAlpha = 0.62 + k * 0.18; g.beginPath(); g.ellipse(x + Math.cos(a) * q * 0.55, y + Math.sin(a) * q * 0.55, q * 0.5, q * 0.3, a, 0, TAU); g.fill(); } g.globalAlpha = 1; dot(g, x, y, r * 0.16, "#e8b84a");
        }
        for (const s of [-1, 1]) { g.fillStyle = "#4c7a55"; g.beginPath(); g.ellipse(450 + s * 84, 660, 84, 26, s * 0.6, 0, TAU); g.fill(); }
        g.strokeStyle = "#3c86ad"; g.lineWidth = 7; for (let k = 0; k < 3; k++) { g.beginPath(); for (let x = 80; x <= 820; x += 12) g.lineTo(x, 770 + k * 22 + Math.sin(x / 40 + k) * 7); g.stroke(); } void ink;
    }],
    ["Mirzə Fətəli Axundzadə", "1812–1878", "Dramaturq və maarifçi", "1850–1855-ci illərdə yazdığı altı komediya ilə ana dilində dramaturgiyanın əsasını qoyub. Əlifbanın sadələşdirilməsi uğrunda uzun illər çalışıb.", ["#1c1a24", "#f7ead2", "#c2283a"], (g, ink, accent) => {
        const f = g.createRadialGradient(450, 640, 20, 450, 560, 460); f.addColorStop(0, "#ffe9b0"); f.addColorStop(1, "rgba(255,233,176,0)"); g.fillStyle = f; g.fillRect(0, 0, 900, 850);
        g.fillStyle = "#6b4022"; g.fillRect(0, 720, 900, 130);
        for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const x = 450 + s * (440 - i * 46), top = 44; g.fillStyle = i % 2 ? accent : "#8d1c2a"; g.beginPath(); g.moveTo(x + s * 30, top); g.lineTo(x - s * 30, top); g.quadraticCurveTo(x - s * 40 + s * i * 14, 420, x + s * i * 26, 740); g.lineTo(x + s * 60 + s * i * 14, 740); g.fill(); }
        for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? accent : "#8d1c2a"; g.beginPath(); g.ellipse(44 + i * 102, 60, 62, 90, 0, 0, Math.PI); g.fill(); }
        g.fillStyle = "#2b2118"; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.font = `700 170px ${SERIF}`; g.fillText("A Ə B", 450, 600); void ink;
    }],
    ["Həsən bəy Zərdabi", "1842–1907", "Maarifçi və naşir", "1875-ci ildə Bakıda ana dilində ilk milli qəzeti, «Əkinçi»ni nəşr edib. Qəzet həm əkin-biçindən, həm də elm və maarifdən yazırdı. 22 iyul Milli Mətbuat Günüdür.", ["#e8dfc9", "#2a2a22", "#8a6d1f"], (g, ink, accent) => {
        g.save(); g.translate(450, 430); g.rotate(-0.05); g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(-258, -318, 540, 660); g.fillStyle = "#fbf6e8"; g.fillRect(-270, -330, 540, 660);
        g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.font = `700 108px ${SERIF}`; g.fillText("ƏKİNÇİ", 0, -210); g.fillRect(-240, -182, 480, 6); g.font = `400 32px ${SERIF}`; g.fillText("Bakı · 1875", 0, -136); g.fillRect(-240, -112, 480, 2);
        for (let c = 0; c < 3; c++) for (let i = 0; i < 15; i++) { g.fillStyle = "rgba(42,42,34,.42)"; g.fillRect(-240 + c * 166, -80 + i * 26, i % 5 === 4 ? 90 : 146, 9); } g.restore();
        for (const x of [120, 170, 730, 780]) { line(g, accent, 7, [x, 840], [x + (x < 450 ? 14 : -14), 330]); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { g.fillStyle = "#c99a2e"; g.beginPath(); g.ellipse(x + (x < 450 ? 14 : -14) + s * 17, 330 + i * 30, 11, 21, s * 0.5, 0, TAU); g.fill(); } }
    }],
    ["Hacı Zeynalabdin Tağıyev", "XIX əsr – 1924", "Sənayeçi və xeyriyyəçi", "Neftdən qazandığını maarifə xərcləyib: 1901-ci ildə Bakıda müsəlman qızlar üçün dünyəvi məktəb açıb, tələbələrə təqaüd verib, Şollar su kəmərinin çəkilişinə kömək edib.", ["#dfe6e4", "#1f2d33", "#b9812b"], (g, ink, accent) => {
        for (const [x, k] of [[170, 1], [720, 1.1], [600, 0.7]]) { const b = 640, t = b - 460 * k, q = 74 * k; line(g, ink, 6 * k, [x - q, b], [x - 16, t], [x + 16, t], [x + q, b]); for (let i = 0; i < 6; i++) { const u = i / 6, v = (i + 1) / 6, lw = q + (16 - q) * u, hi = q + (16 - q) * v; line(g, ink, 3 * k, [x - lw, b - 460 * k * u], [x + hi, b - 460 * k * v]); line(g, ink, 3 * k, [x + lw, b - 460 * k * u], [x - hi, b - 460 * k * v]); } }
        g.fillStyle = "#cfd8d5"; g.fillRect(0, 640, 900, 220); g.fillStyle = "#f0e2c4"; g.fillRect(215, 430, 470, 330); poly(g, accent, [195, 430], [705, 430], [450, 300]);
        for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { const x = 243 + i * 74, y = 470 + r * 145; g.fillStyle = r && (i === 2 || i === 3) ? "#7b4a22" : "#2d5566"; g.beginPath(); g.moveTo(x, y + 100); g.lineTo(x, y + 28); g.quadraticCurveTo(x + 22, y - 10, x + 44, y + 28); g.lineTo(x + 44, y + 100); g.fill(); }
    }],
    ["Cəlil Məmmədquluzadə", "1869–1932", "Yazıçı və satirik", "1906-cı ildən çıxan «Molla Nəsrəddin» jurnalının naşiri. Rəngli karikaturalar oxumağı bilməyənə də çatırdı. «Ölülər», «Anamın kitabı», «Poçt qutusu» onun əsərləridir.", ["#f5e2b4", "#2b1b12", "#c4472b"], (g, ink, accent) => {
        dot(g, 450, 400, 330, "#f0c766"); g.fillStyle = "#c98b4a"; g.beginPath(); g.ellipse(470, 610, 210, 96, 0, 0, TAU); g.fill();
        for (const x of [330, 390, 560, 620]) { g.fillStyle = "#a86f35"; g.fillRect(x, 650, 30, 150); } poly(g, "#c98b4a", [620, 590], [720, 420], [772, 432], [780, 500], [690, 640]);
        poly(g, "#a86f35", [722, 424], [712, 330], [746, 420]); poly(g, "#a86f35", [752, 424], [768, 336], [778, 436]); dot(g, 756, 462, 7, ink); line(g, "#a86f35", 10, [262, 590], [214, 690]);
        poly(g, accent, [350, 590], [560, 590], [520, 380], [400, 380]); dot(g, 460, 330, 62, "#efc59a"); g.fillStyle = "#fdf8ea"; g.beginPath(); g.ellipse(460, 268, 104, 50, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(460, 236, 70, 40, 0, 0, TAU); g.fill(); poly(g, "#fdf8ea", [420, 356], [500, 356], [460, 452]);
        poly(g, "#fffdf4", [560, 420], [690, 380], [704, 440], [574, 482]); for (let i = 0; i < 3; i++) line(g, ink, 3, [578, 432 + i * 14], [682, 400 + i * 14]);
    }],
    ["Üzeyir Hacıbəyli", "1885–1948", "Bəstəkar", "1908-ci ildə Bakıda səhnəyə çıxan «Leyli və Məcnun»la Şərqdə ilk operanı yaradıb. «Koroğlu» operasının, «Arşın mal alan»ın və Dövlət Himninin musiqisinin müəllifidir.", ["#102a2b", "#f6ecd2", "#e2b04a"], (g, ink, accent) => {
        for (let k = 0; k < 5; k++) { g.strokeStyle = ink; g.globalAlpha = 0.75; g.lineWidth = 4; g.beginPath(); for (let x = 0; x <= 900; x += 10) g.lineTo(x, 300 + k * 44 + Math.sin(x / 150) * 74); g.stroke(); } g.globalAlpha = 1;
        [[150, 3], [265, 1], [380, 2], [495, 0], [610, 3], [725, 1.5]].forEach(([x, row], i) => { const y = 300 + row * 44 + Math.sin(x / 150) * 74; g.fillStyle = i % 2 ? accent : "#fff6df"; g.beginPath(); g.ellipse(x, y, 33, 24, -0.35, 0, TAU); g.fill(); g.fillRect(x + 25, y - 165, 8, 160); if (i % 2) line(g, accent, 16, [x + 29, y - 160], [x + 86, y - 118]); });
        g.save(); g.translate(450, 700); g.rotate(-0.5); g.fillStyle = "#a35a26"; g.beginPath(); g.ellipse(-60, 0, 92, 64, 0, 0, TAU); g.ellipse(48, 0, 58, 44, 0, 0, TAU); g.fill(); g.fillStyle = "#f0dcb0"; g.beginPath(); g.ellipse(-60, 0, 70, 46, 0, 0, TAU); g.fill(); g.fillStyle = "#5a2d10"; g.fillRect(90, -11, 300, 22); for (let i = -1; i <= 1; i++) line(g, accent, 2.5, [-110, i * 9], [388, i * 6]); g.restore();   // tar
    }],
    ["Məhəmməd Əmin Rəsulzadə", "1884–1955", "Siyasi xadim və publisist", "28 may 1918-ci ildə elan olunan Azərbaycan Xalq Cümhuriyyətinin qurucularından, Milli Şuranın sədri. «Bir kərə yüksələn bayraq bir daha enməz» sözləri onundur.", ["#f4efe2", "#1d2733", "#b07a1e"], flag],
    ["Heydər Əliyev", "1923–2003", "Ümummilli lider, Prezident (1993–2003)", "10 may 1923-cü ildə Naxçıvanda anadan olub. 1969–1982-ci illərdə respublikaya rəhbərlik edib, 1993–2003-cü illərdə Azərbaycan Respublikasının Prezidenti olub. Onun dövründə 1994-cü ildə cəbhədə atəşkəs əldə edilib, «Əsrin müqaviləsi» imzalanıb, 1995-ci ildə müstəqil dövlətin ilk Konstitusiyası qəbul olunub. 12 dekabr 2003-cü ildə vəfat edib, Bakıda Fəxri xiyabanda dəfn olunub.", ["#f4efe2", "#1d2733", "#b07a1e"], flag],
    ["İlham Əliyev", "1961-ci ildə doğulub", "Prezident və Ali Baş Komandan (2003-cü ildən)", "24 dekabr 1961-ci ildə Bakıda anadan olub. 2020-ci il 27 sentyabr – 10 noyabr tarixlərində davam edən 44 günlük Vətən müharibəsində Ali Baş Komandan olub. Müharibədə Cəbrayıl, Füzuli, Zəngilan, Qubadlı və Şuşa işğaldan azad edilib; 10 noyabr bəyanatından sonra Ağdam, Kəlbəcər və Laçın rayonları qaytarılıb. 8 noyabr Zəfər Günüdür.", ["#f4efe2", "#1d2733", "#b07a1e"], flag],
];

export const historyHall = {id: "history", title: "Tariximizin simaları", theme: "heritage", unit_name: "Hazır sərgi",
    description: "Girişdə Heydər Əliyev və İlham Əliyev, sonra qədim dövrdən XX əsrə qədər tariximizin simaları: hökmdarlar, şairlər, alimlər, sərkərdələr, sənətkarlar və Cümhuriyyət qurucuları. Qədim və orta əsr şəxslərinin üzü miniatür və ya təsəvvür əsasındadır, sonrakıların çoxu fotoşəkildir. Lövhəyə yaxınlaşın və onun hekayəsini oxuyun."};
// Sabit açar (portraits/<açar>.webp, material yeri) və az.wikipedia məqaləsinin adı.
const KEYS = [["mehseti", "Məhsəti Gəncəvi"], ["nizami", "Nizami Gəncəvi"], ["tusi", "Nəsirəddin Tusi"], ["nesimi", "İmadəddin Nəsimi"], ["xetai", "I İsmayıl"], ["fuzuli", "Məhəmməd Füzuli"], ["natavan", "Xurşidbanu Natəvan"],
    ["axundzade", "Mirzə Fətəli Axundzadə"], ["zerdabi", "Həsən bəy Zərdabi"], ["tagiyev", "Zeynalabdin Tağıyev"], ["memmedquluzade", "Cəlil Məmmədquluzadə"], ["hacibeyli", "Üzeyir bəy Hacıbəyli"], ["resulzade", "Məhəmməd Əmin Rəsulzadə"], ["heydar", "Heydər Əliyev"], ["ilham", "İlham Əliyev"]];
// Sahibin qaydası (2026-12-25): zalın girişində həmişə bu iki lövhə durur, qalanlar tarix sırası ilə gəlir.
const LEAD = ["heydar", "ilham"], rank = w => (LEAD.indexOf(w.key) + 1) || LEAD.length + 1;
const work = (key, wiki, [title, years, role, description, colors, art]) => ({key, wiki, title, years, role, description, photo: key, width_cm: 135, size: [W, H], draw: plaque(title, years, colors, art, key), remake: (t, y) => plaque(t, y, colors, art, key)});
// Zalın tarix sırası (doğum və ya fəaliyyət vaxtı ilə).
const ORDER = ["tomris", "cavansir", "babek", "behmenyar", "xaqani", "mehseti", "nizami", "tusi", "nesimi", "uzunhesen", "xetai", "fuzuli", "shahabbas", "nadirshah", "vaqif", "bakixanov", "vazeh", "kazimbey", "axundzade", "elesger", "natavan", "tagiyev", "zerdabi",
    "mehmandarov", "sabir", "topcubashov", "huseynzade", "shixlinski", "memmedquluzade", "agaoglu", "nerimanov", "hemide", "xoyski", "cavid", "resulzade", "hacibeyli", "shovket", "bulbul", "memmedeliyev", "shehriyar", "vurgun", "landau", "aslanov", "qarayev", "zerife"];
const place = w => rank(w) * 1000 + ORDER.indexOf(w.key);
export const historyWorks = [...people.map((row, i) => work(...KEYS[i], row)), ...figures.map(([key, title, years, role, text, wiki, colors]) => work(key, wiki, [title, years, role, text, colors, ornament]))].sort((a, b) => place(a) - place(b));
