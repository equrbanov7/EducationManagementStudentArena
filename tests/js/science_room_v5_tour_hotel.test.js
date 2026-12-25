"use strict";
// «Otel müdiri»: tələb və elastiklik, nyusvendor həddi, mövsümün hesabı, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-hotel-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "tour_hotel_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const play = (seed, rule, extra = 0) => { const S = M.createSeason(seed); while (!S.done()) { M.apply(S, {p: rule(S), x: extra}); S.closeDay(); } return S; };
test("demand: exponential segment has E = −p/p₀; revenue peaks where E = −1", () => {
    near(M.elasticity(90, {tour: 1, biz: 0}), -2); near(M.elasticity(110, {tour: 0, biz: 1}), -1);
    let best = 0; for (let p = 40; p < 150; p += 0.1) if (p * M.demand(p) > best * M.demand(best)) best = p; near(M.elasticity(best), -1, 0.01);
    near(M.arc(10, 100, 20, 50), -1);
});
test("binomial sums to 1 and has mean n·p", () => { const b = M.binom(68, 0.88); near(b.reduce((a, c) => a + c, 0), 1, 1e-9); near(b.reduce((a, c, i) => a + c * i, 0), 68 * 0.88, 1e-6); });
test("newsvendor limit equals the brute-force optimum of expected profit", () => {
    for (const r of [60, 80, 100, 150, 200]) { let best = 0; for (let k = 0; k <= M.KMAX; k++) if (M.overbookProfit(k, r) > M.overbookProfit(best, r) + 1e-9) best = k; assert.equal(M.bestOverbook(r), best); }
    near(M.critical(178), 0.5); assert.equal(M.bestOverbook(100, 0), 0); assert.ok(M.bestOverbook(200) >= M.bestOverbook(60));
});
test("simulated overbooking agrees with the exact expectation", () => { const o = M.overbookTrial(7, 100, 20000, M.seeded(3)); near(o.profit, M.overbookProfit(7, 100), 12); assert.equal(Object.values(o.hist).reduce((a, b) => a + b, 0), 20000); });
test("night accounts: RevPAR = occupancy · ADR, walked guests cost money", () => {
    const list = Array.from({length: 66}, (_, i) => ({seg: "tour", show: i >= 3, paid: 100})), r = M.settle(list, 1);
    assert.deepEqual([r.sold, r.walked, r.noshow], [60, 3, 3]); near(r.revpar, r.occ * r.adr); near(r.profit, 6000 - 60 * M.COST - 3 * M.WALK); const z = M.settle([], 2); near(z.revpar + z.adr + z.profit, 0);
});
test("season: seeded, replayable, capacity and limits respected, past prices frozen", () => {
    const rule = S => S.prices.map((_, d) => 70 + 2 * d), a = play(5, rule, 6), b = play(5, rule, 6); near(a.total(), b.total()); assert.equal(a.results.length, 28); assert.equal(a.closeDay(), null);
    for (const r of a.results) assert.ok(r.booked <= 66 && r.sold <= 60 && r.sold + r.walked + r.noshow === r.booked);
    const S = M.createSeason(5); S.closeDay(); M.apply(S, {p: Array(29).fill(200), x: 99}); assert.equal(S.prices[1], 90); assert.equal(S.prices[2], 200); assert.equal(S.extra, M.KMAX); M.apply(S, {p: ["x"], x: "?"}); assert.equal(S.prices[2], 200);
});
test("expected booking curve ends at the night's demand", () => { const t = M.dayType(3); near(M.expectedBooked(3, 0, 90), M.demand(90, t)); assert.ok(M.expectedBooked(3, 10, 90) < M.expectedBooked(3, 4, 90)); });
test("tasks: default plan fails, steering by the booking pace wins", () => {
    const top = M.hindsight(2026), lazy = play(2026, S => S.prices); assert.ok(lazy.total() / top < M.GOAL);
    const smart = play(2026, S => S.prices.map((v, d) => {
        const n = Math.min(14, d - S.today); if (n <= 0) return v; const t = M.dayType(d), free = 68 - S.books[d].length; let rt = 0, rb = 0, best = v, m = -1; for (let l = 0; l < n; l++) { if (l >= 3) rt += 1 / 12; if (l <= 3) rb += 1 / 4; }
        for (let p = 40; p <= 260; p += 5) { const q = Math.min(free, M.demand(p, {tour: t.tour * rt, biz: t.biz * rb})) * (p - M.COST); if (q > m) { m = q; best = p; } } return best;
    }), 8);
    assert.ok(smart.total() / top >= M.GOAL && smart.total() <= top * 1.02); assert.ok(smart.results.some(M.eventWon)); assert.ok(!lazy.results.some(M.eventWon));
    const cheap = play(2026, S => S.prices.map((v, d) => (d === 16 || d === 18 ? 40 : v))); assert.ok(M.trap(cheap.results)); assert.ok(!M.trap(lazy.results.slice(0, 1)));
    const b = M.bestPlain(); assert.ok(M.priceFound([{p: 50}, {p: 60}, {p: 120}, {p: b}]) && !M.priceFound([{p: b}])); assert.ok(M.unitArc([{p: 45, q: M.demand(45)}, {p: 65, q: M.demand(65)}])); assert.ok(!M.overbookFound([{k: 7, r: 100}]));
});
