"use strict";
// «Stroop effekti»: tarazlı ardıcıllıq, t-paylanma, Uelç testi, Koen d, Hik xətti.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-stroop-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "stroop_model.js"), path.join(tmp, "stroop_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "stroop_model.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("blocks are balanced, seeded, and never ask for the same key twice in a row", () => {
    for (let seed = 1; seed <= 60; seed++) for (const reading of [false, true]) {
        const b = M.makeBlock(30, seed, reading);
        for (const t of M.TYPES) assert.equal(b.filter(x => x.type === t.id).length, 10);
        for (let k = 0; k < 4; k++) { const n = b.filter(x => x.target === k).length; assert.ok(n >= 6 && n <= 9); }
        b.forEach((x, i) => { if (i) assert.notEqual(x.target, b[i - 1].target); });
        for (const x of b) {
            assert.equal(x.target, reading ? x.word : x.ink); assert.ok(x.text.length > 2);
            if (x.type === "con") assert.equal(x.word, x.ink); if (x.type === "inc") { assert.notEqual(x.word, x.ink); assert.ok(x.word >= 0 && x.ink >= 0); }
        }
    }
    assert.deepEqual(M.makeBlock(30, 5), M.makeBlock(30, 5));
});
test("Hick blocks: all targets are used, waiting time is random between 0.7 and 1.8 s", () => {
    for (const n of M.HICK_N) { const b = M.hickBlock(n, 9); assert.equal(b.length, 12); for (let k = 0; k < n; k++) assert.equal(b.filter(t => t.target === k).length, 12 / n); assert.ok(b.every(t => t.wait >= 700 && t.wait <= 1800)); assert.ok(new Set(b.map(t => t.wait)).size > 8); }
});
test("Student t distribution matches tables", () => {
    near(M.tCdf(0, 7), 0.5); near(M.tCdf(2.228, 10), 0.975, 1e-4); near(M.tCdf(1.6973, 30), 0.95, 1e-4); near(M.tCdf(-2.7638, 10), 0.01, 1e-4); near(M.tCdf(1, 1), 0.75, 1e-9);
    near(M.quantileT(10), 2.22814, 1e-4); near(M.quantileT(1000), 1.96234, 1e-4);
});
test("Welch test and Cohen's d against a hand calculation", () => {
    const a = [5, 6, 7, 8, 9], b = [1, 2, 3, 4, 5, 6, 7], r = M.welch(a, b);
    near(r.diff, 3); near(r.t, 3 / Math.sqrt(0.5 + 28 / 6 / 7)); near(r.df, (0.5 + 2 / 3) ** 2 / (0.25 / 4 + 4 / 9 / 6), 1e-9);
    near(r.d, 3 / Math.sqrt((4 * 2.5 + 28) / 10)); assert.ok(r.lo < 3 && r.hi > 3 && r.p > 0.01 && r.p < 0.03);
    assert.equal(M.welch([1, 2], b), null); assert.equal(M.sizeClass(-0.9), "large"); assert.equal(M.sizeClass(0.6), "medium"); assert.equal(M.sizeClass(0.2), "small");
});
test("p values are uniform when there is no effect and small for a real one", () => {
    const rng = M.seeded(8), g = (m, s) => m + s * Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(6.283185307 * rng()); let hits = 0;
    for (let k = 0; k < 2000; k++) if (M.welch(Array.from({length: 20}, () => g(700, 120)), Array.from({length: 20}, () => g(700, 60))).p < 0.05) hits++;
    near(hits / 2000, 0.05, 0.015);
    assert.ok(M.welch(Array.from({length: 20}, () => g(850, 120)), Array.from({length: 20}, () => g(680, 100))).p < 0.01);
});
test("analysis drops errors, too fast and too slow answers but counts them", () => {
    const tr = [[0, 600, 1], [0, 700, 1], [0, 150, 1], [0, 2600, 0], [2, 900, 1], [2, 1000, 0]], r = M.analyse(tr);
    near(r.con.mean, 650); near(r.con.err, 0.25); near(r.inc.err, 0.5); near(r.correct, 4 / 6); assert.equal(r.neu.mean, null); assert.equal(r.test, null);
    assert.deepEqual(M.cleanTrials([[0, 500, 1], [7, 1, 1], "x", [1, NaN, 0]]), [[0, 500, 1]]); assert.deepEqual(M.cleanTrials("boş"), []);
});
test("Hick line and density", () => {
    const f = M.hickFit([[1, 250], [2, 320], [4, 390]]); near(f.a, 250, 1e-9); near(f.b, 70, 1e-9);
    const grid = Array.from({length: 2001}, (_, k) => k), d = M.density([600, 650, 700, 800, 640], grid); near(d.reduce((a, b) => a + b, 0), 1, 0.01);
});
