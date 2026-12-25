// Saxta sənəd: bir xətli əlyazma hərfləri. y: 0 — kiçik hərfin üstü, 10 — sətir xətti, −7 — uzun hərfin təpəsi, 16 — quyruq.
const A = "M8 1 C3 -1 0 3 0 6 C0 10 5 11 8 7 ", U = "M1 0 V6 C1 11 7 11 8 6 M8 0 V8 Q8 10 10 10 ", O = "M4.5 0 C-1 0 -1 10 4.5 10 C10 10 10 0 4.5 0 ", DOTS = "M2 -3.6 L2.2 -3 M7 -3.6 L7.2 -3 ", C = "M8 1.5 C4 -1.5 0 2 0 5 C0 10 5 11 8 8.5 ", S = "M7 1.5 C4 -1 0 0 1 3 C2 5.5 7 5 7 7.5 C7 11 1 11 0 8.5 ", G = "M8 1 C3 -1 0 3 0 5 C0 9 5 10 8 7 M8 0 V12 C8 17 2 17 0 14 ", BS = "M10 -5 C6 -9 0 -6 2 -1 C4 3 10 1 10 6 C10 12 2 11 0 7 ";
const GL = {
    a: [A + "M8 0 V8 Q8 10 10 10", 11], b: ["M1 -7 V10 M1 4 C3 -1 9 0 9 5 C9 10 3 12 1 8", 11], c: [C, 9.5], ç: [C + "M4.5 10 Q6.5 12 4 13.5", 9.5], d: [A + "M8 -7 V8 Q8 10 10 10", 11], e: ["M0 5 H8 C8 -1 1 -1 0 5 C0 11 6 11 8 8", 10], ə: ["M8 5 H0 C0 11 7 11 8 5 C8 -1 2 -1 0 2", 10], f: ["M7 -6 C3 -8 2 -5 2 -2 V10 M-1 1 H6", 8], g: [G, 10.5], ğ: [G + "M1 -5 Q4 -2 7 -5", 10.5], h: ["M1 -7 V10 M1 4 C3 0 8 -1 8 4 V10", 10.5], x: ["M0 0 L8 10 M8 0 L0 10", 10], ı: ["M1 0 V8 Q1 10 3 10", 5], i: ["M1 0 V8 Q1 10 3 10 M1 -3.8 L1.2 -3.2", 5], k: ["M1 -7 V10 M8 0 L1 6 L8 10", 10], q: [A + "M8 0 V16", 11], l: ["M1 -7 V8 Q1 10 3 10", 5], m: ["M1 0 V10 M1 4 C2 0 7 -1 7 4 V10 M7 4 C8 0 13 -1 13 4 V10", 16], n: ["M1 0 V10 M1 4 C3 0 8 -1 8 4 V10", 10.5], o: [O, 11], ö: [O + DOTS, 11], p: ["M1 0 V16 M1 4 C3 -1 9 0 9 5 C9 10 3 12 1 8", 11], r: ["M1 0 V10 M1 4 C2 1 4 -0.5 7 0.6", 8], s: [S, 9], ş: [S + "M3.5 10.6 Q5.5 12.4 3 14", 9], t: ["M2 -5 V8 Q2 10.5 6 9.5 M-1 0 H6", 8], u: [U, 11.5], ü: [U + DOTS, 11.5], v: ["M0 0 L4 10 L8 0", 10], y: ["M0 0 L4.5 9 M9 0 L3 16", 10.5], z: ["M0 0 H8 L0 10 H8", 10],
    K: ["M1 -7 V10 M11 -7 L1 3 L11 10", 13], M: ["M0 10 L2 -7 L8 6 L14 -7 L16 10", 19], T: ["M0 -7 H13 M6.5 -7 V10", 13], N: ["M1 10 V-7 L11 10 V-7", 14], R: ["M1 10 V-7 C13 -9 13 2 1 2 M5 2 L11 10", 13], S: [BS, 13], Ş: [BS + "M5 11 Q7.5 13 4.5 14.6", 13], D: ["M1 -7 V10 C15 11 15 -8 1 -7", 14.5],
    0: ["M4.5 -5 C-1 -5 -1 10 4.5 10 C10 10 10 -5 4.5 -5", 11], 1: ["M0 -1 L4 -5 V10", 7], 2: ["M0 -2 C1 -7 9 -6 8 -0.5 C7 4 2 6 0 10 H9", 11], 3: ["M0 -4 C4 -7 9 -4 7 0 C6 2 3 2 3 2 C9 2 10 8 6 10 C3 11 0 9 0 8", 11], 4: ["M6 -5 L0 5 H9 M6 -1 V10", 11], 5: ["M8 -5 H1 L0 2 C5 -1 9 2 8 6 C7 11 2 11 0 8", 11], 6: ["M8 -5 C2 -3 0 3 0 6 C0 11 8 11 8 6 C8 1 2 1 0 6", 11], 7: ["M0 -5 H9 L3 10", 11], 8: ["M4.5 2 C-1 0 0 -5 4.5 -5 C9 -5 10 0 4.5 2 C-2 4 -1 10 4.5 10 C10 10 11 4 4.5 2", 11], 9: ["M8 0 C7 5 0 5 0 0 C0 -6 8 -6 8 0 C8 5 6 8 3 10", 11],
    ":": ["M1.5 1.5 L1.7 2.2 M1.5 8.5 L1.7 9.2", 5], ",": ["M2 9 Q3 11 1 13", 6], ".": ["M1.5 9.2 L1.7 9.8", 5], " ": ["", 7],
};
const cache = {};
function parse(ch) { return (cache[ch] ??= (GL[ch]?.[0].match(/[MLHVCQ][^MLHVCQ]*/g) || []).map(s => [s[0], ...s.slice(1).trim().split(/[\s,]+/).map(Number)])); }
export const advance = (s, hand, z) => [...s].reduce((a, ch) => a + (GL[ch]?.[1] ?? 7) * (hand.w ?? 1) * z, 0);
/** Sözün konturu: maillik (şaquldan sağa, dərəcə), uzun hərfin nisbəti (kiçik hərfə görə), azca titrəmə. (x, y) — sətir xəttinin başı. */
export function trace(g, s, x, y, z, hand) {
    const sh = Math.tan(hand.slant * Math.PI / 180), up = (hand.asc - 1) * 10 / 7, w = hand.w ?? 1; let cx = x, seed = 7; const jit = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 0.5; };
    g.beginPath();
    for (const ch of s) {
        const oy = jit(), P = (u, v) => { const q = v < 0 ? v * up : v; return [cx + (u * w + (10 - q) * sh) * z, y + (q - 10 + oy) * z]; }; let px = 0, py = 0;
        for (const [c, ...n] of parse(ch)) { if (c === "M") g.moveTo(...P(px = n[0], py = n[1])); else if (c === "L") g.lineTo(...P(px = n[0], py = n[1])); else if (c === "H") g.lineTo(...P(px = n[0], py)); else if (c === "V") { if (py < 0 && n[0] > 0) g.lineTo(...P(px, 0)); g.lineTo(...P(px, py = n[0])); } else if (c === "Q") g.quadraticCurveTo(...P(n[0], n[1]), ...P(px = n[2], py = n[3])); else g.bezierCurveTo(...P(n[0], n[1]), ...P(n[2], n[3]), ...P(px = n[4], py = n[5])); }
        cx += (GL[ch]?.[1] ?? 7) * w * z;
    }
    return cx - x;
}
export function write(g, s, x, y, z, hand, color, width = 2, alpha = 1) { g.save(); g.lineCap = "round"; g.lineJoin = "round"; g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = width; const w = trace(g, s, x, y, z, hand); g.stroke(); g.restore(); return w; }
export const knows = s => [...s].every(ch => ch in GL);
