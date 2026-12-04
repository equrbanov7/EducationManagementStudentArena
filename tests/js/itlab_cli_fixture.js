"use strict";
// İT laboratoriyası — CLI testləri üçün ortaq qurğu: yalnız baza faylları (world.js, lab.js) + CLI modulları.
// Modellər kataloqdakı açarları və port adlarını təkrarlayır (NET-in catalog.js faylından asılı olmamaq üçün).
const {load} = require("./itlab_helper");

const GE = {media: "rj45", speed: 1000, face: "front"};
const range = (prefix, from, to, spec) => Array.from({length: to - from + 1}, (_, i) => ({id: `${prefix}${from + i}`, ...spec}));
const CONSOLE = {id: "console", media: "console", speed: 0, face: "front", role: "console"};
const PSU = {id: "psu1", media: "power", speed: 0, face: "rear", role: "psu"};
const NET_SERVICES = [{name: "telnet", proto: "tcp", port: 23, up: true}, {name: "ssh", proto: "tcp", port: 22, up: false}];
const SWITCH_CFG = {vlans: {1: {name: "default"}}, svis: {}, ipRouting: false, routes: [], stp: true};
const ROUTER_CFG = {ipRouting: true, routes: [], subifs: {}, acls: {}, aclBind: {}};

const MODELS = Object.fromEntries([
    {key: "rt-4g", kind: "router", line: "RT-4G", ports: [...range("Gi0/", 0, 3, GE), CONSOLE, PSU],
        defaults: {cfg: ROUTER_CFG, services: NET_SERVICES}},
    {key: "sw-24p", kind: "switch", line: "SW-24P PoE+", poeBudgetW: 370,
        ports: [...range("Gi0/", 1, 24, {...GE, poe: true}), ...range("Gi0/", 25, 28, {media: "sfp", speed: 1000, face: "front"}), CONSOLE, PSU],
        defaults: {cfg: SWITCH_CFG, services: NET_SERVICES}},
    {key: "sw-l3-24x", kind: "l3switch", line: "SW-L3-24X",
        ports: [...range("Gi0/", 1, 24, GE), ...range("Te0/", 1, 4, {media: "sfp+", speed: 10000, face: "front"}),
            {id: "mgmt", ...GE, role: "mgmt"}, CONSOLE, PSU],
        defaults: {cfg: {...SWITCH_CFG, acls: {}, aclBind: {}}, services: NET_SERVICES}},
    {key: "fw-200", kind: "firewall", line: "FW-200",
        ports: [{id: "Gi0/0", ...GE, role: "wan"}, {id: "Gi0/1", ...GE, role: "lan"}, {id: "Gi0/2", ...GE, role: "dmz"},
            ...range("Gi0/", 3, 5, GE), {id: "mgmt", ...GE, role: "mgmt"}, CONSOLE, PSU],
        defaults: {cfg: {...ROUTER_CFG, zones: {}, policies: []}, services: NET_SERVICES}},
    {key: "pc", kind: "pc", line: "PC", ports: [{id: "eth0", ...GE}], defaults: {cfg: {gateway: "", dns: [], routes: []}}},
    {key: "phone-ip", kind: "phone", line: "IP-PHONE", ports: [{id: "lan", ...GE, poe: true}, {id: "pc", ...GE}], defaults: {cfg: {}}},
].map(m => [m.key, m]));

/** Təzə laboratoriya: kataloq (yerli modellər) + NOS CLI. */
async function makeLab() {
    const {createLab} = await load("itlab/sim/lab.js");
    const cli = await load("itlab/sim/cli/index.js");
    const lab = createLab();
    lab.registerModels(MODELS);
    cli.install(lab);
    return lab;
}

/** Əmrləri icra edib bütün çıxışı bir mətn kimi qaytarır. */
const run = (lab, dev, lines) => lab.run(dev, lines).join("\n");

/** Boş konteynerləri atır — «lazım olanda yaradılan» açarların müqayisəyə mane olmaması üçün. */
function compact(value) {
    if (Array.isArray(value)) return value.map(compact);
    if (value && typeof value === "object") {
        const out = {};
        for (const key of Object.keys(value).sort()) {
            const v = compact(value[key]);
            const empty = v === null || v === undefined || v === "" || (typeof v === "object" && !Object.keys(v).length);
            if (!empty) out[key] = v;
        }
        return out;
    }
    return value;
}

/** Cihazın konfiqurasiya izi: cfg (icarələrsiz) + portların idarə olunan sahələri + xidmətlər. */
function footprint(dev) {
    const cfg = structuredClone(dev.cfg);
    delete cfg.hostname;
    if (cfg.dhcp) delete cfg.dhcp.leases;
    const ports = dev.ports.filter(p => ["rj45", "sfp", "sfp+"].includes(p.media))
        .map(p => ({id: p.id, admin: p.admin, desc: p.desc, l2: p.l2, l3: p.l3}));
    return compact({cfg, ports, services: dev.services});
}

module.exports = {MODELS, makeLab, run, compact, footprint};
