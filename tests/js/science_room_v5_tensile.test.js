"use strict";
// Laboratoriya v5 · «Dartılma sınağı»: model məlum qiymətlərlə yoxlanır.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-tensile-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "tensile_model.js"), path.join(tmp, "tensile_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "tensile_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

const KEYS = ["steel", "alu", "iron", "poly"];

test("Young's modulus: initial slope is 210 / 69 / 110 / 1 GPa", () => { for (const [k, E, tol] of [["steel", 210e3, 1], ["alu", 69e3, 70], ["iron", 110e3, 1200], ["poly", 1000, 30]]) { const e = M.linearEnd(k) * 0.3; near(M.curve(k, e) / e, E, tol); } });
test("0.2 % proof stress and tensile strength match the data sheets", () => {
    near(M.proof("alu").s, 276, 0.5); near(M.proof("iron").s, 222, 0.5); near(M.proof("steel").s, 240, 3);
    for (const k of KEYS) { let top = 0; for (let i = 0; i <= 4000; i++) top = Math.max(top, M.curve(k, M.MATS[k].A * i / 4000 * 0.99999)); near(top, M.MATS[k].Rm, M.MATS[k].Rm * 0.005); }
});
test("curves are continuous and never negative", () => { for (const k of KEYS) { const m = M.MATS[k]; let p = 0; for (let i = 0; i <= 200000; i++) { const s = M.curve(k, m.A * i / 200000); assert.ok(s >= 0 && Math.abs(s - p) < m.Rm * 0.03, `${k} ${i}: ${p} → ${s}`); p = s; } } });
test("unloading is elastic: slope E and a permanent set", () => {
    const t = M.newTest("steel"); while (t.e < 0.05) M.pull(t, 0.0005); const s0 = M.stress(t), e0 = t.e; M.pull(t, -0.0004); near(s0 - M.stress(t), 210e3 * 0.0004, 1e-6);
    for (let i = 0; i < 200; i++) M.pull(t, -0.0004); near(t.e, e0 - s0 / 210e3, 1e-9); near(M.stress(t), 0, 1e-6); near(M.permanent(t), 0.0487, 0.0006);
    const q = M.newTest("steel"); M.pull(q, 0.001); near(M.permanent(q), 0, 1e-12); M.pull(q, -1); near(q.e, 0, 1e-12);
});
test("true stress: σ(1+ε) before necking (constant volume), far above the engineering value at fracture", () => {
    near(M.trueStress("steel", 0.15, 380), 380 * 1.15, 1e-9);
    const f = M.trueStress("steel", 0.32, 300); near(f, 300 / 0.38, 0.5); assert.ok(f > 1.9 * 400);
    near(M.neckD("steel", 0.32), 10 * Math.sqrt(0.38), 1e-6); near(M.neckD("iron", 0.0062), 9.97, 0.02);
});
test("ductility ranking and fracture", () => {
    for (const k of KEYS) { const t = M.newTest(k); let n = 0; while (!t.broken && n++ < 1e5) M.pull(t, M.rate(t) / 60); assert.ok(t.broken); near(t.e, M.MATS[k].A, 1e-12); assert.equal(M.force(t), 0); assert.ok(n / 60 > 5 && n / 60 < 25, `${k}: ${n / 60} s`); }
    assert.ok(M.MATS.iron.A < 0.01 && M.MATS.steel.A > 0.25);
});
test("reading with the cursor accepts only the right place", () => {
    assert.ok(M.readPoint("steel", "E", 0.0008).v); assert.ok(M.readPoint("steel", "E", 0.01).bad); near(M.readPoint("alu", "Re", M.proof("alu").e).v, 276, 1); assert.ok(M.readPoint("alu", "Re", 0.003).bad);
    near(M.readPoint("steel", "Rm", 0.2).v, 400, 0.1); assert.ok(M.readPoint("steel", "Rm", 0.3).bad); assert.ok(M.readPoint("poly", "Re", 0.11).v);
});
test("maximum load of a 10 mm steel specimen is about 31.4 kN", () => { const t = M.newTest("steel"); while (t.e < 0.1999) M.pull(t, 0.0001); near(M.force(t), 31.4, 0.05); });
