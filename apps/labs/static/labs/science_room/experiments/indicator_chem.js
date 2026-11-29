// Kimya · pH indikatoru — model (məlumat + hesablama). Səhnədən asılı deyil.
//
// Model:
//  • Hər şüşə tərkibi mmol ilə saxlayır: Na⁺, Cl⁻ (güclü ionlar) və zəif turşu sistemlərinin ümumi
//    miqdarı T (limon, sirkə, alma turşuları, H₂CO₃, süd buferi, sabun, NH₄⁺/NH₃ — real pKa-larla).
//  • Güclü turşu/qələvi (0,1 M HCl, 0,1 M NaOH) — qatılığı məlumdur. Məişət məhlullarının
//    qatılığı (effektiv) elə seçilir ki, təmiz halda verilən pH-ı versin (kalibrləmə, modul yüklənəndə).
//  • pH yük balansından tapılır: [H⁺] + [Na⁺] − [Cl⁻] − Kw/[H⁺] + Σ T·(z0 − n̄([H⁺])) = 0,
//    Kw = 10⁻¹⁴ (suyun avtoprotolizi daxil). Beləliklə turşu + qələvi qarışığı düzgün neytrallaşır,
//    zəif turşunun titrlənməsi bufer sahəsi və ekvivalent nöqtəsi verir (sirkə + NaOH → pH ≈ 8,7).
//  • H₂CO₃ ~0,01 M-dan çox olanda artıq CO₂ qaz kimi çıxır (çörək sodası + turşu köpüklənir).
//  • İstilik: köçən protonlar × protonlaşma entalpiyası (OH⁻: −55,8, NH₃: −52 kJ/mol …), CO₂ çıxışı endotermik;
//    ΔT = Q / (m·4,18),  m ≈ V (q).
//  • İndikator rəngi: hər indikatorun pH-a görə rəngi; bir neçə indikator — udma (Ber qanunu)
//      kimi çoxaldılır: T = Π(1 − s·(1 − rəng)), s ~ indikatorun qatılığı (damcı/V).
export const CAP = 14;          // mL — sınaq şüşəsinin işçi həcmi
export const DROP = 0.05;       // mL — bir damcı
export const PIPETTE_CAP = 2;   // mL — Paster pipetkası
export const KW = 1e-14;
export const ROOM_T = 22;

export const REAGENTS = [
    {id: "lemon", name: "Limon şirəsi", pH: 2.2, color: "#f1e08c", alpha: 0.45},
    {id: "vinegar", name: "Sirkə", pH: 2.9, color: "#f2ecd8", alpha: 0.24},
    {id: "apple", name: "Alma şirəsi", pH: 3.5, color: "#d99a3d", alpha: 0.6},
    {id: "soda", name: "Qazlı su", pH: 4.5, color: "#dcf0fa", alpha: 0.16, fizz: true},
    {id: "milk", name: "Süd", pH: 6.6, color: "#fbf8ef", alpha: 0.94},
    {id: "water", name: "Distillə su", pH: 7.0, color: "#d6ecf8", alpha: 0.16},
    {id: "bicarb", name: "Çörək sodası", pH: 8.3, color: "#eef2f6", alpha: 0.3, carbonate: true},
    {id: "soap", name: "Sabunlu su", pH: 10.0, color: "#e4ebf3", alpha: 0.55},
    {id: "ammonia", name: "Ammonyak", pH: 11.5, color: "#e3f1fa", alpha: 0.2},
    {id: "hcl", name: "Xlorid turşusu", formula: "HCl", conc: 0.1, pH: 1, color: "#e3f2fa", alpha: 0.2},
    {id: "naoh", name: "Natrium hidroksid", formula: "NaOH", conc: 0.1, pH: 13, color: "#eaf3fa", alpha: 0.2},
];
export const REAGENT = Object.fromEntries(REAGENTS.map(r => [r.id, r]));
export const shortName = id => (REAGENT[id]?.formula ? `${REAGENT[id].formula} 0,1 M` : REAGENT[id]?.name || id);

export const INDICATORS = [
    {id: "cabbage", name: "Qırmızı kələm şirəsi", short: "Kələm şirəsi", label2: ["Kələm", "şirəsi"], color: "#6b3fa0", alpha: 0.85},
    {id: "phph", name: "Fenolftalein", short: "Fenolftalein", label2: ["Fenol-", "ftalein"], color: "#f3f6f9", alpha: 0.3},
    {id: "mo", name: "Metiloranj", short: "Metiloranj", label2: ["Metil-", "oranj"], color: "#ee7a1f", alpha: 0.85},
    {id: "univ", name: "Universal indikator", short: "Universal", label2: ["Univer-", "sal"], color: "#4c9f3a", alpha: 0.85},
];
export const INDICATOR = Object.fromEntries(INDICATORS.map(i => [i.id, i]));

// pH → rəng cədvəlləri [pH, hex, ad]
const CABBAGE = [
    [1, "#c4102e", "qırmızı"], [2, "#d61b4f", "qırmızı"], [3, "#df467c", "çəhrayı"], [4, "#c84b9b", "çəhrayı"],
    [5, "#9b4aa8", "bənövşəyi"], [6, "#7c4bb1", "bənövşəyi"], [7, "#5b56b9", "göy-bənövşəyi"], [8, "#3a6fc6", "göy"],
    [9, "#2a8ab6", "göy-yaşıl"], [10, "#239f7a", "yaşıl"], [11, "#47ad3b", "yaşıl"], [12, "#9cc13a", "sarı-yaşıl"],
    [13, "#e0cd28", "sarı"], [14, "#e8cf26", "sarı"],
];
const UNIVERSAL = [
    [0, "#a80f28", "qırmızı"], [1, "#de1a2e", "qırmızı"], [2, "#ec3b26", "qırmızı"], [3, "#f4691f", "narıncı-qırmızı"],
    [4, "#f8921c", "narıncı"], [5, "#fbbd22", "narıncı-sarı"], [6, "#efdc2a", "sarı"], [7, "#7cc242", "yaşıl"],
    [8, "#2ea55a", "yaşıl"], [9, "#1f8e8a", "göy-yaşıl"], [10, "#2563b8", "göy"], [11, "#3b3fa8", "tünd göy"],
    [12, "#5a2e9a", "bənövşəyi"], [13, "#692287", "bənövşəyi"], [14, "#581a72", "tünd bənövşəyi"],
];

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function hex([r, g, b]) {
    return "#" + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
}
export function mixHex(a, b, t) {
    const x = rgb(a), y = rgb(b);
    return hex(x.map((v, i) => v + (y[i] - v) * clamp(t, 0, 1)));
}
function table(tab, pH) {
    const p = clamp(pH, tab[0][0], tab.at(-1)[0]);
    for (let i = 1; i < tab.length; i++) {
        if (p <= tab[i][0]) {
            const [p0, c0, n0] = tab[i - 1], [p1, c1, n1] = tab[i];
            const t = (p - p0) / (p1 - p0);
            return {hex: mixHex(c0, c1, t), name: t < 0.5 ? n0 : n1};
        }
    }
    return {hex: tab.at(-1)[1], name: tab.at(-1)[2]};
}

/** İndikatorun pH-da rəngi: {hex, k (rəng gücü 0..1), name}. */
export function indicatorColor(id, pH) {
    if (id === "cabbage") return {...table(CABBAGE, pH), k: 1};
    if (id === "univ") return {...table(UNIVERSAL, pH), k: 1};
    if (id === "phph") {
        if (pH < 8.2) return {hex: "#ffffff", k: 0, name: "rəngsiz"};
        if (pH < 10) { const t = (pH - 8.2) / 1.8; return {hex: mixHex("#f9a8d4", "#e83e8c", t), k: 0.3 + 0.6 * t, name: "çəhrayı"}; }
        return {hex: mixHex("#e0287f", "#b0105f", clamp((pH - 10) / 3, 0, 1)), k: 1, name: "moruğu"};
    }
    if (id === "mo") {
        if (pH < 3.1) return {hex: "#d8243c", k: 1, name: "qırmızı"};
        if (pH < 4.4) {
            const t = (pH - 3.1) / 1.3;
            return {hex: t < 0.5 ? mixHex("#d8243c", "#f07f22", t * 2) : mixHex("#f07f22", "#f3c12c", t * 2 - 1), k: 1, name: "narıncı"};
        }
        return {hex: "#f3c62e", k: 0.9, name: "sarı"};
    }
    return {hex: "#ffffff", k: 0, name: ""};
}
export const universalHex = pH => table(UNIVERSAL, pH).hex;
export const universalName = pH => table(UNIVERSAL, pH).name;

// ── turşu-əsas tarazlığı ─────────────────────────────────────────────────
// Zəif sistemlər (pKa — ədəbiyyat qiymətləri; z0 — tam protonlaşmış formanın yükü).
const SYS = {
    citric: {pKa: [3.13, 4.76, 6.40], z0: 0},   // limon turşusu
    acetic: {pKa: [4.76], z0: 0},               // sirkə turşusu
    malic: {pKa: [3.40, 5.20], z0: 0},          // alma turşusu
    carb: {pKa: [6.35, 10.33], z0: 0},          // H₂CO₃ / HCO₃⁻ / CO₃²⁻
    milk: {pKa: [6.8], z0: 0},                  // südün fosfat-kazein buferi (sadələşdirilmiş)
    fatty: {pKa: [8.5], z0: 0},                 // sabun: yağ turşusunun misellərdə görünən pKa-sı
    nh4: {pKa: [9.25], z0: 1},                  // NH₄⁺ / NH₃
};
// Protonlaşma entalpiyası, kJ/mol (mənfi — istilik ayrılır). OH⁻ + H⁺ → H₂O: −55,8.
const H_PROT = {H: 0, OH: -55.8, citric: -3, acetic: -0.4, malic: -2, carb: -9.2, milk: -4, fatty: -2, nh4: -52};
const CO2_OUT = 19.4;    // kJ/mol — CO₂-nin məhluldan çıxması (endotermik)
const SYS_KA = Object.fromEntries(Object.entries(SYS).map(([k, v]) => [k, v.pKa.map(p => Math.pow(10, -p))]));
function nbar(k, h) {           // orta deprotonlaşma dərəcəsi
    const ka = SYS_KA[k];
    let t = 1, sum = 1, w = 0;
    for (let i = 0; i < ka.length; i++) { t *= ka[i] / h; sum += t; w += (i + 1) * t; }
    return w / sum;
}
function alpha0(k, h) { const ka = SYS_KA[k]; let t = 1, sum = 1; for (const a of ka) { t *= a / h; sum += t; } return 1 / sum; }
/** Yük balansı: [H⁺] + [Na⁺] − [Cl⁻] − [OH⁻] + Σ T·(z0 − n̄) = 0 → biseksiya ilə [H⁺]. comp — mmol, V — mL. */
export function solveH(comp, V) {
    if (V <= 0) return 1e-7;
    const na = (comp.Na || 0) / V, cl = (comp.Cl || 0) / V, sys = comp.sys || {};
    let lo = -15, hi = 1;
    for (let i = 0; i < 56; i++) {
        const x = (lo + hi) / 2, h = Math.pow(10, x);
        let f = h + na - cl - KW / h;
        for (const k in sys) f += (sys[k] / V) * (SYS[k].z0 - nbar(k, h));
        if (f > 0) hi = x; else lo = x;
    }
    return Math.pow(10, (lo + hi) / 2);
}
const pHof = (comp, V = 1) => -Math.log10(solveH(comp, V));
function calibrate(make, target, lo = -7, hi = 1) {
    const up = pHof(make(Math.pow(10, hi))) > pHof(make(Math.pow(10, lo)));
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; ((pHof(make(Math.pow(10, m))) < target) === up) ? (lo = m) : (hi = m); }
    return make(Math.pow(10, (lo + hi) / 2));
}
// Reaktivin 1 mL-də tərkibi (mmol/mL = mol/L), verilən pH-a kalibrə olunur.
const RECIPE = {
    lemon: v => ({sys: {citric: v}}), vinegar: v => ({sys: {acetic: v}}), apple: v => ({sys: {malic: v}}),
    soda: v => ({sys: {carb: v}}), ammonia: v => ({sys: {nh4: v}}), soap: v => ({Na: v, sys: {fatty: v}}),
    milk: v => ({Na: v, sys: {milk: 0.05}}), bicarb: v => ({Na: v, sys: {carb: 0.1}}),
};
for (const r of REAGENTS) {
    if (r.id === "hcl") r.comp = {Cl: r.conc};
    else if (r.id === "naoh") r.comp = {Na: r.conc};
    else if (r.id === "water") r.comp = {};
    else if (r.id === "milk") r.comp = calibrate(RECIPE.milk, r.pH, -4, -1.31);
    else if (r.id === "bicarb") r.comp = calibrate(RECIPE.bicarb, r.pH, -1.3, -0.7);
    else r.comp = calibrate(RECIPE[r.id], r.pH);
}

// ── sınaq şüşəsi ─────────────────────────────────────────────────────────
export function emptyTube() {
    return {vol: 0, parts: {}, comp: {Na: 0, Cl: 0, sys: {}}, ind: {}, heat: 0, fizz: 0};
}
export function normalizeTube(t) {
    const e = emptyTube();
    if (!t || typeof t !== "object") return e;
    e.vol = clamp(Number(t.vol) || 0, 0, CAP);
    e.comp.Na = Math.max(0, Number(t.comp?.Na) || 0);
    e.comp.Cl = Math.max(0, Number(t.comp?.Cl) || 0);
    for (const [k, v] of Object.entries(t.comp?.sys || {})) if (SYS[k] && v > 0) e.comp.sys[k] = Number(v);
    for (const [k, v] of Object.entries(t.parts || {})) if (REAGENT[k] && v > 0) e.parts[k] = Number(v);
    for (const [k, v] of Object.entries(t.ind || {})) if (INDICATOR[k] && v > 0) e.ind[k] = Number(v);
    if (e.vol <= 0.0005) return emptyTube();
    return e;
}

export function tubePH(t) {
    if (!t || t.vol < 0.0005) return null;
    if (t._pH == null) t._pH = clamp(-Math.log10(solveH(t.comp, t.vol)), 0, 14);
    return t._pH;
}

function scaleComp(c, f) {
    const out = {Na: (c.Na || 0) * f, Cl: (c.Cl || 0) * f, sys: {}};
    for (const k in c.sys || {}) out.sys[k] = c.sys[k] * f;
    return out;
}
function addComp(a, b) {
    a.Na = (a.Na || 0) + (b.Na || 0); a.Cl = (a.Cl || 0) + (b.Cl || 0);
    for (const k in b.sys || {}) a.sys[k] = (a.sys[k] || 0) + b.sys[k];
}
/** Protonların paylanması (mmol): sərbəst H⁺, OH⁻ (mənfi) və hər sistemdə bağlı protonlar. */
function pools(comp, V) {
    const h = solveH(comp, V), out = {H: h * V, OH: -(KW / h) * V};
    for (const k in comp.sys) out[k] = comp.sys[k] * (SYS[k].pKa.length - nbar(k, h));
    return out;
}

/** Reaktivin bir porsiyası (mL). */
export function reagentPortion(id, mL) {
    return {vol: mL, parts: {[id]: mL}, comp: scaleComp(REAGENT[id].comp, mL), ind: {}};
}
/** Şüşədən mL götürür (mənbədən çıxılır). */
export function takePortion(t, mL) {
    const v = Math.min(mL, t.vol), f = t.vol > 0 ? v / t.vol : 0;
    const p = {vol: v, parts: {}, comp: scaleComp(t.comp, f), ind: {}};
    for (const k in t.parts) { p.parts[k] = t.parts[k] * f; t.parts[k] -= p.parts[k]; }
    for (const k in t.ind) { p.ind[k] = t.ind[k] * f; t.ind[k] -= p.ind[k]; }
    t.comp = scaleComp(t.comp, 1 - f); t.vol -= v; t._pH = null;
    if (t.vol < 0.0005) Object.assign(t, emptyTube());
    return p;
}
/** Porsiyanı şüşəyə qatır; qaytarır {neutral (köçən proton, mmol), dT (°C)}. */
export function combine(t, p) {
    const a = t.vol > 0 ? pools(t.comp, t.vol) : {}, b = p.vol > 0 ? pools(p.comp, p.vol) : {};
    t.vol += p.vol;
    addComp(t.comp, p.comp);
    for (const k in p.parts) t.parts[k] = (t.parts[k] || 0) + p.parts[k];
    for (const k in p.ind) t.ind[k] = (t.ind[k] || 0) + p.ind[k];
    const c = pools(t.comp, t.vol);
    let neutral = 0, q = 0;                       // q — ayrılan istilik, J
    for (const k of new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(c)])) {
        const d = (c[k] || 0) - (a[k] || 0) - (b[k] || 0);
        if (d > 0) neutral += d;
        q -= d * 1e-3 * H_PROT[k] * 1000;
    }
    if (neutral < 1e-6) neutral = 0;
    // H₂CO₃ qabarcıq həddini (sadələşdirmə: 0,01 M) keçərsə, artıq CO₂ çıxır: HCO₃⁻ + H⁺ → CO₂↑ + H₂O
    const T = t.comp.sys.carb || 0;
    if (T > 0) {
        const h = solveH(t.comp, t.vol), free = (alpha0("carb", h) * T) / t.vol;
        if (free > 0.01) {
            const lost = (free - 0.01) * t.vol;
            t.comp.sys.carb = T - lost;
            t.fizz = Math.min(3, t.fizz + lost * 25 + 0.6);
            q -= lost * 1e-3 * CO2_OUT * 1000;
        }
    }
    const dT = q / (Math.max(t.vol, 0.1) * 4.18);  // m ≈ V (q), c = 4,18 J/(q·K)
    t.heat += dT;
    t._pH = null;
    return {neutral, dT};
}
export function addIndicator(t, id, drops) {
    t.ind[id] = (t.ind[id] || 0) + drops;
    t.vol += drops * DROP;
    t._pH = null;
}

/** Qarışığın rəngi {r,g,b,a} (0..255, a 0..1); boş şüşə → null. */
export function tubeColor(t, pH = tubePH(t)) {
    if (!t || t.vol < 0.0005) return null;
    let r = 0, g = 0, b = 0, a = 0, w = 0;
    for (const k in t.parts) {
        const R = REAGENT[k], mL = t.parts[k];
        if (!R || mL <= 0) continue;
        const c = rgb(R.color);
        r += c[0] * mL; g += c[1] * mL; b += c[2] * mL; a += R.alpha * mL; w += mL;
    }
    if (w > 0) { r /= w; g /= w; b /= w; a /= w; } else { [r, g, b] = rgb("#d6ecf8"); a = 0.16; }
    let tr = 1, tg = 1, tb = 1, absorb = 0;
    for (const id in t.ind) {
        const drops = t.ind[id];
        if (drops <= 0) continue;
        const c = indicatorColor(id, pH ?? 7);
        const s = clamp((drops * DROP / t.vol) * 26, 0, 0.93) * c.k;
        if (s <= 0) continue;
        const [ir, ig, ib] = rgb(c.hex);
        tr *= 1 - s * (1 - ir / 255); tg *= 1 - s * (1 - ig / 255); tb *= 1 - s * (1 - ib / 255);
        absorb = 1 - (1 - absorb) * (1 - s * 0.86);
    }
    return {r: r * tr, g: g * tg, b: b * tb, a: 1 - (1 - a) * (1 - absorb)};
}
export const css = (c, k = 1) => `rgba(${c.r | 0},${c.g | 0},${c.b | 0},${(c.a * k).toFixed(3)})`;
export function lerpColor(a, b, t) {
    if (!a) return b; if (!b) return a;
    return {r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a + (b.a - a.a) * t};
}

/** Jurnal mətni: «Limon şirəsi 3,0 mL + NaOH 0,1 M 1,2 mL». */
export function contentsText(t, fmt) {
    const parts = Object.entries(t.parts).filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]);
    if (!parts.length) return "—";
    return parts.map(([k, v]) => `${REAGENT[k].formula || REAGENT[k].name} ${fmt(v, 1)} mL`).join(" + ");
}
export function indicatorText(t) {
    const ids = Object.keys(t.ind).filter(k => t.ind[k] > 0.2);
    return ids.length ? ids.map(k => `${INDICATOR[k].short} (${Math.round(t.ind[k])} d.)`).join(", ") : "—";
}
export function colourText(t, pH) {
    const ids = Object.keys(t.ind).filter(k => t.ind[k] > 0.2);
    if (!ids.length) {
        if ((t.parts.milk || 0) / Math.max(t.vol, 0.01) > 0.3) return "ağ (süd)";
        if ((t.parts.apple || 0) + (t.parts.lemon || 0) > t.vol * 0.3) return "sarımtıl";
        return "rəngsiz";
    }
    return ids.map(k => indicatorColor(k, pH).name).join(" / ");
}
