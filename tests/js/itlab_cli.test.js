"use strict";
// İT laboratoriyası — NOS CLI: rejimlər, qısaltma / qeyri-müəyyənlik / «?» köməyi / Tab, xəta mesajları,
// konfiqurasiya əmrlərinin cfg-yə yazdığı məlumat (CONTRACT §3 açarları).
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {makeLab, run} = require("./itlab_cli_fixture");

async function world() {
    const lab = await makeLab();
    lab.add("sw-24p", {id: "sw1", name: "SW1", on: true});
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    lab.add("sw-l3-24x", {id: "core", name: "CORE", on: true});
    lab.add("fw-200", {id: "fw", name: "FW", on: true});
    return lab;
}

test("modes and prompts follow the industry-standard CLI, with unique-prefix abbreviations", async () => {
    const lab = await world();
    const s = lab.cli("sw1");
    assert.equal(s.kind, "nos");
    assert.equal(s.prompt(), "SW1>");
    s.exec("en");
    assert.equal(s.prompt(), "SW1#");
    assert.match(run(lab, "sw1", "conf t"), /Enter configuration commands, one per line/);
    assert.equal(s.prompt(), "SW1(config)#");
    s.exec("int gi0/1");
    assert.equal(s.prompt(), "SW1(config-if)#");
    s.exec("int ra gi0/2 - 4 , gi0/10");
    assert.equal(s.prompt(), "SW1(config-if-range)#");
    s.exec("vlan 10");
    assert.equal(s.prompt(), "SW1(config-vlan)#");
    s.exec("line vty 0 4");
    assert.equal(s.prompt(), "SW1(config-line)#");
    s.exec("exit");
    assert.equal(s.prompt(), "SW1(config)#");
    s.exec("hostname ACCESS-1");
    assert.equal(s.prompt(), "ACCESS-1(config)#");
    assert.match(run(lab, "sw1", "end"), /%SYS-5-CONFIG_I: Configured from console by console/);
    assert.equal(s.prompt(), "ACCESS-1#");
    s.exec("disable");
    assert.equal(s.prompt(), "ACCESS-1>");
    assert.equal(lab.dev("sw1").cfg.hostname, "ACCESS-1");
});

test("errors: caret marker under the bad token, incomplete and ambiguous commands", async () => {
    const lab = await world();
    lab.run("sw1", ["enable"]);
    const bad = lab.run("sw1", ["show foo"])[0].split("\n");
    assert.equal(bad[0], `${" ".repeat("SW1#".length + "show ".length)}^`);
    assert.equal(bad[1], "% Invalid input detected at '^' marker.");
    assert.equal(run(lab, "sw1", "show ip"), "% Incomplete command.");
    assert.equal(run(lab, "sw1", "s"), "% Ambiguous command:  \"s\"");
    assert.match(run(lab, "sw1", "configure terminal extra"), /\^\n% Invalid input/);
    // istifadəçi rejimində imtiyazlı əmr yoxdur
    lab.run("r1", []);
    assert.match(run(lab, "r1", "show running-config"), /% Invalid input detected/);
    assert.match(run(lab, "r1", "configure terminal"), /% Invalid input detected/);
    // konfiqurasiya rejimində «show» yalnız «do» ilə
    lab.run("sw1", ["conf t"]);
    assert.match(run(lab, "sw1", "show vlan brief"), /% Invalid input detected/);
    assert.match(run(lab, "sw1", "do show vlan brief"), /VLAN Name/);
    const doBad = lab.run("sw1", ["do show foo"])[0].split("\n");
    assert.equal(doBad[0], `${" ".repeat("SW1(config)#".length + "do show ".length)}^`);
});

test("'?' help lists next tokens with descriptions; partial word lists matching keywords", async () => {
    const lab = await world();
    const s = lab.cli("sw1");
    s.exec("enable");
    const next = s.help("show ip ");
    assert.ok(next.some(l => /^\s+route\s+IP routing table/.test(l)), next.join("\n"));
    assert.ok(next.some(l => /^\s+interface\s+/.test(l)));
    assert.deepEqual(s.help("sh i"), ["interfaces  inventory   ip"]);
    assert.ok(s.help("show version ").some(l => l.trim() === "<cr>"));
    assert.deepEqual(s.help("frobnicate "), ["% Unrecognized command"]);
    // exec("…?") eyni köməyi qaytarır (başsız istifadə)
    assert.match(run(lab, "sw1", "show ?"), /running-config\s+Current operating configuration/);
    s.exec("conf t");
    assert.ok(s.help("do sh").some(l => l.includes("show")));
    assert.ok(s.help("interface ").some(l => /GigabitEthernet/.test(l)));
    s.exec("interface gi0/1");
    const sw = s.help("switchport mode ");
    assert.ok(sw.some(l => /access\s+Set trunking mode to ACCESS/.test(l)) && sw.some(l => /trunk\s+/.test(l)));
    assert.ok(s.help("switchport access vlan ").some(l => l.includes("<1-4094>")));
    // firewall sintaksisi köməkdə izah olunur
    lab.run("fw", ["enable", "conf t"]);
    assert.ok(lab.cli("fw").help("").some(l => /policy\s+Zone policy: policy from <zone> to <zone> permit\|deny/.test(l)));
});

test("Tab completion: single match fills the word, several matches are listed", async () => {
    const lab = await world();
    const s = lab.cli("sw1");
    s.exec("enable");
    assert.deepEqual(s.complete("conf"), {line: "configure ", options: []});
    assert.deepEqual(s.complete("show ip int"), {line: "show ip interface ", options: []});
    const many = s.complete("show i");
    assert.deepEqual(many.options, ["interfaces", "inventory", "ip"]);
    assert.equal(many.line, "show i");
    assert.deepEqual(s.complete("show in").options, ["interfaces", "inventory"]);
    assert.equal(s.complete("show in").line, "show in");
    assert.deepEqual(s.complete("zzz"), {line: "zzz", options: []});
    s.exec("conf t");
    assert.deepEqual(s.complete("do sh"), {line: "do show ", options: []});
    s.exec("int gi0/1");
    assert.deepEqual(s.complete("switchp"), {line: "switchport ", options: []});
    assert.deepEqual(s.complete("host"), {line: "hostname ", options: []}, "alt-rejimdə qlobal əmrlər də tamamlanır");
});

test("interface names are normalised: g0/1, gi 0/1, GigabitEthernet0/1, te0/1, vlan 10, mgmt", async () => {
    const lab = await world();
    lab.run("core", ["enable", "conf t"]);
    const s = lab.cli("core");
    for (const name of ["g0/3", "gi0/3", "gig 0/3", "GigabitEthernet0/3", "gigabitethernet 0/3"]) {
        s.exec(`interface ${name}`);
        s.exec("description UPLINK-3");
        assert.equal(lab.port("core:Gi0/3").desc, "UPLINK-3", name);
        s.exec("no description");
        assert.equal(lab.port("core:Gi0/3").desc, "");
    }
    s.exec("int te0/2");
    s.exec("description TEN");
    assert.equal(lab.port("core:Te0/2").desc, "TEN");
    s.exec("interface mgmt");
    s.exec("ip address 10.99.0.2 255.255.255.0");
    assert.deepEqual(lab.port("core:mgmt").l3, {ip: "10.99.0.2", mask: 24, dhcp: false});
    s.exec("interface vlan 10");
    assert.equal(s.prompt(), "CORE(config-if)#");
    assert.ok(lab.dev("core").cfg.svis[10]);
    assert.match(run(lab, "core", "interface gi0/99"), /% Invalid input detected/);
    assert.match(run(lab, "core", "interface range gi0/5 - 2"), /% Invalid input detected/);
    // marşrutlaşdırıcıda SVI yoxdur, kommutatorda alt-interfeys yoxdur
    lab.run("r1", ["enable", "conf t"]);
    assert.match(run(lab, "r1", "interface vlan 10"), /% Invalid input detected/);
    assert.match(run(lab, "core", "interface gi0/1.10"), /% Invalid input detected/);
});

test("switch: VLAN database, access/trunk/voice ports, management SVI, default gateway, STP", async () => {
    const lab = await world();
    const out = run(lab, "sw1", ["enable", "conf t", "vlan 10", "name MUHASIBAT", "vlan 20,30", "exit",
        "int range gi0/1 - 4", "switchport mode access", "switchport access vlan 10",
        "int gi0/24", "sw mode trunk", "sw trunk allowed vlan 10,20", "sw trunk native vlan 99", "sw tr al vl add 30",
        "int gi0/5", "switchport voice vlan 40", "no shut", "description IP telefon",
        "int gi0/6", "shutdown", "duplex full", "speed 100",
        "interface vlan 1", "ip address 192.168.1.2 255.255.255.0", "no shutdown", "exit",
        "ip default-gateway 192.168.1.1", "no spanning-tree vlan 1-4094"]);
    const dev = lab.dev("sw1");
    assert.equal(dev.cfg.vlans[10].name, "MUHASIBAT");
    assert.ok(dev.cfg.vlans[20] && dev.cfg.vlans[30]);
    assert.match(out, /% Voice VLAN does not exist\. Creating vlan 40/);
    assert.ok(dev.cfg.vlans[40]);
    for (const n of [1, 2, 3, 4]) assert.deepEqual(lab.port(`sw1:Gi0/${n}`).l2, {mode: "access", vlan: 10, allowed: "all", native: 1, voice: null});
    assert.deepEqual(lab.port("sw1:Gi0/24").l2, {mode: "trunk", vlan: 1, allowed: [10, 20, 30], native: 99, voice: null});
    assert.equal(lab.port("sw1:Gi0/5").l2.voice, 40);
    assert.equal(lab.port("sw1:Gi0/5").desc, "IP telefon");
    assert.equal(lab.port("sw1:Gi0/6").admin, false);
    assert.deepEqual(dev.cfg.ifx["Gi0/6"], {duplex: "full", speed: "100"});
    assert.deepEqual(dev.cfg.svis[1], {ip: "192.168.1.2", mask: 24, admin: true});
    assert.equal(dev.cfg.gateway, "192.168.1.1");
    assert.equal(dev.cfg.stp, false);
    // L2 portda IP ünvanı olmaz; L2 kommutatorda marşrut əmrləri yoxdur
    assert.match(run(lab, "sw1", ["int gi0/1", "ip address 10.0.0.1 255.255.255.0"]), /IP addresses may not be configured on L2 links/);
    assert.match(run(lab, "sw1", "ip route 0.0.0.0 0.0.0.0 192.168.1.1"), /% Invalid input detected/);
    lab.run("sw1", ["int gi0/24", "switchport trunk allowed vlan remove 20", "no switchport trunk native vlan", "exit", "no vlan 30", "spanning-tree vlan 1-4094"]);
    assert.deepEqual(lab.port("sw1:Gi0/24").l2.allowed, [10, 30]);
    assert.equal(lab.port("sw1:Gi0/24").l2.native, 1);
    assert.equal(dev.cfg.vlans[30], undefined);
    assert.equal(dev.cfg.stp, true);
});

test("router: addresses, subinterfaces, static routes, DHCP pool, relay, NAT and ACLs", async () => {
    const lab = await world();
    const out = run(lab, "r1", ["enable", "configure terminal",
        "interface gi0/0", "ip address 203.0.113.2 255.255.255.0", "ip nat outside", "no shutdown",
        "interface gi0/1", "no shutdown",
        "interface gi0/1.10", "ip address 192.168.10.1 255.255.255.0",          // dot1q-dan əvvəl olmaz
        "encapsulation dot1q 10", "ip address 192.168.10.1 255.255.255.0", "ip nat inside", "ip helper-address 192.168.20.5",
        "interface gi0/1.20", "encapsulation dot1q 20", "ip address 192.168.20.1 255.255.255.0", "ip nat inside", "ip access-group WEB in",
        "exit",
        "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "ip route 10.50.0.0 255.255.0.0 192.168.20.254 5",
        "ip dhcp excluded-address 192.168.10.1 192.168.10.10",
        "ip dhcp pool LAN10", "network 192.168.10.0 255.255.255.0", "default-router 192.168.10.1", "dns-server 198.51.100.53 8.8.8.8",
        "option 150 ip 192.168.10.5", "exit",
        "access-list 1 permit 192.168.0.0 0.0.255.255",
        "ip nat inside source list 1 interface gi0/0 overload",
        "ip nat inside source static tcp 192.168.20.5 80 interface gi0/0 8080",
        "ip access-list extended WEB", "permit tcp any host 192.168.20.5 eq www", "permit udp 192.168.20.0 0.0.0.255 any range 5000 5010",
        "deny ip any any", "end"]);
    const {cfg} = lab.dev("r1");
    assert.match(out, /Configuring IP routing on a LAN subinterface is only allowed/);
    assert.deepEqual(lab.port("r1:Gi0/0").l3, {ip: "203.0.113.2", mask: 24, dhcp: false});
    assert.equal(lab.port("r1:Gi0/0").admin, true);
    assert.equal(lab.port("r1:Gi0/2").admin, false, "marşrutlaşdırıcı portu standart olaraq shutdown-dadır");
    assert.deepEqual(cfg.subifs["Gi0/1.10"], {vlan: 10, ip: "192.168.10.1", mask: 24});
    assert.deepEqual(cfg.subifs["Gi0/1.20"], {vlan: 20, ip: "192.168.20.1", mask: 24});
    assert.deepEqual(cfg.routes, [{net: "0.0.0.0", mask: 0, via: "203.0.113.1"}, {net: "10.50.0.0", mask: 16, via: "192.168.20.254", metric: 5}]);
    assert.deepEqual(cfg.helpers, {"Gi0/1.10": "192.168.20.5"});
    const pool = cfg.dhcp.pools[0];
    assert.deepEqual({name: pool.name, net: pool.net, mask: pool.mask, gateway: pool.gateway, dns: pool.dns, options: pool.options},
        {name: "LAN10", net: "192.168.10.0", mask: 24, gateway: "192.168.10.1", dns: ["198.51.100.53", "8.8.8.8"], options: {150: "192.168.10.5"}});
    assert.equal(pool.start, "192.168.10.1");
    assert.equal(pool.end, "192.168.10.254");
    assert.equal(pool.excluded.length, 10);
    assert.ok(pool.excluded.includes("192.168.10.10") && !pool.excluded.includes("192.168.10.11"));
    assert.equal(cfg.dhcp.enabled, true);
    assert.deepEqual(cfg.nat.inside, ["Gi0/1.10", "Gi0/1.20"]);
    assert.deepEqual(cfg.nat.outside, ["Gi0/0"]);
    assert.deepEqual(cfg.nat.overload, {acl: "1", outIf: "Gi0/0"});
    assert.deepEqual(cfg.nat.static, [{proto: "tcp", insideIp: "192.168.20.5", insidePort: 80, outsidePort: 8080, outIf: "Gi0/0"}]);
    assert.deepEqual(cfg.acls["1"], [{action: "permit", proto: "ip", src: "192.168.0.0", srcWild: "0.0.255.255", dst: "any", dstWild: ""}]);
    assert.deepEqual(cfg.acls.WEB, [
        {action: "permit", proto: "tcp", src: "any", srcWild: "", dst: "192.168.20.5", dstWild: "0.0.0.0", port: 80},
        {action: "permit", proto: "udp", src: "192.168.20.0", srcWild: "0.0.0.255", dst: "any", dstWild: "", port: "5000-5010"},
        {action: "deny", proto: "ip", src: "any", srcWild: "", dst: "any", dstWild: ""}]);
    assert.deepEqual(cfg.aclBind, {"Gi0/1.20": {in: "WEB"}});
    // səhvlər: üst-üstə düşən şəbəkə, yararsız maska, şəbəkə ünvanı, eyni VLAN iki alt-interfeysdə
    lab.run("r1", ["conf t", "interface gi0/2"]);
    assert.match(run(lab, "r1", "ip address 192.168.10.77 255.255.255.0"), /% 192\.168\.10\.0 overlaps with GigabitEthernet0\/1\.10/);
    assert.match(run(lab, "r1", "ip address 10.0.0.1 255.0.255.0"), /% Bad mask 255\.0\.255\.0 for address 10\.0\.0\.1/);
    assert.match(run(lab, "r1", "ip address 10.0.0.0 255.255.255.0"), /% Bad mask \/24 for address 10\.0\.0\.0/);
    assert.match(run(lab, "r1", ["interface gi0/1.30", "encapsulation dot1q 10"]), /same VID \(10\) is not permitted/);
    assert.match(run(lab, "r1", ["exit", "ip route 10.1.1.0 255.255.0.0 1.1.1.1"]), /% Inconsistent address and mask/);
    assert.match(run(lab, "r1", "router ospf 1"), /not supported in this NOS image/);
    lab.run("r1", ["no ip route 10.50.0.0 255.255.0.0", "no access-list 1", "no interface gi0/1.30", "no ip dhcp pool LAN10"]);
    assert.equal(cfg.routes.length, 1);
    assert.equal(cfg.acls["1"], undefined);
    assert.equal(cfg.subifs["Gi0/1.30"], undefined);
    assert.equal(cfg.dhcp.pools.length, 0);
});

test("L3 switch: ip routing, SVIs, routed port; firewall: zones, members and policies", async () => {
    const lab = await world();
    lab.run("core", ["enable", "conf t", "ip routing", "vlan 10", "vlan 20", "interface vlan 10", "ip address 10.0.10.1 255.255.255.0",
        "ip helper-address 10.0.20.5", "interface vlan 20", "ip address 10.0.20.1 255.255.255.0", "shutdown",
        "interface te0/1", "no switchport", "ip address 10.255.0.2 255.255.255.252", "exit", "ip route 0.0.0.0 0.0.0.0 10.255.0.1"]);
    const core = lab.dev("core");
    assert.equal(core.cfg.ipRouting, true);
    assert.deepEqual(core.cfg.svis[10], {ip: "10.0.10.1", mask: 24, admin: true});
    assert.equal(core.cfg.svis[20].admin, false);
    assert.equal(core.cfg.helpers.Vlan10, "10.0.20.5");
    assert.equal(lab.port("core:Te0/1").l2, null);
    assert.deepEqual(lab.port("core:Te0/1").l3, {ip: "10.255.0.2", mask: 30, dhcp: false});
    lab.run("core", ["interface te0/1", "switchport"]);
    assert.equal(lab.port("core:Te0/1").l3, null);
    assert.equal(lab.port("core:Te0/1").l2.mode, "access");

    const out = run(lab, "fw", ["enable", "conf t", "zone security LAN", "zone security WAN", "zone security DMZ", "exit",
        "interface gi0/0", "ip address 203.0.113.2 255.255.255.0", "zone-member security WAN", "no shut",
        "interface gi0/1", "ip address 192.168.1.1 255.255.255.0", "zone-member security LAN", "no shut",
        "interface gi0/2", "zone-member security NOPE", "zone-member security DMZ", "exit",
        "policy from LAN to WAN permit ip any any",
        "policy from WAN to DMZ permit tcp any 172.16.0.10 80,443 log",
        "policy from LAN to DMZ deny tcp 192.168.1.0/24 172.16.0.0/24 22",
        "policy from LAN to MARS permit ip any any"]);
    const fw = lab.dev("fw").cfg;
    assert.deepEqual(fw.zones, {LAN: ["Gi0/1"], WAN: ["Gi0/0"], DMZ: ["Gi0/2"]});
    assert.match(out, /Security zone NOPE does not exist/);
    assert.match(out, /Zone MARS does not exist/);
    assert.deepEqual(fw.policies, [
        {from: "LAN", to: "WAN", action: "permit", proto: "ip", src: "any", dst: "any", port: "any"},
        {from: "WAN", to: "DMZ", action: "permit", proto: "tcp", src: "any", dst: "172.16.0.10", port: "80,443", log: true},
        {from: "LAN", to: "DMZ", action: "deny", proto: "tcp", src: "192.168.1.0/24", dst: "172.16.0.0/24", port: 22}]);
    assert.match(run(lab, "fw", "do show policy"), /10\s+LAN\s+WAN\s+permit\s+ip\s+any\s+any\s+any/);
    assert.match(run(lab, "fw", "do show zone security"), /zone WAN\n {2}Member Interfaces:\n {4}GigabitEthernet0\/0/);
    lab.run("fw", ["no policy from LAN to DMZ deny tcp 192.168.1.0/24 172.16.0.0/24 22", "interface gi0/2", "no zone-member security"]);
    assert.equal(fw.policies.length, 2);
    assert.deepEqual(fw.zones.DMZ, []);
});

test("management plane: enable secret, banner, users, line vty → ssh/telnet services", async () => {
    const lab = await world();
    const s = lab.cli("sw1");
    lab.run("sw1", ["enable", "conf t", "enable secret Lab-2026", "banner motd #Yalniz icazeli girish#", "ip domain-name lab.example.az",
        "username admin privilege 15 secret Admin-123", "line vty 0 4", "password vty-pass", "login", "transport input ssh", "end", "disable"]);
    const dev = lab.dev("sw1");
    assert.match(dev.cfg.enableSecret, /^\$9\$/);
    assert.ok(!JSON.stringify(dev.cfg).includes("Lab-2026"), "enable secret açıq mətnlə saxlanmır");
    assert.equal(dev.cfg.banner, "Yalniz icazeli girish");
    assert.deepEqual(dev.cfg.lines.vty, {password: "vty-pass", login: true, transport: ["ssh"]});
    assert.deepEqual(dev.services.map(x => [x.name, x.up]), [["telnet", false], ["ssh", true]]);
    // enable → parol soruşulur, giriş gizlidir
    let res = s.exec("enable");
    assert.equal(res.secret, true);
    assert.equal(s.prompt(), "Password: ");
    res = s.exec("wrong");
    assert.equal(s.prompt(), "Password: ");
    s.exec("Lab-2026");
    assert.equal(s.prompt(), "SW1#");
    // üç səhv cəhd
    s.exec("disable");
    s.exec("enable");
    s.exec("a");
    s.exec("b");
    assert.match(s.exec("c").lines.join("\n"), /% Bad secrets/);
    assert.equal(s.prompt(), "SW1>");
    // transport telnet + login local
    s.exec("enable");
    s.exec("Lab-2026");
    lab.run("sw1", ["conf t", "line vty 0 4", "transport input telnet ssh", "login local", "end"]);
    assert.deepEqual(dev.services.map(x => [x.name, x.up]), [["telnet", true], ["ssh", true]]);
    lab.run("sw1", ["conf t", "no username admin", "end"]);
    assert.deepEqual(dev.services.map(x => x.up), [false, false], "login local, amma istifadəçi yoxdur → giriş mümkün deyil");
    // çoxsətirli banner
    lab.run("sw1", ["conf t", "banner motd #", "Birinci setir", "Ikinci setir #", "end"]);
    assert.equal(dev.cfg.banner, "Birinci setir\nIkinci setir ");
});

test("line vty access-class: stored on the line, mirrored to the ssh/telnet services, shown in running-config and show line", async () => {
    const lab = await world();
    const out = run(lab, "sw1", ["enable", "conf t", "ip access-list standard MGMT", "permit 192.168.10.0 0.0.0.255", "exit",
        "line vty 0 4", "password vty-pass", "login", "transport input ssh telnet", "access-class NOPE in", "access-class MGMT in", "end"]);
    const dev = lab.dev("sw1");
    assert.match(out, /% Warning: access-list NOPE is not defined yet/);
    assert.equal(dev.cfg.lines.vty.accessClass, "MGMT");
    assert.deepEqual(dev.services.map(x => [x.name, x.up, x.acl]), [["telnet", true, "MGMT"], ["ssh", true, "MGMT"]]);
    assert.match(run(lab, "sw1", "show running-config"), /\nip access-list standard MGMT\n permit 192\.168\.10\.0 0\.0\.0\.255\n[\s\S]*\nline vty 0 4\n access-class MGMT in\n password vty-pass\n login\n transport input ssh telnet\n/);
    const line = run(lab, "sw1", "show line");
    assert.match(line, /Tty Typ\s+Tx\/Rx\s+A\s+Modem\s+Roty AccO AccI\s+Uses/);
    assert.match(line, /\n\*\s+0 CTY\s+-\s+-\s+-\s+-\s+-\s+0/);
    assert.match(line, /\n\s+1 VTY\s+-\s+-\s+-\s+-\s+MGMT\s+0/);
    assert.match(line, /Line vty 0 4: transport input ssh telnet, access-class in: MGMT/);
    assert.match(run(lab, "sw1", "show access-lists"), /Standard IP access list MGMT/);
    // konsol xəttində və səhv adla «no» rədd olunur; düzgün «no» həm xətdən, həm xidmətlərdən silir
    const bad = run(lab, "sw1", ["conf t", "line con 0", "access-class MGMT in", "line vty 0 4", "no access-class OTHER in", "end"]);
    assert.match(bad, /configure it on vty lines/);
    assert.match(bad, /Access class OTHER is not applied to this line/);
    assert.equal(dev.cfg.lines.vty.accessClass, "MGMT");
    assert.equal(dev.cfg.lines.con?.accessClass, undefined);
    lab.run("sw1", ["conf t", "line vty 0 4", "no access-class MGMT in", "end"]);
    assert.equal("accessClass" in dev.cfg.lines.vty, false);
    assert.deepEqual(dev.services.map(x => "acl" in x), [false, false]);
    assert.match(run(lab, "sw1", "show line"), /access-class in: not set \(any source may connect\)/);
    lab.run("sw1", ["conf t", "line vty 0 4", "access-class 10 in", "no access-class", "end"]);
    assert.equal("accessClass" in dev.cfg.lines.vty, false);
    // kömək və interfeysə bağlama: L2 kommutatorda ACL yalnız idarəetmə üçündür
    const s = lab.cli("sw1");
    s.exec("conf t");
    s.exec("line vty 0 4");
    assert.match(s.help("access-class ").join("\n"), /WORD\s+IP access list \(standard or extended\)/);
    s.exec("interface gi0/1");
    assert.match(s.exec("ip access-group MGMT in").lines.join("\n"), /% Invalid input detected/);
});

test("firewall policy to self: grammar, reserved zone names, running-config, show policy and '?' help", async () => {
    const lab = await world();
    const out = run(lab, "fw", ["enable", "conf t", "zone security self", "zone security any", "zone security LAN", "zone security WAN", "exit",
        "policy from LAN to self permit tcp 192.168.1.0/24 any 22,443",
        "policy from WAN to self deny ip any any log",
        "policy from any to self permit icmp any any",
        "policy from self to WAN permit ip any any",
        "policy from MARS to self permit ip any any"]);
    const fw = lab.dev("fw").cfg;
    assert.match(out, /'self' is a reserved zone name/);
    assert.match(out, /'any' is a reserved zone name/);
    assert.match(out, /'self' is valid only as the destination zone/);
    assert.match(out, /Zone MARS does not exist/);
    assert.deepEqual(Object.keys(fw.zones), ["LAN", "WAN"]);
    assert.deepEqual(fw.policies, [
        {from: "LAN", to: "self", action: "permit", proto: "tcp", src: "192.168.1.0/24", dst: "any", port: "22,443"},
        {from: "WAN", to: "self", action: "deny", proto: "ip", src: "any", dst: "any", port: "any", log: true},
        {from: "any", to: "self", action: "permit", proto: "icmp", src: "any", dst: "any", port: "any"}]);
    assert.match(run(lab, "fw", "do show running-config"), /\npolicy from LAN to self permit tcp 192\.168\.1\.0\/24 any 22,443\npolicy from WAN to self deny ip any any log\npolicy from any to self permit icmp any any\n/);
    const table = run(lab, "fw", "do show policy");
    assert.match(table, /20\s+WAN\s+self\s+deny\s+ip\s+any\s+any\s+any log/);
    assert.match(table, /Traffic to the firewall itself \(To = self\) is permitted by default/);
    const s = lab.cli("fw");
    assert.match(s.help("policy from WAN to ").join("\n"), /WORD\s+Destination zone name, any, or self = traffic addressed to the firewall itself .*permitted by default/);
    lab.run("fw", ["no policy from WAN to self deny ip any any"]);
    assert.equal(fw.policies.length, 2);
});

test("sub-mode commands fall through to global config (interface → vlan → interface)", async () => {
    const lab = await world();
    const s = lab.cli("sw1");
    lab.run("sw1", ["enable", "conf t", "interface gi0/1", "vlan 77"]);
    assert.equal(s.prompt(), "SW1(config-vlan)#");
    s.exec("interface gi0/2");
    assert.equal(s.prompt(), "SW1(config-if)#");
    s.exec("hostname EDGE-SW");
    assert.equal(s.prompt(), "EDGE-SW(config)#");
    s.exec("interface gi0/3");
    assert.match(s.exec("bogus").lines.join("\n"), /% Invalid input detected/);
    assert.equal(s.prompt(), "EDGE-SW(config-if)#", "səhv əmr rejimi dəyişmir");
    assert.equal(lab.cli("sw1").signal("ctrl-z").lines.some(l => String(l).includes("%SYS-5-CONFIG_I")), true);
    assert.equal(s.prompt(), "EDGE-SW#");
});
