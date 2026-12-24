// CTF «Alətlər» — təmiz funksiyalar (DOM yoxdur, testlər birbaşa çağırır). Hamısı brauzerdə işləyir, heç nə göndərilmir.
const utf8 = new TextDecoder("utf-8", {fatal: false});
export const toBytes = text => new TextEncoder().encode(text);
export const fromBytes = bytes => utf8.decode(Uint8Array.from(bytes));

export function shift(text, shifts) {
    let used = 0;
    return [...text].map(ch => {
        const code = ch.charCodeAt(0), base = code >= 65 && code <= 90 ? 65 : code >= 97 && code <= 122 ? 97 : 0;
        if (!base || ch.length > 1) return ch;
        const by = shifts[used++ % shifts.length];
        return String.fromCharCode(((code - base + by) % 26 + 26) % 26 + base);
    }).join("");
}
export const caesarAll = text => Array.from({length: 25}, (_, i) => ({key: i + 1, text: shift(text, [-(i + 1)])}));
export function vigenere(text, key, decode = true) {
    const shifts = [...key.toLowerCase()].filter(c => c >= "a" && c <= "z").map(c => c.charCodeAt(0) - 97);
    if (!shifts.length) throw new Error("Açar sözü latın hərfləri ilə yazın.");
    return shift(text, shifts.map(s => (decode ? -s : s)));
}

export function b64decode(text) {
    const packed = text.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!packed || !/^[A-Za-z0-9+/]+=*$/.test(packed)) throw new Error("Bu, Base64 mətni deyil.");
    try { return fromBytes([...atob(packed)].map(c => c.charCodeAt(0))); } catch { throw new Error("Base64 mətni natamamdır."); }
}
export const b64encode = text => btoa(String.fromCharCode(...toBytes(text)));
export function hexBytes(text) {
    const packed = text.replace(/0x|[\s,:]/gi, "");
    if (!packed || packed.length % 2 || /[^0-9a-f]/i.test(packed)) throw new Error("Hex mətnində cüt sayda 0–9 və a–f simvolu olmalıdır.");
    return packed.match(/../g).map(h => parseInt(h, 16));
}
export const hexEncode = text => [...toBytes(text)].map(b => b.toString(16).padStart(2, "0")).join(" ");
export function binaryDecode(text) {
    const bits = text.replace(/\s+/g, "");
    if (!bits || bits.length % 8 || /[^01]/.test(bits)) throw new Error("Yalnız 0 və 1 yazın; say 8-ə bölünməlidir.");
    return fromBytes(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
}
export const binaryEncode = text => [...toBytes(text)].map(b => b.toString(2).padStart(8, "0")).join(" ");

/** Bir baytlıq XOR: 256 açardan nəticəsi yalnız oxunan simvollardan ibarət olanlar, hərf və boşluğu çox olan əvvəl. */
export function xorAll(bytes) {
    const out = [];
    for (let key = 0; key < 256; key++) {
        const plain = bytes.map(b => b ^ key);
        if (!plain.every(b => b === 10 || (b >= 32 && b < 127))) continue;
        const score = plain.filter(b => b === 32 || (b >= 97 && b <= 122)).length;
        out.push({key, text: String.fromCharCode(...plain), score});
    }
    return out.sort((a, b) => b.score - a.score);
}

const INVISIBLE = {"\u200b": "0", "\u200c": "1"};
export function invisibleBits(text) {
    const bits = [...text].map(c => INVISIBLE[c] ?? "").join("");
    if (!bits) throw new Error("Bu mətndə görünməz simvol yoxdur. Mətni «Köçür» düyməsi ilə götürün.");
    return bits;
}

const power = (base, exp, mod) => { let out = 1n; base %= mod; for (; exp > 0n; exp >>= 1n) { if (exp & 1n) out = out * base % mod; base = base * base % mod; } return out; };
function inverse(a, m) {
    let [r0, r1, s0, s1] = [m, a % m, 0n, 1n];
    while (r1) { const q = r0 / r1; [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1]; }
    if (r0 !== 1n) throw new Error("e və φ qarşılıqlı sadə deyil.");
    return (s0 % m + m) % m;
}
/** Kiçik n-i vuruqlara ayırır (10¹³-ə qədər), sonra blokları açır. */
export function rsaSolve(nText, eText, blocksText) {
    if (!/^\d{1,13}$/.test(nText.trim()) || !/^\d{1,9}$/.test(eText.trim())) throw new Error("n (ən çox 13 rəqəm) və e tam ədəd olmalıdır.");
    const n = Number(nText), limit = Math.floor(Math.sqrt(n));
    let p = n % 2 === 0 ? 2 : 0;
    for (let d = 3; !p && d <= limit; d += 2) if (n % d === 0) p = d;
    if (!p) throw new Error("n sadə ədəddir, vuruqlara ayrılmır.");
    const q = n / p, phi = BigInt(p - 1) * BigInt(q - 1), d = inverse(BigInt(eText), phi);
    const numbers = (blocksText.match(/\d+/g) || []).map(c => power(BigInt(c), d, BigInt(n)));
    const bytes = numbers.flatMap(m => { const h = m.toString(16); return (h.length % 2 ? "0" + h : h).match(/../g).map(x => parseInt(x, 16)); });
    return {p, q, d: String(d), numbers: numbers.map(String), text: fromBytes(bytes)};
}

/** Fayldakı oxunan sətirlər (≥ 4 simvol) — `strings` əmri kimi. */
export function strings(bytes, min = 4) {
    const out = [];
    let start = -1;
    for (let i = 0; i <= bytes.length; i++) {
        const ok = i < bytes.length && bytes[i] >= 32 && bytes[i] < 127;
        if (ok && start < 0) start = i;
        if (!ok && start >= 0) {
            if (i - start >= min) out.push({at: start, text: String.fromCharCode(...bytes.slice(start, i))});
            start = -1;
        }
    }
    return out;
}
export const SIGNATURES = {
    PNG: {bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], mime: "image/png"},
    JPEG: {bytes: [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46], mime: "image/jpeg"},
    GIF: {bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], mime: "image/gif"},
    PDF: {bytes: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37], mime: "application/pdf"},
    ZIP: {bytes: [0x50, 0x4b, 0x03, 0x04], mime: "application/zip"},
};
export function repair(bytes, kind) {
    const out = Uint8Array.from(bytes);
    out.set(SIGNATURES[kind].bytes);
    return out;
}
