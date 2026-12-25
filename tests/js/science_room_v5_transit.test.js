"use strict";
// Laboratoriya v5 · «Ekzoplanet ovu»: tranzit dərinliyi, Kepler, yaşayış zonası, qatlama, yalançı siqnal.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-tra-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "transit_model.js"), path.join(tmp, "transit_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "transit_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const SUN = {id: "sun", T: 5772, R: 1, M: 1, planets: []};

test("Kepler's third law and the Earth: 1 AU, about 255 K, inside the zone; Venus outside", () => {
    near(M.orbitA(365.25, 1), 1, 1e-9); near(M.orbitA(4332.6, 1), 5.2, 0.01); near(M.teq(SUN, 1), 254.6, 1);
    assert.ok(M.inZone(SUN, 365.25)); assert.ok(!M.inZone(SUN, 224.7));
});
test("blocked light: k² for a uniform disc, more in the limb-darkened centre, zero outside", () => {
    near(M.blocked(0, 0.1, false), 0.01, 1e-6); near(M.blocked(0, 1, false), 1, 0.002);
    assert.ok(M.blocked(0, 0.1) > 0.0113 && M.blocked(0, 0.1) < 0.012); assert.ok(M.blocked(0.95, 0.1) < M.blocked(0, 0.1)); assert.equal(M.blocked(1.1, 0.1), 0);
});
test("Jupiter in front of the Sun takes about 1 % and gives back its radius", () => {
    const k = 11.21 / 109.08; near(k * k, 0.01056, 1e-4); near(M.radiusFromDepth(SUN, M.blocked(0, k)), 11.21, 0.1);
});
test("depth of every fictional planet gives its radius within 10 %", () => {
    for (const s of M.STARS) for (const b of M.bodies(s)) if (!b.star) near(M.radiusFromDepth(s, 1 - M.cleanFlux(s, b.t0)) / b.Rp, 1, 0.05);
});
test("marking and folding: dips are found, the true period gives the strongest signal, half a percent spoils it", () => {
    for (const s of M.STARS) {
        const n = Math.round(M.TMAX / M.CAD), d = M.detrend(M.curve(s), n);
        for (const b of M.bodies(s)) {
            const t = M.findDip(d, n, b.t0 + b.P + 0.1, s.sigma); assert.ok(t !== null, s.name); near(t, b.t0 + b.P, 0.03);
            const best = M.score(d, n, b.P, t, s.sigma); assert.ok(best > 12, `${s.name} ${best}`); assert.ok(M.score(d, n, b.P * 1.02, t, s.sigma) < best * 0.7);
            assert.equal(M.match(s, b.P * 1.004, t).kind, "ok"); assert.equal(M.match(s, b.P * 1.01, t), null); assert.equal(M.match(s, b.P * 2, t).kind, "double");
        }
    }
});
test("a star without a planet shows no dips anywhere, despite its spots", () => {
    const s = M.starOf("sedef"), n = Math.round(M.TMAX / M.CAD), d = M.detrend(M.curve(s), n); let hits = 0;
    for (let t = 0.5; t < 119; t += 0.5) if (M.findDip(d, n, t, s.sigma) !== null) hits++; assert.ok(hits <= 1, String(hits));
});
test("the false positive: V shape and a shallower second eclipse at half a period", () => {
    const s = M.starOf("tovuz"), b = M.bodies(s)[0], a = 1 - M.cleanFlux(s, b.t0), c = 1 - M.cleanFlux(s, b.t0 + b.P / 2);
    assert.ok(a > 0.03 && c > 0.01 && c < a * 0.8, `${a} ${c}`); const h = 1 - M.cleanFlux(s, b.t0 + b.dur / 4); assert.ok(h < a * 0.75, "V, not a flat bottom");
    const p = M.starOf("safaq"), q = M.bodies(p)[0]; assert.ok(1 - M.cleanFlux(p, q.t0 + q.dur / 4) > 0.85 * (1 - M.cleanFlux(p, q.t0)), "planet has a flat bottom");
});
test("exactly one planet lies in a habitable zone, and three transits of each fit into the run", () => {
    const list = M.STARS.flatMap(s => M.bodies(s).filter(b => !b.star).map(b => [s, b])); assert.equal(list.filter(([s, b]) => M.inZone(s, b.P)).length, 1);
    for (const [, b] of list) assert.ok(M.transitsSeen(b, M.TMAX) >= 3);
});
