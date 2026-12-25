// İT laboratoriyası — şəbəkə xidmətləri: DNS həlli və DHCP (server, müştəri, relay).
// DNS:  hostun cfg.dns serverlərinə udp/53 sorğusu → serverin `dns` xidməti + cfg.dnsZone; cfg.dnsForwarders ilə yuxarı server.
// DHCP: DISCOVER yayımdır — yalnız eyni yayım domenindəki serverə çatır; başqa şəbəkədəki serverə yalnız
//       relay (cfg.helpers[ifId] = serverIp, «ip helper-address») vasitəsilə. İcarələr serverin cfg.dhcp.leases-indədir.
import {getSnap, runtime} from "./net_snapshot.js";
import {isIp, parseIp, formatIp, toPrefix, inSubnet, hostRange, isLinkLocal} from "./ip.js";
import {l1Peer} from "./l1.js";
import {associations} from "./wifi.js";
import {isSwitch} from "./net_stp.js";
import {reach} from "./l2.js";
import {nodes, usable} from "./l3.js";
import {downReason} from "./net_arp.js";
import {roundtrip, findService} from "./net_flow.js";
import {ephemeralPort} from "./nat.js";
import {explain, l1Text} from "./net_reasons.js";

// ───────────────────────── DNS ─────────────────────────

function zoneLookup(zone, name) {
    const want = name.toLowerCase().replace(/\.$/, "");
    for (let depth = 0, cur = want; depth < 4; depth++) {
        let value;
        for (const [key, v] of Object.entries(zone || {})) if (key.toLowerCase().replace(/\.$/, "") === cur) { value = v; break; }
        if (value === undefined) return null;
        const ip = typeof value === "string" ? value : value?.a || value?.ip || "";
        if (isIp(ip)) return ip;
        cur = String(value?.cname || ip).toLowerCase();              // CNAME zənciri
    }
    return null;
}

function askServers(snap, srcNode, name, servers, depth) {
    let last = {ok: false, ip: null, server: null, reason: "dns-fail", detail: `${srcNode.name}: DNS server göstərilməyib — «${name}» adı həll oluna bilmir.`};
    for (const server of servers) {
        if (!isIp(server)) continue;
        const rt = roundtrip(snap, srcNode, {proto: "udp", dst: server, dport: 53, sport: ephemeralPort(srcNode.id, server, 53)}, {service: false});
        if (!rt.ok) {
            last = {ok: false, ip: null, server, reason: "dns-fail", cause: rt.reason, hops: rt.hops, detail: `DNS server ${server} əlçatmazdır — ${rt.detail}`};
            continue;
        }
        const target = rt.dstNode, found = findService(target, "udp", 53, server);
        if (!found.svc) {
            last = {ok: false, ip: null, server, reason: "dns-fail", cause: "service-down", hops: rt.hops,
                detail: `${target.name} (${server}) üzərində DNS xidməti işləmir — «${name}» həll olunmadı.`};
            continue;
        }
        const ip = zoneLookup(target.dev.cfg?.dnsZone, name);
        if (ip) return {ok: true, ip, server, reason: "ok", detail: `«${name}» → ${ip} (DNS server ${server})`, hops: rt.hops};
        const forwarders = [].concat(target.dev.cfg?.dnsForwarders || []);
        if (forwarders.length && depth < 3) {
            const up = askServers(snap, target, name, forwarders, depth + 1);
            if (up.ok) return {...up, server, detail: `«${name}» → ${up.ip} (DNS server ${server}, yuxarı server vasitəsilə)`};
        }
        last = {ok: false, ip: null, server, reason: "dns-fail", cause: "nxdomain", hops: rt.hops,
            detail: `DNS server ${server} «${name}» adını tanımır (NXDOMAIN) — zonada belə qeyd yoxdur.`};
    }
    return last;
}

/** resolveName(snap, srcNode, name) → {ok, ip, server, reason, detail} */
export function resolveName(snap, srcNode, name) {
    const text = String(name ?? "").trim();
    if (isIp(text)) return {ok: true, ip: text, server: null, reason: "ok", detail: ""};
    if (!text) return {ok: false, ip: null, server: null, reason: "dns-fail", detail: "Ad göstərilməyib."};
    if (!srcNode.alive) return {ok: false, ip: null, server: null, reason: srcNode.why, detail: explain(srcNode.why, {dev: srcNode.name})};
    if (text.toLowerCase() === "localhost") return {ok: true, ip: "127.0.0.1", server: null, reason: "ok", detail: ""};
    const local = zoneLookup(srcNode.dev.cfg?.hosts, text);
    if (local) return {ok: true, ip: local, server: "hosts", reason: "ok", detail: `«${text}» → ${local} (hosts faylı)`};
    const servers = srcNode.bmc ? [] : [].concat(srcNode.dev.cfg?.dns || []);
    return askServers(snap, srcNode, text, servers, 0);
}

// ───────────────────────── DHCP ─────────────────────────

const dhcpOn = dev => !!dev.cfg?.dhcp && dev.cfg.dhcp.enabled !== false && Array.isArray(dev.cfg.dhcp.pools) && dev.cfg.dhcp.pools.length > 0;

function poolFor(dev, ip) {
    return dev.cfg.dhcp.pools.find(pool => { const p = toPrefix(pool.mask); return p !== null && isIp(pool.net) && inSubnet(ip, pool.net, p); }) || null;
}

function excludedSet(pool) {
    const ranges = [];
    for (const item of pool.excluded || []) {
        let from, to;
        if (Array.isArray(item)) [from, to] = item;
        else if (item && typeof item === "object") { from = item.from; to = item.to ?? item.from; }
        else { const parts = String(item).split("-"); from = parts[0].trim(); to = (parts[1] || parts[0]).trim(); }
        const a = parseIp(from), b = parseIp(to);
        if (a !== null && b !== null) ranges.push([Math.min(a, b), Math.max(a, b)]);
    }
    return n => ranges.some(([a, b]) => n >= a && n <= b);
}

/** Hovuzdan ünvan seçir (mövcud icarə saxlanır; şlüz, serverin öz ünvanları və istisnalar verilmir). */
function allocate(snap, serverDev, pool, mac) {
    const prefix = toPrefix(pool.mask), range = hostRange(pool.net, prefix);
    if (!range) return null;
    const lo = Math.max(parseIp(pool.start) ?? 0, parseIp(range.first)), hi = Math.min(parseIp(pool.end) ?? 0xFFFFFFFF, parseIp(range.last));
    const excluded = excludedSet(pool), leases = serverDev.cfg.dhcp.leases || (serverDev.cfg.dhcp.leases = {});
    const taken = new Set();
    for (const [m, lease] of Object.entries(leases)) if (m !== mac) taken.add(lease.ip);
    if (isIp(pool.gateway)) taken.add(pool.gateway);
    for (const node of nodes(snap).list) if (node.dev === serverDev) for (const i of node.ifaces) if (i.ip) taken.add(i.ip);
    const free = n => n >= lo && n <= hi && !excluded(n) && !taken.has(formatIp(n));
    const mine = leases[mac];
    if (mine && mine.pool === pool.name && free(parseIp(mine.ip))) return mine.ip;
    for (let n = lo; n <= hi && n - lo < 70000; n++) if (free(n)) return formatIp(n);
    return null;
}

function pickPort(dev, portId) {
    const can = p => !!p.l3 && p.role !== "bmc" && !(dev.kind === "phone" && p.id !== "lan");
    if (portId) { const p = dev.ports.find(x => x.id === portId); return p && can(p) ? p : null; }
    return dev.ports.find(p => can(p) && p.l3.dhcp) || dev.ports.find(can) || null;
}

/** Müştəri interfeysindən görünən DHCP təklifləri: birbaşa serverlər, sonra relay-lər. */
function discover(snap, iface) {
    const r = reach(snap, iface), direct = [], relays = [];
    if (r.storm) return {storm: true, direct, relays};
    for (const node of nodes(snap).list) {
        for (const x of node.ifaces) {
            if (x === iface || !usable(x) || !x.key || !r.hits.has(x.key)) continue;
            if (dhcpOn(node.dev) && !node.bmc) { const pool = poolFor(node.dev, x.ip); if (pool) direct.push({server: node, pool, via: null}); }
            const helper = node.dev.cfg?.helpers?.[x.id];
            if (helper && isIp(helper)) relays.push({relay: node, giaddr: x.ip, helper, ifId: x.id});
        }
    }
    return {storm: false, direct, relays};
}

function viaRelay(snap, relay) {
    const rt = roundtrip(snap, relay.relay, {proto: "udp", src: relay.giaddr, dst: relay.helper, sport: 67, dport: 67}, {service: false});
    if (!rt.ok) return {ok: false, reason: "dhcp-no-server", detail: `Relay ${relay.relay.name} (${relay.ifId}) DHCP serverə (${relay.helper}) çata bilmir — ${rt.detail}`};
    const server = rt.dstNode;
    if (!dhcpOn(server.dev)) return {ok: false, reason: "dhcp-no-server", detail: `${server.name} (${relay.helper}) üzərində DHCP server işləmir.`};
    const pool = poolFor(server.dev, relay.giaddr);
    if (!pool) return {ok: false, reason: "dhcp-no-pool", detail: `${server.name} DHCP serverində ${relay.giaddr} şəbəkəsi üçün hovuz yoxdur (relay ünvanına uyğun hovuz lazımdır).`};
    return {ok: true, server, pool, via: relay};
}

/**
 * DHCP müştəri portunun «qoşulma izi»: link + qoşulduğu yayım domenini təyin edən ilk kommutator portu (rejim, VLAN,
 * səs VLAN-ı; telefonun arxasındakı kompüter üçün telefonun uplinki), Wi-Fi-da AP/SSID/teq, VM-də port qrupu.
 * İz dəyişəndə (VLAN dəyişdi, kabel başqa porta taxıldı, link düşüb-qalxdı) köhnə icarə etibarsız sayılır.
 */
function attachPrint(snap, dev, port) {
    if (port.media === "wifi") {
        const a = associations(snap).byClient.get(dev.id);
        return a ? `wifi|${a.ap}|${a.ssid}|${a.tag}` : "down";
    }
    if (port.vnet && dev.place?.host) {
        const iface = nodes(snap).byId.get(dev.id)?.ifaces.find(i => i.port === port.id);
        return iface?.up && iface.l2 ? `vm|${iface.l2.host}|${iface.l2.vswitch}|${iface.l2.vlan}` : "down";
    }
    const parts = [];
    let cur = {dev: dev.id, port: port.id};
    for (let i = 0; i < 4; i++) {
        const peer = l1Peer(snap, cur.dev, cur.port);
        if (!peer) return "down";
        const far = snap.world.devices[peer.dev], l2 = far.ports.find(p => p.id === peer.port)?.l2;
        if (far.kind === "phone" && peer.port === "pc") { parts.push(far.id); cur = {dev: far.id, port: "lan"}; continue; }
        parts.push(`${peer.dev}:${peer.port}`);
        if (isSwitch(far) && l2) parts.push(l2.mode === "trunk" ? `trunk|${l2.native ?? ""}|${JSON.stringify(l2.allowed ?? "all")}` : `access|${l2.vlan ?? ""}|${l2.voice ?? ""}`);
        break;
    }
    return `up|${parts.join("|")}`;
}

const printKey = (dev, port) => `${dev.id}:${port.id}`;
const NO_OFFER = new Set(["dhcp-no-server", "dhcp-no-pool", "dhcp-pool-empty"]);

function dropLeases(lab, mac, keep) {
    let n = 0;
    for (const other of Object.values(lab.world.devices)) {
        if (other !== keep && other.cfg?.dhcp?.leases?.[mac]) { delete other.cfg.dhcp.leases[mac]; n++; }
    }
    return n;
}

/**
 * Köhnəlmiş icarələr: müştəri portunun qoşulma izi icarə alınan andan dəyişibsə (və link qalxıbsa) müştəri real
 * avadanlıq kimi DHCP-ni yenidən başladır; yeni yayım domenində cavab yoxdursa köhnə ünvan silinir. → yenilənənlərin sayı
 */
function refreshStale(lab) {
    const snap = getSnap(lab), prints = runtime(lab).dhcp, stale = [];
    for (const dev of Object.values(lab.world.devices)) {
        for (const port of dev.ports) {
            if (!port.l3?.dhcp || port.role === "bmc") continue;
            const key = printKey(dev, port), now = attachPrint(snap, dev, port), was = prints.get(key);
            prints.set(key, now);
            if (was === undefined || was === now || now === "down") continue;
            if (port.l3.ip && !isLinkLocal(port.l3.ip)) stale.push([dev, port]);
        }
    }
    for (const [dev, port] of stale) {
        const res = dhcpRenew(lab, dev.id, port.id, {quiet: true});
        if (res.ok) continue;
        if (!NO_OFFER.has(res.reason)) { prints.set(printKey(dev, port), "retry"); continue; }   // müştəri hələ hazır deyil (yüklənir, dövrə) — sonra
        Object.assign(port.l3, {ip: "", mask: 0});               // serverdəki qeyd qalır: müştəri qayıtsa eyni ünvanı alacaq
        dev.cfg.gateway = "";
        dev.cfg.dns = [];
        lab.changed("dhcp", {dev: dev.id, port: port.id});
        lab.log(`DHCP: ${dev.cfg?.hostname || dev.name} yeni şəbəkədə ünvan ala bilmədi — köhnə icarə etibarsızdır.`, {level: "warn", dev: dev.id});
    }
    return stale.length;
}

function apipa(mac) {
    const hex = String(mac || "").replace(/[^0-9a-fA-F]/g, "");
    const a = parseInt(hex.slice(8, 10) || "1", 16) || 1, b = parseInt(hex.slice(10, 12) || "1", 16) || 1;
    return `169.254.${a}.${Math.min(254, Math.max(1, b))}`;
}

/**
 * dhcpRenew(lab, devId, portId?, {quiet?}) → {ok, lease:{ip,mask,gateway,dns}, reason, detail, server?}
 * Uğurlu olanda port.l3 + cfg.gateway + cfg.dns yazılır və `lab.changed("dhcp")` çağırılır.
 */
export function dhcpRenew(lab, devId, portId, opts = {}) {
    const snap = getSnap(lab), dev = lab.world.devices[devId];
    const fail = (reason, detail) => ({ok: false, lease: null, reason, detail});
    if (!dev) return fail("bad-target", "Cihaz tapılmadı.");
    const port = pickPort(dev, portId);
    if (!port) return fail("dhcp-not-client", `${dev.name}: bu portda DHCP müştərisi işləyə bilmir.`);
    const node = nodes(snap).byId.get(devId);
    if (!node.alive) return fail(node.why, explain(node.why, {dev: node.name}));
    const iface = node.ifaces.find(i => i.port === port.id && (i.kind === "phys" || i.kind === "wifi"));
    if (!iface || !iface.up || !iface.l2) {
        const reason = iface ? downReason(iface) : "link-down";
        return fail(reason, `${node.name} ${port.id}: DHCP sorğusu göndərilə bilmir — ${l1Text(iface?.down || "link-down")}.`);
    }
    const seen = discover(snap, iface);
    if (seen.storm) return fail("loop", explain("loop"));
    let offer = seen.direct[0] || null, problem = null;
    for (const relay of offer ? [] : seen.relays) {
        const res = viaRelay(snap, relay);
        if (res.ok) { offer = res; break; }
        problem = problem || res;
    }
    if (!offer) {
        const res = problem || fail("dhcp-no-server", `${node.name}: DHCP sorğusuna (DISCOVER) cavab verən olmadı — bu yayım domenində DHCP server də, relay də yoxdur.`);
        if (!opts.quiet && (dev.kind === "pc" || dev.kind === "laptop") && port.l3.dhcp) {
            const ip = apipa(port.mac);
            if (port.l3.ip !== ip) {
                Object.assign(port.l3, {ip, mask: 16, dhcp: true});
                dev.cfg.gateway = "";
                lab.changed("dhcp", {dev: devId, port: port.id});
            }
            res.detail += ` Kompüter özünə müvəqqəti APIPA ünvanı (${ip}) götürdü.`;
        }
        return {ok: false, lease: null, reason: res.reason, detail: res.detail};
    }
    const serverDev = offer.server.dev, pool = offer.pool;
    const ip = allocate(snap, serverDev, pool, port.mac);
    if (!ip) return fail("dhcp-pool-empty", `${offer.server.name}: «${pool.name}» hovuzunda boş ünvan qalmayıb.`);
    const mask = toPrefix(pool.mask), dns = [].concat(pool.dns || []).filter(isIp);
    const lease = {ip, mask, gateway: isIp(pool.gateway) ? pool.gateway : "", dns, options: structuredClone(pool.options || {})};
    const same = port.l3.ip === ip && port.l3.mask === mask && port.l3.dhcp === true && dev.cfg.gateway === lease.gateway &&
        JSON.stringify(dev.cfg.dns || []) === JSON.stringify(dns) && serverDev.cfg.dhcp.leases?.[port.mac]?.ip === ip;
    Object.assign(port.l3, {ip, mask, dhcp: true});
    dev.cfg.gateway = lease.gateway;
    dev.cfg.dns = dns;
    serverDev.cfg.dhcp.leases[port.mac] = {ip, pool: pool.name, host: dev.cfg.hostname || dev.name, dev: dev.id, t: lab.world.clock};
    const moved = dropLeases(lab, port.mac, serverDev);        // başqa serverdəki köhnə icarə qalmır
    runtime(lab).dhcp.set(printKey(dev, port), attachPrint(snap, dev, port));
    if (!same || moved) {
        lab.changed("dhcp", {dev: devId, port: port.id});
        lab.log(`DHCP: ${node.name} ${ip}/${mask} ünvanını aldı (server: ${offer.server.name}${offer.via ? `, relay: ${offer.via.relay.name}` : ""})`, {dev: devId});
    }
    return {ok: true, lease, reason: "ok", server: serverDev.id, relay: offer.via ? offer.via.relay.dev.id : null,
        detail: `${node.name} DHCP ilə ${ip}/${mask} ünvanını aldı (server: ${offer.server.name}${offer.via ? `, ${offer.via.relay.name} relay vasitəsilə` : ""}).`};
}

/**
 * Yarımçıq icarə: cihaz ünvanı hovuza «default-router» və ya «dns-server» yazılmamış alıb, hovuz isə sonra tamamlanıb.
 * CLI-də hovuz sətir-sətir yazıldığı üçün gözləyən cihaz ünvanı məhz «network» sətrindən sonra tuta bilər.
 */
export function leaseIncomplete(lab, dev, port) {
    if (!port.l3?.dhcp || !port.l3.ip || (dev.cfg.gateway && dev.cfg.dns?.length)) return false;
    for (const server of Object.values(lab.world.devices)) {
        const lease = server.cfg?.dhcp?.leases?.[port.mac];
        if (lease?.ip !== port.l3.ip) continue;
        const pool = (server.cfg.dhcp.pools || []).find(p => p.name === lease.pool);
        return !!pool && ((!dev.cfg.gateway && isIp(pool.gateway)) || (!dev.cfg.dns?.length && [].concat(pool.dns || []).some(isIp)));
    }
    return false;
}

/** İcarəni buraxır: serverdəki qeyd silinir, portun ünvanı təmizlənir. */
export function dhcpRelease(lab, devId, portId) {
    const dev = lab.world.devices[devId];
    const port = dev ? pickPort(dev, portId) : null;
    if (!port) return {ok: false, reason: "dhcp-not-client"};
    dropLeases(lab, port.mac, null);
    const had = !!port.l3.ip;
    Object.assign(port.l3, {ip: "", mask: 0});
    if (port.l3.dhcp) { dev.cfg.gateway = ""; dev.cfg.dns = []; }
    lab.changed("dhcp", {dev: devId, port: port.id});
    return {ok: true, reason: "ok", released: had};
}

/** Serverin icarələri: [{mac, ip, pool, host, dev}] */
export function leases(snap, devId) {
    const dev = snap.world.devices[devId];
    return Object.entries(dev?.cfg?.dhcp?.leases || {})
        .map(([mac, l]) => ({mac, ip: l.ip, pool: l.pool, host: l.host || "", dev: l.dev || null}))
        .sort((a, b) => parseIp(a.ip) - parseIp(b.ip));
}

/** Portun etibarlı DHCP icarəsi varmı (`dhcp` yoxlaması): {ok, ip, server} */
export function leaseOf(snap, devId, portId) {
    const dev = snap.world.devices[devId];
    if (!dev) return {ok: false};
    const ports = portId ? dev.ports.filter(p => p.id === portId) : dev.ports;
    for (const port of ports) {
        if (!port.l3?.dhcp || !port.l3.ip || isLinkLocal(port.l3.ip)) continue;
        for (const server of Object.values(snap.world.devices)) {
            if (server.cfg?.dhcp?.leases?.[port.mac]?.ip === port.l3.ip) return {ok: true, ip: port.l3.ip, port: port.id, server: server.id};
        }
    }
    return {ok: false};
}

/**
 * DHCP müştərilərinin fon işi (tick-də və şəbəkə yoxlamalarından əvvəl; dünya dəyişməyibsə heç nə etmir):
 * qoşulması dəyişmiş müştərilər icarəni yeniləyir, ünvansız qalanlar səssiz yenidən cəhd edir.
 */
export function autoDhcp(lab, state) {
    if (state.busy || state.rev === lab.world.rev) return 0;
    state.busy = true;
    try { return runAuto(lab, state); } finally { state.busy = false; }
}

function runAuto(lab, state) {
    let got = refreshStale(lab);
    for (const dev of Object.values(lab.world.devices)) {
        for (const port of dev.ports) {
            if (!port.l3?.dhcp || port.role === "bmc") continue;
            if (port.l3.ip && !isLinkLocal(port.l3.ip)) continue;
            if (dhcpRenew(lab, dev.id, port.id, {quiet: true}).ok) got++;
        }
    }
    state.rev = lab.world.rev;
    return got;
}
