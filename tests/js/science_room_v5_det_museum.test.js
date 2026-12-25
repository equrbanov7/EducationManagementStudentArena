"use strict";
// «Muzeydə oğurluq»: işin həll olunması, şüşənin əmsalı, lampanın soyuması, zəncir və hökm.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-museum-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "det_museum_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const measured = c => ({t0: c.truth.time, T: Object.fromEntries(M.SAMPLES.map(s => [s, M.matchT(M.glassN(c, s))]))});
const SLOTS = {shoe: "in", lock: "open", fibre: "take", ink: "out"};

test("same seed gives the same case, different seeds differ", () => {
    assert.deepEqual(M.makeCase(7), M.makeCase(7));
    const keys = new Set(); for (let s = 1; s <= 40; s++) { const c = M.makeCase(s); keys.add(`${c.thief}${c.item.id}${c.truth.shoe}${c.truth.ink.id}${c.truth.time}`); } assert.ok(keys.size > 35);
});
test("300 cases: exactly one person fits all evidence, no single piece decides, others contradict at least twice", () => {
    const thieves = new Set();
    for (let s = 1; s <= 300; s++) {
        const c = M.makeCase(s), m = measured(c), n = [0, 1, 2, 3].map(i => M.PROOFS.filter(p => M.compatible(c, i, p, m)).length); thieves.add(c.thief);
        assert.equal(n[c.thief], 7, `seed ${s}`); n.forEach((v, i) => { if (i !== c.thief) assert.ok(v <= 5, `seed ${s}: ${n}`); });
        for (const p of M.PROOFS) assert.ok([0, 1, 2, 3].filter(i => M.compatible(c, i, p, m)).length >= 2, `seed ${s} ${p}`);
        // mətnlər uyğunluqla ziddiyyət təşkil etmir: ölçü eynidirsə uyğundur, fərqlidirsə yox
        c.people.forEach((q, i) => { assert.equal(q.shoe === c.truth.shoe, q.fit.shoe); assert.equal(q.ink.id === c.truth.ink.id, q.fit.ink); assert.equal(q.lock === c.truth.lock, M.compatible(c, i, "lock", m)); });
        const sp = Object.entries(c.spots); for (const [a, p] of sp) for (const [b, q] of sp) if (a < b) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 40, `seed ${s}: ${a}/${b}`);
    }
    assert.equal(thieves.size, 4);
});
test("worst allowed measuring error never changes who fits", () => {
    for (let s = 1; s <= 200; s++) for (const e of [-1, 1]) {
        const c = M.makeCase(s), m = {t0: c.truth.time + e * M.T_TOL, T: Object.fromEntries(M.SAMPLES.map(k => [k, M.matchT(M.glassN(c, k) + (k === "glass" ? e : -e) * M.N_TOL)]))};
        c.people.forEach((p, i) => { assert.equal(M.compatible(c, i, "time", m), p.fit.time, `time ${s}`); assert.equal(M.compatible(c, i, "glass", m), p.fit.glass, `glass ${s}`); });
    }
});
test("immersion oil: index falls with temperature, the splinter vanishes at the match point", () => {
    near(M.oilN(25), 1.535, 1e-12); near(M.oilN(75), 1.5145, 1e-9); near(M.matchT(M.oilN(61.5)), 61.5, 1e-9);
    const c = M.makeCase(3), T = M.matchT(c.truth.glass); near(M.relief(c, "ref", T), 0, 1e-9); assert.ok(M.relief(c, "ref", T - 5) < 0 && M.relief(c, "ref", T + 5) > 0);
    assert.ok(M.measuredOk(c, "ref", T + 0.9) && !M.measuredOk(c, "ref", T + 1.2)); assert.ok(!M.measuredOk(c, "ref", NaN));
    for (let s = 1; s < 200; s++) for (const k of M.SAMPLES) { const t = M.matchT(M.glassN(M.makeCase(s), k)); assert.ok(t > M.OIL.min + 3 && t < M.OIL.max - 3, `T ${t}`); }
});
test("Newton cooling: half-life, readings recover the hour within tolerance", () => {
    near(M.cool(100 + Math.LN2 / 0.02, 100, 0.02, 62, 20), 41, 1e-9); near(M.cool(90, 100, 0.02, 62, 20), 62, 0); near(M.cool(1e5, 0, 0.02, 62, 20), 20, 1e-9);
    for (let s = 1; s <= 300; s++) { const c = M.makeCase(s), pts = Array.from({length: M.READS}, (_, i) => M.reading(c, i)), f = M.fitCooling(c, pts); near(f.t0, c.truth.time, M.T_TOL); near(f.k, c.lamp.k, 0.002); assert.ok(M.timeOk(c, pts, f.t0, f.k)); assert.ok(!M.timeOk(c, pts.slice(0, 3), f.t0, f.k)); }
});
test("chain: right steps, old traces and gaps explained", () => {
    assert.ok(M.chain(SLOTS).ok); assert.ok(M.chain({...SLOTS, box: "take", glass: "out"}).ok); assert.equal(M.chain({}).wait, true);
    assert.match(M.chain({...SLOTS, hair: "take"}).why, /toz altındadır/); assert.match(M.chain({...SLOTS, lock: "in"}).why, /uyğun gəlmir/); assert.match(M.chain({shoe: "in"}).why, /çıxış/);
});
test("verdict: needs six correct strings with both measurements; a wrong person is always explained", () => {
    for (let s = 1; s <= 120; s++) {
        const c = M.makeCase(s), m = measured(c), all = i => M.PROOFS.map(p => p + i);
        assert.equal(M.judge(c, c.thief, all(c.thief), SLOTS, m).ok, true);
        assert.equal(M.judge(c, c.thief, all(c.thief).slice(0, 4), SLOTS, m).kind, "few"); assert.equal(M.judge(c, c.thief, all(c.thief), {}, m).kind, "chain");
        assert.equal(M.judge(c, c.thief, [...all(c.thief), "hair" + c.thief], SLOTS, m).kind, "wrong");
        assert.equal(M.judge(c, c.thief, all(c.thief), SLOTS, {t0: m.t0, T: {glass: m.T.glass}}).ok, false);
        for (let i = 0; i < 4; i++) if (i !== c.thief) {
            const v = M.judge(c, i, all(i), SLOTS, m); assert.equal(v.ok, false); assert.match(v.why, /Ziddiyyət/);
            const honest = M.PROOFS.filter(p => M.compatible(c, i, p, m)).map(p => p + i); assert.equal(M.judge(c, i, honest, SLOTS, m).kind, "few");
        }
    }
});
