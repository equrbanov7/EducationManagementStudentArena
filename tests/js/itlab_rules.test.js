"use strict";
// İT laboratoriyası — CONTRACT §1 qaydaları: itlab/ altındakı HƏR fayl və experiments/it_*.js üçün.
// Bu faylda DOM qlobalları QURULMUR: modulların node-da (document/window olmadan) import olunduğu yoxlanır.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {ROOM, load, itlabSources} = require("./itlab_helper");

const MAX_LINES = 600;
const wrappers = () => fs.readdirSync(path.join(ROOM, "experiments")).filter(f => /^it_[a-z0-9_]+\.js$/.test(f)).map(f => path.join(ROOM, "experiments", f));
const sources = () => [...itlabSources(), ...wrappers()];
const rel = file => path.relative(ROOM, file);
const read = file => fs.readFileSync(file, "utf8");
const W3 = /http:\/\/www\.w3\.org\/[0-9]{4}\/[a-z]+/gi;

test("itlab: fayllar mövcuddur və hər biri ≤ 600 sətirdir (JS və CSS)", () => {
    const files = sources();
    assert.ok(files.length >= 20, "itlab mənbə faylları tapılmadı");
    const css = fs.readdirSync(path.join(ROOM, "itlab/css")).filter(f => f.endsWith(".css")).map(f => path.join(ROOM, "itlab/css", f));
    const long = [...files, ...css].map(f => [rel(f), read(f).split("\n").length]).filter(([, n]) => n > MAX_LINES);
    assert.deepEqual(long, [], "600 sətirdən uzun fayllar");
});

test("itlab: şəbəkə çağırışı, eval və native select yoxdur (CSP / layihə qaydaları)", () => {
    const bad = [];
    for (const file of sources()) {
        const src = read(file).replace(W3, "");
        const hit = (re, why) => { const m = src.match(re); if (m) bad.push(`${rel(file)}: ${why} — «${m[0].slice(0, 60)}»`); };
        hit(/\bfetch\s*\(/, "fetch(");
        hit(/XMLHttpRequest|\bWebSocket\s*\(|\bEventSource\s*\(|sendBeacon/, "şəbəkə API-si");
        hit(/https?:\/\//, "http(s) literalı");
        hit(/\beval\s*\(|new\s+Function\s*\(/, "eval / new Function");
        hit(/createElement\(\s*["'`]select["'`]\s*\)|\bh\(\s*["'`]select["'`]/, "native <select>");
        hit(/setAttribute\(\s*["'`]style["'`]/, "setAttribute(\"style\")");
        hit(/\.(innerHTML|outerHTML)\s*\+?=[^;\n]*(style\s*=|\son[a-z]+\s*=)/, "innerHTML daxilində style=/on…=");
        hit(/insertAdjacentHTML\([^)\n]*(style\s*=|\son[a-z]+\s*=)/, "insertAdjacentHTML daxilində style=/on…=");
        hit(/document\.write\s*\(/, "document.write");
    }
    assert.deepEqual(bad, []);
});

test("itlab/sim: Math.random və Date.now yoxdur (determinik dünya)", () => {
    const bad = [];
    for (const file of itlabSources().filter(f => rel(f).startsWith(path.join("itlab", "sim") + path.sep))) {
        const src = read(file);
        for (const re of [/Math\.random\s*\(/, /Date\.now\s*\(/, /new\s+Date\s*\(\s*\)/, /performance\.now\s*\(/]) {
            const m = src.match(re);
            if (m) bad.push(`${rel(file)}: ${m[0]}`);
        }
    }
    assert.deepEqual(bad, []);
});

test("itlab: hər modul node-da DOM-suz import olunur (üst səviyyədə document/window yoxdur)", async () => {
    assert.equal(typeof globalThis.document, "undefined", "bu test DOM qlobalları olmadan işləməlidir");
    assert.equal(typeof globalThis.window, "undefined");
    const failed = [];
    for (const file of sources()) {
        try { await load(rel(file)); } catch (err) { failed.push(`${rel(file)}: ${String(err?.message || err).split("\n")[0]}`); }
    }
    assert.deepEqual(failed, []);
});

test("itlab: nisbi importlar mövcud fayllara aparır və yalnız ES modul sintaksisi işlədilir", () => {
    const bad = [];
    for (const file of sources()) {
        const src = read(file);
        if (/\brequire\s*\(|module\.exports/.test(src)) bad.push(`${rel(file)}: CommonJS`);
        for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^"'`\n]*?from\s*["']([^"']+)["']|(?:^|\n)\s*import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g)) {
            const spec = m[1] || m[2] || m[3];
            if (!spec.startsWith(".")) { bad.push(`${rel(file)}: nisbi olmayan import «${spec}»`); continue; }
            if (!fs.existsSync(path.resolve(path.dirname(file), spec))) bad.push(`${rel(file)}: fayl yoxdur «${spec}»`);
        }
    }
    assert.deepEqual(bad, []);
});
