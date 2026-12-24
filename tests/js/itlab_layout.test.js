"use strict";
// İT laboratoriyası — çərçivə düzümü (2026-12-25, sahib: «bağlayanda ekranda soldakı silinir»).
// Səbəb: bağlı panel display:none olanda qalan hissələr grid-də bir sütun sola sürüşürdü. Burada hər hissənin öz sütununun
// açıq yazılması, bağlı panelin geri açılması və dar pəncərədə çekməcə rejimi qorunur.
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {JSDOM} = require("jsdom");
const {load} = require("./itlab_helper");

const CSS = path.join(__dirname, "../../apps/labs/static/labs/science_room/itlab/css");
let dom, App, Topo, scenario, width = 1400;
const live = [], observers = [];

before(async () => {
    dom = new JSDOM("<!doctype html><body></body>", {pretendToBeVisual: false});
    global.window = dom.window;
    global.document = dom.window.document;
    Object.defineProperty(dom.window.HTMLElement.prototype, "clientWidth", {configurable: true, get() { return width; }});
    global.ResizeObserver = class { constructor(fn) { observers.push(fn); } observe() {} disconnect() {} };
    global.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 16);
    global.cancelAnimationFrame = id => clearTimeout(id);
    App = await load("itlab/ui/app.js");
    Topo = await load("itlab/ui/topology.js");
    scenario = (await load("itlab/scenarios/it_lan.js")).default;
});
after(() => { for (const inst of live.splice(0)) inst.destroy(); dom.window.close(); });

function mount(saved = null) {
    const viewport = document.createElement("div");
    document.body.append(viewport);
    const ctx = {viewport, time: {paused: false, scale: 1}, saved, changed() {}, complete() {}, toast() {}, hint() {}, announce() {}, sound: {play() {}}};
    const inst = App.mountItLab(ctx, scenario, {installUi: ui => Topo.installUi(ui)});
    live.push(inst);
    const app = viewport.querySelector(".itl-app");
    app.querySelector(".itl-modal-foot .itl-btn")?.click();
    return {inst, app, btn: name => app.querySelector(`.itl-bar [data-panel="${name}"]`)};
}
const resize = w => { width = w; for (const fn of observers) fn([]); };

test("CSS: rəf, mərkəz və tapşırıqlar həmişə öz sütunundadır (avtomatik yerləşmə yoxdur)", () => {
    const css = fs.readFileSync(path.join(CSS, "core.css"), "utf8");
    assert.match(css, /\.itl-main > \* \{ grid-row: 1; \}/);
    assert.match(css, /\.itl-main > \.is-shelf, \.itl-shelf \{ grid-column: 1; \}/);
    assert.match(css, /\.itl-center \{ grid-column: 2; \}/);
    assert.match(css, /\.itl-main > \.is-side, \.itl-side \{ grid-column: 3; \}/);
});

test("çekməcə həddi JS və CSS-də eynidir", () => {
    const js = fs.readFileSync(path.join(CSS, "../ui/app.js"), "utf8").match(/NARROW_PX = (\d+)/)[1];
    assert.ok(fs.readFileSync(path.join(CSS, "core3.css"), "utf8").includes(`@container itl (max-width: ${js}px)`));
});

test("geniş pəncərə: hər panel bağlanır və kənar zolaqdan geri açılır", () => {
    resize(1400);
    const {app, btn} = mount();
    for (const name of ["shelf", "side"]) {
        assert.equal(app.dataset[name], "1");
        btn(name).click();
        assert.equal(app.dataset[name], "0");
        assert.equal(btn(name).getAttribute("aria-pressed"), "false", "düymə dərhal yenilənir");
        app.querySelector(`.itl-main > .itl-edge.is-${name}`).click();
        assert.equal(app.dataset[name], "1");
    }
});

test("dar pəncərə: çekməcələr bağlı başlayır, biri açılanda o biri yığılır, geniş düzüm pozulmur", () => {
    resize(1400);
    const {inst, app, btn} = mount();
    btn("dock").click();                                                // kompüterdə aşağı panel bağlı saxlanılıb
    resize(700);
    assert.deepEqual([app.dataset.narrow, app.dataset.shelf, app.dataset.side], ["1", "0", "0"]);
    btn("shelf").click();
    assert.equal(app.dataset.shelf, "1");
    btn("side").click();
    assert.deepEqual([app.dataset.shelf, app.dataset.side], ["0", "1"]);
    inst.ui.closeDrawers();
    assert.equal(app.dataset.side, "0");
    resize(1400);
    assert.deepEqual([app.dataset.narrow, app.dataset.shelf, app.dataset.side, app.dataset.dock], ["0", "1", "1", "0"]);
});
