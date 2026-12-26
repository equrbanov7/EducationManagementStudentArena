"use strict";
// «Sorğu və seçmə» (Sosial iş otağı): seçmə üsulları, qiymət və interval, 1/√n qanunu, sürüşmə və tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let M, E, kit, city;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-soc-survey-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["experiments", "kit"]) fs.mkdirSync(path.join(tmp, dir));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f.startsWith("soc_survey"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    for (const f of ["fx.js", "draw.js"]) fs.copyFileSync(path.join(ROOM, "kit", f), path.join(tmp, "kit", f));
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/soc_survey_model.js"); E = (await load("experiments/soc_survey.js")).default; city = M.createCity(2026);
    kit = {fx: await load("kit/fx.js"), draw: await load("kit/draw.js"), fmt: (v, d) => (typeof v === "number" ? v.toFixed(d ?? 0).replace(".", ",") : String(v))};
});
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

/** Saxta qabıq: panel idarələri etiketlə yazılır, səhnənin qarmaqları və obyektləri toplanır, kətan Proxy-dir. */
function shell(saved) {
    const any = () => new Proxy(function () {}, {get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any()), apply: () => any(), set: () => true});
    const ui = {buttons: {}, sliders: {}, chips: {}, toggles: {}, read: {}, done: [], toasts: [], hooks: {update: [], background: [], overlay: []}, objects: []};
    const panel = () => ({
        section: panel, row: panel, note: () => ({set() {}}), legend: () => ({}), readouts: () => ({set: (id, v) => { ui.read[id] = v; }}),
        button: o => { ui.buttons[o.label] = o; return {setLabel() {}, disable() {}}; }, slider: o => { ui.sliders[o.label] = o; return {set() {}, get: () => 0, disable() {}}; },
        chips: o => { ui.chips[o.label] = o; return {set() {}, get: () => 0}; }, toggle: o => { ui.toggles[o.label] = o; return {set() {}, get: () => false}; },
        chart: () => ({set() {}, guides() {}}), table: () => ({add() {}, clear() {}, rows: () => [], load() {}}),
    });
    const stage = {W: 1200, H: 720, time: 0, pointer: {x: 0, y: 0}, on: (k, fn) => ui.hooks[k].push(fn), add: o => (ui.objects.push(o), o), remove() {}, tween: (target, to) => { Object.assign(target, to); return Promise.resolve(); }, shake() {}, changed() {}};
    const ctx = {stage, kit, saved, side: panel(), bottom: panel(), changed() {}, toast: text => ui.toasts.push(text), hint() {}, announce() {}, complete: id => { if (!ui.done.includes(id)) ui.done.push(id); }, sound: {play() {}}};
    ui.inst = E.mount(ctx); ui.stage = stage;
    ui.frames = (n = 3) => { const g = any(); for (let k = 0; k < n; k++) { stage.time += 0.016; ui.hooks.update.forEach(fn => fn(0.016, 0.016)); ui.objects.forEach(o => o.update?.(0.016, stage, 0.016)); ui.hooks.background.forEach(fn => fn(g, stage)); ui.objects.forEach(o => o.draw?.(g, stage, {})); ui.hooks.overlay.forEach(fn => fn(g, stage)); } };
    ui.tap = p => { const o = ui.objects.find(x => x.onPointerDown && x.hit(p)); assert.ok(o, "toxunulan yerdə obyekt yoxdur"); o.onPointerDown(p).up(p); };
    ui.dragTo = (a, b) => { const o = ui.objects.find(x => x.onPointerDown && x.hit(a)), h = o.onPointerDown(a); h.move({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}); h.move(b); h.up(b); };
    return ui;
}

test("şəhər: toxumla eyni qurulur, məhəllə payları və fikir payları verilənlərlə üst-üstə düşür", () => {
    const again = M.createCity(2026); assert.deepEqual(Array.from(again.yes), Array.from(city.yes)); assert.equal(city.n, M.POP); assert.equal(city.strata.reduce((a, s) => a + s.size, 0), M.POP);
    city.strata.forEach((s, k) => { near(s.size / M.POP, M.DISTRICTS[k].share, 0.001); near(s.p, M.DISTRICTS[k].p, 0.002); let y = 0; for (let i = s.from; i < s.from + s.size; i++) { y += city.yes[i]; assert.equal(city.d[i], k); } near(y / s.size, s.p, 1e-12); });
    near(city.p, M.DISTRICTS.reduce((a, d) => a + d.share * d.p, 0), 0.002); for (let i = 0; i < M.POP; i++) assert.ok(city.x[i] > 0 && city.x[i] < 1 && city.y[i] > 0 && city.y[i] < 1 && city.visit[i] > 0 && city.loud[i] > 0);
});
test("seçmə: təkrarsızdır, ölçüsü dəqiqdir, təbəqəli seçmə məhəllə paylarını saxlayır", () => {
    for (const m of ["srs", "strat", "conv", "vol"]) for (const n of [20, 260, 1000]) { const idx = M.sample(city, m, n, M.seeded(n + m.length)); assert.equal(idx.length, n); assert.equal(new Set(idx).size, n); assert.ok(idx.every(i => i >= 0 && i < M.POP)); }
    const a = M.allocate(city, 260); assert.equal(a.reduce((x, y) => x + y, 0), 260); a.forEach((k, s) => assert.ok(Math.abs(k - 260 * city.strata[s].size / M.POP) < 1));
    const cnt = [0, 0, 0, 0, 0]; M.sample(city, "strat", 260, M.seeded(4)).forEach(i => cnt[city.d[i]]++); assert.deepEqual(cnt, a);
    assert.equal(M.cleanN(7), 20); assert.equal(M.cleanN(5000), 1000); assert.equal(M.cleanN(NaN), 100); assert.equal(M.cleanN(333), 340);
});
test("qiymət və interval: düsturla eynidir; n = N olanda xəta sıfırdır", () => {
    const idx = M.sample(city, "srs", 400, M.seeded(9)), e = M.estimate(city, idx, 0, "srs"), yes = idx.filter(i => city.yes[i]).length;
    assert.equal(e.yes, yes); near(e.p, yes / 400); near(e.se, Math.sqrt(e.p * (1 - e.p) / 400 * (1 - 400 / 5000))); near(e.margin, 1.96 * e.se); near(e.hi - e.lo, 2 * e.margin);
    const all = Array.from({length: M.POP}, (_, i) => i), full = M.estimate(city, all, 0, "srs"); near(full.p, city.p); near(full.margin, 0); near(M.theorySd(0.5, 100, 1e12), 0.05, 1e-9); near(M.theorySd(0.5, 400, 1e12), 0.025, 1e-9);
});
test("sualın ifadəsi: yönləndirən sual yalnız qəti fikri olmayanların cavabını dəyişir", () => {
    const up = M.shareUnder(city, 1), down = M.shareUnder(city, -1); near(M.shareUnder(city, 0), city.p); near(up - city.p, (1 - city.p) * M.SOFT, 0.02); near(city.p - down, city.p * M.SOFT, 0.02);
    for (let i = 0; i < 500; i++) { assert.ok(M.answer(city, i, 1) >= city.yes[i] && M.answer(city, i, -1) <= city.yes[i]); if (city.firm[i] >= M.SOFT) assert.equal(M.answer(city, i, 1), city.yes[i]); }
});
test("seriyalar: təsadüfi seçmə sürüşmür və 1/√n ilə daralır, rahat və könüllü seçmə sürüşür və n ilə düzəlmir", () => {
    const run = (m, n, w = 0, s = 1) => M.series(city, m, n, w, M.REPS, M.seeded(s * 131 + n));
    const a = run("srs", 100), b = run("srs", 400); assert.ok(Math.abs(a.bias) < 0.01 && Math.abs(b.bias) < 0.006); near(a.sd, M.theorySd(city.p, 100), 0.006); near(b.sd, M.theorySd(city.p, 400), 0.003); assert.ok(a.sd / b.sd > 1.7 && a.sd / b.sd < 2.5); assert.ok(a.cover > 0.9 && b.cover > 0.9);
    const st = run("strat", 400); assert.ok(Math.abs(st.bias) < 0.006 && st.sd < 0.93 * b.sd && st.cover > 0.9, `təbəqəli ${st.sd} / ${b.sd}`);
    const c1 = run("conv", 200), c2 = run("conv", 800), v = run("vol", 400); assert.ok(c1.bias > 0.15 && c2.bias > 0.15 && c2.sd < c1.sd && c1.cover < 0.05); assert.ok(v.bias < -0.15 && v.cover < 0.05);
    const h = M.histogram(a.ests); assert.equal(h.reduce((x, y) => x + y, 0), M.REPS); assert.equal(h.length, 50);
});
test("tapşırıq qaydaları: boş siyahı və yarımçıq sübut bağlamır", () => {
    const R = (m, n, sd, o = {}) => ({m, n, w: 0, mean: 0.46, sd, cover: 0.95, bias: 0, ...o}), all = [M.rootN, M.biasShown, M.strataWin, M.wordingShift, M.coverage];
    for (const f of all) { assert.ok(!f([])); assert.ok(!f([R("srs", 100, 0.05)])); }
    assert.ok(M.rootN([R("srs", 100, 0.05), R("srs", 400, 0.025)]) && !M.rootN([R("srs", 100, 0.05), R("strat", 400, 0.025)]) && !M.rootN([R("srs", 100, 0.05), R("srs", 300, 0.025)]) && !M.rootN([R("conv", 100, 0.05), R("conv", 400, 0.025)]));
    assert.ok(M.biasShown([R("conv", 200, 0.03, {bias: 0.2}), R("conv", 400, 0.02, {bias: 0.2})]) && !M.biasShown([R("conv", 200, 0.03, {bias: 0.2}), R("conv", 300, 0.02, {bias: 0.2})]) && !M.biasShown([R("conv", 200, 0.03, {bias: 0.2}), R("conv", 400, 0.02, {bias: 0.01})]));
    assert.ok(M.strataWin([R("srs", 400, 0.024), R("strat", 400, 0.02)]) && !M.strataWin([R("srs", 400, 0.024), R("strat", 400, 0.023)]) && !M.strataWin([R("srs", 400, 0.024), R("strat", 200, 0.02)]));
    assert.ok(M.wordingShift([R("srs", 400, 0.02), R("srs", 400, 0.02, {w: 1, mean: 0.58})]) && !M.wordingShift([R("srs", 200, 0.02), R("srs", 200, 0.02, {w: 1, mean: 0.58})]) && !M.wordingShift([R("srs", 400, 0.02), R("strat", 400, 0.02, {w: 1, mean: 0.58})]));
    assert.ok(M.coverage([R("srs", 100, 0.05), R("vol", 200, 0.03, {cover: 0})]) && !M.coverage([R("srs", 100, 0.05, {cover: 1}), R("vol", 200, 0.03, {cover: 0})]) && !M.coverage([R("srs", 100, 0.05), R("vol", 100, 0.03, {cover: 0})]));
    const e = M.estimate(city, M.sample(city, "srs", 600, M.seeded(1)), 0, "srs"); assert.ok(M.marginOk(e, "srs", 0) && !M.marginOk(e, "conv", 0) && !M.marginOk(e, "srs", 1) && !M.marginOk(null, "srs", 0));
    assert.ok(!M.marginOk(M.estimate(city, M.sample(city, "srs", 100, M.seeded(1)), 0, "srs"), "srs", 0) && !M.marginOk(M.estimate(city, M.sample(city, "srs", 1000, M.seeded(1)), 0, "srs"), "srs", 0));
    for (const bad of [null, 3, {m: "zz", n: 100, w: 0, mean: 0.5, sd: 0.1, cover: 1, bias: 0}, {m: "srs", n: 1e9, w: 0, mean: 0.5, sd: 0.1, cover: 1, bias: 0}, {m: "srs", n: 100, w: 2, mean: 0.5, sd: 0.1, cover: 1, bias: 0}, {m: "srs", n: 100, w: 0, mean: "a", sd: 0.1, cover: 1, bias: 0}]) assert.equal(M.cleanRun(bad), null);
});
test("modul müqaviləsi və ekran: açılışda tapşırıq bağlanmır, pozulmuş yaddaş sındırmır", () => {
    assert.equal(E.id, "soc_survey"); assert.ok(E.title && E.goal && typeof E.mount === "function"); assert.equal(E.tasks.length, 6);
    for (const saved of [undefined, null, 7, {method: "?", w: 9, n: "x", runs: [1, {m: "srs"}, null], single: {m: "srs", w: 0, n: 1, p: 7}, census: "yes"}]) { const ui = shell(saved); ui.frames(4); assert.equal(ui.inst.save().runs.length, 0); assert.ok(JSON.stringify(ui.inst.save()).length < 20000); ui.inst.reset(); ui.frames(2); ui.inst.destroy(); assert.deepEqual(ui.done, []); }
});
test("ekran: bütün tapşırıqlar idarələrlə həll olunur", () => {
    const ui = shell(null), set = (m, n, w = 0) => { ui.chips["Seçmə üsulu"].onChange(m); ui.chips["Sualın ifadəsi"].onChange(String(w)); ui.sliders["Seçmə ölçüsü n"].onInput(n); }, series = () => { ui.buttons["Seriya: 300 sorğu"].onClick(); ui.frames(2); };
    ui.buttons["Sorğu apar"].onClick(); ui.frames(3); assert.deepEqual(ui.done, []);                         // n = 100: xəta həddi böyükdür
    set("srs", 1000); ui.buttons["Sorğu apar"].onClick(); assert.deepEqual(ui.done, []);                      // dəqiqdir, amma 700 nəfərdən çoxdur
    set("conv", 600); ui.buttons["Sorğu apar"].onClick(); assert.deepEqual(ui.done, []);                      // rahat seçmə sayılmır
    set("srs", 600); ui.buttons["Sorğu apar"].onClick(); ui.frames(2); assert.deepEqual(ui.done, ["margin"]);
    set("srs", 100); series(); assert.deepEqual(ui.done, ["margin"]); set("srs", 400); series(); assert.ok(ui.done.includes("root-n"));
    set("strat", 400); series(); assert.ok(ui.done.includes("strata"));
    set("srs", 400, 1); series(); assert.ok(ui.done.includes("wording"));
    set("conv", 200); series(); set("conv", 400); series(); set("vol", 200); series(); assert.ok(!ui.done.includes("bias") && !ui.done.includes("coverage"));   // həqiqi pay hələ məlum deyil
    ui.buttons["Siyahıyaalma (hamını soruş)"].onClick(); ui.frames(3); assert.equal(ui.done.length, 6); assert.equal(ui.read.truth, "46,2 %");
    const back = shell(ui.inst.save()); back.frames(2); assert.equal(back.inst.save().runs.length, 7); assert.deepEqual(back.done, []); assert.equal(back.read.truth, "46,2 %");
    ui.buttons["Seriyaları sil"].onClick(); assert.equal(ui.inst.save().runs.length, 0);
});
