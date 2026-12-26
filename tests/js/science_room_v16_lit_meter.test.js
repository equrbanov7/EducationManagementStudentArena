"use strict";
// «Heca vəzni»: hecalama alqoritmi, nümunə bəndlərin ölçüsü / bölgüsü / qafiyəsi, tapşırıqların əlçatanlığı (saxta qabıqda tam keçid).
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOM = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
let M, E, S, kit;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-lit_meter-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["kit", "shared"]) fs.cpSync(path.join(ROOM, dir), path.join(tmp, dir), {recursive: true});
    fs.mkdirSync(path.join(tmp, "experiments"));
    for (const f of fs.readdirSync(path.join(ROOM, "experiments"))) if (f.startsWith("lit_meter")) fs.copyFileSync(path.join(ROOM, "experiments", f), path.join(tmp, "experiments", f));
    const dom = new JSDOM("<!doctype html><body></body>");
    Object.assign(global, {window: dom.window, document: dom.window.document, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0});
    dom.window.HTMLCanvasElement.prototype.getContext = () => fakeG();
    const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);
    kit = (await load("kit/index.js")).kit; M = await load("experiments/lit_meter_model.js"); S = await load("experiments/lit_meter_scene.js"); E = (await load("experiments/lit_meter.js")).default;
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
const stanza = id => M.stanza(id);
test("syllables: one vowel per syllable, single consonant moves on, clusters split before the last consonant", () => {
    const cases = {kitab: "ki-tab", "dəftər": "dəf-tər", saat: "sa-at", "ailə": "a-i-lə", "dördlük": "dörd-lük", elektrik: "e-lekt-rik", traktor: "trak-tor", elm: "elm", "ağappaq": "a-ğap-paq", "şəlalələr": "şə-la-lə-lər", "İşIQ": "İ-şIQ", "Çəmənlərdə": "Çə-mən-lər-də"};
    for (const [w, want] of Object.entries(cases)) assert.equal(M.syllabifyWord(w).join("-"), want);
    assert.deepEqual(M.syllabifyWord("s"), []); assert.equal(M.count("Bir, iki — üç! 2026 s"), 4); assert.equal(M.count(""), 0); assert.equal(M.count(null), 0);
    for (const z of M.STANZAS) for (const line of z.lines) { const a = M.analyse(line); assert.equal(a.n, [...M.lower(line)].filter(c => M.VOWELS.includes(c)).length, line); assert.equal(a.sylls.map(s => s.t).join(""), a.words.map(w => w.t).join("")); }
});
test("sample stanzas: declared metre, caesuras on word boundaries, rhyme scheme matches the line endings", () => {
    assert.deepEqual(M.STANZAS.map(z => z.meter), [7, 8, 11, 11, 7]); assert.ok([7, 8, 11].every(n => M.STANZAS.some(z => z.meter === n)));
    for (const z of M.STANZAS) {
        assert.equal(z.lines.length, 4); assert.equal(z.parts.reduce((a, b) => a + b, 0), z.meter);
        z.lines.forEach((line, i) => { const a = M.analyse(line); assert.equal(a.n, z.meter + (z.broken === i ? 1 : 0), line); if (z.broken !== i) assert.ok(M.onBounds(a, M.cutsOf(z.parts)), `${line}: ${M.label(z.parts)}`); });
        const last = z.lines.map(M.lastWord);
        for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const t = M.tail(last[i], last[j]); if (z.scheme[i] === z.scheme[j]) assert.ok(t >= 3 && last[i] !== last[j], `${last[i]} / ${last[j]}`); else assert.ok(t < 2, `${last[i]} / ${last[j]}`); }
    }
    assert.equal(stanza("bayati").scheme, "aaba"); assert.equal(M.oddLine(stanza("pozulmus").lines), stanza("pozulmus").broken); assert.equal(M.oddLine(stanza("bayati").lines), -1);
    // bayatı və birinci qoşmada bütün misralara ortaq yeganə söz sərhədi bölgünün özüdür
    for (const id of ["bayati", "qosma1"]) { const z = stanza(id), common = z.lines.map(l => M.analyse(l).bounds).reduce((a, b) => a.filter(k => b.includes(k))); assert.deepEqual(common, M.cutsOf(z.parts)); }
});
test("cuts, parts, scheme and rhythm helpers", () => {
    assert.deepEqual(M.sizes(11, [4, 8]), [4, 4, 3]); assert.deepEqual(M.cutsOf([4, 4, 3]), [4, 8]); assert.deepEqual(M.cutsOf([6, 5]), [6]); assert.equal(M.label([6, 5]), "6+5");
    assert.deepEqual(M.cleanCuts([8, 4, 4, "x", 0, 11, 2.5, 6], 11), [4, 6]); assert.deepEqual(M.cleanCuts(null, 7), []);
    assert.equal(M.scheme([2, 2, 0, 2]), "aaba"); assert.equal(M.scheme([1, 3, 1, 3]), "abab"); assert.equal(M.scheme([0, -1, 0, 0]), null); assert.equal(M.scheme([]), null);
    const b = M.beats(7, [4]); assert.equal(b.length, 7); assert.ok(b[4].at - b[3].at > b[3].at - b[2].at); assert.equal(b[0].at, 0);
});
test("own line: metre, word boundary and customary parts are all required", () => {
    const line = "Kitab mənim dostumdur";
    assert.deepEqual(M.ownCheck(line, [4]), {ok: true, n: 7, parts: [4, 3]}); assert.equal(M.ownCheck(line, []).why, "nocut"); assert.equal(M.ownCheck(line, [3]).why, "inside"); assert.equal(M.ownCheck(line, [2]).why, "parts");
    assert.equal(M.ownCheck("Payız gəldi", [2]).why, "meter"); assert.equal(M.ownCheck("Azərbaycanlılar", [3]).why, "short"); assert.equal(M.ownCheck("", [1]).why, "short");
});
test("tasks: a blank stanza solves nothing, the right caesuras and colours do", () => {
    for (const z of M.STANZAS) { const d = M.blank(); assert.equal(M.uniform(z, d), null); assert.ok(!M.bolguRight(z, d) && !M.schemeRight(z, d)); }
    const z = stanza("qosma2"), d = M.blank(); d.open.fill(true); d.cuts = z.lines.map(() => [4]); assert.deepEqual(M.uniform(z, d), [4, 7]); assert.ok(!M.bolguRight(z, d));
    d.cuts = z.lines.map(() => [4, 8]); assert.ok(M.bolguRight(z, d)); d.cuts[1] = [5, 8]; assert.ok(!M.bolguRight(z, d)); d.cuts[1] = [4, 8]; d.open[2] = false; assert.ok(!M.bolguRight(z, d));
    d.marks = [3, 1, 3, 1]; assert.ok(M.schemeRight(z, d)); d.marks = [0, 0, 1, 0]; assert.ok(!M.schemeRight(z, d));
    const c = M.clean({open: [true, "x", true], cuts: [[4, 99], [4], [3]], marks: [1, 9, "a", 0]}, z.lines); assert.deepEqual(c.open, [true, false, true, false]); assert.deepEqual(c.cuts, [[4], [], [3], []]); assert.deepEqual(c.marks, [1, -1, -1, 0]);
});
test("scene layout: beads stay inside the frame, gaps know word boundaries", () => {
    for (const z of M.STANZAS) for (const line of z.lines) for (const isOpen of [true, false]) {
        const a = M.analyse(line), L = S.layout(a, isOpen); assert.equal(L.beads.length, isOpen ? a.n : a.words.length);
        assert.ok(L.beads[0].x >= S.ROW.x0 - 1 && L.beads.at(-1).x + L.beads.at(-1).w <= S.ROW.x1 + 1, line); for (let i = 1; i < L.beads.length; i++) assert.ok(L.beads[i].x >= L.beads[i - 1].x + L.beads[i - 1].w);
        if (isOpen) { assert.deepEqual(L.gaps.filter(q => q.bound).map(q => q.k), a.bounds); assert.equal(S.nearestGap(L, L.gaps[0].x + 1).k, 1); }
    }
});
test("mounted: nothing is solved at the start; counting, dragging caesuras and colouring solve all six tasks", () => {
    const lab = open(null), {stage, done, press} = lab, gapX = (line, k) => S.layout(M.analyse(line), true).gaps.find(q => q.k === k).x, Y = S.ROW.y;
    stage.frames(4); assert.equal(done.size, 0); assert.deepEqual(E.tasks.map(t => t.id), ["heca-say", "bolgu-bayati", "qafiye-sxem", "qosma-bolgu", "pozulmus", "oz-misra"]);
    const countAll = id => { press(M.stanza(id).name, "Nümunə"); M.stanza(id).lines.forEach((line, i) => { press(String(i + 1), "Misra"); press(String(M.count(line)), "Bu misrada neçə heca var?"); }); };
    press("12", "Bu misrada neçə heca var?"); assert.equal(done.size, 0); assert.match(lab.toasts.at(-1), /Saitləri/);            // səhv say heç nə açmır
    press("Qalan misraları hecala"); assert.equal(lab.inst.save().data.bayati.open.filter(Boolean).length, 0);                   // əvvəlcə özü saymalıdır
    countAll("bayati"); assert.deepEqual([...done], ["heca-say"]);
    // fasilə: üç misrada toxunmaqla, birində kənardakı xətti sürükləməklə
    const b = stanza("bayati"); b.lines.forEach((line, i) => (i === 3 ? stage.drag({x: S.ROW.pinX[0], y: Y(i)}, {x: gapX(line, 4) + 3, y: Y(i)}) : stage.tap({x: gapX(line, 4), y: Y(i)})));
    assert.ok(done.has("bolgu-bayati")); stage.frames(3);
    // söz ortasına düşən xətt bölgünü pozur, geri çəkəndə düzəlir
    stage.drag({x: gapX(b.lines[0], 4), y: Y(0)}, {x: gapX(b.lines[0], 3), y: Y(0)}); assert.deepEqual(lab.inst.save().data.bayati.cuts[0], [3]); stage.frames(2);
    stage.drag({x: gapX(b.lines[0], 3), y: Y(0)}, {x: gapX(b.lines[0], 4), y: Y(0)}); assert.deepEqual(lab.inst.save().data.bayati.cuts[0], [4]);
    const paint = (id, marks) => { press(M.stanza(id).name, "Nümunə"); marks.forEach((m, i) => { for (let k = 0; k <= m; k++) stage.tap({x: S.ROW.rhymeX, y: Y(i)}); }); };
    paint("bayati", [0, 0, 1, 0]); assert.ok(!done.has("qafiye-sxem")); paint("gerayli", [0, 1, 0, 1]); assert.ok(done.has("qafiye-sxem"));
    for (const id of ["qosma1", "qosma2"]) { press(M.stanza(id).name, "Nümunə"); press("Qalan misraları hecala"); const z = stanza(id); z.lines.forEach((line, i) => M.cutsOf(z.parts).forEach(k => stage.tap({x: gapX(line, k), y: Y(i)}))); stage.frames(2); }
    assert.ok(done.has("qosma-bolgu"));
    press("Pozulmuş bənd", "Nümunə"); press("Qalan misraları hecala"); assert.equal(lab.inst.save().data.pozulmus.open.filter(Boolean).length, 0);
    countAll("pozulmus"); press("1", "Misra"); press("Ölçüsü pozulub"); assert.ok(!done.has("pozulmus")); press("3", "Misra"); press("Ölçüsü pozulub"); assert.ok(done.has("pozulmus"));
    const input = lab.side.querySelector(".lab-input input"); input.value = "Payız gəldi"; press("Hecala"); stage.frames(2); assert.ok(!done.has("oz-misra"));
    input.value = "Kitab mənim dostumdur"; press("Hecala"); stage.tap({x: gapX("Kitab mənim dostumdur", 3), y: Y(0)}); assert.ok(!done.has("oz-misra"));
    stage.drag({x: gapX("Kitab mənim dostumdur", 3), y: Y(0)}, {x: gapX("Kitab mənim dostumdur", 4), y: Y(0)}); assert.ok(done.has("oz-misra")); assert.equal(done.size, 6, [...done].join());
    press("Ritmi dinlə"); stage.frames(60, 0.1); press("Bayatı", "Nümunə"); press("Bəndi dinlə"); stage.frames(140, 0.1);
    // saxlama → bərpa → sıfırlama
    const saved = JSON.parse(JSON.stringify(lab.inst.save())), again = open(saved); again.stage.frames(3); assert.equal(again.done.size, 6); assert.deepEqual(again.inst.save().data, saved.data); assert.equal(again.inst.save().own, "Kitab mənim dostumdur");
    again.inst.reset(); again.stage.frames(2); const z0 = again.inst.save(); assert.equal(z0.own, ""); assert.ok(Object.values(z0.data).every(d => d.cuts.every(c => !c.length))); again.inst.destroy();
    for (const junk of ["zzz", 7, {id: "x", line: 99, own: 5, data: {bayati: {open: "a", cuts: [[1, 2, 3, 4]], marks: null}, own: {cuts: "q"}}, flagged: "1"}]) { const o = open(junk); o.stage.frames(2); assert.equal(o.done.size, 0); assert.ok(JSON.stringify(o.inst.save()).length < 5000); o.inst.destroy(); }
});
