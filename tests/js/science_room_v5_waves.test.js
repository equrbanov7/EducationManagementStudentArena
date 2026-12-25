"use strict";
// Laboratoriya v5 · «Dalğa optikası» modeli: difraksiya düsturları, Reley şərti, foton paylanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-waves-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "waves_model.js"), path.join(tmp, "waves_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "waves_model.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("fringe spacing λL/d: He–Ne 632,8 nm, d = 0,25 mm, L = 2 m gives 5,06 mm, and inverts to λ", () => {
    near(M.fringe({d: 0.25, L: 2}, 632.8), 5.0624, 1e-9);
    near(M.lambdaFrom(5.0624, {d: 0.25, L: 2}), 632.8, 1e-9);
    near(M.centralWidth({a: 0.1, L: 1}, 500), 10, 1e-9);
});
test("two slits: maxima at mΔx under the sinc² envelope, zero halfway, detector removes the fringes", () => {
    const st = {N: 2, d: 0.25, a: 0.02, L: 2}, dx = M.fringe(st, 600);
    near(M.intensity(st, 600, 0), 1);
    near(M.intensity(st, 600, dx / 2), 0, 1e-12);
    near(M.intensity(st, 600, dx), M.sinc(Math.PI * 0.02 / 0.25) ** 2, 1e-9);
    assert.ok(M.intensity({...st, detect: true}, 600, dx / 2) > 0.9);
});
test("single slit: first minimum at λL/a, first side maximum is 4,7 %", () => {
    const st = {N: 1, d: 0.2, a: 0.1, L: 1};
    near(M.intensity(st, 500, 5), 0, 1e-12);
    let peak = 0; for (let x = 5.2; x < 9.8; x += 0.01) peak = Math.max(peak, M.intensity(st, 500, x));
    near(peak, 0.0472, 0.0003);
});
test("missing orders appear exactly where d/a is an integer", () => {
    assert.equal(M.isMissing(3, {d: 0.3, a: 0.1}), true);
    assert.equal(M.isMissing(2, {d: 0.3, a: 0.1}), false);
    assert.equal(M.isMissing(3, {d: 0.31, a: 0.1}), false);
    assert.equal(M.isMissing(0, {d: 0.3, a: 0.1}), false);
});
test("grating: N-slit peaks narrow as 1/N and the Rayleigh rule needs mN ≥ λ/Δλ ≈ 21,2", () => {
    const first = N => M.fringe({d: 0.1, L: 3}, 635) / N;
    near(M.intensity({N: 20, d: 0.1, a: 0.02, L: 3}, 635, first(20)), 0, 1e-12);
    assert.equal(M.resolves(1, 21), false); assert.equal(M.resolves(1, 22), true); assert.equal(M.resolves(2, 11), true);
    const st = {N: 40, d: 0.1, a: 0.02, L: 3}, sum = x => M.intensity(st, 620, x) + M.intensity(st, 650, x);
    const a = M.fringe(st, 620), b = M.fringe(st, 650);
    assert.ok(sum((a + b) / 2) < 0.3 * Math.min(sum(a), sum(b)), "two lines are seen apart at N = 40");
});
test("photons follow the probability: contrast ≈ 1 without the detector and ≈ 0 with it", () => {
    const run = detect => {
        const st = {N: 2, d: 0.25, a: 0.05, L: 2, detect}, pick = M.sampler(st, 633), rng = M.makeRng(7);
        let c = 0, n = 6000;
        for (let i = 0; i < n; i++) { const x = pick(rng()); assert.ok(Math.abs(x) <= M.HALF); c += Math.cos(2 * Math.PI * M.phase(st.d, x, 633, st.L)); }
        return M.visibility(c, n);
    };
    assert.ok(run(false) > 0.9, "interference"); assert.ok(run(true) < 0.08, "which-slit known");
});
test("broken saved values fall back or are clamped", () => {
    assert.equal(M.clampTo("abc", M.LIMITS.d, 0.25), 0.25); assert.equal(M.clampTo(99, M.LIMITS.d, 0.25), 0.5);
    assert.equal(M.clampTo(null, M.LIMITS.L, 2), 2); assert.equal(M.clampTo(NaN, M.LIMITS.L, 2), 2);
});
