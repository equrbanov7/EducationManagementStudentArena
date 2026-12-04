// İT laboratoriyası — «show» cədvəlləri: MAC cədvəli, ARP cədvəli, interfeyslər, ünvan toqquşmaları.
// Cədvəllər cari dünyadan hesablanır (hostlar daim yayım göndərdiyi üçün cədvəllər dolu sayılır).
import {inSubnet, parseIp} from "./ip.js";
import {portState, DATA_MEDIA} from "./l1.js";
import {reach} from "./l2.js";
import {nodes, usable} from "./l3.js";
import {isSwitch} from "./net_stp.js";

const live = iface => !!iface && iface.up && iface.node.alive && !!iface.l2 && !!iface.mac;

/** macTable(switchId) → [{vlan, mac, port, type:"dynamic"}] */
export function macTable(snap, switchId) {
    const dev = snap.world.devices[switchId];
    if (!dev || !isSwitch(dev)) return [];
    const prefix = `${switchId}#`, seen = new Set(), out = [];
    for (const node of nodes(snap).list) {
        for (const iface of node.ifaces) {
            if (!live(iface)) continue;
            const r = reach(snap, iface);
            for (const [key, inPort] of r.entered) {
                if (!key.startsWith(prefix) || inPort === null) continue;
                const vlan = Number(key.slice(prefix.length)), id = `${vlan}|${iface.mac}`;
                if (seen.has(id)) continue;
                seen.add(id);
                out.push({vlan, mac: iface.mac, port: inPort, type: "dynamic"});
            }
        }
    }
    const order = new Map(dev.ports.map((p, i) => [p.id, i]));
    return out.sort((a, b) => (a.vlan - b.vlan) || (order.get(a.port) - order.get(b.port)) || (a.mac < b.mac ? -1 : 1));
}

/** arpTable(devId) → [{ip, mac, if}] — eyni şəbəkədəki, cavab verə bilən qonşular. */
export function arpTable(snap, devId) {
    const idx = nodes(snap), out = [], seen = new Set();
    for (const node of idx.list) {
        if (node.dev.id !== devId || !node.alive || node.bmc) continue;
        for (const iface of node.ifaces) {
            if (!usable(iface) || !iface.l2) continue;
            const r = reach(snap, iface);
            for (const other of idx.list) {
                if (other === node) continue;
                for (const x of other.ifaces) {
                    if (!usable(x) || !x.key || !r.hits.has(x.key) || !inSubnet(x.ip, iface.ip, iface.mask)) continue;
                    const id = `${iface.id}|${x.ip}`;
                    if (seen.has(id)) continue;
                    seen.add(id);
                    out.push({ip: x.ip, mac: x.mac, if: iface.id});
                }
            }
        }
    }
    return out.sort((a, b) => parseIp(a.ip) - parseIp(b.ip));
}

/**
 * interfaces(devId) → [{id, ip, mask, oper:"up"|"down"|"admin-down"|"err", admin, vlan?, mode?, kind, mac, speed, reason, desc, dhcp}]
 * Bütün data portları (L2 portlar ünvansız) + alt-interfeyslər + SVI-lər + loopback-lər.
 */
export function interfaces(snap, devId) {
    const dev = snap.world.devices[devId];
    if (!dev) return [];
    const mine = nodes(snap).list.filter(n => n.dev.id === devId);
    const byPort = new Map();
    for (const node of mine) for (const i of node.ifaces) if (i.port && (i.kind === "phys" || i.kind === "wifi" || i.kind === "bmc")) byPort.set(i.port, i);
    const out = [];
    for (const port of dev.ports) {
        if (!DATA_MEDIA.has(port.media) && port.media !== "wifi") continue;
        const st = portState(snap, devId, port.id), iface = byPort.get(port.id);
        const row = {id: port.id, ip: iface?.ip || "", mask: iface?.ip ? iface.mask : 0, oper: st.oper, admin: port.admin !== false,
            kind: "phys", mac: port.mac || "", speed: st.speed || 0, reason: st.reason, desc: port.desc || "", dhcp: !!port.l3?.dhcp};
        if (port.l2) { row.mode = port.l2.mode; row.vlan = port.l2.mode === "trunk" ? Number(port.l2.native) || 1 : Number(port.l2.vlan) || 1; }
        if (iface?.kind === "bmc") row.role = "bmc";
        if (iface?.vlan && !port.l2) row.vlan = iface.vlan;
        out.push(row);
    }
    for (const node of mine) {
        for (const i of node.ifaces) {
            if (i.kind !== "sub" && i.kind !== "svi" && i.kind !== "lo") continue;
            const row = {id: i.id, ip: i.ip, mask: i.ip ? i.mask : 0, oper: i.up ? "up" : i.admin ? "down" : "admin-down", admin: i.admin,
                kind: i.kind, mac: i.mac, speed: 0, reason: i.up ? "ok" : i.down || "link-down", desc: "", dhcp: false};
            if (i.vlan) row.vlan = i.vlan;
            out.push(row);
        }
    }
    return out;
}

/** Eyni yayım domenində təkrarlanan ünvanlar: [{ip, devs:[devId…], names:[…]}] */
export function duplicates(snap) {
    const out = [];
    for (const [ip, list] of nodes(snap).ipIndex) {
        const ups = list.filter(i => usable(i) && i.l2);
        if (ups.length < 2) continue;
        const group = new Set();
        for (const a of ups) {
            const r = reach(snap, a);
            for (const b of ups) if (a !== b && a.node !== b.node && r.hits.has(b.key)) { group.add(a.node); group.add(b.node); }
        }
        if (group.size >= 2) out.push({ip, devs: [...group].map(n => n.dev.id), names: [...group].map(n => n.name)});
    }
    return out.sort((a, b) => parseIp(a.ip) - parseIp(b.ip));
}
