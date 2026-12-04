// İT laboratoriyası — dünya modeli (saf məlumat, DOM yoxdur).
// Dünya (world) tam JSON-uyğun obyektdir: saxlamada olduğu kimi yazılır, bərpada olduğu kimi oxunur.
// Bütün altsistemlər (şəbəkə mühərriki, CLI, server, ATS, fiziki qat) BU obyekti dəyişir;
// dəyişiklikdən sonra `lab.changed(...)` çağırılır (bax lab.js). "_" ilə başlayan açarlar keşdir — saxlanmır.
export const WORLD_VERSION = 1;

export function createWorld() {
    return {v: WORLD_VERSION, rev: 0, seq: 1, clock: 0, seed: 20261204, racks: {}, devices: {}, links: {}, log: []};
}

/** Determinik identifikator: eyni addımlar → eyni id-lər (testlər və saxlamalar üçün). */
export function nextId(world, prefix) {
    return `${prefix}${world.seq++}`;
}

/** Determinik psevdo-təsadüfi ədəd [0,1) — Math.random İŞLƏTMƏYİN (saxlanan dünya təkrarlana bilməlidir). */
export function rand(world) {
    let x = (world.seed = (world.seed * 1664525 + 1013904223) >>> 0);
    x ^= x >>> 15;
    return (x >>> 0) / 4294967296;
}

export function macFor(world) {
    const n = world.seq++;
    const hex = v => v.toString(16).padStart(2, "0").toUpperCase();
    return ["02", "1A", "C0", hex((n >> 16) & 255), hex((n >> 8) & 255), hex(n & 255)].join(":");
}

export function addRack(world, {id, name = "", units = 42} = {}) {
    const rid = id || nextId(world, "rack");
    if (world.racks[rid]) throw new Error(`rack exists: ${rid}`);
    world.racks[rid] = {id: rid, name: name || rid, units};
    return world.racks[rid];
}

const L2_KINDS = new Set(["switch", "l3switch"]);
const ROUTED_KINDS = new Set(["router", "firewall"]);
const DATA_MEDIA = new Set(["rj45", "sfp", "sfp+"]);
const PASSIVE_KINDS = new Set(["patchpanel", "wallport"]);

/** Model/çağırış səviyyəsində port üstələmələri: {[portId]: {admin?, sfp?, desc?, l2?:{…}, l3?:{…}, vnet?}}. */
function applyPortOverrides(dev, overrides) {
    for (const [portId, patch] of Object.entries(overrides || {})) {
        const port = dev.ports.find(p => p.id === portId);
        if (!port) continue;
        for (const [key, value] of Object.entries(patch)) {
            if ((key === "l2" || key === "l3") && value && port[key]) Object.assign(port[key], structuredClone(value));
            else port[key] = structuredClone(value);
        }
    }
}

function buildPort(world, kind, spec) {
    const port = {
        id: spec.id, media: spec.media, speed: spec.speed ?? 0, face: spec.face || "front", role: spec.role || "",
        admin: true, link: null, desc: "",
    };
    if (spec.poe) port.poe = true;
    if (spec.media === "wifi") {                        // radio: AP-də BSSID, müştəridə simsiz adapter (L3 var)
        port.mac = macFor(world);
        port.l2 = null;
        port.l3 = kind === "ap" ? null : {ip: "", mask: 0, dhcp: false};
        return port;
    }
    // konsol / usb / güc / səs portlarında və passiv keçidlərdə (patch panel, divar rozetkası) L2-L3 yoxdur
    if (!DATA_MEDIA.has(spec.media) || PASSIVE_KINDS.has(kind)) return port;
    port.mac = macFor(world);
    port.sfp = null;                                    // sfp/sfp+ yuvasına taxılan modulun açarı (catalog SFPS)
    if (L2_KINDS.has(kind) && spec.role !== "mgmt") {
        port.l2 = {mode: "access", vlan: 1, allowed: "all", native: 1, voice: null};
        port.l3 = null;
    } else {
        port.l2 = null;
        port.l3 = {ip: "", mask: 0, dhcp: false};
        if (ROUTED_KINDS.has(kind)) port.admin = false;  // real marşrutlaşdırıcıda interfeys «shutdown» ilə gəlir
    }
    return port;
}

/**
 * Kataloq modelindən cihaz yaradır. `spec` — catalog.js MODELS[key] (bax CONTRACT).
 * opts: {id, name, rack, u, pos:{x,y}, on, cfg, ports:{[portId]:{…üstələmə}}, host (VM üçün ana serverin id-si)}
 * Model `defaults`-ı: {cfg, os, hw, voice, services:[…], on:bool, ports:{[portId]:{…}}}.
 */
export function addDevice(world, spec, opts = {}) {
    if (!spec || !spec.key || !spec.kind) throw new Error("addDevice: model spec tələb olunur");
    const id = opts.id || nextId(world, spec.kind);
    if (world.devices[id]) throw new Error(`device exists: ${id}`);
    const psus = {};
    for (const p of spec.ports || []) if (p.media === "power") psus[p.id] = {ok: true};
    const dev = {
        id, kind: spec.kind, model: spec.key, name: opts.name || id,
        place: {rack: opts.rack ?? null, u: opts.u ?? null},
        pos: opts.pos ? {x: opts.pos.x, y: opts.pos.y} : null,
        power: {on: !!(opts.on ?? spec.defaults?.on), fed: null, psus},
        ports: (spec.ports || []).map(p => buildPort(world, spec.kind, p)),
        cfg: {hostname: opts.name || id, ...structuredClone(spec.defaults?.cfg || {}), ...structuredClone(opts.cfg || {})},
        services: structuredClone(spec.defaults?.services || []),
        faults: [],
    };
    if (opts.host) dev.place.host = opts.host;
    for (const key of ["os", "hw", "voice"]) if (spec.defaults?.[key]) dev[key] = structuredClone(spec.defaults[key]);
    applyPortOverrides(dev, spec.defaults?.ports);
    applyPortOverrides(dev, opts.ports);
    world.devices[id] = dev;
    return dev;
}

export function removeDevice(world, devId) {
    const dev = world.devices[devId];
    if (!dev) return false;
    for (const port of dev.ports) if (port.link) disconnect(world, port.link);
    delete world.devices[devId];
    return true;
}

/** "sw1:Gi0/1" → {dev:"sw1", port:"Gi0/1"}; obyekt verilsə olduğu kimi qaytarır. */
export function parseEnd(end) {
    if (end && typeof end === "object") return {dev: end.dev, port: end.port};
    const text = String(end || "");
    const i = text.indexOf(":");
    return i < 0 ? {dev: text, port: ""} : {dev: text.slice(0, i), port: text.slice(i + 1)};
}

export function portOf(world, devId, portId) {
    return world.devices[devId]?.ports.find(p => p.id === portId) || null;
}

/**
 * İki portu kabellə birləşdirir. Fiziki uyğunluğu (kabel ↔ port növü) YOXLAMIR — o, linkState-in işidir:
 * real həyatda səhv kabeli də taxmaq olur, sadəcə link qalxmır. Yalnız «port məşğuldur / yoxdur» rədd edilir.
 * Qaytarır: {ok:true, link} | {ok:false, error:"no-device"|"no-port"|"port-busy"|"same-port"}
 */
export function connect(world, a, b, cable, opts = {}) {
    const ea = parseEnd(a), eb = parseEnd(b);
    const pa = portOf(world, ea.dev, ea.port), pb = portOf(world, eb.dev, eb.port);
    if (!world.devices[ea.dev] || !world.devices[eb.dev]) return {ok: false, error: "no-device"};
    if (!pa || !pb) return {ok: false, error: "no-port"};
    if (pa === pb) return {ok: false, error: "same-port"};
    if (pa.link || pb.link) return {ok: false, error: "port-busy"};
    const id = opts.id || nextId(world, "ln");
    const link = {id, a: ea, b: eb, cable: cable || "cat6", len: opts.len ?? 2, ok: opts.ok !== false, label: opts.label || ""};
    world.links[id] = link;
    pa.link = pb.link = id;
    return {ok: true, link};
}

export function disconnect(world, linkId) {
    const link = world.links[linkId];
    if (!link) return false;
    for (const end of [link.a, link.b]) {
        const port = portOf(world, end.dev, end.port);
        if (port && port.link === linkId) port.link = null;
    }
    delete world.links[linkId];
    return true;
}

/** Portun o biri ucunda nə var: {dev, port, link} (obyektlər) və ya null. */
export function peerOf(world, devId, portId) {
    const port = portOf(world, devId, portId);
    const link = port?.link ? world.links[port.link] : null;
    if (!link) return null;
    const other = link.a.dev === devId && link.a.port === portId ? link.b : link.a;
    const dev = world.devices[other.dev];
    const peer = dev ? portOf(world, other.dev, other.port) : null;
    return dev && peer ? {dev, port: peer, link} : null;
}

/** Cihaz elektrik baxımından işləyirmi (düymə açıq + qida var). `fed` fiziki qatın hesabıdır; null = hələ hesablanmayıb. */
export function deviceUp(dev) {
    return !!dev && dev.power.on && dev.power.fed !== false;
}

function strip(value) {
    if (Array.isArray(value)) return value.map(strip);
    if (value && typeof value === "object") {
        const out = {};
        for (const [k, v] of Object.entries(value)) if (!k.startsWith("_") && typeof v !== "function") out[k] = strip(v);
        return out;
    }
    return value;
}

/** Saxlama üçün JSON-uyğun surət ("_" açarları və funksiyalar atılır, jurnal son 60 sətrə qısaldılır). */
export function serialize(world) {
    const out = strip(world);
    out.log = (out.log || []).slice(-60);
    return out;
}

export function hydrate(data) {
    if (!data || typeof data !== "object" || data.v !== WORLD_VERSION) return null;
    const world = {...createWorld(), ...structuredClone(data)};
    for (const key of ["racks", "devices", "links"]) if (!world[key] || typeof world[key] !== "object") world[key] = {};
    if (!Array.isArray(world.log)) world.log = [];
    return world;
}
