// «Alibi və vaxt xətti» — rəsmlər: şübhəlilər, dəlil kartları (kamera kadrı, kart jurnalı, çek, bilet, zəng), həyətin xəritəsi, vitrin.
import {PLACES, clock, rngOf} from "./det_alibi_model.js";

export const BAR = 646;
export const C = {ink: "#1d232a", soft: "#59626c", yellow: "#f4c430", red: "#c8372d", green: "#14713d", paper: "#f7f2e6", night: "#1a222b"};
export const SRC = {cam: "Kamera kadrı", door: "Kart jurnalı", bill: "Kassa çeki", ticket: "Bilet", phone: "Telefon zəngi"};
export const SPOT = {L: [160, 300], M: [430, 180], K: [520, 370], S: [860, 180], G: [860, 440]};
const LOOK = [{coat: "#c0392b", hair: "#3a2a1e", skin: "#e3b48c"}, {coat: "#2468a8", hair: "#1c1714", skin: "#ecc3a0", long: true}, {coat: "#2f8a55", hair: "#7a4c22", skin: "#d8a67c", beard: true}, {coat: "#d79a1e", hair: "#5c2f1b", skin: "#e8bb95", long: true}];
export const coatOf = i => LOOK[i].coat;

export function createDraw(kit) {
    const {draw, fx} = kit, {roundRect, font} = draw, {mix, rgba} = fx;
    const text = (g, s, x, y, size, color = C.ink, align = "center", weight = 700) => { g.font = font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); };
    function bake(W, H, fn, k = 1.5) { const c = document.createElement("canvas"); c.width = W * k; c.height = H * k; const q = c.getContext("2d"); if (q) { q.scale(k, k); fn(q); } return c; }
    const paper = (g, x, y, w, h, bg = C.paper, r = 5) => { g.fillStyle = "rgba(0,0,0,.30)"; roundRect(g, x + 4, y + 6, w, h, r); g.fill(); g.fillStyle = bg; roundRect(g, x, y, w, h, r); g.fill(); };
    const button = (g, b, label, hot, dark) => { g.fillStyle = dark ? (hot ? "#4a5966" : "#33404b") : hot ? "#ffd84f" : C.yellow; roundRect(g, b.x, b.y, b.w, b.h, 9); g.fill(); text(g, label, b.x + b.w / 2, b.y + b.h / 2 + 6, 16, dark ? "#fff" : C.ink, "center", 750); };

    /** Adam: (x, y) çiyin ortası, s — miqyas; bel üstü. Fərqli palto və baş geyimi ilə tanınır. */
    function person(g, x, y, s, i) {
        const p = LOOK[i]; g.save(); g.translate(x, y); g.scale(s, s); if (p.long) { g.fillStyle = p.hair; roundRect(g, -21, -62, 42, 58, 18); g.fill(); }
        const q = g.createLinearGradient(-38, 0, 38, 0); q.addColorStop(0, mix(p.coat, "#ffffff", 0.18)); q.addColorStop(0.5, p.coat); q.addColorStop(1, mix(p.coat, "#000000", 0.35)); g.fillStyle = q; g.beginPath(); g.moveTo(-38, 44); g.quadraticCurveTo(-38, 4, -14, -1); g.lineTo(14, -1); g.quadraticCurveTo(38, 4, 38, 44); g.closePath(); g.fill();
        g.fillStyle = mix(p.skin, "#000000", 0.12); g.fillRect(-6, -14, 12, 16); g.fillStyle = "#f3efe6"; g.beginPath(); g.moveTo(-9, -1); g.lineTo(0, 13); g.lineTo(9, -1); g.closePath(); g.fill(); g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 13); g.lineTo(0, 44); g.stroke();
        g.fillStyle = p.skin; g.beginPath(); g.ellipse(0, -32, 15.5, 19, 0, 0, 6.284); g.fill(); g.fillStyle = p.hair; g.beginPath(); g.ellipse(0, -40, 17, 13.5, 0, Math.PI, 0); g.fill(); if (p.long) { g.beginPath(); g.moveTo(-17, -40); g.quadraticCurveTo(-4, -34, 16, -42); g.lineTo(16, -46); g.lineTo(-16, -46); g.fill(); }
        if (p.beard) { g.beginPath(); g.moveTo(-14.5, -28); g.quadraticCurveTo(0, -4, 14.5, -28); g.quadraticCurveTo(0, -19, -14.5, -28); g.fill(); }
        g.fillStyle = "#1c1512"; for (const d of [-1, 1]) { g.beginPath(); g.ellipse(d * 6, -33, 1.7, 2.2, 0, 0, 6.284); g.fill(); } g.strokeStyle = "rgba(120,50,35,.85)"; g.lineWidth = 1.6; g.beginPath(); g.arc(0, -25, 4.5, 0.4, 2.74); g.stroke();
        if (i === 0) { g.fillStyle = "#26323e"; g.beginPath(); g.ellipse(0, -44, 18, 12, 0, Math.PI, 0); g.fill(); g.fillRect(-4, -46, 28, 4); } if (i === 1) { g.fillStyle = "#f0e2c0"; roundRect(g, -15, -9, 30, 10, 5); g.fill(); g.fillRect(4, -4, 9, 24); g.fillStyle = "#c8372d"; g.fillRect(4, 8, 9, 4); }
        if (i === 2) { g.strokeStyle = "#20262c"; g.lineWidth = 1.8; for (const d of [-1, 1]) { g.beginPath(); g.arc(d * 6.4, -33, 5, 0, 6.284); g.stroke(); } } if (i === 3) { g.strokeStyle = "#7b2f6b"; g.lineWidth = 5; g.beginPath(); g.ellipse(0, -39, 16.5, 12, 0, Math.PI * 1.04, -0.12); g.stroke(); } g.restore();
    }
    /** Mənbə nişanı, 22×22, sol yuxarı künc (x, y). */
    function icon(g, src, x, y, col) {
        g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = col; g.lineWidth = 2; if (src === "cam") { roundRect(g, 1, 6, 14, 11, 2); g.fill(); g.beginPath(); g.moveTo(16, 11); g.lineTo(22, 6); g.lineTo(22, 17); g.closePath(); g.fill(); } else if (src === "door") { roundRect(g, 1, 4, 20, 14, 3); g.stroke(); g.fillRect(4, 8, 6, 6); g.fillRect(12, 9, 6, 1.8); g.fillRect(12, 12.4, 6, 1.8); }
        else if (src === "bill") { g.beginPath(); g.moveTo(4, 2); g.lineTo(18, 2); g.lineTo(18, 20); g.lineTo(14.5, 17); g.lineTo(11, 20); g.lineTo(7.5, 17); g.lineTo(4, 20); g.closePath(); g.stroke(); g.fillRect(7, 7, 8, 1.8); g.fillRect(7, 11, 8, 1.8); } else if (src === "ticket") { roundRect(g, 1, 5, 20, 12, 3); g.stroke(); g.setLineDash([2, 2]); g.beginPath(); g.moveTo(14, 5); g.lineTo(14, 17); g.stroke(); } else { roundRect(g, 5, 1, 12, 20, 3); g.stroke(); g.fillRect(9, 17, 4, 1.8); } g.restore();
    }
    const who = (c, r) => (r.src === "phone" ? `nömrə ··${c.people[r.who].phone}` : c.people[r.who].name);

    /** Böyük dəlil kartı 214 × 176. */
    function card(g, c, r, x, y) {
        const W = 214, H = 176, P = PLACES[r.place].name, T = clock(r.shown); g.save(); g.translate(x, y);
        if (r.src === "cam") {
            paper(g, 0, 0, W, H, "#0c1015"); g.save(); g.beginPath(); g.rect(8, 8, 198, 136); g.clip(); const q = g.createLinearGradient(0, 8, 0, 144); q.addColorStop(0, "#5b6a74"); q.addColorStop(1, "#8d9aa1"); g.fillStyle = q; g.fillRect(8, 8, 198, 136); g.fillStyle = "#424e57"; g.fillRect(8, 112, 198, 34); g.fillStyle = "#33404a"; g.fillRect(116, 26, 66, 90); g.fillStyle = "#c3d6df"; g.fillRect(122, 32, 25, 80); g.fillRect(151, 32, 25, 80); g.fillStyle = "#20303c"; g.fillRect(190, 64, 9, 16); g.fillStyle = "#58e08a"; g.fillRect(192, 67, 5, 4); person(g, 72, 96, 1.12, r.who); g.fillStyle = "rgba(0,0,0,.10)"; for (let i = 8; i < 146; i += 4) g.fillRect(8, i, 198, 1.4); const v = g.createRadialGradient(107, 76, 50, 107, 76, 130); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.5)"); g.fillStyle = v; g.fillRect(8, 8, 198, 136); g.restore();
            g.fillStyle = "#ff4b3e"; g.beginPath(); g.arc(20, 21, 5, 0, 6.284); g.fill(); text(g, "KAMERA", 30, 26, 13, "#fff", "left", 800); text(g, P, 12, 165, 15, "#e6edf2", "left", 700); text(g, T, 202, 166, 20, "#8dffb0", "right", 800);
        } else if (r.src === "phone") {
            paper(g, 0, 0, W, H, "#e8eef4", 14); g.fillStyle = "#20303f"; roundRect(g, 8, 8, 198, 42, 9); g.fill(); icon(g, "phone", 18, 18, "#8fd0ff"); text(g, "Telefon zəngi", 50, 35, 16, "#fff", "left", 750); text(g, `··· ·· ${c.people[r.who].phone}`, 107, 84, 24, C.ink, "center", 800); text(g, `ərazi: ${P}`, 107, 112, 16, C.soft, "center", 650); text(g, T, 107, 154, 30, C.ink, "center", 800);
        } else {
            const bill = r.src === "bill", tick = r.src === "ticket"; paper(g, 0, 0, W, H, bill ? "#fdfdf8" : tick ? "#ffe9b8" : "#eef3ea", 4); if (bill) { g.fillStyle = "#fdfdf8"; g.beginPath(); for (let i = 0; i < 12; i++) { g.moveTo(i * 17.8, H - 1); g.lineTo(i * 17.8 + 8.9, H + 8); g.lineTo(i * 17.8 + 17.8, H - 1); } g.fill(); }
            g.fillStyle = bill ? "#7a4b2a" : tick ? "#b3541e" : "#2f6b4a"; g.fillRect(0, 0, W, 40); icon(g, r.src, 12, 9, "#fff"); text(g, SRC[r.src], 44, 27, 17, "#fff", "left", 750); text(g, P, 107, 68, 19, C.ink, "center", 800); g.strokeStyle = "rgba(0,0,0,.28)"; g.lineWidth = 1.2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(14, 82); g.lineTo(200, 82); g.stroke(); g.setLineDash([]);
            text(g, bill ? "bonus kartı:" : tick ? "sərnişin:" : "kart sahibi:", 14, 106, 14, C.soft, "left", 600); text(g, c.people[r.who].name, 200, 107, 18, C.ink, "right", 800); text(g, T, 107, 152, 30, C.ink, "center", 800);
        }
        g.restore();
    }
    /** Kiçik kart 126 × 78: mənbə, yer, vaxt və kimə aid olduğu. */
    function mini(g, c, r, x, y, {hot, sel} = {}) {
        const cam = r.src === "cam", fg = cam ? "#fff" : C.ink; g.save(); g.translate(x, y - (hot ? 3 : 0)); paper(g, 0, 0, 126, 78, cam ? "#2a3540" : r.src === "ticket" ? "#ffe9b8" : r.src === "phone" ? "#dfe9f2" : r.src === "door" ? "#e6f0e2" : "#fdfdf8", 6); if (sel) { g.strokeStyle = C.red; g.lineWidth = 4; roundRect(g, 0, 0, 126, 78, 6); g.stroke(); }
        icon(g, r.src, 8, 7, cam ? "#ff8d84" : "#3b5568"); text(g, clock(r.shown), 118, 25, 18, cam ? "#8dffb0" : C.ink, "right", 800); text(g, PLACES[r.place].name, 8, 49, 14.5, fg, "left", 750); if (cam) { g.save(); g.beginPath(); g.rect(88, 32, 34, 44); g.clip(); person(g, 105, 66, 0.52, r.who); g.restore(); text(g, "kadr", 8, 68, 13.5, "#c9d5de", "left", 600); } else text(g, who(c, r), 8, 68, 13.5, C.soft, "left", 650); g.restore();
    }
    function portrait(g, c, i, x, y, w, h, on) { paper(g, x, y, w, h, "#fbfaf5", 4); g.save(); g.beginPath(); g.rect(x + 8, y + 8, w - 16, h - 58); g.clip(); const q = g.createLinearGradient(x, y, x, y + h); q.addColorStop(0, "#c7d8e2"); q.addColorStop(1, "#93a9b7"); g.fillStyle = q; g.fillRect(x + 8, y + 8, w - 16, h - 58); const s = (h - 58) / 104; person(g, x + w / 2, y + 8 + 66 * s, s, i); g.restore(); text(g, c.people[i].name, x + w / 2, y + h - 28, 18, C.ink, "center", 800); text(g, `nömrə ··${c.people[i].phone}`, x + w / 2, y + h - 9, 14, C.soft, "center", 650); if (on) { g.strokeStyle = on; g.lineWidth = 5; roundRect(g, x, y, w, h, 4); g.stroke(); } }
    const pin = (g, x, y, col = "#d23b30") => { g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(x + 4, y + 5, 7, 4, 0.5, 0, 6.284); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(x, y, 7, 0, 6.284); g.fill(); g.fillStyle = "rgba(255,255,255,.6)"; g.beginPath(); g.arc(x - 2, y - 2, 2.4, 0, 6.284); g.fill(); };
    function cork(g, W, H) { g.fillStyle = "#a9794c"; g.fillRect(0, 0, W, H); const r = rngOf(5); for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? "rgba(70,38,14,.28)" : "rgba(240,204,150,.26)"; g.beginPath(); g.ellipse(r() * W, r() * H, 1 + r() * 3, 0.8 + r() * 1.6, r() * 3, 0, 6.284); g.fill(); } const l = g.createRadialGradient(W * 0.5, H * 0.3, 100, W * 0.5, H * 0.45, W * 0.72); l.addColorStop(0, "rgba(255,226,170,.30)"); l.addColorStop(1, "rgba(22,10,4,.56)"); g.fillStyle = l; g.fillRect(0, 0, W, H); }
    function dark(g, W, H) { const l = g.createRadialGradient(W * 0.5, H * 0.25, 60, W * 0.5, H * 0.4, W * 0.75); l.addColorStop(0, "#3b4a57"); l.addColorStop(1, "#161d24"); g.fillStyle = l; g.fillRect(0, 0, W, H); }

    /** Muzey vitrini 190 × 190; full — əşya yerindədir. */
    function vitrine(g, x, y, full, t = 0) {
        g.save(); g.translate(x, y); g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(16, 178, 170, 14); g.fillStyle = "#4a2f1c"; g.fillRect(14, 142, 162, 42); g.fillStyle = "#6b4529"; g.fillRect(8, 134, 174, 12); g.fillStyle = "#7d1f2b"; g.fillRect(48, 120, 94, 14); g.fillStyle = "#e6c36a"; g.fillRect(58, 154, 74, 20); text(g, "Astrolyab", 95, 169, 13, C.ink, "center", 750);
        if (full) { const q = g.createRadialGradient(95, 72, 4, 95, 72, 74); q.addColorStop(0, "rgba(255,224,130,.55)"); q.addColorStop(1, "rgba(255,224,130,0)"); g.fillStyle = q; g.fillRect(18, 0, 154, 134); g.strokeStyle = "#8a5f17"; g.fillStyle = "#e0b04a"; g.lineWidth = 3; g.beginPath(); g.arc(95, 76, 40, 0, 6.284); g.fill(); g.stroke(); g.beginPath(); g.arc(95, 28, 7, 0, 6.284); g.stroke(); g.lineWidth = 1.6; g.beginPath(); g.arc(95, 76, 31, 0, 6.284); g.moveTo(108, 84); g.arc(95, 84, 13, 0, 6.284); for (let i = 0; i < 24; i++) { const a = i * 0.2618; g.moveTo(95 + Math.cos(a) * 33, 76 + Math.sin(a) * 33); g.lineTo(95 + Math.cos(a) * 38, 76 + Math.sin(a) * 38); } g.stroke(); g.lineWidth = 5; g.beginPath(); const a = Math.sin(t * 0.6) * 0.5 - 0.6; g.moveTo(95 - Math.cos(a) * 34, 76 - Math.sin(a) * 34); g.lineTo(95 + Math.cos(a) * 34, 76 + Math.sin(a) * 34); g.stroke(); } else { g.strokeStyle = "rgba(255,240,200,.75)"; g.setLineDash([6, 6]); g.lineWidth = 2.4; g.beginPath(); g.arc(95, 76, 38, 0, 6.284); g.stroke(); g.setLineDash([]); text(g, "?", 95, 92, 46, "#ffe9a8", "center", 800); }
        g.fillStyle = "rgba(200,230,245,.13)"; g.fillRect(18, 6, 154, 128); g.strokeStyle = "rgba(225,242,250,.8)"; g.lineWidth = 2.5; g.strokeRect(18, 6, 154, 128); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 6; g.beginPath(); g.moveTo(34, 66); g.lineTo(74, 18); g.stroke(); g.restore();
    }

    // ── xəritə ────────────────────────────────────────────────────────────
    const BEND = {LG: [500, 640], KS: [720, 300], MK: [440, 290]};
    /** Yolun nöqtəsi u∈[0, 1]; id — «ML» kimi. */
    function onRoad(id, u) { const a = SPOT[id[0]], b = SPOT[id[1]], m = BEND[id] || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v = 1 - u; return [v * v * a[0] + 2 * v * u * m[0] + u * u * b[0], v * v * a[1] + 2 * v * u * m[1] + u * u * b[1]]; }
    function road(g, id, w, col, cut = 0) { g.lineWidth = w; g.strokeStyle = col; g.lineCap = "round"; g.beginPath(); for (let i = 0; i <= 24; i++) g[i ? "lineTo" : "moveTo"](...onRoad(id, cut + (1 - 2 * cut) * i / 24)); g.stroke(); }
    function map(g, c) {
        g.fillStyle = "#6f9a5b"; g.fillRect(0, 0, 1200, BAR); const r = rngOf(11); for (let i = 0; i < 5200; i++) { g.fillStyle = r() < 0.5 ? "rgba(34,66,28,.22)" : "rgba(196,222,142,.22)"; g.fillRect(r() * 1200, r() * BAR, 2, 3 + r() * 4); } for (const id in c.roads) road(g, id, 26, "rgba(40,50,30,.35)"); for (const id in c.roads) road(g, id, 20, "#e3d9c2"); for (const id in c.roads) { g.setLineDash([2, 14]); road(g, id, 3, "rgba(120,100,70,.45)"); g.setLineDash([]); }
        const near = (x, y) => { for (const id in c.roads) for (let i = 0; i <= 16; i++) { const [a, b] = onRoad(id, i / 16); if (Math.hypot(a - x, b - y) < 46) return true; } return Object.values(SPOT).some(([a, b]) => Math.abs(a - x) < 100 && Math.abs(b - y) < 92); };
        for (let i = 0, n = 0; i < 900 && n < 62; i++) { const x = 20 + r() * 940, y = 70 + r() * 560, R = 13 + r() * 12; if (near(x, y)) continue; n++; g.fillStyle = "rgba(20,36,16,.35)"; g.beginPath(); g.ellipse(x + 7, y + 9, R, R * 0.8, 0, 0, 6.284); g.fill(); for (const [k, m] of [[1, 0], [0.72, 0.18], [0.4, 0.34]]) { g.fillStyle = mix("#2e5a2d", "#c9dc83", m + r() * 0.08); g.beginPath(); g.arc(x - (1 - k) * 5, y - (1 - k) * 7, R * k, 0, 6.284); g.fill(); } }
        for (const id in SPOT) house(g, id, ...SPOT[id]); const l = g.createLinearGradient(0, 0, 1200, BAR); l.addColorStop(0, "rgba(255,190,110,.20)"); l.addColorStop(1, "rgba(24,24,70,.34)"); g.fillStyle = l; g.fillRect(0, 0, 1200, BAR);
    }
    function house(g, id, x, y) {
        g.save(); g.translate(x, y); g.fillStyle = "rgba(0,0,0,.32)"; g.beginPath(); g.ellipse(8, 32, 66, 15, 0, 0, 6.284); g.fill(); const wall = {M: "#efe5cf", L: "#c98a62", K: "#f3d6a4", G: "#b9cbd8", S: "#8c98a3"}[id], roof = {M: "#8a97a0", L: "#71382a", K: "#b63e32", G: "#33597c", S: "#2f6f8f"}[id]; const win = (a, b, w, h) => { g.fillStyle = "#ffe2a0"; g.fillRect(a, b, w, h); g.strokeStyle = "rgba(60,40,20,.5)"; g.lineWidth = 1.2; g.strokeRect(a, b, w, h); };
        if (id === "S") { g.fillStyle = "#56636e"; g.fillRect(-48, -20, 5, 52); g.fillRect(43, -20, 5, 52); g.fillStyle = "rgba(190,222,238,.55)"; g.fillRect(-43, -18, 86, 38); g.fillStyle = roof; roundRect(g, -58, -32, 116, 14, 4); g.fill(); g.fillStyle = "#7a4f2c"; g.fillRect(-34, 14, 68, 6); g.fillStyle = C.yellow; g.beginPath(); g.arc(62, -34, 14, 0, 6.284); g.fill(); text(g, "A", 62, -28, 17, C.ink, "center", 800); g.fillStyle = "#56636e"; g.fillRect(60, -20, 4, 52); }
        else { g.fillStyle = wall; g.fillRect(-54, -22, 108, 54); g.fillStyle = "rgba(0,0,0,.14)"; g.fillRect(20, -22, 34, 54); g.fillStyle = roof; g.beginPath(); if (id === "G") g.ellipse(0, -20, 62, 28, 0, Math.PI, 0); else { g.moveTo(-64, -22); g.lineTo(id === "M" ? 0 : -40, -52); g.lineTo(id === "M" ? 0 : 40, -52); g.lineTo(64, -22); } g.closePath(); g.fill(); if (id === "M") { g.fillStyle = "#fffaf0"; for (const a of [-44, -24, 14, 34]) g.fillRect(a, -20, 9, 50); g.fillStyle = "#d9cfb8"; g.fillRect(-62, 28, 124, 7); } else for (const a of [-44, -22, 26]) win(a, -10, 16, 17); if (id === "K") for (let i = 0; i < 6; i++) { g.fillStyle = i & 1 ? "#fff" : "#c8372d"; g.fillRect(-54 + i * 18, -22, 18, 9); } g.fillStyle = "#4b2d1a"; g.fillRect(-7, 6, 16, 26); } g.restore();
    }
    return {text, bake, paper, button, person, icon, card, mini, portrait, pin, cork, dark, vitrine, map, road, onRoad, rgba};
}
