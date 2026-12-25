// NOS CLI — cihazın konfiqurasiya vəziyyəti üzərində əməliyyatlar: imkanlar (caps), startup-config anlıq görüntüsü,
// zavod sıfırlaması, törəmə sahələr (DHCP hovuzunun start/end/excluded, ssh/telnet xidmətləri).
// Yazılan cfg açarları CONTRACT §3 cədvəlindəkilərdir; NOS-un əlavə etdikləri:
//   cfg.enableSecret (hash), cfg.banner, cfg.domain, cfg.users [{name, secret(hash), priv}],
//   cfg.lines {con:{password,login}, vty:{password, login:false|true|"local", transport:[..]}},
//   cfg.aclMeta {[ad]:{type:"standard"|"extended"}}, cfg.ifx {[ifId]:{speed?,duplex?,desc?}},
//   cfg.dhcp.excludedRanges [{from,to}], hovuzda `domain`, `lease`; subif/svi-də `admin`, `desc`;
//   cfg.nat.static[i].outsideIp | .outIf;  dev.nv = {startup: görüntü|null, bootAt}.
import {broadcastOf, intToIp, ipToInt, isIp, netOf} from "./util.js";

const L2 = new Set(["switch", "l3switch"]);

export function capsOf(dev) {
    const kind = dev.kind;
    return {
        kind,
        l2: L2.has(kind),                       // switchport əmrləri, VLAN bazası
        l3sw: kind === "l3switch",
        router: kind === "router" || kind === "firewall",
        fw: kind === "firewall",
        svi: L2.has(kind),                      // interface vlan N
        subif: kind === "router" || kind === "firewall",
        routes: kind !== "switch",              // ip route / ip routing
        nat: kind === "router" || kind === "firewall",
        dhcp: kind !== "switch",
        acl: kind !== "switch",                 // ip access-group (interfeysə bağlama)
        aclDef: true,                           // ACL tərifi hər cihazda (L2 kommutatorda «line vty» → access-class üçün)
    };
}

// NOS-un sahib olduğu cfg açarları (startup görüntüsünə düşür; başqa agentlərin açarlarına toxunulmur).
const OWNED = ["hostname", "vlans", "svis", "subifs", "ipRouting", "routes", "gateway", "dns", "dhcp", "helpers", "nat",
    "acls", "aclMeta", "aclBind", "zones", "policies", "enableSecret", "banner", "domain", "users", "lines", "stp", "stpPriority", "ifx"];
const PORT_KEYS = ["admin", "desc", "l2", "l3"];

const DATA_MEDIA = new Set(["rj45", "sfp", "sfp+"]);
const isData = port => DATA_MEDIA.has(port.media);

/** Running-config-in struktur görüntüsü (startup-config kimi saxlanır — mətn yox, dəqiq bərpa üçün). */
export function snapshot(dev) {
    const cfg = {};
    for (const key of OWNED) if (dev.cfg[key] !== undefined) cfg[key] = structuredClone(dev.cfg[key]);
    if (cfg.dhcp) cfg.dhcp.leases = {};
    const ports = dev.ports.filter(isData).map(p => {
        const row = {id: p.id};
        for (const key of PORT_KEYS) row[key] = structuredClone(p[key] ?? null);
        return row;
    });
    return {cfg, ports};
}

function applySnapshot(dev, snap) {
    for (const key of OWNED) delete dev.cfg[key];
    Object.assign(dev.cfg, structuredClone(snap.cfg));
    for (const row of snap.ports) {
        const port = dev.ports.find(p => p.id === row.id);
        if (!port) continue;
        for (const key of PORT_KEYS) port[key] = structuredClone(row[key]);
    }
}

const DEFAULT_NAMES = {router: "Router", switch: "Switch", l3switch: "Switch", firewall: "Firewall"};

/** Zavod vəziyyəti (startup-config yoxdursa yüklənmədən sonra belə olur). */
export function factorySnapshot(dev, model) {
    const cfg = {hostname: DEFAULT_NAMES[dev.kind] || "NOS", ...structuredClone(model?.defaults?.cfg || {})};
    const routed = dev.kind === "router" || dev.kind === "firewall";
    const ports = dev.ports.filter(isData).map(p => {
        const bridged = L2.has(dev.kind) && p.role !== "mgmt";
        return {
            id: p.id, admin: !routed, desc: "",
            l2: bridged ? {mode: "access", vlan: 1, allowed: "all", native: 1, voice: null} : null,
            l3: bridged ? null : {ip: "", mask: 0, dhcp: false},
        };
    });
    return {cfg, ports};
}

export function nvOf(dev) {
    if (!dev.nv || typeof dev.nv !== "object") dev.nv = {bootAt: 0};
    return dev.nv;
}

export const hasStartup = dev => !!(dev.nv && dev.nv.startup);

export function saveStartup(dev) {
    nvOf(dev).startup = snapshot(dev);
}

/** Startup hələ heç vaxt yazılmayıbsa (ssenarinin qurduğu vəziyyət) — onu «zavoddan gələn» startup kimi qəbul et. */
export function ensureStartup(dev) {
    if (nvOf(dev).startup === undefined) dev.nv.startup = snapshot(dev);
}

/** Yenidən yüklənmə: running-config itir, startup (və ya zavod vəziyyəti) yüklənir. */
export function bootFrom(lab, dev) {
    const nv = nvOf(dev);
    applySnapshot(dev, nv.startup || factorySnapshot(dev, lab.model(dev)));
    nv.bootAt = lab.world.clock;
    syncDerived(dev);
}

/** `copy startup-config running-config`: startup görüntüsünü yenidən yükləmədən tətbiq edir. */
export function restoreStartup(dev) {
    if (!hasStartup(dev)) return;
    applySnapshot(dev, dev.nv.startup);
    syncDerived(dev);
}

/** Saxlanmamış dəyişiklik varmı (reload xəbərdarlığı üçün). */
export function isDirty(dev) {
    if (!hasStartup(dev)) return true;
    return JSON.stringify(snapshot(dev)) !== JSON.stringify(dev.nv.startup);
}

// ── törəmə sahələr ──

/** DHCP hovuzlarının NET-in oxuduğu sahələrini (start, end, excluded) qlobal «excluded-address» aralıqlarından hesablayır. */
export function syncDhcp(dev) {
    const dhcp = dev.cfg.dhcp;
    if (!dhcp) return;
    dhcp.pools ||= [];
    dhcp.leases ||= {};
    const ranges = dhcp.excludedRanges || [];
    for (const pool of dhcp.pools) {
        if (!isIp(pool.net) || !(pool.mask > 0 && pool.mask <= 30)) continue;
        const first = ipToInt(netOf(pool.net, pool.mask)) + 1;
        const last = ipToInt(broadcastOf(pool.net, pool.mask)) - 1;
        pool.start = intToIp(first);
        pool.end = intToIp(last);
        const excluded = [];
        for (const range of ranges) {
            const lo = Math.max(first, ipToInt(range.from)), hi = Math.min(last, ipToInt(range.to));
            for (let v = lo; v <= hi && excluded.length < 2048; v++) excluded.push(intToIp(v));
        }
        pool.excluded = [...new Set(excluded)];
    }
    if (dhcp.enabled === undefined) dhcp.enabled = true;
}

function setService(dev, name, port, up, acl) {
    dev.services ||= [];
    let row = dev.services.find(s => s.name === name);
    if (row) row.up = up;
    else dev.services.push(row = {name, proto: "tcp", port, up});
    if (acl) row.acl = acl;                       // «access-class <acl> in» — NET `roundtrip` mənbəni bu ACL ilə yoxlayır
    else delete row.acl;
}

/**
 * `line vty` konfiqindən ssh/telnet xidmətləri: xidmət yalnız transport icazə verirsə VƏ giriş mümkündürsə qalxır
 * (parol qoyulub, ya da `login local` + ən azı bir istifadəçi). `line vty` heç toxunulmayıbsa — zavod dəyərləri qalır.
 */
export function syncServices(dev) {
    const vty = dev.cfg.lines?.vty;
    if (!vty) return;
    const transport = vty.transport || ["telnet"];
    const canLogin = vty.login === "local" ? (dev.cfg.users || []).length > 0 : !!vty.password;
    setService(dev, "telnet", 23, transport.includes("telnet") && canLogin, vty.accessClass);
    setService(dev, "ssh", 22, transport.includes("ssh") && canLogin, vty.accessClass);
}

export function syncDerived(dev) {
    syncDhcp(dev);
    syncServices(dev);
}

// ── kiçik giriş köməkçiləri (lazım olanda konteyner yaradır) ──
export const bag = (cfg, key) => (cfg[key] ||= {});
export const list = (cfg, key) => (cfg[key] ||= []);

export function dhcpOf(cfg) {
    cfg.dhcp ||= {enabled: true, pools: [], leases: {}};
    cfg.dhcp.pools ||= [];
    cfg.dhcp.leases ||= {};
    return cfg.dhcp;
}

export function natOf(cfg) {
    cfg.nat ||= {inside: [], outside: [], overload: null, static: []};
    cfg.nat.inside ||= [];
    cfg.nat.outside ||= [];
    cfg.nat.static ||= [];
    return cfg.nat;
}

/** `line con 0` / `line vty 0 4` sətri — yalnız istənilən xətt yaradılır (vty-yə toxunmaq telnet/ssh xidmətini dəyişir). */
export function lineOf(cfg, which) {
    cfg.lines ||= {};
    cfg.lines[which] ||= which === "vty" ? {password: "", login: true, transport: ["telnet"]} : {password: "", login: false};
    return cfg.lines[which];
}

/** Cihazda IP-si olan bütün L3 interfeyslər: [{id, ip, mask}] (fiziki, SVI, alt-interfeys). */
export function l3Ifaces(dev) {
    const out = [];
    for (const p of dev.ports) if (p.l3 && p.l3.ip) out.push({id: p.id, ip: p.l3.ip, mask: p.l3.mask});
    for (const [vlan, svi] of Object.entries(dev.cfg.svis || {})) if (svi.ip) out.push({id: `Vlan${vlan}`, ip: svi.ip, mask: svi.mask});
    for (const [id, sub] of Object.entries(dev.cfg.subifs || {})) if (sub.ip) out.push({id, ip: sub.ip, mask: sub.mask});
    return out;
}

/** Dünyada bu IP-yə sahib cihaz (telnet/ssh hədəfini tapmaq üçün). */
export function deviceByIp(world, ip) {
    for (const dev of Object.values(world.devices)) {
        if (l3Ifaces(dev).some(i => i.ip === ip)) return dev;
        if (dev.cfg?.loopbacks && Object.values(dev.cfg.loopbacks).some(l => l.ip === ip)) return dev;
    }
    return null;
}
