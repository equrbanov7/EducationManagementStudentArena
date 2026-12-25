"use strict";
// Laboratoriya v5 · «Plakat və tipoqrafika»: şkala, sətir, tor, WCAG, boşluq, «gözü qıymaq» çəkisi, sifariş yoxlaması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-dp-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "design_poster_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const em = t => t.length * 0.5;   // hər işarə yarım em
const W = 140, H = 198;
/** Sadə rastr: düzbucaqlar (mm) verilən rənglə, örtmə dərəcəsi a. */
function raster(paper, rects) {
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), d = new Uint8ClampedArray(W * H * 4), p = rgb(paper);
    for (let i = 0; i < W * H; i++) d.set([...p, 255], i * 4);
    for (const r of rects) { const c = rgb(r.color), a = r.a ?? 1; for (let y = Math.round(r.y / 3); y < (r.y + r.h) / 3; y++) for (let x = Math.round(r.x / 3); x < (r.x + r.w) / 3; x++) for (let q = 0; q < 3; q++) { const o = (y * W + x) * 4 + q; d[o] = a === 1 ? c[q] : Math.round(M.toByte(M.toLin(d[o]) * (1 - a) + M.toLin(c[q]) * a)); } }
    return d;
}

test("WCAG: black on white 21, #767676 4.54, symmetric; Lab of white is 100", () => {
    near(M.contrast("#000000", "#ffffff"), 21, 1e-9); near(M.contrast("#767676", "#ffffff"), 4.54, 0.005); assert.equal(M.contrast("#123456", "#fedcba"), M.contrast("#fedcba", "#123456")); near(M.hexLab("#ffffff")[0], 100, 0.01); near(M.hexLab("#ff0000")[0], 53.24, 0.05);
});
test("modular scale: 24 pt with a perfect fourth gives 32, 42.6, 56.8; only real steps count", () => {
    [32, 42.6, 56.8].forEach((v, i) => near(M.stepSize(24, 1.333, i + 1), v, 0.1)); assert.deepEqual(M.stepOf(32, 24, 1.333).n, 1); assert.ok(M.onScale(32, 24, 1.333) && !M.onScale(35, 24, 1.333)); near(M.stepSize(10, 1.618, 2), 26.18, 0.01); near(M.mm(72), 25.4, 1e-3);
});
test("line breaking: width decides the characters per line, the last short line is ignored", () => {
    const b = {x: 0, y: 0, w: M.mm(20) * 20, size: 20, lead: 1.5, align: "left"}, text = Array(30).fill("abcd").join(" "), L = M.layout(b, text, em);
    assert.ok(L.lines.every(l => l.length <= 40)); near(M.lineLength(L.lines), 39, 0.01); near(L.h, L.lines.length * M.mm(30), 1e-9); assert.equal(M.lineLength(["bir", "x"]), 3); assert.equal(M.wrap("çoxuzunbirsöz", 1, b, em).length, 1);
    const c = M.layout({...b, align: "right"}, "abcd", em); near(c.x1, b.w, 1e-9); near(M.layout({...b, align: "center"}, "abcd", em).x0, (b.w - M.mm(20) * 2) / 2, 1e-9);
});
test("reading distance: a 25 mm capital is comfortable from about 4.3 m (20 arc minutes)", () => near(M.readFrom(25 / M.PT / 0.71), 4.3, 0.02));
test("column grid fills the page exactly and snapping uses its lines", () => {
    const g = {margin: 30, cols: 6, gut: 6}, c = M.columns(g); assert.equal(c.length, 6); near(c[5].r, 390, 1e-9); near(c[1].x - c[0].r, 6, 1e-9); assert.equal(M.snapX(34, g), 30); near(M.snapRight(386, g), 390, 1e-9); assert.equal(M.snapX(60, g), 60);
    assert.ok(M.onGrid({x: 30, w: 360}, g) && !M.onGrid({x: 33, w: 360}, g));
});
test("thirds and golden points: the art centred on one of them has distance 0", () => {
    near(M.focusDist({x: 140 - 50, y: 198 - 50, w: 100}), 0, 1e-9); near(M.powerPoints("gold")[0].x, 160.4, 0.05); assert.ok(M.focusDist({x: 160, y: 247, w: 100}) > 60);
});
test("white space: half page, overlap is not counted twice, a circle covers π/4", () => {
    near(M.whiteSpace([{x: 0, y: 0, w: 420, h: 297}]).free, 0.5, 1e-9); near(M.whiteSpace([{x: 0, y: 0, w: 420, h: 297}, {x: 0, y: 0, w: 210, h: 297}]).free, 0.5, 1e-9); near(1 - M.whiteSpace([{x: 30, y: 30, w: 300, h: 300, round: true}]).free, Math.PI * 150 ** 2 / (420 * 594), 0.004); assert.equal(M.whiteSpace([]).free, 1);
});
test("squint: blur keeps the mean light, big and dark beats small and pale, grey text weighs less than black", () => {
    const base = M.blur(raster("#ffffff", []), W, H, 3), w = r => M.energy(M.blur(raster("#ffffff", [r]), W, H, 3), base), R = {x: 90, y: 90, w: 210, h: 60, color: "#000000"};
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length; near(mean(M.blur(raster("#ffffff", [R]), W, H, 3)[0]), 1 - 210 * 60 / (420 * 594), 0.002); assert.equal(M.energy(base, base), 0);
    assert.ok(w(R) > 1.2 * w({...R, h: 24})); assert.ok(w(R) > 3 * w({...R, color: "#cccccc"})); assert.ok(w(R) > 2 * w({...R, h: 120, a: 0.2}), "sıx yazı boz ləkə kimi görünür");
    const fine = new Uint8ClampedArray(6 * 6 * 4).fill(255); for (let i = 0; i < 36; i += 2) fine.fill(0, i * 4, i * 4 + 3); near(M.blur(fine, 6, 6, 0, 2)[0][0], 0.5, 1e-6);
});
test("contrast is measured on the pixels under the text, at the weakest place", () => {
    const px = raster("#ffffff", [{x: 0, y: 0, w: 60, h: 594, color: "#111111"}]), rows = [{x: 0, y: 60, w: 240, h: 30}]; assert.ok(M.textContrast("#000000", rows, px, W, H) < 1.5); near(M.textContrast("#000000", [{x: 90, y: 60, w: 240, h: 30}], px, W, H), 21, 0.01); assert.equal(M.textContrast("#000000", [{x: 900, y: 0, w: 9, h: 9}], px, W, H), 1);
});
/** Brauzersiz ölçmə: bloklar hərflərin orta sıxlığı ilə (qalın 30 %, adi 17 %) boyanır. */
function measure(st) {
    const br = M.BRIEFS[st.brief], lay = {}, m = {lay, contrast: {}, weights: {}}, art = st.blocks.art, A = {x: art.x + art.w * 0.11, y: art.y + art.w * 0.11, w: art.w * 0.78, h: art.w * 0.78, color: br.inks[art.color]};
    M.KEYS.forEach(k => { lay[k] = M.layout(st.blocks[k], br.text[k], t => t.length * 0.55); });
    const rects = k => lay[k].rows.map(r => ({x: r.x, y: r.y, w: r.w, h: r.h, color: br.inks[st.blocks[k].color], a: st.blocks[k].bold ? 0.3 : 0.17})), pic = skip => M.blur(raster(br.papers[st.paper], [...(skip === "art" ? [] : [A]), ...M.KEYS.filter(k => k !== skip).flatMap(rects)]), W, H, 3), full = pic();
    M.ALL.forEach(k => { m.weights[k] = M.energy(full, pic(k)); }); const bare = raster(br.papers[st.paper], [A]); M.KEYS.forEach(k => { m.contrast[k] = M.textContrast(br.inks[st.blocks[k].color], lay[k].rows, bare, W, H); });
    m.free = M.whiteSpace([{x: art.x, y: art.y, w: art.w, h: art.w, round: true}, ...M.KEYS.flatMap(k => lay[k].rows)]).free; return m;
}
test("the first poster fails every check of the brief, so no task is done at the start", () => {
    const st = M.START(), r = M.inspect(st, measure(st), M.BRIEFS[0]); for (const k of M.CHECKS) assert.equal(r.ok[k], false, k);
});
test("every brief can be satisfied by a clean layout", () => {
    M.BRIEFS.forEach((br, i) => {
        const st = M.START(); st.brief = i; st.grid = {margin: 30, cols: 6, gut: 6}; st.base = i === 1 ? 28 : 24; st.ratio = 1.5; const s = n => M.stepSize(st.base, 1.5, n), B = st.blocks, second = br.order[1], third = second === "date" ? "place" : "date";
        B.art = {x: 280 - 80, y: 396 - 80 - 40, w: 160, color: 4}; const put = (k, y, n, color, more) => Object.assign(B[k], {x: 30, w: 360, y, size: s(n), color, align: "left", lead: 1.05, ...more});
        put("title", 30, 4, 0); put("sub", i === 1 ? 144 : 134, 1, 0); put(second, i === 1 ? 172 : 160, i === 1 ? 2 : 3, i === 1 ? 0 : 2); put("body", 470, 0, 0, {lead: 1.4, w: M.columns(st.grid)[i === 1 ? 5 : 4].r - 30}); put(third, 440, 1, 0);
        const p = M.powerPoints("third").find(q => q.x > 200 && q.y > 300); B.art.x = p.x - 70; B.art.w = 140; B.art.y = p.y - 70 - 12;
        const r = M.inspect(st, measure(st), br); for (const k of M.CHECKS) assert.ok(r.ok[k], `${br.id}: ${k} ${JSON.stringify({o: r.order, l: r.lead, c: r.chars, d: r.dT, g: r.gap, f: r.focus, w: r.weak})}`);
    });
});
test("a broken save never breaks the poster", () => {
    for (const bad of [null, 5, "x", [], {blocks: 7}, {brief: 99, grid: {cols: "a", margin: NaN}, ratio: 9, blocks: {title: {x: Infinity, size: -4, color: 77, align: "up"}}}]) { const s = M.restore(bad); assert.ok(s.brief < 3 && s.grid.cols >= 2 && s.blocks.title.size >= 10 && s.blocks.title.color <= 5 && s.blocks.title.align === "left"); }
    const s = M.START(); s.blocks.date.x = 77; assert.deepEqual(M.restore(JSON.parse(JSON.stringify(s))), s);
});
