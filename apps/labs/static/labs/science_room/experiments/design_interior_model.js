// İnteryer planlayıcı — təmiz model (metr, dərəcə, lüks, manat): mebel toqquşması, qapının açılması, ən dar keçid,
// gündüz işığı və lampalar, sahə və büdcə. Koordinat: x sağa, y aşağı (plan), otağın sol yuxarı daxili küncü (0, 0).
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);
export const CEILING = 2.7, DESK_Z = 0.75, PASS = 0.8, DOOR_W = 0.9, WIN = {sill: 0.9, h: 1.4, T: 0.7}, SKY = 10000;
const rad = Math.PI / 180;
// w — en, d — dərinlik (ön tərəf +y), h — hündürlük; access — qarşısına keçid lazımdır; soft — keçidə mane olmur
export const ITEMS = {
    bed: {name: "Çarpayı", w: 1.6, d: 2, h: 0.5, price: 620, access: true}, single: {name: "Tək çarpayı", w: 0.9, d: 2, h: 0.5, price: 380, access: true}, sofa: {name: "Divan", w: 1.9, d: 0.9, h: 0.8, price: 690, access: true}, armchair: {name: "Kreslo", w: 0.8, d: 0.8, h: 0.8, price: 260, access: true},
    desk: {name: "Yazı masası", w: 1.2, d: 0.6, h: 0.75, price: 210, access: true}, table: {name: "Masa", w: 1.4, d: 0.8, h: 0.75, price: 280, access: true}, chair: {name: "Stul", w: 0.45, d: 0.45, h: 0.9, price: 60, soft: true},
    wardrobe: {name: "Şkaf", w: 1.5, d: 0.6, h: 2.1, price: 450, access: true}, shelf: {name: "Kitab rəfi", w: 0.9, d: 0.3, h: 1.8, price: 140, access: true}, tv: {name: "TV altlığı", w: 1.4, d: 0.4, h: 0.5, price: 190},
    floorlamp: {name: "Torşer", w: 0.35, d: 0.35, h: 1.6, price: 75, lm: 900, z: 1.55, omega: 4 * Math.PI}, desklamp: {name: "Masa lampası", w: 0.25, d: 0.25, h: 0.45, price: 35, lm: 600, z: 1.2, omega: Math.PI, soft: true},
    rug: {name: "Xalça", w: 2, d: 1.4, h: 0.02, price: 130, soft: true}, plant: {name: "Gül", w: 0.4, d: 0.4, h: 1.2, price: 45},
};
export const CEIL_LAMP = {lm: 2400, z: 2.55, omega: 2 * Math.PI};
export const area = r => r.w * r.d;

// ── həndəsə ──
export const corners = o => { const t = ITEMS[o.k], c = Math.cos(o.r * rad), s = Math.sin(o.r * rad); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * t.w / 2, y = b * t.d / 2; return [o.x + x * c - y * s, o.y + x * s + y * c]; }); };
const local = (o, x, y) => { const c = Math.cos(o.r * rad), s = Math.sin(o.r * rad), dx = x - o.x, dy = y - o.y; return [dx * c + dy * s, -dx * s + dy * c]; };
/** Nöqtədən əşyaya məsafə (içəridə 0). */
export function distTo(o, x, y) { const t = ITEMS[o.k], [a, b] = local(o, x, y); return Math.hypot(Math.max(0, Math.abs(a) - t.w / 2), Math.max(0, Math.abs(b) - t.d / 2)); }
/** İki dönmüş düzbucaqlının kəsişməsi (ayırıcı ox teoremi), 1 sm güzəştlə. */
export function hits(p, q) {
    const A = corners(p), B = corners(q); for (const r of [p.r, p.r + 90, q.r, q.r + 90]) { const ux = Math.cos(r * rad), uy = Math.sin(r * rad), a = A.map(v => v[0] * ux + v[1] * uy), b = B.map(v => v[0] * ux + v[1] * uy); if (Math.max(...a) <= Math.min(...b) + 0.01 || Math.max(...b) <= Math.min(...a) + 0.01) return false; } return true;
}
const TOPS = ["desk", "table"];
export const mayOverlap = (a, b) => a === "rug" || b === "rug" || (["chair", "desklamp"].includes(a) && TOPS.includes(b)) || (["chair", "desklamp"].includes(b) && TOPS.includes(a));
export const outside = (o, room) => corners(o).some(([x, y]) => x < -0.01 || y < -0.01 || x > room.w + 0.01 || y > room.d + 0.01);
export function collisions(list, room) { const bad = new Set(); list.forEach((p, i) => { if (outside(p, room)) bad.add(i); for (let j = 0; j < i; j++) if (!mayOverlap(p.k, list[j].k) && hits(p, list[j])) { bad.add(i); bad.add(j); } }); return bad; }
/** Əşyanı divarların içinə qaytarır. */
export function keepIn(o, room) { const c = corners(o), xs = c.map(p => p[0]), ys = c.map(p => p[1]), hx = (Math.max(...xs) - Math.min(...xs)) / 2, hy = (Math.max(...ys) - Math.min(...ys)) / 2; return {...o, x: hx * 2 > room.w ? room.w / 2 : clamp(o.x, hx, room.w - hx), y: hy * 2 > room.d ? room.d / 2 : clamp(o.y, hy, room.d - hy)}; }
/** Divara yaxın olanda (≤ 12 sm) söykəyir. */
export function snap(o, room, tol = 0.12) { const c = corners(o), xs = c.map(p => p[0]), ys = c.map(p => p[1]), r = {...o}; if (Math.min(...xs) < tol) r.x -= Math.min(...xs); else if (room.w - Math.max(...xs) < tol) r.x += room.w - Math.max(...xs); if (Math.min(...ys) < tol) r.y -= Math.min(...ys); else if (room.d - Math.max(...ys) < tol) r.y += room.d - Math.max(...ys); return r; }

// ── divarlar, qapı, pəncərə: wall ∈ n e s w; at — boşluğun mərkəzi divar boyunca ──
export const wallLen = (wall, room) => (wall === "n" || wall === "s" ? room.w : room.d);
export const wallPoint = (wall, at, room) => ({n: [at, 0], s: [at, room.d], w: [0, at], e: [room.w, at]})[wall];
export const inward = wall => ({n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0]})[wall];
export const along = wall => (wall === "n" || wall === "s" ? [1, 0] : [0, 1]);
export const fitGap = (g, width, room) => ({...g, at: clamp(g.at, width / 2 + 0.05, wallLen(g.wall, room) - width / 2 - 0.05)});
/** Qapının süpürdüyü dörddəbir dairə; hinge −1 / +1 — həncə tərəfi. */
export function swing(door, room) { const [x, y] = wallPoint(door.wall, door.at, room), a = along(door.wall), n = inward(door.wall), h = door.hinge; return {hx: x + a[0] * h * DOOR_W / 2, hy: y + a[1] * h * DOOR_W / 2, ax: -a[0] * h, ay: -a[1] * h, nx: n[0], ny: n[1], R: DOOR_W}; }
/** Qapı neçə dərəcə açılır (0…90): hansısa mebelə dəyənə qədər. */
export function doorOpens(door, list, room) {
    const s = swing(door, room), hard = list.filter(o => o.k !== "rug" && o.k !== "desklamp"); for (let a = 0; a <= 90; a += 3) { const c = Math.cos(a * rad), q = Math.sin(a * rad); for (let r = 0.06; r <= s.R + 1e-9; r += 0.06) { const x = s.hx + r * (c * s.ax + q * s.nx), y = s.hy + r * (c * s.ay + q * s.ny); if (hard.some(o => distTo(o, x, y) < 0.015)) return Math.max(0, a - 3); } } return 90;
}

// ── keçid: qapıdan hər mebelin önünə ən geniş yolun ən dar yeri ──
export const STEP = 0.05;
export const usePoint = (o, gap = 0.42) => { const t = ITEMS[o.k], c = Math.cos(o.r * rad), s = Math.sin(o.r * rad), y = t.d / 2 + gap; return [o.x - y * s, o.y + y * c]; };
export function passages(room, door, list) {
    const nx = Math.round(room.w / STEP), ny = Math.round(room.d / STEP), hard = list.filter(o => !ITEMS[o.k].soft), clear = new Float32Array(nx * ny), best = new Float32Array(nx * ny).fill(-1), P = i => [(i % nx + 0.5) * STEP, (Math.floor(i / nx) + 0.5) * STEP];
    const cell = ([x, y]) => clamp(Math.floor(y / STEP), 0, ny - 1) * nx + clamp(Math.floor(x / STEP), 0, nx - 1), [dx, dy] = wallPoint(door.wall, door.at, room), n = inward(door.wall);
    for (let i = 0; i < nx * ny; i++) { const [x, y] = P(i); let c = Math.min(x, y, room.w - x, room.d - y); for (const o of hard) { if (c <= 0) break; const d = distTo(o, x, y); if (d < c) c = d; } clear[i] = c; }
    const start = cell([dx + n[0] * 0.45, dy + n[1] * 0.45]), B = 200, bucket = Array.from({length: B + 1}, () => []), key = v => clamp(Math.floor(v / 2.5 * B), 0, B); best[start] = clear[start]; let top = key(best[start]); bucket[top].push(start);
    while (top >= 0) { const i = bucket[top].pop(); if (i === undefined) { top--; continue; } if (key(best[i]) !== top) continue; const x = i % nx, y = (i - x) / nx; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + a, v = y + b; if (u < 0 || v < 0 || u >= nx || v >= ny) continue; const j = v * nx + u, w = Math.min(best[i], clear[j]); if (w > best[j] + 1e-6 && clear[j] > 0) { best[j] = w; bucket[key(w)].push(j); } } }
    /** Eni itirmədən ən qısa və divardan uzaq yol (Dial növbəsi ilə Deykstra). */
    function walk(e) {
        const lim = best[e] - 1e-5, cost = new Int32Array(nx * ny).fill(1e9), prev = new Int32Array(nx * ny).fill(-1), q = [[start]]; cost[start] = 0;
        for (let d = 0; d < q.length; d++) for (const i of q[d] || []) { if (cost[i] !== d) continue; if (i === e) { const out = []; for (let k = e; k >= 0; k = prev[k]) out.push(k); return out; } const x = i % nx, y = (i - x) / nx; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + a, v = y + b, j = v * nx + u; if (u < 0 || v < 0 || u >= nx || v >= ny || clear[j] < lim) continue; const c = d + 4 + Math.round(Math.min(40, 0.9 / (clear[j] * clear[j]))); if (c < cost[j]) { cost[j] = c; prev[j] = i; (q[c] ||= []).push(j); } } }
        return [e];
    }
    const routes = []; list.forEach((o, index) => {
        if (!ITEMS[o.k].access) return; const u = usePoint(o), inRoom = u[0] > 0.02 && u[1] > 0.02 && u[0] < room.w - 0.02 && u[1] < room.d - 0.02, e = cell(u); if (!inRoom || best[e] <= 0) { routes.push({index, width: 0, at: [clamp(u[0], 0, room.w), clamp(u[1], 0, room.d)], path: []}); return; }
        const path = []; let tight = e; for (const i of walk(e)) { path.push(P(i)); if (clear[i] < clear[tight]) tight = i; } routes.push({index, width: 2 * best[e], at: P(tight), path});
    });
    return {routes, width: routes.length ? Math.min(...routes.map(r => r.width)) : 2 * clear[start]};
}

// ── işıq ──
/** Nöqtəvi mənbə: E = I·cosθ/r², I = Φ/ω. */
export function pointLux(lm, omega, dx, dy, dz) { const r2 = dx * dx + dy * dy + dz * dz; return dz <= 0 ? 0 : lm / omega * dz / (r2 * Math.sqrt(r2)); }
/** Pəncərə: hər 20 sm-lik hissəsi L = T·E/π parlaqlıqlı səth; üfüqi iş müstəvisində işıqlanma. */
export function windowLux(win, room, x, y, z = DESK_Z, sky = SKY) {
    const [wx, wy] = wallPoint(win.wall, win.at, room), a = along(win.wall), n = inward(win.wall), nu = 8, nv = 7, dA = win.w / nu * WIN.h / nv, L = WIN.T * sky / Math.PI; let E = 0;
    for (let i = 0; i < nu; i++) { const s = ((i + 0.5) / nu - 0.5) * win.w, dx = x - wx - a[0] * s, dy = y - wy - a[1] * s, out = dx * n[0] + dy * n[1]; if (out <= 0) continue; for (let j = 0; j < nv; j++) { const dz = WIN.sill + (j + 0.5) / nv * WIN.h - z; if (dz <= 0) continue; const r2 = dx * dx + dy * dy + dz * dz; E += L * dA * out * dz / (r2 * r2); } } return E;
}
/** Divarlardan dəfələrlə qayıdan işığın orta payı: E = Φ·R / (A(1 − R)). */
export const bounce = (flux, room, R = 0.5) => flux * R / ((2 * room.w * room.d + 2 * CEILING * (room.w + room.d)) * (1 - R));
export function lights(room, list, windows, {day, ceiling}) {
    const src = list.filter(o => ITEMS[o.k].lm).map(o => ({x: o.x, y: o.y, ...ITEMS[o.k]})); if (ceiling) src.push({x: room.w / 2, y: room.d / 2, ...CEIL_LAMP}); const lamps = day ? [] : src, wins = day ? windows : [];
    const flux = lamps.reduce((s, l) => s + l.lm, 0) + wins.reduce((s, w) => s + w.w * WIN.h * WIN.T * SKY / 2, 0), base = bounce(flux, room);
    return (x, y, z = DESK_Z) => base + lamps.reduce((s, l) => s + pointLux(l.lm, l.omega, x - l.x, y - l.y, l.z - z), 0) + wins.reduce((s, w) => s + windowLux(w, room, x, y, z), 0);
}
export const LUX = {desk: 500, day: 300, room: 150};
export const price = list => list.reduce((s, o) => s + ITEMS[o.k].price, 0);
export const covered = list => list.filter(o => o.k !== "rug" && o.k !== "desklamp").reduce((s, o) => s + ITEMS[o.k].w * ITEMS[o.k].d, 0);

// ── sifariş: tələbə otağı ──
export const BRIEF = {area: 18, budget: 2000, fill: 0.4, need: ["single", "desk", "chair", "wardrobe", "shelf"]};
export function report({room, door, windows, items, ceiling}) {
    const p = passages(room, door, items), desk = items.find(o => o.k === "desk"), at = mode => (desk ? lights(room, items, windows, {day: mode, ceiling})(desk.x, desk.y) : 0), kinds = new Set(items.map(o => o.k));
    return {area: area(room), price: price(items), fill: covered(items) / area(room), clash: collisions(items, room).size, opens: doorOpens(door, items, room), pass: p.width, routes: p.routes, day: at(true), night: at(false), missing: BRIEF.need.filter(k => !kinds.has(k)), access: p.routes.length};
}
export const briefOk = r => r.area <= BRIEF.area + 0.05 && r.price <= BRIEF.budget && r.fill <= BRIEF.fill && !r.clash && r.opens >= 90 && r.pass >= PASS - 0.005 && r.day >= LUX.day && r.night >= LUX.desk && !r.missing.length;
export const cleanItem = (o, room) => (o && Object.hasOwn(ITEMS, String(o.k)) && Number.isFinite(o.x) && Number.isFinite(o.y) ? keepIn({k: o.k, x: o.x, y: o.y, r: ((Math.round(num(o.r, -3600, 3600, 0) / 15) * 15) % 360 + 360) % 360}, room) : null);
/** Başlanğıc: şkaf qapının qabağındadır, masa qaranlıqdadır — düzəltmək lazımdır. */
export const START = () => ({room: {w: 5, d: 4.4}, door: {wall: "s", at: 4.1, hinge: 1}, windows: [{wall: "n", at: 1.6, w: 1.6}], ceiling: true, items: [{k: "single", x: 0.55, y: 1.1, r: 0}, {k: "wardrobe", x: 4.1, y: 3.55, r: 180}, {k: "sofa", x: 2.4, y: 2.2, r: 0}, {k: "desk", x: 0.7, y: 4.05, r: 180}, {k: "chair", x: 0.7, y: 3.6, r: 180}, {k: "tv", x: 3.2, y: 2.7, r: 180}]});
/** Sınaq üçün düzgün həll nümunəsi. */
export const SOLUTION = () => ({room: {w: 4.5, d: 4}, door: {wall: "s", at: 3.9, hinge: 1}, windows: [{wall: "n", at: 2.4, w: 1.6}], ceiling: true, items: [{k: "single", x: 0.5, y: 1, r: 0}, {k: "desk", x: 2.4, y: 0.35, r: 0}, {k: "chair", x: 2.4, y: 0.85, r: 0}, {k: "desklamp", x: 2.75, y: 0.35, r: 0}, {k: "wardrobe", x: 4.15, y: 1, r: 90}, {k: "shelf", x: 1.6, y: 3.8, r: 180}]});
