"use strict";
// İT laboratoriyası — SHELL tüstü testi (jsdom): tətbiq saxta ctx ilə it_lan üzərində qurulur, lab əməliyyatı ilə
// tapşırıq tamamlanır (ctx.complete çağırılır, panel ✓ göstərir), save → destroy → mount(saved) dünyanı bərpa edir.
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {load} = require("./itlab_helper");

let dom, App, Topo, Cfg, scenario;
const live = [];
const wait = ms => new Promise(r => setTimeout(r, ms));

before(async () => {
    dom = new JSDOM("<!doctype html><body></body>", {pretendToBeVisual: false});
    global.window = dom.window;
    global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 16);
    global.cancelAnimationFrame = id => clearTimeout(id);
    App = await load("itlab/ui/app.js");
    Topo = await load("itlab/ui/topology.js");
    Cfg = await load("itlab/ui/config_tab.js");
    scenario = (await load("itlab/scenarios/it_lan.js")).default;
});
after(() => { for (const inst of live.splice(0)) inst.destroy(); dom.window.close(); });

function fakeCtx(saved = null) {
    const viewport = document.createElement("div");
    document.body.append(viewport);
    const ctx = {viewport, stage: null, time: {paused: false, scale: 1}, saved, completed: [], changes: 0, toasts: [],
        changed() { ctx.changes++; }, complete(id) { ctx.completed.push(id); }, toast(text) { ctx.toasts.push(text); }, hint() {}, announce() {}, sound: {play() {}}};
    return ctx;
}
// Yalnız SHELL-in öz UI modulları (başqa agentlərin görünüşlərindən asılı olmasın); sim tərəfi tam laboratoriyadır.
const deps = {installUi(ui) { Topo.installUi(ui); Cfg.installUi(ui); }};
function mount(ctx, d = deps) { const inst = App.mountItLab(ctx, scenario, d); live.push(inst); return inst; }
const $ = (root, sel) => root.querySelector(sel);

test("mount: çərçivə qurulur, giriş pəncərəsi ilk açılışda göstərilir, müqavilə metodları var", () => {
    const ctx = fakeCtx();
    const inst = mount(ctx);
    for (const fn of ["save", "reset", "destroy", "onPause"]) assert.equal(typeof inst[fn], "function", fn);
    const app = $(ctx.viewport, ".itl-app");
    assert.ok(app, ".itl-app qurulmayıb");
    for (const sel of [".itl-bar", ".itl-shelf", ".itl-tabs", ".itl-view", ".itl-side", ".itl-dock", ".itl-layer"]) assert.ok($(app, sel), sel);
    assert.ok($(app, ".itl-modal.is-brief"), "giriş pəncərəsi yoxdur");
    $(app, ".itl-modal-foot .itl-btn").click();
    assert.equal($(app, ".itl-modal"), null);
    assert.equal(inst.ui.state.briefSeen, true);
    assert.ok($(app, '.itl-tab[data-view="topology"]'), "«Topologiya» tabı");
    assert.equal(app.querySelectorAll(".itl-task").length, scenario.tasks.length);
    assert.equal(app.querySelectorAll(".itl-shelf-item").length, 3, "rəfdə 3 model (SW-24G, PC, printer)");
    assert.equal(document.querySelectorAll("select").length, 0, "native select olmamalıdır");
    inst.onPause(true); inst.onPause(false);
});

test("tapşırıq lab əməliyyatı ilə tamamlanır → ctx.complete bir dəfə çağırılır, panel ✓ göstərir, geriləmə «əvvəl yerinə yetirilib»", async () => {
    const ctx = fakeCtx();
    const inst = mount(ctx);
    const app = $(ctx.viewport, ".itl-app");
    $(app, ".itl-modal-foot .itl-btn").click();
    assert.deepEqual(ctx.completed, []);
    const sw = inst.ui.addDevice("sw-24g");
    assert.ok(sw && inst.lab.dev(sw.id), "rəfdən cihaz əlavə olunmadı");
    assert.equal(inst.ui.addDevice("sw-24g"), null, "rəfdə cəmi bir kommutator var");
    inst.lab.physical.mount(sw.id, "rack1", 12);
    await wait(450);                                                   // dəyişiklik → seyrəldilmiş (≥300 ms) yoxlama
    assert.deepEqual(ctx.completed, ["mount"]);
    assert.ok($(app, '.itl-task[data-task="mount"]').classList.contains("is-ok"));
    assert.ok(ctx.changes >= 1, "ctx.changed çağırılmayıb");
    inst.lab.physical.unmount(sw.id);
    inst.evaluate();
    const row = $(app, '.itl-task[data-task="mount"]');
    assert.ok(!row.classList.contains("is-ok") && row.classList.contains("is-was"), "geriləmə göstərilməlidir");
    inst.lab.physical.mount(sw.id, "rack1", 12);
    inst.evaluate();
    assert.deepEqual(ctx.completed, ["mount"], "ctx.complete təkrar çağırılmamalıdır");
    inst.lab.physical.unmount(sw.id);
    inst.lab.remove(sw.id);                                            // rəfə qaytar; istinad həlli hər şeyi özü qurur
    scenario.solve(inst.lab);
    inst.evaluate();
    assert.equal(ctx.completed.length, scenario.tasks.length);
    assert.ok($(app, ".itl-done"), "yekun kartı");
});

test("ipucu və həll: ipucular pillə-pillə açılır və sayılır; həll təsdiqdən sonra göstərilir", async () => {
    const ctx = fakeCtx();
    const inst = mount(ctx);
    const app = $(ctx.viewport, ".itl-app");
    $(app, ".itl-modal-foot .itl-btn").click();
    inst.ui.tasks.nextHint();
    inst.ui.tasks.nextHint();
    assert.equal(inst.ui.state.hintsUsed.mount, 2);
    assert.equal(app.querySelectorAll('.itl-task[data-task="mount"] .itl-hints li').length, 2);
    [...app.querySelectorAll(".itl-bar .itl-btn")].find(b => b.textContent.includes("Həllə bax")).click();
    assert.ok($(app, ".itl-modal"), "təsdiq dialoqu");
    [...app.querySelectorAll(".itl-modal-foot .itl-btn")].find(b => b.textContent.includes("Həlli göstər")).click();
    await wait(20);
    assert.equal(inst.ui.state.solutionSeen, true);
    assert.ok($(app, ".itl-modal.is-solution .itl-sol-step"), "həll addımları");
    assert.ok($(app, ".itl-modal.is-solution .itl-code pre").textContent.includes("ping 192.168.10.12"));
});

test("save → destroy → mount(saved): dünya, UI vəziyyəti və tamamlanma bərpa olunur; reset ilkin vəziyyətə qaytarır", async () => {
    const ctx = fakeCtx();
    const inst = mount(ctx);
    $(ctx.viewport, ".itl-modal-foot .itl-btn").click();
    scenario.solve(inst.lab);
    inst.evaluate();
    inst.ui.state.notes = "ünvan planı: .11 .12 .13 .20";
    inst.ui.tasks.nextHint();
    const pc = Object.values(inst.lab.world.devices).find(d => d.name === "PC1");
    inst.ui.openDevice(pc.id, "config");
    assert.ok($(ctx.viewport, `.itl-win[data-dev="${pc.id}"] .itl-cfg`), "cihaz pəncərəsində «Konfiq» tabı");
    const saved = JSON.parse(JSON.stringify(inst.save()));
    assert.equal(saved.v, 1);
    assert.ok(saved.world && saved.ui, "paket {v, world, ui}");
    for (const key of ["view", "positions", "openWindows", "hintsUsed", "solutionSeen", "notes", "flags"]) assert.ok(key in saved.ui, `ui.${key}`);
    assert.ok(JSON.stringify(saved).length < 200 * 1024, "saxlama 200 KB-dan kiçik olmalıdır");
    inst.destroy();
    assert.equal($(ctx.viewport, ".itl-app"), null, "destroy DOM-u təmizləməlidir");

    const ctx2 = fakeCtx(saved);
    const again = mount(ctx2);
    const app = $(ctx2.viewport, ".itl-app");
    assert.equal($(app, ".itl-modal"), null, "bərpada giriş pəncərəsi təkrar göstərilmir");
    assert.equal(Object.keys(again.lab.world.devices).length, Object.keys(saved.world.devices).length);
    assert.equal(again.lab.dev(pc.id).ports.find(p => p.id === "eth0").l3.ip, "192.168.10.11");
    assert.equal(again.ui.state.notes, "ünvan planı: .11 .12 .13 .20");
    assert.equal(app.querySelectorAll(".itl-task.is-ok").length, scenario.tasks.length, "bərpadan sonra bütün tapşırıqlar ✓");
    assert.ok($(app, `.itl-win[data-dev="${pc.id}"]`), "açıq pəncərə bərpa olunur");
    assert.equal(app.querySelectorAll(".itl-shelf-item.is-out").length, 3, "rəf sayğacı bərpa olunur (hamısı götürülüb)");

    assert.equal(await again.reset({force: true}), true);
    assert.equal(Object.values(again.lab.world.devices).filter(d => d.kind === "switch").length, 0, "reset ssenarini yenidən qurur");
    assert.equal($(ctx2.viewport, ".itl-app .itl-modal"), null);
    assert.equal(ctx2.viewport.querySelectorAll(".itl-app").length, 1);
});

test("korlanmış saxlama → təzə build(); tam (bütün modullarla) mount da xətasız qurulub sökülür", () => {
    const ctx = fakeCtx({v: 1, world: {v: 99}, ui: {}});
    const inst = mount(ctx);
    assert.ok(inst.lab.dev("pdu1"), "təzə ssenari qurulmalıdır");
    assert.ok($(ctx.viewport, ".itl-modal.is-brief"));
    inst.destroy();
    const ctx2 = fakeCtx();
    const full = mount(ctx2, {});                                       // sim/index.js + ui/index.js aqreqatorları
    assert.ok(full.ui.views.some(v => v.id === "topology"));
    assert.ok(full.ui.deviceTabs.some(t => t.id === "config"));
    assert.equal(typeof full.ui.cable.click, "function");
    full.ui.showView("topology");
    assert.ok($(ctx2.viewport, ".itl-topo-svg"));
    full.destroy();
    assert.equal($(ctx2.viewport, ".itl-app"), null);
});

test("bilet rejimi: bilet kartı, bütün tapşırıqlardan sonra «Səbəb nə idi?» forması, yanlış seçim rədd olunur, düzgün seçim bileti bağlayır", () => {
    const ticket = {...scenario, mode: "ticket", ticket: {from: "Aynur Məmmədova (mühasibatlıq)", priority: 3},
        rootCauses: [{id: "cable", text: "Kabel qırılmışdı"}, {id: "addr", text: "Cihazlara ünvan verilməmişdi", correct: true}]};
    const ctx = fakeCtx();
    const inst = App.mountItLab(ctx, ticket, deps);
    live.push(inst);
    const app = $(ctx.viewport, ".itl-app");
    assert.ok($(app, ".itl-modal.is-brief .itl-ticket"), "giriş pəncərəsində bilet kartı");
    $(app, ".itl-modal-foot .itl-btn").click();
    assert.ok($(app, ".itl-side .itl-ticket"), "paneldə bilet kartı");
    assert.equal($(app, ".itl-close"), null, "tapşırıqlar bitməmiş bağlama forması olmamalıdır");
    ticket.solve(inst.lab);
    inst.evaluate();
    const radios = () => [...app.querySelectorAll(".itl-close .itl-radio")];
    const closeBtn = () => [...app.querySelectorAll(".itl-close .itl-btn")].find(b => b.textContent.includes("Bileti bağla"));
    assert.equal(radios().length, 2);
    radios()[0].click();
    closeBtn().click();
    assert.equal(inst.ui.state.ticket.closed, false, "yanlış səbəblə bilet bağlanmamalıdır");
    assert.ok($(app, ".itl-close-feedback").textContent.length > 5);
    radios()[1].click();
    closeBtn().click();
    assert.equal(inst.ui.state.ticket.closed, true);
    assert.equal(inst.ui.state.ticket.cause, "addr");
    assert.ok($(app, ".itl-side .itl-ticket.is-closed"));
    assert.equal(inst.lab.flags["ticket-closed"], true);
});
