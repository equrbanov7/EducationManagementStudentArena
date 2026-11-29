// Kimya · Titrləmə — model (məlumat + hesablama). Səhnədən asılı deyil.
//
// Model (25 °C, ideal məhlul, aktivlik əmsalları = 1):
//  • Kolbanın tərkibi mmol ilə saxlanır: Na⁺ (NaOH-dan), Cl⁻ (HCl-dan), sirkə turşusunun ümumi
//    miqdarı C(HA) = [CH₃COOH] + [CH₃COO⁻], ammonyakın ümumi miqdarı C(B) = [NH₃] + [NH₄⁺]; həcm V mL.
//    mmol / mL = mol/L, yəni seyrəlmə avtomatik nəzərə alınır.
//  • [H⁺] yük balansından ədədi (log-biseksiya) tapılır:
//        [H⁺] + [Na⁺] + C(B)·[H⁺]/([H⁺] + Ka(NH₄⁺)) = Kw/[H⁺] + [Cl⁻] + C(HA)·Ka/(Ka + [H⁺])
//    Kw = 1,0·10⁻¹⁴, Ka(CH₃COOH) = 1,75·10⁻⁵ (pKa 4,76), Ka(NH₄⁺) = 5,62·10⁻¹⁰ (pKa 9,25, pKb(NH₃) 4,75).
//    Funksiya [H⁺]-a görə monoton artandır, ona görə kök yeganədir.
//  • Qarışma: büretdən gələn titrant əvvəlcə «təzə» lokal zonaya düşür (damcının ətrafı), oradan
//    birinci tərtib kinetika ilə əsas həcmə keçir: k = 0,25 s⁻¹ (diffuziya/konveksiya) + çalxalama + maqnit
//    qarışdırıcı. Lokal zonanın rəngi = indikatorun (təzə titrant + 0,6 mL əsas məhlul) qarışığının pH-ındakı rəngi.
//  • İndikator: HIn ⇌ H⁺ + In⁻, əsas formanın payı f = 1 / (1 + 10^(pKin − pH)).
//    Fenolftalein pKin 9,4 (rəngsiz → moruğu, görünən keçid 8,2–10,0), metiloranj pKin 3,46
//    (qırmızı → sarı, 3,1–4,4), bromtimol göyü pKin 7,1 (sarı → göy, 6,0–7,6). Bir neçə indikator —
//    udmalar hasil kimi (Ber qanunu, subtraktiv rəng qarışığı).
//  • Ekvivalent nöqtə: 1:1 stexiometriya, V_e = n(analit) / C(titrant). Ölçmələrdən V_e = max |ΔpH/ΔV|,
//    C(analit) = C(titrant)·V_e / V(analit). Yarımekvivalent nöqtədə pH ≈ pKa (bufer, Henderson–Hasselbalch).
export const KW = 1e-14;
export const KA_AC = 1.75e-5;
export const KA_NH4 = 5.62e-10;
export const DROP = 0.05;            // mL — büretin bir damcısı
export const BURETTE = 50;           // mL
export const FLASK_CAP = 100;        // mL — Erlenmeyer kolbası
export const LOCAL_V = 0.6;          // mL — damcının ətrafındakı lokal zona

export const WATER = "#d4e6f2";        // rəngsiz sulu məhlulun görünüşü
export const ANALYTES = [
    {id: "hcl", formula: "HCl", name: "Xlorid turşusu", kind: "acid", strong: true, liquid: WATER},
    {id: "ch3cooh", formula: "CH₃COOH", name: "Sirkə turşusu", kind: "acid", strong: false, pKa: 4.76, liquid: WATER},
    {id: "nh3", formula: "NH₃", name: "Ammonyak", kind: "base", strong: false, pKa: 9.25, liquid: WATER},
    {id: "naoh", formula: "NaOH", name: "Natrium hidroksid", kind: "base", strong: true, liquid: WATER},
];
export const ANALYTE = Object.fromEntries(ANALYTES.map(a => [a.id, a]));
export const TITRANTS = [
    {id: "naoh", formula: "NaOH", name: "Natrium hidroksid", kind: "base", cap: "#1d4ed8"},
    {id: "hcl", formula: "HCl", name: "Xlorid turşusu", kind: "acid", cap: "#b91c1c"},
];
export const TITRANT = Object.fromEntries(TITRANTS.map(t => [t.id, t]));
export const CONCS = [0.05, 0.1, 0.2];
export const PIPETTES = [10, 20, 25];

export const INDICATORS = [
    {id: "phph", name: "Fenolftalein", short: "Fenolftalein", pKin: 9.4, acid: "#ffffff", base: "#d8177f", range: [8.2, 10.0], end: 0.05, bottle: "#f4f6f8"},
    {id: "mo", name: "Metiloranj", short: "Metiloranj", pKin: 3.46, acid: "#d92b3a", mid: "#f0802a", base: "#f5c22b", range: [3.1, 4.4], end: 0.5, bottle: "#f07a1f"},
    {id: "btb", name: "Bromtimol göyü", short: "Bromtimol göyü", pKin: 7.1, acid: "#e9c425", mid: "#3c9f52", base: "#1f5fc4", range: [6.0, 7.6], end: 0.5, bottle: "#2f6bc4"},
];
export const INDICATOR = Object.fromEntries(INDICATORS.map(i => [i.id, i]));

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function hex(c) { return "#" + c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join(""); }
export function mixHex(a, b, t) { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * clamp(t, 0, 1))); }
export const rgbaCss = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };

/** Naməlum analit qatılıqları (mol/L), 0,0600–0,1400 aralığında. */
export function randomUnknowns() {
    const out = {};
    for (const a of ANALYTES) out[a.id] = Math.round((0.06 + Math.random() * 0.08) * 10000) / 10000;
    return out;
}

export const emptyFlask = () => ({V: 0, Na: 0, Cl: 0, HA: 0, B: 0, ind: {}, analyte: null, aV: 0, aN: 0, water: 0});
export const emptyFresh = () => ({V: 0, Na: 0, Cl: 0});

export function normFlask(s) {
    const f = emptyFlask();
    if (!s || typeof s !== "object") return f;
    for (const k of ["V", "Na", "Cl", "HA", "B", "aV", "aN", "water"]) f[k] = Math.max(0, Number(s[k]) || 0);
    f.analyte = ANALYTE[s.analyte] ? s.analyte : null;
    for (const d of INDICATORS) if (Number(s.ind?.[d.id]) > 0) f.ind[d.id] = Math.min(40, Math.round(Number(s.ind[d.id])));
    return f;
}

/** Analit porsiyası: V mL, C mol/L → kolbaya əlavə olunur. */
export function addAnalyte(f, id, V, C) {
    const n = V * C;
    f.V += V; f.aV += V; f.aN += n; f.analyte = id;
    if (id === "hcl") f.Cl += n;
    else if (id === "naoh") f.Na += n;
    else if (id === "ch3cooh") f.HA += n;
    else if (id === "nh3") f.B += n;
}
/** Titrant porsiyası (təzə zonaya və ya birbaşa). */
export function addTitrant(target, id, V, C) {
    target.V += V;
    if (id === "naoh") target.Na += V * C; else target.Cl += V * C;
}
/** Təzə zonanın `k` payını əsas həcmə köçürür. */
export function transfer(fresh, f, k) {
    if (fresh.V <= 0) return;
    const dV = fresh.V * k, dNa = fresh.Na * k, dCl = fresh.Cl * k;
    f.V += dV; f.Na += dNa; f.Cl += dCl;
    fresh.V -= dV; fresh.Na -= dNa; fresh.Cl -= dCl;
    if (fresh.V < 1e-7) { fresh.V = 0; fresh.Na = 0; fresh.Cl = 0; }
}
export function mergeAll(fresh, f) { transfer(fresh, f, 1); }

/** pH yük balansından (V mL, miqdarlar mmol). Boş kolbada null. */
export function solvePH(V, Na, Cl, HA, B) {
    if (!(V > 1e-6)) return null;
    const na = Na / V, cl = Cl / V, ca = HA / V, cb = B / V;
    let lo = -15.5, hi = 1.2;
    for (let i = 0; i < 64; i++) {
        const m = (lo + hi) / 2, h = Math.pow(10, m);
        const f = h + na + cb * h / (h + KA_NH4) - KW / h - cl - ca * KA_AC / (KA_AC + h);
        if (f > 0) hi = m; else lo = m;
    }
    return -(lo + hi) / 2;
}
export const flaskPH = f => solvePH(f.V, f.Na, f.Cl, f.HA, f.B);
/** Damcının ətrafındakı lokal zonanın pH-ı (təzə titrant + LOCAL_V mL əsas məhlul). */
export function localPH(f, fresh) {
    if (fresh.V <= 1e-6) return null;
    const s = f.V > 0 ? Math.min(1, LOCAL_V / f.V) : 0;
    return solvePH(fresh.V + f.V * s, fresh.Na + f.Na * s, fresh.Cl + f.Cl * s, f.HA * s, f.B * s);
}

export const baseFraction = (id, pH) => 1 / (1 + Math.pow(10, INDICATOR[id].pKin - pH));
export function indicatorHex(id, fr) {
    const d = INDICATOR[id];
    if (!d.mid) return mixHex(d.acid, d.base, fr);
    return fr < 0.5 ? mixHex(d.acid, d.mid, fr * 2) : mixHex(d.mid, d.base, fr * 2 - 1);
}
/** İndikator qarışığının rəngi: {hex, depth 0..1, any}. */
export function liquidColor(f, pH, base = WATER) {
    const ids = Object.keys(f.ind);
    if (!ids.length || pH == null || f.V <= 0) return {hex: base, depth: 0, any: false};
    let c = [1, 1, 1];
    for (const id of ids) {
        const d = INDICATOR[id], s = 1 - Math.exp(-f.ind[id] * 15 / Math.max(5, f.V));
        const fr = baseFraction(id, pH);
        const col = rgb(indicatorHex(id, fr)).map(v => v / 255);
        const strength = id === "phph" ? s * Math.min(1, fr * 2.5) : s;
        c = c.map((v, i) => v * (1 - strength * (1 - col[i])));
    }
    const depth = 1 - Math.min(...c), k = Math.min(1, depth * 3), tint = rgb(base);
    return {hex: hex(c.map((v, i) => tint[i] + (255 * v - tint[i]) * k)), depth, any: true};
}
/** Kolbanın rəngi adla (jurnal üçün). */
export function colorName(f, pH) {
    const ids = Object.keys(f.ind);
    if (!ids.length || pH == null) return "rəngsiz";
    return ids.map(id => {
        const fr = baseFraction(id, pH);
        if (id === "phph") return fr < 0.03 ? "rəngsiz" : fr < 0.3 ? "solğun çəhrayı" : "moruğu";
        if (id === "mo") return fr < 0.2 ? "qırmızı" : fr < 0.8 ? "narıncı" : "sarı";
        return fr < 0.2 ? "sarı" : fr < 0.8 ? "yaşıl" : "göy";
    }).join(" + ");
}

/** Nəzəri ekvivalent həcm (mL) — titrant analitə əks olanda. */
export function theoryVeq(f, titrantId, C) {
    const a = ANALYTE[f.analyte];
    if (!a || !titrantId || !(C > 0) || a.kind === TITRANT[titrantId].kind) return null;
    return f.aN / C;
}
/** Nəzəri əyri: analit + V mL titrant (tam qarışmış). */
export function theoryCurve(f, titrantId, C, Vmax) {
    if (!f.analyte || !titrantId) return [];
    const pts = [];
    for (let i = 0; i <= 200; i++) {
        const v = (Vmax * i) / 200;
        const Na = f.Na + (titrantId === "naoh" ? v * C : 0), Cl = f.Cl + (titrantId === "hcl" ? v * C : 0);
        pts.push([v, solvePH(f.V + v, Na, Cl, f.HA, f.B)]);
    }
    return pts;
}

/** Ölçülmüş nöqtələrdən ekvivalent nöqtə: {V, pH, slope} və ya null. */
export function findEquivalence(points) {
    const pts = cleanPoints(points);
    if (pts.length < 6) return null;
    let best = -1, k = -1;
    for (let i = 0; i < pts.length - 1; i++) {
        const dV = pts[i + 1][0] - pts[i][0];
        if (dV < 0.004) continue;
        const s = Math.abs(pts[i + 1][1] - pts[i][1]) / dV;
        if (s > best) { best = s; k = i; }
    }
    if (k < 0 || best < 1.5) return null;
    const span = Math.abs(pts.at(-1)[1] - pts[0][1]);
    const before = k + 1, after = pts.length - k - 1;
    if (span < 3 || before < 3 || after < 2) return null;
    const V = (pts[k][0] + pts[k + 1][0]) / 2, pH = (pts[k][1] + pts[k + 1][1]) / 2;
    return {V, pH, slope: best};
}
export function cleanPoints(points) {
    const m = new Map();
    for (const p of points || []) if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) m.set(p[0].toFixed(3), p);
    return [...m.values()].sort((a, b) => a[0] - b[0]);
}
/** dpH/dV nöqtələri (seqmentlərin ortası). */
export function derivative(points) {
    const pts = cleanPoints(points), out = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const dV = pts[i + 1][0] - pts[i][0];
        if (dV >= 0.004) out.push([(pts[i][0] + pts[i + 1][0]) / 2, Math.abs(pts[i + 1][1] - pts[i][1]) / dV]);
    }
    return out;
}
/** V-də pH (xətti interpolyasiya), V iki qonşu nöqtə arasında deyilsə null. */
export function pHAt(points, V, maxGap = 2.5) {
    const pts = cleanPoints(points);
    for (let i = 0; i < pts.length - 1; i++) {
        const [v0, p0] = pts[i], [v1, p1] = pts[i + 1];
        if (V >= v0 && V <= v1 && v1 - v0 <= maxGap) return v1 === v0 ? p0 : p0 + (p1 - p0) * (V - v0) / (v1 - v0);
    }
    return null;
}
