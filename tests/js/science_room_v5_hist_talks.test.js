"use strict";
// «Danışıqlar masası»: fayda, Pareto sərhədi, Neş həlli, qarşılıqlı güzəşt, blef, parlament, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M, cases;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-talks-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "hist_talks_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
    cases = Array.from({length: M.CASES}, (_, n) => { const cs = M.createCase(n); return {cs, ...M.analyse(cs)}; });
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("utility: weights sum to 100, best package = 100, worst = 0, diminishing returns", () => {
    for (const {cs} of cases) for (const s of M.SIDES) {
        near(Object.values(cs.w[s]).reduce((a, b) => a + b, 0), 100);
        const best = {}, worst = {}; for (const i of M.ISSUES) { best[i.id] = i[s] > 0 ? i.max : i.min; worst[i.id] = i[s] > 0 ? i.min : i.max; }
        near(M.utility(cs, s, best), 100); near(M.utility(cs, s, worst), 0);
    }
    assert.ok(M.value("L", "water", 80) > 0.5); near(M.value("Z", "water", 40), 1); near(M.value("Z", "transit", 18), 0);
});
test("enumeration: 9·9·6·5 packages; the frontier is mutually undominated and dominates the rest", () => {
    for (const {all, front} of cases) {
        assert.equal(all.length, 2430);
        for (const a of front) assert.ok(!all.some(b => (b.z > a.z + 1e-9 && b.l >= a.l - 1e-9) || (b.l > a.l + 1e-9 && b.z >= a.z - 1e-9)));
        for (const q of all) assert.ok(front.some(f => f.z >= q.z - 1e-9 && f.l >= q.l - 1e-9));
        for (const f of front) near(M.slack(front, f.z, f.l), 0); assert.ok(front.every(f => f.p.post === 24), "ortaq maraq: məntəqə həmişə 24 saat");
    }
});
test("Nash solution: brute-force maximum, on the frontier, above both reservation values, independent of scaling", () => {
    for (const {cs, all, front, nash} of cases) {
        assert.ok(all.every(q => M.nashProduct(q.z, q.l, cs.r) <= nash.product)); near(M.slack(front, nash.z, nash.l), 0); assert.ok(M.accepted(cs, nash.z, nash.l));
        const scaled = M.nash(all.map(q => ({...q, z: q.z * 3 + 7})), {Z: cs.r.Z * 3 + 7, L: cs.r.L}); assert.deepEqual(scaled.p, nash.p);
    }
});
test("log-rolling: giving each side its priority beats splitting everything in half by ≥ 8 points for both", () => {
    for (const {cs, nash} of cases) {
        const h = {z: M.utility(cs, "Z", M.START), l: M.utility(cs, "L", M.START)}, n = {z: nash.z, l: nash.l};
        assert.ok(M.mutualGain([h, n])); assert.ok(!M.mutualGain([n, h])); assert.ok(!M.mutualGain([h])); assert.notEqual(M.topIssue(cs, "Z"), M.topIssue(cs, "L"));
    }
});
test("questions narrow the estimate; at low trust the BATNA answer is a bluff", () => {
    const {cs} = cases[0];
    for (const s of M.SIDES) for (const i of M.ISSUES) { const w = cs.w[s][i.id], a = M.known(cs, s, i.id, 1); assert.ok(a[0] <= w && a[1] >= w); assert.deepEqual(M.known(cs, s, i.id, 2), [w, w]); assert.ok(M.reason(cs, s, i.id).length > 10); }
    const full = {water: 2, transit: 2, tariff: 2, post: 2}, r = M.utilityRange(cs, "Z", M.START, full); assert.ok(r.exact); near(r.mid, M.utility(cs, "Z", M.START), 1e-9);
    const b = M.batnaAnswer(cs, "Z", 40); assert.ok(!b.honest && b.value > cs.r.Z); assert.equal(M.batnaAnswer(cs, "Z", 60).value, cs.r.Z);
});
test("domestic politics: the Nash deal is voted down, a cheap compensation fund gets it ratified near the frontier", () => {
    for (const {cs, front, nash} of cases) {
        assert.ok(!M.ratify(nash.p).pass); const p = {...nash.p, fund: true}; assert.ok(M.ratify(p).pass);
        const z = M.utility(cs, "Z", p), l = M.utility(cs, "L", p); near(z, nash.z - 3); assert.ok(M.accepted(cs, z, l) && M.slack(front, z, l) <= 3);
        for (const s of M.SIDES) assert.equal(M.FACTIONS[s].reduce((a, f) => a + f.seats, 0), 100);
    }
});
test("garbage packages are cleaned to the grid", () => {
    assert.deepEqual(M.cleanPack({water: 1e9, transit: "x", tariff: 5, post: NaN, fund: 1}), {water: 120, transit: 10, tariff: 4, post: 8, fund: true, phase: false}); assert.deepEqual(M.cleanPack(null), M.START);
});
