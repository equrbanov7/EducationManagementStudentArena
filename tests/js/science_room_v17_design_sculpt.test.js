"use strict";
// Dizayn · «Heykəl düzəltmə» (design_sculpt): şəbəkə, fırçalar, çarx, ölçmələr, sıxlaşdırılmış saxlama və altı tapşırıq.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOT, ROOM} = require("./science_room_helper");
let G, H, M, tmp;
const load = f => import(pathToFileURL(path.join(tmp, f)).href);
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sculpt-")); fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const d of ["kit", "experiments"]) { fs.mkdirSync(path.join(tmp, d)); for (const f of fs.readdirSync(path.join(ROOM, d))) if (f.endsWith(".js") && (d === "kit" || /^design_(sculpt|ui)/.test(f))) fs.copyFileSync(path.join(ROOM, d, f), path.join(tmp, d, f)); }
    fs.copyFileSync(path.join(ROOT, "apps/labs/static/labs/vendor/three/three.module.min.js"), path.join(tmp, "three.js"));
    G = await load("experiments/design_sculpt_mesh.js"); H = await load("experiments/design_sculpt_shapes.js"); M = await load("experiments/design_sculpt_model.js");
});
const near = (a, b, e, msg = "") => assert.ok(Math.abs(a - b) <= e, `${msg} ${a} ≠ ${b}`);
const clay = (kind, l = 5) => G.createClay(l, kind, H.startShape(kind, l)), V0 = S => M.measure({...S, pos: S.start}).V;
const from = (a, y) => [[Math.sin(a) * 8, y, Math.cos(a) * 8], [-Math.sin(a), 0, -Math.cos(a)]];
const stroke = (S, mirror, fn) => { G.beginStroke(S, {mirror}); fn(); return G.endStroke(S); };
const at = (S, tool, a, y, {R = 0.3, power = 0.8, mirror = false, times = 1} = {}) => { for (let i = 0; i < times; i++) { const h = G.raycast(S, ...from(a, y)); if (h) G.dab(S, tool, h.p, h.n, R, power, {mirror}); } };
const judge = (S, iou = null) => M.judge(S, M.measure(S), {iou, V0: V0(S)});

test("mesh is closed, mirror-paired and keeps coarse vertices", () => {
    const T = G.topo(4), C = G.topo(3); assert.equal(T.n, 10 * 4 ** 4 + 2); assert.equal(T.faces.length / 3, 20 * 4 ** 4); assert.equal(T.n - T.ne + T.faces.length / 3, 2);
    for (let v = 0; v < T.n; v++) { assert.equal(T.mirror[T.mirror[v]], v); assert.equal(T.dir[T.mirror[v] * 3], -T.dir[v * 3] + 0); }
    for (let i = 0; i < C.dir.length; i++) assert.equal(C.dir[i], T.dir[i]);
});
test("volume, centre of mass and tipping angle match exact solids", () => {
    const ball = Float32Array.from(G.topo(5).dir, (v, i) => v * 0.5 + (i % 3 === 1 ? 2 : i % 3 === 0 ? 0.25 : 0)), s = M.solid(ball, G.topo(5).faces);
    near(s.V, 4 / 3 * Math.PI * 0.125, 0.001); near(s.A, Math.PI, 0.005); near(s.com[0], 0.25, 1e-3); near(s.com[1], 2, 1e-3);
    // silindr: r = 0,5, h = 1 → aşma bucağı 45°
    const c = Float32Array.from(H.lathe(5, [[0, 0], [0.25, 0], [0.5, 0], [0.5, 0.02], [0.5, 0.5], [0.5, 0.98], [0.5, 1], [0.25, 1], [0, 1]])), m = M.measure(G.createClay(5, "x", c));
    near(m.V, Math.PI / 4, 0.02); near(m.tip, 45, 1.5); near(m.height, 20, 0.5); assert.ok(m.stable);
    assert.ok(M.margin([[0, 0], [1, 0], [1, 1], [0, 1]], 2, 0.5) < 0); near(M.margin(M.hull([[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]]), 0.5, 0.25), 0.25, 1e-9);
});
test("tools push the right way, touch only the brush area, mirror stays exact, undo restores", () => {
    const S = clay("sphere"), a0 = Float32Array.from(S.pos), v0 = M.measure(S).V;
    stroke(S, true, () => at(S, "add", 0.9, 1, {mirror: true, times: 4})); const v1 = M.measure(S).V; assert.ok(v1 > v0); assert.ok(M.symmetry(S) > 99.9);
    const h = G.raycast(S, ...from(0.9, 1)); let far = 0; for (let o = 0; o < a0.length; o += 3) { const d = s => Math.hypot(a0[o] * s - h.p[0], a0[o + 1] - h.p[1], a0[o + 2] - h.p[2]); if (Math.min(d(1), d(-1)) > 0.7 && (a0[o] !== S.pos[o] || a0[o + 1] !== S.pos[o + 1])) far++; } assert.equal(far, 0);
    stroke(S, false, () => at(S, "carve", 2.5, 1, {times: 4})); assert.ok(M.measure(S).V < v1); assert.ok(M.symmetry(S) < 99.9);
    stroke(S, false, () => at(S, "knife", 0, 1, {times: 6})); stroke(S, false, () => at(S, "pinch", 1.6, 1, {times: 3})); const last = Float32Array.from(S.pos);
    for (let i = 0; i < 4; i++) assert.ok(G.undo(S)); assert.deepEqual(S.pos, a0); assert.equal(G.undo(S), false); while (G.redo(S)); assert.deepEqual(S.pos, last);
    const nor = Float32Array.from(S.nor); G.refresh(S); for (let i = 0; i < nor.length; i++) near(nor[i], S.nor[i], 1e-6, "yerli normal");
    G.beginStroke(S); at(S, "add", 0, 1); G.cancelStroke(S); assert.deepEqual(S.pos, last);
    G.setShape(S, "vase", H.startShape("vase", 5)); assert.equal(S.kind, "vase"); G.undo(S); assert.equal(S.kind, "sphere"); assert.deepEqual(S.pos, last);
});
test("history stays inside its memory limit", () => {
    const S = clay("sphere"), v = H.startShape("vase", 5), s = S.start; for (let i = 0; i < 70; i++) G.setShape(S, i % 2 ? "sphere" : "vase", i % 2 ? s : v);
    assert.ok(S.bytes <= G.HIST_BYTES && S.past.length <= G.HIST_STEPS && S.past.length > 5); near(S.bytes, S.past.reduce((a, e) => a + e.bytes, 0), 0);
});
test("the wheel keeps volume when stretching and pulls the ring to the finger", () => {
    const S = clay("vase"), v = M.measure(S).V; G.wheelStretch(S, 1.2); near(M.measure(S).V / v, 1, 0.01);
    for (let i = 0; i < 20; i++) G.wheelDab(S, 1, 0.5, 0.3, 0.5); near(G.profile(S).at(1), 0.5, 0.05);
});
test("saving: exact enough, small on both meshes, bounded even for noise, damaged data is refused", () => {
    for (const l of [5, 6]) {
        const S = clay("bust", l); assert.equal(M.encode(S).d, "");
        stroke(S, false, () => { for (let i = 0; i < 260; i++) at(S, ["add", "carve", "knife", "smooth"][i % 4], i * 0.37, 0.2 + (i * 0.61) % 2.1, {R: 0.16 + (i % 5) * 0.06}); });
        const e = M.encode(S), back = M.decode(JSON.parse(JSON.stringify(e)), S.start); assert.ok(e.d.length <= 48000, String(e.d.length)); let worst = 0; for (let i = 0; i < back.length; i++) worst = Math.max(worst, Math.abs(back[i] - S.pos[i])); assert.ok(worst < 0.002, `${l}: ${worst}`);
    }
    const S = clay("sphere", 6); let s = 1; for (let i = 0; i < S.pos.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; S.pos[i] += (s / 4294967296 - 0.5) * 0.3; }
    const e = M.encode(S); assert.ok(e.d.length <= 48000); assert.ok(M.decode(e, S.start));
    for (const bad of [null, {}, {l: 6, q: 0, d: 5}, {l: 9, q: 0, d: "AA"}, {l: 5, q: 0, d: "AAAA"}]) assert.equal(M.decode(bad, S.start), null);
    const u = Uint8Array.from([1, 2, 255, 0, 7]); assert.deepEqual(M.fromB64(M.toB64(u)), u);
});
test("no start shape solves anything; every start is stable and centred", () => {
    const amph = H.targetShape("amphora", 5);
    for (const k of Object.keys(H.STARTS)) { const S = clay(k), m = M.measure(S), iou = M.overlap(M.views(S), M.views(S, amph)); assert.deepEqual(judge(S, iou), [], k); assert.ok(iou < 75); assert.ok(m.tip > 8, k); assert.ok(m.reach < 1); assert.ok(m.litres > 3 && m.litres < 40); assert.ok(M.finishBlock("Ad qoyuldu", M.changed(S), m)); }
});
test("mirror task: two-sided strokes solve it, one-sided strokes do not", () => {
    const go = mirror => { const S = clay("bust"); for (let i = 0; i < 6; i++) stroke(S, mirror, () => at(S, i % 2 ? "carve" : "add", 0.5 + i * 0.35, 0.5 + i * 0.3, {R: 0.4, power: 1, mirror, times: 5})); return judge(S); };
    assert.ok(go(true).includes("guzgu-forma")); assert.ok(!go(false).includes("guzgu-forma"));
});
test("amphora task is reachable on the wheel from the sphere", () => {
    const amph = H.targetShape("amphora", 5), prof = G.profile(G.createClay(5, "x", amph)), S = clay("sphere"), goal = M.views(S, amph); G.wheelStretch(S, 2.7 / G.profile(S).top);
    for (let k = 0; k < 3; k++) for (let y = 0.05; y < 2.65; y += 0.09) for (let j = 0; j < 3; j++) G.wheelDab(S, y, prof.at(y), 0.2, 0.5);
    const iou = M.overlap(M.views(S), goal); assert.ok(iou >= M.NEED.iou, String(iou)); assert.ok(judge(S, iou).includes("amfora-siluet")); assert.ok(!judge(S, null).includes("amfora-siluet"));
});
test("balance task: a branch to one side with a wide base", () => {
    const S = clay("ram"), pull = (a, y, dx, R) => stroke(S, false, () => { const h = G.raycast(S, ...from(a, y)), g = G.beginGrab(S, h.p, h.n, R, false); G.moveGrab(S, g, dx, 0, 0); G.endGrab(S, g); });
    pull(Math.PI / 2, 1, 0.5, 0.5); pull(Math.PI / 2, 1, 0.4, 0.4); const m = M.measure(S); assert.ok(judge(S).includes("agirliq-dayaq"), JSON.stringify([m.reach, m.tip]));
    const B = clay("sphere"); for (let i = 0; i < 4; i++) { const h = G.raycast(B, ...from(Math.PI / 2, 1.2)), g = G.beginGrab(B, h.p, h.n, 1.1, false); G.moveGrab(B, g, 0.4, 0, 0); G.endGrab(B, g); } const n = M.measure(B); assert.ok(n.reach > 12 && n.tip < 12, `${n.reach} ${n.tip}`); assert.ok(!judge(B).includes("agirliq-dayaq"));
});
test("smoothing task: the smooth brush gets there without melting the form", () => {
    for (const [k, l] of [["sphere", 5], ["bust", 6], ["vase", 5]]) { const S = clay(k, l); for (let n = 0; n < 4 && !judge(S).includes("hamar-seth"); n++) stroke(S, false, () => { for (let y = 0.05; y < 2.4; y += 0.27) for (let a = 0; a < 6.28; a += 0.4) at(S, "smooth", a, y, {R: 0.45}); }); assert.ok(judge(S).includes("hamar-seth"), `${k} ${M.smoothness(S)} ${M.measure(S).V / V0(S)}`); }
});
test("mass task: litres × density, clay and wrong numbers are refused", () => {
    const m = M.measure(clay("bust")), want = m.litres * 8.8; near(M.mass(m, "bronze"), want, 1e-9); assert.ok(M.hollow(m, "bronze") < want / 2);
    assert.ok(M.guess(want.toFixed(1).replace(".", ","), m, "bronze").ok); assert.ok(!M.guess(String(want * 1.1), m, "bronze").ok); assert.ok(!M.guess(String(m.litres * 1.9), m, "clay").ok); assert.ok(!M.guess("abc", m, "wood").ok);
});

// ── tam təcrübə: əsl three.js riyaziyyatı, saxta WebGL ─────────────────────
async function mount(width, saved = null) {
    const dom = new JSDOM('<!doctype html><body><div id="v"></div><div id="s"></div><div id="b"></div></body>'), w = dom.window;
    Object.assign(global, {window: w, document: w.document, innerWidth: width, ResizeObserver: class { observe() {} disconnect() {} }}); let q = []; global.requestAnimationFrame = f => q.push(f); global.cancelAnimationFrame = () => { q = []; }; w.requestAnimationFrame = global.requestAnimationFrame; w.innerWidth = width;
    const g = new Proxy({}, {get: (t, k) => (k in t ? t[k] : k === "measureText" ? s => ({width: String(s).length * 7}) : /^create(L|R)/.test(String(k)) ? () => ({addColorStop() {}}) : k === "createImageData" ? (a, b) => ({data: new Uint8ClampedArray(a * b * 4)}) : () => {}), set: (t, k, v) => { t[k] = v; return true; }});
    w.HTMLCanvasElement.prototype.getContext = () => g; w.HTMLCanvasElement.prototype.setPointerCapture = () => {}; w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: W, height: Hh});
    const W = width < 700 ? 370 : 1000, Hh = width < 700 ? 444 : 600, host = w.document.getElementById("v"); Object.defineProperties(host, {clientWidth: {value: W}, clientHeight: {value: Hh}});
    const real = await load("three.js"), log = {render: 0, dispose: 0}, THREE = {...real, WebGLRenderer: class { constructor() { this.shadowMap = {}; } setPixelRatio() {} setSize() {} render() { log.render++; } dispose() { log.dispose++; } }, PMREMGenerator: class { fromScene() { return {texture: new real.Texture(), dispose() {}}; } dispose() {} }};
    const {kit} = await load("kit/index.js"), meta = (await load("experiments/design_sculpt.js")).default, done = [], toasts = [];
    const inst = meta.mount({kit, THREE, viewport: host, time: {paused: false, scale: 1}, side: kit.createPanel(w.document.getElementById("s")), bottom: kit.createPanel(w.document.getElementById("b")), saved, changed() {}, toast: t => toasts.push(t), announce() {}, complete: t => done.push(t), sound: {play() {}}});
    let now = 0; const run = n => { for (let i = 0; i < n; i++) { const c = q; q = []; now += 16; c.forEach(f => f(now)); } }, C = host.querySelector("canvas"), fire = (type, x, y, o = {}) => { const e = new w.Event(type, {bubbles: true, cancelable: true}); Object.assign(e, {clientX: x, clientY: y, pointerId: 1, pointerType: "touch", button: 0, ...o}); C.dispatchEvent(e); run(2); };
    const btn = t => [...w.document.querySelectorAll("button")].find(b => b.textContent.trim() === t);
    return {inst, meta, done, toasts, run, fire, btn, W, Hh, host, w, log, pending: () => q.length};
}
for (const width of [1440, 390]) test(`the experiment mounts, sculpts, saves and cleans up at ${width}px`, async () => {
    const L = await mount(width); L.run(90); assert.equal(L.pending(), 0, "dayananda kadr çəkilmir"); assert.deepEqual(L.done, []); assert.equal(typeof L.inst.picture, "function"); const pic = L.inst.picture(); assert.equal(pic.width, 1600); assert.equal(pic.tagName, "CANVAS");
    const x = L.W * 0.5, y = L.Hh * 0.45, clean = JSON.stringify(L.inst.save().shape); L.fire("pointerdown", x, y); for (let i = 1; i < 8; i++) L.fire("pointermove", x + i * 4, y + i * 2); L.fire("pointerup", x + 30, y + 14); assert.notEqual(JSON.stringify(L.inst.save().shape), clean, "cizgi formanı dəyişir");
    const one = JSON.stringify(L.inst.save().shape); L.fire("pointerdown", x, y); L.fire("pointermove", x + 6, y); L.fire("pointerdown", x + 60, y, {pointerId: 2}); L.fire("pointermove", x + 90, y, {pointerId: 2}); L.fire("pointerup", x, y); L.fire("pointerup", x + 90, y, {pointerId: 2}); assert.equal(JSON.stringify(L.inst.save().shape), one, "iki barmaq yonmur"); assert.ok(L.inst.save().cam[2] < 1);
    const cam = L.inst.save().cam[0]; L.fire("pointerdown", L.W - 12, L.Hh * 0.55); L.fire("pointermove", L.W - 60, L.Hh * 0.55); L.fire("pointerup", L.W - 60, L.Hh * 0.55); assert.notEqual(L.inst.save().cam[0], cam, "boş yer baxışı döndərir"); assert.equal(JSON.stringify(L.inst.save().shape), one);
    for (const t of ["Kürə", "Vaza", "Qoç özəyi", "Amfora gövdəsi", "Bürünc", "Geri al", "Yandan", "Ölçməni yaz", "Tökmə"]) { L.btn(t).click(); L.run(3); }
    L.btn("Əsəri tamamla").click(); assert.match(L.toasts.at(-1), /ad verin/); assert.ok(!L.done.includes("eser-lovhe"));
    const text = JSON.stringify(L.inst.save()); assert.ok(text.length < 52000); L.inst.destroy(); assert.equal(L.host.children.length, 0); assert.equal(L.log.dispose, 1); assert.equal(L.pending(), 0);
    const again = await mount(width, JSON.parse(text)); assert.equal(JSON.stringify(again.inst.save()), text); again.inst.reset(); again.run(5); again.inst.destroy();
});
test("naming and finishing: the plaque task and the mass task through the panel", async () => {
    const L = await mount(390), set = (i, v) => { const e = L.w.document.querySelectorAll(".lab-input input")[i]; e.value = v; e.dispatchEvent(new L.w.Event("input", {bubbles: true})); };
    set(1, "Dan ulduzu"); L.btn("Əsəri tamamla").click(); assert.ok(!L.done.includes("eser-lovhe"), "forma dəyişməyib"); const x = L.W / 2;
    for (let k = 0; k < 16; k++) { const y = L.Hh * (0.35 + 0.02 * k); L.fire("pointerdown", x - 45, y); for (let i = 1; i <= 9; i++) L.fire("pointermove", x - 45 + i * 10, y); L.fire("pointerup", x + 45, y); }
    L.btn("Əsəri tamamla").click(); assert.ok(L.done.includes("eser-lovhe"), L.toasts.join()); assert.equal(L.inst.save().name, "Dan ulduzu");
    L.btn("Mərmər").click(); const litres = parseFloat(L.w.document.querySelector(".lab-readout dd").textContent.replace(",", ".")); set(0, (litres * 5).toFixed(1)); L.btn("Yoxla").click(); assert.ok(!L.done.includes("kutle-proqnoz")); set(0, (litres * 2.7).toFixed(1)); L.btn("Yoxla").click(); assert.ok(L.done.includes("kutle-proqnoz")); L.inst.destroy();
});
