"use strict";
// Laboratoriya v17 · «Şrift emalatxanası»: optik ara, hecaya bölmə, oxunaqlılıq göstəricisi, iyerarxiya, hərflər, altı tapşırıq.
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
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (/^design_type|^design_ui/.test(f)) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0, cancelAnimationFrame() {}});
    dom.window.HTMLCanvasElement.prototype.getContext = () => fakeG();
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    kit = (await load("kit/index.js")).kit; M = await load("experiments/design_type_model.js"); meta = (await load("experiments/design_type.js")).default;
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

const W = {i: 0.28, ı: 0.28, l: 0.28, r: 0.36, t: 0.32, f: 0.32, " ": 0.25, m: 0.8, ",": 0.25, ".": 0.25, ":": 0.25}, em = s => [...s].reduce((a, c) => a + (W[c] ?? 0.52), 0);
const rows = f => Array.from({length: 48}, (_, i) => f(i / 47));      // 0 — yuxarı, 1 — baza xətti
const shapes = () => ({
    H: M.glyph(0.7, rows(() => 0.07), rows(() => 0.63)), A: M.glyph(0.68, rows(t => 0.29 * (1 - t) + 0.01), rows(t => 0.39 + 0.28 * t)),
    V: M.glyph(0.68, rows(t => 0.01 + 0.28 * t), rows(t => 0.67 - 0.28 * t)), T: M.glyph(0.6, rows(t => (t < 0.15 ? 0.02 : 0.24)), rows(t => (t < 0.15 ? 0.58 : 0.36))),
    o: M.glyph(0.56, rows(t => (t < 0.28 ? null : 0.04)), rows(t => (t < 0.28 ? null : 0.52)))});

test("optical gap: straight stems give the plain distance, AV and To look wider than HH and need tightening", () => {
    const s = shapes(); near(M.optical(s.H, s.H, 0), 0.14, 1e-9); near(M.optical(s.H, s.H, 0.05), 0.19, 1e-9);
    assert.ok(M.optical(s.A, s.V, 0) > 0.2); assert.ok(M.optical(s.T, s.o, 0) > 0.12);
    const [av, to] = [M.solve([s.A, s.V], 0.14)[0], M.solve([s.T, s.o], 0.1)[0]]; assert.ok(av < -0.05 && av > -0.25, String(av)); assert.ok(to < 0, String(to)); near(M.nearest(s.T, s.H, -0.09), 0, 1e-9);
});
test("score: equal optical gaps give 100, the scrambled start is below both goals, touching letters never win", () => {
    const s = shapes(), word = [s.A, s.V, s.T, s.o], good = M.solve(word, 0.16); assert.equal(M.rate(word, good).score, 100);
    for (const seed of [1, 2]) for (const i of M.WORDS.keys()) { const k = M.scramble(i, seed); assert.equal(k.length, [...M.WORDS[i]].length - 1); assert.ok(M.rate(Array(k.length + 1).fill(s.H), k).score < M.EYE_GOAL, M.WORDS[i]); }
    const tight = M.rate(word, M.solve(word, 0.02)); assert.equal(tight.state, "touch"); assert.ok(tight.score <= 45 && tight.hit >= 0); assert.equal(M.rate(word, M.solve(word, 0.5)).state, "loose");
});
test("syllable breaks: one vowel each, a single consonant goes to the next syllable, no one-letter pieces", () => {
    const cut = w => { const c = [...w], p = [0, ...M.breaks(w), c.length]; return p.slice(1).map((e, i) => c.slice(p[i], e).join("")).join("|"); };
    assert.equal(cut("barmaqlarından"), "bar|maq|la|rın|dan"); assert.equal(cut("uzananda"), "uza|nan|da"); assert.equal(cut("saat"), "sa|at"); assert.equal(cut("göz"), "göz"); assert.equal(cut("ayrı-ayrı").includes("|-"), false);
});
test("text block: no line is wider than the measure, no word is lost, hyphenation removes the holes", () => {
    for (const hyphen of [false, true]) for (const width of [40, 60, 90]) { const b = {size: 10, lead: 1.3, width, align: "justify", hyphen}, s = M.setBlock(b, em); assert.ok(s.lines.every(l => l.w <= s.W + 1e-9)); assert.equal(s.lines.map(l => l.text).join(" ").replace(/(\p{L})- (?=\p{Ll})/gu, "$1").replace(/ /g, ""), M.TEXT.replace(/ /g, "")); }
    const n = h => { let ok = 0; for (let width = 80; width <= 110; width++) { const b = {size: 10, lead: 1.35, width, align: "justify", hyphen: h}, s = M.setBlock(b, em); if (M.bookOk(b, s, M.readability(b, s))) ok++; } return ok; };
    assert.ok(n(true) > n(false) && n(true) >= 3, `${n(true)} / ${n(false)}`);
});
test("readability: the start fails both text tasks, a left-aligned narrow column passes", () => {
    let b = M.BLOCK0(), s = M.setBlock(b, em), r = M.readability(b, s); assert.ok(r.total < 50); assert.ok(!M.bookOk(b, s, r) && !M.columnOk(b, s, r)); near(M.idealLead(45), 1.2, 1e-9); near(M.idealLead(75), 1.4, 1e-9);
    b = {size: 9, lead: 1.2, width: 58, align: "left", hyphen: false}; s = M.setBlock(b, em); r = M.readability(b, s); assert.ok(M.columnOk(b, s, r), String(r.total)); assert.ok(!M.columnOk({...b, width: 61}, s, r));
});
test("poster sheet: jumbled at the start, solvable with a 1.25 scale, too big a scale does not fit", () => {
    const m = (t, f, b) => (f === "mono" ? [...t].length * 0.6 : em(t) * (b ? 1.07 : 1)), ok = d => { const c = M.checkSheet(d, M.setSheet(d, m)); return M.SHEET_KEYS.filter(k => c[k]).length; };
    assert.ok(ok(M.DOC0()) <= 2); const d = {roles: M.SHEET.map(s => s.role), head: "sans", text: "serif", ratio: 1.25, before: 1, after: 0.4}; assert.equal(ok(d), 5); assert.equal(ok({...d, ratio: 1.618}), 4); assert.equal(ok({...d, text: "mono"}), 4); near(M.roleSize("title", 1.25), 19.53, 0.01);
});
test("Azerbaijani letters: every start line is wrong but fixable from the case; look-alikes have other codes", () => {
    M.LINES.forEach((l, i) => { let t = l.start; assert.equal([...t].length, [...l.right].length); assert.ok(M.wrongCount(i, t) > 0); [...l.right].forEach((c, j) => { if ([...t][j] !== c) { assert.ok(M.variants(i, j).includes(c) && M.variants(i, j).includes([...t][j])); t = M.putLetter(t, j, c); } }); assert.equal(t, l.right); assert.ok(M.variants(i, M.firstSlot(i))); });
    assert.equal(M.codeOf("ə"), "U+0259"); assert.equal(M.codeOf("ǝ"), "U+01DD"); assert.equal(M.codeOf("ğ"), "U+011F"); assert.equal(M.codeOf("İ"), "U+0130"); assert.equal(M.codeOf("ş"), "U+015F");
    assert.equal("qızıl ildırım".toLocaleUpperCase("az"), M.LINES[0].right);
});
test("restore keeps a good state and drops broken values", () => {
    const s = M.START(); M.kernsOf(s); s.block.width = 77; assert.deepEqual(M.restore(JSON.parse(JSON.stringify(s))), s);
    const bad = M.restore({mode: "x", word: 9, kerns: {"0-sans": [1]}, block: {size: "a"}, doc: {roles: ["zz"]}, lines: ["???"], solved: [true, true]}); assert.deepEqual(bad, M.START()); assert.deepEqual(M.restore(null), M.START());
});
for (const width of [1440, 390]) test(`mounts, draws every mode and finishes text tasks at ${width}px`, () => {
    const a = open(width); assert.equal(a.H > a.W, width < 700); assert.equal(meta.tasks.length, 6);
    for (const t of ["Mətn bloku", "İyerarxiya", "ə, ğ, ı, İ", "Hərfarası"]) { a.click(t); a.frame(); const p = a.inst.picture(); assert.ok(p.width >= 200 && Math.abs(Math.max(p.width, p.height) - 1600) <= 1, t); }
    a.click("Ölçünü gizlət, gözlə düz"); a.frame(); assert.deepEqual(a.done, [], "ilkin vəziyyət heç nəyi bağlamır");
    const s = a.inst.save(); s.mode = "letters"; s.lines = M.LINES.map(l => l.right); s.solved = [true, true, true, true, false]; s.line = 4;
    const b = open(width, JSON.parse(JSON.stringify(s))); b.frame(); assert.deepEqual(b.done, []); b.click("Sətri yoxla"); assert.deepEqual(b.done, ["herf"]);
    b.inst.reset(); b.frame(); assert.deepEqual(b.inst.save().block, M.BLOCK0()); a.inst.destroy(); b.inst.destroy();
});
