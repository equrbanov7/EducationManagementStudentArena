// «Kilidli otaq» — saf model: tapmacaların toxumlu variantları, güzgü optikası, moment, Arximed, maqnitli labirint, rəqqas, şifrə.
export const G = 9.81;
export const RHO_W = 1000;                                                   // kq/m³
export const PUZZLES = ["light", "balance", "water", "clock"];               // rəqəm verən dörd tapmaca (maqnit açar verir)
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Toxumlu təsadüfi ədədlər (mulberry32): eyni toxum → eyni otaq. */
export function rngOf(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];
export function shuffle(rng, list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ── işıq və güzgülər (masaya yuxarıdan baxış, səhnə koordinatları) ─────────
export const LAMP = {x: 96, y: 590, a: 0};
export const MIRROR_L = 84;
export const TARGET = {x: 742, y: 300, r: 17};                                // rəsmin qarşısındakı dəlik
export const FILTERS = {none: {label: "Filtrsiz", t: [1, 1, 1], color: "#fff4d6"}, red: {label: "Qırmızı", t: [1, 0, 0], color: "#ff4b3e"}, green: {label: "Yaşıl", t: [0, 1, 0], color: "#43d86b"}, blue: {label: "Göy", t: [0, 0, 1], color: "#4c8dff"}};
export const GEMS = {red: "yaqut", green: "zümrüd", blue: "sapfir"};
const CH = {red: 0, green: 1, blue: 2};

/** Şüanın (p, bucaq) xətt parçası ilə kəsişməsi: məsafə və ya null. */
function hitSeg(x, y, dx, dy, s) {
    const ex = s.x2 - s.x1, ey = s.y2 - s.y1, den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((s.x1 - x) * ey - (s.y1 - y) * ex) / den, u = ((s.x1 - x) * dy - (s.y1 - y) * dx) / den;
    return t > 1e-6 && u >= 0 && u <= 1 ? t : null;
}
/** Güzgünün səthi: a — güzgü müstəvisinin bucağı (dərəcə). */
export const mirrorSeg = m => { const r = m.a * Math.PI / 180, c = Math.cos(r) * MIRROR_L / 2, s = Math.sin(r) * MIRROR_L / 2; return {x1: m.x - c, y1: m.y - s, x2: m.x + c, y2: m.y + s}; };
const boxSegs = b => [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]].map(q => ({x1: b.x + q[0] * b.w, y1: b.y + q[1] * b.h, x2: b.x + q[2] * b.w, y2: b.y + q[3] * b.h}));

/** Lampadan çıxan şüanın yolu: {pts, hits: [{i, inc}], ok}. Düşmə bucağı = qayıtma bucağı. */
export function traceBeam(mirrors, blocks, area = {x0: 34, y0: 80, x1: 742, y1: 640}) {
    let x = LAMP.x, y = LAMP.y, dx = Math.cos(LAMP.a), dy = Math.sin(LAMP.a);
    const pts = [[x, y]], hits = [], walls = blocks.flatMap(boxSegs), rim = boxSegs({x: area.x0, y: area.y0, w: area.x1 - area.x0, h: area.y1 - area.y0});
    for (let n = 0; n < 9; n++) {
        let best = Infinity, mi = -1;
        mirrors.forEach((m, i) => { const t = hitSeg(x, y, dx, dy, mirrorSeg(m)); if (t != null && t < best) { best = t; mi = i; } });
        for (const s of walls) { const t = hitSeg(x, y, dx, dy, s); if (t != null && t < best) { best = t; mi = -2; } }
        for (const s of rim) { const t = hitSeg(x, y, dx, dy, s); if (t != null && t < best) { best = t; mi = -3; } }
        if (best === Infinity) break;
        x += dx * best; y += dy * best; pts.push([x, y]);
        if (mi === -3) return {pts, hits, ok: Math.abs(x - TARGET.x) < 1 && Math.abs(y - TARGET.y) <= TARGET.r && hits.length >= 3};
        if (mi < 0) break;
        const r = mirrors[mi].a * Math.PI / 180, tx = Math.cos(r), ty = Math.sin(r), along = dx * tx + dy * ty;
        hits.push({i: mi, inc: Math.acos(clamp(Math.abs(dx * ty - dy * tx), 0, 1)) * 180 / Math.PI});
        dx = 2 * along * tx - dx; dy = 2 * along * ty - dy;                   // müstəvi boyunca saxlanır, normal boyunca əksinə çevrilir
        x += dx * 1e-4; y += dy * 1e-4;
    }
    return {pts, hits, ok: false};
}
const norm180 = a => ((a % 180) + 180) % 180;
/** A → M → B yolu üçün güzgü müstəvisinin bucağı (düşmə və qayıtma istiqamətlərinin tənböləni). */
export function mirrorFor(from, m, to) {
    const a1 = Math.atan2(m.y - from.y, m.x - from.x), a2 = Math.atan2(to.y - m.y, to.x - m.x);
    return norm180((a1 + a2) / 2 * 180 / Math.PI);
}
export function solveMirrors(ms) { const way = [LAMP, ...ms, TARGET]; return ms.map((m, i) => mirrorFor(way[i], m, way[i + 2])); }
function lightCase(rng, digit) {
    const j = k => (rng() - 0.5) * k, ms = [{x: 420 + j(90), y: 590}, {x: 250 + j(80), y: 210 + j(30)}, {x: 560 + j(50), y: 470 + j(30)}];
    const good = solveMirrors(ms), key = pick(rng, ["red", "green", "blue"]), decoyKey = pick(rng, Object.keys(CH).filter(k => k !== key));
    const mirrors = ms.map((m, i) => ({...m, a: norm180(Math.round(good[i] + (rng() < 0.5 ? -1 : 1) * (24 + rng() * 40)))}));
    const blocks = [{x: 566, y: 238, w: 66, h: 112, kind: "books"}, {x: 596, y: 566, w: 86, h: 50, kind: "ink"}];
    let decoy = Math.floor(rng() * 10); if (decoy === digit) decoy = (decoy + 3) % 10;
    return {digit, mirrors, blocks, key, decoyKey, decoy, dots: Math.floor(rng() * 1e9)};
}

// ── nöqtəli rəsm: rəqəm yalnız bir filtrdə görünür ─────────────────────────
const SEG = {a: [0.22, 0.12, 0.78, 0.12], b: [0.78, 0.12, 0.78, 0.5], c: [0.78, 0.5, 0.78, 0.88], d: [0.22, 0.88, 0.78, 0.88], e: [0.22, 0.5, 0.22, 0.88], f: [0.22, 0.12, 0.22, 0.5], g: [0.22, 0.5, 0.78, 0.5]};
const DIGIT = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgecd", "abc", "abcdefg", "abcdfg"];
/** (u, v) nöqtəsi (0…1) rəqəmin cizgisinin üstündədirmi? */
export function inDigit(d, u, v, half = 0.105) {
    return [...DIGIT[d]].some(k => { const [x1, y1, x2, y2] = SEG[k], w = 0.62, dx = (x2 - x1) * w, dy = y2 - y1, L = dx * dx + dy * dy, px = (u - x1) * w, py = v - y1, t = clamp((px * dx + py * dy) / L, 0, 1); return Math.hypot(px - dx * t, py - dy * t) < half * w * 1.25; });
}
/** Boya nöqtələri: hər kanalın (R, G, B) əks etdirmə əmsalı. Açar kanalda əsl rəqəm, başqa birində yalançı rəqəm udulur;
 *  üçüncü kanal parlaqlığı bərabərləşdirir ki, ağ işıqda tünd nöqtələr rəqəmi ələ verməsin. */
export function paintDots(c, w = 300, h = 380) {
    const rng = rngOf(c.dots), out = [], step = 17;
    for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) {
        const px = x + (rng() - 0.5) * 5, py = y + (rng() - 0.5) * 5, u = (px - w * 0.14) / (w * 0.72), v = (py - h * 0.1) / (h * 0.8), refl = [0, 0, 0];
        for (const k of Object.keys(CH)) {
            const n = rng(), num = k === c.key ? c.digit : k === c.decoyKey ? c.decoy : -1;
            refl[CH[k]] = num < 0 ? clamp((inDigit(c.digit, u, v) ? 0.8 : 0.22) + (n - 0.5) * 0.5, 0.04, 0.98) : inDigit(num, u, v) ? 0.24 + 0.12 * n : 0.62 + 0.22 * n;
        }
        out.push({x: px, y: py, r: 5.6 + rng() * 2.4, refl});
    }
    return out;
}
/** Filtrlənmiş işıqda nöqtənin gözə görünən rəngi: işıq × filtr × əksetmə. */
export const seen = (refl, filter) => refl.map((v, i) => v * FILTERS[filter].t[i]);

// ── qollu tərəzi ───────────────────────────────────────────────────────────
export const WEIGHTS = [50, 100, 200];                                       // q
export const NOTCH = 5;                                                      // sm, qoldakı deşiklərin addımı
export const NOTCHES = 8;
/** Qollar üzrə momentlər, N·m. pegs[i] — i-ci daşın deşiyi (0 = asılmayıb). */
export function torques(c, pegs) {
    const left = c.mass / 1000 * G * c.arm * NOTCH / 100, right = WEIGHTS.reduce((s, m, i) => s + m / 1000 * G * (pegs[i] || 0) * NOTCH / 100, 0);
    return {left, right, net: right - left};
}
export const balanced = (c, pegs) => pegs.some(Boolean) && Math.abs(torques(c, pegs).net) < 1e-6;
/** Bütün daş yerləşmələri içində tarazlıq verənlər. */
export function balanceSolutions(c) {
    const out = [];
    for (let a = 0; a <= NOTCHES; a++) for (let b = 0; b <= NOTCHES; b++) for (let d = 0; d <= NOTCHES; d++) if (balanced(c, [a, b, d])) out.push([a, b, d]);
    return out;
}
export const beamAngle = net => clamp(Math.atan(net / 1.1), -0.21, 0.21);       // dayağın altındakı ağırlıq mərkəzi qolu qaytarır
function balanceCase(rng, digit) {
    for (let i = 0; i < 60; i++) { const c = {digit, mass: digit * 100, arm: 2 + Math.floor(rng() * 4)}, s = balanceSolutions(c); if (s.length && s.length < 30) return c; }
    return {digit, mass: digit * 100, arm: 2};
}

// ── su, qaldırıcı qüvvə, sıxlıq ────────────────────────────────────────────
export const METALS = [{id: "al", name: "Alüminium", rho: 2700}, {id: "ti", name: "Titan", rho: 4510}, {id: "fe", name: "Dəmir", rho: 7870}, {id: "cu", name: "Mis", rho: 8960}, {id: "ag", name: "Gümüş", rho: 10490}, {id: "pb", name: "Qurğuşun", rho: 11340}, {id: "au", name: "Qızıl", rho: 19320}];
export const FIG_H = 6;                                                      // fiqurun hündürlüyü, sm
export const WATER0 = 400;                                                   // ml, silindrdəki su
export const CYL_A = 40;                                                      // sm², silindrin en kəsiyi (1 sm = 40 ml)
/** Fiqurun dibi suyun ilk səthindən drop sm aşağıdadır → batan hündürlük (sıxışdırılan su səviyyəni qaldırır). */
export const depthFor = (c, drop) => clamp(drop / (1 - c.vol / (CYL_A * FIG_H)), 0, FIG_H);
/** depth — fiqurun suya batan hündürlüyü (sm). Batan həcm hündürlüyə mütənasib götürülür. */
export function waterState(c, depth) {
    const part = clamp(depth / FIG_H, 0, 1), sub = c.vol * part, air = c.rho * c.vol * 1e-6 * G;
    return {part, sub, level: WATER0 + sub, air, force: air - RHO_W * sub * 1e-6 * G};
}
/** Havadakı və sudakı dinamometr göstəricisindən sıxlıq, kq/m³. */
export const densityOf = (air, wet) => RHO_W * air / (air - wet);
function waterCase(rng, digit) {
    const digits = shuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => d !== digit)).slice(0, METALS.length), metal = pick(rng, METALS), i = METALS.indexOf(metal);
    digits[i] = digit;
    return {digit, metal: metal.id, rho: metal.rho, vol: 50 + Math.round(rng() * 8) * 5, digits};
}

// ── maqnitli labirint ──────────────────────────────────────────────────────
export const MAZE = {cols: 7, rows: 4, cell: 104, x: 236, y: 154, ball: 15, gap: 26};
/** Toxumlu «mükəmməl» labirint: hər xanadan hər xanaya düz bir yol var. walls: "x,y,r" / "x,y,d". */
export function makeMaze(seed) {
    const rng = rngOf(seed), {cols, rows} = MAZE, open = new Set(), seen0 = new Set(["0,0"]), stack = [[0, 0]];
    while (stack.length) {
        const [x, y] = stack.at(-1), next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [x + a, y + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < cols && b < rows && !seen0.has(`${a},${b}`));
        if (!next.length) { stack.pop(); continue; }
        const [a, b] = pick(rng, next); seen0.add(`${a},${b}`); stack.push([a, b]);
        open.add(a !== x ? `${Math.min(a, x)},${y},r` : `${x},${Math.min(b, y)},d`);
    }
    const segs = [], C = MAZE.cell, X = i => MAZE.x + i * C, Y = i => MAZE.y + i * C;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        if (x < cols - 1 && !open.has(`${x},${y},r`)) segs.push({x1: X(x + 1), y1: Y(y), x2: X(x + 1), y2: Y(y + 1)});
        if (y < rows - 1 && !open.has(`${x},${y},d`)) segs.push({x1: X(x), y1: Y(y + 1), x2: X(x + 1), y2: Y(y + 1)});
    }
    segs.push({x1: X(0), y1: Y(0), x2: X(cols), y2: Y(0)}, {x1: X(0), y1: Y(rows), x2: X(cols), y2: Y(rows)}, {x1: X(0), y1: Y(0), x2: X(0), y2: Y(rows)}, {x1: X(cols), y1: Y(0), x2: X(cols), y2: Y(rows)});
    return {open, segs};
}
export const cellAt = (x, y) => ({x: MAZE.x + (x + 0.5) * MAZE.cell, y: MAZE.y + (y + 0.5) * MAZE.cell});
export const mazeStart = () => cellAt(0, 0);
export const mazeGoal = () => cellAt(MAZE.cols - 1, MAZE.rows - 1);
export function mazePath(maze) {
    const prev = new Map([["0,0", null]]), q = [[0, 0]], ok = (x, y, a, b) => maze.open.has(a !== x ? `${Math.min(a, x)},${y},r` : `${x},${Math.min(b, y)},d`);
    while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = x + dx, b = y + dy, k = `${a},${b}`; if (a < 0 || b < 0 || a >= MAZE.cols || b >= MAZE.rows || prev.has(k) || !ok(x, y, a, b)) continue; prev.set(k, `${x},${y}`); q.push([a, b]); } }
    const out = []; for (let k = `${MAZE.cols - 1},${MAZE.rows - 1}`; k; k = prev.get(k)) out.unshift(k.split(",").map(Number));
    return out;
}
/** Maqnitin kürəyə təsir edən üfüqi qüvvəsi (mN). Yaxın sahədə 1/z⁴ kimi azalır; gap — lövhənin altındakı məsafə. */
export function pull(d) { const h = MAZE.gap, z = Math.hypot(d, h); return 900 * (h / z) ** 4 * (d / z); }
export const STICK = 22;                                                     // mN, sükunət sürtünməsi: bundan zəif qüvvə kürəni tərpətmir
/** Kürənin dt addımı: maqnit çəkir, sürtünmə və divarlar saxlayır. */
export function stepBall(b, mag, maze, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
    for (let i = 0; i < n; i++) {
        const dx = mag.x - b.x, dy = mag.y - b.y, d = Math.hypot(dx, dy) || 1e-6, F = pull(d), v = Math.hypot(b.vx, b.vy);
        if (v < 4 && F < STICK) { b.vx = b.vy = 0; } else {
            const drag = 9; b.vx += (F * dx / d * 26 - b.vx * drag - (v > 1 ? b.vx / v * STICK * 12 : 0)) * h; b.vy += (F * dy / d * 26 - b.vy * drag - (v > 1 ? b.vy / v * STICK * 12 : 0)) * h;
        }
        const sp = Math.hypot(b.vx, b.vy); if (sp > 900) { b.vx *= 900 / sp; b.vy *= 900 / sp; }
        b.x += b.vx * h; b.y += b.vy * h;
        for (const s of maze.segs) {
            const ex = s.x2 - s.x1, ey = s.y2 - s.y1, t = clamp(((b.x - s.x1) * ex + (b.y - s.y1) * ey) / (ex * ex + ey * ey), 0, 1), px = b.x - s.x1 - ex * t, py = b.y - s.y1 - ey * t, q = Math.hypot(px, py), R = MAZE.ball + 4;
            if (q >= R || q < 1e-6) continue;
            const nx = px / q, ny = py / q, vn = b.vx * nx + b.vy * ny; b.x += nx * (R - q); b.y += ny * (R - q);
            if (vn < 0) { b.vx -= 1.25 * vn * nx; b.vy -= 1.25 * vn * ny; b.knock = Math.max(b.knock || 0, -vn); }
        }
    }
    return b;
}
export const atGoal = b => { const q = mazeGoal(); return Math.hypot(b.x - q.x, b.y - q.y) < 20; };

// ── rəqqaslı saat ──────────────────────────────────────────────────────────
export const LLIM = [0.2, 1.1];                                              // m
export const BEATS = [64, 72, 80, 90, 100, 110];                             // dəqiqədə tıqqıltı
export const periodOf = L => 2 * Math.PI * Math.sqrt(L / G);
export const beatsOf = L => 120 / periodOf(L);                               // hər yarım rəqsdə bir tıqqıltı
export const lengthFor = beats => G * (60 / (Math.PI * beats)) ** 2;
export const clockOk = (c, L) => Math.abs(L / lengthFor(c.beats) - 1) <= 0.015;

// ── otaq ───────────────────────────────────────────────────────────────────
export function makeRoom(seed, salts = {}) {
    const sub = (k, n) => rngOf(Math.imul(seed ^ (n * 0x9e3779b1), 2654435761) + (salts[k] || 0) * 7919 + n), room = {seed};
    const r1 = sub("light", 1), r2 = sub("balance", 2), r3 = sub("water", 3), r4 = sub("clock", 4), r5 = sub("magnet", 5), r6 = sub("door", 6);
    room.light = lightCase(r1, Math.floor(r1() * 10)); room.balance = balanceCase(r2, 2 + Math.floor(r2() * 8)); room.water = waterCase(r3, Math.floor(r3() * 10));
    room.clock = {digit: Math.floor(r4() * 10), beats: pick(r4, BEATS)}; room.magnet = {maze: Math.floor(r5() * 1e9)};
    room.order = shuffle(r6, PUZZLES); room.code = room.order.map(k => room[k].digit);
    return room;
}
/** Rəqəm qəbul olunurmu: əvvəl təcrübə (proof), sonra düzgün cavab. */
export const judge = (room, key, digit, proof) => (!proof ? "early" : digit === room[key].digit ? "ok" : "wrong");

/** Sıra sayı: 1-ci, 3-cü, 6-cı, 9-cu, 10-cu, 40-cı, 100-cü. Son rəqəm həll edir, 0-la bitəndə onluq. */
export function nth(n) { const a = "ci ci ci cü cü ci cı ci ci cu".split(" "), t = " cu ci cu cı ci cı ci ci cı".split(" "); return `${n}-${n === 0 ? "cı" : n % 10 ? a[n % 10] : n % 100 ? t[(n % 100) / 10] : "cü"}`; }
