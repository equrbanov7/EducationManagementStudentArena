// Ürək: təmiz model (DOM yoxdur). Sol mədəcik — vaxtla dəyişən elastiklik (Suqa–Saqava), aorta — üç elementli
// Vindkessel, qapaqlar — bir istiqamətli müqavimət. Vahidlər: mmHg, ml, s. EKQ ritm hadisələrindən qurulur.
export const DEF = {hr: 70, preload: 13, svr: 1.15, ees: 2.7, rhythm: "sinus", valve: "none"};
export const LIMITS = {hr: [40, 200], preload: [5, 20], svr: [0.6, 1.9], ees: [1, 5]};
export const RHYTHMS = {sinus: "Sinus ritmi", af: "Qulaqcıq fibrillyasiyası", block: "Tam AV blokada", pvc: "Ekstrasistola", svt: "Taxikardiya (180/dəq)"};
export const VALVES = {none: "Sağlam qapaqlar", as: "Aortal stenoz", mr: "Mitral çatışmazlıq"};
export const DELAY = 0.05, PR = 0.16, WINDOW = 5, FS = 200;
export const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const VC = {V0: 10, A: 1.1, B: 0.0198}, RM = 0.012, RPV = 0.022, CA = 1.5, VEN = 3;
/** Mədəciyin fəallığı 0…1: yığılma tp, boşalma tp/2 çəkir; tp ritm sürətləndikcə qısalır. */
export function activation(t, rr) { const tp = 0.33 * Math.sqrt(Math.max(0.3, Math.min(1.4, rr))); return t <= 0 ? 0 : t < tp ? 0.5 * (1 - Math.cos(Math.PI * t / tp)) : t < 1.5 * tp ? 0.5 * (1 + Math.cos(Math.PI * (t - tp) / (0.5 * tp))) : 0; }

export function createHeart(params, seed = 7) {
    const p = {...DEF, ...params}, rand = rng(seed), bump = (t, c, w) => Math.exp(-(((t - c) / w) ** 2));
    const h = {p, t: 0, V: 120, Va: 60, Pao: 85, Plv: 8, Pla: 8, Qa: 0, Qm: 0, Qr: 0, mitral: true, aortic: false, atria: [], vents: [], beats: [], sounds: [], cur: null};
    let nextA = 0.1, nextV = 0.1 + PR, beatNo = 0;
    const atrial = t => { h.atria.push(t); if (h.atria.length > 40) h.atria.shift(); }, vent = (t, kind) => { const last = h.vents.at(-1); h.vents.push({t, kind, rr: last ? t - last.t : 60 / p.hr}); if (h.vents.length > 40) h.vents.shift(); };
    function schedule() {
        const until = h.t + 0.4;
        if (p.rhythm === "af") { while (nextV < until) { vent(nextV, "n"); nextV += 0.42 + 0.5 * rand() ** 1.3; } return; }
        if (p.rhythm === "block") { while (nextA < until) { atrial(nextA); nextA += 60 / 78; } while (nextV < until) { vent(nextV, "wide"); nextV += 60 / 36; } return; }
        const rr = p.rhythm === "svt" ? 60 / 180 : 60 / p.hr;
        while (nextA < until) {
            beatNo++; const early = p.rhythm === "pvc" && beatNo % 4 === 0;
            if (early) { vent(nextA - rr + PR + rr * 0.62, "pvc"); nextA += rr; continue; }              // vaxtından əvvəl zərbə, sonra kompensator fasilə
            if (p.rhythm !== "svt") atrial(nextA); vent(nextA + PR, "n"); nextA += rr * (1 + 0.012 * (rand() - 0.5));
        } nextV = Math.max(nextV, nextA + PR);
    }
    h.schedule = schedule;
    /** Ritm və ya parametr dəyişəndə növbəti zərbələr yenidən planlanır. */
    h.set = q => { const was = p.rhythm; Object.assign(p, q); if (p.rhythm !== was) { h.atria = h.atria.filter(t => t <= h.t); h.vents = h.vents.filter(v => v.t <= h.t); nextA = h.t + 0.25; nextV = nextA + PR; beatNo = 0; h.beats = []; } };
    const lastV = t => { for (let i = h.vents.length - 1; i >= 0; i--) if (h.vents[i].t + DELAY <= t) return h.vents[i]; return null; };
    h.lastA = t => { for (let i = h.atria.length - 1; i >= 0; i--) if (h.atria[i] <= t) return h.atria[i]; return null; }; h.lastV = lastV;
    h.step = (dt = 0.001) => {
        schedule(); const v = lastV(h.t), e = v ? activation(h.t - v.t - DELAY, v.rr) * (v.kind === "pvc" ? 0.8 : 1) : 0, ta = h.lastA(h.t), sa = ta == null ? 9 : h.t - ta - 0.03, a = sa > 0 && sa < 0.17 ? Math.sin(Math.PI * sa / 0.17) : 0;
        h.act = e; h.atr = a; h.Plv = e * p.ees * (h.V - VC.V0) + (1 - e) * VC.A * (Math.exp(VC.B * (h.V - VC.V0)) - 1); h.Pla = (0.16 + 0.12 * a) * (h.Va - 5);
        const ra = p.valve === "as" ? 0.24 : 0.012, dA = h.Plv - h.Pao, dM = h.Pla - h.Plv; h.Qa = dA > 0 ? dA / (ra + 0.035) : 0; h.Qm = dM > 0 ? dM / RM * 0.35 : 0; h.Qr = p.valve === "mr" && dM < 0 ? -dM / 0.55 : 0;
        const aortic = h.Qa > 0, mitral = h.Qm > 0; h.root = h.Pao + h.Qa * 0.035;
        if (v && h.seen !== v && !mitral && e > 0.02) { h.seen = v; if (h.cur) close(); h.cur = {t: h.t, edv: h.V, sv: 0, hi: 0, lo: h.Pao, min: h.V, peak: 0}; sound("s1", 1); } if (h.aortic && !aortic) sound("s2", 1); h.mitral = mitral; h.aortic = aortic;
        const back = h.Qr, run = (h.Pao - VEN) / p.svr; h.V += (h.Qm - h.Qa - back) * dt; h.Va += ((p.preload - h.Pla) / RPV - h.Qm + back) * dt; h.Pao += (h.Qa - run) / CA * dt;
        if (h.cur) { const c = h.cur; c.sv += h.Qa * dt; c.hi = Math.max(c.hi, h.root); c.lo = Math.min(c.lo, h.Pao); c.min = Math.min(c.min, h.V); c.peak = Math.max(c.peak, h.Plv); }
        h.t += dt;
    };
    const sound = (kind, g) => { const last = h.sounds.at(-1); if (last && last.kind === kind && h.t - last.t < 0.12) return; h.sounds.push({t: h.t, kind, g}); if (h.sounds.length > 80) h.sounds.shift(); };
    const close = () => { const c = h.cur; h.beats.push({...c, T: h.t - c.t}); if (h.beats.length > 12) h.beats.shift(); };
    /** Son zərbələrin orta göstəriciləri. */
    h.stats = (n = 6) => { const b = h.beats.slice(-n); if (!b.length) return null; const m = k => b.reduce((s, q) => s + q[k], 0) / b.length, T = m("T"), sv = m("sv"), edv = m("edv"), esv = m("min"), hi = m("hi"), lo = m("lo"); return {hr: 60 / T, sv, edv, esv, ef: (edv - esv) / edv * 100, co: sv / T * 0.06, sys: hi, dia: lo, map: lo + (hi - lo) / 3, peak: m("peak"), grad: m("peak") - hi}; };
    /** EKQ, mV (II aparma). */
    h.ecg = t => {
        let s = 0; for (const a of h.atria) { const d = t - a; if (d > -0.1 && d < 0.3) s += 0.16 * bump(d, 0.045, 0.028); }
        for (const v of h.vents) { const d = t - v.t; if (d < -0.15 || d > 0.8) continue; const q = Math.sqrt(Math.max(0.33, Math.min(1.2, v.rr))); if (v.kind === "n") s += -0.09 * bump(d, -0.026, 0.009) + 1.15 * bump(d, 0, 0.012) - 0.24 * bump(d, 0.027, 0.01) + 0.28 * bump(d, 0.3 * q, 0.055 * q); else s += (v.kind === "pvc" ? 1.45 : 0.8) * bump(d, 0.02, 0.045) - 0.45 * bump(d, 0.12, 0.04) - (v.kind === "pvc" ? 0.38 : 0.25) * bump(d, 0.34, 0.07); }
        if (p.rhythm === "af") s += 0.045 * Math.sin(t * 38.2) + 0.035 * Math.sin(t * 51.7 + 1) + 0.025 * Math.sin(t * 29.3 + 2); return s;
    };
    return h;
}
/** Dayanıqlı hal: model 14 s işlədilir, son 6 zərbə ortalanır. */
export function steady(params) { const h = createHeart(params); for (let i = 0; i < 14000; i++) h.step(); return h.stats(); }

export const SITES = {aortic: {name: "Aorta nöqtəsi", s1: 0.45, s2: 1, as: 1, mr: 0.15}, pulm: {name: "Ağciyər arteriyası nöqtəsi", s1: 0.4, s2: 0.95, as: 0.6, mr: 0.15}, tri: {name: "Üçtaylı qapaq nöqtəsi", s1: 0.85, s2: 0.5, as: 0.25, mr: 0.45}, mitral: {name: "Zirvə (mitral nöqtə)", s1: 1, s2: 0.45, as: 0.3, mr: 1}};
/** Küyün gücü 0…1 (qapaqdan keçən turbulent axın). */
export const murmur = h => (h.p.valve === "as" ? Math.min(1, h.Qa / 280) : h.p.valve === "mr" ? Math.min(1, h.Qr / 230) : 0);
/** İki işarə hansı hadisələrin üstündədir? */
export function measure(kind, t1, t2, h, tol = 0.045) {
    const a = Math.min(t1, t2), b = Math.max(t1, t2), near = (list, t) => list.filter(x => Math.abs(x - t) <= tol).sort((x, y) => Math.abs(x - t) - Math.abs(y - t))[0];
    if (kind === "rr") { const R = h.vents.map(v => v.t), x = near(R, a), y = near(R, b); return x != null && y != null && x !== y && !R.some(r => r > x + 1e-6 && r < y - 1e-6) ? {v: b - a} : null; }
    const s1 = h.sounds.filter(s => s.kind === "s1").map(s => s.t), s2 = h.sounds.filter(s => s.kind === "s2").map(s => s.t), x = near(s1, a), y = near(s2, b); return x != null && y != null && y - x > 0 && y - x < 0.5 ? {v: b - a} : null;
}
