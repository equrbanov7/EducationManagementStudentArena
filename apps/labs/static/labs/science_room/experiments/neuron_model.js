// Neyronun impulsu — saf model. Hodckin–Haksli tənlikləri (1952, kalamarın nəhəng aksonu):
//   C·dV/dt = I − gNa·m³h·(V − ENa) − gK·n⁴·(V − EK) − gL·(V − EL),   dx/dt = φ·(αₓ(1 − x) − βₓx)
// Vahidlər: mV, ms, µA/sm², mS/sm², µF/sm². φ = 3^((T − 6,3)/10). RK4, addım 0,01 ms.
// Aksonda yayılma sadələşdirilib: impulsun forması somadakı kimidir, yalnız x/v qədər gecikir;
// sürət empirikdir (37 °C): mielinsiz v = 2,1·√d, mielinli v = 6·d (d — µm, v — m/s; Hörş qaydası).

export const HH = {C: 1, gNa: 120, gK: 36, gL: 0.3, ENa: 50, EK: -77, EL: -54.387, T0: 6.3, q10: 3};
export const PULSE = 1;               // bir stimulun müddəti, ms
export const PRE = 2;                 // stimuldan əvvəl sükut, ms
export const AXON = 20;               // aksonun uzunluğu, mm
export const NODES = 20;              // Ranvye düyünlərinin sayı (1 mm-dən bir)
export const SPIKE = -20;             // impuls sayılması üçün keçilməli gərginlik, mV
export const MODES = {single: {span: 25, rate: 6}, double: {span: 50, rate: 12}, step: {span: 150, rate: 30}};

const vtrap = (x, y) => (Math.abs(x / y) < 1e-6 ? y * (1 - x / y / 2) : x / (Math.exp(x / y) - 1));
export function rates(V) {
    return {
        am: 0.1 * vtrap(-(V + 40), 10), bm: 4 * Math.exp(-(V + 65) / 18),
        ah: 0.07 * Math.exp(-(V + 65) / 20), bh: 1 / (1 + Math.exp(-(V + 35) / 10)),
        an: 0.01 * vtrap(-(V + 55), 10), bn: 0.125 * Math.exp(-(V + 65) / 80),
    };
}
export function steady(V) { const r = rates(V); return {m: r.am / (r.am + r.bm), h: r.ah / (r.ah + r.bh), n: r.an / (r.an + r.bn)}; }

/** p: {T, ttx, tea} — temperatur °C, bloklanma payları 0…1. */
export function currents(s, p) {
    return {
        Na: HH.gNa * (1 - (p.ttx || 0)) * s[1] ** 3 * s[2] * (s[0] - HH.ENa),
        K: HH.gK * (1 - (p.tea || 0)) * s[3] ** 4 * (s[0] - HH.EK),
        L: HH.gL * (s[0] - HH.EL),
    };
}
function deriv(s, I, p, phi, out) {
    const r = rates(s[0]), i = currents(s, p);
    out[0] = (I - i.Na - i.K - i.L) / HH.C;
    out[1] = phi * (r.am * (1 - s[1]) - r.bm * s[1]);
    out[2] = phi * (r.ah * (1 - s[2]) - r.bh * s[2]);
    out[3] = phi * (r.an * (1 - s[3]) - r.bn * s[3]);
}
const k1 = [0, 0, 0, 0], k2 = [0, 0, 0, 0], k3 = [0, 0, 0, 0], k4 = [0, 0, 0, 0], tmp = [0, 0, 0, 0];
export function step(s, I, dt, p) {
    const phi = Math.pow(HH.q10, ((p.T ?? HH.T0) - HH.T0) / 10);
    deriv(s, I, p, phi, k1);
    for (let i = 0; i < 4; i++) tmp[i] = s[i] + (dt / 2) * k1[i]; deriv(tmp, I, p, phi, k2);
    for (let i = 0; i < 4; i++) tmp[i] = s[i] + (dt / 2) * k2[i]; deriv(tmp, I, p, phi, k3);
    for (let i = 0; i < 4; i++) tmp[i] = s[i] + dt * k3[i]; deriv(tmp, I, p, phi, k4);
    for (let i = 0; i < 4; i++) s[i] += (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    return s;
}
/** Sükunət halı: cərəyansız 60 ms gözlənir (dərmanlar sükunəti azacıq dəyişir). */
export function rest(p = {}) {
    const g = steady(-65), s = [-65, g.m, g.h, g.n];
    for (let i = 0; i < 3000; i++) step(s, 0, 0.02, p);
    return s;
}
export function stimulus(o, t) {
    if (o.mode === "step") return t >= PRE ? o.I : 0;
    const on = a => t >= a && t < a + PULSE;
    return on(PRE) || (o.mode === "double" && on(PRE + o.gap)) ? o.I : 0;
}

/** Bütün sınaq əvvəlcədən hesablanır, səhnə onu sonra oxudur. o: {mode, I, gap, T, ttx, tea} */
export function trial(o) {
    const span = MODES[o.mode].span, dt = 0.01, every = 5, s = rest(o), n = Math.round(span / dt), rec = {dt: dt * every, V: [], m: [], h: [], n: [], Na: [], K: [], I: []};
    const V0 = s[0], spikes = [];
    let up = false, top = -999, topT = 0, max = -999;
    for (let i = 0; i <= n; i++) {
        const t = i * dt, I = stimulus(o, t);
        if (i % every === 0) { const c = currents(s, o); rec.V.push(s[0]); rec.m.push(s[1]); rec.h.push(s[2]); rec.n.push(s[3]); rec.Na.push(c.Na); rec.K.push(c.K); rec.I.push(I); }
        if (s[0] > max) max = s[0];
        if (!up && s[0] > SPIKE) { up = true; top = -999; }
        if (up) { if (s[0] > top) { top = s[0]; topT = t; } if (s[0] < SPIKE - 15) { up = false; spikes.push({t: topT, V: top, end: t}); } }
        step(s, I, dt, o);
    }
    if (up) spikes.push({t: topT, V: top, end: span});
    return {...rec, o: {...o}, span, V0, spikes, max, width: spikes.length ? widthOf(rec, V0, spikes[0]) : 0, freq: frequency(spikes)};
}
/** Yarımhündürlükdə en, ms. */
function widthOf(rec, V0, sp) {
    const half = (V0 + sp.V) / 2, i0 = Math.round(sp.t / rec.dt);
    let a = i0, b = i0;
    while (a > 0 && rec.V[a] > half) a--;
    while (b < rec.V.length - 1 && rec.V[b] > half) b++;
    return (b - a) * rec.dt;
}
/** Davamlı atəşdə tezlik, Hs: ilk impuls keçid sayılır, sonrakı aralıqların ortası. */
export function frequency(spikes) {
    if (spikes.length < 3) return 0;
    const a = spikes[1], b = spikes.at(-1);
    return b.t > a.t ? (1000 * (spikes.length - 2)) / (b.t - a.t) : 0;
}
export const at = (rec, key, t) => { const x = Math.max(0, Math.min(rec[key].length - 1, t / rec.dt)), i = Math.floor(x), f = x - i; return rec[key][i] + ((rec[key][i + 1] ?? rec[key][i]) - rec[key][i]) * f; };

// ── akson ──────────────────────────────────────────────────────────────
/** Yayılma sürəti, m/s (= mm/ms). */
export function speed({myelin, d, T}) { return (myelin ? 6 * d : 2.1 * Math.sqrt(d)) * Math.pow(1.6, (T - 37) / 10); }
/** Somadan x mm uzaqda gecikmə, ms. Mielinlidə impuls düyündən düyünə atılır. */
export function delay(x, ax) {
    const v = speed(ax);
    if (!ax.myelin) return x / v;
    const L = AXON / NODES, k = x / L, i = Math.floor(k), f = k - i;
    return ((i + Math.max(0, Math.min(1, (f - 0.35) / 0.3))) * L) / v;
}
const smooth = u => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k); };
/** Verilmiş anda siqnal yayılan impulsa aiddirmi: 0…1, kənarları hamar. */
function spiking(tr, t) {
    let w = 0;
    for (const s of tr.spikes) w = Math.max(w, smooth((t - s.t + 2.4) / 1.4) * (1 - smooth((t - s.end - 3) / 5)));
    return w;
}
/** Aksonun x nöqtəsində gərginlik: impuls sönmədən yayılır, zəif cavab isə eksponentlə sönür. */
export function axonV(tr, x, t, ax) {
    const td = t - delay(x, ax), lambda = 1.2 * Math.sqrt(ax.d / 10);
    const far = td < 0 ? 0 : (at(tr, "V", td) - tr.V0) * spiking(tr, td);
    return tr.V0 + far + (at(tr, "V", Math.min(t, tr.span)) - tr.V0) * (1 - spiking(tr, t)) * Math.exp(-x / lambda);
}
/** Eşik cərəyanı (ikiyə bölmə), µA/sm². */
export function threshold(p = {}) {
    let a = 0, b = 60;
    if (!trial({mode: "single", I: b, T: HH.T0, ...p}).spikes.length) return null;
    for (let i = 0; i < 12; i++) { const c = (a + b) / 2; if (trial({mode: "single", I: c, T: HH.T0, ...p}).spikes.length) b = c; else a = c; }
    return b;
}
