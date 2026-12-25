// İrsiyyət 1 — istixana: fırça ilə tozlandırma, paxla, toxumların sayılması, Pennet cədvəli və xi-kvadrat lövhəsi.
import * as M from "./med_genetics_model.js";
import {CLASS2, CLASS4, DAD, JAR, MOM, SLATE, TRAY} from "./med_genetics_draw.js";

const LAB_NAMES = [["mono", "Bir əlamət"], ["di", "İki əlamət"], ["mystery", "Naməlum bitki"]];
export const YIELDS = [8, 40, 160], MAX_SEEDS = 4000;

export function createGarden(ctx, st, D, api) {
    const {stage, kit} = ctx, {fx} = kit, fmt = kit.fmt;
    const G = st.garden, on = () => st.mode === "garden";
    let rand = M.rng(Math.floor(Math.random() * 1e9)), act = null, shown = G.counts.slice(), hot = "", piles = 0;
    const flights = [], bees = [0, 1, 2].map(i => ({p: i * 2.1, x: 200, y: 200}));

    const classes = () => M.LABS[G.lab].classes, name = i => (classes() === 2 ? CLASS2[i] : CLASS4[i].join(", "));
    const mother = () => (G.mom === "?" ? G.secret : G.mom), total = a => a.reduce((x, y) => x + y, 0);
    const ratio = () => M.HYPOS[G.lab].find(h => h[0] === G.hypo)[1];
    const test = () => M.chiTest(shown, ratio());
    const trait = i => (classes() === 2 ? [0, 2][i] : i);

    // ── fırça ────────────────────────────────────────────────────────
    const HOME = {x: JAR.x, y: JAR.y - 12};
    const near = (p, q, r) => Math.hypot(p.x - q.fx, p.y - q.fy) < r;
    const brush = stage.add({
        x: HOME.x, y: HOME.y, z: 30, load: 0, cursor: "grab", draggable: true,
        hit(p) { return on() && !act && Math.abs(p.x - this.x) < 24 && p.y > this.y - 175 && p.y < this.y + 14; },
        update() { this.inert = !on() || !!act; },
        onDrag() {
            const tip = {x: this.x, y: this.y};
            if (!this.load && near(tip, DAD, 56)) { this.load = 1; ctx.sound?.play("tick"); dust(DAD.fx + 30, DAD.fy, 16); ctx.hint("Fırça tozcuqla doldu. İndi ananın çiçəyinə toxundurun."); }
            else if (this.load && near(tip, MOM, 56)) { this.load = 0; pollinate(); }
        },
        onDrop() { return false; },
        draw(g, s, o) { if (!on()) return; D.brush(g, this.x, this.y, this.load, o.dragging ? 0.42 : 0.12, o.dragging); if (!o.dragging && !act && !total(G.counts)) { const k = (Math.sin(stage.time * 4) + 1) / 2; g.strokeStyle = `rgba(190,90,50,${0.35 + k * 0.5})`; g.lineWidth = 3; g.setLineDash([7, 7]); g.beginPath(); g.ellipse(this.x + 9, this.y - 72, 34, 92, 0.1, 0, 6.283); g.stroke(); g.setLineDash([]); } },
    });
    const sparks = stage.add(fx.createParticles({z: 60}));
    const dust = (x, y, n) => sparks.emit({x, y, count: n, kind: "dot", spread: 6.283, speed: 60, life: 0.9, size: 2.6, color: "#f2b62a", gravity: 50, drag: 1.5});

    function pollinate(quiet) {
        if (act) { if (!quiet) ctx.toast("Paxla hələ yetişir."); return; }
        if (total(G.counts) + G.yield > MAX_SEEDS) { ctx.toast("Qutu doludur. «Qutunu boşalt» düyməsini basın.", {kind: "warn"}); return; }
        const seeds = M.cross(mother(), G.dad, G.yield, rand), kinds = seeds.map(M.phenotype);
        for (const k of kinds) G.counts[k]++;
        act = {t: 0, kinds, sent: 0}; dust(MOM.fx - 30, MOM.fy, 22); ctx.sound?.play("pop", {volume: 0.6}); ctx.hint(""); ctx.changed();
    }
    const podAt = {x: MOM.fx - 18, y: MOM.fy + 34};
    function slot(k, i, n) {                                          // yığındakı i-ci toxumun yeri
        const w = TRAY.w - 20, cw = w / classes(), r = radius(n), cols = Math.floor((cw - 18) / (r * 2)), row = Math.floor(i / cols), c = i % cols;
        return {x: TRAY.x + 10 + k * cw + 9 + r + c * r * 2 + (row % 2 ? r * 0.5 : 0), y: TRAY.y + TRAY.h - 98 - r - row * r * 1.82, r};
    }
    const radius = n => { const w = (TRAY.w - 20) / classes() - 18; for (const r of [9, 7.5, 6, 5, 4, 3.2, 2.6, 2]) if (Math.floor(w / (r * 2)) * Math.floor(172 / (r * 1.82)) >= n) return r; return 1.6; };

    stage.on("update", dt => {
        if (!on() || !dt) return;
        bees.forEach((b, i) => { b.p += dt * (0.5 + i * 0.13); b.x = 300 + Math.sin(b.p * 1.3 + i) * (190 + i * 30); b.y = 190 + Math.sin(b.p * 2.1 + i * 2) * 70 + Math.sin(stage.time * 9 + i) * 4; });
        if (act) {
            act.t += dt;
            const n = act.kinds.length, show = Math.min(n, 48);
            while (act.t > 1.5 && act.sent < show && act.sent < (act.t - 1.5) * 44) {
                const a = Math.round((act.sent * n) / show), b = Math.round(((act.sent + 1) * n) / show), k = act.kinds[a];
                flights.push({k, part: act.kinds.slice(a, b), t: 0, x0: podAt.x + 40 + (act.sent % 7) * 11, y0: podAt.y + 34, h: 70 + (act.sent * 37) % 60}); act.sent++;
            }
            if (act.sent >= show && !flights.length && act.t > 1.6) { act = null; finish(); }
        }
        for (let i = flights.length - 1; i >= 0; i--) { const f = flights[i]; f.t += dt / 0.7; if (f.t >= 1) { for (const k of f.part) shown[k]++; flights.splice(i, 1); piles++; if (piles % 4 === 0) ctx.sound?.play("tick", {volume: 0.3, pitch: 1 + f.k * 0.15}); } }
    });
    function finish() {
        const n = total(shown), t = test(); chart.add("x", n, Math.min(t.x, 30)); chart.guides([{y: t.crit, color: "#dc2626"}]);
        ctx.announce(`${n} toxum sayıldı: ` + shown.map((c, i) => `${name(i)} ${c}`).join("; "));
        if (n < 40) ctx.hint(`${n} toxum azdır: nisbət təsadüfən çox dəyişir. Təkrar tozlandırın.`);
        else if (G.lab === "mystery") ctx.hint("Hansı toxumlar göründü? Lövhədə ananın genotipini seçin.");
        else if (n < 200) ctx.hint("Lövhədə fərziyyəni seçin, sonra «Jurnala yaz» düyməsini basın.");
    }
    function log() {
        const n = total(shown); if (act) { ctx.toast("Toxumlar hələ sayılır."); return; }
        if (!n) { ctx.toast("Əvvəlcə bitkiləri tozlandırın.", {kind: "warn"}); return; }
        if (G.lab === "mystery") { ctx.toast("Naməlum bitkidə cavabı lövhədən seçin: nəticə jurnala özü yazılacaq."); return; }
        const t = test(), verdict = t.small ? "toxum azdır" : t.reject ? "rədd olunur" : "uyğundur";
        api.log([`${G.mom} × ${G.dad}`, `${n} toxum: ${shown.join(" : ")}`, `${G.hypo}, χ² = ${Number.isFinite(t.x) ? fmt(t.x, 2) : "∞"}, p ${pText(t.p)}`, verdict]);
        G.tests.push({lab: G.lab, x: `${G.mom}${G.dad}`, h: G.hypo, n, ok: t.ok, reject: t.reject && !t.small}); if (G.tests.length > 40) G.tests.shift();
        const self = q => q.lab === G.lab && q.x === (G.lab === "mono" ? "YyYy" : "YyRrYyRr");
        const runs = G.tests.filter(self);
        if (G.lab === "mono" && runs.some(q => q.n >= 200 && q.h === "3:1" && q.ok)) api.win("mono", "3:1 rədd olunmadı: yaşıl alleli Yy bitkilərində gizli qalıb.");
        else if (G.lab === "di" && runs.some(q => q.n >= 320 && q.h === "9:3:3:1" && q.ok) && runs.some(q => q.n >= 320 && q.h === "1:1:1:1" && q.reject)) api.win("dihybrid", "9:3:3:1 qalır, 1:1:1:1 düşür: iki gen sərbəst paylanır.");
        else if (t.reject && M.LABS[G.lab].start.join("") === `${G.mom}${G.dad}` && G.hypo === M.HYPOS[G.lab][0][0]) ctx.toast("Doğru fərziyyə də 20 sınaqdan birində təsadüfən rədd olunur. Daha çox toxum yığın.");
        else ctx.toast(t.small ? "Hər sinifdə gözlənən say ən azı 5 olmalıdır." : t.reject ? "χ² kritik qiymətdən böyükdür: fərziyyə rədd olunur." : "Fərziyyə ilə say arasında ciddi fərq yoxdur.", {kind: t.reject || t.small ? "warn" : "ok"});
        ctx.changed();
    }
    const pText = p => (p < 0.001 ? "< 0,001" : `= ${fmt(p, p < 0.1 ? 3 : 2)}`);
    function answer(geno) {
        const n = total(shown); if (act) return;
        if (G.solved) { ctx.toast("Bu bitki tapılıb. Yenisi üçün «Qutunu boşalt» düyməsini basın."); return; }
        const p = M.identify(shown, G.dad);
        if (n < 24) { ctx.toast("Ən azı 24 toxum sayın, sonra cavab verin.", {kind: "warn"}); return; }
        if (Math.max(...p) < 0.95) { ctx.toast("Bu çarpazlaşdırma genotipləri bir-birindən ayırmır. Ata bitkini dəyişin və ya daha çox toxum yığın.", {kind: "warn"}); ctx.sound?.play("error", {volume: 0.6}); return; }
        const right = geno === G.secret; api.log([`? × ${G.dad}`, `${n} toxum: ${shown.join(" : ")}`, `cavab: ${geno}`, right ? "düzdür" : "səhvdir"]);
        if (right) { api.win("testcross", `Düzdür: ${geno}. Nəsil ananın qametlərini açıq göstərdi.`); G.solved = geno; }
        else { ctx.sound?.play("error"); ctx.toast("Bu genotip saya uyğun gəlmir. Sizə başqa naməlum bitki verildi.", {kind: "warn"}); newPlant(); }
        ctx.changed();
    }
    function newPlant() { G.secret = M.HIDDEN[Math.floor(Math.random() * 4)]; empty(); }
    function empty() { if (G.solved) G.secret = M.HIDDEN[Math.floor(Math.random() * 4)]; G.counts = new Array(classes()).fill(0); shown = G.counts.slice(); act = null; flights.length = 0; chart.clear(); G.solved = ""; }
    function setLab(v) { if (G.lab === v) return; G.lab = v; [G.mom, G.dad] = M.LABS[v].start; G.hypo = M.HYPOS[v][0][0]; if (v === "mystery") G.secret = M.HIDDEN[Math.floor(Math.random() * 4)]; empty(); sync(); ctx.changed(); if (v === "mystery") ctx.hint("Ananın genotipi bilinmir: uyğun ata seçib tozlandırın."); }
    function setParent(who, v) { if (act) { syncParents(); return; } if (G[who] === v) return; G[who] = v; empty(); syncParents(); ctx.changed(); }

    // ── rəsm ─────────────────────────────────────────────────────────
    const PUN = {x: SLATE.x + 24, y: SLATE.y + 46, w: 248, h: 252};
    function punnett(g) {
        const A = G.mom === "?" ? null : M.gametes(G.mom), B = M.gametes(G.dad), cols = A ? A.length : 1, rows = B.length, cw = (PUN.w - 40) / cols, ch = (PUN.h - 34) / rows, x0 = PUN.x + 40, y0 = PUN.y + 34;
        D.text(g, "Pennet cədvəli", PUN.x, SLATE.y + 34, 15, "#f2f5e6", "left", 750);
        D.text(g, "♂", PUN.x + 8, PUN.y + 24, 16, "#bcd3c5"); D.text(g, "♀", PUN.x + 25, PUN.y + 18, 16, "#bcd3c5");
        g.strokeStyle = "rgba(235,245,235,.55)"; g.lineWidth = 1.3;
        for (let i = 0; i <= cols; i++) { g.beginPath(); g.moveTo(x0 + i * cw, y0 - 26); g.lineTo(x0 + i * cw, y0 + rows * ch); g.stroke(); }
        for (let j = 0; j <= rows; j++) { g.beginPath(); g.moveTo(x0 - 34, y0 + j * ch); g.lineTo(x0 + cols * cw, y0 + j * ch); g.stroke(); }
        for (let i = 0; i < cols; i++) D.text(g, A ? A[i].g : "naməlum", x0 + (i + 0.5) * cw, y0 - 9, 14, "#ffdf8a", "center", 750);
        for (let j = 0; j < rows; j++) D.text(g, B[j].g, x0 - 18, y0 + (j + 0.5) * ch + 5, 14, "#ffdf8a", "center", 750);
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
            const cx = x0 + (i + 0.5) * cw, cy = y0 + (j + 0.5) * ch;
            if (!A) { D.text(g, "?", cx, cy + 10, 28, "#9fb8aa", "center", 700); continue; }
            const ge = M.join(A[i].g, B[j].g), r = Math.min(14, ch * 0.2, cw * 0.2); D.seed(g, cx, cy - r * 0.75, r, trait(M.phenotype(ge))); D.text(g, ge, cx, cy + r + 9, 13, "#f2f5e6", "center", 700);
        }
    }
    const CHI = {x: SLATE.x + 292, y: SLATE.y + 62, w: 222, h: 142};
    const hypoRect = i => ({x: CHI.x + i * 76, y: SLATE.y + 18, w: 70, h: 34}), guessRect = i => ({x: CHI.x + (i % 2) * 114, y: SLATE.y + 72 + Math.floor(i / 2) * 52, w: 106, h: 44});
    function chiPlot(g) {
        const t = test(), max = t.df === 1 ? 10 : 16, X = v => CHI.x + (Math.min(v, max) / max) * CHI.w, top = t.df === 1 ? 0.6 : 0.26, Y = v => CHI.y + CHI.h - Math.min(1, v / top) * (CHI.h - 22), base = CHI.y + CHI.h;
        const area = (a, b, c) => { g.beginPath(); g.moveTo(X(a), base); for (let i = 0; i <= 40; i++) { const v = Math.max(0.12, a + ((b - a) * i) / 40); g.lineTo(X(v), Y(M.chiPdf(v, t.df))); } g.lineTo(X(b), base); g.closePath(); g.fillStyle = c; g.fill(); };
        area(0, t.crit, "rgba(140,205,160,.45)"); area(t.crit, max, "rgba(240,110,90,.75)");
        g.strokeStyle = "rgba(235,245,235,.7)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(CHI.x, base); g.lineTo(CHI.x + CHI.w, base); g.stroke();
        g.strokeStyle = "#ff9c86"; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(X(t.crit), base); g.lineTo(X(t.crit), CHI.y + 30); g.stroke(); g.setLineDash([]);
        D.text(g, `kritik ${fmt(t.crit, 2)}`, X(t.crit) + 6, CHI.y + 42, 13, "#ffb6a5", "left", 700);
        if (t.n) { const x = X(t.x); g.fillStyle = "#ffe07a"; g.beginPath(); g.moveTo(x, base - 3); g.lineTo(x - 9, base + 13); g.lineTo(x + 9, base + 13); g.fill(); g.strokeStyle = "#ffe07a"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, base); g.lineTo(x, base - 58); g.stroke(); }
        const y = base + 38;
        if (!t.n) { D.text(g, "Toxum yoxdur", CHI.x, y, 15, "#cfdcd2", "left", 700); D.text(g, "χ² sayımdan sonra görünəcək", CHI.x, y + 24, 13, "#b4c8bb"); return; }
        D.text(g, `χ² = ${Number.isFinite(t.x) ? fmt(t.x, 2) : "∞"}`, CHI.x, y, 19, "#ffe9a6", "left", 800); D.text(g, `p ${pText(t.p)}`, CHI.x + CHI.w, y, 15, "#f2f5e6", "right", 700);
        const [s, c] = t.small ? ["Toxum azdır (gözlənən < 5)", "#ffd9a0"] : t.reject ? [`${G.hypo} rədd olunur`, "#ffac9a"] : [`${G.hypo} sayıma uyğundur`, "#a9e6b8"];
        D.text(g, s, CHI.x, y + 27, 14, c, "left", 750);
    }
    function guess(g) {
        D.text(g, "Ananın genotipi hansıdır?", CHI.x, SLATE.y + 40, 15, "#f2f5e6", "left", 750);
        M.HIDDEN.forEach((q, i) => D.button(g, guessRect(i), q, {dark: true, hot: hot === "g" + i, size: 16, on: G.solved === q}));
        ["Xaricən bitki sarı, hamardır.", "Belə görünən dörd genotip var.", "Atanı elə seçin ki, nəsil", "onları bir-birindən ayırsın."].forEach((s, i) => D.text(g, s, CHI.x, SLATE.y + 208 + i * 22, 14, "#d5e2d8", "left", 600));
    }
    function tray(g) {
        const {x, y, w, h} = TRAY, n = classes(), cw = (w - 20) / n, T = total(shown), e = G.lab === "mystery" ? null : M.expected(ratio(), T);
        g.fillStyle = "rgba(40,20,5,.3)"; D.roundRect(g, x + 4, y + 8, w, h, 10); g.fill();
        D.layer(g, "tray" + n, w, h, q => {
            D.panel(q, 0, 0, w, h, 10, "#d8a873", "#94653a"); for (let i = 0; i < n; i++) { const cx = 10 + i * cw; D.panel(q, cx + 3, 10, cw - 6, h - 100, 5, "#cbb288", "#f4e6c6"); q.fillStyle = "rgba(70,40,10,.3)"; q.fillRect(cx + 3, 10, cw - 6, 7); q.fillRect(cx + 3, 10, 5, h - 100); D.panel(q, cx + 3, h - 84, cw - 6, 76, 6, "#fffaf0", "#f3e8d0"); }
        }, x, y);
        for (let k = 0; k < n; k++) {
            const cx = x + 10 + (k + 0.5) * cw, c = shown[k], step = Math.max(1, Math.ceil(c / 1000));
            for (let i = 0, j = 0; i < c; i += step, j++) { const s = slot(k, j, Math.ceil(c / step)); D.seed(g, s.x, s.y, s.r, trait(k)); }
            D.text(g, name(k), cx, y + h - 64, 14, "#5a4320", "center", 700); D.text(g, String(c), cx, y + h - 38, 23, "#22313a", "center", 800);
            D.text(g, e ? `gözlənən ${fmt(e[k], e[k] % 1 ? 1 : 0)}` : `${T ? fmt((100 * c) / T, 0) : 0} %`, cx, y + h - 17, 13, "#6b5536", "center", 650);
        }
        if (!T && !act) D.tag(g, "Toxumlar bura töküləcək və növünə görə ayrılacaq", x + w / 2, y + 110, {size: 15, bg: "#fff6e2", color: "#6b4e22"});
    }
    stage.on("background", g => {
        if (!on()) return;
        D.garden(g); D.jar(g);
        const w = Math.sin(stage.time * 0.9) * 0.012; D.plant(g, DAD.x, 1, w); D.plant(g, MOM.x, -1, -w * 0.8);
        const drag = stage.dragging === brush;
        D.flower(g, DAD.fx, DAD.fy, 1, {glow: drag && !brush.load ? 1 : 0, time: stage.time});
        const grown = act ? fx.clamp(act.t / 1.1, 0, 1) : 0;
        D.flower(g, MOM.fx, MOM.fy, -1, {mom: true, glow: drag && brush.load ? 1 : 0, time: stage.time, fade: grown});
        if (act) D.pod(g, podAt.x, podAt.y, fx.ease.outBack(grown), fx.clamp((act.t - 1.1) / 0.4, 0, 1), act.kinds.map(trait));
        D.tag(g, `Ata: ${G.dad}`, DAD.x, 642, {size: 15, bg: "#fff6e2"}); D.tag(g, `Ana: ${G.mom}`, MOM.x, 642, {size: 15, bg: G.mom === "?" ? "#ffe08a" : "#fff6e2"});
        D.seed(g, DAD.x, 676, 12, trait(M.phenotype(G.dad))); D.seed(g, MOM.x, 676, 12, trait(M.phenotype(mother())));
        for (const b of bees) { g.save(); g.translate(b.x, b.y); g.scale(Math.cos(b.p * 1.3) > 0 ? 1 : -1, 1); g.fillStyle = "rgba(255,255,255,.75)"; const f = Math.abs(Math.sin(stage.time * 40 + b.p)); g.beginPath(); g.ellipse(-1, -6, 4, 3 + f * 5, -0.4, 0, 6.283); g.fill(); g.fillStyle = "#e9b02c"; g.beginPath(); g.ellipse(0, 0, 8, 5, 0, 0, 6.283); g.fill(); g.fillStyle = "#3d2a10"; g.fillRect(-3, -4.6, 2.4, 9.2); g.fillRect(1.5, -4.6, 2.4, 9.2); g.restore(); }
        D.slateBoard(g); punnett(g); if (G.lab === "mystery") guess(g); else chiPlot(g); tray(g);
    });
    stage.add({z: 40, cursor: "pointer",
        hit(p) { hot = ""; if (!on()) return false; const list = G.lab === "mystery" ? M.HIDDEN.map((_, i) => ["g" + i, guessRect(i)]) : M.HYPOS[G.lab].map((_, i) => ["h" + i, hypoRect(i)]); for (const [id, r] of list) if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) hot = id; return !!hot; },
        onClick() { const i = Number(hot.slice(1)); if (hot[0] === "g") answer(M.HIDDEN[i]); else setHypo(M.HYPOS[G.lab][i][0]); },
        draw(g) { if (!on()) return; if (G.lab !== "mystery") M.HYPOS[G.lab].forEach(([h], i) => D.button(g, hypoRect(i), h, {dark: true, on: G.hypo === h, hot: hot === "h" + i, size: h.length > 6 ? 13 : 15})); for (const f of flights) { const n = Math.max(1, G.counts[f.k]), s = slot(f.k, Math.min(shown[f.k], n - 1), n), k = f.t; D.seed(g, f.x0 + (s.x - f.x0) * k, f.y0 + (s.y - f.y0) * k * k - f.h * 4 * k * (1 - k), 8 + (s.r - 8) * k, trait(f.k)); } },
    });

    // ── panel ────────────────────────────────────────────────────────
    const S = ctx.side.section("Çarpazlaşdırma");
    const labC = S.chips({label: "Təcrübə", options: LAB_NAMES.map(([value, label]) => ({value, label})), value: G.lab, onChange: v => { if (act) { labC.set(G.lab); return; } setLab(v); }});
    const holder = {mom: S.section(""), dad: S.section("")};
    function syncParents() {
        for (const who of ["mom", "dad"]) {
            holder[who].clear(); const genos = who === "mom" && G.lab === "mystery" ? ["?"] : M.LABS[G.lab].genos;
            holder[who].chips({label: who === "mom" ? "Ana bitki" : "Ata bitki", options: genos.map(v => ({value: v, label: v === "?" ? "naməlum" : v})), value: G[who], onChange: v => setParent(who, v)});
        }
    }
    const yC = S.chips({label: "Bir tozlandırmada toxum", options: YIELDS.map(v => ({value: v, label: String(v)})), value: G.yield, onChange: v => { G.yield = v; ctx.changed(); }});
    const row = S.row(); row.button({label: "Tozlandır", kind: "primary", onClick: () => pollinate()}); row.button({label: "Qutunu boşalt", onClick: () => { empty(); ctx.changed(); }});
    const H = ctx.side.section("Fərziyyə"); let hypoC = null; const hold = H.section(""), hrow = H.row(); hrow.button({label: "Jurnala yaz", kind: "primary", onClick: log});
    function setHypo(h) { G.hypo = h; hypoC?.set(h); ctx.sound?.play("click", {volume: 0.5}); ctx.changed(); }
    function sync() {
        labC.set(G.lab); yC.set(G.yield); syncParents(); hold.clear(); hypoC = null; hrow.host.hidden = G.lab === "mystery";
        if (G.lab === "mystery") { hold.note("Ananın genotipi hansıdır?"); const r = hold.row(); M.HIDDEN.forEach(q => r.button({label: q, onClick: () => answer(q)})); }
        else hypoC = hold.chips({label: "Gözlənən nisbət", options: M.HYPOS[G.lab].map(([h]) => ({value: h, label: h})), value: G.hypo, onChange: setHypo});
        chart.guides([{y: M.CRITICAL[classes() - 1], color: "#dc2626"}]);
    }
    const chart = ctx.bottom.chart({title: "Toxum sayı artdıqca χ² (qırmızı xətt: kritik qiymət)", x: {label: "toxum"}, y: {label: "χ²", min: 0, max: 30}, series: [{id: "x", color: "#2c6f47", type: "dots"}]});
    return {
        sections: [S.host, H.host], chart: chart.el, sync,
        hint: () => ctx.hint(G.lab === "mystery" ? "Ananın genotipi bilinmir: uyğun ata seçib tozlandırın." : "Fırçanı atanın çiçəyinə, sonra ananın çiçəyinə toxundurun."),
        read(r) { const n = total(shown), t = test(); r.set("n", n); r.set("big", n ? `${fmt((100 * (classes() === 2 ? shown[0] : shown[0] + shown[1])) / n, 1)} %` : "—"); r.set("x", G.lab === "mystery" || !n ? "—" : Number.isFinite(t.x) ? fmt(t.x, 2) : "∞"); r.set("p", G.lab === "mystery" || !n ? "—" : pText(t.p).replace("= ", "")); },
        reset() { rand = M.rng(Math.floor(Math.random() * 1e9)); shown = G.counts.slice(); act = null; flights.length = 0; brush.load = 0; brush.x = HOME.x; brush.y = HOME.y; chart.clear(); sync(); },
    };
}
