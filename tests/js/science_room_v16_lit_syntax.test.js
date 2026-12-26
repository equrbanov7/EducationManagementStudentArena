"use strict";
// «Cümlə üzvləri»: cümlələrin və təhlillərin bütövlüyü, yoxlama, sadə / mürəkkəb, tapşırıqların əlçatanlığı (saxta qabıqda tam keçid).
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let M, E, S, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-lit_syntax-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["kit", "shared"]) fs.cpSync(path.join(ROOM, dir), path.join(tmp, dir), {recursive: true});
    fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (f.startsWith("lit_syntax")) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0});
    dom.window.HTMLCanvasElement.prototype.getContext = () => fakeG();
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    kit = (await load("kit/index.js")).kit; M = await load("experiments/lit_syntax_model.js"); S = await load("experiments/lit_syntax_scene.js"); E = (await load("experiments/lit_syntax.js")).default;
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
const right = s => ({roles: s.w.map(x => x[1]), links: s.w.map((x, i) => (x[2] >= 0 ? [i, x[2]] : null)).filter(Boolean)});
test("sentences: one subject and one predicate each, modifiers hang on nouns, the links form a tree", () => {
    assert.ok(M.SENTENCES.length >= 16); assert.equal(new Set(M.SENTENCES.map(s => s.id)).size, M.SENTENCES.length); assert.deepEqual(M.ROLE_IDS, ["M", "X", "T", "Y", "Z"]);
    for (const s of M.SENTENCES) {
        const roles = s.w.map(x => x[1]), n = s.w.length; assert.ok(n >= 3 && n <= 5, s.id); assert.equal(roles.filter(r => r === "M").length, 1, s.id); assert.equal(roles.filter(r => r === "X").length, 1, s.id);
        assert.equal(roles.at(-1), "X", s.id + ": xəbər sonda"); assert.ok(/^\p{Lu}/u.test(s.w[0][0]), s.id);
        s.w.forEach(([t, r, head, q], i) => {
            assert.ok(M.ROLE_IDS.includes(r) && /\?$/.test(q) && t.length > 0, `${s.id}: ${t}`);
            if (r === "X") assert.equal(head, -1); else { assert.ok(head >= 0 && head < n && head !== i, `${s.id}: ${t}`); if (r === "Y") { assert.equal(head, i + 1, `${s.id}: təyin ismin qarşısında durur`); assert.ok(["M", "T", "Z"].includes(roles[head])); } else assert.equal(roles[head], "X", `${s.id}: ${t}`); }
        });
        assert.equal(M.links(s).length, n - 1); assert.equal(new Set(M.links(s)).size, n - 1);
        // hər sözdən xəbərə çatmaq olur (dövr yoxdur)
        s.w.forEach((_, i) => { let k = i, steps = 0; while (s.w[k][2] >= 0 && steps++ < n) k = s.w[k][2]; assert.equal(s.w[k][1], "X"); });
        assert.equal(M.text(s), s.w.map(x => x[0]).join(" ") + ".");
    }
    assert.ok(M.SENTENCES.filter(M.hasAll).length >= 2); for (const r of M.ROLE_IDS) assert.ok(M.SENTENCES.filter(s => s.w.some(x => x[1] === r)).length >= 8, r);
    assert.equal(M.CLASSIFY.length, 10); for (const c of M.CLASSIFY) { assert.equal(c.simple, c.bases.length === 1, c.id); assert.ok(c.note.length > 30 && /\.$/.test(c.t)); if (!c.simple) assert.ok(/,| və /.test(c.t), c.id); }
    assert.ok(M.CLASSIFY.filter(c => c.simple).length >= 3 && M.CLASSIFY.filter(c => !c.simple).length >= 3);
});
test("check: blank work fails, the stored parse passes, link direction does not matter, extras are reported", () => {
    for (const s of M.SENTENCES) {
        const blank = M.check(s, null); assert.ok(!blank.core && !blank.roles && !blank.tree, s.id); assert.equal(blank.right, 0);
        const r = M.check(s, right(s)); assert.ok(r.core && r.roles && r.tree, s.id); assert.deepEqual([r.wrong, r.extra, r.missing], [[], [], []]);
        assert.ok(M.check(s, {roles: right(s).roles, links: right(s).links.map(p => [p[1], p[0]])}).tree);
        const allX = M.check(s, {roles: s.w.map(() => "X"), links: []}); assert.ok(!allX.core && !allX.roles);
    }
    const s = M.sentence("s01"), w = right(s);   // Balaca qız maraqlı kitab oxuyur.
    const core = M.check(s, {roles: [null, "M", null, null, "X"], links: []}); assert.ok(core.core && !core.roles && !core.tree); assert.equal(core.right, 2); assert.deepEqual(core.marked, []);
    const swap = M.check(s, {roles: ["Y", "M", "Y", "Z", "X"], links: w.links}); assert.ok(swap.core && !swap.roles && swap.tree); assert.deepEqual(swap.wrong, [3]); assert.deepEqual(swap.marked, [3]);
    const far = M.check(s, {roles: w.roles, links: [...w.links.filter(p => p[0] !== 0), [0, 4]]}); assert.ok(far.roles && !far.tree); assert.deepEqual(far.extra, ["0-4"]); assert.deepEqual(far.missing, ["0-1"]); assert.equal(far.linked, 3);
    assert.equal(M.key(4, 1), "1-4"); assert.deepEqual(M.cleanWork({roles: ["M", "Q", 5], links: [[0, 1], [1, 0], [2, 2], [0, 9], "x", [1, 2]]}, 3), {roles: ["M", null, null], links: [[0, 1], [1, 2]]});
    assert.deepEqual(M.solution(s)[0], {t: "Balaca", role: "Y", q: "necə?", head: "qız"}); assert.equal(M.solution(s)[4].head, "—");
});
test("journal and goals: «clean» counts only the first check; an empty journal solves nothing", () => {
    assert.ok(Object.values(M.goals({}, {})).every(v => v === false));
    const s = M.sentence("s08"), log = {}; assert.ok(M.hasAll(s) && !M.hasAll(M.sentence("s02")));
    M.record(log, s, M.check(s, {roles: right(s).roles, links: []})); assert.deepEqual(log.s08, {core: true, roles: true, tree: false, clean: false});
    M.record(log, s, M.check(s, right(s))); assert.deepEqual(log.s08, {core: true, roles: true, tree: true, clean: false}); M.record(log, s, M.check(s, null)); assert.ok(log.s08.tree);
    assert.ok(M.goals(log, {}).five && !M.goals(log, {}).core);
    for (const z of M.SENTENCES.slice(0, 5)) M.record(log, z, M.check(z, right(z))); const g = M.goals(log, {}); assert.ok(g.core && g.roles && g.tree && g.clean);
    const clog = {}; M.CLASSIFY.forEach((c, i) => { clog[c.id] = {first: i >= 3}; }); assert.ok(!M.goals({}, clog).klass); clog.c01.first = true; assert.ok(M.goals({}, clog).klass); delete clog.c10; assert.ok(!M.goals({}, clog).klass);
    assert.deepEqual(M.cleanLog({s01: {core: 1, roles: true, tree: false, clean: true}, zz: {}}), {s01: {core: false, roles: true, tree: false, clean: false}}); assert.deepEqual(M.cleanClass({c01: {first: true}, c02: 3, q: {}}), {c01: {first: true}});
    assert.deepEqual(M.deck(4), M.deck(4)); assert.notDeepEqual(M.deck(4), M.deck(5)); assert.deepEqual([...M.deck(8)].sort(), M.SENTENCES.map(z => z.id).sort()); assert.deepEqual([...M.classDeck(8)].sort(), M.CLASSIFY.map(c => c.id).sort());
});
test("scene geometry: every sentence fits the page and words can be hit", () => {
    for (const s of M.SENTENCES) {
        const L = S.layoutWords(s.w.map(x => x[0])); assert.ok(L.boxes[0].x >= S.PAGE.x + 20 && L.boxes.at(-1).x + L.boxes.at(-1).w <= S.PAGE.x + S.PAGE.w - 20, s.id);
        L.boxes.forEach((b, i) => { assert.equal(S.wordAt(L, {x: b.cx, y: S.WORD_Y}), i); if (i) assert.ok(b.x - 8 > L.boxes[i - 1].x + L.boxes[i - 1].w + 8); }); assert.equal(S.wordAt(L, {x: L.boxes[0].cx, y: S.WORD_Y + 120}), -1);
        assert.ok(S.arcTop(0, s.w.length - 1) > S.PAGE.y + 20);
    }
    for (let i = 0; i < 6; i++) assert.ok(S.penRect(i).x + S.penRect(i).w <= 1180 && S.penRect(i).y > S.PAGE.y + S.PAGE.h);
});
test("mounted: nothing is solved at the start; marking, linking and sorting sentences solve all six tasks", () => {
    const lab = open(null), {stage, done, press} = lab, state = () => lab.inst.save(), cur = () => M.sentence(M.deck(state().seed)[state().pos]);
    const at = (s, i) => ({x: S.layoutWords(s.w.map(x => x[0])).boxes[i].cx, y: S.WORD_Y}), pen = id => { const q = S.penRect(id ? M.ROLE_IDS.indexOf(id) : 5); stage.tap({x: q.x + 20, y: q.y + 20}); };
    stage.frames(4); assert.equal(done.size, 0); assert.deepEqual(E.tasks.map(t => t.id), ["esas", "uzvler", "agac", "sehvsiz", "bes-uzv", "sade-murekkeb"]);
    press("Yoxla"); assert.match(lab.toasts.at(-1), /Əvvəlcə sözləri işarələyin/); assert.deepEqual(state().log, {});
    // birinci cümlə: əvvəl yalnız qrammatik əsas, sonra hər şey; «ilk yoxlamada səhvsiz» sayılmır
    let s = cur(); s.w.forEach((x, i) => { if (x[1] === "M" || x[1] === "X") { pen(x[1]); stage.tap(at(s, i)); } }); stage.frames(2); press("Yoxla"); stage.frames(3);
    assert.deepEqual(state().log[s.id], {core: true, roles: false, tree: false, clean: false});
    stage.tap(at(s, 0)); assert.equal(state().works[s.id].roles[0], "X"); pen(""); stage.tap(at(s, 0)); assert.equal(state().works[s.id].roles[0], null);          // səhv işarə və pozan
    stage.drag(at(s, 0), at(s, 1)); assert.equal(state().works[s.id].links.length, 1); stage.drag(at(s, 1), at(s, 0)); assert.equal(state().works[s.id].links.length, 0);   // eyni cüt ikinci dəfə — ox silinir
    const solve = viaChips => { s = cur(); s.w.forEach((x, i) => { if (viaChips) press(M.role(x[1]).name, "Qələm"); else pen(x[1]); stage.tap(at(s, i)); if (x[2] >= 0) stage.drag(at(s, i), at(s, x[2])); }); stage.frames(2); press("Yoxla"); stage.frames(3); };
    solve(false); assert.deepEqual(state().log[s.id], {core: true, roles: true, tree: true, clean: false}); assert.ok(!done.has("sehvsiz")); assert.equal(lab.bottom.querySelectorAll("table")[0].querySelectorAll("tbody tr").length, s.w.length);
    for (let n = 1; n < M.SENTENCES.length; n++) { press("Növbəti"); solve(n % 2 === 0); assert.equal(state().log[s.id].clean, true, s.id); }
    assert.deepEqual([...done].sort(), ["agac", "bes-uzv", "esas", "sehvsiz", "uzvler"]); assert.equal(Object.keys(state().log).length, M.SENTENCES.length);
    press("Təmizlə"); assert.ok(state().works[s.id].roles.every(r => r === null) && !state().works[s.id].links.length); press("Əvvəlki"); stage.frames(2);
    // sadə / mürəkkəb: bir səhv cavab, qalanları ilk cəhddə
    press("Sadə, yoxsa mürəkkəb?", "Dəstə"); stage.frames(3); const btn = simple => { const q = S.CLASS_BTN.find(b => b.simple === simple); return {x: q.x + 30, y: q.y + 30}; };
    const first = M.classItem(M.classDeck(state().seed)[0]); stage.tap(btn(!first.simple)); stage.frames(3); assert.deepEqual(state().clog, {}); assert.equal(state().missed[first.id], true);
    M.classDeck(state().seed).forEach((id, k) => { const c = M.classItem(id); if (k % 2) press(c.simple ? "Sadə" : "Mürəkkəb", "Cavabınız"); else stage.tap(btn(c.simple)); stage.frames(2); if (k < 9) assert.ok(!done.has("sade-murekkeb")); press("Növbəti"); });
    assert.equal(done.size, 6); assert.equal(state().clog[first.id].first, false); assert.equal(Object.values(state().clog).filter(c => c.first).length, 9);
    const saved = JSON.parse(JSON.stringify(state())), again = open(saved); again.stage.frames(3); assert.equal(again.done.size, 6); assert.deepEqual(again.inst.save().log, saved.log); assert.deepEqual(again.inst.save().clog, saved.clog); assert.equal(again.inst.save().mode, "class");
    again.press("Yeni dəstə"); assert.deepEqual(again.inst.save().clog, {}); again.press("Cümlə üzvləri", "Dəstə"); again.press("Yeni dəstə"); again.stage.frames(2); assert.deepEqual(again.inst.save().log, {}); again.inst.reset(); assert.equal(again.inst.save().seed, 2026); again.inst.destroy();
    for (const junk of ["zzz", 7, {seed: "x", mode: 4, pos: -9, cpos: 99, pen: "W", log: {s01: 4}, clog: "q", works: {s01: {roles: "MX", links: [[0, 0], 5]}, zz: 1}, missed: [1], rows: 3}]) { const o = open(junk); o.stage.frames(2); assert.equal(o.done.size, 0); o.press("Yoxla"); o.inst.destroy(); }
});
