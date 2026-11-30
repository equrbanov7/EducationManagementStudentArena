// Kimya · Reaksiya konstruktoru — qaydalar: ionlar və yüklər, həllolma cədvəli, metalların aktivlik
// sırası, maddənin sinfi (metal, turşu, əsas, duz, oksid…), adı və görünüşü, məhsulların proqnozu.
// Proqnoz məktəb kursunun qaydalarıdır: metal + turşu, turşu + əsas, turşu + karbonat/sulfit/sulfid,
// duz + duz / duz + qələvi (yalnız çöküntü, qaz və ya zəif elektrolit yaranırsa gedir), metal + duz,
// üzvi maddənin yanması, sadə maddə + O₂ / halogen / S, oksid + su / turşu / qələvi, termiki parçalanma,
// oksidlərin H₂ / CO / C / Al ilə reduksiyası, halogenlərin bir-birini sıxışdırması.
// ΔfH° (kJ/mol, 298 K): sulu ionlar — sonsuz durulaşma; bərk və qaz maddələr — NBS/CRC cədvəlləri.

// açar: [simvol, yük, ad, ΔfH(aq), məhlulun rəngi, rəngin adı]
export const CAT = {
    Li: ["Li", 1, "litium", -278.5], K: ["K", 1, "kalium", -252.4], Na: ["Na", 1, "natrium", -240.1], NH4: ["NH4", 1, "ammonium", -132.5],
    Ag: ["Ag", 1, "gümüş", 105.6], Ba: ["Ba", 2, "barium", -537.6], Sr: ["Sr", 2, "stronsium", -545.8], Ca: ["Ca", 2, "kalsium", -542.8],
    Mg: ["Mg", 2, "maqnezium", -466.9], Zn: ["Zn", 2, "sink", -153.9], Mn: ["Mn", 2, "manqan(II)", -220.8, "#f3dbe4", "çox açıq çəhrayı"],
    Fe2: ["Fe", 2, "dəmir(II)", -89.1, "#b7dcaa", "açıq yaşıl"], Fe3: ["Fe", 3, "dəmir(III)", -48.5, "#dda038", "sarı-qəhvəyi"],
    Cu: ["Cu", 2, "mis(II)", 64.8, "#3d97e6", "mavi"], Ni: ["Ni", 2, "nikel(II)", -54.0, "#55c07a", "yaşıl"],
    Co: ["Co", 2, "kobalt(II)", -58.2, "#e77ba0", "çəhrayı"], Pb: ["Pb", 2, "qurğuşun(II)", -1.7], Hg: ["Hg", 2, "civə(II)", 171.1],
    Sn: ["Sn", 2, "qalay(II)", -8.8], Al: ["Al", 3, "alüminium", -531.0], Cr: ["Cr", 3, "xrom(III)", null, "#4f9d7b", "yaşıl"],
    H: ["H", 1, "hidrogen", 0],
};
// açar: [düstur, |yük|, duzun adı, turşunun adı, ΔfH(aq), rəng, rəngin adı, turşunun «gücü»]
export const AN = {
    Cl: ["Cl", 1, "xlorid", "xlorid turşusu", -167.2, , , 9], Br: ["Br", 1, "bromid", "bromid turşusu", -121.6, , , 9],
    I: ["I", 1, "yodid", "yodid turşusu", -55.2, , , 9], F: ["F", 1, "flüorid", "flüorid turşusu", -332.6, , , 5],
    NO3: ["NO3", 1, "nitrat", "nitrat turşusu", -207.4, , , 9], NO2: ["NO2", 1, "nitrit", "nitrit turşusu", -104.6, , , 4.5],
    SO4: ["SO4", 2, "sulfat", "sulfat turşusu", -909.3, , , 9], SO3: ["SO3", 2, "sulfit", "sulfit turşusu", -635.5, , , 5.5],
    CO3: ["CO3", 2, "karbonat", "karbonat turşusu", -677.1, , , 3], HCO3: ["HCO3", 1, "hidrokarbonat", "", -692.0, , , 3],
    PO4: ["PO4", 3, "fosfat", "fosfat turşusu", -1277.4, , , 6], S: ["S", 2, "sulfid", "hidrogen-sulfid turşusu", 33.1, , , 2],
    SiO3: ["SiO3", 2, "silikat", "silikat turşusu", null, , , 1], OH: ["OH", 1, "hidroksid", "", -230.0],
    CH3COO: ["CH3COO", 1, "asetat", "sirkə turşusu", -486.0, , , 4], MnO4: ["MnO4", 1, "permanqanat", "permanqanat turşusu", -541.4, "#8a1fa8", "bənövşəyi", 9],
    ClO3: ["ClO3", 1, "xlorat", "xlorat turşusu", -104.0, , , 9], CrO4: ["CrO4", 2, "xromat", "xromat turşusu", -881.2, "#f0d21f", "sarı", 6],
    Cr2O7: ["Cr2O7", 2, "dixromat", "dixromat turşusu", -1490.3, "#f08a1c", "narıncı", 9], O: ["O", 2, "oksid", "", null],
};
// Həllolma: n — həll olmur, m — az həll olur (məhsul kimi çökür), x — suda mövcud deyil; qalanları həll olur.
const INSOL = {
    OH: {n: "Mg Al Cr Fe2 Fe3 Ni Co Mn Zn Pb Sn Cu", m: "Ca", x: "Ag Hg"},
    Cl: {n: "Ag", m: "Pb"}, Br: {n: "Ag", m: "Pb"}, I: {n: "Ag Pb Hg", x: "Cu Fe3"}, F: {n: "Ca Ba Mg Sr Pb", m: "Li"},
    SO4: {n: "Ba Sr Pb", m: "Ca Ag"}, SO3: {n: "Ba Sr Ca Mg Zn Mn Fe2 Ni Co Pb Cu Ag Sn", x: "Al Cr Fe3 Hg"},
    CO3: {n: "Ba Sr Ca Mg Zn Mn Fe2 Ni Co Pb Ag Li Cu", x: "Al Cr Fe3 Hg Sn"},
    PO4: {n: "Li Ba Sr Ca Mg Zn Mn Fe2 Fe3 Ni Co Pb Ag Cu Al Cr Hg Sn"}, S: {n: "Zn Mn Fe2 Ni Co Pb Ag Cu Hg Sn", x: "Al Cr Fe3 Mg"},
    SiO3: {n: "Ba Sr Ca Mg Zn Mn Fe2 Ni Co Pb Cu Li H", x: "Al Cr Fe3 Ag Hg Sn NH4"}, CrO4: {n: "Ba Pb Ag Sr"},
};
export const ACTIVITY = ["Li", "K", "Ba", "Sr", "Ca", "Na", "Mg", "Al", "Mn", "Zn", "Cr", "Fe", "Ni", "Sn", "Pb", "H", "Cu", "Hg", "Ag", "Pt", "Au"];
const VERY_ACTIVE = new Set(["Li", "K", "Ba", "Sr", "Ca", "Na"]);
const ION_OF = {Fe: "Fe2", Li: "Li", K: "K", Ba: "Ba", Sr: "Sr", Ca: "Ca", Na: "Na", Mg: "Mg", Al: "Al", Mn: "Mn", Zn: "Zn", Ni: "Ni", Sn: "Sn", Pb: "Pb", Cu: "Cu", Hg: "Hg", Ag: "Ag"};
const METAL = new Set([...ACTIVITY.filter(e => e !== "H"), "Co", "Ti", "W", "Be"]);
const METAL_COLOR = {Cu: "#b8693a", Au: "#e0b63a", Fe: "#8b9199", Pb: "#6f747c", Zn: "#a9b2bd", Mg: "#cdd3da", Al: "#d3d8de", Na: "#d9dde2", K: "#d5d9e0", Li: "#dfe2e6", Ag: "#dfe3e8", Ca: "#cfd2d4", Hg: "#c9cfd8"};
const HALOGEN = ["F", "Cl", "Br", "I"];
const ACID_OXIDE = {C1O2: "CO3", O2S1: "SO3", O3S1: "SO4", O5P2: "PO4", N2O5: "NO3", O2Si1: "SiO3", N2O3: "NO2"};
// Alovun rəngi (alov sınağı): metal atomlarının şüalanma spektri.
export const FLAME = {
    Li: ["#e8203a", "qırmızı"], Na: ["#ffc61a", "sarı"], K: ["#b58cf2", "bənövşəyi"], Ca: ["#ff6a2b", "kərpici-qırmızı"],
    Sr: ["#ff1f3d", "al-qırmızı"], Ba: ["#a6e04c", "sarımtıl-yaşıl"], Cu: ["#2fd18a", "yaşıl"],
};
// Çöküntülərin rəngi: [hex, ad]. Siyahıda olmayanlar — ağ.
const PPT = {
    AgCl: ["#f4f4f0", "ağ kəsmikvari"], AgBr: ["#ece6b8", "açıq sarı"], AgI: ["#e9dc62", "sarı"], PbI2: ["#f2c40c", "qızılı-sarı"],
    PbS: ["#1d1d1f", "qara"], CuS: ["#1b1b1d", "qara"], Ag2S: ["#222224", "qara"], FeS: ["#2a2a2c", "qara"], HgS: ["#1f1f21", "qara"],
    MnS: ["#e8b8a0", "çəhrayımtıl"], "Cu(OH)2": ["#3a8fe0", "mavi"], "Fe(OH)3": ["#96481c", "qonur (pas rəngli)"],
    "Fe(OH)2": ["#8fa88a", "bozumtul-yaşıl"], "Ni(OH)2": ["#7fcf8f", "açıq yaşıl"], "Co(OH)2": ["#e59ab0", "çəhrayı"],
    "Cr(OH)3": ["#6f9d8b", "boz-yaşıl"], Ag2CrO4: ["#9c2f1e", "kərpici-qırmızı"], BaCrO4: ["#efd74a", "sarı"], PbCrO4: ["#f2c230", "sarı"],
    Ag3PO4: ["#e9d95a", "sarı"], CuCO3: ["#6fbf9b", "yaşılımtıl-mavi"], Ag2O: ["#4a3b2e", "tünd qonur"], HgO: ["#e0902a", "sarı"],
    HgI2: ["#e2452a", "narıncı-qırmızı"], "Cu3(PO4)2": ["#5fb7c9", "mavi"], H2SiO3: ["#e3e8ec", "həlməşik (gel)"], S: ["#ecd768", "açıq sarı (bulanıq)"],
    Cu: ["#b8693a", "qırmızı mis"], Ag: ["#e6e9ee", "parlaq gümüş"], "Al(OH)3": ["#eef0f2", "ağ həlməşik"],
    I2: ["#4a2a1c", "tünd-qonur yod"], Fe: ["#6f747c", "boz dəmir"], Pb: ["#5f646c", "boz qurğuşun"], Zn: ["#9aa3ad", "boz sink"], Hg: ["#c9cfd8", "gümüşü civə"],
    CuO: ["#1f1f22", "qara"], MnO2: ["#2c2622", "tünd-qonur"], Sn: ["#aab0b8", "boz qalay"], Ni: ["#9aa0a6", "boz nikel"],
};
// Molekulyar və xüsusi maddələr: düstur → [hal (s/l/g/aq), rəng, ad, ΔfH].
const LOOK = {
    H2: ["g", null, "hidrogen", 0], O2: ["g", null, "oksigen", 0], N2: ["g", null, "azot", 0], Cl2: ["g", "#c5d64a", "xlor", 0],
    F2: ["g", "#e3e89a", "flüor", 0], Br2: ["l", "#8a2a12", "brom", 0], I2: ["s", "#3d2352", "yod", 0], S: ["s", "#ecd13a", "kükürd", 0],
    P: ["s", "#a43b2a", "qırmızı fosfor", 0], C: ["s", "#26272b", "karbon (kömür)", 0], Si: ["s", "#6d7480", "silisium", 0],
    H2O: ["l", null, "su", -285.8], H2O2: ["l", null, "hidrogen-peroksid", -187.8], CO2: ["g", null, "karbon qazı", -393.5],
    CO: ["g", null, "dəm qazı", -110.5], SO2: ["g", null, "kükürd qazı", -296.8], SO3: ["l", null, "kükürd(VI) oksid", -395.7],
    NO: ["g", null, "azot(II) oksid", 91.3], NO2: ["g", "#a8571d", "azot(IV) oksid", 33.2], N2O: ["g", null, "azot(I) oksid", 81.6],
    NH3: ["g", null, "ammonyak", -45.9], H2S: ["g", null, "hidrogen-sulfid", -20.6], CH4: ["g", null, "metan", -74.6],
    C2H6: ["g", null, "etan", -84.0], C3H8: ["g", null, "propan", -103.8], C4H10: ["g", null, "butan", -125.7], C2H4: ["g", null, "etilen", 52.4],
    C2H2: ["g", null, "asetilen", 227.4], C2H5OH: ["l", null, "etanol (etil spirti)", -277.6], CH3OH: ["l", null, "metanol", -239.2],
    C6H6: ["l", null, "benzol", 49.1], C6H12O6: ["s", "#f7f7f2", "qlükoza", -1273.3], C12H22O11: ["s", "#fbfbf6", "saxaroza (şəkər)", -2226.1],
    CuO: ["s", "#1f1f22", "mis(II) oksid", -157.3], Cu2O: ["s", "#b0432a", "mis(I) oksid", -168.6], Fe2O3: ["s", "#8c3a22", "dəmir(III) oksid", -824.2],
    Fe3O4: ["s", "#232326", "dəmir yanığı", -1118.4], FeO: ["s", "#2b2b2e", "dəmir(II) oksid", -272.0], MgO: ["s", "#f6f6f2", "maqnezium oksid", -601.6],
    CaO: ["s", "#f2f1ea", "kalsium oksid (sönməmiş əhəng)", -634.9], Al2O3: ["s", "#efefef", "alüminium oksid", -1675.7], ZnO: ["s", "#f4f4f0", "sink oksid", -350.5],
    MnO2: ["s", "#2c2622", "manqan(IV) oksid", -520.0], Cr2O3: ["s", "#3f7d3a", "xrom(III) oksid", -1139.7], HgO: ["s", "#d8642a", "civə(II) oksid", -90.8],
    PbO: ["s", "#e4b53a", "qurğuşun(II) oksid", -219.0], P2O5: ["s", "#f7f7f7", "fosfor(V) oksid", -1492.0], SiO2: ["s", "#e9e6dc", "silisium(IV) oksid (qum)", -910.7],
    Na2O2: ["s", "#f1ecc8", "natrium-peroksid", -510.9], KO2: ["s", "#f0d85a", "kalium-superoksid", -284.9], Na2O: ["s", "#f4f4f0", "natrium oksid", -414.2],
    K2O: ["s", "#f1f1ea", "kalium oksid", -361.5], Li2O: ["s", "#f4f4f0", "litium oksid", -597.9], BaO: ["s", "#f2f2ec", "barium oksid", -548.0],
    Ag2O: ["s", "#4a3b2e", "gümüş(I) oksid", -31.1], NiO: ["s", "#5c6b55", "nikel(II) oksid", -239.7], SnO2: ["s", "#f0f0ec", "qalay(IV) oksid", -577.6],
    SrO: ["s", "#f2f2ec", "stronsium oksid", -592.0], N2O5: ["s", "#f6f6f6", "azot(V) oksid", -43.1],
    "(NH4)2Cr2O7": ["s", "#f07f1c", "ammonium dixromat"], K2MnO4: ["s", "#2f6b3f", "kalium manqanat"], CaC2: ["s", "#7b7f86", "kalsium karbid"],
    "Fe(SCN)3": ["aq", "#a1121a", "dəmir(III) tiosianat"], KSCN: ["aq", null, "kalium tiosianat"], Na2S2O3: ["aq", null, "natrium tiosulfat"],
    NaClO: ["aq", null, "natrium hipoxlorit"], HClO: ["aq", null, "hipoxlorit turşusu"], "Cu2(OH)2CO3": ["s", "#4f9d6a", "malaxit (əsasi mis karbonat)"],
    AlI3: ["s", "#efe9d8", "alüminium yodid"], ZnS: ["s", "#f1f1ec", "sink sulfid", -206.0], FeS: ["s", "#2a2a2c", "dəmir(II) sulfid", -100.0],
    NaHCO3: ["s", "#fbfbfb", "natrium hidrokarbonat (çay sodası)"], CaCO3: ["s", "#f3f2ec", "kalsium karbonat (mərmər, təbaşir)", -1206.9],
    KClO3: ["s", "#fafafa", "kalium xlorat (Bertole duzu)"], NH4Cl: ["s", "#fafafa", "ammonium xlorid (naşatır)"], KMnO4: ["aq", "#8a1fa8", "kalium permanqanat"],
    NaCl: ["aq", null, "natrium xlorid (xörək duzu)"], Na2CO3: ["aq", null, "natrium karbonat (soda)"], "Ca(OH)2": ["aq", null, "kalsium hidroksid (əhəng suyu)"],
};
// Həll olmayan bərk maddələrin ΔfH-i (çöküntülər).
const DFH_SOLID = {
    AgCl: -127.0, AgBr: -100.4, AgI: -61.8, BaSO4: -1473.2, MgCO3: -1095.8, BaCO3: -1213.0, PbI2: -175.5, PbCl2: -359.4, PbSO4: -920.0,
    "Cu(OH)2": -449.8, "Fe(OH)3": -823.0, "Fe(OH)2": -569.0, "Mg(OH)2": -924.5, "Al(OH)3": -1276.0, "Zn(OH)2": -641.9, CuS: -53.1, PbS: -100.4,
    Ag2S: -32.6, CaSO4: -1434.5, "Ca3(PO4)2": -4120.8,
};

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a || 1; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

export function createRules(chem) {
    const akey = atoms => Object.keys(atoms).sort().map(k => k + atoms[k]).join("");
    const parse = s => chem.parseFormula(s);
    const elName = sym => chem.ELEMENTS[sym]?.[1] || sym;
    const solub = (ck, ak) => {
        const row = INSOL[ak];
        if (!row) return "s";
        for (const k of ["n", "m", "x"]) if (row[k]?.split(" ").includes(ck)) return k;
        return "s";
    };
    function compose(ck, ak) {
        const [cs, cq] = CAT[ck], [as, aq] = AN[ak];
        if (ck === "H" && ak === "OH") return "H2O";
        const g = gcd(cq, aq), a = aq / g, b = cq / g;
        const poly = s => /[A-Z].*[A-Z]|\d/.test(s);
        const part = (s, n) => (n === 1 ? s : poly(s) ? `(${s})${n}` : s + n);
        if (ak === "CH3COO") return ck === "H" ? "CH3COOH" : b === 1 ? "CH3COO" + cs : `(CH3COO)${b}${cs}`;
        return part(cs, a) + part(as, b);
    }
    // Atom tərkibindən ion cütünü tapmaq üçün indeks.
    const SALTS = new Map();
    for (const ck of Object.keys(CAT)) for (const ak of Object.keys(AN)) {
        if ((ck === "H" && (ak === "OH" || ak === "HCO3" || ak === "O"))) continue;
        const formula = compose(ck, ak), f = parse(formula), g = gcd(CAT[ck][1], AN[ak][1]);
        if (f.ok && !SALTS.has(akey(f.atoms))) SALTS.set(akey(f.atoms), {c: ck, a: ak, nc: AN[ak][1] / g, na: CAT[ck][1] / g, formula});
    }
    const LOOKKEY = new Map();
    for (const [formula, v] of Object.entries(LOOK)) { const f = parse(formula); if (f.ok) LOOKKEY.set(akey(f.atoms), v); }
    const look = f => LOOKKEY.get(akey(f.atoms));

    function classify(f) {
        const els = Object.keys(f.atoms), key = akey(f.atoms);
        if (els.length === 1) return METAL.has(els[0]) ? {kind: "metal", el: els[0]} : {kind: "nonmetal", el: els[0]};
        if (key === "H2O1") return {kind: "water"};
        const ion = SALTS.get(key);
        if (ion) {
            if (ion.a === "O") return {kind: "oxide", ox: ["Al", "Zn", "Cr"].includes(ion.c) ? "amph" : "basic", el: CAT[ion.c][0], ...ion};
            return {kind: ion.c === "H" ? "acid" : ion.a === "OH" ? "base" : "salt", ...ion, sol: solub(ion.c, ion.a)};
        }
        if (els.length === 2 && f.atoms.O && !f.atoms.H) {
            const el = els.find(e => e !== "O");
            if (METAL.has(el)) return {kind: "oxide", ox: "other", el};
            return {kind: "oxide", ox: ACID_OXIDE[key] ? "acidic" : "neutral", el, acid: ACID_OXIDE[key]};
        }
        if (f.atoms.C && f.atoms.H && els.every(e => e === "C" || e === "H" || e === "O")) return {kind: "organic"};
        return {kind: "other"};
    }
    /** Görünüş: hal (s/l/g/aq), rəng, forma. asProduct — az həll olan maddə çöküntü sayılır. */
    function appearance(f, asProduct = false) {
        const c = classify(f), lk = look(f);
        const ppt = PPT[f.source];
        if (c.kind === "metal") return {st: f.source === "Hg" ? "l" : "s", color: METAL_COLOR[c.el] || "#b9c0c8", form: "metal"};
        if (lk && !(asProduct && c.sol && c.sol !== "s")) return {st: lk[0], color: lk[1] || (lk[0] === "s" ? "#f4f4f0" : null), form: lk[0] === "s" ? "powder" : lk[0] === "g" ? "gas" : "liquid"};
        if (c.kind === "acid" || c.kind === "base" || c.kind === "salt") {
            const solid = c.sol === "n" || c.sol === "x" || (asProduct && c.sol === "m");
            if (solid) return {st: "s", color: ppt?.[0] || "#f3f3ee", form: "powder", colorName: ppt?.[1] || "ağ"};
            const col = CAT[c.c][4] ? CAT[c.c] : AN[c.a][5] ? [, , , , AN[c.a][5], AN[c.a][6]] : null;
            return {st: "aq", color: col?.[4] || null, colorName: col?.[5] || "rəngsiz", form: "liquid"};
        }
        if (c.kind === "oxide") return {st: "s", color: "#f1f1ec", form: "powder"};
        if (c.kind === "organic" || c.kind === "water") return {st: "l", color: null, form: "liquid"};
        return {st: lk?.[0] || "s", color: lk?.[1] || "#eeeeea", form: "powder"};
    }
    const pptColor = f => {
        if (PPT[f.source]) return PPT[f.source];
        const a = appearance(f, true), col = a.color || "#f3f3ee", dark = col.length === 7 && parseInt(col.slice(1, 3), 16) + parseInt(col.slice(3, 5), 16) + parseInt(col.slice(5, 7), 16) < 330;
        return [col, a.colorName || (dark ? "tünd" : "ağ")];
    };

    function nameOf(f) {
        const lk = look(f), c = classify(f);
        if (lk) return lk[2];
        if (c.kind === "metal" || c.kind === "nonmetal") return elName(c.el);
        if (c.kind === "water") return "su";
        if (c.kind === "acid") return AN[c.a][3] || f.text;
        if (c.kind === "base" || c.kind === "salt" || (c.kind === "oxide" && c.c)) return `${CAT[c.c][2]} ${AN[c.a][2]}`;
        return f.text;
    }
    /** ΔH = Σ(məhsul) − Σ(reagent); cədvəldə olmayan maddə varsa — null. */
    function dfH(f, asProduct) {
        const lk = look(f), c = classify(f);
        if (c.kind === "metal" || (c.kind === "nonmetal" && lk?.[3] === 0)) return 0;
        if (lk?.[3] != null) return lk[3];
        if (c.kind === "acid" || c.kind === "base" || c.kind === "salt") {
            const solid = c.sol === "n" || c.sol === "x" || (asProduct && c.sol === "m");
            if (solid || (lk && lk[0] === "s" && lk[3] != null)) return DFH_SOLID[f.source] ?? lk?.[3] ?? null;
            const hc = CAT[c.c][3], ha = AN[c.a][4];
            return hc == null || ha == null ? null : c.nc * hc + c.na * ha;
        }
        return lk?.[3] ?? null;
    }
    function enthalpy(left, right, coefs) {
        let sum = 0;
        for (const [i, f] of [...left, ...right].entries()) {
            const h = dfH(f, i >= left.length);
            if (h == null) return null;
            sum += h * coefs[i] * (i < left.length ? -1 : 1);
        }
        return sum;
    }

    // ── proqnoz ─────────────────────────────────────────────────────────────
    const rank = sym => ACTIVITY.indexOf(sym);
    const Name = f => cap(nameOf(f));
    const ions = c => `${chem.formulaText(CAT[c.c][0] + "^" + (CAT[c.c][1] > 1 ? CAT[c.c][1] : "") + "+")}, ${chem.formulaText(AN[c.a][0] + "^" + (AN[c.a][1] > 1 ? AN[c.a][1] : "") + "-")}`;
    const NO_IONS = "Reaksiya getmir: çöküntü, qaz və ya su əmələ gəlmir — bütün ionlar məhlulda qalır";
    const out = (products, type, why, extra) => ({products, type, why, ...extra});

    function metalAcid(m, a, fm) {
        if (a.a === "NO3") return {ask: "Nitrat turşusu metallarla hidrogen ayırmır — məhsullar turşunun qatılığından asılıdır (NO₂, NO, N₂O…). Məhsulları da yazın."};
        if (rank(m.el) > rank("H")) return {none: `${Name(fm)} aktivlik sırasında hidrogendən sonra gəlir, ona görə turşudan hidrogeni sıxışdırıb çıxara bilmir.`};
        if (!ION_OF[m.el]) return null;
        return out([compose(ION_OF[m.el], a.a), "H2"], "sub", `Metal + turşu → duz + hidrogen: ${nameOf(fm)} aktivlik sırasında hidrogendən əvvəl gəlir.`);
    }
    function acidSalt(a, s, fa, fs) {
        if (a.a === s.a) return {none: "Turşu və duzun anionu eynidir — yeni maddə əmələ gəlmir."};
        const strong = AN[a.a][7] > (AN[s.a][7] ?? 0), newSalt = compose(s.c, a.a), ns = solub(s.c, a.a);
        if (ns === "x") return null;
        if (strong && (s.a === "CO3" || s.a === "HCO3")) return out([newSalt, "CO2", "H2O"], "exch", "Daha güclü turşu karbonat turşusunu duzundan sıxışdırır; H₂CO₃ davamsızdır və dərhal CO₂ ilə suya parçalanır.");
        if (strong && s.a === "SO3") return out([newSalt, "SO2", "H2O"], "exch", "Daha güclü turşu sulfit turşusunu duzundan sıxışdırır; H₂SO₃ SO₂ ilə suya parçalanır.");
        if (strong && s.a === "S") {
            if (["Cu", "Pb", "Ag", "Hg"].includes(s.c)) return {none: `${Name(fs)} o qədər az həll olur ki, duru turşularla reaksiyaya girmir.`};
            return out([newSalt, "H2S"], "exch", "Güclü turşu zəif hidrogen-sulfid turşusunu duzundan sıxışdırır (H₂S qazı ayrılır).");
        }
        if (s.sol === "n") return {none: `${Name(fs)} suda həll olmur və bu turşu onu həll etmir.`};
        const newAcid = compose("H", s.a);
        if ((ns === "n" || ns === "m") && AN[a.a][7] < (AN[s.a][7] ?? 0) && !(a.a === "S" && ["Cu", "Pb", "Ag", "Hg", "Sn"].includes(s.c))) return {none: `Zəif turşu güclü turşunu duzundan sıxışdıra bilmir: ${chem.formulaText(newSalt)} əmələ gələn güclü turşuda həll olardı.`};
        if (ns === "n" || ns === "m") return out([newSalt, newAcid], "exch", `Mübadilə gedir, çünki ${chem.formulaText(newSalt)} çöküntüsü əmələ gəlir.`);
        if (strong && s.a === "SiO3") return out([newSalt, "H2SiO3"], "exch", "Silikat turşusu suda həll olmur — həlməşik çöküntü kimi ayrılır.");
        if (strong && (s.a === "CH3COO" || s.a === "PO4" || s.a === "F")) return out([newSalt, newAcid], "exch", "Güclü turşu daha zəif turşunu duzundan sıxışdırıb çıxarır (zəif elektrolit əmələ gəlir).");
        return {none: `${NO_IONS} (${ions({c: "H", a: a.a})}, ${ions(s)}).`};
    }
    function saltSalt(s1, s2, f1, f2) {
        for (const [s, f] of [[s1, f1], [s2, f2]]) if (s.sol === "n") return {none: `${Name(f)} suda həll olmur, ona görə məhlulda ion mübadiləsi getmir.`};
        if (s1.c === s2.c || s1.a === s2.a) return {none: "Duzların ortaq ionu var — mübadilədən yeni maddə alınmır."};
        const a = solub(s1.c, s2.a), b = solub(s2.c, s1.a);
        if (a === "x" || b === "x") return {ask: "Mübadilə məhsullarından biri suda mövcud deyil (tam hidroliz olunur). Məhsulları da yazın."};
        const p = [compose(s1.c, s2.a), compose(s2.c, s1.a)];
        const ppt = a !== "s" ? p[0] : b !== "s" ? p[1] : null;
        if (!ppt) return {none: `${NO_IONS} (${ions(s1)}, ${ions(s2)}).`};
        return out(p, "exch", `Mübadilə reaksiyası gedir, çünki ${chem.formulaText(ppt)} suda həll olmur və çökür.`);
    }
    function saltBase(s, b, fs, fb) {
        if (b.sol === "n") return {none: `${Name(fb)} suda həll olmur, ona görə duz məhlulu ilə reaksiyaya girmir.`};
        if (s.sol === "n") return {none: `${Name(fs)} suda həll olmur, ona görə qələvi ilə mübadilə getmir.`};
        if (s.c === b.c) return {none: "Duz və əsasın kationu eynidir — yeni maddə əmələ gəlmir."};
        const newSalt = compose(b.c, s.a);
        if (s.c === "NH4") return out([newSalt, "NH3", "H2O"], "exch", "Qələvi ammonium duzundan ammonyakı sıxışdırıb çıxarır (NH₄OH → NH₃↑ + H₂O).");
        const nb = solub(s.c, "OH"), ns = solub(b.c, s.a);
        if (nb === "x") return out([s.c === "Ag" ? "Ag2O" : "HgO", newSalt, "H2O"], "exch", "Bu metalın hidroksidi davamsızdır — dərhal oksidə və suya parçalanır.");
        if (nb !== "s" || ns !== "s") return out([compose(s.c, "OH"), newSalt], "exch", `Mübadilə gedir, çünki ${chem.formulaText(nb !== "s" ? compose(s.c, "OH") : newSalt)} çöküntüsü əmələ gəlir.`);
        return {none: `${NO_IONS} (${ions(s)}, ${ions(b)}).`};
    }
    function metalSalt(m, s, fm, fs) {
        if (s.sol === "n") return {none: `${Name(fs)} suda həll olmur, ona görə metal onunla məhlulda reaksiyaya girmir.`};
        if (VERY_ACTIVE.has(m.el)) return {none: `${Name(fm)} çox aktivdir: duz məhlulunda ilk növbədə su ilə reaksiyaya girir, ona görə metalı duzundan sıxışdırmaq üçün işlədilmir.`};
        const other = CAT[s.c][0];
        if (s.c === "NH4" || !ION_OF[m.el] || rank(other) < 0) return null;
        if (s.c === "Fe3" && m.el === "Fe") return out([compose("Fe2", s.a)], "comb", "Dəmir dəmir(III) duzunu dəmir(II) duzuna reduksiya edir.");
        if (s.c === "Fe3" && m.el === "Cu") return out([compose("Cu", s.a), compose("Fe2", s.a)], "redox", "Mis dəmir(III) ionunu dəmir(II)-yə reduksiya edir (lövhələrin aşındırılması).");
        if (m.el === other) return {none: "Metal öz duzunun məhlulu ilə reaksiyaya girmir."};
        if (rank(m.el) > rank(other)) return {none: `Aktivlik sırasında ${nameOf(fm)} ${elName(other)} metalından sonra gəlir (daha az aktivdir), ona görə onu duzundan sıxışdıra bilmir.`};
        const ns = compose(ION_OF[m.el], s.a);
        if (solub(ION_OF[m.el], s.a) === "x") return null;
        return out([ns, other], "sub", `Daha aktiv metal (${nameOf(fm)}) az aktiv metalı (${elName(other)}) duzunun məhlulundan sıxışdırıb çıxarır.`);
    }
    const OXIDE_OF = {Li: "Li2O", Ca: "CaO", Ba: "BaO", Sr: "SrO", Mg: "MgO", Al: "Al2O3", Zn: "ZnO", Cu: "CuO", Pb: "PbO", Sn: "SnO2", Ni: "NiO", Hg: "HgO", Cr: "Cr2O3", C: "CO2", S: "SO2", P: "P2O5", Si: "SiO2"};
    function withOxygen(x, fx) {
        if (x.kind === "organic") return out(["CO2", "H2O"], "burn", "Üzvi maddə oksigendə yanır: karbon CO₂-yə, hidrogen H₂O-ya çevrilir.");
        if (x.kind !== "metal" && x.kind !== "nonmetal") return null;
        if (["Ag", "Au", "Pt"].includes(x.el)) return {none: `${Name(fx)} nəcib metaldır — oksigenlə birbaşa reaksiyaya girmir.`};
        if (HALOGEN.includes(x.el)) return {none: "Halogenlər oksigenlə birbaşa reaksiyaya girmir."};
        const ox = OXIDE_OF[x.el];
        return ox ? out([ox], "comb", x.kind === "metal" ? "Metal + oksigen → metal oksidi." : "Qeyri-metal + oksigen → turşu oksidi.", {cond: "t°"}) : null;
    }
    function metalNonmetal(m, n, fm) {
        const ak = {F: "F", Cl: "Cl", Br: "Br", I: "I", S: "S"}[n.el];
        if (!ak) return null;
        if (["Au", "Pt"].includes(m.el) && n.el !== "Cl") return {none: `${Name(fm)} nəcib metaldır — bu qeyri-metalla reaksiyaya girmir.`};
        const ck = m.el === "Fe" ? (["F", "Cl", "Br"].includes(n.el) ? "Fe3" : "Fe2") : ION_OF[m.el];
        if (!ck) return null;
        return out([compose(ck, ak)], "comb", "Metal + qeyri-metal → binar birləşmə (duz).", {cond: "t°"});
    }
    function metalWater(m, fm) {
        if (VERY_ACTIVE.has(m.el)) return out([compose(ION_OF[m.el], "OH"), "H2"], "sub", "Aktiv metal sudan hidrogeni sıxışdırır və qələvi əmələ gətirir.");
        if (m.el === "Mg") return out(["Mg(OH)2", "H2"], "sub", "Maqnezium yalnız isti su ilə yavaş reaksiyaya girir.", {cond: "t°"});
        if (rank(m.el) > rank("H")) return {none: `${Name(fm)} aktivlik sırasında hidrogendən sonra gəlir — su ilə reaksiyaya girmir.`};
        return {none: `${Name(fm)} adi şəraitdə su ilə reaksiyaya girmir (yalnız közərdilmiş halda su buxarı ilə).`};
    }
    function oxidePair(o, x, fo, fx) {
        if (x.kind === "water") {
            if (o.ox === "acidic") return o.acid === "SiO3" ? {none: "Silisium(IV) oksid (qum) suda həll olmur və su ilə reaksiyaya girmir."} : out([compose("H", o.acid)], "comb", "Turşu oksidi + su → turşu.");
            if (o.c && o.ox === "basic") return solub(o.c, "OH") === "n" ? {none: `${Name(fo)} su ilə reaksiyaya girmir, çünki ona uyğun əsas suda həll olmur.`} : out([compose(o.c, "OH")], "comb", "Əsasi oksid + su → qələvi.");
            return o.c ? {none: `${Name(fo)} su ilə reaksiyaya girmir.`} : null;
        }
        if (x.kind === "acid" && o.c) return out([compose(o.c, x.a), "H2O"], "exch", "Əsasi (amfoter) oksid + turşu → duz + su.");
        if (x.kind === "base" && o.ox === "acidic") return x.sol === "n" ? {none: `${Name(fx)} suda həll olmur — turşu oksidi ilə reaksiyaya girmir.`} : out([compose(x.c, o.acid), "H2O"], "exch", "Turşu oksidi + qələvi → duz + su.", o.acid === "SiO3" ? {cond: "t°"} : {});
        if (x.kind === "oxide" && o.ox === "basic" && x.ox === "acidic" && VERY_ACTIVE.has(o.el)) return out([compose(o.c, x.acid)], "comb", "Əsasi oksid + turşu oksidi → duz.", {cond: "t°"});
        const reducible = o.el && rank(o.el) > rank("Al");
        const red = fx.source === "H2" ? "H2O" : fx.source === "C" || fx.source === "CO" ? "CO2" : null;
        if (red && rank(o.el) >= 0) {
            if (!reducible || rank(o.el) < rank(red === "H2O" ? "Fe" : "Zn")) return {none: `${Name(fo)} bu reduksiyaedici ilə metala reduksiya olunmur — metal bunun üçün həddən artıq aktivdir.`};
            return out([o.el, red], fx.source === "CO" ? "redox" : "sub", "Reduksiyaedici (H₂, C, CO) metalı oksidindən reduksiya edir.", {cond: "t°"});
        }
        if (x.kind === "metal" && (x.el === "Al" || x.el === "Mg") && reducible) return out([x.el === "Al" ? "Al2O3" : "MgO", o.el], "sub", "Metallotermiya: aktiv metal az aktiv metalı oksidindən reduksiya edir və çox istilik ayrılır.", {cond: "t°"});
        return null;
    }
    function halogens(n, s) {
        const i = HALOGEN.indexOf(n.el), j = HALOGEN.indexOf(s.a);
        if (i < 1 || j < 0 || s.sol === "n") return null;
        if (i >= j) return {none: `${cap(elName(n.el))} ${elName(s.a)}dan zəif oksidləşdiricidir (və ya eyni halogendir) — onu duzundan sıxışdıra bilmir.`};
        return out([compose(s.c, n.el), s.a + "2"], "sub", "Daha aktiv halogen az aktiv halogeni duzunun məhlulundan sıxışdırıb çıxarır.");
    }
    function decompose(f, c) {
        const need = {cond: "t°"};
        if (c.kind === "base") return c.c === "NH4" ? out(["NH3", "H2O"], "decomp", "Ammonyak məhlulu qızdırıldıqda ammonyak uçur.", need) : c.sol === "s" ? {none: `${Name(f)} qələvidir — qızdırıldıqda parçalanmır.`} : out([compose(c.c, "O"), "H2O"], "decomp", "Həll olmayan əsas qızdırıldıqda oksidə və suya parçalanır.", need);
        if (c.kind === "acid") return {CO3: out(["CO2", "H2O"], "decomp", "Karbonat turşusu davamsızdır."), SO3: out(["SO2", "H2O"], "decomp", "Sulfit turşusu davamsızdır."), SiO3: out(["SiO2", "H2O"], "decomp", "", need)}[c.a] || null;
        if (c.kind !== "salt") return null;
        const alkali = ["K", "Na", "Li"].includes(c.c);
        if (c.a === "CO3") return alkali ? {none: `${Name(f)} qızdırıldıqda parçalanmır (qələvi metalların karbonatları davamlıdır).`} : c.c === "NH4" ? out(["NH3", "CO2", "H2O"], "decomp", "", need) : out([compose(c.c, "O"), "CO2"], "decomp", "Karbonat qızdırıldıqda metal oksidinə və CO₂-yə parçalanır.", need);
        if (c.a === "HCO3") return out([compose(c.c, "CO3"), "CO2", "H2O"], "decomp", "Hidrokarbonat qızdırıldıqda karbonata, CO₂-yə və suya parçalanır.", need);
        if (c.a === "NO3" && c.c !== "NH4") {
            if (["K", "Na", "Li", "Ca", "Ba", "Sr"].includes(c.c)) return out([compose(c.c, "NO2"), "O2"], "decomp", "Aktiv metalın nitratı nitritə və oksigenə parçalanır.", need);
            if (c.c === "Ag" || c.c === "Hg") return out([CAT[c.c][0], "NO2", "O2"], "decomp", "Az aktiv metalın nitratı metala, NO₂-yə və oksigenə parçalanır.", need);
            return out([compose(c.c, "O"), "NO2", "O2"], "decomp", "Orta aktivlikli metalın nitratı oksidə, NO₂-yə və oksigenə parçalanır.", need);
        }
        return null;
    }

    /** Reagentlərdən məhsullar. → {products, type, why, cond} | {none: səbəb} | {ask: izah} | null */
    function predict(left) {
        const c = left.map(classify);
        if (left.length === 1) return decompose(left[0], c[0]);
        if (left.length !== 2) return null;
        const try2 = (test, fn) => {
            let r;
            if (test(c[0], c[1], left[0], left[1])) r = fn(c[0], c[1], left[0], left[1]) ?? null;
            if (r == null && test(c[1], c[0], left[1], left[0])) r = fn(c[1], c[0], left[1], left[0]) ?? r ?? null;
            return r;
        };
        const k = (a, b) => (x, y) => x.kind === a && y.kind === b;
        const rules = [
            [k("metal", "acid"), metalAcid],
            [k("acid", "base"), (a, b) => out([compose(b.c, a.a), "H2O"], "neut", "Turşu + əsas → duz + su (neytrallaşma): H⁺ + OH⁻ → H₂O.")],
            [k("acid", "salt"), acidSalt], [k("salt", "salt"), saltSalt],
            [k("salt", "base"), saltBase], [k("metal", "salt"), metalSalt],
            [(x, y, fx, fy) => fy.source === "O2", (x, y, fx) => withOxygen(x, fx)],
            [k("metal", "nonmetal"), metalNonmetal], [k("metal", "water"), (m, w, fm) => metalWater(m, fm)],
            [(x, y) => x.kind === "oxide", oxidePair], [k("nonmetal", "salt"), halogens],
            [(x, y, fx) => fx.source === "NH3" && y.kind === "acid", (x, y) => out([compose("NH4", y.a)], "comb", "Ammonyak turşu ilə birləşib ammonium duzu əmələ gətirir.")],
        ];
        for (const [test, fn] of rules) { const r = try2(test, fn); if (r) return r; }
        return null;
    }
    /** Yazılmış tənliyin növü (bazada və qaydalarda olmayanda). */
    function typeOf(left, right) {
        const cl = left.map(classify), cr = right.map(classify);
        const simple = c => c.kind === "metal" || c.kind === "nonmetal";
        const ionic = c => ["acid", "base", "salt", "water", "oxide"].includes(c.kind);
        if (left.some(f => f.source === "O2") && cl.some(c => c.kind === "organic")) return "burn";
        if (left.length === 2 && cl.some(c => c.kind === "acid") && cl.some(c => c.kind === "base") && cr.some(c => c.kind === "water")) return "neut";
        if (left.length >= 2 && right.length === 1) return "comb";
        if (left.length === 1 && right.length >= 2) return "decomp";
        if (left.length === 2 && right.length === 2 && cl.filter(simple).length === 1 && cr.filter(simple).length === 1) return "sub";
        if (cl.every(ionic) && cr.every(c => ionic(c)) && !cl.some(simple)) return "exch";
        return "redox";
    }
    const flameOf = f => { const c = classify(f); return (c.kind === "salt" || c.kind === "base") && FLAME[CAT[c.c][0]] ? {el: CAT[c.c][0], color: FLAME[CAT[c.c][0]][0], name: FLAME[CAT[c.c][0]][1]} : null; };

    return {classify, appearance, pptColor, nameOf, enthalpy, predict, typeOf, flameOf, compose, solub, akey, elName};
}
