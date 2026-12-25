"use strict";
// Laboratoriya v5 · «İnteryer planlayıcı»: toqquşma, qapı, ən dar keçid, işıqlanma, sifariş.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-di-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "design_interior_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`), R = {w: 5, d: 4}, D = {wall: "s", at: 4, hinge: 1};

test("rotated rectangles: touching is fine, overlapping is not, 45° handled exactly", () => {
    const a = {k: "chair", x: 1, y: 1, r: 0}; assert.ok(!M.hits(a, {k: "chair", x: 1.45, y: 1, r: 0})); assert.ok(M.hits(a, {k: "chair", x: 1.4, y: 1, r: 0}));
    const d = 0.225 + 0.225 * Math.SQRT2; assert.ok(!M.hits(a, {k: "chair", x: 1 + d, y: 1, r: 45})); assert.ok(M.hits(a, {k: "chair", x: 1 + d - 0.03, y: 1, r: 45}));
    assert.equal(M.collisions([{k: "desk", x: 1, y: 1, r: 0}, {k: "chair", x: 1, y: 1.3, r: 0}, {k: "rug", x: 2, y: 2, r: 0}], R).size, 0); assert.equal(M.collisions([{k: "sofa", x: 0.5, y: 2, r: 0}], R).size, 1);
});
test("snapping and keeping inside use the rotated outline", () => { const o = M.keepIn({k: "wardrobe", x: 0, y: 0, r: 90}, R); near(o.x, 0.3); near(o.y, 0.75); near(M.snap({k: "desk", x: 0.7, y: 0.38, r: 0}, R).y, 0.3); });
test("door: free 90°, blocked early by a wardrobe, hinge side matters", () => {
    assert.equal(M.doorOpens(D, [], R), 90); const w = [{k: "shelf", x: 4.6, y: 3.3, r: 90}]; assert.ok(M.doorOpens({...D, hinge: 1}, w, R) < 90); assert.equal(M.doorOpens({...D, hinge: -1}, [{k: "plant", x: 4.75, y: 3.2, r: 0}], R), 90); assert.equal(M.doorOpens(D, [{k: "rug", x: 4, y: 3.3, r: 0}], R), 90);
});
test("narrowest passage equals the real gap between two pieces", () => {
    const wall = gap => [{k: "sofa", x: 0.95, y: 2, r: 0}, {k: "sofa", x: 0.95 + 1.9 + gap, y: 2, r: 0}, {k: "tv", x: 4.4 + gap / 2, y: 2, r: 0}, {k: "desk", x: 1, y: 0.3, r: 0}], room = {w: 5, d: 4}; for (const gap of [0.6, 0.75]) { const p = M.passages(room, D, wall(gap)), r = p.routes.find(q => q.index === 3); near(r.width, gap, 0.06); near(r.at[0], 1.9 + gap / 2, 0.08); }
    const closed = M.passages(room, D, [{k: "sofa", x: 0.95, y: 2, r: 0}, {k: "sofa", x: 2.85, y: 2, r: 0}, {k: "tv", x: 4.4, y: 2, r: 0}, {k: "desk", x: 1, y: 0.3, r: 0}]); assert.ok(closed.width < 0.05); assert.equal(M.passages(room, D, [{k: "desk", x: 1, y: 3.7, r: 0}]).width, 0);
});
test("point source: inverse square and cosine laws", () => { near(M.pointLux(4 * Math.PI * 100, 4 * Math.PI, 0, 0, 1), 100); near(M.pointLux(4 * Math.PI * 100, 4 * Math.PI, 0, 0, 2), 25); near(M.pointLux(4 * Math.PI * 100, 4 * Math.PI, 1, 0, 1), 100 / 2 ** 1.5); assert.equal(M.pointLux(900, 1, 0, 0, -1), 0); });
test("window: matches the analytic value for a tiny far window, falls with depth, grows with width", () => {
    const w = {wall: "n", at: 2.5, w: 0.2}, E = M.windowLux(w, R, 2.5, 3.9, 0), L = 0.7 * 10000 / Math.PI, z = 1.6, r2 = 3.9 ** 2 + z ** 2; near(E / (L * 0.2 * 1.4 * 3.9 * z / r2 ** 2), 1, 0.05); const v = d => M.windowLux({...w, w: 1.6}, R, 2.5, d); assert.ok(v(1) > v(2) && v(2) > v(3.5)); near(M.windowLux({...w, w: 1.6}, R, 2.5, 3) / M.windowLux(w, R, 2.5, 3), 8, 0.6);
});
test("the start plan has real problems and none of the tasks is done", () => { const r = M.report(M.START()); assert.ok(r.opens < 90); assert.ok(r.pass < 0.8, String(r.pass)); assert.ok(r.night < 500, String(r.night)); assert.ok(r.area > 18.05); assert.ok(!M.briefOk(r)); });
test("the student-room brief can be met", () => { const r = M.report(M.SOLUTION()); assert.ok(M.briefOk(r), JSON.stringify({...r, routes: r.routes.map(q => q.width)})); assert.equal(r.price, 380 + 210 + 60 + 35 + 450 + 140); });
test("saved items are cleaned", () => { assert.equal(M.cleanItem({k: "zzz", x: 1, y: 1}, R), null); assert.equal(M.cleanItem({k: "__proto__", x: 1, y: 1}, R), null); assert.equal(M.cleanItem({k: "bed", x: 99, y: 1, r: 91}, R).r, 90); });
