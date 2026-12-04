"use strict";
// İT laboratoriyası — fiziki qat (sim/physical*.js): rəf, qida, kabel/SFP, istilik, yoxlamalar.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {makeLab} = require("./itlab_phys_fixture");

const C13 = "power-c13";

/** Rəf + A/B xətlərində iki PDU. */
async function rackLab(opts) {
    const lab = await makeLab(opts);
    lab.rack("r1", {name: "Rəf 1"});
    lab.add("pdu-8", {id: "pduA", name: "PDU-A", cfg: {feed: "A"}});
    lab.add("pdu-8", {id: "pduB", name: "PDU-B", cfg: {feed: "B"}});
    assert.ok(lab.physical.mount("pduA", "r1", 0, {side: "left"}).ok);
    assert.ok(lab.physical.mount("pduB", "r1", 0, {side: "right"}).ok);
    return lab;
}

test("mounting: range, overlap, short front/rear sharing, zero-U PDUs, free units", async () => {
    const lab = await rackLab();
    const P = lab.physical;
    lab.add("srv-2u", {id: "srv", name: "SRV"});
    lab.add("sw-24g", {id: "sw", name: "SW"});
    lab.add("pp-24", {id: "pp", name: "PP"});
    lab.add("pdu-8", {id: "pduH", name: "PDU-H"});
    lab.add("pc", {id: "pc1"});
    assert.equal(P.mount("pc1", "r1", 5).error, "not-rackable");
    assert.equal(P.mount("srv", "r1", 42).error, "out-of-range");
    assert.equal(P.mount("srv", "nope", 1).error, "no-rack");
    assert.deepEqual(P.mount("srv", "r1", 3).warnings, []);
    assert.deepEqual(lab.dev("srv").place, {rack: "r1", u: 3, side: "front"});
    const hit = P.mount("sw", "r1", 4);
    assert.equal(hit.error, "overlap");
    assert.equal(hit.with, "srv");
    assert.match(hit.detail, /U4/);
    assert.ok(P.mount("sw", "r1", 20).ok);
    assert.equal(P.fits("pp", "r1", 20).error, "overlap", "ön tərəf tutulub");
    assert.ok(P.mount("pduH", "r1", 20, {side: "rear"}).ok, "qısa cihaz eyni U-nun arxasına sığır");
    assert.equal(P.mount("pp", "r1", 20, {side: "rear"}).error, "overlap");
    assert.equal(P.mount("pduH", "r1", 0, {side: "left"}).error, "side-busy");
    assert.equal(P.mount("sw", "r1", 0).error, "not-rackable", "0U yalnız PDU üçündür");
    const free = P.freeUnits("r1");
    assert.ok(!free.includes(3) && !free.includes(4) && !free.includes(20) && free.includes(5));
    assert.equal(free.length, 42 - 3);
    assert.ok(P.freeUnits("r1", {side: "rear"}).includes(21));
    assert.deepEqual(P.freeUnits("r1", {h: 2}).slice(0, 2), [1, 5]);
    // köçürmə: öz yeri ilə toqquşmur
    assert.ok(P.mount("srv", "r1", 4).ok);
    assert.equal(lab.dev("srv").place.u, 4);
});

test("mounting: heavy gear high → warning; unmount keeps cables but warns", async () => {
    const lab = await rackLab();
    const P = lab.physical;
    lab.add("ups-3k", {id: "ups", name: "UPS"});
    lab.add("sw-24g", {id: "sw", name: "SW", on: true});
    assert.deepEqual(P.mount("ups", "r1", 30).warnings, ["heavy-high"]);
    assert.ok(P.warnings().some(w => w.code === "heavy-high" && w.dev === "ups"));
    assert.deepEqual(P.mount("ups", "r1", 1).warnings, []);
    P.mount("sw", "r1", 10);
    lab.connect("sw:psu1", "pduA:out1", C13);
    const res = P.unmount("sw");
    assert.ok(res.ok);
    assert.deepEqual(res.warnings.sort(), ["cabled", "live"]);
    assert.equal(lab.dev("sw").place.rack, null);
    assert.ok(lab.port("sw:psu1").link, "kabel taxılı qalır");
    assert.equal(lab.checks.run({type: "mounted", dev: "sw"}).ok, false);
    assert.equal(lab.checks.run({type: "mounted", dev: "ups", rack: "r1", u: 1}).ok, true);
    assert.equal(lab.checks.run({type: "mounted", dev: "ups", u: 2}).ok, false);
});

test("power: strict mode needs a live path; PDU without feed is dead; PSU fault kills single-PSU device", async () => {
    const lab = await rackLab();
    const P = lab.physical;
    lab.add("sw-24g", {id: "sw", name: "SW", on: true, rack: "r1", u: 10});
    assert.equal(lab.dev("sw").power.fed, false, "kabel yoxdur");
    assert.equal(lab.checks.run({type: "powered", dev: "sw"}).ok, false);
    lab.connect("sw:psu1", "pduA:out1", C13);
    assert.equal(lab.dev("sw").power.fed, true);
    assert.deepEqual(P.powerPath("sw").map(p => [p.psu, p.pdu, p.ups, p.feed, p.live]), [["psu1", "pduA", null, "A", true]]);
    assert.equal(lab.checks.run({type: "powered", dev: "sw"}).ok, true);
    P.setFeed("pduA", null);
    assert.equal(lab.dev("sw").power.fed, false, "PDU xəttə qoşulmayıb");
    assert.ok(P.warnings().some(w => w.code === "no-input" && w.dev === "pduA"));
    P.setFeed("pduA", "A");
    P.fault({type: "psu-fail", dev: "sw"});
    assert.equal(lab.dev("sw").power.fed, false);
    assert.ok(P.warnings().some(w => w.code === "psu-fail"));
    P.pullPsu("sw", "psu1");
    P.insertPsu("sw", "psu1");
    assert.equal(lab.dev("sw").power.fed, true, "isti dəyişmə nasazlığı aradan qaldırır");
    assert.equal(lab.dev("sw").faults.length, 0);
    // güc düyməsi
    assert.equal(P.press("sw").on, false);
    assert.equal(lab.checks.run({type: "powered", dev: "sw"}).ok, false);
    assert.equal(P.press("sw").on, true);
    // səhv kabel qida ötürmür
    lab.disconnect(lab.port("sw:psu1").link);
    lab.connect("sw:psu1", "pduA:out1", "cat6");
    assert.equal(lab.dev("sw").power.fed, false);
});

test("power: relaxed mode keeps uncabled gear alive, but honours cabling once present", async () => {
    const lab = await rackLab({strict: false});
    lab.add("sw-24g", {id: "sw", on: true, rack: "r1", u: 10});
    lab.add("pc", {id: "pc1", on: true});
    lab.add("phone-ip", {id: "ph", on: true});
    assert.equal(lab.dev("sw").power.fed, true);
    assert.equal(lab.physical.powerPath("sw")[0].implicit, true);
    assert.equal(lab.dev("pc1").power.fed, true);
    assert.equal(lab.dev("ph").power.fed, true);
    lab.physical.setFeed("pduA", null);
    lab.connect("sw:psu1", "pduA:out1", C13);
    assert.equal(lab.dev("sw").power.fed, false, "kabel taxılıbsa real yol hesablanır");
    lab.physical.strict(true);
    assert.equal(lab.dev("pc1").power.fed, true, "ofis cihazı divar rozetkasındadır");
    assert.equal(lab.dev("ph").power.fed, false, "PoE lazımdır");
});

test("power: dual PSU redundancy needs independent sources; mains failure drops only that feed", async () => {
    const lab = await rackLab();
    const P = lab.physical;
    lab.add("srv-1u", {id: "srv", name: "SRV", on: true, rack: "r1", u: 5});
    lab.add("sw-24g", {id: "sw", name: "SW", on: true, rack: "r1", u: 10});
    lab.connect("sw:psu1", "pduA:out3", C13);
    lab.connect("srv:psu1", "pduA:out1", C13);
    assert.equal(lab.checks.run({type: "powered", dev: "srv"}).ok, true);
    const one = lab.checks.run({type: "powered", dev: "srv", redundant: true});
    assert.equal(one.ok, false);
    assert.match(one.detail, /yalnız bir/);
    lab.connect("srv:psu2", "pduA:out2", C13);
    const same = lab.checks.run({type: "powered", dev: "srv", redundant: true});
    assert.equal(same.ok, false, "eyni PDU ehtiyat deyil");
    assert.match(same.detail, /eyni mənbə/);
    assert.ok(P.warnings().some(w => w.code === "no-redundancy" && w.dev === "srv"));
    lab.disconnect(lab.port("srv:psu2").link);
    lab.connect("srv:psu2", "pduB:out1", C13);
    assert.equal(lab.checks.run({type: "powered", dev: "srv", redundant: true}).ok, true);
    assert.ok(!P.warnings().some(w => w.code === "no-redundancy"));
    // iki PDU eyni xətdədirsə yenə ehtiyat deyil
    P.setFeed("pduB", "A");
    assert.equal(P.redundant("srv"), false);
    P.setFeed("pduB", "B");
    // A xətti kəsilir: server yaşayır, kommutator sönür
    P.fault({type: "mains-fail", feed: "A"});
    assert.equal(lab.dev("srv").power.fed, true);
    assert.equal(lab.dev("sw").power.fed, false);
    assert.equal(P.redundant("srv"), false);
    assert.ok(lab.world.log.some(r => /SW: qida kəsildi/.test(r.text)));
    P.clearFault({type: "mains-fail", feed: "A"});
    assert.equal(lab.dev("sw").power.fed, true);
});

test("power: load is shared between PSUs; overload trips the breaker and everything on it goes dark", async () => {
    const lab = await makeLab();
    const P = lab.physical;
    lab.rack("r1");
    lab.add("pdu-mini", {id: "pm", name: "PDU-M", cfg: {feed: "A"}, rack: "r1", u: 40});
    lab.add("pdu-8", {id: "pb", name: "PDU-B", cfg: {feed: "B"}, rack: "r1", u: 41});
    lab.add("srv-1u", {id: "s1", name: "S1", on: true, rack: "r1", u: 1});
    lab.add("srv-1u", {id: "s2", name: "S2", on: true, rack: "r1", u: 2});
    lab.add("sw-24g", {id: "sw", name: "SW", on: true, rack: "r1", u: 10});
    lab.connect("s1:psu1", "pm:out1", C13); lab.connect("s1:psu2", "pb:out1", C13);
    lab.connect("s2:psu1", "pm:out2", C13); lab.connect("s2:psu2", "pb:out2", C13);
    lab.connect("sw:psu1", "pm:out3", C13);
    const w1 = P.watts("s1");
    assert.equal(w1, 110 + Math.round(0.3 * 240));
    assert.equal(P.load("pm").watts, Math.round(w1 / 2 * 2 + P.watts("sw")));
    assert.equal(P.load("pm").tripped, false);
    assert.ok(P.load("pm").pct > 60 && P.load("pm").pct <= 100);
    assert.equal(P.load("A").watts, P.load("pm").watts);
    assert.equal(P.load("r1").watts, w1 * 2 + P.watts("sw") + 2);
    // B tərəfdəki PSU-lar sıradan çıxır → bütün yük kiçik PDU-ya keçir → avtomat açılır
    P.fault({type: "psu-fail", dev: "s1", psu: "psu2"});
    P.fault({type: "psu-fail", dev: "s2", psu: "psu2"});
    assert.equal(lab.dev("pm").power.tripped, true);
    assert.equal(lab.dev("s1").power.fed, false);
    assert.equal(lab.dev("sw").power.fed, false, "eyni PDU-dakı günahsız kommutator da söndü");
    assert.ok(P.warnings().some(w => w.code === "tripped" && w.dev === "pm"));
    assert.equal(lab.checks.run({type: "rackok", rack: "r1"}).ok, false);
    // yük azalmadan avtomatı qoşmaq → yenə açılır
    assert.equal(P.press("pm").tripped, true);
    P.insertPsu("s1", "psu2"); P.insertPsu("s2", "psu2");
    assert.equal(P.press("pm").tripped, false);
    assert.equal(lab.dev("sw").power.fed, true);
    assert.deepEqual(lab.checks.run({type: "rackok", rack: "r1"}), {ok: true, detail: "r1: qaydasındadır."});
});

test("power: UPS rides through a mains failure on battery, then runs flat", async () => {
    const lab = await makeLab();
    const P = lab.physical;
    lab.rack("r1");
    lab.add("ups-3k", {id: "ups", name: "UPS", cfg: {feed: "A"}, rack: "r1", u: 1});
    lab.add("pdu-8", {id: "pdu", name: "PDU", rack: "r1", u: 40});
    lab.add("srv-2u", {id: "srv", name: "SRV", on: true, rack: "r1", u: 3});
    lab.connect("pdu:in", "ups:out1", C13);
    lab.connect("srv:psu1", "pdu:out1", C13);
    assert.equal(lab.dev("srv").power.fed, false, "UPS hələ yandırılmayıb");
    assert.ok(P.warnings().some(w => w.code === "ups-off"));
    P.press("ups");
    assert.equal(lab.dev("srv").power.fed, true);
    assert.deepEqual(P.powerPath("srv").filter(p => p.live).map(p => [p.pdu, p.ups, p.feed]), [["pdu", "ups", "A"]]);
    assert.equal(P.load("ups").watts, P.watts("srv") + 2);
    assert.equal(P.load("A").watts, P.load("ups").watts + 25);
    const rt = P.load("ups").runtimeMin;
    assert.ok(rt > 60 && rt < 300, `runtime ${rt}`);
    P.fault({type: "mains-fail", feed: "A"});
    assert.equal(lab.dev("srv").power.fed, true, "batareya");
    assert.equal(P.load("ups").onBattery, true);
    assert.equal(P.load("A").watts, 0);
    assert.ok(P.warnings().some(w => w.code === "on-battery"));
    lab.dev("ups").power.batt.pct = 1;
    for (let i = 0; i < 400 && lab.dev("srv").power.fed; i++) lab.tick(5);
    assert.equal(lab.dev("srv").power.fed, false, "batareya bitdi");
    assert.equal(lab.dev("ups").power.batt.pct, 0);
    P.clearFault({type: "mains-fail", feed: "A"});
    assert.equal(lab.dev("srv").power.fed, true);
    lab.tick(30);
    assert.ok(lab.dev("ups").power.batt.pct > 0);
});

test("power: PoE devices need a powered PoE port in strict mode, within the budget", async () => {
    const lab = await rackLab();
    lab.add("sw-24p", {id: "poe", name: "POE", on: true, rack: "r1", u: 10});
    lab.add("sw-24g", {id: "sw", name: "SW", on: true, rack: "r1", u: 11});
    lab.connect("poe:psu1", "pduA:out1", C13);
    lab.connect("sw:psu1", "pduA:out2", C13);
    lab.add("phone-ip", {id: "ph1", on: true});
    lab.add("phone-ip", {id: "ph2", on: true});
    lab.add("ap-ac", {id: "ap", on: true});
    lab.connect("ph1:lan", "sw:Gi0/1");
    assert.equal(lab.dev("ph1").power.fed, false, "adi kommutator PoE vermir");
    lab.disconnect(lab.port("ph1:lan").link);
    lab.connect("ph1:lan", "poe:Gi0/1");
    lab.connect("ap:eth0", "poe:Gi0/2");
    assert.equal(lab.dev("ph1").power.fed, true);
    assert.equal(lab.dev("ap").power.fed, true);
    assert.equal(lab.physical.powerPath("ph1")[0].from, "poe");
    lab.connect("ph2:lan", "poe:Gi0/3");
    assert.equal(lab.dev("ph2").power.fed, false, "PoE büdcəsi (20 Vt) bitdi: 7 + 13 + 7");
    assert.equal(lab.physical.watts("poe"), 35 + 4 + 8, "kommutatorun sərfi = özü + PoE cihazları");
    lab.physical.press("poe");
    assert.equal(lab.dev("ph1").power.fed, false);
});

test("cables: media, SFP presence/type/speed, length, DAC and power rules", async () => {
    const lab = await makeLab();
    const P = lab.physical;
    lab.add("sw-l3-24x", {id: "core"});
    lab.add("sw-24g", {id: "acc"});
    lab.add("rt-edge", {id: "rt"});
    lab.add("srv-2u", {id: "srv"});
    lab.add("pc", {id: "pc1"});
    lab.add("pdu-8", {id: "pdu"});
    const link = (a, b, cable, opts) => lab.connect(a, b, cable, opts).link.id;
    assert.deepEqual(P.cableIssues(link("acc:Gi0/1", "core:Gi0/1", "cat6")), []);
    assert.deepEqual(P.cableIssues(link("acc:Gi0/2", "core:Gi0/2", "cat6x")), [], "auto-MDIX");
    assert.deepEqual(P.cableIssues(link("acc:Gi0/3", "core:Gi0/3", "cat6", {len: 140})), ["too-long"]);
    assert.deepEqual(P.cableIssues(link("acc:Gi0/4", "core:Gi0/4", "console")), ["wrong-media"]);
    assert.deepEqual(P.cableIssues(link("pc1:usb0", "acc:console", "console")), []);
    // optika
    const f = link("acc:Gi0/25", "rt:Gi0/2", "fiber-mm");
    assert.deepEqual(P.cableIssues(f), ["no-sfp"]);
    lab.disconnect(f);
    assert.ok(P.insertSfp("acc", "Gi0/25", "sfp-sx").ok);
    assert.ok(P.insertSfp("rt", "Gi0/2", "sfp-lx").ok);
    assert.equal(P.insertSfp("acc", "Gi0/25", "sfp-lx").error, "occupied");
    assert.equal(P.insertSfp("acc", "Gi0/1", "sfp-sx").error, "not-cage");
    assert.equal(P.insertSfp("acc", "Gi0/26", "nope").error, "unknown-sfp");
    const f2 = link("acc:Gi0/25", "rt:Gi0/2", "fiber-mm");
    assert.deepEqual(P.cableIssues(f2), ["sfp-mismatch"], "LX modulu çoxmodlu liflə");
    assert.equal(P.removeSfp("rt", "Gi0/2").error, "cabled");
    lab.disconnect(f2);
    assert.equal(P.removeSfp("rt", "Gi0/2").sfp, "sfp-lx");
    P.insertSfp("rt", "Gi0/2", "sfpp-sr");
    assert.deepEqual(P.cableIssues(link("acc:Gi0/25", "rt:Gi0/2", "fiber-mm")).sort(), ["sfp-unsupported", "speed-mismatch"]);
    lab.disconnect(lab.port("rt:Gi0/2").link);
    P.removeSfp("rt", "Gi0/2"); P.insertSfp("rt", "Gi0/2", "sfp-sx");
    const good = link("acc:Gi0/25", "rt:Gi0/2", "fiber-mm");
    assert.deepEqual(P.cableIssues(good), []);
    assert.ok(P.cableOk(good));
    P.fault({type: "sfp-fail", dev: "rt", port: "Gi0/2"});
    assert.deepEqual(P.cableIssues(good), ["sfp-fail"]);
    lab.disconnect(good); P.removeSfp("rt", "Gi0/2"); P.insertSfp("rt", "Gi0/2", "sfp-sx");
    assert.deepEqual(P.cableIssues(link("acc:Gi0/25", "rt:Gi0/2", "fiber-mm")), [], "yeni modul sağlamdır");
    // mis modul, DAC
    assert.deepEqual(P.cableIssues(link("acc:Gi0/26", "core:Gi0/5", "cat6")), ["no-sfp"]);
    P.insertSfp("acc", "Gi0/27", "sfp-t");
    assert.deepEqual(P.cableIssues(link("acc:Gi0/27", "core:Gi0/6", "cat6")), []);
    assert.deepEqual(P.cableIssues(link("core:Te0/1", "srv:ens1f0", "dac")), []);
    assert.deepEqual(P.cableIssues(link("core:Te0/2", "acc:Gi0/28", "dac")), ["wrong-media"], "1G SFP yuvası DAC götürmür");
    P.insertSfp("core", "Te0/3", "sfpp-sr");
    assert.deepEqual(P.cableIssues(link("core:Te0/3", "srv:ens1f1", "dac", {len: 7})).sort(), ["too-long", "wrong-media"]);
    // qida kabeli
    assert.deepEqual(P.cableIssues(link("acc:psu1", "pdu:out1", "power-c13")), []);
    assert.deepEqual(P.cableIssues(link("core:psu1", "rt:psu1", "power-c13")), ["wrong-media"], "giriş ↔ giriş");
    assert.ok(P.issueText("no-sfp").includes("modul"));
});

test("cables: cut and loose-connector faults, labels, patch-panel trace and checks", async () => {
    const lab = await makeLab();
    const P = lab.physical;
    lab.add("sw-24g", {id: "sw"});
    lab.add("pp-24", {id: "pp"});
    lab.add("pc", {id: "pc1"});
    lab.add("pc", {id: "pc2"});
    const l1 = lab.connect("sw:Gi0/1", "pp:1", "cat6", {len: 1}).link.id;
    const l2 = lab.connect("pp:R1", "pc1:eth0", "cat6", {len: 35}).link.id;
    const tr = P.trace("sw", "Gi0/1");
    assert.deepEqual(tr.end, {dev: "pc1", port: "eth0"});
    assert.deepEqual(tr.links, [l1, l2]);
    assert.equal(tr.len, 36);
    assert.deepEqual(P.trace("pc1", "eth0").end, {dev: "sw", port: "Gi0/1"});
    assert.equal(lab.checks.run({type: "cablekind", a: "sw", b: "pc1", cable: "cat6"}).ok, true, "kanal patch paneldən keçir");
    assert.equal(lab.checks.run({type: "cablekind", a: "sw:Gi0/1", b: "pp:1", cable: "fiber-mm"}).ok, false);
    assert.equal(lab.checks.run({type: "cablekind", a: "sw", b: "pc2", cable: "cat6"}).ok, false);
    assert.equal(lab.checks.run({type: "labeled", a: "sw", b: "pp"}).ok, false);
    P.setLabel(l1, "  SW1-Gi0/1 → PP-01 ");
    assert.equal(lab.world.links[l1].label, "SW1-Gi0/1 → PP-01");
    assert.equal(lab.checks.run({type: "labeled", a: "sw", b: "pp"}).ok, true);
    assert.equal(lab.checks.run({type: "labeled", link: l2}).ok, false);
    // kəsik
    P.fault({type: "cable-cut", link: l2});
    assert.equal(lab.world.links[l2].ok, false);
    assert.deepEqual(P.cableIssues(l2), ["damaged"]);
    assert.deepEqual(P.trace("sw", "Gi0/1").issues, ["damaged"]);
    assert.equal(lab.checks.run({type: "cablekind", a: "sw", b: "pc1", cable: "cat6", ok: true}).ok, false);
    P.reseat(l2);
    assert.equal(lab.world.links[l2].ok, false, "yenidən taxmaq kəsiyi düzəltmir");
    P.replaceCable(l2);
    assert.deepEqual(P.cableIssues(l2), []);
    // ssenari birbaşa dev.faults-a yazır
    lab.dev("pc1").faults.push({type: "cable-cut", link: l2});
    lab.changed("fault");
    assert.equal(lab.world.links[l2].ok, false);
    P.clearFault({type: "cable-cut", link: l2});
    assert.equal(lab.world.links[l2].ok, true);
    assert.equal(lab.dev("pc1").faults.length, 0);
    // boş birləşdirici: link dövri düşür
    P.fault({type: "loose", link: l1});
    assert.deepEqual(P.cableIssues(l1), ["loose"]);
    const seen = new Set();
    let flaps = 0;
    lab.on("change", e => { if (e.kind === "link-flap") flaps++; });
    for (let i = 0; i < 32; i++) { lab.tick(1); seen.add(lab.world.links[l1].ok); }
    assert.deepEqual([...seen].sort(), [false, true]);
    assert.ok(flaps >= 6, `flaps ${flaps}`);
    P.reseat(l1);
    for (let i = 0; i < 16; i++) { lab.tick(1); assert.equal(lab.world.links[l1].ok, true); }
});

test("thermal: load and open gaps raise inlet; fan failure → warning → thermal shutdown", async () => {
    const lab = await rackLab();
    const P = lab.physical;
    lab.add("sw-24g", {id: "sw", name: "SW", on: true, rack: "r1", u: 20});
    lab.connect("sw:psu1", "pduA:out8", C13);
    for (let i = 0; i < 6; i++) {
        lab.add("srv-2u", {id: `s${i}`, name: `S${i}`, on: true, rack: "r1", u: 1 + i * 3});
        lab.dev(`s${i}`).power.util = 1;
        lab.connect(`s${i}:psu1`, `pduA:out${i + 1}`, C13);
        lab.connect(`s${i}:psu2`, `pduB:out${i + 1}`, C13);
    }
    const open = P.thermal("r1");
    assert.ok(open.gaps >= 5);
    assert.equal(open.watts, 6 * 750 + P.watts("sw") + 4);
    assert.equal(open.btu, Math.round(open.watts * 3.412));
    assert.notEqual(open.level, "ok");
    assert.equal(lab.checks.run({type: "rackok", rack: "r1"}).ok, false);
    assert.ok(P.fillBlanks("r1") >= 5);
    const closed = P.thermal("r1");
    assert.equal(closed.gaps, 0);
    assert.ok(closed.inletC < open.inletC);
    for (let i = 0; i < 6; i++) lab.dev(`s${i}`).power.util = 0.2;
    lab.changed("load");
    assert.equal(P.thermal("r1").level, "ok");
    assert.deepEqual(lab.checks.run({type: "rackok", rack: "r1"}), {ok: true, detail: "Rəf 1: qaydasındadır."});
    lab.tick(1);
    const base = P.temp("sw");
    assert.ok(base > 35 && base < 60, `base ${base}`);
    // ventilyator dayanır
    P.fault({type: "fan-fail", dev: "sw"});
    let warned = null, shut = null;
    for (let t = 1; t <= 120 && shut === null; t++) {
        lab.tick(1);
        if (warned === null && P.warnings().some(w => w.code === "overheat" && w.dev === "sw")) warned = t;
        if (!lab.dev("sw").power.on) shut = t;
    }
    assert.ok(warned !== null && shut !== null && warned < shut, `warn ${warned}, shut ${shut}`);
    assert.ok(shut > 20 && shut < 90);
    assert.ok(lab.dev("sw").faults.some(f => f.type === "thermal-shutdown"));
    assert.equal(lab.checks.run({type: "rackok", rack: "r1"}).ok, false);
    assert.ok(P.warnings().some(w => w.code === "thermal-shutdown"));
    assert.ok(lab.world.log.some(r => /qoruyucu rejimdə söndü/.test(r.text)));
    // təmir + soyuma + yenidən yandırma
    P.clearFault({type: "fan-fail", dev: "sw"});
    for (let t = 0; t < 120; t++) lab.tick(1);
    assert.ok(P.temp("sw") < 40);
    P.press("sw");
    assert.equal(lab.dev("sw").power.on, true);
    assert.equal(lab.dev("sw").faults.length, 0);
    for (let t = 0; t < 120; t++) lab.tick(1);
    assert.equal(lab.dev("sw").power.on, true);
    assert.deepEqual(lab.checks.run({type: "rackok", rack: "r1"}), {ok: true, detail: "Rəf 1: qaydasındadır."});
});

test("world stays JSON: save/load round-trip keeps mounting, feeds, labels and power state", async () => {
    const lab = await rackLab();
    lab.add("srv-1u", {id: "srv", on: true, rack: "r1", u: 5});
    lab.connect("srv:psu1", "pduA:out1", C13);
    lab.physical.fault({type: "mains-fail", feed: "B"});
    lab.tick(3);
    const saved = JSON.parse(JSON.stringify(lab.save()));
    assert.ok(!JSON.stringify(saved).includes("_tempC"));
    const lab2 = await makeLab({strict: false});
    assert.ok(lab2.load(saved));
    assert.equal(lab2.physical.strict(), true);
    assert.equal(lab2.dev("srv").power.fed, true);
    assert.equal(lab2.dev("pduA").place.side, "left");
    assert.equal(lab2.physical.load("B").ok, false);
    assert.equal(lab2.checks.run({type: "powered", dev: "srv"}).ok, true);
});
