// Çayın özünü təmizləməsi · model: Striter–Felps tənlikləri, oksigenin həll olması (APHA), O'Konnor–Dobbins aerasiyası.
export const LEN = 120, DX = 0.1, TOWN1 = 10, TOWN2 = 60;       // km
export const WASTE = {q: 0.8, L: 320, DO: 1};                    // m³/s, mq/l (tam OBT), mq/l
export const RIVER = {L: 2, sat: 0.95};
export const STAGES = [
    {id: "none", label: "Təmizləmə yoxdur", eff: 0, DO: 1}, {id: "mech", label: "Mexaniki", eff: 0.35, DO: 1.5},
    {id: "bio", label: "Bioloji", eff: 0.9, DO: 4}, {id: "deep", label: "Dərin", eff: 0.97, DO: 6},
];
export const FISH = [
    {id: "forel", label: "Forel", DO: 6.5, Tmax: 20}, {id: "xram", label: "Xramulya", DO: 5, Tmax: 28},
    {id: "ceki", label: "Çəki", DO: 4, Tmax: 34}, {id: "naqqa", label: "Naqqa", DO: 3, Tmax: 34},
];
/** Doymuş oksigen, mq/l (şirin su, 1 atm; APHA düsturu). */
export function satDO(T) {
    const K = T + 273.15;
    return Math.exp(-139.34411 + 1.575701e5 / K - 6.642308e7 / K ** 2 + 1.243800e10 / K ** 3 - 8.621949e11 / K ** 4);
}
/** Çayın hidravlikası: sərf → sürət (m/s) və dərinlik (m). */
export const speed = Q => 0.12 * Math.pow(Q, 0.35);
export const depth = Q => 0.6 * Math.pow(Q, 0.4);
export const k1 = T => 0.35 * Math.pow(1.047, T - 20);           // 1/gün — üzvi maddənin parçalanması
export const k2 = (Q, T) => 3.93 * Math.sqrt(speed(Q)) / Math.pow(depth(Q), 1.5) * Math.pow(1.024, T - 20);
export const kmPerDay = Q => speed(Q) * 86.4;
export const stage = id => STAGES.find(s => s.id === id) || STAGES[0];

function mix(node, Q, st) {                                      // çirkab suyun qarışması (kütlə balansı)
    const s = stage(st), Lw = WASTE.L * (1 - s.eff);
    return {Q: Q + WASTE.q, L: (node.L * Q + Lw * WASTE.q) / (Q + WASTE.q), O: (node.O * Q + s.DO * WASTE.q) / (Q + WASTE.q)};
}
/** Analitik həll (bir mənbə, oksigen bitməyibsə): t günlə. */
export function sag(t, L0, D0, a, b) { return a * L0 / (b - a) * (Math.exp(-a * t) - Math.exp(-b * t)) + D0 * Math.exp(-b * t); }
export function criticalTime(L0, D0, a, b) { return Math.max(0, Math.log(b / a * (1 - D0 * (b - a) / (a * L0))) / (b - a)); }

/** Bütün çay boyu ədədi həll. o: {Q, T, st, second, aer (km və ya null)} → {x[], O[], L[], min, xmin, …} */
export function solve(o) {
    const n = Math.round(LEN / DX), O = new Float32Array(n + 1), L = new Float32Array(n + 1), Cs = satDO(o.T);
    let node = {Q: o.Q, L: RIVER.L, O: Cs * RIVER.sat}, a = k1(o.T), min = 99, xmin = TOWN1, before = null, after = null;
    const i1 = Math.round(TOWN1 / DX), i2 = Math.round(TOWN2 / DX), ia = o.aer == null ? -1 : Math.round(o.aer / DX), M = 4;
    let b = k2(node.Q, o.T), h = DX / kmPerDay(node.Q) / M;
    for (let i = 0; i <= n; i++) {
        if (i === i1 || (o.second && i === i2)) { if (i === i1) before = {...node}; const m = mix(node, node.Q, o.st); node = m; b = k2(node.Q, o.T); h = DX / kmPerDay(node.Q) / M; if (i === i1) after = {...node}; }
        if (i === ia) node.O += 0.6 * Math.max(0, Cs - node.O);   // şəlalə tipli aerator çatışmazlığın 60 %-ni ödəyir
        O[i] = node.O; L[i] = node.L;
        if (i >= i1 && node.O < min - 1e-6) { min = node.O; xmin = i * DX; }
        for (let j = 0; j < M; j++) {
            const re = b * (Cs - node.O), use = Math.min(a * node.L, node.O / h + re);  // oksigen bitəndə parçalanma aerasiya ilə məhduddur
            node.O = Math.max(0, node.O + (re - use) * h); node.L = Math.max(0, node.L - use * h);
        }
    }
    return {O, L, Cs, min, xmin, before, after, k1: a, k2: k2(after.Q, o.T), v: kmPerDay(after.Q)};
}
export const at = (arr, x) => { const p = Math.max(0, Math.min(arr.length - 1.001, x / DX)), i = Math.floor(p); return arr[i] + (arr[i + 1] - arr[i]) * (p - i); };
/** İki nümunədən parçalanma əmsalı: k₁ = v·ln(L₁/L₂)/Δx (1/gün). */
export const kFromSamples = (a, b) => (a.v * Math.log(a.L / b.L)) / (b.x - a.x);
export const lives = (fish, s, T) => T <= fish.Tmax && s.min >= fish.DO;
/** Növün öldüyü ilk yer (km) və ya null. */
export function deathPoint(fish, s, T) {
    if (T > fish.Tmax) return 0;
    for (let i = 0; i < s.O.length; i++) if (s.O[i] < fish.DO) return i * DX;
    return null;
}
export function seeded(n) { let a = n >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
