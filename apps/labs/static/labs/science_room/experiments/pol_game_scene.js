// «Etimad oyunu» səhnəsi: yuxarıda iki uydurma dövlətin paytaxtı və aralarında uçan gedişlər (göyərçin / raket, gəmi / baryer),
// sağda qazanc matrisi (xanaya basıb Neş tarazlığını işarələmək olur), aşağıda rejimə görə lövhə:
// duelin tarixçəsi, turnir cədvəli və ya populyasiyanın təkamülü.
import {GENS, STATES, STRATS, payoffs} from "./pol_game_model.js";

export const SIDE = {a: {name: "Tuncar", color: "#4f8fd6", dark: "#234a7a"}, b: {name: "Mərcanya", color: "#e58a3c", dark: "#8a4a14"}};
export const THEMES = {
    arms: {name: "Silahlanma", c: "Tərksilah", d: "Silahlan"},
    trade: {name: "Tarif", c: "Açıq ticarət", d: "Tarif qoy"},
};
const MX = {x: 820, y: 20, w: 360, h: 290, cx: 936, cy: 100, cw: 114, ch: 84};
const BOARD = {x: 20, y: 270, w: 780, h: 430};
const INK = "#16202c", GOOD = "#4fae7a", BAD = "#d9605a";
const SWAP = [0, 2, 1, 3];

/** Matrisdə basılan xana: vəziyyət indeksi (0…3) və ya −1. */
export function cellAt(p) {
    const c = Math.floor((p.x - MX.cx) / MX.cw), r = Math.floor((p.y - MX.cy) / MX.ch);
    return c >= 0 && c < 2 && r >= 0 && r < 2 ? r * 2 + c : -1;
}

export function createScene(kit) {
    const {draw, fx, fmt} = kit, {clamp, mix, rgba} = fx;
    const rr = (g, x, y, w, h, r) => draw.roundRect(g, x, y, w, h, r);
    const text = (g, s, x, y, size = 14, color = INK, align = "center", weight = 700) => { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };
    const panel = (g, b, fill = "rgba(18,28,42,.93)") => { g.fillStyle = fill; rr(g, b.x, b.y, b.w, b.h, 16); g.fill(); };

    function capital(g, x, side, mood, t, theme) {
        g.fillStyle = mix(side.dark, side.color, 0.5); g.beginPath(); g.ellipse(x, 236, 170, 30, 0, 0, 6.283); g.fill();
        g.fillStyle = "#eef2f6"; g.fillRect(x - 46, 150, 92, 78); g.fillStyle = side.color; g.beginPath(); g.moveTo(x - 56, 150); g.lineTo(x, 112); g.lineTo(x + 56, 150); g.fill();
        for (let i = 0; i < 4; i++) { g.fillStyle = "#d5dce4"; g.fillRect(x - 38 + i * 22, 160, 10, 68); }
        g.strokeStyle = "#3b4654"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 112); g.lineTo(x, 66); g.stroke();
        g.fillStyle = side.color; g.beginPath(); g.moveTo(x, 66); g.lineTo(x + 34 + 4 * Math.sin(t * 3 + x), 75); g.lineTo(x, 86); g.fill();
        // sol/sağ kənarda: silah anbarı və ya liman — əhval pisləşdikcə raketlər / baryerlər çoxalır
        const n = Math.round((1 - mood) * 5), dir = x < 400 ? -1 : 1;
        for (let i = 0; i < 5; i++) {
            const px = x + dir * (84 + i * 17), on = i < n;
            if (theme === "arms") { g.fillStyle = on ? "#c9463c" : "rgba(255,255,255,.25)"; g.beginPath(); g.moveTo(px, 190); g.lineTo(px + 5, 202); g.lineTo(px + 5, 228); g.lineTo(px - 5, 228); g.lineTo(px - 5, 202); g.fill(); }
            else { g.fillStyle = on ? "#c9463c" : "rgba(255,255,255,.25)"; g.fillRect(px - 6, 204, 12, 24); g.fillStyle = on ? "#fff" : "rgba(255,255,255,.3)"; g.fillRect(px - 6, 212, 12, 5); }
        }
        draw.tag(g, side.name, x, 48, {size: 17, bg: "rgba(255,255,255,.95)", color: side.dark, border: side.color});
    }
    function token(g, x, y, coop, theme, dir, t) {
        if (coop && theme === "arms") {                        // göyərçin
            g.fillStyle = "#fff"; g.beginPath(); g.ellipse(x, y, 15, 9, 0, 0, 6.283); g.fill(); g.beginPath(); g.arc(x + dir * 14, y - 5, 6, 0, 6.283); g.fill();
            g.beginPath(); g.moveTo(x - 4, y - 4); g.lineTo(x - dir * 8, y - 22 - 6 * Math.sin(t * 18)); g.lineTo(x + 8, y - 4); g.fill(); g.fillStyle = GOOD; g.fillRect(x + dir * 18, y - 5, dir * 9, 2.500);
        } else if (coop) {                                     // yük gəmisi
            g.fillStyle = "#fff"; g.beginPath(); g.moveTo(x - 22, y); g.lineTo(x + 22, y); g.lineTo(x + 16, y + 11); g.lineTo(x - 16, y + 11); g.fill(); g.fillStyle = GOOD; g.fillRect(x - 12, y - 11, 10, 10); g.fillStyle = "#f0c14b"; g.fillRect(x, y - 11, 10, 10);
        } else if (theme === "arms") {                         // raket
            g.fillStyle = BAD; g.beginPath(); g.moveTo(x + dir * 22, y); g.lineTo(x + dir * 8, y - 7); g.lineTo(x - dir * 16, y - 7); g.lineTo(x - dir * 16, y + 7); g.lineTo(x + dir * 8, y + 7); g.fill();
            g.fillStyle = "#ffb347"; g.beginPath(); g.moveTo(x - dir * 16, y - 5); g.lineTo(x - dir * (28 + 6 * Math.sin(t * 40)), y); g.lineTo(x - dir * 16, y + 5); g.fill();
        } else { g.fillStyle = BAD; g.fillRect(x - 5, y - 20, 10, 40); g.fillStyle = "#fff"; g.fillRect(x - 5, y - 10, 10, 6); g.fillRect(x - 5, y + 4, 10, 6); g.fillStyle = BAD; g.fillRect(x - 20, y - 22, 40, 5); }
    }
    function top(g, v, t) {
        const sk = g.createLinearGradient(0, 0, 0, 262); sk.addColorStop(0, mix("#35506e", "#8fc4ea", v.trust)); sk.addColorStop(1, mix("#7b8794", "#e8f3fb", v.trust));
        g.fillStyle = sk; rr(g, 20, 20, 780, 240, 16); g.fill();
        g.fillStyle = "#5fa3d0"; g.fillRect(376, 206, 48, 54); g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 2; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(382, 218 + i * 14 + 2 * Math.sin(t * 2 + i)); g.lineTo(418, 218 + i * 14 - 2 * Math.sin(t * 2 + i)); g.stroke(); }
        capital(g, 180, SIDE.a, v.moodA, t, v.theme); capital(g, 620, SIDE.b, v.moodB, t, v.theme);
        text(g, "Etimad", 400, 50, 15, "#fff"); g.fillStyle = "rgba(255,255,255,.3)"; rr(g, 330, 58, 140, 12, 6); g.fill(); g.fillStyle = mix(BAD, GOOD, v.trust); rr(g, 330, 58, Math.max(8, 140 * v.trust), 12, 6); g.fill();
        const a = v.anim;
        if (a) {
            const u = fx.ease.outCubic(clamp(a.t, 0, 1)), y = 150 - 26 * Math.sin(Math.PI * u);
            token(g, 240 + 130 * u, y, a.row.ca, v.theme, 1, t); token(g, 560 - 130 * u, y, a.row.cb, v.theme, -1, t);
            if (a.row.slipA) draw.tag(g, "səhv anlaşıldı", 250, 104, {size: 13, bg: "#fff3c4", color: "#7a5a00"});
            if (a.row.slipB) draw.tag(g, "səhv anlaşıldı", 550, 104, {size: 13, bg: "#fff3c4", color: "#7a5a00"});
            if (a.t > 0.9) draw.tag(g, `${a.row.ua} : ${a.row.ub}`, 400, 116, {size: 22, bg: "rgba(18,28,42,.92)", color: "#fff", border: "rgba(255,255,255,.3)"});
        }
    }
    function matrix(g, v) {
        panel(g, MX); const u = payoffs(v.game), th = THEMES[v.theme];
        text(g, v.game.name, MX.x + 18, MX.y + 30, 17, "#fff", "left"); text(g, "xanaya basın — tarazlıq nişanı (★)", MX.x + MX.w / 2, MX.y + MX.h - 8, 13, "#9fb0c3", "center", 600);
        text(g, SIDE.b.name, MX.cx + MX.cw, MX.y + 50, 14, SIDE.b.color); text(g, th.c, MX.cx + MX.cw / 2, MX.y + 72, 14, "#dfe7f0"); text(g, th.d, MX.cx + MX.cw * 1.5, MX.y + 72, 14, "#dfe7f0");
        g.save(); g.translate(MX.x + 22, MX.cy + MX.ch); g.rotate(-Math.PI / 2); text(g, SIDE.a.name, 0, 0, 14, SIDE.a.color); g.restore();
        for (let s = 0; s < 4; s++) {
            const x = MX.cx + (s & 1) * MX.cw, y = MX.cy + (s >> 1) * MX.ch, live = v.lastState === s, mark = v.marks.includes(s);
            g.fillStyle = live ? "rgba(255,255,255,.2)" : "rgba(255,255,255,.07)"; rr(g, x + 3, y + 3, MX.cw - 6, MX.ch - 6, 10); g.fill();
            g.strokeStyle = mark ? "#ffd75e" : live ? "#fff" : "rgba(255,255,255,.18)"; g.lineWidth = mark ? 4 : 2; g.stroke();
            text(g, String(u[s]), x + MX.cw / 2 - 20, y + 52, 26, SIDE.a.color, "center", 800); text(g, String(u[SWAP[s]]), x + MX.cw / 2 + 20, y + 52, 26, SIDE.b.color, "center", 800); text(g, ":", x + MX.cw / 2, y + 50, 22, "#9fb0c3");
            if (mark) text(g, "★", x + MX.cw - 20, y + 26, 18, "#ffd75e"); text(g, STATES[s], x + 22, y + 24, 12, "#9fb0c3");
        }
        text(g, th.c, MX.x + 34, MX.cy + MX.ch / 2 + 5, 13, "#dfe7f0", "left"); text(g, th.d, MX.x + 34, MX.cy + MX.ch * 1.5 + 5, 13, "#dfe7f0", "left");
    }
    function info(g, v) {
        const b = {x: 820, y: 326, w: 360, h: 374}; panel(g, b);
        if (v.mode === "league" && v.heat) {                    // 7×7 istilik xəritəsi: sətir strategiyasının sütuna qarşı qazancı
            text(g, "Kim kimdən nə qazanır", b.x + 18, b.y + 30, 16, "#fff", "left"); const n = STRATS.length, c = 38, x0 = b.x + 78, y0 = b.y + 62, lo = Math.min(...v.heat.flat()), hi = Math.max(...v.heat.flat());
            for (let i = 0; i < n; i++) {
                g.fillStyle = STRATS[i].color; g.beginPath(); g.arc(b.x + 64, y0 + i * c + c / 2, 7, 0, 6.283); g.fill(); g.beginPath(); g.arc(x0 + i * c + c / 2, y0 + n * c + 14, 7, 0, 6.283); g.fill();
                text(g, STRATS[i].short.slice(0, 5), b.x + 52, y0 + i * c + c / 2 + 5, 12, "#dfe7f0", "right");
                for (let j = 0; j < n; j++) { const k = (v.heat[i][j] - lo) / (hi - lo || 1); g.fillStyle = mix("#7a2e2a", "#3f9a5c", k); g.fillRect(x0 + j * c + 1, y0 + i * c + 1, c - 2, c - 2); text(g, fmt(v.heat[i][j], 1), x0 + j * c + c / 2, y0 + i * c + c / 2 + 5, 12, "#fff"); }
            }
            return;
        }
        text(g, v.mode === "evo" ? "Strategiyalar" : "Kim necə oynayır", b.x + 18, b.y + 30, 16, "#fff", "left");
        STRATS.forEach((s, i) => { const y = b.y + 62 + i * 44; g.fillStyle = s.color; g.beginPath(); g.arc(b.x + 28, y, 9, 0, 6.283); g.fill(); text(g, s.name, b.x + 46, y - 2, 14, "#fff", "left"); text(g, v.blurbs[s.id], b.x + 46, y + 15, 12, "#9fb0c3", "left", 600); });
    }
    function duel(g, v) {
        panel(g, BOARD); const h = v.hist, n = h.length, show = h.slice(-26), x0 = BOARD.x + 150, y0 = BOARD.y + 150;
        text(g, v.nameA, BOARD.x + 24, BOARD.y + 40, 16, SIDE.a.color, "left"); text(g, v.nameB, BOARD.x + BOARD.w - 24, BOARD.y + 40, 16, SIDE.b.color, "right");
        text(g, fmt(v.score[0], 0), BOARD.x + 300, BOARD.y + 98, 52, SIDE.a.color, "right", 800); text(g, ":", BOARD.x + 390, BOARD.y + 92, 40, "#9fb0c3"); text(g, fmt(v.score[1], 0), BOARD.x + 480, BOARD.y + 98, 52, SIDE.b.color, "left", 800);
        text(g, `${n} raund`, BOARD.x + 390, BOARD.y + 40, 15, "#dfe7f0");
        text(g, SIDE.a.name, BOARD.x + 24, y0 + 22, 14, "#dfe7f0", "left"); text(g, SIDE.b.name, BOARD.x + 24, y0 + 56, 14, "#dfe7f0", "left");
        show.forEach((r, i) => {
            const x = x0 + i * 23.500, last = i === show.length - 1 ? 1 : 0;
            for (const [k, c, slip] of [[0, r.ca, r.slipA], [1, r.cb, r.slipB]]) { g.fillStyle = c ? GOOD : BAD; rr(g, x, y0 + 4 + k * 34, 20, 26, 5); g.fill(); if (slip) text(g, "!", x + 10, y0 + 23 + k * 34, 14, "#fff"); if (last) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); } }
        });
        if (!n) text(g, "Hələ raund oynanılmayıb", BOARD.x + 390, y0 + 44, 16, "#9fb0c3");
        g.fillStyle = GOOD; rr(g, BOARD.x + 24, y0 + 92, 16, 16, 4); g.fill(); text(g, "əməkdaşlıq", BOARD.x + 46, y0 + 105, 13, "#dfe7f0", "left", 600); g.fillStyle = BAD; rr(g, BOARD.x + 150, y0 + 92, 16, 16, 4); g.fill(); text(g, "xəyanət", BOARD.x + 172, y0 + 105, 13, "#dfe7f0", "left", 600); text(g, "!  — küy gedişi dəyişdi", BOARD.x + 250, y0 + 105, 13, "#dfe7f0", "left", 600);
        // raund başına orta qazanc: oynanılan (dolu) və dəqiq gözlənilən (xətt)
        const bx = BOARD.x + 190, bw = 520, by = y0 + 150, max = Math.max(5, ...payoffs(v.game));
        [[SIDE.a, v.avg[0], v.exp?.a], [SIDE.b, v.avg[1], v.exp?.b]].forEach(([side, val, ex], i) => {
            const y = by + i * 46; text(g, "orta qazanc", BOARD.x + 24, y + 19, 13, "#9fb0c3", "left", 600); g.fillStyle = "rgba(255,255,255,.08)"; rr(g, bx, y, bw, 28, 7); g.fill();
            if (n) { g.fillStyle = side.color; rr(g, bx, y, Math.max(6, bw * clamp(val / max, 0, 1)), 28, 7); g.fill(); }
            if (ex != null) { const x = bx + bw * clamp(ex / max, 0, 1); g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x, y + 33); g.stroke(); }
            text(g, n ? fmt(val, 2) : "—", bx + bw + 14, y + 20, 16, "#fff", "left");
        });
        text(g, v.exp ? "ağ xətt — strategiyaların dəqiq gözlənilən qazancı (w və küy nəzərə alınıb)" : v.hidden ? "gizli rəqib: gedişlərindən strategiyasını tapın" : "özünüz oynayırsınız: rəqibin cavabına baxıb növbəti gedişi seçin", BOARD.x + 24, BOARD.y + BOARD.h - 18, 13, "#9fb0c3", "left", 600);
    }
    function league(g, v, t) {
        panel(g, BOARD); text(g, "Turnir: raund başına orta qazanc", BOARD.x + 24, BOARD.y + 36, 17, "#fff", "left");
        const rows = v.league || [], max = Math.max(1e-6, ...rows.map(r => r.score)), x0 = BOARD.x + 270, bw = 400;
        rows.forEach((r, i) => {
            const s = STRATS.find(q => q.id === r.id), y = BOARD.y + 62 + i * 50, w = bw * clamp((r.score / max) * clamp(v.grow, 0, 1), 0, 1);
            text(g, `${i + 1}. ${s.name}`.slice(0, 30), BOARD.x + 24, y + 24, 14, "#fff", "left"); g.fillStyle = "rgba(255,255,255,.08)"; rr(g, x0, y + 4, bw, 30, 7); g.fill(); g.fillStyle = s.color; rr(g, x0, y + 4, Math.max(6, w), 30, 7); g.fill();
            text(g, fmt(r.score, 2), x0 + bw + 14, y + 25, 16, "#fff", "left"); if (i === 0 && v.grow >= 1) text(g, "♛", x0 + w - 18, y + 27 + 2 * Math.sin(t * 4), 20, "#fff7c2");
        });
        if (!rows.length) text(g, "«Turniri keçir» basın", BOARD.x + BOARD.w / 2, BOARD.y + 220, 18, "#9fb0c3");
    }
    function evo(g, v) {
        panel(g, BOARD); text(g, "Populyasiya: strategiyaların payı", BOARD.x + 24, BOARD.y + 36, 17, "#fff", "left");
        const tr = v.trail, x0 = BOARD.x + 60, y0 = BOARD.y + 60, w = BOARD.w - 90, h = BOARD.h - 120, upto = Math.floor(clamp(v.play, 0, GENS));
        g.fillStyle = "rgba(255,255,255,.06)"; g.fillRect(x0, y0, w, h);
        if (tr) {
            const X = i => x0 + (i / GENS) * w; let base = tr.slice(0, upto + 1).map(() => 0);
            STRATS.forEach((s, k) => {
                const topY = base.map((b, i) => b + tr[i].shares[k]); g.fillStyle = s.color; g.beginPath(); g.moveTo(X(0), y0 + h - base[0] * h);
                for (let i = 0; i <= upto; i++) g.lineTo(X(i), y0 + h - topY[i] * h);
                for (let i = upto; i >= 0; i--) g.lineTo(X(i), y0 + h - base[i] * h);
                g.fill(); base = topY;
            });
            g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= upto; i++) { const y = y0 + h - tr[i].coop * h; if (i) g.lineTo(X(i), y); else g.moveTo(X(i), y); } g.stroke();
            draw.tag(g, `Əməkdaşlıq ${fmt(100 * tr[upto].coop, 0)} %`, Math.min(X(upto) + 8, x0 + w - 150), y0 + h - tr[upto].coop * h - 16, {size: 14, align: "left", bg: "rgba(255,255,255,.95)", color: INK});
        } else text(g, "«Təkamülü başlat» basın", BOARD.x + BOARD.w / 2, BOARD.y + 220, 18, "#9fb0c3");
        g.strokeStyle = rgba("#ffffff", 0.4); g.lineWidth = 1; g.strokeRect(x0, y0, w, h);
        text(g, "100 %", x0 - 8, y0 + 12, 13, "#9fb0c3", "right", 600); text(g, "0", x0 - 8, y0 + h, 13, "#9fb0c3", "right", 600); text(g, "nəsil 0", x0, y0 + h + 20, 13, "#9fb0c3", "left", 600); text(g, `nəsil ${GENS}`, x0 + w, y0 + h + 20, 13, "#9fb0c3", "right", 600);
        text(g, "ağ xətt — əməkdaşlıq edilən gedişlərin payı", x0 + w / 2, y0 + h + 42, 13, "#dfe7f0", "center", 600);
    }
    return {
        draw(g, v, t) {
            g.fillStyle = "#0e1622"; g.fillRect(0, 0, 1200, 720);
            top(g, v, t); matrix(g, v); info(g, v);
            if (v.mode === "league") league(g, v, t); else if (v.mode === "evo") evo(g, v); else duel(g, v);
        },
    };
}
