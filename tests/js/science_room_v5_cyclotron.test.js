"use strict";
// Laboratoriya v5 · «Yüklü zərrəcik maqnit sahəsində»: radius, selektor, izotoplar, siklotron.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-cyc-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "cyclotron_model.js"), path.join(tmp, "cyclotron_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "cyclotron_model.js")).href);
});
const near = (a, b, rel) => assert.ok(Math.abs(a / b - 1) <= rel, `${a} ≠ ${b}`);

test("known values: electron at 1 kV, e/m, proton cyclotron frequency", () => {
    const e = M.PARTICLES.e, p = M.PARTICLES.p;
    near(M.speed(1e-3, e.m), 1.873e7, 0.002);
    near(M.radius(1e-3, e.m, e.q, 1e-3), 0.1067, 0.003);
    near(M.trueQm(e), 1.75882e11, 1e-4);
    near(M.cycFreq(p.m, 1, 1), 15.245e6, 5e-4);
    near(M.chargeToMass(1000, 1.5e-3, 2 * M.radius(1e-3, e.m, 1, 1.5e-3)), 1.75882e11, 0.002);
    assert.equal(M.radius(1, p.m, 1, 0), Infinity);
});
test("Boris step keeps the energy in B, draws the right circle and bends + up, − down", () => {
    for (const [key, sign] of [["p", 1], ["e", -1]]) {
        const P = M.PARTICLES[key], B = key === "e" ? 1e-3 : 0.05, T = 1e-3, r = M.radius(T, P.m, P.q, B), s = M.launch(T, P.m), u0 = Math.hypot(s.ux, s.uy);
        const dt = 1 / M.cycFreq(P.m, P.q, B, T) / 400;
        for (let i = 0; i < 200; i++) M.push(s, Math.sign(P.q) * M.trueQm(P), 0, B, dt);
        near(Math.hypot(s.ux, s.uy), u0, 1e-9); near(s.y, sign * 2 * r, 0.002); assert.ok(Math.abs(s.x) < r * 0.02);
    }
});
test("velocity selector: straight flight only at E = vB, whatever the charge", () => {
    for (const [key, B] of [["p", 0.05], ["e", 1e-3], ["a", 0.05]]) {
        const P = M.PARTICLES[key], v = M.speed(1e-3 * Math.abs(P.q), P.m);
        assert.ok(Math.abs(M.selectorDrift(P, 1000, B, v * B)) < 5e-4, key);
        assert.ok(Math.abs(M.selectorDrift(P, 1000, B, v * B * 1.2)) > 5e-3, key);
    }
});
test("mass spectrometer: chlorine spots give 35 and 37 u; uranium splits only on a large radius", () => {
    const D35 = M.spotD(34.9689, 1000, 0.1), D37 = M.spotD(36.9659, 1000, 0.1);
    near(M.massFromD(1000, 0.1, D35), 34.9689, 1e-4); near(M.massFromD(1000, 0.1, D37), 36.9659, 1e-4);
    near(D37 / D35, Math.sqrt(36.9659 / 34.9689), 1e-5);
    const B = D => 2 * Math.sqrt(2 * 238.05 * M.U_KG * 3000 / M.E0) / D;
    assert.equal(M.separated(235.0439, 238.0508, 3000, B(0.68), 0.0008), true);
    assert.equal(M.separated(235.0439, 238.0508, 3000, B(0.3), 0.0008), false);
});
test("isotope picker follows abundance and peak finder returns share and mean", () => {
    const n = 4000; let c = 0; for (let i = 0; i < n; i++) if (M.pickIsotope(M.ELEMENTS.cl, (i + 0.5) / n) < 36) c++;
    near(c / n, 0.7576, 0.002);
    assert.deepEqual(M.peakAt([1, 1.1, 5, 5], 1, 0.2).n, 2); assert.equal(M.peakAt([], 1, 0.2).share, 0);
});
test("cyclotron: resonance extracts, detuning loses the ion, energy matches (qBR)²/2m", () => {
    const p = M.PARTICLES.p, f = M.cycFreq(p.m, 1, 1), ok = M.fly(p, {V: 0.4, f, B: 1});
    assert.equal(ok.out, true); assert.ok(ok.T > 11.9 && ok.T < 13.2, String(ok.T));
    near(M.energyAt(0.5, p.m, 1, 1), 11.9, 0.01);
    const bad = M.fly(p, {V: 0.4, f: f * 1.08, B: 1});
    assert.equal(bad.out, false); assert.ok(bad.peak < 6);
});
test("relativistic limit: at 1,8 T the rest frequency fails even at 1 MV, a lower one works", () => {
    const p = M.PARTICLES.p, f0 = M.cycFreq(p.m, 1, 1.8);
    assert.equal(M.fly(p, {V: 0.8, f: f0, B: 1.8}).out, false);
    const tuned = M.fly(p, {V: 0.8, f: f0 * 0.98, B: 1.8});
    assert.equal(tuned.out, true); assert.ok(tuned.T > 37, String(tuned.T));
    let window = 0; for (let k = 0.95; k < 1; k += 0.001) if (M.fly(p, {V: 0.8, f: f0 * k, B: 1.8}).out) window++;
    assert.ok(window >= 5, "the task has a reachable window: " + window);
});
test("broken numbers are clamped", () => { assert.equal(M.clampTo("5", 0, 9, 3), 3); assert.equal(M.clampTo(99, 0, 9, 3), 9); assert.equal(M.clampTo(NaN, 0, 9, 3), 3); });
