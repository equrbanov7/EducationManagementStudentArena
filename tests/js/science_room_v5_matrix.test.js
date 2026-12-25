"use strict";
// Laboratoriya v5 · «Matris və xətti çevrilmə»: modelin məlum qiymətlərlə yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-matrix-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "matrix_model.js"), path.join(tmp, "matrix_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "matrix_model.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("rotation, shear, mirror and projection behave as they should", () => {
    const [x, y] = M.apply(M.rot(90), [1, 0]); near(x, 0, 1e-12); near(y, 1, 1e-12); near(M.det(M.rot(37)), 1, 1e-12); near(M.det(M.shear(1.7)), 1, 1e-12); near(M.det(M.mirror(20)), -1, 1e-12); near(M.det(M.project(30)), 0, 1e-12);
    const P = M.project(30); assert.ok(M.diff(M.mul(P, P), P) < 1e-12); const S = M.mirror(20); assert.ok(M.diff(M.mul(S, S), M.I) < 1e-12);
});
test("det is multiplicative and the order of factors matters", () => { const A = M.rot(45), B = M.shear(1); near(M.det(M.mul(A, B)), M.det(A) * M.det(B), 1e-12); assert.ok(M.diff(M.mul(A, B), M.mul(B, A)) > 0.5); assert.ok(M.diff(M.mul(M.rot(20), M.rot(50)), M.mul(M.rot(50), M.rot(20))) < 1e-12); });
test("eigenvalues of [[2,1],[1,2]] are 3 and 1 along the diagonals", () => {
    const e = M.eigen([2, 1, 1, 2]); near(e.vals[0], 3, 1e-12); near(e.vals[1], 1, 1e-12); near(Math.abs(e.vecs[0][0] / e.vecs[0][1]), 1, 1e-9); assert.ok(e.vecs[0][0] * e.vecs[0][1] > 0 && e.vecs[1][0] * e.vecs[1][1] < 0);
    assert.equal(M.eigenHit([2, 1, 1, 2], [1, 1.02]), 0); assert.equal(M.eigenHit([2, 1, 1, 2], [-1, 1]), 1); assert.equal(M.eigenHit([2, 1, 1, 2], [1, 0]), -1);
});
test("every eigenvector satisfies Av = λv for many matrices", () => { for (let i = 0; i < 400; i++) { const A = [0, 1, 2, 3].map(k => Math.round(Math.sin(i * 7.3 + k * 2.1) * 6) / 2), e = M.eigen(A); if (!e.real) { near(e.re * e.re + e.im * e.im, M.det(A), 1e-9); continue; } e.vecs.forEach((v, j) => { const w = M.apply(A, v); near(Math.hypot(w[0] - e.vals[j] * v[0], w[1] - e.vals[j] * v[1]), 0, 1e-6); }); } });
test("a rotation has no real eigenvector, a shear has a double one, λI has all", () => { assert.equal(M.eigen(M.rot(30)).real, false); assert.ok(M.eigen(M.shear(1)).double); assert.ok(M.eigen([2, 0, 0, 2]).every); });
test("rank and kernel", () => { const A = [1, 2, 0.5, 1]; assert.equal(M.rankOf(A), 1); assert.ok(M.inKernel(A, [2, -1])); assert.ok(!M.inKernel(A, [1, 1])); assert.ok(!M.inKernel(A, [0, 0])); assert.equal(M.rankOf([0, 0, 0, 0]), 0); assert.equal(M.rankOf(M.I), 2); });
test("animation starts at I, ends at A, and a rotation stays a rotation on the way", () => { const A = M.rot(120); assert.deepEqual(M.between(A, 0), M.I); assert.deepEqual(M.between(A, 1), A); near(M.det(M.between(A, 0.5)), 1, 1e-9); assert.ok(M.diff(M.between(A, 0.5), M.rot(60)) < 1e-9); });
test("hidden matrices are allowed, invertible and reachable by 0.1 steps or half steps", () => { for (const A of M.HIDDEN) { assert.ok(M.valid(A)); assert.ok(Math.abs(M.det(A)) > 0.5); A.forEach(v => near(v * 2, Math.round(v * 2), 1e-12)); } assert.ok(!M.valid([1, 2, 3])); assert.ok(!M.valid([1, NaN, 0, 1])); });
