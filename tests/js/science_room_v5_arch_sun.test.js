"use strict";
// Memarlıq · Günəş və kölgə: Günəşin yeri, kölgə həndəsəsi, pəncərə və həyətin günəş saatları, kölgəlik.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "arch-sun-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "arch_sun_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e, msg) => assert.ok(Math.abs(a - b) <= e, `${msg || ""} ${a} ≠ ${b}`);
const build = o => ({...M.SIZE, x: M.START.x, y: M.START.y, rot: 0, h: 18, ...o});

test("sun geometry: solstice declination, noon altitude in Baku, sunrise side and day length", () => {
    near(M.declination(172), 23.44, 0.01); near(M.declination(355), -23.44, 0.01); near(M.declination(81), 0, 0.01);
    near(M.noonAltitude(40.4, 172), 73.04, 0.05); near(M.noonAltitude(40.4, 355), 26.16, 0.05);
    near(M.sun(40.4, 172, 12).az, 180, 0.01);
    assert.ok(M.sun(40.4, 172, 6).az < 90 && M.sun(40.4, 172, 18).az > 270, "yayda şimal-şərqdən doğur");
    near(M.dayLength(40.4, 81), 12, 0.01); near(M.dayLength(40.4, 355), 9.1, 0.05);
    assert.equal(M.dayLength(70, 355), 0); assert.equal(M.dayLength(70, 172), 24);
    const v = M.sun(40.4, 100, 9.3).v; near(Math.hypot(v.x, v.y, v.z), 1, 1e-12);
});
test("latitude is recovered from the noon shadow", () => {
    for (const lat of [27, 52, 60]) near(M.latitudeFrom(M.noonAltitude(lat, 355), 355), lat, 1e-9);
    for (const r of [0, 0.3, 0.42, 0.99]) { let k = 0; const c = M.cityFrom(() => (k++ ? 0.9 : r)); assert.ok(c >= 25 && c <= 60 && Math.abs(c - 40) >= 4); }
});
test("shadow polygons: length h/tan(alt), direction away from the sun, area of the swept box", () => {
    const v = M.sun(40.4, 355, 12).v, b = build(), p = M.boxShadow(b, v), L = b.h * M.shadowRatio(M.noonAltitude(40.4, 355));
    near(Math.max(...p.map(q => q.y)), b.y + b.d / 2 + L, 1e-6);
    near(M.area(p), b.w * (b.d + L), 1e-6);
    near(M.shadowRatio(45), 1, 1e-12);
    assert.deepEqual(M.boxShadow(b, {x: 0, y: 1, z: -0.1}), []);
    assert.ok(M.hitsBox({x: b.x, y: b.y + b.d / 2 + L * 0.5, z: 0.01}, v, b));
    assert.ok(!M.hitsBox({x: b.x, y: b.y + b.d / 2 + L + 0.5, z: 0.01}, v, b));
});
test("polygon shadow on a wall agrees with the ray test", () => {
    const v = M.sun(40.4, 355, 10).v, n = {x: 0, y: -1}, u = {x: 1, y: 0}, a = {x: -20, y: -6}, poly = M.shadowOnFace(M.NEIGHBOUR, a, u, n, v);
    const inside = (p, q) => p.every((e, i) => { const f = p[(i + 1) % p.length]; return (f.x - e.x) * (q.y - e.y) - (f.y - e.y) * (q.x - e.x) >= 0; });
    let hit = 0;
    for (let s = 0.4; s < 40; s += 1.3) for (let z = 0.3; z < 20; z += 1.1) { const ray = M.hitsBox({x: a.x + s, y: a.y, z}, v, M.NEIGHBOUR); hit += ray; assert.equal(inside(poly, {x: s, y: z}), ray, `${s} ${z}`); }
    assert.ok(hit > 10);
});
test("overhang: analytic range matches the window model; other extremes fail", () => {
    const b = build({x: -15, y: -2.5}), r = M.overhangRange(40.4);
    near(r.min, 2.1 / Math.tan(73.04 * M.RAD), 1e-3);
    const ok = M.shadeTest(b, 0.7); assert.ok(ok.summer < 0.005 && ok.winter >= 0.9);
    assert.ok(M.shadeTest(b, 0.4).summer > 0.2); assert.ok(M.shadeTest(b, 2).winter < 0.7);
    assert.equal(M.windowLit(build({rot: 90}), 0, M.sun(40.4, 355, 15).v), 0, "şərqə baxan fasad günortadan sonra kölgədədir");
});
test("tasks are reachable but not done at the start", () => {
    const s = build();
    assert.ok(M.fits(s)); assert.ok(M.windowDay(s, 0, 40.4, 355).hours < 4);
    const w = build({x: -15, y: -2.5}); assert.ok(M.fits(w)); assert.ok(M.windowDay(w, 0, 40.4, 355).hours >= 7);
    const y = build({x: -16, y: -12, h: 21}); assert.ok(M.fits(y)); assert.ok(M.sunMap(y, 40.4, 80).yard >= 10);
    assert.ok(M.sunMap(build({h: 21}), 40.4, 80).yard < 10);
    assert.ok(!M.fits(build({x: 8, y: -12}))); assert.ok(!M.fits(build({y: 8})));
});
test("calendar and clock text", () => { assert.equal(M.dateText(172), "21 iyun"); assert.equal(M.dateText(355), "21 dekabr"); assert.equal(M.dateText(80), "21 mart"); assert.equal(M.clock(11.999), "12:00"); });
