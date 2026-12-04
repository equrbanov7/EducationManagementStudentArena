"use strict";
// İT laboratoriyası — NOS CLI + real şəbəkə mühərriki (NET: sim/engine.js) inteqrasiyası:
// yalnız CLI əmrləri ilə qurulan «router-on-a-stick» şəbəkəsi işləyir və «show» əmrləri mühərrikin cədvəllərini göstərir.
// Mühərrik modulu yüklənmirsə (başqa agentin faylı yarımçıqdır) testlər ötürülür.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

let mods = null;

before(async () => {
    try {
        mods = {lab: await load("itlab/sim/lab.js"), net: await load("itlab/sim/engine.js"), cli: await load("itlab/sim/cli/index.js")};
    } catch (err) {
        console.error("NET mühərriki yüklənmədi — inteqrasiya testləri ötürülür:", err.message);
        mods = null;
    }
});

function build() {
    const lab = mods.lab.createLab();
    mods.net.install(lab);
    mods.cli.install(lab);
    lab.add("sw-24g", {id: "sw1", name: "SW1", on: true});
    lab.add("sw-24g", {id: "sw2", name: "SW2", on: true});
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    lab.add("pc", {id: "pc1", name: "PC1", on: true, ports: {eth0: {l3: {ip: "192.168.10.11", mask: 24}}}, cfg: {gateway: "192.168.10.1"}});
    lab.add("pc", {id: "pc2", name: "PC2", on: true, ports: {eth0: {l3: {ip: "192.168.20.11", mask: 24}}}, cfg: {gateway: "192.168.20.1"}});
    lab.add("pc", {id: "pc3", name: "PC3", on: true, ports: {eth0: {l3: {ip: "", mask: 0, dhcp: true}}}});
    lab.connect("sw1:Gi0/24", "r1:Gi0/1");
    lab.connect("sw1:Gi0/1", "pc1:eth0");
    lab.connect("sw1:Gi0/2", "pc2:eth0");
    lab.connect("sw1:Gi0/3", "pc3:eth0");
    lab.connect("sw1:Gi0/23", "sw2:Gi0/23");
    lab.connect("sw1:Gi0/22", "sw2:Gi0/22");
    return lab;
}

const SW1 = ["enable", "conf t", "vlan 10", "name MUHASIBAT", "vlan 20", "name SATIS",
    "interface gi0/1", "switchport access vlan 10", "interface gi0/2", "switchport access vlan 20", "interface gi0/3", "switchport access vlan 10",
    "interface gi0/24", "switchport mode trunk", "interface vlan 10", "ip address 192.168.10.2 255.255.255.0", "exit",
    "ip default-gateway 192.168.10.1", "enable secret Lab-2026", "line vty 0 4", "password vty-pass", "login", "end"];
const R1 = ["enable", "conf t", "interface gi0/1", "no shutdown",
    "interface gi0/1.10", "encapsulation dot1q 10", "ip address 192.168.10.1 255.255.255.0",
    "interface gi0/1.20", "encapsulation dot1q 20", "ip address 192.168.20.1 255.255.255.0", "exit",
    "ip dhcp excluded-address 192.168.10.1 192.168.10.99", "ip dhcp pool LAN10", "network 192.168.10.0 255.255.255.0",
    "default-router 192.168.10.1", "dns-server 198.51.100.53", "end"];
const run = (lab, dev, lines) => lab.run(dev, lines).join("\n");

test("router-on-a-stick built only with CLI commands forwards between VLANs", async t => {
    if (!mods) return t.skip("NET mühərriki yoxdur");
    const lab = build();
    assert.equal(lab.engine.ping("pc1", "192.168.20.11").ok, false, "konfiqurasiyadan əvvəl VLAN-lar arası əlaqə yoxdur");
    lab.run("sw1", SW1);
    lab.run("r1", R1);
    assert.equal(lab.engine.ping("pc1", "192.168.20.11").ok, true);
    assert.equal(lab.engine.ping("pc2", "192.168.10.2").ok, true, "kommutatorun idarəetmə SVI-si şlüz vasitəsilə əlçatandır");
    assert.match(run(lab, "r1", "ping 192.168.20.11"), /\n!!!!!\nSuccess rate is 100 percent \(5\/5\), round-trip min\/avg\/max = \d+\/\d+\/\d+ ms$/);
    assert.match(run(lab, "r1", "ping 10.9.9.9"), /\nU\.U\.U\nSuccess rate is 0 percent \(0\/5\)$/);
    assert.match(run(lab, "r1", "traceroute 192.168.20.11"), /Tracing the route to 192\.168\.20\.11\n\n {2}1 192\.168\.20\.11 \d+ msec/);
    // trunk-dan VLAN 20 çıxarılır → ping kəsilir, CLI-də nöqtələr
    lab.run("sw1", ["conf t", "interface gi0/24", "switchport trunk allowed vlan 10", "end"]);
    assert.equal(lab.engine.ping("pc1", "192.168.20.11").ok, false);
    assert.match(run(lab, "r1", "ping 192.168.20.11"), /\n\.\.\.\.\.\nSuccess rate is 0 percent \(0\/5\)$/);
    lab.run("sw1", ["conf t", "interface gi0/24", "switchport trunk allowed vlan add 20", "end"]);
    assert.equal(lab.engine.ping("pc1", "192.168.20.11").ok, true);
    // ACL: VLAN 10-dan PC2-yə ICMP qadağan
    lab.run("r1", ["conf t", "access-list 101 deny icmp any host 192.168.20.11", "access-list 101 permit ip any any",
        "interface gi0/1.10", "ip access-group 101 in", "end"]);
    const blocked = lab.engine.ping("pc1", "192.168.20.11");
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, "acl-deny");
    lab.run("r1", ["conf t", "interface gi0/1.10", "no ip access-group 101 in", "end"]);
    assert.equal(lab.engine.ping("pc1", "192.168.20.11").ok, true);
});

test("show commands display the engine tables: routes, ARP, MAC, STP roles, neighbours, DHCP bindings", async t => {
    if (!mods) return t.skip("NET mühərriki yoxdur");
    const lab = build();
    lab.run("sw1", SW1);
    lab.run("r1", R1);
    lab.run("sw2", ["enable"]);
    const route = run(lab, "r1", "show ip route");
    assert.match(route, /C {8}192\.168\.10\.0\/24 is directly connected, GigabitEthernet0\/1\.10/);
    assert.match(route, /L {8}192\.168\.20\.1\/32 is directly connected, GigabitEthernet0\/1\.20/);
    const arp = run(lab, "r1", "show arp");
    assert.match(arp, /Internet {2}192\.168\.10\.1 {12}- {3}[0-9a-f.]{14} {2}ARPA {3}GigabitEthernet0\/1\.10/);
    assert.match(arp, /Internet {2}192\.168\.10\.11\s+0 {3}[0-9a-f.]{14} {2}ARPA {3}GigabitEthernet0\/1\.10/);
    const mac = run(lab, "sw1", "show mac address-table");
    assert.match(mac, / {2}10 {4}[0-9a-f.]{14} {4}DYNAMIC {5}Gi0\/1\n/);
    assert.match(mac, / {2}20 {4}[0-9a-f.]{14} {4}DYNAMIC {5}Gi0\/2\n/);
    assert.match(run(lab, "sw1", "show mac address-table vlan 20"), /Total Mac Addresses for this criterion: 2/);
    // iki kommutator arasında iki kabel → STP bir portu bloklayır
    const stp = run(lab, "sw2", "show spanning-tree vlan 1");
    assert.match(stp, /Gi0\/22\s+Root FWD 4/);
    assert.match(stp, /Gi0\/23\s+Altn BLK 4/);
    assert.doesNotMatch(stp, /This bridge is the root/);
    assert.match(run(lab, "sw1", "show spanning-tree vlan 1"), /This bridge is the root/);
    const nei = run(lab, "sw1", "show lldp neighbors");
    assert.match(nei, /R1\s+Gi0\/24\s+120\s+R\s+RT-4G\s+Gi0\/1/);
    assert.match(nei, /SW2\s+Gi0\/22\s+120\s+S\s+SW-24G\s+Gi0\/22/);
    assert.doesNotMatch(nei, /PC1/, "kompüterlər qonşu kəşfi elan etmir");
    // DHCP: hovuz CLI ilə qurulub, müştəri icarə alır
    const lease = lab.engine.dhcpRenew("pc3");
    assert.equal(lease.ok, true);
    assert.equal(lease.lease.ip, "192.168.10.100", "excluded-address aralığından sonrakı ilk ünvan");
    assert.match(run(lab, "r1", "show ip dhcp binding"), /192\.168\.10\.100 {6}[0-9a-f.]{14}\s+Mar 02 1993 12:00 AM {4}Automatic/);
    assert.match(run(lab, "r1", "show ip dhcp pool"), /Pool LAN10 :[\s\S]*Leased addresses {15}: 1\n Excluded addresses {13}: 99/);
    assert.match(run(lab, "sw1", "show interfaces status"), /Gi0\/24\s+connected {4}trunk\s+a-full\s+a-1000/);
});

test("telnet from the router reaches the switch only when line vty allows it", async t => {
    if (!mods) return t.skip("NET mühərriki yoxdur");
    const lab = build();
    lab.run("sw1", SW1);
    lab.run("r1", R1);
    const s = lab.cli("r1");
    s.exec("telnet 192.168.10.2");
    assert.equal(s.prompt(), "Password: ");
    s.exec("vty-pass");
    assert.equal(s.prompt(), "SW1>");
    s.exec("enable");
    s.exec("Lab-2026");
    assert.match(s.exec("show vlan brief").lines.join("\n"), /10 {3}MUHASIBAT/);
    s.exec("exit");
    assert.equal(s.prompt(), "R1#");
    // yalnız ssh icazəli → telnet rədd olunur, ssh açılır
    lab.run("sw1", ["conf t", "line vty 0 4", "transport input ssh", "end"]);
    assert.equal(lab.engine.tcp("r1", "192.168.10.2", 23).ok, false);
    assert.match(run(lab, "r1", "telnet 192.168.10.2"), /% Connection refused by remote host/);
    s.exec("ssh -l admin 192.168.10.2");
    assert.equal(s.prompt(), "Password: ");
    s.exec("vty-pass");
    assert.equal(s.prompt(), "SW1>");
    s.exec("exit");
    // SVI söndürülür → hədəf cavab vermir
    lab.run("sw1", ["conf t", "interface vlan 10", "shutdown", "end"]);
    assert.match(run(lab, "r1", "ssh -l admin 192.168.10.2"), /% Connection timed out; remote host not responding/);
});

test("line vty access-class is enforced by the engine: only permitted sources may telnet/ssh into the device", async t => {
    if (!mods) return t.skip("NET mühərriki yoxdur");
    const lab = build();
    lab.run("sw1", SW1);
    lab.run("r1", R1);
    assert.equal(lab.engine.tcp("pc1", "192.168.10.2", 23).ok, true, "access-class yoxdur → istənilən mənbə qoşulur");
    lab.run("sw1", ["conf t", "ip access-list standard MGMT", "permit host 192.168.10.1", "exit", "line vty 0 4", "access-class MGMT in", "end"]);
    assert.equal(lab.engine.tcp("r1", "192.168.10.2", 23).ok, true, "icazəli mənbə (şlüz)");
    const refused = lab.engine.tcp("pc1", "192.168.10.2", 23);
    assert.equal(refused.ok, false);
    assert.equal(refused.reason, "service-down", "cihaz RST qaytarır — bağlantı rədd edilir");
    assert.equal(refused.cause, "access-class");
    assert.equal(refused.acl, "MGMT");
    assert.match(refused.detail, /«MGMT» ACL-i \(access-class\) 192\.168\.10\.11 ünvanından/);
    assert.equal(refused.hops[refused.hops.length - 1].code, "acl-deny");
    assert.equal(lab.engine.tcp("pc2", "192.168.10.2", 23).ok, false, "başqa VLAN-dan marşrutlanan mənbə də rədd olunur");
    assert.equal(lab.engine.ping("pc1", "192.168.10.2").ok, true, "access-class yalnız vty girişini süzür, ping işləyir");
    // CLI: icazəli marşrutlaşdırıcıdan telnet açılır
    const s = lab.cli("r1");
    s.exec("telnet 192.168.10.2");
    assert.equal(s.prompt(), "Password: ");
    s.exec("vty-pass");
    assert.equal(s.prompt(), "SW1>");
    s.exec("exit");
    // siyahıya PC1 əlavə olunur → dərhal qoşula bilir
    lab.run("sw1", ["conf t", "ip access-list standard MGMT", "permit host 192.168.10.11", "end"]);
    assert.equal(lab.engine.tcp("pc1", "192.168.10.2", 23).ok, true);
    // genişləndirilmiş ACL: yalnız VLAN 20-dən və yalnız ssh; marşrutlaşdırıcının özü artıq rədd olunur
    lab.run("sw1", ["conf t", "access-list 120 permit tcp 192.168.20.0 0.0.0.255 any eq 22", "line vty 0 4", "transport input ssh telnet", "access-class 120 in", "end"]);
    assert.equal(lab.engine.tcp("pc2", "192.168.10.2", 22).ok, true);
    assert.equal(lab.engine.tcp("pc2", "192.168.10.2", 23).ok, false);
    assert.equal(lab.engine.tcp("pc1", "192.168.10.2", 22).ok, false);
    assert.match(run(lab, "r1", "ssh -l admin 192.168.10.2"), /% Connection refused by remote host/);
    assert.match(run(lab, "r1", "telnet 192.168.10.2"), /% Connection refused by remote host/);
    // «no access-class» → yenə hamıya açıq; saxlanmış konfiqurasiya yenidən yüklənəndə qayda qalır
    lab.run("sw1", ["write memory", "conf t", "line vty 0 4", "no access-class 120 in", "end"]);
    assert.equal(lab.engine.tcp("pc1", "192.168.10.2", 23).ok, true);
    lab.run("sw1", ["reload", "no", ""]);
    lab.run("sw1", ["enable", "Lab-2026"]);
    assert.equal(lab.dev("sw1").cfg.lines.vty.accessClass, "120");
    assert.equal(lab.engine.tcp("pc1", "192.168.10.2", 23).ok, false);
    assert.equal(lab.engine.tcp("pc2", "192.168.10.2", 22).ok, true);
});

test("firewall: traffic to self is permitted by default and restricted by 'policy … to self' rules", async t => {
    if (!mods) return t.skip("NET mühərriki yoxdur");
    const lab = mods.lab.createLab();
    mods.net.install(lab);
    mods.cli.install(lab);
    lab.add("fw-200", {id: "fw", name: "FW", on: true});
    lab.add("pc", {id: "in1", name: "IN1", on: true, ports: {eth0: {l3: {ip: "192.168.1.10", mask: 24}}}, cfg: {gateway: "192.168.1.1"}});
    lab.add("pc", {id: "out1", name: "OUT1", on: true, ports: {eth0: {l3: {ip: "203.0.113.10", mask: 24}}}, cfg: {gateway: "203.0.113.2"}});
    lab.connect("fw:Gi0/0", "out1:eth0");
    lab.connect("fw:Gi0/1", "in1:eth0");
    lab.run("fw", ["enable", "conf t", "zone security LAN", "zone security WAN", "exit",
        "interface gi0/0", "ip address 203.0.113.2 255.255.255.0", "zone-member security WAN", "no shutdown",
        "interface gi0/1", "ip address 192.168.1.1 255.255.255.0", "zone-member security LAN", "no shutdown", "exit",
        "policy from LAN to WAN permit ip any any", "end"]);
    assert.equal(lab.engine.ping("in1", "203.0.113.10").ok, true, "tranzit qayda işləyir");
    // standart: firewall-un özünə gələn trafik hər iki zonadan icazəlidir
    assert.equal(lab.engine.ping("out1", "203.0.113.2").ok, true);
    assert.equal(lab.engine.tcp("out1", "203.0.113.2", 443).ok, true);
    assert.equal(lab.engine.tcp("in1", "192.168.1.1", 443).ok, true);
    lab.run("fw", ["conf t", "policy from LAN to self permit tcp 192.168.1.0/24 any 443", "policy from WAN to self deny ip any any", "end"]);
    const ping = lab.engine.ping("out1", "203.0.113.2");
    assert.equal(ping.ok, false);
    assert.equal(ping.reason, "fw-deny");
    assert.equal(lab.engine.tcp("out1", "203.0.113.2", 443).ok, false);
    assert.equal(lab.engine.tcp("in1", "192.168.1.1", 443).ok, true);
    assert.equal(lab.engine.ping("in1", "192.168.1.1").ok, true, "LAN-dan uyğun «to self» qaydası yoxdur → standart icazə");
    assert.equal(lab.engine.ping("in1", "203.0.113.10").ok, true, "«to self» qaydaları tranzit trafikə toxunmur");
    // ilk uyğun qayda həlledicidir: «deny»-dan sonra əlavə olunan «permit icmp» təsir etmir, «deny» silinəndə açılır
    lab.run("fw", ["conf t", "policy from WAN to self permit icmp any any", "end"]);
    assert.equal(lab.engine.ping("out1", "203.0.113.2").ok, false);
    lab.run("fw", ["conf t", "no policy from WAN to self deny ip any any", "end"]);
    assert.equal(lab.engine.ping("out1", "203.0.113.2").ok, true);
    assert.match(run(lab, "fw", "show policy"), /30\s+WAN\s+self\s+permit\s+icmp\s+any\s+any\s+any/);
});
