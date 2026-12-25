"use strict";
// Çayın özünü təmizləməsi (eco_river): oksigenin həll olması, Striter–Felps, kütlə balansı, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "river-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "eco_river_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≈ ${b}`);
const xram = () => M.FISH.find(f => f.id === "xram");

test("oxygen saturation matches the standard table (0, 10, 20, 30 °C)", () => {
    for (const [T, c] of [[0, 14.62], [10, 11.29], [20, 9.09], [30, 7.56]]) near(M.satDO(T), c, 0.01, `${T} °C`);
});

test("numerical river equals the Streeter–Phelps analytic curve and critical point", () => {
    const s = M.solve({Q: 12, T: 20, st: "none"}), L0 = s.after.L, D0 = s.Cs - s.after.O, a = s.k1, b = s.k2;
    for (const x of [20, 40, 70, 110]) { const t = (x - M.TOWN1) / s.v; near(M.at(s.O, x), s.Cs - M.sag(t, L0, D0, a, b), 0.02, `x ${x}`); near(M.at(s.L, x), L0 * Math.exp(-a * t), 0.05); }
    const tc = M.criticalTime(L0, D0, a, b); near(s.xmin, M.TOWN1 + tc * s.v, 0.5);
    near(s.Cs - s.min, a / b * L0 * Math.exp(-a * tc), 0.02, "D_c = k1/k2·L0·e^(−k1·tc)");
});

test("mixing at the outfall is a mass balance", () => {
    const s = M.solve({Q: 8, T: 20, st: "mech"}), Lw = 320 * 0.65;
    near(s.after.L, (s.before.L * 8 + Lw * 0.8) / 8.8, 1e-9); near(s.after.Q, 8.8, 1e-9);
});

test("rate constants: temperature coefficients and O'Connor–Dobbins", () => {
    near(M.k1(30) / M.k1(20), Math.pow(1.047, 10), 1e-9);
    near(M.k2(10, 20), 3.93 * Math.sqrt(M.speed(10)) / Math.pow(M.depth(10), 1.5), 1e-9);
    assert.ok(M.solve({Q: 8, T: 28, st: "none"}).min < M.solve({Q: 8, T: 10, st: "none"}).min - 2);
});

test("oxygen never becomes negative when the river goes anaerobic", () => {
    const s = M.solve({Q: 5, T: 30, st: "none", second: true}); assert.ok(s.min < 0.05 && Math.min(...s.O) >= 0);
});

test("k₁ is recovered from two samples", () => {
    const s = M.solve({Q: 8, T: 20, st: "none"}), p = x => ({x, L: M.at(s.L, x), v: s.v});
    near(M.kFromSamples(p(15), p(50)), 0.35, 0.002);
});

test("tasks are reachable: drought flow, cheapest treatment, aerator window", () => {
    let hit = 0; for (let Q = 5; Q <= 45; Q += 0.5) if (Math.abs(M.solve({Q, T: 22, st: "none"}).min - 4) <= 0.1) hit++; assert.ok(hit >= 1);
    const o = {Q: 8, T: 26}; assert.ok(!M.lives(xram(), M.solve({...o, st: "mech"}), 26) && M.lives(xram(), M.solve({...o, st: "bio"}), 26));
    const two = {Q: 15, T: 22, st: "mech", second: true}; assert.ok(M.deathPoint(xram(), M.solve(two), 22) > M.TOWN2);
    let ok = 0; for (let aer = 1; aer <= 118; aer += 0.5) if (M.deathPoint(xram(), M.solve({...two, aer}), 22) == null) ok++;
    assert.ok(ok >= 5 && ok < 60, `aerator üçün uyğun yer: ${ok / 2} km`);
});
