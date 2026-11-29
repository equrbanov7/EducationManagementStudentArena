// Kimya · Reaksiya masası — məlumat cədvəli: ionlar, maddələr, reaktiv rəfi, qablar.
// ΔfH° (kJ/mol, 298 K, sulu ionlar üçün sonsuz durulaşma) — NBS/CRC cədvəlləri.
// Həll olma (mol/L) 20 °C və 100 °C üçün; aralıq temperaturda loqarifmik interpolyasiya.
// Duz = kation + anion; formulu, molyar kütləsi və sulu ΔfH-i ionlardan qurulur — buna görə
// istənilən iki duzun mübadiləsi düzgün tənlik və düzgün istilik effekti ilə hesablanır.

export const ROOM = 20;                 // otaq temperaturu, °C
export const VM20 = 24.06;              // 1 mol qazın həcmi (20 °C, 1 atm), L

export const IONS = {
    H: {q: 1, M: 1.008, dfH: 0},
    Na: {q: 1, M: 22.99, dfH: -240.1},
    K: {q: 1, M: 39.10, dfH: -252.4},
    Ag: {q: 1, M: 107.87, dfH: 105.6},
    Ba: {q: 2, M: 137.33, dfH: -537.6},
    Ca: {q: 2, M: 40.08, dfH: -542.8},
    Mg: {q: 2, M: 24.31, dfH: -466.9},
    Zn: {q: 2, M: 65.38, dfH: -153.9},
    Pb: {q: 2, M: 207.2, dfH: -1.7},
    Mn: {q: 2, M: 54.94, dfH: -220.8},
    Cu: {q: 2, M: 63.55, dfH: 64.8, color: ["#58a9e8", 0.5]},
    Fe2: {q: 2, M: 55.85, dfH: -89.1, sym: "Fe", color: ["#c9e4bd", 0.5]},
    Fe: {q: 3, M: 55.85, dfH: -48.5, color: ["#eeb146", 0.1]},
    Cl: {q: -1, M: 35.45, dfH: -167.2},
    I: {q: -1, M: 126.90, dfH: -55.2},
    NO3: {q: -1, M: 62.00, dfH: -205.0, poly: true},
    SO4: {q: -2, M: 96.06, dfH: -909.3, poly: true},
    OH: {q: -1, M: 17.01, dfH: -230.0, poly: true},
    CO3: {q: -2, M: 60.01, dfH: -677.1, poly: true},
    HCO3: {q: -1, M: 61.02, dfH: -692.0, poly: true},
    CH3COO: {q: -1, M: 59.04, dfH: -486.0, poly: true},
    SCN: {q: -1, M: 58.08, dfH: 76.4, poly: true},
    MnO4: {q: -1, M: 118.94, dfH: -541.4, poly: true, color: ["#a23fb3", 0.004]},
    O: {q: -2, M: 16.00, dfH: 0},
};
export const CATIONS = Object.keys(IONS).filter(k => IONS[k].q > 0);
export const ANIONS = Object.keys(IONS).filter(k => IONS[k].q < 0);
// Metalların aktivlik sırası (soldakı sağdakını duzundan sıxışdırır).
export const ACTIVITY = ["K", "Na", "Ca", "Mg", "Zn", "Fe2", "Pb", "H", "Cu", "Ag"];

/*
 * Az həll olan birləşmələr (kation|anion): s20/s100 — həll olma, mol/L; dfH — bərk halın ΔfH°;
 * bulk — çöküntünün boş qatı (gel kimi hidroksidlər daha çox yer tutur); settle — çökmə vaxtı, s.
 * map — birləşmə dayanıqsızdır, dərhal başqa maddələrə çevrilir (H₂CO₃ → CO₂ + H₂O və s.).
 * complex — həll olan, lakin rəngli kompleks (reaksiyanı «aparan» məhsul).
 */
export const INSOL = {
    "Ag|Cl": {s20: 1.3e-5, s100: 1.5e-4, dfH: -127.0, color: "#f4f4ee", bulk: 14, settle: 5, look: "ağ, pendirvari"},
    "Ag|I": {s20: 1e-8, dfH: -61.8, color: "#efe29a", bulk: 12, settle: 6, look: "açıq sarı"},
    "Ag|O": {s20: 1e-4, dfH: -31.1, color: "#3b2a1f", bulk: 12, settle: 7, look: "tünd qəhvəyi"},
    "Ag|CO3": {s20: 1.2e-4, dfH: -505.8, color: "#ede3b8", bulk: 12, settle: 7, look: "açıq sarı"},
    "Ag|SCN": {s20: 1e-6, dfH: 87.9, color: "#f6f6f6", bulk: 12, settle: 6, look: "ağ"},
    "Ba|SO4": {s20: 1e-5, dfH: -1473.2, color: "#ffffff", bulk: 10, settle: 14, look: "ağ, xırda dənəli"},
    "Ba|CO3": {s20: 7e-5, dfH: -1216.3, color: "#fbfbfb", bulk: 10, settle: 10, look: "ağ"},
    "Pb|I": {s20: 1.64e-3, s100: 8.9e-3, dfH: -175.5, color: "#f6c312", bulk: 10, settle: 7, look: "parlaq sarı", glitter: true, cryst: 0.35},
    "Pb|Cl": {s20: 0.036, s100: 0.12, dfH: -359.4, color: "#f7f7f7", bulk: 10, settle: 6, look: "ağ"},
    "Pb|SO4": {s20: 1.4e-4, dfH: -920.0, color: "#f8f8f8", bulk: 10, settle: 10, look: "ağ"},
    "Pb|OH": {s20: 1e-4, dfH: -515.9, color: "#f3f3f3", bulk: 18, settle: 9, look: "ağ"},
    "Pb|CO3": {s20: 3e-6, dfH: -699.1, color: "#f7f7f7", bulk: 10, settle: 9, look: "ağ"},
    "Cu|OH": {s20: 1e-7, dfH: -449.8, color: "#4b9de0", bulk: 26, settle: 12, look: "göy, lopa-lopa"},
    "Cu|CO3": {s20: 1e-5, dfH: -595.0, color: "#5cb8a1", bulk: 18, settle: 10, look: "yaşılımtıl-göy"},
    "Cu|O": {s20: 1e-9, dfH: -157.3, color: "#1c1c1f", bulk: 8, settle: 6, look: "qara"},
    "Fe|OH": {s20: 1e-9, dfH: -823.0, color: "#9a481d", bulk: 26, settle: 14, look: "qonur (pas rəngli)"},
    "Fe2|OH": {s20: 1e-6, dfH: -569.0, color: "#9db487", bulk: 24, settle: 12, look: "boz-yaşıl"},
    "Fe2|CO3": {s20: 1e-5, dfH: -740.6, color: "#d6dccb", bulk: 14, settle: 10, look: "ağımtıl"},
    "Ca|CO3": {s20: 1.3e-4, dfH: -1207.6, color: "#f1efe8", bulk: 9, settle: 8, look: "ağ"},
    "Ca|SO4": {s20: 0.015, s100: 0.012, dfH: -1434.1, color: "#f6f6f6", bulk: 10, settle: 10, look: "ağ"},
    "Ca|OH": {s20: 0.023, s100: 0.010, dfH: -985.2, color: "#fafafa", bulk: 14, settle: 10, look: "ağ"},
    "Zn|OH": {s20: 1e-5, dfH: -641.9, color: "#f6f6f6", bulk: 22, settle: 12, look: "ağ, gelvari"},
    "Zn|CO3": {s20: 1e-4, dfH: -812.8, color: "#f4f4f4", bulk: 12, settle: 10, look: "ağ"},
    "Mg|OH": {s20: 1.5e-4, dfH: -924.5, color: "#f8f8f8", bulk: 22, settle: 12, look: "ağ, gelvari"},
    "Mg|CO3": {s20: 1.2e-3, dfH: -1095.8, color: "#f8f8f8", bulk: 12, settle: 10, look: "ağ"},
    "Mn|OH": {s20: 2e-5, dfH: -695.4, color: "#efd5ca", bulk: 20, settle: 10, look: "açıq çəhrayı"},
    "Mn|CO3": {s20: 4e-5, dfH: -894.1, color: "#f0dccf", bulk: 12, settle: 10, look: "açıq çəhrayı"},
    "Fe|SCN": {complex: true, dfHadj: -6.8, color: ["#a50d25", 0.01]},
    "H|OH": {map: {H2O: 1}},
    "H|O": {map: {H2O: 1}},
    "H|CO3": {map: {CO2: 1, H2O: 1}},
    "H|HCO3": {map: {CO2: 1, H2O: 1}},
    "Ag|OH": {map: {"Ag2O": 0.5, H2O: 0.5}},
    "Fe|CO3": {map: {"Fe(OH)3": 2, CO2: 3, H2O: -3}},
};

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

/** Duzun formul vahidi: kation sayı x, anion sayı y. */
export function saltCounts(c, a) {
    const qc = IONS[c].q, qa = -IONS[a].q, g = gcd(qc, qa);
    return {x: qa / g, y: qc / g};
}
export function saltFormula(c, a) {
    const {x, y} = saltCounts(c, a);
    const cs = IONS[c].sym || c, as = IONS[a].sym || a;
    if (a === "CH3COO") return y > 1 ? `(CH3COO)${y}${cs}` : `CH3COO${cs}`;
    const an = IONS[a].poly && y > 1 ? `(${as})${y}` : as + (y > 1 ? y : "");
    return cs + (x > 1 ? x : "") + an;
}

// ── maddələr ─────────────────────────────────────────────────────────────
export const SPECIES = {};
const def = (id, o) => (SPECIES[id] = {id, ...o});
export const PAIR = {};   // "kation|anion" → duzun id-si (və ya null, əgər map/xəyali)

def("H2O", {st: "l", M: 18.02, dfH: -285.8});
def("H2O2", {st: "aq", M: 34.01, dfH: -191.2, name: "hidrogen peroksid"});
def("H2SO4c", {st: "l", M: 98.08, dfH: -814.0, f: "H2SO4", name: "qatı sulfat turşusu", rho: 1.84});
def("CO2", {st: "g", M: 44.01, dfH: -393.5, name: "karbon qazı"});
def("H2", {st: "g", M: 2.016, dfH: 0, name: "hidrogen"});
def("O2", {st: "g", M: 32.00, dfH: 0, name: "oksigen"});
def("I2", {st: "aq", M: 253.8, dfH: 22.6, name: "yod", color: ["#cf9434", 0.003]});
def("Php", {st: "aq", M: 318.3, dfH: 0, f: "fenolftalein", name: "indikator", ind: true});
def("Soap", {st: "aq", M: 1, dfH: 0, f: "sabun", name: "səthi aktiv maddə", unit: "mL"});
const METAL = (M, rho, color, look) => ({st: "s", M, dfH: 0, rho, color, metal: true, look});
def("Na", {...METAL(22.99, 0.97, "#c9ccc3", "gümüşü"), name: "natrium", floats: true, shape: 1.2});
def("Zn", {...METAL(65.38, 7.14, "#aeb8bf", "boz qranul"), name: "sink", shape: 1});
def("Mg", {...METAL(24.31, 1.74, "#d3d8dc", "gümüşü lent"), name: "maqnezium", shape: 3});
def("Cu", {...METAL(63.55, 8.96, "#b4602c", "qırmızı-qonur"), name: "mis", shape: 10, bulk: 8, settle: 4});
def("Ag", {...METAL(107.87, 10.5, "#8f969c", "boz kristallar"), name: "gümüş", shape: 10, bulk: 8, settle: 4});
def("Pb", {...METAL(207.2, 11.3, "#6f767e", "boz kristallar"), name: "qurğuşun", shape: 10, bulk: 8, settle: 4});
def("MnO2", {st: "s", M: 86.94, dfH: -520.0, color: "#3a2a1c", bulk: 14, settle: 9, look: "qonur-qara", fixed: true});
def("CuI", {st: "s", M: 190.45, dfH: -67.8, color: "#ebe2d2", bulk: 12, settle: 8, look: "ağımtıl", fixed: true});

for (const c of CATIONS) {
    for (const a of ANIONS) {
        const key = c + "|" + a;
        const ins = INSOL[key];
        if (ins?.map) { PAIR[key] = null; continue; }
        const id = saltFormula(c, a);
        if (SPECIES[id]) { PAIR[key] = id; continue; }
        const {x, y} = saltCounts(c, a);
        const dfHaq = x * IONS[c].dfH + y * IONS[a].dfH + (ins?.dfHadj ?? 0);
        const o = {salt: true, cat: c, an: a, x, y, st: "aq", M: x * IONS[c].M + y * IONS[a].M, dfHaq, dfHs: dfHaq};
        if (a === "O") Object.assign(o, {s20: 1e-9});
        if (ins && !ins.complex) Object.assign(o, ins, {dfHs: ins.dfH, insol: true});
        if (ins?.complex) Object.assign(o, {complex: true, color: ins.color});
        def(id, o);
        PAIR[key] = id;
    }
}
// zəif turşu və bərk halda əlavə olunan suda yaxşı həll olan duzlar
Object.assign(SPECIES.CH3COOH, {dfHaq: -485.8, dfHs: -485.8, weak: true, name: "sirkə turşusu"});
Object.assign(SPECIES.NaHCO3, {s20: 1.14, s100: 2.8, dfHs: -950.8, settle: 4, color: "#ffffff", bulk: 3, dissolve: 0.35, look: "ağ toz", name: "çay sodası"});
Object.assign(SPECIES.Na2CO3, {s20: 2.04, s100: 4.2, dfHs: -1130.7, settle: 4, color: "#ffffff", bulk: 3, dissolve: 0.5, look: "ağ toz", name: "kalsinə olunmuş soda"});
Object.assign(SPECIES.CaCO3, {shape: 1, coarse: true, name: "mərmər"});

export const sp = id => SPECIES[id];
/** Duzun formulu, bərk halı varmı (s20 sonlu)? */
export function solubility(s, T) {
    if (s.metal || s.fixed) return 0;
    if (s.s20 == null) return Infinity;
    const s100 = s.s100 ?? s.s20 * 3;
    return s.s20 * Math.pow(s100 / s.s20, (Math.max(0, Math.min(110, T)) - 20) / 80);
}
export const isPrecip = s => !!(s && (s.metal || s.fixed || (s.s20 != null && s.s20 < 0.05)));

const SUBS = "₀₁₂₃₄₅₆₇₈₉";
/** «Fe2(SO4)3» → «Fe₂(SO₄)₃». */
export function pretty(id) {
    const s = SPECIES[id];
    const f = s?.f || id;
    if (s?.ind || s?.unit) return f;
    return f.replace(/([A-Za-z)])(\d+)/g, (m, a, d) => a + [...d].map(ch => SUBS[ch]).join(""));
}

// ── reaktiv rəfi ─────────────────────────────────────────────────────────
// kind: liquid (tökülür, mL), drops (damcı, 0,05 mL), solid (qaşıq). per — 1 mL / 1 damcı / 1 qaşıq üçün mol.
const L = (id, name, conc, per, o = {}) => ({id, kind: "liquid", name, conc, per, ...o});
export const REAGENTS = [
    L("HCl", "Xlorid turşusu", "2 M", {HCl: 0.002}, {cap: "#b91c1c", hazard: true}),
    L("H2SO4", "Sulfat turşusu (seyreltilmiş)", "1 M", {H2SO4: 0.001}, {cap: "#b91c1c", hazard: true}),
    L("H2SO4c", "Sulfat turşusu (qatı)", "98 %", {H2SO4c: 0.01838}, {cap: "#7f1d1d", hazard: true, ml: 1.0, oily: true}),
    L("CH3COOH", "Sirkə turşusu", "9 %", {CH3COOH: 0.00157}, {cap: "#a16207"}),
    L("NaOH", "Natrium hidroksid", "1 M", {NaOH: 0.001}, {cap: "#1d4ed8", hazard: true}),
    L("H2O2", "Hidrogen peroksid", "30 %", {H2O2: 0.0098}, {cap: "#0f766e", hazard: true, brown: true}),
    L("KI", "Kalium yodid", "0,5 M", {KI: 0.0005}, {cap: "#475569"}),
    L("CuSO4", "Mis(II) sulfat", "0,5 M", {CuSO4: 0.0005}, {cap: "#1e40af"}),
    L("AgNO3", "Gümüş nitrat", "0,1 M", {AgNO3: 0.0001}, {cap: "#334155", brown: true, hazard: true}),
    L("NaCl", "Natrium xlorid", "1 M", {NaCl: 0.001}, {cap: "#64748b"}),
    L("BaCl2", "Barium xlorid", "0,5 M", {BaCl2: 0.0005}, {cap: "#7c2d12", hazard: true}),
    L("Pb(NO3)2", "Qurğuşun(II) nitrat", "0,01 M", {"Pb(NO3)2": 0.00001}, {cap: "#3f3f46", hazard: true}),
    L("FeCl3", "Dəmir(III) xlorid", "0,1 M", {FeCl3: 0.0001}, {cap: "#92400e"}),
    L("KSCN", "Kalium tiosianat", "0,1 M", {KSCN: 0.0001}, {cap: "#9f1239"}),
    L("KMnO4", "Kalium permanqanat", "0,02 M", {KMnO4: 0.00002}, {cap: "#6b21a8", brown: true}),
    L("H2O", "Distillə suyu", "", {}, {wash: true}),
    L("Soap", "Maye sabun", "", {Soap: 1}, {cap: "#16a34a", dropper: false, soap: true}),
    {id: "Php", kind: "drops", name: "Fenolftalein", conc: "1 %", per: {Php: 1.6e-6}, cap: "#be185d"},
    {id: "NaHCO3", kind: "solid", name: "Çay sodası", conc: "1 q", per: {NaHCO3: 0.0119}, grams: 1.0, jar: "#f8fafc", grain: "#ffffff"},
    {id: "Na2CO3", kind: "solid", name: "Natrium karbonat", conc: "1 q", per: {Na2CO3: 0.00943}, grams: 1.0, jar: "#f8fafc", grain: "#fafafa"},
    {id: "CaCO3", kind: "solid", name: "Mərmər qırıntısı", conc: "1 q", per: {CaCO3: 0.00999}, grams: 1.0, jar: "#f1f5f9", grain: "#e7e2d6", chips: true},
    {id: "Zn", kind: "solid", name: "Sink qranulu", conc: "0,65 q", per: {Zn: 0.00994}, grams: 0.65, jar: "#f1f5f9", grain: "#a7b1b9", chips: true},
    {id: "Mg", kind: "solid", name: "Maqnezium lenti", conc: "0,12 q", per: {Mg: 0.00494}, grams: 0.12, jar: "#f1f5f9", grain: "#cfd5da", ribbon: true},
    {id: "Na", kind: "solid", name: "Natrium (yağ altında)", conc: "0,2 q", per: {Na: 0.0087}, grams: 0.2, jar: "#fde68a", grain: "#c9ccc3", oil: true, hazard: true},
];
export const reagent = id => REAGENTS.find(r => r.id === id);
export const formulaOf = r => (r.id === "H2SO4c" ? "H₂SO₄" : r.id === "Php" ? "Fenolft." : r.id === "Soap" ? "Sabun" : pretty(r.id));

// ── qablar ───────────────────────────────────────────────────────────────
// cap — ağzına qədər tutum (mL); nominal — üstündəki yazı; glassC — şüşənin istilik tutumu (J/K);
// kcool — ətrafa istilik vermə əmsalı (W/K); pmax — tıxaclı qabın dözdüyü mütləq təzyiq (atm).
export const VESSELS = [
    {id: "beaker", type: "beaker", name: "Kimyəvi stəkan", short: "Stəkan", cap: 300, nominal: 250, w: 96, h: 128, glassC: 85, kcool: 1.2, pmax: null, home: 205, pourRate: 16},
    {id: "flask", type: "flask", name: "Konusvari kolba", short: "Kolba", cap: 290, nominal: 250, w: 112, h: 158, glassC: 95, kcool: 1.1, pmax: 2.5, home: 322, pourRate: 14},
    {id: "tube1", type: "tube", name: "Sınaq şüşəsi 1", short: "Sınaq 1", cap: 24, nominal: 20, w: 28, h: 150, glassC: 14, kcool: 0.3, pmax: 3.0, home: 428, pourRate: 6},
    {id: "tube2", type: "tube", name: "Sınaq şüşəsi 2", short: "Sınaq 2", cap: 24, nominal: 20, w: 28, h: 150, glassC: 14, kcool: 0.3, pmax: 3.0, home: 474, pourRate: 6},
];
