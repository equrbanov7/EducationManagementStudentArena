"use strict";
// Laboratoriya v17 · «Kompozisiya və tor»: çəki və moment, bölgülər, diaqonallar, hizalanma, qruplar, altı tapşırıq.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let M, meta, kit;
/** Saxta 2D kontekst: hər çağırışı qəbul edir, mətnin eni işarə sayına görədir, şəkil boşdur. */
function fakeG() {
    const own = {measureText: t => ({width: String(t).length * 10, actualBoundingBoxAscent: 7}), createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}), getImageData: (x, y, w, h) => ({data: new Uint8ClampedArray(w * h * 4)})};
    return new Proxy(own, {get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; }});
}
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr17-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOM, "kit"), path.join(tmp, "kit"), {recursive: true}); fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (/^design_layout|^design_ui/.test(f)) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0, cancelAnimationFrame() {}});
    dom.window.HTMLCanvasElement.prototype.getContext = () => fakeG();
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    kit = (await load("kit/index.js")).kit; M = await load("experiments/design_layout_model.js"); meta = (await load("experiments/design_layout.js")).default;
});
/** Təcrübəni verilən ekran enində açır; kadrı əl ilə çəkir. */
function open(width, saved = null) {
    global.innerWidth = width; const box = document.createElement("div"), canvas = document.createElement("canvas"); box.append(canvas); document.body.append(box);
    const hooks = {update: [], background: [], overlay: []}, W = meta.width, H = meta.height, done = [], toasts = [], objects = [];
    const stage = {W, H, canvas, time: 0, objects, pointer: {x: -1, y: -1, inside: false}, add(o) { objects.push(o); return o; }, on(k, f) { hooks[k].push(f); return () => {}; }, tween(t, to) { Object.assign(t, to); return Promise.resolve(); }, shake() {}, changed() {}};
    const ctx = {kit, stage, side: kit.createPanel(document.createElement("div")), bottom: kit.createPanel(document.createElement("div")), saved, changed() {}, toast: t => toasts.push(t), hint() {}, announce() {}, complete: id => { if (!done.includes(id)) done.push(id); }, sound: {play() {}}};
    const inst = meta.mount(ctx), g = fakeG();
    const frame = () => { stage.time += 0.016; hooks.update.forEach(f => f(0.016, 0.016)); hooks.background.forEach(f => f(g, stage)); objects.forEach(o => { o.update?.(0.016, stage, 0.016); o.draw?.(g, stage, {}); }); };
    const click = label => { const b = [...ctx.side.host.querySelectorAll("button")].find(q => q.textContent.trim() === label); assert.ok(b, label); b.click(); };
    return {inst, frame, done, toasts, ctx, click, W, H};
}
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

const f = (v, d = 1) => v.toFixed(d), set = (k, pos) => M.START().items[k].map(e => ({...e, ...(pos[e.id] || {})}));
const SOLVED = () => ({
    sym: set("sym", {t: {x: 43, y: 6}, a1: {x: 16, y: 28}, a2: {x: 84, y: 28}, b1: {x: 44, y: 54}, b2: {x: 62, y: 54}}),
    asym: set("asym", {big: {x: 28, y: 24}, s1: {x: 82, y: 10}, s2: {x: 84, y: 56}, s3: {x: 74, y: 34}}),
    focus: [], align: set("align", {t: {x: 8}, p: {x: 8}, x3: {x: 8}, x1: {x: 72}, x2: {x: 72}, b: {x: 72}}),
    group: M.START().items.group.map((e, i, all) => ({...e, x: 8 + e.group * 37, y: 11 + 11 * all.slice(0, i).filter(o => o.group === e.group).length})),
    page: set("page", {p: {x: 22.8, y: 14.6}, t: {x: 70, y: 12}, x: {x: 70, y: 26}, b: {x: 70, y: 44}, c: {x: 14, y: 60}})});
const PAN = () => ({x: 40 - M.PHOTO.fx, y: 160 / 3 - M.PHOTO.fy});

test("weight is area × darkness and the moment is weight × distance", () => {
    const e = {id: "q", x: 70, y: 0, w: 20, h: 10, tone: 0.5, kind: "rect"}; assert.equal(M.mass(e), 10); near(M.mass({...e, kind: "circle"}), 10 * Math.PI / 4, 1e-9);
    const b = M.balance([e, {...e, x: 0, w: 40, h: 10, tone: 0.125}]); assert.equal(b.right, 200); assert.equal(b.left, 200); assert.equal(b.offset, 0); near(M.balance([{...e, x: 100}]).offset, 50 / 60, 1e-9); assert.equal(M.balance([]).offset, 0);
});
test("thirds, golden section and the diagonals with right-angled reciprocals", () => {
    near(M.powerPoints("third")[0].x, 40, 1e-9); near(M.powerPoints("gold")[3].x, 74.164, 0.001); near(M.cuts("gold")[1] / M.cuts("gold")[0], 1.618, 0.001);
    const d = M.diagonals(); near(d.perp[0][1].x, 120 / (1 + (80 / 120) ** 2), 1e-9); for (const [i, [a, b]] of d.perp.entries()) { const [p, q] = d.main[i < 2 ? 0 : 1]; near((b.x - a.x) * (q.x - p.x) + (b.y - a.y) * (q.y - p.y), 0, 1e-6); }
    near(M.toPoint({x: 43, y: 80 / 3 + 4}, "third"), 5, 1e-9);
});
test("gaps, overlap, alignment lines, blank share and groups", () => {
    const r = (x, y, w = 10, h = 10, more = {}) => ({x, y, w, h, tone: 1, kind: "rect", ...more}); assert.equal(M.gap(r(0, 0), r(13, 14)), 5); assert.equal(M.gap(r(0, 0), r(5, 5)), 0); assert.ok(M.overlaps([r(0, 0), r(5, 5)]) && !M.overlaps([r(0, 0), r(10, 0)]));
    assert.deepEqual(M.lines([r(8, 0), r(8.4, 20), r(30, 0)]), [8, 30]); near(M.blank([r(0, 0, 60, 80)]), 0.5, 1e-9); near(M.blank([r(0, 0, 60, 80), r(0, 0, 30, 80)]), 0.5, 1e-9);
    const g = M.grouping([r(0, 0, 10, 10, {group: 0}), r(12, 0, 10, 10, {group: 0}), r(28, 0, 10, 10, {group: 1})]); assert.deepEqual([g.inner, g.outer, g.times], [2, 6, 3]); near(M.mirrorError(r(10, 0), r(100, 0)), 0, 1e-9);
});
test("every scene starts unsolved and has a solution", () => {
    const s = M.START(), ok = SOLVED(); assert.equal(M.lines(s.items.align).length, 6);
    for (const c of M.SCENES) { assert.equal(M.done(M.check(c.k, s.items[c.k], s.pan, f)), false, c.k); const rows = M.check(c.k, ok[c.k], PAN(), f); assert.ok(M.done(rows), JSON.stringify(rows)); assert.ok(M.inFrame(s.items[c.k]) && !M.overlaps(s.items[c.k]), c.k); }
    assert.deepEqual(M.clampPan(PAN()), PAN()); assert.equal(M.snapLeft(s.items.align, s.items.align[0], 9), 8); assert.equal(M.snapLeft(s.items.align, s.items.align[0], 11), null);
});
test("restore: positions survive, locked and foreign values are refused", () => {
    const s = M.START(); s.items.page[0].x = 20; s.items.asym[1].tone = 0.5; assert.deepEqual(M.restore(JSON.parse(JSON.stringify(s))), s);
    s.items.asym[0].tone = 0.15; s.items.sym[0].w = 60; const r = M.restore(s); assert.equal(r.items.asym[0].tone, 0.6); assert.equal(r.items.sym[0].w, 20); assert.deepEqual(M.restore({scene: "q", pan: {x: 1e9}, items: {sym: [null, {id: "z"}]}}), M.START());
});
for (const width of [1440, 390]) test(`mounts, draws every scene and closes all six tasks at ${width}px`, () => {
    const a = open(width); assert.equal(a.H > a.W, width < 700); assert.equal(meta.tasks.length, 6);
    for (const c of M.SCENES) { a.click(c.label); for (const q of M.GUIDES) { a.click(q.label); a.frame(); } } assert.deepEqual(a.done, [], "ilkin vəziyyət heç nəyi bağlamır");
    const p = a.inst.picture(); assert.deepEqual([p.width, p.height], [1600, 1067]);
    const b = open(width, {...a.inst.save(), items: SOLVED(), pan: PAN()});
    for (const c of M.SCENES) {      // elementi (şəkli) 1 vahid çəkib geri qoyanda tapşırıq bağlanır
        b.click(c.label); b.frame(); for (const key of ["ArrowDown", "ArrowUp"]) b.ctx.stage.canvas.dispatchEvent(new window.KeyboardEvent("keydown", {key})); b.frame();
    }
    assert.deepEqual([...b.done].sort(), meta.tasks.map(t => t.id).sort()); b.inst.reset(); b.frame(); assert.deepEqual(b.inst.save().items, M.START().items); a.inst.destroy(); b.inst.destroy();
});
