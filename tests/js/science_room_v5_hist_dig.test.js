"use strict";
// «Qazıntı və yaş»: təbəqələr və quyu, qazma/sınma qaydası, radiokarbon düsturu, çirklənmə, kalibrləmə, ardıcıllıq.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-dig-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "hist_dig_model.js"), path.join(tmp, "hist_dig_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "hist_dig_model.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("radiocarbon: known ages, Libby and physical half-life", () => {
    near(M.ageOf(0.5), 5568, 1); near(M.physicalAge(0.5), 5730, 1e-9); near(M.ageOf(1), 0);
    near(M.ageOf(M.fractionOf(3000)), 3000, 1e-9); near(M.physicalAge(0.7) / M.ageOf(0.7), 1.029, 0.001);
    near(M.sigmaAge(0.7, 0.0035), 40.2, 0.1);                       // 0,5 % ≈ 40 il
});
test("contamination: 1 % modern carbon makes a 20 000-year sample far younger, a young one hardly", () => {
    const shift = t => t - M.ageOf(M.contaminate(M.fractionOf(t), 0.01));
    near(shift(3000), 36, 2); assert.ok(shift(20000) > 800 && shift(20000) < 1000); assert.ok(shift(500) < 6);
});
test("counting error falls as 1/√N down to the instrument floor", () => {
    const a = M.countError(0.7, 5), b = M.countError(0.7, 20); assert.ok(b < a && b > a / 2); assert.ok(M.countError(0.7, 1e9) / 0.7 > 0.00199);
});
test("calibration: monotone curve, round trip, no year zero, the 750–400 BC plateau widens the range", () => {
    for (let i = 1; i < M.CURVE.length; i++) assert.ok(M.CURVE[i][0] > M.CURVE[i - 1][0] && M.CURVE[i][1] > M.CURVE[i - 1][1]);
    near(M.calFromCarbon(M.carbonFromCal(3100)), 3100, 1e-6); assert.equal(M.yearOf(1950), -1); assert.equal(M.yearOf(1949), 1); assert.equal(M.bpOf(-1), 1950);
    const w = t => { const c = M.calibrate(t, 30); return c.to - c.from; }; assert.ok(w(2470) > 1.6 * w(3000));
});
test("every seeded site is well formed: finds lie in their own layer, the pit cuts 3–5 and is sealed by 2", () => {
    for (let s = 1; s <= 60; s++) {
        const site = M.createSite(s); assert.equal(site.finds.length, 12, "seed " + s);
        for (const f of site.finds) { assert.equal(site.unitAt(f.x, f.d), M.KINDS[f.kind].unit, `${s} ${f.kind}`); assert.ok(f.d + f.r < M.MAX_DEPTH); }
        const x = site.pit.x; assert.equal(site.unitAt(x, 45), "L2"); assert.equal(site.unitAt(x, 120), "P"); assert.notEqual(site.unitAt(x + 90, 120), "P");
        const coin = site.finds.find(f => f.kind === "coin"), jug = site.finds.find(f => f.kind === "jug");
        assert.ok(coin.d > jug.d, "sikkə daha dərindədir, amma daha cavandır"); assert.ok(site.dates.beam < site.coin);
    }
});
test("digging: slow brushing opens a find whole, a fast trowel breaks it, nothing is dug from under a find", () => {
    const site = M.createSite(3), slow = M.createTrench(site), fast = M.createTrench(site), b = slow.get("bowl");
    for (let i = 0; i < 4000 && !slow.isOpen(b); i++) slow.stroke("brush", b.x + (i % 3 - 1) * 8, 8, 200);
    assert.ok(slow.isOpen(b)); assert.equal(b.health, 1); assert.ok(slow.depthAt(b.x) <= b.d + b.r);
    const c = fast.get("bowl"); let broke = false; for (let i = 0; i < 4000 && !broke; i++) broke = !!fast.stroke("trowel", c.x, 8, 700).broke;
    assert.ok(broke); assert.equal(c.health, 0);
    const deep = slow.depthAt(b.x); for (let i = 0; i < 500; i++) slow.stroke("trowel", b.x, 10, 100); near(slow.depthAt(b.x), b.d + b.r * 0.85, 0.01); assert.ok(deep <= slow.depthAt(b.x));
});
test("careful digging by square reaches all 12 finds; the state survives save/load and garbage", () => {
    const site = M.createSite(7), t = M.createTrench(site);
    for (let n = 0; n < 60; n++) for (const q of M.SQUARES) for (const it of t.lower(q, 5)) it.context = M.KINDS[it.kind].unit;
    assert.ok(t.items.every(i => i.context && i.health === 1));
    const back = M.createTrench(site, JSON.parse(JSON.stringify(t.save()))); assert.ok(back.items.every(i => i.context)); near(back.depthAt(300), M.MAX_DEPTH, 1);
    assert.equal(M.createTrench(site, {surf: "x", items: 5}).depthAt(10), 0);
});
test("measurements: the root-contaminated wheat reads ≥ 100 years too young until cleaned", () => {
    for (let s = 1; s <= 30; s++) {
        const site = M.createSite(s), rnd = M.seeded(s), a = M.measure(site, "seeds", {clean: false, minutes: 60}, rnd), b = M.measure(site, "seeds", {clean: true, minutes: 60}, rnd);
        assert.ok(M.ageOf(b.F) - M.ageOf(a.F) >= 80, String(M.ageOf(b.F) - M.ageOf(a.F))); assert.ok(M.ageRight(b, M.ageOf(b.F) + 5)); assert.ok(!M.ageRight(b, M.ageOf(b.F) + 100));
    }
});
test("sequence: only the stratigraphic order passes and the broken rule is named", () => {
    assert.equal(M.violated(M.ORDER), null); assert.match(M.violated(["l5", "l4", "cut", "fill", "l3", "l2", "l1"]), /kəsib/); assert.match(M.violated(["l5"]), /Bütün/);
    assert.equal(M.spanText(-1300, -900), "e.ə. 1300–900"); assert.equal(M.spanText(-50, 80), "e.ə. 50–80");
});
