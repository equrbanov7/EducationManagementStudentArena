"use strict";
// Əvvəl və sonra (design_fix): kontrast düsturu, beş meyar, problem ovu, bir neçə düzgün həll və qabıqda açılma.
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
before(async () => { M = await loadDesign("design_fix_model.js"); });

const em = (t, f) => t.length * {mono: 0.6, wide: 0.5, hand: 0.55, serif: 0.52, sans: 0.54}[f];
const IDS = ["poster", "menu", "card", "post"];
/** patch: {id: [x, y, ölçü, şrift, qalın, rəng, düzülmə]} */
const fix = (id, patch, more = {}) => { const d = Object.assign(M.original(id), more); for (const e of d.els) { const [x, y, size, font, bold, color, align] = patch[e.id]; Object.assign(e, {x, y, size, font, bold, color, align}); } return d; };
const S = (extra = {}) => ({found: {}, miss: {}, slots: {}, ...extra});
const solved = (id, d, extra) => M.solved(id, M.measure(id, d, em), S(extra), em);
const L = "left";
const DONE = {
    poster: () => fix("poster", {title: [40, 50, 56, "sans", true, 0, L], sub: [40, 210, 32, "serif", false, 0, L], date: [40, 380, 36, "sans", true, 2, L], place: [40, 440, 24, "sans", false, 1, L], body: [40, 540, 22, "serif", false, 1, L], entry: [40, 640, 20, "serif", false, 1, L]}, {veil: 0.6}),
    menu: () => fix("menu", {name: [40, 34, 64, "serif", true, 1, L], hours: [40, 116, 20, "sans", false, 0, L], s1: [40, 196, 34, "serif", true, 1, L], l1: [40, 242, 22, "sans", false, 0, L], s2: [40, 370, 34, "serif", true, 1, L], l2: [40, 416, 22, "sans", false, 0, L], s3: [40, 544, 34, "serif", true, 1, L], l3: [40, 590, 22, "sans", false, 0, L], foot: [40, 740, 20, "sans", false, 0, L]}),
    card: () => fix("card", {name: [60, 60, 80, "serif", true, 0, L], job: [60, 170, 46, "sans", false, 0, L], org: [60, 232, 46, "sans", false, 0, L], tel: [60, 330, 30, "sans", false, 5, L], mail: [60, 372, 30, "sans", false, 5, L], addr: [60, 414, 30, "sans", false, 5, L]}),
    dark: () => fix("post", {title: [50, 50, 84, "sans", true, 0, L], date: [50, 170, 48, "sans", false, 2, L], place: [50, 440, 30, "sans", false, 0, L], take: [50, 490, 30, "sans", false, 0, L], reg: [50, 630, 28, "sans", false, 2, L]}, {veil: 0.6}),
    light: () => fix("post", {title: [360, 50, 90, "serif", true, 1, "center"], date: [360, 180, 44, "serif", false, 1, "center"], place: [360, 520, 30, "sans", false, 0, "center"], take: [360, 565, 30, "sans", false, 0, "center"], reg: [360, 660, 26, "sans", false, 2, "center"]}),
};

test("contrast is the WCAG 2 ratio and the picture under the text counts", () => {
    assert.ok(Math.abs(M.ratio(1, 0) - 21) < 1e-9);
    assert.ok(Math.abs(M.ratio(M.lum(M.rgb("#767676")), 1) - 4.54) < 0.01);
    const W = M.WORKS.post, d = M.original("post"), e = {...d.els[0], color: 0}, sky = {x: 40, y: 40, w: 200, h: 60}, hill = {x: 40, y: 640, w: 200, h: 40};
    assert.ok(M.contrastOf(W, d, e, sky) < 2 && M.contrastOf(W, d, e, hill) > 10, "ağ yazı səmada itir, dağda oxunur");
    assert.ok(M.contrastOf(W, {...d, veil: 0.6}, e, sky) > 3 * M.contrastOf(W, d, e, sky));
    assert.equal(M.isLarge(W, {size: 24, bold: false}), true); assert.equal(M.isLarge(W, {size: 19, bold: true}), true); assert.equal(M.isLarge(W, {size: 19, bold: false}), false);
});
test("changing the alignment keeps the text in place", () => {
    const e = M.original("card").els[1], a = M.box(e, em); M.realign(e, "right", em); const b = M.box(e, em);
    assert.ok(Math.abs(a.x - b.x) < 1e-9); assert.ok(Math.abs(e.x - a.x - a.w) < 1e-9);
});
test("every weak work starts low, has problems to find and completes nothing", () => {
    for (const id of IDS) {
        const r = M.measure(id, M.original(id), em); assert.ok(r.total < 50, id); assert.deepEqual(solved(id, M.original(id)), [], id);
        const all = Object.entries(r.issue).flatMap(([e, s]) => [...s].map(k => `${e}:${k}`)); assert.ok(all.length >= M.GOAL.find && new Set(all.map(q => q.split(":")[1])).size >= M.GOAL.kinds, id);
        assert.ok(solved(id, M.original(id), {found: {[id]: all}}).includes("find")); assert.ok(!solved(id, M.original(id), {found: {[id]: all}, miss: {[id]: 3}}).includes("find"));
    }
});
test("a careful repair closes each work's task", () => {
    for (const id of ["poster", "menu", "card"]) { const d = DONE[id](), r = M.measure(id, d, em); assert.ok(solved(id, d).includes(id), `${id} ${JSON.stringify(r.score)} ${r.out} ${r.tight} ${r.loose}`); assert.ok(M.ready(r)); }
    for (const k of ["dark", "light"]) { const r = M.measure("post", DONE[k](), em); assert.ok(solved("post", DONE[k]()).includes("photo") && M.ready(r), `${k} ${JSON.stringify(r.score)} ${JSON.stringify(r.contrast)} ${r.out} ${r.tight} ${r.loose}`); }
});
test("two different solutions are both accepted, the same one twice is not", () => {
    const a = DONE.dark(), b = DONE.light(); assert.ok(M.difference("post", a, b) >= 3); assert.equal(M.difference("post", a, a), 0);
    assert.ok(solved("post", a, {slots: {post: [a, b]}}).includes("two-ways")); assert.ok(!solved("post", a, {slots: {post: [a, a]}}).includes("two-ways")); assert.ok(!solved("post", a, {slots: {post: [a, M.original("post")]}}).includes("two-ways"));
});
test("saved work comes back, broken data falls back to the original", () => {
    for (const k of ["poster", "menu", "card"]) assert.deepEqual(M.revive(k, JSON.parse(JSON.stringify(M.slim(DONE[k]())))), DONE[k]());
    for (const bad of [null, 5, {els: 3}, {els: [null, {x: "a", font: "zzz"}], bg: 77}]) assert.equal(M.revive("menu", bad).els.length, 9);
});
for (const width of [1440, 390]) test(`mounts, draws and restores at ${width}`, async () => {
    const run = await mountDesign("design_fix", width);
    for (const work of IDS) for (const mode of ["find", "fix", "view"]) { const h = run({work, mode, now: {post: M.slim(DONE.dark())}}); h.frames(4); assert.deepEqual(h.done, [], `${work}/${mode}`); assert.deepEqual([h.inst.save().work, h.inst.save().mode], [work, mode]); h.inst.destroy(); }
    const h = run(null); h.frames(3); const pic = h.inst.picture(); assert.equal(Math.max(pic.width, pic.height), 1600); h.inst.reset(); h.frames(2);
    const again = run(JSON.parse(JSON.stringify(h.inst.save()))); again.frames(2); assert.deepEqual(again.inst.save(), h.inst.save());
});
