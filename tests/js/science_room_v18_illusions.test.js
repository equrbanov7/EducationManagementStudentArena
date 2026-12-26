"use strict";
// «İllüziyalar otağı»: müqayisə olunan hissələr həqiqətən bərabər, rənglər həqiqətən eynidir; «Yoxla» pəncərəsinin gedişi və təhlükəsizliyi.
const {test, before, after, beforeEach} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const ROOT = path.resolve(__dirname, "../../apps/labs/static/labs/science_room"), FILES = ["exhibit_illusions.js", "exhibit_illusions_art.js", "illusion_lab.js"];
let tmp, X, ART, L, T;
before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "illusions-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.cpSync(path.join(ROOT, "shared"), path.join(tmp, "shared"), {recursive: true});
    fs.mkdirSync(path.join(tmp, "gallery"));
    for (const f of [...FILES, "timeline_data.js"]) fs.copyFileSync(path.join(ROOT, "gallery", f), path.join(tmp, "gallery", f));
    const load = f => import(pathToFileURL(path.join(tmp, "gallery", f)).href);
    [X, ART, L, T] = [await load(FILES[0]), await load(FILES[1]), await load(FILES[2]), await load("timeline_data.js")];
});
after(() => fs.rmSync(tmp, {recursive: true, force: true}));

/** Kiçik «kətan»: doldurulan fiqurları yadda saxlayır, nöqtənin rəngini üst-üstə düşən qatlardan hesablayır. */
function painter() {
    const layers = [], stack = []; let m = [1, 0, 0, 1, 0, 0], subs = [];
    const P = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], last = () => subs.at(-1);
    const parse = c => { if (typeof c !== "string") return null; if (c[0] === "#") { const h = c.length === 4 ? [...c.slice(1)].map(q => q + q).join("") : c.slice(1); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(1); } const v = c.match(/[\d.]+/g).map(Number); return v.length < 4 ? [...v, 1] : v; };
    const inside = (rings, x, y) => { let n = 0; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [c, d] = r[j]; if ((b > y) !== (d > y) && x < ((c - a) * (y - b)) / (d - b) + a) n += d > b ? 1 : -1; } return n !== 0; };
    const g = {
        fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1, clips: [], layers, strokes: [],
        save() { stack.push([[...m], g.globalAlpha, [...g.clips]]); }, restore() { [m, g.globalAlpha, g.clips] = stack.pop(); },
        translate(x, y) { [m[4], m[5]] = P(x, y); }, rotate(a) { const [c, s] = [Math.cos(a), Math.sin(a)]; m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[4], m[5]]; },
        beginPath() { subs = []; }, closePath() {}, moveTo(x, y) { subs.push([P(x, y)]); }, lineTo(x, y) { if (last()) last().push(P(x, y)); else g.moveTo(x, y); },
        quadraticCurveTo(a, b, x, y) { g.lineTo(x, y); }, bezierCurveTo(a, b, c, d, x, y) { g.lineTo(x, y); },
        arc(x, y, r, a, b) { for (let i = 0; i <= 64; i++) { const q = a + ((b - a) * i) / 64; g.lineTo(x + Math.cos(q) * r, y + Math.sin(q) * r); } }, ellipse(x, y, r, s) { for (let i = 0; i <= 64; i++) g.lineTo(x + Math.cos((i / 64) * Math.PI * 2) * r, y + Math.sin((i / 64) * Math.PI * 2) * s); },
        fill() { layers.push({rings: subs.map(s => [...s]), c: parse(g.fillStyle), a: g.globalAlpha, clips: g.clips}); }, fillRect(x, y, w, h) { const old = subs; subs = [[P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)]]; g.fill(); subs = old; },
        stroke() { g.strokes.push({c: g.strokeStyle, w: g.lineWidth, a: g.globalAlpha, p: subs.map(s => [...s])}); }, clip() { g.clips = [...g.clips, subs.map(s => [...s])]; }, setLineDash() {}, fillText() {}, createLinearGradient: () => ({addColorStop() {}}),
        at(x, y) { let out = [0, 0, 0]; for (const l of layers) if (inside(l.rings, x, y) && l.clips.every(c => inside(c, x, y))) { if (!l.c) { out = [NaN, NaN, NaN]; continue; } const a = l.a * l.c[3]; out = a === 1 ? l.c.slice(0, 3) : out.map((v, i) => v * (1 - a) + l.c[i] * a); } return out.map(Math.round); },
        getImageData: (x, y) => ({data: [...g.at(x, y), 255]}),
    };
    return g;
}
const draw = (key, state) => { const g = painter(), {size, draw: run} = ART.ART[key]; run(g, ...size, state); return g; };
const dist = ([a, b], [c, d]) => Math.hypot(a - c, b - d), close = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-6, `${why}: ${a} ≠ ${b}`);
const lab = key => X.LABS[key];

test("zal: 17 əsər, müəllif, il, mənbə, dünya sırası, xəbərdarlıq, qadağan söz yoxdur", () => {
    assert.equal(X.illusionsHall.id, "illusions"); assert.equal(X.illusionsHall.title, "İllüziyalar otağı"); assert.equal(X.illusionsWorks.length, 17);
    assert.equal(new Set(X.illusionsWorks.map(w => w.key)).size, 17);
    const years = {penrose: 1934, muller: 1889, ponzo: 1912, ebbinghaus: 1901, poggendorff: 1860, zollner: 1860, cafe: 1894, fraser: 1908, hermann: 1870, contrast: 1839, checker: 1995, kanizsa: 1955, rubin: 1915, necker: 1832, stairs: 1958, drift: 1979, afterimage: 1786};
    for (const w of X.illusionsWorks) {
        assert.equal(w.region, "world"); assert.equal(T.yearOf(w.year), years[w.key], w.key); assert.ok(w.author && w.description && (w.wiki || w.source) && w.lab.options.length === 3, w.key); assert.ok(!w.src && !w.photo);
        const text = JSON.stringify(w); assert.doesNotMatch(text, /—|\btest|Eşer|Escher/i, w.key); assert.equal(Boolean(w.lab.warn), w.description.includes("baş gicəllənirsə, baxmayın"), w.key);
    }
    assert.deepEqual(X.illusionsWorks.filter(w => w.lab.warn).map(w => w.key), ["zollner", "cafe", "fraser", "hermann", "drift"]);
});

test("ölçülər çəkilən xətlərdən oxunur və həqiqətən bərabərdir, izahdakı rəqəm də odur", () => {
    const ink = draw("muller").strokes.filter(s => s.c === "#23201b"); assert.equal(ink.length, 2);
    ink.forEach(s => close(dist(...s.p[0]), 560, "Müller-Layer")); assert.match(lab("muller").found, /560/);
    const bars = draw("ponzo").layers.filter(l => l.c?.join() === "200,65,43,1").map(l => dist(l.rings[0][0], l.rings[0][1])); assert.deepEqual(bars, [300, 300]); assert.match(lab("ponzo").found, /300/);
    const round = draw("ebbinghaus").layers.filter(l => l.c.join() === "217,119,43,1").map(l => Math.max(...l.rings[0].map(p => p[0])) - Math.min(...l.rings[0].map(p => p[0]))); assert.equal(round.length, 2); round.forEach(d => close(d, 164, "Ebbinqhauz")); assert.match(lab("ebbinghaus").found, /164/);
    const tilt = ([a, b]) => Math.atan2(b[1] - a[1], b[0] - a[0]), long = draw("zollner").strokes.filter(s => s.c === "#23201b").map(s => s.p[0]); assert.ok(long.length > 5);
    long.forEach(p => close(tilt(p), -Math.PI / 4, "Zölner bucağı")); long.slice(1).forEach((p, i) => close(dist(p[0], long[i][0]), 150, "Zölner aralığı"));
    const rows = draw("cafe").strokes.map(s => s.p[0]); rows.forEach(([a, b]) => assert.equal(a[1], b[1])); rows.slice(1).forEach((p, i) => assert.equal(p[0][1] - rows[i][0][1], 100));
    for (const key of ["muller", "ponzo", "zollner", "cafe"]) { const {a, b} = lab(key).tool; close(dist(...a), dist(...b), key); assert.match(lab(key).found, new RegExp(String(Math.round(dist(...a))))); }
});

test("Poqqendorf: mavi xətt qaranın davamıdır, qırmızı 72 vahid aşağıdadır; Freyzer: hissələr dəqiq çevrə üstündədir", () => {
    const {left: [a, b], right: [c, d], decoy: [e]} = ART.GEO.poggendorff, cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    close(cross(a, b, c), 0, "davam"); close(cross(a, b, d), 0, "davam"); assert.equal(e[1] - c[1], 72); assert.notEqual(cross(a, b, e), 0);
    const parts = draw("fraser").layers.slice(1), {rings, centre} = ART.GEO.fraser; assert.equal(parts.length, rings.length * 72);
    parts.forEach((l, i) => { const r = l.rings[0].slice(0, 64), mid = [0, 1].map(k => r.reduce((s, p) => s + p[k], 0) / 64); close(dist(mid, centre), rings[Math.floor(i / 72)], "çevrə"); });
});

test("rənglər eynidir: hər ölçü nöqtəsində, sürgünün hər vəziyyətində", () => {
    for (const key of ["contrast", "checker", "kanizsa"]) for (const k of [0, 0.37, 1]) { const g = draw(key, {k}), [a, b] = L.stopsOf(lab(key).tool).map(p => g.at(...p)); assert.deepEqual(a, b, `${key} ${k}`); assert.ok(a.every(Number.isFinite)); }
    const board = draw("checker"), {a, b, colour} = ART.GEO.checker, spots = ([i, j]) => [[0.15, 0.15], [0.85, 0.2], [0.2, 0.85], [0.85, 0.85]].map(([u, v]) => ART.onBoard(i + u, j + v));
    assert.deepEqual([(a[0] + a[1]) % 2, (b[0] + b[1]) % 2], [1, 0], "A tünd, B açıq xanadır"); for (const p of [...spots(a), ...spots(b)]) assert.deepEqual(board.at(...p), colour);
    const under = ART.onBoard(4.5, 3.5); assert.ok(board.at(...under)[0] < colour[0], "kölgədəki tünd xana daha tünddür");
    const c = draw("contrast").layers.slice(-2); assert.equal(c[0].c.join(), c[1].c.join()); assert.notDeepEqual(draw("contrast").at(50, 50), draw("contrast").at(1150, 50)); assert.deepEqual(draw("contrast", {k: 1}).at(50, 50), draw("contrast", {k: 1}).at(1150, 50));
    const grid = draw("hermann"); assert.ok(grid.strokes.length >= 14); grid.strokes.forEach(s => assert.equal(`${s.c} ${s.a}`, "#ffffff 1", "kəsişmə ayrıca boyanmır"));
});

test("mümkünsüz fiqurlar: uclar fəzada uzaq, öndən baxanda bir nöqtədədir", () => {
    const front = ART.camera(ART.ISO.yaw, ART.ISO.pitch), side = ART.camera(ART.ISO.yaw - 0.6, ART.ISO.pitch - 0.2), end = [6, 6, 6];
    close(dist(front.to([0, 0, 0]), front.to(end)), 0, "üçbucaq"); assert.ok(dist(side.to([0, 0, 0]), side.to(end)) > 2);
    assert.deepEqual(ART.triangleCubes.at(-1), [6, 6, 5]);
    assert.equal(ART.stairs.length, 12); ART.stairs.slice(1).forEach(([x, y, z], i) => { const [a, b, c] = ART.stairs[i]; assert.equal(Math.abs(x - a) + Math.abs(y - b), 1); close(z - c, ART.RISE, "hər addım yuxarıdır"); });
    close(dist(front.to([2, 2, 12 * ART.RISE]), front.to(ART.stairs[0])), 0, "on üçüncü pillə birincinin üstünə düşür");
});

test("hərəkət hissi: mişar dişi asimmetrik, son vəziyyət simmetrikdir; bütün rəsmlər hər vəziyyətdə çəkilir", () => {
    for (const u of [0.1, 0.25, 0.4]) { close(ART.glow(u, 1), ART.glow(1 - u, 1), "simmetriya"); assert.notEqual(ART.glow(u, 0), ART.glow(1 - u, 0)); }
    for (const w of X.illusionsWorks) for (const state of [undefined, {k: 1, t: 1}, {k: -1, t: 0.5}, {k: 0.5, t: 7, phase: "blank"}]) if (state?.k !== -1 || ["rubin", "necker"].includes(w.key)) { const g = painter(); w.draw(g, ...w.size, state); assert.ok(g.layers.length || g.strokes.length); }
});

// ── pəncərə ───────────────────────────────────────────────────────────────────
let dom, frames;
beforeEach(() => {
    dom = new JSDOM("<!doctype html><body></body>", {pretendToBeVisual: false}); const {window} = dom; frames = 0;
    Object.assign(globalThis, {window, document: window.document, requestAnimationFrame: run => { frames += 1; return setTimeout(() => run(performance.now() + 1000), 0); }, cancelAnimationFrame: clearTimeout});
    window.HTMLCanvasElement.prototype.getContext = function () { return (this.brush ??= painter()); };
    window.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: 1200, height: 900});
    window.HTMLDialogElement.prototype.showModal = function () { this.open = true; }; window.HTMLDialogElement.prototype.close = function () { if (!this.open) return; this.open = false; this.dispatchEvent(new window.Event("close")); };
});
function setup(key, {hall = {id: "illusions"}, calm = true} = {}) {
    const root = document.createElement("div"), said = []; document.body.append(root);
    const host = {root, calm, hall: () => hall, stopTour() {}, announce: t => said.push(t)}, unit = L.createIllusionLab(host), work = X.illusionsWorks.find(w => w.key === key), button = unit.button(work);
    if (button) { root.append(button); button.click(); }
    const q = s => root.querySelector(s), press = text => { const b = [...root.querySelectorAll(".gx-ill button")].find(n => n.textContent === text); assert.ok(b, text); b.click(); };
    return {root, unit, button, q, press, said, truth: () => !q(".gx-ill-truth").hidden};
}
const slide = (input, value) => { input.value = value; input.dispatchEvent(new window.Event("input")); };

test("düymə yalnız bu zaldadır", () => {
    for (const hall of [{id: "heroes", solemn: true}, {id: "painting"}, null]) assert.equal(setup("muller", {hall}).button, null);
    assert.equal(L.createIllusionLab({hall: () => ({id: "illusions"})}).button({key: "x"}), null); assert.equal(setup("muller").button.textContent, "Yoxla");
});

test("əvvəl cavab, sonra ölçü, sonra izah; düzgün/səhv və bal yoxdur", () => {
    const s = setup("muller"), check = s.q("[aria-label='Yoxlama']"); assert.equal(check.hidden, true); assert.equal(s.truth(), false);
    s.press("Yuxarıdakı"); assert.equal(check.hidden, false); assert.equal(s.truth(), false, "ölçmədən cavab açılmır"); assert.match(s.q(".gx-ill-mine").textContent, /«Yuxarıdakı»/);
    s.press("Aşağıdakı xətt"); assert.equal(s.truth(), true); assert.match(s.q(".gx-ill-reading").textContent, /560 vahid/); assert.equal(s.said.length, 1);
    assert.doesNotMatch(s.root.textContent, /xal|bal\b|düzgün cavab|səhv cavab|ulduz/i);
    s.q(".gx-x").click(); assert.equal(s.q(".gx-ill"), null); assert.equal(document.activeElement, s.button, "fokus düyməyə qayıdır");
});

test("klaviatura ilə rəng ölçən, sürgü və «Əvvəlki vəziyyət»", () => {
    const s = setup("contrast"); s.press("Soldakı"); const canvas = s.q("canvas.gx-ill-canvas"); assert.equal(canvas.tabIndex, 0);
    canvas.dispatchEvent(new window.KeyboardEvent("keydown", {key: "ArrowUp", shiftKey: true})); assert.match(s.q(".gx-ill-reading").textContent, /^Bu nöqtə: #8C8C88/);
    s.press("Sağdakı kvadrat"); assert.match(s.q(".gx-ill-reading").textContent, /rəng eynidir/); assert.equal(s.q(".gx-ill-pair").hidden, false); assert.equal(s.truth(), true);
    const p = setup("ponzo"); p.press("Bərabərdir"); const input = p.q("input"); slide(input, 0.5); assert.equal(p.truth(), false); slide(input, 1); assert.equal(p.truth(), true); assert.equal(input.getAttribute("aria-valuetext"), "Götürülüb");
    p.press("Əvvəlki vəziyyət"); assert.equal(Number(input.value), 0);
});

test("heç nə özbaşına tərpənmir; bağlananda və zal dəyişəndə hər şey dayanır", async t => {
    for (const w of X.illusionsWorks) { const s = setup(w.key); s.press(w.lab.options[0]); s.unit.hallChanged(); assert.equal(s.q(".gx-ill"), null, w.key); }
    await new Promise(r => setTimeout(r, 20)); assert.equal(frames, 0, "istifadəçi hərəkəti olmadan kadr istənmir");
    t.mock.timers.enable({apis: ["setInterval"]});
    const s = setup("afterimage"); s.press("Heç nə"); t.mock.timers.tick(30000); assert.equal(s.q(".gx-ill-clock").hidden, true, "özü başlamır");
    s.press("Başla"); t.mock.timers.tick(5000); assert.equal(s.q(".gx-ill-clock").textContent, "15 saniyə"); s.press("Dayandır"); t.mock.timers.tick(30000); assert.match(s.q(".gx-ill-reading").textContent, /Dayandırıldı/);
    s.press("Başla"); t.mock.timers.tick(20000); assert.match(s.q(".gx-ill-reading").textContent, /Nöqtəyə baxmağa/); assert.equal(s.truth(), false); s.press("Cavabı göstər"); assert.equal(s.truth(), true); s.unit.destroy();
});

test("ekran nöqtəsi boş zolaqlar nəzərə alınmaqla şəklə çevrilir", () => {
    assert.deepEqual(L.pointIn({left: 10, top: 20, width: 800, height: 400}, [1000, 1000], 410, 220).slice(0, 2), [500, 500]); assert.deepEqual(L.pointIn({left: 0, top: 0, width: 390, height: 780}, [1000, 1000], 0, 195).slice(0, 2), [0, 0]);
});

test("mətnlərin həcmi və faylların qaydası", () => {
    const words = X.illusionsWorks.flatMap(w => [w.title, w.author, w.year, w.technique, w.description, w.lab.ask, ...w.lab.options, w.lab.found, w.lab.why]).concat(X.illusionsHall.title, X.illusionsHall.description).join("");
    assert.ok(words.length > 8000 && words.length < 20000, String(words.length));
    for (const f of FILES) { const src = fs.readFileSync(path.join(ROOT, "gallery", f), "utf8"); assert.ok(src.split("\n").length <= 600); assert.doesNotMatch(src, /innerHTML|\.style\b|https?:/); }
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "gallery/illusion_lab.css"), "utf8"), /animation|@keyframes/);
});
