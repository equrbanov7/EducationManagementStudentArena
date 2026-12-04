"use strict";
// İT laboratoriyası — şəbəkə mühərriki, ssenari müəlliflərinin tapdığı hallar:
//   1) NAT ünvanları üçün proxy-ARP   2) VLAN dəyişəndə / link düşüb-qalxanda köhnə DHCP icarəsi
//   3) Wi-Fi müştəri izolyasiyasının öz səbəb kodu   4) DAC kabel dolu SFP+ yuvasında
//   5) düşüb-qalxan linkin jurnal sətirləri və interfeys xəta sayğacları
const test = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

async function full() {
    const {createFullLab} = await load("itlab/sim/index.js");
    const lab = createFullLab();
    const set = fn => { fn(); lab.changed("test"); };
    return {lab, e: lab.engine, set};
}

async function bare() {
    const {createLab} = await load("itlab/sim/lab.js");
    const {installNet} = await load("itlab/sim/engine.js");
    const lab = createLab();
    installNet(lab);
    const set = fn => { fn(); lab.changed("test"); };
    return {lab, e: lab.engine, set};
}

test("NAT proxy-ARP: provayder statik NAT / port yönləndirmə ünvanını firewall-da tapır", async () => {
    const {lab, e, set} = await full();
    lab.add("isp", {id: "isp1"});
    const fw = lab.add("fw-200", {id: "fw1", on: true});
    const web = lab.add("pc", {id: "web", on: true, cfg: {gateway: "172.16.50.1"}, ports: {eth0: {l3: {ip: "172.16.50.10", mask: 24}}}});
    web.services.push({name: "http", proto: "tcp", port: 80, up: true});
    lab.connect("fw1:Gi0/0", "isp1:Gi0/0");
    lab.connect("fw1:Gi0/2", "web:eth0");
    lab.run("fw1", ["enable", "conf t", "int gi0/0", "ip address 203.0.113.2 255.255.255.0", "ip nat outside", "no shutdown",
        "int gi0/2", "ip address 172.16.50.1 255.255.255.0", "ip nat inside", "no shutdown", "exit",
        "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "end"]);
    set(() => {
        fw.cfg.zones = {wan: ["Gi0/0"], dmz: ["Gi0/2"]};
        fw.cfg.policies = [{from: "wan", to: "dmz", action: "permit", proto: "tcp", port: 80}, {from: "dmz", to: "wan", action: "permit", proto: "any"}];
    });
    const check = {type: "tcp", from: "isp1", to: "203.0.113.10", port: 80};
    const before = lab.checks.run(check);
    assert.equal(before.ok, false);
    assert.equal(before.reason, "arp-fail", "NAT qaydası yoxdur — ünvan heç kimdə deyil");

    lab.run("fw1", ["conf t", "ip nat inside source static 172.16.50.10 203.0.113.10", "end"]);
    const ok = lab.checks.run(check);
    assert.equal(ok.ok, true, ok.detail);
    const trace = e.tcp("isp1", "203.0.113.10", 80, {quiet: true});
    assert.deepEqual(trace.hops.filter(h => h.layer === 3).map(h => `${h.dev}:${h.action}`), ["isp1:forward", "fw1:nat", "fw1:route", "web:deliver"]);
    assert.equal(lab.checks.run({type: "ping", from: "isp1", to: "203.0.113.10"}).reason, "fw-deny", "ARP işləyir — indi siyasət qərar verir");
    assert.equal(lab.checks.run({type: "ping", from: "web", to: "198.51.100.1"}).ok, true, "1:1 NAT-ın cavabı da geri qayıdır");
    assert.equal(lab.checks.run({type: "ping", from: "isp1", to: "203.0.113.77"}).reason, "arp-fail", "NAT-da olmayan ünvana cavab verilmir");

    // port yönləndirmə, interfeysinkindən fərqli xarici ünvanla
    set(() => { fw.cfg.nat.static = [{proto: "tcp", insideIp: "172.16.50.10", insidePort: 80, outsideIp: "203.0.113.11", outsidePort: 8080}]; });
    assert.equal(lab.checks.run({type: "tcp", from: "isp1", to: "203.0.113.11", port: 8080}).ok, true);
    assert.equal(lab.checks.run(check).reason, "arp-fail", "köhnə 1:1 ünvanı artıq elan olunmur");
    // xarici interfeysin şəbəkəsində olmayan ünvan ARP ilə elan olunmur — ona marşrut lazımdır
    set(() => { fw.cfg.nat.static = [{proto: "ip", insideIp: "172.16.50.10", outsideIp: "198.18.0.10"}]; });
    assert.equal(lab.checks.run({type: "tcp", from: "isp1", to: "198.18.0.10", port: 80}).ok, false);
    // ssenarinin köhnə həlli (provayderdə marşrut) işləməyə davam edir
    set(() => {
        fw.cfg.nat.static = [{proto: "ip", insideIp: "172.16.50.10", outsideIp: "203.0.113.10"}];
        fw.cfg.nat.outside = [];
    });
    assert.equal(lab.checks.run(check).ok, false, "xarici interfeys işarələnməyib → proxy-ARP də yoxdur");
    set(() => {
        fw.cfg.nat.outside = ["Gi0/0"];
        lab.dev("isp1").cfg.routes.push({net: "203.0.113.8", mask: 29, via: "203.0.113.2"});
    });
    assert.equal(lab.checks.run(check).ok, true);
    assert.equal(e.lookup("isp1", "203.0.113.10").via, "203.0.113.2");
});

async function voiceLab() {
    const ctx = await full(), {lab} = ctx;
    lab.add("rt-4g", {id: "r1", on: true});
    lab.add("sw-24p", {id: "sw1", on: true});
    lab.add("phone-ip", {id: "ph1", on: true});
    lab.add("pc", {id: "pc1", on: true, ports: {eth0: {l3: {dhcp: true}}}});
    lab.connect("r1:Gi0/0", "sw1:Gi0/24");
    lab.connect("ph1:lan", "sw1:Gi0/5");
    lab.connect("pc1:eth0", "ph1:pc");
    lab.run("r1", ["enable", "conf t", "int gi0/0", "no shutdown",
        "int gi0/0.10", "encapsulation dot1q 10", "ip address 10.0.10.1 255.255.255.0",
        "int gi0/0.20", "encapsulation dot1q 20", "ip address 10.0.20.1 255.255.255.0", "exit",
        "ip dhcp pool DATA", "network 10.0.10.0 255.255.255.0", "default-router 10.0.10.1", "exit",
        "ip dhcp pool VOICE", "network 10.0.20.0 255.255.255.0", "default-router 10.0.20.1", "end"]);
    lab.run("sw1", ["enable", "conf t", "vlan 10", "vlan 20", "vlan 30", "exit", "int gi0/24", "switchport mode trunk",
        "int gi0/5", "switchport mode access", "switchport access vlan 10", "end"]);
    const ip = end => lab.port(end).l3.ip;
    return {...ctx, ip};
}

test("DHCP: access portunun VLAN-ı / səs VLAN-ı dəyişəndə müştərilər icarəni özləri yeniləyir", async () => {
    const {lab, ip} = await voiceLab();
    lab.tick(1);
    assert.match(ip("ph1:lan"), /^10\.0\.10\./, "səs VLAN-ı yoxdur — telefon data VLAN-ından ünvan alır");
    assert.match(ip("pc1:eth0"), /^10\.0\.10\./);
    const pcBefore = ip("pc1:eth0");

    // ssenari müəlliflərinin halı: səs VLAN-ı + portun söndürülüb-yandırılması, tick yoxdur — növbəti yoxlama yeniləyir
    lab.run("sw1", ["conf t", "int gi0/5", "switchport voice vlan 20", "shutdown", "no shutdown", "end"]);
    const lease = lab.checks.run({type: "dhcp", dev: "ph1"});
    assert.equal(lease.ok, true, lease.detail);
    assert.match(ip("ph1:lan"), /^10\.0\.20\./, "telefon səs VLAN-ında yenidən DHCP etdi");
    assert.equal(lab.dev("ph1").cfg.gateway, "10.0.20.1");
    assert.equal(ip("pc1:eth0"), pcBefore, "telefonun arxasındakı kompüter data VLAN-ında qalır, ünvanı dəyişmir");
    assert.equal(lab.checks.run({type: "ping", from: "ph1", to: "10.0.20.1"}).ok, true);
    const leases = lab.engine.leases("r1");
    assert.deepEqual(leases.map(l => l.pool).sort(), ["DATA", "VOICE"], "telefonun köhnə DATA icarəsi qalmayıb");

    // DHCP-siz VLAN: köhnə icarə etibarsızdır (ünvan silinir), VLAN qayıdanda yenidən alınır
    lab.run("sw1", ["conf t", "int gi0/5", "switchport access vlan 30", "end"]);
    lab.tick(1);
    assert.equal(ip("pc1:eth0"), "", "VLAN 30-da server yoxdur — köhnə ünvan qalmır");
    assert.equal(lab.dev("pc1").cfg.gateway, "");
    assert.match(ip("ph1:lan"), /^10\.0\.20\./, "telefon səs VLAN-ındadır — ona təsir etmir");
    assert.equal(lab.checks.run({type: "dhcp", dev: "pc1"}).ok, false);
    lab.run("sw1", ["conf t", "int gi0/5", "switchport access vlan 10", "end"]);
    assert.equal(lab.checks.run({type: "ping", from: "pc1", to: "10.0.10.1"}).ok, true, "ping yoxlaması icarəni yeniləyib");
    assert.equal(ip("pc1:eth0"), pcBefore, "serverdəki qeyd qalıb — müştəri əvvəlki ünvanını geri alır");
});

test("DHCP: link düşüb-qalxanda eyni VLAN-da ünvan saxlanır; kabel başqa VLAN-a taxılanda dəyişir", async () => {
    const {lab, ip} = await voiceLab();
    lab.add("pc", {id: "pc2", on: true, ports: {eth0: {l3: {dhcp: true}}}});
    const first = lab.connect("pc2:eth0", "sw1:Gi0/6").link.id;
    lab.run("sw1", ["conf t", "int gi0/6", "switchport access vlan 10", "int gi0/7", "switchport access vlan 20", "end"]);
    lab.tick(1);
    const before = ip("pc2:eth0");
    assert.match(before, /^10\.0\.10\./);
    let changes = 0;
    lab.on("change", evt => { if (evt.kind === "dhcp") changes++; });
    lab.run("sw1", ["conf t", "int gi0/6", "shutdown", "end"]);
    lab.tick(1);
    assert.equal(ip("pc2:eth0"), before, "link yoxdur — ünvan hələ silinmir");
    lab.run("sw1", ["conf t", "int gi0/6", "no shutdown", "end"]);
    lab.tick(1);
    assert.equal(ip("pc2:eth0"), before, "eyni VLAN → eyni icarə");
    assert.equal(changes, 0, "heç nə dəyişməyibsə «dhcp» hadisəsi yayılmır");
    // link qalxanda müştəri hələ yüklənirsə icarə silinmir — hazır olanda yenilənir
    const os = lab.dev("pc2").os;
    lab.run("sw1", ["conf t", "int gi0/6", "shutdown", "end"]);
    lab.tick(1);
    os.state = "booting";
    lab.run("sw1", ["conf t", "int gi0/6", "no shutdown", "end"]);
    lab.tick(1);
    assert.equal(ip("pc2:eth0"), before);
    os.state = "running";
    lab.changed("os", {dev: "pc2"});
    lab.tick(1);
    assert.equal(ip("pc2:eth0"), before);
    assert.equal(lab.checks.run({type: "dhcp", dev: "pc2"}).ok, true);
    // kabel çıxarılıb səs VLAN-ındakı porta taxılır
    lab.disconnect(first);
    lab.connect("pc2:eth0", "sw1:Gi0/7");
    lab.tick(1);
    assert.match(ip("pc2:eth0"), /^10\.0\.20\./);
    assert.equal(lab.dev("pc2").cfg.gateway, "10.0.20.1");
    // statik ünvanlı host heç vaxt toxunulmur
    lab.add("pc", {id: "pc3", on: true, ports: {eth0: {l3: {ip: "10.0.10.50", mask: 24}}}});
    lab.connect("pc3:eth0", "sw1:Gi0/8");
    lab.run("sw1", ["conf t", "int gi0/8", "switchport access vlan 10", "end"]);
    lab.tick(1);
    lab.run("sw1", ["conf t", "int gi0/8", "switchport access vlan 30", "end"]);
    lab.tick(1);
    assert.equal(ip("pc3:eth0"), "10.0.10.50");
    // saxlanmış dünya: izlər yaddaşdadır (dünyaya yazılmır), yükləmədən sonra da icarələr yerində qalır
    const saved = JSON.stringify(lab.save());
    assert.doesNotMatch(saved, /"_|dhcpPrint/);
    assert.equal(lab.load(JSON.parse(saved)), true);
    lab.tick(1);
    assert.match(ip("pc2:eth0"), /^10\.0\.20\./);
});

test("Wi-Fi: müştəri izolyasiyası ayrıca səbəb kodu və izah verir («fərqli VLAN» yox)", async () => {
    const {lab, e, set} = await bare();
    lab.add("rt-4g", {id: "r1", on: true});
    lab.add("ap-ac", {id: "ap1", on: true, cfg: {hostname: "AP-Qonaq", ssids: [{name: "Qonaq", vlan: 1, security: "open", isolate: true}]}});
    lab.connect("r1:Gi0/0", "ap1:eth0");
    set(() => { const p = lab.port("r1:Gi0/0"); p.admin = true; Object.assign(p.l3, {ip: "10.9.0.1", mask: 24}); });
    for (const n of [1, 2]) {
        lab.add("laptop", {id: `nb${n}`, on: true, cfg: {gateway: "10.9.0.1", wifi: {ssid: "Qonaq"}}, ports: {wifi: {l3: {ip: `10.9.0.1${n}`, mask: 24}}}});
    }
    assert.equal(e.wifiState("nb1").up, true);
    assert.equal(e.ping("nb1", "10.9.0.1").ok, true, "şlüzə çıxış var");
    const r = e.ping("nb1", "10.9.0.12");
    assert.equal(r.ok, false);
    assert.equal(r.reason, "wifi-isolated");
    assert.equal(e.REASONS["wifi-isolated"], "Qonaq şəbəkəsində müştəri izolyasiyası");
    assert.match(r.detail, /«Qonaq»/);
    assert.match(r.detail, /AP-Qonaq/);
    assert.match(r.detail, /izolyasiya/);
    assert.doesNotMatch(r.detail, /VLAN/);
    assert.equal(r.hops[r.hops.length - 1].action, "arp");
    assert.equal(lab.checks.run({type: "ping", from: "nb2", to: "nb1"}).reason, "wifi-isolated");
    set(() => { lab.dev("ap1").cfg.ssids[0].isolate = false; });
    assert.equal(e.ping("nb1", "10.9.0.12").ok, true);
});

test("L1: DAC kabel SFP modulu qalmış yuvada link vermir (yuva boş olmalıdır)", async () => {
    const {lab, e, set} = await bare();
    lab.add("sw-l3-24x", {id: "core", on: true});
    lab.add("srv-2u", {id: "srv", on: true});
    set(() => { lab.port("core:Te0/4").sfp = "sfpp-sr"; });
    const link = lab.connect("core:Te0/4", "srv:ens1f1", "dac").link.id;
    const st = e.linkState(link);
    assert.equal(st.up, false);
    assert.equal(st.reason, "cage-occupied");
    assert.equal(st.at, "core:Te0/4", "problemli uc göstərilir");
    assert.match(st.detail, /SFP modulu qalıb — modulu çıxarın \(yuva boş olmalıdır\)/);
    assert.equal(e.portState("srv", "ens1f1").up, false);
    assert.equal(e.portState("core", "Te0/4").oper, "down");
    assert.ok(e.REASONS["cage-occupied"]);
    assert.equal(lab.checks.run({type: "link", a: "core:Te0/4", b: "srv:ens1f1"}).ok, false);
    set(() => { lab.port("core:Te0/4").sfp = null; });
    const fixed = e.linkState(link);
    assert.equal(fixed.up, true);
    assert.equal(fixed.speed, 10000);
});

test("L1: düşüb-qalxan link — jurnal sətirləri (show logging) və xəta sayğacları (show interfaces)", async () => {
    const {lab, e} = await full();
    lab.add("sw-24g", {id: "sw1", on: true});
    lab.add("sw-24g", {id: "sw2", on: true});
    lab.add("pc", {id: "pc1", on: true, ports: {eth0: {l3: {ip: "10.0.0.5", mask: 24}}}});
    const link = lab.connect("pc1:eth0", "sw1:Gi0/1").link.id;
    lab.connect("sw1:Gi0/24", "sw2:Gi0/24");
    lab.run("sw1", ["enable"]);
    assert.deepEqual(e.counters("sw1", "Gi0/1"), {crc: 0, input: 0, resets: 0, flaps: 0});
    const clean = lab.run("sw1", ["show interfaces gi0/1"])[0];
    assert.match(clean, /\n {5}0 input errors, 0 CRC/);
    assert.match(clean, /1 interface resets/);

    lab.physical.fault({type: "loose", link});
    const seen = [];
    for (let i = 0; i < 20; i++) { lab.tick(1); seen.push(e.linkState(link).up ? 1 : 0); }     // əmrlər arasında: konsola toxunulmur
    assert.ok(seen.includes(0) && seen.includes(1), "link həm düşür, həm qalxır");
    assert.equal(e.linkState(link).up, true, "hazırda link yuxarıdır");
    const buf = lab.nos.logBuffer("sw1");
    const downs = buf.filter(l => /%LINK-3-UPDOWN: Interface GigabitEthernet0\/1, changed state to down/.test(l));
    const ups = buf.filter(l => /%LINK-3-UPDOWN: Interface GigabitEthernet0\/1, changed state to up/.test(l));
    assert.ok(downs.length >= 2 && ups.length >= 2, buf.join("\n"));
    assert.ok(buf.some(l => /%LINEPROTO-5-UPDOWN: Line protocol on Interface GigabitEthernet0\/1, changed state to up/.test(l)));
    assert.equal(new Set(buf.map(l => l.slice(0, 20))).size > 2, true, "sətirlərin öz vaxtı var (hadisə anında yazılıb)");
    assert.match(lab.run("sw1", ["show logging"])[0], /Log Buffer[\s\S]*GigabitEthernet0\/1, changed state to down[\s\S]*changed state to up/);

    const c = e.counters("sw1", "Gi0/1");
    assert.ok(c.crc > 0 && c.input >= c.crc && c.flaps >= 2 && c.resets >= 2, JSON.stringify(c));
    assert.ok(e.counters("pc1", "eth0").crc > 0, "kabelin o biri ucunda da xətalar");
    assert.deepEqual(e.counters("sw1", "Gi0/24"), {crc: 0, input: 0, resets: 0, flaps: 0}, "sağlam link təmizdir");
    const show = lab.run("sw1", ["show interfaces gi0/1"])[0];
    assert.match(show, /GigabitEthernet0\/1 is up, line protocol is up/);
    assert.match(show, new RegExp(`\\n {5}${c.crc} input errors, ${c.crc} CRC`));
    assert.match(show, new RegExp(`${1 + c.resets} interface resets`));
    assert.match(lab.run("sw1", ["show interfaces gi0/24"])[0], /\n {5}0 input errors, 0 CRC/);
    // konsolu heç açılmamış kommutator da ilk flap-dan sonra jurnal yazır
    const l2 = lab.port("sw1:Gi0/24").link;
    lab.physical.fault({type: "loose", link: l2});
    for (let i = 0; i < 20; i++) lab.tick(1);
    assert.ok(lab.nos.logBuffer("sw2").some(l => /GigabitEthernet0\/24, changed state to (down|up)/.test(l)));

    // kabel möhkəm taxılandan sonra flap dayanır, sayğac isə problemi göstərməyə davam edir
    lab.physical.reseat(link);
    const kept = e.counters("sw1", "Gi0/1");
    const n = lab.nos.logBuffer("sw1").length;
    for (let i = 0; i < 20; i++) lab.tick(1);
    assert.deepEqual(e.counters("sw1", "Gi0/1"), kept);
    assert.equal(lab.nos.logBuffer("sw1").filter(l => /GigabitEthernet0\/1,/.test(l)).length, lab.nos.logBuffer("sw1").slice(0, n).filter(l => /GigabitEthernet0\/1,/.test(l)).length);
    e.clearCounters("sw1");
    assert.deepEqual(e.counters("sw1", "Gi0/1"), {crc: 0, input: 0, resets: 0, flaps: 0});
    assert.ok(e.counters("pc1", "eth0").crc > 0, "yalnız göstərilən cihazın sayğacları sıfırlanır");
});
