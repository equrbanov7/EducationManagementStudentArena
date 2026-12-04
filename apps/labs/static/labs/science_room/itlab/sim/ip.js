// İT laboratoriyası — IPv4 köməkçiləri (saf funksiyalar; bütün altsistemlər buradan götürür).
// Ünvan daxildə 32-bitlik işarəsiz tam ədəd kimi saxlanır (>>> 0).

/** "192.168.1.10" → 3232235786; səhvdirsə null. */
export function parseIp(text) {
    if (typeof text !== "string") return null;
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text.trim());
    if (!m) return null;
    let n = 0;
    for (let i = 1; i <= 4; i++) {
        const octet = Number(m[i]);
        if (octet > 255) return null;
        n = (n * 256) + octet;
    }
    return n >>> 0;
}

export function formatIp(n) {
    const v = n >>> 0;
    return `${v >>> 24}.${(v >>> 16) & 255}.${(v >>> 8) & 255}.${v & 255}`;
}

export const isIp = text => parseIp(text) !== null;

/** Prefiks uzunluğu (0..32) → maska ədədi. */
export function prefixToMaskInt(prefix) {
    const p = Math.max(0, Math.min(32, Number(prefix) || 0));
    return p === 0 ? 0 : (0xFFFFFFFF << (32 - p)) >>> 0;
}

export const prefixToMask = prefix => formatIp(prefixToMaskInt(prefix));

/** "255.255.255.0" → 24; ardıcıl olmayan maska → null. */
export function maskToPrefix(mask) {
    const n = typeof mask === "number" ? mask >>> 0 : parseIp(mask);
    if (n === null) return null;
    let prefix = 0, seenZero = false;
    for (let bit = 31; bit >= 0; bit--) {
        const one = (n >>> bit) & 1;
        if (one) { if (seenZero) return null; prefix++; } else seenZero = true;
    }
    return prefix;
}

/** Maskanı istənilən formadan prefiksə çevirir: 24, "24", "/24", "255.255.255.0" → 24; yararsız → null. */
export function toPrefix(mask) {
    if (typeof mask === "number") return Number.isInteger(mask) && mask >= 0 && mask <= 32 ? mask : null;
    const text = String(mask ?? "").trim().replace(/^\//, "");
    if (/^\d{1,2}$/.test(text)) { const p = Number(text); return p <= 32 ? p : null; }
    return maskToPrefix(text);
}

/** Wildcard (əks maska): prefiks 24 → "0.0.0.255". */
export const wildcard = prefix => formatIp((~prefixToMaskInt(prefix)) >>> 0);

/** "0.0.0.255" → 24 (ardıcıl wildcard üçün); əks halda null. */
export function wildcardToPrefix(wild) {
    const n = parseIp(wild);
    return n === null ? null : maskToPrefix((~n) >>> 0);
}

export function networkInt(ipInt, prefix) { return (ipInt & prefixToMaskInt(prefix)) >>> 0; }
export function broadcastInt(ipInt, prefix) { return (networkInt(ipInt, prefix) | (~prefixToMaskInt(prefix) >>> 0)) >>> 0; }

/** Şəbəkə ünvanı: network("10.1.2.3", 24) → "10.1.2.0" */
export function network(ip, prefix) {
    const n = parseIp(ip);
    return n === null ? null : formatIp(networkInt(n, prefix));
}

export function broadcast(ip, prefix) {
    const n = parseIp(ip);
    return n === null ? null : formatIp(broadcastInt(n, prefix));
}

/** ip ünvanı net/prefix şəbəkəsindədirmi. */
export function inSubnet(ip, net, prefix) {
    const a = typeof ip === "number" ? ip : parseIp(ip), b = typeof net === "number" ? net : parseIp(net);
    if (a === null || b === null) return false;
    const mask = prefixToMaskInt(prefix);
    return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}

export function sameSubnet(ipA, ipB, prefix) { return inSubnet(ipA, ipB, prefix); }

/** "10.0.0.0/24" və ya "10.0.0.5 255.255.255.0" → {ip, prefix, net}; yararsız → null. Tək ünvan → /32. */
export function parseCidr(text) {
    const raw = String(text ?? "").trim();
    if (!raw) return null;
    const [addr, maskPart] = raw.includes("/") ? raw.split("/") : raw.split(/\s+/);
    const n = parseIp(addr);
    if (n === null) return null;
    const prefix = maskPart === undefined ? 32 : toPrefix(maskPart);
    if (prefix === null) return null;
    return {ip: formatIp(n), prefix, net: formatIp(networkInt(n, prefix))};
}

export const cidr = (ip, prefix) => `${ip}/${prefix}`;

/** Hostlara verilə bilən ünvan sayı (/31 → 2, /32 → 1). */
export function hostCount(prefix) {
    if (prefix >= 31) return prefix === 31 ? 2 : 1;
    return 2 ** (32 - prefix) - 2;
}

/** Şəbəkənin ilk/son host ünvanı. */
export function hostRange(net, prefix) {
    const n = parseIp(net);
    if (n === null) return null;
    const base = networkInt(n, prefix), last = broadcastInt(n, prefix);
    if (prefix >= 31) return {first: formatIp(base), last: formatIp(last)};
    return {first: formatIp(base + 1), last: formatIp(last - 1)};
}

/** Interfeysə yazıla bilən host ünvanıdırmı (şəbəkə/yayım ünvanı, 0/8, 127/8, multicast deyil). */
export function validHost(ip, prefix) {
    const n = parseIp(ip);
    if (n === null) return false;
    const first = n >>> 24;
    if (first === 0 || first === 127 || first >= 224) return false;
    if (prefix === undefined || prefix === null || prefix >= 31) return true;
    if (prefix <= 0) return false;
    return n !== networkInt(n, prefix) && n !== broadcastInt(n, prefix);
}

/** Xəta mətni (AZ) və ya null — GUI/CLI yoxlaması üçün. */
export function hostError(ip, prefix) {
    const n = parseIp(ip);
    if (n === null) return "IP ünvanı yanlış yazılıb (nümunə: 192.168.1.10)";
    if (toPrefix(prefix) === null) return "Maska yanlışdır (nümunə: 255.255.255.0 və ya /24)";
    const p = toPrefix(prefix), first = n >>> 24;
    if (first === 0 || first === 127 || first >= 224) return "Bu ünvan hostlara verilmir (xüsusi diapazon)";
    if (p < 31 && n === networkInt(n, p)) return "Bu, şəbəkənin öz ünvanıdır — hosta verilmir";
    if (p < 31 && n === broadcastInt(n, p)) return "Bu, yayım (broadcast) ünvanıdır — hosta verilmir";
    return null;
}

const PRIVATE = [["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16]];

/** RFC 1918 özəl ünvan (internetdə marşrutlaşdırılmır). */
export function isPrivate(ip) { return PRIVATE.some(([net, p]) => inSubnet(ip, net, p)); }
export function isLinkLocal(ip) { return inSubnet(ip, "169.254.0.0", 16); }
export function isLoopback(ip) { return inSubnet(ip, "127.0.0.0", 8); }
export function isBroadcast(ip, prefix) {
    const n = parseIp(ip);
    if (n === null) return false;
    return n === 0xFFFFFFFF || (prefix !== undefined && prefix < 31 && n === broadcastInt(n, prefix));
}

/** ACL uyğunluğu: (ip & ~wild) === (base & ~wild). base "any" və ya boş → həmişə doğru. */
export function wildMatch(ip, base, wild) {
    if (base === undefined || base === null || base === "" || base === "any") return true;
    const a = parseIp(ip), b = parseIp(base);
    if (a === null || b === null) return false;
    const w = wild === undefined || wild === null || wild === "" ? 0 : parseIp(wild);
    if (w === null) return false;
    const care = (~w) >>> 0;
    return ((a & care) >>> 0) === ((b & care) >>> 0);
}

/** Sərbəst seçici: "any" | "10.0.0.5" | "10.0.0.0/24" | "10.0.0.10-10.0.0.20" → ip uyğundurmu. */
export function ipMatches(ip, selector) {
    if (selector === undefined || selector === null || selector === "" || selector === "any") return true;
    const text = String(selector).trim();
    if (text.includes("-")) {
        const [from, to] = text.split("-").map(s => parseIp(s.trim()));
        const n = parseIp(ip);
        return n !== null && from !== null && to !== null && n >= from && n <= to;
    }
    const c = parseCidr(text);
    return !!c && inSubnet(ip, c.net, c.prefix);
}

export function compareIp(a, b) { return (parseIp(a) ?? 0) - (parseIp(b) ?? 0); }
export function nextIp(ip, step = 1) { const n = parseIp(ip); return n === null ? null : formatIp((n + step) >>> 0); }

/** MAC ünvanı normallaşdırır: "021ac0000001" / "02-1a-c0-00-00-01" → "02:1A:C0:00:00:01"; yararsız → null. */
export function normMac(mac) {
    const hex = String(mac ?? "").replace(/[^0-9a-fA-F]/g, "").toUpperCase();
    return hex.length === 12 ? hex.match(/../g).join(":") : null;
}

/** Şəbəkə avadanlığı üslubunda MAC: "021a.c000.0001". */
export function dotMac(mac) {
    const hex = String(mac ?? "").replace(/[^0-9a-fA-F]/g, "").toLowerCase();
    return hex.length === 12 ? hex.match(/..../g).join(".") : String(mac ?? "");
}

/** Port aralığı uyğunluğu: 80 | "80" | "80,443" | "1000-2000" | [80,443] | {eq|gt|lt|range:[a,b]} | "any". */
export function portMatches(port, selector) {
    if (selector === undefined || selector === null || selector === "" || selector === "any") return true;
    const p = Number(port);
    if (typeof selector === "number") return p === selector;
    if (Array.isArray(selector)) return selector.some(s => portMatches(port, s));
    if (typeof selector === "object") {
        if (selector.eq !== undefined) return p === Number(selector.eq);
        if (selector.neq !== undefined) return p !== Number(selector.neq);
        if (selector.gt !== undefined) return p > Number(selector.gt);
        if (selector.lt !== undefined) return p < Number(selector.lt);
        if (selector.range) return p >= Number(selector.range[0]) && p <= Number(selector.range[1]);
        return true;
    }
    return String(selector).split(",").some(part => {
        const t = part.trim();
        if (t.includes("-")) { const [a, b] = t.split("-").map(Number); return p >= a && p <= b; }
        return p === Number(t);
    });
}
