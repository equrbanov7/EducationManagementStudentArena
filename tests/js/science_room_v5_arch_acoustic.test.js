"use strict";
// Zalın akustikası: modelin fiziki yoxlamaları və pozulmuş yaddaşla açılma.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), {pathToFileURL} = require("node:url");
const SRC = path.join(__dirname, "../../apps/labs/static/labs/science_room/experiments"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "acoustic-"));
fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
for (const f of fs.readdirSync(SRC)) if (/^arch_acoustic(_\w+)?\.js$/.test(f)) fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
test.after(() => fs.rmSync(dir, {recursive: true, force: true}));
const load = f => import(pathToFileURL(path.join(dir, f)).href), near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≠ ${b}`);

test("Sebin və Eyrinq: əl hesabı ilə üst-üstə düşür, Eyrinq həmişə qısadır", async () => {
    const M = await load("arch_acoustic_model.js"), h = M.DEFAULT, s = M.surfaces(h), b = 3, V = M.volume(h);
    const A = s.ceiling * 0.03 + s.side * 0.03 + s.back * 0.03 + s.front * 0.09 + s.seats * 0.39 + s.floor * 0.07; near(M.reverb(h, b).sabine, 0.161 * V / (A + 0.0043 * V), 1e-9);
    for (const side of Object.keys(M.MATERIALS)) for (let i = 0; i < 6; i++) { const r = M.reverb({...h, side}, i); assert.ok(r.eyring < r.sabine && r.eyring > 0.1); }
    const weak = M.reverb({...h, side: "concrete", ceiling: "concrete", back: "concrete", front: "concrete"}, 0); assert.ok(weak.sabine / weak.eyring < 1.06);
});
test("daha çox udma və tamaşaçı T₆₀-ı azaldır, həcm artırır", async () => {
    const M = await load("arch_acoustic_model.js"), D = M.DEFAULT; let last = 99;
    for (let p = 0; p <= 100; p += 10) { const t = M.T60({...D, people: p}); assert.ok(t < last); last = t; }
    assert.ok(M.T60({...D, side: "panel"}) < M.T60({...D, side: "wood"})); assert.ok(M.T60({...D, H: 14}) > M.T60({...D, H: 8}));
});
test("əkslər güzgü qanununa tabedir və gecikmə yol fərqinə bərabərdir", async () => {
    const M = await load("arch_acoustic_model.js"), h = M.DEFAULT, l = M.reflections(h), d = l[0]; assert.equal(d.walls.length, 0); assert.equal(d.dt, 0);
    const c = l.find(q => q.walls.join() === "ceiling"), [s, p, r] = c.pts; near((p.x - s.x) / (p.y - s.y), (r.x - p.x) / (p.y - r.y), 1e-6, "bucaq"); near(c.dt * M.C, Math.hypot(p.x - s.x, p.y - s.y) + Math.hypot(r.x - p.x, r.y - p.y) - d.dist, 1e-9);
    for (const q of l) { let len = 0; for (let i = 1; i < q.pts.length; i++) len += Math.hypot(q.pts[i].x - q.pts[i - 1].x, q.pts[i].y - q.pts[i - 1].y); if (!q.walls.includes("side")) near(len, q.dist, 1e-6, q.walls.join()); assert.ok(q.dt >= 0); }
});
test("çökük divar fokuslayır, səpici zəiflədir, düz divara nisbət sıfırdır", async () => {
    const M = await load("arch_acoustic_model.js"), h = M.cleanHall({...M.DEFAULT, shape: "concave", rx: 21}); near(M.backWall({...h, shape: "flat"}).gain, 0, 1e-9); near(M.backWall({...h, shape: "diffuse"}).gain, 10 * Math.log10(0.25), 1e-6);
    assert.ok(M.backWall(h).gain >= 6 && M.echo(h).dt > 0.05); assert.equal(M.echo({...h, shape: "diffuse"}), null);
});
test("şüa zaldan çıxmır və enerji itirir", async () => {
    const M = await load("arch_acoustic_model.js"); for (const shape of ["flat", "concave", "diffuse"]) for (let i = 0; i < 120; i++) { const h = {...M.DEFAULT, shape}, r = M.trace(h, i / 120 * 6.2832 + 0.01, 12); r.forEach((p, k) => { assert.ok(p.x > -0.01 && p.x < h.L + 0.01 && p.y > -0.01 && p.y < h.H + 0.01, `${shape} ${i} ${p.x} ${p.y}`); if (k) assert.ok(p.e < r[k - 1].e); }); }
});
test("sönmə əyrisi və impuls hesablanmış müddətə uyğundur", async () => {
    const M = await load("arch_acoustic_model.js"), h = {...M.DEFAULT, side: "wood", people: 100}, T = M.T60(h), pts = M.decayCurve(h, 3).filter(([, d]) => d < -5 && d > -35), n = pts.length, sx = pts.reduce((a, p) => a + p[0], 0), sy = pts.reduce((a, p) => a + p[1], 0), sxy = pts.reduce((a, p) => a + p[0] * p[1], 0), sxx = pts.reduce((a, p) => a + p[0] ** 2, 0);
    near(-60 / ((n * sxy - sx * sy) / (n * sxx - sx * sx)), T, 0.05 * T); const x = M.impulse(h, 8000), e = (a, b) => { let s = 0; for (let i = Math.round(a * 8000); i < b * 8000; i++) s += x[i] ** 2; return s; }; assert.ok(x.every(v => Math.abs(v) <= 1)); assert.ok(e(0, 0.2) > 20 * e(1, 1.2)); assert.deepEqual([...M.impulse(h, 8000)].slice(0, 50), [...x].slice(0, 50));
});
test("başlanğıc heç bir hədəfə çatmır, hədəflər isə əldə olunandır", async () => {
    const M = await load("arch_acoustic_model.js"), D = M.DEFAULT, L = {...D, people: 100, side: "panel"}, C = {...L, side: "wood"}; assert.ok(!M.isLecture(D) && !M.isConcert(D) && !M.echo(D)); assert.ok(M.isLecture(L) && M.isConcert(C) && M.oneSurface(L, C) && !M.oneSurface(L, {...C, back: "glass"}));
});
test("pozulmuş yaddaş zalı sındırmır", async () => {
    const M = await load("arch_acoustic_model.js"); for (const bad of [null, 5, "x", [], {L: "a", H: NaN, side: "__proto__", shape: 7, rx: 1e9, sx: -4}]) { const h = M.cleanHall(bad); assert.ok(Number.isFinite(M.T60(h)) && M.reflections(h).length > 3); }
    const E = (await load("arch_acoustic.js")).default, any = () => new Proxy(function () {}, {get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === "rows" ? () => [] : any()), apply: () => any(), set: () => true}), done = [];
    const fx = {clamp: (v, a, b) => Math.max(a, Math.min(b, v)), createParticles: () => ({emit() {}, clear() {}})}, base = {side: any(), bottom: any(), changed() {}, toast() {}, hint() {}, announce() {}, complete: id => done.push(id), kit: {draw: any(), fx, fmt: String}, stage: {W: 1200, H: 720, time: 0, on() {}, add: o => o}};
    for (const saved of [undefined, null, "zzz", {h: 4, log: [1, null, {h: "q"}], rows: 7, line: "n", surf: "constructor"}]) { const m = E.mount({...base, saved}); assert.ok(JSON.stringify(m.save()).length < 60000); m.reset(); m.onPause?.(true); m.destroy(); } assert.deepEqual(done, []);
});
