"use strict";
// Laboratoriya v5 · «Perspektiva masası»: kamera birləşmə nöqtələrindən, üfüq, bərabər aralıq, konus, səhv xətt.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-dp-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "design_perspective_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const one = (o = {}) => M.onePoint({vx: 640, hy: 419, f: 741, ax: 600, ay: 640, S: 130, ...o});

test("one point: scale is 1:1 on the measuring line and falls as 1/z", () => {
    const c = one(), H = b => M.project(c, [1, b, 0])[1] - M.project(c, [1, b, 1.7])[1]; near(H(0), 1.7 * 130, 1e-9); const z0 = 741 / 130; near(H(z0), H(0) / 2, 1e-9); near(H(3 * z0), H(0) / 4, 1e-9);
    const p = M.project(c, [3, 1e7, 0]); near(p[0], 640, 1e-3); near(p[1], 419, 1e-3);
});
test("the horizon is eye height: heads of 1,70 m people lie on it at every depth", () => {
    const hy = 640 - 1.7 * 130, c = one({hy}); near(M.eyeHeight(hy, 640, 130), 1.7, 1e-12); for (const b of [0, 5, 30]) near(M.project(c, [2, b, 1.7])[1], hy, 1e-9); assert.ok(M.project(one({hy: hy - 60}), [2, 5, 1.7])[1] > hy - 60);
});
test("two point: axes are perpendicular and really vanish at the two points", () => {
    const c = M.twoPoint({x1: 100, x2: 1000, hy: 300, ax: 600, ay: 600, S: 72}); near(c.f, Math.sqrt(500 * 400), 1e-9); near(M.dot(c.A, c.B), 0, 1e-12); near(M.project(c, [1e8, 0, 0])[0], 1000, 1e-3); near(M.project(c, [0, 1e8, 0])[0], 100, 1e-3); const v = M.project(c, [0, 0, 3]), g = M.project(c, [0, 0, 0]); near(v[0], g[0], 1e-9); near(g[1] - v[1], 216, 1e-9);
});
test("three point: orthogonal axes, principal point is the orthocentre, verticals meet at the third point", () => {
    const c = M.threePoint({x1: 250, x2: 950, hy: 120, x3: 620, y3: 690, ax: 600, ay: 255, S: 60}); for (const [a, b] of [["A", "B"], ["A", "U"], ["B", "U"]]) near(M.dot(c[a], c[b]), 0, 1e-12); const q = M.project(c, [0, 0, -1e8]); near(q[0], 620, 1e-3); near(q[1], 690, 1e-3); near(M.project(c, [1e8, 0, 0])[0], 950, 1e-3);
    const [px, py] = c.p; near((px - 250) * (950 - 620) + (py - 120) * (120 - 690), 0, 1e-6); near(M.project(c, [0, 0, 0])[0], 600, 1e-9);
});
test("ground() is the inverse of project(); nothing above the horizon", () => {
    for (const c of [one(), M.twoPoint({x1: 100, x2: 1000, hy: 300, ax: 600, ay: 600, S: 72})]) { const p = M.project(c, [1.3, 4.2, 0]), q = M.ground(c, ...p); near(q.a, 1.3, 1e-9); near(q.b, 4.2, 1e-9); } assert.equal(M.ground(one(), 500, 400), null);
});
test("near clipping keeps a polygon that passes behind the eye finite", () => { const p = M.polygon(one(), [[-3, -20, 0], [3, -20, 0], [3, 30, 0], [-3, 30, 0]]); assert.equal(p.length, 4); p.flat().forEach(v => assert.ok(Number.isFinite(v))); assert.deepEqual(M.polygon(one(), [[0, -20, 0], [1, -20, 0], [1, -30, 0]]), []); });
test("equal spacing: errors, and the diagonal construction is exact in the picture", () => {
    const z = [0, 1, 2, 3, 4].map(M.poleTrue); M.poleErrors(z).forEach(e => near(e, 0, 1e-12)); near(M.poleErrors([1, 4.2, 6, 10.6, 13.8])[0], 1.8 / 3.2 - 1, 1e-12);
    const c = one(), P = (b, y) => M.project(c, [3.4, b, y]), a = P(z[0], 3.8), mid = P(z[1], 1.9), end = P(M.nextByDiagonal(z[0], z[1]), 0); near(M.missDistance(a, end, mid), 0, 1e-9); near(M.nextByDiagonal(z[0], z[1]), z[2], 1e-12);
});
test("60° cone: radius f·tan30; close points distort, far points pass", () => { near(M.coneRadius(500), 288.675, 0.001); const c = (x1, x2) => M.coneReport(M.twoPoint({x1, x2, hy: 469, ax: 600, ay: 606, S: 72})); assert.ok(!c(372, 828).ok); const w = c(60, 1140); assert.ok(w.ok && w.angle <= 60, String(w.angle)); });
test("on a phone the cone and the room ratio are reachable too", () => { assert.ok(M.coneReport(M.twoPoint({x1: 28, x2: 572, hy: 564, ax: 300, ay: 640, S: 40})).ok); for (const [W, S, G] of [[1200, 186, 640], [600, 112, 700]]) { const r = vx => { const w = M.wallWidths(M.onePoint({vx, hy: G - 1.5 * S, f: 4.5 * S, ax: W / 2, ay: G, S})); return w.left / w.right; }; near(r(W / 2), 1, 1e-9); near(r(W / 2 + 2.5 * S / 3), 2, 1e-9); } });
test("puzzle: exactly one line misses its vanishing point, by a visible amount", () => {
    for (let s = 1; s < 60; s++) { const z = M.puzzle(s, 3), c = M.twoPoint({x1: z.x1 * 1200, x2: z.x2 * 1200, hy: 606 - z.hy * z.h * 72, ax: 600, ay: 606, S: 72}); const miss = z.lines.map((l, i) => { const [a, b] = M.lineEnds(z, i).map(p => M.project(c, p)); return M.missDistance(a, b, [l.side === "a" ? z.x2 * 1200 : z.x1 * 1200, c.p[1]]); }); miss.forEach((d, i) => (i === z.bad ? assert.ok(d > 12, `${s}: ${d}`) : near(d, 0, 1e-6))); }
});
test("street and matching rules", () => {
    const I = (k, a, b) => ({k, ...M.place(k, a, b)}), s = [I("house", -6, 5), I("tower", 6, 5), I("tree", 4, 2), I("lamp", -4, 12), I("person", 1, 1), I("person", 0, 5), I("person", 2, 10)]; assert.ok(M.streetReport(s, 1.7).ok); assert.ok(!M.streetReport(s, 1.9).ok); assert.ok(!M.streetReport([...s, I("house", -6, 7)], 1.7).ok); assert.equal(I("house", -2, 5).a, -7.5);
    const t = M.threePoint({x1: 250, x2: 950, hy: 128, x3: 600, y3: 688, ax: 600, ay: 255, S: 62}); near(M.matchError(t, t), 0, 1e-9); assert.ok(M.matchError(M.threePoint({x1: 330, x2: 1010, hy: 190, x3: 640, y3: 610, ax: 600, ay: 255, S: 62}), t) > 10); assert.equal(M.matchError(null, t), Infinity);
});
