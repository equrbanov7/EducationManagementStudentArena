// SERVER — ümumi köməkçilər (saf funksiyalar; DOM yoxdur, başqa agentin modulu import olunmur).
import {deviceUp} from "../world.js";

// Saxta terminal çıxışı üçün sxem prefiksləri (heç bir şəbəkə sorğusu göndərilmir — yalnız ekranda mətn).
export const URL_HTTP = "http:" + "//";
export const URL_HTTPS = "https:" + "//";
// Rəsmi paket güzgüsü və NTP «Provayder» buludundadır (kataloqdakı example.az zonası).
export const MIRROR_HOST = "archive.example.az";
export const NTP_HOST = "ntp.example.az";
export const PROBE_HOST = "www.example.az";

/** Sim saatının 0 anı: 04.12.2026 09:00:00 UTC (determinik; Date.now işlədilmir). */
export const EPOCH0 = Date.UTC(2026, 11, 4, 9, 0, 0);
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = n => String(n).padStart(2, "0");

/** Serverin «divar saatı» (ms): sim saatı + BIOS RTC sürüşməsi (time-skew nasazlığı). */
export function nowMs(lab, dev) {
    return EPOCH0 + Math.floor(lab.world.clock * 1000) + (dev?.hw?.bios?.rtcOffset || 0) * 1000 + (dev?.os?.clockAdj || 0) * 1000;
}
export function fmtDate(ms, style = "full") {
    const d = new Date(ms);
    const hms = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
    if (style === "log") return `${MON[d.getUTCMonth()]} ${p2(d.getUTCDate())} ${hms}`;
    if (style === "iso") return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${hms}`;
    if (style === "bios") return `${p2(d.getUTCMonth() + 1)}/${p2(d.getUTCDate())}/${d.getUTCFullYear()}`;
    if (style === "time") return hms;
    return `${DOW[d.getUTCDay()]} ${MON[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, " ")} ${hms} UTC ${d.getUTCFullYear()}`;
}

// ── IPv4 ──
export function ipToInt(ip) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || "").trim());
    if (!m) return null;
    const o = m.slice(1).map(Number);
    if (o.some(x => x > 255)) return null;
    return ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
}
export const intToIp = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
export const ipValid = ip => ipToInt(ip) !== null;
export const prefixToInt = p => (p <= 0 ? 0 : (0xffffffff << (32 - p)) >>> 0);
export const prefixToMask = p => intToIp(prefixToInt(p));
/** "255.255.255.0" → 24; "24" / 24 → 24; səhvdirsə null. */
export function maskToPrefix(mask) {
    if (typeof mask === "number") return mask >= 0 && mask <= 32 ? mask : null;
    const text = String(mask ?? "").trim().replace(/^\//, "");
    if (/^\d{1,2}$/.test(text)) return Number(text) <= 32 ? Number(text) : null;
    const n = ipToInt(text);
    if (n === null) return null;
    for (let p = 0; p <= 32; p++) if (prefixToInt(p) === n) return p;
    return null;
}
export function network(ip, prefix) { return intToIp((ipToInt(ip) & prefixToInt(prefix)) >>> 0); }
export function broadcast(ip, prefix) { return intToIp(((ipToInt(ip) & prefixToInt(prefix)) | (~prefixToInt(prefix) >>> 0)) >>> 0); }
export function sameSubnet(a, b, prefix) {
    const x = ipToInt(a), y = ipToInt(b);
    return x !== null && y !== null && ((x & prefixToInt(prefix)) >>> 0) === ((y & prefixToInt(prefix)) >>> 0);
}
/** Host ünvanı kimi yararlıdırmı (şəbəkə/broadcast ünvanı deyil). Qaytarır: null | səhv mətni (EN). */
export function hostIpError(ip, prefix) {
    if (!ipValid(ip)) return "is not a valid IPv4 address";
    if (prefix === null || prefix < 1 || prefix > 30) return "has an invalid prefix length (1-30)";
    if (ip === network(ip, prefix)) return "is the network address of the subnet";
    if (ip === broadcast(ip, prefix)) return "is the broadcast address of the subnet";
    const first = ipToInt(ip) >>> 24;
    if (first === 0 || first === 127 || first >= 224) return "is not a usable unicast address";
    return null;
}
/** "192.168.1.10/24" → {ip, prefix} | null */
export function parseCidr(text) {
    const m = /^([\d.]+)\/(\d{1,2})$/.exec(String(text || "").trim());
    if (!m || !ipValid(m[1]) || Number(m[2]) > 32) return null;
    return {ip: m[1], prefix: Number(m[2])};
}

// ── cihaz köməkçiləri ──
export const isHostDev = dev => !!dev && (dev.kind === "server" || dev.kind === "vm");
export const isVm = dev => !!dev && dev.kind === "vm";
/** Əməliyyat sisteminin gördüyü şəbəkə kartları (BMC portu OS-ə görünmür). */
export function nics(dev) {
    return (dev?.ports || []).filter(p => p.l3 !== undefined && p.l3 !== null && p.role !== "bmc" && p.media !== "wifi");
}
export function bmcPort(dev) {
    return (dev?.ports || []).find(p => p.role === "bmc") || (dev?.ports || []).find(p => /^(bmc|ipmi)$/i.test(p.id)) || null;
}
/** Növbətçi (standby) qida: PSU-lardan biri qidalanırsa BMC işləyir, düymə sönülü olsa belə. */
export const hasStandby = dev => !!dev && dev.power.fed !== false;
export const isPowered = dev => deviceUp(dev);
export const osRunning = dev => !!dev && deviceUp(dev) && dev.os?.state === "running";

/** IP-yə görə cihaz tapır (port l3, SVI, BMC). → {dev, port|null} | null */
export function findByIp(lab, ip) {
    if (!ipValid(ip)) return null;
    for (const dev of Object.values(lab.world.devices)) {
        for (const port of dev.ports) if (port.l3 && port.l3.ip === ip) return {dev, port};
        for (const svi of Object.values(dev.cfg?.svis || {})) if (svi.ip === ip) return {dev, port: null};
        for (const sub of Object.values(dev.cfg?.subifs || {})) if (sub.ip === ip) return {dev, port: null};
    }
    return null;
}

/**
 * Şəbəkə mühərriki yalnız os.state === "running" hostlara cavab verdirir. Quraşdırıcı (installer) və BMC də
 * şəbəkədən istifadə etdiyi üçün çağırış müddətində host «canlı» sayılır (sinxron; vəziyyət dərhal qaytarılır).
 */
export function withLive(dev, fn) {
    const os = dev.os;
    if (!os || os.state === "running") return fn();
    const prev = os.state;
    os.state = "running";
    try { return fn(); } finally { os.state = prev; }
}

export function gb(n) {
    if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 2).replace(/0$/, "")} TB`;
    return `${Math.round(n * 10) / 10} GB`;
}
/** df/free üslubunda ölçü: 1.5G, 512M, 38G */
export function human(gbVal) {
    if (gbVal >= 1024) return `${(gbVal / 1024).toFixed(1)}T`;
    if (gbVal >= 10) return `${Math.round(gbVal)}G`;
    if (gbVal >= 1) return `${gbVal.toFixed(1)}G`;
    return `${Math.max(0, Math.round(gbVal * 1024))}M`;
}
export const pad = (text, n) => String(text).padEnd(n, " ");
export const lpad = (text, n) => String(text).padStart(n, " ");
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const uniq = list => [...new Set(list)];

/** Qabıq sətrini sözlərə ayırır (tək/cüt dırnaq). */
export function splitArgs(line) {
    const out = [];
    let cur = "", quote = null, has = false;
    for (const ch of line) {
        if (quote) { if (ch === quote) quote = null; else cur += ch; continue; }
        if (ch === '"' || ch === "'") { quote = ch; has = true; continue; }
        if (ch === " " || ch === "\t") { if (cur || has) out.push(cur); cur = ""; has = false; continue; }
        cur += ch;
    }
    if (cur || has) out.push(cur);
    return out;
}
