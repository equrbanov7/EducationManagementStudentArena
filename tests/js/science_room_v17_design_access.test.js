"use strict";
// Rəng əlçatanlığı (design_access): simulyasiya, itən cütlər, WCAG hədləri, hər tapşırığın həlli (ilkin vəziyyət heç birini bağlamır).
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let M, E, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-design_access-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOM, "kit"), path.join(tmp, "kit"), {recursive: true}); fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (/^(design_access|design_ui|design_color_model)/.test(f)) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, innerWidth: 1440, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0});
    dom.window.HTMLCanvasElement.prototype.getContext = () => fakeG();
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    kit = (await load("kit/index.js")).kit; M = await load("experiments/design_access_model.js"); E = (await load("experiments/design_access.js")).default;
});
/** Saxta 2D kontekst: bütün çəkmə çağırışlarını qəbul edir, sonsuz/NaN koordinatı isə tutur. */
function fakeG() {
    const grad = {addColorStop() {}};
    return new Proxy({}, {get: (t, k) => (k in t ? t[k] : k === "measureText" ? s => ({width: String(s).length * 9}) : /^create/.test(String(k)) ? () => grad : (...a) => { for (const v of a) if (typeof v === "number") assert.ok(Number.isFinite(v), `${String(k)}(${a})`); }), set: (t, k, v) => { t[k] = v; return true; }});
}
function fakeStage(W, H) {
    const hooks = {update: [], background: [], overlay: []}, g = fakeG(), box = document.createElement("div"), canvas = document.createElement("canvas"); box.append(canvas);
    const st = {W, H, canvas, time: 0, objects: [], pointer: {x: -1, y: -1, inside: false},
        add(o) { st.objects.push(o); return o; }, on(k, fn) { hooks[k].push(fn); }, tween(o, to) { Object.assign(o, to); return Promise.resolve(); }, shake() {},
        frames(n = 3, dt = 0.05) { for (let i = 0; i < n; i++) { st.time += dt; for (const f of hooks.update) f(dt, dt); for (const o of st.objects) o.update?.(dt, st, dt); for (const f of hooks.background) f(g, st); for (const o of st.objects) o.draw?.(g, st, {}); } },
        at: p => st.objects.filter(o => o.hit?.(p)).sort((a, b) => (b.z ?? 0) - (a.z ?? 0))[0] || null,
        tap(x, y) { const p = {x, y}, o = st.at(p); assert.ok(o, `(${x}, ${y}) nöqtəsində əşya yoxdur`); const h = o.onPointerDown?.(p, {}); if (h) h.up?.(p); else o.onClick?.(p); st.frames(1); },
        drag(a, b) { const o = st.at(a); assert.ok(o, "sürükləmək üçün əşya yoxdur"); const h = o.onPointerDown(a, {}); h.move({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}); h.move(b); h.up(b); st.frames(1); },
    };
    return st;
}
/** Təcrübəni saxta qabıqda açır: width — brauzerin eni (1440 və ya telefon, 390). Panel həqiqi kit/panel.js-dir. */
function open({width = 1440, saved = null} = {}) {
    global.innerWidth = width;
    const side = document.createElement("div"), bottom = document.createElement("div"), done = new Set(), toasts = [], stage = fakeStage(E.width, E.height);
    const inst = E.mount({kit, stage, side: kit.createPanel(side), bottom: kit.createPanel(bottom), saved, changed() {}, toast: t => toasts.push(t), hint() {}, announce() {}, sound: {play() {}}, complete: id => done.add(id)});
    const press = (label, group) => { const b = [...side.querySelectorAll("button")].find(x => x.textContent.trim() === label && (!group || x.closest(".lab-chips")?.getAttribute("aria-label") === group)); assert.ok(b, `düymə tapılmadı: ${label}`); b.click(); stage.frames(1); };
    stage.frames(2); return {inst, stage, side, done, toasts, press};
}
const set = (st, o) => { for (const [k, [color, cue = "none"]] of Object.entries(o)) st[k] = {color, cue}; return st; };
const FIX = {metro: {a: [0], b: [4, "shape"], c: [8, "text"], d: [10, "pattern"], e: [9]}, chart: {a: [0], b: [9], c: [10], d: [13]}, form: {bad: [1, "text"], note: [9], send: [9]}, alert: {a: [5, "shape"], b: [12, "text"], c: [0, "pattern"], d: [9]}};

test("WCAG numbers and the simulation: white and grey stay, red meets green for deutan", () => {
    assert.ok(Math.abs(M.contrast("#000000", "#ffffff") - 21) < 1e-9); assert.ok(Math.abs(M.contrast("#767676", "#ffffff") - 4.54) < 0.01); assert.ok(Math.abs(M.contrast("#949494", "#ffffff") - 3.03) < 0.02);
    for (const k of M.KINDS) for (const h of ["#ffffff", "#000000", "#808080"]) assert.ok(M.differ(h, M.see(h, k)) < 0.6, `${k} ${h} → ${M.see(h, k)}`);
    const [red, green, blue, amber] = [0, 4, 8, 2].map(i => M.COLORS[i]); assert.ok(M.differ(red, green) > 50 && M.differ(red, green, "deutan") < 5); assert.ok(M.differ(blue, amber, "deutan") > 40 && M.differ(blue, amber, "protan") > 40);
    const g = M.see(red, "mono"); assert.equal(g.slice(1, 3), g.slice(3, 5)); assert.ok(Math.abs(M.luminance(g) - M.luminance(red)) < 0.005, "monoxromda parlaqlıq qalır"); assert.equal(M.see(red, "normal"), red);
});
test("a pair is lost only when it differs normally, merges in the simulation and has no other cue", () => {
    const s = M.START().metro; assert.equal(M.pairInfo(s, "a", "b", "deutan").lost, true); assert.equal(M.pairInfo(s, "a", "c", "deutan").lost, false);
    s.b.cue = "shape"; const p = M.pairInfo(s, "a", "b", "deutan"); assert.equal(p.lost, false); assert.equal(p.apart, true); assert.equal(M.hasPair("form", "bad", "ok"), true); assert.equal(M.hasPair("form", "note", "ok"), false);
});
test("start passes nothing, the solutions pass, near misses do not", () => {
    const S = M.START(); for (const k of M.SCENE_KEYS) { assert.equal(M.PASS[k](M.inspect(k, S[k]), S[k]), false, k); const f = set(M.START()[k], FIX[k]), r = M.inspect(k, f); assert.equal(M.PASS[k](r, f), true, k + JSON.stringify([r.weak, r.kinds])); }
    const m = M.inspect("metro", set(M.START().metro, FIX.metro)); assert.equal(m.moves, 4); assert.equal(M.few(m), true);
    const c = set(M.START().chart, FIX.chart); c.a.cue = "text"; assert.equal(M.PASS.chart(M.inspect("chart", c), c), false, "qrafikdə nişansız həll tələb olunur");
    const f = set(M.START().form, FIX.form); f.bad.cue = "pattern"; assert.equal(M.PASS.form(M.inspect("form", f), f), false); const a = set(M.START().alert, FIX.alert); a.a.color = 4; assert.equal(M.PASS.alert(M.inspect("alert", a), a), false);
});
for (const width of [1440, 390]) test(`mount at ${width}: nothing is done at start, all six can be closed by hand`, () => {
    const a = open({width}), names = M.SCENE_KEYS.map(k => M.SCENES[k].name); for (const n of names) for (const k of M.KINDS) { a.press(n); a.press(M.NAMES[k]); a.stage.frames(2); } assert.equal(a.done.size, 0);
    const F = "Birinci element (düzəldilir)", claim = (s, k, x, y) => { a.press(M.SCENES[s].name); a.press(M.NAMES[k]); a.press(x, F); a.press(y, "İkinci element"); a.press("Bu cüt itir"); };
    claim("metro", "deutan", "Sahil xətti", "Liman xətti"); assert.equal(a.inst.save().found.length, 0); claim("metro", "deutan", "Sahil xətti", "Bağ xətti"); claim("metro", "deutan", "Bağ xətti", "Sahil xətti"); assert.equal(a.inst.save().found.length, 1, "eyni cüt iki dəfə sayılmır");
    claim("metro", "deutan", "Liman xətti", "Qala xətti"); claim("form", "deutan", "Düzgün sahə", "Səhv sahə"); assert.ok(!a.done.has("find"), "ikinci görmə növü lazımdır"); claim("form", "protan", "Düzgün sahə", "Səhv sahə"); assert.ok(a.done.has("find"));
    for (const [k, fix] of Object.entries(FIX)) { a.press(M.SCENES[k].name); for (const [id, [color, cue]] of Object.entries(fix)) { a.press(M.SCENES[k].els.find(e => e.id === id).name, F); a.press(M.COLOR_NAMES[color], "Rəng"); if (cue) a.press(M.CUES[cue], "Nişan"); } assert.ok(a.done.has(k), k); a.stage.frames(3); } assert.equal(a.done.size, 6);
    const b = open({width, saved: JSON.parse(JSON.stringify(a.inst.save()))}); assert.deepEqual(b.inst.save(), a.inst.save()); b.inst.reset(); b.stage.frames(2); assert.deepEqual(b.inst.save().state, M.START()); b.inst.destroy();
});
test("canvas: the curtain is dragged, elements are picked and recoloured by touch", () => {
    const a = open({width: 390}); a.stage.frames(60); a.stage.drag({x: 300, y: 488}, {x: 150, y: 488}); assert.ok(Math.abs(a.inst.save().curtain - (150 - 10) / 580) < 0.01);
    a.stage.tap(30 + 193, 626); a.stage.tap(14 + 14 + 5 * 69.4, 770); assert.equal(a.inst.save().state.metro.b.color, 5); a.stage.tap(320, 880); assert.equal(a.inst.save().state.metro.b.cue, "shape");
});
test("broken saves do not break the mount", () => { for (const saved of [{}, {state: 4, found: "x", rows: {}, curtain: "z"}, {scene: "toString", kind: "normal", state: {metro: {a: {color: 99, cue: "toString"}, b: null}, form: {note: {color: 3, cue: "text"}}}, found: ["metro|deutan|a|z", 4, "a|b"]}]) { const o = open({saved}); o.stage.frames(3); assert.equal(o.inst.save().found.length, 0); } });
test("picture() returns the work itself, long side 1600, on both screen sizes", () => { for (const width of [1440, 390]) { const a = open({width}), before = a.inst.save(), cv = a.inst.picture(); assert.equal(cv.tagName, "CANVAS"); assert.equal(Math.max(cv.width, cv.height), 1600); assert.ok(cv.height > 600); assert.notEqual(cv, a.stage.canvas); assert.deepEqual(a.inst.save(), before); } });
