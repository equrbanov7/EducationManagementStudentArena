// İT laboratoriyası — L1 (fiziki qat): link nə vaxt qalxır.
// Real həyatdakı kimi: səhv kabeli taxmaq olur, sadəcə link qalxmır. Qaydalar:
//   • hər iki cihaz qidalanır, port «shutdown» deyil, kabel zədəsizdir (link.ok)
//   • kabel port növünə uyğundur (CABLES.ends); optikada hər iki tərəfdə eyni növ/sürət SFP var
//   • DAC yalnız BOŞ SFP+ yuvaları arasında (yuvada modul qalıbsa link qalxmır), ≤ 5 m; mis kabel ≤ 100 m (patch panel daxil, bütün seqment)
//   • patch panel / divar rozetkası passiv keçiddir: ön `n` ↔ arxa `Rn` — iki kabel bir seqment sayılır
//   • sürət = iki ucun (port + SFP) minimumu
import {memo, powered} from "./net_snapshot.js";
import {wifiState, associations, wifiPortOf} from "./wifi.js";

const PASSIVE = new Set(["patchpanel", "wallport"]);
const OPTIC = new Set(["sfp", "sfp+"]);
export const DATA_MEDIA = new Set(["rj45", "sfp", "sfp+"]);
export const isPassive = dev => PASSIVE.has(dev?.kind);
export const endKey = (dev, port) => `${dev}:${port}`;

/** Passiv keçidin o biri üzü: "5" ↔ "R5". */
export function pairPort(portId) { return portId.startsWith("R") ? portId.slice(1) : `R${portId}`; }

function findPort(dev, portId) { return dev?.ports.find(p => p.id === portId) || null; }

/** Kabel bu aktiv porta uyğundurmu → null (uyğundur) və ya səbəb kodu. */
const sfpDead = (dev, port) => !!dev.faults?.some(f => f.type === "sfp-fail" && f.port === port.id);

/** Fiziki qatın nasazlıq qeydləri (dev.faults {type:"cable-cut", link}) — link.ok hələ yenilənməsə də nəzərə alınır. */
function cutLinks(snap) {
    return memo(snap, "l1cut", () => {
        const cut = new Set();
        for (const dev of Object.values(snap.world.devices)) for (const f of dev.faults || []) if (f.type === "cable-cut" && f.link) cut.add(f.link);
        return cut;
    });
}

function fitError(snap, dev, port, cable) {
    const media = port.media;
    if (!OPTIC.has(media)) return cable.ends.includes(media) ? null : "cable-mismatch";
    if (cable.key === "dac") {                                // DAC-ın öz ucluğu yuvaya girir: yuva boş olmalıdır
        if (media !== "sfp+") return "cable-mismatch";
        return port.sfp ? "cage-occupied" : null;
    }
    const sfp = port.sfp ? snap.lab.sfps[port.sfp] : null;
    if (cable.fiber) {
        if (!sfp) return "no-sfp";
        if (sfpDead(dev, port)) return "sfp-fail";
        if (!sfp.fits.includes(media)) return "sfp-mismatch";
        if (!sfp.fiber) return "cable-mismatch";            // mis SFP-yə optik kabel taxılmır
        return sfp.fiber === cable.fiber ? null : "sfp-mismatch";
    }
    if (cable.ends.includes("rj45")) {                       // mis kabel SFP yuvasına yalnız mis modulla (SFP-T)
        if (!sfp) return "no-sfp";
        if (sfpDead(dev, port)) return "sfp-fail";
        return sfp.fiber === null && sfp.fits.includes(media) ? null : "cable-mismatch";
    }
    return "cable-mismatch";
}

/** Portun elektronikası işləyirmi: BMC portu növbətçi qidada (server sönülü olsa da) işləyir. */
export function portPowered(snap, dev, port) {
    if (port.role === "bmc" && dev.hw?.bmc) return dev.power?.fed !== false;
    return powered(snap, dev);
}

function portSpeed(snap, port) {
    const sfp = OPTIC.has(port.media) && port.sfp ? snap.lab.sfps[port.sfp] : null;
    return Math.min(port.speed || Infinity, sfp ? sfp.speed : Infinity);
}

/** Aktiv portdan başlayıb passiv keçidlərdən keçərək o biri aktiv uca qədər gedir. */
function trace(snap, dev, port) {
    const world = snap.world, links = [];
    let cur = {dev: dev.id, port: port.id}, len = 0, far = null;
    const seen = new Set();
    let linkId = port.link;
    while (linkId && !seen.has(linkId)) {
        seen.add(linkId);
        const link = world.links[linkId];
        if (!link) break;
        links.push(link);
        len += Number(link.len) || 0;
        const other = link.a.dev === cur.dev && link.a.port === cur.port ? link.b : link.a;
        const otherDev = world.devices[other.dev];
        if (!otherDev) break;
        if (!isPassive(otherDev)) { far = {dev: other.dev, port: other.port}; break; }
        const through = findPort(otherDev, pairPort(other.port));
        if (!through) break;
        cur = {dev: other.dev, port: through.id};
        linkId = through.link;
    }
    return {links, len, far};
}

function evaluate(snap, dev, port) {
    const seg = {a: {dev: dev.id, port: port.id}, b: null, links: [], len: 0, up: false, reason: "no-cable", speed: 0, at: null};
    if (!port.link) return seg;
    const t = trace(snap, dev, port);
    seg.links = t.links.map(l => l.id);
    seg.len = t.len;
    seg.b = t.far;
    const fail = (reason, at = null) => { seg.reason = reason; seg.at = at; return seg; };
    if (!t.links.length) return fail("no-cable");
    const powerOnly = port.media === "power" || port.media === "power-out";
    if (!powerOnly && !portPowered(snap, dev, port)) return fail("power-off", dev.id);
    if (port.admin === false) return fail("port-shutdown", dev.id);
    const cut = cutLinks(snap);
    for (const link of t.links) if (link.ok === false || cut.has(link.id)) return fail("cable-damaged", link.id);
    let maxLen = Infinity;
    for (const link of t.links) {
        const cable = snap.lab.cables[link.cable];
        if (!cable) return fail("cable-mismatch", link.id);
        maxLen = Math.min(maxLen, cable.maxLen ?? Infinity);
        for (const end of [link.a, link.b]) {
            const endDev = snap.world.devices[end.dev], endPort = findPort(endDev, end.port);
            if (!endDev || !endPort) return fail("cable-mismatch", link.id);
            const err = isPassive(endDev) ? (cable.ends.includes("rj45") ? null : "cable-mismatch") : fitError(snap, endDev, endPort, cable);
            if (err) return fail(err, endKey(end.dev, end.port));
        }
    }
    if (!t.far) return fail("open", t.links[t.links.length - 1].id);
    const farDev = snap.world.devices[t.far.dev], farPort = findPort(farDev, t.far.port);
    if (OPTIC.has(port.media) && OPTIC.has(farPort.media) && port.sfp && farPort.sfp) {
        const a = snap.lab.sfps[port.sfp], b = snap.lab.sfps[farPort.sfp];
        if (a && b && (a.speed !== b.speed || a.fiber !== b.fiber)) return fail("sfp-mismatch", endKey(t.far.dev, t.far.port));
    }
    if (t.len > maxLen) return fail("too-long", t.links[0].id);
    if (!powerOnly && !portPowered(snap, farDev, farPort)) return fail("peer-off", t.far.dev);
    if (farPort.admin === false) return fail("peer-shutdown", t.far.dev);
    seg.up = true;
    seg.reason = "ok";
    seg.speed = Math.min(portSpeed(snap, port), portSpeed(snap, farPort));
    if (!Number.isFinite(seg.speed)) seg.speed = 0;
    return seg;
}

/** Bütün aktiv portların seqmentləri: {byEnd: Map<"dev:port", Seg>, byLink: Map<linkId, Seg>}. */
export function segments(snap) {
    return memo(snap, "l1", () => {
        const byEnd = new Map(), byLink = new Map();
        for (const dev of Object.values(snap.world.devices)) {
            if (isPassive(dev)) continue;
            for (const port of dev.ports) {
                if (!port.link) continue;
                const seg = evaluate(snap, dev, port);
                byEnd.set(endKey(dev.id, port.id), seg);
                for (const id of seg.links) {
                    const prev = byLink.get(id);
                    if (!prev || (prev.up === false && prev.reason === "open" && seg.reason !== "open")) byLink.set(id, seg);
                }
            }
        }
        return {byEnd, byLink};
    });
}

export function segmentOf(snap, devId, portId) { return segments(snap).byEnd.get(endKey(devId, portId)) || null; }

/** Portun L1 qonşusu (patch panellərdən keçməklə) və link yuxarıdırmı: {dev, port}|null */
export function l1Peer(snap, devId, portId) {
    const seg = segmentOf(snap, devId, portId);
    return seg && seg.up ? seg.b : null;
}

/** linkState(linkId) → {up, reason, speed}. Passiv keçiddən keçən kabel bütün seqmentin vəziyyətini göstərir. */
export function linkState(snap, linkId) {
    const link = snap.world.links[linkId];
    if (!link) return {up: false, reason: "no-cable", speed: 0};
    const seg = segments(snap).byLink.get(linkId);
    if (!seg) return {up: false, reason: link.ok === false ? "cable-damaged" : "open", speed: 0, at: linkId};
    return {up: seg.up, reason: seg.reason, speed: seg.speed, at: seg.at, len: seg.len, ends: [seg.a, seg.b]};
}

/**
 * portState(devId, portId) → {up, oper:"up"|"down"|"admin-down"|"err", reason, speed, peer?}
 * Wi-Fi portu üçün: müştəridə assosiasiya, AP-də radio vəziyyəti.
 */
export function portState(snap, devId, portId) {
    const dev = snap.world.devices[devId], port = findPort(dev, portId);
    if (!dev || !port) return {up: false, oper: "down", reason: "no-port", speed: 0};
    if (port.media === "wifi") return wifiPortState(snap, dev, port);
    if (dev.place?.host && port.vnet) {                      // VM-in virtual adapteri: kabel yoxdur
        const up = powered(snap, dev) && port.admin !== false;
        return {up, oper: up ? "up" : port.admin === false ? "admin-down" : "down", reason: up ? "ok" : "power-off", speed: port.speed || 10000};
    }
    if (isPassive(dev)) {
        const link = port.link ? linkState(snap, port.link) : {up: false, reason: "no-cable", speed: 0};
        return {up: link.up, oper: link.up ? "up" : "down", reason: link.reason, speed: link.speed};
    }
    if (port.admin === false) return {up: false, oper: "admin-down", reason: "port-shutdown", speed: 0};
    const seg = segmentOf(snap, devId, portId);
    if (!seg) return {up: false, oper: "down", reason: powered(snap, dev) ? "no-cable" : "power-off", speed: 0};
    const oper = seg.up ? "up" : seg.reason === "sfp-mismatch" ? "err" : "down";
    const state = {up: seg.up, oper, reason: seg.reason, speed: seg.speed, at: seg.at};
    if (seg.b) state.peer = seg.b;
    return state;
}

function wifiPortState(snap, dev, port) {
    if (port.admin === false) return {up: false, oper: "admin-down", reason: "port-shutdown", speed: 0};
    if (dev.kind === "ap") {
        const up = powered(snap, dev) && (dev.cfg?.ssids || []).some(s => s.name && s.enabled !== false);
        return {up, oper: up ? "up" : "down", reason: up ? "ok" : powered(snap, dev) ? "wifi-unset" : "power-off", speed: up ? port.speed : 0};
    }
    const st = wifiState(snap, dev.id);
    if (!st.up) return {up: false, oper: "down", reason: st.reason, speed: 0};
    return {up: true, oper: "up", reason: "ok", speed: port.speed, peer: {dev: st.ap, port: wifiPortOf(snap.world.devices[st.ap]).id}, ssid: st.ssid};
}

/** LLDP tipli qonşular: [{localPort, dev, port, name, kind}] (yalnız qalxmış data linkləri; Wi-Fi daxil). */
export function neighbors(snap, devId) {
    const dev = snap.world.devices[devId];
    if (!dev) return [];
    const out = [];
    for (const port of dev.ports) {
        let peer = null;
        if (DATA_MEDIA.has(port.media)) peer = l1Peer(snap, devId, port.id);
        else if (port.media === "wifi" && dev.kind !== "ap") { const st = portState(snap, devId, port.id); peer = st.up ? st.peer : null; }
        if (!peer) continue;
        const other = snap.world.devices[peer.dev];
        out.push({localPort: port.id, dev: peer.dev, port: peer.port, name: other.cfg?.hostname || other.name, kind: other.kind});
    }
    if (dev.kind === "ap") {
        const radio = wifiPortOf(dev);
        for (const row of associations(snap).byAp.get(devId) || []) {
            const other = snap.world.devices[row.dev];
            out.push({localPort: radio.id, dev: row.dev, port: wifiPortOf(other).id, name: other.cfg?.hostname || other.name, kind: other.kind});
        }
    }
    return out;
}

/** İki uc arasında (cihaz və ya "dev:port") seqment tapır: [{seg}] — `link` yoxlaması üçün. */
export function segmentsBetween(snap, a, b) {
    const split = end => { const text = String(end); const i = text.indexOf(":"); return i < 0 ? {dev: text, port: null} : {dev: text.slice(0, i), port: text.slice(i + 1)}; };
    const ea = split(a), eb = split(b);
    const match = (end, want) => !!end && end.dev === want.dev && (want.port === null || end.port === want.port);
    const out = [];
    for (const seg of segments(snap).byEnd.values()) {
        if (match(seg.a, ea) && match(seg.b, eb)) out.push(seg);
    }
    return out;
}
