"use strict";
// Laboratoriya v5 · «Spektrofotometr»: A = εlc, spektrlər, durulaşdırma, səpilən işıq, qarışıq.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-spe-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "spectro_model.js"), path.join(tmp, "spectro_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "spectro_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("spectra peak where the literature says, with believable ε", () => {
    near(M.lamMax("kmno4"), 525, 4); near(M.eps("kmno4", 525), 2400, 200);
    near(M.lamMax("cuso4"), 812, 3); near(M.eps("cuso4", 812), 12, 0.5);
    near(M.lamMax("e133"), 630, 3); near(M.eps("e133", 630), 1.3e5, 1e4); near(M.lamMax("e102"), 427, 3); near(M.eps("e102", 427), 2.5e4, 3e3);
});
test("Beer–Lambert: doubling c doubles A; A = 1 lets 10 % through", () => {
    const c = 1 / M.eps("kmno4", 525); near(M.absorb({kmno4: c}, 525), 1, 1e-12); near(M.absorb({kmno4: 2 * c}, 525), 2, 1e-12); near(10 ** -M.absorb({kmno4: c}, 525), 0.1, 1e-12);
});
test("stray light: linear when dilute, saturates near 2,5 when dark", () => {
    near(M.seen(0.5), 0.5, 0.004); assert.ok(M.seen(2.8) < 2.4); near(M.seen(9), -Math.log10(0.003 / 1.003), 1e-3); assert.equal(Math.abs(M.seen(0)), 0);
});
test("blank removes the drift; a coloured blank gives a wrong, too small A", () => {
    const s = {kmno4: 3e-4}; assert.ok(M.display({}, null, 525) > 0.05); near(M.display({}, {}, 525), 0, 1e-12); near(M.display(s, {}, 525), M.absorb(s, 525), 0.02); assert.ok(M.display(s, {kmno4: 1e-4}, 525) < 0.7 * M.display(s, {}, 525));
});
test("dilution keeps the amount of substance and respects the volume", () => {
    const c = M.emptyCuvette(); M.pour(c, {kmno4: 1.2e-3}, 0.5, "kmno4"); M.pour(c, {}, 2.5); near(M.concOf(c).kmno4, 2e-4, 1e-12); near(M.knownConc(c, "kmno4"), 2e-4, 1e-12);
    assert.equal(M.pour(c, {}, 1), 0); assert.equal(M.knownConc(c, "e133"), null); const u = M.emptyCuvette(); M.pour(u, {kmno4: 1e-4}, 1, "unknown"); assert.equal(M.knownConc(u, "kmno4"), null); assert.equal(M.knownConc(M.emptyCuvette(), "e102"), 0);
});
test("calibration with every substance is reachable and gives the unknown within 5 %", () => {
    const sec = M.secrets(() => 0.7);
    for (const id of M.IDS) {
        const l = M.lamMax(id), pts = [0.1, 0.2, 0.3, 0.45].map(f => { const c = M.SUBS[id].stock * f; return [c, M.display({[id]: c}, {}, l)]; }); assert.ok(M.goodLine(pts), id);
        const r = M.regression(pts), c = (M.display({[id]: sec[id]}, {}, l) - r.b) / r.k; near(c / sec[id], 1, 0.03);
    }
    assert.ok(!M.goodLine([[1, 1], [2, 2], [3, 3]])); assert.equal(M.regression([[1, 1]]), null);
    const bent = [0.2, 0.5, 0.8, 1].map(f => { const c = 1.2e-3 * f; return [c, M.display({kmno4: c}, {}, 525)]; }); assert.ok(!M.goodLine(bent), "points above A = 2 spoil the line");
});
test("the green mixture is solved from two wavelengths", () => {
    const m = M.secrets(() => 0.4).mix, [a, b] = M.solveMix(M.display(m, {}, 630), M.display(m, {}, 427), 630, 427); near(a / m.e133, 1, 0.03); near(b / m.e102, 1, 0.03);
});
test("colours: permanganate purple, copper light blue, tartrazine yellow, mixture green, water white", () => {
    const [r, g, b] = M.colorOf({kmno4: 5e-4}); assert.ok(r > g && b > g); const c = M.colorOf({cuso4: 0.25}); assert.ok(c[2] > c[0]); const y = M.colorOf({e102: 5e-5}); assert.ok(y[0] > y[2] && y[1] > y[2]);
    const x = M.colorOf({e133: 6e-6, e102: 4e-5}); assert.ok(x[1] > x[0] && x[1] > x[2]); assert.deepEqual(M.colorOf({}), [255, 255, 255]);
});
