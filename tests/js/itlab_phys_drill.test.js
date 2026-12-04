"use strict";
// İT laboratoriyası — fiziki qat, əlavələr: ventilyatorun dəyişdirilməsi, şəbəkə gərginliyi təlimi (HUD),
// yeni kabelin uzunluğu (otaq planından) və kabel pəncərəsində hazır uzunluqlar.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {load} = require("./itlab_helper");
const {makeLab} = require("./itlab_phys_fixture");

let dom;
before(() => {
    dom = new JSDOM("<!doctype html><body><div id='host'></div></body>", {pretendToBeVisual: true});
    global.window = dom.window;
    global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = fn => setTimeout(fn, 0);
    global.cancelAnimationFrame = id => clearTimeout(id);
});

async function makeUi(lab) {
    const mods = {dom: await load("itlab/ui/dom.js"), cabling: await load("itlab/ui/cabling.js"), draw: await load("itlab/ui/cabling_draw.js"), room: await load("itlab/ui/room_view.js")};
    const bus = new Map(), toasts = [], views = [], tabs = [], flags = [];
    const ui = {
        lab, ctx: {}, scenario: {mode: "build"}, state: {room: {face: "both"}}, toasts, views, tabs, flags, mods, ...mods.dom,
        registerView: v => views.push(v), registerDeviceTab: t => tabs.push(t),
        sel: null, select(id) { ui.sel = id; ui.emit("select", id); }, selected: () => ui.sel,
        on(evt, fn) { if (!bus.has(evt)) bus.set(evt, new Set()); bus.get(evt).add(fn); return () => bus.get(evt).delete(fn); },
        emit(evt, p) { for (const fn of [...(bus.get(evt) || [])]) fn(p); },
        toast: (text, kind) => toasts.push([kind, text]), openDevice() {}, flag: name => flags.push(name), touch() {},
    };
    ui.cable = mods.cabling.createCabling(ui);
    mods.room.installUi(ui);
    return ui;
}
const button = (root, text) => [...root.querySelectorAll("button")].find(b => b.textContent.trim() === text);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test("fan: replaceFan clears fan-fail, logs it, and is a no-op on a healthy device", async () => {
    const lab = await makeLab({strict: false});
    lab.rack("r1", {name: "Rəf 1"});
    lab.add("sw-l3-24x", {id: "core", name: "CORE", on: true, rack: "r1", u: 20});
    const P = lab.physical;
    assert.equal(typeof P.replaceFan, "function");
    assert.deepEqual([P.replaceFan("core").ok, P.replaceFan("core").error], [false, "no-fault"]);
    assert.equal(P.replaceFan("yoxdur").error, "no-device");
    P.fault({type: "fan-fail", dev: "core"});
    for (let i = 0; i < 30; i++) lab.tick(1);
    const hot = P.temp("core");
    assert.ok(hot > 60, `ventilyatorsuz cihaz qızmalıdır (${hot} °C)`);
    const res = P.replaceFan(lab.dev("core"));                       // cihaz obyekti də qəbul olunur
    assert.deepEqual(res, {ok: true, shutdown: false});
    assert.ok(!lab.dev("core").faults.some(f => f.type === "fan-fail"));
    assert.ok(lab.world.log.some(e => /ventilyator modulu yenisi ilə əvəz olundu/.test(e.text)));
    for (let i = 0; i < 120; i++) lab.tick(1);
    assert.ok(P.temp("core") < hot - 20, "yeni ventilyatorla soyumalıdır");
    // qoruyucu sönmədən sonra dəyişmə: nasazlıq silinir, amma cihazı əl ilə yandırmaq lazımdır
    P.fault({type: "fan-fail", dev: "core"});
    for (let i = 0; i < 200 && lab.dev("core").power.on; i++) lab.tick(1);
    assert.equal(lab.dev("core").power.on, false, "termik sönmə");
    assert.equal(P.replaceFan("core").shutdown, true);
    assert.equal(lab.dev("core").power.on, false);
    assert.ok(P.press("core").on);
});

test("length: default comes from the floor plan — same rack, across racks, office runs, scenario overrides", async () => {
    const lab = await makeLab({strict: false});
    const P = lab.physical;
    lab.rack("ra", {name: "Rəf A"}); lab.rack("rb", {name: "Rəf B", units: 24}); lab.rack("rc", {name: "Rəf C"});
    lab.add("sw-l3-24x", {id: "core", name: "CORE", on: true, rack: "ra", u: 40});
    lab.add("pp-24", {id: "pp", name: "PP", rack: "ra", u: 41});
    lab.add("srv-2u", {id: "srv", name: "SRV", on: true, rack: "ra", u: 10});
    lab.add("sw-24g", {id: "swb", name: "SW-B", on: true, rack: "rb", u: 20});
    lab.add("sw-24g", {id: "swc", name: "SW-C", on: true, rack: "rc", u: 40});
    lab.add("sw-24g", {id: "spare", name: "SPARE"});
    lab.add("pc", {id: "pc1", name: "PC1", on: true}); lab.add("pc", {id: "pc2", name: "PC2", on: true}); lab.add("isp", {id: "isp", name: "ISP"});
    const len = (a, b) => P.suggestLength(a, b);
    assert.equal(len("core:Gi0/1", "pp:1"), 0.5, "qonşu vahidlər → ən qısa patch kabel");
    assert.equal(len("core:Gi0/1", "srv:eno1"), 3, "30U aşağı + ön↔arxa keçid");
    assert.equal(len({dev: "core", port: "Te0/1"}, {dev: "core", port: "Te0/2"}), 0.5);
    const ab = len("core:Gi0/2", "swb:Gi0/1"), ac = len("core:Gi0/2", "swc:Gi0/1");
    assert.ok(ab >= 1.5 && ab <= 4, `qonşu rəf: ${ab} m`);
    assert.ok(ac > len("core:Gi0/2", "pp:2") && ac >= 2 && ac <= 4, `iki rəf o yana: ${ac} m`);
    assert.equal(len("core:Gi0/3", "pc1:eth0"), 30, "rəf ↔ iş otağı");
    assert.equal(len("pc1:eth0", "pc2:eth0"), 3);
    assert.equal(len("spare:Gi0/1", "core:Gi0/4"), 3, "stend ↔ rəf");
    assert.equal(len("isp:eth0", "core:Gi0/5") <= 5, true);
    P.room().officeRunM = 55;
    assert.equal(len("core:Gi0/3", "pc1:eth0"), 55);
    // ssenari metadata-sı: binalararası trassa və konkret cihaz cütü
    assert.equal(P.setRun("rb", "ra", 1200), 1200);
    assert.deepEqual(lab.world.room.runs, {"ra|rb": 1200});
    assert.equal(len("core:Te0/2", "swb:Gi0/25"), 1200);
    assert.equal(len("swb:Gi0/25", "core:Te0/2"), 1200);
    assert.equal(len("core:Gi0/1", "pp:1"), 0.5, "eyni rəfə trassa təsir etmir");
    P.setRun("pc2", "core", 71);
    assert.equal(len("core:Gi0/6", "pc2:eth0"), 71);
    assert.equal(P.setRun("ra", "rb", 0), null);
    assert.equal(len("core:Te0/2", "swb:Gi0/25"), ab);
    assert.deepEqual(P.lengthPresets(), [1, 3, 5, 10, 30, 100, 300, 1200]);
    // ssenarinin özü verdiyi uzunluq olduğu kimi qalır; dünya JSON qalır
    assert.equal(lab.connect("pp:R1", "pc1:eth0", "cat6", {len: 44}).link.len, 44);
    assert.deepEqual(JSON.parse(JSON.stringify(lab.world.room.runs)), {"core|pc2": 71});
});

test("cabling UI: new cable takes the plan length; popover shows presets and writes them at once", async () => {
    const lab = await makeLab({strict: false});
    lab.rack("ra", {name: "Rəf A"}); lab.rack("rb", {name: "Rəf B"});
    lab.add("sw-24g", {id: "a", name: "SW-A", on: true, rack: "ra", u: 40});
    lab.add("sw-24g", {id: "b", name: "SW-B", on: true, rack: "rb", u: 20});
    lab.add("pc", {id: "pc1", name: "PC1", on: true});
    const ui = await makeUi(lab);
    ui.cable.pick("cat6");
    ui.cable.click("a", "Gi0/1");
    const link = ui.cable.click("b", "Gi0/1").link;
    assert.equal(link.len, lab.physical.suggestLength("a:Gi0/1", "b:Gi0/1"));
    assert.notEqual(link.len, 5, "köhnə sabit 5 m deyil");
    assert.ok(ui.toasts.some(([, text]) => /≈ [\d,]+ m$/.test(text)), "toast uzunluğu deyir");
    lab.physical.setRun("ra", "rb", 250);
    ui.cable.click("a", "Gi0/2");
    assert.equal(ui.cable.click("b", "Gi0/2").link.len, 250, "binalararası trassa");
    ui.cable.lengthFor = () => 7;                                   // istəyə görə əvəzləmə hələ də işləyir
    ui.cable.click("a", "Gi0/3");
    assert.equal(ui.cable.click("pc1", "eth0").link.len, 7);
    lab.physical.setRun("ra", "rb", null);

    let closed = 0;
    const panel = ui.mods.draw.cablePanel(ui, link.id, () => closed++, () => {});
    document.getElementById("host").append(panel);
    const presets = [...panel.querySelectorAll(".itl-rack-len__presets button")];
    assert.deepEqual(presets.slice(0, 8).map(b => b.textContent), ["1", "3", "5", "10", "30", "100", "300", "1200"]);
    assert.equal(presets.filter(b => b.classList.contains("is-warn")).length, 2, "Cat6 üçün 300 və 1200 m həddən artıqdır");
    const input = panel.querySelector(".itl-rack-input--len");
    assert.equal(Number(input.value), link.len);
    button(panel, "1200").click();
    assert.equal(link.len, 1200);
    assert.equal(closed, 0, "pəncərə açıq qalır");
    assert.equal(input.value, "1200");
    assert.ok(panel.querySelector(".itl-rack-len__max").classList.contains("is-bad"));
    assert.ok(panel.querySelector(".itl-rack-pop__diag .is-bad"), "həddən artıq uzun kabel dərhal görünür");
    assert.equal(button(panel, "1200").getAttribute("aria-pressed"), "true");
    const plan = [...panel.querySelectorAll(".itl-rack-len__presets button")].find(b => b.textContent.startsWith("plana görə"));
    assert.ok(plan, "plandan təxmini uzunluq təklif olunur");
    plan.click();
    assert.equal(link.len, lab.physical.suggestLength("a:Gi0/1", "b:Gi0/1"));
    assert.ok(panel.querySelector(".itl-rack-pop__diag .is-ok"));
    input.value = "12,5".replace(",", ".");
    input.dispatchEvent(new dom.window.Event("change", {bubbles: true}));
    assert.equal(link.len, 12.5);
    panel.remove();
});

test("HUD drill: cutting feed A darkens only unprotected gear, the UPS counts down, restore brings it back", async t => {
    const lab = await makeLab({strict: true});
    const P = lab.physical;
    lab.rack("r1", {name: "Rəf 1"});
    lab.add("ups-3k", {id: "ups", name: "UPS-01", on: true, rack: "r1", u: 1, cfg: {feed: "A"}});
    lab.add("pdu-8", {id: "pduA", name: "PDU-A", cfg: {feed: "A"}}); P.mount("pduA", "r1", 0, {side: "left"});
    lab.add("pdu-8", {id: "pduB", name: "PDU-B", cfg: {feed: "B"}}); P.mount("pduB", "r1", 0, {side: "right"});
    lab.add("sw-24g", {id: "swU", name: "SW-UPS", on: true, rack: "r1", u: 30});
    lab.add("sw-24g", {id: "swA", name: "SW-A", on: true, rack: "r1", u: 31});
    lab.add("srv-1u", {id: "srv", name: "SRV-01", on: true, rack: "r1", u: 10});
    const upsOut = lab.dev("ups").ports.find(p => p.media === "power-out").id;
    lab.connect("swU:psu1", `ups:${upsOut}`, "power-c13");
    lab.connect("swA:psu1", "pduA:out1", "power-c13");
    lab.connect("srv:psu1", "pduA:out2", "power-c13"); lab.connect("srv:psu2", "pduB:out1", "power-c13");
    P.recompute();
    for (const id of ["swU", "swA", "srv"]) assert.equal(lab.dev(id).power.fed, true, id);
    const ui = await makeUi(lab);
    const host = document.getElementById("host");
    const view = ui.views[0].render(host);
    t.after(() => view.dispose());
    const hud = host.querySelector(".itl-rack-hud");
    const cut = feed => hud.querySelector(`.itl-rack-hud__cut[data-feed="${feed}"]`);
    assert.equal(cut("A").textContent, "Gərginliyi kəs");
    assert.match(cut("A").getAttribute("aria-label"), /şəbəkə gərginliyini kəs/);
    cut("A").click();
    assert.deepEqual(lab.world.room.faults.filter(f => f.type === "mains-fail"), [{type: "mains-fail", feed: "A"}]);
    assert.equal(lab.dev("swA").power.fed, false, "UPS-siz, tək PSU → sönür");
    assert.equal(lab.dev("swU").power.fed, true, "UPS arxasında → işləyir");
    assert.equal(lab.dev("srv").power.fed, true, "ikinci PSU B xəttindədir");
    assert.ok(hud.textContent.includes("Xətt A — kəsilib"));
    assert.equal(cut("A").textContent, "Bərpa et");
    assert.equal(cut("A").getAttribute("aria-pressed"), "true");
    assert.equal(cut("B").textContent, "Gərginliyi kəs");
    const toast = ui.toasts.at(-1)[1];
    assert.ok(/Söndü: SW-A\./.test(toast) && /Batareyaya keçdi: UPS-01\./.test(toast), toast);
    assert.ok(!toast.includes("SRV-01") && !toast.includes("SW-UPS"));
    assert.ok(ui.flags.includes("mains-cut"));
    // batareya tick ilə azalır və HUD-da görünür
    const row = () => [...hud.querySelectorAll(".itl-rack-hud__row")].find(r => r.textContent.includes("UPS-01")).textContent;
    const first = row(), before = P.load("ups");
    assert.match(first, /batareya 100 % · ≈ \d+ dəq/);
    for (let i = 0; i < 600; i++) lab.tick(1);
    view.refresh();
    const after = P.load("ups");
    assert.ok(after.onBattery && after.battPct < before.battPct && after.runtimeMin < before.runtimeMin, JSON.stringify(after));
    assert.notEqual(row(), first);
    assert.match(row(), new RegExp(`batareya ${after.battPct} %`));
    // bərpa
    cut("A").click();
    assert.equal(lab.world.room.faults.length, 0);
    assert.equal(lab.dev("swA").power.fed, true);
    assert.equal(P.load("ups").onBattery, false);
    assert.equal(cut("A").textContent, "Gərginliyi kəs");
    assert.ok(ui.flags.includes("mains-restore"));
    // B xətti: server A-dan işləməyə davam edir → «heç bir cihaz sönmədi»
    cut("B").click();
    assert.match(ui.toasts.at(-1)[1], /Heç bir cihaz sönmədi/);
    assert.equal(lab.dev("srv").power.fed, true);
    cut("B").click();
});

test("«Fiziki» tab: «Ventilyatoru dəyiş» appears on fan-fail, swaps the module and clears the fault", async t => {
    const lab = await makeLab({strict: false});
    lab.rack("r1", {name: "Rəf 1"});
    lab.add("sw-l3-24x", {id: "core", name: "CORE", on: true, rack: "r1", u: 20});
    const ui = await makeUi(lab);
    const host = document.createElement("div");
    document.body.append(host);
    const tab = ui.tabs[0].render(host, lab.dev("core"));
    t.after(() => { tab.dispose(); host.remove(); delete global.matchMedia; });
    assert.equal(button(host, "Ventilyatoru dəyiş"), undefined, "sağlam cihazda düymə yoxdur");
    const rear = host.querySelector(".itl-rack-fan--sys").closest(".itl-rack-dev");
    assert.ok(host.querySelectorAll(".itl-rack-fan--sys[data-fan]").length >= 1);
    assert.equal(rear.getAttribute("data-fans"), "run");
    lab.physical.fault({type: "fan-fail", dev: "core"});
    tab.refresh();
    assert.equal(rear.getAttribute("data-fans"), "fail");
    assert.equal(rear.querySelector('[data-led="fan"]').getAttribute("data-s"), "r");
    assert.ok(host.textContent.includes("Soyutma"));
    button(host, "Ventilyatoru dəyiş").click();
    assert.ok(host.querySelector(".itl-rack-fan--sys.is-swapping"), "modul çıxarılır (animasiya)");
    assert.ok(lab.dev("core").faults.some(f => f.type === "fan-fail"), "köhnə modul hələ çıxır");
    await wait(450);
    assert.ok(!lab.dev("core").faults.some(f => f.type === "fan-fail"));
    assert.equal(rear.getAttribute("data-fans"), "run");
    assert.equal(rear.querySelector('[data-led="fan"]').getAttribute("data-s"), "g");
    assert.equal(button(host, "Ventilyatoru dəyiş"), undefined);
    assert.ok(!host.textContent.includes("Soyutma"));
    assert.ok(ui.toasts.some(([kind, text]) => kind === "ok" && text.includes("Ventilyator modulu dəyişdirildi")));
    assert.ok(ui.flags.includes("fan-replace"));
    assert.ok(lab.world.log.some(e => /ventilyator modulu/.test(e.text)));
    await wait(450);
    assert.equal(host.querySelector(".itl-rack-fan--sys.is-swapping"), null);
    // hərəkəti azaltma rejimi: animasiyasız, dərhal
    global.matchMedia = () => ({matches: true});
    lab.physical.fault({type: "fan-fail", dev: "core"});
    tab.refresh();
    button(host, "Ventilyatoru dəyiş").click();
    assert.ok(!lab.dev("core").faults.some(f => f.type === "fan-fail"));
});
