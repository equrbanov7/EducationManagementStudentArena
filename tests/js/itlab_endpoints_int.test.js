"use strict";
// İT laboratoriyası — ENDPOINTS inteqrasiya testi: REAL şəbəkə mühərriki + kataloq + NOS CLI ilə (sim/index.js).
// Başqa agentin modulu müvəqqəti yüklənməsə test ötürülür (skip) — ENDPOINTS-in öz testləri stub mühərriklə ayrıca işləyir.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

async function office(t) {
    let createFullLab;
    try { ({createFullLab} = await load("itlab/sim/index.js")); } catch (err) { t.skip(`sim/index.js yüklənmədi: ${err.message}`); return null; }
    const lab = createFullLab();
    const on = {on: true};
    lab.add("sw-24p", {id: "sw1", name: "SW1", ...on});
    lab.add("sw-24g", {id: "sw2", name: "SW2", ...on});
    lab.add("rt-4g", {id: "rt1", name: "RT1", ...on});
    lab.add("isp", {id: "isp1"});
    lab.add("pbx-50", {id: "pbx1", name: "ATS", ...on});
    lab.add("pstn", {id: "pstn1"});
    lab.add("pc", {id: "pc1", name: "PC1", ...on});
    lab.add("laptop", {id: "nb1", name: "NB1", ...on});
    lab.add("ap-ac", {id: "ap1", name: "AP1"});
    for (const n of [1, 2, 3]) lab.add("phone-ip", {id: `ph${n}`, name: `T${n}`});
    const l3 = (end, ip) => { const p = lab.port(end); p.admin = true; Object.assign(p.l3, {ip, mask: 24, dhcp: false}); };
    l3("rt1:Gi0/0", "192.168.20.1");
    l3("rt1:Gi0/1", "203.0.113.2");
    Object.assign(lab.dev("rt1").cfg, {
        routes: [{net: "0.0.0.0", mask: 0, via: "203.0.113.1"}],
        nat: {inside: ["Gi0/0"], outside: ["Gi0/1"], overload: {acl: "any", outIf: "Gi0/1"}, static: []},
        dhcp: {enabled: true, leases: {}, pools: [{name: "LAN", net: "192.168.20.0", mask: 24, gateway: "192.168.20.1", dns: ["198.51.100.53"],
            start: "192.168.20.100", end: "192.168.20.199", excluded: [], options: {150: "192.168.20.5"}}]},
    });
    l3("pbx1:lan", "192.168.20.5");
    const links = [["rt1:Gi0/0", "sw1:Gi0/24"], ["rt1:Gi0/1", "isp1:Gi0/0"], ["pbx1:lan", "sw1:Gi0/23"], ["pc1:eth0", "sw1:Gi0/10"], ["ap1:eth0", "sw1:Gi0/5"],
        ["ph1:lan", "sw1:Gi0/1"], ["ph2:lan", "sw1:Gi0/2"], ["sw2:Gi0/1", "sw1:Gi0/20"], ["ph3:lan", "sw2:Gi0/2"]];
    for (const [a, b] of links) assert.equal(lab.connect(a, b).ok, true, `${a} ↔ ${b}`);
    lab.changed("scene");
    return lab;
}

test("real engine: DHCP lease, DNS, ping through NAT, tracert, browser and telnet (vty)", async t => {
    const lab = await office(t);
    if (!lab) return;
    const lease = lab.pc.setDhcp("pc1");
    assert.equal(lease.ok, true);
    assert.match(lab.port("pc1:eth0").l3.ip, /^192\.168\.20\.1\d\d$/);
    const [all, ping, trace, ns] = lab.run("pc1", ["ipconfig /all", "ping www.example.az", "tracert 198.51.100.80", "nslookup www.example.az"]);
    assert.match(all, /DHCP Enabled\. \. \. \. \. \. \. \. \. \. \. : Yes/);
    assert.match(all, /DHCP Server \. \. \. \. \. \. \. \. \. \. \. : 192\.168\.20\.1/);
    assert.match(ping, /Pinging www\.example\.az \[198\.51\.100\.80\] with 32 bytes of data:/);
    assert.equal(ping.match(/Reply from 198\.51\.100\.80: bytes=32 time[<=]\d+ms TTL=254/g).length, 4, "ISP-yə bir marşrutlaşdırıcı addımı → TTL 255−1");
    assert.match(trace, / {2}1 .*192\.168\.20\.1\n {2}2 .*203\.0\.113\.1/);
    assert.match(ns, /Name: {4}www\.example\.az\nAddress: {2}198\.51\.100\.80/);
    assert.equal(lab.pc.status("pc1").state, "connected");
    assert.equal(lab.checks.run({type: "http", from: "pc1", url: "www.example.az"}).ok, true);
    assert.equal(lab.pc.http("pc1", "yoxdur.example.az").code, "DNS_PROBE_FINISHED_NXDOMAIN");
    assert.equal(lab.pc.http("pc1", "192.168.20.77").code, "ERR_CONNECTION_TIMED_OUT");

    const pc = lab.cli("pc1");
    const denied = pc.exec("telnet 192.168.20.1");
    assert.match((denied.lines || []).join("\n"), /Password required, but none set/);
    assert.equal(pc.prompt(), "C:\\Users\\student>", "giriş rədd olundu → sessiya açılmır");
    lab.run("rt1", ["enable", "configure terminal", "line vty 0 4", "password lab123", "login", "end"]);
    assert.equal(pc.exec("telnet 192.168.20.1").secret, true);
    assert.equal(pc.prompt(), "Password: ");
    pc.exec("lab123");
    assert.equal(pc.prompt(), "RT1>");
    assert.match(pc.exec("exit").lines.join("\n"), /Connection to host lost\./);
    assert.equal(pc.prompt(), "C:\\Users\\student>");

    lab.disconnect(lab.port("pc1:eth0").link);
    assert.match(lab.run("pc1", "ping 192.168.20.1")[0], /PING: transmit failed\. General failure\./);
    assert.equal(lab.pc.status("pc1").state, "unplugged");
});

test("real engine: phones (PoE + DHCP option 150 + registration + call), Wi‑Fi and outside line", async t => {
    const lab = await office(t);
    if (!lab) return;
    const P = lab.voice.pbx;
    for (const n of [1, 2, 3]) {
        assert.equal(P.addExtension("pbx1", {num: `10${n}`, name: `Otaq ${n}`, secret: `s10${n}`}).ok, true);
        Object.assign(lab.dev(`ph${n}`).cfg.sip, {ext: `10${n}`, secret: `s10${n}`});
    }
    lab.changed("sip");
    assert.equal(lab.checks.run({type: "registered", phone: "ph1"}).ok, true, "PoE port + DHCP opsiya 150 → avtomatik qeydiyyat");
    assert.equal(lab.checks.run({type: "registered", phone: "ph2"}).ok, true);
    assert.equal(lab.voice.status("ph1").serverSource, "dhcp");
    const off = lab.checks.run({type: "registered", phone: "ph3"});
    assert.equal(off.ok, false);
    assert.match(off.detail, /PoE/, "PoE olmayan kommutatordakı telefon sönülüdür");
    assert.equal(lab.voice.poe.injector("ph3", true), true);
    assert.equal(lab.checks.run({type: "registered", phone: "ph3"}).ok, true, "injektorla işə düşür");

    assert.equal(lab.checks.run({type: "call", from: "ph1", to: "102"}).ok, true);
    const call = lab.voice.dial("ph1", "102");
    lab.tick(1);
    assert.equal(lab.voice.status("ph2").call.role, "ringing");
    assert.equal(lab.voice.answer(call.callId).audio, "ok");
    lab.tick(2);
    lab.voice.hangup(call.callId);
    assert.equal(P.cdr("pbx1")[0].result, "answered");

    assert.equal(lab.voice.dial("ph1", "90125550101").reason, "no-trunk");
    P.setTrunk("pbx1", {name: "Şəhər", port: "fxo1", prefix: "9"});
    lab.connect("pbx1:fxo1", "pstn1:line1", "phone-rj11");
    assert.equal(lab.checks.run({type: "call", from: "ph1", to: "90125550101"}).ok, true);

    assert.equal(lab.checks.run({type: "wifi", dev: "nb1", ssid: "Ofis"}).ok, false);
    assert.equal(lab.pc.ap.setSsid("ap1", {name: "Ofis", security: "wpa2", psk: "parol1234"}).ok, true);
    assert.equal(lab.pc.wifiScan("nb1")[0].ssid, "Ofis");
    assert.equal(lab.pc.wifiConnect("nb1", "Ofis", "yanlisparol").reason, "bad-psk");
    assert.equal(lab.pc.wifiConnect("nb1", "Ofis", "parol1234").ok, true);
    assert.equal(lab.checks.run({type: "wifi", dev: "nb1", ssid: "Ofis"}).ok, true);
    assert.equal(lab.pc.ap.clients("ap1")[0].dev, "nb1");
    assert.match(lab.run("nb1", "ping 192.168.20.1")[0], /Reply from 192\.168\.20\.1: bytes=32/);
    assert.match(lab.run("nb1", "ipconfig")[0], /Wireless LAN adapter Wi-Fi:[\s\S]*IPv4 Address/);
    assert.ok(JSON.stringify(lab.save()).length > 100, "dünya saf JSON kimi saxlanır");
});
