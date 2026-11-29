// Kimya · Reaksiya masası — reaksiya qaydaları. Qabdakı maddələrə görə mümkün reaksiyaları qurur:
//  1) iki həll olmuş duzun ion mübadiləsi (çöküntü, su, qaz və ya rəngli kompleks alınırsa);
//  2) turşu + suda həll olmayan karbonat/hidroksid/oksid (səth reaksiyası);
//  3) aktiv metal + turşu (H₂) və ya daha az aktiv metalın duzu (aktivlik sırası);
//  4) xüsusi reaksiyalar: Na + H₂O, H₂O₂-nin katalitik parçalanması, KMnO₄ + H₂O₂,
//     CuSO₄ + KI, FeCl₃ + KI, Cu(OH)₂ → CuO (qızdırma), qatı H₂SO₄-ün seyrelməsi.
// Əmsallar ion yüklərindən hesablanır, ΔH = ΣΔfH(məhsul) − ΣΔfH(reagent). Sürət qanunları:
// qarışma ilə məhdud (ion reaksiyaları), səth × qatılıq × Arrenius (bərk + turşu), homogen ikinci tərtib.
import {SPECIES, INSOL, PAIR, ACTIVITY, saltCounts, isPrecip, pretty} from "./reactions_data.js";

const STRONG = {HCl: 1, HNO3: 1, H2SO4: 1.3, HI: 1, HSCN: 0.8, HMnO4: 1, CH3COOH: 0.07};
const key = (c, a) => c + "|" + a;
const ARROW = " → ";

function integerize(list) {
    for (let m = 1; m <= 24; m++) {
        if (list.every(t => Math.abs(t.nu * m - Math.round(t.nu * m)) < 1e-6)) {
            list.forEach(t => { t.nu = Math.round(t.nu * m); });
            return list;
        }
    }
    return list;
}

function expand(c, a, nu, out) {
    const ins = INSOL[key(c, a)];
    if (ins?.map) for (const [id, k] of Object.entries(ins.map)) out.push({id, nu: nu * k});
    else out.push({id: PAIR[key(c, a)], nu});
}

function phaseDfH(id, from) {
    const s = SPECIES[id];
    if (!s) return 0;
    if (s.salt) return from === "s" ? s.dfHs : s.dfHaq;
    return s.dfH ?? 0;
}

function stateOf(id, side, from) {
    const s = SPECIES[id];
    if (id === "H2O" || id === "H2SO4c") return "(m)";
    if (s.st === "g") return side === "p" ? "(q)↑" : "(q)";
    if (side === "r") return from === "s" || s.metal || s.fixed ? "(b)" : "(aq)";
    if (s.metal || s.fixed || (s.salt && isPrecip(s))) return "(b)↓";
    return "(aq)";
}

/** Reaksiya obyektini qurur: təkrarları birləşdirir, mənfi H₂O-nu sol tərəfə keçirir, əmsalları tam ədəd edir. */
export function make(id, kind, re, pr, rate, extra = {}) {
    const merge = list => {
        const m = new Map();
        for (const t of list) {
            const cur = m.get(t.id) || {id: t.id, nu: 0, from: t.from};
            cur.nu += t.nu;
            m.set(t.id, cur);
        }
        return [...m.values()];
    };
    let R = merge(re), P = merge(pr);
    for (const t of P.filter(p => p.nu < 0)) { R.push({id: t.id, nu: -t.nu, from: t.id === "H2O" ? "w" : "aq"}); }
    P = P.filter(p => p.nu > 1e-9);
    R = merge(R);
    integerize([...R, ...P]);
    const dH = P.reduce((s, t) => s + t.nu * phaseDfH(t.id, "aq"), 0) - R.reduce((s, t) => s + t.nu * phaseDfH(t.id, t.from), 0);
    const term = (t, side) => `${t.nu > 1 ? t.nu : ""}${pretty(t.id)}${stateOf(t.id, side, t.from)}`;
    const eq = R.map(t => term(t, "r")).join(" + ") + ARROW + P.map(t => term(t, "p")).join(" + ");
    const gas = P.find(t => SPECIES[t.id]?.st === "g")?.id || null;
    const ppt = P.filter(t => { const s = SPECIES[t.id]; return s && (s.metal || s.fixed || (s.salt && isPrecip(s))); }).map(t => t.id);
    return {id, kind, re: R, pr: P, dH, eq, gas, ppt, rate, ...extra};
}

// ── kinetika köməkçiləri ─────────────────────────────────────────────────
/** ξ_max — reagentlərdən hansının tükənəcəyinə görə mümkün maksimal irəliləmə (mol). */
export function maxExtent(rx, C) {
    let m = Infinity;
    for (const t of rx.re) m = Math.min(m, C.have(t.id, t.from) / t.nu);
    return Math.max(0, m);
}
const surface = (C, id) => Math.pow(Math.max(0, C.solid(id)) * SPECIES[id].M, 2 / 3) * (SPECIES[id].shape ?? 12);

/** Mübadilə: A + B → (A.kation,B.anion) + (B.kation,A.anion). A bərk ola bilər (turşu ilə səth reaksiyası). */
function exchange(A, B, fromA) {
    const P = saltCounts(A.cat, B.an), Q = saltCounts(B.cat, A.an);
    const alpha = P.x / A.x, beta = P.y / B.y, delta = (beta * B.x) / Q.x;
    const pr = [];
    expand(A.cat, B.an, 1, pr);
    expand(B.cat, A.an, delta, pr);
    return {re: [{id: A.id, nu: alpha, from: fromA}, {id: B.id, nu: beta, from: "aq"}], pr};
}

function drives(c, a) {
    const ins = INSOL[key(c, a)];
    if (!ins) return null;
    if (ins.map) return "map";
    if (ins.complex) return "complex";
    return "ppt";
}

function exchangeName(rx, drive, pId) {
    if (rx.ppt.length) return `Çöküntü: ${pretty(rx.ppt[0])}` + (rx.gas ? ` və ${pretty(rx.gas)}↑` : "");
    if (rx.gas) return "Karbonat + turşu: CO₂ ayrılır";
    if (drive === "complex") return `Rəngli kompleks: ${pretty(pId)}`;
    return "Neytrallaşma: duz + su";
}

function ionicRx(A, B) {
    let dP = drives(A.cat, B.an), dQ = drives(B.cat, A.an);
    if (!dP && !dQ) return null;
    if (!dP) { [A, B] = [B, A]; [dP, dQ] = [dQ, dP]; }
    const {re, pr} = exchange(A, B, "aq");
    const pId = PAIR[key(A.cat, B.an)];
    const rate = C => {
        const rx = rate.rx;
        const xi = maxExtent(rx, C);
        if (xi <= 0) return 0;
        if (dP === "ppt" && !dQ) {
            const s = SPECIES[pId], nu = rx.pr.find(t => t.id === pId)?.nu || 1;
            if ((C.n(pId) + xi * nu) <= C.sol(s) * C.VL) return 0;
        }
        return C.mix * xi * (A.weak || B.weak ? 0.6 : 1);
    };
    const rx = make(`ex:${A.id}+${B.id}`, "ionic", re, pr, rate);
    rx.name = exchangeName(rx, dP, pId);
    rate.rx = rx;
    return rx;
}

function acidSolidRx(S, acid) {
    if (!INSOL[key("H", S.an)]?.map) return null;
    const {re, pr} = exchange(S, acid, "s");
    const pId = PAIR[key(S.cat, acid.an)];
    const k = S.an === "O" ? 1.5e-5 : S.coarse ? 1.2e-4 : S.an === "OH" ? 2.5e-3 : 1e-3;
    const Ea = S.an === "O" ? 70 : 45;
    const rate = C => {
        const rx = rate.rx;
        if (maxExtent(rx, C) <= 0) return 0;
        let r = k * STRONG[acid.id] * C.conc(acid.id) * surface(C, S.id) * C.arr(Ea) * (1 + C.stir);
        if (S.coarse && isPrecip(SPECIES[pId])) r /= 1 + 400 * C.solid(pId) / (C.solid(S.id) + 1e-9);
        return r;
    };
    const rx = make(`as:${S.id}+${acid.id}`, "surface", re, pr, rate);
    rx.name = rx.gas ? `${pretty(S.id)} + turşu: ${pretty(rx.gas)} ayrılır` : `${pretty(S.id)} turşuda həll olur`;
    rate.rx = rx;
    return rx;
}

const METAL_K = {Mg: 3e-4, Zn: 6e-5};
const ION_STR = {Cu: 2, Ag: 2.5, Pb: 0.8, Zn: 0.4};
function metalRx(M, salt) {
    const N = salt.cat;
    if (!(N in ION_STR) && N !== "H") return null;
    if (ACTIVITY.indexOf(N) <= ACTIVITY.indexOf(M.id)) return null;
    if (N === "H" && !STRONG[salt.id]) return null;
    const P = saltCounts(M.id, salt.an);
    const beta = P.y / salt.y, atoms = beta * salt.x;
    const pr = [{id: PAIR[key(M.id, salt.an)], nu: 1}, N === "H" ? {id: "H2", nu: atoms / 2} : {id: N, nu: atoms}];
    const re = [{id: M.id, nu: P.x, from: "s"}, {id: salt.id, nu: beta, from: "aq"}];
    const str = N === "H" ? STRONG[salt.id] : ION_STR[N];
    const rate = C => (maxExtent(rate.rx, C) <= 0 ? 0 : METAL_K[M.id] * str * C.conc(salt.id) * surface(C, M.id) * C.arr(40) * (1 + 0.5 * C.stir));
    const rx = make(`m:${M.id}+${salt.id}`, "surface", re, pr, rate);
    rx.name = N === "H" ? `${M.name[0].toUpperCase() + M.name.slice(1)} + turşu: H₂ ayrılır` : `${pretty(M.id)} duzdan ${pretty(N)} sıxışdırır`;
    rate.rx = rx;
    return rx;
}

// ── xüsusi reaksiyalar ───────────────────────────────────────────────────
const T = (id, nu, from = "aq") => ({id, nu, from});
const SPECIAL = [
    make("na_water", "surface", [T("Na", 2, "s"), T("H2O", 2, "w")], [T("NaOH", 2), T("H2", 1)],
        C => (C.water() < 0.02 ? 0 : 6.4e-3 * surface(C, "Na") * C.arr(30) * (1 + 1.5 * C.acid())),
        {name: "Natrium su ilə: H₂ ayrılır, NaOH əmələ gəlir", needs: ["Na"]}),
    make("h2o2_dec", "cat", [T("H2O2", 2)], [T("H2O", 2), T("O2", 1)],
        C => {
            const cat = 4.6 * C.ion("I") + 0.6 * C.ion("Fe") + 0.15 * C.ion("Cu") + 230 * C.solid("MnO2") + 2e-5;
            return 0.5 * cat * C.conc("H2O2") * C.VL * C.arr(56);
        },
        {name: "H₂O₂-nin katalitik parçalanması: O₂ ayrılır", needs: ["H2O2"]}),
    make("h2o2_ki", "slow", [T("H2O2", 1), T("KI", 2)], [T("I2", 1), T("KOH", 2)],
        C => 0.004 * C.conc("H2O2") * C.conc("KI") * C.VL * C.arr(50),
        {name: "Yodidin oksidləşməsi: I₂ (sarı-qonur)", needs: ["H2O2", "KI"], color: true}),
    make("mno4_acid", "fast", [T("KMnO4", 2), T("H2O2", 5), T("H2SO4", 3)], [T("MnSO4", 2), T("K2SO4", 1), T("O2", 5), T("H2O", 8)],
        C => 40 * C.conc("KMnO4") * C.conc("H2O2") * C.VL * C.arr(40) * (1 + C.stir),
        {name: "Permanqanat turş mühitdə rəngsizləşir", needs: ["KMnO4", "H2O2", "H2SO4"], color: true}),
    make("mno4_neutral", "fast", [T("KMnO4", 2), T("H2O2", 3)], [T("MnO2", 2), T("KOH", 2), T("O2", 3), T("H2O", 2)],
        C => 2.5 * C.conc("KMnO4") * C.conc("H2O2") * C.VL * C.arr(40) * (1 + C.stir),
        {name: "Permanqanat neytral mühitdə: MnO₂ çöküntüsü", needs: ["KMnO4", "H2O2"], color: true}),
    make("cuso4_ki", "ionic", [T("CuSO4", 2), T("KI", 4)], [T("CuI", 2), T("I2", 1), T("K2SO4", 2)],
        null, {name: "Mis(II) yodidlə: CuI↓ və I₂", needs: ["CuSO4", "KI"], color: true}),
    make("cucl2_ki", "ionic", [T("CuCl2", 2), T("KI", 4)], [T("CuI", 2), T("I2", 1), T("KCl", 4)],
        null, {name: "Mis(II) yodidlə: CuI↓ və I₂", needs: ["CuCl2", "KI"], color: true}),
    make("fecl3_ki", "slow", [T("FeCl3", 2), T("KI", 2)], [T("FeCl2", 2), T("I2", 1), T("KCl", 2)],
        C => 0.8 * C.conc("FeCl3") * C.conc("KI") * C.VL * C.arr(45),
        {name: "Dəmir(III) yodidi oksidləşdirir: I₂", needs: ["FeCl3", "KI"], color: true}),
    make("cuoh2_heat", "thermal", [T("Cu(OH)2", 1, "s")], [T("CuO", 1), T("H2O", 1)],
        C => 3.8e-5 * C.arr(110) * C.solid("Cu(OH)2"),
        {name: "Qızdırma: Cu(OH)₂ → qara CuO", needs: ["Cu(OH)2"], color: true}),
    make("h2so4_dil", "dilution", [T("H2SO4c", 1, "l")], [T("H2SO4", 1)],
        C => 2.5 * Math.min(C.n("H2SO4c"), C.water() / 3) * (1 + C.stir),
        {name: "Qatı H₂SO₄ suda seyrəlir (güclü ekzotermik)", needs: ["H2SO4c"]}),
];
for (const rx of SPECIAL) if (!rx.rate) rx.rate = C => C.mix * 0.8 * maxExtent(rx, C);

// ── qabdakı maddələrə görə reaksiya siyahısı ───────────────────────────────
const cache = new Map();
/** present: {dis: Set(həll olmuş id-lər), sol: Set(bərk id-lər), water: bool} → reaksiyalar. */
export function candidates(present) {
    const sig = [...present.dis].sort().join(",") + "|" + [...present.sol].sort().join(",") + "|" + (present.water ? 1 : 0);
    if (cache.has(sig)) return cache.get(sig);
    const out = [];
    const dis = [...present.dis].map(id => SPECIES[id]).filter(Boolean);
    const salts = dis.filter(s => s.salt);
    for (let i = 0; i < salts.length; i++) {
        for (let j = i + 1; j < salts.length; j++) {
            const A = salts[i], B = salts[j];
            if (A.cat === B.cat || A.an === B.an) continue;
            const rx = ionicRx(A, B);
            if (rx) out.push(rx);
        }
    }
    const acids = salts.filter(s => s.cat === "H" && STRONG[s.id]);
    for (const id of present.sol) {
        const S = SPECIES[id];
        if (S?.salt && isPrecip(S)) for (const a of acids) { const rx = acidSolidRx(S, a); if (rx) out.push(rx); }
        if (S?.metal && METAL_K[id]) for (const s of salts) { const rx = metalRx(S, s); if (rx) out.push(rx); }
    }
    const has = id => present.dis.has(id) || present.sol.has(id);
    for (const rx of SPECIAL) {
        if (!rx.needs.every(has)) continue;
        if (rx.id === "na_water" && !present.water) continue;
        if (rx.id === "h2so4_dil" && !present.water) continue;
        out.push(rx);
    }
    if (cache.size > 400) cache.clear();
    cache.set(sig, out);
    return out;
}

export const strongAcid = id => STRONG[id] && id !== "CH3COOH";
