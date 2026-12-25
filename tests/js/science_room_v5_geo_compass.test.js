"use strict";
// Laboratoriya v5 · «Kompas və azimut»: azimut, meyl, kəsişdirmə, dəmirin sahəsi, əqrəbin rəqsi, relyef və marşrut.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M, worlds;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-compass-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "geo_compass_model.js"), path.join(tmp, "geo_compass_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "geo_compass_model.js")).href);
    worlds = Array.from({length: 30}, (_, i) => M.makeWorld(1 + i * 7177));
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b} ± ${e}`), O = {x: 0, y: 0};

test("bearing runs clockwise from north; back-bearing and signed difference wrap at 360°", () => {
    [[0, 5, 0], [5, 0, 90], [0, -5, 180], [-5, 0, 270], [3, 3, 45]].forEach(([x, y, b]) => near(M.bearing(O, {x, y}), b, 1e-9));
    assert.equal(M.back(30), 210); assert.equal(M.back(200), 20); near(M.diff(5, 355), 10, 1e-9); near(M.diff(355, 5), -10, 1e-9);
    const p = M.step({x: 10, y: -4}, 137, 250); near(M.bearing({x: 10, y: -4}, p), 137, 1e-9); near(M.dist({x: 10, y: -4}, p), 250, 1e-9);
});
test("declination: true = magnetic + east declination, west is negative, conversion is reversible", () => {
    near(M.toTrue(80, 6.5), 86.5, 1e-9); near(M.toTrue(5, -12), 353, 1e-9); near(M.toMag(3, 6.5), 356.5, 1e-9);
    for (const D of [6.5, -12, 14]) for (let a = 0; a < 360; a += 37) near(M.diff(M.toTrue(M.toMag(a, D), D), a), 0, 1e-9);
});
test("resection finds the hidden spot even with whole-degree readings; parallel lines give nothing", () => {
    for (const w of worlds) {
        const [a, b] = M.goodPair(w, w.spot), t = [a, b].map(m => M.back(M.bearing(w.spot, m)));
        near(M.dist(M.resect(a, t[0], b, t[1]), w.spot), 0, 1e-6);
        const r = [a, b].map(m => M.back(M.toTrue(Math.round(M.toMag(M.bearing(w.spot, m), 6.5)), 6.5))); assert.ok(M.dist(M.resect(a, r[0], b, r[1]), w.spot) < M.OK.resect, "whole degrees are enough");
    }
    assert.equal(M.resect({x: 0, y: 0}, 20, {x: 100, y: 0}, 200), null);
});
test("iron: field falls with the cube, deviation follows tan δ, needle points at iron only when it is strong", () => {
    near(M.ironField(20) / M.ironField(40), 8, 1e-9); near(M.ironField(20), 2e-7 * 0.5 / 0.008 * 1e6, 1e-9);
    near(Math.tan(M.deviation(30, 90) * M.RAD), M.ironField(30) / M.BH, 1e-12); near(M.deviation(30, -90), -M.deviation(30, 90), 1e-12); near(M.deviation(15, 0), 0, 1e-12);
    assert.ok(M.deviation(20, 90) > 10 && M.deviation(68, 90) < 1, "both halves of the task are reachable");
});
test("needle: overshoots, then settles at equilibrium; result does not depend on frame rate", () => {
    const run = dt => { const s = {a: 60, w: 0}; let low = 60; for (let t = 0; t < 8; t += dt) { M.needleStep(s, 6.5, dt); low = Math.min(low, M.diff(s.a, 6.5)); } return [M.diff(s.a, 6.5), low]; };
    for (const dt of [1 / 60, 1 / 30]) { const [e, low] = run(dt); near(e, 0, 0.3); assert.ok(low < -5, "underdamped"); } const s = {a: 10, w: 3}; M.needleStep(s, 50, 0); assert.deepEqual(s, {a: 10, w: 3});
});
test("walking: Tobler gives about 5 km/h on the flat, the maximum of 6 on a gentle descent, less uphill", () => {
    near(M.tobler(0), 5.04, 0.01); near(M.tobler(-0.05), 6, 1e-9); assert.ok(M.tobler(0.2) < 2.6 && M.tobler(-0.3) < M.tobler(0));
    assert.equal(M.paces(100, 1.5), 66); assert.equal(M.paces(1.4, 1.4), 1); for (const w of worlds) near(100 / M.paces(100, w.pair) / w.pair, 1, M.OK.pace);
});
test("every seeded world is playable: three landmarks at the start and the hidden spot, a valid four-leg course", () => {
    for (const w of worlds) {
        assert.ok(M.seen(w, O).length >= 3 && M.seen(w, w.spot).length >= 3); assert.ok(M.goodPair(w, w.spot)); assert.equal(new Set(w.marks.map(m => m.id)).size, 6); assert.equal(w.course.length, M.LEGS + 1);
        for (let i = 0; i < M.LEGS; i++) { const l = M.legOf(w.course, i); assert.ok(l.d >= 270 && l.d <= 500); assert.ok(M.dist(M.step(w.course[i], l.az, l.d), w.course[i + 1]) < M.OK.see, "rounded leg brings the control into view"); }
        assert.ok(w.pair > 1.35 && w.pair < 1.65, `pair ${w.pair}`); assert.ok(w.marks.every(m => Math.abs(m.x) < M.MAP && Math.abs(m.y) < M.MAP));
    }
});
test("the same seed builds the same terrain, another seed another one; heights are continuous", () => {
    const a = M.makeWorld(4242), b = M.makeWorld(4242); assert.deepEqual(a.H, b.H); assert.deepEqual(a.course, b.course); assert.notDeepEqual(a.H, worlds[0].H);
    for (let x = -1100; x < 1100; x += 47) { near(M.heightAt(a, x, 33), M.heightAt(a, x + 0.01, 33), 0.05); assert.ok(Math.abs(M.slopeAlong(a, {x, y: 33}, 90)) < 1); }
});
test("a hill hides a landmark and only the nearest one on the line is aimed", () => {
    const flat = {H: new Float32Array(M.N * M.N).fill(100)}, m = {id: "a", x: 0, y: 800, h: 20}; assert.ok(M.sees(flat, O, m)); const j = (400 + M.HALF) / M.CELL; for (let i = 0; i < M.N; i++) flat.H[j * M.N + i] = 200; assert.ok(!M.sees(flat, O, m));
    const n = {id: "b", x: 20, y: 800, h: 20}; assert.equal(M.aimed([m, n], O, 0.2), m); assert.equal(M.aimed([m, n], O, 1.2), n); assert.equal(M.aimed([m, n], O, 20), null);
});
test("contour crossings sit where the height equals the level", () => {
    const p = M.crossings(0, 10, 10, 0, 5); assert.equal(p.length, 4); near(p[0], 0.5, 1e-9); near(p[2], 0.5, 1e-9); assert.equal(M.crossings(0, 1, 2, 3, 5).length, 0); assert.equal(M.hms(125.9), "2:05");
});
