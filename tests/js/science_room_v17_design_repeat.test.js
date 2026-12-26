"use strict";
// Parça və divar kağızı (design_repeat): təkrar şəbəkəsi, tikiş, zolaqlanma, rəng yolu, rulonun kəsilməsi və qabıqda açılma.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp;
function dir() {
    if (tmp) return tmp;
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "design17-")); fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const d of ["kit", "experiments"]) { fs.mkdirSync(path.join(tmp, d)); for (const f of fs.readdirSync(path.join(ROOM, d))) if (f.endsWith(".js") && (d === "kit" || f.startsWith("design_"))) fs.copyFileSync(path.join(ROOM, d, f), path.join(tmp, d, f)); }
    return tmp;
}
const load = rel => import(pathToFileURL(path.join(dir(), rel)).href);
const loadDesign = file => load("experiments/" + file);

/** 2D kontekst: ədədi olmayan (NaN) koordinatı tutur, qalan çağırışları udur. */
function context(canvas) {
    const state = {canvas}, grad = {addColorStop(_o, c) { if (/NaN|undefined/.test(c)) throw new Error("rəng: " + c); }};
    return new Proxy(state, {get(t, k) {
        if (k in t) return t[k];
        if (k === "measureText") return s => ({width: String(s).length * (parseFloat(/([\d.]+)px/.exec(t.font || "")?.[1]) || 10) * 0.54});
        if (/^create(Linear|Radial)Gradient$/.test(k)) return () => grad;
        if (k === "createPattern") return () => ({});
        if (k === "getTransform") return () => ({a: 1});
        if (k === "createImageData" || k === "getImageData") return (a, b, w, h) => ({data: new Uint8ClampedArray((w ?? a) * (h ?? b) * 4)});
        return (...a) => { for (const v of a) if (typeof v === "number" && !Number.isFinite(v)) throw new Error(`${String(k)}(${a})`); if (k === "fillText" && /undefined|NaN/.test(a[0])) throw new Error("mətn: " + a[0]); };
    }, set(t, k, v) { t[k] = v; return true; }});
}
async function mountDesign(id, width) {
    const dom = new JSDOM("<!doctype html><body><div id=s></div><div id=a></div><div id=b></div></body>"), win = dom.window; let queue = [], now = 0;
    Object.assign(global, {window: win, document: win.document, innerWidth: width, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: f => queue.push(f), cancelAnimationFrame() {}});
    const memo = new WeakMap(); win.HTMLCanvasElement.prototype.getContext = function () { if (!memo.has(this)) memo.set(this, context(this)); return memo.get(this); };
    Object.defineProperty(win.HTMLElement.prototype, "offsetParent", {get() { return win.document.body; }}); win.HTMLElement.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: 600, height: 600});
    Object.defineProperty(win.document, "hidden", {get: () => false});
    const {kit} = await load("kit/index.js"), meta = (await loadDesign(id + ".js")).default;
    return saved => {
        queue = []; const canvas = win.document.createElement("canvas"); win.document.getElementById("s").replaceChildren(canvas); const done = [], toasts = [], $ = q => { const e = win.document.getElementById(q); e.replaceChildren(); return kit.createPanel(e); };
        const stage = kit.createStage(canvas, {width: meta.width, height: meta.height}), ctx = {kit, stage, saved, side: $("a"), bottom: $("b"), changed() {}, hint() {}, announce() {}, toast: t => toasts.push(t), complete: t => done.push(t), sound: {play() {}}};
        const inst = meta.mount(ctx), click = label => [...win.document.querySelectorAll("button")].find(b => b.textContent.trim() === label).click();
        return {inst, meta, stage, done, toasts, click, frames(n) { for (let i = 0; i < n; i++) { const list = queue; queue = []; now += 40; for (const f of list) f(now); } }};
    };
}

let M;
before(async () => { M = await loadDesign("design_repeat_model.js"); });

const KINDS = ["flower", "leaf", "dot"], WAY = [12, 0, 2, 7, 3];
/** 9 motiv, hər sətirdə və sütunda bir dənə: zolaqlanma az olur. */
const even = (more = {}) => ({...M.start(), w: 26.5, h: 50, wayB: WAY.slice(), els: Array.from({length: 9}, (_, i) => ({k: KINDS[i % 3], x: (i + 0.02) / 9, y: ((i * 4) % 9) / 9 + 0.01, s: i % 3 === 1 ? 0.36 : 0.28, r: 0.6 * i, c: 1 + (i % 3)})), ...more});
const solve = st => M.solved(st, M.inspect(st));

test("the repeat lattice brings every point back to the same colour", () => {
    for (const type of Object.keys(M.TYPES)) {
        const st = even({type}), [a, b] = M.lattice(type);
        for (const [x, y] of [[0.1, 0.2], [0.5, 0.5], [0.93, 0.71], [0.02, 0.98]]) for (const [i, j] of [[1, 0], [0, 1], [2, -1], [-1, 2]]) { const p = M.home(type, x + i * a[0] + j * b[0], y + i * a[1] + j * b[1]); assert.ok(Math.abs(p[0] - x) < 1e-9 && Math.abs(p[1] - y) < 1e-9, `${type} ${p}`); }
        assert.ok(M.seam(st).pct <= 1, type + ": bütöv motivlərdə tikiş olmamalıdır");
    }
});
test("the first tile shows a seam and completes nothing in any repeat", () => {
    for (const type of Object.keys(M.TYPES)) { const st = {...M.start(), type}; assert.ok(M.seam(st).pct > 15); assert.deepEqual(solve(st), []); }
    const st = M.start(); st.els.forEach(e => delete e.cut); assert.deepEqual(solve(st), ["seam"]);
});
test("half-drop weakens horizontal bands, brick weakens vertical ones", () => {
    const row = {...M.start(), els: [0.1, 0.35, 0.6, 0.85].map(x => ({k: "flower", x, y: 0.3, s: 0.32, r: 0, c: 1}))}, b = t => M.bands(M.raster({...row, type: t}), t);
    assert.ok(b("straight").rows / b("half").rows >= M.GOAL.drop); assert.ok(Math.abs(b("straight").rows - b("brick").rows) < 1);
    const col = {...M.start(), els: [0.15, 0.4, 0.65, 0.9].map(y => ({k: "flower", x: 0.3, y, s: 0.28, r: 0, c: 1}))}, c = t => M.bands(M.raster({...col, type: t}), t); assert.ok(c("brick").cols < c("straight").cols * 0.75);
    assert.ok(solve({...row, type: "half"}).includes("half-drop")); assert.ok(!solve(row).includes("half-drop"));
});
test("the evenly spread tile closes the seam, density, colour and roll tasks and the whole order", () => {
    const st = even(), r = M.inspect(st); assert.deepEqual(solve(st), ["seam", "even", "colorway", "roll"], JSON.stringify(r.ok)); assert.ok(M.CHECKS.every(k => r.ok[k]));
    assert.equal(M.wayCheck({...st, wayB: M.WAY_B0}).ok, false); assert.equal(M.wayCheck({...st, wayB: [12, 7, 2, 0, 3]}).order, false);
});
test("strips are cut from the roll where the pattern matches", () => {
    const j = M.JOBS.paper, c = (type, w, h) => M.cut({type, w, h}, j);
    assert.equal(c("straight", 24, 44).ok, false); assert.equal(c("straight", 53 / 3, 50).ok, true); assert.equal(c("half", 26.5, 50).shift, 0, "cüt sayda plitə"); assert.equal(c("half", 53, 50).shift, 25, "tək sayda plitə yarım addım sürüşür");
    const good = c("straight", 26.5, 50); assert.equal(good.rolls, 2); assert.ok(Math.abs(good.waste - (1 - (424 * 240) / (2 * 53 * 1005)) * 100) < 1e-9);
    assert.equal(c("half", 53, 50).rolls, 3); assert.equal(c("half", 53, 100).rolls, 2);
    for (const q of [good, c("half", 53, 100), c("brick", 53 / 1.5, 50)]) for (const s of q.strips) assert.ok(Math.abs(M.mod(s.start - s.phase + 1e-7, q.period)) < 1e-5 && s.end <= j.len + 1e-6);
    assert.equal(M.snapW(26.3, "straight", 53), 26.5); assert.equal(M.snapW(30, "straight", 53), 30);
});
test("saved tile comes back, broken data does not break it", () => {
    const pen = {k: "pen", ...M.normalizePen([[0.1, 0.1], [0.2, 0.3], [0.4, 0.2]]), r: 0, c: 2}, st = even({els: [...even().els, pen]}); assert.deepEqual(M.restore(JSON.parse(JSON.stringify(st))), st);
    for (const bad of [null, 3, {els: [null, {k: "zzz"}, {k: "pen", p: 4}], type: "toString", w: NaN, wayB: [1]}]) assert.ok(M.inspect(M.restore(bad)));
});
for (const width of [1440, 390]) test(`mounts, draws and hands over at ${width}`, async () => {
    const run = await mountDesign("design_repeat", width);
    for (const view of ["tile", "bands", "ways", "roll", "room"]) { const h = run({...M.start(), view}); h.frames(5); assert.deepEqual(h.done, [], view); h.click("Kərpic"); h.click("Yarım addım"); h.frames(3); h.inst.destroy(); }
    const h = run({...even(), view: "room"}); h.frames(3); h.click("Təhvil ver"); h.frames(6); assert.deepEqual([...new Set(h.done)].sort(), ["colorway", "even", "order", "roll", "seam"]);
    const pic = h.inst.picture(); assert.equal(Math.max(pic.width, pic.height), 1600);
    const again = run(JSON.parse(JSON.stringify(h.inst.save()))); again.frames(2); assert.deepEqual(again.inst.save(), h.inst.save()); h.inst.reset(); h.frames(2);
});
