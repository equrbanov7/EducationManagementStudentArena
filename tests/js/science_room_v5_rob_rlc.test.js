"use strict";
// RLC dövrə (rob_rlc): rezonans, Q, faza, keçid prosesi, spektrlə qurulan siqnal, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rlc-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "rob_rlc_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≈ ${b}`);
const base = () => M.circuit({R: 100, li: 1, ci: 1});

test("10 mH and 47 nF resonate at 7341 Hz; the current is in phase and limited by R only", () => {
    const c = base(); near(c.f0, 7341, 1); near(M.impedance(c, c.f0), 106, 1e-6); near(M.phase(M.transfer(c, "R", c.f0)), 0, 1e-6);
    assert.ok(M.phase(M.transfer(c, "R", c.f0 / 3)) > 60 && M.phase(M.transfer(c, "R", c.f0 * 3)) < -60);
});

test("bandwidth gives Q = f0/(f2−f1) and f0 is the geometric mean", () => {
    const c = base(), [a, b] = M.band(c); near(c.f0 / (b - a), c.Q, 1e-6); near(Math.sqrt(a * b), c.f0, 1e-6);
    near(M.gain(c, "R", a) / M.gain(c, "R", c.f0), Math.SQRT1_2, 1e-6);
});

test("Kirchhoff: the three voltages add up to the generator at any frequency", () => {
    const c = {...base()}; for (const f of [200, 5000, 40000]) { const [r, l, k] = ["R", "L", "C"].map(p => M.transfer(c, p, f)); near(r.re + l.re + k.re, 1, 1e-9); near(r.im + l.im + k.im, 0, 1e-9); }
});

test("capacitor voltage at resonance is Q times the source; asymptotes are −40 dB/decade", () => {
    const c = base(); near(M.gain(c, "C", c.f0), c.Q, 1e-9);
    near(M.db(M.gain(c, "C", 1e6)) - M.db(M.gain(c, "C", 1e5)), -40, 0.3); near(M.gain(c, "C", 1), 1, 1e-3); near(M.gain(c, "L", 1e7), 1, 1e-3);
});

test("step response: overshoot formula, critical damping has none", () => {
    const c = base(); let max = 0; for (let t = 0; t < 1e-3; t += 1e-7) max = Math.max(max, M.stepC(c, t)); near(max - 1, M.overshoot(c), 1e-3);
    const k = M.circuit({R: 2 * c.Z0 - 6, li: 1, ci: 1}); near(k.zeta, 1, 1e-9); for (let t = 0; t < 1e-3; t += 1e-6) assert.ok(M.stepC(k, t) <= 1 + 1e-9);
});

test("the synthesised square wave drives the same transient as the analytic step", () => {
    const c = M.circuit({R: 400, li: 1, ci: 1}), T = 1 / 300, n = 2001, tr = M.traces(c, "C", "square", 300, T, n);
    for (const t of [3e-4, 6e-4, 1.2e-3]) near(tr.b[Math.round(t / T * (n - 1))], 2 * M.stepC(c, t) - 1, 0.03, `t ${t}`);
});

test("tasks are reachable: Q from the journal, ≥5× magnification, critical R and a clean filter", () => {
    const c = base(), [a, b] = M.band(c), row = f => ({f, U: M.gain(c, "R", f)}); near(M.qFromLog([row(a), row(c.f0), row(b)]).Q, c.Q, 1e-6); assert.equal(M.qFromLog([row(c.f0)]), null);
    assert.ok(M.gain(M.circuit({R: 10, li: 2, ci: 0}), "C", M.circuit({R: 10, li: 2, ci: 0}).f0) > 5);
    for (let li = 0; li < 3; li++) for (let ci = 0; ci < 3; ci++) { const q = M.circuit({R: 10, li, ci}), R = 2 * q.Z0 - q.rL; assert.ok(R > M.RMIN && R < M.RMAX); }
    let ok = 0; for (let li = 0; li < 3; li++) for (let ci = 0; ci < 3; ci++) for (let x = 1; x < 3.7; x += 0.02) if (M.cleaned(M.circuit({R: 10 ** x, li, ci}), "C").ok) ok++;
    assert.ok(ok > 3 && ok < 60, `uyğun süzgəc: ${ok}`); assert.ok(!M.cleaned(c, "C").ok);
});
