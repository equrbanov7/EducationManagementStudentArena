"use strict";
// İT laboratoriyası — şəbəkə mühərriki L3: router-on-a-stick, SVI, statik marşrutlar (qayıdış yolu), ACL,
// zonalı firewall (stateful), NAT/PAT + port yönləndirmə, traceroute.
const test = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

async function mk() {
    const {createLab} = await load("itlab/sim/lab.js");
    const {installNet} = await load("itlab/sim/engine.js");
    const lab = createLab();
    installNet(lab);
    const set = fn => { fn(); lab.changed("test"); };
    const pc = (id, addr, gw = "", extra = {}) => lab.add("pc", {id, on: true, cfg: {gateway: gw, ...(extra.cfg || {})}, ports: {eth0: {l3: {ip: addr, mask: 24}}}});
    const l2 = (end, patch) => set(() => Object.assign(lab.port(end).l2, patch));
    /** Marşrutlaşdırıcı interfeysi: ünvan + no shutdown. */
    const rif = (end, addr, mask = 24) => set(() => { const p = lab.port(end); p.admin = true; Object.assign(p.l3, {ip: addr, mask}); });
    return {lab, e: lab.engine, set, pc, l2, rif};
}

test("router-on-a-stick: alt-interfeyslər dot1q ilə VLAN-ları marşrutlaşdırır", async () => {
    const {lab, e, set, pc, l2} = await mk();
    lab.add("sw-24g", {id: "sw1", on: true});
    lab.add("rt-4g", {id: "r1", on: true});
    set(() => { lab.dev("sw1").cfg.vlans[10] = {name: "A"}; lab.dev("sw1").cfg.vlans[20] = {name: "B"}; });
    pc("pc10", "10.0.10.5", "10.0.10.1");
    pc("pc20", "10.0.20.5", "10.0.20.1");
    lab.connect("pc10:eth0", "sw1:Gi0/1");
    lab.connect("pc20:eth0", "sw1:Gi0/2");
    lab.connect("r1:Gi0/0", "sw1:Gi0/24");
    l2("sw1:Gi0/1", {vlan: 10});
    l2("sw1:Gi0/2", {vlan: 20});
    set(() => { lab.dev("r1").cfg.subifs = {"Gi0/0.10": {vlan: 10, ip: "10.0.10.1", mask: 24}, "Gi0/0.20": {vlan: 20, ip: "10.0.20.1", mask: 24}}; });
    const shut = e.ping("pc10", "10.0.20.5");
    assert.equal(shut.ok, false, "Gi0/0 hələ shutdown-dadır");
    assert.equal(shut.reason, "port-shutdown");
    set(() => { lab.port("r1:Gi0/0").admin = true; });
    const access = e.ping("pc10", "10.0.10.1");
    assert.equal(access.reason, "vlan-mismatch", "kommutator portu hələ access-dir — teqli alt-interfeysə çatmır");
    assert.match(access.detail, /trunk/);
    l2("sw1:Gi0/24", {mode: "trunk", allowed: "all"});
    const ok = e.ping("pc10", "10.0.20.5");
    assert.equal(ok.ok, true);
    assert.equal(ok.ttl, 127, "bir marşrutlaşdırıcıdan keçdi");
    const route = ok.hops.find(h => h.dev === "r1" && h.action === "route");
    assert.deepEqual([route.inIf, route.outIf], ["Gi0/0.10", "Gi0/0.20"]);
    assert.deepEqual(e.interfaces("r1").filter(i => i.kind === "sub").map(i => [i.id, i.oper, i.vlan]), [["Gi0/0.10", "up", 10], ["Gi0/0.20", "up", 20]]);
    assert.deepEqual(e.routeTable("r1").filter(r => r.type === "C").map(r => `${r.net}/${r.mask}`), ["10.0.10.0/24", "10.0.20.0/24"]);
    l2("sw1:Gi0/24", {allowed: [10]});
    assert.equal(e.ping("pc10", "10.0.20.5").ok, false);
    assert.equal(lab.checks.run({type: "cfg", dev: "r1", path: "cfg.subifs.Gi0/0.10.vlan", equals: 10}).ok, true);
});

test("SVI marşrutlaşdırması: L3 kommutator yalnız «ip routing» ilə VLAN-lar arası ötürür", async () => {
    const {lab, e, set, pc, l2} = await mk();
    const core = lab.add("sw-l3-24x", {id: "core", on: true});
    set(() => {
        core.cfg.vlans[10] = {name: "A"};
        core.cfg.vlans[20] = {name: "B"};
        core.cfg.svis = {10: {ip: "10.0.10.1", mask: 24}, 20: {ip: "10.0.20.1", mask: 24}};
    });
    pc("pc10", "10.0.10.5", "10.0.10.1");
    pc("pc20", "10.0.20.5", "10.0.20.1");
    lab.connect("pc10:eth0", "core:Gi0/1");
    l2("core:Gi0/1", {vlan: 10});
    l2("core:Gi0/2", {vlan: 20});
    assert.equal(e.interfaces("core").find(i => i.id === "Vlan20").oper, "down", "VLAN 20-də aktiv port yoxdur (autostate)");
    lab.connect("pc20:eth0", "core:Gi0/2");
    assert.equal(e.interfaces("core").find(i => i.id === "Vlan20").oper, "up");
    assert.equal(e.ping("pc10", "10.0.10.1").ok, true, "öz şlüzünə çatır");
    const no = e.ping("pc10", "10.0.20.5");
    assert.equal(no.ok, false);
    assert.equal(no.reason, "no-route");
    assert.match(no.detail, /routing/);
    set(() => { core.cfg.ipRouting = true; });
    const ok = e.ping("pc10", "10.0.20.5");
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.hops.filter(h => h.dev === "core" && h.action === "route").map(h => [h.inIf, h.outIf])[0], ["Vlan10", "Vlan20"]);
    assert.equal(lab.checks.run({type: "route", dev: "core", to: "10.0.20.5", if: "Vlan20"}).ok, true);
    set(() => { core.cfg.svis[20].admin = false; });
    assert.equal(e.ping("pc10", "10.0.20.5").ok, false);
});

async function threeRouters() {
    const ctx = await mk();
    const {lab, set, pc, rif} = ctx;
    for (const id of ["r1", "r2", "r3"]) lab.add("rt-4g", {id, on: true});
    pc("pcA", "10.1.0.10", "10.1.0.1");
    pc("pcB", "10.3.0.10", "10.3.0.1");
    lab.connect("pcA:eth0", "r1:Gi0/0");
    lab.connect("r1:Gi0/1", "r2:Gi0/0");
    lab.connect("r2:Gi0/1", "r3:Gi0/0");
    lab.connect("r3:Gi0/1", "pcB:eth0");
    rif("r1:Gi0/0", "10.1.0.1");
    rif("r1:Gi0/1", "10.12.0.1", 30);
    rif("r2:Gi0/0", "10.12.0.2", 30);
    rif("r2:Gi0/1", "10.23.0.1", 30);
    rif("r3:Gi0/0", "10.23.0.2", 30);
    rif("r3:Gi0/1", "10.3.0.1");
    const route = (dev, net, mask, via) => set(() => lab.dev(dev).cfg.routes.push({net, mask, via}));
    return {...ctx, route};
}

test("statik marşrutlar: üç marşrutlaşdırıcı, çatışmayan marşrut və qayıdış yolu", async () => {
    const {lab, e, route} = await threeRouters();
    const none = e.ping("pcA", "10.3.0.10");
    assert.equal(none.reason, "no-route");
    assert.match(none.detail, /r1/);
    route("r1", "10.3.0.0", 24, "10.12.0.2");
    const mid = e.ping("pcA", "10.3.0.10");
    assert.equal(mid.reason, "no-route");
    assert.match(mid.detail, /r2/, "indi r2-də marşrut çatmır");
    route("r2", "10.3.0.0", "255.255.255.0", "10.23.0.2");
    const back = e.ping("pcA", "10.3.0.10");
    assert.equal(back.ok, false);
    assert.equal(back.phase, "reply");
    assert.equal(back.reason, "no-route");
    assert.match(back.detail, /cavab geri qayıda bilmədi/);
    assert.match(back.detail, /r3/, "qayıdış marşrutu r3-də yoxdur");
    assert.equal(back.at.dev, "r3");
    route("r3", "0.0.0.0", 0, "10.23.0.1");
    assert.equal(e.ping("pcA", "10.3.0.10").reason, "no-route", "r2 hələ 10.1.0.0/24-ü tanımır");
    route("r2", "10.1.0.0", 24, "10.12.0.1");
    const ok = e.ping("pcA", "10.3.0.10");
    assert.equal(ok.ok, true);
    assert.equal(ok.ttl, 125);
    const tr = e.traceroute("pcA", "10.3.0.10");
    assert.equal(tr.ok, true);
    assert.deepEqual(tr.hops.map(h => h.ip), ["10.1.0.1", "10.12.0.2", "10.23.0.2", "10.3.0.10"]);
    assert.equal(e.lookup("r3", "10.1.0.10").type, "S*");
    assert.equal(lab.checks.run({type: "route", dev: "r1", to: "10.3.0.10", via: "10.12.0.2"}).ok, true);
    assert.equal(lab.checks.run({type: "ping", from: "pcA", to: "pcB"}).ok, true);
    // ən uzun prefiks: /32 host marşrutu ümumi marşrutu üstələyir
    route("r1", "10.3.0.10", 32, "10.12.0.3");
    assert.equal(e.lookup("r1", "10.3.0.10").via, "10.12.0.3");
    assert.equal(e.ping("pcA", "10.3.0.10").reason, "arp-fail");
});

test("marşrut dövrəsi TTL ilə aşkarlanır; link düşəndə diaqnoz «link-down»", async () => {
    const {lab, e, route, set} = await threeRouters();
    route("r1", "0.0.0.0", 0, "10.12.0.2");
    route("r2", "0.0.0.0", 0, "10.12.0.1");
    const loop = e.ping("pcA", "172.16.5.5");
    assert.equal(loop.reason, "ttl");
    assert.match(loop.detail, /dövrə/);
    const tr = e.traceroute("pcA", "172.16.5.5");
    assert.equal(tr.ok, false);
    assert.ok(tr.hops.length > 10);
    route("r1", "10.3.0.0", 24, "10.12.0.2");
    route("r2", "10.3.0.0", 24, "10.23.0.2");
    route("r3", "10.1.0.0", 24, "10.23.0.1");
    assert.equal(e.ping("pcA", "10.3.0.10").ok, true);
    set(() => { lab.port("r3:Gi0/1").admin = false; });
    const down = e.ping("pcA", "10.3.0.10");
    assert.equal(down.reason, "port-shutdown");
    assert.match(down.detail, /r3/);
    set(() => { lab.port("r3:Gi0/1").admin = true; lab.dev("pcB").power.on = false; });
    assert.equal(e.ping("pcA", "10.3.0.10").reason, "link-down");
    set(() => { lab.dev("pcB").power.on = true; lab.dev("pcB").os.state = "off"; });
    const os = e.ping("pcA", "10.3.0.10");
    assert.equal(os.reason, "not-booted");
    assert.match(os.detail, /əməliyyat sistemi/);
});

test("ACL: genişləndirilmiş qayda, gizli deny, giriş/çıxış istiqaməti", async () => {
    const {lab, e, route, set} = await threeRouters();
    route("r1", "10.3.0.0", 24, "10.12.0.2");
    route("r2", "10.3.0.0", 24, "10.23.0.2");
    route("r2", "10.1.0.0", 24, "10.12.0.1");
    route("r3", "10.1.0.0", 24, "10.23.0.1");
    set(() => { lab.dev("pcB").services = [{name: "http", proto: "tcp", port: 80, up: true}, {name: "ssh", proto: "tcp", port: 22, up: true}]; });
    assert.equal(e.tcp("pcA", "10.3.0.10", 80).ok, true);
    set(() => {
        lab.dev("r2").cfg.acls.WEB = [
            {action: "deny", proto: "tcp", src: "10.1.0.0", srcWild: "0.0.0.255", dst: "10.3.0.10", dstWild: "0.0.0.0", port: 22},
            {action: "permit", proto: "tcp", src: "any", dst: "any", port: 80},
            {action: "permit", proto: "tcp", src: "any", dst: "any", established: true},
        ];
        lab.dev("r2").cfg.aclBind = {"Gi0/0": {in: "WEB"}};
    });
    const ssh = e.tcp("pcA", "10.3.0.10", 22);
    assert.equal(ssh.reason, "acl-deny");
    assert.match(ssh.detail, /«WEB»/);
    assert.match(ssh.detail, /1-ci sətir/);
    assert.equal(e.tcp("pcA", "10.3.0.10", 80).ok, true);
    const icmp = e.ping("pcA", "10.3.0.10");
    assert.equal(icmp.reason, "acl-deny");
    assert.match(icmp.detail, /gizli «deny any»/);
    assert.equal(icmp.hops[icmp.hops.length - 1].action, "deny");
    // çıxış ACL-i cavabı kəsir → asimmetrik nasazlıq
    set(() => {
        lab.dev("r2").cfg.aclBind = {"Gi0/0": {out: "BACK"}};
        lab.dev("r2").cfg.acls.BACK = [{action: "deny", proto: "icmp", src: "any", dst: "any"}, {action: "permit", proto: "ip", src: "any", dst: "any"}];
    });
    const asym = e.ping("pcA", "10.3.0.10");
    assert.equal(asym.phase, "reply");
    assert.equal(asym.reason, "acl-deny");
    assert.match(asym.detail, /cavab geri qayıda bilmədi/);
    assert.equal(e.tcp("pcA", "10.3.0.10", 80).ok, true);
    // marşrutlaşdırıcının öz paketinə çıxış ACL-i tətbiq olunmur
    assert.equal(e.ping("r2", "10.1.0.10").ok, true);
});

test("zonalı firewall: standart qadağa, icazə qaydası, stateful cavab", async () => {
    const {lab, e, set, pc, rif} = await mk();
    const fw = lab.add("fw-200", {id: "fw1", on: true});
    pc("lan1", "192.168.1.10", "192.168.1.1");
    const web = pc("web1", "172.16.0.10", "172.16.0.1");
    set(() => { web.services = [{name: "http", proto: "tcp", port: 80, up: true}, {name: "ssh", proto: "tcp", port: 22, up: true}]; });
    lab.connect("lan1:eth0", "fw1:Gi0/1");
    lab.connect("web1:eth0", "fw1:Gi0/2");
    rif("fw1:Gi0/1", "192.168.1.1");
    rif("fw1:Gi0/2", "172.16.0.1");
    assert.equal(e.ping("lan1", "192.168.1.1").ok, true, "firewall-un öz ünvanı");
    const nozone = e.tcp("lan1", "172.16.0.10", 80);
    assert.equal(nozone.reason, "fw-deny");
    assert.match(nozone.detail, /zonaya aid deyil/);
    set(() => { fw.cfg.zones = {lan: ["Gi0/1"], dmz: ["Gi0/2"]}; });
    const deny = e.tcp("lan1", "172.16.0.10", 80);
    assert.equal(deny.reason, "fw-deny");
    assert.match(deny.detail, /«lan» → «dmz»/);
    set(() => { fw.cfg.policies = [{from: "lan", to: "dmz", action: "allow", proto: "tcp", src: "192.168.1.0/24", dst: "any", port: "80,443"}]; });
    const ok = e.tcp("lan1", "172.16.0.10", 80);
    assert.equal(ok.ok, true, "cavab dmz → lan qaydası olmadan qayıdır (stateful)");
    assert.ok(ok.replyHops.some(h => h.reply && /stateful/.test(h.note)));
    assert.equal(ok.hops[ok.hops.length - 1].action, "deliver");
    assert.equal(ok.hops[ok.hops.length - 1].dev, "web1", "uğurlu izin son hopu hədəfdir");
    assert.equal(e.tcp("lan1", "172.16.0.10", 22).reason, "fw-deny", "port 22 qaydada yoxdur");
    assert.equal(e.ping("lan1", "172.16.0.10").reason, "fw-deny", "ICMP-yə icazə yoxdur");
    assert.equal(e.tcp("web1", "192.168.1.10", 80).reason, "fw-deny", "dmz → lan yeni bağlantı qadağandır");
    set(() => { fw.cfg.policies.unshift({from: "lan", to: "dmz", action: "deny", proto: "tcp", src: "192.168.1.10", dst: "any", port: 80}); });
    const first = e.tcp("lan1", "172.16.0.10", 80);
    assert.equal(first.reason, "fw-deny");
    assert.match(first.detail, /1-ci qayda/);
});

async function edge() {
    const ctx = await mk();
    const {lab, set, pc, rif} = ctx;
    lab.add("isp", {id: "isp"});
    const r = lab.add("rt-4g", {id: "r1", on: true});
    lab.add("sw-8", {id: "sw1", on: true});
    pc("pc1", "192.168.1.10", "192.168.1.1", {cfg: {dns: ["198.51.100.53"]}});
    const srv = pc("srv1", "192.168.1.20", "192.168.1.1");
    set(() => { srv.services = [{name: "http", proto: "tcp", port: 8080, up: true}]; });
    lab.connect("pc1:eth0", "sw1:Gi0/1");
    lab.connect("srv1:eth0", "sw1:Gi0/2");
    lab.connect("r1:Gi0/1", "sw1:Gi0/8");
    lab.connect("r1:Gi0/0", "isp:Gi0/0");
    rif("r1:Gi0/1", "192.168.1.1");
    rif("r1:Gi0/0", "203.0.113.2");
    set(() => { r.cfg.routes.push({net: "0.0.0.0", mask: 0, via: "203.0.113.1"}); });
    return ctx;
}

test("NAT: NAT olmadan «nat-missing», PAT ilə internet, port yönləndirmə", async () => {
    const {lab, e, set} = await edge();
    assert.equal(e.ping("r1", "198.51.100.80").ok, true, "marşrutlaşdırıcının öz ictimai ünvanı ilə çıxışı var");
    const miss = e.ping("pc1", "198.51.100.80");
    assert.equal(miss.reason, "nat-missing");
    assert.match(miss.detail, /özəl ünvan/);
    assert.match(miss.detail, /NAT ümumiyyətlə qurulmayıb/);
    set(() => { lab.dev("r1").cfg.nat = {inside: ["Gi0/1"], outside: [], overload: {acl: "LAN", outIf: "Gi0/0"}, static: []}; });
    assert.match(e.ping("pc1", "198.51.100.80").detail, /ip nat outside/);
    set(() => { lab.dev("r1").cfg.nat.outside = ["Gi0/0"]; });
    assert.match(e.ping("pc1", "198.51.100.80").detail, /ACL/, "LAN ACL-i hələ yoxdur");
    set(() => { lab.dev("r1").cfg.acls.LAN = [{action: "permit", src: "192.168.1.0", srcWild: "0.0.0.255"}]; });
    const ok = e.ping("pc1", "198.51.100.80");
    assert.equal(ok.ok, true);
    const nat = ok.hops.find(h => h.action === "nat" && !h.reply);
    assert.match(nat.note, /192\.168\.1\.10 → 203\.0\.113\.2/);
    assert.ok(ok.replyHops.some(h => h.action === "nat" && h.reply), "cavab geri tərcümə olunur");
    assert.ok(ok.rtt[1] > 5, "internet gecikməsi");
    assert.equal(e.tcp("pc1", "www.example.az", 80).ok, true, "DNS + PAT + HTTP");
    assert.equal(e.resolve("pc1", "www.example.az").ip, "198.51.100.80");
    const pat = e.natTable("r1").find(row => row.kind === "pat" && row.proto === "tcp");
    assert.deepEqual([pat.insideLocal.ip, pat.insideGlobal.ip, pat.outside.ip, pat.outside.port], ["192.168.1.10", "203.0.113.2", "198.51.100.80", 80]);
    const tr = e.traceroute("pc1", "198.51.100.80");
    assert.deepEqual(tr.hops.map(h => h.ip), ["192.168.1.1", "203.0.113.1"]);
    // xaricdən daxilə: yönləndirmə olmadan bağlantı yoxdur
    assert.equal(e.tcp("isp", "203.0.113.2", 80).reason, "service-down");
    set(() => { lab.dev("r1").cfg.nat.static.push({proto: "tcp", insideIp: "192.168.1.20", insidePort: 8080, outsidePort: 80}); });
    const fwd = e.tcp("isp", "203.0.113.2", 80);
    assert.equal(fwd.ok, true);
    assert.equal(fwd.target, "srv1");
    assert.match(fwd.hops.find(h => h.action === "nat").note, /port yönləndirmə/);
    assert.equal(e.tcp("isp", "203.0.113.2", 8080).ok, false, "yalnız yönləndirilmiş port açıqdır");
    assert.equal(e.tcp("isp", "192.168.1.20", 8080).ok, false, "özəl ünvan internetdən görünmür");
    assert.ok(e.natTable("r1").some(row => row.kind === "fwd" && row.insideLocal.ip === "192.168.1.20" && row.insideLocal.port === 8080));
    e.clearNat("r1");
    assert.deepEqual(e.natTable("r1"), []);
});
