"use strict";
// Bacadan çıxan tüstü (eco_plume): Pasquill cədvəli, Briggs qalxması, Qauss şleyfi, inversiya, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "plume-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "eco_plume_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≈ ${b}`);

test("Pasquill classes follow sun and wind", () => {
    assert.equal(M.stabilityClass("strong", 1.5), "A");
    assert.equal(M.stabilityClass("night", 1.5), "F");
    for (const u of [1, 3, 6, 12]) assert.equal(M.stabilityClass("overcast", u), "D");
    for (const sky of ["slight", "night"]) assert.equal(M.stabilityClass(sky, 9), "D", "güclü küləkdə neytral");
});

test("Briggs dispersion: class D at 1 km is 76 m × 38 m", () => {
    near(M.sigmaY("D", 1000), 80 / Math.sqrt(1.1), 1e-9); near(M.sigmaZ("D", 1000), 60 / Math.sqrt(2.5), 1e-9);
    const z = M.CLASSES.map(c => M.sigmaZ(c, 1000)); for (let i = 1; i < 6; i++) assert.ok(z[i] < z[i - 1]);
});

test("ground-level centreline equals Q/(π·u·σy·σz)·exp(−H²/2σz²)", () => {
    const c = M.setup({h: 80, sky: "overcast", u: 5}), x = 4000, sy = M.sigmaY("D", x), sz = M.sigmaZ("D", x);
    near(M.ground(c, x), 600e6 / (Math.PI * c.us * sy * sz) * Math.exp(-c.H * c.H / (2 * sz * sz)), 1e-6);
    near(c.H, 80 + c.rise, 1e-9);
});

test("mass is conserved: flux through a cross-section equals Q (with and without a lid)", () => {
    for (const lid of [0, 250]) {
        const c = M.setup({h: 60, sky: "slight", u: 4, lid}); let sum = 0;
        for (let y = -2000; y <= 2000; y += 20) for (let z = 2.5; z < (lid || 1500); z += 5) sum += M.conc(c, 3000, y, z) * 100;
        near(sum * c.us / 1e6 / 600, 1, 0.01, `lid ${lid}`);
    }
});

test("buoyancy flux and neutral rise 21.4·F^0.75/u", () => {
    const F = M.buoyancy(); near(F, 9.81 * 10 * 1 * 132 / 420, 1e-9);
    near(M.finalRise("D", 5, F), 21.425 * Math.pow(F, 0.75) / 5, 1e-9);
    assert.ok(M.finalRise("F", 5, F) < M.finalRise("D", 5, F) * 1.2);
});

test("inversion: traps the plume below, protects the ground when the stack is above it", () => {
    const o = {h: 60, sky: "slight", u: 2.5}, free = M.peak(M.setup(o)).C;
    assert.ok(M.peak(M.setup({...o, lid: 150})).C > 1.5 * free);
    assert.equal(M.peak(M.setup({...o, h: 160, lid: 150})).C, 0);
});

test("tasks are reachable: worst wind is inside the range, minimum stack and the budget design exist", () => {
    const w = M.worstWind({h: 60, sky: "overcast"}); assert.ok(w.u > 2 && w.u < 9);
    assert.ok(M.peak(M.setup({h: 60, sky: "overcast", u: Math.round(w.u * 2) / 2})).C >= 0.99 * w.C);
    const h = M.minStack({sky: "overcast", u: 5}); assert.ok(h > 60 && h < 120);
    assert.ok(M.cityPeak(M.setup({h: h - 1, sky: "overcast", u: 5})).C > M.LIMIT);
    let ok = 0, start = M.audit({h: 60, filter: 0}).some(a => a.C > M.LIMIT);
    for (let a = 30; a <= 200; a += 5) for (let f = 0; f <= 95; f += 1) if (M.cost(a, f) <= 10.5 && M.audit({h: a, filter: f}).every(q => q.C <= M.LIMIT)) ok++;
    assert.ok(start && ok > 0 && ok < 200, `uyğun layihələr: ${ok}`);
});
