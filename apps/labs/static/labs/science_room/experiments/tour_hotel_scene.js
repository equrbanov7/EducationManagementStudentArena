// «Otel müdiri» — səhnə: dənizkənarı bulvarda axşam oteli (60 pəncərə), gələn qonaqlar, pirinc çərçivəli lövhə və qiymət təqvimi.
import {EVENTS, KMAX, NIGHTS, PMAX, PMIN, ROOMS, dayType, demand, expectedBooked} from "./tour_hotel_model.js";

export const CAL = {x: 14, y: 566, w: 1172, h: 146, top: 604, bot: 685}, BOARD = {x: 672, y: 14, w: 514, h: 538};
export const RAIL = {x0: 70, x1: 1130, y: 640};
const NAVY = "#14263a", BRASS = "#d3a44c", CREAM = "#f6ecd6", CORAL = "#e0654a", MINT = "#74c3a8", SKY = "#7fb6e0";
export const colX = d => CAL.x + 8 + ((CAL.w - 16) * (d - 0.5)) / NIGHTS, colW = (CAL.w - 16) / NIGHTS;
export const priceY = p => CAL.bot - ((CAL.bot - CAL.top) * (p - PMIN)) / (PMAX - PMIN);
export const yPrice = y => PMIN + ((CAL.bot - y) / (CAL.bot - CAL.top)) * (PMAX - PMIN);
export const colAt = x => Math.floor((x - CAL.x - 8) / colW) + 1;
const hash = n => { const s = Math.sin(n * 91.7 + 13.1) * 43758.5453; return s - Math.floor(s); };
const ORDER = Array.from({length: ROOMS}, (_, i) => i).sort((a, b) => hash(a) - hash(b));
const win = i => ({x: 88 + (i % 10) * 54.5, y: 112 + Math.floor(i / 10) * 57});

export function createScene(kit) {
    const {draw, fx, fmt} = kit;
    /** Şəffaf fonlu bina: bir dəfə çəkilir. */
    function building() {
        const c = document.createElement("canvas"); c.width = 1340; c.height = 1130; const g = c.getContext("2d"); g.scale(2, 2);
        const w = g.createLinearGradient(66, 0, 636, 0); w.addColorStop(0, "#b98e66"); w.addColorStop(0.12, "#e2bf93"); w.addColorStop(0.75, "#d6ad7e"); w.addColorStop(1, "#a0764f");
        g.fillStyle = w; g.fillRect(66, 92, 570, 456);
        g.fillStyle = "rgba(90,56,30,.10)"; for (let y = 100; y < 456; y += 9.5) g.fillRect(66, y, 570, 1);
        g.fillStyle = "#f0d8b2"; g.fillRect(56, 82, 590, 12); g.fillStyle = "#8d6745"; g.fillRect(56, 94, 590, 4); g.fillStyle = "#e8cca2"; for (let x = 60; x < 642; x += 13) g.fillRect(x, 74, 7, 8);
        for (let i = 0; i < ROOMS; i++) {
            const {x, y} = win(i); g.fillStyle = "#f3dfbd"; g.beginPath(); g.moveTo(x - 4, y + 42); g.lineTo(x - 4, y + 10); g.quadraticCurveTo(x + 17, y - 10, x + 38, y + 10); g.lineTo(x + 38, y + 42); g.closePath(); g.fill();
            g.fillStyle = "#24374a"; g.beginPath(); shape(g, x, y); g.fill();
        }
        g.fillStyle = "#efd6ae"; for (let f = 1; f < 6; f++) g.fillRect(62, 105 + f * 57 - 4, 578, 4);
        // birinci mərtəbə: tağlar, giriş, örtük
        g.fillStyle = "#9b7350"; g.fillRect(60, 452, 582, 8); const base = g.createLinearGradient(0, 460, 0, 548); base.addColorStop(0, "#c49b70"); base.addColorStop(1, "#8f6743"); g.fillStyle = base; g.fillRect(66, 460, 570, 88);
        for (const x of [92, 162, 446, 516, 586]) { const cx = x + 10; g.fillStyle = "#f3dfbd"; g.beginPath(); g.moveTo(cx - 27, 544); g.lineTo(cx - 27, 492); g.arc(cx, 492, 27, Math.PI, 0); g.lineTo(cx + 27, 544); g.fill(); const gl = g.createLinearGradient(0, 470, 0, 544); gl.addColorStop(0, "#ffd98c"); gl.addColorStop(1, "#d98f3f"); g.fillStyle = gl; g.beginPath(); g.moveTo(cx - 21, 540); g.lineTo(cx - 21, 493); g.arc(cx, 493, 21, Math.PI, 0); g.lineTo(cx + 21, 540); g.fill(); g.strokeStyle = "#7a5030"; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, 473); g.lineTo(cx, 540); g.moveTo(cx - 21, 500); g.lineTo(cx + 21, 500); g.stroke(); }
        const dg = g.createLinearGradient(0, 470, 0, 548); dg.addColorStop(0, "#fff0c4"); dg.addColorStop(1, "#f0b45c"); g.fillStyle = dg; g.fillRect(256, 476, 142, 72); g.strokeStyle = "#6a4022"; g.lineWidth = 3; g.strokeRect(256, 476, 142, 72); g.beginPath(); g.moveTo(327, 476); g.lineTo(327, 548); g.moveTo(292, 476); g.lineTo(292, 548); g.moveTo(362, 476); g.lineTo(362, 548); g.stroke();
        g.fillStyle = "#8d2f2a"; g.beginPath(); g.moveTo(236, 484); g.lineTo(250, 456); g.lineTo(404, 456); g.lineTo(418, 484); g.closePath(); g.fill(); g.fillStyle = "#f6ecd6"; for (let i = 0; i < 6; i++) { g.beginPath(); const a = 250 + i * 26, b = 236 + i * 30.3; g.moveTo(a + 6, 456); g.lineTo(a + 17, 456); g.lineTo(b + 19, 484); g.lineTo(b + 5, 484); g.fill(); }
        g.fillStyle = "#a8322c"; g.beginPath(); g.moveTo(292, 548); g.lineTo(362, 548); g.lineTo(384, 565); g.lineTo(270, 565); g.fill();
        return c;
    }
    function shape(g, x, y) { g.moveTo(x, y + 40); g.lineTo(x, y + 10); g.quadraticCurveTo(x + 17, y - 6, x + 34, y + 10); g.lineTo(x + 34, y + 40); g.closePath(); }
    const back = building(), city = skyline();
    function skyline() {
        const c = document.createElement("canvas"); c.width = 1340; c.height = 1130; const g = c.getContext("2d"); g.scale(2, 2); g.fillStyle = "#2b3a52";
        for (let i = 0; i < 26; i++) { const x = i * 28 - 10, h = 50 + 90 * hash(i); g.fillRect(x, 470 - h, 24, h + 40); }
        for (const [x, h, k] of [[26, 300, 1], [6, 250, -0.7], [48, 262, 0.8]]) { g.beginPath(); g.moveTo(x - 13, 480); g.quadraticCurveTo(x - 20, 480 - h * 0.55, x + 7 * k, 480 - h); g.quadraticCurveTo(x + 20, 480 - h * 0.5, x + 13, 480); g.fill(); }
        g.fillStyle = "rgba(255,214,130,.75)"; for (let i = 0; i < 130; i++) g.fillRect(hash(i + 7) * 670, 400 + hash(i + 70) * 75, 2, 3);
        return c;
    }
    const SKYS = [["#7fb9dc", "#f7ddb0"], ["#33476f", "#f08c5a"], ["#0c1630", "#33426b"]];
    /** dusk: 0 gündüz, 1 qürub, 2 gecə. */
    function sky(g, dusk, t) {
        const k = Math.min(1, Math.floor(dusk)), f = dusk - k, a = SKYS[k], b = SKYS[k + 1], gr = g.createLinearGradient(0, 0, 0, 500); gr.addColorStop(0, fx.mix(a[0], b[0], f)); gr.addColorStop(1, fx.mix(a[1], b[1], f)); g.fillStyle = gr; g.fillRect(0, 0, 1200, 566);
        if (dusk > 1) { g.fillStyle = "#fff"; for (let i = 0; i < 50; i++) { g.globalAlpha = (dusk - 1) * (0.4 + 0.5 * Math.abs(Math.sin(t * 0.8 + i))); g.fillRect(hash(i) * 680, hash(i + 40) * 210, 1.8, 1.8); } g.globalAlpha = 1; }
        const sx = 610 - dusk * 16, sy = 60 + dusk * 210; if (dusk < 1.9) { const s = g.createRadialGradient(sx, sy, 4, sx, sy, 110); s.addColorStop(0, "rgba(255,240,190,.95)"); s.addColorStop(0.18, "rgba(255,205,120,.6)"); s.addColorStop(1, "rgba(255,180,90,0)"); g.fillStyle = s; g.fillRect(sx - 110, sy - 110, 220, 220); }
        g.globalAlpha = 0.45 + 0.27 * dusk; g.drawImage(city, 0, 0, 670, 565); g.globalAlpha = 1;
        g.fillStyle = fx.mix("#8a8f98", "#2a2f3d", dusk / 2); g.fillRect(0, 546, 1200, 26); g.fillStyle = "rgba(255,226,160,.22)"; g.beginPath(); g.ellipse(327, 556, 190, 11, 0, 0, 6.283); g.fill();
    }
    /** lit: neçə pəncərə yanır; guests: seqment rəngləri. */
    function hotel(g, {dusk, lit, guests, t, sign = true}) {
        g.drawImage(back, 0, 0, 670, 565);
        for (let n = 0; n < ROOMS; n++) {
            const i = ORDER[n], {x, y} = win(i), on = n < lit;
            if (on) { const biz = guests[n]?.seg === "biz", fl = 0.93 + 0.07 * Math.sin(t * 1.3 + i * 2), gr = g.createLinearGradient(0, y, 0, y + 40); gr.addColorStop(0, biz ? "#d8f0ff" : "#fff0b8"); gr.addColorStop(1, biz ? "#7fb8e6" : "#f3a63e"); g.globalAlpha = fl; g.fillStyle = gr; g.beginPath(); shape(g, x, y); g.fill(); g.globalAlpha = 1; if (hash(i + 3) > 0.45) { const px = x + 10 + 13 * (0.5 + 0.5 * Math.sin(t * 0.35 + i)); g.fillStyle = "rgba(70,38,18,.55)"; g.beginPath(); g.arc(px, y + 21, 4, 0, 6.283); g.fill(); g.beginPath(); g.ellipse(px, y + 36, 6.5, 11, 0, 0, 6.283); g.save(); g.clip(); g.fillRect(x, y, 34, 40); g.restore(); } }
            g.strokeStyle = "rgba(74,46,24,.85)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x + 17, y + 2); g.lineTo(x + 17, y + 40); g.moveTo(x, y + 16); g.lineTo(x + 34, y + 16); g.stroke();
            g.strokeStyle = "#4a3524"; g.lineWidth = 1.1; g.beginPath(); g.moveTo(x - 5, y + 32); g.lineTo(x + 39, y + 32); for (let q = -4; q <= 38; q += 6) { g.moveTo(x + q, y + 32); g.lineTo(x + q, y + 44); } g.stroke(); g.fillStyle = "#e9cfa5"; g.fillRect(x - 6, y + 43, 46, 3.4);
        }
        g.fillStyle = `rgba(10,18,44,${0.17 * dusk})`; g.fillRect(56, 74, 590, 474);
        if (sign) { g.font = "800 34px Georgia, serif"; g.textAlign = "center"; if ("letterSpacing" in g) g.letterSpacing = "10px"; const on = dusk > 0.5; g.fillStyle = on ? "rgba(255,190,90,.35)" : "rgba(0,0,0,.2)"; g.fillText("«XƏZRİ» OTELİ", 352, 67); g.fillStyle = on ? "#ffe3a0" : "#7c3f22"; g.fillText("«XƏZRİ» OTELİ", 351, 65); if ("letterSpacing" in g) g.letterSpacing = "0px"; }
        for (const x of [34, 656]) palm(g, x, 556, t);
    }
    function palm(g, x, y, t) { g.strokeStyle = "#5d4129"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 5, y - 60, x, y - 122); g.stroke(); g.lineWidth = 5; for (let i = 0; i < 7; i++) { const a = -Math.PI * (0.02 + i * 0.16) + Math.sin(t * 0.9 + i) * 0.04; g.strokeStyle = i % 2 ? "#2f6b4a" : "#3f8259"; g.beginPath(); g.moveTo(x, y - 122); g.quadraticCurveTo(x + Math.cos(a) * 26, y - 122 + Math.sin(a) * 34, x + Math.cos(a) * 44, y - 104 + Math.sin(a) * 18); g.stroke(); } }
    function person(g, x, y, i, col, bag, t) { const b = Math.abs(Math.sin(t * 8 + i)) * 2; g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(x, y + 1, 8, 2.4, 0, 0, 6.283); g.fill(); g.strokeStyle = "#25202a"; g.lineWidth = 3; g.beginPath(); const s = Math.sin(t * 8 + i) * 4; g.moveTo(x, y - 12); g.lineTo(x - s, y); g.moveTo(x, y - 12); g.lineTo(x + s, y); g.stroke(); g.fillStyle = col; draw.roundRect(g, x - 6, y - 28 - b, 12, 18, 5); g.fill(); g.fillStyle = "#e8b98f"; g.beginPath(); g.arc(x, y - 33 - b, 5, 0, 6.283); g.fill(); g.fillStyle = "#3a261b"; g.beginPath(); g.arc(x, y - 35 - b, 5, Math.PI, 0); g.fill(); if (bag) { g.fillStyle = "#7b4b2a"; g.fillRect(x + 7, y - 13, 9, 11); } }
    /** u 0–1: qonaqlar qapıya gəlir; walked — yer çatmayanlar sağa gedir. */
    function guests(g, u, r, t) {
        const n = Math.min(16, Math.ceil(r.come / 4)); for (let i = 0; i < n; i++) { const s = u * 1.7 - (i / n) * 0.8; if (s < 0 || s > 0.8) continue; const side = i % 2 ? 1 : -1; person(g, 327 + side * (330 * (1 - s / 0.8) + 10), 562, i, r.guests[i * 3]?.seg === "biz" ? "#34567c" : ["#c9603f", "#d99b3a", "#4d8a72"][i % 3], true, t); }
        if (r.walked && u > 0.7) for (let i = 0; i < Math.min(8, r.walked); i++) { const s = (u - 0.7) / 0.3; person(g, 370 + i * 24 + s * 60, 562, i, "#a2332c", true, t); }
    }
    // ── lövhə ──────────────────────────────────────────────────
    function board(g) { const {x, y, w, h} = BOARD; g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, x + 5, y + 7, w, h, 14); g.fill(); const br = g.createLinearGradient(x, y, x + w, y + h); br.addColorStop(0, "#f0cd84"); br.addColorStop(0.5, "#a97a2e"); br.addColorStop(1, "#e2b965"); g.fillStyle = br; draw.roundRect(g, x, y, w, h, 14); g.fill(); g.fillStyle = NAVY; draw.roundRect(g, x + 7, y + 7, w - 14, h - 14, 9); g.fill(); }
    const text = (g, s, x, y, size = 14, col = CREAM, al = "left", wt = 700) => { g.font = draw.font(size, wt); g.fillStyle = col; g.textAlign = al; g.fillText(s, x, y); };
    function axes(g, A, xl, yl, xs, ys) { g.strokeStyle = "rgba(246,236,214,.14)"; g.lineWidth = 1; for (const [v, s] of ys) { g.beginPath(); g.moveTo(A.x, A.Y(v)); g.lineTo(A.x + A.w, A.Y(v)); g.stroke(); text(g, s, A.x - 7, A.Y(v) + 5, 13, "#c9d3dc", "right", 600); } for (const [v, s] of xs) text(g, s, A.X(v), A.y + A.h + 17, 13, "#c9d3dc", "center", 600); g.strokeStyle = "rgba(246,236,214,.5)"; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(A.x, A.y + A.h); g.lineTo(A.x + A.w, A.y + A.h); g.stroke(); text(g, xl, A.x + A.w, A.y + A.h + 35, 13, "#c9d3dc", "right", 600); text(g, yl, A.x, A.y - 9, 13, "#c9d3dc", "left", 600); }
    const area = (x, y, w, h, x0, x1, y0, y1) => ({x, y, w, h, X: v => x + (w * (v - x0)) / (x1 - x0), Y: v => y + h - (h * (v - y0)) / (y1 - y0)});
    /** busy — hələ davam edən gecə: nəticəsi axşamın sonuna qədər göstərilmir. */
    function seasonBoard(g, S, st, t, busy) {
        board(g); const L = BOARD.x + 26, d = st.sel, ty = dayType(d), r = d === busy ? null : S.results[d - 1], left = Math.max(0, d - S.today), b = S.books[d].length;
        text(g, `${d}-${ord(d)} gecə, ${ty.week}`, L, 46, 21, CREAM, "left", 800); text(g, ty.event || (ty.weekend ? "həftəsonu" : "iş günü"), BOARD.x + BOARD.w - 26, 46, 15, ty.event ? BRASS : "#c9d3dc", "right");
        text(g, d === busy ? "qonaqlar gəlir…" : r ? `bağlandı: ${r.sold} otaq satıldı` : `qiymət ${S.prices[d]} ₼, ${b} sifariş var, ${left ? `${left} gün qalıb` : "bu axşam"}`, L, 72, 15, MINT);
        const A = area(L + 28, 104, 430, 158, 14, 0, 0, 80); axes(g, A, "gecəyə qalan gün", "yığılmış sifariş", [14, 12, 10, 8, 6, 4, 2, 0].map(v => [v, v]), [0, 20, 40, 60, 80].map(v => [v, v]));
        g.strokeStyle = CORAL; g.lineWidth = 2; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(A.x, A.Y(ROOMS)); g.lineTo(A.x + A.w, A.Y(ROOMS)); g.stroke(); text(g, "60 otaq", A.x + 8, A.Y(ROOMS) - 6, 13, "#ffb3a0");
        g.strokeStyle = "rgba(127,182,224,.9)"; g.beginPath(); for (let q = 14; q >= 0; q--) { const v = Math.min(80, expectedBooked(d, q, S.prices[d])); if (q === 14) g.moveTo(A.X(q), A.Y(v)); else g.lineTo(A.X(q), A.Y(v)); } g.stroke(); g.setLineDash([]);
        g.strokeStyle = BRASS; g.lineWidth = 3.4; g.lineJoin = "round"; g.beginPath(); let first = true, lx = 0, ly = 0; for (let q = 14; q >= 0; q--) { const v = S.curve[d][q]; if (v == null) continue; lx = A.X(q); ly = A.Y(v); if (first) g.moveTo(lx, ly); else g.lineTo(lx, ly); first = false; } g.stroke(); if (!first) { g.fillStyle = "#fff3d0"; g.beginPath(); g.arc(lx, ly, 5 + Math.sin(t * 3), 0, 6.283); g.fill(); }
        text(g, "sifarişlər", L + 28, 298, 13, BRASS); text(g, "proqnoz (bu qiymətlə)", L + 110, 298, 13, SKY);
        // ADR × doluluq = RevPAR düzbucaqlısı
        const q = r || S.results.filter(o => o.day !== busy).pop(); g.strokeStyle = "rgba(211,164,76,.4)"; g.lineWidth = 1; g.beginPath(); g.moveTo(L, 316); g.lineTo(BOARD.x + BOARD.w - 26, 316); g.stroke();
        text(g, q ? `${q.day}-${ord(q.day)} gecənin gəliri` : "Gecənin gəliri", L, 340, 16, CREAM, "left", 800);
        const bx = L + 36, by = 512, bw = 220, bh = 140; g.fillStyle = "rgba(246,236,214,.07)"; g.fillRect(bx, by - bh, bw, bh); g.strokeStyle = "rgba(246,236,214,.35)"; g.strokeRect(bx, by - bh, bw, bh); text(g, "doluluq, 0–100 %", bx + bw, by + 18, 13, "#c9d3dc", "right", 600); g.save(); g.translate(bx - 9, by); g.rotate(-Math.PI / 2); text(g, "ADR, ₼", 0, 0, 13, "#c9d3dc", "left", 600); g.restore();
        if (q) {
            const ww = bw * q.occ, hh = bh * Math.min(1, q.adr / 200); g.fillStyle = "rgba(116,195,168,.55)"; g.fillRect(bx, by - hh, ww, hh); g.strokeStyle = MINT; g.lineWidth = 2; g.strokeRect(bx, by - hh, ww, hh);
            const X = bx + bw + 24; [[`Doluluq  ${fmt(100 * q.occ, 0)} %`, CREAM], [`ADR  ${fmt(q.adr, 0)} ₼`, CREAM], [`RevPAR  ${fmt(q.revpar, 0)} ₼`, MINT], [`Gəlməyib  ${q.noshow}`, "#c9d3dc"], [`Yer çatmayıb  ${q.walked}`, q.walked ? "#ffb3a0" : "#c9d3dc"], [`Mənfəət  ${fmt(q.profit, 0)} ₼`, BRASS]].forEach(([s, c], i) => text(g, s, X, 382 + i * 25, 15, c));
        } else text(g, "Hələ gecə bağlanmayıb", bx + bw / 2, by - bh / 2 + 5, 14, "#c9d3dc", "center", 600);
    }
    const ord = n => { const l = n % 10, z = n % 100; return [10, 30].includes(z) || l === 9 ? "cu" : l === 6 || z === 40 ? "cı" : l === 3 || l === 4 ? "cü" : "ci"; };
    function calendar(g, S, st) {
        const {x, y, w, h} = CAL; g.fillStyle = "#0e1c2b"; g.fillRect(0, 558, 1200, 162); g.fillStyle = "#f4ead2"; draw.roundRect(g, x, y, w, h, 9); g.fill();
        for (let d = 1; d <= NIGHTS; d++) {
            const cx = colX(d), x0 = cx - colW / 2 + 1.5, cw = colW - 3, ty = dayType(d), past = d < S.today, r = S.results[d - 1]; g.fillStyle = d === st.sel ? "#ffe7a8" : ty.event ? "#f6d2c2" : ty.weekend ? "#e6dcc2" : "#fbf5e6"; g.fillRect(x0, y + 4, cw, h - 8);
            const hh = (CAL.bot - CAL.top) * Math.min(1, (r ? r.sold : S.books[d].length) / 72); g.fillStyle = past ? "rgba(63,127,106,.75)" : "rgba(92,143,184,.55)"; g.fillRect(x0 + 5, CAL.bot - hh, cw - 10, hh);
            text(g, `${d}`, cx, y + 17, 14, ty.event ? "#9c2f1c" : "#3a2a18", "center", 800); text(g, ty.week, cx, y + 32, 13, "#6b553a", "center", 600); text(g, r ? fmt(r.revpar, 0) : S.prices[d], cx, CAL.bot + 16, 13, r ? "#24584a" : "#3a2a18", "center", 800);
            if (d === S.today) { g.strokeStyle = CORAL; g.lineWidth = 2.5; g.strokeRect(x0, y + 4, cw, h - 8); }
        }
        g.strokeStyle = "rgba(168,58,40,.55)"; g.lineWidth = 2; g.beginPath(); for (let d = 1; d <= NIGHTS; d++) { const yy = priceY(S.prices[d]); if (d === 1) g.moveTo(colX(d), yy); else g.lineTo(colX(d), yy); } g.stroke();
        for (let d = 1; d <= NIGHTS; d++) { const past = d < S.today; g.fillStyle = past ? "#a89a84" : "#b83a28"; g.beginPath(); g.arc(colX(d), priceY(S.prices[d]), past ? 4 : d === st.sel ? 8.5 : 6.5, 0, 6.283); g.fill(); if (!past) { g.strokeStyle = "#fff6e0"; g.lineWidth = 2; g.stroke(); } }
    }
    function rail(g, st) {
        g.fillStyle = "#0e1c2b"; g.fillRect(0, 558, 1200, 162); const price = st.mode === "price", v0 = price ? PMIN : 0, v1 = price ? 200 : KMAX, v = price ? st.test : st.k, X = u => RAIL.x0 + ((RAIL.x1 - RAIL.x0) * (u - v0)) / (v1 - v0);
        text(g, price ? "Adi gecənin otaq qiyməti" : "Otaqlardan artıq qəbul olunan sifariş (otaq 60-dır)", 600, 590, 16, CREAM, "center"); g.fillStyle = "#2b4259"; draw.roundRect(g, RAIL.x0 - 14, RAIL.y - 6, RAIL.x1 - RAIL.x0 + 28, 12, 6); g.fill(); g.fillStyle = BRASS; draw.roundRect(g, RAIL.x0 - 14, RAIL.y - 6, X(v) - RAIL.x0 + 14, 12, 6); g.fill();
        for (let u = v0; u <= v1; u += price ? 20 : 2) text(g, price ? u : `+${u}`, X(u), RAIL.y + 48, 14, "#c9d3dc", "center", 600);
        g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, X(v) - 41, RAIL.y - 19, 86, 44, 10); g.fill(); g.fillStyle = "#b83a28"; draw.roundRect(g, X(v) - 43, RAIL.y - 22, 86, 44, 10); g.fill(); g.strokeStyle = "#ffe2b0"; g.lineWidth = 2; g.stroke(); text(g, price ? `${v} ₼` : `+${v}`, X(v), RAIL.y + 7, 20, "#fff6e4", "center", 800);
    }
    function priceBoard(g, st, known) {
        board(g); const L = BOARD.x + 26; text(g, "Qiymət sınağı: 60 adi gecə", L, 46, 20, CREAM, "left", 800); text(g, "Hər nöqtə: bu qiymətə gecədə orta hesabla neçə sifariş gəldi", L, 72, 14, "#c9d3dc", "left", 600);
        const A = area(L + 34, 112, 424, 260, PMIN, 200, 0, 160); axes(g, A, "qiymət, ₼", "sifariş / gecə", [40, 80, 120, 160, 200].map(v => [v, v]), [0, 40, 80, 120, 160].map(v => [v, v])); g.strokeStyle = CORAL; g.lineWidth = 2; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(A.x, A.Y(ROOMS)); g.lineTo(A.x + A.w, A.Y(ROOMS)); g.stroke(); g.setLineDash([]); text(g, "60 otaq", A.x + A.w - 4, A.Y(ROOMS) - 7, 13, "#ffb3a0", "right");
        if (known) { g.strokeStyle = SKY; g.lineWidth = 2.4; g.beginPath(); for (let p = PMIN; p <= 200; p += 4) { const q = demand(p); if (p === PMIN) g.moveTo(A.X(p), A.Y(q)); else g.lineTo(A.X(p), A.Y(q)); } g.stroke(); }
        const last = st.tests[st.tests.length - 1]; if (last) { g.fillStyle = "rgba(116,195,168,.28)"; const yy = A.Y(Math.min(last.q, ROOMS)); g.fillRect(A.X(PMIN), yy, A.X(last.p) - A.X(PMIN), A.y + A.h - yy); }
        for (const o of st.tests) { g.fillStyle = o === last ? "#fff3d0" : BRASS; g.beginPath(); g.arc(A.X(o.p), A.Y(o.q), o === last ? 7 : 5, 0, 6.283); g.fill(); }
        g.strokeStyle = "rgba(255,227,160,.6)"; g.lineWidth = 1.5; g.setLineDash([3, 5]); g.beginPath(); g.moveTo(A.X(st.test), A.y); g.lineTo(A.X(st.test), A.y + A.h); g.stroke(); g.setLineDash([]);
        if (last) { const s = Math.min(ROOMS, last.q); text(g, `${last.p} ₼: ${fmt(last.q, 1)} sifariş, ${fmt(s, 1)} satış`, L, 442, 15); text(g, `Gəlir ${fmt(last.p * last.q, 0)} ₼ (otaq limitsiz), mənfəət ${fmt(s * (last.p - 18), 0)} ₼`, L, 467, 15, MINT); const prev = st.tests[st.tests.length - 2]; if (prev && prev.p !== last.p) { const e = ((last.q - prev.q) / ((last.q + prev.q) / 2)) / ((last.p - prev.p) / ((last.p + prev.p) / 2)); text(g, `Elastiklik ${prev.p} → ${last.p} ₼:  E = ${fmt(e, 2).replace("-", "−")}`, L, 494, 17, BRASS, "left", 800); text(g, e < -1 ? "elastik: ucuzlaşma gəliri artırır" : "qeyri-elastik: bahalaşma gəliri artırır", L, 520, 14, "#c9d3dc", "left", 600); } } else text(g, "Qiyməti seçin və «Başlat» basın", L, 446, 15, BRASS);
    }
    function overBoard(g, st) {
        board(g); const L = BOARD.x + 26, last = st.over[st.over.length - 1]; text(g, "Artıq satış sınağı: 1000 dolu gecə", L, 46, 20, CREAM, "left", 800); text(g, `Hər sifariş 12 % ehtimalla gəlmir. Qiymət ${last?.r ?? st.obPrice} ₼.`, L, 72, 14, "#c9d3dc", "left", 600);
        const top = last ? Math.max(...Object.values(last.hist)) : 200, A = area(L + 28, 110, 430, 168, 42, 72, 0, top * 1.1); axes(g, A, "axşam gələn qonaq", "gecələrin sayı", [45, 50, 55, 60, 65, 70].map(v => [v, v]), [0, Math.round(top / 2), top].map(v => [v, v]));
        if (last) for (const [n, c] of Object.entries(last.hist)) if (n >= 43 && n <= 71) { g.fillStyle = n > ROOMS ? CORAL : Number(n) === ROOMS ? MINT : SKY; g.fillRect(A.X(+n) - 6, A.Y(c), 12, A.y + A.h - A.Y(c)); }
        text(g, "boş otaq qalır", A.x + 8, 128, 13, SKY); text(g, "yer çatmır", A.x + A.w - 4, 128, 13, "#ffb3a0", "right");
        const pts = st.over.filter(o => o.r === (last?.r ?? st.obPrice)), v = pts.map(o => o.profit), lo = v.length ? Math.min(...v) - 60 : 3000, hi = v.length ? Math.max(...v) + 60 : 4000, B = area(L + 50, 352, 408, 96, 0, KMAX, lo, hi); axes(g, B, "artıq sifariş", "orta mənfəət, ₼ / gecə", [0, 4, 8, 12, 16].map(q => [q, `+${q}`]), [lo, hi].map(q => [q, fmt(q, 0)])); for (const o of pts) { g.fillStyle = o === last ? "#fff3d0" : BRASS; g.beginPath(); g.arc(B.X(o.k), B.Y(o.profit), o === last ? 7 : 5, 0, 6.283); g.fill(); }
        text(g, last ? `+${last.k}: boş ${fmt(last.empty, 1)} otaq, yersiz ${fmt(last.walked, 2)} qonaq, mənfəət ${fmt(last.profit, 0)} ₼` : "Artıq sifarişin sayını seçin və «Başlat» basın", L, 522, 15, last ? MINT : BRASS);
    }
    return {sky, hotel, guests, seasonBoard, calendar, rail, priceBoard, overBoard, ord, events: EVENTS};
}
