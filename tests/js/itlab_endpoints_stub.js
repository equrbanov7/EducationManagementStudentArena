"use strict";
// ENDPOINTS testləri üçün köməkçi: kiçik model dəsti + sadə stub «şəbəkə mühərriki» (yalnız baza fayllarından
// və ENDPOINTS-in öz modullarından asılıdır — NET mühərriki hazır olmasa da testlər işləyir).
const {load} = require("./itlab_helper");

const GE = {media: "rj45", speed: 1000, face: "rear"};
const MODELS = {
    "pc": {key: "pc", kind: "pc", ports: [{id: "eth0", ...GE}, {id: "usb0", media: "usb", role: "serial"}, {id: "power", media: "power"}],
        defaults: {cfg: {gateway: "", dns: [], routes: []}, os: {state: "running"}, on: true}},
    "laptop": {key: "laptop", kind: "laptop", ports: [{id: "eth0", ...GE}, {id: "wifi", media: "wifi", role: "wifi"}, {id: "usb0", media: "usb", role: "serial"}],
        defaults: {cfg: {gateway: "", dns: [], routes: [], wifi: {ssid: "", psk: ""}}, os: {state: "running"}, on: true}},
    "sw": {key: "sw", kind: "switch", ports: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({id: `Gi0/${n}`, ...GE})).concat([{id: "console", media: "console", role: "console"}]),
        defaults: {on: true, services: [{name: "telnet", proto: "tcp", port: 23, up: true}]}},
    "swp": {key: "swp", kind: "switch", ports: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({id: `Gi0/${n}`, ...GE, poe: true})), defaults: {on: true}},
    "pp": {key: "pp", kind: "patchpanel", ports: [{id: "1", ...GE, role: "pass"}, {id: "R1", ...GE, role: "pass"}]},
    "phone": {key: "phone", kind: "phone", ports: [{id: "lan", ...GE, role: "lan", poe: true}, {id: "pc", ...GE, role: "pc"}],
        defaults: {cfg: {gateway: "", dns: [], sip: {server: "", ext: "", secret: ""}}}},
    "pbx": {key: "pbx", kind: "pbx", ports: [{id: "lan", ...GE, role: "lan"}, {id: "fxo1", media: "fxo"}, {id: "fxo2", media: "fxo"}],
        defaults: {on: true, cfg: {gateway: "", dns: [], pbx: {extensions: [], groups: [], trunks: [], dialplan: {}}},
            services: [{name: "sip", proto: "udp", port: 5060, up: true}, {name: "http", proto: "tcp", port: 80, up: true}]}},
    "pstn": {key: "pstn", kind: "pstn", ports: [{id: "line1", media: "fxs"}, {id: "line2", media: "fxs"}], defaults: {on: true}},
    "ap": {key: "ap", kind: "ap", ports: [{id: "eth0", ...GE, poe: true}, {id: "wifi", media: "wifi", role: "radio"}],
        defaults: {cfg: {gateway: "", dns: [], ssids: []}, services: [{name: "http", proto: "tcp", port: 80, up: true}]}},
    "srv": {key: "srv", kind: "server", ports: [{id: "eth0", ...GE}],
        defaults: {on: true, cfg: {gateway: "", dns: []}, os: {state: "running", users: [{name: "admin", sudo: true}]},
            services: [{name: "ssh", proto: "tcp", port: 22, up: true}]}},
    "printer": {key: "printer", kind: "printer", ports: [{id: "eth0", ...GE}],
        defaults: {on: true, cfg: {gateway: "", dns: []}, services: [{name: "raw", proto: "tcp", port: 9100, up: true}, {name: "http", proto: "tcp", port: 80, up: true}]}},
};
const CABLES = {
    "cat6": {key: "cat6", kind: "data", ends: ["rj45"]}, "console": {key: "console", kind: "console", ends: ["console", "usb"]},
    "phone-rj11": {key: "phone-rj11", kind: "voice", ends: ["fxo", "fxs"]},
};
const BRIDGES = new Set(["switch", "patchpanel"]);

/** Stub mühərrik: eyni L2 seqmentində (kommutator / patch panel / Wi‑Fi / telefonun PC portu) olan hostlar bir-birini görür. */
function installStubEngine(lab, W) {
    const up = d => W.deviceUp(d) && (!d.os || d.os.state === "running");
    const devs = () => Object.values(lab.world.devices);
    const owner = ip => devs().find(d => d.ports.some(p => p.l3 && p.l3.ip === ip)) || null;
    const srcIp = d => (d.ports.find(p => p.l3 && p.l3.ip) || {l3: {}}).l3;
    function neighbours(dev) {
        const out = [];
        for (const port of dev.ports) {
            const peer = port.link ? W.peerOf(lab.world, dev.id, port.id) : null;
            if (peer && peer.link.ok !== false && peer.port.media !== "console" && peer.port.media !== "usb") out.push(peer.dev);
        }
        const wifi = d => d.cfg && d.cfg.wifi && d.cfg.wifi.ssid && !d.cfg.wifiOff;
        const match = (cl, ap) => (ap.cfg.ssids || []).some(s => s.name === cl.cfg.wifi.ssid && (s.security !== "wpa2" || s.psk === cl.cfg.wifi.psk));
        if (dev.kind === "ap") for (const cl of devs()) if (wifi(cl) && match(cl, dev)) out.push(cl);
        if (wifi(dev)) for (const ap of devs()) if (ap.kind === "ap" && match(dev, ap)) out.push(ap);
        return out;
    }
    function reach(src, dst) {
        if (!up(src) || !up(dst)) return false;
        const seen = new Set([src.id]);
        const queue = [src];
        while (queue.length) {
            const cur = queue.shift();
            for (const n of neighbours(cur)) {
                if (seen.has(n.id) || !W.deviceUp(n)) continue;
                if (n.id === dst.id) return true;
                seen.add(n.id);
                if (BRIDGES.has(n.kind) || n.kind === "ap" || n.kind === "phone") queue.push(n);
            }
        }
        return false;
    }
    function path(srcId, ip) {
        const src = lab.dev(srcId);
        const mine = srcIp(src);
        if (!src || !up(src)) return {ok: false, reason: "power-off", hops: []};
        if (!mine.ip) return {ok: false, reason: "no-ip", hops: []};
        const dst = owner(ip);
        const sameNet = (a, b, p) => a.split(".").slice(0, p / 8).join(".") === b.split(".").slice(0, p / 8).join(".");
        if (!sameNet(mine.ip, ip, mine.mask || 24)) return {ok: false, reason: src.cfg.gateway ? "no-route" : "no-gateway", hops: []};
        if (!dst || !reach(src, dst)) return {ok: false, reason: "arp-fail", hops: [{dev: src.id, action: "arp"}]};
        return {ok: true, reason: "ok", dst, hops: [{dev: src.id, action: "forward"}, {dev: dst.id, action: "deliver"}]};
    }
    const l4 = proto => (srcId, ip, port) => {
        const p = path(srcId, ip);
        if (!p.ok) return {ok: false, reason: p.reason, hops: p.hops, detail: "stub"};
        const sv = (p.dst.services || []).find(s => s.proto === proto && s.port === port && s.up !== false);
        return sv ? {ok: true, reason: "ok", hops: p.hops} : {ok: false, reason: "service-down", hops: p.hops};
    };
    lab.engine = {
        ping(srcId, ip, {count = 4} = {}) {
            const p = path(srcId, ip);
            return {ok: p.ok, sent: count, recv: p.ok ? count : 0, rtt: Array(count).fill(0.4), reason: p.reason, hops: p.hops, detail: "stub"};
        },
        tcp: l4("tcp"), udp: l4("udp"),
        traceroute(srcId, ip) {
            const p = path(srcId, ip);
            return p.ok ? {ok: true, hops: [{n: 1, ip, rtt: 0.4}], reason: "ok"} : {ok: false, hops: [], reason: p.reason};
        },
        resolve(srcId, name) {
            const src = lab.dev(srcId);
            const server = (src.cfg.dns || [])[0];
            if (!server) return {ok: false, reason: "no-dns"};
            const p = path(srcId, server);
            if (!p.ok) return {ok: false, reason: p.reason, server};
            const ip = (p.dst.cfg.dnsZone || {})[name];
            return ip ? {ok: true, ip, server} : {ok: false, reason: "dns-fail", server};
        },
        dhcpRenew(devId, portId) {
            const dev = lab.dev(devId);
            const port = dev.ports.find(p => p.id === portId) || dev.ports.find(p => p.l3);
            for (const server of devs()) {
                const dhcp = server.cfg && server.cfg.dhcp;
                if (!dhcp || !dhcp.enabled || server.id === dev.id || !reach(dev, server)) continue;
                const pool = dhcp.pools[0];
                let lease = dhcp.leases[port.mac];
                if (!lease) {
                    const base = pool.start.split(".").map(Number);
                    base[3] += Object.keys(dhcp.leases).length;
                    lease = dhcp.leases[port.mac] = {ip: base.join("."), pool: pool.name};
                }
                return {ok: true, lease: {ip: lease.ip, mask: pool.mask, gateway: pool.gateway, dns: pool.dns}, server: (server.ports.find(p => p.l3 && p.l3.ip) || {l3: {}}).l3.ip};
            }
            return {ok: false, reason: "no-dhcp", detail: "stub"};
        },
        dhcpRelease(devId, portId) {
            const port = lab.dev(devId).ports.find(p => p.id === portId);
            for (const server of devs()) if (server.cfg && server.cfg.dhcp) delete server.cfg.dhcp.leases[port.mac];
        },
        portState(devId, portId) {
            const dev = lab.dev(devId);
            const port = dev.ports.find(p => p.id === portId);
            if (port.media === "wifi") {
                const ok = up(dev) && neighbours(dev).some(n => n.kind === "ap" && W.deviceUp(n));
                return {up: ok, reason: ok ? "ok" : "wifi-down"};
            }
            const peer = port.link ? W.peerOf(lab.world, devId, portId) : null;
            const ok = !!peer && peer.link.ok !== false && W.deviceUp(peer.dev) && W.deviceUp(dev);
            return {up: ok, oper: ok ? "up" : "down", reason: ok ? "ok" : "link-down"};
        },
        arpTable(devId) {
            const src = lab.dev(devId);
            return devs().filter(d => d.id !== devId && srcIp(d).ip && reach(src, d)).map(d => ({ip: srcIp(d).ip, mac: d.ports.find(p => p.l3 && p.l3.ip).mac, if: src.ports.find(p => p.l3 && p.l3.ip).id}));
        },
        wifiClients: null,
    };
    delete lab.engine.wifiClients;
    return lab.engine;
}

/** Hazır laboratoriya: createLab + modellər + stub mühərrik + ENDPOINTS sim modulları. */
async function makeLab({engine = true} = {}) {
    const W = await load("itlab/sim/world.js");
    const {createLab} = await load("itlab/sim/lab.js");
    const lab = createLab();
    lab.registerModels(MODELS);
    lab.registerCables(CABLES);
    if (engine) installStubEngine(lab, W);
    (await load("itlab/sim/pc.js")).install(lab);
    (await load("itlab/sim/voice.js")).install(lab);
    return {lab, W};
}

const text = out => [].concat(out).map(l => (typeof l === "string" ? l : l.text)).join("\n");
const setIp = (lab, end, ip, mask = 24) => Object.assign(lab.port(end).l3, {ip, mask, dhcp: false});

module.exports = {MODELS, CABLES, installStubEngine, makeLab, text, setIp, load};
