"use strict";
// Laboratoriya v5 · «Naxış emalatxanası»: Cn/Dn, 7 haşiyə, 17 müstəvi qrupu, ulduz {n/k}, Arximed örtükləri, Hankin, sınaq.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M, S;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-do-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const f of ["design_ornament_model.js", "design_ornament_tiles.js"]) fs.copyFileSync(path.join(DIR, f), path.join(tmp, f));
    M = await import(pathToFileURL(path.join(tmp, "design_ornament_model.js")).href); S = await import(pathToFileURL(path.join(tmp, "design_ornament_tiles.js")).href);
});
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const BUTA = {k: "buta", x: 0.2, y: 0.13, r: 0.5, s: 0.2, c: 0}, PEN = {k: "pen", c: 1, p: [[0.05, 0.3], [0.12, 0.22], [0.3, 0.27]]};

test("isometries: two mirrors make a rotation by twice the angle, a glide squared is a translation", () => {
    M.mul(M.mir(50), M.mir(20)).forEach((v, i) => near(v, M.rot(60)[i])); const G = M.FRIEZE.p11g[1]; M.mul(G, G).forEach((v, i) => near(v, M.shift(1, 0)[i])); const [x, y] = M.app(M.rot(90, 1, 1), 2, 1); near(x, 1); near(y, 2);
});
test("group orders: Cn has n, Dn 2n elements; the wallpaper groups have the textbook number of operations per cell", () => {
    assert.equal(M.rosette(6, false).length, 6); assert.equal(M.rosette(6, true).length, 12);
    const N = {p1: 1, p2: 2, pm: 2, pg: 2, cm: 4, pmm: 4, pmg: 4, pgg: 4, cmm: 8, p4: 4, p4m: 8, p4g: 8, p3: 3, p3m1: 6, p31m: 6, p6: 6, p6m: 12}; assert.equal(M.WALL.length, 17); for (const k of M.WALL) assert.equal(M.wall(k).ops.length, N[k], k);
});
test("an asymmetric motif is measured as exactly the chosen group: all Cn/Dn, 7 friezes, 17 wallpaper groups", () => {
    for (const n of [2, 3, 5, 6, 8, 12]) for (const m of [false, true]) assert.equal(M.detectRosette(M.cloud([BUTA, PEN], M.rosette(n, m))).group, (m ? "D" : "C") + n);
    for (const k of Object.keys(M.FRIEZE)) assert.equal(M.detectFrieze(M.cloud([BUTA, PEN], M.FRIEZE[k])).group, k);
    for (const k of M.WALL) { const w = M.wall(k); assert.equal(M.detectWall(M.cloud([BUTA], w.ops), w.lat).group, k); assert.equal(M.detectWall(M.cloud([BUTA, PEN], w.ops), w.lat).group, k); }
});
test("the measurement sees more symmetry than was asked for when the motif itself is symmetric", () => {
    const romb = {k: "romb", x: 0, y: 0, r: 0, s: 0.3, c: 0}; assert.equal(M.detectFrieze(M.cloud([romb], M.FRIEZE.p1)).group, "p2mm"); assert.equal(M.detectWall(M.cloud([romb], M.wall("p1").ops), M.wall("p1").lat).group, "pmm");
    const up = {k: "romb", x: 0, y: -0.6, r: 0, s: 0.3, c: 0}; assert.equal(M.detectRosette(M.cloud([up], M.rosette(6, false))).group, "D6"); assert.equal(M.detectRosette(M.cloud([up, {...up, c: 1, y: 0.6}], M.rosette(3, false))).group, "D3", "rəng simmetriyanı azaldır");
    const p = M.detectFrieze(M.cloud([BUTA, {...BUTA, x: BUTA.x + 0.5}], M.FRIEZE.p1)); near(p.period, 0.5, 1e-6); assert.equal(p.group, "p1"); assert.equal(M.detectFrieze([]).group, null);
    const w = M.wall("p1"), c = M.detectWall(M.cloud([romb, {...romb, x: 0.5, y: 0.5}], w.ops), w.lat); assert.equal(c.group, "cmm"); near(c.area, 0.5, 1e-9);
});
test("tracing paper: a true operation covers the pattern completely, a wrong one does not", () => {
    const pts = M.cloud([BUTA], M.FRIEZE.p11g), lat = [[1, 0]]; assert.equal(M.overlap(M.FRIEZE.p11g[1], pts, lat), 1); assert.ok(M.overlap(M.mir(0), pts, lat) < 0.5); assert.equal(M.overlap(M.shift(3, 0), pts, lat), 1);
});
test("elements of p4m: 4-fold and 2-fold centres and mirrors through them; pg has only glide axes", () => {
    const w = M.wall("p4m"), e = M.elements(w.ops, w.lat, -0.1, -0.1, 0.9, 0.9); assert.deepEqual(e.centers.map(c => c.n).sort(), [2, 2, 4, 4]); assert.ok(e.mirrors.length > 4); const g = M.wall("pg"), q = M.elements(g.ops, g.lat, -0.1, -0.1, 0.9, 0.9); assert.equal(q.mirrors.length + q.centers.length, 0); assert.ok(q.glides.length > 1);
});
test("star polygons: {5/2} 36° in one line, {8/3} 45°, {10/4} is two pentagrams, {6/2} two triangles", () => {
    near(M.star(5, 2).tip, 36); near(M.star(8, 3).tip, 45); assert.equal(M.star(10, 4).parts, 2); near(M.star(10, 4).tip, 36, 1e-9); assert.equal(M.star(6, 2).parts, 2); assert.equal(M.starLines(6, 2, 1).length, 2); assert.equal(M.starLines(5, 2, 1)[0].length, 6);
});
test("vertex: interior angles, 21 ways to close 360° contain the 11 that tile", () => {
    near(S.angle(8), 135); assert.equal(S.verdict([4, 8, 8]).state, "tiles"); assert.equal(S.verdict([5, 5, 10]).state, "alone"); assert.equal(S.verdict([3, 3, 6, 6]).state, "alone"); assert.equal(S.verdict([6, 3, 6, 3]).key, "3.6.3.6"); assert.equal(S.verdict([12, 4, 6]).key, "4.6.12"); assert.equal(S.verdict([8, 8]).left, 90); assert.equal(S.verdict([12, 12, 4]).state, "over"); assert.equal(Object.keys(S.TILINGS).length, 11);
    for (const k of Object.keys(S.TILINGS)) assert.equal(S.canon(k.split(".").map(Number)), k);
});
test("all 11 tilings really tile: areas fill the cell, every corner closes to 360° with its own vertex type", () => {
    for (const [key, {lat: [a, b], tiles}] of Object.entries(S.TILINGS)) {
        near(tiles.reduce((s, t) => s + t.n / 4 / Math.tan(Math.PI / t.n), 0), Math.abs(a[0] * b[1] - a[1] * b[0]), 1e-9); const at = new Map(); for (const t of S.cover(key, 9, 9)) for (const [x, y] of S.corners(t)) if (Math.hypot(x, y) < 2.2) { const k = Math.round(x * 1e3) + ":" + Math.round(y * 1e3); (at.get(k) ?? at.set(k, []).get(k)).push({n: t.n, a: Math.atan2(t.y - y, t.x - x)}); }
        assert.ok(at.size > 3, key); for (const v of at.values()) assert.equal(S.canon(v.sort((p, q) => p.a - q.a).map(p => p.n)), key);
    }
});
test("Hankin stars: tips lie on edge middles with angle 180° − 2θ, so bars run straight into the next tile", () => {
    for (const n of S.TILES) for (const th of [30, 50, 67.5]) { const s = S.starOf({n, x: 0, y: 0, r: 10}, th), v = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]); near(Math.hypot(...s[0]), S.apothem(n), 1e-9); let d = Math.abs(v(s[0], s[1]) - v(s[0], s.at(-1))); if (d > Math.PI) d = 2 * Math.PI - d; near(d * 180 / Math.PI, 180 - 2 * th, 1e-6); }
    const o = S.starOf({n: 8, x: 0, y: 0, r: 0}, 67.5); assert.equal(o.length, 16);
});
test("quiz: every question has a measured answer among its options, all friezes appear, it is repeatable", () => {
    const seen = new Set(); for (let s = 1; s <= 60; s++) { const q = M.quiz("frieze", s); assert.ok(q && q.options.includes(q.name), "f" + s); assert.equal(M.detectFrieze(q.pts).group, q.name); seen.add(q.name); } assert.equal(seen.size, 7);
    const walls = new Set(); for (let s = 1; s <= 40; s++) { const q = M.quiz("wall", s); assert.ok(q && q.options.includes(q.name) && q.options.length === 6, "w" + s); walls.add(q.name); } assert.ok(walls.size >= 7); assert.deepEqual(M.quiz("wall", 3), M.quiz("wall", 3));
});
test("resampling keeps a symmetric stroke symmetric", () => { const p = M.resample([[-1, 0], [-0.4, 1], [0.4, 1], [1, 0]], 20); p.forEach(([x, y], i) => { near(x, -p[20 - i][0], 1e-9); near(y, p[20 - i][1], 1e-9); }); });
