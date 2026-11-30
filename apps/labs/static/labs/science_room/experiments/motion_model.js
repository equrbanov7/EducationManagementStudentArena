// Avtomobilin hərəkəti — fizika modeli (düzxətli hərəkət, x oxu yol boyunca).
//   Yekun qüvvə:  F = F_təkər − F_hava + F_ağırlıq∥
//     F_mühərrik = qaz · min(F_max, P_max / v)            (aşağı sürətdə sabit dartı, yuxarıda sabit güc)
//     F_əyləc    = əyləc · 1,1·m·g                          (əyləc mexanizminin imkanı)
//     F_diyirlənmə = μ_r · N,   N = m·g·cosθ
//     F_təkər = F_mühərrik − (F_əyləc + F_diyirlənmə),  |F_təkər| ≤ μ·N   (təkər–yol ilişməsi; ABS kimi)
//     F_hava  = ½·ρ·C_d·A·v²  (hərəkətin əksinə),  F_ağırlıq∥ = −m·g·sinθ  (θ > 0 — yoxuş)
//   a = F/m;  sabit kiçik addımla (1/240 s) inteqrallanır: x += v·h + a·h²/2,  v += a·h.
//   Tam əyləcdə a = −μ·g (üfüqi yol, havasız) ⇒ əyləc yolu s = v²/(2μg);  reaksiya yolu s_r = v·t_r.
export const G = 9.81, RHO = 1.2, KMH = 3.6, H = 1 / 240, BRAKE_K = 1.1;
export const PPM = 36;                       // piksel / metr (miqyas 1 olanda)

export const VEHICLES = [
    {id: "city", label: "Şəhər avtomobili", m: 1200, fmax: 4800, power: 75e3, cd: 0.32, area: 2.2, mur: 0.012, len: 4.2,
        color: "#2f7fd8", dial: 220, sprint: 100, testMax: 160, gears: [0, 9, 17, 27, 39, 52]},
    {id: "sport", label: "İdman avtomobili", m: 1400, fmax: 11000, power: 300e3, cd: 0.30, area: 2.0, mur: 0.012, len: 4.5,
        color: "#e23d2f", dial: 340, sprint: 100, testMax: 200, gears: [0, 14, 25, 38, 52, 68, 86]},
    {id: "truck", label: "Yük maşını", m: 12000, fmax: 30000, power: 250e3, cd: 0.8, area: 8, mur: 0.008, len: 9,
        color: "#f0b429", dial: 160, sprint: 60, testMax: 110, gears: [0, 4, 8, 13, 19, 26, 34]},
    {id: "bike", label: "Velosiped", m: 85, fmax: 250, power: 350, cd: 1.0, area: 0.5, mur: 0.006, len: 1.8,
        color: "#16a085", dial: 60, sprint: 25, testMax: 45, gears: [0, 20]},
];
export const SURFACES = [
    {id: "dry", label: "Quru asfalt", mu: 0.8, color: "#d97706"},
    {id: "wet", label: "Yaş asfalt", mu: 0.5, color: "#2563eb"},
    {id: "snow", label: "Qar", mu: 0.25, color: "#94a3b8"},
    {id: "ice", label: "Buz", mu: 0.1, color: "#06b6d4"},
];
export const vehOf = id => VEHICLES.find(v => v.id === id) || VEHICLES[0];
export const surfOf = id => SURFACES.find(s => s.id === id) || SURFACES[0];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const num = (v, d, lo, hi) => (Number.isFinite(v) ? clamp(v, lo, hi) : d);

/** Qüvvələri hesablayıb `o` obyektinə yazır (yeni obyekt yaratmır). v — m/s, qaz/əyləc 0..1. */
export function forces(o, veh, mu, slope, air, v, throttle, brake) {
    const N = veh.m * G * Math.cos(slope), lim = mu * N;
    const dir = v > 1e-4 ? 1 : v < -1e-4 ? -1 : 0;
    const drag = air ? 0.5 * RHO * veh.cd * veh.area * v * v * (v >= 0 ? 1 : -1) : 0;
    const grav = -veh.m * G * Math.sin(slope);
    const want = throttle * Math.min(veh.fmax, veh.power / Math.max(Math.abs(v), 0.5));
    const engine = Math.min(want, lim);
    const brakeWant = brake * BRAKE_K * veh.m * G + veh.mur * N;
    const resist = Math.min(brakeWant, lim);
    let tyre;
    o.hold = false;
    if (dir) tyre = clamp(engine - dir * resist, -lim, lim);
    else {
        const push = engine + grav;
        if (Math.abs(push) <= resist) { tyre = -grav; o.hold = true; }
        else tyre = engine - Math.sign(push) * resist;
    }
    o.engine = engine; o.resist = tyre - engine; o.drag = -drag; o.grav = grav; o.limit = lim;
    o.net = tyre - drag + grav;
    o.a = o.net / veh.m;
    o.spin = throttle > 0.05 && want > lim * 1.02;                 // təkər boşuna fırlanır
    o.lock = dir !== 0 && brake > 0.05 && brakeWant > lim * 1.001; // ilişmə həddi — ABS işləyir
    return o;
}

/** Bir addım (h saniyə). s = {x, v, a}; dayanma anı addımın içində dəqiq tapılır. */
export function step(s, o, veh, mu, slope, air, throttle, brake, h) {
    forces(o, veh, mu, slope, air, s.v, throttle, brake);
    const v1 = s.v + o.a * h;
    if (s.v !== 0 && v1 * s.v < 0) {
        const k = s.v / (s.v - v1), rest = (1 - k) * h;
        s.x += s.v * k * h / 2; s.v = 0;
        forces(o, veh, mu, slope, air, 0, throttle, brake);
        if (!o.hold) { s.x += 0.5 * o.a * rest * rest; s.v = o.a * rest; }
    } else {
        s.x += s.v * h + 0.5 * o.a * h * h;
        s.v = v1;
    }
    if (o.hold) s.v = 0;
    s.a = o.hold ? 0 : o.a;
}

/** Kinematik rejimdə (sabit sürət / sabit təcil) göstərmək üçün qüvvələr: yekun F = m·a. */
export function kinematicForces(o, veh, a) {
    o.engine = Math.max(0, veh.m * a); o.resist = Math.min(0, veh.m * a); o.drag = 0; o.grav = 0;
    o.net = veh.m * a; o.a = a; o.hold = false; o.spin = false; o.lock = false; o.limit = Infinity;
    return o;
}

/** Tam əyləcdə yavaşıma (m/s²): g·(μ·cosθ + sinθ); ≤ 0 olarsa maşın dayana bilmir. */
export const brakeDecel = (mu, slope = 0) => G * (mu * Math.cos(slope) + Math.sin(slope));
export const brakeDist = (v, mu, slope = 0) => { const d = brakeDecel(mu, slope); return d > 1e-6 ? v * v / (2 * d) : Infinity; };
export const stopDist = (v, tr, mu, slope = 0) => v * tr + brakeDist(v, mu, slope);

/** Mühərrik «dövrü» 0..1 (səs üçün): ötürmələr arasında mişarvari artır. */
export function rpm(veh, v) {
    const gs = veh.gears, a = Math.abs(v);
    let i = gs.length - 1;
    while (i > 0 && a < gs[i]) i--;
    const lo = gs[i], hi = gs[i + 1] ?? lo + 30;
    return clamp(0.25 + 0.75 * (a - lo * 0.55) / (hi - lo * 0.55), 0.2, 1.15);
}

/** Rəqiblə görüş anı: x₁ = v₁t + a₁t²/2 və x₂ = v₂t + a₂t²/2 üçün t > 0 həlli (yoxdursa null). */
export function meetTime(v1, a1, v2, a2) {
    const da = a1 - a2, dv = v1 - v2;
    if (Math.abs(da) < 1e-9) return null;
    const t = -2 * dv / da;
    return t > 1e-6 ? t : null;
}

/** Sadə təkrarlanan «təsadüfi» ədəd (mənzərə üçün): 0..1. */
export function hash(i, seed = 0) {
    const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
    return s - Math.floor(s);
}
