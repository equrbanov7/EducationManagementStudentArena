"use strict";
// «Meşə idarəsi»: artım əyrisi və orta artımın maksimumu, sıxlıqdan asılı artım, illik uçot (böyümə − itki − kəsim),
// toxumlu risklər, tapşırıqların əlçatanlığı və səhnənin saxta kətanda qurulması (jsdom).
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOM, copyTree} = require("./science_room_helper");

let tmp, M, meta, kit;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-agro-forest-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit"));
    fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments")).filter(n => n.startsWith("agro_forest"))) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const load = file => import(pathToFileURL(path.join(tmp, file)).href);
    M = await load("experiments/agro_forest_model.js");
    meta = (await load("experiments/agro_forest.js")).default;
    kit = (await load("kit/index.js")).kit;
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const SEED = 2026, GOOD = {rot: 54, cap: 1, thin: true, trig: 0.9, target: 0.7};
const run = (plan, seed = SEED, years = 100) => { const S = M.createForest(seed); for (let i = 0; i < years; i++) M.step(S, typeof plan === "function" ? plan(S) : plan); return S; };
const sum = (S, f) => S.hist.reduce((s, r) => s + f(r), 0);

test("growth curve: Chapman–Richards, mean increment culminates where it meets the current one", () => {
    near(M.vfull(0), 0); assert.ok(M.vfull(300) > 0.99 * M.VMAX && M.vfull(300) < M.VMAX);
    for (let a = 1; a < 200; a++) assert.ok(M.vfull(a + 1) > M.vfull(a));
    const R = M.culmination(); assert.ok(R > 45 && R < 65, String(R));
    near(1 - Math.exp(-M.K * R), 3 * M.K * R * Math.exp(-M.K * R), 0.02);         // d(V/a)/da = 0
    assert.ok(M.caiFull(R - 10) > M.mai(M.vfull(R - 10), R - 10) && M.caiFull(R + 10) < M.mai(M.vfull(R + 10), R + 10));
    near(M.mai(300, 60), 5); near(M.mai(10, 0), 0);
});
test("density response: full stand follows the curve, moderate thinning grows best, sparse stand wastes space", () => {
    near(M.phi(1), 1); near(M.phi(0), 0); assert.ok(M.phi(0.7) > 1.05 && M.phi(0.8) > M.phi(1) && M.phi(0.4) < M.phi(0.65) && M.phi(0.3) < 0.7);
    const c = {age: 40, V: M.vfull(40)}; near(M.density(c), 1); near(M.density({age: 40, V: 0.5 * M.vfull(40)}), 0.5); near(M.density({age: 0, V: 0}), 1);
    assert.deepEqual([0, 19, 20, 59, 60, 140].map(M.classOf), [0, 0, 1, 2, 3, 3]);
});
test("randomness is seeded and independent of history", () => {
    near(M.chance(5, 17, 3, 1), M.chance(5, 17, 3, 1)); assert.notEqual(M.chance(5, 17, 3, 1), M.chance(5, 18, 3, 1));
    let s = 0; for (let i = 0; i < 4000; i++) { const v = M.chance(9, i, i % 60, 1); assert.ok(v >= 0 && v < 1); s += v; } near(s / 4000, 0.5, 0.03);
    assert.deepEqual(run(GOOD).hist.map(r => r.stock), run(GOOD).hist.map(r => r.stock));
});
test("yearly accounts balance: stock change = growth − losses − thinning − felling", () => {
    for (const plan of [GOOD, {rot: 80, cap: 0, thin: false}, {rot: 40, cap: 3, thin: true, trig: 0.8, target: 0.6}]) {
        const S = M.createForest(SEED); let prev = M.stock(S);
        for (let y = 0; y < 100; y++) { const r = M.step(S, plan); near(r.stock, prev + r.inc - r.loss - r.thin - r.cut, 1e-6); prev = r.stock; assert.equal(r.cls.reduce((a, b) => a + b, 0), M.N); }
        assert.equal(M.step(S, plan), null); assert.equal(S.year, M.YEARS);
        for (const c of S.cells) assert.ok(c.V >= 0 && c.V <= M.vfull(c.age) + 1e-9);
    }
    const p = M.cleanPlan({rot: 999, cap: -3, trig: "x", target: 7}); assert.deepEqual([p.rot, p.cap, p.thin, p.trig, p.target], [120, 0, false, 0.9, 0.9]);
});
test("felling by hand is booked into the next year and replays identically", () => {
    const A = M.createForest(SEED), i = A.cells.findIndex(c => c.age > 50), v = A.cells[i].V;
    near(M.fell(A, i), v); assert.equal(M.fell(A, i), 0); near(M.totalHarvest(A), v); const r = M.step(A, {rot: 80, cap: 0}); near(r.cut, v); assert.equal(A.cells[i].age, 1);
    const B = M.createForest(SEED); M.fell(B, i); M.step(B, {rot: 80, cap: 0}); near(M.stock(A), M.stock(B));
});
test("risk: dense and over-aged stands lose wood, thinning protects", () => {
    assert.ok(M.pestRisk({age: 50, V: M.vfull(50)}) > 10 * M.pestRisk({age: 50, V: 0.7 * M.vfull(50)}) && M.pestRisk({age: 95, V: 100}) > 0.03);
    const wild = run({rot: 80, cap: 0, thin: false}), kept = run(GOOD);
    assert.ok(sum(wild, r => r.loss) > 5 * sum(kept, r => r.loss));
    assert.ok(wild.hist.some(r => r.ev.some(e => e.kind === "fire")) && wild.hist.some(r => r.ev.some(e => e.kind === "pest")));
});
test("tasks: leaving the forest alone closes nothing, a sound plan closes all five", () => {
    const idle = run({rot: 80, cap: 0, thin: false});
    assert.ok(!M.thinDone(idle.hist) && !M.sustained(idle.hist) && !M.calm(idle.hist) && !idle.hist.some(r => M.balanced(r.cls)) && !M.centuryDone(idle));
    assert.ok(!M.balanced(M.classes(M.createForest(SEED))) && !M.maiFound([], 80));
    const good = run(GOOD);
    assert.ok(M.thinDone(good.hist) && M.sustained(good.hist) && M.calm(good.hist) && good.hist.some(r => M.balanced(r.cls)) && M.centuryDone(good));
    assert.ok(M.totalHarvest(good) >= M.GOAL.total * 1.02 && M.stock(good) >= M.GOAL.keep * 1.03, "ehtiyat payı azdır");
    // pis planlar: seyrəltməsiz (itki çox), talan (ehtiyat qalmır), çox seyrəltmə (artım itir), çox gec kəsim
    const noThin = run({rot: 54, cap: 1, thin: false}); assert.ok(!M.calm(noThin.hist) && !M.thinDone(noThin.hist) && !M.centuryDone(noThin));
    const loot = run({rot: 30, cap: 6, thin: true, trig: 0.9, target: 0.7}); assert.ok(!M.centuryDone(loot) && !M.sustained(loot.hist) && !loot.hist.some(r => M.balanced(r.cls)));
    assert.ok(!M.centuryDone(run({...GOOD, target: 0.5})) && !M.centuryDone(run({...GOOD, rot: 100})) && !M.sustained(run({...GOOD, cap: 2}).hist));
    assert.ok(!M.centuryDone(run(GOOD, SEED, 99)));
});
test("rotation task needs a real journal and the culmination age", () => {
    const S = M.createForest(SEED), by = a => S.cells.filter(c => c.age > 0).sort((x, y) => Math.abs(x.age - a) - Math.abs(y.age - a))[0];
    const rows = [10, 30, 50, 70].map(by).map(c => ({age: c.age, V: c.V})), R = M.culmination();
    assert.ok(M.maiFound(rows, R) && M.maiFound(rows, R + 6) && !M.maiFound(rows, R + 7) && !M.maiFound(rows, 80) && !M.maiFound(rows.slice(0, 3), R));
    assert.ok(!M.maiFound([50, 51, 52, 53].map(a => ({age: a, V: 300})), R), "yaşlar bir-birinə yaxındır");
});

// ── səhnə: saxta kətan ───────────────────────────────────────
function page(saved = null) {
    const dom = new JSDOM('<!doctype html><body><div id="host"><canvas></canvas></div><div id="side"></div><div id="bottom"></div></body>', {pretendToBeVisual: true});
    const frames = [], grad = {addColorStop() {}}, store = {};
    let drawn = 0;
    const g = new Proxy(store, {get: (t, k) => (k in t ? t[k] : k === "measureText" ? s => ({width: String(s).length * 7}) : /^create\w+Gradient$/.test(String(k)) ? () => grad : () => { drawn++; }), set: (t, k, v) => { t[k] = v; return true; }});
    dom.window.HTMLCanvasElement.prototype.getContext = () => g;
    Object.defineProperty(dom.window.HTMLElement.prototype, "offsetParent", {get() { return this.parentNode; }});
    class RO { observe() {} disconnect() {} }
    const raf = fn => frames.push(fn);
    Object.assign(dom.window, {ResizeObserver: RO, requestAnimationFrame: raf, cancelAnimationFrame() {}});
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: RO, requestAnimationFrame: raf, cancelAnimationFrame() {}});
    const $ = id => dom.window.document.getElementById(id), stage = kit.createStage($("host").firstChild, {width: meta.width, height: meta.height});
    const log = {done: new Set(), toasts: [], changed: 0};
    const ctx = {stage, kit, side: kit.createPanel($("side")), bottom: kit.createPanel($("bottom")), saved, changed: () => { log.changed++; }, toast: (text, o) => log.toasts.push({text, ...o}), hint() {}, announce() {}, complete: id => log.done.add(id)};
    let now = 0;
    const run = n => { for (let i = 0; i < n; i++) for (const fn of frames.splice(0)) fn((now += 40)); };
    const press = (p, moves = []) => { const o = stage.objects.filter(q => q.hit?.(p)).sort((a, b) => (b.z ?? 0) - (a.z ?? 0))[0]; assert.ok(o, `heç nə tutulmadı: ${p.x}, ${p.y}`); const h = o.onPointerDown(p); for (const q of moves) h.move?.(q); h.up?.(moves[moves.length - 1] || p); };
    const button = text => [...dom.window.document.querySelectorAll("button")].find(b => b.textContent.trim() === text);
    const slide = (label, value) => { const lab = [...dom.window.document.querySelectorAll("label")].find(l => l.textContent === label), inp = dom.window.document.getElementById(lab.htmlFor); inp.value = value; inp.dispatchEvent(new dom.window.Event("input")); inp.dispatchEvent(new dom.window.Event("change")); };
    return {dom, ctx, log, stage, run, press, button, slide, drawn: () => drawn, close: () => { stage.destroy(); dom.window.close(); }};
}
test("contract: id, title, goal, 6 unique tasks, mount", () => {
    assert.equal(meta.id, "agro_forest"); assert.ok(meta.title.length > 3 && meta.goal.length > 20 && typeof meta.mount === "function");
    assert.equal(meta.tasks.length, 6); assert.equal(new Set(meta.tasks.map(t => t.id)).size, 6);
});
test("scene mounts on a fake canvas; plan, journal and a century close the tasks; state restores", () => {
    const P = page(), inst = meta.mount(P.ctx); P.run(30);
    assert.ok(P.drawn() > 3000, "səhnə çəkilməyib"); assert.equal(P.log.done.size, 0, "ilkin vəziyyətdə tapşırıq bağlanmamalıdır");
    P.button("10 il").click(); P.run(5); assert.equal(inst.save().log.length, 10); assert.equal(P.log.done.size, 0, "plansız 10 il heç nə bağlamır");
    P.button("Yenidən başla").click(); assert.equal(inst.save().log.length, 0);
    // jurnal: yaşları fərqli dörd sahə → dövriyyə yaşı
    const S0 = M.createForest(2026), cell = i => ({x: 24 + (i % 10) * 78 + 39, y: 136 + Math.floor(i / 10) * 92 + 46});
    const pick = a => S0.cells.map((c, i) => ({i, d: Math.abs(c.age - a)})).filter(o => S0.cells[o.i].age > 0).sort((x, y) => x.d - y.d)[0].i;
    for (const i of [...new Set([10, 30, 50, 70].map(pick))]) { P.press(cell(i)); assert.equal(inst.save().sel, i); P.button("Jurnala yaz").click(); }
    assert.equal(inst.save().rows.length, 4); assert.ok(!P.log.done.has("mai"));
    P.slide("Dövriyyə yaşı (baş kəsim)", 54); assert.ok(P.log.done.has("mai"));
    P.slide("İllik baş kəsim", 1); [...P.dom.window.document.querySelectorAll("button.lab-toggle")].find(b => b.textContent.includes("Seyrəltmə")).click();
    assert.deepEqual(inst.save().plan, {rot: 54, cap: 1, thin: true, trig: 0.9, target: 0.7});
    for (let i = 0; i < 10; i++) { P.button("10 il").click(); P.run(3); }
    assert.deepEqual([...P.log.done].sort(), ["balance", "calm", "century", "mai", "sustain", "thin"]);
    const snap = JSON.parse(JSON.stringify(inst.save())); assert.equal(snap.log.length, 100); inst.destroy(); P.close();
    const Q = page(snap), again = meta.mount(Q.ctx); Q.run(10); assert.deepEqual(again.save(), snap);
    Q.button("1 il").click(); assert.equal(again.save().log.length, 100, "100 ildən sonra il keçmir"); again.destroy(); Q.close();
    // əl ilə kəsim və avtomatik gediş
    const A = page(), auto = meta.mount(A.ctx); A.press(cell(pick(70))); A.button("Bu sahəni kəs").click(); assert.equal(auto.save().fells.length, 1);
    [...A.dom.window.document.querySelectorAll("button.lab-toggle")].find(b => b.textContent.includes("İllər özü keçsin")).click(); A.run(60);
    assert.ok(auto.save().log.length >= 3, "avtomatik rejimdə illər keçməlidir"); assert.equal(auto.save().fells.length, 0);
    const mid = JSON.parse(JSON.stringify(auto.save())); auto.reset(); assert.equal(auto.save().log.length, 0); auto.destroy(); A.close();
    const B = page(mid), back = meta.mount(B.ctx); B.run(3); assert.deepEqual(back.save(), mid); back.destroy(); B.close();
    const R = page({plan: {rot: "x"}, log: [null, {p: 5, f: [999, -1, "a"]}], rows: [{age: 1}, 7], fells: [1e9], sel: 400}), odd = meta.mount(R.ctx); R.run(5);
    assert.equal(odd.save().rows.length, 0); assert.equal(odd.save().log.length, 2); odd.destroy(); R.close();
});
