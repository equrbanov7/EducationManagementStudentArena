// Qlobus və dünya — sağdakı kağız vərəqlər: koordinat məktubu, yol, saatlar və uçuş, tapmaca.
import {CARD, INK, RED, BLUE, GREEN, GOLD, MUTED, PAPER} from "./geo_globe_draw.js";
import {LETTERS, QUIZ, clockText, dateText, latText, localTime, lonText, zoneOf} from "./geo_globe_model.js";
const TAU = Math.PI * 2, X = CARD.x + 20, W = CARD.w - 40;

export function createCards(kit, D, hot) {
    const {draw, fmt} = kit, {T, wrapText} = D, km = v => `${String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, " ")} km`;
    /** Kətan düyməsi: toxunma sahəsi hot siyahısına düşür. */
    function button(g, label, x, y, w, h, fn, {on = false, primary = false, off = false, size = 15} = {}) {
        g.fillStyle = off ? "#d8ccb2" : primary ? GREEN : on ? "#2f4b57" : "#fffaf0"; draw.roundRect(g, x, y, w, h, 9); g.fill(); g.strokeStyle = primary ? "#135a3d" : "rgba(90,66,34,.55)"; g.lineWidth = 1.3; g.stroke();
        T(g, label, x + w / 2, y + h / 2 + size * 0.36, size, off ? "#6b604c" : primary || on ? "#fff" : INK, "center", 700); if (!off) hot.push({x, y, w, h, fn});
    }
    function head(g, title, sub) { D.paper(g, CARD.x, CARD.y, CARD.w, CARD.h); T(g, title, X, CARD.y + 34, 21, INK, "left", 750); return wrapText(g, sub, X, CARD.y + 58, W, 14, MUTED); }
    const rule = (g, y) => { g.strokeStyle = "rgba(120,92,50,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(X, y); g.lineTo(X + W, y); g.stroke(); };
    const pair = (g, k, v, y, color = INK) => { T(g, k, X, y, 15, MUTED); T(g, v, X + W, y, 16, color, "right", 750); };

    function letter(g, s) {
        let y = head(g, "Koordinat məktubu", "Məktubdakı nöqtəni qlobusda tapın və üstünə klikləyin. Sancaq düşəcək.");
        const by = 158; g.fillStyle = "#fffdf6"; g.fillRect(X, by, W, 116); g.strokeStyle = "#cdb98f"; g.lineWidth = 1.2; g.strokeRect(X, by, W, 116); for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? "#c65a4a" : "#3f74ac"; g.fillRect(X + i * W / 24, by, W / 24 - 5, 5); }
        T(g, "Axtarılan yer", X + 16, by + 32, 14, MUTED); T(g, latText(s.target.lat), X + 16, by + 62, 24, RED, "left", 750); T(g, lonText(s.target.lon), X + 16, by + 94, 24, BLUE, "left", 750);
        for (let i = 0; i < LETTERS; i++) { const cx = X + W - 30 - i * 34, on = LETTERS - i <= s.found; g.beginPath(); g.arc(cx, by + 60, 12, 0, TAU); g.fillStyle = on ? GREEN : "#efe4cb"; g.fill(); g.strokeStyle = "#a08a5a"; g.stroke(); if (on) { g.strokeStyle = "#fff"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(cx - 5, by + 60); g.lineTo(cx - 1, by + 64); g.lineTo(cx + 6, by + 55); g.stroke(); } }
        y = 304; if (s.pin) { T(g, "Sancağınız:", X, y, 15, MUTED); T(g, `${latText(s.pin.lat)}  ${lonText(s.pin.lon)}`, X + W, y, 15, INK, "right", 700); y = wrapText(g, s.msg, X, y + 24, W, 15, s.good ? GREEN : "#8a3a12", 20, 650); } else wrapText(g, "Qırmızı xətt ekvatordur: enlik ondan sayılır. Göy xətt Qrinviç meridianıdır: uzunluq ondan sayılır.", X, y, W, 15, INK, 21);
        // bucaqların mənası: yandan və qütbdən baxış
        const p = s.pin || {lat: 40, lon: 50}, cy = 500, r = 68, a = p.lat * Math.PI / 180, b = p.lon * Math.PI / 180;
        [[X + 88, "Enlik φ (yandan)"], [X + W - 88, "Uzunluq λ (qütbdən)"]].forEach(([cx, name], i) => {
            const q = g.createRadialGradient(cx - 20, cy - 24, 4, cx, cy, r); q.addColorStop(0, "#c9e8e4"); q.addColorStop(1, "#86bcc4"); g.fillStyle = q; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill(); g.strokeStyle = "#48646c"; g.lineWidth = 1.4; g.stroke();
            const t = i ? b : a, ex = cx + Math.cos(t) * r, ey = cy - Math.sin(t) * r, c = i ? BLUE : RED; g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); if (i) { g.moveTo(cx, cy); g.lineTo(cx + r, cy); } else { g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); } g.stroke();
            g.fillStyle = i ? "rgba(28,90,168,.25)" : "rgba(194,59,43,.25)"; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 34, 0, -t, t > 0); g.closePath(); g.fill(); g.strokeStyle = INK; g.beginPath(); g.moveTo(cx, cy); g.lineTo(ex, ey); g.stroke(); g.fillStyle = c; g.beginPath(); g.arc(ex, ey, 6, 0, TAU); g.fill();
            T(g, name, cx, cy + r + 26, 14, MUTED, "center"); T(g, i ? lonText(p.lon, 0) : latText(p.lat, 0), cx, cy + r + 48, 16, c, "center", 750);
        });
        button(g, s.good ? "Növbəti məktub" : "Başqa məktub", X, 648, W, 42, s.next, {primary: s.good});
    }

    function route(g, s) {
        head(g, `${s.a.name} – ${s.b.name}`, "Muncuğu sürüşdürün: ən qısa yol hansıdır?");
        const m = s.map; D.drawMap(g, m); D.mapTrack(g, m, s.rhumb, BLUE, 2.6, [8, 5]); D.mapTrack(g, m, s.thread, "#d9822b", 2.4); if (s.solved) D.mapTrack(g, m, s.great, RED, 3);
        for (const [c, col] of [[s.a, "#2f4b57"], [s.b, "#2f4b57"]]) { const [x, y] = m.xy(c.lat, c.lon); g.fillStyle = col; g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.stroke(); }
        let y = m.y + m.h + 20; T(g, "Merkator xəritəsi: düz xətt ən qısa yol deyil", X, y, 13, MUTED); y += 28;
        pair(g, "Sapın uzunluğu", km(s.len), y, "#a4550c"); y += 25; pair(g, "Loksodrom (sabit azimut)", km(s.dr), y, BLUE); y += 25; pair(g, "Böyük çevrə (ən qısa)", s.solved ? km(s.dg) : "sapı tarım çəkin", y, RED); y += 25; pair(g, "Fərq", s.solved ? `${km(s.dr - s.dg)}, ${fmt((s.dr / s.dg - 1) * 100, 1)} %` : "—", y); y += 18;
        // tarımlıq göstəricisi
        const k = s.solved ? 1 : Math.max(0, Math.min(1, 1 - Math.log10(1 + s.slack * 1000) / 2.7)); T(g, s.solved ? "Sap tarımdır" : "Sapın tarımlığı", X, y + 14, 14, s.solved ? GREEN : MUTED, "left", 700); g.fillStyle = "#e3d6b8"; draw.roundRect(g, X + 130, y + 3, W - 130, 14, 7); g.fill(); g.fillStyle = s.solved ? GREEN : GOLD; draw.roundRect(g, X + 130, y + 3, Math.max(14, (W - 130) * k), 14, 7); g.fill();
        button(g, "Jurnala yaz", X, 656, W, 38, s.log, {primary: s.solved});
    }

    function clock(g, x, y, r, h, night) {
        g.fillStyle = night ? "#23304f" : "#fffdf4"; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = "#a5782c"; g.lineWidth = 4; g.stroke(); const ink = night ? "#f3ecd6" : INK; g.strokeStyle = ink; for (let i = 0; i < 12; i++) { const a = i * TAU / 12; g.lineWidth = i % 3 ? 1 : 2.4; g.beginPath(); g.moveTo(x + Math.cos(a) * (r - 8), y + Math.sin(a) * (r - 8)); g.lineTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4)); g.stroke(); }
        for (const [t, l, w] of [[h / 12, 0.5, 3.4], [h, 0.76, 2]]) { const a = t * TAU - TAU / 4; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * l, y + Math.sin(a) * r * l); g.stroke(); } g.fillStyle = RED; g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill();
    }
    function time(g, s) {
        D.paper(g, CARD.x, CARD.y, CARD.w, CARD.h); T(g, "Dünya saatı", X, 98, 21, INK, "left", 750); T(g, `${dateText(s.day)}, ${clockText(s.utc)} UTC`, X + W, 98, 16, RED, "right", 750);
        const m = s.map; D.drawMap(g, m); D.mapNight(g, m, s.sun); g.fillStyle = "rgba(255,255,255,.85)"; for (const c of s.clocks) { const [x, y] = m.xy(c.lat, c.lon); g.beginPath(); g.arc(x, y, 3.6, 0, TAU); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); }
        // 24 saat qurşağı: rəng — təqvim günü
        const y0 = m.y + m.h + 6, cw = m.w / 24; g.save(); g.beginPath(); g.rect(m.x, y0, m.w, 22); g.clip(); for (let z = -12; z <= 12; z++) { const x = m.x + (z + 12) * cw, t = localTime(s.day, s.utc, z); g.fillStyle = t.day !== s.day ? "#e8c06a" : "#bcd8d6"; g.fillRect(x - cw / 2, y0, cw - 1, 22); if (z % 2 !== 0) T(g, String(Math.floor(t.h + 1e-6)), x, y0 + 16, 13, INK, "center", 700); } g.restore();
        T(g, "Hər qurşaqda saat; sarı rəng qonşu təqvim günüdür", X, y0 + 40, 13, MUTED);
        const cy = y0 + 84; s.clocks.forEach((c, i) => { const x = X + 44 + i * (W - 88) / 3, t = localTime(s.day, s.utc, c.tz); clock(g, x, cy, 30, t.h, s.alt(c) < 0); T(g, c.name, x, cy + 49, 14, INK, "center", 700); T(g, clockText(t.h), x, cy + 67, 14, MUTED, "center", 700); });
        const fy = cy + 84; rule(g, fy); const f = s.flight, y1 = wrapText(g, `Uçuş: ${f.from.name} (UTC${f.from.tz >= 0 ? "+" : "−"}${Math.abs(f.from.tz)}) → ${f.to.name} (UTC${f.to.tz >= 0 ? "+" : "−"}${Math.abs(f.to.tz)}). Gediş ${dateText(f.day)}, ${clockText(f.dep)}, yol ${f.dur} saat. Təyinatda yerli tarix və saat?`, X, fy + 22, W, 14.5, INK, 19, 600);
        const by = Math.max(y1 - 4, 606); button(g, "−", X, by, 38, 36, () => s.shift(-1), {size: 20}); T(g, dateText(f.day + f.ans), X + 116, by + 24, 15, INK, "center", 750); button(g, "+", X + 194, by, 38, 36, () => s.shift(1), {size: 20}); button(g, "−", X + 246, by, 38, 36, () => s.hour(-1), {size: 20}); T(g, clockText(f.hour), X + 311, by + 24, 16, INK, "center", 750); button(g, "+", X + 338, by, 38, 36, () => s.hour(1), {size: 20});
        button(g, f.done ? "Növbəti uçuş" : "Cavabı yoxla", X, by + 44, W, 38, s.check, {primary: true});
    }

    function quiz(g, s) {
        head(g, "Tap görüm!", "Qlobusu fırladıb yerin üstünə klikləyin, sonra təsdiqləyin. Yazılar gizlədilib.");
        T(g, "Bu yer haradadır?", X, 174, 15, MUTED); T(g, s.place.name, X, 208, s.place.name.length > 19 ? 25 : 29, RED, "left", 780); rule(g, 226);
        T(g, `Ardıcıl dəqiq cavab (${QUIZ.hit} km-dən yaxın)`, X, 250, 14, MUTED);
        for (let i = 0; i < QUIZ.need; i++) { const x = X + 32 + i * 78, on = i < s.q.streak; g.fillStyle = on ? "#e0762a" : "#e6d9bb"; g.beginPath(); g.moveTo(x, 264); g.quadraticCurveTo(x + 24, 290, x + 13, 308); g.quadraticCurveTo(x, 322, x - 13, 308); g.quadraticCurveTo(x - 22, 290, x - 7, 284); g.closePath(); g.fill(); g.strokeStyle = on ? "#8f3d0c" : "#bca877"; g.lineWidth = 1.5; g.stroke(); if (on) { g.fillStyle = "#ffd873"; g.beginPath(); g.ellipse(x, 304, 6, 9, 0, 0, TAU); g.fill(); } }
        pair(g, "Xal", String(s.q.total), 350); pair(g, "Ən uzun seriya", String(s.q.best), 376); pair(g, "Cavab verilib", String(s.q.n), 402); rule(g, 420);
        if (s.result) { const r = s.result; T(g, r.ok ? "Dəqiq!" : "Yaxınlaşın", X, 452, 20, r.ok ? GREEN : "#a4550c", "left", 780); T(g, `xəta ${km(r.d)}, +${r.pts} xal`, X + W, 452, 16, INK, "right", 750); wrapText(g, s.place.fact + ".", X, 484, W, 16, INK, 23, 600); T(g, `${latText(s.place.lat)}  ${lonText(s.place.lon)}`, X, 554, 15, MUTED); button(g, "Növbəti yer", X, 638, W, 50, s.next, {primary: true, size: 17}); }
        else { wrapText(g, s.pin ? "Sancaq yerindədir. Dəqiqləşdirmək üçün başqa nöqtəyə klikləyə bilərsiniz." : "Kiçik adalar üçün qlobusu böyüdün: «+» düyməsi sol aşağıdadır.", X, 452, W, 15, INK, 22); button(g, "Təsdiqlə", X, 638, W, 50, s.submit, {primary: !!s.pin, off: !s.pin, size: 17}); }
    }
    const zone = lon => { const z = zoneOf(lon); return `UTC${z >= 0 ? "+" : "−"}${Math.abs(z)}`; };
    return {button, letter, route, time, quiz, km, zone, PAPER};
}
