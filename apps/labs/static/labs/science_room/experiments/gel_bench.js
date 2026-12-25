// DNT ekspertizası — rəsm 2: elektroforez vannası, gel (adi işıq və UB), kalibrləmə kağızı,
// cərəyan mənbəyi, transillüminator açarı və nəticə lövhəsi.
import * as M from "./gel_model.js";
export const G = {x: 110, w: 400, top: 138, k: 64, lane: 66.6};       // k — piksel / sm
export const PAPER = {x: 604, w: 252};
export const RACK = {x: 1032, y: 176, dx: 56};
export const PSU = {x: 888, y: 236, w: 284, h: 196, track: {x: 918, y: 366, w: 224}};
export const UV = {x: 888, y: 452, w: 284, h: 84};
export const FLASK = {x: 950, y: 690};
export const CARD = {x: 632, y: 132, w: 164, h: 392, dx: 180};
export const NAMES = {marker: "Marker", evidence: "Dəlil", A: "Şəxs A", B: "Şəxs B", C: "Şəxs C"};
export const COLORS = {marker: "#c78bff", evidence: "#ff7d6b", A: "#62d2a2", B: "#ffd166", C: "#6fb7ff"};
const TAU = Math.PI * 2, BOT = G.top + M.GEL.len * G.k;
export const laneAt = i => G.x + 33 + i * G.lane;
export const yOf = d => G.top + d * G.k;
export const paperX = bp => PAPER.x + 14 + (Math.log(bp / 80) / Math.log(1800 / 80)) * (PAPER.w - 28);
export const paperBp = x => 80 * Math.exp(((x - PAPER.x - 14) / (PAPER.w - 28)) * Math.log(1800 / 80));

/** Gelin bir quyusundakı zolaqların yeri: [{bp, d, k}] (sm; k — parlaqlıq). */
export function lanes(gel, kase) {
    const heat = gel.charge > 0 ? gel.heat / gel.charge : 0;
    return gel.wells.map((s, i) => {
        if (!s) return null;
        const f = M.fragments(s, kase, gel.pcr);
        return {s, smear: f.smear, bands: f.bands.map(b => ({...b, d: M.distance(b.bp, gel.pct, gel.charge, heat, M.laneX(i))})), blue: M.distance(M.DYE.blue, gel.pct, gel.charge, heat, M.laneX(i)), cyan: M.distance(M.DYE.cyan, gel.pct, gel.charge, heat, M.laneX(i))};
    });
}

export function createBench(kit, D) {
    const {draw, fx} = kit, {rgba, mix} = fx, {text, panel, shade} = D;
    let blob = null;
    function band() {
        if (blob) return blob;
        blob = document.createElement("canvas"); blob.width = 120; blob.height = 40;
        const q = blob.getContext("2d");
        for (let i = 9; i >= 0; i--) { q.fillStyle = i ? "rgba(70,255,170,.085)" : "rgba(225,255,240,.75)"; const p = i * 1.7; q.beginPath(); q.roundRect(20 - p, 15 - p, 80 + 2 * p, 10 + 2 * p, 5 + p); q.fill(); }
        return blob;
    }
    /** Zolaqlar UB işığında. Koordinatlar həmişə gel sistemindədir. */
    function glow(g, list, gel, alpha, only) {
        const sg = M.bandSigma(gel.hours, gel.charge > 0 ? gel.heat / gel.charge : 0), h = Math.max(13, sg * G.k * 5.2);
        g.globalCompositeOperation = "lighter";
        list.forEach((l, i) => {
            if (!l || (only != null && only !== i)) return;
            const x = laneAt(i);
            if (l.smear) { const s = g.createLinearGradient(0, G.top + 20, 0, BOT); s.addColorStop(0, "rgba(70,255,170,0)"); s.addColorStop(0.4, `rgba(70,255,170,${0.3 * l.smear * alpha})`); s.addColorStop(1, "rgba(70,255,170,0)"); g.fillStyle = s; g.fillRect(x - 22, G.top + 12, 44, BOT - G.top - 12); }
            for (const b of l.bands) if (b.d < M.GEL.len) { g.globalAlpha = Math.min(1, b.k * alpha * Math.min(1, 24 / h)); g.drawImage(band(), x - 32, yOf(b.d) - h / 2, 64, h); }
        });
        g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    }
    function slab(g, uv, pct) {
        const s = g.createLinearGradient(G.x, 0, G.x + G.w, 0);
        const a = (c, d) => mix(c, d, uv), op = 0.1 * pct;
        s.addColorStop(0, a(mix("#a9cbd6", "#e9f1f0", op), "#2a1550")); s.addColorStop(0.5, a(mix("#c4dee6", "#f7fbfa", op), "#3b1d70")); s.addColorStop(1, a(mix("#9fc2ce", "#e2ecec", op), "#241145"));
        g.fillStyle = s; draw.roundRect(g, G.x - 8, G.top - 44, G.w + 16, BOT - G.top + 62, 8); g.fill();
        g.strokeStyle = uv > 0.5 ? "rgba(170,130,255,.55)" : "rgba(255,255,255,.75)"; g.lineWidth = 2; g.stroke();
    }
    return {
        slab, glow,
        tank(g, uv, running, t) {
            shade(g, 310, 708, 580, 0.6, 14);
            panel(g, 50, 60, 520, 650, 22, mix("#dbe9ee", "#120a24", uv * 0.8), mix("#9fb7c1", "#0c0718", uv * 0.8));
            panel(g, 68, 78, 484, 614, 12, mix("#7fb2c6", "#150c2c", uv * 0.85), mix("#5b93aa", "#0f0820", uv * 0.85));
            for (const [y, c, s] of [[84, "#1f2937", "−"], [684, "#c0392b", "+"]]) {
                g.strokeStyle = "#e6c36a"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(80, y); g.lineTo(540, y); g.stroke();
                g.fillStyle = c; g.beginPath(); g.arc(80, y, 13, 0, TAU); g.fill(); text(g, s, 80, y + 6, 19, "#fff", "center", 800);
                if (running) for (let i = 0; i < 16; i++) { const a = (t * 1.6 + i * 0.37) % 1; g.fillStyle = `rgba(255,255,255,${0.7 * (1 - a)})`; g.beginPath(); g.arc(104 + i * 27 + Math.sin(i * 7 + t) * 4, y + (y < 200 ? 1 : -1) * a * 9, 1.5 + (i % 3), 0, TAU); g.fill(); }
            }
        },
        gel(g, gel, list, uv, o) {
            slab(g, uv, gel.pct);
            for (let i = 0; i < M.GEL.lanes; i++) {
                const x = laneAt(i), l = list[i];
                g.fillStyle = uv > 0.5 ? "#0b0418" : "rgba(40,80,95,.45)"; draw.roundRect(g, x - 24, G.top - 13, 48, 13, 3); g.fill();
                if (o.hot === i) { g.strokeStyle = "#fff"; g.lineWidth = 2; draw.roundRect(g, x - 29, G.top - 18, 58, 23, 5); g.stroke(); }
                text(g, l ? NAMES[l.s] : String(i + 1), x, G.top - 23, 13, uv > 0.5 ? "#d9c9ff" : "#173440", "center", 750);
                if (!l) continue;
                const day = 1 - uv * 0.75;
                for (const [d, c] of [[l.blue, "#2438b8"], [l.cyan, "#1aa3b5"]]) if (d < M.GEL.len) { const y = yOf(d); g.globalAlpha = day * 0.85; const q = g.createLinearGradient(0, y - 7, 0, y + 7); q.addColorStop(0, rgba(c, 0)); q.addColorStop(0.55, c); q.addColorStop(1, rgba(c, 0)); g.fillStyle = q; g.fillRect(x - 24, y - 7, 48, 14); g.globalAlpha = 1; }
            }
            if (uv > 0.02) glow(g, list, gel, uv);
            for (let cm = 0; cm <= 8; cm++) { const y = yOf(cm); g.strokeStyle = uv > 0.5 ? "rgba(217,201,255,.7)" : "rgba(23,52,64,.7)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(G.x + G.w + 8, y); g.lineTo(G.x + G.w + 18, y); g.stroke(); text(g, String(cm), G.x + G.w + 22, y + 5, 13, uv > 0.5 ? "#d9c9ff" : "#123", "left", 700); }
        },
        /** Yarımloqarifmik kağız: üfüqi — ölçü (bp), şaquli — gel ilə eyni məsafə. */
        paper(g, calib, cur, mark, hot, pct) {
            const P = PAPER, y0 = G.top, h = BOT - y0;
            g.save(); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 14; g.shadowOffsetY = 5; g.fillStyle = "#fbf6e8"; g.fillRect(P.x - 6, y0 - 62, P.w + 12, h + 104); g.restore();
            text(g, "Kalibrləmə əyrisi", P.x + 6, y0 - 38, 15, "#1f3a45", "left", 800); text(g, `aqaroza ${kit.fmt(pct, 1)} %`, P.x + P.w - 4, y0 - 38, 13, "#7a4b16", "right", 700);
            for (const bp of [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1500]) {
                const x = paperX(bp), main = [100, 200, 500, 1000].includes(bp);
                g.strokeStyle = main ? "rgba(178,94,40,.5)" : "rgba(178,94,40,.22)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke();
                if (main) text(g, String(bp), x, y0 - 8, 13, "#7a4b16", "center", 700);
            }
            for (let c = 0; c <= 16; c++) { const y = y0 + (c * h) / 16; g.strokeStyle = c % 2 ? "rgba(178,94,40,.16)" : "rgba(178,94,40,.4)"; g.beginPath(); g.moveTo(P.x, y); g.lineTo(P.x + P.w, y); g.stroke(); }
            const pts = calib.slice().sort((a, b) => a.d - b.d);
            if (pts.length > 1) { g.strokeStyle = "#1f6f8b"; g.lineWidth = 3; g.lineJoin = "round"; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(paperX(p.bp), yOf(p.d)) : g.moveTo(paperX(p.bp), yOf(p.d)))); g.stroke(); }
            for (const p of pts) { g.fillStyle = "#1f6f8b"; g.beginPath(); g.arc(paperX(p.bp), yOf(p.d), 6, 0, TAU); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); }
            if (!pts.length) { g.fillStyle = "#fbf6e8"; g.fillRect(P.x + 40, y0 + h / 2 - 34, P.w - 80, 56); text(g, "UB işığında marker", P.x + P.w / 2, y0 + h / 2 - 12, 14, "#6a5a44", "center", 650); text(g, "zolaqlarına klikləyin", P.x + P.w / 2, y0 + h / 2 + 10, 14, "#6a5a44", "center", 650); }
            // ölçü göstəricisi
            const mx = paperX(mark); if (!pts.length) g.globalAlpha = 0.25; g.strokeStyle = "#c2412d"; g.lineWidth = 2; g.beginPath(); g.moveTo(mx, pts.length ? y0 : y0 + h - 60); g.lineTo(mx, y0 + h + 6); g.stroke(); g.globalAlpha = 1;
            g.fillStyle = "#c2412d"; g.beginPath(); g.moveTo(mx, y0 + h + 2); g.lineTo(mx - 12, y0 + h + 20); g.lineTo(mx + 12, y0 + h + 20); g.closePath(); g.fill(); if (hot) { g.strokeStyle = "#1f3a45"; g.stroke(); }
            const lx = fx.clamp(mx, P.x + 38, P.x + P.w - 38); text(g, `${Math.round(mark)} bp`, lx, y0 + h + 37, 15, "#a3301f", "center", 800);
        },
        ruler(g, d, uv, hot, hit) {
            const y = yOf(d); g.strokeStyle = uv > 0.5 ? "#ffd166" : "#c2412d"; g.lineWidth = 1.8; g.setLineDash([9, 5]); g.beginPath(); g.moveTo(G.x - 8, y); g.lineTo(PAPER.x + PAPER.w, y); g.stroke(); g.setLineDash([]);
            panel(g, 556, y - 17, 38, 34, 9, hot ? "#ffe39a" : "#ffd166", "#c98f1f"); g.strokeStyle = "rgba(60,35,0,.6)"; g.lineWidth = 1.5; for (const q of [-5, 0, 5]) { g.beginPath(); g.moveTo(565, y + q); g.lineTo(585, y + q); g.stroke(); }
            if (hit) { g.strokeStyle = "#c2412d"; g.lineWidth = 3; g.beginPath(); g.arc(paperX(hit), y, 9, 0, TAU); g.stroke(); }
        },
        psu(g, o) {
            const P = PSU; shade(g, P.x + P.w / 2, P.y + P.h + 1, P.w * 1.1, 0.5, 12);
            panel(g, P.x, P.y, P.w, P.h, 16, "#35474f", "#1b272d"); g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = 1.5; g.stroke();
            text(g, "Cərəyan mənbəyi", P.x + 20, P.y + 27, 14, "#cfdde3", "left", 750);
            draw.lcd(g, P.x + 18, P.y + 40, 104, 44, `${o.V} V`, {color: "#ffd166"}); draw.lcd(g, P.x + 130, P.y + 40, 136, 44, `${o.min} dəq`, {color: "#a7f3d0"});
            const T = P.track, x = T.x + ((o.V - 40) / 160) * T.w;
            g.strokeStyle = "#0d1519"; g.lineWidth = 10; g.lineCap = "round"; g.beginPath(); g.moveTo(T.x, T.y); g.lineTo(T.x + T.w, T.y); g.stroke();
            const q = g.createLinearGradient(T.x, 0, T.x + T.w, 0); q.addColorStop(0, "#62d2a2"); q.addColorStop(0.55, "#ffd166"); q.addColorStop(1, "#ff5a45"); g.strokeStyle = q; g.lineWidth = 5; g.beginPath(); g.moveTo(T.x, T.y); g.lineTo(x, T.y); g.stroke();
            panel(g, x - 11, T.y - 18, 22, 36, 6, o.hot === "v" ? "#ffffff" : "#e9eff1", "#9fb0b8");
            panel(g, P.x + 18, P.y + 154, P.w - 36, 34, 10, o.on ? "#d9674f" : "#2f9e7a", o.on ? "#a43f2b" : "#1d7257"); if (o.hot === "run") { g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); }
            text(g, o.on ? "Cərəyanı dayandır" : "Cərəyanı ver", P.x + P.w / 2, P.y + 177, 15, "#fff", "center", 800);
            if (o.on) { g.fillStyle = "#ff5a45"; g.beginPath(); g.arc(P.x + P.w - 24, P.y + 22, 6, 0, TAU); g.fill(); }
        },
        uvBox(g, on, hot, t) {
            panel(g, UV.x, UV.y, UV.w, UV.h, 14, on ? "#4b2a91" : "#3a4a52", on ? "#24114f" : "#1d282d"); g.strokeStyle = hot ? "#fff" : "rgba(255,255,255,.2)"; g.lineWidth = hot ? 2 : 1.5; g.stroke();
            const x = UV.x + 24, y = UV.y + 28; g.fillStyle = "#0d1519"; draw.roundRect(g, x, y, 60, 28, 14); g.fill(); panel(g, x + (on ? 32 : 2), y + 2, 26, 24, 12, "#fff", on ? "#b79bff" : "#9fb0b8");
            text(g, "UB işığı (302 nm)", x + 76, UV.y + 38, 15, "#f3eefe", "left", 800); text(g, on ? "zolaqlar parlayır" : "zolaqları göstərir", x + 76, UV.y + 60, 13, on ? "#8dffcb" : "#c3d0d6", "left", 600);
        },
        flask(g, pct, hot, pour) {
            const {x, y} = FLASK; shade(g, x, y, 120, 0.5, 9);
            g.save(); g.translate(x, y); if (pour > 0) g.rotate(-0.35 * Math.sin(pour * Math.PI));
            g.beginPath(); g.moveTo(-14, -112); g.lineTo(-14, -76); g.lineTo(-48, -10); g.quadraticCurveTo(-50, 0, -40, 0); g.lineTo(40, 0); g.quadraticCurveTo(50, 0, 48, -10); g.lineTo(14, -76); g.lineTo(14, -112); g.closePath();
            g.fillStyle = "rgba(210,235,244,.22)"; g.fill(); g.save(); g.clip(); g.fillStyle = `rgba(236,246,246,${0.35 + pct * 0.17})`; g.fillRect(-60, -46, 120, 50); g.restore(); g.strokeStyle = hot ? "#ffd166" : "rgba(240,250,255,.85)"; g.lineWidth = 2; g.stroke(); g.restore();
            text(g, "Yeni gel tök", x + 66, y - 42, 16, "#fff", "left", 800); text(g, `aqaroza ${kit.fmt(pct, 1)} %`, x + 66, y - 20, 14, "#ffd166", "left", 700);
        },
        pipette(g, x, y, c) {
            g.save(); g.translate(x, y);
            g.beginPath(); g.moveTo(-1.5, 0); g.lineTo(-7, -46); g.lineTo(7, -46); g.lineTo(1.5, 0); g.closePath(); g.fillStyle = "rgba(235,246,250,.65)"; g.fill(); g.save(); g.clip(); g.fillStyle = c; g.fillRect(-8, -22, 16, 22); g.restore(); g.strokeStyle = "#fff"; g.lineWidth = 1.2; g.stroke();
            panel(g, -9, -82, 18, 38, 5, "#f3f7f8", "#aebcc3"); panel(g, -14, -168, 28, 90, 11, "#3f8fb5", "#1f4f69"); panel(g, -7, -184, 14, 18, 5, "#ffd166", "#c98f1f"); g.restore();
        },
        // ── nəticə lövhəsi ───────────────────────────────────────────────
        photo(g, gel, list, off, ready) {
            g.save(); g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 20; g.shadowOffsetY = 10; g.fillStyle = "#f7f4ec"; g.fillRect(76, 66, 468, 624); g.restore();
            g.save(); g.beginPath(); g.rect(90, 80, 440, 578); g.clip(); g.fillStyle = "#150a2c"; g.fillRect(90, 80, 440, 578);
            if (ready) {
                g.translate(0, -10); slab(g, 1, gel.pct); glow(g, list, gel, 1);
                list.forEach((l, i) => { if (l) text(g, NAMES[l.s], laneAt(i), G.top - 22, 13, "#d9c9ff", "center", 750); });
                const e = list.findIndex(l => l?.s === "evidence");
                if (e >= 0 && off != null) { const x = laneAt(e) + off; g.fillStyle = "rgba(255,125,107,.2)"; g.fillRect(x - 28, G.top - 8, 56, BOT - G.top + 12); g.strokeStyle = "#ff9c8d"; g.lineWidth = 2; g.strokeRect(x - 28, G.top - 8, 56, BOT - G.top + 12); for (const b of list[e].bands) if (b.d < 8) {
                    // dəlilin zolaqları çəhrayı oxlarla göstərilir: şəxsin öz zolaqları altından görünür
                    const y = yOf(b.d); g.fillStyle = "#ff8f7d"; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + s * 21, y); g.lineTo(x + s * 32, y - 7); g.lineTo(x + s * 32, y + 7); g.closePath(); g.fill(); }
                    g.strokeStyle = "#ff8f7d"; g.lineWidth = 1.6; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(x - 21, y + 7); g.lineTo(x + 21, y + 7); g.moveTo(x - 21, y - 7); g.lineTo(x + 21, y - 7); g.stroke(); g.setLineDash([]); } }
            } else { text(g, "Gelin şəkli hələ yoxdur", 310, 360, 18, "#d9c9ff", "center", 750); text(g, "Əvvəlcə geli işlədib UB işığını yandırın", 310, 388, 14, "#b6a4e6", "center"); }
            g.restore(); text(g, "Gel, UB işığında", 310, 680, 14, "#4a3b2a", "center", 700);
            g.fillStyle = "#c2412d"; g.beginPath(); g.arc(310, 72, 9, 0, TAU); g.fill(); g.fillStyle = "rgba(255,255,255,.6)"; g.beginPath(); g.arc(307, 69, 3, 0, TAU); g.fill();
        },
        card(g, id, i, o) {
            const x = CARD.x + i * CARD.dx, {y, w, h} = CARD, c = COLORS[id];
            g.save(); g.translate(x + w / 2, y); g.rotate([-0.012, 0.01, -0.006][i]); g.translate(-w / 2, 0);
            g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 14; g.shadowOffsetY = 7; g.fillStyle = "#fbf8f0"; g.fillRect(0, 0, w, h); g.restore();
            const bg = g.createLinearGradient(0, 12, 0, 172); bg.addColorStop(0, mix(c, "#24343c", 0.55)); bg.addColorStop(1, mix(c, "#101a1f", 0.72)); g.fillStyle = bg; g.fillRect(12, 12, w - 24, 160);
            g.save(); g.beginPath(); g.rect(12, 12, w - 24, 160); g.clip(); g.fillStyle = mix(c, "#0b1216", 0.8); g.beginPath(); g.ellipse(w / 2, 78, 27, 33, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(w / 2, 180, 60, 62, 0, 0, TAU); g.fill();
            if (i === 1) { g.beginPath(); g.ellipse(w / 2, 72, 35, 38, 0, Math.PI, TAU); g.fill(); g.fillRect(w / 2 - 35, 70, 14, 46); g.fillRect(w / 2 + 21, 70, 14, 46); } if (i === 2) { g.fillRect(w / 2 - 36, 48, 72, 8); g.fillRect(w / 2 - 25, 30, 50, 22); } g.restore();
            text(g, NAMES[id], w / 2, 202, 18, "#22313a", "center", 800); text(g, "uyğun zolaqlar", w / 2, 228, 13, "#5b6870", "center", 650);
            for (const [bx, s, k] of [[14, "−", "minus"], [w - 50, "+", "plus"]]) { panel(g, bx, 240, 36, 40, 9, o.hot === id + k ? "#dbe9ee" : "#eef2f3", "#c5d0d5"); text(g, s, bx + 18, 267, 22, "#22313a", "center", 800); }
            text(g, `${o.count}/4`, w / 2, 268, 22, "#22313a", "center", 800);
            const ok = o.solved === id; panel(g, 14, 304, w - 28, 44, 10, ok ? "#2f9e7a" : o.hot === id + "pick" ? "#e07b64" : "#c2412d", ok ? "#1d7257" : "#94301f"); text(g, ok ? "Uyğundur" : "Dəlil onundur", w / 2, 332, 15, "#fff", "center", 800);
            g.fillStyle = c; g.beginPath(); g.arc(w / 2, 2, 8, 0, TAU); g.fill(); g.restore();
            if (ok) { g.strokeStyle = "#d8432c"; g.lineWidth = 3; g.beginPath(); g.moveTo(310, 72); g.quadraticCurveTo((310 + x + w / 2) / 2, 150, x + w / 2, y + 2); g.stroke(); }
        },
        note(g, lines) {
            g.save(); g.translate(640, 560); g.rotate(-0.008); g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 10; g.shadowOffsetY = 5; g.fillStyle = "#fff3b8"; g.fillRect(0, 0, 510, 118); g.shadowColor = "transparent"; lines.forEach((l, i) => text(g, l, 18, 31 + i * 25, i ? 14 : 16, "#3b3110", "left", i ? 600 : 800)); g.restore();
        },
    };
}
