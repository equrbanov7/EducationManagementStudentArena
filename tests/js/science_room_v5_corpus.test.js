"use strict";
// «Korpus və Zipf qanunu»: sözlərə bölmə, Zipf xətti, MATTR, konkordans, kök qrupları, Delta.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M, T;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-corpus-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const f of ["corpus_model.js", "corpus_texts.js"]) fs.copyFileSync(path.join(DIR, f), path.join(tmp, f));
    M = await import(pathToFileURL(path.join(tmp, "corpus_model.js")).href); T = await import(pathToFileURL(path.join(tmp, "corpus_texts.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("tokeniser: Azerbaijani casing, punctuation, positions", () => {
    const {src, tokens} = M.tokenise("İşıq IŞIQ, «Ildırım» — 25 dəfə; Bakı’nın gözəl-göyçək ƏN…");
    assert.deepEqual(tokens.map(t => t.w), ["işıq", "ışıq", "ıldırım", "dəfə", "bakı'nın", "gözəl-göyçək", "ən"]);
    assert.equal(src.slice(tokens[2].a, tokens[2].b), "Ildırım"); assert.deepEqual(M.tokenise("123 ... !").tokens, []);
    assert.equal(M.tokenise("a ".repeat(50000)).src.length, M.MAX_CHARS);
});
test("sentence lengths and frequencies", () => {
    assert.deepEqual(M.sentenceLengths("Mən gəldim. O getdi! Bəs sən? «Bəli», dedi."), [2, 2, 2, 2]);
    const f = M.frequencies("bir iki bir üç bir iki".split(" ")); assert.deepEqual(f, [{w: "bir", n: 3}, {w: "iki", n: 2}, {w: "üç", n: 1}]);
});
test("Zipf fit recovers a known exponent", () => {
    const freq = Array.from({length: 200}, (_, i) => ({w: "s" + i, n: 5000 / (i + 1) ** 1.05})), z = M.zipf(freq); near(z.alpha, 1.05, 1e-9); near(z.c, 5000, 1e-6); near(z.r2, 1, 1e-9);
    assert.equal(M.zipf([{w: "a", n: 1}]), null);
});
test("MATTR: brute force agrees, extremes are right", () => {
    const w = M.analyse(T.TEXTS[1].text).words; let s = 0, k = 0; for (let i = 0; i + 50 <= w.length; i++, k++) s += new Set(w.slice(i, i + 50)).size / 50; near(M.mattr(w), s / k, 1e-9);
    near(M.mattr(Array(80).fill("a")), 0.02); near(M.mattr(["a", "b"]), 1); assert.equal(M.mattr([]), 0);
});
test("concordance finds every use", () => {
    const a = M.analyse(T.TEXTS[1].text), k = M.kwic(a, "nənəm"); assert.equal(k.length, a.freq.find(f => f.w === "nənəm").n);
    for (const x of k) { assert.equal(M.lower(x.key), "nənəm"); assert.ok(x.left.length <= 36 && x.right.length <= 36); }
});
test("approximate suffix groups", () => {
    const a = M.analyse(T.TEXTS[0].text), f = M.family(a.freq, "işıq").map(x => x.w); for (const w of ["işığın", "işıqda", "işığa", "işıqdan"]) assert.ok(f.includes(w), w + ": " + f);
    for (const t of T.TEXTS) { const q = M.analyse(t.text); assert.ok(q.freq.some(x => M.family(q.freq, x.w).length >= 3), t.id); }
    assert.equal(M.family(a.freq, "və").length, 1);
});
test("texts: three clearly different styles of 250–500 words, one clear answer to each question", () => {
    const A = T.TEXTS.map(t => M.analyse(t.text)); for (const a of A) assert.ok(a.n >= 250 && a.n <= 500 && a.zipf, String(a.n));
    const [sc, st, of] = A; assert.ok(of.wordLen > sc.wordLen + 0.5 && sc.wordLen > st.wordLen + 0.5); assert.ok(st.sentLen < sc.sentLen - 2);
    assert.ok(of.mattr < Math.min(sc.mattr, st.mattr) - 0.01, "MATTR cavabı birmənalı olmalıdır");
    for (const a of A) { near(a.l ? 1 : M.letters(a.words).reduce((s, x) => s + x.share, 0), 1, 1e-9); assert.ok(M.radar(a).every(v => v >= 0 && v <= 1)); }
});
test("Burrows' Delta names the style of every mystery text", () => {
    const ref = M.reference(T.TEXTS.map(t => M.analyse(t.text))), ids = T.TEXTS.map(t => t.id);
    for (const m of T.MYSTERY) { const d = M.delta(M.analyse(m.text).words, ref), best = d.indexOf(Math.min(...d)), rest = d.filter((_, i) => i !== best); assert.equal(ids[best], m.answer); assert.ok(Math.min(...rest) - d[best] > 0.2, d.join(" ")); }
    T.TEXTS.forEach((t, i) => near(M.delta(M.analyse(t.text).words, ref)[i], 0, 1e-12));
});
test("empty and huge own texts are safe", () => {
    const e = M.analyse(""); assert.equal(e.n, 0); assert.equal(e.zipf, null); assert.equal(e.hapaxShare, 0);
    const t0 = process.hrtime.bigint(), b = M.analyse((T.TEXTS.map(t => t.text).join(" ") + " ").repeat(8)); assert.ok(b.n > 4000 && Number(process.hrtime.bigint() - t0) / 1e6 < 1500);
});
