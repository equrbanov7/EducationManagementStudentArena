"use strict";
// Laboratoriya v5 · «Dördbəndli mexanizm»: model məlum qiymətlərlə yoxlanır.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-linkage-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "linkage_model.js"), path.join(tmp, "linkage_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "linkage_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

const HOEKEN = {a: 60, b: 150, c: 150, d: 120, u: 300, v: 0, side: 1};

test("pose keeps every link length", () => { for (let i = 0; i < 100; i++) { const m = {a: 40, b: 120, c: 110, d: 140, u: 50, v: 60, side: i % 2 ? 1 : -1}, p = M.pose(m, i / 100 * M.TAU); near(Math.hypot(p.A.x, p.A.y), 40, 1e-9); near(Math.hypot(p.B.x - p.A.x, p.B.y - p.A.y), 120, 1e-9); near(Math.hypot(p.B.x - 140, p.B.y), 110, 1e-9); near(Math.hypot(p.P.x - p.A.x, p.P.y - p.A.y), Math.hypot(50, 60), 1e-9); } });
test("Grashof classes from the textbook", () => {
    const k = (a, b, c, d) => M.classify({a, b, c, d}).kind; assert.equal(k(40, 120, 110, 140), "crank"); assert.equal(k(110, 120, 100, 40), "drag"); assert.equal(k(120, 40, 110, 140), "rocker"); assert.equal(k(110, 120, 40, 140), "rockercrank"); assert.equal(k(80, 130, 100, 190), "triple"); assert.equal(k(80, 120, 80, 120), "change");
});
test("canTurn agrees with the real motion", () => {
    let r = 3; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 3000; i++) { const m = {a: 20 + rnd() * 90, b: 60 + rnd() * 200, c: 60 + rnd() * 200, d: 60 + rnd() * 200, u: 0, v: 0, side: 1}; let all = true; for (let j = 0; j < 72 && all; j++) all = !!M.pose(m, j / 72 * M.TAU); assert.equal(M.canTurn(m), all); const k = M.classify(m).kind; if (k !== "change") assert.equal(all, k === "crank" || k === "drag"); }
});
test("transmission angle extremes: law of cosines at θ = 0 and 180°", () => {
    const m = {a: 40, b: 120, c: 110, d: 140, u: 0, v: 0, side: 1}, f = s => M.sharp(Math.acos((120 ** 2 + 110 ** 2 - s * s) / (2 * 120 * 110))); near(M.cycle(m).mu, Math.min(f(100), f(180)), 1e-6);
});
test("rocker swing of a crank–rocker from its two dead positions", () => {
    const m = {a: 40, b: 120, c: 110, d: 140, u: 0, v: 0, side: 1}, ang = s => Math.acos((110 ** 2 + 140 ** 2 - s * s) / (2 * 110 * 140)); near(M.cycle(m, 7200).swing, (ang(160) - ang(80)) * M.DEG, 0.01);
});
test("slider–crank: in-line gives stroke 2a and K = 1, the offset gives quick return", () => {
    const a = M.sliderInfo({a: 60, b: 180, e: 0}); near(a.stroke, 120, 1e-9); near(a.K, 1, 1e-12);
    const b = M.sliderInfo({a: 60, b: 160, e: 80}); near(b.alpha, 31.806, 0.001); near(b.K, 1.4293, 1e-4); assert.ok(b.stroke > 120); assert.equal(M.sliderInfo({a: 60, b: 130, e: 80}), null);
    let lo = 1e9, hi = -1e9, grow = 0; for (let i = 0; i < 36000; i++) { const x = M.slider({a: 60, b: 160, e: 80}, i / 36000 * M.TAU).B.x, y = M.slider({a: 60, b: 160, e: 80}, (i + 1) / 36000 * M.TAU).B.x; lo = Math.min(lo, x); hi = Math.max(hi, x); if (y > x) grow++; } near(hi - lo, b.stroke, 1e-3); near(Math.max(grow, 36000 - grow) / Math.min(grow, 36000 - grow), b.K, 0.001);
});
test("Hoeken linkage draws a straight line about 4a long", () => { const f = M.straight(M.cycle(HOEKEN).pts); assert.ok(f.ok && f.dev < 0.004); assert.ok(f.L > 150 && f.L < 4.2 * 60); assert.equal(M.straight(M.cycle({...HOEKEN, u: 75, v: 60}).pts).ok, false); });
test("walking machine: a good foot curve exists, the start one does not walk", () => {
    const g = M.walk(M.cycle({a: 60, b: 150, c: 160, d: 210, u: 150, v: 140, side: 1}).pts, 135 / M.DEG); assert.ok(g.step >= 120 && g.bob <= 0.15, `${g.step} ${g.bob}`); assert.ok(Math.min(...g.body.map(q => q.h)) > 40);
    assert.equal(M.cycle({a: 80, b: 130, c: 100, d: 190, u: 130, v: 90, side: 1}), null);
});
test("a crank–rocker with μ ≥ 45° and swing ≥ 40° exists", () => { const c = M.cycle({a: 40, b: 150, c: 110, d: 160, u: 0, v: 0, side: 1}); assert.ok(c.mu >= 45 && c.swing >= 40, `${c.mu} ${c.swing}`); });
