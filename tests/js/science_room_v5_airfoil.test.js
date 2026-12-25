"use strict";
// Aerodinamik boru (airfoil): Jukovski axını, Kutta, Cl–α meyli, qopma, qüvvələr, uçuş və jurnal tapşırıqları.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let A;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "foil-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(EXP, "airfoil_model.js"), path.join(tmp, "airfoil_model.js"));
    A = await import(pathToFileURL(path.join(tmp, "airfoil_model.js")).href);
});
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≈ ${b}`);
const row = (t, f, v, a, c = 0.3) => { const k = A.forces(A.section(t, f), {alpha: a, v, c}); return {t, f, v, c, a, L: k.L, D: k.D}; };

test("section geometry: requested thickness and camber, unit chord, pivot at quarter chord", () => {
    for (const [t, f] of [[12, 0], [18, 3], [6, 2]]) {
        const s = A.section(t, f), xs = s.outline.map(p => p[0]), ys = s.outline.map(p => p[1]);
        near(Math.min(...xs), -0.25, 0.002); near(Math.max(...xs), 0.75, 0.002);
        if (!f) near((Math.max(...ys) - Math.min(...ys)) * 100, t, 0.6, "qalınlıq");
    }
});

test("lift: symmetric profile gives zero at 0°, slope is close to 2π per radian, camber shifts zero lift", () => {
    const s = A.section(12, 0), cl = a => A.coefficients(s, a, 6e5).cl;
    near(cl(0), 0, 1e-9); near(cl(-5), -cl(5), 1e-9);
    const slope = (cl(4) - cl(0)) / (4 * Math.PI / 180);
    assert.ok(slope > 5.6 && slope < 6.8, String(slope));
    const c = A.section(12, 4); near(A.zeroLift(c), -4.2, 0.4); near(A.coefficients(c, A.zeroLift(c), 6e5).cl, 0, 1e-9);
});

test("stall: Cl peaks at a plausible angle and falls, drag jumps; thin sections stall earlier", () => {
    const peak = (t, f) => { const s = A.section(t, f); let b = [0, -9]; for (let a = 0; a <= 22; a += 0.25) { const c = A.coefficients(s, a, 1e6).cl; if (c > b[1]) b = [a, c]; } return b; };
    const [a12, c12] = peak(12, 0);
    assert.ok(a12 > 11 && a12 < 16 && c12 > 1.1 && c12 < 1.6, `${a12} ${c12}`);
    assert.ok(peak(6, 0)[0] < a12 - 2); assert.ok(peak(12, 4)[1] > c12);
    const s = A.section(12, 0);
    assert.ok(A.coefficients(s, 18, 1e6).cl < 0.85 * c12);
    assert.ok(A.coefficients(s, 18, 1e6).cd > 8 * A.coefficients(s, 5, 1e6).cd);
});

test("flow field: uniform far away, tangent to the surface, circulation equals Cl/2 (Kutta–Joukowski)", () => {
    const s = A.section(12, 4);
    for (const a of [-3, 6, 18]) {
        const k = A.coefficients(s, a, 6e5), F = A.flow(s, a, k);
        const far = F.at(-400, 300); near(far.u, 1, 0.01); near(far.v, 0, 0.01);
        let C = 0; const N = 720;
        for (let i = 0; i < N; i++) { const th = i / N * 2 * Math.PI, q = F.at(3 * Math.cos(th), 3 * Math.sin(th)); C += (q.u * Math.sin(th) - q.v * Math.cos(th)) * 3 * 2 * Math.PI / N; }
        near(2 * C, k.cl, 0.01, `α = ${a}`);
        for (const p of F.surface) assert.ok(Number.isFinite(p.cp) && p.cp <= 1);
    }
    const k = A.coefficients(s, 4, 6e5), F = A.flow(s, 4, k), q = F.at(F.surface[8].x + F.surface[8].nx * 0.004, F.surface[8].y + F.surface[8].ny * 0.004);
    assert.ok(Math.abs(q.u * F.surface[8].nx + q.v * F.surface[8].ny) < 0.08 * Math.hypot(q.u, q.v));
});

test("surface pressure adds up to the lift; the upper smoke arrives first", () => {
    const s = A.section(12, 4), k = A.coefficients(s, 4, 6e5), F = A.flow(s, 4, k), n = F.surface.length;
    let L = 0;
    F.surface.forEach((p, i) => { const a = F.surface[(i + 1) % n], b = F.surface[(i + n - 1) % n]; L -= p.cp * p.ny * Math.hypot(a.x - b.x, a.y - b.y) / 2; });
    near(L, k.cl, 0.12);
    const up = F.line(-1.5, 0.05, 2, 0.03), low = F.line(-1.5, -0.45, 2, 0.03);
    assert.ok(up.length < low.length, "yuxarıdakı tüstü tez çatır");
});

test("streamlines stay finite and outside the wing for every setting", () => {
    for (const [t, f] of [[6, 0], [20, 6], [12, 4]]) for (let a = -8; a <= 22; a += 6) {
        const s = A.section(t, f), F = A.flow(s, a, A.coefficients(s, a, 6e5));
        for (let y = -0.8; y <= 0.8; y += 0.2) { const l = F.line(-1.3, y, 2, 0.035); assert.ok(l.every(Number.isFinite)); for (let i = 0; i < l.length; i += 2) assert.ok(!F.at(l[i], l[i + 1]).inside, `${t} ${f} ${a} ${y}`); }
    }
});

test("forces in newtons and take-off speed follow from the coefficients", () => {
    const r = row(12, 4, 30, 4), r2 = row(12, 4, 60, 4), cl = A.coefficients(A.section(12, 4), 4, A.reynolds(30, 0.3)).cl;
    near(r.L, cl * 0.5 * 1.225 * 900 * 0.15, 0.01); near(r2.L / r.L, 4, 0.05);
    const p = A.flight(A.section(12, 4), {alpha: 10, v: 30, m: 900});
    near(A.flight(A.section(12, 4), {alpha: 10, v: p.vTake, m: 900}).L, 8829, 60);
    assert.equal(A.flight(A.section(12, 0), {alpha: -2, v: 30, m: 900}).vTake, Infinity);
});

test("journal tasks need real measurements", () => {
    assert.deepEqual(A.checkRows([]), []);
    assert.deepEqual(A.checkRows([row(12, 0, 30, 0)]), [], "simmetrik profil sayılmır");
    assert.deepEqual(A.checkRows([row(12, 4, 30, -4)]), ["zero"]);
    assert.deepEqual(A.checkRows([-3, 0, 3, 6].map(a => row(12, 0, 30, a))), ["slope"]);
    assert.deepEqual(A.checkRows([row(12, 0, 20, 5), row(12, 0, 40, 5)]), ["square"]);
    assert.deepEqual(A.checkRows([row(12, 0, 30, 13), row(12, 0, 30, 18)]), ["stall"]);
    const best = A.bestRatio(A.section(12, 0), A.reynolds(30, 0.3)).alpha;
    assert.ok(A.checkRows([5, 7, Math.round(best), 11, 13].map(a => row(12, 0, 30, a))).includes("ratio"));
    assert.ok(!A.checkRows([1, 2, 3, 4, 5].map(a => row(12, 0, 30, a))).includes("ratio"));
    near(A.fitSlope([-4, 0, 4].map(a => row(12, 4, 30, a))).zero, -4.2, 0.4);
    let ok = false;
    for (let a = 5; a < 18; a += 0.5) if (A.flight(A.section(14, 5), {alpha: a, v: 27, m: 900}).L > 8829) ok = true;
    assert.ok(ok, "900 kq 28 m/s-dən aşağı sürətlə qalxa bilir");
});
