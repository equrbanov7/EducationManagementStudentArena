// Kimya · Reaksiya masası — qabın kimyəvi modeli.
// Hər qab: həll olmuş və bərk maddələrin mol miqdarı (n, s), mayenin həcmi V (mL), temperatur T,
// tıxaclı qabda qaz fazası (mol) və təzyiq. Hər addımda (≤25 ms):
//  • qabdakı maddələrə uyğun reaksiyalar sürət qanunu ilə irəliləyir (məhdudlaşdırıcı reagent tükənəndə dayanır);
//  • reaksiya istiliyi −ΔH·ξ, qızdırıcının gücü və ətrafa istilik itkisi (Nyuton) → T = Q / C;
//  • həll olma (T-dən asılı) çöküntü ilə məhlul arasında tarazlığı saxlayır; çöküntü asılı haldan dibə çökür;
//  • ayrılan qaz: açıq qabda çıxır (köpük əmələ gətirir), bağlı qabda p = nRT/V + p(H₂O buxarı);
//  • su 100 °C-də qaynayır (artıq istilik buxarlanmaya gedir, 2257 J/q).
import {SPECIES, ROOM, VM20, IONS, solubility, isPrecip} from "./reactions_data.js";
import {candidates, maxExtent, strongAcid} from "./reactions_rules.js";

export const RGAS = 0.082057;   // L·atm/(mol·K)
const ACID_ML_PER_MOL = 53.3;    // qatı H₂SO₄: 98,08 q/mol ÷ 1,84 q/mL
const SUBSTEP = 0.025;

export function pvap(T) {
    const [A, B, C] = T < 100 ? [8.07131, 1730.63, 233.426] : [8.14019, 1810.94, 244.485];
    return Math.pow(10, A - B / (C + Math.min(T, 370))) / 760;
}

export function newVessel(def) {
    return {
        def, id: def.id, n: {}, s: {}, susp: {}, added: {}, V: 0, T: ROOM, sealed: false, head: {}, broken: false,
        foam: 0, foamTau: 1, gasTotal: 0, P: 1, pH: null, rxs: {},
        obs: {gas: {}, ppt: {}, power: 0, boil: 0, overflow: 0, colorT: 0, dissolveT: 0, splatterT: 0, overflowT: 0},
        acc: {gas: {}, ppt: {}, heat: 0, boil: 0, over: 0, overLiq: 0, dis: 0},
        color: {hex: "#eef7fb", alpha: 0.3, turb: 0}, colorRef: null, colorClock: 0, spill: [],
    };
}

const SNAP = ["n", "s", "susp", "added", "V", "T", "sealed", "head", "broken", "foam", "gasTotal"];
export function snapshot(v) {
    const o = {};
    for (const k of SNAP) o[k] = typeof v[k] === "object" ? round(v[k]) : v[k];
    o.rxs = {};
    for (const [id, r] of Object.entries(v.rxs)) if (r.active || r.lastEnd > 0) o.rxs[id] = [r.active ? 1 : 0, +r.lastEnd.toFixed(2), +r.xi.toPrecision(5), +r.xiStart.toPrecision(5), +r.T0.toFixed(1)];
    return o;
}
function round(obj) {
    const o = {};
    for (const [k, x] of Object.entries(obj)) if (Math.abs(x) > 1e-12) o[k] = Number(x.toPrecision(6));
    return o;
}
export function restore(v, o) {
    if (!o) return;
    for (const k of SNAP) {
        if (o[k] === undefined) continue;
        if (typeof v[k] === "object") v[k] = Object.fromEntries(Object.entries(o[k] || {}).filter(([id, x]) => (SPECIES[id] || k === "head") && Number.isFinite(x)));
        else v[k] = o[k];
    }
    v.V = Math.max(0, Number(v.V) || 0); v.T = Number.isFinite(v.T) ? v.T : ROOM;
    v.rxSeed = o.rxs && typeof o.rxs === "object" ? o.rxs : null;
}

export const dissolved = (v, id) => Math.max(0, (v.n[id] || 0) - (v.s[id] || 0));
export const waterMol = v => Math.max(0, v.V - (v.n.H2SO4c || 0) * ACID_ML_PER_MOL) / 18.02;
const VL = v => Math.max(v.V, 0.5) / 1000;

function heatCap(v) {
    let c = v.V * 4.18 + v.def.glassC;
    for (const [id, x] of Object.entries(v.s)) c += x * (SPECIES[id]?.M || 50) * 0.8;
    return c;
}
export function solidVol(v) {
    let ml = 0;
    for (const [id, x] of Object.entries(v.s)) ml += x * (SPECIES[id]?.M || 50) / (SPECIES[id]?.rho || 2.5);
    return ml;
}
export const isEmpty = v => v.V < 0.05 && Object.values(v.n).every(x => x < 1e-9);

// ── reaksiya sürətləri üçün kontekst (qab başına bir dəfə yaradılır) ─────────
function rateCtx(v) {
    const ions = {};
    const C = {
        v, ions, VL: 0, T: ROOM, mix: 1, stir: 0,
        n: id => v.n[id] || 0,
        solid: id => v.s[id] || 0,
        have(id, from) {
            if (from === "s") return v.s[id] || 0;
            if (from === "w") return waterMol(v);
            if (from === "l") return v.n[id] || 0;
            return dissolved(v, id);
        },
        conc: id => dissolved(v, id) / C.VL,
        ion: k => (ions[k] || 0) / C.VL,
        sol: s => solubility(s, C.T),
        arr: Ea => Math.exp((Ea * 1000 / 8.314) * (1 / 293.15 - 1 / (C.T + 273.15))),
        water: () => waterMol(v),
        acid() {
            let h = 0;
            for (const id of Object.keys(v.n)) if (strongAcid(id)) h += dissolved(v, id) * (SPECIES[id].x || 1);
            return h / C.VL;
        },
        refresh(env) {
            C.VL = VL(v); C.T = v.T; C.stir = env.stir || 0;
            C.mix = 1.4 + 5 * C.stir + (env.pouring ? 2 : 0) + (v.obs.boil > 0.01 ? 2 : 0);
            for (const k in ions) ions[k] = 0;
            for (const id of Object.keys(v.n)) {
                const s = SPECIES[id];
                if (!s?.salt) continue;
                const d = dissolved(v, id);
                if (d <= 0) continue;
                ions[s.cat] = (ions[s.cat] || 0) + d * s.x;
                ions[s.an] = (ions[s.an] || 0) + d * s.y;
            }
        },
    };
    return C;
}

function seedRec(v, rx, now) {
    const rec = {rx, xi: 0, rate: 0, active: false, quiet: 0, lastEnd: -99, xiStart: 0, T0: v.T, seen: now};
    const s = v.rxSeed?.[rx.id];
    if (Array.isArray(s)) Object.assign(rec, {active: !!s[0], lastEnd: Number(s[1]) || -99, xi: Number(s[2]) || 0, xiStart: Number(s[3]) || 0, T0: Number(s[4]) || v.T, rate: s[0] ? 1e-6 : 0});
    return rec;
}

function presentSets(v) {
    const dis = new Set(), sol = new Set();
    for (const [id, x] of Object.entries(v.n)) {
        if (x <= 1e-10) continue;
        const s = v.s[id] || 0;
        if (x - s > 1e-10 && !isPrecip(SPECIES[id])) dis.add(id);
        if (s > 1e-10) sol.add(id);
    }
    return {dis, sol, water: v.V > 0.3};
}

function applyRx(v, rx, xi, acc, C) {
    let heat = 0;
    for (const t of rx.re) {
        const d = t.nu * xi;
        if (t.from === "w") { v.V = Math.max(0, v.V - d * 18.02); continue; }
        v.n[t.id] = Math.max(0, (v.n[t.id] || 0) - d);
        if (t.from === "s") {
            v.s[t.id] = Math.max(0, (v.s[t.id] || 0) - d);
            if (v.susp[t.id]) v.susp[t.id] = Math.min(v.susp[t.id], v.s[t.id]);
        } else if ((v.s[t.id] || 0) > v.n[t.id]) v.s[t.id] = v.n[t.id];
    }
    for (const t of rx.pr) {
        const d = t.nu * xi, s = SPECIES[t.id];
        if (t.id === "H2O") { v.V += d * 18.02; continue; }
        if (s.st === "g") { acc.gas[t.id] = (acc.gas[t.id] || 0) + d; continue; }
        v.n[t.id] = (v.n[t.id] || 0) + d;
        if (s.metal || s.fixed || isPrecip(s)) {
            const room = s.salt ? Math.max(0, C.sol(s) * C.VL - dissolved(v, t.id) + d) : 0;
            const solid = Math.max(0, d - room);
            if (solid <= 0) continue;
            v.s[t.id] = (v.s[t.id] || 0) + solid;
            if (!s.metal) v.susp[t.id] = (v.susp[t.id] || 0) + solid;
            acc.ppt[t.id] = (acc.ppt[t.id] || 0) + solid;
            if (s.salt) heat += -(s.dfHs - s.dfHaq) * 1000 * solid;
        }
    }
    return heat;
}

function relaxPhases(v, h, C, acc) {
    let heat = 0;
    for (const id of Object.keys(v.n)) {
        const s = SPECIES[id];
        if (!s || s.metal || s.fixed || s.s20 == null) continue;
        const n = v.n[id] || 0, cur = Math.min(n, v.s[id] || 0);
        const eq = Math.max(0, n - C.sol(s) * C.VL);
        let ds = 0;
        if (eq > cur) ds = (eq - cur) * Math.min(1, (s.cryst ?? 8) * h);
        else if (eq < cur) ds = -(cur - eq) * Math.min(1, (s.dissolve ?? 0.4) * (1 + 3 * C.stir) * (1 + Math.max(0, v.T - 20) / 30) * h);
        if (!ds) { v.s[id] = cur; continue; }
        const next = Math.max(0, cur + ds);
        heat += -(s.dfHs - s.dfHaq) * 1000 * (next - cur);
        if (next > cur) { v.susp[id] = (v.susp[id] || 0) + (next - cur); acc.ppt[id] = (acc.ppt[id] || 0) + (next - cur); }
        else {
            v.susp[id] = cur > 0 ? (v.susp[id] || 0) * (next / cur) : 0;
            if (s.insol) acc.dis += cur - next;
        }
        v.s[id] = next;
    }
    // asılı hissəciklər dibə çökür; qarışdırma onları yenidən qaldırır
    for (const id of Object.keys(v.susp)) {
        const s = SPECIES[id], tot = v.s[id] || 0;
        let u = Math.min(v.susp[id], tot);
        u += (tot - u) * C.stir * 1.6 * h;
        u -= u * h / (s?.settle ?? 8) * (1 - 0.85 * C.stir);
        if (v.V < 0.3) u = 0;
        v.susp[id] = Math.max(0, u);
    }
    return heat;
}

function foaminess(v, gasId) {
    const soap = v.n.Soap || 0;
    const base = gasId === "CO2" ? 0.25 : gasId === "O2" ? 0.14 : 0.03;
    const tau = gasId === "CO2" ? 2.5 : gasId === "O2" ? 1.6 : 0.6;
    if (soap > 0.15) return {phi: Math.max(base, Math.min(0.88, 0.6 + soap * 0.1)), tau: 30};
    return {phi: base, tau};
}

/** Bir zaman addımı. env: {heatW, plateT, stir, pouring}. Qaytarır: hadisələr siyahısı. */
export function step(v, dt, env, now) {
    const ev = [];
    if (v.broken || dt <= 0) return ev;
    v.C ??= rateCtx(v);
    const C = v.C, acc = v.acc;
    const N = Math.max(1, Math.ceil(dt / SUBSTEP)), h = dt / N;
    for (let i = 0; i < N; i++) {
        C.refresh(env);
        let heat = 0;
        const list = candidates(presentSets(v));
        const gsub = {}, sub = {gas: gsub, ppt: acc.ppt};
        for (const rx of list) {
            const r = rx.rate(C);
            const rec = (v.rxs[rx.id] ??= seedRec(v, rx, now));
            rec.rx = rx; rec.seen = now;
            if (!(r > 0)) continue;
            const xm = maxExtent(rx, C);
            rec.xmax = xm;
            const xi = Math.min(r * h, xm);
            if (!(xi > 0)) continue;
            heat += applyRx(v, rx, xi, sub, C) - rx.dH * 1000 * xi;
            rec.xi += xi; rec.acc = (rec.acc || 0) + xi;
        }
        heat += relaxPhases(v, h, C, acc);
        // istilik balansı
        const Ct = heatCap(v);
        let Q = heat + (env.heatW || 0) * h - v.def.kcool * (v.T - ROOM) * h;
        if (env.plateT != null) Q += 4 * (env.plateT - v.T) * h;
        acc.heat += heat;
        v.T += Q / Ct;
        if (!v.sealed && v.V > 0.02 && v.T > 100) {
            const excess = (v.T - 100) * Ct, m = Math.min(v.V, excess / 2257);
            v.V -= m; acc.boil += m;
            v.T = 100 + (excess - m * 2257) / Ct;
        }
        v.T = Math.max(-5, Math.min(450, v.T));
        // qaz və köpük
        let gmol = 0, main = null, best = 0;
        for (const [id, x] of Object.entries(gsub)) {
            acc.gas[id] = (acc.gas[id] || 0) + x;
            if (v.sealed) v.head[id] = (v.head[id] || 0) + x;
            if (x > best) { best = x; main = id; }
            gmol += x;
        }
        if (gmol > 0) {
            v.gasTotal += gmol * VM20 * 1000;
            if (v.V > 0.3) {
                const f = foaminess(v, main);
                v.foam += f.phi * gmol * RGAS * (v.T + 273.15) * 1000 / Math.max(1, v.P);
                v.foamTau = Math.max(v.foamTau * 0.98, f.tau);
            }
        }
        v.foam -= v.foam * h / Math.max(0.3, v.foamTau);
        if (!(v.n.Soap > 0.15)) v.foamTau += (1 - v.foamTau) * h * 0.2;
        overflow(v, ev);
    }
    finishFrame(v, dt, ev, now);
    return ev;
}

/** Köpük və ya maye qabın ağzından aşır: aşan hissə masaya tökülür (spill siyahısı). */
function overflow(v, ev) {
    const cap = v.def.cap, solids = solidVol(v);
    if (v.V + solids > cap) {
        const over = v.V + solids - cap;
        const por = takePortion(v, over / Math.max(v.V, 1e-6));
        v.spill.push({V: por.V, foam: 0, color: v.color.hex});
        v.acc.overLiq += over;
    }
    const free = Math.max(0, cap - v.V - solids);
    if (v.foam > free) {
        if (v.sealed) { v.foam = free * 0.95; return; }
        const over = v.foam - free;
        v.foam = free;
        const loss = Math.min(v.V * 0.4, over * 0.05);
        if (loss > 0) takePortion(v, loss / Math.max(v.V, 1e-6));
        v.spill.push({V: loss, foam: over, color: v.color.hex});
        v.acc.over += over;
    }
}

function smooth(cur, target, dt, tau = 0.6) { return cur + (target - cur) * Math.min(1, dt / tau); }

function finishFrame(v, dt, ev, now) {
    const o = v.obs, acc = v.acc;
    for (const id of new Set([...Object.keys(o.gas), ...Object.keys(acc.gas)])) o.gas[id] = smooth(o.gas[id] || 0, (acc.gas[id] || 0) / dt, dt);
    for (const id of new Set([...Object.keys(o.ppt), ...Object.keys(acc.ppt)])) o.ppt[id] = smooth(o.ppt[id] || 0, (acc.ppt[id] || 0) / dt, dt, 1.2);
    o.power = smooth(o.power, acc.heat / dt, dt, 0.8);
    const wasBoil = o.boil > 0.02;
    o.boil = smooth(o.boil, acc.boil / dt, dt, 0.5);
    o.overflow = smooth(o.overflow, acc.over / dt, dt, 0.4);
    o.overflowLiq = smooth(o.overflowLiq || 0, acc.overLiq / dt, dt, 0.4);
    const over = acc.over + acc.overLiq;
    if (over > 0 && o.overflowT <= 0) ev.push({type: "overflow", foam: acc.over > acc.overLiq});
    o.overflowT = over > 0 ? 2.5 : Math.max(0, o.overflowT - dt);
    if (acc.dis / dt > 2e-6) o.dissolveT = 2;
    else o.dissolveT = Math.max(0, o.dissolveT - dt);
    if (!wasBoil && o.boil > 0.02) ev.push({type: "boil"});
    o.splatterT = Math.max(0, o.splatterT - dt);
    v.acc = {gas: {}, ppt: {}, heat: 0, boil: 0, over: 0, overLiq: 0, dis: 0};
    // reaksiyaların başlanması/bitməsi
    for (const rec of Object.values(v.rxs)) {
        const r = (rec.acc || 0) / dt;
        rec.acc = 0;
        rec.rate = smooth(rec.rate, r, dt, 0.5);
        const rel = rec.rate / Math.max(1e-12, rec.xmax || 0);
        if (!rec.active && rec.rate > 2e-7 && rel > 0.003) {
            rec.active = true; rec.quiet = 0; rec.xiStart = rec.xi; rec.T0 = v.T; rec.peak = 0;
            if (now - rec.lastEnd > 4) ev.push({type: "start", rec});
        } else if (rec.active) {
            rec.peak = Math.max(rec.peak || 0, rec.rate);
            rec.quiet = rec.rate < 5e-8 || rel < 0.001 ? rec.quiet + dt : 0;
            if (rec.quiet > 1.5) { rec.active = false; rec.lastEnd = now; ev.push({type: "end", rec, xi: rec.xi - rec.xiStart}); }
        }
        if (!rec.active && now - rec.seen > 30 && now - rec.lastEnd > 30) delete v.rxs[rec.rx.id];
    }
    // təzyiq
    if (v.sealed) {
        const VhL = Math.max(0.002, (v.def.cap - v.V - v.foam * 0.1 - solidVol(v)) / 1000);
        let n = 0;
        for (const x of Object.values(v.head)) n += x;
        v.P = n * RGAS * (v.T + 273.15) / VhL + (v.V > 0.05 ? pvap(v.T) : 0);
        if (v.def.pmax && v.P >= v.def.pmax) ev.push({type: "burst"});
    } else v.P = 1;
    // rəng və pH (təxminən 4 dəfə/s)
    v.colorClock -= dt;
    if (v.colorClock <= 0) {
        v.colorClock = 0.25;
        v.pH = computePH(v);
        v.color = liquidColor(v);
        const ref = v.colorRef;
        if (ref && colorDist(ref, v.color.hex) > 22) { o.colorT = 2.5; }
        if (!ref || colorDist(ref, v.color.hex) > 4) v.colorRef = v.color.hex;
        o.colorT = Math.max(0, o.colorT - 0.25);
    }
}

// ── əlavə etmə, götürmə ─────────────────────────────────────────────────
/** por: {n:{id:mol həll olmuş}, s:{id:mol bərk}, susp:{}, V (mL), T}. Qaytarır: hadisə və ya null. */
export function addPortion(v, por) {
    let event = null;
    const acidMl = (v.n.H2SO4c || 0) * ACID_ML_PER_MOL;
    const aqueous = por.V > 0 && !(por.n?.H2SO4c > 0);
    if (aqueous && acidMl > 0.5 && waterMol(v) * 18.02 < acidMl * 1.5) {
        if (v.obs.splatterT <= 0) event = "splatter";
        v.obs.splatterT = 2;
    }
    const c0 = heatCap(v);
    let cAdd = (por.V || 0) * 4.18;
    for (const [id, x] of Object.entries(por.s || {})) cAdd += x * (SPECIES[id]?.M || 50) * 0.8;
    if (c0 + cAdd > 0) v.T = (c0 * v.T + cAdd * (por.T ?? ROOM)) / (c0 + cAdd);
    for (const [id, x] of Object.entries(por.n || {})) v.n[id] = (v.n[id] || 0) + x;
    for (const [id, x] of Object.entries(por.s || {})) {
        v.n[id] = (v.n[id] || 0) + x;
        v.s[id] = (v.s[id] || 0) + x;
        if (!por.susp?.[id] && !por.fromVessel) v.added[id] = (v.added[id] || 0) + x;
    }
    for (const [id, x] of Object.entries(por.susp || {})) v.susp[id] = (v.susp[id] || 0) + x;
    v.V += por.V || 0;
    v.foam += por.foam || 0;
    v.colorClock = 0;
    return event;
}

/** Qabdan mayenin `frac` hissəsini (həll olmuşlar + asılı çöküntü) götürür; all — dibdəkilərlə birlikdə. */
export function takePortion(v, frac, all = false) {
    frac = Math.max(0, Math.min(1, frac));
    const por = {n: {}, s: {}, susp: {}, V: v.V * frac, T: v.T, foam: v.foam * frac, fromVessel: true};
    for (const id of Object.keys(v.n)) {
        const n = v.n[id] || 0, s = Math.min(n, v.s[id] || 0), u = Math.min(s, v.susp[id] || 0);
        const takeD = (n - s) * frac, takeS = all ? s * frac : u * frac;
        if (takeD > 0) { por.n[id] = takeD; v.n[id] = n - takeD; }
        if (takeS > 0) {
            por.s[id] = takeS; por.susp[id] = all ? Math.min(takeS, u * frac) : takeS;
            v.n[id] -= takeS; v.s[id] = s - takeS; v.susp[id] = Math.max(0, u - por.susp[id]);
            if (v.added[id]) v.added[id] = Math.max(0, v.added[id] * (1 - takeS / Math.max(s, 1e-12)));
        }
    }
    v.V -= por.V; v.foam -= por.foam;
    if (v.V < 1e-6) v.V = 0;
    v.colorClock = 0;
    return por;
}

export function clearVessel(v, broken = false) {
    Object.assign(v, {n: {}, s: {}, susp: {}, added: {}, V: 0, T: ROOM, foam: 0, head: {}, sealed: false, P: 1, broken, gasTotal: 0, rxs: {}, pH: null});
    v.obs = newVessel(v.def).obs;
    v.color = liquidColor(v); v.colorRef = null; v.spill = []; v.rxSeed = null;
}

export function seal(v) {
    const VhL = Math.max(0.002, (v.def.cap - v.V - solidVol(v)) / 1000);
    const pAir = Math.max(0.05, 1 - (v.V > 0.05 ? pvap(v.T) : 0));
    v.head = {air: pAir * VhL / (RGAS * (v.T + 273.15))};
    v.sealed = true;
}
export function unseal(v) { const p = v.P; v.sealed = false; v.head = {}; v.P = 1; return p; }

// ── pH (yük balansı, zəif turşu/əsaslar daxil) ───────────────────────────
const KW = 1e-14, KA_AC = 1.75e-5, K1 = 4.45e-7, K2 = 4.69e-11, KA_FE = 6.3e-3, KA_CU = 3e-8;
const STRONG_AN = new Set(["Cl", "I", "NO3", "SO4", "SCN", "MnO4"]);
export function computePH(v) {
    if (v.V < 0.3) return null;
    const vl = VL(v);
    let D = 0, A = 0, Ct = 0, Fe = 0, Cu = 0;
    for (const id of Object.keys(v.n)) {
        const s = SPECIES[id], d = dissolved(v, id);
        if (d <= 0) continue;
        if (id === "H2SO4c") { D -= 2 * d; continue; }
        if (!s?.salt || s.complex) continue;
        if (s.cat !== "H") D += IONS[s.cat].q * s.x * d;
        if (STRONG_AN.has(s.an)) D -= -IONS[s.an].q * s.y * d;
        else if (s.an === "CH3COO") A += s.y * d;
        else if (s.an === "CO3" || s.an === "HCO3") Ct += s.y * d;
        if (s.cat === "Fe") Fe += s.x * d;
        if (s.cat === "Cu") Cu += s.x * d;
    }
    D /= vl; A /= vl; Ct /= vl; Fe /= vl; Cu /= vl;
    const f = hh => D + hh - KW / hh - A * KA_AC / (KA_AC + hh) - Ct * (K1 * hh + 2 * K1 * K2) / (hh * hh + K1 * hh + K1 * K2)
        - Fe * KA_FE / (KA_FE + hh) - Cu * KA_CU / (KA_CU + hh);
    let lo = -15, hi = 1.5;
    for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (f(Math.pow(10, mid)) > 0) hi = mid; else lo = mid;
    }
    return -(lo + hi) / 2;
}

// ── rəng (Ber–Lamber üzrə udulma + asılı hissəciklərin bulanıqlığı) ──────────
const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbHex = c => "#" + c.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
function colorDist(a, b) { const x = hexRgb(a), y = hexRgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); }
function absorb(A, [hex, cref], c, path) {
    const t = hexRgb(hex);
    for (let i = 0; i < 3; i++) A[i] += (c / cref) * -Math.log(Math.max(0.02, t[i] / 255)) * path;
}
export function liquidColor(v, pathOverride) {
    const path = pathOverride ?? Math.max(0.3, (v.def.type === "flask" ? 0.8 : v.def.w / 90));
    const A = [0, 0, 0], vl = VL(v);
    const ions = {};
    for (const id of Object.keys(v.n)) {
        const s = SPECIES[id], d = dissolved(v, id);
        if (d <= 0 || !s) continue;
        if (s.salt && !s.complex) {
            ions[s.cat] = (ions[s.cat] || 0) + s.x * d;
            ions[s.an] = (ions[s.an] || 0) + s.y * d;
        } else if (s.color) absorb(A, s.color, d / vl, path);
        else if (id === "H2SO4c") A.forEach((_, i) => { A[i] += 0.04 * path; });
    }
    for (const [k, x] of Object.entries(ions)) if (IONS[k]?.color) absorb(A, IONS[k].color, x / vl, path);
    if (v.n.Php > 0 && v.pH != null) {
        const pink = 1 / (1 + Math.pow(10, 9.3 - v.pH));
        absorb(A, ["#e8459a", 3e-5], (v.n.Php / vl) * pink, path);
    }
    const base = [214, 236, 248];
    const trans = base.map((b, i) => b * Math.exp(-A[i]));
    let mass = 0, tc = [0, 0, 0];
    for (const [id, u] of Object.entries(v.susp)) {
        const s = SPECIES[id];
        if (!s || u <= 0) continue;
        const g = u * s.M * (s.bulk ?? 10) / 10;
        mass += g;
        const c = hexRgb(s.color || "#ffffff");
        for (let i = 0; i < 3; i++) tc[i] += c[i] * g;
    }
    const turb = 1 - Math.exp(-1.25 * (mass / vl) * Math.max(0.6, path));
    if (mass > 0) tc = tc.map(x => x / mass);
    const rgb = trans.map((x, i) => x + (tc[i] - x) * turb);
    const absAvg = 1 - (Math.exp(-A[0]) + Math.exp(-A[1]) + Math.exp(-A[2])) / 3;
    return {hex: rgbHex(rgb), alpha: Math.min(0.95, 0.46 + 0.5 * Math.max(absAvg, turb)), turb};
}

/** Qabdakı maddələrin siyahısı (panel və lövhə üçün). */
export function contents(v) {
    const out = [];
    const vl = VL(v);
    for (const [id, n] of Object.entries(v.n)) {
        if (n < 1e-9) continue;
        const s = SPECIES[id], sol = Math.min(n, v.s[id] || 0), d = n - sol;
        if (isPrecip(s) ? d > 1e-5 && d > 0.05 * n : d > 1e-9) out.push({id, st: id === "H2SO4c" ? "m" : "aq", n: d, c: id === "H2SO4c" ? null : d / vl});
        if (sol > 1e-9) out.push({id, st: "b", n: sol, precip: isPrecip(s) && !(v.added[id] > 0 && sol <= v.added[id] * 1.0001)});
    }
    out.sort((a, b) => b.n - a.n);
    return out;
}

/** Aktiv və son reaksiyalar (məhdudlaşdırıcı reagentlə). */
export function reactionList(v, now) {
    const list = Object.values(v.rxs).filter(r => r.active || (r.lastEnd > 0 && now - r.lastEnd < 25));
    list.sort((a, b) => (b.active - a.active) || (b.xi - a.xi));
    return list.slice(0, 4).map(r => {
        let lim = null, best = Infinity;
        for (const t of r.rx.re) {
            const C = v.C;
            if (!C || t.from === "w") continue;
            const k = C.have(t.id, t.from) / t.nu;
            if (k < best) { best = k; lim = t.id; }
        }
        return {rec: r, lim, left: best};
    });
}
