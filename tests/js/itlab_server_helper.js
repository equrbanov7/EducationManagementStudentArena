"use strict";
// SERVER testləri üçün ortaq qurğu: müstəqil (kataloqsuz) server modeli + idarə olunan saxta şəbəkə mühərriki.
const {load} = require("./itlab_helper");

const MODEL = {
    key: "srv-1u", kind: "server", title: "Server 1U", line: "SRV-1U", rack: {u: 1}, watts: {idle: 110, max: 350}, bays: 4, cpu: {sockets: 1, cores: 8}, ramGB: 32,
    ports: [{id: "eno1", media: "rj45", speed: 1000, face: "rear"}, {id: "eno2", media: "rj45", speed: 1000, face: "rear"},
        {id: "bmc", media: "rj45", speed: 1000, face: "rear", role: "bmc"}, {id: "psu1", media: "power", face: "rear"}, {id: "psu2", media: "power", face: "rear"}],
};

/** net = {dns:bool, route:bool} — testdə dəyişdirilə bilən «internet» vəziyyəti. */
function stubEngine(lab, net) {
    lab.engine = {
        resolve: (id, name) => (net.dns ? {ok: true, ip: "198.51.100.80", server: "192.168.10.1"} : {ok: false, ip: null, server: null, reason: "dns-fail", cause: "arp-fail"}),
        tcp: () => ({ok: !!net.route, reason: net.route ? "ok" : "no-route"}),
        udp: () => ({ok: !!net.route, reason: net.route ? "ok" : "no-route"}),
        ping: () => ({ok: !!net.route, sent: 4, recv: net.route ? 4 : 0, rtt: [0.41, 0.39, 0.4, 0.42], reason: net.route ? "ok" : "arp-fail"}),
        dhcpRenew: () => ({ok: false, lease: null, reason: "dhcp-no-server"}),
        dhcpRelease: () => ({ok: true}),
        portState: () => ({up: true}),
    };
}

async function setup({engine = true} = {}) {
    const {createLab} = await load("itlab/sim/lab.js");
    const S = await load("itlab/sim/server/index.js");
    const lab = createLab();
    lab.registerModels({"srv-1u": MODEL});
    const net = {dns: true, route: true};
    if (engine) stubEngine(lab, net);
    const srv = S.install(lab);
    return {lab, srv, S, net};
}

/** Hazır Linux server (parol: Parol12345). */
async function linuxServer(opts = {}) {
    const ctx = await setup(opts);
    ctx.lab.add("srv-1u", {id: "srv1", name: "SRV1"});
    const res = ctx.srv.provision("srv1", {os: "linux", hostname: "web1", user: "admin", pass: "Parol12345", ip: "192.168.10.10/24", gateway: "192.168.10.1", dns: ["192.168.10.1"], ...(opts.spec || {})});
    if (!res.ok) throw new Error(`provision: ${res.error} ${res.detail || ""}`);
    return ctx;
}

module.exports = {MODEL, setup, linuxServer, stubEngine};
