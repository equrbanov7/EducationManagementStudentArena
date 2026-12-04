"use strict";
// İT laboratoriyası — şəbəkə mühərrikinin dayanıqlığı: təsadüfi (determinik) qurulmuş, yarımçıq və zibil
// konfiqurasiyalı dünyalarda heç bir API istisna atmamalı, sonsuz dövrəyə düşməməli və eyni girişə eyni cavabı verməlidir.
const test = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

function prng(seed) {
    let x = seed >>> 0;
    return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
}

async function chaos(seed) {
    const {createLab} = await load("itlab/sim/lab.js");
    const {installNet} = await load("itlab/sim/engine.js");
    const lab = createLab();
    installNet(lab);
    const rnd = prng(seed), pick = list => list[Math.floor(rnd() * list.length)];
    const models = Object.keys(lab.models), cables = [...Object.keys(lab.cables), "yoxdur"], sfps = [null, ...Object.keys(lab.sfps), "sehv"];
    const ips = ["", "10.0.0.1", "10.0.0.2", "10.0.0.2", "10.0.1.1", "192.168.1.1", "203.0.113.9", "999.1.1.1", "abc", "169.254.3.3"];
    for (const key of models) lab.add(key, {id: `d_${key}`, on: rnd() > 0.1});
    for (let i = 0; i < 24; i++) lab.add(pick(["sw-24g", "sw-l3-24x", "sw-8", "rt-4g", "pc", "phone-ip", "ap-ac", "srv-1u", "fw-200", "laptop", "vm"]), {id: `x${i}`, on: rnd() > 0.1});
    const devs = Object.values(lab.world.devices);
    for (const dev of devs) {
        if (dev.os) dev.os.state = pick(["running", "running", "running", "running", "off", "installer"]);
        if (rnd() < 0.3) dev.cfg.gateway = pick(ips);
        if (rnd() < 0.3) dev.cfg.dns = [pick(ips), pick(ips)];
        if (rnd() < 0.4) dev.cfg.routes = [{net: pick(ips), mask: pick([0, 8, 24, 32, "255.255.255.0", "zibil", 99]), via: pick(ips)}, {net: "0.0.0.0", mask: 0, via: pick(ips)}];
        if (rnd() < 0.3) dev.cfg.ipRouting = rnd() < 0.7;
        if (rnd() < 0.3) dev.cfg.stp = rnd() < 0.5;
        if (rnd() < 0.3) dev.cfg.vlans = {...(dev.cfg.vlans || {}), 10: {name: "A"}, 20: {name: "B"}};
        if (rnd() < 0.25) dev.cfg.svis = {10: {ip: pick(ips), mask: 24}, 77: {ip: pick(ips), mask: "x"}};
        if (rnd() < 0.25) dev.cfg.subifs = {[`${dev.ports[0].id}.10`]: {vlan: 10, ip: pick(ips), mask: 24}, "Yox9/9.5": {vlan: 5, ip: "10.5.5.1", mask: 24}};
        if (rnd() < 0.25) dev.cfg.nat = {inside: [dev.ports[0].id], outside: [dev.ports[1]?.id], overload: pick([null, true, {acl: "any"}, {acl: "Z", outIf: "q"}]), static: [{proto: "tcp", insideIp: pick(ips), insidePort: 80, outsidePort: 80}, {}]};
        if (rnd() < 0.25) { dev.cfg.acls = {A: [{action: "deny", proto: "icmp", src: "any", dst: "any"}, {action: "permit"}], B: []}; dev.cfg.aclBind = {[dev.ports[0].id]: {in: pick(["A", "B", "C"]), out: "A"}}; }
        if (rnd() < 0.25) { dev.cfg.zones = {a: [dev.ports[0].id], b: [dev.ports[1]?.id]}; dev.cfg.policies = [{from: "a", to: "b", action: "allow"}, {}]; }
        if (rnd() < 0.25) dev.cfg.dhcp = {enabled: true, pools: [{name: "P", net: pick(ips), mask: pick([24, 30, "z"]), gateway: pick(ips), dns: [pick(ips)], excluded: ["10.0.0.1-10.0.0.5", "x", {from: "10.0.0.9"}]}], leases: {}};
        if (rnd() < 0.2) dev.cfg.helpers = {[dev.ports[0].id]: pick(ips), Vlan10: pick(ips)};
        if (rnd() < 0.2) dev.cfg.hostFw = {enabled: true, allow: [{proto: "tcp", port: 22}, {}]};
        if (rnd() < 0.2) dev.cfg.vswitches = [{id: "vs0", name: "v", uplinks: [dev.ports[0].id, "yox"], groups: [{name: "g", vlan: pick([0, 10])}]}];
        if (rnd() < 0.3) dev.cfg.ssids = [{name: "S", vlan: pick([1, 10, null]), security: pick(["open", "wpa2"]), psk: "p"}];
        if (rnd() < 0.3) dev.cfg.wifi = {ssid: "S", psk: pick(["p", "q"])};
        if (dev.kind === "vm") { dev.place.host = pick(devs).id; dev.ports[0].vnet = {vswitch: "vs0", group: "g"}; }
        for (const port of dev.ports) {
            if (rnd() < 0.5) port.admin = rnd() > 0.1;
            if ("sfp" in port && rnd() < 0.6) port.sfp = pick(sfps);
            if (port.l3 && rnd() < 0.6) { port.l3.ip = pick(ips); port.l3.mask = pick([24, 24, 30, 0, 16]); port.l3.dhcp = rnd() < 0.2; }
            if (port.l2 && rnd() < 0.5) Object.assign(port.l2, {mode: pick(["access", "trunk"]), vlan: pick([1, 10, 20, 30]), native: pick([1, 10]), allowed: pick(["all", [10], [10, 20], "10,20-30", []]), voice: pick([null, 20])});
            if (port.l2 && rnd() < 0.05) { port.l2 = null; port.l3 = {ip: pick(ips), mask: 24, dhcp: false}; }
        }
    }
    const free = [], copper = [];
    for (const dev of devs) for (const port of dev.ports) {
        free.push(`${dev.id}:${port.id}`);
        if (port.media === "rj45") copper.push(`${dev.id}:${port.id}`);
    }
    for (let i = 0; i < 80; i++) lab.connect(pick(free), pick(free), pick(cables), {len: pick([1, 2, 5, 80, 200]), ok: rnd() > 0.1});
    for (let i = 0; i < 220; i++) lab.connect(pick(copper), pick(copper), "cat6", {len: pick([1, 2, 5, 30]), ok: rnd() > 0.03});   // işlək mis şəbəkə (dövrələrlə)
    lab.changed("chaos");
    return lab;
}

function exercise(lab) {
    const e = lab.engine, ids = Object.keys(lab.world.devices), out = [];
    const targets = ["10.0.0.1", "10.0.0.2", "10.0.1.1", "203.0.113.1", "198.51.100.80", "8.8.8.8", "www.example.az", "yox.example.az", "127.0.0.1", "", "1.2.3", ids[3], `${ids[5]}:${lab.world.devices[ids[5]].ports[0].id}`];
    for (const id of ids) {
        out.push(e.interfaces(id), e.routeTable(id), e.arpTable(id), e.macTable(id), e.neighbors(id), e.leases(id), e.wifiClients(id), e.stp(id), e.alive(id), e.wifiState(id));
        assert.ok(Array.isArray(e.natTable(id)));              // iş vaxtı cədvəlidir (trafiklə dolur) — müqayisəyə daxil deyil
        for (const port of lab.world.devices[id].ports) out.push(e.portState(id, port.id));
        for (const t of targets) {
            const p = e.ping(id, t, {count: 1, quiet: true});
            assert.equal(typeof p.ok, "boolean");
            assert.ok(typeof p.reason === "string" && p.reason, `reason boşdur (${id} → ${t})`);
            assert.ok(typeof p.detail === "string" && p.detail, `detail boşdur (${id} → ${t}: ${p.reason})`);
            assert.ok(Array.isArray(p.hops));
            out.push([p.ok, p.reason, p.detail, p.hops.length]);
        }
        const tr = e.traceroute(id, "198.51.100.80", {quiet: true}), tc = e.tcp(id, "10.0.0.2", 80, {quiet: true}), ud = e.udp(id, "www.example.az", 53, {quiet: true});
        out.push([tr.ok, tr.reason, tr.hops.length], [tc.ok, tc.reason], [ud.ok, ud.reason], e.resolve(id, "mail.example.az"), e.lookup(id, "10.0.0.2"));
    }
    for (const id of Object.keys(lab.world.links)) out.push(e.linkState(id));
    out.push(e.loops(), e.duplicates(), e.ipOwners("10.0.0.2"));
    for (const type of ["ping", "tcp", "dns", "dhcp", "link", "cfg", "port", "vlan", "route", "noloop"]) {
        out.push(lab.checks.run({type, from: ids[0], to: "10.0.0.2", dev: ids[1], port: "eth0", a: ids[0], b: ids[1], path: "cfg.hostname", id: 10, name: "www.example.az", where: {admin: true}}));
    }
    return out;
}

test("xaos dünyaları: API istisna atmır, nəticə determinikdir, saxlama/bərpa nəticəni dəyişmir", async () => {
    for (const seed of [1, 7, 42, 2026, 90210, 31337]) {
        const lab = await chaos(seed);
        const first = JSON.stringify(exercise(lab));
        assert.equal(JSON.stringify(exercise(lab)), first, `seed ${seed}: təkrar çağırış fərqli nəticə verdi`);
        const saved = JSON.parse(JSON.stringify(lab.save()));
        const again = await chaos(seed);
        assert.ok(again.load(saved));
        assert.equal(JSON.stringify(exercise(again)), first, `seed ${seed}: bərpadan sonra nəticə dəyişdi`);
        // DHCP və zaman addımı da yıxılmamalıdır
        for (const id of Object.keys(lab.world.devices)) { lab.engine.dhcpRenew(id); lab.engine.dhcpRelease(id); }
        lab.tick(1);
        lab.tick(1);
        JSON.stringify(lab.save());
    }
});
