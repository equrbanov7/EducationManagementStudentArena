"use strict";
// Neftin distilləsi (distill): material balansı, ayrılmanın kəskinliyi, keyfiyyət, koks, yüklənmə, iqtisadiyyat, tapşırıqlar.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "oil-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "distill_model.js"), path.join(tmp, "distill_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "distill_model.js")).href);
});
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≈ ${b}`);
const run = o => M.distil({...M.START, ...o});
const row = o => { const p = {...M.START, ...o}, r = M.distil(p); return {...p, y: r.yields, flash: r.flash, freeze: r.freeze, overlap: r.overlap, profit: r.profit, keroOk: r.keroOk, dieselOk: r.dieselOk}; };

test("mass balance: the five products always add up to the whole crude", () => {
    for (const crude of ["light", "heavy"]) for (const furnace of [200, 300, 360, 420]) for (const reflux of [0.5, 2, 8]) for (const feed of [60, 200]) {
        const r = run({crude, furnace, reflux, feed});
        near(r.yields.reduce((a, b) => a + b, 0), 100, 0.01, `${crude} ${furnace}`);
        assert.ok(r.dist.flat().every(v => v >= -1e-9 && Number.isFinite(v)));
    }
});

test("boiling curves: monotone, half of a light crude boils below about 320 °C, the heavy one is heavier", () => {
    for (const c of ["light", "heavy"]) { let p = -1; for (let T = -40; T <= 750; T += 10) { const v = M.cumulative(c, T); assert.ok(v >= p); p = v; } assert.equal(p, 100); }
    near(M.cumulative("light", 320), 50, 2); assert.ok(M.cumulative("heavy", 360) < M.cumulative("light", 360) - 15);
    assert.ok(run({crude: "heavy"}).yields[4] > run({crude: "light"}).yields[4] + 15);
});

test("a hotter furnace vaporises more; a cold one gives almost no diesel", () => {
    let p = 0; for (const T of [200, 250, 300, 350, 370]) { const v = run({furnace: T}).vapour; assert.ok(v > p); p = v; }
    assert.ok(run({furnace: 250}).yields[3] < 5 && run({furnace: 360}).yields[3] > 14);
});

test("sharper separation with more reflux and more trays (Fenske); flooding spoils it", () => {
    assert.ok(run({reflux: 0.5}).overlap > run({reflux: 1.5}).overlap + 15 && run({reflux: 1.5}).overlap > run({reflux: 3}).overlap);
    assert.ok(run({trays: 44}).width < run({trays: 20}).width);
    const f = run({reflux: 8, feed: 200}); assert.ok(f.flood && f.overlap > run({reflux: 3}).overlap + 30);
    assert.ok(run({reflux: 4}).energy > run({reflux: 1}).energy);
});

test("quality: flash and freezing points are realistic and follow the cut points", () => {
    near(M.flashPoint(160), 48, 6); assert.ok(M.flashPoint(180) > M.flashPoint(150));
    assert.ok(run({c1: 180}).flash > run({c1: 130}).flash + 10);
    assert.ok(run({c2: 230}).freeze < run({c2: 280}).freeze - 10);
    assert.equal(run({c2: 260}).keroOk, false); assert.equal(run({c2: 245, reflux: 2}).keroOk, true);
});

test("coking starts only above 370 °C and accelerates", () => {
    assert.equal(M.cokeRate(370), 0); assert.ok(M.cokeRate(376) > 0 && M.cokeRate(400) > 5 * M.cokeRate(376));
    assert.ok(run({furnace: 400}).yields[0] > run({furnace: 368}).yields[0] + 1, "krekinq qaz verir");
});

test("journal tasks: not free, each one reachable", () => {
    assert.deepEqual(M.checkRows([]), []);
    assert.deepEqual(M.checkRows([row({furnace: 210})]), []);
    assert.deepEqual(M.checkRows([row({})]), ["first"]);
    assert.ok(M.checkRows([row({c2: 245, reflux: 2})]).includes("kerosene"));
    assert.ok(M.checkRows([row({}), row({crude: "heavy"})]).includes("crudes"));
    assert.ok(!M.checkRows([row({}), row({crude: "heavy", c1: 150})]).includes("crudes"));
    assert.ok(M.checkRows([0.5, 2, 3.5].map(reflux => row({reflux}))).includes("sharp"));
    assert.ok(!M.checkRows([row({furnace: 360})], false).includes("coking") && M.checkRows([row({furnace: 360})], true).includes("coking"));
    assert.ok(!M.checkRows([row({furnace: 390})], true).includes("coking"));
});

test("the profit goal is demanding but has a solution inside the slider limits", () => {
    assert.ok(run({}).profit < 0); assert.ok(run({c2: 245, feed: 200}).profit < M.GOAL);
    const best = row({furnace: 364, reflux: 1, trays: 42, c1: 140, c2: 245, c3: 366, feed: 200});
    assert.ok(best.profit > M.GOAL && best.profit < M.GOAL * 1.15, String(best.profit));
    assert.ok(M.checkRows([best]).includes("profit"));
});
