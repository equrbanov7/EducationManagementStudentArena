"use strict";
// Laboratoriya v5 · «Reaksiyanın sürəti»: modelin məlum qiymətlərlə yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-kinetics-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "kinetics_model.js"), path.join(tmp, "kinetics_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "kinetics_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("NO + O₃ at 298 K: k ≈ 2.0e-14 cm³/s, Ea = 12.5 kJ/mol; O + O₃: 8.0e-15 and 17.1", () => { const r = M.REACTIONS; near(M.kOf(r.no, 298) * 1e14, 1.95, 0.05); near(M.eaOf(r.no), 12.47, 0.02); near(M.kOf(r.o, 298) * 1e15, 7.95, 0.1); near(M.eaOf(r.o), 17.13, 0.02); near(r.o.cat.ER * M.R / 1000, 1.66, 0.01); });
test("equal concentrations follow the second-order law 1/c = 1/c₀ + kt", () => { const q = M.run(M.REACTIONS.no, 298, 4, 4), k = M.kOf(M.REACTIONS.no, 298) * 1e13; for (const t of [0.2, 0.5, 0.9]) near(M.atTime(q, t * q.tmax), 1 / (1 / 4 + k * t * q.tmax), 1e-3); near(q.v0, k * 16, 1e-9); });
test("with a large excess the half-life is constant (pseudo first order)", () => { const q = M.run(M.REACTIONS.no, 298, 10, 1), t1 = M.timeAt(q, 0.5), t2 = M.timeAt(q, 0.25); near((t2 - t1) / t1, 1, 0.06); near(t1, Math.LN2 / (M.kOf(M.REACTIONS.no, 298) * 1e14), t1 * 0.05); const e = M.run(M.REACTIONS.no, 298, 4, 4); assert.ok((M.timeAt(e, 1) - M.timeAt(e, 2)) / M.timeAt(e, 2) > 1.9); });
test("orders and Ea come back from initial rates for every reaction, hidden ones too", () => {
    for (const r of [M.REACTIONS.no, M.REACTIONS.o, ...M.UNKNOWN.map((_, i) => M.unknown(i))]) {
        const row = (T, a, b) => ({T, a, b, v: M.rate(r, T, a, b), cat: false}), o = M.orders([row(300, 2, 2), row(300, 4, 2), row(300, 2, 4)]); near(o.a, r.m, 1e-9); near(o.b, r.n, 1e-9);
        near(M.eaFrom([220, 280, 340, 420].map(T => ({T, k: M.kOf(r, T)}))), M.eaOf(r), 1e-6);
    }
    assert.equal(M.orders([{T: 300, a: 2, b: 2, v: 1}, {T: 310, a: 4, b: 2, v: 2}]).a, null);
});
test("chlorine speeds up ozone loss about tenfold at room temperature, less when hot", () => { const g = T => M.rate(M.REACTIONS.o, T, 3, 3, true) / M.rate(M.REACTIONS.o, T, 3, 3); near(g(298), 10.8, 1.5); assert.ok(g(220) > g(298) && g(400) < g(298)); });
test("the gas window gives the Boltzmann fraction e^(−Ea/RT) by itself", () => {
    const rng = M.makeRng(5), r = M.REACTIONS.no; for (const T of [300, 450]) { const g = M.makeGas(500, 420, 70, 70, 0, T, rng); let sum = 0; for (let i = 0; i < 16000; i++) M.stepGas(g, r, 1 / 120, rng, false, (x, y, e) => { sum += e; }); assert.ok(g.hits > 15000, String(g.hits)); near(sum / g.hits, 1, 0.05); near(g.good / g.hits / M.boltz(r, T), 1, 0.16); }
});
test("time scale and nice numbers", () => { assert.equal(M.nice(3.4), 5); assert.equal(M.nice(0.018), 0.02); for (let i = 0; i < 5; i++) for (const T of [200, 450]) { const q = M.run(M.unknown(i), T, 1, 10); assert.ok(q.b.every(Number.isFinite) && q.tmax > 0 && q.b.at(-1) >= 0); } });
