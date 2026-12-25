// Yerin iqlim balansı · model: sıfırölçülü enerji balansı (iki qatlı okean), buz–albedo və su buxarının əks əlaqəsi,
// CO₂-nin radiasiya təsiri 5,35·ln(C/C₀) və dörd qutulu karbon dövranı (IPCC impuls cavabı əmsalları).
export const SIGMA = 5.670374e-8, S0 = 1361, C0 = 280, CLOUD0 = 50, Y0 = 2025, YEARS = 100;
export const T0 = 286.85;                                       // sənayedən əvvəlki orta temperatur, K (13,7 °C)
export const PPM = 2.124;                                        // GtC / ppm
const ICE = {warm: 295, cold: 250, swing: 0.32}, VAPOR = {gain: 1.8, width: 18};
/** Səthin albedosu üçün buz payı: isti planetdə 0, tam donmuşda 1. */
export const iceShare = T => (T >= ICE.warm ? 0 : T <= ICE.cold ? 1 : Math.pow((ICE.warm - T) / (ICE.warm - ICE.cold), 3));
const A0 = 0.30 - ICE.swing * Math.pow((ICE.warm - T0) / (ICE.warm - ICE.cold), 3);
/** Planetin albedosu: buludlar (0,3 %/1 % örtük) və buz. fixed — buzun əks əlaqəsi sönülüdür. */
export function albedo(T, o) { const ice = o.ice === false ? iceShare(T0) : iceShare(T); return Math.min(0.75, A0 + ICE.swing * ice + 0.003 * ((o.cloud ?? CLOUD0) - CLOUD0)); }
export const absorbed = (T, o) => S0 * (o.sun ?? 1) / 4 * (1 - albedo(T, o));
export const GREY = S0 / 4 * 0.70 / (SIGMA * T0 ** 4);           // səth şüalanmasının kosmosa çıxan payı (280 ppm)
export const forcing = C => 5.35 * Math.log(C / C0);
/** Kosmosa gedən infraqırmızı selin gücü, W/m². air = false — istixana qazları olmayan planet. */
export function outgoing(T, o) {
    if (o.air === false) return SIGMA * T ** 4;
    const vapor = o.vapor === false ? 0 : VAPOR.gain * VAPOR.width * Math.tanh((T - T0) / VAPOR.width);
    return GREY * SIGMA * T ** 4 - vapor - forcing(o.C ?? C0);
}
export const net = (T, o) => absorbed(T, o) - outgoing(T, o);
export const HEAT = {mix: 8, deep: 100, gamma: 0.7};            // W·il/(m²·K): qarışıq qat, dərin okean, mübadilə
/** Bir addım (dt illə). s = {T, D}: səth və dərin okean. */
export function step(s, o, dt) {
    const flow = HEAT.gamma * (s.T - s.D);
    s.T += (net(s.T, o) - flow) / HEAT.mix * dt; s.D += flow / HEAT.deep * dt;
    s.T = Math.max(150, Math.min(360, s.T)); return s;
}
/** Tarazlıq: başlanğıc temperaturdan davamlı həll (dərin okean da tarazlaşıb). */
export function equilibrium(o, start = T0) {
    let T = start; for (let i = 0; i < 6000; i++) { const d = net(T, o) * 0.12; T += Math.max(-1.5, Math.min(1.5, d)); if (Math.abs(d) < 1e-7) break; } return T;
}
// ── karbon dövranı ──────────────────────────────────────────────────────────
export const BOX = {a: [0.2173, 0.2240, 0.2824, 0.2763], tau: [Infinity, 394.4, 36.54, 4.304]};
export const CNOW = 425, ENOW = 41.5;                            // ppm; GtCO₂/il (yanacaq və torpaq istifadəsi)
export function startCarbon() {
    const r = 0.022, w = BOX.a.map((a, i) => a / (r + 1 / BOX.tau[i])), sum = w.reduce((x, y) => x + y, 0); return w.map(x => x / sum * (CNOW - C0));
}
export function stepCarbon(box, E, dt) { for (let i = 0; i < 4; i++) box[i] += (BOX.a[i] * E / 3.664 / PPM - box[i] / BOX.tau[i]) * dt; return box; }
export const ppm = box => C0 + box[0] + box[1] + box[2] + box[3];
export const KNOTS = [2025, 2050, 2075, 2100, 2125];
export const PATHS = {rise: [41.5, 62, 78, 82, 80], flat: [41.5, 41.5, 41.5, 41.5, 41.5], zero: [41.5, 0, 0, 0, 0]};
export function emission(path, year) {
    if (year >= 2125) return path[4]; const p = (year - 2025) / 25, i = Math.max(0, Math.min(3, Math.floor(p))); return path[i] + (path[i + 1] - path[i]) * (p - i);
}
export const TODAY = {T: T0 + 1.3, D: T0 + 0.35};
/** 2025–2125 proqnozu: hər il üçün [il, T − T₀, ppm, emissiya]. */
export function project(path, o = {}) {
    const s = {...TODAY}, box = startCarbon(), out = [[Y0, s.T - T0, ppm(box), path[0]]], n = 10;
    for (let y = 0; y < YEARS; y++) { for (let i = 0; i < n; i++) { const E = emission(path, Y0 + y + i / n); stepCarbon(box, E, 1 / n); step(s, {...o, C: ppm(box)}, 1 / n); } out.push([Y0 + y + 1, s.T - T0, ppm(box), emission(path, Y0 + y + 1)]); }
    return out;
}
/** Ən sürətli azalma, GtCO₂/il hər il. */
export const steepest = path => Math.max(0, ...[0, 1, 2, 3].map(i => (path[i] - path[i + 1]) / 25));
