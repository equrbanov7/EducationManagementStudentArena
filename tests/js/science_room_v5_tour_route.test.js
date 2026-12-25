"use strict";
// «İpək Yolu marşrutu»: yol şəbəkəsi, üç axtarış üsulu, yorğunluq, tutum, zərərsizlik və tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-route-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "tour_route_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const SET = ["qobustan", "shamakhi", "qabala", "sheki", "goygol", "shusha", "lankaran"];
const plan = (order, more = {}) => M.simulate({order, nights: Object.fromEntries(order.map(k => [k, 1])), vehicle: "van", month: 6, group: 12, price: 1000, ...more});
test("road network: known sums, symmetry, triangle inequality", () => {
    near(M.dist("baku", "ganja"), 360); near(M.dist("baku", "lankaran"), 270); near(M.dist("baku", "sheki"), 320); near(M.dist("quba", "khinalig"), 55);
    for (const a of M.STOPS) for (const b of M.STOPS) { near(M.dist(a, b), M.dist(b, a)); for (const c of M.STOPS) assert.ok(M.dist(a, b) <= M.dist(a, c) + M.dist(c, b) + 1e-9); }
    assert.equal(M.path("baku", "khinalig").join(), "baku,siyazan,quba,khinalig");
});
test("Held–Karp equals brute force; heuristics never beat it", () => {
    const set = ["quba", "sheki", "shusha", "ganja", "lankaran", "lahij"]; let best = Infinity;
    const perm = (done, left) => { if (!left.length) best = Math.min(best, M.tourKm(done)); left.forEach((k, i) => perm([...done, k], left.filter((_, j) => j !== i))); };
    perm([], set); near(M.tourKm(M.exact(set)), best);
    for (const s of [set, SET, M.STOPS]) { const e = M.tourKm(M.exact(s)); assert.ok(M.tourKm(M.nearest(s)) >= e - 1e-9); const t = M.twoOpt(M.nearest(s)); assert.ok(M.tourKm(t.order) >= e - 1e-9); assert.ok(M.sameSet(t.order, s)); let km = M.tourKm(M.nearest(s)); for (const q of t.steps) { assert.ok(q.km < km); km = q.km; } }
    assert.equal(M.exact([]).length, 0); assert.equal(M.tourKm([]), 0); near(M.tours(5), 60);
});
test("greedy is ≥ 15 % longer on a reachable set", () => assert.ok(M.greedGap(SET) >= M.GREED));
test("fatigue: a night keeps 35 %, longer days tire more, bounds hold", () => {
    const r = plan(SET); const n = r.log.find(s => s.kind === "night"); near(n.f1, n.f0 * 0.35);
    const rush = M.simulate({order: SET, nights: {}, month: 6}); assert.ok(rush.peak > r.peak && rush.days < r.days && rush.stops.some(s => s.forced)); assert.ok(rush.curve.every(p => p[1] >= 0 && p[1] <= 100));
    near(r.log.filter(s => s.kind === "drive").reduce((a, s) => a + s.hours, 0), r.hours); assert.equal(r.days, r.nights + 1);
});
test("carrying capacity (Cifuentes) and the closed mountain road", () => {
    const c = M.capacity("sheki"); near(c.pcc, 640 * 9 / 5); near(c.rcc, 806.4);
    assert.ok(M.load("khinalig", 8) > 1 && M.load("khinalig", 5) < 1); assert.ok(M.isClosed("khinalig", 1)); assert.equal(plan(["khinalig"], {month: 1}).joy, 0);
    near(M.crowdFactor(1), 1); near(M.crowdFactor(1.5), 0.6); assert.ok(M.crowdFactor(99) >= 0.45);
});
test("break-even: F / (p − v) rounded up, a second vehicle steps the fixed cost", () => {
    const r = plan(SET, {price: 1100}), n = M.breakEven(r); assert.equal(n, Math.ceil(r.fixedFor(1) / (1100 - r.each))); assert.ok(r.profitFor(n) >= 0 && r.profitFor(n - 1) < 0);
    assert.ok(r.fixedFor(17) > r.fixedFor(16)); assert.equal(M.breakEven(plan(SET, {price: 300})), null); assert.equal(M.breakEven(plan([])), null);
});
test("tasks are reachable and not done by the start plan", () => {
    const start = M.simulate({order: ["shamakhi", "ganja", "sheki"], nights: {ganja: 1, sheki: 1}, month: 8, price: 500}); assert.ok(!M.restOk(start) && !M.masterOk(start) && !M.handOk(start.order, true));
    const e = M.exact(SET), a = plan(e, {month: 8}), b = plan(e); assert.ok(M.handOk(e, true) && !M.handOk(e, false)); assert.ok(M.restOk(plan(["qobustan", "ganja", "sheki", "qabala", "lahij", "shamakhi"])));
    const row = r => ({order: r.order, month: r.month, joy: r.joy, over: r.over.length, shut: r.shut.length}); assert.ok(M.seasonShown([row(a), row(b)])); assert.ok(!M.seasonShown([row(a), row(a)]));
    let found = 0, lazy = 0;
    for (let set = 0; set < 1 << M.STOPS.length; set++) {
        const pick = M.STOPS.filter((_, i) => (set >> i) & 1); if (pick.length !== 8) continue;
        const best = M.exact(pick); for (const order of [best, best.slice().reverse()]) for (let m = 0; m < 256; m++) if (M.masterOk(M.simulate({order, nights: Object.fromEntries(order.map((k, i) => [k, (m >> i) & 1])), vehicle: "van", month: 6, group: 16, price: 1050}))) { found++; if (!m) lazy++; }
    }
    assert.ok(found > 0, "layihə mümkündür"); assert.equal(lazy, 0, "gecələri düşünmədən alınmır");
});
