"use strict";
// Laboratoriya v5 · «Saitlərin səsi» — mənbə–filtr modeli, saitlərin yerləşməsi və ahəng qanunu.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "phonetics-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "phonetics_model.js"), path.join(tmp, "phonetics_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "phonetics_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b} (±${e})`);

test("uniform 17,5 cm tube resonates at 500, 1500, 2500 Hz", () => {
    [500, 1500, 2500].forEach((f, i) => near(M.tube(17.5, i + 1), f, 1e-9));
});

test("every vowel is reachable by the tongue and lips, and is its own nearest vowel in all voices", () => {
    for (const v of M.ORDER) for (const voice of Object.keys(M.VOICES)) {
        const F = M.formants(M.pose(v), voice);
        assert.ok(M.miss(F, v, voice) < 0.03, `${v} ${voice} ${M.miss(F, v, voice)}`);
        assert.equal(M.nearest(F, voice).v, v); assert.ok(M.nearest(F, voice).ok);
    }
});

test("classic rules: F1 falls when the tongue rises, F2 falls when it goes back or the lips round", () => {
    const f = (h, b, r) => M.formants({h, b, r});
    assert.ok(f(1, 0, 0)[0] < f(0.2, 0, 0)[0]); assert.ok(f(1, 1, 0)[1] < f(1, 0, 0)[1]);
    assert.ok(f(1, 0, 0)[1] - f(1, 0, 1)[1] > 300);
    const [F1, F2, F3, F4] = f(0.5, 0.5, 0.5); assert.ok(F1 < F2 && F2 < F3 && F3 < F4);
});

test("shorter tract raises all formants in the ratio of lengths", () => {
    const p = M.pose("a"), m = M.formants(p, "male"), c = M.formants(p, "child");
    m.forEach((f, i) => near(c[i] / f, 17.5 / 12.1, 1e-12));
});

test("inverse(formants) returns the articulation; unreachable points are clamped", () => {
    for (const q of [{h: 0.3, b: 0.4, r: 0}, {h: 0.9, b: 0.8, r: 1}, {h: 0.6, b: 0.2, r: 0.5}]) { const F = M.formants(q, "female"), a = M.inverse(F[0], F[1], q.r, "female"); near(a.h, q.h, 1e-6); near(a.b, q.b, 1e-6); }
    const o = M.inverse(50, 9000, 0); assert.ok(o.h === 1 && o.b === 0);
});

test("spectrum peaks at the formants; pitch does not move them", () => {
    const F = M.formants(M.pose("a")); let best = 0, top = -1e9;
    for (let f = 300; f < 950; f += 5) if (M.gain(f, F) > top) { top = M.gain(f, F); best = f; }
    near(best, F[0], 25); near(M.gain(1, F), 0, 0.01);
    near(M.harmonic(2, 100, F) - M.gain(200, F), -6, 1e-9);
});

test("vowel classes: 4 back + 5 front, 4 rounded, 4 close", () => {
    const n = k => M.ORDER.filter(v => M.VOWELS[v][k]).length;
    assert.equal(n("back"), 4); assert.equal(n("round"), 4); assert.equal(n("open"), 5);
    assert.deepEqual(M.features("ü"), ["incə", "dodaqlanan", "qapalı"]);
});

test("vowel harmony", () => {
    for (const w of ["qardaş", "məktəb", "gözəllik", "ayrılıq", "üzümçülük", "IŞIQLI", "İNCƏLİK"]) assert.equal(M.harmony(w).ok, true, w);
    for (const w of ["kitab", "telefon", "insan", "Azərbaycan", "alim"]) assert.equal(M.harmony(w).ok, false, w);
    assert.equal(M.harmony("dağ").error, "short"); assert.equal(M.harmony("wow2").error, "letters"); assert.equal(M.harmony("").ok, null);
});
