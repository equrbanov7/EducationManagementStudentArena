"use strict";
// Zəlzələ və bina (arch_quake): məxsusi periodlar, Nyumark, rezonans, dam kütləsi, izolyator, baş sınaq.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "quake-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "arch_quake_model.js"), path.join(tmp, "arch_quake_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "arch_quake_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e * Math.max(1e-12, Math.abs(b)), `${a} ≠ ${b}`);
const cfg = o => ({...M.DEFAULT, ...o});

test("natural periods of a uniform shear building equal the closed-form solution", () => {
    const c = cfg({floors: 5}), k = M.columnK(40, 3), w0 = Math.sqrt(k / 1e5);
    near(k, 6 * 12 * 12.5e9 * 0.4 ** 4 / 12 / 27, 1e-9);
    M.modes(c).forEach((m, j) => near(2 * Math.PI / m.T, 2 * w0 * Math.sin((2 * j + 1) * Math.PI / (2 * 11)), 1e-6));
    near(M.columnK(40, 4.5) / k, (3 / 4.5) ** 3, 1e-9);
});

test("free vibration after a pull-back: period and 3 % logarithmic decrement", () => {
    const s = M.createSim(cfg({floors: 5})), T = M.modes(s.cfg)[0].T, up = []; s.pull(0.05); near(s.roof, 0.05, 1e-9);
    let a = s.roof;
    for (let i = 0; i < 1600; i++) { s.step(0); const c = s.roof; if (a < 0 && c >= 0) up.push(s.t - M.STEP * c / (c - a)); a = c; }
    near((up.at(-1) - up[0]) / (up.length - 1), T, 0.01);
    const q = M.createSim(cfg({floors: 5})); q.pull(0.05); const top = [0, 0]; for (let i = 0; i < Math.round(9 * T / M.STEP); i++) { q.step(0); const n = i * M.STEP / T; if (n > 3.5 && n < 4.5) top[0] = Math.max(top[0], q.roof); if (n > 7.5 && n < 8.5) top[1] = Math.max(top[1], q.roof); }
    near(Math.log(top[0] / top[1]) / 4 / (2 * Math.PI), 0.03, 0.05);
});

test("resonance gain ≈ Γφ/(2ζ); far below resonance the building follows the table", () => {
    const c = cfg({}), m = M.modes(c)[0], G = m.shape.reduce((a, x) => a + x, 0) / m.shape.reduce((a, x) => a + x * x, 0) * m.shape.at(-1);
    near(M.steadyGain(c, m.f), G / 0.06, 0.05);
    assert.ok(M.steadyGain(c, m.f / 4) < 0.12);
    assert.ok(M.steadyGain(c, m.f * 1.3) < 5);
    const q = M.sine(0.3, 0.3); near(q.disp, M.STROKE, 1e-9); assert.ok(q.limited);
});

test("a tuned mass halves the resonance, a detuned one does much less", () => {
    const c = cfg({}), {f, T} = M.modes(c)[0], g0 = M.steadyGain(c, f), g1 = M.steadyGain(cfg({tmd: true, tmdT: +T.toFixed(2)}), f), g2 = M.steadyGain(cfg({tmd: true, tmdT: 0.4}), f);
    assert.ok(g1 * 2 < g0 && g1 < 5, `${g0} → ${g1}`); assert.ok(g2 > 2 * g1);
});

test("earthquake records: seeded, normalised to PGA, soft soil is richer in long periods", () => {
    const a = M.quake(5, "soft", 0.3), b = M.quake(5, "soft", 0.3), c = M.quake(6, "soft", 0.3), rock = M.quake(5, "rock", 0.3);
    assert.deepEqual([...a.a.slice(900, 950)], [...b.a.slice(900, 950)]); assert.notEqual(a.a[900], c.a[900]);
    near(Math.max(...a.a.map(Math.abs)), 0.3 * M.G, 1e-9); near(M.spectrum(a, 0.02), 0.3, 0.05);
    assert.ok(M.spectrum(a, 1.2) > 1.5 * M.spectrum(rock, 1.2)); assert.ok(M.spectrum(rock, 0.25) > M.spectrum(a, 0.25));
});

test("soft storey concentrates drift, isolation cuts it, damage softens and collapse stops the run", () => {
    const rec = M.quake(1, "firm", 0.2), soft = M.runQuake(cfg({tall: true}), rec), iso = M.runQuake(cfg({tall: true, iso: true}), rec);
    assert.ok(soft.peak[0] >= 2 * Math.max(...soft.peak.slice(1))); assert.ok(soft.max >= 3 * iso.max); assert.ok(iso.iso < M.ISO_MAX);
    const s = M.createSim(cfg({})), T0 = M.modes(s.cfg)[0].T; assert.ok(M.modes(s.cfg, [2, 0, 0, 0, 0])[0].T > T0 * 1.1);
    const bad = M.runQuake(cfg({floors: 6, tall: true}), M.quake(4, "soft", 0.4)); assert.equal(bad.fallen, 0); assert.equal(bad.damage[0], 3);
});

test("the exam is solvable within the budget, while doing nothing, bracing all or isolating is not a solution", () => {
    const E = M.EXAM, base = cfg({floors: E.floors, col: E.col, mass: E.mass, tall: true}), run = c => ["rock", "soft"].map(s => M.runQuake(c, M.quake(E.seed, s, E.pga)).max);
    assert.ok(M.isExam(base)); const good = {...base, braces: [0, 1, 2, 3]};
    assert.ok(M.costOf(good) <= E.budget && run(good).every(v => v < E.limit)); assert.ok(run(base).some(v => v > E.limit));
    assert.ok(M.costOf({...base, braces: [0, 1, 2, 3, 4, 5]}) > E.budget); const iso = {...base, iso: true}; assert.ok(M.costOf(iso) > E.budget && run(iso)[1] > E.limit);
});

test("broken saved configurations are repaired", () => {
    for (const bad of [null, 5, "x", {floors: 99, braces: "no", tmdT: NaN}, {floors: -3, dampers: [0, 0, 9, 1.5, "a"], col: 1e9}]) { const c = M.cleanConfig(bad); assert.ok(c.floors >= 2 && c.floors <= 7 && c.col <= 60); const s = M.createSim(c); s.step(1); assert.ok(Number.isFinite(s.roof)); }
    assert.deepEqual(M.cleanConfig({floors: 4, dampers: [3, 0, 0, 9]}).dampers, [0, 3]);
});
