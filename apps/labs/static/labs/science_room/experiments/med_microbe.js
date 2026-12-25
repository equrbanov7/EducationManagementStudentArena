// Tibb · Bakteriyalar və antibiotik. Dörd iş yeri: böyümə əyrisi, koloniya sayı, antibioqram və müalicə kursu.
// Yalnız simulyasiya: şərti, zərərsiz tədris ştammları və şərti A, B, C, D antibiotikləri.
import * as M from "./med_microbe_model.js";
import {createDraw} from "./med_microbe_draw.js";
import {createCount, createGrowth} from "./med_microbe_culture.js";
import {DOSES, createCourse, createDisc} from "./med_microbe_drug.js";

const MODES = [["growth", "Böyümə"], ["count", "Say"], ["disc", "Disklər"], ["course", "Kurs"]];
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d), int = (v, a, b, d) => Math.round(num(v, a, b, d));
const fresh = () => ({
    mode: "growth",
    growth: {T: 37, seed: 5, at: 0, m: [4, 33], log: [], logged: false},
    count: {seed: 21, k: 3, plates: 0, n: -1, marks: [], man: 1, exp: 6, done: false},
    disc: {strain: 0, seed: 3, pos: [null, null, null, null], grown: false, sel: 0, cal: 40, done: {}, mic: {}},
    course: {days: 3, dose: 1, log: []},
});
/** Saxlanmış vəziyyət: hər sahə yoxlanır, pozulmuş sahə başlanğıc qiymətini alır. */
function restore(s) {
    const o = fresh(); if (!s || typeof s !== "object") return o; const obj = v => (v && typeof v === "object" ? v : {});
    if (MODES.some(m => m[0] === s.mode)) o.mode = s.mode;
    const g = obj(s.growth), G = o.growth, last = M.G.points - 1; G.T = int(g.T, 18, 44, 37); G.seed = int(g.seed, 1, 99999, 5); G.at = num(g.at, 0, 1, 0);
    if (Array.isArray(g.m)) { const a = int(g.m[0], 0, last, 4), b = int(g.m[1], 0, last, 33); if (a !== b) G.m = [a, b]; }
    if (Array.isArray(g.log)) G.log = g.log.filter(a => Array.isArray(a) && Number.isFinite(a[0]) && Number.isFinite(a[1])).slice(-20).map(a => [a[0], a[1]]);
    const c = obj(s.count), C = o.count; C.seed = int(c.seed, 1, 99999, 21); C.k = int(c.k, 0, M.STEPS - 1, 3); C.plates = int(c.plates, 0, 1e6, 0); C.n = int(c.n, -1, 1e9, -1); C.man = num(c.man, 1, 9.95, 1); C.exp = int(c.exp, 3, 12, 6); C.done = c.done === true;
    if (Array.isArray(c.marks) && C.n <= 900) C.marks = [...new Set(c.marks.filter(i => Number.isInteger(i) && i >= 0 && i < C.n))];
    const d = obj(s.disc), A = o.disc; A.strain = d.strain === 1 ? 1 : 0; A.seed = int(d.seed, 1, 9973, 3); A.sel = int(d.sel, 0, 3, 0); A.cal = Math.round(num(d.cal, 6, 40, 40) * 2) / 2;
    if (Array.isArray(d.pos)) A.pos = A.pos.map((_, i) => (d.pos[i] && Math.hypot(d.pos[i].x - 252, d.pos[i].y - 336) <= 160 ? {x: d.pos[i].x, y: d.pos[i].y} : null)); A.grown = d.grown === true && A.pos.every(Boolean);
    for (const q of M.DRUGS) { const v = obj(d.done)[q.id]; if (A.grown && Number.isFinite(v)) A.done[q.id] = num(v, 6, 40, 6); for (const k of ["0", "1"]) { const m = obj(d.mic)[k + q.id]; if (M.MICS.includes(m)) A.mic[k + q.id] = m; } }
    const k = obj(s.course), K = o.course; K.days = int(k.days, 0, 10, 3); if (DOSES.includes(k.dose)) K.dose = k.dose; if (Array.isArray(k.log)) K.log = k.log.filter(a => a && Number.isFinite(a.days) && DOSES.includes(a.dose)).slice(-30).map(a => ({days: a.days, dose: a.dose, cured: a.cured === true}));
    return o;
}

export default {
    id: "med_microbe",
    title: "Bakteriyalar və antibiotik",
    goal: "Bakteriyaların böyüməsini və sayını ölçün, antibioqram qurun və yarımçıq müalicənin davamlılığı necə artırdığını modeldə görün.",
    tasks: [
        {id: "doubling", text: "37 °C-də böyümə əyrisinin düz hissəsində iki nöqtə seçib ikiləşmə vaxtını 10 % dəqiqliklə ölçün"},
        {id: "temperature", text: "Ən azı 4 temperaturda ikiləşmə vaxtını yazın: biri 28 °C və ya aşağı, biri 41 °C və ya yuxarı olsun"},
        {id: "cfu", text: "30–300 koloniya verən durulaşdırmanı tapın, koloniyaları sayın və ilkin kulturanın KƏV/ml qiymətini hesablayın"},
        {id: "zones", text: "Dörd diski kasaya düzün, zonaları 1 mm dəqiqliklə ölçüb həssas, aralıq və ya davamlı kimi qiymətləndirin"},
        {id: "mic", text: "Eyni antibiotikin MİK qiymətini iki ştammda oxuyun və MİK-i ən azı 8 dəfə fərqlənən antibiotiki tapın"},
        {id: "course", text: "Eyni dozada iki kursu müqayisə edin: birində bakteriya yenidən artsın, uzununda isə sıfıra ensin. Davamlıların payı necə dəyişir?"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, D = createDraw(kit), st = restore(ctx.saved), sparks = stage.add(kit.fx.createParticles({z: 90}));
        const api = {
            log(cells) { table.add(cells); ctx.sound?.play("click"); },
            win(id, text) { ctx.sound?.play("ding"); ctx.hint(text); ctx.complete?.(id); sparks.emit({x: 600, y: 90, count: 34, kind: "spark", angle: 1.57, spread: 5, speed: 360, life: 0.9, size: 4, color: "#ffd880", gravity: 380, drag: 1.3}); },
        };
        const meas = ctx.side.section("Ölçmələr"), reads = {
            growth: meas.readouts([{id: "N", label: "Hüceyrə/ml", color: "#1f7f86"}, {id: "t", label: "Vaxt", unit: "saat", digits: 1}, {id: "n", label: "İkiləşmə sayı", digits: 1}, {id: "td", label: "İkiləşmə vaxtı", unit: "dəq", digits: 1, color: "#c8502f"}]),
            count: meas.readouts([{id: "k", label: "Durulaşdırma"}, {id: "m", label: "Sayılan koloniya", digits: 0, color: "#c8502f"}, {id: "w", label: "Kasa saymağa"}, {id: "c", label: "Cavab, KƏV/ml", color: "#1f7f86"}]),
            disc: meas.readouts([{id: "st", label: "Ştamm", digits: 0}, {id: "cal", label: "Ştangenpərgar", unit: "mm", digits: 1, color: "#c8502f"}, {id: "dn", label: "Ölçülən zona"}, {id: "mic", label: "MİK, mq/l", color: "#1f7f86"}]),
            course: meas.readouts([{id: "S", label: "Həssas", color: "#2a8f96"}, {id: "R", label: "Davamlı", color: "#e0702c"}, {id: "sh", label: "Davamlıların payı"}, {id: "C", label: "Dərman (şərti vahid)", digits: 1, color: "#7e6bd0"}]),
        };
        const modeC = ctx.side.section("İş yeri").chips({options: MODES.map(([value, label]) => ({value, label})), value: st.mode, onChange: setMode});
        const rooms = {growth: createGrowth(ctx, st, D, api), count: createCount(ctx, st, D, api), disc: createDisc(ctx, st, D, api), course: createCourse(ctx, st, D, api)};
        const NOTES = {
            growth: "Əyri Baranyi–Roberts modeli ilə (lag, üstlü və durğun faza), temperaturun təsiri Rosso modeli ilə hesablanır. İkiləşmə vaxtı T₂ = Δt / lg₂(N₂/N₁). Hər sayımda təxminən 4 % təsadüfi xəta var. Ştamm şərtidir, mikroskopda çubuqların sayı miqyassızdır.",
            count: "KƏV koloniya əmələ gətirən vahid deməkdir. Kasaya düşən hüceyrələrin sayı Puasson paylanması ilə dəyişir, ona görə çox kiçik say etibarsızdır. 300-dən çox koloniya isə bir-birinə qarışır.",
            disc: "Dərman diskdən aqara yayılır, bakteriya yalnız qatılıq kifayət etməyən yerdə böyüyür. Zona MİK-in loqarifmi ilə təxminən xətti azalır. MİK böyüməni dayandıran ən kiçik qatılıqdır. Antibiotiklər, ştammlar və hədlər şərtidir, real müalicə üçün işlədilmir.",
            course: "İki populyasiya: həssas və hər 100 000 hüceyrədən biri davamlı (MİK-i 4 dəfə böyük). Dərman gündə iki dəfə qəbul olunur, yarımparçalanma 4 saatdır; immunitet yalnız az sayda bakteriyanı təmizləyə bilir. Bu, şərti modeldir. Real kursun müddətini həkim təyin edir.",
        };
        const how = ctx.side.section("Necə işləyir").note("");
        const table = ctx.bottom.table({columns: ["İş", "Şərait", "Nəticə", "Qeyd"], empty: "Hələ ölçmə yoxdur. Dörd iş yerinin nəticələri bura yazılacaq."});
        if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows);
        let tabHot = -1; const tab = i => ({x: 8 + i * 71, y: 12, w: 69, h: 38});
        stage.add({z: 80, cursor: "pointer", hit(p) { tabHot = MODES.findIndex((_, i) => { const t = tab(i); return p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h; }); return tabHot >= 0; }, onClick() { if (tabHot >= 0) setMode(MODES[tabHot][0]); }, draw(g) { MODES.forEach(([id, s], i) => D.button(g, tab(i), s, {on: st.mode === id, hot: tabHot === i, size: 14})); }});
        function setMode(m) { if (m !== st.mode) rooms[st.mode].leave?.(); st.mode = m; show(); ctx.changed(); }
        function show() {
            modeC.set(st.mode); how.set(NOTES[st.mode]);
            for (const id in rooms) { const off = id !== st.mode; reads[id].el.hidden = off; rooms[id].sections.forEach(s => { s.hidden = off; }); if (rooms[id].chart) rooms[id].chart.hidden = off; }
            rooms[st.mode].hint();
        }
        stage.on("overlay", () => rooms[st.mode].read(reads[st.mode]));
        for (const id in rooms) rooms[id].sync(); show();
        return {
            save: () => ({mode: st.mode, growth: {...st.growth, at: +st.growth.at.toFixed(3)}, count: st.count, disc: st.disc, course: st.course, rows: table.rows()}),
            reset() { const f = fresh(); st.mode = f.mode; for (const k of ["growth", "count", "disc", "course"]) Object.assign(st[k], f[k]); table.clear(); for (const id in rooms) rooms[id].sync(); show(); },
            destroy() { for (const id in rooms) rooms[id].leave?.(); },
        };
    },
};
