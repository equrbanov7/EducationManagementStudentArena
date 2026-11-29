// Yırtıcı və şikar — agent əsaslı model (DOM-suz, node-da da işləyir) + Lotka–Volterra ODE (RK4).
//
// Vaxt vahidi — gün, məsafə — səhnə pikseli. Simulyasiya sabit addımla (H = 0,1 gün) gedir və bütün
// təsadüfilik toxumlu RNG-dən (mulberry32) gəlir → eyni toxum + eyni başlanğıc = eyni gediş.
//
// Ot: çəmən 28×13 xanaya bölünüb, hər xanada biokütlə g ∈ [0,1]:
//     dg/dt = r_ot · f · m · (g + 0,04)·(1 − g)      (logistik bərpa; 0,04 — torpaqdakı toxum ehtiyatı)
//     f — torpağın münbitliyi (0,3…1,3; ot ləki səpmək artırır), m — nəmlik (quraqlıqda 0,25,
//     sututar yanında 1 + 0,8·yaxınlıq; quraqlıqda da sututar yanı yaşıl qalır).
// Dovşan: enerji E; gündə 0,08 xərcləyir, xanada ot varsa gündə ≤ 0,4 yeyir (ot → enerji 1:1).
//     Doğum ehtimalı b_D·gün⁻¹ (E > 0,7 və yaş > 25 gün), valideyn 0,35 enerji verir. E = 0 → aclıq,
//     yaş > ömür (≈ 250 gün) → qocalıq. 55 px-dən yaxın tülkü görəndə qaçır. Hasarın içinə tülkü girə bilmir (sığınacaq).
// Tülkü: gündə 0,05 enerji xərcləyir; ac olanda (E < 1,6) 110 px radiusda ən yaxın dovşanı qovur, çatanda
//     ovun uğuru = ov effektivliyi (sürgü). Hər ov +0,5 enerji. Doğum ehtimalı b_T·gün⁻¹ (E > 1,0, yaş > 30),
//     valideyn enerjisinin 0,5-i balaya keçir. Aclıq / qocalıq (≈ 400 gün) ilə ölür.
// Hadisələr: quraqlıq (45 gün, m ↓), xəstəlik (SIR, daşıyıcı ilə: 140 px radiusdakı hər həssas dovşan gündə 0,07 ehtimalla
//     yoluxur; gündə 0,06 ölüm, 0,04 sağalma → immun; R₀ ≈ 0,07·N₁₄₀/0,1 ∝ sıxlıq — seyrək populyasiyada epidemiya sönür),
//     ov mövsümü (12 gün, hər tülkü gündə 0,1 ehtimalla vurulur), yeni yırtıcılar (kənardan +6 tülkü).
//
// Orta sahə (mean-field) yaxınlaşması ilə Lotka–Volterra parametrləri:
//     R' = αR(1 − R/K) − βRF,   F' = δβRF − γF     (klassik LV-də K = ∞)
//     α = 0,45·b_D − 1/ömür_D   (25 günlük yetkinlik gecikməsi; ölçülən ilkin artım ≈ 0,04 gün⁻¹ — b_D = 0,1-də),
//     β = eff·0,32·2·r_hiss·v_T / A   (A — açıq sahə; 2rv/A — kütlələrin təsiri qanunu ilə qarşılaşma tezliyi,
//         0,32 — qovma uğuru və toxluq payı: 6 toxum × 300 gündə ovlar / Σ R·F·gün ilə ölçülüb),
//     δ = qazanc/Ē_T = 0,5 bala/ov,  γ = xərc_T/Ē_T + 1/ömür_T ≈ 0,0525 gün⁻¹ (ovsuz tülkü ≈ 20 günə ölür),
//     K = 0,2·Σ_xana r_ot·f·m / xərc_D   (ölçülən K ≈ 0,72 × həndəsi davamlı məhsul).
//     Tarazlıq: R* = γ/(δβ) ≈ 66, F* = α(1 − R*/K)/β ≈ 12 (agentlərdə orta ≈ 70 və ≈ 11);
//     kiçik rəqslərin periodu T ≈ 2π/√(αγ) ≈ 135 gün — agentlərdə 120–170 gün.
export const MEADOW = {x: 40, y: 168, w: 1120, h: 520};
export const CELL = 40;
export const COLS = MEADOW.w / CELL, ROWS = MEADOW.h / CELL;
export const H = 0.1;                       // simulyasiya addımı, gün
export const CAP = 400, CAP_FOX = 90;
export const FENCE = {w: 190, h: 126};
export const WATER_R = 44, WATER_REACH = 150;

export const DEF = {bR: 0.1, bF: 0.08, rG: 0.2, eff: 0.6};
export const SEED = 34;          // standart toxum: 2+ dramatik dövr, tülkü az qala tükənir, lakin sağ qalır
const R_ = {met: 0.08, eat: 0.4, birthE: 0.7, give: 0.35, adult: 25, life: 250, speed: 12, flee: 50, alarm: 55};
const F_ = {met: 0.05, gain: 0.5, full: 1.6, birthE: 1.0, give: 0.5, adult: 30, life: 400, speed: 22, chase: 62, sense: 110, Ebar: 1.0};
export const BIO = {R: R_, F: F_};

export function rng(seed) {
    let a = seed >>> 0;
    const f = () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.state = () => a;
    f.set = s => { a = s >>> 0; };
    return f;
}

function noiseField(r) {
    // hamar təsadüfi münbitlik: 4×3 qaba tor + bilinear interpolyasiya
    const gx = 6, gy = 4, base = [];
    for (let i = 0; i < gx * gy; i++) base.push(r());
    const out = new Float32Array(COLS * ROWS);
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
        const u = (i / (COLS - 1)) * (gx - 1), v = (j / (ROWS - 1)) * (gy - 1);
        const i0 = Math.min(gx - 2, Math.floor(u)), j0 = Math.min(gy - 2, Math.floor(v));
        const fu = u - i0, fv = v - j0;
        const a = base[j0 * gx + i0], b = base[j0 * gx + i0 + 1], c = base[(j0 + 1) * gx + i0], d = base[(j0 + 1) * gx + i0 + 1];
        const n = (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv;
        out[j * COLS + i] = 0.45 + 0.55 * n;
    }
    return out;
}

export function createWorld(seed = SEED, params = {}) {
    const r = rng(seed);
    const w = {
        seed, r, p: {...DEF, ...params},
        day: 0, nextId: 1, acc: 0,
        rabbits: [], foxes: [],
        grass: new Float32Array(COLS * ROWS), fert: null, moist: new Float32Array(COLS * ROWS),
        fences: [], waters: [],
        drought: 0, hunt: 0,
        births: {R: 0, F: 0}, deaths: {R: 0, F: 0}, kills: 0,
        log: [],            // son ölüm/hadisə qeydləri (vizual effektlər üçün; saxlanmır)
        bucketsR: Array.from({length: COLS * ROWS}, () => []),
        bucketsF: Array.from({length: COLS * ROWS}, () => []),
    };
    w.fert = noiseField(r);
    w.grass.fill(0.85);
    computeMoisture(w);
    return w;
}

export function computeMoisture(w) {
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
        const cx = MEADOW.x + (i + 0.5) * CELL, cy = MEADOW.y + (j + 0.5) * CELL;
        let near = 0;
        for (const wt of w.waters) near = Math.max(near, 1 - Math.hypot(cx - wt.x, cy - wt.y) / WATER_REACH);
        w.moist[j * COLS + i] = Math.max(0, near);
    }
}

export const cellOf = (x, y) => {
    const i = Math.min(COLS - 1, Math.max(0, Math.floor((x - MEADOW.x) / CELL)));
    const j = Math.min(ROWS - 1, Math.max(0, Math.floor((y - MEADOW.y) / CELL)));
    return j * COLS + i;
};
export const inMeadow = (x, y, pad = 0) => x >= MEADOW.x + pad && x <= MEADOW.x + MEADOW.w - pad && y >= MEADOW.y + pad && y <= MEADOW.y + MEADOW.h - pad;
export const inFence = (w, x, y, pad = 0) => w.fences.some(f => x > f.x - f.w / 2 - pad && x < f.x + f.w / 2 + pad && y > f.y - f.h / 2 - pad && y < f.y + f.h / 2 + pad);
export const inWater = (w, x, y, pad = 0) => w.waters.some(o => ((x - o.x) / (WATER_R * 1.5 + pad)) ** 2 + ((y - o.y) / (WATER_R + pad)) ** 2 < 1);

function newAnimal(w, kind, x, y, extra = {}) {
    const r = w.r, B = kind === "R" ? R_ : F_;
    return {
        id: w.nextId++, kind, x, y, hd: r() * Math.PI * 2, sp: 0,
        E: kind === "R" ? 0.6 + 0.3 * r() : 0.9 + 0.3 * r(),
        age: extra.age ?? (B.adult + r() * 40), life: B.life * (0.8 + 0.4 * r()),
        inf: 0, kids: 0, state: "", cool: 0, target: null, dead: false, cause: "", born: w.day,
        ...extra,
    };
}

export function addAnimal(w, kind, x, y, extra) {
    const list = kind === "R" ? w.rabbits : w.foxes;
    if (w.rabbits.length + w.foxes.length >= CAP || (kind === "F" && w.foxes.length >= CAP_FOX)) return null;
    x = Math.min(MEADOW.x + MEADOW.w - 6, Math.max(MEADOW.x + 6, x));
    y = Math.min(MEADOW.y + MEADOW.h - 6, Math.max(MEADOW.y + 6, y));
    const a = newAnimal(w, kind, x, y, extra);
    list.push(a);
    return a;
}

export function scatter(w, kind, n, cx, cy, radius = 36) {
    const out = [];
    for (let k = 0; k < n; k++) {
        let x = cx, y = cy;
        for (let t = 0; t < 8; t++) {
            const a = w.r() * Math.PI * 2, d = radius * Math.sqrt(w.r());
            x = cx + Math.cos(a) * d; y = cy + Math.sin(a) * d;
            if (!inWater(w, x, y, 4) && !(kind === "F" && inFence(w, x, y, 6))) break;
        }
        const a = addAnimal(w, kind, x, y);
        if (a) out.push(a);
    }
    return out;
}

export function seedGrass(w, x, y, radius = 70) {
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
        const cx = MEADOW.x + (i + 0.5) * CELL, cy = MEADOW.y + (j + 0.5) * CELL;
        const d = Math.hypot(cx - x, cy - y);
        if (d < radius + CELL / 2) {
            const k = j * COLS + i, s = 1 - d / (radius + CELL);
            w.fert[k] = Math.min(1.3, w.fert[k] + 0.45 * s);
            w.grass[k] = Math.max(w.grass[k], 0.6 + 0.4 * s);
        }
    }
}

export const grassCover = w => { let s = 0; for (let k = 0; k < w.grass.length; k++) s += w.grass[k]; return s / w.grass.length; };

function bucketize(list, buckets) {
    for (const b of buckets) b.length = 0;
    for (const a of list) buckets[cellOf(a.x, a.y)].push(a);
}

function nearest(w, buckets, x, y, radius, filter) {
    const ci = Math.floor((x - MEADOW.x) / CELL), cj = Math.floor((y - MEADOW.y) / CELL), span = Math.ceil(radius / CELL);
    let best = null, bd = radius * radius;
    for (let j = Math.max(0, cj - span); j <= Math.min(ROWS - 1, cj + span); j++) {
        for (let i = Math.max(0, ci - span); i <= Math.min(COLS - 1, ci + span); i++) {
            for (const a of buckets[j * COLS + i]) {
                if (a.dead || (filter && !filter(a))) continue;
                const d = (a.x - x) ** 2 + (a.y - y) ** 2;
                if (d < bd) { bd = d; best = a; }
            }
        }
    }
    return best;
}

function move(w, a, speed, h, avoidFence) {
    const r = w.r;
    let nx = a.x + Math.cos(a.hd) * speed * h, ny = a.y + Math.sin(a.hd) * speed * h;
    if (!inMeadow(nx, ny, 4)) {
        if (nx < MEADOW.x + 4 || nx > MEADOW.x + MEADOW.w - 4) a.hd = Math.PI - a.hd;
        if (ny < MEADOW.y + 4 || ny > MEADOW.y + MEADOW.h - 4) a.hd = -a.hd;
        a.hd += (r() - 0.5) * 0.6;
        return;
    }
    if (inWater(w, nx, ny) || (avoidFence && inFence(w, nx, ny, 4))) { a.hd += Math.PI * (0.6 + 0.8 * r()); return; }
    a.x = nx; a.y = ny; a.sp = speed;
}

function die(w, a, cause) {
    if (a.dead) return;
    a.dead = true; a.cause = cause;
    w.deaths[a.kind]++;
    if (w.log.length < 60) w.log.push({kind: a.kind, x: a.x, y: a.y, cause, id: a.id});
}

function birth(w, parent, list, B) {
    if (w.rabbits.length + w.foxes.length >= CAP || (parent.kind === "F" && w.foxes.length >= CAP_FOX)) return;
    const a = w.r() * Math.PI * 2;
    const kid = newAnimal(w, parent.kind, parent.x + Math.cos(a) * 8, parent.y + Math.sin(a) * 8, {age: 0, E: B.give});
    parent.E -= B.give; parent.kids++;
    list.push(kid);
    w.births[parent.kind]++;
    if (w.log.length < 60) w.log.push({kind: parent.kind, x: kid.x, y: kid.y, cause: "born", id: kid.id});
}

function stepGrass(w, h) {
    const dry = w.drought > 0;
    for (let k = 0; k < w.grass.length; k++) {
        const near = w.moist[k];
        const m = dry ? 0.25 + 0.6 * near : 1 + 0.8 * near;
        const g = w.grass[k];
        w.grass[k] = Math.min(1, g + w.p.rG * w.fert[k] * m * (g + 0.04) * (1 - g) * h);
    }
}

function stepFoxes(w, h) {
    const r = w.r, p = w.p;
    const n0 = w.foxes.length;
    for (let i = 0; i < n0; i++) {
        const f = w.foxes[i];
        if (f.dead) continue;
        f.age += h; f.E -= F_.met * h; f.cool = Math.max(0, f.cool - h);
        if (w.hunt > 0 && r() < 0.1 * h) { die(w, f, "ov"); continue; }
        if (f.E <= 0) { die(w, f, "aclıq"); continue; }
        if (f.age > f.life) { die(w, f, "qocalıq"); continue; }
        let t = f.target;
        if (t && (t.dead || inFence(w, t.x, t.y) || (t.x - f.x) ** 2 + (t.y - f.y) ** 2 > (F_.sense * 1.4) ** 2)) t = f.target = null;
        if (!t && f.E < F_.full && f.cool <= 0) t = f.target = nearest(w, w.bucketsR, f.x, f.y, F_.sense, a => !inFence(w, a.x, a.y));
        if (t) {
            f.state = "hunt";
            const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy);
            f.hd = Math.atan2(dy, dx);
            if (d < 9) {
                if (r() < p.eff) {
                    die(w, t, "tülkü"); f.E = Math.min(2, f.E + F_.gain); w.kills++; f.state = "eat"; f.cool = 0.3;
                } else { f.cool = 0.6; f.state = "miss"; }
                f.target = null;
            } else move(w, f, F_.chase, h, true);
        } else {
            f.state = f.E < 0.35 ? "hungry" : "roam";
            f.hd += (r() - 0.5) * 1.2 * Math.sqrt(h * 10);
            move(w, f, F_.speed, h, true);
        }
        if (f.E > F_.birthE && f.age > F_.adult && r() < p.bF * h) birth(w, f, w.foxes, F_);
    }
}

function stepRabbits(w, h) {
    const r = w.r, p = w.p;
    const n0 = w.rabbits.length;
    for (let i = 0; i < n0; i++) {
        const a = w.rabbits[i];
        if (a.dead) continue;
        a.age += h; a.E -= R_.met * h;
        if (a.inf === 1) {
            if (r() < 0.06 * h) { die(w, a, "xəstəlik"); continue; }
            if (r() < 0.04 * h) a.inf = 2;
            else infectNear(w, a, h);
        }
        if (a.E <= 0) { die(w, a, "aclıq"); continue; }
        if (a.age > a.life) { die(w, a, "qocalıq"); continue; }
        const safe = inFence(w, a.x, a.y);
        const fox = safe ? null : nearest(w, w.bucketsF, a.x, a.y, R_.alarm);
        const slow = a.inf === 1 ? 0.55 : 1;
        if (fox) {
            a.state = "flee";
            a.hd = Math.atan2(a.y - fox.y, a.x - fox.x) + (r() - 0.5) * 0.5;
            move(w, a, R_.flee * slow, h, false);
        } else {
            const k = cellOf(a.x, a.y), g = w.grass[k];
            if (g > 0.12 && a.E < 1.2) {
                a.state = "graze";
                const bite = Math.min(g - 0.05, R_.eat * h * slow);
                w.grass[k] -= bite; a.E += bite;
                if (r() < 0.25 * h) a.hd += (r() - 0.5) * 2;
                move(w, a, R_.speed * 0.25, h, false);
            } else {
                a.state = a.E < 0.3 ? "hungry" : "roam";
                if (r() < 0.3) {
                    // ən yaşıl istiqamət: 4 namizəddən 40 px irəlidə ən çox otu olan
                    let best = a.hd, bg = -1;
                    for (let c = 0; c < 4; c++) {
                        const hd = c === 0 ? a.hd : r() * Math.PI * 2;
                        const gx = a.x + Math.cos(hd) * 40, gy = a.y + Math.sin(hd) * 40;
                        const gg = inMeadow(gx, gy) ? w.grass[cellOf(gx, gy)] + (c === 0 ? 0.05 : 0) : -1;
                        if (gg > bg) { bg = gg; best = hd; }
                    }
                    a.hd = best;
                }
                move(w, a, R_.speed * slow, h, false);
            }
        }
        if (a.inf !== 1 && a.E > R_.birthE && a.age > R_.adult && r() < p.bR * h) birth(w, a, w.rabbits, R_);
    }
}

function infectNear(w, a, h) {
    // daşıyıcılar (birə, ağcaqanad) vasitəsilə: 140 px radiusdakı hər həssas dovşana gündə 0,07 ehtimal
    const ci = Math.floor((a.x - MEADOW.x) / CELL), cj = Math.floor((a.y - MEADOW.y) / CELL);
    for (let j = Math.max(0, cj - 4); j <= Math.min(ROWS - 1, cj + 4); j++) {
        for (let i = Math.max(0, ci - 4); i <= Math.min(COLS - 1, ci + 4); i++) {
            for (const b of w.bucketsR[j * COLS + i]) {
                if (b.inf || b.dead || (b.x - a.x) ** 2 + (b.y - a.y) ** 2 > 140 * 140) continue;
                if (w.r() < 0.07 * h) b.inf = 1;
            }
        }
    }
}

function compact(list) {
    let j = 0;
    for (let i = 0; i < list.length; i++) if (!list[i].dead) list[j++] = list[i];
    list.length = j;
}

/** Bir sabit addım (H gün). */
export function step(w, h = H) {
    stepGrass(w, h);
    bucketize(w.rabbits, w.bucketsR);
    stepFoxes(w, h);
    bucketize(w.foxes, w.bucketsF);
    stepRabbits(w, h);
    compact(w.rabbits); compact(w.foxes);
    for (const f of w.foxes) if (f.target?.dead) f.target = null;
    w.drought = w.drought > h / 2 ? w.drought - h : 0;
    w.hunt = w.hunt > h / 2 ? w.hunt - h : 0;
    w.day = Math.round((w.day + h) * 1000) / 1000;
}

/** Xəstəlik: düşdüyü nöqtəyə ən yaxın ≤ 6 dovşanı yoluxdurur. Qaytarır: yoluxanların sayı. */
export function infectAt(w, x, y) {
    const pool = w.rabbits.filter(a => !a.inf && Math.hypot(a.x - x, a.y - y) < 140)
        .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, 6);
    pool.forEach(a => { a.inf = 1; });
    return pool.length;
}

/** Kənardan yeni yırtıcılar. */
export function introduceFoxes(w, n = 6) {
    const out = [];
    for (let k = 0; k < n; k++) {
        const side = Math.floor(w.r() * 4), u = w.r();
        const x = side === 0 ? MEADOW.x + 8 : side === 1 ? MEADOW.x + MEADOW.w - 8 : MEADOW.x + u * MEADOW.w;
        const y = side === 2 ? MEADOW.y + 8 : side === 3 ? MEADOW.y + MEADOW.h - 8 : MEADOW.y + u * MEADOW.h;
        const a = addAnimal(w, "F", x, y, {E: 1.0});
        if (a) { a.hd = Math.atan2(MEADOW.y + MEADOW.h / 2 - y, MEADOW.x + MEADOW.w / 2 - x); out.push(a); }
    }
    return out;
}

// ── Lotka–Volterra: orta sahə parametrləri və RK4 ─────────────────────────
export function lvParams(w) {
    const p = w.p;
    let area = MEADOW.w * MEADOW.h;
    for (const f of w.fences) area -= f.w * f.h * 0.9;
    for (const o of w.waters) area -= Math.PI * WATER_R * WATER_R * 1.5;
    const dry = w.drought > 0;
    let Y = 0;
    for (let k = 0; k < w.grass.length; k++) Y += p.rG * w.fert[k] * (dry ? 0.25 + 0.6 * w.moist[k] : 1 + 0.8 * w.moist[k]);
    const alpha = Math.max(0.001, 0.45 * p.bR - 1 / R_.life);
    const beta = p.eff * 0.32 * 2 * F_.sense * F_.speed / area;
    const delta = F_.gain / F_.Ebar;
    const gamma = F_.met / F_.Ebar + 1 / F_.life;
    const K = 0.2 * Y / R_.met;
    return {alpha, beta, delta, gamma, K};
}

export function lvDeriv(R, F, q, logistic) {
    const growth = logistic ? q.alpha * R * (1 - R / q.K) : q.alpha * R;
    return [growth - q.beta * R * F, q.delta * q.beta * R * F - q.gamma * F];
}

/** RK4 inteqrasiyası: [R0,F0]-dan `days` günə, addım dt. Qaytarır [[t,R,F], …] (hər `every` gündən bir). */
export function lvSolve(R0, F0, q, logistic, days, dt = 0.05, every = 1) {
    let R = R0, F = F0, t = 0;
    const out = [[0, R, F]];
    let next = every;
    const n = Math.ceil(days / dt);
    for (let i = 0; i < n; i++) {
        const [a1, b1] = lvDeriv(R, F, q, logistic);
        const [a2, b2] = lvDeriv(R + dt / 2 * a1, F + dt / 2 * b1, q, logistic);
        const [a3, b3] = lvDeriv(R + dt / 2 * a2, F + dt / 2 * b2, q, logistic);
        const [a4, b4] = lvDeriv(R + dt * a3, F + dt * b3, q, logistic);
        R = Math.max(0, R + dt / 6 * (a1 + 2 * a2 + 2 * a3 + a4));
        F = Math.max(0, F + dt / 6 * (b1 + 2 * b2 + 2 * b3 + b4));
        t += dt;
        if (t >= next - 1e-9) { out.push([Math.round(t * 100) / 100, R, F]); next += every; }
        if (R > 1e5 || F > 1e5) break;
    }
    return out;
}

export function lvEquilibrium(q, logistic) {
    const Rs = q.gamma / (q.delta * q.beta);
    const Fs = logistic ? q.alpha * (1 - Rs / q.K) / q.beta : q.alpha / q.beta;
    return {R: Rs, F: Math.max(0, Fs)};
}

// ── saxla / bərpa ──────────────────────────────────────────────────────────
const r2 = v => Math.round(v * 100) / 100;
export function serialize(w) {
    const pack = a => [a.id, Math.round(a.x), Math.round(a.y), r2(a.hd), r2(a.E), r2(a.age), Math.round(a.life), a.inf, a.kids, r2(a.born)];
    return {
        seed: w.seed, rs: w.r.state(), p: {...w.p}, day: w.day, nextId: w.nextId, drought: r2(w.drought), hunt: r2(w.hunt),
        R: w.rabbits.map(pack), F: w.foxes.map(pack),
        g: Array.from(w.grass, v => Math.round(v * 100)), f: Array.from(w.fert, v => Math.round(v * 100)),
        fences: w.fences.map(f => [Math.round(f.x), Math.round(f.y)]), waters: w.waters.map(o => [Math.round(o.x), Math.round(o.y)]),
        births: {...w.births}, deaths: {...w.deaths}, kills: w.kills,
    };
}

export function restore(s) {
    if (!s || typeof s !== "object") return null;
    const w = createWorld(Number(s.seed) || SEED, s.p || {});
    w.r.set(Number(s.rs) || 1);
    w.day = Number(s.day) || 0; w.nextId = Number(s.nextId) || 1;
    w.drought = Number(s.drought) || 0; w.hunt = Number(s.hunt) || 0;
    const unpack = (kind, v) => ({
        id: v[0], kind, x: v[1], y: v[2], hd: v[3], sp: 0, E: v[4], age: v[5], life: v[6], inf: v[7] || 0, kids: v[8] || 0,
        born: v[9] || 0, state: "", cool: 0, target: null, dead: false, cause: "",
    });
    if (Array.isArray(s.R)) w.rabbits = s.R.slice(0, CAP).map(v => unpack("R", v));
    if (Array.isArray(s.F)) w.foxes = s.F.slice(0, CAP_FOX).map(v => unpack("F", v));
    if (Array.isArray(s.g) && s.g.length === w.grass.length) s.g.forEach((v, k) => { w.grass[k] = v / 100; });
    if (Array.isArray(s.f) && s.f.length === w.fert.length) s.f.forEach((v, k) => { w.fert[k] = v / 100; });
    if (Array.isArray(s.fences)) w.fences = s.fences.slice(0, 2).map(([x, y]) => ({x, y, w: FENCE.w, h: FENCE.h}));
    if (Array.isArray(s.waters)) w.waters = s.waters.slice(0, 2).map(([x, y]) => ({x, y}));
    if (s.births) w.births = {R: s.births.R || 0, F: s.births.F || 0};
    if (s.deaths) w.deaths = {R: s.deaths.R || 0, F: s.deaths.F || 0};
    w.kills = s.kills || 0;
    computeMoisture(w);
    return w;
}
