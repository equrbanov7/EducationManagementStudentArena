"use strict";
// İT laboratoriyası — şəbəkə mühərriki: DHCP (birbaşa, relay, provayderdən), DNS, xidmətlər, host firewall, BMC,
// yoxlamalar (lab.checks), saxlama → bərpa eyniliyi, sürət.
const test = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

async function mk(world) {
    const {createLab} = await load("itlab/sim/lab.js");
    const {installNet} = await load("itlab/sim/engine.js");
    const lab = createLab(world ? {world} : undefined);
    installNet(lab);
    const set = fn => { fn(); lab.changed("test"); };
    const pc = (id, addr, gw = "", cfg = {}) => lab.add("pc", {id, on: true, cfg: {gateway: gw, ...cfg}, ports: {eth0: {l3: addr ? {ip: addr, mask: 24} : {dhcp: true}}}});
    const l2 = (end, patch) => set(() => Object.assign(lab.port(end).l2, patch));
    const rif = (end, addr, mask = 24) => set(() => { const p = lab.port(end); p.admin = true; Object.assign(p.l3, {ip: addr, mask}); });
    return {lab, e: lab.engine, set, pc, l2, rif};
}

const pool = (name, net, gateway, extra = {}) => ({name, net, mask: 24, gateway, dns: ["10.0.99.53"], excluded: [], options: {}, ...extra});

test("DHCP: birbaşa server — icarə, istisnalar, eyni MAC-a eyni ünvan, hovuzun tükənməsi", async () => {
    const {lab, e, set, pc, rif} = await mk();
    const r1 = lab.add("rt-4g", {id: "r1", on: true});
    lab.add("sw-24g", {id: "sw1", on: true});
    lab.connect("r1:Gi0/0", "sw1:Gi0/24");
    rif("r1:Gi0/0", "10.0.10.1");
    for (const n of [1, 2, 3]) { pc(`pc${n}`, ""); lab.connect(`pc${n}:eth0`, `sw1:Gi0/${n}`); }
    const none = e.dhcpRenew("pc1");
    assert.equal(none.ok, false);
    assert.equal(none.reason, "dhcp-no-server");
    assert.match(lab.port("pc1:eth0").l3.ip, /^169\.254\./, "APIPA ünvanı");
    assert.equal(lab.checks.run({type: "dhcp", dev: "pc1"}).ok, false);
    set(() => {
        r1.cfg.dhcp = {enabled: true, leases: {}, pools: [pool("LAN", "10.0.10.0", "10.0.10.1", {start: "10.0.10.10", end: "10.0.10.12", excluded: ["10.0.10.10"]})]};
    });
    const a = e.dhcpRenew("pc1");
    assert.equal(a.ok, true);
    assert.deepEqual(a.lease, {ip: "10.0.10.11", mask: 24, gateway: "10.0.10.1", dns: ["10.0.99.53"], options: {}});
    assert.deepEqual(lab.port("pc1:eth0").l3, {ip: "10.0.10.11", mask: 24, dhcp: true});
    assert.equal(lab.dev("pc1").cfg.gateway, "10.0.10.1");
    assert.deepEqual(lab.dev("pc1").cfg.dns, ["10.0.99.53"]);
    assert.equal(e.dhcpRenew("pc1").lease.ip, "10.0.10.11", "təkrar sorğuda eyni ünvan");
    assert.equal(e.dhcpRenew("pc2").lease.ip, "10.0.10.12");
    const full = e.dhcpRenew("pc3");
    assert.equal(full.reason, "dhcp-pool-empty");
    assert.deepEqual(e.leases("r1").map(l => l.ip), ["10.0.10.11", "10.0.10.12"]);
    assert.equal(lab.checks.run({type: "dhcp", dev: "pc1"}).ok, true);
    assert.equal(e.ping("pc1", "pc2").ok, true);
    assert.equal(e.dhcpRelease("pc2").ok, true);
    assert.equal(lab.port("pc2:eth0").l3.ip, "");
    assert.equal(e.dhcpRenew("pc3").lease.ip, "10.0.10.12");
    // zaman addımı ünvansız qalan müştəriyə özü ünvan alır
    set(() => { r1.cfg.dhcp.pools[0].end = "10.0.10.20"; });
    lab.tick(1);
    assert.equal(lab.port("pc2:eth0").l3.ip, "10.0.10.13");
});

test("DHCP: başqa şəbəkədəki server yalnız relay (ip helper-address) ilə çatır", async () => {
    const {lab, e, set, pc, l2, rif} = await mk();
    const core = lab.add("sw-l3-24x", {id: "core", on: true});
    set(() => {
        core.cfg.vlans[10] = {name: "USERS"};
        core.cfg.vlans[99] = {name: "SRV"};
        core.cfg.svis = {10: {ip: "10.0.10.1", mask: 24}, 99: {ip: "10.0.99.1", mask: 24}};
        core.cfg.ipRouting = true;
    });
    const srv = lab.add("srv-1u", {id: "srv1", on: true, cfg: {gateway: "10.0.99.1"}, ports: {eno1: {l3: {ip: "10.0.99.10", mask: 24}}}});
    set(() => {
        srv.os = {state: "running", distro: "linux"};
        srv.cfg.dhcp = {enabled: true, leases: {}, pools: [pool("SRV", "10.0.99.0", "10.0.99.1", {start: "10.0.99.100"}), pool("USERS", "10.0.10.0", "10.0.10.1", {start: "10.0.10.50"})]};
    });
    pc("pc1", "");
    lab.connect("pc1:eth0", "core:Gi0/1");
    lab.connect("srv1:eno1", "core:Gi0/24");
    l2("core:Gi0/1", {vlan: 10});
    l2("core:Gi0/24", {vlan: 99});
    const none = e.dhcpRenew("pc1");
    assert.equal(none.reason, "dhcp-no-server", "yayım başqa VLAN-a keçmir");
    set(() => { core.cfg.helpers = {Vlan10: "10.0.99.10"}; });
    const ok = e.dhcpRenew("pc1");
    assert.equal(ok.ok, true);
    assert.equal(ok.lease.ip, "10.0.10.50", "hovuz relay ünvanına (giaddr) görə seçilir");
    assert.equal(ok.relay, "core");
    assert.equal(ok.server, "srv1");
    assert.equal(e.ping("pc1", "10.0.99.10").ok, true);
    e.dhcpRelease("pc1");
    set(() => { srv.os.state = "off"; });
    const down = e.dhcpRenew("pc1");
    assert.equal(down.ok, false);
    assert.match(down.detail, /Relay/);
    set(() => { srv.os.state = "running"; srv.cfg.dhcp.pools.pop(); });
    assert.equal(e.dhcpRenew("pc1").reason, "dhcp-no-pool");
});

test("DHCP: marşrutlaşdırıcının WAN portu provayderdən ünvan alır", async () => {
    const {lab, e, set} = await mk();
    lab.add("isp", {id: "isp"});
    const r1 = lab.add("rt-edge", {id: "r1", on: true});
    lab.connect("r1:Gi0/0", "isp:Gi0/0");
    set(() => { const p = lab.port("r1:Gi0/0"); p.admin = true; p.l3.dhcp = true; });
    lab.tick(1);
    assert.equal(lab.port("r1:Gi0/0").l3.ip, "203.0.113.100");
    assert.equal(r1.cfg.gateway, "203.0.113.1");
    assert.equal(e.lookup("r1", "198.51.100.80").type, "D");
    assert.equal(e.ping("r1", "www.example.az").ok, true);
    // optik xətt: provayder tərəfdə SM modul var — müştəridə də LX + SM kabel lazımdır
    const fiber = lab.connect("r1:Gi0/2", "isp:Gi0/1", "fiber-mm").link;
    set(() => { const p = lab.port("r1:Gi0/2"); p.admin = true; p.sfp = "sfp-sx"; });
    assert.equal(e.linkState(fiber.id).up, false);
    set(() => { fiber.cable = "fiber-sm"; lab.port("r1:Gi0/2").sfp = "sfp-lx"; });
    assert.equal(e.linkState(fiber.id).up, true);
});

test("DNS: zona, NXDOMAIN, əlçatmaz server, yuxarı serverə ötürmə", async () => {
    const {lab, e, set, pc} = await mk();
    lab.add("sw-8", {id: "sw1", on: true});
    const dns = lab.add("srv-1u", {id: "dns1", on: true, ports: {eno1: {l3: {ip: "10.0.0.53", mask: 24}}}});
    set(() => {
        dns.os = {state: "running"};
        dns.cfg.dnsZone = {"intranet.wcu.local": "10.0.0.80", "www.wcu.local": {cname: "intranet.wcu.local"}};
        dns.services = [{name: "dns", proto: "udp", port: 53, up: true}];
    });
    pc("pc1", "10.0.0.10", "", {dns: ["10.0.0.99", "10.0.0.53"]});
    pc("web", "10.0.0.80");
    for (const [i, d] of ["pc1:eth0", "web:eth0", "dns1:eno1"].entries()) lab.connect(d, `sw1:Gi0/${i + 1}`);
    const ok = e.resolve("pc1", "Intranet.WCU.local");
    assert.deepEqual([ok.ok, ok.ip, ok.server], [true, "10.0.0.80", "10.0.0.53"]);
    assert.equal(e.resolve("pc1", "www.wcu.local").ip, "10.0.0.80", "CNAME");
    assert.equal(e.ping("pc1", "intranet.wcu.local").ok, true);
    const nx = e.resolve("pc1", "yoxdur.wcu.local");
    assert.equal(nx.reason, "dns-fail");
    assert.match(nx.detail, /NXDOMAIN/);
    assert.equal(lab.checks.run({type: "dns", from: "pc1", name: "intranet.wcu.local", expect: "10.0.0.80"}).ok, true);
    assert.equal(lab.checks.run({type: "dns", from: "pc1", name: "intranet.wcu.local", expect: "10.0.0.81"}).ok, false);
    set(() => { dns.services[0].up = false; });
    assert.match(e.resolve("pc1", "intranet.wcu.local").detail, /DNS xidməti işləmir/);
    set(() => { dns.services[0].up = true; lab.dev("pc1").cfg.dns = []; });
    assert.match(e.ping("pc1", "intranet.wcu.local").detail, /DNS server göstərilməyib/);
    set(() => { lab.dev("pc1").cfg.dns = ["10.0.0.99"]; });
    assert.match(e.resolve("pc1", "intranet.wcu.local").detail, /əlçatmazdır/);
    // yuxarı server (forwarder)
    const up = lab.add("srv-1u", {id: "dns2", on: true, ports: {eno1: {l3: {ip: "10.0.0.54", mask: 24}}}});
    set(() => {
        up.os = {state: "running"};
        up.cfg.dnsZone = {"portal.example.az": "198.51.100.81"};
        up.services = [{name: "dns", proto: "udp", port: 53, up: true}];
        dns.cfg.dnsForwarders = ["10.0.0.54"];
        lab.dev("pc1").cfg.dns = ["10.0.0.53"];
    });
    lab.connect("dns2:eno1", "sw1:Gi0/4");
    assert.equal(e.resolve("pc1", "portal.example.az").ip, "198.51.100.81");
});

test("xidmətlər: tcp/udp, dayandırılmış xidmət, bind, host firewall", async () => {
    const {lab, e, set, pc} = await mk();
    lab.add("sw-8", {id: "sw1", on: true});
    const srv = lab.add("srv-1u", {id: "srv1", on: true, ports: {eno1: {l3: {ip: "10.0.0.20", mask: 24}}, eno2: {l3: {ip: "10.0.1.20", mask: 24}}}});
    set(() => {
        srv.os = {state: "running"};
        srv.services = [{name: "ssh", proto: "tcp", port: 22, up: true}, {name: "nginx", proto: "tcp", port: 80, up: false},
            {name: "db", proto: "tcp", port: 5432, up: true, bind: "10.0.1.20"}, {name: "syslog", proto: "udp", port: 514, up: true}];
    });
    pc("pc1", "10.0.0.10");
    lab.connect("pc1:eth0", "sw1:Gi0/1");
    lab.connect("srv1:eno1", "sw1:Gi0/2");
    const ssh = e.tcp("pc1", "10.0.0.20", 22);
    assert.equal(ssh.ok, true);
    assert.equal(ssh.service.name, "ssh");
    assert.equal(ssh.target, "srv1");
    const web = e.tcp("pc1", "10.0.0.20", 80);
    assert.equal(web.reason, "service-down");
    assert.match(web.detail, /«nginx» xidməti.*dayandırılıb/);
    assert.match(e.tcp("pc1", "10.0.0.20", 8443).detail, /dinləyən xidmət yoxdur/);
    assert.equal(e.tcp("pc1", "10.0.0.20", 5432).reason, "service-down", "xidmət başqa ünvana bağlanıb (bind)");
    assert.equal(e.udp("pc1", "10.0.0.20", 514).ok, true);
    assert.equal(e.tcp("pc1", "10.0.0.20", 514).ok, false);
    set(() => { srv.cfg.hostFw = {enabled: true, allow: [{proto: "tcp", port: 22, from: "10.0.0.0/24"}]}; });
    assert.equal(e.tcp("pc1", "10.0.0.20", 22).ok, true);
    assert.equal(e.udp("pc1", "10.0.0.20", 514).reason, "host-fw");
    assert.equal(e.ping("pc1", "10.0.0.20").ok, true, "ICMP standart olaraq icazəlidir");
    assert.equal(e.ping("srv1", "10.0.0.10").ok, true, "çıxan bağlantının cavabı keçir");
    set(() => { srv.cfg.hostFw.allow[0].from = "10.9.9.0/24"; srv.cfg.hostFw.blockIcmp = true; });
    assert.equal(e.tcp("pc1", "10.0.0.20", 22).reason, "host-fw");
    assert.equal(e.ping("pc1", "10.0.0.20").reason, "host-fw");
    assert.equal(lab.checks.run({type: "tcp", from: "pc1", to: "10.0.0.20", port: 22}).ok, false);
});

test("BMC: server sönülü olsa da idarəetmə portu cavab verir; ƏS-siz server cavab vermir", async () => {
    const {lab, e, set, pc} = await mk();
    lab.add("sw-8", {id: "sw1", on: true});
    const srv = lab.add("srv-1u", {id: "srv1", ports: {eno1: {l3: {ip: "10.0.0.20", mask: 24}}}});
    set(() => { Object.assign(srv.hw.bmc, {ip: "10.0.0.120", mask: 24, gateway: "10.0.0.1"}); });
    pc("pc1", "10.0.0.10");
    lab.connect("pc1:eth0", "sw1:Gi0/1");
    lab.connect("srv1:eno1", "sw1:Gi0/2");
    lab.connect("srv1:bmc", "sw1:Gi0/3");
    assert.equal(srv.power.on, false);
    assert.equal(e.ping("pc1", "10.0.0.120").ok, true, "BMC növbətçi qidada işləyir");
    assert.equal(e.tcp("pc1", "10.0.0.120", 443).ok, true);
    assert.equal(e.tcp("pc1", "10.0.0.120", 443).targetNode, "srv1#bmc");
    assert.equal(e.ping("pc1", "10.0.0.20").reason, "power-off", "server sönülüdür");
    set(() => { srv.power.on = true; });
    assert.equal(e.ping("pc1", "10.0.0.20").reason, "not-booted", "ƏS quraşdırılmayıb");
    set(() => { srv.os = {state: "running"}; });
    assert.equal(e.ping("pc1", "10.0.0.20").ok, true);
    assert.equal(e.ping("srv1#bmc", "10.0.0.10").ok, true);
    assert.equal(e.interfaces("srv1").find(i => i.id === "bmc").ip, "10.0.0.120");
    set(() => { srv.power.fed = false; });
    assert.equal(e.ping("pc1", "10.0.0.120").ok, false, "qida tam kəsilibsə BMC də susur");
});

test("yoxlamalar: cfg / port / vlan / link və məntiqi birləşmələr", async () => {
    const {lab, set, pc, l2} = await mk();
    const sw = lab.add("sw-24g", {id: "sw1", on: true, name: "SW-A"});
    pc("pc1", "10.0.0.1");
    lab.connect("pc1:eth0", "sw1:Gi0/5");
    set(() => { sw.cfg.vlans[10] = {name: "Muhasibat"}; sw.cfg.hostname = "SW-MERKEZ"; });
    l2("sw1:Gi0/5", {vlan: 10});
    l2("sw1:Gi0/24", {mode: "trunk", allowed: [10, 20]});
    const run = c => lab.checks.run(c).ok;
    assert.ok(run({type: "cfg", dev: "sw1", path: "cfg.hostname", equals: "SW-MERKEZ"}));
    assert.ok(run({type: "cfg", dev: "sw1", path: "cfg.hostname", matches: "^sw-"}));
    assert.ok(run({type: "cfg", dev: "sw1", path: "cfg.vlans.10", exists: true}));
    assert.ok(!run({type: "cfg", dev: "sw1", path: "cfg.vlans.30", exists: true}));
    assert.ok(run({type: "cfg", dev: "pc1", path: "ports.eth0.l3.ip", equals: "10.0.0.1"}));
    assert.ok(run({type: "port", dev: "sw1", port: "Gi0/5", where: {"l2.mode": "access", "l2.vlan": 10}}));
    assert.ok(run({type: "port", dev: "sw1", port: "Gi0/24", where: {"l2.mode": "trunk", "l2.allowed": {includes: 20}}}));
    assert.ok(!run({type: "port", dev: "sw1", port: "Gi0/24", where: {"l2.allowed": {includes: 30}}}));
    assert.ok(run({type: "vlan", dev: "sw1", id: 10, name: "muhasibat"}));
    assert.ok(!run({type: "vlan", dev: "sw1", id: 10, name: "Kadrlar"}));
    assert.ok(run({type: "link", a: "pc1:eth0", b: "sw1:Gi0/5"}));
    assert.ok(run({type: "link", a: "sw1", b: "pc1", cable: "cat6"}));
    assert.ok(!run({type: "link", a: "sw1", b: "pc1", cable: "fiber-mm"}));
    assert.ok(run({type: "all", of: [{type: "vlan", dev: "sw1", id: 10}, {type: "not", of: {type: "ping", from: "pc1", to: "10.0.0.2"}}]}));
    let packets = 0;
    lab.on("packet", () => packets++);
    run({type: "ping", from: "pc1", to: "10.0.0.2"});
    assert.equal(packets, 0, "yoxlamalar animasiya hadisəsi yaymır");
    for (const type of ["ping", "tcp", "dns", "dhcp", "link", "cfg", "port", "vlan", "route", "noloop"]) assert.ok(lab.checks.types().includes(type), type);
});

/** Orta ölçülü şəbəkə: nüvə L3 kommutator + N giriş kommutatoru + hər birində kompüterlər + sərhəd + provayder. */
function campus(lab, set, access = 8, perSwitch = 6) {
    const core = lab.add("sw-l3-24x", {id: "core", on: true});
    const edge = lab.add("rt-edge", {id: "edge", on: true});
    lab.add("isp", {id: "isp"});
    set(() => { core.cfg.ipRouting = true; core.cfg.routes.push({net: "0.0.0.0", mask: 0, via: "10.255.0.2"}); });
    for (let s = 1; s <= access; s++) {
        const vlan = 10 * s, sw = lab.add("sw-24g", {id: `acc${s}`, on: true});
        set(() => {
            core.cfg.vlans[vlan] = {name: `V${vlan}`};
            sw.cfg.vlans[vlan] = {name: `V${vlan}`};
            core.cfg.svis[vlan] = {ip: `10.0.${vlan}.1`, mask: 24};
            Object.assign(lab.port(`core:Gi0/${s}`).l2, {mode: "trunk", allowed: [vlan]});
            Object.assign(lab.port(`acc${s}:Gi0/24`).l2, {mode: "trunk", allowed: "all"});
        });
        lab.connect(`core:Gi0/${s}`, `acc${s}:Gi0/24`);
        for (let p = 1; p <= perSwitch; p++) {
            lab.add("pc", {id: `pc${s}_${p}`, on: true, cfg: {gateway: `10.0.${vlan}.1`, dns: ["198.51.100.53"]}, ports: {eth0: {l3: {ip: `10.0.${vlan}.${10 + p}`, mask: 24}}}});
            lab.connect(`pc${s}_${p}:eth0`, `acc${s}:Gi0/${p}`);
            set(() => { lab.port(`acc${s}:Gi0/${p}`).l2.vlan = vlan; });
        }
    }
    lab.connect("core:Gi0/24", "edge:Gi0/1");
    lab.connect("edge:Gi0/0", "isp:Gi0/0");
    set(() => {
        core.cfg.vlans[999] = {name: "TRANSIT"};
        core.cfg.svis[999] = {ip: "10.255.0.1", mask: 30};
        lab.port("core:Gi0/24").l2.vlan = 999;
        Object.assign(lab.port("edge:Gi0/1"), {admin: true});
        Object.assign(lab.port("edge:Gi0/1").l3, {ip: "10.255.0.2", mask: 30});
        Object.assign(lab.port("edge:Gi0/0"), {admin: true});
        Object.assign(lab.port("edge:Gi0/0").l3, {ip: "203.0.113.2", mask: 24});
        edge.cfg.routes.push({net: "0.0.0.0", mask: 0, via: "203.0.113.1"}, {net: "10.0.0.0", mask: 16, via: "10.255.0.1"});
        edge.cfg.nat = {inside: ["Gi0/1"], outside: ["Gi0/0"], overload: {acl: "any", outIf: "Gi0/0"}, static: []};
    });
}

test("saxlama → bərpa: eyni dünya eyni nəticələri verir", async () => {
    const a = await mk();
    campus(a.lab, a.set, 3, 3);
    const probe = e => ({
        p1: e.ping("pc1_1", "10.0.30.12"), p2: e.ping("pc2_3", "www.example.az"), p3: e.ping("pc1_1", "10.0.77.7"),
        t: e.traceroute("pc3_1", "198.51.100.80"), tcp: e.tcp("pc1_2", "portal.example.az", 443), mac: e.macTable("core"), arp: e.arpTable("core"),
        rt: e.routeTable("edge"), ifs: e.interfaces("core"), stp: e.stp("acc1"), loops: e.loops(), nb: e.neighbors("core"),
    });
    const before = probe(a.e);
    assert.equal(before.p1.ok, true);
    assert.equal(before.p2.ok, true);
    assert.equal(before.tcp.ok, true);
    assert.equal(before.p3.ok, false);
    const json = JSON.parse(JSON.stringify(a.lab.save()));
    assert.ok(!JSON.stringify(json).includes('"_'), "keş açarları saxlanmır");
    const {hydrate} = await load("itlab/sim/world.js");
    const b = await mk(hydrate(json));
    assert.deepEqual(probe(b.e), before);
    const c = await mk();
    assert.equal(c.lab.load(json), true);
    assert.deepEqual(probe(c.e), before);
});

test("sürət: 60+ cihazlı dünyada ping < 5 ms (keşlə), dəyişiklikdən sonra yenidən hesablama sürətlidir", async () => {
    const {lab, e, set} = await mk();
    campus(lab, set, 8, 7);
    assert.ok(Object.keys(lab.world.devices).length >= 60);
    assert.equal(e.ping("pc1_1", "10.0.80.17", {quiet: true}).ok, true);
    assert.equal(e.ping("pc8_7", "198.51.100.80", {quiet: true}).ok, true);
    const pairs = [["pc1_1", "10.0.80.17"], ["pc2_2", "10.0.30.11"], ["pc8_7", "198.51.100.80"], ["pc4_4", "10.0.40.15"], ["pc5_1", "www.example.az"]];
    let t0 = process.hrtime.bigint();
    const rounds = 200;
    for (let i = 0; i < rounds; i++) assert.equal(e.ping(...pairs[i % pairs.length], {quiet: true}).ok, true);
    const warm = Number(process.hrtime.bigint() - t0) / 1e6 / rounds;
    t0 = process.hrtime.bigint();
    const cold = 30;
    for (let i = 0; i < cold; i++) { lab.changed("test"); assert.equal(e.ping(...pairs[i % pairs.length], {quiet: true}).ok, true); }
    const coldMs = Number(process.hrtime.bigint() - t0) / 1e6 / cold;
    if (process.env.ITLAB_PERF) console.log(`ping: isti ${warm.toFixed(3)} ms, soyuq ${coldMs.toFixed(3)} ms`);
    assert.ok(warm < 5, `isti ping ${warm.toFixed(3)} ms`);
    assert.ok(coldMs < 25, `soyuq (keşsiz) ping ${coldMs.toFixed(3)} ms`);
    t0 = process.hrtime.bigint();
    lab.changed("test");
    assert.ok(e.macTable("core").length >= 56);
    assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 200, "MAC cədvəli");
});
