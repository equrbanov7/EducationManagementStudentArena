// NOS CLI — əməliyyat vəziyyəti (show əmrləri üçün): şəbəkə mühərriki (`lab.engine`, NET) varsa ondan,
// yoxdursa konfiqdən hesablanan sadə ehtiyat variantından oxuyur. Heç vaxt istisna atmır.
import {dataPorts} from "./ifnames.js";
import {compressList, inNet, netOf} from "./util.js";

function deviceUp(dev) {
    return !!dev && dev.power.on && dev.power.fed !== false;
}

function tryEngine(lab, name, ...args) {
    const fn = lab.engine?.[name];
    if (typeof fn !== "function") return undefined;
    try { return fn.call(lab.engine, ...args); } catch (err) { return undefined; }
}

/** Fiziki portun vəziyyəti: {oper:"up"|"down"|"admin-down"|"err", up, speed, reason} */
export function portState(lab, dev, port) {
    const got = tryEngine(lab, "portState", dev.id, port.id);
    if (got && typeof got === "object") {
        const oper = got.oper || (got.up ? "up" : port.admin ? "down" : "admin-down");
        return {oper, up: !!got.up, speed: got.speed || port.speed, reason: got.reason || ""};
    }
    if (!port.admin) return {oper: "admin-down", up: false, speed: port.speed, reason: "port-shutdown"};
    const link = port.link ? lab.world.links[port.link] : null;
    if (!link || link.ok === false) return {oper: "down", up: false, speed: port.speed, reason: "link-down"};
    const other = link.a.dev === dev.id && link.a.port === port.id ? link.b : link.a;
    const peerDev = lab.world.devices[other.dev];
    const peer = peerDev?.ports.find(p => p.id === other.port);
    const up = !!peer && deviceUp(peerDev) && peer.admin !== false;
    return {oper: up ? "up" : "down", up, speed: Math.min(port.speed || 1000, peer?.speed || port.speed || 1000), reason: up ? "ok" : "link-down"};
}

/** Portun daşıdığı VLAN-lar (trunk üçün icazəlilər, access üçün tək VLAN + səs VLAN-ı). */
export function portVlans(dev, port) {
    const l2 = port.l2;
    if (!l2) return [];
    if (l2.mode === "trunk") {
        const known = Object.keys(dev.cfg.vlans || {}).map(Number);
        if (!known.includes(1)) known.push(1);
        const allowed = l2.allowed === "all" || !Array.isArray(l2.allowed) ? known : known.filter(v => l2.allowed.includes(v));
        return allowed.sort((a, b) => a - b);
    }
    return l2.voice ? [l2.vlan, l2.voice] : [l2.vlan];
}

/**
 * `show ip interface brief` sətirləri: [{id, ip, mask, method, status, proto, kind}]
 * status: "up" | "down" | "administratively down"
 */
export function ifRows(lab, dev) {
    const rows = [];
    const states = new Map();
    for (const port of dataPorts(dev)) {
        const st = portState(lab, dev, port);
        states.set(port.id, st);
        const l3 = port.l3;
        rows.push({
            id: port.id, kind: "phys", ip: l3?.ip || "", mask: l3?.mask || 0,
            method: l3?.dhcp ? "DHCP" : l3?.ip ? "manual" : "unset",
            status: st.oper === "admin-down" ? "administratively down" : st.up ? "up" : "down",
            proto: st.up ? "up" : "down",
        });
        for (const [id, sub] of Object.entries(dev.cfg.subifs || {})) {
            if (!id.startsWith(`${port.id}.`)) continue;
            const down = sub.admin === false;
            rows.push({
                id, kind: "sub", ip: sub.ip || "", mask: sub.mask || 0, method: sub.ip ? "manual" : "unset",
                status: down || st.oper === "admin-down" ? "administratively down" : st.up ? "up" : "down",
                proto: st.up && !down ? "up" : "down",
            });
        }
    }
    for (const [vlan, svi] of Object.entries(dev.cfg.svis || {})) {
        const id = Number(vlan);
        const carried = dataPorts(dev).some(p => states.get(p.id)?.up && portVlans(dev, p).includes(id));
        const exists = !!(dev.cfg.vlans || {})[id] || id === 1;
        const admin = svi.admin !== false;
        rows.push({
            id: `Vlan${id}`, kind: "svi", ip: svi.ip || "", mask: svi.mask || 0, method: svi.ip ? "manual" : "unset",
            status: !admin ? "administratively down" : exists && carried ? "up" : "down",
            proto: admin && exists && carried ? "up" : "down",
        });
    }
    return rows;
}

/** Marşrut cədvəli: [{net, mask, via, if, type, metric}] — mühərrik yoxdursa qoşulu şəbəkələr + statik marşrutlar. */
export function routeRows(lab, dev) {
    const got = tryEngine(lab, "routeTable", dev.id);
    if (Array.isArray(got)) return got;
    const rows = [];
    const up = ifRows(lab, dev).filter(r => r.ip && r.proto === "up");
    for (const r of up) {
        rows.push({net: netOf(r.ip, r.mask), mask: r.mask, via: null, if: r.id, type: "C", metric: 0});
        rows.push({net: r.ip, mask: 32, via: null, if: r.id, type: "L", metric: 0});
    }
    if (dev.cfg.ipRouting === false) return rows;
    for (const route of dev.cfg.routes || []) {
        const out = up.find(r => inNet(route.via, r.ip, r.mask));
        if (!out) continue;
        rows.push({net: route.net, mask: route.mask, via: route.via, if: out.id, type: route.mask === 0 ? "S*" : "S", metric: route.metric ?? 1});
    }
    return rows;
}

export const macRows = (lab, dev) => { const got = tryEngine(lab, "macTable", dev.id); return Array.isArray(got) ? got : []; };
export const arpRows = (lab, dev) => { const got = tryEngine(lab, "arpTable", dev.id); return Array.isArray(got) ? got : []; };
export const natRows = (lab, dev) => { const got = tryEngine(lab, "natTable", dev.id); return Array.isArray(got) ? got : []; };

/** DHCP icarələri: [{ip, mac, pool}] */
export function leaseRows(lab, dev) {
    const got = tryEngine(lab, "leases", dev.id);
    if (Array.isArray(got)) return got;
    return Object.entries(dev.cfg.dhcp?.leases || {}).map(([mac, lease]) => ({mac, ip: lease.ip, pool: lease.pool}));
}

// Qonşu kəşfi (LLDP) elan edən cihaz növləri: şəbəkə avadanlığı, IP telefon, Wi-Fi nöqtəsi (kompüterlər elan etmir).
const DISCOVERY = new Set(["router", "switch", "l3switch", "firewall", "phone", "ap"]);

/** Qonşular (LLDP/CDP cədvəli): [{localPort, dev, port, name, kind}] — passiv keçidlərdən (patch panel) keçmir. */
export function neighborRows(lab, dev) {
    const got = tryEngine(lab, "neighbors", dev.id);
    if (Array.isArray(got)) return got.filter(r => DISCOVERY.has(r.kind));
    const rows = [];
    for (const port of dataPorts(dev)) {
        if (!portState(lab, dev, port).up) continue;
        const link = lab.world.links[port.link];
        const other = link.a.dev === dev.id && link.a.port === port.id ? link.b : link.a;
        const peer = lab.world.devices[other.dev];
        if (!peer || !DISCOVERY.has(peer.kind)) continue;
        rows.push({localPort: port.id, dev: peer.id, port: other.port, name: peer.cfg?.hostname || peer.name, kind: peer.kind});
    }
    return rows;
}

/** Trunk portunda icazəli VLAN-ların mətn forması ("1-4094" / "10,20"). */
export function allowedText(port) {
    const a = port.l2?.allowed;
    if (a === "all" || !Array.isArray(a)) return "1-4094";
    return a.length ? compressList(a) : "none";
}
