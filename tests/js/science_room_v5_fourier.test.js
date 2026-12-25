"use strict";
// Laboratoriya v5 · «Furye sirləri» — modelin məlum nəticələrlə yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fourier-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "fourier_model.js"), path.join(tmp, "fourier_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "fourier_model.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b} (±${e})`);
const spec = id => M.dft(M.resample(M.fit(M.SHAPES[id].make(), 1)));

test("a pure circle is one rotating circle, an ellipse is two (k = ±1)", () => {
    const ring = (rx, ry) => Array.from({length: 512}, (_, i) => [rx * Math.cos(i / 512 * 2 * Math.PI) + 3, ry * Math.sin(i / 512 * 2 * Math.PI)]);
    const c = M.dft(ring(2, 2));
    near(c.dc[0], 3); near(c.circles[0].amp, 2); assert.equal(c.circles[0].k, 1); near(c.circles[1].amp, 0, 1e-9);
    const e = M.dft(ring(3, 1));                       // (a+b)/2 və (a−b)/2
    near(e.circles[0].amp, 2); near(e.circles[1].amp, 1); assert.equal(e.circles[1].k, -1);
});

test("Parseval error equals the directly measured RMS distance and falls with N", () => {
    const pts = M.resample(M.fit(M.SHAPES.buta.make(), 1)), s = M.dft(pts), N = 12;
    const tr = M.trace(s, N);
    const rms = Math.sqrt(pts.reduce((q, p, i) => q + (p[0] - tr[i][0]) ** 2 + (p[1] - tr[i][1]) ** 2, 0) / pts.length);
    near(M.shapeError(s, N), rms / Math.sqrt(s.total), 1e-9);
    let prev = 2;
    for (let n = 1; n <= 200; n += 7) { const e = M.shapeError(s, n); assert.ok(e <= prev); prev = e; }
    assert.ok(M.shapeError(s, 200) < 0.005);
    const k = M.minCircles(s, 0.05);
    assert.ok(M.shapeError(s, k) <= 0.05 && M.shapeError(s, k - 1) > 0.05);
});

test("symmetry and detail: the five-fold star needs only k = 1 mod 5; the island needs the most", () => {
    const n = Object.fromEntries(Object.keys(M.SHAPES).map(id => [id, M.minCircles(spec(id), 0.02)]));
    assert.ok(n.star < n.heart && n.heart < n.island, JSON.stringify(n));
    for (const c of spec("star").circles.slice(0, 8)) assert.equal(((c.k % 5) + 5) % 5, 1);
    for (const id in n) assert.ok(n[id] >= 4 && n[id] <= 200, id + n[id]);
});

test("textbook coefficients and Parseval power of square, saw, triangle", () => {
    near(M.WAVES.square.s(1), 1.2732395, 1e-6); near(M.WAVES.square.s(3), 0.4244132, 1e-6); assert.equal(M.WAVES.square.s(2), 0);
    near(M.WAVES.triangle.s(1), 0.8105695, 1e-6);
    for (const id of ["square", "saw", "triangle"]) {
        const h = M.waveHarmonics(id), w = M.WAVES[id];
        for (const t of [0.11, 0.33, 0.62, 0.9]) near(M.partial(h, 99, t), w.f(t), 0.03);
        near(M.power(h) / w.power, 1, 0.007);
        const v = Array.from({length: 1024}, (_, i) => w.f((i + 0.5) / 1024));
        const a = M.analyse(v);
        for (const n of [1, 3, 5]) near(a.s[n], Math.abs(w.s(n)), 0.002);
        near(a.power, w.power, 0.001);
    }
});

test("Gibbs: the overshoot tends to 8.949 % of the jump and does not vanish", () => {
    const h = M.waveHarmonics("square");
    for (const N of [21, 41, 99]) { const p = M.peak(h, N); near((p.y - 1) / 2, M.GIBBS, 0.0012); }
    const edge = N => { const t = M.peak(h, N).t; return Math.min(t, 0.5 - t); };
    assert.ok(edge(99) < edge(21));       // zirvə sıçrayışa yaxınlaşır
});

test("95 % of the energy: square n = 9, saw n = 12", () => {
    assert.equal(M.minHarmonic(M.waveHarmonics("square"), 1), 9);
    assert.equal(M.minHarmonic(M.waveHarmonics("saw"), 1 / 3), 12);
});

test("hand-made square is recognised only with right odd bars and empty even bars", () => {
    const h = M.waveHarmonics("none");
    assert.equal(M.isHandSquare(h), false);
    for (const n of [1, 3, 5, 7]) h.s[n] = Math.round(100 * 4 / (Math.PI * n)) / 100;
    assert.equal(M.isHandSquare(h), true);
    h.s[2] = 0.2; assert.equal(M.isHandSquare(h), false);
});

test("mystery signals are reproducible and follow their clue; degenerate drawings are refused", () => {
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
        const a = M.mystery(M.seeded(i)), b = M.mystery(M.seeded(i));
        assert.deepEqual(a, b); seen.add(a.id);
        const s = a.h.s;
        if (a.id === "klarnet") assert.ok(s[3] > 4 * s[2]);
        if (a.id === "zurna") assert.ok(s[4] > s[1]);
        if (a.id === "ney") assert.ok(s[1] > 10 * s[2]);
        if (a.id === "kamanca") assert.ok(s[1] > s[2] && s[2] > s[4]);
    }
    assert.equal(seen.size, 4);
    assert.equal(M.resample([[0, 0], [0, 0]]), null);
});
