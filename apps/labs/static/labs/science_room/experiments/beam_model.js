// Tirin əyilməsi: təmiz model (DOM yoxdur). Vahidlər: m, kN, kN·m; gərginlik MPa, çökmə m (aşağı müsbət).
// Eyler–Bernulli tiri, Makoley funksiyaları ilə dəqiq həll: EI·y″ = M(x), y yuxarı müsbətdir.
export const L = 10;
export const MATERIALS = {
    steel: {name: "Polad", E: 210, allow: 160, yield: 235, ult: 400, rho: 7850, color: "#8fa3b5"},
    alu: {name: "Alüminium", E: 69, allow: 160, yield: 270, ult: 310, rho: 2700, color: "#c3ccd4"},
    wood: {name: "Şam ağacı", E: 11, allow: 12, yield: 30, ult: 40, rho: 500, color: "#d2a56b"},
};
export const SHAPES = {rect: "Düzbucaqlı", box: "Qutu", ibeam: "İ-profil"};
export const SCHEMES = {simple: "İki dayaq", cantilever: "Konsol", fixed: "İki ucu bərkidilmiş"};
export const DESIGN = {P: 30, x: 5, q: 8, mass: 75, sag: L / 250};

/** En kəsik: h mm → sahə (mm²), I (mm⁴), W (mm³), neytral oxda statik moment S (mm³) və divar eni. */
export function section(shape, h) {
    const b = h / 2, tf = shape === "box" ? h / 24 : h / 28, tw = shape === "rect" ? b : shape === "box" ? 2 * tf : h / 42;
    if (shape === "rect") return {shape, h, b, tf: h / 2, tw: b, A: b * h, I: b * h ** 3 / 12, W: b * h * h / 6, S: b * h * h / 8};
    const hi = h - 2 * tf, I = (b * h ** 3 - (b - tw) * hi ** 3) / 12;
    return {shape, h, b, tf, tw, A: b * h - (b - tw) * hi, I, W: 2 * I / h, S: b * tf * (h - tf) / 2 + tw * hi * hi / 8};
}
export const massPerMetre = (sec, mat) => sec.A * 1e-6 * mat.rho;

const mac = (x, a, n) => (x < a ? 0 : n === 0 ? 1 : (x - a) ** n);

/** Kiçik xətti sistem (Qauss, əsas elementi seçməklə). */
export function gauss(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
        let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        [M[c], M[p]] = [M[p], M[c]];
        for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; if (k) for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
    }
    return M.map((r, i) => r[n] / r[i]);
}

/**
 * o: {scheme, xb, points: [{P, x}], spread: [{q, a, b}], E (GPa), I (mm⁴)}
 * Qaytarır: R (dayaq qüvvələri), V(x), M(x), sag(x) (m, aşağı müsbət) və ekstremumlar.
 */
export function solve(o) {
    const EI = o.E * 1e6 * o.I * 1e-12;                            // kN·m²
    const pts = o.points.filter(p => p.P > 0), sp = o.spread.filter(s => s.q > 0 && s.b > s.a);
    const loadM = x => pts.reduce((s, p) => s - p.P * mac(x, p.x, 1), 0) + sp.reduce((s, d) => s - d.q / 2 * (mac(x, d.a, 2) - mac(x, d.b, 2)), 0);
    const loadV = x => pts.reduce((s, p) => s - p.P * mac(x, p.x, 0), 0) + sp.reduce((s, d) => s - d.q * (mac(x, d.a, 1) - mac(x, d.b, 1)), 0);
    const loadT = x => pts.reduce((s, p) => s - p.P / 2 * mac(x, p.x, 2), 0) + sp.reduce((s, d) => s - d.q / 6 * (mac(x, d.a, 3) - mac(x, d.b, 3)), 0);
    const loadY = x => pts.reduce((s, p) => s - p.P / 6 * mac(x, p.x, 3), 0) + sp.reduce((s, d) => s - d.q / 24 * (mac(x, d.a, 4) - mac(x, d.b, 4)), 0);
    const F = pts.reduce((s, p) => s + p.P, 0) + sp.reduce((s, d) => s + d.q * (d.b - d.a), 0);
    let RA = 0, RB = 0, MA = 0, MB = 0, C = 0; const xb = o.scheme === "simple" ? o.xb : L;
    if (o.scheme === "cantilever") { RA = F; MA = -(loadM(L) + F * L); }
    else if (o.scheme === "fixed") { [RA, MA] = gauss([[L ** 3 / 6, L * L / 2], [L * L / 2, L]], [-loadY(L), -loadT(L)]); RB = F - RA; MB = RA * L + MA + loadM(L); }
    else { const mom = -loadM(L) - F * L; /* uca görə tarazlıq */ RB = -(mom) / xb; RA = F - RB; C = -(RA * xb ** 3 / 6 + loadY(xb)) / xb; }
    const M = x => RA * x + MA + RB * mac(x, xb, 1) * (xb < L ? 1 : 0) + loadM(x);
    const V = x => RA + (xb < L ? RB * mac(x, xb, 0) : 0) + loadV(x);
    const sag = x => -(RA * x ** 3 / 6 + MA * x * x / 2 + (xb < L ? RB * mac(x, xb, 3) / 6 : 0) + loadY(x) + C * x) / EI;
    const xs = new Set(); for (let i = 0; i <= 400; i++) xs.add(L * i / 400);
    for (const p of pts) { xs.add(p.x); xs.add(Math.max(0, p.x - 1e-7)); } for (const d of sp) { xs.add(d.a); xs.add(d.b); } xs.add(xb); xs.add(Math.max(0, xb - 1e-7));
    const X = [...xs].filter(x => x >= 0 && x <= L).sort((a, b) => a - b), out = {RA, RB, MA, MB, F, xb, V, M, sag, X, Mpos: 0, xpos: 0, Mneg: 0, xneg: 0, Vmax: 0, sagMax: 0, xsag: 0};
    for (const x of X) {
        const m = M(x), v = x >= L && xb >= L ? V(L - 1e-7) : V(x), s = sag(x);
        if (m > out.Mpos) { out.Mpos = m; out.xpos = x; } if (m < out.Mneg) { out.Mneg = m; out.xneg = x; }
        if (Math.abs(v) > Math.abs(out.Vmax)) out.Vmax = v; if (Math.abs(s) > Math.abs(out.sagMax)) { out.sagMax = s; out.xsag = x; }
    }
    const neg = -out.Mneg > out.Mpos; out.Mmax = neg ? -out.Mneg : out.Mpos; out.xM = neg ? out.xneg : out.xpos;
    return out;
}
/** Ən böyük normal gərginlik (kN·m → MPa) və neytral oxdakı toxunan gərginlik. */
export const bending = (M, sec) => Math.abs(M) * 1e6 / sec.W;
export const shear = (V, sec) => Math.abs(V) * 1e3 * sec.S / (sec.I * sec.tw);

/** Layihə yoxlaması: hansı şərt pozulub? */
export function judge(r, sec, mat) {
    const sigma = bending(r.Mmax, sec), mass = massPerMetre(sec, mat), bad = [];
    if (sigma > mat.allow) bad.push("stress"); if (Math.abs(r.sagMax) > DESIGN.sag) bad.push("sag"); if (mass > DESIGN.mass) bad.push("mass");
    return {sigma, mass, bad, ok: !bad.length};
}
export const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
