"use strict";
// «Bələdiyyə büdcəsi» (Diplomatiya və idarəçilik otağı): gəlir/xərc hesabı, Laffer zirvəsi, sel və ehtiyat fondu,
// tapşırıqların əlçatanlığı (ilkin plan heç birini bağlamır, düşünülmüş plan bağlayır) və səhnənin saxta ctx ilə qurulması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOM, copyTree} = require("./science_room_helper");

let M, mod, kit, g;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-pol-budget-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit"));
    fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (f.startsWith("pol_budget")) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    global.window = dom.window; global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = () => 0;
    g = new Proxy({}, {get: (t, k) => (k === "measureText" ? () => ({width: 40}) : k in t ? t[k] : () => ({addColorStop() {}})), set: (t, k, v) => { t[k] = v; return true; }});
    dom.window.HTMLCanvasElement.prototype.getContext = () => g;
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    M = await load("experiments/pol_budget_model.js"); mod = (await load("experiments/pol_budget.js")).default; kit = (await load("kit/index.js")).kit;
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const FULL = {roads: 20, schools: 24, health: 22, waste: 10, parks: 8};
const run = (seed, rule) => { const c = M.createCity(seed); while (c.year < M.YEARS) M.closeYear(c, rule(c)); return c; };
const wise = c => ({t1: 2.7, t2: 5, save: c.year + 1 <= c.flood ? 6 : 0, spend: FULL});

/** Saxta qabıq: səhnə obyektləri və qarmaqlar toplanır, kadr əl ilə çəkilir. */
function shell(saved = null) {
    const hooks = {update: [], background: [], overlay: []}, objects = [], done = new Set(), toasts = [];
    const side = document.createElement("div"), bottom = document.createElement("div");
    const stage = {W: 1200, H: 720, time: 0, objects, pointer: {x: 0, y: 0, inside: false}, add(o) { objects.push(o); return o; }, remove() {}, on(k, fn) { hooks[k].push(fn); return () => {}; },
        tween(target, to) { Object.assign(target, to); return Promise.resolve(); }, shake() {}, changed() {}};
    const ctx = {stage, kit, side: kit.createPanel(side), bottom: kit.createPanel(bottom), saved, changed() {}, toast: t => toasts.push(t), hint() {}, announce() {}, complete: id => done.add(id), sound: {play() {}}};
    const inst = mod.mount(ctx);
    const frame = (n = 1, dt = 0.03) => { for (let i = 0; i < n; i++) { stage.time += dt; hooks.update.forEach(f => f(dt, dt)); objects.forEach(o => o.update?.(dt, stage, dt)); hooks.background.forEach(f => f(g, stage)); objects.forEach(o => o.draw?.(g, stage, {})); } };
    const click = label => { const b = [...side.querySelectorAll("button")].find(x => x.textContent.trim() === label); assert.ok(b, "düymə yoxdur: " + label); b.click(); };
    const slide = (label, v) => { const w = [...side.querySelectorAll(".lab-slider")].find(x => x.querySelector("label").textContent.startsWith(label)); assert.ok(w, "sürgü yoxdur: " + label); const i = w.querySelector("input"); i.value = String(v); i.dispatchEvent(new window.Event("input")); i.dispatchEvent(new window.Event("change")); };
    return {inst, done, toasts, side, bottom, frame, click, slide, stage};
}

test("revenue: property tax is linear, the business levy has a Laffer peak at 8,75 %", () => {
    near(M.propRevenue(1.5), 30); near(M.bizRevenue(5, 0.8), 0.05 * 400 * 1.0 * 1.0);
    let best = 0; for (let t = 0; t <= 14; t += 0.05) if (M.bizRevenue(t, 0.6) > M.bizRevenue(best, 0.6)) best = t; near(best, M.BIZ_PEAK, 0.051);
    assert.ok(M.bizRevenue(8.5, 0.9) > M.bizRevenue(8.5, 0.5), "yaxşı yol bazanı böyüdür"); near(M.bizRevenue(14, 1), 0.14 * 400 * 0.28 * 1.05); assert.equal(M.bizRevenue(20, 1), 0);
});
test("accounts: balance = revenue − services − reserve − interest; deficit becomes debt, surplus repays it", () => {
    const c = M.createCity(31), p = M.preview(c, M.defaultPlan());
    near(p.revenue, p.prop + p.biz + M.TRANSFER); near(p.interest, M.RATE * M.DEBT0); near(p.spending, 76 + 0 + 2); near(p.balance, p.revenue - p.spending); assert.ok(p.balance < -5, "ilkin büdcə kəsirlidir");
    const r = M.closeYear(c, M.defaultPlan()); near(r.debt, M.DEBT0 - p.balance); assert.equal(c.year, 1); near(c.reserve, 0);
    const c2 = M.createCity(31), r2 = M.closeYear(c2, {t1: 3, t2: 5, save: 4, spend: FULL}); assert.ok(r2.balance > 0); near(r2.debt, M.DEBT0 - r2.balance); near(r2.reserve, 4);
});
test("quality lags behind money, overspending buys nothing, satisfaction weights sum to 1", () => {
    const a = M.AREAS[0]; near(M.target(a, a.need), 1); near(M.target(a, 3 * a.need), 1); near(M.target(a, a.need / 2), 0.5);
    const q = M.nextQuality({roads: 0.5, schools: 0.6, health: 0.6, waste: 0.7, parks: 0.5}, FULL); near(q.roads, 0.75); near(q.waste, 0.97); assert.ok(q.roads < 1);
    for (const grp of M.GROUPS) near(Object.values(grp.w).reduce((s, v) => s + v, 0), 1);
    const one = Object.fromEntries(M.AREAS.map(x => [x.id, 1])), old = M.GROUPS.find(x => x.id === "old"), biz = M.GROUPS.find(x => x.id === "biz");
    near(M.satisfaction(old, one, {t1: 1.5, t2: 5}), 100); near(M.satisfaction(old, one, {t1: 2.5, t2: 5}), 82); near(M.satisfaction(biz, one, {t1: 1.5, t2: 8.5}), 79);
    assert.ok(M.satisfaction(old, one, {t1: 2.5, t2: 9}) === M.satisfaction(old, one, {t1: 2.5, t2: 5}), "təqaüdçülər biznes rüsumuna həssas deyil");
});
test("plans are clamped and snapped; replay is deterministic; flood year depends on the seed only", () => {
    const p = M.cleanPlan({t1: 99, t2: -3, save: 7.4, spend: {roads: "x", schools: 1e9, health: 3.6}}); assert.deepEqual([p.t1, p.t2, p.save, p.spend.roads, p.spend.schools, p.spend.health], [3, 0, 7, 16, 30, 4]);
    assert.deepEqual([31, 32, 33].map(M.floodYear), [5, 6, 4]);
    const a = run(32, wise), b = M.replay(32, a.history.map(r => r.plan)); near(a.debt, b.debt); near(M.termMood(a), M.termMood(b)); assert.equal(M.closeYear(a, wise(a)), null);
});
test("flood: paid from the reserve when it is big enough, otherwise a loan and broken roads", () => {
    const saver = run(31, wise), fr = saver.history[saver.flood - 1]; assert.ok(fr.flood.covered); near(fr.flood.loan, 0); near(fr.flood.damage, M.floodDamage(fr.q.roads + 0.1), 1e-9);
    const lazy = run(31, () => M.defaultPlan()), lr = lazy.history[lazy.flood - 1]; assert.ok(!lr.flood.covered); near(lr.flood.loan, lr.flood.damage); assert.ok(lr.q.roads < lazy.history[lazy.flood - 2].q.roads);
    assert.ok(M.floodDamage(1) < M.floodDamage(0.4), "yaxşı yol-drenaj zərəri azaldır");
});
test("tasks: the starting plan closes nothing; a thought-out plan closes every task", () => {
    for (const seed of [31, 32, 33]) {
        const lazy = run(seed, () => M.defaultPlan()), h = lazy.history;
        assert.deepEqual([h.some(M.balanced), h.some(M.allHappy), M.lafferFound(h), h.some(M.floodCovered), h.some(M.debtCut), M.termWon(lazy)], [false, false, false, false, false, false]);
        const good = run(seed, wise), w = good.history;
        assert.deepEqual([w.some(M.balanced), w.some(M.allHappy), w.some(M.floodCovered), w.some(M.debtCut), M.termWon(good)], [true, true, true, true, true]);
    }
    // qənaət tək başına bəs etmir: xidməti kəsib tarazlaşdırmaq və ya şəhəri ac saxlayıb borcu bağlamaq sayılmır
    const cut = run(31, () => ({t1: 1.5, t2: 5, save: 0, spend: {roads: 10, schools: 20, health: 18, waste: 10, parks: 8}})); assert.ok(!cut.history.some(M.balanced) && !cut.history.some(M.allHappy));
    const starve = run(31, () => ({t1: 3, t2: 5, save: 0, spend: {roads: 0, schools: 0, health: 0, waste: 0, parks: 0}})); assert.ok(starve.debt === 0 && !starve.history.some(M.debtCut) && !M.termWon(starve));
    const c = M.createCity(31); for (const t2 of [5, 12, 9]) M.closeYear(c, {...M.defaultPlan(), t2}); assert.ok(M.lafferFound(c.history));
    const d = M.createCity(31); for (const t2 of [9, 9, 9]) M.closeYear(d, {...M.defaultPlan(), t2}); assert.ok(!M.lafferFound(d.history), "üç fərqli dərəcə sınanmalıdır");
});
test("module contract, mount with a fake shell, tasks close through the panel, save/restore", () => {
    assert.equal(mod.id, "pol_budget"); assert.ok(mod.title && mod.goal && mod.tasks.length === 6 && typeof mod.mount === "function");
    const s = shell(); s.frame(5); assert.equal(s.done.size, 0);
    s.click("İli bağla"); s.frame(3); assert.equal(s.done.size, 0, "ilkin planla il bağlamaq heç nə vermir");
    s.click("Yeni müddət"); s.slide("Əmlak vergisi", 2.7); s.slide("Yollar", 20); s.slide("Məktəblər", 24); s.slide("Səhiyyə", 22); s.slide("Ehtiyat fonduna", 6);
    for (let y = 1; y <= 8; y++) { if (y === 7) s.slide("Ehtiyat fonduna", 0); s.click("İli bağla"); s.frame(4); }
    assert.deepEqual([...s.done].sort(), ["balanced", "debt", "flood", "groups", "term"]);
    s.click("Yeni müddət"); for (const t2 of [3, 12, 9]) { s.slide("Biznes rüsumu", t2); s.click("İli bağla"); s.frame(2); } assert.ok(s.done.has("laffer"));
    assert.equal(s.bottom.querySelectorAll("tbody tr").length, 3);
    const data = JSON.parse(JSON.stringify(s.inst.save())), again = shell(data); again.frame(3); assert.equal(again.bottom.querySelectorAll("tbody tr").length, 3); assert.deepEqual(again.inst.save().plans, data.plans);
    shell({runs: "x", plan: {t1: null, spend: 5}, plans: [{}, 7, null]}).frame(2);
    s.inst.reset(); s.frame(2); assert.equal(s.inst.save().plans.length, 0); s.inst.destroy();
});
