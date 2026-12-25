// Körpü (müstəvi ferma) — saf model: materiallar, düyün toru, birbaşa sərtlik metodu, tros boşalması,
// Eyler dayanıqlığı, mexanizm (sərbəst düyün) tapılması, yük maşınının ox yükləri, qiymət və kütlə.
// Vahidlər: m, N, Pa, kq. Körpü iki eyni fermadan ibarətdir: hər biri yükün yarısını daşıyır.

export const G = 9.81;
export const CELL = 3;                    // tor addımı, m
export const COLS = 8;                    // aşırım 8 × 3 = 24 m
export const ROW_MIN = -2, ROW_MAX = 3;
export const SPAN = COLS * CELL;
export const MAX_LEN = 8.6;               // bir çubuğun ən böyük uzunluğu, m
export const DECK_LOAD = 3000;            // yol örtüyü, N/m (bir fermaya)
export const MAX_MEMBERS = 90;

// A — en kəsiyi, I — ətalət momenti, ft/fc — dartılma/sıxılma həddi, price — bir metr cüt çubuğun qiyməti (₼).
export const MATS = {
    timber: {id: "timber", label: "Taxta", note: "şam, 150 × 150 mm", E: 11e9, A: 0.0225, I: 0.15 ** 4 / 12, rho: 500, ft: 14e6, fc: 21e6, price: 45},
    steel: {id: "steel", label: "Polad", note: "kvadrat boru 120 × 120 × 6 mm", E: 210e9, A: 2.7e-3, I: 5.79e-6, rho: 7850, ft: 235e6, fc: 235e6, price: 180},
    cable: {id: "cable", label: "Tros", note: "Ø 32 mm, yalnız dartılma", E: 160e9, A: 5.2e-4, I: 0, rho: 8200, ft: 1000e6, fc: 0, price: 80},
};
export const JOINT_PRICE = 120;           // bir düyünün (cüt) qiyməti, ₼

// Dayaqlar: sol — tərpənməz oynaq, sağ — diyircəkli; qayadakı aşağı lövbərlər — tərpənməz.
export const SUPPORTS = [
    {c: 0, r: 0, fx: true, fy: true, kind: "pin"},
    {c: COLS, r: 0, fx: false, fy: true, kind: "roller"},
    {c: 0, r: -2, fx: true, fy: true, kind: "rock"},
    {c: COLS, r: -2, fx: true, fy: true, kind: "rock"},
];
const supportOf = (c, r) => SUPPORTS.find(s => s.c === c && s.r === r);

export const keyOf = (c, r) => `${c},${r}`;
export const nameOf = (c, r) => "ABCDEFGHI"[c] + (r - ROW_MIN + 1);
export function parseName(text) {
    const m = /^([A-Ia-i])\s*([1-6])$/.exec(String(text).trim());
    return m ? {c: "ABCDEFGHI".indexOf(m[1].toUpperCase()), r: Number(m[2]) - 1 + ROW_MIN} : null;
}
export const inGrid = (c, r) => Number.isInteger(c) && Number.isInteger(r) && c >= 0 && c <= COLS && r >= ROW_MIN && r <= ROW_MAX;
export const lengthOf = m => Math.hypot(m.b.c - m.a.c, m.b.r - m.a.r) * CELL;
export const sameMember = (m, a, b) => (eq(m.a, a) && eq(m.b, b)) || (eq(m.a, b) && eq(m.b, a));
const eq = (p, q) => p.c === q.c && p.r === q.r;
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

/** Çubuğun içindən keçdiyi tor nöqtələri (uclarsız). */
function inner(m) {
    const dc = m.b.c - m.a.c, dr = m.b.r - m.a.r, n = gcd(dc, dr), out = [];
    for (let i = 1; i < n; i++) out.push({c: m.a.c + dc / n * i, r: m.a.r + dr / n * i});
    return out;
}

/** Düyündən keçən çubuqları o düyündə bölür, təkrarları atır. */
export function normalize(members) {
    let list = members.map(m => ({a: {...m.a}, b: {...m.b}, mat: m.mat}));
    for (let guard = 0; guard < 6; guard++) {
        const used = new Set(list.flatMap(m => [keyOf(m.a.c, m.a.r), keyOf(m.b.c, m.b.r)]));
        for (const s of SUPPORTS) if (s.r === 0) used.add(keyOf(s.c, s.r));
        let split = false;
        const next = [];
        for (const m of list) {
            const mid = inner(m).find(p => used.has(keyOf(p.c, p.r)));
            if (mid) { split = true; next.push({a: m.a, b: mid, mat: m.mat}, {a: {...mid}, b: m.b, mat: m.mat}); } else next.push(m);
        }
        list = next;
        if (!split) break;
    }
    const seen = new Map();
    for (const m of list) {
        const a = keyOf(m.a.c, m.a.r), b = keyOf(m.b.c, m.b.r);
        seen.set(a < b ? a + "|" + b : b + "|" + a, m);           // sonuncu material qalır
    }
    return [...seen.values()];
}

/** Əlavə etmək olarmı? → {ok, list} və ya {ok: false, why}. */
export function addMember(members, a, b, mat) {
    if (!inGrid(a.c, a.r) || !inGrid(b.c, b.r) || !MATS[mat]) return {ok: false, why: "Düyün torun içində olmalıdır."};
    if (eq(a, b)) return {ok: false, why: "Çubuğun iki fərqli ucu olmalıdır."};
    const m = {a: {c: a.c, r: a.r}, b: {c: b.c, r: b.r}, mat};
    if (lengthOf(m) > MAX_LEN) return {ok: false, why: "Çubuq çox uzundur: ən çoxu 8,5 m olar."};
    const list = normalize([...members, m]);
    if (list.length > MAX_MEMBERS) return {ok: false, why: "Çubuqların sayı həddə çatdı."};
    return {ok: true, list};
}

export function cleanDesign(raw) {
    if (!Array.isArray(raw)) return null;
    const out = [];
    for (const m of raw.slice(0, MAX_MEMBERS)) {
        if (!Array.isArray(m)) continue;
        const [c1, r1, c2, r2, k] = m, mat = Object.keys(MATS)[k];
        if (!inGrid(c1, r1) || !inGrid(c2, r2) || !mat || (c1 === c2 && r1 === r2)) continue;
        const item = {a: {c: c1, r: r1}, b: {c: c2, r: r2}, mat};
        if (lengthOf(item) <= MAX_LEN) out.push(item);
    }
    return normalize(out);
}
export const packDesign = members => members.map(m => [m.a.c, m.a.r, m.b.c, m.b.r, Object.keys(MATS).indexOf(m.mat)]);

export function totals(members) {
    const joints = new Set(members.flatMap(m => [keyOf(m.a.c, m.a.r), keyOf(m.b.c, m.b.r)]));
    let mass = 0, cost = joints.size * JOINT_PRICE;
    for (const m of members) {
        const L = lengthOf(m), k = MATS[m.mat];
        mass += 2 * L * k.A * k.rho;
        cost += L * k.price;
    }
    return {mass, cost, joints: joints.size, count: members.length};
}

/** Çubuğun daşıya biləcəyi ən böyük qüvvə: dartılma, sıxılma (möhkəmlik) və Eyler həddi. */
export function limits(m) {
    const k = MATS[m.mat], L = lengthOf(m);
    const crush = k.fc * k.A, euler = Math.PI ** 2 * k.E * k.I / (L * L);
    return {tension: k.ft * k.A, crush, euler, comp: Math.min(crush, euler), slender: euler < crush};
}
/** N > 0 dartılma, N < 0 sıxılma → yüklənmə payı (1 = həddə çatıb). */
export function ratio(m, N) {
    if (N >= 0) return N / limits(m).tension;
    return m.mat === "cable" ? 0 : -N / limits(m).comp;
}
/** Çubuq necə dağılar: "tension" — qırılma/axma, "crush" — əzilmə, "buckle" — əyilib dayanıqlığı itirmə. */
export const failMode = (m, N) => (N >= 0 ? "tension" : limits(m).slender ? "buckle" : "crush");

/** Yol: 0-cı sətirdəki taxta/polad çubuqlar soldan sağa kəsilmədən getməlidir. */
export function road(members) {
    const deck = members.map((m, i) => ({m, i})).filter(({m}) => m.a.r === 0 && m.b.r === 0 && m.mat !== "cable")
        .map(({m, i}) => ({i, x0: Math.min(m.a.c, m.b.c) * CELL, x1: Math.max(m.a.c, m.b.c) * CELL, a: m.a.c < m.b.c ? m.a : m.b, b: m.a.c < m.b.c ? m.b : m.a}))
        .sort((p, q) => p.x0 - q.x0);
    let x = 0;
    for (const d of deck) if (d.x0 === x) x = d.x1;
    return {deck, ok: x === SPAN, gap: x === SPAN ? null : {c: x / CELL, r: 0}};
}

// ── simmetrik matrisin LDLᵀ ayrılışı ──────────────────────────────────────
function factor(K, n) {
    const L = K.slice();
    let dmax = 0;
    for (let i = 0; i < n; i++) dmax = Math.max(dmax, Math.abs(K[i * n + i]));
    for (let j = 0; j < n; j++) {
        let d = L[j * n + j];
        for (let k = 0; k < j; k++) d -= L[j * n + k] ** 2 * L[k * n + k];
        if (!(d > dmax * 1e-9)) return null;
        L[j * n + j] = d;
        for (let i = j + 1; i < n; i++) {
            let s = L[i * n + j];
            for (let k = 0; k < j; k++) if (L[j * n + k]) s -= L[i * n + k] * L[j * n + k] * L[k * n + k];
            L[i * n + j] = s / d;
        }
    }
    return L;
}
function back(L, n, f) {
    const x = Float64Array.from(f);
    for (let i = 0; i < n; i++) for (let k = 0; k < i; k++) x[i] -= L[i * n + k] * x[k];
    for (let i = 0; i < n; i++) x[i] /= L[i * n + i];
    for (let i = n - 1; i >= 0; i--) for (let k = i + 1; k < n; k++) x[i] -= L[k * n + i] * x[k];
    return x;
}

/**
 * Hesablayıcı: {stable, free: {c, r, name} | null, mode (mexanizmin hərəkət forması), nodes, solve(loads)}.
 * solve(loads) — loads: Map(düyün açarı → aşağı yönəlmiş qüvvə, N); öz çəkisi və yol örtüyü özü əlavə olunur.
 */
export function createSolver(members) {
    const nodes = [], index = new Map();
    for (const m of members) for (const p of [m.a, m.b]) {
        const k = keyOf(p.c, p.r);
        if (!index.has(k)) { index.set(k, nodes.length); nodes.push({c: p.c, r: p.r, sup: supportOf(p.c, p.r)}); }
    }
    let n = 0;
    for (const nd of nodes) { nd.dx = nd.sup?.fx ? -1 : n++; nd.dy = nd.sup?.fy ? -1 : n++; }
    const bars = members.map(m => {
        const i = nodes[index.get(keyOf(m.a.c, m.a.r))], j = nodes[index.get(keyOf(m.b.c, m.b.r))];
        const L = lengthOf(m), k = MATS[m.mat];
        return {i, j, L, cx: (m.b.c - m.a.c) * CELL / L, cy: (m.b.r - m.a.r) * CELL / L, EA: k.E * k.A, cable: m.mat === "cable"};
    });
    const base = new Float64Array(n);                              // daimi yük: öz çəkisi + yol örtüyü
    members.forEach((m, q) => {
        const b = bars[q], k = MATS[m.mat];
        const w = (k.A * k.rho * G + (m.a.r === 0 && m.b.r === 0 && m.mat !== "cable" ? DECK_LOAD : 0)) * b.L / 2;
        for (const nd of [b.i, b.j]) if (nd.dy >= 0) base[nd.dy] -= w;
    });
    const cache = new Map();
    function assemble(slack, shift = 0) {
        const K = new Float64Array(n * n);
        bars.forEach((b, q) => {
            if (slack.has(q)) return;
            const k = b.EA / b.L, d = [b.i.dx, b.i.dy, b.j.dx, b.j.dy], v = [-b.cx, -b.cy, b.cx, b.cy];
            for (let p = 0; p < 4; p++) for (let s = 0; s < 4; s++) if (d[p] >= 0 && d[s] >= 0) K[d[p] * n + d[s]] += k * v[p] * v[s];
        });
        if (shift) { let mx = 1; for (let i = 0; i < n; i++) mx = Math.max(mx, K[i * n + i]); for (let i = 0; i < n; i++) K[i * n + i] += mx * shift; }
        return K;
    }
    function factorFor(slack) {
        const key = [...slack].sort((a, b) => a - b).join(",");
        if (!cache.has(key)) { if (cache.size > 60) cache.clear(); cache.set(key, factor(assemble(slack), n)); }
        return cache.get(key);
    }
    /** Mexanizmin forması: ən kiçik sərtlikli hərəkət (tərs iterasiya). */
    function mechanism(slack) {
        const L = factor(assemble(slack, 1e-7), n);
        let x = Float64Array.from({length: n}, (_, i) => Math.sin(i * 12.9898 + 1) + 0.1);
        for (let it = 0; it < 8 && L; it++) {
            x = back(L, n, x);
            const mx = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0) || 1;
            x = x.map(v => v / mx);
        }
        const mode = nodes.map(nd => ({x: nd.dx >= 0 ? x[nd.dx] : 0, y: nd.dy >= 0 ? x[nd.dy] : 0}));
        let best = 0;
        mode.forEach((v, i) => { if (Math.hypot(v.x, v.y) > Math.hypot(mode[best].x, mode[best].y) + 1e-6) best = i; });
        const nd = nodes[best];
        return {mode, free: {c: nd.c, r: nd.r, name: nameOf(nd.c, nd.r)}};
    }
    let lastSlack = new Set();
    function solve(loads = null) {
        const f = Float64Array.from(base);
        if (loads) for (const [k, P] of loads) { const nd = nodes[index.get(k)]; if (nd && nd.dy >= 0) f[nd.dy] -= P; }
        let slack = new Set(lastSlack);
        for (let it = 0; it < 14; it++) {
            const L = factorFor(slack);
            if (!L) { if (slack.size && it === 0) { slack = new Set(); continue; } return {ok: false, ...mechanism(slack)}; }
            const x = back(L, n, f);
            const at = d => (d >= 0 ? x[d] : 0);
            const N = new Float64Array(bars.length), next = new Set();
            bars.forEach((b, q) => {
                const e = (at(b.j.dx) - at(b.i.dx)) * b.cx + (at(b.j.dy) - at(b.i.dy)) * b.cy;
                const val = b.EA / b.L * e;
                if (b.cable && val < -1e-3) { next.add(q); N[q] = 0; } else N[q] = val;
            });
            const same = next.size === slack.size && [...next].every(q => slack.has(q));
            if (same || it === 13) { lastSlack = slack; return {ok: true, N, slack, u: nodes.map(nd => ({x: at(nd.dx), y: at(nd.dy)}))}; }
            slack = next;
        }
        return {ok: false, ...mechanism(slack)};
    }
    const first = n ? solve() : {ok: false, mode: nodes.map(() => ({x: 0, y: 0})), free: null};
    return {stable: first.ok, free: first.ok ? null : first.free, mode: first.ok ? null : first.mode, rest: first, nodes, bars, solve};
}

// ── yük maşını ────────────────────────────────────────────────────────────
export const AXLES = [{dx: 0, k: 0.36}, {dx: -3.4, k: 0.32}, {dx: -4.7, k: 0.32}];   // dx — ön oxdan geriyə, m
/** Maşının kütləsi (kq) və ön oxunun yeri (m) → yolun düyünlərinə düşən yüklər (bir ferma üçün). */
export function truckLoads(deck, mass, front) {
    const out = new Map();
    const put = (p, P) => { const k = keyOf(p.c, p.r); out.set(k, (out.get(k) || 0) + P); };
    for (const ax of AXLES) {
        const x = front + ax.dx;
        if (x <= 0 || x >= SPAN) continue;
        const d = deck.find(q => x >= q.x0 && x <= q.x1);
        if (!d) continue;
        const P = mass * G * ax.k / 2, t = (x - d.x0) / (d.x1 - d.x0);
        put(d.a, P * (1 - t)); put(d.b, P * t);
    }
    return out;
}

/** Bütün keçid: hər çubuğun ən böyük yüklənmə payı və o andakı qüvvəsi, minimal ehtiyat əmsalı. */
export function envelope(members, mass, step = 0.25) {
    const solver = createSolver(members), way = road(members);
    if (!solver.stable || !way.ok) return {ok: false, solver, way};
    const peak = members.map(() => ({r: 0, N: 0, at: 0}));
    for (let x = 0; x <= SPAN + 5; x += step) {
        const s = solver.solve(truckLoads(way.deck, mass, x));
        if (!s.ok) return {ok: false, solver, way};
        members.forEach((m, i) => { const r = ratio(m, s.N[i]); if (r > peak[i].r) peak[i] = {r, N: s.N[i], at: x}; });
    }
    let worst = 0;
    peak.forEach((p, i) => { if (p.r > peak[worst].r) worst = i; });
    return {ok: true, peak, worst, safety: 1 / peak[worst].r, solver, way};
}

// ── hazır körpülər ────────────────────────────────────────────────────────
const M = (c1, r1, c2, r2, mat) => ({a: {c: c1, r: r1}, b: {c: c2, r: r2}, mat});
export const PRESETS = {
    warren: {label: "Uorren", make() {
        const s = "steel", out = [];
        for (let c = 0; c < 8; c += 2) out.push(M(c, 0, c + 2, 0, s), M(c, 0, c + 1, 1, s), M(c + 1, 1, c + 2, 0, s));
        for (let c = 1; c < 7; c += 2) out.push(M(c, 1, c + 2, 1, s));
        return out;
    }},
    pratt: {label: "Pratt", make() {
        const s = "steel", out = [];
        for (let c = 0; c < 8; c++) out.push(M(c, 0, c + 1, 0, s));
        for (let c = 1; c < 7; c++) out.push(M(c, 1, c + 1, 1, s));
        for (let c = 1; c < 8; c++) out.push(M(c, 0, c, 1, s));
        out.push(M(0, 0, 1, 1, s), M(8, 0, 7, 1, s));
        for (let c = 1; c < 4; c++) out.push(M(c, 1, c + 1, 0, s), M(8 - c, 1, 7 - c, 0, s));
        return out;
    }},
    weak: {label: "Zəif körpü", make() {
        const s = "timber", out = [];
        for (let c = 0; c < 8; c += 2) out.push(M(c, 0, c + 2, 0, s), M(c, 0, c + 1, 1, s), M(c + 1, 1, c + 2, 0, s));
        for (let c = 1; c < 7; c += 2) out.push(M(c, 1, c + 2, 1, s));
        return out;
    }},
};
/** Başlanğıc: iki çubuğu çatmayan Uorren ferması (tərpənən mexanizm). */
export const MISSING = [{a: {c: 3, r: 1}, b: {c: 4, r: 0}}, {a: {c: 4, r: 0}, b: {c: 5, r: 1}}];
export const starter = () => PRESETS.warren.make().filter(m => !MISSING.some(q => sameMember(m, q.a, q.b)));
