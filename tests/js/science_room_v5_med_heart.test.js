"use strict";
// Laboratoriya v5 · «Ürək və EKQ»: model məlum qiymətlərlə yoxlanır.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-med_heart-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "med_heart_model.js"), path.join(tmp, "med_heart_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "med_heart_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

const run = (p, s) => { const h = M.createHeart(p); while (h.t < s) h.step(); return h; };

test("healthy adult at rest: textbook ranges", () => {
    const s = M.steady({}); near(s.hr, 70, 0.6); assert.ok(s.sys > 110 && s.sys < 130 && s.dia > 68 && s.dia < 85, `${s.sys}/${s.dia}`); assert.ok(s.sv > 60 && s.sv < 85); assert.ok(s.edv > 105 && s.edv < 140); assert.ok(s.ef >= 55 && s.ef < 70, `${s.ef}`); near(s.co, s.sv * s.hr / 1000, 0.02); assert.ok(s.grad < 10);
});
test("stroke volume equals EDV − ESV with healthy valves", () => { const s = M.steady({}); near(s.sv, s.edv - s.esv, 1.5); });
test("Starling law, afterload and contractility act in the right direction", () => {
    const a = M.steady({preload: 8}), b = M.steady({}), c = M.steady({preload: 17}); assert.ok(a.sv + 10 < b.sv && b.sv + 5 < c.sv && a.edv < b.edv); const r = M.steady({svr: 1.8}); assert.ok(r.sv < b.sv && r.map > b.map && r.ef < b.ef); const e = M.steady({ees: 4.5}); assert.ok(e.ef > b.ef + 5 && e.esv < b.esv);
});
test("cardiac output has a maximum between 80 and 140 beats/min", () => { const co = {}; for (const hr of [50, 80, 110, 140, 180]) co[hr] = M.steady({hr}).co; assert.ok(co[110] > co[50] + 0.4 && co[110] > co[180] + 0.8); assert.ok(M.steady({hr: 180}).sv < M.steady({hr: 80}).sv / 2); });
test("valve disease: pressure gradient in stenosis, backflow in regurgitation", () => {
    const as = M.steady({valve: "as"}), mr = M.steady({valve: "mr"}); assert.ok(as.grad > 40 && as.peak > 150); assert.ok(mr.edv - mr.esv > mr.sv + 20); let m = 0, d = 0; for (const v of ["as", "mr"]) { const h = M.createHeart({valve: v}); for (let i = 0; i < 6000; i++) { h.step(); if (h.act > 0.3) m = Math.max(m, M.murmur(h)); else if (h.act === 0) d = Math.max(d, M.murmur(h)); } } assert.ok(m > 0.5); assert.ok(d < 0.1, "both murmurs are systolic");
});
test("order of events: P wave → QRS → S1 → S2, systole about 0.3 s", () => {
    const h = run({}, 8), v = h.vents.filter(q => q.t < 7).at(-1).t, s1 = h.sounds.find(s => s.kind === "s1" && s.t > v).t, s2 = h.sounds.find(s => s.kind === "s2" && s.t > v).t, p = h.lastA(v); near(v - p, 0.16, 1e-9); assert.ok(s1 > v + 0.04 && s1 < v + 0.12); assert.ok(s2 - s1 > 0.24 && s2 - s1 < 0.36);
    assert.ok(h.ecg(v) > 1 && h.ecg(p + 0.045) > 0.12 && Math.abs(h.ecg(v + 0.6)) < 0.05);
});
test("rhythms: AF is irregular without P, complete block is dissociated, extrasystole is early with a full pause", () => {
    const af = run({rhythm: "af"}, 20), rr = af.vents.slice(-20).map(v => v.rr), mean = rr.reduce((a, b) => a + b) / rr.length; assert.equal(af.atria.filter(t => t > 1).length, 0); assert.ok(Math.sqrt(rr.reduce((a, b) => a + (b - mean) ** 2, 0) / rr.length) / mean > 0.1);
    const b = run({rhythm: "block"}, 20); near(b.vents.at(-1).rr, 60 / 36, 1e-9); near(b.atria.at(-1) - b.atria.at(-2), 60 / 78, 1e-9);
    const e = run({rhythm: "pvc"}, 20), i = e.vents.findIndex((v, j) => j > 2 && v.kind === "pvc" && e.vents[j + 1]); near(e.vents[i].rr + e.vents[i + 1].rr, 2 * 60 / 70, 0.03); assert.ok(e.vents[i].rr < 0.6 && e.vents[i + 1].rr > 1); near(M.steady({rhythm: "svt"}).hr, 180, 1);
});
test("callipers: RR and S1–S2 are accepted only on the right marks", () => {
    const h = run({}, 6), v = h.vents.filter(q => q.t < 5.8).slice(-2).map(q => q.t); near(M.measure("rr", v[1] + 0.01, v[0], h).v, v[1] - v[0] + 0.01, 1e-9); assert.equal(M.measure("rr", v[0], v[0] + 0.3, h), null);
    const s1 = h.sounds.filter(s => s.kind === "s1").at(-2).t, s2 = h.sounds.find(s => s.kind === "s2" && s.t > s1).t; assert.ok(M.measure("sys", s1, s2, h)); assert.equal(M.measure("sys", s2, s1 + 60 / 70, h), null);
});
