"use strict";
// «Saxta sənəd»: işin birmənalı həlli, Rf ölçməsi, yan işığın kölgəsi, xəttin müqayisəsi, rəyin yoxlanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M, H;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-doc-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const f of ["model", "hand"]) fs.copyFileSync(path.join(DIR, `det_document_${f}.js`), path.join(tmp, `${f}.js`));
    M = await import(pathToFileURL(path.join(tmp, "model.js")).href); H = await import(pathToFileURL(path.join(tmp, "hand.js")).href);
});
const each = fn => { for (let s = 1; s <= 400; s++) fn(M.makeCase(s)); };

test("case: one line altered, every word has glyphs and a tall letter to measure", () => {
    const kinds = new Set(), inks = new Set(), who = new Set();
    each(c => { kinds.add(c.kind); inks.add(c.inkNew); who.add(c.writer); assert.equal(c.lines.length, 5); assert.equal(c.lines[c.kind][1], c.now); assert.notEqual(c.was, c.now); assert.ok(!c.lines.some(l => l[1] === c.was)); for (const l of c.lines) assert.ok(H.knows(l[0] + l[1]), l.join("")); assert.ok(H.knows(c.was) && H.knows(`dolab ${c.locker}`)); assert.ok(c.now.split(" ").some(w => /[bdfhklKMTNRSŞ]/.test(w))); assert.ok(M.ink(c.inkNew).year > M.YEAR && M.ink(c.inkOld).year <= M.YEAR); });
    assert.equal(kinds.size, 3); assert.equal(inks.size, 3); assert.equal(who.size, 3); assert.deepEqual(M.makeCase(9), M.makeCase(9));
});
test("handwriting: with the worst allowed measuring error only the writer matches; one measure alone is not enough", () => each(c => {
    const e = M.HAND, close = {slant: 0, asc: 0};
    c.people.forEach((p, i) => { for (const s of [-1, 1]) for (const a of [-1, 1]) for (const s2 of [-1, 1]) for (const a2 of [-1, 1]) { const q = {slant: c.hand.slant + s * e.slant, asc: c.hand.asc + a * e.asc}, m = {slant: p.slant + s2 * e.slant, asc: p.asc + a2 * e.asc}; assert.equal(M.sameHand(q, m), i === c.writer, `seed ${c.seed}`); } if (i !== c.writer) { if (Math.abs(p.slant - c.hand.slant) <= 6) close.slant++; if (Math.abs(p.asc - c.hand.asc) <= 0.32) close.asc++; } });
    assert.deepEqual(close, {slant: 1, asc: 1}); assert.equal(c.people.filter(p => p.locker === c.locker).length, 2); assert.ok(c.people.every(p => p.slant >= 0 && p.slant <= 35 && p.asc < 2.8));
}));
test("chromatography: front ~ sqrt(t), Rf does not depend on the front height, library match is unique", () => {
    assert.ok(Math.abs(M.front(8) / M.front(2) - 2) < 1e-9); assert.equal(M.front(0), 0); assert.equal(M.front(1e6), M.PLATE.len); assert.ok(M.front(8) > M.PLATE.lo && M.front(20) < M.PLATE.hi);
    each(c => { for (const k of M.INKS) { const s = M.spots(c, k.id), rf = s.map(q => q.rf); for (const h of [56, 75, 91]) for (const q of s) assert.equal(M.readSpot(c, k.id, Math.round(q.rf * h * 2) / 2, h)?.id, q.id); assert.deepEqual(M.matchInk(c, rf.map(v => v + 0.02)), [k.id]); assert.ok(rf.every(v => v > 0.03 && v < 0.95)); } });
    const c = M.makeCase(1); assert.equal(M.readSpot(c, "q29", 20, 40), null); assert.equal(M.readSpot(c, "q29", 0, 80), null); assert.equal(M.lineInk(c, c.kind), c.inkNew); assert.equal(M.lineInk(c, (c.kind + 1) % 5), "q29");
});
test("raking light: shadow = h / tan α, indentation appears only at low angles", () => { assert.ok(Math.abs(M.shadow(1, 45) - 1) < 1e-12); assert.ok(Math.abs(M.shadow(2, 30) - 3.4641) < 1e-4); assert.equal(M.visible(45), 0); assert.equal(M.visible(10), 1); assert.ok(M.visible(15) > 0.6); });
test("reading: case, spaces and missing keyboard letters are forgiven, another word is not", () => {
    const c = {was: "köhnə kitab"}; for (const s of ["köhnə kitab", " KÖHNƏ  KİTAB. ", "kohne kitab"]) assert.ok(M.readOk(c, s), s); assert.ok(M.readOk({was: "Kamil"}, "KAMIL")); for (const s of ["", null, "kitab", "dəri çanta"]) assert.ok(!M.readOk(c, s)); assert.deepEqual([1, 3, 4, 5, 1929, 1931, 1957].map(M.ord), ["1-ci", "3-cü", "4-cü", "5-ci", "1929-cu", "1931-ci", "1957-ci"]);
});
test("report: exactly one combination passes and only with evidence; refusals never name the answer", () => {
    for (const s of [3, 17, 50001]) {
        const c = M.makeCase(s), all = {zone: true, trans: true, rf: true, hands: true}; let ok = 0; for (const p of M.PAPERS) for (const k of M.INKS) for (const y of M.INKS) for (const who of [0, 1, 2]) { const r = M.report(c, {paper: p.id, ink: k.id, year: y.year, who}, all); if (r.ok) ok++; else { assert.ok(!r.why.includes(c.people[c.writer].name) && !r.why.includes(M.ink(c.inkNew).name)); } } assert.equal(ok, 1);
        const a = {paper: "word", ink: c.inkNew, year: M.ink(c.inkNew).year, who: c.writer}; assert.ok(M.report(c, a, all).ok); for (const k of Object.keys(all)) assert.ok(!M.report(c, a, {...all, [k]: false}).ok, k);
    }
});
