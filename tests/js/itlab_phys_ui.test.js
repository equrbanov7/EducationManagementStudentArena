"use strict";
// İT laboratoriyası — fiziki qatın UI-si (jsdom tüstü testi): panel generatoru, vəziyyət (LED), kabelləmə, otaq görünüşü.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {load} = require("./itlab_helper");
const {makeLab, MODELS} = require("./itlab_phys_fixture");

let dom;
before(() => {
    dom = new JSDOM("<!doctype html><body><div id='host'></div></body>", {pretendToBeVisual: true});
    global.window = dom.window;
    global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = fn => setTimeout(fn, 0);
    global.cancelAnimationFrame = id => clearTimeout(id);
});

function stubUi(lab, mods) {
    const bus = new Map(), toasts = [], views = [], tabs = [];
    const ui = {
        lab, ctx: {}, scenario: {mode: "build"}, state: {room: {face: "both"}}, toasts, views, tabs, ...mods.dom,
        registerView: v => views.push(v), registerDeviceTab: t => tabs.push(t),
        sel: null, select(id) { ui.sel = id; ui.emit("select", id); }, selected: () => ui.sel,
        on(evt, fn) { if (!bus.has(evt)) bus.set(evt, new Set()); bus.get(evt).add(fn); return () => bus.get(evt).delete(fn); },
        emit(evt, p) { for (const fn of [...(bus.get(evt) || [])]) fn(p); },
        toast: (text, kind) => toasts.push([kind, text]), openDevice() {}, flag() {}, touch() {},
    };
    ui.cable = mods.cabling.createCabling(ui);
    return ui;
}
async function modules() {
    return {
        dom: await load("itlab/ui/dom.js"), face: await load("itlab/ui/faceplate.js"), parts: await load("itlab/ui/faceplate_parts.js"),
        state: await load("itlab/ui/faceplate_state.js"), cabling: await load("itlab/ui/cabling.js"), draw: await load("itlab/ui/cabling_draw.js"),
        room: await load("itlab/ui/room_view.js"),
    };
}

test("faceplates: every model renders both faces with one clickable node per port of that face", async () => {
    const lab = await makeLab();
    const M = await modules();
    for (const key of Object.keys(MODELS).filter(k => MODELS[k].rack)) {
        const dev = lab.add(key, {id: `d-${key}`, name: key.toUpperCase()});
        for (const face of ["front", "rear"]) {
            const fp = M.face.drawFaceplate({lab, uid: "t"}, dev, face);
            const want = dev.ports.filter(p => (p.face || "front") === face && p.media !== "wifi").map(p => p.id).sort();
            const got = [...fp.node.querySelectorAll(".itl-rack-port")].map(n => n.getAttribute("data-port")).sort();
            assert.deepEqual(got, want, `${key} ${face}`);
            assert.deepEqual(Object.keys(fp.anchors).sort(), want, `${key} ${face} lövbərlər`);
            assert.ok(fp.w > 480 && fp.h > 40 * MODELS[key].rack.u);
            for (const a of Object.values(fp.anchors)) assert.ok(a.x > 0 && a.x < fp.w && a.y > 0 && a.y < fp.h, `${key} ${face} lövbər paneldən kənardadır`);
            assert.ok(!/NaN|undefined/.test(fp.node.outerHTML), `${key} ${face}: NaN/undefined`);
        }
    }
    const srv = lab.dev("d-srv-2u");
    srv.hw.bays[0].disk = {id: "x", sizeGB: 960, type: "ssd", ok: true};
    const front = M.face.drawFaceplate({lab, uid: "t"}, srv, "front");
    assert.equal(front.node.querySelectorAll("[data-bay]").length, 8);
    assert.equal(front.node.querySelectorAll(".itl-rack-bay--empty").length, 7);
    assert.ok(front.node.querySelector('[data-act="power"]'));
    const rear = M.face.drawFaceplate({lab, uid: "t"}, srv, "rear");
    assert.equal(rear.node.querySelectorAll("[data-psu]").length, 2);
});

test("state: LEDs follow power, link, PSU and breaker state; only changed nodes are touched", async () => {
    const lab = await makeLab();
    const M = await modules();
    lab.rack("r1");
    lab.add("pdu-8", {id: "pdu", name: "PDU", cfg: {feed: "A"}, rack: "r1", u: 40});
    lab.add("sw-24g", {id: "a", name: "A", rack: "r1", u: 10});
    lab.add("sw-24g", {id: "b", name: "B", on: true, rack: "r1", u: 11});
    lab.add("srv-1u", {id: "srv", name: "SRV", on: true, rack: "r1", u: 1});
    lab.connect("a:psu1", "pdu:out1", "power-c13"); lab.connect("b:psu1", "pdu:out2", "power-c13"); lab.connect("srv:psu1", "pdu:out3", "power-c13");
    lab.connect("a:Gi0/1", "b:Gi0/1", "cat6");
    let st = M.state.deviceState(lab, lab.dev("b"));
    assert.equal(st.led.pwr, "g");
    assert.equal(st.led["link:Gi0/1"], "off", "qarşı tərəf söndürülüb");
    lab.physical.press("a");
    st = M.state.deviceState(lab, lab.dev("b"));
    assert.equal(st.led["link:Gi0/1"], "g");
    assert.equal(st.led["act:Gi0/1"], "gb");
    assert.equal(M.state.portOper(lab, lab.dev("a"), lab.port("a:Gi0/1")).oper, "up");
    lab.physical.fault({type: "cable-cut", link: lab.port("a:Gi0/1").link});
    assert.equal(M.state.deviceState(lab, lab.dev("b")).led["link:Gi0/1"], "off");
    lab.port("a:Gi0/2").admin = false;
    assert.equal(M.state.portOper(lab, lab.dev("a"), lab.port("a:Gi0/2")).oper, "admin-down");
    // server: bir PSU kabelsiz → kəhrəba yanıb-sönür, «!» LED-i sönülü; PSU nasaz → kəhrəba
    st = M.state.deviceState(lab, lab.dev("srv"), {selected: true});
    assert.deepEqual([st.led["psu:psu1"], st.led["psu:psu2"], st.led.sys, st.led.uid], ["g", "ab", "off", "bb"]);
    lab.connect("srv:psu2", "pdu:out4", "power-c13");
    lab.physical.fault({type: "psu-fail", dev: "srv", psu: "psu1"});
    st = M.state.deviceState(lab, lab.dev("srv"));
    assert.deepEqual([st.led["psu:psu1"], st.led["psu:psu2"], st.led.sys, st.led.pwr], ["a", "g", "a", "g"]);
    // PDU: göstərici və avtomat
    st = M.state.deviceState(lab, lab.dev("pdu"));
    assert.equal(st.led.feed, "A");
    assert.equal(st.led.breaker, "on");
    assert.match(st.txt.amps, /^\d,\d$/);
    lab.physical.fault({type: "breaker-trip", dev: "pdu"});
    st = M.state.deviceState(lab, lab.dev("pdu"));
    assert.deepEqual([st.led.breaker, st.txt.amps, st.led["out:out1"]], ["trip", "OFF", "off"]);
    assert.equal(M.state.deviceState(lab, lab.dev("b")).led.pwr, "off");
    // DOM-a tətbiq
    lab.physical.press("pdu");
    const fp = M.face.drawFaceplate({lab, uid: "t"}, lab.dev("b"), "front");
    document.getElementById("host").append(fp.node);
    M.state.applyState(fp.node, lab, lab.dev("b"));
    assert.equal(fp.node.querySelector('[data-led="pwr"]').getAttribute("data-s"), "g");
    assert.equal(fp.node.getAttribute("data-power"), "on");
    let writes = 0;
    const orig = dom.window.Element.prototype.setAttribute;
    dom.window.Element.prototype.setAttribute = function (...a) { writes++; return orig.apply(this, a); };
    M.state.applyState(fp.node, lab, lab.dev("b"));
    dom.window.Element.prototype.setAttribute = orig;
    assert.equal(writes, 0, "dəyişməyən vəziyyətdə DOM-a yazılmır");
    const info = M.state.describePort(lab, lab.dev("b"), lab.port("b:Gi0/1"));
    assert.equal(info.title, "B · Gi0/1");
    assert.ok(info.lines.some(l => /O biri uc: A Gi0\/1/.test(l)));
    fp.node.remove();
});

test("cabling: two clicks connect; impossible plugs are refused; SFP in hand is seated first", async () => {
    const lab = await makeLab();
    const M = await modules();
    lab.rack("r1");
    lab.add("sw-l3-24x", {id: "core", name: "CORE", rack: "r1", u: 20});
    lab.add("sw-24g", {id: "acc", name: "ACC", rack: "r1", u: 30});
    lab.add("pdu-8", {id: "pdu", name: "PDU", rack: "r1", u: 40});
    lab.add("pc", {id: "pc1", name: "PC1"});
    const ui = stubUi(lab, M), c = ui.cable;
    let events = 0;
    ui.on("cable", () => events++);
    assert.equal(c.click("core", "Gi0/1").error, "no-cable");
    c.pick("cat6");
    assert.deepEqual([c.type, c.from], ["cat6", null]);
    assert.equal(c.click("core", "Gi0/1").pending, true);
    assert.deepEqual(c.from, {dev: "core", port: "Gi0/1"});
    assert.equal(c.click("acc", "psu1").error, "shape", "RJ45 ucluğu qida girişinə girmir");
    assert.equal(c.click("acc", "Gi0/25").error, "shape", "boş SFP yuvası");
    const res = c.click("acc", "Gi0/1");
    assert.equal(res.ok, true);
    assert.equal(res.link.cable, "cat6");
    assert.equal(res.link.len, 1, "eyni rəf, 10U məsafə → 1 m");
    assert.deepEqual([c.type, c.from], ["cat6", null], "kabel növü əldə qalır");
    assert.equal(c.click("core", "Gi0/1").error, "port-busy");
    assert.ok(events >= 3);
    // rəf ↔ iş yeri: üfüqi kabel uzundur
    c.click("acc", "Gi0/2");
    assert.equal(c.click("pc1", "eth0").link.len, 30, "rəf ↔ iş otağı: üfüqi kabel (standart 30 m)");
    // qida kabeli
    c.pick("power-c13");
    assert.equal(c.click("acc", "Gi0/3").error, "shape");
    c.click("acc", "psu1");
    assert.equal(c.click("pdu", "out1").ok, true);
    // optika + əldəki modul: boş yuvalara modul oturdulur, sonra kabel
    c.pick("fiber-mm"); c.pickSfp("sfp-sx");
    c.click("acc", "Gi0/25");
    const f = c.click("core", "Te0/1");
    assert.equal(f.ok, true);
    assert.deepEqual([lab.port("acc:Gi0/25").sfp, lab.port("core:Te0/1").sfp], ["sfp-sx", "sfp-sx"]);
    assert.deepEqual(lab.physical.cableIssues(f.link.id), []);
    // yalnız modul
    c.pick(null);
    assert.equal(c.click("acc", "Gi0/26").action, "sfp");
    assert.equal(lab.port("acc:Gi0/26").sfp, "sfp-sx");
    // mis modullu yuvaya cat6 taxılır; DAC modullu yuvaya girmir
    c.pickSfp(null); lab.physical.insertSfp("acc", "Gi0/27", "sfp-t");
    assert.equal(c.problem("acc", "Gi0/27", "cat6"), null);
    assert.match(c.problem("core", "Te0/1", "dac"), /modul/);
    // ləğv: əvvəl birinci uc, sonra alət
    c.pick("cat6"); c.click("acc", "Gi0/5");
    c.cancel();
    assert.deepEqual([c.type, c.from], ["cat6", null]);
    c.cancel();
    assert.equal(c.type, null);
    assert.equal(c.unplug(f.link.id), true);
    assert.equal(lab.port("core:Te0/1").link, null);
    assert.ok(ui.toasts.some(([kind]) => kind === "warn") && ui.toasts.some(([kind]) => kind === "ok"));
});

test("cable routing: paths are finite, same-rack hops stay in the rack, far ends get a stub", async () => {
    const M = await modules();
    const E = {"r1:front": {laneL: 100, laneR: 600, floorY: 2100}, office: {laneL: 1500, laneR: 2500, floorY: 2100}};
    const a = {x: 200, y: 500, by: 520, elev: "r1:front", kind: "rack"}, b = {x: 230, y: 512, by: 520, elev: "r1:front", kind: "rack"};
    assert.match(M.draw.route(a, b, E, 0).d, /^M200 500C/);
    const far = {x: 400, y: 1500, by: 1520, elev: "r1:front", kind: "rack"};
    const r = M.draw.route(a, far, E, 2);
    assert.ok(!/NaN/.test(r.d) && r.d.includes("Q"));
    const xs = [...r.d.matchAll(/[MLQ ]([\d.]+) ([\d.]+)/g)].map(m => Number(m[1]));
    assert.ok(Math.min(...xs) < 100 && Math.min(...xs) > 40, "sol kanal zolağı");
    const off = {x: 1800, y: 900, by: 950, elev: "office", kind: "office", tray: "floor"};
    const cross = M.draw.route(a, off, E, 0);
    assert.ok(/ 2124(\.0)?/.test(cross.d), "döşəmə nimçəsi ilə gedir");
    assert.equal(M.draw.roundedPath([[0, 0], [0, 0]]), "");
});

test("room view: renders racks, bench, office and cables; refresh is incremental; device tab works", async () => {
    const lab = await makeLab();
    const M = await modules();
    lab.rack("r1", {name: "Rəf 1"});
    lab.add("pdu-8", {id: "pduA", name: "PDU-A", cfg: {feed: "A"}});
    lab.physical.mount("pduA", "r1", 0, {side: "left"});
    lab.add("sw-24g", {id: "sw", name: "SW1", on: true, rack: "r1", u: 20});
    lab.add("srv-2u", {id: "srv", name: "SRV1", on: true, rack: "r1", u: 2});
    lab.add("pp-24", {id: "pp", name: "PP1", rack: "r1", u: 22});
    lab.add("sw-24g", {id: "spare", name: "SPARE"});
    lab.add("pc", {id: "pc1", name: "PC1", on: true}); lab.add("ap-ac", {id: "ap", name: "AP1", on: true}); lab.add("isp", {id: "isp", name: "ISP"});
    lab.add("phone-ip", {id: "ph", name: "TEL"}); lab.add("laptop", {id: "lt", name: "NB"}); lab.add("printer", {id: "pr", name: "PRN"});
    lab.connect("sw:psu1", "pduA:out1", "power-c13"); lab.connect("srv:psu1", "pduA:out2", "power-c13");
    lab.connect("sw:Gi0/1", "pp:1", "cat6", {label: "SW1→PP"}); lab.connect("pp:R1", "pc1:eth0", "cat6"); lab.connect("sw:Gi0/2", "srv:eno1", "cat6");
    const ui = stubUi(lab, M);
    M.room.installUi(ui);
    assert.deepEqual(ui.views.map(v => [v.id, v.title, v.order]), [["room", "Server otağı", 10]]);
    assert.deepEqual(ui.tabs.map(t => [t.id, t.title]), [["physical", "Fiziki"]]);
    assert.equal(typeof M.room.createCabling, "function");
    const host = document.getElementById("host");
    const view = ui.views[0].render(host);
    const svg = host.querySelector("svg.itl-rack-svg");
    assert.ok(svg);
    assert.equal(svg.querySelectorAll(".itl-rack-rack").length, 2, "ön + arxa");
    for (const id of ["sw", "srv", "pp", "spare", "pc1", "ap", "isp", "ph", "lt", "pr", "pduA"]) assert.ok(svg.querySelector(`.itl-rack-dev[data-dev="${id}"]`), `${id} çəkilməyib`);
    assert.equal(svg.querySelectorAll('.itl-rack-dev[data-dev="sw"]').length, 2, "kommutator hər iki üzdə");
    assert.equal(svg.querySelectorAll('.itl-rack-dev[data-dev="pduA"]').length, 1, "0U PDU yalnız arxada");
    assert.equal(svg.querySelectorAll(".itl-rack-cable").length, 5);
    assert.equal(svg.querySelectorAll(".itl-rack-cable--stub").length, 0, "«hər ikisi» rejimində quyruq yoxdur");
    assert.ok(svg.querySelector(".itl-rack-cabletag text").textContent.includes("SW1→PP"));
    assert.ok(!/NaN|undefined/.test(svg.innerHTML));
    assert.ok(host.querySelector(".itl-rack-hud").textContent.includes("Xətt A"));
    assert.equal(svg.querySelector('.itl-rack-dev[data-dev="sw"] [data-led="pwr"]').getAttribute("data-s"), "g");
    // artımlı yenilənmə: güc düyməsi səhnəni yenidən qurmur
    const keep = svg.querySelector('.itl-rack-dev[data-dev="sw"]');
    lab.physical.press("sw");
    view.refresh();
    assert.equal(svg.querySelector('.itl-rack-dev[data-dev="sw"]'), keep);
    assert.equal(keep.querySelector('[data-led="pwr"]').getAttribute("data-s"), "off");
    // struktur dəyişikliyi → yenidən qurulur; tək üz → o biri üzdəki uc üçün quyruq
    lab.physical.mount("spare", "r1", 30);
    view.refresh();
    assert.notEqual(svg.querySelector('.itl-rack-dev[data-dev="sw"]'), keep);
    assert.ok(svg.querySelector('.itl-rack-rack .itl-rack-dev[data-dev="spare"]'));
    ui.room.setFace("front");
    assert.equal(svg.querySelectorAll(".itl-rack-rack").length, 1);
    assert.ok(svg.querySelectorAll(".itl-rack-cable--stub").length >= 2);
    // port klik → kabelləmə
    ui.cable.pick("cat6");
    const click = sel => svg.querySelector(sel).dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
    click('.itl-rack-port[data-dev="sw"][data-port="Gi0/5"]');
    assert.equal(svg.querySelector('.itl-rack-port[data-dev="sw"][data-port="Gi0/5"]').getAttribute("data-armed"), "1");
    click('.itl-rack-port[data-dev="spare"][data-port="Gi0/5"]');
    assert.ok(lab.port("spare:Gi0/5").link);
    ui.cable.pick(null);
    click('.itl-rack-dev[data-dev="srv"] .itl-rack-face__body');
    assert.equal(ui.sel, "srv");
    view.refresh();
    assert.ok(host.querySelector(".itl-rack-actions").textContent.includes("SRV1"));
    // «yer seç» rejimi: boş vahidlər düymə olur
    assert.equal(ui.room.beginPlace({dev: "srv"}), true);
    const slots = svg.querySelectorAll("[data-slot]");
    assert.ok(slots.length > 20);
    svg.querySelector('[data-slot="r1:front|10|front"]').dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
    assert.equal(lab.dev("srv").place.u, 10);
    assert.equal(svg.querySelectorAll("[data-slot]").length, 0);
    // «Fiziki» tabı
    const tabHost = document.createElement("div");
    document.body.append(tabHost);
    const tab = ui.tabs[0].render(tabHost, lab.dev("srv"));
    assert.equal(tabHost.querySelectorAll("svg").length, 2, "ön + arxa panel");
    assert.ok(tabHost.textContent.includes("Disk yuvaları") && tabHost.textContent.includes("Rəfdə yeri") && tabHost.textContent.includes("Seriya №"));
    [...tabHost.querySelectorAll("button")].find(b => b.textContent === "SSD 960 GB").click();
    assert.equal(lab.dev("srv").hw.bays[0].disk.sizeGB, 960);
    tabHost.querySelector('[data-psu="psu1"]').dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
    assert.equal(lab.dev("srv").power.psus.psu1.present, false);
    assert.equal(lab.dev("srv").power.fed, false);
    tabHost.querySelector('[data-act="power"]').dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
    assert.equal(lab.dev("srv").power.on, false);
    const tab2 = ui.tabs[0].render(tabHost, lab.dev("pc1"));
    assert.ok(tabHost.querySelector('.itl-rack-port[data-dev="pc1"][data-port="eth0"]'));
    tab.dispose(); tab2.dispose();
    view.dispose();
    assert.equal(host.children.length, 0);
    assert.equal(ui.room, null);
});
