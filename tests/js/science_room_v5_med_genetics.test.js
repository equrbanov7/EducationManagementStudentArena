"use strict";
// Laboratoriya v5 · «İrsiyyət: Mendeldən populyasiyaya» — modelin yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "med-genetics-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "med_genetics_model.js"), path.join(tmp, "med_genetics_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "med_genetics_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b} (±${e})`);
const count = (list, k) => { const c = new Array(k).fill(0); for (const g of list) c[M.phenotype(g)]++; return c; };

test("Punnett probabilities: 3:1, 9:3:3:1 and the test cross 1:1:1:1", () => {
    assert.deepEqual(M.classProbs("Yy", "Yy"), [0.75, 0.25]);
    assert.deepEqual(M.classProbs("YyRr", "YyRr"), [9 / 16, 3 / 16, 3 / 16, 1 / 16]);
    assert.deepEqual(M.classProbs("YyRr", "yyrr"), [0.25, 0.25, 0.25, 0.25]);
    assert.deepEqual(M.classProbs("YYRR", "yyrr"), [1, 0, 0, 0]);
    assert.equal(M.join("yR", "Yr"), "YyRr");
});

test("chi-square reproduces Mendel's published counts", () => {
    near(M.chiTest([6022, 2001], [3, 1]).x, 0.015, 0.001);
    const d = M.chiTest([315, 101, 108, 32], [9, 3, 3, 1]);
    near(d.x, 0.470, 0.001); near(d.p, 0.925, 0.002);
    assert.ok(d.ok);
    assert.ok(M.chiTest([315, 101, 108, 32], [1, 1, 1, 1]).reject);
});

test("tail probabilities at the critical values equal 0.05", () => {
    for (const df of [1, 2, 3]) near(M.chiTail(M.CRITICAL[df], df), 0.05, 2e-4);
    assert.equal(M.chiTail(Infinity, 3), 0);
    assert.equal(M.chiTest([5, 1], [1, 0]).reject, true);          // qadağan olunmuş sinif görünüb
    assert.equal(M.chiTest([0, 0], [3, 1]).ok, false);
    assert.equal(M.chiTest([8, 2], [3, 1]).small, true);           // gözlənən 2,5 < 5
});

test("seeded harvest: a true hypothesis is rejected in about 5 % of samples", () => {
    const rand = M.rng(7); let bad = 0;
    for (let i = 0; i < 2000; i++) if (M.chiTest(count(M.cross("YyRr", "YyRr", 320, rand), 4), [9, 3, 3, 1]).reject) bad++;
    near(bad / 2000, 0.05, 0.02);
    assert.deepEqual(M.cross("Yy", "Yy", 20, M.rng(3)), M.cross("Yy", "Yy", 20, M.rng(3)));
});

test("mystery plant: the recessive tester decides, the dominant one tells nothing", () => {
    for (const g of M.HIDDEN) {
        const p = M.identify(count(M.cross(g, "yyrr", 40, M.rng(11)), 4), "yyrr");
        assert.equal(M.HIDDEN[p.indexOf(Math.max(...p))], g);
        assert.ok(Math.max(...p) > 0.99);
        M.identify(count(M.cross(g, "YYRR", 400, M.rng(5)), 4), "YYRR").forEach(v => near(v, 0.25, 1e-9));
    }
});

test("blood groups: possible and impossible children, every generated family is solvable", () => {
    assert.ok(M.canInherit("OO", "AO", "BO", "ABO"));
    assert.ok(!M.canInherit("OO", "AB", "OO", "ABO"));             // AB × O: O qrupu ola bilməz
    assert.ok(!M.canInherit("dd", "DD", "dd", "Dd"));
    assert.ok(M.canInherit("AB", "BO", "AO", "ABO"));
    for (let s = 1; s <= 200; s++) {
        const f = M.bloodFamily(s);
        assert.ok(f, "seed " + s);
        assert.ok(M.checkBlood(f, f).every(v => v === "ok"), "seed " + s);
    }
    const f = M.bloodFamily(1), empty = f.map(() => ({abo: "", rh: ""}));
    assert.ok(M.checkBlood(f, empty).every(v => v === ""));
});

test("Bayes: every healthy son lowers the carrier probability (1/2, 1/3, 1/5, 1/9)", () => {
    [1 / 2, 1 / 3, 1 / 5, 1 / 9, 1 / 17].forEach((v, k) => near(M.carrier(k).post, v, 1e-12));
    near(M.carrier(3).son, 1 / 18, 1e-12);
});

test("drift: heterozygosity decays as (1 − 1/2N)^t and the mean frequency stays", () => {
    const rand = M.rng(42); let list = new Array(1500).fill(0.5);
    for (let t = 0; t < 30; t++) list = M.generation(list, {N: 20}, rand);
    near(M.hetero(list), M.heteroTheory(0.5, 20, 30), 0.015);
    near(list.reduce((a, b) => a + b, 0) / list.length, 0.5, 0.03);
    let end = new Array(600).fill(0.3);
    for (let t = 0; t < 400; t++) end = M.generation(end, {N: 10}, rand);
    near(M.fates(end).fixed / 600, 0.3, 0.06);                     // neytral allelin sabitləşmə ehtimalı = p₀
});

test("selection: a recessive lethal follows q/(1 + tq); limits are absorbing", () => {
    let p = 0.7; for (let t = 0; t < 10; t++) p = M.select(p, 1);
    near(1 - p, 0.3 / (1 + 10 * 0.3), 1e-9);
    assert.equal(M.select(1, 0.5), 1); assert.equal(M.select(0.4, 0), 0.4);
    assert.deepEqual(M.generation([0, 1], {N: 10}, M.rng(1)), [0, 1]);
});

test("the last task needs all three runs with one start frequency", () => {
    const a = {N: 20, s: 0, m: 0, p0: 0.5, t: 60}, b = {...a, N: 500}, c = {...b, s: 0.3};
    assert.ok(M.fateDone([a, b, c]));
    assert.ok(!M.fateDone([a, b])); assert.ok(!M.fateDone([]));
    assert.ok(!M.fateDone([a, b, {...c, p0: 0.3}])); assert.ok(!M.fateDone([{...a, t: 20}, b, c]));
});
