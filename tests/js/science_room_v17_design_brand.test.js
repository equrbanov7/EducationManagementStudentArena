"use strict";
// Brend kitabçası (design_brand): nişanın aydınlığı, məsafə, qoruyucu sahə, palitra, smeta, uyğunsuzluq dəsti və altı tapşırığın əlçatanlığı.
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let tmp, M, kit, meta, dom, frames = [], now = 0;
const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "brand-"));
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
    M = await load("experiments/design_brand_model.js"); ({kit} = await load("kit/index.js")); meta = (await load("experiments/design_brand.js")).default;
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
const VIEWS = ["Nişan", "Ölçü", "Sahə", "Rəng və şrift", "Daşıyıcılar", "Uyğunsuzluq"];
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
const SOLVED = [
    {mark: {shape: "circle", sign: "cup", level: 3, weight: 0.18, scale: 0.7}, board: 55, pos: {x: 39, y: 18, s: 20}, main: "#1f5f5b", accent: "#e9a23b", cuts: [0.62, 0.9], make: {card: 0, cup: 1, sign: 1}},
    {mark: {shape: "square", sign: "road", level: 3, weight: 0.18, scale: 0.75}, board: 75, pos: {x: 50, y: 32, s: 18}, main: "#24466b", accent: "#d4573e", cuts: [0.48, 0.86], make: {card: 1, cup: 0, sign: 0}},
    {mark: {shape: "hexagon", sign: "mountain", level: 3, weight: 0.16, scale: 0.7}, board: 60, pos: {x: 30, y: 17, s: 20}, main: "#a23b2a", accent: "#24466b", cuts: [0.58, 0.9], make: {card: 0, cup: 2, sign: 1}},
];
const full = i => ({...M.START(), brief: i, guard: 0.25, neutral: "#fbf8f1", head: "serif", body: "sans", ...SOLVED[i]});
test("aydınlıq: hər işarənin sadə variantı 16 px-də keçə bilir, ətraflı nişan keçmir, yapışan cizgilər sayılmır", () => {
    for (const sign of Object.keys(M.SIGNS)) {
        const m = (level, weight, scale = 0.7) => M.measure({shape: "circle", sign, level, weight, scale}), good = [0.14, 0.18, 0.22].flatMap(w => [0.6, 0.7, 0.8].map(k => m(3, w, k))).filter(x => x.small >= M.CLEAR && x.min <= 16); assert.ok(good.length >= 3, `${sign}: ${good.length}`);
        assert.ok(m(0, 0.06).small < M.CLEAR, sign); assert.ok(m(0, 0.26).small < M.CLEAR, `${sign}: qalınlaşdırılmış ətraflı nişan`);
    }
    const g = M.sample(SOLVED[0].mark); assert.ok(M.clarity(g, 60) > M.clarity(g, 16)); near(M.clarity(g, M.RES), g.keep);
});
test("məsafə: göz pikseli bucaq dəqiqəsidir, maxDistance onun tərsidir", () => { near(M.eyePixels(100, 3437.75 / 60), 60, 0.01); near(M.eyePixels(60, M.maxDistance(60, 16)), 16, 1e-6); assert.equal(M.maxDistance(60, null), 0); });
test("qoruyucu sahə: kənar və əşyalar tutulur", () => { assert.deepEqual(M.intruders({x: 39, y: 18, s: 20}, 0.25, 0), []); assert.ok(M.intruders({x: 5, y: 18, s: 20}, 0.25, 0).includes("Kartın kənarı")); assert.ok(M.intruders({x: 55, y: 18, s: 20}, 0.25, 0).includes("Şəkil")); });
test("palitra və şrift: kontrast, ΔE, paylar, əlifba", () => {
    const c = M.paletteChecks(full(0)); assert.ok(M.paletteOk(c) && M.fontsOk(c)); near(c.share.neutral + c.share.main + c.share.accent, 1);
    assert.equal(M.paletteChecks({...full(0), main: "#f2b84b"}).conOk, false); assert.equal(M.paletteChecks({...full(0), cuts: [0.34, 0.67]}).shareOk, false); assert.equal(M.fontsOk(M.paletteChecks({...full(0), body: "serif"})), false); assert.equal(M.typeset("Dəmdə", "decor"), "D□md□"); assert.equal(M.typeset("Dəmdə", "serif"), "Dəmdə");
});
test("smeta: cəm sətirlərə bərabərdir, müddət = çəkiliş + ən uzun istehsal; hər brif həll olunur, bahalı variant isə keçmir", () => {
    for (let i = 0; i < 3; i++) { const st = full(i), r = M.review(st, M.measure(st.mark)); assert.equal(r.passed, 8, `${i}: ${JSON.stringify(r.ok)}`); near(r.est.cost, r.est.rows.reduce((a, x) => a + x.cost, 0)); const rich = M.review({...st, mark: {...st.mark, level: 0}, make: {card: 2, cup: 2, sign: 2}}, M.measure(st.mark)); assert.ok(!rich.ok.cost && !rich.ok.days); }
    const e = M.estimate(full(0)); assert.equal(e.days, 2 + 5);
});
test("uyğunsuzluq dəsti: 5 fərqli pozuntu, telefonda şrift və sahə yoxdur, səhv həddi işləyir", () => {
    for (let n = 0; n < 60; n++) { const s = M.auditSet(n), bad = s.items.filter(x => x.fault); assert.equal(s.items.length, 8); assert.equal(new Set(bad.map(x => x.fault)).size, 5); assert.ok(bad.every(x => x.kind !== "phone" || !["font", "guard"].includes(x.fault))); }
    const a = M.newAudit(3), s = M.auditSet(3), clean = s.items.findIndex(x => !x.fault); assert.equal(M.accuse(a, clean, "tilt"), "slip"); s.items.forEach((x, i) => { if (x.fault) assert.equal(M.accuse(a, i, x.fault), "hit"); }); assert.ok(M.auditDone(a)); a.slips = 3; assert.ok(!M.auditDone(a));
});
test("tapşırıqlar: paneldə həll altısını da bağlayır, yanlış təhvil bağlamır", () => {
    for (const width of [1440, 390]) {
        const bad = open(width); bad.press("Müştəriyə göstər"); assert.deepEqual([...bad.done], []); bad.close();
        const L = open(width, {...full(0), mark: {...full(0).mark, sign: "leaf"}}); L.press("Uyğunsuzluq"); M.auditSet(0).items.forEach((x, i) => { if (x.fault) { L.press(String(i + 1)); L.press(M.FAULTS[x.fault]); } }); L.press("Müştəriyə göstər"); L.run(20);
        assert.deepEqual([...L.done].sort(), meta.tasks.map(t => t.id).sort()); L.close();
    }
});
test("kətan: nişan kartda sürüşdürülür", () => { const L = open(1440, {...full(0), view: "guard"}); L.drag([40 + 39 * 8.2, 84 + 18 * 8.2], [40 + 55 * 8.2, 84 + 18 * 8.2]); near(L.inst.save().pos.x, 55, 0.1); L.close(); });
