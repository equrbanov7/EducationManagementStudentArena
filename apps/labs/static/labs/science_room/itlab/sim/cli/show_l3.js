// NOS CLI — L3 «show» əmrləri: ip route, arp, ip dhcp binding/pool, ip nat translations, access-lists, zone/policy.
import {longName} from "./ifnames.js";
import {aclEntryText, aclIsStandard} from "./show_run.js";
import {classLen, ipToInt, lenToMask, macDots, netOf, pad, lpad} from "./util.js";
import {arpRows, leaseRows, natRows, routeRows} from "./view.js";

const CODE = {C: "C", L: "L", S: "S", "S*": "S*", D: "D", O: "O"};

/** show ip route */
export function showIpRoute(c) {
    const {lab, dev} = c;
    if (c.caps.kind === "switch" || dev.cfg.ipRouting === false) {
        const gw = dev.cfg.gateway;
        return [`Default gateway is ${gw || "not set"}`, "", "Host               Gateway           Last Use    Total Uses  Interface",
            "ICMP redirect cache is empty"];
    }
    const rows = [...routeRows(lab, dev)].sort((a, b) => ipToInt(a.net) - ipToInt(b.net) || a.mask - b.mask);
    const out = ["Codes: L - local, C - connected, S - static, O - OSPF, B - BGP, D - DHCP",
        "       * - candidate default, U - per-user static route", ""];
    const def = rows.find(r => r.mask === 0 && r.via);
    out.push(def ? `Gateway of last resort is ${def.via} to network 0.0.0.0` : "Gateway of last resort is not set", "");
    const groups = new Map();
    for (const r of rows) {
        if (r.mask === 0) continue;
        const major = netOf(r.net, classLen(r.net));
        if (!groups.has(major)) groups.set(major, []);
        groups.get(major).push(r);
    }
    for (const r of rows.filter(x => x.mask === 0)) out.push(routeLine(r, 6));
    for (const [major, list] of groups) {
        const masks = new Set(list.map(r => r.mask));
        const cls = classLen(major);
        if (list.length > 1 || list[0].mask !== cls) {
            out.push(masks.size > 1
                ? `      ${major}/${cls} is variably subnetted, ${list.length} subnets, ${masks.size} masks`
                : `      ${major}/${[...masks][0]} is subnetted, ${list.length} subnets`);
        }
        for (const r of list) out.push(routeLine(r, 9));
    }
    return out;
}

function routeLine(r, width) {
    const code = pad(CODE[r.type] || r.type || "S", width);
    const dest = `${r.net}/${r.mask}`;
    if (!r.via) return `${code}${dest} is directly connected, ${longName(r.if)}`;
    const ad = r.type === "D" ? 254 : (r.metric ?? 1);
    return `${code}${dest} [${ad}/0] via ${r.via}${r.if && r.type !== "S" && r.type !== "S*" ? `, ${longName(r.if)}` : ""}`;
}

/** show arp / show ip arp */
export function showArp(c) {
    const {lab, dev} = c;
    const out = ["Protocol  Address          Age (min)  Hardware Addr   Type   Interface"];
    const own = [];
    for (const p of dev.ports) if (p.l3?.ip) own.push({ip: p.l3.ip, mac: p.mac, if: p.id, self: true});
    const baseMac = dev.ports.find(p => p.mac)?.mac;
    for (const [vlan, svi] of Object.entries(dev.cfg.svis || {})) if (svi.ip) own.push({ip: svi.ip, mac: baseMac, if: `Vlan${vlan}`, self: true});
    for (const [id, sub] of Object.entries(dev.cfg.subifs || {})) {
        if (sub.ip) own.push({ip: sub.ip, mac: dev.ports.find(p => p.id === id.split(".")[0])?.mac, if: id, self: true});
    }
    const seen = new Set(own.map(r => r.ip));
    const rows = [...own, ...arpRows(lab, dev).filter(r => !seen.has(r.ip))];
    for (const r of rows.sort((a, b) => ipToInt(a.ip) - ipToInt(b.ip))) {
        out.push(`Internet  ${pad(r.ip, 17)}${lpad(r.self ? "-" : "0", 8)}   ${pad(macDots(r.mac), 16)}ARPA   ${r.if ? longName(r.if) : ""}`);
    }
    return out;
}

/** show ip dhcp binding */
export function showDhcpBinding(c) {
    const out = ["Bindings from all pools not associated with VRF:",
        "IP address          Client-ID/              Lease expiration        Type",
        "                    Hardware address/"];
    for (const r of leaseRows(c.lab, c.dev).sort((a, b) => ipToInt(a.ip) - ipToInt(b.ip))) {
        out.push(`${pad(r.ip, 20)}${pad(macDots(r.mac), 24)}${pad("Mar 02 1993 12:00 AM", 24)}Automatic`);
    }
    return out;
}

/** show ip dhcp pool */
export function showDhcpPool(c) {
    const {lab, dev} = c;
    const pools = dev.cfg.dhcp?.pools || [];
    if (!pools.length) return [""];
    const leases = leaseRows(lab, dev);
    const out = [];
    for (const pool of pools) {
        const total = pool.mask ? Math.max(0, 2 ** (32 - pool.mask) - 2) : 0;
        const used = leases.filter(l => l.pool === pool.name).length;
        out.push(`Pool ${pool.name} :`, " Utilization mark (high/low)    : 100 / 0", " Subnet size (first/next)       : 0 / 0",
            ` Total addresses                : ${total}`, ` Leased addresses               : ${used}`,
            ` Excluded addresses             : ${(pool.excluded || []).length}`, " Pending event                  : none",
            " 1 subnet is currently in the pool :",
            " Current index        IP address range                    Leased/Excluded/Total",
            ` ${pad(pool.start || "0.0.0.0", 21)}${pad(`${pool.start || "0.0.0.0"} - ${pool.end || "0.0.0.0"}`, 36)}${used} / ${(pool.excluded || []).length} / ${total}`, "");
        if (pool.net) out.splice(out.length - 1, 0, ` Network ${pool.net} ${lenToMask(pool.mask)}, default-router ${pool.gateway || "not set"}, dns-server ${(pool.dns || []).join(" ") || "not set"}`);
    }
    return out;
}

/** show ip nat translations */
export function showNat(c) {
    const {lab, dev} = c;
    const out = ["Pro  Inside global         Inside local          Outside local         Outside global"];
    const outIp = id => {
        const port = dev.ports.find(p => p.id === id);
        return port?.l3?.ip || dev.cfg.subifs?.[id]?.ip || "0.0.0.0";
    };
    const nat = dev.cfg.nat || {};
    for (const s of nat.static || []) {
        const global = s.outsideIp || outIp(s.outIf || nat.outside?.[0]);
        const g = s.outsidePort ? `${global}:${s.outsidePort}` : global;
        const l = s.insidePort ? `${s.insideIp}:${s.insidePort}` : s.insideIp;
        out.push(`${pad(s.proto && s.proto !== "ip" ? s.proto : "---", 5)}${pad(g, 22)}${pad(l, 22)}${pad("---", 22)}---`);
    }
    const ep = e => (e && e.ip ? (e.port ? `${e.ip}:${e.port}` : e.ip) : "---");
    for (const r of natRows(lab, dev)) {
        out.push(`${pad(r.proto || "icmp", 5)}${pad(ep(r.insideGlobal), 22)}${pad(ep(r.insideLocal), 22)}${pad(ep(r.outside), 22)}${ep(r.outside)}`);
    }
    return out;
}

/** show access-lists [name] */
export function showAcl(c, a) {
    const {cfg} = c;
    const names = Object.keys(cfg.acls || {}).filter(n => !a.name || n === String(a.name));
    const out = [];
    for (const name of names) {
        const std = aclIsStandard(cfg, name);
        out.push(`${std ? "Standard" : "Extended"} IP access list ${name}`);
        cfg.acls[name].forEach((entry, i) => {
            let text = aclEntryText(entry, std);
            if (std && entry.src && entry.src !== "any" && entry.srcWild && entry.srcWild !== "0.0.0.0") {
                text = `${entry.action} ${entry.src}, wildcard bits ${entry.srcWild}`;
            }
            out.push(`    ${(i + 1) * 10} ${text}`);
        });
    }
    return out;
}

/** show ip interface [x] — qısa: ünvan, helper, ACL bağlamaları */
export function showIpInterface(c, rows) {
    const {cfg} = c;
    const out = [];
    for (const r of rows) {
        out.push(`${longName(r.id)} is ${r.status}, line protocol is ${r.proto}`);
        if (!r.ip) { out.push("  Internet protocol processing disabled"); continue; }
        out.push(`  Internet address is ${r.ip}/${r.mask}`, "  Broadcast address is 255.255.255.255", "  MTU is 1500 bytes");
        out.push(`  Helper address is ${cfg.helpers?.[r.id] || "not set"}`);
        out.push(`  Outgoing access list is ${cfg.aclBind?.[r.id]?.out || "not set"}`);
        out.push(`  Inbound  access list is ${cfg.aclBind?.[r.id]?.in || "not set"}`);
        const nat = cfg.nat?.inside?.includes(r.id) ? "inside" : cfg.nat?.outside?.includes(r.id) ? "outside" : null;
        if (nat) out.push(`  Network address translation is enabled, interface in domain ${nat}`);
    }
    return out;
}

/** show zone security (firewall) */
export function showZones(c) {
    const zones = c.cfg.zones || {};
    const out = [];
    for (const [zone, members] of Object.entries(zones)) {
        out.push(`zone ${zone}`, "  Member Interfaces:");
        for (const id of members) out.push(`    ${longName(id)}`);
        out.push("");
    }
    return out.length ? out : ["% No security zones configured"];
}

/** show policy (firewall) */
export function showPolicy(c) {
    const list = c.cfg.policies || [];
    const out = ["Zone policy table (first match wins; traffic between different zones is denied by default)", "",
        `${pad("Seq", 5)}${pad("From", 12)}${pad("To", 12)}${pad("Action", 8)}${pad("Proto", 7)}${pad("Source", 20)}${pad("Destination", 20)}Port`];
    list.forEach((p, i) => {
        out.push(`${pad((i + 1) * 10, 5)}${pad(p.from, 12)}${pad(p.to, 12)}${pad(p.action, 8)}${pad(p.proto || "ip", 7)}${pad(p.src || "any", 20)}${pad(p.dst || "any", 20)}${p.port || "any"}${p.log ? " log" : ""}`);
    });
    if (!list.length) out.push("(no policies — all inter-zone traffic is dropped)");
    out.push("", "Traffic to the firewall itself (To = self) is permitted by default; the first matching 'to self' rule decides.");
    return out;
}
