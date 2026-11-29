// Fəsillər — Günəşin görünən hərəkətinin riyaziyyatı (Yer orbiti + ox meyli).
//   Orbit: Kepler ellipsi, e = 0,0167, perihelion ≈ 3 yanvar; M = 2π(d − d_p)/365,2422, E − e·sinE = M,
//   ν = 2·atan(√((1+e)/(1−e))·tan(E/2)), r = a(1 − e·cosE). Günəşin ekliptik uzunluğu λ = ν + 282,94°.
//   Meyl: sin δ = sin ε · sin λ. Günorta hündürlüyü h = 90° − |φ − δ|.
//   Gün uzunluğu: cos H₀ = (sin(−0,833°) − sinφ·sinδ)/(cosφ·cosδ) (refraksiya + disk yarımradiusu), T = 2H₀/15°;
//   |cos H₀| > 1 → qütb günü (24 s) və ya qütb gecəsi (0 s).
//   Gündəlik orta insolyasiya (atmosferin üstü): Q = (S₀/π)(1/r²)(H₀·sinφ·sinδ + cosφ·cosδ·sinH₀), H₀ həndəsi.
//   Üfüq koordinatları: Şərq = −cosδ·sinH, Şimal = cosφ·sinδ − sinφ·cosδ·cosH, Zenit = sinφ·sinδ + cosφ·cosδ·cosH.
export const DEG = Math.PI / 180;
export const YEAR = 365.2422, ECC = 0.0167, PERI_DAY = 2, LON_PERIGEE = 282.94, S0 = 1361;
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
const MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const wrap = (x, m) => ((x % m) + m) % m;

/** Gün (0 = 1 yanvar) → {lam (rad), r (a.v.), nu}. */
export function orbitAt(day) {
    const M = 2 * Math.PI * (day - PERI_DAY) / YEAR;
    let E = M;
    for (let i = 0; i < 6; i++) E -= (E - ECC * Math.sin(E) - M) / (1 - ECC * Math.cos(E));
    const nu = 2 * Math.atan(Math.sqrt((1 + ECC) / (1 - ECC)) * Math.tan(E / 2));
    return {lam: wrap(nu + LON_PERIGEE * DEG, 2 * Math.PI), r: 1 - ECC * Math.cos(E), nu};
}

/** Günəşin ekliptik uzunluğu (rad) → gün. */
export function dayFromLongitude(lam) {
    const nu = lam - LON_PERIGEE * DEG;
    const E = 2 * Math.atan(Math.sqrt((1 - ECC) / (1 + ECC)) * Math.tan(nu / 2));
    const M = E - ECC * Math.sin(E);
    return wrap(PERI_DAY + M / (2 * Math.PI) * YEAR, YEAR);
}

export const declination = (lam, tilt) => Math.asin(Math.sin(tilt * DEG) * Math.sin(lam)) / DEG;
export const noonAltitude = (lat, dec) => 90 - Math.abs(lat - dec);
/** Gecəyarısı hündürlüyü (qütb günündə Günəş batmır). */
export const midnightAltitude = (lat, dec) => -90 + Math.abs(lat + dec);

/** Günəşin çıxma saat bucağı H₀ (dərəcə) və gün uzunluğu (saat). */
export function dayLength(lat, dec, h0 = -0.833) {
    const sp = Math.sin(lat * DEG), cp = Math.cos(lat * DEG), sd = Math.sin(dec * DEG), cd = Math.cos(dec * DEG);
    const den = cp * cd;
    let c = den < 1e-9 ? (Math.sin(h0 * DEG) - sp * sd > 0 ? 2 : -2) : (Math.sin(h0 * DEG) - sp * sd) / den;
    if (c <= -1) return {H0: 180, hours: 24, polar: "day"};
    if (c >= 1) return {H0: 0, hours: 0, polar: "night"};
    const H0 = Math.acos(c) / DEG;
    return {H0, hours: 2 * H0 / 15, polar: ""};
}

export function insolation(lat, dec, r) {
    const {H0} = dayLength(lat, dec, 0);
    const h = H0 * DEG, sp = Math.sin(lat * DEG), cp = Math.cos(lat * DEG), sd = Math.sin(dec * DEG), cd = Math.cos(dec * DEG);
    return Math.max(0, S0 / Math.PI / (r * r) * (h * sp * sd + cp * cd * Math.sin(h)));
}

/** Saat bucağı H (dərəcə, qərbə müsbət) → {alt, E, N, U}. */
export function sunHorizon(lat, dec, H) {
    const sp = Math.sin(lat * DEG), cp = Math.cos(lat * DEG), sd = Math.sin(dec * DEG), cd = Math.cos(dec * DEG);
    const ch = Math.cos(H * DEG), sh = Math.sin(H * DEG);
    const E = -cd * sh, N = cp * sd - sp * cd * ch, U = sp * sd + cp * cd * ch;
    return {E, N, U, alt: Math.asin(Math.max(-1, Math.min(1, U))) / DEG};
}

export function dateLabel(day) {
    let d = Math.floor(wrap(day, 365));
    let m = 0;
    while (d >= MDAYS[m]) { d -= MDAYS[m]; m++; }
    return `${d + 1} ${MONTHS[m]}`;
}

/** Astronomik fəsil (Şimal, Cənub) — Günəşin uzunluğuna görə. */
export function seasons(lam, tilt) {
    if (tilt < 0.5) return ["Fəsil yoxdur", "Fəsil yoxdur"];
    const q = Math.floor(wrap(lam / DEG, 360) / 90);
    const north = ["Yaz", "Yay", "Payız", "Qış"][q], south = ["Payız", "Qış", "Yaz", "Yay"][q];
    return [north, south];
}

export const hm = hours => {
    const m = Math.round(hours * 60);
    return `${Math.floor(m / 60)} s ${String(m % 60).padStart(2, "0")} dəq`;
};
export const clock = h => {
    const m = Math.round(wrap(h, 24) * 60) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
