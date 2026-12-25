// Bakteriyalar 3–4 — antibioqram (disklər, ştangenpərgar, MİK çuxurları) və müalicə kursunda davamlılığın seçilməsi.
import * as M from "./med_microbe_model.js";
import {CORAL, GOLD, INK, SOFT, TEAL, inside, sci} from "./med_microbe_draw.js";
import {nth} from "../shared/nth.js";

const DISH = {x: 252, y: 336, r: 222}, MM = (DISH.r * 2) / 90, CARD = {x: 600, y: 62, w: 578, h: 372}, WELL = {x: 600, y: 452, w: 578, h: 242};
const COL = {A: "#2f7fb8", B: "#8a5fb0", C: "#c07a1c", D: "#b8475c"}, KIND = {S: "həssas", I: "aralıq", R: "davamlı"}, KCOL = {S: "#24713d", I: "#8a5a10", R: "#a32a22"}, STRAIN = ["Ştamm 1", "Ştamm 2"];
export function createDisc(ctx, st, D, api) {
    const {stage, kit} = ctx, {fx} = kit, fmt = kit.fmt, A = st.disc, on = () => st.mode === "disc";
    let grow = A.grown ? 1 : 0, hot = ""; const drug = () => M.DRUGS[A.sel], mic = i => M.STRAINS[A.strain][M.DRUGS[i].id];
    /** Zonanın həqiqi diametri: regressiya xətti ± kiçik təsadüfi fərq. */
    const size = i => { const z = M.zone(M.DRUGS[i], mic(i)); return z <= M.DISC ? M.DISC : Math.round((z + (M.rng(A.seed * 17 + i * 5 + A.strain)() - 0.5) * 0.8) * 10) / 10; };
    const home = i => ({x: 540, y: 150 + i * 84}), SPOT = [[-88, -88], [88, -88], [-88, 88], [88, 88]].map(([x, y]) => ({x: DISH.x + x, y: DISH.y + y}));
    const placed = () => A.pos.every(Boolean), GO = {x: 142, y: 628, w: 220, h: 46};
    const discs = M.DRUGS.map((d, i) => stage.add({
        ...home(i), w: 46, h: 46, anchorY: 0.5, z: 30, draggable: true, disc: true, i,
        update(dt) { this.inert = !on() || A.grown; },
        onDrop(p, z) { if (z) return false; const x = this.x, y = this.y; if (Math.hypot(x - DISH.x, y - DISH.y) > DISH.r) { A.pos[i] = null; this.home = home(i); ctx.changed(); return false; } return put(i, {x, y}); },
        draw(g, s, o) { if (!on()) return; const {x, y} = this, r = (M.DISC / 2) * MM * (o.dragging ? 1.12 : 1); g.fillStyle = "rgba(60,40,10,.3)"; g.beginPath(); g.arc(x + 1.5, y + (o.dragging ? 9 : 3), r, 0, 6.283); g.fill(); g.fillStyle = "#fffef8"; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); g.strokeStyle = COL[d.id]; g.lineWidth = 3; g.stroke(); D.text(g, d.id, x, y + 6, 16, COL[d.id], "center", 800); if (A.grown && A.sel === i) { g.strokeStyle = "#ffd880"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 6, 0, 6.283); g.stroke(); } },
    }));
    function put(i, p) {
        if (Math.hypot(p.x - DISH.x, p.y - DISH.y) > DISH.r - 70) { ctx.toast("Disk kənara çox yaxındır: zona kasaya sığmaz.", {kind: "warn"}); return false; }
        if (A.pos.some((q, j) => q && j !== i && Math.hypot(q.x - p.x, q.y - p.y) < 128)) { ctx.toast("Disklər yaxındır: zonalar bir-birinə qarışar.", {kind: "warn"}); return false; }
        A.pos[i] = {x: Math.round(p.x), y: Math.round(p.y)}; discs[i].home = {...A.pos[i]}; ctx.sound?.play("tick"); if (placed()) ctx.hint("Dörd disk yerindədir. Kasanı inkubatora qoyun."); ctx.changed(); return true;
    }
    function auto() { if (A.grown) return; M.DRUGS.forEach((_, i) => { if (!A.pos[i]) { const s = SPOT.find(q => A.pos.every(o => !o || Math.hypot(o.x - q.x, o.y - q.y) >= 128)); if (s) { put(i, s); Object.assign(discs[i], discs[i].home); } } }); }
    function incubate() { if (A.grown) { fresh(); return; } if (!placed()) { ctx.toast("Əvvəlcə dörd diskin hamısını kasaya qoyun.", {kind: "warn"}); return; } A.grown = true; grow = 0; ctx.sound?.play("pour", {volume: 0.4}); ctx.hint(""); ctx.changed(); }
    function fresh(strain = A.strain) { A.strain = strain; A.seed = (A.seed * 7 + 5) % 9973; A.pos = [null, null, null, null]; A.grown = false; A.done = {}; A.cal = 40; grow = 0; sync(); ctx.changed(); }
    const jaw = () => (A.cal / 2) * MM, center = () => A.pos[A.sel] || DISH;
    function rate(k) {
        if (!A.grown || grow < 1) { ctx.toast("Əvvəlcə diskləri qoyub kasanı inkubatorda saxlayın.", {kind: "warn"}); return; }
        const d = drug(), t = size(A.sel); if (Math.abs(A.cal - t) > 1.01) { ctx.sound?.play("error"); ctx.toast(A.cal > t ? "Ştangenpərgar zonadan genişdir. Dişləri zonanın kənarına gətirin." : "Ştangenpərgar zonadan dardır. Dişləri zonanın kənarına gətirin.", {kind: "warn"}); return; }
        const right = M.classify(d, t); if (k !== right) { ctx.sound?.play("error"); ctx.toast(`${fmt(A.cal, 1)} mm bu qrupa düşmür. Cədvəldəki hədlərlə müqayisə edin.`, {kind: "warn"}); return; }
        A.done[d.id] = A.cal; api.log([`${STRAIN[A.strain]}, antibiotik ${d.id}`, `zona ${fmt(A.cal, 1)} mm`, `hədlər: ≥ ${d.S} / ≤ ${d.R} mm`, KIND[k]]);
        const n = Object.keys(A.done).length; if (n === 4) api.win("zones", "Antibioqram hazırdır: geniş zona həssas, dar zona davamlı deməkdir."); else { ctx.toast(`Yazıldı: ${n} / 4.`); const next = M.DRUGS.findIndex(q => A.done[q.id] == null); select(next); } ctx.changed();
    }
    const wx = i => WELL.x + 62 + i * 65, wy = WELL.y + 116;
    function readWell(i) {
        const c = M.MICS[i], d = drug(), true_ = M.readMic(mic(A.sel)); if (c !== true_) { ctx.sound?.play("error"); ctx.toast(M.grows(c, mic(A.sel)) ? "Bu çuxur bulanıqdır: bakteriya hələ böyüyür." : "Bu çuxur şəffafdır, amma ondan əvvəlki də şəffafdır. Ən kiçiyini seçin.", {kind: "warn"}); return; }
        const key = `${A.strain}${d.id}`; if (A.mic[key] !== c) { A.mic[key] = c; api.log([`${STRAIN[A.strain]}, antibiotik ${d.id}`, "MİK çuxurları", `MİK = ${fmt(c)} mq/l`, "ilk şəffaf çuxur"]); draws(); }
        const both = M.DRUGS.find(q => A.mic["0" + q.id] && A.mic["1" + q.id] && A.mic["1" + q.id] / A.mic["0" + q.id] >= 8);
        if (both) api.win("mic", `Antibiotik ${both.id}: 2-ci ştammda MİK ${fmt(A.mic["1" + both.id] / A.mic["0" + both.id])} dəfə böyükdür.`); else ctx.toast(`MİK = ${fmt(c)} mq/l. Başqa ştammla müqayisə edin.`); ctx.changed();
    }
    stage.on("update", dt => { if (on() && dt && A.grown && grow < 1) { grow = Math.min(1, grow + dt / 2.6); if (grow >= 1) { ctx.hint("Dişləri zonanın kənarına gətirin, sonra qiymətləndirin."); syncPanel(); } } });
    stage.on("background", g => {
        if (!on()) return; D.lab(g); D.panel(g, 512, 100, 56, 356, 12, "#e9efee", "#a9b8b7"); D.dish(g, DISH.x, DISH.y, DISH.r, "#e9d8a8");
        if (A.grown) {
            const e = fx.ease.inOutCubic(grow); g.save(); g.beginPath(); g.arc(DISH.x, DISH.y, DISH.r - 5, 0, 6.283); A.pos.forEach((q, i) => { const r = (size(i) / 2) * MM; if (r > (M.DISC / 2) * MM + 1) { g.moveTo(q.x + r, q.y); g.arc(q.x, q.y, r, 0, 6.2832); } }); g.fillStyle = `rgba(246,243,226,${0.9 * e})`; g.fill("evenodd"); g.clip("evenodd");
            g.fillStyle = `rgba(150,142,112,${0.42 * e})`; for (let i = 0; i < 900; i++) { const a = i * 2.39996, d = Math.sqrt(i / 900) * (DISH.r - 8); g.fillRect(DISH.x + Math.cos(a) * d, DISH.y + Math.sin(a) * d, 2.5, 2.5); } g.restore();
            A.pos.forEach((q, i) => { const r = (size(i) / 2) * MM; if (size(i) > M.DISC) { g.strokeStyle = `rgba(140,116,50,${0.45 * e})`; g.lineWidth = 2; g.beginPath(); g.arc(q.x, q.y, r, 0, 6.283); g.stroke(); } });
        } else SPOT.forEach(q => { if (!A.pos.some(o => o && Math.hypot(o.x - q.x, o.y - q.y) < 60)) { g.strokeStyle = "rgba(120,90,30,.45)"; g.lineWidth = 2; g.setLineDash([5, 6]); g.beginPath(); g.arc(q.x, q.y, 20, 0, 6.283); g.stroke(); g.setLineDash([]); } });
        D.gloss(g, DISH.x, DISH.y, DISH.r); D.button(g, GO, A.grown ? "Yeni kasa" : "İnkubatora qoy", {on: !A.grown && placed(), hot: hot === "go"});
        // hədlər və ölçmə
        const d = drug(); D.card(g, CARD); D.text(g, `Antibioqram: ${STRAIN[A.strain]}`, CARD.x + 22, CARD.y + 32, 17, TEAL, "left", 800);
        ["Antibiotik", "Həssas", "Davamlı", "Ölçülən zona"].forEach((s, i) => D.text(g, s, CARD.x + [22, 162, 272, 392][i], CARD.y + 64, 14, SOFT, "left", 700));
        M.DRUGS.forEach((q, i) => { const y = CARD.y + 96 + i * 38, v = A.done[q.id]; if (i === A.sel || hot === "r" + i) { g.fillStyle = i === A.sel ? "#e1f0ef" : "#f3f6f1"; D.roundRect(g, CARD.x + 12, y - 24, CARD.w - 24, 36, 7); g.fill(); } g.fillStyle = COL[q.id]; g.beginPath(); g.arc(CARD.x + 32, y - 6, 9, 0, 6.283); g.fill(); D.text(g, q.id, CARD.x + 52, y, 17, INK, "left", 800); D.text(g, `≥ ${q.S} mm`, CARD.x + 162, y, 15); D.text(g, `≤ ${q.R} mm`, CARD.x + 272, y, 15); D.text(g, v == null ? "ölçülməyib" : `${fmt(v, 1)} mm, ${KIND[M.classify(q, v)]}`, CARD.x + 392, y, 15, v == null ? SOFT : KCOL[M.classify(q, v)], "left", v == null ? 600 : 800); });
        D.text(g, `Ştangenpərgar (${d.id}): ${fmt(A.cal, 1)} mm`, CARD.x + 22, CARD.y + 276, 18, CORAL, "left", 800); D.text(g, "Zona hansı qrupa düşür?", CARD.x + 556, CARD.y + 276, 14, SOFT, "right");
        ["S", "I", "R"].forEach((k, i) => D.button(g, kb(i), KIND[k], {hot: hot === "k" + k, off: grow < 1 || !A.grown}));
        // MİK
        D.card(g, WELL); D.text(g, `MİK: antibiotik ${d.id}, ${STRAIN[A.strain]}`, WELL.x + 22, WELL.y + 32, 17, TEAL, "left", 800); D.text(g, "Ən kiçik qatılıqlı şəffaf çuxuru klikləyin", WELL.x + 22, WELL.y + 58, 14, SOFT);
        M.MICS.forEach((c, i) => { const turb = M.grows(c, mic(A.sel)), x = wx(i), got = A.mic[`${A.strain}${d.id}`] === c, q = g.createRadialGradient(x - 7, wy - 8, 3, x, wy, 26); if (turb) { q.addColorStop(0, "#f1e2ae"); q.addColorStop(1, "#b99a4c"); } else { q.addColorStop(0, "#ffffff"); q.addColorStop(1, "#cfe6ec"); } g.fillStyle = q; g.beginPath(); g.arc(x, wy, 25, 0, 6.283); g.fill(); g.strokeStyle = got ? CORAL : hot === "w" + i ? TEAL : "#7f9194"; g.lineWidth = got || hot === "w" + i ? 4 : 2; g.stroke(); if (turb) { g.fillStyle = "rgba(110,80,20,.5)"; for (let k = 0; k < 14; k++) { const a = k * 2.4 + stage.time * 0.12, R = 5 + (k * 7) % 16; g.fillRect(x + Math.cos(a) * R, wy + Math.sin(a) * R, 2.5, 2.5); } } D.text(g, fmt(c), x, wy + 47, 15, INK, "center", 750); });
        D.text(g, "mq/l", WELL.x + 22, WELL.y + 186, 13, SOFT); const got = A.mic[`${A.strain}${d.id}`]; D.text(g, got ? `MİK = ${fmt(got)} mq/l` : "Bulanıq: böyümə var. Şəffaf: böyümə yoxdur.", WELL.x + 22, WELL.y + 218, got ? 18 : 14, got ? CORAL : SOFT, "left", got ? 800 : 650);
    });
    const kb = i => ({x: CARD.x + 22 + i * 180, y: CARD.y + 300, w: 172, h: 46});
    stage.add({z: 40, inert: true, draw(g) {                          // ştangenpərgar
        if (!on() || !A.grown || grow < 1) return; const c = center(), j = jaw(), y = c.y + 6; g.save(); D.panel(g, c.x - 98, y + 34, 196, 18, 4, "#f4f7f8", "#a9b5b9"); g.strokeStyle = "#445358"; g.lineWidth = 1; g.beginPath(); for (let k = -18; k <= 18; k += 2) { g.moveTo(c.x + k * MM, y + 36); g.lineTo(c.x + k * MM, y + (k % 10 ? 42 : 47)); } g.stroke();
        for (const s of [-1, 1]) { const x = c.x + s * j; g.fillStyle = hot === "jaw" ? "#ffb59d" : "#dfe7ea"; g.strokeStyle = "#33424b"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - 40); g.lineTo(x, y + 58); g.lineTo(x + s * 18, y + 58); g.lineTo(x + s * 18, y + 14); g.closePath(); g.fill(); g.stroke(); g.fillStyle = CORAL; g.beginPath(); g.arc(x + s * 9, y + 43, 5, 0, 6.283); g.fill(); }
        D.tag(g, `${fmt(A.cal, 1)} mm`, c.x, y + 72, {size: 14}); g.restore();
    }});
    stage.add({z: 45, cursor: "pointer",
        hit(p) { hot = ""; if (!on()) return false; if (inside(p, GO)) hot = "go"; M.DRUGS.forEach((_, i) => { const y = CARD.y + 96 + i * 38; if (inside(p, {x: CARD.x + 12, y: y - 24, w: CARD.w - 24, h: 36})) hot = "r" + i; if (A.grown && grow >= 1 && Math.hypot(p.x - A.pos[i].x, p.y - A.pos[i].y) < 18) hot = "r" + i; }); ["S", "I", "R"].forEach((k, i) => { if (inside(p, kb(i))) hot = "k" + k; }); M.MICS.forEach((_, i) => { if (Math.hypot(p.x - wx(i), p.y - wy) < 28) hot = "w" + i; }); if (A.grown && grow >= 1) { const c = center(); for (const s of [-1, 1]) if (Math.abs(p.x - (c.x + s * (jaw() + 9))) < 18 && p.y > c.y - 40 && p.y < c.y + 70) hot = "jaw"; } return !!hot; },
        onPointerDown(p) { const h = hot; if (h === "jaw") { const c = center(), off = Math.abs(p.x - c.x) - jaw(); return {move(q) { hot = "jaw"; setCal((2 * (Math.abs(q.x - c.x) - off)) / MM); }, up: () => ctx.changed()}; } return {up() { if (h === "go") incubate(); else if (h[0] === "r") select(Number(h[1])); else if (h[0] === "k") rate(h[1]); else if (h[0] === "w") readWell(Number(h[1])); }}; },
    });
    function setCal(v) { A.cal = Math.round(fx.clamp(v, 6, 40) * 2) / 2; calS.set(A.cal); }
    function select(i) { A.sel = i; selC.set(i); ctx.sound?.play("click", {volume: 0.4}); }
    const S = ctx.side.section("Antibioqram"), strC = S.chips({label: "Ştamm", options: STRAIN.map((label, value) => ({value, label})), value: A.strain, onChange: v => { if (v !== A.strain) fresh(v); }});
    const row = S.row(), autoB = row.button({label: "Diskləri yerləşdir", onClick: auto}), goB = row.button({label: "İnkubatora qoy", kind: "primary", onClick: incubate});
    const selC = S.chips({label: "Ölçülən antibiotik", options: M.DRUGS.map((d, value) => ({value, label: d.id, color: COL[d.id]})), value: A.sel, onChange: select}), calS = S.slider({label: "Ştangenpərgar", min: 6, max: 40, step: 0.5, value: A.cal, unit: "mm", digits: 1, onInput: setCal, onChange: () => ctx.changed()});
    const kr = S.row(); ["S", "I", "R"].forEach(k => kr.button({label: KIND[k], onClick: () => rate(k)})); let micV = 1; S.chips({label: "MİK çuxuru, mq/l", options: M.MICS.map((c, value) => ({value, label: fmt(c)})), value: null, onChange: v => { micV = v; readWell(micV); }});
    const chart = ctx.bottom.chart({title: "Ölçülən zona və MİK (lg₂): MİK artdıqca zona daralır", x: {label: "lg₂ MİK", min: -2, max: 5}, y: {label: "mm", min: 0, max: 30}, series: [{id: "a", color: CORAL, type: "dots"}]}); function draws() { chart.set("a", M.DRUGS.filter(d => A.done[d.id] != null && A.mic[`${A.strain}${d.id}`]).map(d => [Math.log2(A.mic[`${A.strain}${d.id}`]), A.done[d.id]])); }
    function syncPanel() { autoB.disable(A.grown); goB.setLabel(A.grown ? "Yeni kasa" : "İnkubatora qoy"); }
    function sync() { grow = A.grown ? 1 : 0; discs.forEach((q, i) => { q.home = A.pos[i] ? {...A.pos[i]} : home(i); Object.assign(q, q.home); }); strC.set(A.strain); selC.set(A.sel); calS.set(A.cal); syncPanel(); draws(); }
    return {sections: [S.host], chart: chart.el, sync, hint: () => ctx.hint(A.grown ? "Ştangenpərgarın dişlərini zonanın kənarına gətirin." : "A, B, C, D disklərini aqarlı kasaya düzün."), read(q) { q.set("st", A.strain + 1); q.set("cal", A.cal); q.set("dn", `${Object.keys(A.done).length} / 4`); q.set("mic", A.mic[`${A.strain}${drug().id}`] ?? "—"); draws1(); }};
    function draws1() { const k = JSON.stringify([A.done, A.strain]); if (k !== draws1.k) { draws1.k = k; draws(); } }
}

// ── 4. Müalicə kursu ─────────────────────────────────────────────────
const VIEW = {x: 262, y: 300, r: 178}, PACK = {x: 26, y: 552, w: 540, h: 142}, BOX = {x: 600, y: 62, w: 578, h: 632}, PL = {x: 660, y: 116, w: 496, h: 342}, DOSES = [0.5, 1, 2];
export function createCourse(ctx, st, D, api) {
    const {stage, kit} = ctx, {fx} = kit, fmt = kit.fmt, K = st.course, on = () => st.mode === "course";
    let res = M.course(K.days, K.dose), t = 0, run = false, hot = "", ended = false; const RUN = {x: BOX.x + 24, y: 636, w: 200, h: 44}, LOG = {x: BOX.x + 236, y: 636, w: 150, h: 44};
    const X = d => PL.x + (d / M.B.days) * PL.w, Y = n => PL.y + PL.h - (Math.log10(Math.max(1, n)) / 10.5) * PL.h, at = () => res.pts[Math.min(res.pts.length - 1, Math.round(t * 24))];
    const r = D.noise(313), cells = Array.from({length: 150}, () => { const a = r() * 6.283, d = Math.sqrt(r()) * (VIEW.r - 16); return {x: Math.cos(a) * d, y: Math.sin(a) * d, a: r() * 3.14, p: r() * 6}; });
    const pill = i => ({x: PACK.x + 18 + i * 51, y: PACK.y + 54, w: 46, h: 68}), doseR = i => ({x: BOX.x + 180 + i * 126, y: 580, w: 118, h: 40});
    function change(k, v) { if (K[k] === v) return; K[k] = v; res = M.course(K.days, K.dose); t = 0; run = false; ended = false; daysS.set(K.days); doseC.set(K.dose); ctx.sound?.play("click", {volume: 0.5}); ctx.changed(); }
    function start() { if (ended) { t = 0; ended = false; } run = !run; if (run) ctx.hint(""); ctx.sound?.play("click"); }
    function log() {
        if (!ended) { ctx.toast("Əvvəlcə 20 günlük müşahidəni sona çatdırın.", {kind: "warn"}); return; }
        K.log.push({days: K.days, dose: K.dose, cured: res.cured}); if (K.log.length > 30) K.log.shift();
        api.log([`Kurs ${K.days} gün, doza ×${fmt(K.dose)}`, res.cured ? `${nth(fmt(res.clearDay, 1))} gündə sıfır` : `${sci(at().S + at().R)} bakteriya`, res.cured ? "davamlı pay: 0" : `davamlı pay: ${share(res.share)}`, res.cured ? "infeksiya bitib" : "yenidən artıb"]);
        if (M.courseDone(K.log)) api.win("course", "Yarımçıq kursda sağ qalanlar yenidən artdı və davamlıların payı böyüdü."); else ctx.toast(res.cured ? "Yazıldı. İndi eyni dozada kursu yarımçıq kəsin." : "Yazıldı. İndi eyni dozada kursu uzadıb müqayisə edin."); ctx.changed();
    }
    const share = v => (v >= 0.001 ? `${fmt(v * 100, v >= 0.1 ? 0 : 1)} %` : v > 0 ? "0,1 %-dən az" : "0 %");
    stage.on("update", dt => { if (!on() || !run || !dt) return; const was = Math.floor(t * 2); t = Math.min(M.B.days, t + dt * 2.4); if (Math.floor(t * 2) !== was && t < K.days) ctx.sound?.play("drop", {volume: 0.3}); if (t >= M.B.days) { run = false; ended = true; ctx.hint(res.cured ? "Bakteriya qalmadı. Nəticəni jurnala yazın." : "Bakteriyalar yenidən artdı. Nəticəni jurnala yazın."); ctx.announce(res.cured ? "Bakteriya qalmadı" : "Bakteriyalar yenidən artdı"); } });
    stage.on("background", g => {
        if (!on()) return; D.lab(g); const q = at();
        D.layer(g, "tissue", 440, 440, c => { c.translate(220, 220); const o = c.createLinearGradient(-190, -190, 190, 190); o.addColorStop(0, "#f7fbfb"); o.addColorStop(1, "#8fa3a5"); c.fillStyle = o; c.beginPath(); c.arc(0, 0, VIEW.r + 14, 0, 6.283); c.fill(); const f = c.createRadialGradient(-30, -40, 10, 0, 0, VIEW.r); f.addColorStop(0, "#fbe3da"); f.addColorStop(1, "#dfa596"); c.fillStyle = f; c.beginPath(); c.arc(0, 0, VIEW.r, 0, 6.283); c.fill(); c.clip(); const n = D.noise(9); for (let y = -190; y < 190; y += 46) for (let x = -200; x < 200; x += 52) { const px = x + ((y / 46) & 1) * 26 + n() * 8, py = y + n() * 8; c.strokeStyle = "rgba(168,88,74,.35)"; c.lineWidth = 2; c.beginPath(); c.ellipse(px, py, 27, 23, n(), 0, 6.283); c.stroke(); c.fillStyle = "rgba(150,70,80,.25)"; c.beginPath(); c.arc(px, py, 7, 0, 6.283); c.fill(); } }, VIEW.x - 220, VIEW.y - 220);
        const lg = v => (v >= 1 ? Math.log10(v) + 0.3 : 0), n = Math.round(((lg(q.S) + lg(q.R)) / 20) * 150), pr = q.S + q.R ? lg(q.R) / (lg(q.S) + lg(q.R)) : 0; let acc = 0; for (let i = 0; i < n; i++) { const c = cells[i]; acc += pr; const R = acc >= 1; if (R) acc--; D.rod(g, VIEW.x + c.x + Math.sin(stage.time * 1.5 + c.p) * 2, VIEW.y + c.y + Math.cos(stage.time * 1.2 + c.p) * 2, c.a, 14, 8, R ? "#e0702c" : "#2a8f96"); }
        if (q.C > 0.3) { g.fillStyle = "rgba(90,70,170,.55)"; for (let i = 0; i < Math.min(60, q.C * 5); i++) { const a = i * 2.4 + stage.time * 0.25, d = Math.sqrt((i + 0.5) / 60) * (VIEW.r - 10); g.beginPath(); g.arc(VIEW.x + Math.cos(a) * d, VIEW.y + Math.sin(a) * d, 3, 0, 6.283); g.fill(); } }
        D.tag(g, `Gün ${fmt(t, 1)}`, VIEW.x, 90, {size: 17}); D.tag(g, q.S + q.R ? "İnfeksiya ocağı (loqarifmik say)" : "Bakteriya qalmayıb", VIEW.x, 512, {size: 14});
        D.rod(g, 34, 78, 0, 14, 8, "#2a8f96"); D.text(g, "həssas", 50, 83, 14, "#eaf6f4"); D.rod(g, 34, 104, 0, 14, 8, "#e0702c"); D.text(g, "davamlı", 50, 109, 14, "#eaf6f4"); g.fillStyle = "#b9a8f0"; g.beginPath(); g.arc(34, 130, 4, 0, 6.283); g.fill(); D.text(g, "dərman", 50, 135, 14, "#eaf6f4");
        // blister
        g.fillStyle = "rgba(10,30,34,.35)"; D.roundRect(g, PACK.x + 4, PACK.y + 6, PACK.w, PACK.h, 14); g.fill(); D.panel(g, PACK.x, PACK.y, PACK.w, PACK.h, 14, "#f0f4f5", "#aebbbf"); D.text(g, `Kursun uzunluğu: ${K.days} gün`, PACK.x + 20, PACK.y + 32, 17, INK, "left", 800); D.text(g, "son qəbul gününü klikləyin", PACK.x + PACK.w - 20, PACK.y + 32, 14, "#3f5157", "right");
        for (let i = 0; i < 10; i++) { const b = pill(i), use = i < K.days, taken = use && t > i; g.fillStyle = use ? "#dff0ee" : "#c3cccf"; D.roundRect(g, b.x, b.y, b.w, b.h, 9); g.fill(); g.strokeStyle = hot === "p" + i ? CORAL : "rgba(40,60,66,.4)"; g.lineWidth = hot === "p" + i ? 3 : 1.3; g.stroke(); for (const k of [0, 1]) { const py = b.y + 16 + k * 20; g.globalAlpha = taken && t > i + k / 2 ? 0.22 : use ? 1 : 0.35; D.panel(g, b.x + 8, py - 7, 30, 14, 7, "#fffdf6", "#e3d9c2"); D.panel(g, b.x + 23, py - 7, 15, 14, 7, "#7e6bd0", "#4f3f9c"); g.globalAlpha = 1; } D.text(g, String(i + 1), b.x + 23, b.y + 62, 14, INK, "center", 750); }
        // qrafik
        D.card(g, BOX); D.text(g, "Bakteriya sayı günlər üzrə", BOX.x + 24, BOX.y + 32, 17, TEAL, "left", 800); D.text(g, "loqarifmik şkala", BOX.x + BOX.w - 24, BOX.y + 32, 14, SOFT, "right");
        g.fillStyle = "rgba(126,107,208,.13)"; g.fillRect(X(0), PL.y, X(K.days) - X(0), PL.h); g.lineWidth = 1; for (let e = 0; e <= 10; e += 2) { g.strokeStyle = "#dfddcf"; g.beginPath(); g.moveTo(PL.x, Y(10 ** e)); g.lineTo(PL.x + PL.w, Y(10 ** e)); g.stroke(); D.text(g, e ? sci(10 ** e, 0).replace("1·", "").replace("100", "10²") : "1", PL.x - 10, Y(10 ** e) + 5, 14, SOFT, "right"); } for (let d = 0; d <= 20; d += 5) D.text(g, String(d), X(d), PL.y + PL.h + 22, 13, SOFT, "center"); D.text(g, "gün", PL.x + PL.w, PL.y + PL.h + 40, 13, SOFT, "right"); if (K.days >= 2) D.text(g, "dərman qəbulu", X(0) + 8, PL.y + 18, 13, "#5a48a6", "left", 700);
        const y5 = Y(M.B.sat); g.strokeStyle = GOLD; g.setLineDash([6, 6]); g.lineWidth = 2; g.beginPath(); g.moveTo(PL.x, y5); g.lineTo(PL.x + PL.w, y5); g.stroke(); g.setLineDash([]); D.text(g, "bundan azı immunitet təmizləyə bilir", PL.x + PL.w, y5 + 18, 13, "#7d5210", "right", 700);
        const k = Math.round(t * 24); for (const [key, c] of [["S", "#2a8f96"], ["R", "#e0702c"]]) { g.strokeStyle = c; g.lineWidth = 3.5; g.lineJoin = "round"; g.beginPath(); let go = false; for (let i = 0; i <= k; i += 3) { const v = res.pts[i][key]; if (v < 1) { if (go) g.lineTo(X(res.pts[i].d), Y(1)); break; } go ? g.lineTo(X(res.pts[i].d), Y(v)) : g.moveTo(X(0), Y(v)); go = true; } g.stroke(); if (q[key] >= 1) { g.fillStyle = c; g.beginPath(); g.arc(X(t), Y(q[key]), 6, 0, 6.283); g.fill(); } }
        D.text(g, `Həssas: ${sci(q.S)}`, BOX.x + 24, 536, 17, "#1f7f86", "left", 800); D.text(g, `Davamlı: ${sci(q.R)}`, BOX.x + 200, 536, 17, "#b04e14", "left", 800); D.text(g, `Payı: ${share(q.S + q.R ? q.R / (q.S + q.R) : 0)}`, BOX.x + BOX.w - 24, 536, 17, INK, "right", 800); D.text(g, "Bir qəbulun dozası", BOX.x + 24, 606, 15, INK, "left", 750); DOSES.forEach((d, i) => D.button(g, doseR(i), `× ${fmt(d)}`, {on: K.dose === d, hot: hot === "d" + i}));
        D.button(g, RUN, run ? "Dayandır" : ended ? "Yenidən izlə" : "20 günü izlə", {on: !run && !ended, hot: hot === "run"}); D.button(g, LOG, "Jurnala yaz", {on: ended, hot: hot === "log"}); if (ended) D.text(g, res.cured ? "Sağalma" : "Yenidən artım", BOX.x + BOX.w - 24, 664, 17, res.cured ? "#24713d" : "#a32a22", "right", 800);
    });
    stage.add({z: 20, cursor: "pointer", hit(p) { hot = ""; if (!on()) return false; for (let i = 0; i < 10; i++) if (inside(p, pill(i))) hot = "p" + i; DOSES.forEach((_, i) => { if (inside(p, doseR(i))) hot = "d" + i; }); if (inside(p, RUN)) hot = "run"; if (inside(p, LOG)) hot = "log"; return !!hot; }, onClick() { if (hot === "run") start(); else if (hot === "log") log(); else if (hot[0] === "p") change("days", Number(hot[1]) + 1); else change("dose", DOSES[Number(hot[1])]); }});
    const S = ctx.side.section("Müalicə modeli"), daysS = S.slider({label: "Kursun uzunluğu", min: 0, max: 10, step: 1, value: K.days, unit: "gün", digits: 0, onInput: v => change("days", v)}), doseC = S.chips({label: "Bir qəbulun dozası (adi dozaya görə)", options: DOSES.map(v => ({value: v, label: `× ${fmt(v)}`})), value: K.dose, onChange: v => change("dose", v)}), row = S.row(); row.button({label: "20 günü izlə / dayandır", kind: "primary", onClick: start}); row.button({label: "Jurnala yaz", onClick: log});
    function sync() { res = M.course(K.days, K.dose); t = 0; run = false; ended = false; daysS.set(K.days); doseC.set(K.dose); }
    return {sections: [S.host], sync, leave() { run = false; }, hint: () => ctx.hint("Kursun son gününü seçin, sonra 20 günü izləyin."), read(q) { const p = at(); q.set("S", sci(p.S)); q.set("R", sci(p.R)); q.set("sh", share(p.S + p.R ? p.R / (p.S + p.R) : 0)); q.set("C", p.C); }};
}
export {DOSES};
