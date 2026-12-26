"use strict";
// İnfoqrafika (design_chart): qrafik növü, yalan əmsalı, data payı, oxucu simulyasiyası, buraxılış və altı tapşırığın əlçatanlığı.
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, M, kit, meta, dom, frames = [], now = 0;
const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "chart-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOM, "kit"), path.join(tmp, "kit"), {recursive: true}); fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (f.startsWith("design_")) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    dom = new JSDOM("<!doctype html><body></body>"); const w = dom.window;
    Object.assign(global, {window: w, document: w.document, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: fn => frames.push(fn), cancelAnimationFrame() {}});
    // Saxta 2D kontekst: ölçülər sonlu olmalıdır, NaN koordinat dərhal xəta verir.
    const num = name => (...a) => { for (const v of a) if (typeof v === "number") assert.ok(Number.isFinite(v), `${name}(${a.join(", ")})`); };
    w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, {get: (o, k) => (k in o ? o[k] : k === "measureText" ? t => ({width: String(t).length * 9}) : /Gradient$/.test(k) ? () => ({addColorStop() {}}) : num(String(k))), set: (o, k, v) => { o[k] = v; return true; }}); };
    w.HTMLCanvasElement.prototype.setPointerCapture = () => {}; Object.defineProperty(w.HTMLElement.prototype, "offsetParent", {get: () => w.document.body}); Object.defineProperty(w.document, "hidden", {get: () => false});
    w.Element.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: global.innerWidth < 700 ? 600 : 1200, height: global.innerWidth < 700 ? 1040 : 720});
    M = await load("experiments/design_chart_model.js"); ({kit} = await load("kit/index.js")); meta = (await load("experiments/design_chart.js")).default;
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));
function open(width, saved = null) {
    global.innerWidth = width; frames = []; const doc = dom.window.document, box = doc.createElement("div"), canvas = doc.createElement("canvas"), side = doc.createElement("div"), bottom = doc.createElement("div"); box.append(canvas); doc.body.replaceChildren(box, side, bottom);
    const done = new Set(), toasts = [], stage = kit.createStage(canvas, {width: meta.width, height: meta.height});
    const inst = meta.mount({kit, stage, saved, side: kit.createPanel(side), bottom: kit.createPanel(bottom), changed() {}, toast: t => toasts.push(t), hint() {}, announce() {}, complete: id => done.add(id), sound: {play() {}}});
    const run = (n = 3) => { for (let i = 0; i < n; i++) { const f = frames; frames = []; now += 40; f.forEach(fn => fn(now)); } }, press = label => { const b = [...side.querySelectorAll("button")].find(x => x.textContent.trim() === label); assert.ok(b, label); b.click(); run(); };
    const fire = (type, x, y) => { const e = new dom.window.Event(type, {cancelable: true}); Object.assign(e, {clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: "mouse"}); canvas.dispatchEvent(e); };
    run(); return {inst, done, toasts, run, press, tap: (x, y) => { fire("pointerdown", x, y); fire("pointerup", x, y); run(); }, drag: (a, b) => { fire("pointerdown", ...a); fire("pointermove", ...b); fire("pointerup", ...b); run(); }, close() { inst.destroy(); stage.destroy(); }};
}
const VIEWS = ["Növ", "Düzəliş", "Kəsilmiş ox", "Qarışıq sıra", "3D dairə", "Böyüyən ikon", "Mürəkkəb", "Oxucu", "Buraxılış"];
test("mount: geniş ekranda və telefonda hər görünüş xətasız çəkilir, ilkin vəziyyət heç nəyi bağlamır, picture() var", () => {
    for (const width of [1440, 390]) {
        const L = open(width); for (const v of VIEWS) L.press(v); L.run(10); assert.deepEqual([...L.done], [], `${width}`);
        assert.equal(typeof L.inst.picture, "function"); const c = L.inst.picture(); assert.equal(Math.max(c.width, c.height), 1600);
        const back = open(width, JSON.parse(JSON.stringify(L.inst.save()))); back.inst.reset(); back.run(); assert.deepEqual([...back.done], []); back.close();
        const junk = open(width, {mark: 7, pos: null, ink: [], guess: {position: "x"}, draft: 3, cuts: ["a"], audit: {round: -1}, view: "?"}); junk.close();
    }
    assert.equal(meta.tasks.length, 6);
});

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const CLEAN = {frame: false, back: false, grid: false, shade: false, rainbow: false, legend: false, axis: false, labels: true, names: true, hero: 1};
const draft = i => ({type: M.STORIES[i].fit, zero: true, sorted: M.STORIES[i].sort, hero: M.STORIES[i].hero, head: M.STORIES[i].good, labels: true, note: true});
test("növ: hər sualın bir uyğun növü, qalanlarının səbəbi var; səhvlər sayılır", () => {
    for (const q of M.QUESTIONS) { assert.deepEqual(Object.keys(q.why).sort(), Object.keys(M.TYPES).filter(t => t !== q.fit).sort()); assert.equal(q.names.length, q.values.length); } assert.equal(new Set(M.QUESTIONS.map(q => q.fit)).size, 5);
    const p = {right: [], slips: 0}; assert.equal(M.answer(p, 0, "pie"), false); M.QUESTIONS.forEach((q, i) => M.answer(p, i, q.fit)); assert.ok(M.chooseDone(p)); assert.equal(M.answer(p, 0, "bar"), null); assert.ok(!M.chooseDone({...p, slips: 3}));
    const b = M.bins(M.QUESTIONS[4].values); near(b.reduce((a, x) => a + x.count, 0), 60); near(M.QUESTIONS[2].values.reduce((a, x) => a + x, 0), 100);
});
test("yalan əmsalı: sıfırdan ox, düz dairə, sahə üzrə ikon və düz sıra 1 verir", () => {
    near(M.axisLie(0), 1); near(M.axisLie(500), (98 - 20) / 20 / (78 / 520)); near(M.pieLie(0), 1); assert.ok(M.pieLie(62) < 0, "ön dilim böyüyü keçir"); near(M.iconLie("height"), 3); near(M.iconLie("area"), 1); near(M.iconLie("repeat"), 1); near(M.orderLie([0, 1, 2, 3, 4, 5]), 1); assert.ok(M.orderLie(M.ORDER.start) < 0);
    near(M.pieAreas(0).reduce((a, p) => a + p.area, 0), Math.PI, 1e-9); const st = M.START(); for (const k of Object.keys(M.FIXES)) { assert.ok(!M.fixOk(k, st), k); const [a, b] = M.fixEffects(k, st); near(a / b, M.fixLie(k, st)); }
    assert.ok(!M.fixOk("order", {...st, seq: [0, 2, 1, 3, 4, 5]}), "ucları düz olsa da sıra tam olmalıdır");
});
test("data payı: zibil silindikcə artır, ad və rəqəmsiz qrafik qəbul olunmur", () => {
    const on = M.inkStart(); let s = M.inkShare(on); assert.ok(s < 0.4); for (const k of M.JUNK) { on[k] = false; const n = M.inkShare(on); assert.ok(n > s, k); s = n; } near(s, 1); assert.ok(!M.inkDone({...on, hero: 1})); assert.ok(M.inkDone(CLEAN)); assert.ok(M.inkDone({...CLEAN, axis: true})); assert.ok(!M.inkDone({...CLEAN, hero: 0})); assert.ok(!M.inkDone({...CLEAN, grid: true}));
});
test("oxucu: simulyasiya toxumludur, ümumi xətt ən dəqiq, sahə və tündlük daha pisdir; başlanğıc 50 % cavab deyil", () => {
    const mean = k => { let e = 0, n = 0; for (let t = 30; t < 85; t += 5) for (let s = 1; s < 9; s++) { e += M.spreadOf(M.simulate(k, t, s), t); n++; } return e / n; }, e = M.CODE_KEYS.map(mean); assert.deepEqual(e, e.slice().sort((a, b) => a - b), String(e)); assert.deepEqual(M.simulate("area", 40, 2), M.simulate("area", 40, 2));
    for (let r = 0; r < 80; r++) for (const q of M.readerRound(r)) assert.ok(q.truth >= 25 && q.truth <= 85 && Math.abs(q.truth - 50) > M.EYE_OK);
    const q = M.readerRound(0), all = v => Object.fromEntries(M.CODE_KEYS.map(k => [k, v])); assert.ok(!M.eyeDone(all(50), q)); assert.ok(M.eyeDone(all(q[0].truth), q)); assert.ok(!M.eyeDone({position: q[0].truth}, q));
});
test("buraxılış: hər sifarişin tam həlli var, ilkin qaralama keçmir", () => { M.STORIES.forEach((s, i) => { assert.equal(M.review(i, draft(i)).passed, 7, s.name); assert.ok(M.review(i, M.draftOf(i)).passed <= 2, s.name); assert.ok(!M.review(i, {...draft(i), sorted: !s.sort}).ok.sort); }); assert.deepEqual(M.storyOrder(0, {sorted: true}), [2, 3, 0, 1, 4]); });
test("tapşırıqlar: panel və kətanla həll altısını da bağlayır, yanlış təhvil bağlamır", () => {
    for (const width of [1440, 390]) {
        const bad = open(width); bad.press("Redaktora göstər"); bad.press("Bu növü təsdiqlə"); assert.deepEqual([...bad.done], []); bad.close();
        const q = M.readerRound(0), guess = Object.fromEntries(q.map(x => [x.code, x.truth + 1])), L = open(width, {base: 0, tilt: 0, icon: "area", ink: {...CLEAN, axis: true, legend: true}, guess: {...guess, shade: undefined}, bar: 40, code: 4, draft: {...draft(0), note: false}});
        M.QUESTIONS.forEach((x, i) => { L.press(`${i + 1}. ${x.goal}`); L.press(M.TYPES[x.fit]); L.press("Bu növü təsdiqlə"); }); assert.ok(L.done.has("choose") && L.done.has("area") && !L.done.has("axis") && !L.done.has("report") && !L.done.has("reader"));
        for (let pass = 0; pass < 6; pass++) for (const n of M.ORDER.names.slice().reverse()) { const s = L.inst.save().seq, i = M.ORDER.names.indexOf(n), k = s.indexOf(i); if (k > 0 && s[k - 1] > i) L.press(`← ${n}`); } assert.ok(L.done.has("axis"));
        L.press("Rəng açarı"); L.press("Cavab ver"); L.press("Mənbə qeydi"); L.press("Redaktora göstər"); L.run(20); assert.deepEqual([...L.done].sort(), meta.tasks.map(t => t.id).sort()); L.close();
    }
});
test("kətan: ay sütunu sürüşdürülür, vurğu qrafikə toxunmaqla seçilir", () => {
    let L = open(1440, {view: "fix", fix: "order", seq: [1, 0, 2, 3, 4, 5]}); L.drag([150, 500], [260, 500]); assert.deepEqual(L.inst.save().seq, [0, 1, 2, 3, 4, 5]); L.close();
    L = open(1440, {view: "ink", ink: {...CLEAN, hero: -1}}); L.tap(100 + 684 / 5 * 1.5, 400); assert.equal(L.inst.save().ink.hero, 1); L.close();
    L = open(1440, {view: "story", story: 2}); L.press("Dairə"); L.tap(230, 270); assert.ok(L.inst.save().draft.hero >= 0); L.close();
});
