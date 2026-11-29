// Riyaziyyat · Vahid çevrə — riyazi köməkçilər: bucaq normallaşdırma, π-kəsr yazılışı,
// xüsusi bucaqların dəqiq qiymətləri (√2/2, √3/2 …), rüb, dalğa y = A·sin(ωx + φ) + D,
// iki dalğanın orta kvadratik fərqi (RMS) və «Dalğanı tut» üçün təsadüfi hədəf.
export const TAU = 2 * Math.PI;
export const DEG = Math.PI / 180;
export const COLORS = {
    sin: "#e11d48", cos: "#2563eb", tan: "#059669", angle: "#d97706", ink: "#0f172a",
    point: "#7c3aed", wave: "#7c3aed", target: "#0d9488", mid: "#64748b", grid: "rgba(100,116,139,.16)",
};
export const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const font = (s, w = 600) => `${w} ${s}px ${FONT}`;

/** Bucağı [0; 2π) aralığına gətir. */
export function norm(a) { const r = a % TAU; return r < 0 ? r + TAU : r; }
/** a-dan b-yə ən qısa işarəli fərq (−π; π]. */
export function diff(a, b) { let d = norm(b - a); if (d > Math.PI) d -= TAU; return d; }
/** (−π; π] aralığına gətir (faza üçün). */
export function wrapPi(a) { let r = norm(a); if (r > Math.PI + 1e-12) r -= TAU; return r; }

/** Ədəd: vergüllü onluq, mənfi işarəsi «−», −0 → 0. */
export function fmtN(v, d = 3) {
    if (!Number.isFinite(v)) return "—";
    let s = v.toFixed(d);
    if (/^-0[.,]?0*$/.test(s)) s = s.slice(1);
    s = s.replace(".", ",");
    return s.startsWith("-") ? "−" + s.slice(1) : s;
}
/** Qısa ədəd: lazımsız sıfırlar atılır (2 → «2», 0,50 → «0,5»). */
export function fmtS(v, d = 2) {
    if (!Number.isFinite(v)) return "—";
    const r = Math.round(v * 10 ** d) / 10 ** d;
    return fmtN(r, d).replace(/,?0+$/, "").replace(/^−?$/, "0") || "0";
}

function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a || 1; }
/** rad/π = p/q (q ≤ maxQ) olarsa «2π/3» yazılışı, yoxsa null. */
export function piFrac(rad, maxQ = 12) {
    const r = rad / Math.PI;
    for (let q = 1; q <= maxQ; q++) {
        const p = Math.round(r * q);
        if (Math.abs(r * q - p) < 1e-7) {
            const g = gcd(Math.abs(p), q), pp = p / g, qq = q / g;
            if (pp === 0) return "0";
            const sign = pp < 0 ? "−" : "", n = Math.abs(pp);
            return `${sign}${n === 1 ? "" : n}π${qq === 1 ? "" : "/" + qq}`;
        }
    }
    return null;
}
/** Radian yazılışı: π-kəsr və ya onluq. */
export function radText(rad, d = 3) { return piFrac(rad) ?? fmtN(rad, d); }

// Xüsusi bucaqlar (0°, 30°, 45°, 60°, 90°) üçün dəqiq qiymətlər; qalanları rüb + istinad bucağı ilə.
const EXACT = {
    0: ["0", "1", "0"], 30: ["1/2", "√3/2", "√3/3"], 45: ["√2/2", "√2/2", "1"],
    60: ["√3/2", "1/2", "√3"], 90: ["1", "0", null],
};
/** Bucaq (dərəcə, tam) 30° və ya 45°-nin misli olarsa {sin, cos, tan} dəqiq yazılışlar, yoxsa null. tan null = təyin olunmayıb. */
export function exact(deg) {
    if (Math.abs(deg - Math.round(deg)) > 1e-6) return null;
    const d = ((Math.round(deg) % 360) + 360) % 360;
    if (d % 30 !== 0 && d % 45 !== 0) return null;
    const ref = d <= 90 ? d : d <= 180 ? 180 - d : d <= 270 ? d - 180 : 360 - d;
    const [s, c, t] = EXACT[ref];
    const sx = d > 180 && d < 360 ? -1 : 1;              // sin işarəsi
    const cx = d > 90 && d < 270 ? -1 : 1;               // cos işarəsi
    const sg = (sign, v) => (v === "0" || sign > 0 ? v : "−" + v);
    return {sin: sg(sx, s), cos: sg(cx, c), tan: t == null ? null : sg(sx * cx, t)};
}
export const isSpecial = deg => exact(deg) != null;

/** Rüb: 1..4, ox üzərindədirsə 0. */
export function quadrant(theta) {
    const d = norm(theta) / DEG;
    if (Math.abs(d % 90) < 1e-6 || Math.abs((d % 90) - 90) < 1e-6) return 0;
    return 1 + Math.floor(d / 90);
}
export const ROMAN = ["ox", "I", "II", "III", "IV"];
/** İstinad bucağı (dərəcə). */
export function refAngle(theta) {
    const d = norm(theta) / DEG;
    return d <= 90 ? d : d <= 180 ? 180 - d : d <= 270 ? d - 180 : 360 - d;
}
export const tanOf = th => (Math.abs(Math.cos(th)) < 1e-9 ? null : Math.tan(th));

// ── dalğa ────────────────────────────────────────────────────────────────
export const waveY = (p, x) => p.A * Math.sin(p.w * x + p.phi) + p.D;
export const period = p => TAU / Math.abs(p.w);
/** İki dalğanın [x0; x1] aralığında orta kvadratik fərqi. */
export function rms(p, q, x0, x1, n = 240) {
    let s = 0;
    for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; const d = waveY(p, x) - waveY(q, x); s += d * d; }
    return Math.sqrt(s / (n + 1));
}
function coef(v) {
    if (Math.abs(v - 1) < 1e-9) return "";
    if (Math.abs(v + 1) < 1e-9) return "−";
    return fmtS(v, 2) + "·";
}
function phiText(phi) { return piFrac(phi, 36) ?? fmtS(phi, 2); }
/** «y = 2·sin(2x + π/3) + 1» yazılışı. */
export function eqText(p, {y = "y"} = {}) {
    if (Math.abs(p.A) < 1e-9) return `${y} = ${fmtS(p.D, 2)}`;
    const w = Math.abs(p.w - 1) < 1e-9 ? "x" : `${fmtS(p.w, 2)}x`;
    const ph = Math.abs(p.phi) < 1e-9 ? "" : (p.phi < 0 ? " − " : " + ") + phiText(Math.abs(p.phi));
    const arg = ph ? `(${w}${ph})` : (w === "x" ? " x" : `(${w})`);
    const d = Math.abs(p.D) < 1e-9 ? "" : (p.D < 0 ? " − " : " + ") + fmtS(Math.abs(p.D), 2);
    return `${y} = ${coef(p.A)}sin${arg}${d}`;
}
/** Faza sürüşməsi x₀ = −φ/ω (qrafikin sola/sağa sürüşməsi). */
export const shiftOf = p => -p.phi / p.w;
export const shiftText = p => { const s = shiftOf(p); return piFrac(s, 48) ?? fmtS(s, 2); };

const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const LEVELS = [
    {value: "easy", label: "Asan", title: "A və D"},
    {value: "mid", label: "Orta", title: "A, ω və D"},
    {value: "hard", label: "Çətin", title: "A, ω, φ və D"},
];
/** Təsadüfi hədəf dalğa; cari dalğadan aydın fərqlənir. */
export function randomTarget(level, current, x0, x1) {
    for (let i = 0; i < 40; i++) {
        const t = {
            A: pick([0.5, 1, 1.5, 2, 2.5, 3]) * (level === "hard" && Math.random() < 0.25 ? -1 : 1),
            w: level === "easy" ? 1 : pick([0.5, 1, 1.5, 2, 3]),
            phi: level === "hard" ? pick([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6]) * Math.PI / 6 : 0,
            D: pick([-1.5, -1, -0.5, 0, 0.5, 1, 1.5]),
        };
        if (Math.abs(t.A) + Math.abs(t.D) > 4.4) continue;
        if (!current || rms(t, current, x0, x1) > 0.6) return t;
    }
    const spare = [{A: 2, w: 1, phi: 0, D: 1}, {A: 1.5, w: 2, phi: 0, D: -1}, {A: 3, w: 0.5, phi: 0, D: 0}];
    return spare.find(t => !current || rms(t, current, x0, x1) > 0.6) || spare[0];
}
