"use strict";
// Memarlıq · Mənzil planı: zəncir, təzyiq xətti, dayanma həddi, dayaq, uçma, membran qüvvələri.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "arch-dome-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "arch_plan_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});

function flat() {
    const p = M.starter(), w = (...a) => M.addWall(p, ...a);
    w(0, 4.5, 12, 4.5); w(5.5, 0, 5.5, 4.5); w(9, 0, 9, 4.5); w(3.5, 4.5, 3.5, 8); w(7.5, 6, 12, 6); w(7.5, 6, 7.5, 8);
    for (const d of [["h", 4.75, 4.5], ["h", 7, 4.5], ["h", 10, 4.5], ["h", 8.25, 6], ["v", 3.5, 6]]) assert.ok(M.addDoor(p, ...d));
    for (const d of [["h", 4.5, 0], ["h", 7.25, 0], ["h", 10.5, 0], ["v", 0, 6.25]]) assert.ok(M.addWindow(p, ...d) || M.addWindow(p, ...d, 0.9));
    for (const t of [[2, 2, "living"], [7, 2, "bed"], [10, 2, "kitchen"], [10, 7, "bath"], [6, 6, "hall"], [1, 6, "bed"]]) M.setTag(p, ...t);
    for (const [k, x, y, r] of [["sofa", 1.2, 2, 0], ["bed2", 7.95, 1.9, 0], ["counter", 10.5, 0.4, 0], ["tub", 11.05, 6.5, 0], ["toilet", 10.5, 7.55, 0], ["bed2", 1.1, 6.9, 0]]) p.items.push({k, x, y, r});
    return p;
}

test("nothing is met at the start; a sensible flat meets all eight checks", () => {
    const s = M.evaluate(M.starter()); assert.equal(s.list.length, 1); assert.equal(s.list[0].area, 96); assert.ok(Object.values(s.checks).every(v => !v));
    const e = M.evaluate(flat()); assert.deepEqual(Object.values(e.checks).filter(v => !v), []); assert.equal(e.list.length, 6); assert.equal(e.list.reduce((a, r) => a + r.area, 0), 96);
    const liv = e.list.find(r => r.type === "living"); assert.equal(liv.area, 5.5 * 4.5); assert.ok(liv.ratio >= 1 / 8); assert.equal(e.narrow, 1.5); assert.ok(Math.abs(e.wetShare - 32 / 36) < 1e-9);
});
test("each fault turns off its own check", () => {
    const off = f => { const p = flat(); f(p); const c = M.evaluate(p).checks; return Object.keys(c).filter(k => !c[k]); };
    assert.deepEqual(off(p => { p.doors = p.doors.filter(d => d.o !== "v"); }), ["exit", "chair"]);
    assert.deepEqual(off(p => { p.windows = p.windows.filter(d => d.o === "h"); }), ["light"]);
    assert.deepEqual(off(p => { p.doors.find(d => d.o === "v").w = 0.7; }), ["chair"]);
    assert.deepEqual(off(p => { p.items[1].x = 9; }), ["items"]);
    assert.ok(off(p => M.addWall(p, 3.5, 6, 7.5, 6)).includes("rooms"));
    assert.ok(off(p => { p.items[2].y = 3.9; p.items[2].x = 10.4; }).includes("exit"), "a counter in front of the door blocks the way");
});
test("daylight stops at walls and at twice the window head height", () => {
    const p = M.empty(); M.addWindow(p, "h", 6, 0, 1.5); let l = M.daylight(p); const at = (x, y) => l[Math.floor(y / M.STEP) * M.NX + Math.floor(x / M.STEP)];
    assert.ok(at(6, 1) > at(6, 3) && at(6, 3) > 0); assert.equal(at(6, 5.2), 0); M.addWall(p, 4, 2, 8, 2); l = M.daylight(p); assert.ok(at(6, 1) > 0); assert.equal(at(6, 2.6), 0);
});
test("the shortest path on an empty floor is the octile distance and grows round a wall", () => {
    const p = M.empty(), far = q => { const e = M.evaluate(q); return e.walk.D[Math.round(1 / M.FINE) * (M.FX + 1) + Math.round(6 / M.FINE)]; };
    assert.ok(Math.abs(far(p) - 7) < 1e-4); M.addWall(p, 2, 4, 12, 4); assert.ok(far(p) > 10);
});
test("openings need a clear wall; removing it or crossing it drops them", () => {
    const p = M.empty(); assert.equal(M.addDoor(p, "h", 3, 4), null); M.addWall(p, 0, 4, 6, 4); assert.ok(M.addDoor(p, "h", 3, 4)); assert.equal(M.addDoor(p, "h", 3.25, 4), null); assert.equal(M.addDoor(p, "h", 6, 4), null);
    assert.equal(M.addWindow(p, "h", 3, 8), null, "the lower wall faces the stairs"); assert.equal(M.addWindow(p, "h", 3, 4), null); assert.ok(M.addWindow(p, "v", 0, 2));
    M.addWall(p, 3, 4, 3, 8); assert.equal(p.doors.length, 0); assert.ok(M.addDoor(p, "h", 1.5, 4)); M.removeWall(p, "h:3:8"); assert.equal(p.doors.length, 0);
});
test("a plan survives saving; damaged data is refused or cleaned", () => {
    const p = flat(), q = M.unpack(JSON.parse(JSON.stringify(M.pack(p)))); assert.deepEqual(M.pack(q), M.pack(p));
    for (const bad of [null, 5, "x", {}, {walls: 1}]) assert.equal(M.unpack(bad), null);
    const c = M.unpack({walls: ["h:99:1", "h:1:0", 4, null, "h:2:3"], doors: [["h", 1, 1, 0.9], null], windows: [["h", NaN, 0, 1.5]], tags: [[1, 1, "toString"], [-4, 1, "bed"]], items: [["constructor", 1, 1, 0], ["sofa", 99, -5, 9]]});
    assert.deepEqual([...c.walls], ["h:2:3"]); assert.equal(c.doors.length + c.windows.length + c.tags.length, 0); assert.deepEqual(c.items, [{k: "sofa", x: 12, y: 0, r: 0}]);
});
