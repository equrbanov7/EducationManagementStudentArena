// NOS CLI — running-config / startup-config mətninin generatoru (cfg-dən, sabit ardıcıllıqla).
// Çıxış eyni CLI ilə geri oxuna bilir: yaradılan sətirləri təzə cihaza tətbiq etsən eyni cfg alınır (round-trip testi).
import {longName, sortIfIds} from "./ifnames.js";
import {compressList, lenToMask} from "./util.js";

export const NOS_VERSION = "4.2";

const PORT_NAMES = {20: "ftp-data", 21: "ftp", 23: "telnet", 25: "smtp", 53: "domain", 69: "tftp", 80: "www", 110: "pop3", 123: "ntp", 161: "snmp"};
export const PORT_NUMBERS = Object.fromEntries(Object.entries(PORT_NAMES).map(([n, name]) => [name, Number(n)]));

export function aclIsStandard(cfg, name) {
    if (/^\d+$/.test(name)) { const n = Number(name); return n < 100 || (n >= 1300 && n < 2000); }
    return cfg.aclMeta?.[name]?.type !== "extended";
}

function addrText(ip, wild) {
    if (!ip || ip === "any") return "any";
    if (!wild || wild === "0.0.0.0") return `host ${ip}`;
    return `${ip} ${wild}`;
}

function portText(port) {
    if (port === undefined || port === null || port === "") return "";
    if (typeof port === "object") {
        if (port.gt !== undefined) return ` gt ${port.gt}`;
        if (port.lt !== undefined) return ` lt ${port.lt}`;
        if (port.range) return ` range ${port.range[0]} ${port.range[1]}`;
        if (port.eq !== undefined) return ` eq ${PORT_NAMES[port.eq] || port.eq}`;
        return "";
    }
    const m = /^(\d+)-(\d+)$/.exec(String(port));
    if (m) return ` range ${m[1]} ${m[2]}`;
    return ` eq ${PORT_NAMES[port] || port}`;
}

/** Bir ACL qaydasının mətni ("permit tcp any host 10.0.0.5 eq www"). */
export function aclEntryText(entry, standard) {
    if (standard) {
        const src = !entry.src || entry.src === "any" ? "any"
            : !entry.srcWild || entry.srcWild === "0.0.0.0" ? `host ${entry.src}` : `${entry.src} ${entry.srcWild}`;
        return `${entry.action} ${src}`;
    }
    return `${entry.action} ${entry.proto || "ip"} ${addrText(entry.src, entry.srcWild)} ${addrText(entry.dst, entry.dstWild)}${portText(entry.port)}`;
}

/** Firewall qaydasının mətni ("policy from LAN to WAN permit tcp any any 443 log"). */
export function policyText(p) {
    const port = p.port === undefined || p.port === null || p.port === "" || p.port === "any" ? "" : ` ${p.port}`;
    return `policy from ${p.from} to ${p.to} ${p.action} ${p.proto || "ip"} ${p.src || "any"} ${p.dst || "any"}${port}${p.log ? " log" : ""}`;
}

function ipLine(ip, mask) {
    return ` ip address ${ip} ${lenToMask(mask)}`;
}

function commonIfLines(cfg, id) {
    const out = [];
    if (cfg.helpers?.[id]) out.push(` ip helper-address ${cfg.helpers[id]}`);
    const bind = cfg.aclBind?.[id];
    if (bind?.in) out.push(` ip access-group ${bind.in} in`);
    if (bind?.out) out.push(` ip access-group ${bind.out} out`);
    if (cfg.nat?.inside?.includes(id)) out.push(" ip nat inside");
    if (cfg.nat?.outside?.includes(id)) out.push(" ip nat outside");
    for (const [zone, members] of Object.entries(cfg.zones || {})) if (members.includes(id)) out.push(` zone-member security ${zone}`);
    return out;
}

function physLines(view, port) {
    const {cfg, kind} = view;
    const out = [`interface ${longName(port.id)}`];
    const routedKind = kind === "router" || kind === "firewall";
    if (port.desc) out.push(` description ${port.desc}`);
    if (port.l2) {
        const l2 = port.l2;
        if (l2.vlan && l2.vlan !== 1) out.push(` switchport access vlan ${l2.vlan}`);
        if (Array.isArray(l2.allowed)) out.push(` switchport trunk allowed vlan ${l2.allowed.length ? compressList(l2.allowed) : "none"}`);
        if (l2.native && l2.native !== 1) out.push(` switchport trunk native vlan ${l2.native}`);
        if (l2.mode === "trunk") out.push(" switchport mode trunk");
        if (l2.voice) out.push(` switchport voice vlan ${l2.voice}`);
    } else if (port.l3) {
        if (!routedKind && port.role !== "mgmt") out.push(" no switchport");
        if (port.l3.dhcp) out.push(" ip address dhcp");
        else if (port.l3.ip) out.push(ipLine(port.l3.ip, port.l3.mask));
        else out.push(" no ip address");
    }
    out.push(...commonIfLines(cfg, port.id));
    const extra = cfg.ifx?.[port.id];
    if (extra?.duplex) out.push(` duplex ${extra.duplex}`);
    if (extra?.speed) out.push(` speed ${extra.speed}`);
    if (!port.admin) out.push(" shutdown");
    else if (routedKind) out.push(" no shutdown");
    return out;
}

function subLines(cfg, id, sub) {
    const out = [`interface ${longName(id)}`];
    if (sub.desc) out.push(` description ${sub.desc}`);
    if (sub.vlan) out.push(` encapsulation dot1Q ${sub.vlan}`);
    if (sub.ip) out.push(ipLine(sub.ip, sub.mask));
    out.push(...commonIfLines(cfg, id));
    if (sub.admin === false) out.push(" shutdown");
    return out;
}

function sviLines(cfg, vlan, svi) {
    const id = `Vlan${vlan}`;
    const out = [`interface ${id}`];
    if (svi.desc) out.push(` description ${svi.desc}`);
    if (svi.ip) out.push(ipLine(svi.ip, svi.mask));
    else out.push(" no ip address");
    out.push(...commonIfLines(cfg, id));
    out.push(svi.admin === false ? " shutdown" : " no shutdown");
    return out;
}

function dhcpLines(cfg) {
    const dhcp = cfg.dhcp;
    if (!dhcp) return [];
    const out = [];
    if (dhcp.enabled === false) out.push("no service dhcp");
    for (const r of dhcp.excludedRanges || []) out.push(`ip dhcp excluded-address ${r.from}${r.to !== r.from ? ` ${r.to}` : ""}`);
    if (out.length) out.push("!");
    for (const pool of dhcp.pools || []) {
        out.push(`ip dhcp pool ${pool.name}`);
        if (pool.net) out.push(` network ${pool.net} ${lenToMask(pool.mask)}`);
        if (pool.gateway) out.push(` default-router ${pool.gateway}`);
        if (pool.dns?.length) out.push(` dns-server ${pool.dns.join(" ")}`);
        if (pool.domain) out.push(` domain-name ${pool.domain}`);
        for (const [code, value] of Object.entries(pool.options || {})) {
            out.push(` option ${code} ${/^\d+\.\d+\.\d+\.\d+$/.test(value) ? "ip" : "ascii"} ${value}`);
        }
        if (pool.lease) out.push(` lease ${pool.lease}`);
        out.push("!");
    }
    return out;
}

function aclLines(cfg) {
    const out = [];
    const names = Object.keys(cfg.acls || {});
    for (const name of names.filter(n => /^\d+$/.test(n)).sort((a, b) => a - b)) {
        const std = aclIsStandard(cfg, name);
        for (const entry of cfg.acls[name]) out.push(`access-list ${name} ${aclEntryText(entry, std)}`);
    }
    for (const name of names.filter(n => !/^\d+$/.test(n)).sort()) {
        const std = aclIsStandard(cfg, name);
        out.push(`ip access-list ${std ? "standard" : "extended"} ${name}`);
        for (const entry of cfg.acls[name]) out.push(` ${aclEntryText(entry, std)}`);
    }
    return out;
}

function natLines(cfg) {
    const nat = cfg.nat;
    if (!nat) return [];
    const out = [];
    if (nat.overload) {
        const acl = nat.overload.acl === "any" || !nat.overload.acl ? "any" : nat.overload.acl;
        out.push(`ip nat inside source list ${acl} interface ${longName(nat.overload.outIf)} overload`);
    }
    for (const s of nat.static || []) {
        const outside = s.outsideIp ? s.outsideIp : `interface ${longName(s.outIf || nat.outside?.[0] || "")}`;
        if (s.proto && s.proto !== "ip") out.push(`ip nat inside source static ${s.proto} ${s.insideIp} ${s.insidePort} ${outside} ${s.outsidePort}`);
        else out.push(`ip nat inside source static ${s.insideIp} ${s.outsideIp}`);
    }
    return out;
}

function lineLines(cfg) {
    const out = ["line con 0"];
    const con = cfg.lines?.con;
    if (con?.password) out.push(` password ${con.password}`);
    if (con?.login) out.push(" login");
    const vty = cfg.lines?.vty;
    out.push("line vty 0 4");
    if (vty) {
        if (vty.accessClass) out.push(` access-class ${vty.accessClass} in`);
        if (vty.password) out.push(` password ${vty.password}`);
        out.push(vty.login === "local" ? " login local" : vty.login === false ? " no login" : " login");
        const transport = vty.transport || ["telnet"];
        out.push(` transport input ${transport.length ? transport.join(" ") : "none"}`);
    }
    return out;
}

/**
 * Konfiqurasiya mətni. view = {kind, cfg, ports} — canlı cihaz və ya startup görüntüsündən yığılmış psevdo-cihaz.
 * Qaytarır: "!" ilə başlayan gövdə sətirləri (başlıq — "Building configuration..." — çağıran tərəfdədir).
 */
export function configLines(view) {
    const {cfg, kind} = view;
    const out = ["!", `version ${NOS_VERSION}`, "!", `hostname ${cfg.hostname}`, "!"];
    if (cfg.enableSecret) out.push(`enable secret 9 ${cfg.enableSecret}`, "!");
    for (const user of cfg.users || []) out.push(`username ${user.name} privilege ${user.priv ?? 1} secret 9 ${user.secret}`);
    if (cfg.users?.length) out.push("!");
    if (cfg.domain) out.push(`ip domain-name ${cfg.domain}`);
    for (const dns of cfg.dns || []) out.push(`ip name-server ${dns}`);
    if (kind === "l3switch" && cfg.ipRouting) out.push("ip routing");
    if ((kind === "router" || kind === "firewall") && cfg.ipRouting === false) out.push("no ip routing");
    if (out[out.length - 1] !== "!") out.push("!");
    out.push(...dhcpLines(cfg));
    if (cfg.stp === false) out.push("no spanning-tree vlan 1-4094", "!");
    else if (kind === "switch" || kind === "l3switch") out.push("spanning-tree mode rapid-pvst", ...(cfg.stpPriority !== undefined ? [`spanning-tree vlan 1-4094 priority ${cfg.stpPriority}`] : []), "!");
    for (const id of Object.keys(cfg.vlans || {}).map(Number).sort((a, b) => a - b)) {
        if (id === 1) continue;
        out.push(`vlan ${id}`);
        const name = cfg.vlans[id]?.name;
        if (name && name !== `VLAN${String(id).padStart(4, "0")}`) out.push(` name ${name}`);
        out.push("!");
    }
    for (const zone of Object.keys(cfg.zones || {})) out.push(`zone security ${zone}`, "!");
    const data = view.ports.filter(p => ["rj45", "sfp", "sfp+"].includes(p.media));
    for (const port of data) {
        out.push(...physLines(view, port), "!");
        const subs = sortIfIds(view, Object.keys(cfg.subifs || {}).filter(id => id.startsWith(`${port.id}.`)));
        for (const id of subs) out.push(...subLines(cfg, id, cfg.subifs[id]), "!");
    }
    for (const vlan of Object.keys(cfg.svis || {}).map(Number).sort((a, b) => a - b)) out.push(...sviLines(cfg, vlan, cfg.svis[vlan]), "!");
    if (cfg.gateway && kind === "switch") out.push(`ip default-gateway ${cfg.gateway}`);
    for (const r of cfg.routes || []) {
        out.push(`ip route ${r.net} ${lenToMask(r.mask)} ${r.via}${r.metric && r.metric !== 1 ? ` ${r.metric}` : ""}`);
    }
    out.push(...natLines(cfg));
    if (out[out.length - 1] !== "!") out.push("!");
    const acl = aclLines(cfg);
    if (acl.length) out.push(...acl, "!");
    for (const p of cfg.policies || []) out.push(policyText(p));
    if (cfg.policies?.length) out.push("!");
    if (cfg.banner) out.push(`banner motd ^C`, ...String(cfg.banner).split("\n"), "^C", "!");
    out.push(...lineLines(cfg), "!", "end");
    return out;
}

/** Canlı cihazdan `configLines` üçün görünüş. */
export const liveView = dev => ({kind: dev.kind, cfg: dev.cfg, ports: dev.ports});

/** Startup görüntüsündən görünüş (port mediası/rolu canlı cihazdan götürülür). */
export function snapView(dev, snap) {
    const ports = dev.ports.map(p => ({...p, ...(snap.ports.find(r => r.id === p.id) || {})}));
    return {kind: dev.kind, cfg: snap.cfg, ports};
}

export function withHeader(lines, title = "Current configuration") {
    const bytes = lines.reduce((sum, l) => sum + l.length + 1, 0);
    return ["Building configuration...", "", `${title} : ${bytes} bytes`, ...lines];
}
