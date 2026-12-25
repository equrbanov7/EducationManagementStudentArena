"use strict";
// Laboratoriya v5 · «Mərkəzi limit teoremi»: modelin məlum qiymətlərlə yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-clt-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "clt_model.js"), path.join(tmp, "clt_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "clt_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("moments of known shapes: uniform on 1–9 and the U shape", () => {
    const u = M.moments(M.preset("uniform")); near(u.mu, 5, 1e-9); near(u.sd, 8 / Math.sqrt(12), 1e-6); near(u.skew, 0, 1e-9); near(u.kurt, -1.2, 1e-3);
    const w = M.moments(M.preset("wait")); assert.ok(w.skew > 1.3 && w.mu > 1.5 && w.mu < 1.8);
});
test("normal quantiles match the tables", () => { near(M.zq(0.975), 1.959964, 1e-6); near(M.zq(0.995), 2.575829, 1e-6); near(M.zq(0.5), 0, 1e-9); near(M.zq(0.01), -2.326348, 1e-6); });
test("Student quantiles match the tables", () => { near(M.tq(0.975, 1), 12.706, 0.01); near(M.tq(0.975, 2), 4.3027, 1e-3); near(M.tq(0.975, 4), 2.7764, 1e-3); near(M.tq(0.975, 30), 2.0423, 1e-3); near(M.tq(0.95, 10), 1.8125, 1e-3); });
test("the spread of the means is σ/√n and skewness fades as 1/√n", () => {
    const w = M.preset("wait"), m = M.moments(w), d = M.sampler(w), rng = M.makeRng(7), pts = [];
    for (const n of [4, 16, 64]) { const r = M.newRun(); for (let i = 0; i < 6000; i++) M.push(r, M.sample(d, n, rng).mean); near(r.mean, m.mu, 0.05); near(M.runSd(r) * Math.sqrt(n) / m.sd, 1, 0.04); near(M.runSkew(r), m.skew / Math.sqrt(n), 0.12); pts.push([Math.log(n), Math.log(M.runSd(r))]); }
    near(M.slope(pts), -0.5, 0.03);
});
test("coverage: 95 % and 80 % intervals; z instead of t fails for n = 3", () => {
    const w = M.preset("uniform"), m = M.moments(w), d = M.sampler(w), rng = M.makeRng(3), cover = (n, q, known) => { let k = 0; for (let i = 0; i < 6000; i++) { const s = M.sample(d, n, rng); if (Math.abs(s.mean - m.mu) <= M.halfWidth(q, known ? m.sd : s.sd, n)) k++; } return k / 6000; };
    near(cover(16, M.quantile(0.95, 16, true), true), 0.95, 0.012); near(cover(16, M.quantile(0.8, 16, true), true), 0.8, 0.02); near(cover(16, M.quantile(0.95, 16, false), false), 0.95, 0.015); assert.ok(cover(3, M.zq(0.975), false) < 0.85);
});
test("planning: n for a margin, and 4 times the sample for half the error", () => { assert.equal(M.needN(2, 0.5, 0.95), 62); assert.equal(M.needN(15, 3, 0.95), 97); near(M.needN(2, 0.25, 0.95) / M.needN(2, 0.5, 0.95), 4, 0.05); assert.equal(M.needSkew(2, 0.3), 45); assert.equal(M.needSkew(0), 1); });
test("running moments equal the direct ones; broken drawings are refused", () => {
    const r = M.newRun(), a = [1, 2, 2, 3, 9]; a.forEach(x => M.push(r, x)); const mean = 3.4, m2 = a.reduce((s, x) => s + (x - mean) ** 2, 0), m3 = a.reduce((s, x) => s + (x - mean) ** 3, 0); near(r.mean, mean, 1e-12); near(M.runSd(r), Math.sqrt(m2 / 4), 1e-12); near(M.runSkew(r), Math.sqrt(5) * m3 / m2 ** 1.5, 1e-12);
    assert.ok(!M.validShape([1, 2])); assert.ok(!M.validShape(Array(50).fill(0))); assert.ok(M.validShape(M.preset("two")));
});
