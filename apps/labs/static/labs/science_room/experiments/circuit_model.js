// Elektrik dövrəsi — fiziki model və topologiya (DOM/kətan yoxdur, yalnız hesablama).
//
// Model: sabit cərəyan dövrəsi, düyün potensialları üsulu (nodal analysis, Kirxhof I qanunu
// hər düyündə: Σ G·(Vᵢ − Vⱼ) = Σ I_mənbə). Hər element iki ucu olan qoldur:
//   • rezistor, lampa, məftil, ampermetr, qapalı açar — keçiricilik G = 1/R (Om qanunu I = U/R);
//   • batareya — ideal EHQ ε ardıcıl daxili müqavimət r ilə (Tevenin) ≡ Norton ekvivalenti:
//     cərəyan mənbəyi ε/r paralel G = 1/r;  sıxac gərginliyi U = ε − I·r;
//   • açıq açar, yanmış lampa/məftil, qoruyucusu atmış ampermetr — qırıq qol (G = 0);
//   • voltmetr — ideal (R → ∞), dövrəyə təsir etmir, iki zondun potensial fərqini oxuyur.
// Hər düyünə çox kiçik G_min = 10⁻⁹ S «yerə» əlavə olunur ki, asılı qalan hissələrdə də
// sistem tək həllə malik olsun. Xətti sistem Qauss üsulu ilə (qismən baş elementin seçilməsi)
// həll edilir. Lampa müqaviməti sabit götürülür (əsl közərmə sapında R temperaturla artır).
// Həddən artıq yük: lampa P > 2,2·P_nom → yanır; məftil |I| > 12 A → əriyir;
// ampermetr |I| > 10 A → qoruyucusu atır. Yanma sonrası dövrə yenidən həll edilir.

export const GRID = {x0: 300, y0: 60, step: 60, cols: 15, rows: 11};
export const BOARD = {x: 264, y: 22, w: 912, h: 676};
export const TRAY = {x: 14, y: 14, w: 232, h: 692};
export const R_WIRE = 0.01;
export const R_AMMETER = 0.01;
export const R_SWITCH = 0.01;
export const WIRE_MAX = 12;
export const AMMETER_MAX = 10;
export const BULB_BURN = 2.2;
const GMIN = 1e-9;

export const BULBS = [
    {value: "b6", label: "6 V · 3 W", U: 6, P: 3},
    {value: "b12", label: "12 V · 6 W", U: 12, P: 6},
    {value: "b3", label: "3,5 V · 1 W", U: 3.5, P: 1},
];
export const bulbSpec = id => BULBS.find(b => b.value === id) || BULBS[0];
export const bulbR = id => { const b = bulbSpec(id); return (b.U * b.U) / b.P; };

export const NAMES = {
    battery: "Batareya", resistor: "Rezistor", bulb: "Lampa", switch: "Açar", ammeter: "Ampermetr", wire: "Məftil",
};

export const key = p => p[0] + "," + p[1];
export const px = p => ({x: GRID.x0 + p[0] * GRID.step, y: GRID.y0 + p[1] * GRID.step});
export const inGrid = p => p[0] >= 0 && p[1] >= 0 && p[0] < GRID.cols && p[1] < GRID.rows;
export function snap(x, y) {
    const i = Math.round((x - GRID.x0) / GRID.step), j = Math.round((y - GRID.y0) / GRID.step);
    return [Math.max(0, Math.min(GRID.cols - 1, i)), Math.max(0, Math.min(GRID.rows - 1, j))];
}
export const same = (p, q) => p[0] === q[0] && p[1] === q[1];

/** Elementin müqaviməti (Ω) və ya null — qırıq qol. Batareya ayrıca işlənir. */
export function resistance(e) {
    switch (e.type) {
        case "wire": return e.burnt ? null : R_WIRE;
        case "ammeter": return e.burnt ? null : R_AMMETER;
        case "switch": return e.closed ? R_SWITCH : null;
        case "resistor": return e.R;
        case "bulb": return e.burnt ? null : bulbR(e.spec);
        default: return null;
    }
}

/** n×n xətti sistem A·x = z (Qauss, qismən pivot). A — massivlər massivi; dəyişdirilir. */
export function gauss(A, z) {
    const n = z.length;
    for (let c = 0; c < n; c++) {
        let piv = c, best = Math.abs(A[c][c]);
        for (let r = c + 1; r < n; r++) { const v = Math.abs(A[r][c]); if (v > best) { best = v; piv = r; } }
        if (best < 1e-300) continue;
        if (piv !== c) { [A[c], A[piv]] = [A[piv], A[c]]; [z[c], z[piv]] = [z[piv], z[c]]; }
        const rowC = A[c], d = rowC[c];
        for (let r = c + 1; r < n; r++) {
            const row = A[r], f = row[c] / d;
            if (f === 0) continue;
            for (let k = c; k < n; k++) row[k] -= f * rowC[k];
            z[r] -= f * z[c];
        }
    }
    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) {
        let s = z[r];
        for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
        x[r] = Math.abs(A[r][r]) < 1e-300 ? 0 : s / A[r][r];
    }
    return x;
}

/**
 * Dövrəni həll edir. Hər elementə yazır: e.U = V(a) − V(b), e.I = a→b istiqamətində cərəyan
 * (batareyada a = «−», b = «+»; boşalma zamanı I > 0, sıxac gərginliyi = −U), e.P — ayrılan güc.
 * Qaytarır: {V: Map(düyün açarı → potensial)}.
 */
export function solveOnce(els) {
    const index = new Map();
    const id = p => { const k = key(p); if (!index.has(k)) index.set(k, index.size); return index.get(k); };
    for (const e of els) { e._na = id(e.a); e._nb = id(e.b); }
    const n = index.size;
    const A = Array.from({length: n}, () => new Float64Array(n));
    const z = new Float64Array(n);
    for (let i = 0; i < n; i++) A[i][i] += GMIN;
    const stamp = (a, b, g) => { A[a][a] += g; A[b][b] += g; A[a][b] -= g; A[b][a] -= g; };
    for (const e of els) {
        if (e._na === e._nb) continue;
        if (e.type === "battery") {
            const g = 1 / Math.max(e.r, 1e-3);
            stamp(e._na, e._nb, g);
            z[e._nb] += e.emf * g; z[e._na] -= e.emf * g;
            continue;
        }
        const R = resistance(e);
        if (R != null) stamp(e._na, e._nb, 1 / R);
    }
    const V = n ? gauss(A, z) : new Float64Array(0);
    const map = new Map();
    for (const [k, i] of index) map.set(k, V[i]);
    for (const e of els) {
        const U = V[e._na] - V[e._nb];
        e.U = U;
        if (e.type === "battery") {
            const g = 1 / Math.max(e.r, 1e-3);
            e.I = e._na === e._nb ? e.emf * g : (e.emf + U) * g;
            e.P = e.I * e.I * e.r;              // daxili müqavimətdə ayrılan istilik
            e.Pout = -U * e.I;                  // xarici dövrəyə verilən güc
        } else {
            const R = resistance(e);
            e.I = R == null || e._na === e._nb ? 0 : U / R;
            e.P = e.I * U;
        }
    }
    return {V: map};
}

/** Həll + yanma yoxlaması (təkrar). Qaytarır {V, burnt: [yeni yanan elementlər]}. */
export function solve(els) {
    const burnt = [];
    let res = solveOnce(els);
    for (let pass = 0; pass < 8; pass++) {
        const fresh = [];
        for (const e of els) {
            if (e.burnt) continue;
            if (e.type === "bulb" && e.P > BULB_BURN * bulbSpec(e.spec).P) fresh.push(e);
            else if (e.type === "wire" && Math.abs(e.I) > WIRE_MAX) fresh.push(e);
            else if (e.type === "ammeter" && Math.abs(e.I) > AMMETER_MAX) fresh.push(e);
        }
        if (!fresh.length) break;
        // ən çox yüklənən element birinci yanır (sonra yenidən hesablanır)
        fresh.sort((p, q) => load(q) - load(p));
        fresh[0].burnt = true;
        fresh[0].burnInfo = {P: fresh[0].P, I: fresh[0].I};
        burnt.push(fresh[0]);
        res = solveOnce(els);
    }
    return {V: res.V, burnt};
}
function load(e) {
    if (e.type === "bulb") return e.P / (BULB_BURN * bulbSpec(e.spec).P);
    return Math.abs(e.I) / (e.type === "wire" ? WIRE_MAX : AMMETER_MAX);
}

// ── topologiya: «super düyünlər» (məftil/ampermetr/qapalı açarla birləşən nöqtələr) ──
export function superNodes(els) {
    const parent = new Map();
    const find = k => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
    const add = k => { if (!parent.has(k)) parent.set(k, k); };
    for (const e of els) { add(key(e.a)); add(key(e.b)); }
    for (const e of els) {
        const short = (e.type === "wire" && !e.burnt) || (e.type === "ammeter" && !e.burnt) || (e.type === "switch" && e.closed);
        if (short) { const ra = find(key(e.a)), rb = find(key(e.b)); if (ra !== rb) parent.set(ra, rb); }
    }
    return k => (parent.has(k) ? find(k) : k);
}

const LOADS = new Set(["battery", "resistor", "bulb", "switch"]);
/** İki yük (lampa/rezistor) ardıcıl və ya paraleldir? → "series" | "parallel" | null */
export function relation(els, e1, e2, root = superNodes(els)) {
    const a1 = root(key(e1.a)), b1 = root(key(e1.b)), a2 = root(key(e2.a)), b2 = root(key(e2.b));
    if (a1 === b1 || a2 === b2) return null;
    if ((a1 === a2 && b1 === b2) || (a1 === b2 && b1 === a2)) return "parallel";
    const shared = [a1, b1].find(s => s === a2 || s === b2);
    if (!shared) return null;
    let deg = 0;
    for (const e of els) {
        if (!LOADS.has(e.type) || (e.type === "switch" && e.closed)) continue;
        if (root(key(e.a)) === shared) deg++;
        if (root(key(e.b)) === shared) deg++;
    }
    return deg === 2 ? "series" : null;
}

// ── yerləşdirmə yoxlamaları ────────────────────────────────────────────
/** İki parça eyni xətt üzərində müsbət uzunluqla üst-üstə düşür? */
export function overlaps(e1, e2) {
    const [ax, ay] = e1.a, [bx, by] = e1.b, [cx, cy] = e2.a, [dx, dy] = e2.b;
    const ux = bx - ax, uy = by - ay;
    const cross = (px, py) => ux * (py - ay) - uy * (px - ax);
    if (cross(cx, cy) !== 0 || cross(dx, dy) !== 0) return false;
    const L2 = ux * ux + uy * uy || 1;
    const t = (px, py) => ((px - ax) * ux + (py - ay) * uy) / L2;
    const t1 = Math.min(t(cx, cy), t(dx, dy)), t2 = Math.max(t(cx, cy), t(dx, dy));
    return Math.min(1, t2) - Math.max(0, t1) > 1e-9;
}
/** Nöqtə parçanın daxilindədir (uclar xaric)? */
function inside(p, s) {
    const [ax, ay] = s.a, [bx, by] = s.b;
    if ((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax) !== 0) return false;
    const t = (p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay), L2 = (bx - ax) ** 2 + (by - ay) ** 2;
    return t > 0 && t < L2;
}
/** İki parçanın daxili nöqtələri kəsişir (X şəklində, ortaq düyünsüz)? */
function crosses(e1, e2) {
    const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    const d1 = o(e1.a, e1.b, e2.a), d2 = o(e1.a, e1.b, e2.b), d3 = o(e2.a, e2.b, e1.a), d4 = o(e2.a, e2.b, e1.b);
    return d1 * d2 < 0 && d3 * d4 < 0;
}
/** Element bu yerə qoyula bilər: ızgaradadır, başqası ilə üst-üstə düşmür, ucları başqasının ortasına düşmür. */
export const fits = (els, e) => inGrid(e.a) && inGrid(e.b) && !same(e.a, e.b) && !els.some(o => o !== e
    && (overlaps(o, e) || inside(e.a, o) || inside(e.b, o) || inside(o.a, e) || inside(o.b, e)
        || ((e.type !== "wire" || o.type !== "wire") && crosses(o, e))));

// ── rezistorun rəng zolaqları (2 rəqəm + vuruq + qızılı dözüm) ──────────
const BAND = ["#1c1917", "#8b4513", "#dc2626", "#f97316", "#facc15", "#16a34a", "#2563eb", "#7c3aed", "#9ca3af", "#f8fafc"];
export function bands(R) {
    let e = Math.floor(Math.log10(Math.max(R, 0.1))) - 1;
    let m = Math.round(R / 10 ** e);
    if (m >= 100) { m = Math.round(m / 10); e += 1; }
    const mult = e === -1 ? "#d4a017" : e === -2 ? "#c0c0c0" : BAND[Math.max(0, Math.min(9, e))];
    return [BAND[Math.floor(m / 10)], BAND[m % 10], mult, "#c9a227"];
}

// ── hazır sxemlər (ızgara koordinatlarında) ─────────────────────────────
const W = (a, b) => ({type: "wire", a, b});
export const PRESETS = {
    simple: {
        label: "Sadə dövrə",
        els: [
            {type: "battery", a: [7, 8], b: [5, 8], emf: 6, r: 0.5}, W([5, 8], [2, 8]), W([2, 8], [2, 2]),
            W([2, 2], [5, 2]), {type: "switch", a: [5, 2], b: [7, 2], closed: false}, W([7, 2], [10, 2]),
            W([10, 2], [10, 4]), {type: "bulb", a: [10, 4], b: [10, 6], spec: "b6"}, W([10, 6], [10, 8]), W([10, 8], [7, 8]),
        ],
    },
    series: {
        label: "Ardıcıl dövrə",
        els: [
            {type: "battery", a: [7, 8], b: [5, 8], emf: 6, r: 0.5}, W([5, 8], [2, 8]),
            W([2, 8], [2, 6]), {type: "ammeter", a: [2, 6], b: [2, 4]}, W([2, 4], [2, 2]),
            W([2, 2], [3, 2]), {type: "switch", a: [3, 2], b: [5, 2], closed: true}, W([5, 2], [6, 2]),
            {type: "bulb", a: [6, 2], b: [8, 2], spec: "b6"}, W([8, 2], [9, 2]),
            {type: "bulb", a: [9, 2], b: [11, 2], spec: "b6"}, W([11, 2], [12, 2]),
            W([12, 2], [12, 8]), W([12, 8], [7, 8]),
        ],
    },
    parallel: {
        label: "Paralel dövrə",
        els: [
            {type: "battery", a: [6, 8], b: [4, 8], emf: 6, r: 0.5}, W([4, 8], [2, 8]),
            W([2, 8], [2, 6]), {type: "ammeter", a: [2, 6], b: [2, 4]}, W([2, 4], [2, 2]),
            W([2, 2], [3, 2]), {type: "switch", a: [3, 2], b: [5, 2], closed: true}, W([5, 2], [8, 2]),
            W([8, 2], [8, 4]), {type: "bulb", a: [8, 4], b: [8, 6], spec: "b6"}, W([8, 6], [8, 8]),
            W([8, 2], [11, 2]), W([11, 2], [11, 4]), {type: "bulb", a: [11, 4], b: [11, 6], spec: "b6"},
            W([11, 6], [11, 8]), W([11, 8], [8, 8]), W([8, 8], [6, 8]),
        ],
    },
    ohm: {
        label: "Om qanunu qurğusu",
        els: [
            {type: "battery", a: [7, 9], b: [5, 9], emf: 3, r: 0.2}, W([5, 9], [2, 9]),
            W([2, 9], [2, 7]), {type: "ammeter", a: [2, 7], b: [2, 5]}, W([2, 5], [2, 3]),
            W([2, 3], [3, 3]), {type: "switch", a: [3, 3], b: [5, 3], closed: true}, W([5, 3], [6, 3]),
            {type: "resistor", a: [6, 3], b: [8, 3], R: 10}, W([8, 3], [10, 3]),
            W([10, 3], [10, 9]), W([10, 9], [7, 9]),
        ],
        voltmeter: {x: 760, y: 470, red: [6, 3], black: [8, 3]},
    },
};
