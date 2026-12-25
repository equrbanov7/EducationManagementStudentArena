"use strict";
// Laboratoriya v5 · «Faza portreti»: modelin məlum qiymətlərlə yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-ode-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "ode_model.js"), path.join(tmp, "ode_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "ode_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const run = (id, p, x, y, t) => M.advance(M.makeTraj(M.SYSTEMS[id], p, x, y), p, t);

test("RK4 reproduces the harmonic oscillator to 1e-8", () => {
    let s = [1, 0]; for (let i = 0; i < 1000; i++) s = M.rk4((x, y) => [y, -x], s[0], s[1], null, 2 * Math.PI / 1000);
    near(s[0], 1, 1e-8); near(s[1], 0, 1e-8);
});
test("equilibria are zeros of the field and are classified by eigenvalues", () => {
    const p = {alpha: 1, gamma: 0.8, L: 1, c: 0, mu: 1};
    for (const s of Object.values(M.SYSTEMS)) for (const [x, y] of s.eq(p)) { const f = s.f(x, y, p); near(Math.hypot(...f), 0, 1e-12); }
    const t = (id, i, q) => M.classify(M.SYSTEMS[id].J(...M.SYSTEMS[id].eq(q)[i], q)).type;
    assert.equal(t("lv", 0, p), "saddle"); assert.equal(t("lv", 1, p), "center");
    assert.equal(t("pend", 0, p), "center"); assert.equal(t("pend", 1, p), "saddle"); assert.equal(t("pend", 0, {...p, c: 1}), "focus-in"); assert.equal(t("pend", 0, {...p, c: 7}), "node-in");
    assert.equal(t("vdp", 0, p), "focus-out"); assert.equal(t("vdp", 0, {mu: 2.5}), "node-out"); assert.equal(t("vdp", 0, {mu: 0}), "center");
    near(M.classify([0, 1, -2, -3]).l1, -1, 1e-12); near(M.classify([0, 1, -2, -3]).l2, -2, 1e-12); near(M.criticalC(1), 6.264, 0.001);
});
test("Lotka–Volterra: the invariant is kept, the loop closes, the means equal the equilibrium", () => {
    const p = {alpha: 1, gamma: 0.8}, tr = run("lv", p, 8, 2, 30);
    near(M.lvInvariant(tr.x, tr.y, p), M.lvInvariant(8, 2, p), 1e-6); assert.ok(tr.loops.length >= 2);
    near(tr.loops[0].T, tr.loops[1].T, 1e-3); near(tr.loops[0].mx, 4, 0.01); near(tr.loops[0].my, 2, 0.01);
    near(run("lv", p, 4.1, 2, 20).loops[0].T, 2 * Math.PI / Math.sqrt(0.8), 0.01);     // kiçik rəqs: T = 2π/√(αγ)
});
test("pendulum period: 2π√(L/g) for small swings, +18 % at 90°", () => {
    const T0 = 2 * Math.PI / Math.sqrt(9.81), p = {L: 1, c: 0}; near(run("pend", p, 0.02, 0, 6).loops[0].T, T0, 0.001); near(run("pend", p, Math.PI / 2, 0, 8).loops[0].T / T0, 1.18034, 0.001);
});
test("separatrix: 2√(g/L) at the bottom; slower swings, faster rotates; bracket logic", () => {
    const p = {L: 1, c: 0}, w = M.separatrixW(1); near(w, 6.264, 0.001);
    assert.equal(run("pend", p, 0, w - 0.05, 12).rotates, false); assert.equal(run("pend", p, 0, w + 0.05, 12).rotates, true); near(M.pendEnergy(0, w, 1), 9.81, 1e-9);
    assert.equal(M.bracket([{w: 6, rot: false}]), null); near(M.bracket([{w: 6, rot: false}, {w: 6.22, rot: false}, {w: 6.3, rot: true}, {w: 8, rot: true}]).gap, 0.08, 1e-9);
});
test("van der Pol: limit cycle amplitude ≈ 2, T(μ=1) = 6.663, reached from inside and outside", () => {
    const p = {mu: 1}, a = run("vdp", p, 0.3, 0, 45), b = run("vdp", p, 3.5, 3, 45); near(a.loops.at(-1).T, 6.6633, 0.003); near(a.loops.at(-1).amp, 2.0086, 0.003);
    assert.ok(M.sameCycle(a, b)); assert.ok(!M.sameCycle(a, a)); const h = {mu: 0}; assert.ok(!M.sameCycle(run("vdp", h, 0.3, 0, 45), run("vdp", h, 3.5, 3, 45)));
});
test("the probe finds the nearest equilibrium only when it is close", () => {
    const p = {L: 1, c: 0}; assert.equal(M.nearEq(M.SYSTEMS.pend, p, 3.1, 0.1).type, "saddle"); assert.equal(M.nearEq(M.SYSTEMS.pend, p, 1.5, 0), null);
});
