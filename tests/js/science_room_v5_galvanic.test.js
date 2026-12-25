"use strict";
// Laboratoriya v5 · «Qalvanik element»: modelin məlum qiymətlərlə yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-galvanic-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "galvanic_model.js"), path.join(tmp, "galvanic_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "galvanic_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("Daniell cell: 1.10 V, zinc is the anode, ΔG ≈ −213 kJ/mol", () => { const k = M.cell({id: "zn", c: 1}, {id: "cu", c: 1}); near(k.V, 1.104, 1e-3); assert.equal(k.anode, "L"); assert.equal(k.n, 2); near(M.deltaG(k.n, k.E), -213, 1); assert.ok(M.cell({id: "cu", c: 1}, {id: "zn", c: 1}).V < 0); });
test("Zn–Ag gives 1.56 V with n = 2 and Ag⁺ squared; only it passes the 1.5 V load", () => { const k = M.cell({id: "zn", c: 1}, {id: "ag", c: 1}); near(k.E, 1.562, 1e-3); assert.deepEqual([k.n, k.pa, k.pc], [2, 1, 2]); let ok = 0; for (const a of M.IDS) for (const b of M.IDS) if (a < b && M.cell({id: a, c: 1}, {id: b, c: 1}).E >= M.NEED) ok++; assert.equal(ok, 1); });
test("Nernst: −29.6 mV per decade for n = 2, −59.2 for n = 1, direct and through ln Q agree", () => {
    near(M.nernstSlope(2) * 1000, -29.58, 0.02); near(M.nernstSlope(1) * 1000, -59.16, 0.02);
    for (const [a, ca, b, cb, t] of [["zn", 0.1, "cu", 0.001, 25], ["fe", 1, "ag", 0.01, 60], ["ni", 0.02, "cu", 1, 5]]) { const k = M.cell({id: a, c: ca}, {id: b, c: cb}, t); near(k.E, k.E0 + M.nernstSlope(k.n, t) * k.lgQ, 1e-9); }
});
test("concentration cell: 59.2 mV for 1 : 0.01 copper, the dilute side is the anode, equal sides are dead", () => { const k = M.cell({id: "cu", c: 0.01}, {id: "cu", c: 1}); near(k.V, 0.05916, 1e-4); assert.equal(k.anode, "L"); near(k.E0, 0, 1e-12); assert.ok(M.cell({id: "cu", c: 0.1}, {id: "cu", c: 0.1}).dead); });
test("Ni–Pb: diluting lead ten thousand times brings 131 mV down to 13 mV, one more decade reverses it", () => { const v = c => M.cell({id: "ni", c: 1}, {id: "pb", c}).V; near(v(1), 0.131, 1e-6); near(v(1e-4), 0.0127, 5e-4); assert.ok(v(1e-5) < 0); });
test("discharge obeys Faraday's law, conserves charge and ends at E = 0", () => {
    const L = {id: "zn", c: 1}, R = {id: "cu", c: 0.1}; let q = 0, ma = 0, mc = 0, E = 9; for (let i = 0; i < 4000; i++) { const s = M.discharge(L, R, 100); q += s.q; ma += s.dma; mc += s.dmc; assert.ok(s.E <= E + 1e-9); E = s.E; }
    near(ma, M.faraday(q, "zn"), 1e-6); near(mc, M.faraday(q, "cu"), 1e-6); near((L.c - 1) * M.VOL * 2, q / M.F, 1e-9); assert.ok(R.c < 1e-4); near(M.faraday(96485, "ag"), 107870, 1);
    const a = {id: "cu", c: 0.01}, b = {id: "cu", c: 1}; for (let i = 0; i < 30000; i++) M.discharge(a, b, 1500); near(a.c, 0.505, 0.02); near(b.c, 0.505, 0.02);
});
test("the regression needs four points over two decades; secrets are measurable", () => {
    const rows = [1, 0.1, 0.01, 0.001].map(c => { const k = M.cell({id: "zn", c: 1}, {id: "cu", c}); return {key: "zn-cu", lgQ: k.lgQ, E: k.E}; }); near(M.nernstLine(rows, "zn-cu").m, -0.02958, 1e-5); assert.equal(M.nernstLine(rows.slice(0, 3), "zn-cu"), null);
    for (const c of M.SECRET) { const E = M.cell({id: "zn", c: 1}, {id: "cu", c}).E; near(Math.pow(10, (Math.round(E * 1000) / 1000 - 1.104) / 0.02958) / c, 1, 0.05); }
});
