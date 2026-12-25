"use strict";
// Laboratoriya v5 · «Tirin əyilməsi»: reaksiyalar, epürlər, çökmə, en kəsik — dərslik düsturları ilə.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-beam-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "beam_model.js"), path.join(tmp, "beam_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "beam_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const I = 2e8, E = 210, EI = 210e6 * 2e8 * 1e-12, L = 10;
const run = o => M.solve({scheme: "simple", xb: 10, points: [], spread: [], E, I, ...o});

test("simple beam, central load: PL/4 and PL³/48EI", () => {
    const r = run({points: [{P: 40, x: 5}]});
    near(r.RA, 20, 1e-9); near(r.RB, 20, 1e-9); near(r.Mpos, 100, 1e-6); near(r.sagMax, 40 * 1000 / (48 * EI), 1e-9); near(r.xsag, 5, 0.03);
    near(r.M(L), 0, 1e-9); near(r.sag(L), 0, 1e-12); near(r.V(2), 20, 1e-9); near(r.V(7), -20, 1e-9);
});
test("simple beam, uniform load: qL²/8 and 5qL⁴/384EI", () => {
    const r = run({spread: [{q: 8, a: 0, b: 10}]}); near(r.Mpos, 100, 1e-6); near(r.sagMax, 5 * 8 * 1e4 / (384 * EI), 1e-9); near(Math.abs(r.Vmax), 40, 1e-4);
});
test("off-centre load gives lever-rule reactions", () => { const r = run({points: [{P: 40, x: 2.5}]}); near(r.RA, 30, 1e-9); near(r.RB, 10, 1e-9); near(r.Mpos, 40 * 2.5 * 7.5 / 10, 1e-6); });
test("cantilever: −PL, PL³/3EI, qL⁴/8EI", () => {
    const a = run({scheme: "cantilever", points: [{P: 5, x: 10}]}); near(a.Mneg, -50, 1e-9); near(a.sagMax, 5 * 1000 / (3 * EI), 1e-9); near(a.RA, 5, 1e-9);
    const b = run({scheme: "cantilever", spread: [{q: 2, a: 0, b: 10}]}); near(b.Mneg, -100, 1e-9); near(b.sagMax, 2 * 1e4 / (8 * EI), 1e-9);
});
test("fixed–fixed: PL/8, qL²/12, qL²/24, PL³/192EI", () => {
    const a = run({scheme: "fixed", points: [{P: 40, x: 5}]}); near(a.Mneg, -50, 1e-6); near(a.Mpos, 50, 1e-6); near(a.sagMax, 40 * 1000 / (192 * EI), 1e-9); near(a.RB, 20, 1e-9);
    const b = run({scheme: "fixed", spread: [{q: 12, a: 0, b: 10}]}); near(b.Mneg, -100, 1e-6); near(b.Mpos, 50, 1e-3); near(b.MB, -100, 1e-6);
});
test("overhang: equal moments when the roller stands at L/√2", () => {
    const r = run({xb: L / Math.SQRT2, spread: [{q: 10, a: 0, b: 10}]}); near(r.Mpos / -r.Mneg, 1, 2e-3); near(r.Mpos, 0.0429 * 1000, 0.02); near(r.sag(L / Math.SQRT2), 0, 1e-12); near(r.M(L), 0, 1e-9);
    const s = run({xb: 6, points: [{P: 10, x: 10}]}); near(s.Mneg, -40, 1e-6); near(s.RA, -10 * 4 / 6, 1e-9);
});
test("section properties: bh³/12 and close to the IPE 300 table without fillets", () => {
    const r = M.section("rect", 200); near(r.I, 100 * 200 ** 3 / 12, 1e-6); near(r.W, r.I / 100, 1e-6);
    const i = M.section("ibeam", 300); near(i.I / 1e4, 8356, 8356 * 0.06); near(M.massPerMetre(i, M.MATERIALS.steel), 42.2, 3);
    near(M.shear(30, r), 1.5 * 30000 / r.A, 1e-9); near(M.bending(100, r), 100e6 / r.W, 1e-9);
    assert.ok(M.section("rect", 400).I / M.section("rect", 200).I === 16);
});
test("the design task: possible with an I-beam, impossible with a solid bar", () => {
    const find = (shape, mat) => { for (let h = 80; h <= 500; h += 10) { const s = M.section(shape, h), r = M.solve({scheme: "simple", xb: 10, points: [{P: 30, x: 5}], spread: [{q: 8, a: 0, b: 10}], E: M.MATERIALS[mat].E, I: s.I}); if (M.judge(r, s, M.MATERIALS[mat]).ok) return h; } return 0; };
    assert.ok(find("ibeam", "steel") >= 350); assert.equal(find("rect", "steel"), 0); assert.equal(find("rect", "alu"), 0);
});
test("broken numbers are clamped", () => { assert.equal(M.num("x", 0, 1, 0.5), 0.5); assert.equal(M.num(7, 0, 1, 0.5), 1); });
