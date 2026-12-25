"use strict";
// Laboratoriya v5 · «İstilik mühərriki və PV diaqramı»: proseslər, dövrlər, f.i.ə.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-eng-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "engine_model.js"), path.join(tmp, "engine_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "engine_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("ideal gas: 1 mol at 273,15 K in 22,414 L is 101,325 kPa", () => near(M.pressure(22.414, 273.15), 101.325, 0.01));
test("single processes obey the first law", () => {
    const g = M.GASES.mono, s = {V: 10, T: 300};
    near(M.isotherm(s, 20).W, M.R * 300 * Math.LN2, 1e-9);
    const u0 = g.cv * s.T, a = M.adiabat(s, 40, g);
    near(s.T, 300 * Math.pow(0.5, 2 / 3), 1e-9); near(a.W, u0 - g.cv * s.T, 1e-9); assert.equal(a.Q, 0);
    const V0 = s.V, p0 = M.pressure(s.V, s.T), T0 = s.T, b = M.isobar(s, 400, g);
    near(M.pressure(s.V, s.T), p0, 1e-9); near(b.W, p0 * (s.V - V0), 1e-9); near(b.Q - b.W, g.cv * (400 - T0), 1e-9);
    const c = M.isochor(s, 300, g); assert.equal(c.W, 0); near(c.Q, -g.cv * 100, 1e-9);
});
test("a hand-made Carnot cycle in small steps closes and gives 1 − Tc/Th", () => {
    const g = M.GASES.mono, set = {Th: 500, Tc: 300}, s = {V: 12, T: 500}, c = M.newCycle(s); let m = 0;
    const go = (V1, fn) => { const V0 = s.V; for (let i = 1; i <= 200; i++) { m = M.track(c, s, fn(s, V0 + (V1 - V0) * i / 200, g)); } };
    go(24, M.isotherm);
    const stops = M.detents(s, "ins", set, c, g); near(stops[1], 24 * Math.pow(5 / 3, 1.5), 1e-9);
    go(stops[1], M.adiabat); near(s.T, 300, 1e-9);
    go(M.detents(s, "cold", set, c, g)[0], M.isotherm);
    assert.equal(M.closes(c, m), false);
    go(12, M.adiabat); assert.equal(M.closes(c, m), true);
    const r = M.result(c, 500, 300); near(r.eta, 0.4, 1e-9); near(r.W, M.R * 200 * Math.LN2, 1e-6);
    assert.ok(stops[1] < M.VLIM[1], "the task fits into the cylinder");
});
test("the same loop run backwards gives no efficiency", () => {
    const c = {Qh: 1000, Qc: 1400}; assert.equal(M.result(c, 500, 300).eta, 0);
});
test("engine cycles: textbook efficiencies and the loop area equals the work", () => {
    const g = M.GASES.di, set = {Th: 800, Tc: 300, r: 9, Qin: 12000, regen: true};
    near(M.makeCycle("otto", set, g).eta, 1 - Math.pow(9, -0.4), 1e-9); near(M.ottoEta(9, 1.4), 0.5848, 1e-4);
    const d = M.makeCycle("diesel", {...set, r: 18}, g); near(d.eta, M.dieselEta(18, d.rho, 1.4), 1e-9);
    near(M.makeCycle("stirling", set, g).eta, 0.625, 1e-9);
    assert.ok(M.makeCycle("stirling", {...set, regen: false}, g).eta < 0.4);
    near(M.makeCycle("carnot", {...set, r: 20}, g).eta, 0.625, 1e-9);
    assert.ok(M.makeCycle("carnot", {...set, r: 5}, g).error);
    for (const k of ["otto", "diesel", "stirling", "carnot"]) { const c = M.makeCycle(k, {...set, r: 18}, g); near(M.loopWork(M.cyclePath(c, 6000)) / c.W, 1, 0.004); assert.ok(c.eta < M.carnot(c.Tmax, c.Tmin) + 1e-9, k); }
});
test("crank motion stays inside the stroke and is continuous", () => {
    const c = M.makeCycle("otto", {Th: 800, Tc: 300, r: 9, Qin: 12000}, M.GASES.di); let prev = M.cycleState(c, 0);
    for (let i = 1; i <= 2000; i++) { const s = M.cycleState(c, i / 2000); assert.ok(s.V >= c.Vmin - 1e-9 && s.V <= c.Vmax + 1e-9); assert.ok(Math.abs(s.V - prev.V) < 0.2); prev = s; }
});
test("broken numbers are clamped", () => { assert.equal(M.clampTo({}, 1, 5, 2), 2); assert.equal(M.clampTo(9, 1, 5, 2), 5); });
