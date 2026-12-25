// Dartılma sınağı: təmiz model (DOM yoxdur). Gərginlik MPa, deformasiya nisbi (1 = 100 %), uzunluq mm, qüvvə kN.
// Mühəndis əyrisi σ(ε) hər material üçün xarakterik nöqtələrdən qurulur; boşaltma elastikdir (E meyli ilə).
export const L0 = 50, D0 = 10, A0 = Math.PI * D0 * D0 / 4;
export const MATS = {
    steel: {name: "Polad S235", E: 210e3, Re: 240, upper: 262, Rm: 400, Ag: 0.20, A: 0.32, Sf: 300, Z: 0.62, color: "#9fb0bf", yieldKind: "axma həddi Re", rate: 0.036},
    alu: {name: "Alüminium 6061-T6", E: 69e3, Re: 276, Rm: 310, Ag: 0.085, A: 0.14, Sf: 245, Z: 0.38, color: "#d5dbe0", yieldKind: "şərti hədd Rp0,2", rate: 0.02},
    iron: {name: "Boz çuqun", E: 110e3, Re: 222, Rm: 250, Ag: 0.0062, A: 0.0062, Sf: 250, Z: 0.003, color: "#6b7177", yieldKind: "şərti hədd Rp0,2", rate: 0.0011},
    poly: {name: "Polietilen (HDPE)", E: 1000, Re: 26, Rm: 27, Ag: 0.11, A: 4.6, Sf: 27, Z: 0.8, color: "#8fd0c4", yieldKind: "axma zirvəsi", rate: 0.55},
};
const smooth = t => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** Ramberq–Osqud: ε = σ/E + 0,002(σ/Rp)^n; n ən böyük yük nöqtəsindən keçir. */
export function rambergN(m) { return Math.log((m.Ag - m.Rm / m.E) / 0.002) / Math.log(m.Rm / m.Re); }
function ramberg(e, m) { const n = m.n ??= rambergN(m); let lo = 0, hi = m.Rm * 1.001; for (let i = 0; i < 40; i++) { const s = (lo + hi) / 2; if (s / m.E + 0.002 * (s / m.Re) ** n > e) hi = s; else lo = s; } return (lo + hi) / 2; }

/** Birinci dartılmada mühəndis gərginliyi σ(ε). */
export function curve(id, e) {
    const m = MATS[id]; if (e <= 0) return 0; if (e >= m.A) return m.Sf;
    if (id === "poly") {
        const rise = m.Rm * (1 - Math.exp(-m.E * e / m.Rm)) / (1 - Math.exp(-m.E * m.Ag / m.Rm));
        if (e <= m.Ag) return Math.min(m.E * e, rise); if (e < 0.35) return m.Rm - 9 * smooth((e - m.Ag) / 0.24); return 18 + (m.Sf - 18) * Math.max(0, (e - 2.6) / (m.A - 2.6)) ** 2;
    }
    if (e > m.Ag) return m.Rm - (m.Rm - m.Sf) * ((e - m.Ag) / (m.A - m.Ag)) ** 1.8;                          // boyunlanma
    if (id !== "steel") return ramberg(e, m);
    const eu = m.upper / m.E, eL = 0.022; if (e <= eu) return m.E * e; if (e < eu + 0.0012) return m.upper + (m.Re - m.upper) * smooth((e - eu) / 0.0012);
    if (e < eL) return m.Re + 2.2 * Math.sin(e * 5200) * smooth((eL - e) / 0.002);                              // axma meydançası (Lüders zolaqları)
    return m.Rm - (m.Rm - m.Re) * ((m.Ag - e) / (m.Ag - eL)) ** 2.6;
}
/** Elastik hissənin sonu (xətti asılılıq bundan yuxarıda pozulur). */
export const linearEnd = id => ({steel: 262 / 210e3, alu: 0.0032, iron: 0.0011, poly: 0.004})[id];

export const newTest = id => ({id, e: 0, emax: 0, broken: false});
export function stress(t) { if (t.broken) return 0; const m = MATS[t.id], top = curve(t.id, t.emax); return t.e >= t.emax ? curve(t.id, t.e) : Math.max(0, top - m.E * (t.emax - t.e)); }
/** Yük tam boşalanda qalan nisbi uzanma. */
export const permanent = t => Math.max(0, t.emax - curve(t.id, t.emax) / MATS[t.id].E);
/** Bir addım: de > 0 dartılma, de < 0 boşaltma. Qırılanda true. */
export function pull(t, de) {
    if (t.broken) return false; t.e = de < 0 ? Math.max(t.emax > 0 ? permanent(t) : 0, t.e + de) : t.e + de; t.emax = Math.max(t.emax, t.e);
    if (t.emax >= MATS[t.id].A) { t.e = t.emax = MATS[t.id].A; t.broken = true; return true; } return false;
}
/** Sürət (1/s): elastik hissə yavaş, sonra sürətli (standart sınaqda da belədir). */
export function rate(t) { const m = MATS[t.id], ey = linearEnd(t.id); return t.e < t.emax ? Math.max(ey / 1.6, t.emax > 0.5 ? 0.02 : 0) : t.emax < ey ? ey / 3.2 : t.emax < 3 * ey ? Math.min(m.rate, ey) : t.id === "steel" && t.emax < 0.024 ? 0.008 : m.rate; }

/** Ən nazik yerin sahəsi: bərabər uzanmada həcm sabitdir, sonra boyun inkişaf edir. */
export function neckArea(id, e) {
    const m = MATS[id]; if (e <= m.Ag || m.Ag >= m.A) return A0 / (1 + e); const a1 = A0 / (1 + m.Ag), a2 = A0 * (1 - m.Z);
    return id === "poly" ? a1 + (a2 - a1) * smooth((e - m.Ag) / 0.5) : a1 + (a2 - a1) * ((e - m.Ag) / (m.A - m.Ag)) ** 1.15;
}
export const neckD = (id, e) => Math.sqrt(4 * neckArea(id, e) / Math.PI);
export const force = t => stress(t) * A0 / 1000;
export const trueStress = (id, e, s) => s * A0 / neckArea(id, e);
/** 0,2 % xətti ilə əyrinin kəsişməsi: σ = E(ε − 0,002). */
export function proof(id, off = 0.002) { const m = MATS[id]; let lo = off, hi = m.Ag; for (let i = 0; i < 60; i++) { const e = (lo + hi) / 2; if (m.E * (e - off) > curve(id, e)) hi = e; else lo = e; } return {e: lo, s: curve(id, lo)}; }
export const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

/** İstifadəçinin kursorla oxuduğu nöqtə nəyi göstərir? */
export function readPoint(id, kind, e) {
    const m = MATS[id], s = curve(id, e);
    if (kind === "E") { if (e < linearEnd(id) * 0.15) return {bad: "Nöqtə sıfıra çox yaxındır: xətti hissənin ortasını seçin."}; const v = s / e; return Math.abs(v / m.E - 1) <= 0.05 ? {v} : {bad: "Bu nöqtə artıq düz xəttin üstündə deyil. Sola, xətti hissəyə çəkin."}; }
    if (kind === "Re") {
        if (id === "steel") return e > 262 / m.E + 0.0009 && e < 0.022 ? {v: s} : {bad: "Poladda axma meydançasını tapın: uzanma artır, gərginlik isə artmır."};
        if (id === "poly") return e > 0.07 && e < 0.17 ? {v: s} : {bad: "Polimerdə axma həddi əyrinin ilk zirvəsidir."};
        const p = proof(id); return Math.abs(s / p.s - 1) <= 0.03 && Math.abs(e - p.e) < 0.0012 ? {v: s} : {bad: "Kursoru 0,2 % xəttinin əyrini kəsdiyi yerə qoyun."};
    }
    const top = Math.max(m.Rm, m.Sf); return s >= top * 0.99 ? {v: s} : {bad: "Möhkəmlik əyrinin ən yüksək nöqtəsidir."};
}
