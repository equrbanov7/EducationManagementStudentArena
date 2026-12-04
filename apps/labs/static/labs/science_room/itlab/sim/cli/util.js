// NOS CLI — kiçik saf köməkçilər (IP hesabı, sütun düzümü, parol «hash»-i). DOM yoxdur.
// Qeyd: NET agentinin sim/ip.js modulu ayrıca mövcuddur; modullar bir-birini import etmir, ona görə
// CLI-nin ehtiyac duyduğu minimum burada təkrarlanır.

export function isIp(text) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(text || ""));
    return !!m && m.slice(1).every(o => Number(o) <= 255);
}

export function ipToInt(ip) {
    const p = String(ip).split(".").map(Number);
    return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
}

export function intToIp(n) {
    return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

/** Prefiks uzunluğu → nöqtəli maska ("255.255.255.0"). */
export function lenToMask(len) {
    return intToIp(len <= 0 ? 0 : (0xffffffff << (32 - len)) >>> 0);
}

/** Nöqtəli maska → prefiks uzunluğu; bitləri bitişik deyilsə -1. */
export function maskToLen(mask) {
    if (!isIp(mask)) return -1;
    const n = ipToInt(mask);
    const inv = (~n) >>> 0;
    if ((inv & (inv + 1)) !== 0) return -1;
    let len = 0;
    for (let b = 31; b >= 0 && (n >>> b) & 1; b--) len++;
    return len;
}

/** Wildcard ("0.0.0.255") → prefiks uzunluğu; bitişik deyilsə -1. */
export function wildToLen(wild) {
    if (!isIp(wild)) return -1;
    return maskToLen(intToIp((~ipToInt(wild)) >>> 0));
}

export function lenToWild(len) {
    return intToIp((~ipToInt(lenToMask(len))) >>> 0);
}

export function netOf(ip, len) {
    return intToIp((ipToInt(ip) & ipToInt(lenToMask(len))) >>> 0);
}

export function broadcastOf(ip, len) {
    return intToIp((ipToInt(netOf(ip, len)) | ipToInt(lenToWild(len))) >>> 0);
}

export function inNet(ip, net, len) {
    return isIp(ip) && isIp(net) && netOf(ip, len) === netOf(net, len);
}

/** Əsas şəbəkə sinfinə görə prefiks (ip route göstərişi üçün "is subnetted" başlığı). */
export function classLen(ip) {
    const first = Number(String(ip).split(".")[0]);
    return first < 128 ? 8 : first < 192 ? 16 : 24;
}

export const pad = (value, width) => String(value ?? "").padEnd(width);
export const lpad = (value, width) => String(value ?? "").padStart(width);

/** "02:1A:C0:00:00:07" → "021a.c000.0007" (şəbəkə avadanlığının göstərdiyi kimi). */
export function macDots(mac) {
    const hex = String(mac || "").replace(/[^0-9a-f]/gi, "").toLowerCase().padStart(12, "0");
    return `${hex.slice(0, 4)}.${hex.slice(4, 8)}.${hex.slice(8, 12)}`;
}

function fnv(text, seed) {
    let hash = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash;
}

const HASH_ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789./";

/** Tədris simulyatoru üçün birtərəfli «hash» (kriptoqrafik DEYİL — yalnız konfiqdə açıq parol görünməsin). */
export function secretHash(plain) {
    let out = "";
    let seed = 2166136261;
    for (let round = 0; round < 6; round++) {
        seed = fnv(`${round}:${plain}`, seed);
        let v = seed;
        for (let i = 0; i < 5; i++) { out += HASH_ALPHABET[v & 63]; v >>>= 6; }
    }
    return `$9$${out}`;
}

export const isHash = text => /^\$9\$[A-Za-z0-9./]{30}$/.test(String(text || ""));

/** Cihaz identifikatorundan sabit seriya nömrəsi (show version / show inventory). */
export function serialFor(text) {
    const n = fnv(String(text), 2166136261);
    const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    return `NL${abc[n % 24]}${abc[(n >>> 5) % 24]}${String(n % 100000000).padStart(8, "0")}`;
}

/** Saniyə → "1 hour, 3 minutes" (show version). */
export function uptimeText(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const units = [["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
    const parts = [];
    let rest = total;
    for (const [name, size] of units) {
        const n = Math.floor(rest / size);
        rest -= n * size;
        if (n) parts.push(`${n} ${name}${n === 1 ? "" : "s"}`);
    }
    return parts.length ? parts.join(", ") : `${total} second${total === 1 ? "" : "s"}`;
}

/** Jurnal sətirləri üçün vaxt möhürü: saat sinxron deyil → "*Mar  1 00:12:03.000" (yüklənmədən keçən vaxt). */
export function stamp(seconds) {
    const t = Math.max(0, seconds);
    const two = v => String(Math.floor(v)).padStart(2, "0");
    const day = 1 + Math.floor(t / 86400);
    const ms = String(Math.floor((t % 1) * 1000)).padStart(3, "0");
    return `*Mar ${String(day).padStart(2)} ${two((t / 3600) % 24)}:${two((t / 60) % 60)}:${two(t % 60)}.${ms}`;
}

/** [1,2,3,10,20,21] → "1-3,10,20-21" */
export function compressList(ids) {
    const sorted = [...new Set(ids.map(Number))].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < sorted.length; i++) {
        let j = i;
        while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
        out.push(j > i ? `${sorted[i]}-${sorted[j]}` : String(sorted[i]));
        i = j;
    }
    return out.join(",");
}

/** "1-3,10,20-21" → [1,2,3,10,20,21]; səhv format → null. */
export function expandList(text, min = 1, max = 4094) {
    const out = new Set();
    for (const part of String(text || "").split(",")) {
        const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
        if (!m) return null;
        const lo = Number(m[1]), hi = Number(m[2] ?? m[1]);
        if (lo < min || hi > max || lo > hi) return null;
        for (let v = lo; v <= hi; v++) out.add(v);
    }
    return [...out].sort((a, b) => a - b);
}

/** Sütunlu söz siyahısı ("sh?" çıxışı, Tab variantları). */
export function columns(words, width = 78) {
    if (!words.length) return [];
    const cell = Math.max(...words.map(w => w.length)) + 2;
    const per = Math.max(1, Math.floor(width / cell));
    const lines = [];
    for (let i = 0; i < words.length; i += per) lines.push(words.slice(i, i + per).map(w => w.padEnd(cell)).join("").trimEnd());
    return lines;
}
