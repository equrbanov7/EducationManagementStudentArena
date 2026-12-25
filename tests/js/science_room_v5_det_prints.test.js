"use strict";
// «Barmaq izi»: istiqamət sahəsi, minusiyalar, xətt sayı, tutuşdurma və yad adamın təsadüfi uyğunluğu.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-prints-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "det_prints_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
/** Puankare indeksi: qapalı dövrə boyunca xətt istiqamətinin dönməsi (π vahidində). */
function index(s, cx, cy, R) { let sum = 0, prev = M.angle(s, cx + R, cy); for (let i = 1; i <= 360; i++) { const a = i * Math.PI / 180, v = M.angle(s, cx + R * Math.cos(a), cy + R * Math.sin(a)); let d = (v - prev) % Math.PI; if (d > Math.PI / 2) d -= Math.PI; if (d < -Math.PI / 2) d += Math.PI; sum += d; prev = v; } return Math.round(sum / Math.PI * 100) / 100; }

test("orientation field: Poincaré index is +1 (half turns) at a core, −1 at a delta, 0 elsewhere", () => {
    for (const type of ["loop", "whorl"]) { const s = M.shape(type, M.rng(5)); assert.equal(s.cores.length, s.deltas.length); for (const c of s.cores) assert.equal(index(s, c.x, c.y, 5), 1); for (const d of s.deltas) assert.equal(index(s, d.x, d.y, 5), -1); assert.equal(index(s, 80, 30, 5), 0); }
    const a = M.shape("arch", M.rng(5)); assert.equal(a.cores.length + a.deltas.length, 0); assert.equal(index(a, 80, 100, 40), 0);
});
test("ridge spacing of a grown print is the filter wavelength", () => {
    const p = M.makePrint(12, "arch"), n = M.ridgeCount(p.f, {x: 80, y: 20}, {x: 80, y: 180}); assert.ok(Math.abs(n - 160 / M.WAVE) <= 2, `${n}`); assert.equal(M.ridgeCount(new Float32Array(M.GW * M.GH).fill(-1), {x: 10, y: 10}, {x: 90, y: 90}), 0);
    assert.deepEqual(M.makePrint(12, "loop").min, M.makePrint(12, "loop").min); assert.ok(M.makePrint(12, "loop").min.every(m => ["end", "fork"].includes(m.t)));
});
test("thinning keeps a bar connected and one pixel wide", () => {
    const b = new Uint8Array(30 * 15); for (let y = 5; y < 10; y++) for (let x = 4; x < 26; x++) b[y * 30 + x] = 1; M.thin(b, 30, 15); for (let x = 9; x < 21; x++) { let n = 0; for (let y = 0; y < 15; y++) n += b[y * 30 + x]; assert.equal(n, 1); }
});
test("alignment: move and back are inverse, true placement matches everything", () => {
    const t = {r: 0.3, x: 7, y: -4}, p = M.back(M.move({x: 33, y: 120}, t), t); assert.ok(Math.hypot(p.x - 33, p.y - 120) < 1e-9); assert.ok(Math.abs(M.lineDiff(0.05, Math.PI - 0.05) - 0.1) < 1e-9);
    const c = M.caseInfo(M.SEEDS[0]), P = M.suspect(c, c.thief), L = M.latent(c, P); assert.equal(M.pairs(L.min, P.min, c.t).length, L.min.length); assert.ok(M.pairs(L.min, P.min, {r: 0, x: 40, y: 0}).length < M.NEED); assert.equal(M.pairs([], P.min, c.t).length, 0);
    assert.equal(M.best(L.min.slice(0, 10), P.min).n, 10);
});
test("every offered case is solvable and no wrong person can reach the threshold at any placement", () => {
    assert.ok(M.SEEDS.length >= 30); const thieves = new Set();
    for (const s of M.SEEDS) { const c = M.caseInfo(s), P = M.suspect(c, c.thief), L = M.latent(c, P); thieves.add(c.thief); assert.ok(M.seedOk(L) && L.cores.length, `seed ${s}`); assert.ok(L.type !== "arch"); assert.ok(M.ridgeCount(L.f, L.cores[0], L.deltas[0]) >= 5); assert.equal(c.types.filter(t => t === L.type).length, 2); for (let i = 0; i < 4; i++) if (i !== c.thief) assert.ok(M.best(L.min, M.suspect(c, i).min).n < M.NEED, `seed ${s}`); }
    assert.equal(thieves.size, 4);
});
test("a small fragment fits many strangers, a larger one almost nobody; task 6 always has an answer", () => {
    for (const s of M.SEEDS.slice(0, 6)) { const c = M.caseInfo(s), L = M.latent(c, M.suspect(c, c.thief)), m = L.min.slice().sort((a, b) => Math.hypot(a.x - L.min[0].x, a.y - L.min[0].y) - Math.hypot(b.x - L.min[0].x, b.y - L.min[0].y)), n = [2, 3, 4, 5, 6, 7, 8].map(k => { let h = 0; for (let i = 0; i < M.BASE; i++) h += M.falseHit(m.slice(0, k), i); return h; });
        assert.ok(n[0] > 100, `${n}`); for (let i = 1; i < n.length; i++) assert.ok(n[i] <= n[i - 1] + 3, `${n}`); assert.ok(n.some(v => v <= 1), `${n}`); }
});
