// Daimi «Nümunə zal»: hamısı brauzerdə çəkilən orijinal kompozisiyalar — boş sistemdə də gəzməyə zal olsun.
import {heroesHall, heroesWorks} from "./exhibit_heroes.js";
import {historyHall, historyWorks} from "./exhibit_history.js";
import {aiHall, aiWorks} from "./exhibit_ai.js";
import {paintingHall, paintingWorks} from "./exhibit_painting.js";
import {sculptureHall, sculptureWorks} from "./exhibit_sculpture.js";
import {spaceHall, spaceWorks} from "./exhibit_space.js";
import {wondersHall, wondersWorks} from "./exhibit_wonders.js";
import {architectureHall, architectureWorks} from "./exhibit_architecture.js";
import {instrumentsHall, instrumentsWorks} from "./exhibit_instruments.js";
import {natureHall, natureWorks} from "./exhibit_nature.js";
import {ancientHall, ancientWorks} from "./exhibit_ancient.js";
import {inventionsHall, inventionsWorks} from "./exhibit_inventions.js";
import {culturesHall, culturesWorks} from "./exhibit_cultures.js";
import {carpetHall, carpetWorks} from "./exhibit_carpet.js";
import {illusionsHall, illusionsWorks} from "./exhibit_illusions.js";
import {itHall, itWorks} from "./exhibit_it.js";
import {photoVersion} from "./photos.js";
import {canvasOf} from "./themes.js";

const TAU = Math.PI * 2;
const lin = (g, x0, y0, x1, y1, ...stops) => { const f = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => f.addColorStop(o, c)); return f; };
function noise(seed) { let a = seed; return () => { a = (a * 16807) % 2147483647; return (a & 0xfffff) / 0x100000; }; }

/** Buta: damla formalı naxış elementi. */
function buta(g, x, y, r, angle, colors) {
    g.save(); g.translate(x, y); g.rotate(angle);
    colors.forEach((c, i) => {
        const k = r * (1 - i * 0.24);
        g.fillStyle = c; g.beginPath(); g.moveTo(k * 0.75, -k * 1.35);
        g.bezierCurveTo(k * 0.1, -k * 1.5, -k * 0.25, -k * 0.95, -k * 0.62, -k * 0.3);
        g.bezierCurveTo(-k * 1.15, k * 0.65, -k * 0.35, k * 1.2, k * 0.25, k);
        g.bezierCurveTo(k * 1.1, k * 0.7, k * 0.85, -k * 0.35, k * 0.25, -k * 0.62);
        g.bezierCurveTo(k * 0.02, -k * 0.85, k * 0.25, -k * 1.25, k * 0.75, -k * 1.35); g.fill();
    });
    g.restore();
}
const pieces = [
    ["Buta", "Naxış kompozisiyası", 110, 900, 1200, "Bir elementin güzgü və dönmə simmetriyası ilə təkrarı. Rəng cüzdanı: tünd qırmızı, qızılı, krem.", (g, w, h) => {
        g.fillStyle = "#6e1423"; g.fillRect(0, 0, w, h);
        for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) buta(g, 90 + c * 180, 100 + r * 168, 62, (r + c) % 2 ? 0.35 : Math.PI + 0.35, (r + c) % 3 ? ["#e3b04b", "#6e1423", "#f4e6c8"] : ["#f4e6c8", "#1f4e5f", "#e3b04b"]);
        g.strokeStyle = "#e3b04b"; g.lineWidth = 10; g.strokeRect(22, 22, w - 44, h - 44);
    }],
    ["Xəzərdə axşam", "Rəng keçidi", 160, 1500, 900, "İsti və soyuq rənglərin qarşılaşması: üfüq xətti qızıl bölgüdə yerləşir.", (g, w, h) => {
        const y = h * 0.618, rand = noise(41);
        g.fillStyle = lin(g, 0, 0, 0, y, [0, "#26366b"], [0.45, "#a3506f"], [0.8, "#f08a4b"], [1, "#fbd27c"]); g.fillRect(0, 0, w, y);
        g.fillStyle = "#fff1c4"; g.beginPath(); g.arc(w * 0.62, y - 46, 74, 0, TAU); g.fill();
        g.fillStyle = lin(g, 0, y, 0, h, [0, "#e58a55"], [0.25, "#6f4a6c"], [1, "#121e3d"]); g.fillRect(0, y, w, h - y);
        for (let i = 0; i < 190; i++) { const t = rand(), yy = y + 6 + t * t * (h - y); g.fillStyle = `rgba(255,${190 + rand() * 50 | 0},140,${0.5 - t * 0.4})`; const near = w * 0.62 + (rand() - 0.5) * (90 + t * 460); g.fillRect(near, yy, 20 + rand() * 90 * (0.4 + t), 2 + t * 5); }
        g.fillStyle = "#161a2c"; g.beginPath(); g.moveTo(230, y + 40); g.lineTo(420, y + 40); g.lineTo(392, y + 70); g.lineTo(256, y + 70); g.fill();
        g.beginPath(); g.moveTo(318, y + 34); g.lineTo(318, y - 160); g.quadraticCurveTo(420, y - 40, 396, y + 24); g.fill();
    }],
    ["Ə", "Tipoqrafika", 80, 900, 1260, "Əlifbamızın ən çox işlənən saiti iri plan kompozisiyada: hərfin daxili boşluğu da formadır.", (g, w, h) => {
        g.fillStyle = "#f3efe4"; g.fillRect(0, 0, w, h);
        g.fillStyle = "#d8412f"; g.beginPath(); g.arc(w * 0.68, h * 0.33, 250, 0, TAU); g.fill();
        g.fillStyle = "#14171c"; g.font = "900 1120px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText("ə", w * 0.5, h * 0.78);
        g.font = "700 40px system-ui, sans-serif"; g.textAlign = "left"; g.fillText("səs · söz · əsər", 60, h - 70); g.fillRect(60, h - 140, 150, 8);
    }],
    ["Şəbəkə", "Vitraj eskizi", 100, 1000, 1300, "Altıbucaqlı tor üzərində qurulmuş rəngli şüşə: ağac çərçivə, yapışqansız düyünlər.", (g, w, h) => {
        const R = 92, dx = R * Math.sqrt(3), dy = R * 1.5, hues = ["#c0392b", "#e2a72e", "#1f7a8c", "#2f8f5b", "#24478f", "#f0e2bd"];
        g.fillStyle = "#3a2413"; g.fillRect(0, 0, w, h);
        for (let r = -1; r < 11; r++) for (let c = -1; c < 8; c++) {
            const x = c * dx + (r % 2 ? dx / 2 : 0), y = r * dy;
            for (let k = 0; k < 6; k++) {
                const a = (k * TAU) / 6 + Math.PI / 6, b = a + TAU / 6, m = (a + b) / 2;
                g.fillStyle = hues[(k % 2 ? r * r + c + 7 : k + c * 2 + r + 14) % 6]; g.beginPath(); g.moveTo(x + Math.cos(m) * 12, y + Math.sin(m) * 12);
                g.lineTo(x + Math.cos(a) * (R - 9), y + Math.sin(a) * (R - 9)); g.lineTo(x + Math.cos(m) * R * 0.62, y + Math.sin(m) * R * 0.62); g.lineTo(x + Math.cos(b) * (R - 9), y + Math.sin(b) * (R - 9)); g.fill();
            }
            g.fillStyle = "#fbe9b4"; g.beginPath(); g.arc(x, y, 13, 0, TAU); g.fill();
        }
        g.fillStyle = lin(g, 0, 0, w, h, [0, "rgba(255,255,230,.35)"], [0.5, "rgba(255,255,255,0)"], [1, "rgba(0,0,0,.25)"]); g.fillRect(0, 0, w, h);
    }],
    ["Tağlar", "Perspektiva", 140, 1400, 1000, "Bir nöqtəli perspektiva: bütün dərinlik xətləri göz səviyyəsindəki nöqtədə birləşir.", (g, w, h) => {
        const vx = w * 0.5, vy = h * 0.56;
        g.fillStyle = "#f2d3a2"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 9; i++) {
            const k = Math.pow(0.74, i), W = w * 1.02 * k, H = h * 1.06 * k, x = vx - W / 2, y = vy - H * 0.56, t = i / 8;
            g.fillStyle = `hsl(${20 + t * 22} ${52 - t * 14}% ${34 + t * 46}%)`; g.fillRect(x, y, W, H);
            g.fillStyle = `hsl(${24 + t * 20} ${56 - t * 14}% ${46 + t * 42}%)`; g.beginPath(); const aw = W * 0.4, base = y + H * 0.9;
            g.moveTo(vx - aw, base); g.lineTo(vx - aw, y + H * 0.42); g.quadraticCurveTo(vx - aw, y + H * 0.16, vx, y + H * 0.08); g.quadraticCurveTo(vx + aw, y + H * 0.16, vx + aw, y + H * 0.42); g.lineTo(vx + aw, base); g.fill();
        }
        g.fillStyle = "#fff6da"; g.beginPath(); g.arc(vx, vy - 6, 30, 0, TAU); g.fill();
        g.strokeStyle = "rgba(70,34,12,.3)"; g.lineWidth = 2; for (let i = -7; i <= 7; i++) { g.beginPath(); g.moveTo(vx, vy + 26); g.lineTo(vx + i * 230, h); g.stroke(); }
    }],
    ["Rəng çevrəsi", "Rəngşünaslıq", 100, 1100, 1100, "On iki rəng, üç açıqlıq pilləsi: qarşı-qarşıya duran rənglər bir-birini gücləndirir.", (g, w) => {
        g.fillStyle = "#1c1f24"; g.fillRect(0, 0, w, w);
        for (let ring = 0; ring < 5; ring++) for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU - TAU / 4, r1 = 480 - ring * 82;
            g.fillStyle = `hsl(${i * 30} ${84 - ring * 5}% ${26 + ring * 13}%)`; g.beginPath(); g.arc(w / 2, w / 2, r1, a + 0.012, a + TAU / 12 - 0.012); g.arc(w / 2, w / 2, r1 - 76, a + TAU / 12 - 0.012, a + 0.012, true); g.fill();
        }
    }],
    ["Göygöl", "Kağız kəsmə üslubu", 150, 1500, 950, "Hava perspektivi: uzaqdakı təbəqə daha açıq, daha soyuq və daha az kontrastlıdır.", (g, w, h) => {
        g.fillStyle = lin(g, 0, 0, 0, h, [0, "#cfe6ea"], [0.6, "#f7ead0"]); g.fillRect(0, 0, w, h);
        const rand = noise(99), tones = ["#a9c9cf", "#7fadb4", "#4f8a8c", "#2f6a63", "#1d4b42", "#10302b"];
        tones.forEach((tone, i) => {
            const base = h * (0.3 + i * 0.115); g.fillStyle = tone; g.beginPath(); g.moveTo(0, h);
            for (let x = 0; x <= w; x += 50) g.lineTo(x, base + Math.sin(x / (150 + i * 40) + i * 1.7) * (90 - i * 9) + (rand() - 0.5) * (56 - i * 5));
            g.lineTo(w, h); g.fill();
        });
        g.fillStyle = "#8fd3d6"; g.beginPath(); g.ellipse(w * 0.52, h * 0.83, 390, 62, 0, 0, TAU); g.fill();
        g.fillStyle = "rgba(255,255,255,.4)"; for (let i = 0; i < 6; i++) g.fillRect(w * 0.36 + i * 70, h * 0.8 + (i % 3) * 16, 110, 4);
    }],
    ["Nar", "Forma və kontrast", 90, 1000, 1000, "Tamamlayıcı cüt: qırmızı forma yaşıl fonda daha parlaq görünür.", (g, w) => {
        g.fillStyle = "#1f5c4d"; g.fillRect(0, 0, w, w); g.fillStyle = "#17463b"; g.fillRect(0, w * 0.72, w, w * 0.28);
        g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(520, 800, 330, 44, 0, 0, TAU); g.fill();
        g.fillStyle = "#b3202c"; g.beginPath(); g.moveTo(455, 250); g.lineTo(430, 140); g.lineTo(487, 190); g.lineTo(512, 118); g.lineTo(540, 190); g.lineTo(596, 146); g.lineTo(570, 250); g.fill();
        g.beginPath(); g.arc(512, 510, 300, 0, TAU); g.fill();
        g.fillStyle = "#f6dfc0"; g.beginPath(); g.moveTo(520, 300); g.bezierCurveTo(800, 330, 800, 690, 560, 760); g.bezierCurveTo(470, 640, 450, 430, 520, 300); g.fill();
        const rand = noise(12); for (let r = 0; r < 9; r++) for (let c = 0; c < 5; c++) { const x = 535 + c * 46 + (r % 2) * 20, y = 372 + r * 43; if ((x - 600) ** 2 / 150 ** 2 + (y - 535) ** 2 / 195 ** 2 > 1) continue; g.fillStyle = rand() > 0.4 ? "#c2182c" : "#8e0f22"; g.beginPath(); g.ellipse(x, y, 19, 23, rand(), 0, TAU); g.fill(); g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.arc(x - 6, y - 8, 4, 0, TAU); g.fill(); }
        g.strokeStyle = "rgba(255,210,190,.4)"; g.lineWidth = 16; g.lineCap = "round"; g.beginPath(); g.arc(512, 510, 252, Math.PI * 0.95, Math.PI * 1.25); g.stroke();
    }],
    ["Muğam", "Səsin qrafikası", 170, 1600, 800, "Melodiyanın yüksəlişi xəttə çevrilib: qalınlıq — səsin gücü, rəng — ucalığı.", (g, w, h) => {
        g.fillStyle = "#191326"; g.fillRect(0, 0, w, h);
        for (let l = 0; l < 44; l++) {
            const t = l / 43; g.strokeStyle = `hsl(${(330 + t * 90) % 360} 78% ${46 + t * 24}%)`; g.globalAlpha = 0.78; g.beginPath();
            for (let x = 0; x <= w; x += 8) { const u = x / w, env = Math.sin(u * Math.PI) ** 1.5; const y = h * (0.86 - t * 0.7) - env * 90 * Math.sin(u * 9 + t * 5) - env * 34 * Math.sin(u * 31 + t * 13); g.lineTo(x, y); }
            g.lineWidth = 1 + 5 * Math.sin(t * Math.PI) ** 2; g.stroke();
        }
        g.globalAlpha = 1;
    }],
    ["Xalça medalyonu", "Simmetriya", 110, 1000, 1400, "Dörd oxlu simmetriya: bir rübü çəkmək bəsdir, qalanı güzgüdə yaranır.", (g, w, h) => {
        g.fillStyle = "#7a1f1f"; g.fillRect(0, 0, w, h);
        [["#f0dfb8", 24, 16], ["#1d3557", 60, 52], ["#e0a93b", 128, 8]].forEach(([c, m, lw]) => { g.strokeStyle = c; g.lineWidth = lw; g.strokeRect(m, m, w - 2 * m, h - 2 * m); });
        g.fillStyle = "#f0dfb8"; for (let i = 0; i < 18; i++) for (const y of [60, h - 60]) { g.save(); g.translate(76 + i * 50, y); g.rotate(Math.PI / 4); g.fillRect(-11, -11, 22, 22); g.restore(); }
        for (let i = 0; i < 25; i++) for (const x of [60, w - 60]) { g.save(); g.translate(x, 102 + i * 50); g.rotate(Math.PI / 4); g.fillRect(-11, -11, 22, 22); g.restore(); }
        [[430, "#1d3557"], [370, "#e0a93b"], [330, "#7a1f1f"], [250, "#f0dfb8"], [200, "#1f6f63"], [110, "#e0a93b"], [66, "#7a1f1f"]].forEach(([r, c]) => {
            g.fillStyle = c; g.beginPath(); for (let i = 0; i < 32; i++) { const a = (i / 32) * TAU, k = r * (i % 4 === 0 ? 1.12 : i % 2 ? 0.9 : 1); g.lineTo(w / 2 + Math.cos(a) * k * 0.78, h / 2 + Math.sin(a) * k * 1.12); } g.fill();
        });
        for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.save(); g.translate(w / 2, h / 2); g.scale(sx, sy); buta(g, 270, 470, 62, -0.6, ["#e0a93b", "#1d3557", "#f0dfb8"]); g.restore(); }
    }],
];

/** Hazır sərgilər: həmişə açıqdır, serverdə saxlanmır. Kurator «Öz zalım kimi köçür» ilə redaktə olunan nüsxəsini yaradır. */
export const DEMO_ID = "demo";
const demo = {id: DEMO_ID, title: "Forma və rəng", theme: "plaster", unit_name: "Nümunə zal",
    description: "Bu zal həmişə açıqdır. Zalda gəzin, əsərə yaxınlaşın və hər işin hansı dizayn qaydasını göstərdiyini oxuyun. Müəllim və kafedra öz sərgisini «Yeni zal» düyməsi ilə açır."};
const demoList = pieces.map(([title, technique, width_cm, w, h, description, draw]) => ({title, technique, width_cm, description, draw, size: [w, h], author: "Nümunə əsər"}));
const ready = (hall, works) => ({
    hall: {unit: "", curator: "", is_open: true, accepts_works: false, can_manage: false, pending: null, ...hall, works: works.length, builtin: true},
    works: works.map((w, i) => ({technique: "", author: w.role || "", year: w.years || null, video: "", embed: "", own: false, review_note: "", submitted_by: "", status: "approved", ...w, id: `${hall.id}-${w.key || i}`, ratio: w.size[1] / w.size[0]})),
});
export const BUILTIN = {carpet: ready(carpetHall, carpetWorks), cultures: ready(culturesHall, culturesWorks), inventions: ready(inventionsHall, inventionsWorks), ancient: ready(ancientHall, ancientWorks), nature: ready(natureHall, natureWorks), instruments: ready(instrumentsHall, instrumentsWorks), architecture: ready(architectureHall, architectureWorks), wonders: ready(wondersHall, wondersWorks), space: ready(spaceHall, spaceWorks), illusions: ready(illusionsHall, illusionsWorks), demo: ready(demo, demoList), history: ready(historyHall, historyWorks), heroes: ready(heroesHall, heroesWorks), sculpture: ready(sculptureHall, sculptureWorks), painting: ready(paintingHall, paintingWorks), it: ready(itHall, itWorks), ai: ready(aiHall, aiWorks)};
const cache = new Map();
/** Hazır əsərin kətanı (bir dəfə çəkilir). */
export function demoCanvas(work) {
    const key = `${work.id}+${work.edited || ""}+${photoVersion(work.photo)}`;
    if (!cache.has(key)) cache.set(key, canvasOf(work.size[0], work.size[1], (g, w, h) => work.draw(g, w, h)));
    return cache.get(key);
}
