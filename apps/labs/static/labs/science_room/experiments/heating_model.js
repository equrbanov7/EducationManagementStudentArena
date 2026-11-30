// Fizika · İstilik və hal dəyişməsi — MODEL (DOM-suz, node-da sınana bilir).
//
// Nümunə (bir maddə, yaxşı qarışdırılmış — bütün həcmdə temperatur eynidir) enerji balansı ilə hesablanır:
//   bərk:   dQ = c_b·m·dT            ərimə (T = T_ər sabit):     dQ = λ·dm
//   maye:   dQ = c_m·m·dT            qaynama (T = T_q(p) sabit): dQ = L·dm
//   buxar:  dQ = c_bx·m·dT  (yalnız qapaq bağlı olanda buxar qabda qalır — ideal sabit təzyiqli qab;
//                            qapaq açıqdırsa buxar çıxır və nümunənin kütləsi azalır)
// Qaynama temperaturu təzyiqdən Antuan tənliyi ilə: lg p(mm c.süt.) = A − B/(C + T).
// Qızdırıcı: «İstilik itkisi» sönülüdürsə gücün hamısı nümunəyə keçir (Q = P·t = c·m·ΔT dəqiq ödənir).
// İtki açıqdırsa: ötürmə FİƏ-si (ocaq 0,60; plitə 0,85) + Nyuton soyuması Q' = k·(T − T_otaq)
// (açıq stəkan 1,5 Vt/K, qapaqlı 0,6; tigel 0,5; kalorimetr 0,08) + közərmiş blok üçün şüalanma εσA·T⁴.
// Qızdırıcı öz temperaturundan isti cismi qızdıra bilməz (ocaq 1300 °C, plitə 600 °C).
// Buz-duz hamamı (−18 °C): Q' = 12 Vt/K·(−18 − T). Metal blok ↔ maye: Q' = hA·(T_blok − T_maye),
// hA = 15 Vt/K (sakit) / 60 Vt/K (qarışdırılanda); iki cismin tarazlığa gəlməsi eksponensial həll ilə.

export const ROOM = 20;
export const BATH_T = -18, BATH_K = 12;
export const HEATERS = {
    burner: {name: "Qaz ocağı", max: 1500, Tmax: 1300, eff: 0.6},
    plate: {name: "Elektrik plitəsi", max: 1500, Tmax: 600, eff: 0.85},
    bath: {name: "Buz-duz hamamı"},
};

/** Maddələr: c — C/(kq·°C), λ və L — C/kq, sıxlıq — kq/m³ (cədvəl qiymətləri). */
export const SUBS = {
    water: {name: "Su", solid: "Buz", gas: "Su buxarı", formula: "H₂O", cs: 2100, cl: 4200, cg: 2000, Tm: 0, lam: 334e3, L: 2260e3,
        Tb0: 100, antoine: [8.07131, 1730.63, 233.426], rhoL: 1000, rhoS: 917, color: "#6cc0ee", vessel: "beaker", floats: true},
    ethanol: {name: "Etil spirti", solid: "Spirt", gas: "Spirt buxarı", formula: "C₂H₅OH", cs: 2400, cl: 2500, cg: 1500, Tm: -114, lam: 108e3, L: 900e3,
        Tb0: 78.3, antoine: [8.20417, 1642.89, 230.3], rhoL: 789, rhoS: 900, color: "#c9a8f0", vessel: "beaker"},
    paraffin: {name: "Parafin", solid: "Parafin", formula: "mum", cs: 3200, cl: 2400, cg: 2000, Tm: 54, lam: 150e3, L: 0,
        rhoL: 780, rhoS: 900, color: "#f3e7b8", vessel: "beaker", maxT: 200},
    tin: {name: "Qalay", solid: "Qalay", formula: "Sn", cs: 230, cl: 250, cg: 250, Tm: 232, lam: 59e3, L: 0,
        rhoL: 6990, rhoS: 7300, color: "#c3ccd6", vessel: "crucible", metal: true},
    lead: {name: "Qurğuşun", solid: "Qurğuşun", formula: "Pb", cs: 130, cl: 150, cg: 150, Tm: 327, lam: 25e3, L: 0,
        rhoL: 10660, rhoS: 11340, color: "#8e96a3", vessel: "crucible", metal: true},
};
/** Blok metalları (kalorimetriya cədvəli). */
export const METALS = {
    al: {name: "Alüminium", c: 920, color: "#c9d1d9"},
    fe: {name: "Dəmir", c: 460, color: "#7d8793"},
    cu: {name: "Mis", c: 380, color: "#c67b4b"},
    ag: {name: "Gümüş", c: 250, color: "#dfe3e8"},
    pb: {name: "Qurğuşun", c: 130, color: "#6f7783"},
};
export const UNKNOWN_POOL = ["al", "cu", "ag", "pb"];
export const HA_STILL = 15, HA_STIR = 60;
const SIGMA = 5.67e-8;

export const emptySample = () => ({sub: null, ms: 0, ml: 0, mv: 0, lost: 0, T: ROOM});
export const massOf = s => s.ms + s.ml + s.mv;
export const condensed = s => s.ms + s.ml;

/** Qaynama temperaturu (°C) p (kPa) təzyiqində; qaynamayan maddə üçün Infinity. */
export function boilPoint(subId, kPa = 101.325) {
    const sub = SUBS[subId], a = sub?.antoine;
    if (!a) return Infinity;
    const T = p => a[1] / (a[0] - Math.log10(p * 7.50062)) - a[2];
    return sub.Tb0 + T(kPa) - T(101.325);          // normal təzyiqdə dəqiq cədvəl qiyməti (su 100 °C)
}

/** Aqreqat halı: "solid" | "melt" | "liquid" | "boil" | "gas" | null. */
export function phaseOf(s, Tb) {
    if (!s.sub || massOf(s) < 1e-7) return null;
    if (s.ms > 1e-7) return s.ml > 1e-7 ? "melt" : "solid";
    if (s.ml > 1e-7) return (s.T >= Tb - 1e-6) ? "boil" : "liquid";
    return "gas";
}

/** Nümunənin istilik tutumu (C/K); hal dəyişməsi gedirsə Infinity (temperatur sabit qalır). */
export function capacity(s, Tb) {
    const sub = SUBS[s.sub];
    if (!sub) return 0;
    if (s.ms > 1e-9 && (s.ml > 1e-9 || s.T >= sub.Tm - 1e-9)) return Infinity;
    if (s.ms > 1e-9) return s.ms * sub.cs;
    if (s.ml > 1e-9) return s.T >= Tb - 1e-9 ? Infinity : s.ml * sub.cl + s.mv * sub.cg;
    return s.mv * sub.cg;
}

/**
 * Nümunəyə dQ (C) istilik ver (mənfi — al). Hissə-hissə dəqiq həll (addım böyük olsa da plato sərhədləri dəqiqdir).
 * book: {heat, melt, vap} — enerjinin hara getdiyi. retain — buxar qabda qalır (qapaq). Qaytarır: buxarlanan kütlə (kq).
 */
export function addHeat(s, dQ, Tb, retain, book) {
    const sub = SUBS[s.sub];
    if (!sub) return 0;
    let boiled = 0;
    if (s.ml > 1e-9 && s.T > Tb + 1e-9) {              // təzyiq düşdü: ifrat qızmış maye öz istiliyi ilə qaynayır
        const q = s.ml * sub.cl * (s.T - Tb);
        s.T = Tb; book.heat -= q; dQ += q;
    }
    for (let guard = 0; Math.abs(dQ) > 1e-9 && guard < 16; guard++) {
        if (massOf(s) < 1e-9) break;
        if (dQ > 0) {
            if (s.ms > 1e-9 && s.T < sub.Tm - 1e-9) {
                const C = s.ms * sub.cs, need = C * (sub.Tm - s.T), q = Math.min(dQ, need);
                s.T = q === need ? sub.Tm : s.T + q / C; book.heat += q; dQ -= q;
            } else if (s.ms > 1e-9) {
                const q = Math.min(dQ, s.ms * sub.lam), dm = q / sub.lam;
                s.ms -= dm; s.ml += dm; s.T = sub.Tm; book.melt += q; dQ -= q;
                if (s.ms < 1e-9) { s.ml += s.ms; s.ms = 0; }
            } else if (s.ml > 1e-9 && s.T < Tb - 1e-9) {
                const C = s.ml * sub.cl + s.mv * sub.cg, need = C * (Tb - s.T), q = Math.min(dQ, need);
                s.T = q === need ? Tb : s.T + q / C; book.heat += q; dQ -= q;
            } else if (s.ml > 1e-9) {
                const q = Math.min(dQ, s.ml * sub.L), dm = q / sub.L;
                s.ml -= dm; boiled += dm; book.vap += q; dQ -= q;
                if (retain) s.mv += dm; else s.lost += dm;
                if (s.ml < 1e-9) { s.ml = 0; }
            } else {
                const C = s.mv * sub.cg;
                if (C < 1e-9) break;
                s.T += dQ / C; book.heat += dQ; dQ = 0;
            }
        } else {
            const out = -dQ;
            if (s.mv > 1e-9 && s.T > Tb + 1e-9) {
                const C = s.mv * sub.cg + s.ml * sub.cl, have = C * (s.T - Tb), q = Math.min(out, have);
                s.T = q === have ? Tb : s.T - q / C; book.heat -= q; dQ += q;
            } else if (s.mv > 1e-9) {
                const q = Math.min(out, s.mv * sub.L), dm = q / sub.L;
                s.mv -= dm; s.ml += dm; book.vap -= q; dQ += q;
                if (s.mv < 1e-9) { s.ml += s.mv; s.mv = 0; }
            } else if (s.ml > 1e-9 && s.T > sub.Tm + 1e-9) {
                const C = s.ml * sub.cl, have = C * (s.T - sub.Tm), q = Math.min(out, have);
                s.T = q === have ? sub.Tm : s.T - q / C; book.heat -= q; dQ += q;
            } else if (s.ml > 1e-9) {
                const q = Math.min(out, s.ml * sub.lam), dm = q / sub.lam;
                s.ml -= dm; s.ms += dm; s.T = sub.Tm; book.melt -= q; dQ += q;
                if (s.ml < 1e-9) { s.ms += s.ml; s.ml = 0; }
            } else {
                const C = s.ms * sub.cs;
                if (C < 1e-9) break;
                s.T -= out / C; book.heat -= out; dQ = 0;
            }
        }
    }
    return boiled;
}

/** Eyni maddədən əlavə porsiya (kq, T, bərk/maye) — entalpiyanın saxlanması ilə ani tarazlıq. */
export function mixIn(s, subId, m, T, asSolid) {
    const sub = SUBS[subId];
    if (s.sub && s.sub !== subId) return false;
    const H = x => x.ms * sub.cs * (x.T - sub.Tm) + x.ml * (sub.lam + sub.cl * (x.T - sub.Tm));
    const add = {ms: asSolid ? m : 0, ml: asSolid ? 0 : m, T};
    const total = (s.sub ? H(s) : 0) + H(add);
    const M = (s.sub ? condensed(s) : 0) + m;
    if (!s.sub) { s.mv = 0; s.lost = 0; }
    s.sub = subId;
    if (total <= 0) { s.ms = M; s.ml = 0; s.T = sub.Tm + total / (M * sub.cs); }
    else if (total < M * sub.lam) { s.ml = total / sub.lam; s.ms = M - s.ml; s.T = sub.Tm; }
    else { s.ms = 0; s.ml = M; s.T = sub.Tm + (total - M * sub.lam) / (M * sub.cl); }
    return true;
}

/** Blokun mühitə itkisi (Vt): Nyuton + şüalanma (ε = 0,7; səth ~ m^(2/3)). */
export function blockLoss(b) {
    const area = 0.012 * Math.pow(b.m / 0.2, 2 / 3) * 0.5;
    const Tk = b.T + 273.15, T0 = ROOM + 273.15;
    return 0.4 * (b.T - ROOM) + 0.7 * SIGMA * area * (Tk ** 4 - T0 ** 4);
}

/**
 * Bir zaman addımı (dt, s). lab: {heater, power (Vt), loss, lid, stir ("A"|"B"|null), kPa, A, B, blocks:[{c,m,T,at}], book}
 * book: {sup, heat, melt, vap, blk}. Qaytarır: {boilRate (kq/s, A qabı), intoA (Vt), TbA}.
 */
export function step(lab, dt) {
    const {A, B, book} = lab;
    const out = {boilRate: 0, intoA: 0, TbA: boilPoint(A.sub, lab.kPa), TbB: boilPoint(B.sub, lab.kPa)};
    if (dt <= 0) return out;
    const H = HEATERS[lab.heater];
    const gauze = lab.blocks.find(b => b.at === "gauze");
    const target = A.sub ? A : gauze || null;
    const Tt = target ? target.T : ROOM;
    // 1) qızdırıcı / buz hamamı → A qabı (və ya torun üstündəki blok)
    let P = 0, supplied = 0;
    if (lab.heater === "bath") P = target ? BATH_K * (BATH_T - Tt) : 0;
    else if (H && lab.power > 0) {
        supplied = lab.power * dt;
        if (target && Tt < H.Tmax) P = lab.power * (lab.loss ? H.eff : 1);
    }
    book.sup += supplied;
    // 2) mühitə itki (Nyuton)
    if (lab.loss && A.sub) {
        const k = A.vessel === "crucible" ? 0.5 : lab.lid ? 0.6 : 1.5;
        P -= k * (A.T - ROOM);
    }
    out.intoA = P;
    const retain = lab.lid && A.vessel === "beaker";
    if (A.sub) {
        const boiled = addHeat(A, P * dt, out.TbA, retain, book);
        out.boilRate = boiled / dt;
        const lim = SUBS[A.sub].maxT;
        if (lim && A.T > lim) out.overheat = true;
    } else if (gauze) {
        const q = (P - (lab.loss ? blockLoss(gauze) : 0)) * dt;
        gauze.T += q / (gauze.c * gauze.m); book.blk += q;
    }
    if (lab.loss && B.sub) addHeat(B, -0.08 * (B.T - ROOM) * dt, out.TbB, false, lab.bookB);
    // 3) bloklar: maye ilə mübadilə, rəfdə/əldə soyuma
    for (const b of lab.blocks) {
        const Cb = b.c * b.m;
        if (b.at === "A" || b.at === "B") {
            const s = b.at === "A" ? A : B, Tb = b.at === "A" ? out.TbA : out.TbB;
            if (!s.sub) continue;
            const hA = lab.stir === b.at ? HA_STIR : HA_STILL;
            const Cs = capacity(s, Tb);
            const inv = 1 / Cb + (Number.isFinite(Cs) ? 1 / Cs : 0);
            const q = (b.T - s.T) / inv * (1 - Math.exp(-hA * dt * inv));
            b.T -= q / Cb;
            const bk = b.at === "A" ? book : lab.bookB;
            const boiled = addHeat(s, q, Tb, b.at === "A" && retain, bk);
            if (b.at === "A") { book.blk -= q; out.boilRate += boiled / dt; }
        } else if (b.at === "shelf") {
            b.T += (ROOM - b.T) * (1 - Math.exp(-dt / 25));
        } else if (b.at === "hand" && lab.loss) {
            b.T -= blockLoss(b) * dt / Cb;
        }
    }
    return out;
}

/** Hesablamalar (jurnal üçün). */
export const calc = {
    c: (Q, m, dT) => Q / (m * dT),
    lambda: (Q, dm) => Q / dm,
    /** Kalorimetr: c_x = c_su·m_su·(T_son − T_su) / (m_x·(T_blok − T_son)). */
    calorimeter: (mw, Tw, Tf, mb, Tb0) => SUBS.water.cl * mw * (Tf - Tw) / (mb * (Tb0 - Tf)),
};

/** Hesablanmış c-yə ən yaxın metal (cədvəldən). */
export function nearestMetal(c) {
    let best = null;
    for (const [id, m] of Object.entries(METALS)) if (!best || Math.abs(m.c - c) / m.c < Math.abs(METALS[best].c - c) / METALS[best].c) best = id;
    return best;
}
