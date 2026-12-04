"use strict";
// İT laboratoriyası — ENDPOINTS (kompüter): əmr sətri çıxışları, DHCP/APIPA, statik ünvan, konsol kabeli,
// telnet/ssh iç-içə sessiyalar, Wi‑Fi, saxta brauzerin HTTP qatı və `wifi` / `http` yoxlamaları.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {makeLab, text, setIp, load} = require("./itlab_endpoints_stub");

function office(lab) {
    lab.add("sw", {id: "sw1", name: "SW1"});
    lab.add("pc", {id: "pc1", name: "PC1"});
    lab.add("pc", {id: "pc2", name: "PC2"});
    lab.connect("pc1:eth0", "sw1:Gi0/1");
    lab.connect("pc2:eth0", "sw1:Gi0/2");
}

test("pc_net: mask helpers and static validation speak Azerbaijani", async () => {
    const N = await load("itlab/sim/pc_net.js");
    assert.equal(N.prefixToMask(24), "255.255.255.0");
    assert.equal(N.maskToPrefix("255.255.255.192"), 26);
    assert.equal(N.maskToPrefix("255.0.255.0"), -1);
    assert.equal(N.maskToPrefix("/16"), 16);
    assert.equal(N.validateStatic({ip: "192.168.1.300", mask: 24}).field, "ip");
    assert.equal(N.validateStatic({ip: "192.168.1.0", mask: 24}).field, "ip");
    assert.equal(N.validateStatic({ip: "192.168.1.255", mask: "255.255.255.0"}).field, "ip");
    assert.equal(N.validateStatic({ip: "192.168.1.10", mask: 24, gateway: "192.168.2.1"}).field, "gateway");
    assert.match(N.validateStatic({ip: "192.168.1.10", mask: 24, gateway: "192.168.2.1"}).error, /alt şəbəkədə/);
    const ok = N.validateStatic({ip: "10.0.0.5", mask: "255.255.255.0", gateway: "10.0.0.1", dns: "10.0.0.2, 8.8.8.8"});
    assert.deepEqual(ok.value, {ip: "10.0.0.5", mask: 24, gateway: "10.0.0.1", dns: ["10.0.0.2", "8.8.8.8"]});
});

test("setStatic writes the contract keys; ipconfig and ping print the authentic lines", async () => {
    const {lab} = await makeLab();
    office(lab);
    assert.equal(lab.pc.setStatic("pc1", {ip: "192.168.10.11", mask: 24, gateway: "192.168.10.1", dns: ["192.168.10.5"]}).ok, true);
    assert.equal(lab.pc.setStatic("pc2", {ip: "192.168.10.12", mask: "255.255.255.0"}).ok, true);
    assert.deepEqual(lab.port("pc1:eth0").l3, {ip: "192.168.10.11", mask: 24, dhcp: false});
    assert.equal(lab.dev("pc1").cfg.gateway, "192.168.10.1");
    assert.deepEqual(lab.dev("pc1").cfg.dns, ["192.168.10.5"]);
    assert.equal(lab.pc.setStatic("pc1", {ip: "999.1.1.1", mask: 24}).ok, false);

    const [ipc, all] = lab.run("pc1", ["ipconfig", "ipconfig /all"]);
    assert.match(ipc, /Workstation OS IP Configuration/);
    assert.match(ipc, /Ethernet adapter Ethernet:/);
    assert.match(ipc, / {3}IPv4 Address\. \. \. \. \. \. \. \. \. \. \. : 192\.168\.10\.11/);
    assert.match(ipc, / {3}Subnet Mask \. \. \. \. \. \. \. \. \. \. \. : 255\.255\.255\.0/);
    assert.match(ipc, / {3}Default Gateway \. \. \. \. \. \. \. \. \. : 192\.168\.10\.1/);
    assert.match(all, /Physical Address\. \. \. \. \. \. \. \. \. : 02-1A-C0-/);
    assert.match(all, /DHCP Enabled\. \. \. \. \. \. \. \. \. \. \. : No/);
    assert.match(all, /DNS Servers \. \. \. \. \. \. \. \. \. \. \. : 192\.168\.10\.5/);

    const [ok] = lab.run("pc1", "ping 192.168.10.12");
    assert.match(ok, /Pinging 192\.168\.10\.12 with 32 bytes of data:/);
    assert.equal(ok.match(/Reply from 192\.168\.10\.12: bytes=32 time<1ms TTL=128/g).length, 4);
    assert.match(ok, /Packets: Sent = 4, Received = 4, Lost = 0 \(0% loss\),/);
    assert.match(ok, /Minimum = 0ms, Maximum = 0ms, Average = 0ms/);

    const [two] = lab.run("pc1", "ping -n 2 192.168.10.12");
    assert.equal(two.match(/Reply from/g).length, 2);
    const [cont] = lab.run("pc1", "ping -t 192.168.10.12");
    assert.match(cont, /Control-C/);

    const [dead] = lab.run("pc1", "ping 192.168.10.99");              // eyni alt şəbəkə, host yoxdur → ARP alınmır
    assert.equal(dead.match(/Reply from 192\.168\.10\.11: Destination host unreachable\./g).length, 4);
    lab.dev("pc1").cfg.gateway = "";
    const [far] = lab.run("pc1", "ping 8.8.8.8");                     // şlüz yoxdur
    assert.match(far, /PING: transmit failed\. General failure\./);
    assert.match(far, /Lost = 4 \(100% loss\)/);
    const [nx] = lab.run("pc1", "ping yoxdur.lab");
    assert.match(nx, /Ping request could not find host yoxdur\.lab\. Please check the name and try again\./);

    lab.disconnect(lab.port("pc2:eth0").link);
    const [timeout] = lab.run("pc1", "ping 192.168.10.12");
    assert.match(timeout, /Destination host unreachable|Request timed out/);
    const [unplugged] = lab.run("pc2", "ipconfig");
    assert.match(unplugged, /Media State \. \. \. \. \. \. \. \. \. \. \. : Media disconnected/);
    assert.doesNotMatch(unplugged, /IPv4 Address/);
});

test("request timed out is the default mapping for far-end failures", async () => {
    const {lab} = await makeLab();
    office(lab);
    lab.pc.setStatic("pc1", {ip: "10.0.0.1", mask: 24});
    lab.engine.ping = (src, ip, {count}) => ({ok: false, sent: count, recv: 0, rtt: [], reason: "fw-deny", hops: [{dev: "pc1"}, {dev: "fw1", action: "deny"}]});
    const [out] = lab.run("pc1", "ping 10.0.0.9");
    assert.equal(out.match(/Request timed out\./g).length, 4);
    assert.match(out, /Received = 0, Lost = 4 \(100% loss\)/);
    lab.engine.ping = (src, ip, {count}) => ({ok: true, sent: count, recv: count - 1, rtt: [2.2, 1.7, 3.4], reason: "ok", hops: [{dev: "r1", action: "route"}, {dev: "pc2", action: "deliver"}]});
    const [warm] = lab.run("pc1", "ping 10.0.0.9");
    assert.equal(warm.match(/Request timed out\./g).length, 1, "ilk paket ARP gözləməsində itir");
    assert.match(warm, /Reply from 10\.0\.0\.9: bytes=32 time=2ms TTL=127/);
    assert.match(warm, /Received = 3, Lost = 1 \(25% loss\)/);
});

test("DHCP: renew takes a lease; no server → APIPA 169.254.x.x like a real workstation", async () => {
    const {lab} = await makeLab();
    office(lab);
    assert.equal(lab.port("pc1:eth0").l3.dhcp, true, "yeni kompüter DHCP rejimində gəlir");
    const [fail] = lab.run("pc1", "ipconfig /renew");
    assert.match(fail, /unable to contact your DHCP server\. Request has timed out\./);
    assert.match(fail, /Autoconfiguration IPv4 Address\. \. : 169\.254\.\d+\.\d+/);
    assert.match(fail, /Subnet Mask \. \. \. \. \. \. \. \. \. \. \. : 255\.255\.0\.0/);
    assert.match(lab.port("pc1:eth0").l3.ip, /^169\.254\./);
    assert.equal(lab.pc.status("pc1").state, "limited");

    lab.add("srv", {id: "dhcp1", cfg: {dhcp: {enabled: true, leases: {}, pools: [{name: "LAN", net: "192.168.10.0", mask: 24, gateway: "192.168.10.1", dns: ["192.168.10.5"], start: "192.168.10.100", end: "192.168.10.200", options: {}}]}}});
    setIp(lab, "dhcp1:eth0", "192.168.10.5");
    lab.connect("dhcp1:eth0", "sw1:Gi0/3");
    const [ok] = lab.run("pc1", "ipconfig /renew");
    assert.match(ok, /IPv4 Address\. \. \. \. \. \. \. \. \. \. \. : 192\.168\.10\.100/);
    assert.match(ok, /Default Gateway \. \. \. \. \. \. \. \. \. : 192\.168\.10\.1/);
    assert.deepEqual(lab.dev("pc1").cfg.dns, ["192.168.10.5"]);
    assert.match(lab.run("pc1", "ipconfig /all")[0], /DHCP Server \. \. \. \. \. \. \. \. \. \. \. : 192\.168\.10\.5/);

    lab.tick(6);                                                     // PC2 hələ ünvansızdır → dövri cəhd özü alır
    assert.equal(lab.port("pc2:eth0").l3.ip, "192.168.10.101");
    const [rel] = lab.run("pc1", "ipconfig /release");
    assert.doesNotMatch(rel, /IPv4 Address/);
    assert.equal(lab.port("pc1:eth0").l3.ip, "");
    assert.equal(lab.pc.setDhcp("pc1").ok, true);
    lab.pc.setStatic("pc1", {ip: "192.168.10.50", mask: 24});
    assert.match(lab.run("pc1", "ipconfig /renew")[0], /no adapter is in the state permissible/);
});

test("other commands: tracert, nslookup, arp, route print, netstat, hostname, getmac, help, unknown", async () => {
    const {lab} = await makeLab();
    office(lab);
    lab.pc.setStatic("pc1", {ip: "192.168.10.11", mask: 24, gateway: "192.168.10.1", dns: ["192.168.10.12"]});
    lab.pc.setStatic("pc2", {ip: "192.168.10.12", mask: 24});
    lab.dev("pc2").cfg.dnsZone = {"intranet.lab": "192.168.10.12"};
    const out = lab.run("pc1", ["tracert 192.168.10.12", "nslookup intranet.lab", "nslookup yox.lab", "arp -a", "route print", "netstat -an", "hostname", "getmac", "help", "foo", "ver", "whoami"]);
    assert.match(out[0], /Tracing route to 192\.168\.10\.12 over a maximum of 30 hops/);
    assert.match(out[0], / {2}1 {4}<1 ms {4}<1 ms {4}<1 ms {2}192\.168\.10\.12/);
    assert.match(out[0], /Trace complete\./);
    assert.match(out[1], /Address: {2}192\.168\.10\.12\n\nName: {4}intranet\.lab\nAddress: {2}192\.168\.10\.12/);
    assert.match(out[2], /\*\*\* UnKnown can't find yox\.lab: Non-existent domain/);
    assert.match(out[3], /Interface: 192\.168\.10\.11 --- 0x4/);
    assert.match(out[3], /192\.168\.10\.12 +02-1a-c0-[0-9a-f-]+ +dynamic/);
    assert.match(out[4], /Network Destination +Netmask +Gateway +Interface +Metric/);
    assert.match(out[4], / +0\.0\.0\.0 +0\.0\.0\.0 +192\.168\.10\.1 +192\.168\.10\.11 +25/);
    assert.match(out[4], /192\.168\.10\.0 +255\.255\.255\.0 +On-link +192\.168\.10\.11/);
    assert.match(out[5], /TCP +0\.0\.0\.0:135 +0\.0\.0\.0:0 +LISTENING/);
    assert.equal(out[6].trim(), "PC1");
    assert.match(out[7], /02-1A-C0-[0-9A-F-]+ +\\Device\\Tcpip_\{eth0\}/);
    assert.match(out[8], /IPCONFIG/);
    assert.match(out[9], /'foo' is not recognized as an internal or external command,/);
    assert.match(out[10], /Workstation OS \[Version/);
    assert.match(out[11], /pc1\\student/);
    const s = lab.cli("pc1");
    assert.equal(s.kind, "pc");
    assert.equal(s.prompt(), "C:\\Users\\student>");
    assert.deepEqual(s.complete("ipc"), {line: "ipconfig ", options: []});
    assert.deepEqual(s.complete("ipconfig /re").options, ["/release", "/renew"]);
    assert.equal(s.exec("cls").clear, true);
    assert.match(s.banner()[0], /^Workstation OS \[Version/);
});

test("console cable opens the device's own session; telnet/ssh nest and exit returns", async () => {
    const {lab} = await makeLab();
    office(lab);
    const made = [];
    lab.sessions.register("fake-nos", {
        match: d => d.kind === "switch" || d.kind === "server",
        create(l, dev) {
            const st = {mode: ">", log: []};
            made.push(st);
            return {
                kind: "nos", banner: () => [`${dev.name} con0 is now available`], prompt: () => dev.name + st.mode,
                exec(line) {
                    st.log.push(line);
                    if (line === "enable") st.mode = "#";
                    else if (line === "configure terminal") st.mode = "(config)#";
                    else if (line === "exit" && st.mode === "(config)#") st.mode = "#";
                    return {lines: [`ran: ${line}`]};
                },
                complete: line => ({line, options: []}),
            };
        },
    });
    const pc = lab.cli("pc1");
    assert.match(text(pc.exec("console").lines), /No serial device found\./);
    lab.connect("pc1:usb0", "sw1:console", "console");
    assert.equal(lab.pc.consoleLinks("pc1").length, 1);
    const opened = text(pc.exec("console").lines);
    assert.match(opened, /Serial line COM3 opened \(9600 baud/);
    assert.match(opened, /SW1 con0 is now available/);
    assert.equal(pc.prompt(), "SW1>");
    pc.exec("enable");
    pc.exec("configure terminal");
    assert.equal(pc.prompt(), "SW1(config)#");
    assert.equal(lab.cli("sw1").prompt(), "SW1(config)#", "konsol — cihazın ÖZ sessiyasıdır");
    pc.exec("exit");
    assert.equal(pc.prompt(), "SW1#", "konfiq rejimində exit bir pillə qalxır");
    assert.match(text(pc.exec("~.").lines), /serial line closed/);
    assert.equal(pc.prompt(), "C:\\Users\\student>");

    lab.pc.setStatic("pc1", {ip: "192.168.10.11", mask: 24});
    lab.add("srv", {id: "srv1", name: "srv1"});
    setIp(lab, "srv1:eth0", "192.168.10.20");
    lab.connect("srv1:eth0", "sw1:Gi0/4");
    assert.match(text(pc.exec("telnet 192.168.10.20").lines), /Could not open connection to the host, on port 23: Connect failed/);
    const ask = pc.exec("ssh admin@192.168.10.20");
    assert.equal(ask.secret, true);
    assert.equal(pc.prompt(), "admin@192.168.10.20's password: ");
    assert.match(text(pc.exec("gizli").lines), /srv1 con0 is now available/);
    assert.equal(pc.prompt(), "srv1>");
    assert.match(text(pc.exec("exit").lines), /Connection to 192\.168\.10\.20 closed\./);
    assert.equal(pc.prompt(), "C:\\Users\\student>");
    pc.exec("ssh nobody@192.168.10.20");
    assert.match(text(pc.exec("x").lines), /Permission denied/);
    assert.match(text(pc.exec("ssh admin@192.168.10.77").lines), /Connection timed out/);
    assert.ok(made.length >= 2, "ssh təzə sessiya açır");
});

test("Wi‑Fi: scan, wrong key, connect + DHCP, AP SSID validation, wifi check", async () => {
    const {lab} = await makeLab();
    lab.add("swp", {id: "sw1"});
    lab.add("ap", {id: "ap1", name: "AP1"});
    lab.add("laptop", {id: "nb1", name: "NB1"});
    lab.connect("ap1:eth0", "sw1:Gi0/1");
    assert.equal(lab.pc.ap.setSsid("ap1", {name: "Ofis-WiFi", security: "wpa2", psk: "qisa"}).field, "psk");
    assert.equal(lab.pc.ap.setSsid("ap1", {name: "Ofis-WiFi", security: "wpa2", psk: "parol1234", vlan: 20}).ok, true);
    assert.equal(lab.pc.ap.setSsid("ap1", {name: "Qonaq", security: "open", vlan: 30, isolate: true}).ok, true);
    assert.equal(lab.pc.ap.setSsid("ap1", {name: "Qonaq"}).field, "name");
    assert.deepEqual(lab.dev("ap1").cfg.ssids[0], {name: "Ofis-WiFi", vlan: 20, security: "wpa2", psk: "parol1234", band: "dual", isolate: false, hidden: false});
    const scan = lab.pc.wifiScan("nb1");
    assert.deepEqual(scan.map(s => [s.ssid, s.security]).sort(), [["Ofis-WiFi", "wpa2"], ["Qonaq", "open"]]);
    assert.equal(lab.checks.run({type: "wifi", dev: "nb1", ssid: "Ofis-WiFi"}).ok, false);
    const bad = lab.pc.wifiConnect("nb1", "Ofis-WiFi", "sehvparol");
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, "bad-psk");
    const good = lab.pc.wifiConnect("nb1", "Ofis-WiFi", "parol1234");
    assert.equal(good.ok, true);
    assert.deepEqual(lab.dev("nb1").cfg.wifi, {ssid: "Ofis-WiFi", psk: "parol1234"});
    assert.match(lab.port("nb1:wifi").l3.ip, /^169\.254\./, "DHCP server yoxdur → APIPA");
    assert.equal(lab.checks.run({type: "wifi", dev: "nb1", ssid: "Ofis-WiFi"}).ok, true);
    assert.equal(lab.checks.run({type: "wifi", dev: "nb1", ssid: "Qonaq"}).ok, false);
    assert.equal(lab.pc.ap.clients("ap1")[0].dev, "nb1");
    assert.match(lab.run("nb1", "ipconfig")[0], /Wireless LAN adapter Wi-Fi:/);
    lab.disconnect(lab.port("ap1:eth0").link);                        // PoE kəsildi → AP söndü
    assert.equal(lab.pc.wifiState("nb1").associated, false);
    assert.equal(lab.pc.wifiScan("nb1").length, 0);
});

test("browser HTTP layer: page models, error codes, curl and the http check", async () => {
    const {lab} = await makeLab();
    office(lab);
    lab.add("srv", {id: "web1", name: "web1"});
    setIp(lab, "web1:eth0", "192.168.10.5");
    lab.connect("web1:eth0", "sw1:Gi0/3");
    lab.dev("web1").cfg.dnsZone = {"intranet.lab": "192.168.10.5"};
    const H = await load("itlab/sim/pc_http.js");
    assert.deepEqual(H.parseUrl("intranet.lab"), {ok: true, scheme: "http", host: "intranet.lab", port: 80, path: "/", href: "http" + "://intranet.lab"});
    assert.equal(H.parseUrl("https" + "://10.0.0.5:8443/x").port, 8443);
    assert.equal(H.parseUrl("bu ünvan deyil").ok, false);

    assert.equal(lab.pc.http("pc1", "192.168.10.5").code, "ERR_INTERNET_DISCONNECTED", "ünvansız kompüter");
    lab.pc.setStatic("pc1", {ip: "192.168.10.11", mask: 24});
    assert.equal(lab.pc.http("pc1", "intranet.lab").code, "DNS_PROBE_FINISHED_BAD_CONFIG");
    lab.pc.setStatic("pc1", {ip: "192.168.10.11", mask: 24, dns: ["192.168.10.5"]});
    assert.equal(lab.pc.http("pc1", "yox.lab").code, "DNS_PROBE_FINISHED_NXDOMAIN");
    const refused = lab.pc.http("pc1", "intranet.lab");
    assert.equal(refused.code, "ERR_CONNECTION_REFUSED");
    assert.match(refused.text, /rədd etdi/);
    assert.match(lab.run("pc1", "curl intranet.lab")[0], /curl: \(7\) Failed to connect to intranet\.lab port 80 .*Connection refused/);
    assert.equal(lab.checks.run({type: "http", from: "pc1", url: "intranet.lab"}).ok, false);

    lab.dev("web1").services.push({name: "http", proto: "tcp", port: 80, up: true, page: {title: "İntranet", body: ["Xoş gəlmisiniz", {list: ["Sənədlər", "Telefon kitabçası"]}]}});
    lab.changed("service");
    const page = lab.pc.http("pc1", "intranet.lab");
    assert.equal(page.ok, true);
    assert.equal(page.target, "web1");
    assert.equal(page.page.title, "İntranet");
    assert.match(lab.run("pc1", "curl intranet.lab")[0], /<title>İntranet<\/title>[\s\S]*Xoş gəlmisiniz[\s\S]*- Sənədlər/);
    assert.match(lab.run("pc1", "curl -I intranet.lab")[0], /HTTP\/1\.1 200 OK/);
    assert.equal(lab.checks.run({type: "http", from: "pc1", url: "intranet.lab", expect: "Telefon kitabçası"}).ok, true);
    assert.equal(lab.checks.run({type: "http", from: "pc1", to: "192.168.10.5", expect: "yoxdur"}).ok, false);
    lab.dev("web1").power.on = false;
    lab.changed("power");
    assert.equal(lab.pc.http("pc1", "192.168.10.5").code, "ERR_CONNECTION_TIMED_OUT");
    assert.equal(lab.pc.status("pc1").state, "connected");
});

test("module works without an engine (graceful degradation)", async () => {
    const {lab} = await makeLab({engine: false});
    office(lab);
    lab.pc.setStatic("pc1", {ip: "10.0.0.1", mask: 24});
    assert.match(lab.run("pc1", "ping 10.0.0.2")[0], /General failure/);
    assert.equal(lab.pc.setDhcp("pc2").ok, false);
    assert.equal(lab.pc.http("pc1", "10.0.0.2").ok, false);
    assert.ok(lab.checks.types().includes("wifi") && lab.checks.types().includes("http"));
});
