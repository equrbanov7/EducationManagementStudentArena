"use strict";
// Laboratoriya v5 · «Qlobus və dünya»: məsafələr, loksodrom, Tisso, konturların sahəsi, günəş, saat qurşaqları, tapmaca.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M, D, C;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-globe-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const f of ["geo_globe_model.js", "geo_globe_data.js"]) fs.copyFileSync(path.join(DIR, f), path.join(tmp, f));
    M = await import(pathToFileURL(path.join(tmp, "geo_globe_model.js")).href); D = await import(pathToFileURL(path.join(tmp, "geo_globe_data.js")).href);
    C = Object.fromEntries(D.CITIES.map(c => [c.id, c]));
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b} ± ${e}`);
const ring = id => M.ringOf(M.smooth(M.unwrap(D.LAND.find(l => l.id === id).pts)));

test("haversine: one degree is 111.2 km, half the globe is πR, London–New York about 5570 km", () => {
    near(M.haversine({lat: 0, lon: 0}, {lat: 0, lon: 1}), 111.19, 0.02); near(M.haversine({lat: 90, lon: 0}, {lat: -90, lon: 0}), Math.PI * 6371, 0.01);
    near(M.haversine(C.london, C.newyork), 5570, 15); near(M.haversine(C.tokyo, C.honolulu), 6200, 40);
});
test("rhumb line: never shorter; equal along a meridian and the equator; crosses 180° the short way", () => {
    for (const a of D.CITIES) for (const b of D.CITIES) if (a !== b) assert.ok(M.rhumb(a, b).d >= M.haversine(a, b) - 1e-6);
    near(M.rhumb({lat: 10, lon: 5}, {lat: 50, lon: 5}).d, 40 * 111.195, 0.5); near(M.rhumb({lat: 10, lon: 5}, {lat: 50, lon: 5}).course, 0, 1e-9);
    near(M.rhumb({lat: 0, lon: 170}, {lat: 0, lon: -170}).d, 20 * 111.195, 0.5); near(M.rhumb({lat: 0, lon: 170}, {lat: 0, lon: -170}).course, 90, 1e-6);
    assert.ok(M.rhumb(C.baku, C.newyork).d - M.haversine(C.baku, C.newyork) > 1000, "task is reachable with the first pair");
});
test("the thread is tight only on the great circle", () => {
    const mid = M.greatPath(C.baku, C.newyork)[32]; assert.ok(M.slack(C.baku, mid, C.newyork) < 1e-9);
    assert.ok(M.slack(C.baku, M.rhumbPath(C.baku, C.newyork)[32], C.newyork) > 0.002, "the start position is not already solved");
});
test("Tissot: Mercator keeps angles (area 1/cos²φ), Mollweide keeps area, plate carrée keeps neither", () => {
    const m = M.tissot("merc", 60); near(m.area, 4, 1e-3); near(m.omega, 0, 1e-3);
    for (const lat of [0, 35, 60, 75]) near(M.tissot("moll", lat, 80).area, 1, 1e-3); assert.ok(M.tissot("moll", 60, 80).omega > 20);
    const e = M.tissot("equi", 60); near(e.area, 2, 1e-3); near(e.omega, 2 * Math.asin(1 / 3) * M.DEG, 1e-3);
});
test("projections invert", () => { for (const id of Object.keys(M.PROJ)) for (const [lat, lon] of [[40, 50], [-62, -120], [5, 179]]) { const q = M.PROJ[id].inv(...M.PROJ[id].f(lat, lon)); near(q.lat, lat, 1e-6); near(q.lon, lon, 1e-5); } });
test("hand-made outlines have nearly the real areas (million km²)", () => {
    for (const [id, a, tol] of [["africa", 29.6, 0.05], ["greenland", 2.17, 0.08], ["australia", 7.6, 0.06], ["samerica", 17.8, 0.05], ["antarctica", 13.7, 0.08], ["madagascar", 0.587, 0.12]]) near(M.areaKm2(ring(id)) / 1e6 / a, 1, tol);
});
test("moving Greenland keeps its true area; Mercator swells it about 16 times at home, 1 at the equator", () => {
    const g = ring("greenland"), c = M.centroid(g), e = M.moveRing(g, c, {lat: 0, lon: 0}); near(M.areaKm2(e) / M.areaKm2(g), 1, 1e-6); near(M.inflation("merc", g), 16.4, 0.6); near(M.inflation("merc", e), 1.01, 0.02); near(M.inflation("moll", g), 1, 0.01);
});
test("visible part of a ring: all, none and a cut one along the limb", () => {
    const cap = M.capRing({lat: 0, lon: 0}, 0.3), area = p => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2);
    assert.equal(M.clipDisc(cap, M.basis(0, 0)).length, 1); assert.equal(M.clipDisc(cap, M.basis(0, 180)).length, 0);
    const half = M.clipDisc(M.capRing({lat: 0, lon: 90}, Math.PI / 2, 90), M.basis(0, 0)); assert.equal(half.length, 1); near(area(half[0]), Math.PI / 2, 0.02);
    for (const [x, y] of M.clipDisc(ring("eurasia"), M.basis(-20, 170)).flat()) assert.ok(Math.hypot(x, y) < 1.0001);
});
test("sun: solstices, equinox; day length; polar night in Murmansk", () => {
    near(M.sun(172, 12).lat, 23.44, 0.02); near(M.sun(355, 12).lat, -23.44, 0.02); near(M.sun(79, 20).lat, 0, 0.1); near(M.sun(306, 12).eot, 16.4, 0.3);
    near(M.dayLength(40.41, 23.44), 15.06, 0.05); near(M.dayLength(0, 0), 12.11, 0.02); assert.equal(M.dayLength(68.97, -23.4), 0); assert.equal(M.dayLength(68.97, 23.4), 24);
    const dark = Array.from({length: 365}, (_, i) => i + 1).filter(d => M.dayLength(68.97, M.sun(d, 12).lat) === 0); near(dark.length, 40, 2); assert.ok(!dark.includes(80));
});
test("time zones: a flight over the date line can land before it left", () => {
    assert.deepEqual(M.arrival({dep: 20, dur: 8}, C.tokyo, C.honolulu), {h: 9, shift: 0}); assert.deepEqual(M.arrival({dep: 20, dur: 8}, C.honolulu, C.tokyo), {h: 23, shift: 1}); assert.deepEqual(M.arrival({dep: 6, dur: 13}, C.auckland, C.losangeles), {h: 23, shift: -1});
    const rng = M.mulberry(5); let cross = 0; for (let i = 0; i < 60; i++) { const f = M.makeFlight(D.CITIES, rng), a = C[f.a], b = C[f.b], r = M.arrival(f, a, b); assert.ok(r.shift >= -1 && r.shift <= 2 && r.h >= 0 && r.h < 24 && Number.isInteger(r.h)); if (M.crossesDateLine(a, b)) cross++; } assert.equal(cross, 60);
    assert.equal(M.zoneOf(49.87), 3); assert.equal(M.dateText(1), "1 yanvar"); assert.equal(M.dateText(365), "31 dekabr"); assert.equal(M.dateText(366), "1 yanvar");
});
test("quiz: score falls with distance, a miss resets the streak, places do not repeat", () => {
    assert.equal(M.quizScore(50), 1000); assert.ok(M.quizScore(700) > M.quizScore(3000)); let q = {streak: 0, best: 0, total: 0, n: 0}; for (let i = 0; i < 5; i++) q = M.quizStep(q, 300); assert.equal(q.streak, 5); q = M.quizStep(q, 900); assert.equal(q.streak, 0); assert.equal(q.best, 5);
    const r = M.mulberry(3); for (let i = 0; i < 100; i++) assert.ok(![1, 2, 3].includes(M.nextPlace(5, [1, 2, 3], r)));
});
