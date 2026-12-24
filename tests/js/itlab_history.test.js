"use strict";
// İT laboratoriyası — «Geri al / Təkrar et», IP kalkulyatoru və server otağında adların aralanması.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {load} = require("./itlab_helper");

let H, C, Sim, scenario, runner, room;
before(async () => {
    H = await load("itlab/ui/history.js");
    C = await load("itlab/ui/ipcalc.js");
    Sim = await load("itlab/sim/index.js");
    scenario = (await load("itlab/scenarios/it_vlan.js")).default;
    runner = await load("itlab/ui/scenario_runner.js");
    room = await load("itlab/ui/room_view.js");
});

function setup() {
    const lab = Sim.createFullLab();
    runner.buildWorld(lab, scenario);
    let clock = 0;
    const hist = H.createHistory(lab, {now: () => clock});
    return {lab, hist, later() { clock += 5000; }};
}

test("silinmiş cihaz konfiqurasiyası və kabelləri ilə geri qayıdır, sonra təkrar silinir", () => {
    const {lab, hist, later} = setup();
    const sw = Object.values(lab.world.devices).find(d => d.name === "SW-MERTEBE-1");
    const links = Object.keys(lab.world.links).length;
    assert.equal(hist.canUndo(), false);
    lab.remove(sw.id);
    assert.ok(Object.keys(lab.world.links).length < links);
    later();
    assert.equal(hist.undo(), true);
    assert.equal(lab.dev(sw.id).name, "SW-MERTEBE-1");
    assert.equal(Object.keys(lab.world.links).length, links);
    assert.equal(hist.canUndo(), false);
    later();
    assert.equal(hist.redo(), true);
    assert.equal(lab.dev(sw.id), null);
    hist.dispose();
});

test("yeni əməliyyat «təkrar et» siyahısını silir; özbaşına dəyişiklik addım yaratmır", () => {
    const {lab, hist, later} = setup();
    lab.changed("dhcp");
    assert.equal(hist.canUndo(), false);
    lab.add("pc", {name: "PC-X"}); later();
    hist.undo(); later();
    assert.equal(hist.canRedo(), true);
    lab.add("pc", {name: "PC-Y"});
    assert.equal(hist.canRedo(), false);
    hist.dispose();
});

test("IP kalkulyatoru: /26, /31, maska ilə yazılış, səhv giriş, bölmə", () => {
    const r = C.describe(C.readInput("192.168.10.77/26"));
    assert.deepEqual([r.network, r.broadcast, r.first, r.last, r.hosts, r.mask, r.wildcard],
        ["192.168.10.64", "192.168.10.127", "192.168.10.65", "192.168.10.126", 62, "255.255.255.192", "0.0.0.63"]);
    assert.deepEqual(C.readInput("10.0.0.1 255.255.255.0"), {ip: "10.0.0.1", prefix: 24});
    assert.equal(C.describe({ip: "10.0.0.255", prefix: 24}).role, "broadcast");
    assert.equal(C.describe({ip: "10.0.0.0", prefix: 31}).hosts, 2);
    for (const bad of ["", "300.1.1.1/24", "10.0.0.1/33", "salam", "10.0.0.1 255.0.255.0"]) assert.equal(C.readInput(bad), null, bad);
    const parts = C.split({ip: "192.168.1.9", prefix: 24}, 26);
    assert.equal(parts.total, 4);
    assert.deepEqual(parts.rows.map(x => x.network), ["192.168.1.0", "192.168.1.64", "192.168.1.128", "192.168.1.192"]);
    assert.equal(C.split({ip: "255.255.255.0", prefix: 24}, 25).rows[1].network, "255.255.255.128");
});

test("rəf adları uzaqdan üst-üstə düşmür", () => {
    const doc = new JSDOM("<svg></svg>").window.document, svg = doc.querySelector("svg");
    for (const y of [100, 104, 110, 900]) {
        const t = doc.createElementNS("http://www.w3.org/2000/svg", "text");
        t.setAttribute("class", "itl-rack-callout"); t.setAttribute("x", "76"); t.setAttribute("data-y", y);
        svg.append(t);
    }
    room.spreadCallouts(svg, 0.2);
    const ys = [...svg.children].map(n => Number(n.getAttribute("y")));
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 59.9, ys.join());
    assert.equal(ys[3], 900);
});
