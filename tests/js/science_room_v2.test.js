"use strict";
// Laboratoriya otağı v2 (2026-11-29): kit (fx, panel) + təcrübə modullarının müqaviləsi.
// Modullar ES modul olduğu üçün müvəqqəti `type: module` qovluğuna köçürülüb import olunur.

const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {JSDOM} = require("jsdom");
const {ROOT, ROOM, copyTree, templateSources} = require("./science_room_helper");

let tmp;
const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);

before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "science-room-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit"));
    copyTree(path.join(ROOM, "experiments"), path.join(tmp, "experiments"));
    // İT ssenariləri (experiments/it_*.js) ../itlab/… modullarını import edir.
    if (fs.existsSync(path.join(ROOM, "itlab"))) copyTree(path.join(ROOM, "itlab"), path.join(tmp, "itlab"));
    for (const dir of ["shared", "codelab", "ctf", "gallery", "materials"]) copyTree(path.join(ROOM, dir), path.join(tmp, dir));   // kod, CTF və sərgi
    const dom = new JSDOM("<!doctype html><body></body>");
    global.window = dom.window;
    global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = fn => setTimeout(fn, 0);
    dom.window.HTMLCanvasElement.prototype.getContext = () => null;
});

// Kartlar fənn üzrə ayrı şablonlardadır (_cards_<fənn>.html) — hamısı birlikdə oxunur.
const catalogue = () => [...templateSources().matchAll(/data-experiment="(\w+)"/g)].map(m => m[1]);
// İT ssenarilərini başqa komanda yazır: modul hələ diskdə yoxdursa, ona toxunan yoxlamalar ötürülür —
// amma «bütün modullar yerindədir» testi qırmızı qalır, yəni çatışmazlıq gizlənmir.
const onDisk = id => fs.existsSync(path.join(ROOM, "experiments", id + ".js"));
const ready = () => catalogue().filter(onDisk);
const backendIds = () => {
    const py = fs.readFileSync(path.join(ROOT, "apps/labs/models/science_room.py"), "utf8");
    const block = py.slice(py.indexOf("SCIENCE_EXPERIMENTS"), py.indexOf(")", py.indexOf("SCIENCE_EXPERIMENTS")));
    return [...block.matchAll(/"(\w+)"/g)].map(m => m[1]);
};

test("catalogue cards and the backend whitelist are the same ids (classic rooms + IT scenarios)", () => {
    const cards = catalogue();
    assert.ok(cards.length >= 25, "23 klassik təcrübə + ən azı iki İT ssenarisi");
    assert.equal(new Set(cards).size, cards.length, "təkrarlanan kart");
    assert.deepEqual([...cards].sort(), [...backendIds()].sort());
    assert.ok(cards.includes("it_lan") && cards.includes("it_sandbox"));
    // Hər kartın fənni üçün dəhlizdə qapı var.
    const html = templateSources();
    const doors = new Set([...html.matchAll(/data-door="(\w+)"/g)].map(m => m[1]));
    assert.deepEqual([...doors].sort(), ["agro", "ai", "architecture", "astronomy", "biology", "business", "chemistry", "code", "ctf", "design", "detective", "ecology", "economics", "engineering", "history", "it", "linguistics", "literature", "mathematics", "medicine", "philosophy", "physics", "politics", "psychology", "robotics", "social", "tourism"]);
    for (const [, subject] of html.matchAll(/class="sr-card" data-subject="(\w+)"/g)) assert.ok(doors.has(subject), subject);
});

test("every catalogue card has its experiment module on disk", () => {
    const missing = catalogue().filter(id => !onDisk(id));
    assert.deepEqual(missing, [], "experiments/<id>.js yoxdur: " + missing.join(", "));
});

test("every experiment module exports the mount contract", async () => {
    for (const id of ready()) {
        const mod = await load(`experiments/${id}.js`);
        const meta = mod.default;
        assert.equal(meta.id, id);
        assert.equal(typeof meta.mount, "function", id);
        assert.ok(meta.title && meta.goal, id + ": title/goal");
        assert.ok([undefined, "three", "dom"].includes(meta.renderer), id);
        // İT ssenariləri DOM təcrübəsidir: geniş səhnə, ixracsız (CONTRACT §6.6).
        if (/^(it|code|ctf)_/.test(id)) assert.deepEqual([meta.renderer, meta.layout, meta.exports], ["dom", "wide", false], id);
    }
});

test("v3: every experiment lists 4–6 tasks and its card announces the same total", async () => {
    const html = templateSources();
    const totals = Object.fromEntries([...html.matchAll(/data-experiment="(\w+)" data-task-total="(\d+)"/g)].map(m => [m[1], Number(m[2])]));
    for (const id of ready()) {
        const meta = (await load(`experiments/${id}.js`)).default;
        const tasks = meta.tasks || [];
        const ids = tasks.map(t => t.id);
        assert.equal(new Set(ids).size, ids.length, id + ": tapşırıq id-ləri unikal olmalıdır");
        if (id === "design_gallery") { assert.equal(tasks.length, 0); assert.equal(totals[id], undefined); continue; }   // sərgi zalı: tapşırıq yoxdur, gəzinti və yükləmədir
        assert.equal(totals[id], tasks.length, id + ": kartın data-task-total dəyəri");
        if (/^(code|ctf)_/.test(id)) {
            // Kod / CTF: tapşırıqlar serverdədir, sarğıdakı siyahının onunla eyniliyini pytest yoxlayır.
            assert.ok(tasks.length >= (id === "code_free" ? 0 : 3) && tasks.length <= 6, id);
            continue;
        }
        if (meta.renderer === "dom") {
            // İT ssenariləri: tapşırıqları itlab/ui özü izləyir (ctx.complete); sərbəst rejimdə tapşırıq olmaya bilər.
            assert.ok(tasks.length <= 6 && (tasks.length >= 4 || id === "it_sandbox"), id + ": 4–6 tapşırıq");
            for (const t of tasks) assert.ok(typeof t.id === "string" && /^[a-z0-9_-]+$/.test(t.id) && t.text?.length > 8, `${id}: ${t.id}`);
            continue;
        }
        assert.ok(tasks.length >= 4 && tasks.length <= 6, id + ": 4–6 tapşırıq");
        for (const t of tasks) assert.ok(typeof t.id === "string" && /^[a-z0-9-]+$/.test(t.id) && t.text?.length > 8, `${id}: ${t.id}`);
        const src = fs.readdirSync(path.join(ROOM, "experiments")).filter(f => f === `${id}.js` || f.startsWith(`${id}_`))
            .map(f => fs.readFileSync(path.join(ROOM, "experiments", f), "utf8")).join("\n");
        assert.match(src, /complete\?\.\(/, id + ": ctx.complete?.() çağırılmır");
        // Hər tapşırıq id-si elan + ən azı bir tamamlanma yerində (birbaşa və ya köməkçi funksiya ilə) görünməlidir.
        for (const t of ids) assert.ok((src.match(new RegExp(`["']${t}["']`, "g")) || []).length >= 2, `${id}: «${t}» heç yerdə tamamlanmır`);
    }
});

test("experiment sources keep the CSP rules (no inline handlers / style attributes / network)", () => {
    for (const file of fs.readdirSync(path.join(ROOM, "experiments"))) {
        const src = fs.readFileSync(path.join(ROOM, "experiments", file), "utf8");
        assert.doesNotMatch(src, /innerHTML\s*=.*(style=|on\w+=)/, file);
        // SVG ad fəzası («http://www.w3.org/2000/svg») şəbəkə sorğusu deyil; hist_map_sources.js-də yalnız klik keçidi var.
        const own = file === "hist_map_sources.js" ? src.replace(/https:\/\/\$\{[^}]+\}\.wikipedia\.org\/|https:\/\/(az|en)\.wikipedia\.org\//g, "") : src;
        // hist_world_load.js yalnız eyni qovluqdakı statik hist_world_data.json faylını oxuyur (öz serverimiz).
        if (file === "hist_world_load.js") { assert.equal((src.match(/\bfetch\(/g) || []).length, 1, file); assert.match(src, /hist_world_data\.json/); assert.doesNotMatch(src, /XMLHttpRequest|https?:\/\//, file); continue; }
        assert.doesNotMatch(own, /\bfetch\(|XMLHttpRequest|https?:\/\/(?!www\.w3\.org\/)/, file);
        assert.doesNotMatch(src, /createElement\(["']select["']\)/, file);
        assert.ok(src.split("\n").length <= 600, file + " 600 sətirdən uzundur");
    }
});

test("fx: wavelength colours, mixing and particle lifetime", async () => {
    const fx = await load("kit/fx.js");
    const [r, g, b] = fx.hexToRgb(fx.wavelengthToHex(530));
    assert.ok(g > r && g > b, "530 nm yaşıl olmalıdır");
    const [r2, , b2] = fx.hexToRgb(fx.wavelengthToHex(650));
    assert.ok(r2 > 200 && b2 < 30, "650 nm qırmızı olmalıdır");
    assert.equal(fx.mix("#000000", "#ffffff", 0.5), "#808080");
    assert.equal(fx.clamp(5, 0, 1), 1);
    const ps = fx.createParticles();
    let popped = 0;
    ps.emit({x: 0, y: 100, count: 10, vy: -100, speed: 0, life: 10, ceil: 50, onPop: () => popped++});
    assert.equal(ps.count, 10);
    for (let i = 0; i < 20; i++) ps.update(0.05);
    assert.equal(ps.count, 0);
    assert.equal(popped, 10);
});

test("panel: slider, chips, table and readouts behave and persist rows", async () => {
    const {createPanel, fmt} = await load("kit/panel.js");
    const host = document.createElement("div");
    const panel = createPanel(host);
    let seen = null;
    const slider = panel.slider({label: "Uzunluq", min: 0, max: 2, step: 0.1, value: 1, unit: "m", digits: 1, onInput: v => { seen = v; }});
    slider.input.value = "1.5";
    slider.input.dispatchEvent(new window.Event("input"));
    assert.equal(seen, 1.5);
    assert.equal(host.querySelector("output").textContent, "1,5 m");
    const chips = panel.chips({label: "Planet", options: [{value: "a", label: "A"}, {value: "b", label: "B"}], value: "a"});
    host.querySelectorAll(".lab-chip")[1].click();
    assert.equal(chips.get(), "b");
    assert.equal(host.querySelectorAll('[aria-checked="true"]').length, 1);
    assert.equal(host.querySelector("select"), null);
    const table = panel.table({columns: ["#", "T"], max: 2});
    table.add([1, 2.5]); table.add([2, 2.6]); table.add([3, 2.7]);
    assert.deepEqual(table.rows(), [["2", "2,6"], ["3", "2,7"]]);
    table.load([["9", "x"]]);
    assert.equal(host.querySelectorAll("tbody tr").length, 1);
    const read = panel.readouts([{id: "T", label: "Period", unit: "s", digits: 2}]);
    read.set("T", 2.007);
    assert.equal(host.querySelector(".lab-readout dd").textContent, "2,01 s");
    assert.equal(fmt(1234.5), "1234,5");
});
