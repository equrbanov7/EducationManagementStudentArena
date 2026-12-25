"use strict";
// «Yaddaş laboratoriyası»: siyahılar, dözümlü müqayisə, diapazon pilləsi, Sternberq meyli, unutma modeli.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-mem-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "memspan_model.js"), path.join(tmp, "memspan_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "memspan_model.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("word pool: unique, never one letter apart, lists do not repeat the previous one", () => {
    assert.ok(M.WORDS.length >= 60); const k = M.WORDS.map(M.plain);
    for (let i = 0; i < k.length; i++) for (let j = 0; j < i; j++) assert.ok(M.distance(k[i], k[j]) >= 2, `${M.WORDS[i]} ~ ${M.WORDS[j]}`);
    for (let s = 0; s < 40; s++) { const a = M.makeList(s), b = M.makeList(s + 99, a); assert.equal(new Set(a).size, 15); assert.ok(b.every(w => !a.includes(w))); }
});
test("typed words: Azerbaijani case, missing diacritics, one slip", () => {
    const list = ["ildırım", "işıq", "qələm", "çörək", "üzük", "alma", "pəncərə"];
    for (const [t, k] of [["İLDIRIM", 0], ["ildirim", 0], ["IŞIQ", 1], ["qelem", 2], ["QƏLƏM", 2], ["corek", 3], ["uzuk", 4], ["pencre", 6], ["pəncərəə", 6], ["alna", -1], ["kitab", -1], ["", -1], ["a", -1]]) assert.equal(M.matchWord(t, list), k, t);
    assert.deepEqual(M.splitWords("alma, qələm\nçörək; üzük"), ["alma", "qələm", "çörək", "üzük"]);
});
test("serial position curve", () => {
    const a = Array(15).fill(0), b = Array(15).fill(0); a[0] = b[0] = a[14] = 1; const c = M.curve([a, b]);
    near(c[0], 1); near(c[14], 0.5); near(c[7], 0); assert.deepEqual(M.thirds(c).map(v => Math.round(v * 10) / 10), [0.2, 0, 0.1]);
    assert.deepEqual(M.cleanLists([a, [1, 2], "x"]), [a]);
});
test("count-back distractor always offers the right answer once", () => {
    for (let s = 0; s < 30; s++) for (const q of M.countdown(s)) { assert.equal(q.opts.filter(v => v === q.from - 3).length, 1); assert.equal(new Set(q.opts).size, 3); assert.equal(q.right, q.from - 3); }
});
test("digit span staircase and answer check", () => {
    let s = M.spanStart(); for (const ok of [true, true, false, true, false, false]) s = M.spanStep(s, ok);
    assert.equal(s.best, 5); assert.equal(s.over, true);
    assert.ok(M.digitsRight([4, 7, 2], "4 7 2", false)); assert.ok(M.digitsRight([4, 7, 2], "274", true)); assert.ok(!M.digitsRight([4, 7, 2], "472", true));
    const d = M.digits(12, 5); assert.equal(d.length, 12); d.forEach((v, i) => { if (i) assert.notEqual(v, d[i - 1]); });
});
test("Sternberg trials are balanced and the slope is recovered", () => {
    const t = M.sternberg(3); assert.equal(t.length, 24);
    for (const n of M.SIZES) { const g = t.filter(x => x.n === n); assert.equal(g.length, 8); assert.equal(g.filter(x => x.yes).length, 4); }
    for (const x of t) { assert.equal(new Set(x.set).size, x.n); assert.equal(x.set.includes(x.probe), x.yes); }
    const f = M.searchFit(t.map(x => [x.n, 400 + 38 * x.n, 1])); near(f.slope, 38, 1e-9); near(f.base, 400, 1e-9); assert.equal(M.searchFit([[2, 500, 1]]), null);
});
test("forgetting: half-life, spacing beats cramming, optimum has growing gaps", () => {
    near(M.halfLife(2), 1.3863, 1e-4); near(M.retention(M.halfLife(2), [], 2), 0.5);
    assert.ok(M.retention(40, [1, 2, 3]) < 0.05); assert.ok(M.retention(40, [7, 14, 20]) < 0.05); assert.ok(M.retention(40, [2, 8, 20]) >= 0.6);
    const b = M.bestPlan(2, 1); assert.ok(b.r > 0.6 && b.r < 0.7); assert.ok(b.days[0] < b.days[1] - b.days[0] && b.days[1] - b.days[0] < b.days[2] - b.days[1]);
    near(M.retention(5, [5]), 1);
});
