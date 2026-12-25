"use strict";
// Laboratoriya v5 · «Boruda axın və Bernulli»: modelin məlum qiymətlərlə yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-hydraulics-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "hydraulics_model.js"), path.join(tmp, "hydraulics_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "hydraulics_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const base = {Q: 30, D: [40, 20, 40], fluid: "water", wall: "glass", ideal: true, Hout: 0.4};

test("continuity: half the diameter gives four times the speed", () => { const r = M.solve(base); near(r.seg[1].v / r.seg[0].v, 4, 1e-9); near(r.seg[0].v, 0.3979, 1e-3); for (const s of r.seg) near(s.v * M.area(s.D / 1000) * 60000, 30, 1e-9); });
test("ideal Bernoulli: total head is constant, the drop equals (v₂² − v₁²)/2g", () => { const r = M.solve(base); near(r.taps[0] - r.taps[1], M.bernoulli(base), 1e-12); near(r.taps[0], r.taps[2], 1e-12); near(r.at(0.1).total, r.at(1.2).total, 1e-12); near(M.bernoulli(base), 0.1210, 5e-4); });
test("Venturi formula returns the flow exactly without losses and within 4 % with them", () => { for (const Q of M.SECRETQ) { const i = M.solve({...base, Q}), r = M.solve({...base, Q, ideal: false}); near(M.venturi(i.taps[0] - i.taps[1], 40, 20), Q, 1e-9); const m = M.venturi(r.taps[0] - r.taps[1], 40, 20) / Q; assert.ok(m > 1 && m < 1.12, String(m)); } });
test("Reynolds number and the transition flow; Q differs between fluids, Re does not", () => { near(M.reynolds(M.FLUIDS.water, 1, 25), 24900, 30); near(M.critQ("water", 40), 4.35, 0.02); assert.ok(M.critQ("glyc", 40) / M.critQ("water", 40) > 5); near(M.reynolds(M.FLUIDS.glyc, M.speed(M.critQ("glyc", 40), 40), 40), 2300, 1e-6); });
test("friction factor: 64/Re, smooth 0.0309 at 1e4 and 0.018 at 1e5, rougher is larger, no jump", () => { near(M.friction(1000, 0), 0.064, 1e-12); near(M.friction(1e4, 0), 0.0309, 5e-4); near(M.friction(1e5, 0), 0.018, 3e-4); assert.ok(M.friction(1e5, 0.01) > 2 * M.friction(1e5, 0)); near(M.friction(2300.01, 0), 64 / 2300, 1e-5); near(M.friction(3999.9, 0), M.friction(4000, 0), 1e-5); });
test("losses: Poiseuille slope 1 in laminar oil, 1.7–2 in turbulent water", () => {
    const rows = []; for (const Q of [5, 10, 20]) { const r = M.solve({...base, D: [20, 20, 20], fluid: "oil", ideal: false, Q}); assert.equal(r.seg[0].reg, "lam"); near(r.seg[0].hf, 128 * 0.06 * 0.5 * Q / 60000 / (Math.PI * 870 * 9.81 * 0.02 ** 4), 1e-9); rows.push({key: "o", reg: "lam", Q, h: r.taps[0] - r.taps[2]}); }
    near(M.lossPower(rows, "lam"), 1, 1e-9); assert.equal(M.lossPower(rows, "tur"), null); const w = [15, 25, 35].map(Q => ({key: "w", reg: "tur", Q, h: (r => r.taps[0] - r.taps[2])(M.solve({...base, D: [20, 20, 20], ideal: false, Q}))})); const p = M.lossPower(w, "tur"); assert.ok(p > 1.7 && p < 2, String(p));
});
test("suction: a narrow throat pulls the pressure below atmospheric, the total head never rises downstream", () => { assert.ok(M.solve({...base, D: [40, 15, 40], Q: 40, ideal: false}).taps[1] < 0); const r = M.solve({...base, D: [30, 14, 45], ideal: false}); let last = 9; for (let x = 0; x <= M.TOTAL; x += 0.05) { const t = r.at(x).total; assert.ok(t <= last + 1e-12); last = t; } near(last, 0.4 + r.seg[2].dyn, 0.02); });
