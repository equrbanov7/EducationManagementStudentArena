"use strict";
// «Canlı bazar» modeli: tarazlıq, vergi yükü, itkinin kvadrat qanunu, tavan/döşəmə, inhisar.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-market-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "market_model.js"), path.join(tmp, "market_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "market_model.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const pol = o => M.cleanPolicy({...M.DEFAULTS, ...o});
const dayN = (o, n, seed) => { const m = M.createMarket(pol(o), M.seeded(seed)); let s; for (let i = 0; i < n; i++) s = m.runDay(); return {...s, policy: pol(o)}; };

test("analytic equilibrium, shocks and tax incidence", () => {
    near(M.equilibrium(pol({})).pb, 3); near(M.equilibrium(pol({})).q, 14);
    const t = M.equilibrium(pol({tax: 0.8}));
    near(t.pb, 3.4); near(t.ps, 2.6); near(t.q, 10);
    near(M.equilibrium(pol({holiday: true})).pb, 3.4); near(M.equilibrium(pol({holiday: true})).q, 18);
    near(M.equilibrium(pol({harvest: true})).q, 10);
    near(M.taxShare(pol({demand: "rigid"})), 2 / 3); near(M.taxShare(pol({demand: "elastic"})), 0.04 / 0.14);
    const buyer = M.equilibrium(pol({tax: 0.8, payer: "buyer"}));
    near(buyer.pb, t.pb); near(buyer.tag, 2.6);          // kimin ödədiyi yükü dəyişmir, yalnız etiketi
});

test("welfare: surpluses add up; ideal loss of a tax grows with its square", () => {
    near(M.maxSurplus(pol({})), 196);
    const c = M.curves(pol({}));
    const ideal = tax => { const tr = []; for (let i = 0; i < 24; i++) if (c.values[i] - c.costs[i] >= tax) tr.push({v: c.values[i], c: c.costs[i], pb: 3 + tax / 2, ps: 3 - tax / 2}); return M.welfare(pol({tax}), tr); };
    near(ideal(0).loss, 0); near(ideal(0.4).loss, 4); near(ideal(0.8).loss, 16); near(ideal(1.6).loss, 64);
    near(ideal(0.8).tax, 80); near(ideal(0.8).total + ideal(0.8).loss, 196);
});

test("nobody trades at a loss and nobody trades twice", () => {
    const m = M.createMarket(pol({tax: 0.5}), M.seeded(5));
    for (let d = 0; d < 4; d++) {
        m.runDay();
        assert.equal(new Set(m.trades.map(t => t.b)).size, m.trades.length);
        for (const t of m.trades) { assert.ok(t.pb <= t.v + 1e-9 && t.ps >= t.c - 1e-9); near(t.pb - t.ps, 0.5); }
    }
});

test("trading converges to equilibrium by day 5 for many seeds", () => {
    for (let seed = 1; seed <= 12; seed++) for (const o of [{}, {holiday: true}, {harvest: true}, {tax: 0.8}, {tax: 0.8, payer: "buyer"}]) {
        const s = dayN(o, 5, seed), e = M.equilibrium(pol(o));
        near(s.pb, e.pb, 0.13); near(s.q, e.q, 1.01);
        near(s.pb - s.ps, o.tax || 0, 1e-9);
    }
});

test("ceiling makes a queue, floor makes unsold goods, a loose limit changes nothing", () => {
    const c = dayN({ceiling: 2.4}, 6, 2);
    assert.equal(c.q, 8); assert.equal(c.shortage, 12); assert.ok(c.tag <= 2.4 + 1e-9);
    const f = dayN({floor: 3.6}, 6, 2);
    assert.ok(f.glut >= 11 && f.tag >= 3.6 - 1e-9);
    assert.equal(dayN({ceiling: 4.5}, 4, 2).shortage, 0);
});

test("monopolist: best price is above competition, output below; 98 % is reachable at several prices", () => {
    const b = M.bestMonopoly();
    near(b.price, 3.25); assert.equal(b.q, 12); near(b.profit, 150);
    near(M.monopolyProfit(3), 140); near(M.monopolyProfit(5), 0); assert.ok(M.monopolyProfit(1.5) < 0);
    assert.ok(M.monopolyProfit(3.15) >= 0.98 * b.profit);
});

test("journal checks accept real runs and reject wrong ones", () => {
    const h = dayN({holiday: true}, 4, 3), b = dayN({harvest: true}, 4, 3);
    assert.ok(M.shocksShown([h, b])); assert.ok(!M.shocksShown([h])); assert.ok(!M.shocksShown([{...h, day: 1}, b]));
    const r1 = dayN({tax: 0.8, demand: "rigid"}, 4, 3), r2 = dayN({tax: 0.8, demand: "elastic"}, 4, 3);
    assert.ok(M.incidenceShown([r1, r2])); assert.ok(!M.incidenceShown([r1, r1]));
    let ok = 0;
    for (let s = 1; s <= 10; s++) ok += M.squareLawShown([dayN({tax: 0.6}, 4, s), dayN({tax: 1.2}, 4, s + 50)]) ? 1 : 0;
    assert.ok(ok >= 8, `0,6 → 1,2 yalnız ${ok}/10 dəfə görünür`);
    assert.ok(!M.squareLawShown([dayN({tax: 0.6}, 4, 1)]));
});

test("broken saved policy is repaired", () => {
    assert.deepEqual(M.cleanPolicy("x"), M.cleanPolicy(null));
    const p = M.cleanPolicy({tax: 99, demand: "zzz", ceiling: 9, floor: 2, holiday: "yes"});
    assert.equal(p.tax, 2); assert.equal(p.demand, "normal"); assert.equal(p.ceiling, 5); assert.equal(p.floor, null); assert.equal(p.holiday, false);
});
