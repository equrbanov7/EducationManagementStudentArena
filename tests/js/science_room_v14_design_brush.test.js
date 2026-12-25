"use strict";
// Fırça emalatxanası (design_brush): piqment qarışığı, fırçanın izi və boya ehtiyatı, altı tapşırığın əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "brush-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const f of ["design_brush_model.js", "design_color_model.js"]) fs.copyFileSync(path.join(EXP, f), path.join(tmp, f));
    M = await import(pathToFileURL(path.join(tmp, "design_brush_model.js")).href);
});

/** Düz xətt çəkir; boya qurtaranda fırçanı yenidən batırıb davam edir. */
function paint(b, size, recipe, x0, y0, x1, y1, press = () => 1) {
    const out = [], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 11);
    let tr = M.createTrace(b, size, recipe, 1);
    for (let i = 0; i <= n; i++) {
        const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
        tr.add(x, y, press(i / n));
        if (tr.ended || tr.load < 0.3) { if (tr.count) out.push(tr.stroke()); tr = M.createTrace(b, size, recipe, 1); tr.add(x, y, press(i / n)); }
    }
    if (tr.count) out.push(tr.stroke());
    return out;
}
const cover = (r, recipe, size = 40) => { const out = []; for (let y = r.y + size / 2; y <= r.y + r.h - size / 2 + 12; y += size * 0.7) out.push(...paint(0, size, recipe, r.x + size / 2, y, r.x + r.w - size / 2, y)); return out; };
const run = (id, strokes) => M.check(id, M.rasterize(strokes), strokes);
const say = r => JSON.stringify(r.lines);

test("yellow + blue is green, red + yellow is orange, red + blue is dark purple", () => {
    const rgb = p => { const n = parseInt(M.mixHex(p).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const green = rgb([1, 0, 1, 0, 0]), orange = rgb([1, 1, 0, 0, 0]), purple = rgb([0, 1, 1, 0, 0]);
    assert.ok(green[1] > green[0] && green[1] > green[2], String(green));
    assert.ok(orange[0] > orange[1] && orange[1] > orange[2], String(orange));
    assert.ok(purple[1] < purple[0] && purple[1] < purple[2], String(purple));
    assert.deepEqual(M.reduce([2, 2, 0, 0, 0]), [1, 1, 0, 0, 0]);
    assert.equal(M.reduce([0, 0, 0, 0, 0]), null);
});
test("the paint runs out and a stroke survives saving", () => {
    const tr = M.createTrace(0, 60, M.unit(0), 1);
    let x = 0; while (!tr.ended && x < 9000) { tr.add(x % 900, 100 + Math.floor(x / 900) * 12, 1); x += 12; }
    assert.equal(tr.ended, "empty");
    const s = tr.stroke();
    assert.deepEqual(M.cleanStroke(JSON.parse(JSON.stringify(s))), s);
    for (const bad of [null, {}, {...s, p: "!!"}, {...s, r: [0, 0, 0, 0, 0]}, {...s, b: 9}]) assert.equal(M.cleanStroke(bad), null);
});
test("every task can be done, and an empty sheet does none", () => {
    for (const s of M.SHEETS) assert.equal(M.check(s.id, M.newGrid(), []).done, false, s.id);
    const Y = 0, R = 1, B = 2, two = (a, b) => M.PAINTS.map((_, i) => (i === a || i === b ? 1 : 0));
    let r = run("line", paint(0, 40, M.unit(R), 120, 368, 640, 368, t => 0.1 + t * 0.9)); assert.ok(r.done, say(r));

    const wheel = M.SECTORS.filter(s => s.mix).flatMap(s => { const a = (-90 + 60 * s.k) * Math.PI / 180, out = [];
        for (let q = 130; q <= 285; q += 30) for (let d = -24; d < 24; d += 6) { const p = t => [M.WHEEL.x + Math.cos(a + t * Math.PI / 180) * q, M.WHEEL.y + Math.sin(a + t * Math.PI / 180) * q]; out.push(...paint(0, 44, two(...s.mix), ...p(d), ...p(d + 6))); }
        return out; });
    r = run("wheel", wheel); assert.ok(r.done, say(r));
    r = run("wheel", wheel.map(s => ({...s, r: M.unit(Y)}))); assert.equal(r.done, false, "qarışdırılmamış boya sayılmır");

    const leaf = [];
    for (let y = 240; y <= 496; y += 16) { const half = Math.sqrt(260 ** 2 - (Math.abs(y - 368) + 120) ** 2) - 9; if (half > 6) leaf.push(...paint(0, 24, M.unit(B), 500 - half, y, 500 + half, y)); }
    r = run("leaf", leaf); assert.ok(r.done, say(r));

    const warm = [[1, 1, 0, 0, 0], M.unit(Y), [6, 0, 1, 0, 0], [1, 0, 1, 0, 0], M.unit(B)];
    r = run("warm", M.COLS.flatMap((c, i) => cover(c, warm[i]))); assert.ok(r.done, say(r));
    r = run("warm", M.COLS.flatMap((c, i) => cover(c, warm[4 - i]))); assert.equal(r.done, false);

    const tone = [[0, 1, 0, 4, 0], [0, 1, 0, 1, 0], M.unit(R), [0, 4, 0, 0, 1], [0, 1, 0, 0, 1]];
    r = run("tone", M.STEPS.flatMap((c, i) => cover(c, tone[i]))); assert.ok(r.done, say(r));

    const dry = []; for (let y = 278; y <= 470; y += 50) dry.push(...paint(2, 60, M.unit(B), 165, y, 835, y));
    r = run("tex", dry); assert.ok(r.done, say(r));
    r = run("tex", dry.map(s => ({...s, b: 0}))); assert.equal(r.done, false, "yaş fırça faktura vermir");
});
