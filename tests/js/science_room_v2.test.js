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

const ROOT = path.resolve(__dirname, "../..");
const ROOM = path.join(ROOT, "apps/labs/static/labs/science_room");
let tmp;

function copyTree(src, dst) {
    fs.mkdirSync(dst, {recursive: true});
    for (const entry of fs.readdirSync(src, {withFileTypes: true})) {
        const from = path.join(src, entry.name), to = path.join(dst, entry.name);
        if (entry.isDirectory()) copyTree(from, to);
        else if (entry.name.endsWith(".js")) fs.copyFileSync(from, to);
    }
}
const load = rel => import(pathToFileURL(path.join(tmp, rel)).href);

before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "science-room-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    copyTree(path.join(ROOM, "kit"), path.join(tmp, "kit"));
    copyTree(path.join(ROOM, "experiments"), path.join(tmp, "experiments"));
    const dom = new JSDOM("<!doctype html><body></body>");
    global.window = dom.window;
    global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = fn => setTimeout(fn, 0);
    dom.window.HTMLCanvasElement.prototype.getContext = () => null;
});

const catalogue = () => {
    const html = fs.readFileSync(path.join(ROOT, "apps/labs/templates/labs/science_room/panel.html"), "utf8");
    return [...html.matchAll(/data-experiment="(\w+)"/g)].map(m => m[1]);
};
const backendIds = () => {
    const py = fs.readFileSync(path.join(ROOT, "apps/labs/models/science_room.py"), "utf8");
    const block = py.slice(py.indexOf("SCIENCE_EXPERIMENTS"), py.indexOf(")", py.indexOf("SCIENCE_EXPERIMENTS")));
    return [...block.matchAll(/"(\w+)"/g)].map(m => m[1]);
};

test("catalogue cards, backend whitelist and experiment modules are the same twenty-three ids", () => {
    const cards = catalogue();
    assert.equal(cards.length, 23);
    assert.equal(new Set(cards).size, cards.length, "təkrarlanan kart");
    assert.deepEqual([...cards].sort(), [...backendIds()].sort());
    for (const id of cards) assert.ok(fs.existsSync(path.join(ROOM, "experiments", id + ".js")), id + ".js yoxdur");
});

test("every experiment module exports the mount contract", async () => {
    for (const id of catalogue()) {
        const mod = await load(`experiments/${id}.js`);
        const meta = mod.default;
        assert.equal(meta.id, id);
        assert.equal(typeof meta.mount, "function", id);
        assert.ok(meta.title && meta.goal, id + ": title/goal");
        assert.ok(meta.renderer === undefined || meta.renderer === "three", id);
    }
});

test("v3: every experiment lists 4–6 tasks and its card announces the same total", async () => {
    const html = fs.readFileSync(path.join(ROOT, "apps/labs/templates/labs/science_room/panel.html"), "utf8");
    const totals = Object.fromEntries([...html.matchAll(/data-experiment="(\w+)" data-task-total="(\d+)"/g)].map(m => [m[1], Number(m[2])]));
    for (const id of catalogue()) {
        const {tasks} = (await load(`experiments/${id}.js`)).default;
        assert.ok(Array.isArray(tasks) && tasks.length >= 4 && tasks.length <= 6, id + ": 4–6 tapşırıq");
        const ids = tasks.map(t => t.id);
        assert.equal(new Set(ids).size, ids.length, id + ": tapşırıq id-ləri unikal olmalıdır");
        for (const t of tasks) assert.ok(typeof t.id === "string" && /^[a-z0-9-]+$/.test(t.id) && t.text?.length > 8, `${id}: ${t.id}`);
        assert.equal(totals[id], tasks.length, id + ": kartın data-task-total dəyəri");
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
        // SVG ad fəzası («http://www.w3.org/2000/svg») şəbəkə sorğusu deyil.
        assert.doesNotMatch(src, /\bfetch\(|XMLHttpRequest|https?:\/\/(?!www\.w3\.org\/)/, file);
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
