// İT laboratoriyası — son istifadəçi cihazları (PC, noutbuk, telefon, AP, printer) üçün şəbəkə köməkçiləri.
// Saf funksiyalar + `lab.engine`-ə təhlükəsiz müraciət (mühərrik hələ qoşulmayıbsa null qaytarır — modul sınmır).
import {portOf, deviceUp, macFor} from "./world.js";

export const PC_KINDS = new Set(["pc", "laptop"]);
const ETH_MEDIA = new Set(["rj45", "sfp", "sfp+"]);

// ── IPv4 ──
export function isIp(text) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(text || "").trim());
    return !!m && m.slice(1).every(o => Number(o) <= 255);
}
export function ipToInt(ip) {
    return String(ip).split(".").reduce((acc, o) => ((acc << 8) | (Number(o) & 255)) >>> 0, 0);
}
export function intToIp(n) {
    return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}
export function prefixToMask(prefix) {
    const p = Math.max(0, Math.min(32, Number(prefix) || 0));
    return intToIp(p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0);
}
/** "255.255.255.0" | 24 | "24" | "/24" → 24; yanlışdırsa -1. */
export function maskToPrefix(mask) {
    if (typeof mask === "number") return mask >= 0 && mask <= 32 ? mask : -1;
    const text = String(mask ?? "").trim().replace(/^\//, "");
    if (/^\d{1,2}$/.test(text)) return Number(text) <= 32 ? Number(text) : -1;
    if (!isIp(text)) return -1;
    const n = ipToInt(text);
    const inv = (~n) >>> 0;
    if ((inv & (inv + 1)) !== 0) return -1;             // bitlər ardıcıl deyil
    let p = 0;
    for (let i = 31; i >= 0 && (n >>> i) & 1; i--) p++;
    return p;
}
export function netOf(ip, prefix) {
    return prefix <= 0 ? 0 : (ipToInt(ip) & ((0xffffffff << (32 - prefix)) >>> 0)) >>> 0;
}
export function sameNet(a, b, prefix) {
    return isIp(a) && isIp(b) && netOf(a, prefix) === netOf(b, prefix);
}
export const isApipa = ip => /^169\.254\./.test(String(ip || ""));
export const macDash = mac => String(mac || "").replace(/:/g, "-").toUpperCase();

/** Statik ünvan formasının yoxlanması (UI və `pc.setStatic` eyni qaydanı işlədir). Xətalar AZ dilindədir. */
export function validateStatic(input = {}) {
    const ip = String(input.ip ?? "").trim();
    const prefix = maskToPrefix(input.mask ?? 24);
    const gateway = String(input.gateway ?? "").trim();
    const dns = [].concat(input.dns ?? []).flatMap(d => String(d).split(/[\s,;]+/)).filter(Boolean);
    if (!isIp(ip)) return {ok: false, field: "ip", error: "IP ünvan düzgün deyil (nümunə: 192.168.10.25)."};
    if (prefix < 1 || prefix > 30) return {ok: false, field: "mask", error: "Alt şəbəkə maskası düzgün deyil (nümunə: 255.255.255.0)."};
    const first = Number(ip.split(".")[0]);
    if (first === 0 || first === 127 || first >= 224) return {ok: false, field: "ip", error: "Bu IP ünvan host üçün istifadə oluna bilməz."};
    const host = ipToInt(ip) - netOf(ip, prefix), size = 2 ** (32 - prefix);
    if (host === 0) return {ok: false, field: "ip", error: "Bu, şəbəkənin öz ünvanıdır — hosta verilə bilməz."};
    if (host === size - 1) return {ok: false, field: "ip", error: "Bu, yayım (broadcast) ünvanıdır — hosta verilə bilməz."};
    if (gateway) {
        if (!isIp(gateway)) return {ok: false, field: "gateway", error: "Şlüz (gateway) ünvanı düzgün deyil."};
        if (!sameNet(ip, gateway, prefix)) return {ok: false, field: "gateway", error: "Şlüz IP ünvanla eyni alt şəbəkədə olmalıdır."};
        if (gateway === ip) return {ok: false, field: "gateway", error: "Şlüz kompüterin öz ünvanı ola bilməz."};
    }
    for (const d of dns) if (!isIp(d)) return {ok: false, field: "dns", error: `DNS server ünvanı düzgün deyil: ${d}`};
    return {ok: true, value: {ip, mask: prefix, gateway, dns}};
}

// ── mühərrik ──
/** `lab.engine[name](...args)`; mühərrik/metod yoxdursa və ya xəta atırsa null. */
export function eng(lab, name, ...args) {
    const fn = lab.engine?.[name];
    if (typeof fn !== "function") return null;
    try { return fn.apply(lab.engine, args) ?? null; } catch (err) { return {ok: false, reason: "error", detail: String(err?.message || err)}; }
}

/** Host işləyir: elektrik var və (ƏS yoxdur və ya «running»). */
export function hostRunning(dev) {
    return deviceUp(dev) && (!dev.os || dev.os.state === "running");
}

/** Hostun şəbəkə adapterləri: [{port, kind:"eth"|"wifi", label}] (BMC/konsol/güc portları sayılmır). */
export function adapters(dev) {
    const out = [];
    let eth = 0, wifi = 0;
    for (const port of dev?.ports || []) {
        if (port.role === "bmc" || (dev.kind === "phone" && port.role === "pc")) continue;      // telefonun PC portu — sadəcə körpüdür
        if (dev.kind === "ap" && port.media === "wifi") continue;                               // AP-nin radiosu müştəri adapteri deyil
        if (ETH_MEDIA.has(port.media) && port.l2 == null) {
            out.push({port, kind: "eth", label: eth++ ? `Ethernet ${eth}` : "Ethernet"});
        } else if (port.media === "wifi") {
            out.push({port, kind: "wifi", label: wifi++ ? `Wi-Fi ${wifi}` : "Wi-Fi"});
        }
    }
    return out;
}

/** Əsas məlumat portu: role "lan" → birinci rj45 → birinci adapter. */
export function primaryPort(dev) {
    const list = adapters(dev);
    return (list.find(a => a.port.role === "lan" || a.port.id === "lan") || list.find(a => a.kind === "eth") || list[0])?.port || null;
}

/** Wi‑Fi portunda L3/MAC sahələri olmaya bilər (world.js yalnız mis/optik portlara verir) — lazım olduqda əlavə edirik. */
export function ensureL3(lab, port) {
    if (!port) return null;
    if (!port.l3) port.l3 = {ip: "", mask: 0, dhcp: true};
    if (!port.mac) port.mac = macFor(lab.world);
    return port.l3;
}

/** Wi‑Fi assosiasiyasının mühərriksiz hesabı: SSID + açar uyğun gələn, işləyən AP. */
export function wifiAssocFallback(lab, dev) {
    const want = dev.cfg?.wifi;
    if (!want?.ssid) return null;
    for (const ap of Object.values(lab.world.devices)) {
        if (ap.kind !== "ap" || !deviceUp(ap)) continue;
        const ssid = (ap.cfg?.ssids || []).find(s => s.name === want.ssid);
        if (!ssid) continue;
        if (ssid.security === "wpa2" && ssid.psk !== want.psk) continue;
        return {ap, ssid};
    }
    return null;
}

/** Adapterin fiziki vəziyyəti: {up, reason}. Mühərrik varsa onun `portState`-i, yoxdursa sadə qayda. */
export function mediaState(lab, dev, port) {
    if (!port) return {up: false, reason: "no-port"};
    const st = eng(lab, "portState", dev.id, port.id);
    if (st && typeof st.up === "boolean" && st.reason !== "error") return {up: st.up, reason: st.reason || (st.up ? "ok" : "link-down"), speed: st.speed};
    if (port.media === "wifi") return wifiAssocFallback(lab, dev) ? {up: true, reason: "ok"} : {up: false, reason: "wifi-down"};
    const link = port.link ? lab.world.links[port.link] : null;
    if (!link) return {up: false, reason: "link-down"};
    const other = link.a.dev === dev.id && link.a.port === port.id ? link.b : link.a;
    const peer = lab.world.devices[other.dev];
    return link.ok && deviceUp(peer) ? {up: true, reason: "ok"} : {up: false, reason: "link-down"};
}

/** IP ünvanın sahibi olan cihaz (portlar, SVI-lər, alt-interfeyslər, BMC). */
export function findByIp(lab, ip) {
    if (!isIp(ip)) return null;
    for (const dev of Object.values(lab.world.devices)) {
        if (dev.ports.some(p => p.l3?.ip === ip)) return dev;
        if (Object.values(dev.cfg?.svis || {}).some(v => v?.ip === ip)) return dev;
        if (Object.values(dev.cfg?.subifs || {}).some(v => v?.ip === ip)) return dev;
        if (Object.values(dev.cfg?.loopbacks || {}).some(v => v?.ip === ip)) return dev;
    }
    return null;
}

/** Paketin çatdığı cihaz: izdəki son «deliver» addımı (NAT yönləndirməsi nəzərə alınır), yoxdursa IP-nin sahibi. */
export function deliveredTo(lab, res, ip) {
    const hops = res?.hops || [];
    for (let i = hops.length - 1; i >= 0; i--) {
        if (hops[i]?.action === "deliver" && lab.world.devices[hops[i].dev]) return lab.world.devices[hops[i].dev];
    }
    return findByIp(lab, ip);
}

/** Ad və ya IP → {ok, ip, server?, reason}. */
export function resolveName(lab, devId, target) {
    const name = String(target || "").trim();
    if (isIp(name)) return {ok: true, ip: name, literal: true};
    if (!name) return {ok: false, reason: "dns-fail"};
    if (name.toLowerCase() === "localhost") return {ok: true, ip: "127.0.0.1", literal: true};
    const res = eng(lab, "resolve", devId, name);
    if (!res) return {ok: false, reason: "no-engine"};
    return res.ok && isIp(res.ip) ? {ok: true, ip: res.ip, server: res.server} : {ok: false, reason: res.reason || "dns-fail", server: res.server, detail: res.detail};
}

// ── DHCP müştərisi ──
function apipaFor(mac) {
    const hex = String(mac || "02:00:00:00:00:01").replace(/[^0-9a-f]/gi, "");
    const a = parseInt(hex.slice(-4, -2) || "1", 16), b = parseInt(hex.slice(-2) || "1", 16);
    return `169.254.${Math.max(1, Math.min(254, a || 1))}.${Math.max(1, Math.min(254, b || 1))}`;
}

/** Portun cari icarəsini verən DHCP server: {dev, pool, lease} və ya null (serverlərin `cfg.dhcp.leases`-indən). */
export function leaseSource(lab, port) {
    if (!port?.mac || !port.l3?.dhcp || !port.l3.ip) return null;
    for (const dev of Object.values(lab.world.devices)) {
        const lease = dev.cfg?.dhcp?.leases?.[port.mac];
        if (!lease || lease.ip !== port.l3.ip) continue;
        return {dev, lease, pool: (dev.cfg.dhcp.pools || []).find(p => p.name === lease.pool) || null};
    }
    return null;
}

/** İcarənin DHCP seçimləri (150/66 — telefon üçün ATS ünvanı): mühərrik qaytarmayıbsa serverin hovuzundan oxunur. */
export function leaseOptions(lab, port, res) {
    if (res?.lease?.options && typeof res.lease.options === "object") return res.lease.options;
    return leaseSource(lab, port)?.pool?.options || {};
}

/** DHCP serverin müştəriyə görünən ünvanı (ipconfig /all «DHCP Server»). */
export function dhcpServerIp(lab, port) {
    const src = leaseSource(lab, port);
    if (!src) return "";
    const ips = [...src.dev.ports.map(p => p.l3?.ip), ...Object.values(src.dev.cfg?.svis || {}).map(v => v?.ip), ...Object.values(src.dev.cfg?.subifs || {}).map(v => v?.ip)].filter(isIp);
    return ips.find(ip => sameNet(ip, port.l3.ip, port.l3.mask)) || src.pool?.gateway || ips[0] || "";
}

/**
 * DHCP ilə ünvan alır. Uğursuzdursa `apipa:true` olduqda 169.254.x.x (real ƏS davranışı), əks halda ünvan boşalır.
 * Qaytarır: {ok, lease?, options?, reason, detail?, apipa?}
 */
export function dhcpAcquire(lab, dev, port, {apipa = true} = {}) {
    const l3 = ensureL3(lab, port);
    l3.dhcp = true;
    const res = eng(lab, "dhcpRenew", dev.id, port.id);
    if (res?.ok && isIp(res.lease?.ip)) {
        const lease = res.lease;
        const prefix = maskToPrefix(lease.mask);
        l3.ip = lease.ip;
        l3.mask = prefix > 0 ? prefix : 24;
        dev.cfg.gateway = lease.gateway || "";
        dev.cfg.dns = [].concat(lease.dns || []).filter(isIp);
        const options = leaseOptions(lab, port, res);
        dev.cfg.dhcpInfo = {port: port.id, at: lab.world.clock, options};
        lab.changed("host-ip", {dev: dev.id, port: port.id});
        return {ok: true, lease, options, reason: "ok"};
    }
    const reason = res?.reason || (lab.engine ? "no-dhcp" : "no-engine");
    const fallback = apipa ? apipaFor(port.mac) : "";
    const changed = l3.ip !== fallback;
    l3.ip = fallback;
    l3.mask = apipa ? 16 : 0;
    if (dev.cfg.dhcpInfo?.port === port.id || !dev.cfg.dhcpInfo) { dev.cfg.gateway = ""; dev.cfg.dns = []; }
    delete dev.cfg.dhcpInfo;
    if (changed) lab.changed("host-ip", {dev: dev.id, port: port.id});
    return {ok: false, reason, detail: res?.detail || "", apipa: apipa ? fallback : null};
}

export function dhcpDrop(lab, dev, port) {
    const l3 = ensureL3(lab, port);
    eng(lab, "dhcpRelease", dev.id, port.id);
    l3.ip = ""; l3.mask = 0;
    if (dev.cfg.dhcpInfo?.port === port.id) { delete dev.cfg.dhcpInfo; dev.cfg.gateway = ""; dev.cfg.dns = []; }
    lab.changed("host-ip", {dev: dev.id, port: port.id});
}

/** Adapterin tam vəziyyəti (ipconfig, tepsi ikonu, parametrlər pəncərəsi üçün). */
export function adapterInfo(lab, dev, adapter) {
    const {port} = adapter;
    const media = mediaState(lab, dev, port);
    const l3 = port.l3 || {ip: "", mask: 0, dhcp: adapter.kind === "wifi"};
    const gateway = dev.cfg?.gateway && l3.ip && sameNet(l3.ip, dev.cfg.gateway, l3.mask) ? dev.cfg.gateway : "";
    return {
        id: port.id, kind: adapter.kind, label: adapter.label, mac: port.mac || "", up: media.up, reason: media.reason, speed: media.speed || port.speed || 1000,
        dhcp: !!l3.dhcp, ip: l3.ip || "", prefix: l3.mask || 0, mask: l3.ip ? prefixToMask(l3.mask) : "", apipa: isApipa(l3.ip),
        gateway, dns: [...(dev.cfg?.dns || [])], ssid: adapter.kind === "wifi" ? dev.cfg?.wifi?.ssid || "" : "",
        dhcpServer: l3.dhcp && l3.ip ? dhcpServerIp(lab, port) : "",
    };
}

export {portOf, deviceUp};
