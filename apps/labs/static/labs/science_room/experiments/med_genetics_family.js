// İrsiyyət 2 — məsləhətçinin masası: qan qrupları ailəsi (genotiplərin tapılması) və X-ə ilişik əlamətdə Bayes hesabı.
import * as M from "./med_genetics_model.js";

const PAPER = {x: 34, y: 62, w: 760, h: 636}, NOTE = {x: 820, y: 62, w: 356, h: 636};
const POS = [[250, 146], [430, 146], [430, 324], [160, 324], [630, 324], [450, 508], [610, 508]];
const AG = {A: "#d9772b", B: "#3b78c2", D: "#3a9462"};
const SONS = ["Orxan", "Rauf", "Səid", "Tofiq"], WOMEN = ["Aysu", "Günel", "Sevda", "Nərmin"];
export const COHORT = 400;

export function createFamily(ctx, st, D, api) {
    const {stage, kit} = ctx, {fx} = kit, fmt = kit.fmt, F = st.family, on = () => st.mode === "family";
    let hot = "", truth = M.bloodFamily(F.seed), status = M.checkBlood(truth, F.guess), fade = [0, 1, 2, 3].map(i => (F.seen[i] ? 1 : 0));
    const sparks = stage.add(fx.createParticles({z: 60}));
    const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

    function desk(g) {
        D.layer(g, "desk", 1200, 720, q => {
            const r = D.noise(33), b = q.createLinearGradient(0, 0, 0, 720); b.addColorStop(0, "#7d5637"); b.addColorStop(1, "#573822"); q.fillStyle = b; q.fillRect(0, 0, 1200, 720);
            for (let i = 0; i < 260; i++) { q.strokeStyle = `rgba(${r() > 0.5 ? "255,220,170" : "40,18,4"},${0.03 + r() * 0.07})`; q.lineWidth = 1 + r() * 2; const x = r() * 1200, y = r() * 720; q.beginPath(); q.moveTo(x, y); q.bezierCurveTo(x + 90, y + r() * 10 - 5, x + 180, y + r() * 10 - 5, x + 260 + r() * 200, y); q.stroke(); }
            for (const [p, c1, c2, a] of [[PAPER, "#fffdf6", "#f4ecd9", -0.004], [NOTE, "#fdf7e6", "#efe2c2", 0.004]]) {
                q.save(); q.translate(p.x + p.w / 2, p.y + p.h / 2); q.rotate(a); q.fillStyle = "rgba(20,8,0,.3)"; q.fillRect(-p.w / 2 + 6, -p.h / 2 + 9, p.w, p.h); D.panel(q, -p.w / 2, -p.h / 2, p.w, p.h, 3, c1, c2);
                q.fillStyle = "rgba(120,90,40,.05)"; for (let i = 0; i < 300; i++) q.fillRect(-p.w / 2 + r() * p.w, -p.h / 2 + r() * p.h, 1 + r() * 3, 1); q.restore();
            }
            const l = q.createRadialGradient(520, 160, 60, 560, 320, 820); l.addColorStop(0, "rgba(255,236,190,.22)"); l.addColorStop(0.5, "rgba(255,236,190,0)"); l.addColorStop(1, "rgba(24,8,0,.42)"); q.fillStyle = l; q.fillRect(0, 0, 1200, 720);
            q.strokeStyle = "#a9b1b6"; q.lineWidth = 4; for (const x of [90, 1140]) { q.beginPath(); q.roundRect(x, 52, 14, 44, 7); q.stroke(); }
        });
    }
    /** Şəcərə simvolu: kişi — kvadrat, qadın — dairə (beynəlxalq işarələr). */
    function symbol(g, x, y, m, o = {}) {
        const r = o.r ?? 23; g.beginPath(); if (m) g.rect(x - r, y - r, r * 2, r * 2); else g.arc(x, y, r + 1, 0, 6.283);
        g.fillStyle = o.fill ?? "#ffffff"; g.fill(); g.lineWidth = o.sel ? 4 : 2.5; g.strokeStyle = o.sel ? "#c2571f" : "#33424b"; g.stroke();
        if (o.dot) { g.fillStyle = "#33424b"; g.beginPath(); g.arc(x, y, 6, 0, 6.283); g.fill(); }
    }
    const line = (g, ...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };

    // ── qan qrupları ─────────────────────────────────────────────────
    const chip = (i, k) => ({x: POS[i][0] + (k ? 2 : -52), y: POS[i][1] + 50, w: 50, h: 34});
    function cycle(i, k) {
        const list = ["", ...(k ? M.RH : M.ABO)], key = k ? "rh" : "abo"; F.sel = i; setGuess(i, key, list[(list.indexOf(F.guess[i][key]) + 1) % list.length]);
    }
    function setGuess(i, key, v) {
        F.guess[i][key] = v; status = M.checkBlood(truth, F.guess); ctx.sound?.play("tick", {pitch: 0.8 + i * 0.08}); syncPanel(); ctx.changed(); ctx.hint("");
        if (!F.solved && status.every(s => s === "ok")) {
            F.solved = true; api.log(["Qan qrupları ailəsi", F.guess.map((q, j) => `${M.PEOPLE[j].name} ${q.abo}${q.rh}`).join(", "), "7 nəfər", "hamısı uyğundur"]);
            api.win("blood", "Hamısı uyğundur. Uşağın qrupu valideynin gizli allelini açdı.");
            POS.forEach(([x, y]) => sparks.emit({x, y, count: 6, kind: "dot", spread: 6.283, speed: 80, life: 0.8, size: 3, color: "#e2a13a"}));
        }
    }
    function blood(g) {
        D.text(g, "Ailə vərəqi: qan qrupları", PAPER.x + 90, PAPER.y + 28, 16, "#6a4a20", "left", 750);
        g.strokeStyle = "#33424b"; g.lineWidth = 2.5;
        const [a, b, c, d, e, f, h] = POS;
        line(g, a, b); line(g, [340, a[1]], [340, 264]); line(g, [d[0], d[1]], [d[0], 264], [c[0], 264], [c[0], c[1]]);
        line(g, c, e); line(g, [530, c[1]], [530, 452]); line(g, f, [f[0], 452], [h[0], 452], h);
        POS.forEach(([x, y], i) => {
            const q = M.PEOPLE[i], t = truth[i], s = status[i], abo = M.aboType(t.abo), hotP = hot.startsWith(i + ":");
            symbol(g, x, y, q.m, {sel: F.sel === i, fill: hotP ? "#fff3dc" : "#fff"}); D.text(g, abo + M.rhType(t.rh), x, y + 6, 17, "#a32a22", "center", 800);
            const side = i === 3 || i === 0 ? -1 : 1; D.text(g, q.name, x + side * 32, y - 8, 15, "#33424b", side < 0 ? "right" : "left", 750);
            for (const k of [0, 1]) {
                const v = k ? F.guess[i].rh : F.guess[i].abo, r = chip(i, k), bad = s === "type" && v && (k ? M.rhType(v) !== M.rhType(t.rh) : M.aboType(v) !== abo) || s === "parents";
                D.panel(g, r.x, r.y, r.w, r.h, 7, bad ? "#ffe2da" : v ? "#eef7ea" : "#fffaf0", bad ? "#f8c3b6" : v ? "#d6ebcd" : "#f0e4ca"); g.strokeStyle = hot === `${i}:${k}` ? "#c2571f" : bad ? "#b83c26" : v ? "#5c9a63" : "#bda877"; g.lineWidth = hot === `${i}:${k}` ? 2.5 : 1.5; g.stroke();
                D.text(g, v || (k ? "Rh ?" : "AB0 ?"), r.x + r.w / 2, r.y + 23, v ? 16 : 13, v ? "#22313a" : "#6d5a33", "center", 750);
            }
            if (s === "ok" || s === "parents") { const cx = x + 64, cy = y + 67; g.strokeStyle = s === "ok" ? "#2f8a4c" : "#b83c26"; g.lineWidth = 3.5; g.lineCap = "round"; if (s === "ok") line(g, [cx - 6, cy], [cx - 1, cy + 6], [cx + 8, cy - 7]); else { line(g, [cx - 5, cy - 5], [cx + 6, cy + 6]); line(g, [cx + 6, cy - 5], [cx - 5, cy + 6]); } }
        });
        D.text(g, "Kvadrat: kişi, dairə: qadın. Qruplar: O = I, A = II, B = III, AB = IV", PAPER.x + PAPER.w / 2, PAPER.y + PAPER.h - 16, 14, "#6b5b3d", "center", 600);
        cell(g);
    }
    function cell(g) {
        const i = F.sel, q = F.guess[i], t = truth[i], cx = NOTE.x + NOTE.w / 2, cy = NOTE.y + 190, R = 92, T = stage.time;
        D.text(g, `${M.PEOPLE[i].name}: eritrositin səthi`, cx, NOTE.y + 34, 16, "#6a4a20", "center", 750);
        const p = g.createRadialGradient(cx - 14, cy - 18, 10, cx, cy, R + 4); p.addColorStop(0, "#b9382f"); p.addColorStop(0.45, "#cf4a3d"); p.addColorStop(0.8, "#e0675a"); p.addColorStop(1, "#a82c26"); g.fillStyle = p; g.beginPath(); g.arc(cx, cy, R + Math.sin(T * 1.6) * 1.5, 0, 6.283); g.fill();
        const has = []; if (q.abo) { if (q.abo.includes("A")) has.push("A"); if (q.abo.includes("B")) has.push("B"); } if (q.rh && q.rh !== "dd") has.push("D");
        for (let k = 0; k < 24 && has.length; k++) {
            const kind = has[k % has.length], a = (k / 24) * 6.283 + Math.sin(T + k) * 0.02; g.save(); g.translate(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.rotate(a + 1.571);
            g.strokeStyle = "#7a2a22"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -14); g.stroke(); g.fillStyle = AG[kind]; g.beginPath(); if (kind === "A") { g.moveTo(-8, -12); g.lineTo(8, -12); g.lineTo(0, -27); } else if (kind === "B") g.arc(0, -20, 8, 0, 6.283); else g.rect(-7, -27, 14, 14); g.fill(); g.restore();
        }
        D.text(g, q.abo || q.rh ? `${q.abo || "?"} ${q.rh || "?"}` : "?", cx, cy + 9, 26, "#fff", "center", 800);
        let y = NOTE.y + 340; const row = (k, s) => { g.fillStyle = AG[k]; g.beginPath(); const x = NOTE.x + 40; if (k === "A") { g.moveTo(x - 8, y + 3); g.lineTo(x + 8, y + 3); g.lineTo(x, y - 13); } else if (k === "B") g.arc(x, y - 5, 8, 0, 6.283); else g.rect(x - 7, y - 12, 14, 14); g.fill(); D.text(g, s, NOTE.x + 60, y, 14, "#33424b", "left", 650); y += 27; };
        row("A", "A antigeni: A alleli varsa"); row("B", "B antigeni: B alleli varsa"); row("D", "D antigeni (Rh+): D alleli varsa");
        D.text(g, "O alleli antigen yaratmır, resessivdir.", NOTE.x + 30, y + 2, 14, "#33424b", "left", 650); y += 40;
        const s = status[i], own = M.aboType(t.abo) + M.rhType(t.rh);
        const L = s === "type" ? ["Genotip bu nəfərin qrupuna uyğun gəlmir.", `Analizdə qrup ${own}.`] : s === "parents" ? ["Bu genotip göstərilən valideynlərdən", "keçə bilməz. Hansısa genotipi dəyişin."] : s === "ok" ? ["Uyğundur: qrup da, valideynlər də."] : ["Hər nəfərin altındakı xanalara", "klikləyib genotipi seçin.", "Uşaqların qrupu valideynlərin", "gizli allelini açır."];
        L.forEach((v, k) => D.text(g, v, NOTE.x + 30, y + 14 + k * 23, 15, s === "ok" ? "#24713d" : s ? "#a32a22" : "#5a4320", "left", 700));
        D.text(g, `Uyğun gələn: ${status.filter(v => v === "ok").length} / 7`, NOTE.x + 30, NOTE.y + NOTE.h - 26, 16, "#22313a", "left", 800);
    }

    // ── Bayes ────────────────────────────────────────────────────────
    const kid = i => { const n = F.sons; return [440 + (i - (n - 1) / 2) * 120, 586]; };
    const seen = () => F.seen.slice(0, F.sons).filter(Boolean).length;
    const woman = () => WOMEN[F.case % WOMEN.length];
    const SC = {x: NOTE.x + 28, w: NOTE.w - 56, y: [NOTE.y + 424, NOTE.y + 510]}, CHECK = {x: NOTE.x + 28, y: NOTE.y + 574, w: NOTE.w - 56, h: 44}, MAX = [100, 50];
    function look(i) { if (F.seen[i]) return; F.seen[i] = true; ctx.sound?.play("whoosh", {volume: 0.4}); const c = M.carrier(seen()); ctx.hint(seen() < F.sons ? "Daşıyıcıların yarısında bu oğul əlamətli olardı: onlar çıxdı." : "Qalan qadınların neçə faizi daşıyıcıdır? Şkalada göstərin."); ctx.announce(`${Math.round(c.yes * 2 * COHORT)} daşıyıcı, ${COHORT} daşıyıcı olmayan qalıb`); ctx.changed(); syncPanel(); }
    function check() {
        if (seen() < F.sons) { ctx.toast("Əvvəlcə bütün sağlam oğulları nəzərə alın: hər birinə klikləyin.", {kind: "warn"}); return; }
        const c = M.carrier(F.sons), a = Math.abs(F.ans[0] - c.post * 100) <= 1.01, b = Math.abs(F.ans[1] - c.son * 100) <= 1.01;
        api.log([`X-ə ilişik əlamət, ${F.sons} sağlam oğul`, `P(daşıyıcı) = ${fmt(F.ans[0], 1)} %`, `P(növbəti oğulda) = ${fmt(F.ans[1], 1)} %`, a && b ? "düzdür" : "dəqiq deyil"]);
        if (a && b) { F.done = true; api.win("carrier", `Düzdür: 1/2-dən ${fmt(c.post * 100, 1)} %-ə düşdü. Şübhə azalır, amma sıfır olmur.`); }
        else { ctx.sound?.play("error"); ctx.toast(a ? "Birinci cavab düzdür. İkincisi: daşıyıcı anadan oğula əlamət 1/2 ehtimalla keçir." : "Hələ düz deyil. Qalan daşıyıcıların sayını qalan bütün qadınların sayına bölün.", {kind: "warn"}); }
        ctx.changed();
    }
    function bayes(g) {
        D.text(g, "Ailə vərəqi: qırmızı-yaşıl rəngləri fərqli görmə", PAPER.x + 90, PAPER.y + 28, 16, "#6a4a20", "left", 750);
        const G1 = [[330, 150], [500, 150]], G2 = [[415, 288], [585, 288]], G3 = [[500, 428], [340, 428]], full = "#3f5b78"; g.strokeStyle = "#33424b"; g.lineWidth = 2.5;
        line(g, ...G1); line(g, [415, 150], G2[0]); line(g, ...G2); line(g, [500, 288], G3[0]); line(g, ...G3); line(g, [420, 428], [420, 510]);
        const n = F.sons; line(g, [Math.min(420, kid(0)[0]), 510], [Math.max(420, kid(n - 1)[0]), 510]); for (let i = 0; i < n; i++) line(g, [kid(i)[0], 510], kid(i));
        symbol(g, ...G1[0], true, {fill: full}); symbol(g, ...G1[1], false); symbol(g, ...G2[0], false, {dot: true}); symbol(g, ...G2[1], true); symbol(g, ...G3[0], false, {sel: true}); symbol(g, ...G3[1], true);
        D.text(g, "?", G3[0][0], G3[0][1] + 9, 25, "#c2571f", "center", 800);
        D.text(g, "Baba: əlamətli", 294, 146, 15, "#33424b", "right", 700); D.text(g, "XᵃY", 294, 168, 15, "#6b5b3d", "right", 700); D.text(g, "Nənə", 536, 156, 15, "#33424b", "left", 700);
        D.text(g, "Ana: dəqiq daşıyıcı", 379, 284, 15, "#33424b", "right", 700); D.text(g, "XᴬXᵃ", 379, 306, 15, "#6b5b3d", "right", 700); D.text(g, "Ata XᴬY", 620, 294, 15, "#33424b", "left", 700);
        D.text(g, woman(), 538, 425, 17, "#a8481a", "left", 800); D.text(g, "ilkin ehtimal 1/2", 538, 448, 14, "#6b5b3d", "left", 650); D.text(g, "Əri XᴬY", 304, 434, 15, "#33424b", "right", 700);
        for (let i = 0; i < n; i++) { const [x, y] = kid(i), s = F.seen[i], k = (Math.sin(stage.time * 4 + i) + 1) / 2; if (!s) { g.strokeStyle = `rgba(194,87,31,${0.3 + k * 0.6})`; g.lineWidth = 3; g.setLineDash([6, 6]); g.strokeRect(x - 33, y - 33, 66, 66); g.setLineDash([]); } symbol(g, x, y, true, {fill: s ? "#dff0d8" : hot === "s" + i ? "#fff3dc" : "#fff"}); if (s) { g.strokeStyle = "#2f8a4c"; g.lineWidth = 4; g.lineCap = "round"; line(g, [x - 9, y], [x - 2, y + 8], [x + 11, y - 9]); } D.text(g, SONS[i], x, y + 52, 15, "#33424b", "center", 700); }
        D.text(g, "Oğulların heç birində əlamət yoxdur. Klikləyib nəzərə alın.", PAPER.x + PAPER.w / 2, PAPER.y + PAPER.h - 20, 14, "#6b5b3d", "center", 600);
        // təsəvvür olunan 800 qadın
        D.text(g, "Belə 800 qadın təsəvvür edin", NOTE.x + NOTE.w / 2, NOTE.y + 34, 16, "#6a4a20", "center", 750);
        for (const side of [0, 1]) {
            const x0 = NOTE.x + 24 + side * 160, y0 = NOTE.y + 78; D.text(g, side ? "Daşıyıcı deyil" : "Daşıyıcıdır", x0 + 74, y0 - 14, 14, side ? "#2f6d4b" : "#a8481a", "center", 750);
            for (let k = 0; k < COHORT; k++) {
                let a = 1; if (!side) for (let s = 0; s < n; s++) if (((k * 7 + 3) % 16 >> s) & 1) a = Math.min(a, 1 - fade[s]);
                if (a < 0.02) { g.fillStyle = "rgba(120,90,50,.13)"; } else g.fillStyle = side ? "#5aa377" : `rgba(214,106,50,${0.13 + 0.87 * a})`;
                g.beginPath(); g.arc(x0 + 4 + (k % 20) * 7.4, y0 + 4 + Math.floor(k / 20) * 11, 2.9, 0, 6.283); g.fill();
            }
        }
        const left = Math.round(M.carrier(seen()).yes * 2 * COHORT); D.text(g, `${left} qalıb`, NOTE.x + 98, NOTE.y + 326, 18, "#a8481a", "center", 800); D.text(g, `${COHORT} qalıb`, NOTE.x + 258, NOTE.y + 326, 18, "#2f6d4b", "center", 800);
        D.text(g, "P(daşıyıcı) = daşıyıcılar / bütün qalanlar", NOTE.x + NOTE.w / 2, NOTE.y + 354, 14, "#33424b", "center", 700);
        ["Daşıyıcı olma ehtimalı", "Növbəti oğulda əlamət ehtimalı"].forEach((s, i) => {
            const y = SC.y[i], X = SC.x + (F.ans[i] / MAX[i]) * SC.w; D.text(g, s, SC.x, y - 24, 14, "#33424b", "left", 700); D.text(g, `${fmt(F.ans[i], 1)} %`, SC.x + SC.w, y - 24, 16, "#a8481a", "right", 800);
            g.fillStyle = "#d9c79d"; D.roundRect(g, SC.x, y - 4, SC.w, 8, 4); g.fill(); g.fillStyle = "#d66a32"; D.roundRect(g, SC.x, y - 4, Math.max(4, X - SC.x), 8, 4); g.fill();
            g.fillStyle = hot === "a" + i ? "#fff3dc" : "#fff"; g.beginPath(); g.arc(X, y, 13, 0, 6.283); g.fill(); g.strokeStyle = "#a8481a"; g.lineWidth = 3; g.stroke();
        });
        D.button(g, CHECK, F.done ? "Cavab düzdür" : "Yoxla", {on: F.done, hot: hot === "check", size: 16});
    }

    // ── ümumi ────────────────────────────────────────────────────────
    const TABS = [["blood", "Qan qrupları"], ["bayes", "Daşıyıcılıq"]], tab = i => ({x: PAPER.x + 500 + i * 126, y: PAPER.y + 10, w: 120, h: 34});
    stage.on("background", g => { if (!on()) return; desk(g); if (F.file === "blood") blood(g); else bayes(g); TABS.forEach(([id, s], i) => D.button(g, tab(i), s, {on: F.file === id, hot: hot === "t" + i})); });
    stage.on("update", dt => { if (on() && dt) for (let i = 0; i < 4; i++) fade[i] = F.seen[i] ? Math.min(1, fade[i] + dt * 1.6) : 0; });
    stage.add({z: 20, cursor: "pointer",
        hit(p) {
            hot = ""; if (!on()) return false; TABS.forEach((_, i) => { if (inside(p, tab(i))) hot = "t" + i; });
            if (F.file === "blood") POS.forEach(([x, y], i) => { if (Math.hypot(p.x - x, p.y - y) < 30) hot = i + ":p"; for (const k of [0, 1]) if (inside(p, chip(i, k))) hot = `${i}:${k}`; });
            else { for (let i = 0; i < F.sons; i++) { const [x, y] = kid(i); if (Math.abs(p.x - x) < 34 && Math.abs(p.y - y) < 34) hot = "s" + i; } if (inside(p, CHECK)) hot = "check"; for (const i of [0, 1]) if (Math.abs(p.y - SC.y[i]) < 20 && p.x > SC.x - 16 && p.x < SC.x + SC.w + 16) hot = "a" + i; }
            return !!hot;
        },
        onPointerDown(p) {
            const h = hot; if (h[0] !== "a") return {up: () => press(h)};
            const i = Number(h[1]), put = q => { F.ans[i] = Math.round(fx.clamp((q.x - SC.x) / SC.w, 0, 1) * MAX[i] * 10) / 10; F.done = false; ansS[i].set(F.ans[i]); }; put(p); return {move(q) { hot = h; put(q); }, up: () => ctx.changed()};
        },
    });
    function press(h) {
        if (h[0] === "t") setFile(TABS[Number(h[1])][0]); else if (h === "check") check(); else if (h[0] === "s") look(Number(h[1]));
        else if (h.includes(":")) { const [i, k] = h.split(":"); if (k === "p") { F.sel = Number(i); syncPanel(); } else cycle(Number(i), Number(k)); }
    }
    function setFile(v) { F.file = v; syncPanel(); hint(); ctx.changed(); }
    const hint = () => ctx.hint(F.file === "blood" ? "Xanalara klikləyib hər nəfərin genotipini tapın." : `${woman()} daşıyıcıdırmı? Sağlam oğullara bir-bir klikləyin.`);

    const S = ctx.side.section("Ailə işi");
    const fileC = S.chips({options: TABS.map(([value, label]) => ({value, label})), value: F.file, onChange: setFile});
    const B = S.section(""), who = B.chips({label: "Kim", options: M.PEOPLE.map((q, i) => ({value: i, label: q.name})), value: F.sel, onChange: v => { F.sel = v; syncPanel(); }});
    const aC = B.chips({label: "AB0 genotipi", options: M.ABO.map(v => ({value: v, label: v})), value: "", onChange: v => setGuess(F.sel, "abo", v)}), rC = B.chips({label: "Rezus genotipi", options: M.RH.map(v => ({value: v, label: v})), value: "", onChange: v => setGuess(F.sel, "rh", v)});
    const Y = S.section(""); const next = Y.button({label: "Növbəti oğulu nəzərə al", onClick: () => { const i = F.seen.slice(0, F.sons).findIndex(v => !v); if (i >= 0) look(i); }});
    const ansS = ["Daşıyıcı olma ehtimalı", "Növbəti oğulda əlamət"].map((label, i) => Y.slider({label, min: 0, max: MAX[i], step: 0.1, value: F.ans[i], unit: "%", digits: 1, onInput: v => { F.ans[i] = Math.round(v * 10) / 10; F.done = false; }, onChange: () => ctx.changed()}));
    Y.button({label: "Yoxla", kind: "primary", onClick: check});
    S.button({label: "Yeni ailə", onClick: () => { if (F.file === "blood") { F.seed = 1 + Math.floor(Math.random() * 1e6); F.guess = blank(); F.solved = false; truth = M.bloodFamily(F.seed); status = M.checkBlood(truth, F.guess); } else { F.sons = 1 + Math.floor(Math.random() * 4); F.case++; F.seen = [false, false, false, false]; F.ans = [50, 25]; F.done = false; } sync(); hint(); ctx.changed(); }});
    function syncPanel() { fileC.set(F.file); B.host.hidden = F.file !== "blood"; Y.host.hidden = F.file !== "bayes"; who.set(F.sel); aC.set(F.guess[F.sel].abo); rC.set(F.guess[F.sel].rh); next.disable(seen() >= F.sons); }
    function sync() { truth = M.bloodFamily(F.seed); status = M.checkBlood(truth, F.guess); fade = F.seen.map(v => (v ? 1 : 0)); ansS.forEach((s, i) => s.set(F.ans[i])); syncPanel(); }
    return {
        sections: [S.host], sync, reset: sync, hint,
        read(r) { const c = M.carrier(seen()); r.set("ok", `${status.filter(v => v === "ok").length} / 7`); r.set("sons", `${seen()} / ${F.sons}`); r.set("left", Math.round(c.yes * 2 * COHORT)); r.set("all", Math.round((c.yes + c.no) * 2 * COHORT)); },
    };
}
export const blank = () => M.PEOPLE.map(() => ({abo: "", rh: ""}));
