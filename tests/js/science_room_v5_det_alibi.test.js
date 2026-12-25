"use strict";
// «Alibi və vaxt xətti» (detektiv otağı): yollar, kamera saatı, alibi və yeganə həll.

const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M, CASES;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "det-alibi-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "det_alibi_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
    CASES = Array.from({length: 400}, (_, i) => M.makeCase(i * 247 + 1));
});
const own = (c, i) => c.records.filter(r => r.who === i && !r.anchor).sort((a, b) => a.time - b.time);

test("every seed gives a case, and the same seed gives the same case", () => { CASES.forEach((c, i) => assert.ok(c, `variant ${i * 247 + 1}`)); assert.deepEqual(M.makeCase(77), M.makeCase(77)); for (let i = 1; i <= 800; i++) assert.ok(M.makeCase(i * 121), `variant ${i * 121}`); });
test("shortest paths: symmetric, triangle inequality, the direct library-gym road is a trap", () => {
    const P = Object.keys(M.PLACES);
    for (const c of CASES) { for (const a of P) for (const b of P) { assert.equal(c.times[a + b], c.times[b + a]); for (const k of P) assert.ok(c.times[a + b] <= c.times[a + k] + c.times[k + b]); } assert.ok(c.times.LG < M.routeTime(c, ["L", "G"])); assert.equal(M.routeTime(c, ["L", "S"]), null); }
    // müstəqil yoxlama: bütün sadə marşrutların ən qısası
    const c = CASES[3], all = []; (function go(r) { if (r.at(-1) === "G") return void all.push(M.routeTime(c, r)); for (const p of P) if (!r.includes(p) && M.roadOf(c, r.at(-1), p) != null) go([...r, p]); })(["L"]); assert.equal(Math.min(...all), c.times.LG);
});
test("exactly one arrangement fits the records, and it is the true one", () => { for (const c of CASES) { const s = M.solve(c); assert.equal(s.length, 1); assert.deepEqual(s[0], c.at); assert.equal(c.at[c.thief], "M"); assert.deepEqual([...c.at].sort(), ["G", "K", "L", "M"]); } });
test("brute force over all 24 arrangements agrees with the solver", () => {
    const perms = l => (l.length < 2 ? [l] : l.flatMap((e, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map(p => [e, ...p])));
    for (const c of CASES.slice(0, 120)) { const ok = perms(M.HALLS).filter(p => p.every((h, i) => { const [b, a] = own(c, i); return b.time + c.times[b.place + h] <= c.t0 && c.t0 + c.times[h + a.place] <= a.time; })); assert.deepEqual(ok, [c.at]); }
});
test("exactly one statement contradicts the records, by at least two minutes", () => {
    for (const c of CASES) { const bad = c.says.map((p, i) => M.shortage(c, ...own(c, i), p)); assert.equal(bad.filter(x => x > 0).length, 1); assert.equal(bad[c.thief], c.short); assert.ok(c.short >= 2); c.says.forEach((p, i) => { if (i !== c.thief) assert.equal(p, c.at[i]); }); }
});
test("without correcting the camera clock the false statement looks true", () => { for (const c of CASES) { const [b, a] = own(c, c.thief).map(r => ({place: r.place, time: r.shown})); assert.equal(M.shortage(c, b, a, c.says[c.thief]), 0); assert.ok(b.time < c.t0 && a.time > c.t0); } });
test("the camera offset is the same in both stills and is readable from one double event", () => {
    for (const c of CASES) { const cam = c.records.filter(r => r.src === "cam"), an = cam.find(r => r.anchor); assert.equal(cam.length, 2); assert.equal(c.records.length, 9); cam.forEach(r => { assert.equal(r.shown - r.time, c.shift); assert.equal(r.place, c.camPlace); }); const twin = c.records.filter(r => r.who === an.who && r.place === an.place && r.time === an.time && r.src !== "cam"); assert.equal(twin.length, 1); assert.equal(twin[0].src, an.place === "K" ? "bill" : "door"); for (const x of cam) assert.equal(c.records.filter(r => r.src !== "cam" && r.who === x.who && r.place === c.camPlace).length, x === an ? 1 : 0, "yalnız bir cüt mümkündür"); }
    for (const c of CASES) for (const r of c.records) assert.ok(Math.min(r.time, r.shown) >= 1040 && Math.max(r.time, r.shown) <= 1140, `${r.time} ${r.shown}`);
});
test("the guilty person, the camera place and the false hall are spread evenly, so the answer cannot be guessed", () => {
    const n = {}, who = [0, 0, 0, 0]; for (const c of CASES) { const k = c.camPlace + c.says[c.thief]; n[k] = (n[k] || 0) + 1; who[c.thief]++; }
    assert.deepEqual(Object.keys(n).sort(), [...M.PLOTS].sort()); for (const k in n) assert.ok(n[k] > 40 && n[k] < 100, `${k}: ${n[k]}`); who.forEach(x => assert.ok(x > 70 && x < 130, String(who))); assert.ok(CASES.filter(c => c.shift < 0).length > 120 && CASES.filter(c => c.shift > 0).length > 120);
});
test("clock text", () => { assert.equal(M.clock(1085), "18:05"); assert.equal(M.clock(1079), "17:59"); });
