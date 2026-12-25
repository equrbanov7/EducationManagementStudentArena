// NOS CLI — L2 «show» əmrləri: vlan brief, mac address-table, spanning-tree, power inline, qonşular (LLDP/CDP).
import {dataPorts, portIndex, shortName} from "./ifnames.js";
import {lpad, macDots, pad} from "./util.js";
import {macRows, neighborRows, portState, portVlans} from "./view.js";

const vlanIds = cfg => {
    const ids = Object.keys(cfg.vlans || {}).map(Number);
    if (!ids.includes(1)) ids.push(1);
    return ids.sort((a, b) => a - b);
};

const vlanName = (cfg, id) => cfg.vlans?.[id]?.name || (id === 1 ? "default" : `VLAN${String(id).padStart(4, "0")}`);

/** show vlan [brief] */
export function showVlan(c) {
    const {dev} = c;
    const out = ["", `${pad("VLAN", 5)}${pad("Name", 33)}${pad("Status", 10)}Ports`,
        `${"-".repeat(4)} ${"-".repeat(32)} ${"-".repeat(9)} ${"-".repeat(31)}`];
    for (const id of vlanIds(dev.cfg)) {
        const members = dataPorts(dev).filter(p => p.l2 && p.l2.mode !== "trunk" && (p.l2.vlan === id || p.l2.voice === id)).map(p => shortName(p.id));
        const rows = [];
        for (let i = 0; i < members.length; i += 4) rows.push(members.slice(i, i + 4).join(", "));
        out.push(`${pad(id, 5)}${pad(vlanName(dev.cfg, id).slice(0, 32), 33)}${pad("active", 10)}${rows[0] || ""}`);
        for (const row of rows.slice(1)) out.push(`${" ".repeat(48)}${row}`);
    }
    return out;
}

/** show mac address-table [vlan N] [interface X] */
export function showMac(c, a) {
    let rows = macRows(c.lab, c.dev);
    if (a.vlan) rows = rows.filter(r => Number(r.vlan) === a.vlan);
    if (a.target) rows = rows.filter(r => r.port === a.target.id);
    const out = ["          Mac Address Table", "-------------------------------------------", "",
        "Vlan    Mac Address       Type        Ports", "----    -----------       --------    -----"];
    for (const r of [...rows].sort((x, y) => x.vlan - y.vlan || String(x.mac).localeCompare(String(y.mac)))) {
        out.push(`${lpad(r.vlan, 4)}    ${pad(macDots(r.mac), 18)}${pad(String(r.type || "dynamic").toUpperCase(), 12)}${shortName(r.port)}`);
    }
    out.push(`Total Mac Addresses for this criterion: ${rows.length}`);
    if (!c.lab.engine) out.push("% MAC learning is not simulated in this lab build (network engine not loaded)");
    return out;
}

/** Mühərrikin STP hesabı: {enabled, bridgeId:"32768.MAC", rootBridgeId, isRoot, ports:[{port, role, state, cost}]} və ya null. */
function stpInfo(c) {
    try {
        const got = c.lab.engine?.stp?.(c.dev.id);
        return got && typeof got === "object" ? got : null;
    } catch (err) { return null; }
}

const ROLE = {root: "Root", designated: "Desg", alternate: "Altn"};

/** show spanning-tree [vlan N] — hər aktiv VLAN üçün kök/körpü və port rolları. */
export function showStp(c, a) {
    const {lab, dev} = c;
    if (dev.cfg.stp === false) return ["", "No spanning tree instance exists.", ""];
    const info = stpInfo(c);
    const mac = macDots(dataPorts(dev)[0]?.mac);
    const [rootPrio, rootMac] = String(info?.rootBridgeId || "").split(".");
    const isRoot = !info || info.isRoot !== false, ownPrio = Number(dev.cfg.stpPriority ?? 32768);
    const out = [];
    for (const id of vlanIds(dev.cfg)) {
        if (a.vlan && a.vlan !== id) continue;
        const ports = dataPorts(dev).filter(p => p.l2 && portState(lab, dev, p).up && portVlans(dev, p).includes(id));
        if (!ports.length && !a.vlan) continue;
        const prio = (Number(rootPrio) || 32768) + id;
        out.push("", `VLAN${String(id).padStart(4, "0")}`, "  Spanning tree enabled protocol rstp");
        out.push(`  Root ID    Priority    ${prio}`, `             Address     ${isRoot ? mac : macDots(rootMac)}`);
        if (isRoot) out.push("             This bridge is the root");
        out.push("             Hello Time   2 sec  Max Age 20 sec  Forward Delay 15 sec", "");
        out.push(`  Bridge ID  Priority    ${ownPrio + id}  (priority ${ownPrio} sys-id-ext ${id})`, `             Address     ${mac}`, "");
        out.push(`${pad("Interface", 20)}${pad("Role", 5)}${pad("Sts", 4)}${pad("Cost", 10)}${pad("Prio.Nbr", 9)}Type`,
            `${"-".repeat(19)} ---- --- --------- -------- ----`);
        for (const p of ports) {
            const row = info?.ports?.find(r => r.port === p.id);
            const cost = row?.cost ?? (p.speed >= 10000 ? 2 : 4);
            out.push(`${pad(shortName(p.id), 20)}${pad(ROLE[row?.role] || "Desg", 5)}${pad(row?.state || "FWD", 4)}${pad(cost, 10)}${pad(`128.${portIndex(dev, p.id)}`, 9)}P2p`);
        }
    }
    return out.length ? [...out, ""] : ["", "No spanning tree instance exists.", ""];
}

const PD = {phone: {name: "IP Phone", cls: 2, watts: 6.5}, ap: {name: "Access Point", cls: 3, watts: 12.9}};

/** show power inline */
export function showPower(c) {
    const {lab, dev} = c;
    const ports = dataPorts(dev).filter(p => p.poe);
    if (!ports.length) return ["% Power over Ethernet is not supported on this device"];
    const budget = lab.model(dev)?.poeBudgetW || 370;
    const rows = ports.map(p => {
        const link = p.link ? lab.world.links[p.link] : null;
        const other = link ? (link.a.dev === dev.id && link.a.port === p.id ? link.b : link.a) : null;
        const peer = other ? lab.world.devices[other.dev] : null;
        const pd = peer && p.admin && link.ok !== false && c.dev.power.on ? PD[peer.kind] : null;
        return {p, pd};
    });
    const used = rows.reduce((sum, r) => sum + (r.pd?.watts || 0), 0);
    const f = v => v.toFixed(1);
    const out = [`Available:${f(budget)}(w)  Used:${f(used)}(w)  Remaining:${f(budget - used)}(w)`, "",
        "Interface Admin  Oper       Power   Device              Class Max", "                            (Watts)",
        "--------- ------ ---------- ------- ------------------- ----- ----"];
    for (const {p, pd} of rows) {
        out.push(`${pad(shortName(p.id), 10)}${pad(p.admin ? "auto" : "off", 7)}${pad(pd ? "on" : "off", 11)}${pad(f(pd?.watts || 0), 8)}${pad(pd?.name || "n/a", 20)}${pad(pd?.cls ?? "n/a", 6)}30.0`);
    }
    return out;
}

const CAP = {router: "R", switch: "S", l3switch: "R S", firewall: "R", phone: "T", ap: "W", server: "H", pc: "H"};
const PLATFORM = dev => String(dev?.model || "").toUpperCase();

/** show lldp neighbors / show cdp neighbors [detail] */
export function showNeighbors(c, a) {
    const {lab, dev} = c;
    const rows = neighborRows(lab, dev);
    if (a.detail) {
        const out = [];
        for (const r of rows) {
            const peer = lab.world.devices[r.dev];
            out.push("-------------------------", `Device ID: ${r.name}`);
            const ip = peer?.ports.find(p => p.l3?.ip)?.l3.ip || Object.values(peer?.cfg?.svis || {}).find(s => s.ip)?.ip;
            if (ip) out.push("Entry address(es):", `  IP address: ${ip}`);
            out.push(`Platform: ${PLATFORM(peer)},  Capabilities: ${CAP[r.kind] || "H"}`);
            out.push(`Interface: ${r.localPort},  Port ID (outgoing port): ${r.port}`, "Holdtime : 120 sec", "");
        }
        return out.length ? out : [""];
    }
    const out = ["Capability Codes: R - Router, S - Switch, H - Host, T - Telephone, W - WLAN Access Point", "",
        `${pad("Device ID", 17)}${pad("Local Intrfce", 18)}${pad("Holdtme", 11)}${pad("Capability", 12)}${pad("Platform", 11)}Port ID`];
    for (const r of rows) {
        out.push(`${pad(String(r.name).slice(0, 16), 17)}${pad(shortName(r.localPort), 18)}${pad(120, 11)}${pad(CAP[r.kind] || "H", 12)}${pad(PLATFORM(lab.world.devices[r.dev]).slice(0, 10), 11)}${shortName(r.port)}`);
    }
    out.push("", `Total entries displayed: ${rows.length}`);
    return out;
}
