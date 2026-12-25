"use strict";
// Laboratoriya v5 · «DNT ekspertizası: PZR və gel» — modelin yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gel-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "gel_model.js"), path.join(tmp, "gel_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "gel_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b} (±${e})`);
const GOOD = {den: 95, ann: 52, ext: 72, cycles: 30};

test("primer Tm follows the GC formula", () => {
    near(M.tm("AGTCCTGATGCAATCGGTAC"), 64.9 + 41 * (10 - 16.4) / 20, 1e-9);     // 20 nt, 50 % GC → 51,8 °C
    near(M.TM, 51.78, 0.01);
});

test("a right programme nearly doubles every cycle and then reaches the plateau", () => {
    const r = M.pcr(GOOD);
    assert.ok(r.ok, JSON.stringify({c: r.copies, d: r.dirty}));
    const doubling = r.curve[5] / r.curve[4];
    assert.ok(doubling > 1.75 && doubling <= 2, String(doubling));
    assert.ok(r.copies <= 1000 * 2 ** 30);
    const long = M.pcr({...GOOD, cycles: 40});
    assert.ok(long.copies < M.PLATEAU && long.curve[40] / long.curve[39] < 1.2);
    assert.equal(M.pcr({...GOOD, cycles: 15}).ok, false);                          // 15 dövr azdır
});

test("wrong temperatures fail for the right reason", () => {
    assert.ok(M.pcr({...GOOD, den: 84}).copies < 1e4);                             // zəncirlər ayrılmır
    assert.ok(M.pcr({...GOOD, ann: 66}).copies < 1e5);                             // praymer bağlanmır
    const low = M.pcr({...GOOD, ann: 38}); assert.ok(low.dirty && !low.ok);        // yad məhsul
    assert.ok(M.pcr({...GOOD, ext: 45}).copies < M.pcr(GOOD).copies / 100);
    assert.ok(M.pcr({...GOOD, den: 99}).taq < 0.05);                               // ferment ölür
    near(M.taqHalfLife(95), 40, 1e-6); near(M.taqHalfLife(97.5), 9, 1e-6);
});

test("migration is close to linear in log(size) and slower in a denser gel", () => {
    const pts = [200, 400, 600, 800, 1000].map(bp => [Math.log10(bp), M.distance(bp, 1.5, 10)]);
    const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
    const sxy = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0), sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0), syy = pts.reduce((a, p) => a + (p[1] - my) ** 2, 0);
    assert.ok(sxy < 0 && (sxy * sxy) / (sxx * syy) > 0.995);
    assert.ok(M.distance(1000, 2.5, 10) < M.distance(1000, 1, 10));
    const ratio = p => M.mobility(100, p) / M.mobility(300, p);
    assert.ok(ratio(3) > ratio(1));                                                // qatı gel kiçikləri daha yaxşı ayırır
    const v = M.distance(500, 1, 5);                                               // 5 V/sm, 1 saat, 1 %
    assert.ok(v > 1.5 && v < 4, `500 bp: ${v} sm/saat`);
});

test("the ladder calibration returns any profile band within 5 % (task is reachable)", () => {
    for (const pct of [1, 1.5, 2]) {
        const charge = 5 / (M.GEL.mu0 * M.mobility(M.DYE.blue, pct));                // boya 5 sm
        assert.ok(M.distance(100, pct, charge) < M.GEL.len, "100 bp geldə qalır");
        const pts = [100, 200, 400, 700, 1000, 1500].map(bp => ({bp, d: M.distance(bp, pct, charge)}));
        for (const bp of [180, 250, 330, 430, 550, 690, 870, 1080]) near(M.sizeAt(pts, M.distance(bp, pct, charge)) / bp, 1, 0.05);
    }
    assert.equal(M.sizeAt([{bp: 100, d: 5}], 3), null);
});

test("high voltage bends the outer lanes (smile), normal voltage does not", () => {
    assert.equal(M.heatOf(100), 0); assert.ok(M.heatOf(200) > 0.1);
    assert.ok(M.distance(500, 1.5, 10, 0.15, M.laneX(0)) < M.distance(500, 1.5, 10, 0.15, 0));
});

test("cases: exactly one person matches, others differ; reproducible by seed", () => {
    const who = new Set();
    for (let s = 0; s < 200; s++) {
        const c = M.makeCase(s); who.add(c.who); assert.deepEqual(c, M.makeCase(s));
        for (const id of "ABC") assert.equal(M.shared(c[id], c.evidence) === 4, id === c.who);
        for (const id of "ABC") assert.ok(M.shared(c[id], c.evidence) >= 1);
    }
    assert.equal(who.size, 3);
});

test("evidence without PCR shows nothing; dirty PCR adds foreign bands", () => {
    const c = M.makeCase(3);
    assert.equal(M.fragments("evidence", c, null).bands.length, 0);
    assert.equal(M.fragments("evidence", c, M.pcr({...GOOD, ann: 66})).bands.length, 0);
    assert.equal(M.fragments("evidence", c, M.pcr(GOOD)).bands.length, 4);
    assert.ok(M.fragments("evidence", c, M.pcr({...GOOD, ann: 40})).bands.length > 4);
});
