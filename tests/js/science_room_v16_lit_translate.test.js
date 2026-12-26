"use strict";
// «Tərcümə emalatxanası»: cümlələrin bütövlüyü, toxumlu dəstə, yoxlama, tapşırıqların əlçatanlığı (saxta qabıqda tam keçid).
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let M, E, S, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-lit_translate-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["kit", "shared"]) fs.cpSync(path.join(ROOM, dir), path.join(tmp, dir), {recursive: true});
    fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (f.startsWith("lit_translate")) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0});
    dom.window.HTMLCanvasElement.prototype.getContext = () => fakeG();
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    kit = (await load("kit/index.js")).kit; M = await load("experiments/lit_translate_model.js"); S = await load("experiments/lit_translate_scene.js"); E = (await load("experiments/lit_translate.js")).default;
});
/** Saxta 2D kontekst: bütün çəkmə çağırışlarını qəbul edir, mətnin enini hərf sayına görə verir. */
function fakeG() {
    const grad = {addColorStop() {}};
    return new Proxy({}, {get: (t, k) => (k in t ? t[k] : k === "measureText" ? s => ({width: String(s).length * 10}) : /^create/.test(String(k)) ? () => grad : () => {}), set: (t, k, v) => { t[k] = v; return true; }});
}
/** Saxta səhnə: kit/stage.js-in jest qaydalarını təkrarlayır (toxunma, sürükləmə, zonalar), kadrları əl ilə çəkir. */
function fakeStage() {
    const hooks = {update: [], background: [], overlay: []}, g = fakeG(), inside = (z, p) => p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h;
    const st = {W: 1200, H: 720, time: 0, objects: [], zones: [], pointer: {x: -1, y: -1, inside: false},
        add(o) { st.objects.push(o); o.home ??= {x: o.x, y: o.y}; return o; }, remove(o) { const i = st.objects.indexOf(o); if (i >= 0) st.objects.splice(i, 1); },
        zone(z) { st.zones.push(z); return z; }, removeZone(z) { const i = st.zones.indexOf(z); if (i >= 0) st.zones.splice(i, 1); },
        on(k, fn) { hooks[k].push(fn); }, tween(o, to) { Object.assign(o, to); return Promise.resolve(); }, shake() {}, changed() {}, returnHome() {},
        frames(n = 3, dt = 0.05) { for (let i = 0; i < n; i++) { st.time += dt; for (const f of hooks.update) f(dt, dt); for (const o of st.objects) o.update?.(dt, st, dt); for (const f of hooks.background) f(g, st); for (const o of st.objects) o.draw?.(g, st, {}); } },
        at(p) { return st.objects.filter(o => o.hit?.(p)).sort((a, b) => (b.z ?? 0) - (a.z ?? 0))[0] || null; },
        tap(p) { const o = st.at(p); assert.ok(o, `səhnədə (${Math.round(p.x)}, ${Math.round(p.y)}) nöqtəsində əşya yoxdur`); const h = o.onPointerDown?.(p, {}); if (h) h.up?.(p); else { if (o.draggable) { o.onGrab?.(p); o.onDrop?.(p, null, false); } o.onClick?.(p); } },
        drag(a, b) {
            const o = st.at(a); assert.ok(o, "sürükləmək üçün əşya yoxdur"); const h = o.onPointerDown?.(a, {});
            if (h) { h.move?.({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}); h.move?.(b); h.up?.(b); return; }
            o.onGrab?.(a); o.x = b.x; o.y = b.y; const z = st.zones.find(q => inside(q, b) && (!q.accepts || q.accepts(o)));
            if (z) z.onDrop?.(o, b); else o.onDrop?.(b, null, true);
        },
    };
    return st;
}
/** Təcrübəni saxta qabıqda açır; panel həqiqi kit/panel.js-dir, düymələr mətninə görə basılır. */
function open(saved) {
    const side = document.createElement("div"), bottom = document.createElement("div"), done = new Set(), toasts = [], stage = fakeStage();
    const inst = E.mount({kit, stage, side: kit.createPanel(side), bottom: kit.createPanel(bottom), saved, changed() {}, toast: t => toasts.push(t), hint() {}, announce() {}, sound: {play() {}}, complete: id => done.add(id)});
    const press = (label, scope) => { const b = [...side.querySelectorAll("button")].find(x => x.textContent.trim() === label && (!scope || x.closest(".lab-chips")?.getAttribute("aria-label") === scope)); assert.ok(b, `düymə tapılmadı: ${label}`); b.click(); };
    return {inst, stage, side, bottom, done, toasts, press};
}
const perm = (a, n) => a.length === n && [...a].sort((x, y) => x - y).every((v, i) => v === i);
test("sentences: enough of every kind, unique cards, alternatives are permutations that keep the predicate last", () => {
    assert.ok(M.ITEMS.length >= 18); assert.equal(new Set(M.ITEMS.map(x => x.id)).size, M.ITEMS.length); assert.deepEqual(M.KINDS.map(k => k.id), ["order", "friend", "idiom", "agree"]);
    for (const k of M.KINDS) assert.ok(M.ITEMS.filter(x => x.kind === k.id).length >= M.GOALS[k.id] + 1, k.id);
    assert.ok(M.GOALS.total <= M.ITEMS.length && M.GOALS.streak <= M.ITEMS.length);
    for (const it of M.ITEMS) {
        const all = M.texts(it); assert.ok(it.az.length >= 2 && it.az.length <= 5 && it.extra.length >= 1 && it.note.length > 40 && /[.?!]$/.test(it.en), it.id);
        assert.equal(new Set(all).size, all.length, it.id + ": təkrarlanan kart"); assert.ok(all.every(t => t === t.trim() && t.length > 0 && !/[.?!,]$/.test(t)), it.id);
        for (const a of M.answers(it)) { assert.ok(perm(a, it.az.length), it.id); assert.equal(a.at(-1), it.az.length - 1, it.id + ": xəbər sonda qalmalıdır"); }
        assert.equal(new Set(M.answers(it).map(String)).size, M.answers(it).length); assert.equal(/\?$/.test(it.en), it.end === "?", it.id);
    }
});
test("deck and tray are seeded: same seed, same order; the tray never shows the answer ready-made", () => {
    assert.deepEqual(M.deck(5), M.deck(5)); assert.notDeepEqual(M.deck(5), M.deck(6)); assert.deepEqual([...M.deck(9)].sort(), M.ITEMS.map(x => x.id).sort()); assert.deepEqual([...M.deck(3, "idiom")].sort(), M.ITEMS.filter(x => x.kind === "idiom").map(x => x.id).sort());
    const r = M.seeded(42), a = [r(), r(), r()], r2 = M.seeded(42); assert.deepEqual(a, [r2(), r2(), r2()]); assert.ok(a.every(v => v >= 0 && v < 1));
    for (let seed = 1; seed <= 40; seed++) for (const it of M.ITEMS) { const t = M.tray(it, seed); assert.ok(perm(t, M.texts(it).length)); assert.deepEqual(t, M.tray(it, seed)); assert.ok(!M.check(it, t.slice(0, it.az.length)).ok || it.alt, `${it.id} / ${seed}`); assert.ok(!t.slice(0, it.az.length).every((v, i) => v === i)); }
});
test("check: right order passes, a spare card or a wrong order is named, empty slots are not an attempt", () => {
    const o2 = M.item("o2"), f1 = M.item("f1"), a4 = M.item("a4");
    assert.ok(M.check(o2, [0, 1, 2, 3]).ok); assert.ok(M.check(o2, [1, 0, 2, 3]).ok); assert.equal(M.check(o2, [0, 1, 3, 2]).why, "order"); assert.equal(M.check(o2, [0, 1, 2, null]).why, "empty"); assert.equal(M.check(o2, [0, 1, 2]).why, "empty");
    assert.deepEqual(M.check(o2, [0, 1, 2, 4]), {ok: false, why: "extra", cards: [4]}); assert.equal(M.check(o2, [0, 0, 2, 3]).why, "extra"); assert.equal(M.check(o2, null).why, "empty");
    assert.deepEqual(M.check(f1, [0, 3, 2]), {ok: false, why: "extra", cards: [3]}); assert.equal(M.check(f1, [1, 0, 2]).why, "order"); assert.equal(M.check(a4, [0, 3, 2]).why, "extra");
    for (const it of M.ITEMS) { assert.ok(M.answers(it).every(a => M.check(it, a).ok)); assert.ok(!M.check(it, [...M.answers(it)[0]].reverse()).ok, it.id); }
});
test("sentence text: capital first letter (i → İ, ı → I), final mark, the solutions read as written", () => {
    assert.equal(M.cap("iki"), "İki"); assert.equal(M.cap("ıslaq"), "Islaq"); assert.equal(M.cap("əsl"), "Əsl"); assert.equal(M.cap("Leyla"), "Leyla"); assert.equal(M.cap(""), "");
    const want = {o1: "Tələbə kitab oxuyur.", o6: "Sən harada yaşayırsan?", f1: "Mən jurnal aldım.", f6: "Əsl səbəb budur.", i1: "Şıdırğı yağış yağır.", i4: "Biz ayda-ildə bir dəfə görüşürük.", a1: "Biz tələbəyik.", a3: "Mənim iki qardaşım var.", a6: "Siz müəllimsiniz?"};
    for (const [id, text] of Object.entries(want)) assert.equal(M.solution(M.item(id)), text);
    assert.equal(M.sentence(M.item("o2"), [1, 0, 2, 3]), "Hər səhər bacım çay içir."); assert.equal(M.sentence(M.item("o2"), [1, null, 2], false), "Hər səhər çay"); assert.equal(M.sentence(M.item("o2"), []), "");
});
test("goals: an empty journal solves nothing, the thresholds are exact", () => {
    assert.ok(Object.values(M.goals({}, 0)).every(v => v === false));
    const log = {}; for (const it of M.ITEMS.filter(x => x.kind === "friend").slice(0, M.GOALS.friend - 1)) log[it.id] = {first: true};
    assert.ok(!M.goals(log, 0).friend); log.f7 = {first: false}; assert.ok(M.goals(log, 0).friend); assert.deepEqual([M.tally(log).friend, M.tally(log).first], [M.GOALS.friend, M.GOALS.friend - 1]);
    assert.ok(!M.goals(log, M.GOALS.streak - 1).streak && M.goals(log, M.GOALS.streak).streak); for (const it of M.ITEMS) log[it.id] = {first: true}; assert.ok(Object.values(M.goals(log, 6)).every(Boolean));
    assert.deepEqual(M.cleanLog({o1: {first: 1}, zz: {first: true}, f1: "x", f2: {first: true}}), {o1: {first: false}, f2: {first: true}});
    assert.equal(M.nextOpen(["o1", "f2", "i1"], {f2: {}}, 0), 2); assert.equal(M.nextOpen(["o1", "f2"], {o1: {}, f2: {}}, 0), -1);
});
test("scene geometry: slots and tray places stay on the canvas and do not overlap", () => {
    for (const it of M.ITEMS) {
        const rects = S.slotRects(it.az.length), ws = M.tray(it, 1).map(i => S.cardW(M.texts(it)[i])), hs = S.homes(ws);
        assert.ok(rects[0].x >= 40 && rects.at(-1).x + rects.at(-1).w <= 1160); rects.forEach((r, i) => i && assert.ok(r.x >= rects[i - 1].x + rects[i - 1].w));
        hs.forEach((h, i) => { assert.ok(h.x - ws[i] / 2 >= 20 && h.x + ws[i] / 2 <= 1180 && h.y + S.CARD_H / 2 <= 716 && h.y - S.CARD_H / 2 > S.SLOT.y + S.SLOT.h / 2, it.id); for (let j = 0; j < i; j++) if (hs[j].y === h.y) assert.ok(Math.abs(hs[j].x - h.x) >= (ws[i] + ws[j]) / 2); });
    }
    assert.deepEqual(S.wrap("bir iki üç dörd", 70, t => t.length * 10), ["bir iki", "üç dörd"]);
});
test("mounted: nothing is solved at the start; a wrong card breaks the streak; translating the deck solves all six tasks", () => {
    const lab = open(null), {stage, done, press} = lab, cards = () => stage.objects.filter(o => o.draggable && typeof o.t === "string"), card = id => cards().find(c => c.id === id), state = () => lab.inst.save();
    const cur = () => M.item(M.deck(state().seed, state().kind)[state().pos]);
    stage.frames(4); assert.equal(done.size, 0); assert.deepEqual(E.tasks.map(t => t.id), ["soz-sirasi", "yalanci-dost", "idiom", "uzlasma", "seriya", "emalatxana"]);
    press("Yoxla"); assert.match(lab.toasts.at(-1), /xanaları doldurun/); assert.deepEqual(state().log, {});
    // birinci cümlə: əvvəlcə artıq kartla (səhv), sonra düz
    let it = cur(); const wrong = [...M.answers(it)[0]]; wrong[0] = it.az.length;
    wrong.forEach((id, s) => stage.drag({x: card(id).x, y: card(id).y}, {x: stage.zones[s].x + 20, y: stage.zones[s].y + 20})); assert.deepEqual(state().placed, wrong); stage.frames(2);
    press("Yoxla"); assert.equal(state().tried, true); assert.deepEqual(state().log, {}); stage.frames(3);
    press("Kartları qaytar"); assert.ok(state().placed.every(v => v === null));
    const solve = () => { it = cur(); for (const id of M.answers(it)[0]) { const c = card(id); stage.tap({x: c.x, y: c.y}); } stage.frames(1); press("Yoxla"); stage.frames(2); };
    solve(); assert.deepEqual(state().log[it.id], {first: false}); assert.equal(state().streak, 0); assert.equal(card(0), cards()[cards().findIndex(c => c.id === 0)]); assert.equal(stage.at({x: card(0).x, y: card(0).y}), null);   // həll olunmuş kartlar kilidlidir
    // sürükləyib dolu xanaya buraxanda kartlar yerini dəyişir
    press("Növbəti cümlə"); it = cur(); const [a, b2] = M.answers(it)[0]; stage.tap({x: card(a).x, y: card(a).y}); stage.tap({x: card(b2).x, y: card(b2).y}); assert.deepEqual(state().placed.slice(0, 2), [a, b2]);
    stage.drag({x: card(b2).x, y: card(b2).y}, {x: stage.zones[0].x + 10, y: stage.zones[0].y + 10}); assert.deepEqual(state().placed.slice(0, 2), [b2, a]); stage.drag({x: card(a).x, y: card(a).y}, {x: 600, y: 700}); assert.equal(state().placed[1], null); press("Kartları qaytar");
    for (let n = 1; n < M.ITEMS.length; n++) { solve(); assert.equal(state().streak, n); if (n < M.GOALS.streak) assert.ok(!done.has("seriya")); if (n < M.ITEMS.length - 1) press("Davam"); }
    assert.equal(done.size, 6); assert.equal(Object.keys(state().log).length, M.ITEMS.length); press("Növbəti cümlə"); assert.match(lab.toasts.at(-1), /hamısı hazırdır/);
    assert.equal(lab.bottom.querySelectorAll("tbody tr").length, M.ITEMS.length);
    const saved = JSON.parse(JSON.stringify(state())), again = open(saved); again.stage.frames(3); assert.equal(again.done.size, 6); assert.deepEqual(again.inst.save().log, saved.log);
    for (const kind of M.KINDS) { again.press(kind.name, "Cümlələrin növü"); again.stage.frames(2); assert.equal(M.item(M.deck(saved.seed, kind.id)[again.inst.save().pos]).kind, kind.id); }
    again.press("Yeni dəstə"); again.stage.frames(2); assert.deepEqual(again.inst.save().log, {}); assert.equal(again.inst.save().seed, saved.seed + 1); again.inst.reset(); assert.equal(again.inst.save().seed, 2026); again.inst.destroy();
    for (const junk of ["zzz", 7, {seed: "x", kind: "none", pos: 999, log: {o1: 5, qq: {first: true}}, streak: -4, best: "n", placed: [9, 9, "a", 0, 0], tried: 1, rows: "r"}]) { const o = open(junk); o.stage.frames(2); assert.equal(o.done.size, 0); o.press("Yoxla"); o.inst.destroy(); }
});
