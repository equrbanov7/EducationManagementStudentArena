"use strict";
// İT laboratoriyası — NOS CLI: «show» çıxışları, running-config round-trip, startup/reload, ping formatı (saxta mühərriklə),
// konsol jurnalı, iç-içə telnet sessiyası, qida kəsilməsi, fayl qaydaları.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {ROOM} = require("./itlab_helper");
const {makeLab, run, footprint} = require("./itlab_cli_fixture");

const SWITCH_SETUP = ["enable", "conf t", "hostname SW-ACC", "enable secret Lab-2026", "banner motd #Xos gelmisiniz#",
    "vlan 10", "name MUHASIBAT", "vlan 20", "name SATIS", "vlan 99",
    "int range gi0/1 - 4", "switchport access vlan 10", "description Muhasibat",
    "int gi0/5", "switchport access vlan 20", "switchport voice vlan 99", "shutdown",
    "int gi0/24", "switchport mode trunk", "switchport trunk allowed vlan 10,20,99", "switchport trunk native vlan 99", "speed 1000",
    "interface vlan 10", "ip address 192.168.10.2 255.255.255.0", "description Idareetme", "exit",
    "ip default-gateway 192.168.10.1", "username admin privilege 15 secret Admin-123", "ip domain-name lab.example.az",
    "line console 0", "password con-pass", "login", "line vty 0 4", "password vty-pass", "login local", "transport input ssh", "end"];

const ROUTER_SETUP = ["enable", "conf t", "hostname EDGE", "interface gi0/0", "description ISP", "ip address 203.0.113.2 255.255.255.0",
    "ip nat outside", "ip access-group 110 in", "no shutdown", "interface gi0/1", "no shutdown",
    "interface gi0/1.10", "encapsulation dot1q 10", "ip address 192.168.10.1 255.255.255.0", "ip nat inside", "ip helper-address 192.168.20.5",
    "interface gi0/1.20", "description Serverler", "encapsulation dot1q 20", "ip address 192.168.20.1 255.255.255.0", "ip nat inside", "shutdown",
    "interface gi0/2", "ip address dhcp", "exit",
    "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "ip route 10.50.0.0 255.255.0.0 192.168.20.254 5", "ip name-server 198.51.100.53",
    "ip dhcp excluded-address 192.168.10.1 192.168.10.20", "ip dhcp excluded-address 192.168.10.254",
    "ip dhcp pool LAN10", "network 192.168.10.0 255.255.255.0", "default-router 192.168.10.1", "dns-server 198.51.100.53 8.8.8.8",
    "domain-name lab.example.az", "option 150 ip 192.168.20.5", "option 66 ascii tftp.lab.example.az", "exit",
    "access-list 1 permit 192.168.0.0 0.0.255.255", "access-list 1 deny any",
    "access-list 110 permit tcp any host 203.0.113.2 eq 8080", "access-list 110 permit icmp any any", "access-list 110 deny ip any any",
    "ip access-list standard MGMT", "permit host 192.168.10.50", "ip access-list extended WEB", "permit tcp any any range 8000 8100",
    "permit udp any any gt 1023", "exit",
    "ip nat inside source list 1 interface gi0/0 overload", "ip nat inside source static tcp 192.168.20.5 80 interface gi0/0 8080",
    "ip nat inside source static udp 192.168.20.6 53 203.0.113.9 53", "end"];

const L3_SETUP = ["enable", "conf t", "ip routing", "vlan 10", "vlan 20", "interface vlan 10", "ip address 10.0.10.1 255.255.255.0",
    "ip helper-address 10.0.20.5", "ip access-group 101 in", "interface vlan 20", "ip address 10.0.20.1 255.255.255.0", "shutdown",
    "interface te0/1", "no switchport", "ip address 10.255.0.2 255.255.255.252", "interface gi0/1", "switchport mode trunk",
    "interface mgmt", "ip address 172.16.0.2 255.255.255.0", "exit",
    "access-list 101 permit ip 10.0.10.0 0.0.0.255 any", "ip route 0.0.0.0 0.0.0.0 10.255.0.1", "no spanning-tree vlan 1-4094",
    "ip dhcp pool V10", "network 10.0.10.0 /24", "default-router 10.0.10.1", "end"];

const FW_SETUP = ["enable", "conf t", "zone security LAN", "zone security WAN", "exit", "interface gi0/0", "ip address 203.0.113.2 255.255.255.0",
    "zone-member security WAN", "ip nat outside", "no shutdown", "interface gi0/1", "ip address 192.168.1.1 255.255.255.0",
    "zone-member security LAN", "ip nat inside", "no shutdown", "exit", "policy from LAN to WAN permit ip any any",
    "policy from WAN to LAN permit tcp any 192.168.1.10 443 log", "policy from WAN to LAN deny ip any any",
    "policy from LAN to self permit tcp 192.168.1.0/24 any 22,443", "policy from WAN to self deny ip any any log",
    "ip access-list standard MGMT", "permit 192.168.1.0 0.0.0.255", "exit", "line vty 0 4", "password vty-pass", "access-class MGMT in", "exit",
    "ip nat inside source list any interface gi0/0 overload", "no ip routing", "ip routing", "end"];

test("show running-config round-trip: applying the generated config to a fresh device gives the same cfg", async () => {
    for (const [model, setup] of [["sw-24p", SWITCH_SETUP], ["rt-4g", ROUTER_SETUP], ["sw-l3-24x", L3_SETUP], ["fw-200", FW_SETUP]]) {
        const lab = await makeLab();
        lab.add(model, {id: "a", name: "A", on: true});
        lab.add(model, {id: "b", name: "B", on: true});
        lab.run("a", setup);
        const text = lab.run("a", ["show running-config"])[0].split("\n");
        assert.equal(text[0], "Building configuration...");
        assert.match(text[2], /^Current configuration : \d+ bytes$/);
        assert.equal(text[text.length - 1], "end");
        const config = lab.nos.runningConfig("a");
        assert.deepEqual(text.slice(3), config);
        const echo = lab.run("b", ["enable", "configure terminal", ...config]).join("\n");
        assert.doesNotMatch(echo, /% (Invalid|Incomplete|Ambiguous)/, `${model}: ${echo}`);
        assert.equal(lab.cli("b").prompt(), `${lab.dev("a").cfg.hostname}#`, "«end» konfiqurasiya rejimindən çıxarır");
        assert.deepEqual(lab.nos.runningConfig("b"), config, model);
        assert.deepEqual(footprint(lab.dev("b")), footprint(lab.dev("a")), model);
    }
});

test("running-config has the expected sections in a stable order", async () => {
    const lab = await makeLab();
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    lab.run("r1", ROUTER_SETUP);
    const text = lab.nos.runningConfig("r1").join("\n");
    const order = ["hostname EDGE", "ip name-server 198.51.100.53", "ip dhcp excluded-address 192.168.10.1 192.168.10.20", "ip dhcp pool LAN10",
        "interface GigabitEthernet0/0\n description ISP\n ip address 203.0.113.2 255.255.255.0\n ip access-group 110 in\n ip nat outside\n no shutdown",
        "interface GigabitEthernet0/1.10\n encapsulation dot1Q 10\n ip address 192.168.10.1 255.255.255.0\n ip helper-address 192.168.20.5\n ip nat inside",
        "interface GigabitEthernet0/2\n ip address dhcp\n shutdown", "interface GigabitEthernet0/3\n no ip address\n shutdown",
        "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "ip route 10.50.0.0 255.255.0.0 192.168.20.254 5",
        "ip nat inside source list 1 interface GigabitEthernet0/0 overload",
        "ip nat inside source static tcp 192.168.20.5 80 interface GigabitEthernet0/0 8080",
        "ip nat inside source static udp 192.168.20.6 53 203.0.113.9 53",
        "access-list 1 permit 192.168.0.0 0.0.255.255\naccess-list 1 deny any", "access-list 110 permit tcp any host 203.0.113.2 eq 8080",
        "ip access-list standard MGMT\n permit host 192.168.10.50", "ip access-list extended WEB\n permit tcp any any range 8000 8100\n permit udp any any gt 1023",
        "line con 0\nline vty 0 4\n!\nend"];
    let at = -1;
    for (const part of order) {
        const next = text.indexOf(part, at + 1);
        assert.ok(next > at, `bölmə yoxdur və ya sırası pozulub: ${part}\n---\n${text}`);
        at = next;
    }
    assert.match(run(lab, "r1", "show running-config | include ip route"), /^ip route 0\.0\.0\.0 0\.0\.0\.0 203\.0\.113\.1\nip route 10\.50/);
    assert.match(run(lab, "r1", "sh run | section dhcp pool"), /^ip dhcp pool LAN10\n network 192\.168\.10\.0 255\.255\.255\.0/);
    assert.match(run(lab, "r1", "show running-config interface gi0/1.20"), /interface GigabitEthernet0\/1\.20\n description Serverler\n encapsulation dot1Q 20/);
});

test("startup-config: write memory keeps the config, reload without saving loses it, erase returns to factory", async () => {
    const lab = await makeLab();
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    const s = lab.cli("r1");
    assert.equal(run(lab, "r1", ["enable", "show startup-config"]).trim(), "startup-config is not present");
    lab.run("r1", ["conf t", "hostname EDGE", "interface gi0/0", "ip address 10.0.0.1 255.255.255.0", "no shutdown", "end"]);
    assert.match(run(lab, "r1", "write memory"), /Building configuration\.\.\.\n\[OK\]/);
    assert.match(run(lab, "r1", "show startup-config"), /hostname EDGE[\s\S]*ip address 10\.0\.0\.1 255\.255\.255\.0/);
    // saxlanmamış dəyişiklik
    lab.run("r1", ["conf t", "hostname BROKEN", "interface gi0/0", "ip address 10.9.9.9 255.255.255.0", "ip route 0.0.0.0 0.0.0.0 10.9.9.1", "end"]);
    assert.equal(lab.dev("r1").cfg.hostname, "BROKEN");
    s.exec("reload");
    assert.equal(s.prompt(), "System configuration has been modified. Save? [yes/no]: ");
    s.exec("no");
    assert.equal(s.prompt(), "Proceed with reload? [confirm]");
    const boot = s.exec("").lines.map(l => (typeof l === "string" ? l : l.text)).join("\n");
    assert.match(boot, /%SYS-5-RELOAD: Reload requested/);
    assert.match(boot, /Press RETURN to get started!/);
    assert.ok(s.exec("").lines);
    assert.equal(s.prompt(), "EDGE>", "yenidən yüklənmədən sonra startup-config qayıdır, sessiya istifadəçi rejimindədir");
    const dev = lab.dev("r1");
    assert.deepEqual(dev.ports[0].l3, {ip: "10.0.0.1", mask: 24, dhcp: false});
    assert.deepEqual(dev.cfg.routes, []);
    // copy run start: fayl adı soruşulur; reload imtina
    lab.run("r1", ["enable", "conf t", "hostname EDGE2", "end", "copy running-config startup-config"]);
    assert.equal(s.prompt(), "Destination filename [startup-config]? ");
    s.exec("");
    assert.equal(dev.nv.startup.cfg.hostname, "EDGE2");
    s.exec("reload");
    assert.equal(s.prompt(), "Proceed with reload? [confirm]", "dəyişiklik saxlanıb → «Save?» soruşulmur");
    s.exec("n");
    assert.equal(s.prompt(), "EDGE2#");
    // başsız skript: `copy run start`-dan sonra dərhal növbəti əmr gəlsə də işləyir
    lab.run("r1", ["conf t", "hostname EDGE3", "end", "copy run start", "show clock"]);
    assert.equal(dev.nv.startup.cfg.hostname, "EDGE3");
    assert.equal(s.prompt(), "EDGE3#");
    // erase + reload → zavod vəziyyəti
    lab.run("r1", ["erase startup-config", "", "reload", "no", ""]);
    assert.equal(dev.cfg.hostname, "Router");
    assert.deepEqual(dev.ports[0].l3, {ip: "", mask: 0, dhcp: false});
    assert.equal(dev.ports[0].admin, false);
    assert.equal(dev.cfg.ipRouting, true, "model standartları qayıdır");
});

test("power cycle restores startup-config (running-config is volatile)", async () => {
    const lab = await makeLab();
    lab.add("sw-24p", {id: "sw1", name: "SW1", on: true});
    lab.run("sw1", ["enable", "conf t", "vlan 10", "name SAXLANIB", "end", "write memory", "conf t", "vlan 20", "hostname TEMP", "end"]);
    const dev = lab.dev("sw1");
    dev.power.on = false;
    lab.changed("power", {dev: "sw1"});
    assert.ok(dev.cfg.vlans[20], "sönülü cihazın yaddaşı hələ oxunmayıb");
    dev.power.on = true;
    lab.changed("power", {dev: "sw1"});
    assert.equal(dev.cfg.vlans[20], undefined);
    assert.equal(dev.cfg.vlans[10].name, "SAXLANIB");
    assert.equal(dev.cfg.hostname, "SW1");
    assert.equal(lab.cli("sw1").prompt(), "SW1>", "açıq sessiya başlanğıc rejiminə qayıdır");
    // startup heç yazılmayıbsa (ssenarinin qurduğu cihaz) konfiq itmir; lab.nos.saveAll() onu startup edir
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    lab.run("r1", ["enable", "conf t", "hostname BUILT", "end"]);
    lab.dev("r1").power.on = false;
    lab.changed("power");
    lab.dev("r1").power.on = true;
    lab.changed("power");
    assert.equal(lab.dev("r1").cfg.hostname, "BUILT");
    lab.nos.saveAll();
    assert.equal(lab.dev("r1").nv.startup.cfg.hostname, "BUILT");
});

test("show commands render authentic tables from cfg (no engine loaded)", async () => {
    const lab = await makeLab();
    lab.add("sw-24p", {id: "sw1", name: "SW1", on: true});
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    lab.add("phone-ip", {id: "ph1", name: "Telefon", on: true});
    lab.connect("sw1:Gi0/24", "r1:Gi0/0");
    lab.connect("sw1:Gi0/5", "ph1:lan");
    lab.run("sw1", SWITCH_SETUP);
    lab.run("sw1", ["enable", "Lab-2026", "conf t", "int gi0/5", "no shutdown", "end"]);
    lab.run("r1", ["enable", "conf t", "interface gi0/0", "ip address 192.168.10.1 255.255.255.0", "no shutdown", "exit",
        "ip route 0.0.0.0 0.0.0.0 192.168.10.254", "ip route 172.16.0.0 255.255.0.0 192.168.10.3", "end"]);
    const sw = cmd => run(lab, "sw1", cmd), rt = cmd => run(lab, "r1", cmd);

    const brief = sw("show ip interface brief").split("\n");
    assert.equal(brief[0], "Interface              IP-Address      OK? Method Status                Protocol");
    assert.ok(brief.includes("GigabitEthernet0/24    unassigned      YES unset  up                    up"), brief.join("\n"));
    assert.ok(brief.includes("GigabitEthernet0/1     unassigned      YES unset  down                  down"));
    assert.ok(brief.includes("Vlan10                 192.168.10.2    YES manual up                    up"));
    assert.ok(rt("sh ip int br").includes("GigabitEthernet0/1     unassigned      YES unset  administratively down down"));

    const vlan = sw("show vlan brief");
    assert.match(vlan, /VLAN Name\s+Status\s+Ports/);
    assert.match(vlan, /10 {3}MUHASIBAT\s+active {4}Gi0\/1, Gi0\/2, Gi0\/3, Gi0\/4/);
    assert.match(vlan, /20 {3}SATIS\s+active {4}Gi0\/5/);
    assert.match(vlan, /99 {3}VLAN0099\s+active {4}Gi0\/5/, "səs VLAN-ı portu göstərir");

    const status = sw("show interfaces status");
    assert.match(status, /Gi0\/1 {5}Muhasibat\s+notconnect {3}10\s+auto\s+auto 10\/100\/1000BaseTX/);
    assert.match(status, /Gi0\/24\s+connected {4}trunk\s+a-full\s+1000 10\/100\/1000BaseTX/);
    assert.match(status, /Gi0\/25\s+notconnect {3}1\s+auto\s+auto Not Present/);

    const trunk = sw("show interfaces trunk");
    assert.match(trunk, /Gi0\/24 {6}on {15}802\.1q {9}trunking {6}99/);
    assert.match(trunk, /Vlans allowed on trunk\nGi0\/24 {6}10,20,99/);

    const detail = sw("show interfaces gi0/24");
    assert.match(detail, /^GigabitEthernet0\/24 is up, line protocol is up \(connected\)/);
    assert.match(detail, /Hardware is Gigabit Ethernet, address is [0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}/);
    assert.match(detail, /Full-duplex, 1000Mb\/s, media type is 10\/100\/1000BaseTX/);
    assert.match(sw("show interfaces gi0/5 switchport"), /Administrative Mode: static access[\s\S]*Access Mode VLAN: 20 \(SATIS\)[\s\S]*Voice VLAN: 99/);

    const route = rt("show ip route");
    assert.match(route, /^Codes: L - local, C - connected, S - static/);
    assert.match(route, /Gateway of last resort is 192\.168\.10\.254 to network 0\.0\.0\.0/);
    assert.match(route, /S\* {4}0\.0\.0\.0\/0 \[1\/0\] via 192\.168\.10\.254/);
    assert.match(route, /C {8}192\.168\.10\.0\/24 is directly connected, GigabitEthernet0\/0/);
    assert.match(route, /L {8}192\.168\.10\.1\/32 is directly connected, GigabitEthernet0\/0/);
    assert.match(route, /S {8}172\.16\.0\.0\/16 \[1\/0\] via 192\.168\.10\.3/);
    assert.match(sw("show ip route"), /Default gateway is 192\.168\.10\.1/);

    assert.match(rt("show arp"), /Protocol {2}Address {10}Age \(min\) {2}Hardware Addr {3}Type {3}Interface\nInternet {2}192\.168\.10\.1\s+- {3}[0-9a-f.]{14} {2}ARPA {3}GigabitEthernet0\/0/);
    assert.match(sw("show lldp neighbors"), /R1\s+Gi0\/24\s+120\s+R\s+RT-4G\s+Gi0\/0/);
    assert.match(sw("show cdp neighbors detail"), /Device ID: R1[\s\S]*IP address: 192\.168\.10\.1[\s\S]*Interface: Gi0\/24, {2}Port ID \(outgoing port\): Gi0\/0/);
    const poe = sw("show power inline");
    assert.match(poe, /^Available:370\.0\(w\) {2}Used:6\.5\(w\) {2}Remaining:363\.5\(w\)/);
    assert.match(poe, /Gi0\/5 {5}auto {3}on {9}6\.5 {5}IP Phone {12}2 {5}30\.0/);
    assert.match(rt("show power inline"), /% Invalid input detected/);
    assert.match(sw("show spanning-tree vlan 10"), /VLAN0010\n {2}Spanning tree enabled protocol rstp[\s\S]*Gi0\/24\s+Desg FWD 4/);
    const version = sw("show version");
    assert.match(version, /^NOS Software, Version 4\.2\(1\)/);
    assert.match(version, /SW-ACC uptime is 0 seconds[\s\S]*SW-24P PoE\+ \(switch\) processor[\s\S]*28 Gigabit Ethernet interfaces/);
    lab.tick(3725);
    assert.match(sw("show version"), /uptime is 1 hour, 2 minutes/);
    assert.match(sw("show inventory"), /NAME: "Chassis", DESCR: "SW-24P PoE\+"\nPID: SW-24P/);
    assert.match(sw("show logging"), /Log Buffer[\s\S]*%LINK-3-UPDOWN: Interface GigabitEthernet0\/5, changed state to up/);
    assert.match(sw("show mac address-table"), /Mac Address Table[\s\S]*Total Mac Addresses for this criterion: 0/);
    assert.doesNotMatch([sw("show clock"), sw("show users"), sw("show flash:"), sw("show ip ssh"), rt("show access-lists"),
        rt("show ip dhcp pool"), rt("show ip dhcp binding"), rt("show ip nat translations"), rt("show interfaces"), rt("show ip interface gi0/0")].join("\n"), /% Invalid|undefined|NaN/);
});

test("console log messages appear after the command that changed an interface", async () => {
    const lab = await makeLab();
    lab.add("sw-24p", {id: "sw1", name: "SW1", on: true});
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    lab.connect("sw1:Gi0/1", "r1:Gi0/0");
    lab.run("sw1", ["enable"]);
    lab.run("r1", ["enable", "conf t", "interface gi0/0"]);
    const up = run(lab, "r1", "no shutdown").split("\n");
    assert.match(up[0], /^\*Mar {2}1 00:00:00\.000: %LINK-3-UPDOWN: Interface GigabitEthernet0\/0, changed state to up$/);
    assert.match(up[1], /%LINEPROTO-5-UPDOWN: Line protocol on Interface GigabitEthernet0\/0, changed state to up$/);
    // qonşu cihazın konsolu dəyişikliyi növbəti sorğuda (poll) görür
    assert.match(lab.cli("sw1").poll().join("\n"), /%LINK-3-UPDOWN: Interface GigabitEthernet0\/1, changed state to up/);
    assert.deepEqual(lab.cli("sw1").poll(), []);
    assert.match(run(lab, "r1", "shutdown"), /%LINK-5-CHANGED: Interface GigabitEthernet0\/0, changed state to administratively down/);
    lab.disconnect(lab.port("sw1:Gi0/1").link);
    assert.match(lab.cli("sw1").poll().join("\n"), /%LINEPROTO-5-UPDOWN: Line protocol on Interface GigabitEthernet0\/1, changed state to down/);
});

test("ping / traceroute output is driven by the engine result; without an engine the command says so", async () => {
    const lab = await makeLab();
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    lab.run("r1", ["enable"]);
    assert.match(run(lab, "r1", "ping 10.0.0.1"), /% Network engine is not loaded/);
    const calls = [];
    let answer = {ok: true, sent: 5, recv: 5, rtt: [3.2, 1.1, 1.4, 0.9, 1.2], reason: "ok"};
    lab.engine = {
        ping: (src, dst, opts) => { calls.push({src, dst, opts}); return {...answer, sent: opts.count}; },
        traceroute: () => ({ok: true, hops: [{n: 1, ip: "10.0.0.1", rtt: 1}, {n: 2, ip: "198.51.100.80", rtt: 4}]}),
        resolve: (src, name) => (name === "www.example.az" ? {ok: true, ip: "198.51.100.80", server: "198.51.100.53"} : {ok: false}),
    };
    const res = lab.cli("r1").exec("ping 10.0.0.1");
    const text = res.lines.map(l => (typeof l === "string" ? l : l.text));
    assert.deepEqual(text, ["Type escape sequence to abort.", "Sending 5, 100-byte ICMP Echos to 10.0.0.1, timeout is 2 seconds:", "!!!!!",
        "Success rate is 100 percent (5/5), round-trip min/avg/max = 1/2/3 ms"]);
    assert.ok(res.lines[2].typed > 0, "nida işarələri terminalda bir-bir yazılır");
    assert.deepEqual(calls[0], {src: "r1", dst: "10.0.0.1", opts: {count: 5, size: 100}});
    answer = {ok: false, recv: 0, rtt: [], reason: "arp-fail"};
    assert.match(run(lab, "r1", "ping 10.0.0.9 repeat 3"), /\n\.\.\.\nSuccess rate is 0 percent \(0\/3\)$/);
    answer = {ok: false, recv: 0, rtt: [], reason: "no-route"};
    assert.match(run(lab, "r1", "ping 10.0.0.9"), /\nU\.U\.U\nSuccess rate is 0 percent \(0\/5\)$/);
    answer = {ok: true, recv: 4, rtt: [1, 1, 1, 1], reason: "ok"};
    assert.match(run(lab, "r1", "ping 10.0.0.9 source gi0/1"), /\n\.!!!!\nSuccess rate is 80 percent \(4\/5\), round-trip min\/avg\/max = 1\/1\/1 ms$/);
    assert.equal(calls[calls.length - 1].opts.srcIf, "Gi0/1");
    assert.match(run(lab, "r1", "ping www.example.az"), /Translating "www\.example\.az"\.\.\.domain server \(198\.51\.100\.53\) \[OK\]\n\nType escape[\s\S]*to 198\.51\.100\.80/);
    assert.match(run(lab, "r1", "ping nohost"), /% Unrecognized host or address, or protocol not running\./);
    assert.match(run(lab, "r1", "traceroute 198.51.100.80"), /Tracing the route to 198\.51\.100\.80\n\n {2}1 10\.0\.0\.1 1 msec 0 msec 1 msec\n {2}2 198\.51\.100\.80 4 msec 3 msec 4 msec$/);
});

test("telnet opens a nested session on the target (vty login), exit returns", async () => {
    const lab = await makeLab();
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    lab.add("sw-24p", {id: "sw1", name: "SW1", on: true});
    lab.run("sw1", ["enable", "conf t", "interface vlan 1", "ip address 192.168.1.2 255.255.255.0", "no shutdown", "exit",
        "enable secret Lab-2026", "line vty 0 4", "password vty-pass", "login"]);
    let open = true;
    lab.engine = {tcp: (src, ip, port) => (open && port === 23 ? {ok: true} : {ok: false, reason: "service-down"})};
    const s = lab.cli("r1");
    s.exec("enable");
    const first = s.exec("telnet 192.168.1.2");
    assert.match(first.lines.map(l => (typeof l === "string" ? l : l.text)).join("\n"), /Trying 192\.168\.1\.2 \.\.\. \nOpen\n[\s\S]*User Access Verification/);
    assert.equal(s.prompt(), "Password: ");
    assert.equal(s.exec("bad").secret, true);
    s.exec("vty-pass");
    assert.equal(s.prompt(), "SW1>");
    s.exec("enable");
    s.exec("Lab-2026");
    assert.equal(s.prompt(), "SW1#");
    assert.deepEqual(s.complete("sh vl"), {line: "sh vlan ", options: []});
    s.exec("conf t");
    s.exec("hostname REMOTE");
    assert.equal(lab.dev("sw1").cfg.hostname, "REMOTE");
    s.exec("end");
    const bye = s.exec("exit").lines.join("\n");
    assert.match(bye, /\[Connection to 192\.168\.1\.2 closed by foreign host\]/);
    assert.equal(s.prompt(), "R1#");
    assert.equal(lab.cli("sw1").prompt(), "REMOTE(config-line)#", "hədəfin öz konsol sessiyası toxunulmaz qalır");
    open = false;
    assert.match(run(lab, "r1", "telnet 192.168.1.2"), /% Connection refused by remote host/);
    assert.match(run(lab, "r1", "ssh -l admin 192.168.1.2"), /% Connection refused by remote host/);
    assert.equal(s.prompt(), "R1#");
});

test("world stays plain JSON: config, startup and services survive save → load; remote (vty) sessions via create opts", async () => {
    const lab = await makeLab();
    lab.add("sw-24p", {id: "sw1", name: "SW1", on: true});
    lab.run("sw1", SWITCH_SETUP);
    lab.run("sw1", ["enable", "Lab-2026", "write memory", "conf t", "vlan 55", "end"]);
    const before = lab.nos.runningConfig("sw1");
    const saved = JSON.parse(JSON.stringify(lab.save()));
    assert.deepEqual(saved.devices.sw1.cfg, JSON.parse(JSON.stringify(lab.dev("sw1").cfg)), "cfg-də funksiya/sinif yoxdur");
    assert.ok(!JSON.stringify(saved).includes('"_'), "keş açarları saxlanmır");
    assert.equal(lab.load(saved), true);
    assert.deepEqual(lab.nos.runningConfig("sw1"), before);
    assert.equal(lab.cli("sw1").prompt(), "SW-ACC>", "yükləmədən sonra yeni sessiya");
    assert.ok(lab.dev("sw1").nv.startup.cfg.vlans[10] && !lab.dev("sw1").nv.startup.cfg.vlans[55]);
    lab.run("sw1", ["enable", "Lab-2026", "reload", "no", ""]);
    assert.equal(lab.dev("sw1").cfg.vlans[55], undefined);
    // lab.cli(dev, {fresh, via}) üçüncü arqumenti ötürəndə NOS uzaq sessiya açır (login local)
    const {createSession} = await require("./itlab_helper").load("itlab/sim/cli/session.js");
    const vty = createSession(lab, lab.dev("sw1"), {vty: true, user: "admin"});
    assert.match(vty.banner().join("\n"), /User Access Verification/);
    assert.equal(vty.prompt(), "Password: ");
    vty.exec("Admin-123");
    assert.equal(vty.prompt(), "SW-ACC#", "privilege 15 istifadəçi birbaşa imtiyazlı rejimə düşür");
    assert.equal(vty.exec("exit").closed, true);
    const denied = createSession(lab, lab.dev("sw1"), {vty: true, user: "admin", password: "wrong"});
    assert.match(denied.banner().join("\n"), /% Login invalid/);
    assert.equal(denied.closed, true);
    const silent = createSession(lab, lab.dev("sw1"), {vty: true, user: "admin", password: "Admin-123"});
    silent.banner();
    assert.equal(silent.prompt(), "SW-ACC#");
});

test("CLI files obey the lab rules: ≤ 600 lines, deterministic, node-importable", () => {
    const dirs = [path.join(ROOM, "itlab/sim/cli")];
    const files = dirs.flatMap(dir => fs.readdirSync(dir).filter(f => f.endsWith(".js")).map(f => path.join(dir, f)));
    for (const name of ["terminal.js", "terminal_out.js", "cli_tab.js"]) files.push(path.join(ROOM, "itlab/ui", name));
    files.push(path.join(ROOM, "itlab/css/terminal.css"));
    assert.ok(files.length >= 20);
    for (const file of files) {
        const text = fs.readFileSync(file, "utf8");
        assert.ok(text.split("\n").length <= 600, `${path.basename(file)}: 600 sətirdən çoxdur`);
        if (file.endsWith(".css")) continue;
        assert.doesNotMatch(text, /Math\.random|Date\.now|new Date\(|\beval\(|new Function|innerHTML|fetch\(|XMLHttpRequest|https?:\/\//, path.basename(file));
        assert.doesNotMatch(text, /createElement\(\s*["']select|setAttribute\(\s*["']style/, path.basename(file));
        assert.doesNotMatch(text, /\b(Cisco|IOS|Catalyst|Juniper|Junos|MikroTik|Huawei|Aruba|Fortinet|Ubiquiti)\b/, `${path.basename(file)}: real marka adı`);
    }
});
