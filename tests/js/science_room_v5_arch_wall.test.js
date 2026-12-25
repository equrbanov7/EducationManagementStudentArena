"use strict";
// Divarın istiliyi: müqavimət, şeh nöqtəsi, Qlazer üsulu, istilik körpüsü və pozulmuş yaddaş.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), {pathToFileURL} = require("node:url");
const SRC = path.join(__dirname, "../../apps/labs/static/labs/science_room/experiments"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "wall-"));
fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
for (const f of fs.readdirSync(SRC)) if (/^arch_wall(_\w+)?\.js$/.test(f)) fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
test.after(() => fs.rmSync(dir, {recursive: true, force: true}));
const load = f => import(pathToFileURL(path.join(dir, f)).href), near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ""} ${a} ≠ ${b}`);
const mk = (M, layers, o = {}) => M.cleanWall({...M.START, ...o, layers}), P = ["plaster", 20], INSIDE = [P, ["wool", 100], ["brick", 380], P], OUTSIDE = [P, ["brick", 380], ["wool", 100], P];

test("R və U əl hesabı ilə eynidir, temperatur düşmələri R-ə mütənasibdir", async () => {
    const M = await load("arch_wall_model.js"), w = M.cleanWall(null), r = M.solve(w); near(r.R, 0.13 + 0.02 / 0.8 + 0.38 / 0.7 + 0.02 / 0.8 + 0.04, 1e-12); near(r.U, 1 / r.R, 1e-12); near(r.temps[0], 20 - 25 * 0.13 / r.R, 1e-9); near(r.temps.at(-1), -5 + 25 * 0.04 / r.R, 1e-9); near(M.tempAt(w, 210), (r.temps[1] + r.temps[2]) / 2, 1e-9);
});
test("şeh nöqtəsi cədvəl dəyərlərinə uyğundur", async () => {
    const M = await load("arch_wall_model.js"); near(M.dewPoint(20, 50), 9.3, 0.1); near(M.dewPoint(22, 60), 13.9, 0.1); near(M.dewPoint(20, 100), 20, 1e-9); near(M.psat(20), 2339, 10); const w = M.cleanWall(null); near(M.tempAt(w, M.dewDepth(w)), M.dewPoint(20, 50), 1e-9);
});
test("Qlazer: izolyasiya içəridə olanda kondensat yığılır, bayırda və buxar pərdəsi ilə quru qalır", async () => {
    const M = await load("arch_wall_model.js"), a = M.solve(mk(M, INSIDE)), b = M.solve(mk(M, OUTSIDE)); near(a.R, b.R, 1e-12); assert.ok(a.inside && !b.inside); near(a.g.spots[0].x, 120, 1e-9); assert.ok(!M.solve(mk(M, [P, ["film", 1], ...INSIDE.slice(1)])).inside);
    // kondensat sürəti axınların fərqinin birbaşa hesabı ilə
    const w = mk(M, INSIDE), t = M.temps(w), ps = M.psat(t[2]), pi = M.psat(20) * 0.5, pe = M.psat(-5) * 0.8, g = 2e-10 * ((pi - ps) / 0.4 - (ps - pe) / 4.1) * 8.64e7; near(a.g.rate, g, 0.02 * g);
});
test("havadakı təzyiq heç yerdə doymanı keçmir və otaqdan küçəyə azalır", async () => {
    const M = await load("arch_wall_model.js"), K = Object.keys(M.MATERIALS); for (let i = 0; i < 300; i++) { const w = mk(M, [0, 1, 2, 3].map(k => [K[(i * 7 + k * 5 + (i >> 3) * k) % 8], 20 + (i * 30 + k * 50) % 200]), {rh: 30 + i % 60, te: -20 + i % 25}), n = M.solve(w).g.nodes; n.forEach((q, k) => { assert.ok(q.p <= q.ps + 1e-6 && Number.isFinite(q.p)); if (k && !M.solve(w).surface) assert.ok(q.p <= n[k - 1].p + 1e-6); }); }
});
test("döşəmə plitəsi soyuq körpüdür, onu yalnız bayırdakı izolyasiya bağlayır", async () => {
    const M = await load("arch_wall_model.js"), o = {slab: true, rh: 65}, a = M.solve(mk(M, INSIDE, o)), b = M.solve(mk(M, OUTSIDE, o)); assert.ok(a.slabWet && !b.slabWet && b.tb > a.tb + 5); assert.ok(a.U > M.solve(mk(M, INSIDE, {rh: 65})).U * 1.3); near(b.U, b.U0, 0.02);
});
test("izolyasiya qalınlaşdıqca U azalır, qənaət getdikcə kiçilir", async () => {
    const M = await load("arch_wall_model.js"), u = [50, 100, 150, 200].map(d => M.solve(mk(M, [P, ["brick", 250], ["wool", d]])).U); for (let i = 1; i < 4; i++) assert.ok(u[i] < u[i - 1]); assert.ok(u[0] - u[1] > u[1] - u[2] && u[1] - u[2] > u[2] - u[3]);
    const r = M.solve(M.cleanWall(null)); near(r.year, r.U * 1800 * 24 / 1000, 1e-9); near(r.gas, r.year * 100 / 0.9 / 9.3, 1e-9);
});
test("qış sınağı: başlanğıc divar keçmir, həll var", async () => {
    const M = await load("arch_wall_model.js"), o = {ti: 22, te: -15, rh: 55, slab: true}; assert.ok(!M.isExam(M.cleanWall(null)) && M.examFaults(mk(M, M.START.layers, o)).length >= 2); const good = mk(M, [P, ["brick", 200], ["foam", 150], P], o); assert.ok(M.isExam(good)); assert.deepEqual(M.examFaults(good), []); assert.ok(M.examFaults(mk(M, [P, ["foam", 150], ["brick", 200], P], o)).length > 0);
});
test("pozulmuş yaddaş divarı sındırmır, açılışda tapşırıq bağlanmır", async () => {
    const M = await load("arch_wall_model.js"); for (const bad of [null, 3, "x", {layers: [["__proto__", 5], 7, ["brick", "a"]]}, {layers: Array(30).fill(["brick", 9999]), rh: NaN, te: 1e9}]) { const w = M.cleanWall(bad), r = M.solve(w); assert.ok(r.mm <= M.MAX_MM && Number.isFinite(r.U) && w.layers.length); }
    const E = (await load("arch_wall.js")).default, any = () => new Proxy(function () {}, {get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === "rows" ? () => [] : any()), apply: () => any(), set: () => true}), done = [];
    const fx = {clamp: (v, a, b) => Math.max(a, Math.min(b, v)), createParticles: () => ({emit() {}, clear() {}})}, base = {side: any(), bottom: any(), changed() {}, toast() {}, hint() {}, announce() {}, complete: id => done.push(id), kit: {draw: any(), fx, fmt: String}, stage: {W: 1200, H: 720, time: 0, on() {}, add: o => o}};
    for (const saved of [undefined, null, "zzz", {w: 4, log: [1, null, {layers: "q"}, {layers: [1]}], rows: 7, sel: 99, probe: -5}]) { const m = E.mount({...base, saved}); assert.ok(JSON.stringify(m.save()).length < 60000); m.reset(); m.destroy(); } assert.deepEqual(done, []);
    const m = E.mount({...base, saved: {w: mk(M, OUTSIDE, {rh: 61}), sel: 2, solved: true, probe: 300}}), s = m.save(); assert.equal(s.w.rh, 61); assert.equal(s.w.layers[2][0], "wool"); assert.equal(s.solved, true); assert.equal(s.probe, 300);
});
