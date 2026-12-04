"use strict";
// İT laboratoriyası — şəbəkə mühərriki: kataloq, IP köməkçiləri, L1 (kabel/SFP/patch panel), L2 (VLAN, trunk, STP,
// telefon, vSwitch, Wi-Fi). İşə salma: cd tests/js && node --test itlab_net*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

async function mk() {
    const {createLab} = await load("itlab/sim/lab.js");
    const {installNet} = await load("itlab/sim/engine.js");
    const lab = createLab();
    installNet(lab);
    const ip = (addr, mask = 24) => ({l3: {ip: addr, mask}});
    const pc = (id, addr, gw = "", extra = {}) => lab.add("pc", {id, on: true, cfg: {gateway: gw}, ports: {eth0: ip(addr)}, ...extra});
    const set = fn => { fn(); lab.changed("test"); };
    const l2 = (end, patch) => set(() => Object.assign(lab.port(end).l2, patch));
    return {lab, e: lab.engine, pc, set, l2, ip};
}

test("kataloq: bütün model açarları, kabellər və SFP-lər qeydiyyatdadır", async () => {
    const {lab} = await mk();
    const keys = ["rt-4g", "rt-edge", "sw-8", "sw-24g", "sw-24p", "sw-l3-24x", "fw-200", "srv-1u", "srv-2u", "nas-4", "pbx-50", "pp-24",
        "pdu-8", "ups-3k", "kvm-8", "pc", "laptop", "phone-ip", "ap-ac", "printer", "isp", "pstn", "wallport"];
    for (const key of keys) {
        const m = lab.models[key];
        assert.ok(m, `model yoxdur: ${key}`);
        assert.equal(m.key, key);
        assert.ok(m.title && m.line && m.summary && m.kind && Array.isArray(m.ports) && Array.isArray(m.caps), key);
        assert.equal(new Set(m.ports.map(p => p.id)).size, m.ports.length, `${key}: təkrarlanan port id`);
    }
    assert.deepEqual(Object.keys(lab.cables).sort(), ["cat6", "cat6x", "console", "dac", "fiber-mm", "fiber-sm", "phone-rj11", "power-c13"]);
    assert.deepEqual(Object.keys(lab.sfps).sort(), ["sfp-lx", "sfp-sx", "sfp-t", "sfpp-lr", "sfpp-sr"]);
    assert.equal(lab.models["sw-24g"].ports.filter(p => p.media === "rj45").length, 24);
    assert.equal(lab.models["sw-l3-24x"].ports.filter(p => p.media === "sfp+").length, 4);
    assert.equal(lab.models["pp-24"].ports.length, 48);
    const srv = lab.add("srv-1u", {id: "s"});
    assert.equal(srv.hw.bays.length, 4);
    assert.equal(srv.os.state, "off");
    const rt = lab.add("rt-4g", {id: "r"});
    assert.equal(rt.cfg.ipRouting, true);
    assert.equal(rt.ports[0].admin, false, "marşrutlaşdırıcı interfeysi shutdown ilə gəlir");
    const isp = lab.add("isp", {id: "isp"});
    assert.equal(isp.power.on, true);
    assert.equal(isp.ports[0].l3.ip, "203.0.113.1");
    assert.ok(isp.cfg.dnsZone["www.example.az"]);
});

test("ip.js: çevirmələr, şəbəkə hesabı, yoxlama", async () => {
    const ip = await load("itlab/sim/ip.js");
    assert.equal(ip.parseIp("300.1.1.1"), null);
    assert.equal(ip.formatIp(ip.parseIp("192.168.1.10")), "192.168.1.10");
    assert.equal(ip.prefixToMask(26), "255.255.255.192");
    assert.equal(ip.maskToPrefix("255.255.252.0"), 22);
    assert.equal(ip.maskToPrefix("255.0.255.0"), null);
    assert.equal(ip.toPrefix("/24"), 24);
    assert.equal(ip.wildcard(24), "0.0.0.255");
    assert.equal(ip.network("10.1.2.77", 26), "10.1.2.64");
    assert.equal(ip.broadcast("10.1.2.77", 26), "10.1.2.127");
    assert.ok(ip.inSubnet("10.1.2.77", "10.1.2.64", 26));
    assert.ok(!ip.inSubnet("10.1.2.130", "10.1.2.64", 26));
    assert.equal(ip.hostCount(24), 254);
    assert.ok(!ip.validHost("10.0.0.255", 24));
    assert.ok(ip.hostError("10.0.0.0", 24));
    assert.equal(ip.hostError("10.0.0.5", "255.255.255.0"), null);
    assert.ok(ip.isPrivate("172.20.1.1") && !ip.isPrivate("203.0.113.5"));
    assert.ok(ip.wildMatch("10.0.5.9", "10.0.0.0", "0.0.255.255"));
    assert.ok(ip.ipMatches("10.0.0.7", "10.0.0.0/24") && !ip.ipMatches("10.0.1.7", "10.0.0.0/24"));
    assert.ok(ip.portMatches(443, "80,443") && ip.portMatches(1500, "1000-2000") && !ip.portMatches(22, {eq: 23}));
    assert.deepEqual(ip.parseCidr("10.0.0.5/24"), {ip: "10.0.0.5", prefix: 24, net: "10.0.0.0"});
});

test("eyni VLAN-da ping işləyir; hop izi və MAC/ARP cədvəlləri dolur", async () => {
    const {lab, e, pc} = await mk();
    lab.add("sw-24g", {id: "sw1", on: true});
    pc("pc1", "10.0.0.1");
    pc("pc2", "10.0.0.2");
    lab.connect("pc1:eth0", "sw1:Gi0/1");
    lab.connect("pc2:eth0", "sw1:Gi0/2");
    const packets = [];
    lab.on("packet", p => packets.push(p));
    const r = e.ping("pc1", "10.0.0.2");
    assert.equal(r.ok, true);
    assert.equal(r.recv, 4);
    assert.equal(r.rtt.length, 4);
    assert.equal(r.ttl, 128);
    assert.deepEqual(r.hops.map(h => [h.dev, h.action]), [["pc1", "forward"], ["sw1", "switch"], ["pc2", "deliver"]]);
    assert.deepEqual(r.replyHops.map(h => [h.dev, h.action, h.reply]), [["pc2", "forward", true], ["sw1", "switch", true], ["pc1", "deliver", true]]);
    assert.equal(packets.length, 1);
    assert.equal(packets[0].kind, "ping");
    assert.equal(e.ping("pc1", "pc2").ok, true, "devId hədəf kimi");
    assert.equal(e.macTable("sw1").length, 2);
    assert.equal(e.macTable("sw1")[0].port, "Gi0/1");
    assert.deepEqual(e.arpTable("pc1").map(a => a.ip), ["10.0.0.2"]);
    assert.equal(e.neighbors("sw1").length, 2);
    const miss = e.ping("pc1", "10.0.0.99");
    assert.equal(miss.reason, "arp-fail");
    assert.match(miss.detail, /ARP/);
    assert.equal(e.ping("pc1", "172.16.0.1").reason, "no-gateway");
});

test("VLAN uyğunsuzluğu: fərqli access VLAN-lar; VLAN bazada yoxdursa kadr atılır", async () => {
    const {lab, e, pc, l2, set} = await mk();
    lab.add("sw-24g", {id: "sw1", on: true});
    pc("pc1", "10.0.0.1");
    pc("pc2", "10.0.0.2");
    lab.connect("pc1:eth0", "sw1:Gi0/1");
    lab.connect("pc2:eth0", "sw1:Gi0/2");
    set(() => { lab.dev("sw1").cfg.vlans[10] = {name: "A"}; lab.dev("sw1").cfg.vlans[20] = {name: "B"}; });
    l2("sw1:Gi0/1", {vlan: 10});
    l2("sw1:Gi0/2", {vlan: 20});
    const r = e.ping("pc1", "10.0.0.2");
    assert.equal(r.ok, false);
    assert.equal(r.reason, "vlan-mismatch");
    assert.match(r.detail, /VLAN 10/);
    assert.match(r.detail, /VLAN 20/);
    l2("sw1:Gi0/2", {vlan: 10});
    assert.equal(e.ping("pc1", "10.0.0.2").ok, true);
    l2("sw1:Gi0/1", {vlan: 30});
    l2("sw1:Gi0/2", {vlan: 30});
    const gone = e.ping("pc1", "10.0.0.2");
    assert.equal(gone.reason, "vlan-mismatch");
    assert.match(gone.detail, /VLAN 30 yaradılmayıb/);
});

test("trunk: allowed siyahısı və native VLAN", async () => {
    const {lab, e, pc, l2, set} = await mk();
    for (const id of ["sw1", "sw2"]) {
        lab.add("sw-24g", {id, on: true});
        set(() => { lab.dev(id).cfg.vlans[10] = {name: "A"}; lab.dev(id).cfg.vlans[20] = {name: "B"}; });
    }
    pc("a10", "10.0.10.1");
    pc("b10", "10.0.10.2");
    pc("a20", "10.0.20.1");
    pc("b20", "10.0.20.2");
    lab.connect("a10:eth0", "sw1:Gi0/1");
    lab.connect("a20:eth0", "sw1:Gi0/2");
    lab.connect("b10:eth0", "sw2:Gi0/1");
    lab.connect("b20:eth0", "sw2:Gi0/2");
    lab.connect("sw1:Gi0/24", "sw2:Gi0/24");
    for (const sw of ["sw1", "sw2"]) { l2(`${sw}:Gi0/1`, {vlan: 10}); l2(`${sw}:Gi0/2`, {vlan: 20}); }
    assert.equal(e.ping("a10", "10.0.10.2").reason, "vlan-mismatch", "uplink hələ access VLAN 1-dir");
    for (const sw of ["sw1", "sw2"]) l2(`${sw}:Gi0/24`, {mode: "trunk", allowed: [10]});
    assert.equal(e.ping("a10", "10.0.10.2").ok, true);
    const blocked = e.ping("a20", "10.0.20.2");
    assert.equal(blocked.reason, "vlan-mismatch");
    assert.match(blocked.detail, /trunk/);
    for (const sw of ["sw1", "sw2"]) l2(`${sw}:Gi0/24`, {allowed: [10, 20]});
    assert.equal(e.ping("a20", "10.0.20.2").ok, true);
    assert.equal(e.ping("a10", "10.0.20.2").ok, false, "VLAN-lar arası marşrutlaşdırıcı yoxdur");
    const hop = e.ping("a20", "10.0.20.2").hops.find(h => h.dev === "sw1");
    assert.equal(hop.vlan, 20);
    assert.deepEqual(e.macTable("sw2").filter(m => m.port === "Gi0/24").map(m => m.vlan).sort(), [10, 20]);
});

test("L1: səhv kabel, SFP yoxdur/uyğunsuzdur, zədəli kabel, shutdown, sönülü cihaz, uzun kabel, DAC", async () => {
    const {lab, e, set} = await mk();
    lab.add("sw-l3-24x", {id: "c1", on: true});
    lab.add("sw-l3-24x", {id: "c2", on: true});
    lab.add("sw-24g", {id: "a1", on: true});
    const cat = lab.connect("c1:Gi0/1", "c2:Gi0/1").link;
    assert.deepEqual([e.linkState(cat.id).up, e.linkState(cat.id).speed], [true, 1000]);
    assert.equal(e.portState("c1", "Gi0/1").oper, "up");
    assert.deepEqual(e.portState("c1", "Gi0/1").peer, {dev: "c2", port: "Gi0/1"});
    set(() => { cat.ok = false; });
    assert.equal(e.linkState(cat.id).reason, "cable-damaged");
    set(() => { cat.ok = true; lab.port("c2:Gi0/1").admin = false; });
    assert.equal(e.portState("c2", "Gi0/1").oper, "admin-down");
    assert.equal(e.portState("c1", "Gi0/1").reason, "peer-shutdown");
    set(() => { lab.port("c2:Gi0/1").admin = true; lab.dev("c2").power.on = false; });
    assert.equal(e.portState("c1", "Gi0/1").reason, "peer-off");
    set(() => { lab.dev("c2").power.on = true; cat.len = 140; });
    assert.equal(e.linkState(cat.id).reason, "too-long");
    // mis kabel SFP+ yuvasına taxılıb
    const wrong = lab.connect("c1:Te0/1", "c2:Te0/1", "cat6").link;
    assert.equal(e.linkState(wrong.id).reason, "no-sfp");
    lab.disconnect(wrong.id);
    // optika: modul yoxdur → biri var → növ uyğun deyil → uyğun
    const fiber = lab.connect("c1:Te0/1", "c2:Te0/1", "fiber-mm").link;
    assert.equal(e.linkState(fiber.id).reason, "no-sfp");
    set(() => { lab.port("c1:Te0/1").sfp = "sfpp-sr"; lab.port("c2:Te0/1").sfp = "sfpp-lr"; });
    assert.equal(e.linkState(fiber.id).reason, "sfp-mismatch");
    set(() => { lab.port("c2:Te0/1").sfp = "sfp-sx"; });
    assert.equal(e.linkState(fiber.id).reason, "sfp-mismatch", "1G və 10G optika bir-biri ilə qalxmır");
    set(() => { lab.port("c2:Te0/1").sfp = "sfpp-sr"; });
    assert.deepEqual([e.linkState(fiber.id).up, e.linkState(fiber.id).speed], [true, 10000]);
    // DAC: yalnız SFP+ ↔ SFP+, ≤ 5 m
    const dac = lab.connect("c1:Te0/2", "c2:Te0/2", "dac", {len: 3}).link;
    assert.equal(e.linkState(dac.id).up, true);
    set(() => { dac.len = 7; });
    assert.equal(e.linkState(dac.id).reason, "too-long");
    const dac1g = lab.connect("c1:Te0/3", "a1:Gi0/25", "dac").link;
    assert.equal(e.linkState(dac1g.id).reason, "cable-mismatch", "DAC 1G SFP yuvasında işləmir");
    // SFP-T mis modulu ilə cat6
    const copper = lab.connect("c1:Te0/4", "a1:Gi0/1", "cat6").link;
    set(() => { lab.port("c1:Te0/4").sfp = "sfp-t"; });
    assert.deepEqual([e.linkState(copper.id).up, e.linkState(copper.id).speed], [true, 1000]);
    assert.match(e.linkState(dac1g.id).detail, /uyğun deyil/);
    assert.equal(e.portState("c1", "Gi0/9").reason, "no-cable");
});

test("patch panel: ön ↔ arxa keçid iki kabeli bir seqment edir", async () => {
    const {lab, e, pc, set} = await mk();
    lab.add("sw-24g", {id: "sw1", on: true});
    lab.add("pp-24", {id: "pp1"});
    lab.add("wallport", {id: "wp1"});
    pc("pc1", "10.0.0.1");
    pc("pc2", "10.0.0.2");
    lab.connect("pc2:eth0", "sw1:Gi0/2");
    const patch = lab.connect("sw1:Gi0/1", "pp1:5", "cat6", {len: 1}).link;
    assert.equal(e.linkState(patch.id).reason, "open", "arxa tərəf hələ boşdur");
    const run = lab.connect("pp1:R5", "wp1:R1", "cat6", {len: 40}).link;
    const drop = lab.connect("wp1:1", "pc1:eth0", "cat6", {len: 3}).link;
    for (const l of [patch, run, drop]) assert.equal(e.linkState(l.id).up, true);
    assert.deepEqual(e.portState("pc1", "eth0").peer, {dev: "sw1", port: "Gi0/1"});
    assert.equal(e.ping("pc1", "10.0.0.2").ok, true);
    assert.equal(lab.checks.run({type: "link", a: "pc1", b: "sw1:Gi0/1"}).ok, true);
    assert.equal(lab.checks.run({type: "link", a: "sw1", b: "pp1:5", cable: "cat6"}).ok, true);
    set(() => { run.ok = false; });
    assert.equal(e.linkState(patch.id).reason, "cable-damaged");
    const down = e.ping("pc1", "10.0.0.2");
    assert.equal(down.reason, "link-down");
    assert.match(down.detail, /zədəli/);
    set(() => { run.ok = true; run.len = 99; });
    assert.equal(e.linkState(drop.id).reason, "too-long", "ümumi uzunluq 100 m-i keçdi");
    assert.equal(lab.checks.run({type: "link", a: "pc1", b: "sw1"}).ok, false);
});

test("ünvan toqquşması (dup IP) aşkarlanır", async () => {
    const {lab, e, pc, set} = await mk();
    lab.add("sw-8", {id: "sw1", on: true});
    pc("pc1", "10.0.0.1");
    pc("pc2", "10.0.0.2");
    pc("pc3", "10.0.0.2");
    lab.connect("pc1:eth0", "sw1:Gi0/1");
    lab.connect("pc2:eth0", "sw1:Gi0/2");
    lab.connect("pc3:eth0", "sw1:Gi0/3");
    const r = e.ping("pc1", "10.0.0.2");
    assert.equal(r.reason, "dup-ip");
    assert.match(r.detail, /toqquşma/);
    assert.equal(e.ping("pc2", "10.0.0.1").reason, "dup-ip");
    assert.deepEqual(e.duplicates().map(d => d.ip), ["10.0.0.2"]);
    set(() => { lab.port("pc3:eth0").l3.ip = "10.0.0.3"; });
    assert.equal(e.ping("pc1", "10.0.0.2").ok, true);
    assert.equal(e.duplicates().length, 0);
});

test("dövrə: STP bir portu bloklayır; STP sönəndə yayım fırtınası", async () => {
    const {lab, e, pc, set} = await mk();
    for (const id of ["sw1", "sw2", "sw3"]) lab.add("sw-24g", {id, on: true});
    lab.connect("sw1:Gi0/23", "sw2:Gi0/23");
    lab.connect("sw2:Gi0/24", "sw3:Gi0/24");
    lab.connect("sw3:Gi0/23", "sw1:Gi0/24");
    pc("pc1", "10.0.0.1");
    pc("pc2", "10.0.0.2");
    lab.connect("pc1:eth0", "sw1:Gi0/1");
    lab.connect("pc2:eth0", "sw3:Gi0/1");
    assert.deepEqual(e.loops(), []);
    const blocked = ["sw1", "sw2", "sw3"].flatMap(id => e.stp(id).ports.filter(p => p.state === "BLK").map(p => `${id}:${p.port}`));
    assert.equal(blocked.length, 1, "üçbucaqda dəqiq bir port bloklanır");
    assert.equal(["sw1", "sw2", "sw3"].filter(id => e.stp(id).isRoot).length, 1);
    assert.equal(e.ping("pc1", "10.0.0.2").ok, true);
    assert.equal(lab.checks.run({type: "noloop"}).ok, true);
    set(() => { for (const id of ["sw1", "sw2", "sw3"]) lab.dev(id).cfg.stp = false; });
    const loops = e.loops();
    assert.equal(loops.length, 1);
    assert.deepEqual(loops[0].devices, ["sw1", "sw2", "sw3"]);
    const storm = e.ping("pc1", "10.0.0.2");
    assert.equal(storm.reason, "loop");
    assert.match(storm.detail, /fırtına/);
    assert.equal(lab.checks.run({type: "noloop"}).ok, false);
    set(() => { lab.dev("sw2").cfg.stp = true; });
    assert.deepEqual(e.loops(), [], "dövrədə bir STP-li kommutator kifayətdir");
    assert.equal(e.ping("pc1", "10.0.0.2").ok, true);
    // eyni kommutatorun iki portu arasında kabel
    set(() => { lab.dev("sw2").cfg.stp = false; });
    assert.equal(e.loops().length, 1);
});

test("IP telefon: səs VLAN-ı və arxasındakı kompüter", async () => {
    const {lab, e, pc, l2, set} = await mk();
    lab.add("sw-24p", {id: "sw1", on: true});
    set(() => { lab.dev("sw1").cfg.vlans[10] = {name: "DATA"}; lab.dev("sw1").cfg.vlans[50] = {name: "VOICE"}; });
    lab.add("phone-ip", {id: "ph1", on: true, ports: {lan: {l3: {ip: "10.0.50.11", mask: 24}}}});
    lab.add("pbx-50", {id: "pbx", on: true, ports: {lan: {l3: {ip: "10.0.50.2", mask: 24}}}});
    pc("pc1", "10.0.10.11");
    pc("pc2", "10.0.10.12");
    lab.connect("ph1:lan", "sw1:Gi0/1");
    lab.connect("pc1:eth0", "ph1:pc");
    lab.connect("pc2:eth0", "sw1:Gi0/2");
    lab.connect("pbx:lan", "sw1:Gi0/3");
    l2("sw1:Gi0/1", {vlan: 10, voice: 50});
    l2("sw1:Gi0/2", {vlan: 10});
    l2("sw1:Gi0/3", {vlan: 50});
    assert.equal(e.ping("pc1", "10.0.10.12").ok, true, "telefonun keçid portu data VLAN-ını ötürür");
    assert.equal(e.ping("ph1", "10.0.50.2").ok, true, "telefon səs VLAN-ında ATS-ə çatır");
    assert.equal(e.udp("ph1", "10.0.50.2", 5060).ok, true);
    assert.equal(e.ping("pc1", "10.0.50.2").ok, false);
    assert.ok(e.ping("pc1", "10.0.10.12").hops.some(h => h.dev === "ph1" && h.layer === 2));
    l2("sw1:Gi0/1", {voice: null});
    assert.equal(e.ping("ph1", "10.0.50.2").ok, false, "səs VLAN-ı olmadan telefon data VLAN-ına düşür");
});

test("hipervizor: vSwitch VM-ləri uplink ilə şəbəkəyə körpüləyir (port qrupu VLAN teqi)", async () => {
    const {lab, e, pc, l2, set} = await mk();
    lab.add("sw-24g", {id: "sw1", on: true});
    set(() => { lab.dev("sw1").cfg.vlans[20] = {name: "SRV"}; });
    const host = lab.add("srv-2u", {id: "hv1", on: true, ports: {eno1: {l3: {ip: "10.0.0.5", mask: 24}}}});
    set(() => {
        host.os = {state: "running", distro: "vhost"};
        host.cfg.vswitches = [{id: "vs0", name: "vSwitch0", uplinks: ["eno1"], groups: [{name: "Mgmt", vlan: 0}, {name: "Servers", vlan: 20}]}];
    });
    const vm = (id, addr, group) => {
        const d = lab.add("vm", {id, host: "hv1", ports: {eth0: {l3: {ip: addr, mask: 24}, vnet: {vswitch: "vs0", group}}}});
        set(() => { d.os.state = "running"; });
        return d;
    };
    vm("vm1", "10.0.20.11", "Servers");
    vm("vm2", "10.0.20.12", "Servers");
    vm("vm3", "10.0.0.13", "Mgmt");
    pc("pc20", "10.0.20.50");
    pc("pc1", "10.0.0.50");
    lab.connect("hv1:eno1", "sw1:Gi0/1");
    lab.connect("pc20:eth0", "sw1:Gi0/2");
    lab.connect("pc1:eth0", "sw1:Gi0/3");
    l2("sw1:Gi0/2", {vlan: 20});
    assert.equal(e.ping("vm1", "10.0.20.12").ok, true, "eyni port qrupundakı VM-lər host daxilində görüşür");
    assert.equal(e.ping("pc1", "10.0.0.5").ok, true, "hipervizorun idarəetmə ünvanı");
    assert.equal(e.ping("pc1", "10.0.0.13").ok, true, "teqsiz qrupdakı VM");
    const cut = e.ping("pc20", "10.0.20.11");
    assert.equal(cut.ok, false, "uplink access portdur — VLAN 20 teqi keçmir");
    l2("sw1:Gi0/1", {mode: "trunk", allowed: "all", native: 1});
    assert.equal(e.ping("pc20", "10.0.20.11").ok, true);
    assert.ok(e.ping("pc20", "10.0.20.11").hops.some(h => h.dev === "hv1" && /vSwitch0/.test(h.note)));
    assert.equal(e.ping("vm3", "10.0.0.50").ok, true);
    set(() => { lab.dev("vm1").os.state = "off"; });
    assert.equal(e.ping("pc20", "10.0.20.11").reason, "not-booted");
    set(() => { lab.dev("vm1").os.state = "running"; host.os.state = "off"; });
    assert.equal(e.ping("pc20", "10.0.20.11").ok, false, "hipervizor işləmirsə VM-lər də işləmir");
});

test("Wi-Fi: SSID + açar uyğun gələndə assosiasiya; SSID VLAN-ı", async () => {
    const {lab, e, pc, l2, set} = await mk();
    lab.add("sw-24p", {id: "sw1", on: true});
    set(() => { lab.dev("sw1").cfg.vlans[30] = {name: "GUEST"}; });
    lab.add("ap-ac", {id: "ap1", on: true, ports: {eth0: {l3: {ip: "10.0.0.3", mask: 24}}},
        cfg: {ssids: [{name: "WCU-Staff", vlan: 1, security: "wpa2", psk: "gizli12345", band: "5"}, {name: "WCU-Guest", vlan: 30, security: "open", psk: "", band: "2.4"}], nativeVlan: 1}});
    const lap = lab.add("laptop", {id: "lap1", on: true, ports: {wifi: {l3: {ip: "10.0.0.20", mask: 24}}}});
    const guest = lab.add("laptop", {id: "lap2", on: true, cfg: {wifi: {ssid: "WCU-Guest", psk: ""}}, ports: {wifi: {l3: {ip: "10.0.30.20", mask: 24}}}});
    pc("pc1", "10.0.0.10");
    pc("pc30", "10.0.30.10");
    lab.connect("ap1:eth0", "sw1:Gi0/1");
    lab.connect("pc1:eth0", "sw1:Gi0/2");
    lab.connect("pc30:eth0", "sw1:Gi0/3");
    l2("sw1:Gi0/3", {vlan: 30});
    assert.equal(e.wifiState("lap1").reason, "wifi-unset");
    const off = e.ping("lap1", "10.0.0.10");
    assert.equal(off.reason, "wifi-down");
    set(() => { lap.cfg.wifi = {ssid: "WCU-Staff", psk: "sehv"}; });
    assert.equal(e.wifiState("lap1").reason, "wifi-psk");
    set(() => { lap.cfg.wifi.psk = "gizli12345"; });
    assert.equal(e.wifiState("lap1").up, true);
    assert.equal(e.portState("lap1", "wifi").oper, "up");
    assert.equal(e.ping("lap1", "10.0.0.10").ok, true);
    assert.equal(e.ping("pc1", "10.0.0.20").ok, true);
    assert.ok(e.ping("lap1", "10.0.0.10").hops.some(h => h.dev === "ap1" && /Wi-Fi/.test(h.note)));
    assert.equal(e.ping("lap1", "10.0.0.3").ok, true, "AP-nin idarəetmə ünvanı");
    assert.deepEqual(e.wifiClients("ap1").map(c => c.dev).sort(), ["lap1", "lap2"]);
    assert.equal(e.ping("lap2", "10.0.30.10").ok, false, "qonaq SSID VLAN 30 teqlidir, AP portu isə access-dir");
    l2("sw1:Gi0/1", {mode: "trunk", allowed: "all", native: 1});
    assert.equal(e.ping("lap2", "10.0.30.10").ok, true);
    assert.equal(e.ping("lap1", "10.0.0.10").ok, true, "native VLAN teqsiz qalır");
    set(() => { lab.dev("ap1").power.on = false; });
    assert.equal(e.wifiState("lap1").reason, "wifi-no-ssid");
    void guest;
});
