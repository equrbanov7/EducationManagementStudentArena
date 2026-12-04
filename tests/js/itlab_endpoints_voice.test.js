"use strict";
// İT laboratoriyası — ENDPOINTS (telefoniya): PoE qaydası, SIP qeydiyyatının səbəbləri, DHCP opsiya 150,
// zəngin vəziyyət maşını (məşğul, cavab yoxdur, zəng qrupu, operator, şəhər xətti, yönləndirmə), CDR, yoxlamalar.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {makeLab, setIp} = require("./itlab_endpoints_stub");

/** PoE kommutator + ATS (192.168.20.5) + üç telefon (statik ünvan), 101/102/103 daxili nömrələr. */
async function voiceLab({phones = 3} = {}) {
    const {lab, W} = await makeLab();
    lab.add("swp", {id: "sw1", name: "SW1"});
    lab.add("pbx", {id: "pbx1", name: "ATS"});
    setIp(lab, "pbx1:lan", "192.168.20.5");
    lab.connect("pbx1:lan", "sw1:Gi0/8");
    for (let n = 1; n <= phones; n++) {
        lab.add("phone", {id: `ph${n}`, name: `Telefon ${n}`});
        lab.connect(`ph${n}:lan`, `sw1:Gi0/${n}`);
        setIp(lab, `ph${n}:lan`, `192.168.20.${10 + n}`);
        assert.equal(lab.voice.pbx.addExtension("pbx1", {num: `10${n}`, name: `Otaq ${n}`, secret: `s10${n}`}).ok, true);
    }
    return {lab, W};
}
const sip = (lab, n) => lab.voice.setSip(`ph${n}`, {server: "192.168.20.5", ext: `10${n}`, secret: `s10${n}`});

test("PoE rule: a phone/AP is on only behind a live PoE port (patch panel passes it through)", async () => {
    const {lab} = await makeLab();
    lab.add("sw", {id: "plain"});
    lab.add("swp", {id: "poe"});
    lab.add("pp", {id: "pp1"});
    lab.add("phone", {id: "ph1", name: "Telefon"});
    lab.add("ap", {id: "ap1"});
    assert.equal(lab.dev("ph1").power.on, false, "kabelsiz telefon sönülüdür");
    assert.equal(lab.voice.poe.source("ph1").reason, "no-cable");
    lab.connect("ph1:lan", "plain:Gi0/1");
    assert.equal(lab.dev("ph1").power.on, false);
    assert.equal(lab.voice.poe.source("ph1").reason, "no-poe");
    assert.match(lab.voice.status("ph1").detail, /PoE vermir/);
    lab.disconnect(lab.port("ph1:lan").link);
    lab.connect("ph1:lan", "pp1:1");
    lab.connect("pp1:R1", "poe:Gi0/1");
    assert.equal(lab.dev("ph1").power.on, true, "patch panel PoE-ni ötürür");
    assert.equal(lab.voice.poe.source("ph1").src, "poe");
    lab.port("poe:Gi0/1").admin = false;
    lab.changed("port");
    assert.equal(lab.voice.poe.source("ph1").reason, "port-shutdown");
    assert.equal(lab.dev("ph1").power.on, false);
    lab.port("poe:Gi0/1").admin = true;
    lab.dev("poe").power.on = false;
    lab.changed("power");
    assert.equal(lab.voice.poe.source("ph1").reason, "source-off");
    lab.dev("poe").power.on = true;
    lab.changed("power");
    assert.equal(lab.dev("ph1").power.on, true);
    lab.connect("ap1:eth0", "plain:Gi0/2");
    assert.equal(lab.dev("ap1").power.on, false);
    lab.voice.poe.injector("ap1", true);
    assert.equal(lab.dev("ap1").power.on, true, "injektor PoE olmayan kommutatorla işləməyə imkan verir");
    assert.ok(lab.world.log.some(r => /PoE qidası gəldi/.test(r.text)));
});

test("registration: every failure has its own reason; success is derived and self-healing", async () => {
    const {lab} = await voiceLab({phones: 2});
    const reason = n => lab.voice.register(`ph${n}`).reason;
    assert.equal(reason(1), "no-server");
    lab.dev("ph1").cfg.sip.server = "192.168.20.5";
    lab.changed("sip");
    assert.equal(reason(1), "no-ext");
    assert.equal(lab.voice.setSip("ph1", {ext: "150", secret: "x"}).reason, "no-such-ext");
    assert.equal(lab.voice.setSip("ph1", {ext: "101", secret: "sehv"}).reason, "bad-secret");
    assert.match(lab.voice.status("ph1").detail, /parolu yanlışdır/);
    assert.equal(lab.voice.setSip("ph1", {server: "192.168.20.77"}).reason, "unreachable");
    assert.equal(lab.voice.setSip("ph1", {server: "192.168.20.12"}).reason, "not-pbx");
    assert.equal(lab.checks.run({type: "registered", phone: "ph1"}).ok, false);
    const ok = lab.voice.setSip("ph1", {server: "192.168.20.5", ext: "101", secret: "s101"});
    assert.deepEqual([ok.ok, ok.reason, ok.ext], [true, "ok", "101"]);
    assert.equal(lab.voice.status("ph1").registered, true);
    assert.equal(lab.voice.status("pbx1").extensions.find(e => e.num === "101").phone, "ph1");
    assert.equal(lab.checks.run({type: "registered", phone: "ph1"}).ok, true);
    assert.equal(lab.checks.run({type: "registered", phone: "ph1", ext: "102"}).ok, false);
    assert.equal(lab.voice.setSip("ph2", {server: "192.168.20.5", ext: "101", secret: "s101"}).reason, "ext-in-use");
    assert.equal(lab.voice.status("ph1").registered, true, "ilk qeydiyyat yerində qalır");

    const link = lab.port("ph1:lan").link;
    lab.disconnect(link);                                              // kabel çıxdı → PoE də getdi
    assert.equal(lab.voice.status("ph1").state, "off");
    assert.equal(lab.voice.status("pbx1").extensions.find(e => e.num === "101").registered, true, "indi 101-i ph2 tutur");
    assert.equal(lab.voice.status("ph2").registered, true);
    lab.connect("ph1:lan", "sw1:Gi0/1");
    assert.equal(lab.voice.status("ph1").reason, "ext-in-use");
    lab.voice.setSip("ph2", {ext: "102", secret: "s102"});
    assert.equal(lab.voice.status("ph1").registered, true, "nömrə boşalan kimi telefon özü qeydiyyatdan keçir");
    setIp(lab, "ph1:lan", "");
    lab.port("ph1:lan").l3.dhcp = true;
    lab.changed("host-ip");
    assert.equal(lab.voice.status("ph1").reason, "no-ip");
    lab.dev("pbx1").power.on = false;
    lab.changed("power");
    assert.equal(lab.voice.status("ph2").reason, "unreachable");
    assert.equal(lab.voice.status("pbx1").extensions.every(e => !e.registered), true);
});

test("DHCP option 150 provisions the SIP server automatically", async () => {
    const {lab} = await makeLab();
    lab.add("swp", {id: "sw1"});
    lab.add("pbx", {id: "pbx1"});
    setIp(lab, "pbx1:lan", "192.168.20.5");
    lab.connect("pbx1:lan", "sw1:Gi0/8");
    lab.dev("pbx1").cfg.dhcp = {enabled: true, leases: {}, pools: [{name: "VOICE", net: "192.168.20.0", mask: 24, gateway: "192.168.20.1", dns: [], start: "192.168.20.100", end: "192.168.20.150", options: {150: "192.168.20.5"}}]};
    lab.voice.pbx.addExtension("pbx1", {num: "201", name: "Müdir", secret: "gizli201"});
    lab.add("phone", {id: "ph1"});
    lab.connect("ph1:lan", "sw1:Gi0/1");
    lab.dev("ph1").cfg.sip.ext = "201";
    lab.dev("ph1").cfg.sip.secret = "gizli201";
    lab.changed("sip");
    assert.equal(lab.checks.run({type: "registered", phone: "ph1"}).ok, true, "yoxlama özü DHCP + qeydiyyat cəhdi edir");
    const st = lab.voice.status("ph1");
    assert.equal(st.ip, "192.168.20.100");
    assert.deepEqual([st.server, st.serverSource], ["192.168.20.5", "dhcp"]);
    assert.equal(lab.dev("ph1").cfg.sip.server, "", "əl ilə yazılan sahə boş qalır");
});

test("call state machine: dialing → ringing → connected → ended, with CDR and history", async () => {
    const {lab} = await voiceLab();
    [1, 2, 3].forEach(n => assert.equal(sip(lab, n).ok, true));
    assert.equal(lab.checks.run({type: "call", from: "ph1", to: "102"}).ok, true);
    const r = lab.voice.dial("ph1", "102");
    assert.deepEqual([r.ok, r.state], [true, "ringing"]);
    assert.equal(lab.voice.call(r.callId).state, "dialing");
    lab.tick(0.6);
    assert.equal(lab.voice.call(r.callId).state, "ringing");
    assert.equal(lab.voice.status("ph2").call.role, "ringing");
    assert.equal(lab.voice.status("ph2").call.fromExt, "101");
    const busy = lab.voice.dial("ph3", "102");
    assert.deepEqual([busy.ok, busy.state, busy.reason], [false, "busy", "busy"]);
    assert.equal(lab.voice.dial("ph1", "103").reason, "line-busy");
    assert.equal(lab.voice.answer(r.callId, "ph3").ok, false, "zəng çalmayan telefon cavab verə bilməz");
    assert.equal(lab.voice.answer(r.callId).ok, true);
    assert.equal(lab.voice.call(r.callId).state, "connected");
    assert.equal(lab.voice.calls().length, 1);
    lab.tick(1); lab.tick(1); lab.tick(1);
    assert.equal(lab.voice.hold(r.callId), true);
    assert.equal(lab.voice.call(r.callId).hold, true);
    assert.equal(lab.voice.hangup(r.callId, "ph2"), true);
    assert.equal(lab.voice.calls().length, 0);
    const cdr = lab.voice.pbx.cdr("pbx1");
    assert.deepEqual([cdr[0].from, cdr[0].to, cdr[0].result, cdr[0].dur], ["101", "102", "answered", 3]);
    assert.equal(cdr[1].result, "busy");
    assert.equal(lab.voice.status("ph1").history[0].dir, "out");
    assert.equal(lab.voice.status("ph2").history[0].dir, "in");
    lab.tick(4);
    assert.equal(lab.voice.call(r.callId), null, "bitmiş zəng bir neçə saniyədən sonra silinir");

    const na = lab.voice.dial("ph1", "103");                           // cavab yoxdur
    for (let i = 0; i < 22; i++) lab.tick(1);
    assert.equal(lab.voice.pbx.cdr("pbx1")[0].result, "no-answer");
    assert.equal(lab.voice.status("ph3").missed, 1);
    assert.equal(lab.voice.status("ph3").history[0].dir, "missed");
    assert.ok(na.callId);
    const rej = lab.voice.dial("ph1", "103");                          // rədd etmə
    lab.tick(1);
    lab.voice.hangup(rej.callId, "ph3");
    assert.equal(lab.voice.pbx.cdr("pbx1")[0].result, "rejected");

    assert.equal(lab.voice.dial("ph1", "101").reason, "self");
    assert.equal(lab.voice.dial("ph1", "555").reason, "no-such-number");
    const echo = lab.voice.dial("ph1", "*43");
    lab.tick(0.6); lab.tick(1.1);
    assert.equal(lab.voice.call(echo.callId).state, "connected", "exo testi özü cavab verir");
    lab.voice.hangup(echo.callId);
    const clock = lab.voice.dial("ph1", "*60");
    for (let i = 0; i < 10; i++) lab.tick(1);
    assert.equal(lab.voice.pbx.cdr("pbx1")[0].result, "answered", "danışan saat özü bağlayır");
    assert.ok(clock.callId);
});

test("unregistered parties, ring groups, operator 0 and a dropped call", async () => {
    const {lab} = await voiceLab();
    sip(lab, 1); sip(lab, 2);
    assert.equal(lab.voice.dial("ph3", "101").reason, "not-registered");
    const off = lab.voice.dial("ph1", "103");
    assert.deepEqual([off.state, off.reason], ["unreachable", "not-registered"]);
    assert.equal(lab.checks.run({type: "call", from: "ph1", to: "103"}).ok, false);
    assert.equal(lab.voice.dial("ph1", "0").reason, "no-operator");
    assert.equal(lab.voice.pbx.setGroup("pbx1", {num: "600", name: "Satış", members: ["102", "103", "199"]}).field, "members");
    assert.equal(lab.voice.pbx.setGroup("pbx1", {num: "600", name: "Satış", members: ["102", "103"]}).ok, true);
    assert.equal(lab.voice.pbx.setDialplan("pbx1", {operator: "600"}).ok, true);
    assert.equal(lab.voice.pbx.setDialplan("pbx1", {operator: "777"}).ok, false);
    sip(lab, 3);
    const g = lab.voice.dial("ph1", "0");
    assert.equal(g.ok, true);
    lab.tick(1);
    assert.deepEqual(lab.voice.call(g.callId).targets, ["ph2", "ph3"], "qrupun bütün boş üzvləri eyni vaxtda çalır");
    assert.equal(lab.voice.answer(g.callId, "ph3").ok, true);
    assert.equal(lab.voice.status("ph2").call, null, "biri cavab verdi — o birilərdə zəng kəsilir");
    assert.equal(lab.voice.call(g.callId).peer, "ph3");
    lab.disconnect(lab.port("ph3:lan").link);                          // danışıq vaxtı kabel çıxdı
    assert.equal(lab.voice.pbx.cdr("pbx1")[0].result, "dropped");
    assert.equal(lab.voice.calls().length, 0);
    assert.equal(lab.checks.run({type: "call", from: "ph1", to: "600"}).ok, true, "qrupda ph2 hələ qeydiyyatdadır");
});

test("outside line: prefix 9 needs a configured FXO trunk cabled to the PSTN; congestion and PSTN numbers", async () => {
    const {lab} = await voiceLab({phones: 2});
    sip(lab, 1); sip(lab, 2);
    lab.add("pstn", {id: "pstn1"});
    assert.equal(lab.voice.dial("ph1", "90125550101").reason, "no-trunk");
    assert.equal(lab.voice.pbx.setTrunk("pbx1", {name: "Şəhər 1", port: "lan"}).field, "port");
    assert.equal(lab.voice.pbx.setTrunk("pbx1", {name: "Şəhər 1", port: "fxo1", prefix: "9"}).ok, true);
    const down = lab.voice.dial("ph1", "90125550101");
    assert.deepEqual([down.state, down.reason], ["no-route", "congestion"]);
    assert.match(down.detail, /xətti taxılmayıb/);
    lab.connect("pbx1:fxo1", "pstn1:line1", "cat6");
    assert.equal(lab.voice.pbx.trunks("pbx1")[0].reason, "wrong-cable");
    lab.disconnect(lab.port("pbx1:fxo1").link);
    lab.connect("pbx1:fxo1", "pstn1:line1", "phone-rj11");
    assert.equal(lab.voice.pbx.trunks("pbx1")[0].up, true);
    assert.equal(lab.voice.dial("ph1", "90120000000").reason, "bad-number");
    assert.equal(lab.voice.dial("ph1", "90505550199").state, "busy");
    const out = lab.voice.dial("ph1", "90125550101");
    assert.equal(out.ok, true);
    lab.tick(0.6);
    const second = lab.voice.dial("ph2", "90125550123");
    assert.deepEqual([second.state, second.reason], ["busy", "congestion"], "yeganə xətt məşğuldur");
    for (let i = 0; i < 4; i++) lab.tick(1);
    assert.equal(lab.voice.call(out.callId).state, "connected", "şəhər abunəçisi cavab verir");
    assert.equal(lab.voice.call(out.callId).trunk, "fxo1");
    lab.voice.hangup(out.callId);
    assert.equal(lab.checks.run({type: "call", from: "ph2", to: "90125550123"}).ok, true);

    assert.equal(lab.voice.incoming("pbx1", "0125550170").reason, "no-inbound");
    lab.voice.pbx.setDialplan("pbx1", {operator: "102"});
    const inc = lab.voice.incoming("pbx1", "0125550170");
    lab.tick(1);
    assert.equal(lab.voice.status("ph2").call.fromName, "Təchizatçı ofisi");
    lab.voice.answer(inc.callId);
    const tr = lab.voice.transfer(inc.callId, "101", "ph2");            // 102 zəngi 101-ə yönləndirir
    assert.equal(tr.ok, true);
    assert.equal(lab.voice.pbx.cdr("pbx1")[0].result, "transferred");
    lab.tick(1);
    assert.equal(lab.voice.status("ph1").call.role, "ringing");
    assert.equal(lab.voice.status("ph2").call.state, "ended");
});

test("PBX config validation, apply (whole draft) and IVR", async () => {
    const {lab} = await voiceLab({phones: 2});
    sip(lab, 1); sip(lab, 2);
    const P = lab.voice.pbx;
    assert.equal(P.addExtension("pbx1", {num: "101", name: "Təkrar", secret: "abcd"}).field, "num");
    assert.equal(P.addExtension("pbx1", {num: "9", name: "x", secret: "abcd"}).ok, false);
    assert.match(P.addExtension("pbx1", {num: "901", name: "x", secret: "abcd"}).error, /prefiks/);
    assert.equal(P.addExtension("pbx1", {num: "104", name: "x", secret: "ab"}).field, "secret");
    assert.equal(P.updateExtension("pbx1", "102", {secret: "yeni102"}).ok, true);
    assert.equal(lab.voice.status("ph2").reason, "bad-secret", "ATS-də parol dəyişdi → telefon qeydiyyatdan düşür");
    lab.voice.setSip("ph2", {secret: "yeni102"});
    const draft = P.config("pbx1");
    draft.extensions.push({num: "105", name: "Anbar", secret: "anbar105"});
    draft.dialplan.ivr = {num: "700", greeting: "Xoş gəlmisiniz", options: {1: "101", 2: "102"}};
    draft.dialplan.operator = "101";
    assert.equal(P.apply("pbx1", draft).ok, true);
    assert.equal(lab.dev("pbx1").cfg.pbx.extensions.length, 3);
    draft.groups.push({num: "600", name: "Boş", members: []});
    assert.equal(P.apply("pbx1", draft).section, "groups");
    assert.equal(lab.dev("pbx1").cfg.pbx.groups.length, 0, "səhv qaralama tətbiq olunmur");
    const ivr = lab.voice.dial("ph1", "700");
    lab.tick(0.6); lab.tick(1.1);
    assert.equal(lab.voice.call(ivr.callId).state, "connected");
    assert.equal(lab.voice.dtmf(ivr.callId, "5").ok, false);
    assert.equal(lab.voice.dtmf(ivr.callId, "2").ok, true);
    assert.deepEqual(lab.voice.call(ivr.callId).targets, ["ph2"]);
    assert.equal(lab.voice.answer(ivr.callId).ok, true);
    assert.equal(P.removeExtension("pbx1", "101").ok, true);
    assert.equal(lab.dev("pbx1").cfg.pbx.dialplan.operator, "");
    const saved = JSON.parse(JSON.stringify(lab.save()));
    assert.ok(saved.devices.pbx1.voice.cdr.length >= 1, "ATS vəziyyəti saf JSON-dur və saxlanır");
});
