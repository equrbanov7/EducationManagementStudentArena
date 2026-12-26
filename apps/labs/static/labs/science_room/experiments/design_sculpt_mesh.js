// Heykəl düzəltmə · şəbəkə: güzgü simmetriyalı ikosfera (hər səviyyə əvvəlkinin təpələrini saxlayır), fırçalar,
// dulus çarxı, geri/irəli yaddaşı, şüa ilə toxunma nöqtəsi. TƏMİZ riyaziyyat (Float32Array), THREE və DOM yoxdur.
// Vahid: 1 = 20 sm; y = 0 — postamentin üstü. Fırça yalnız toxunduğu təpələri və onların qonşularını yeniləyir.
export const TOP = 3.1, REACH = 1.7, HIST_BYTES = 14e6, HIST_STEPS = 60;
const cache = new Map();
export const freeTopo = () => cache.clear();

/** Səviyyə l: n = 10·4^l + 2 təpə. st — yeni təpələrin «kəpənək» şablonu (a b c d e f g h): proqnoz və sıxlaşdırma üçün. */
export function topo(l) {
    if (cache.has(l)) return cache.get(l);
    let t;
    if (l === 0) {
        const f = (1 + Math.sqrt(5)) / 2, k = 1 / Math.hypot(1, f), P = [];
        for (const a of [-1, 1]) for (const b of [-f, f]) P.push([0, a, b], [a, b, 0], [b, 0, a]);
        const dir = new Float64Array(P.flat().map(v => v * k)), F = [], d2 = (i, j) => (P[i][0] - P[j][0]) ** 2 + (P[i][1] - P[j][1]) ** 2 + (P[i][2] - P[j][2]) ** 2;
        for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let m = j + 1; m < 12; m++) {
            if (d2(i, j) > 4.01 || d2(i, m) > 4.01 || d2(j, m) > 4.01) continue;
            const [a, b, c] = [P[i], P[j], P[m]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            const out = (u[1] * v[2] - u[2] * v[1]) * a[0] + (u[2] * v[0] - u[0] * v[2]) * a[1] + (u[0] * v[1] - u[1] * v[0]) * a[2];
            F.push(...(out > 0 ? [i, j, m] : [i, m, j]));
        }
        t = finish(0, 12, dir, new Uint32Array(F), null, 0);
    } else {
        const p = topo(l - 1), n = p.n + p.ne, dir = new Float64Array(n * 3), F = new Uint32Array(p.faces.length * 4), st = new Uint32Array(p.ne * 8);
        dir.set(p.dir);
        const {ea, eb, oc, od} = p, other = (a, b, c) => { const e = p.edge(a, b); return oc[e] === c ? od[e] : oc[e]; };
        for (let e = 0; e < p.ne; e++) {
            const a = ea[e], b = eb[e], c = oc[e], d = od[e], v = (p.n + e) * 3;
            const x = dir[a * 3] + dir[b * 3], y = dir[a * 3 + 1] + dir[b * 3 + 1], z = dir[a * 3 + 2] + dir[b * 3 + 2], k = 1 / Math.hypot(x, y, z);
            dir[v] = x * k; dir[v + 1] = y * k; dir[v + 2] = z * k;
            st.set([a, b, c, d, other(a, c, b), other(b, c, a), other(a, d, b), other(b, d, a)], e * 8);
        }
        for (let i = 0, o = 0; i < p.faces.length; i += 3) {
            const a = p.faces[i], b = p.faces[i + 1], c = p.faces[i + 2], ab = p.n + p.edge(a, b), bc = p.n + p.edge(b, c), ca = p.n + p.edge(c, a);
            for (const v of [a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca]) F[o++] = v;
        }
        t = finish(l, n, dir, F, st, p.n);
    }
    cache.set(l, t);
    return t;
}
function finish(level, n, dir, faces, st, base) {
    const ne = faces.length / 2, ea = new Uint32Array(ne), eb = new Uint32Array(ne), oc = new Uint32Array(ne), od = new Uint32Array(ne), map = new Map();
    let k = 0;
    for (let i = 0; i < faces.length; i += 3) for (let j = 0; j < 3; j++) {
        const a = faces[i + j], b = faces[i + (j + 1) % 3], c = faces[i + (j + 2) % 3], key = Math.min(a, b) * n + Math.max(a, b), e = map.get(key);
        if (e === undefined) { map.set(key, k); ea[k] = a; eb[k] = b; oc[k++] = c; } else od[e] = c;
    }
    const csr = (size, each) => { const off = new Uint32Array(n + 1); each(v => off[v + 1]++); for (let i = 0; i < n; i++) off[i + 1] += off[i]; const at = off.slice(), list = new Uint32Array(size); each((v, x) => { list[at[v]++] = x; }); return [off, list]; };
    const [no, nb] = csr(ne * 2, f => { for (let e = 0; e < ne; e++) { f(ea[e], eb[e]); f(eb[e], ea[e]); } });
    const [fo, vf] = csr(faces.length, f => { for (let i = 0; i < faces.length; i++) f(faces[i], (i / 3) | 0); });
    const key = (x, y, z) => `${Math.round(x * 1e5) + 0},${Math.round(y * 1e5) + 0},${Math.round(z * 1e5) + 0}`, at = new Map(), mirror = new Uint32Array(n);
    for (let i = 0; i < n; i++) at.set(key(dir[i * 3], dir[i * 3 + 1], dir[i * 3 + 2]), i);
    for (let i = 0; i < n; i++) mirror[i] = at.get(key(-dir[i * 3], dir[i * 3 + 1], dir[i * 3 + 2]));
    return {level, n, ne, dir, faces, ea, eb, oc, od, no, nb, fo, vf, mirror, st, base, edge: (a, b) => map.get(Math.min(a, b) * n + Math.max(a, b))};
}

/** İşlək parça: pos/nor/cav + başlanğıc forma + yaddaş. start — Float32Array(n·3). */
export function createClay(level, kind, start) {
    const T = topo(level), n = T.n;
    const S = {
        T, n, level, kind, start, pos: Float32Array.from(start), nor: new Float32Array(n * 3), cav: new Float32Array(n),
        d: new Float32Array(n * 3), wA: new Float32Array(n), wB: new Float32Array(n), mark: new Int32Array(n), stamp: 0, list: new Uint32Array(n), count: 0,
        ring: new Int32Array(n), ringId: 0, dirty: new Uint8Array(Math.ceil(n / 256)), sMark: new Int32Array(n), sId: 0, stroke: null, past: [], future: [], bytes: 0, mirrored: 0, version: 0,
    };
    refresh(S);
    return S;
}

/** Bir təpənin normalı və çökəkliyi (cav > 0 — çuxur, < 0 — qabarıq). */
function vertex(S, v) {
    const {T, pos: p, nor} = S, F = T.faces; let x = 0, y = 0, z = 0;
    for (let i = T.fo[v]; i < T.fo[v + 1]; i++) {
        const f = T.vf[i] * 3, a = F[f] * 3, b = F[f + 1] * 3, c = F[f + 2] * 3;
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        x += uy * vz - uz * vy; y += uz * vx - ux * vz; z += ux * vy - uy * vx;
    }
    const k = Math.sqrt(x * x + y * y + z * z), o = v * 3;
    if (k > 1e-14) { nor[o] = x / k; nor[o + 1] = y / k; nor[o + 2] = z / k; }
    let ax = 0, ay = 0, az = 0, len = 0; const s = T.no[v], e = T.no[v + 1], m = e - s;
    for (let i = s; i < e; i++) { const q = T.nb[i] * 3, dx = p[q] - p[o], dy = p[q + 1] - p[o + 1], dz = p[q + 2] - p[o + 2]; ax += dx; ay += dy; az += dz; len += Math.sqrt(dx * dx + dy * dy + dz * dz); }
    S.cav[v] = Math.max(-1, Math.min(1, 4 * (ax * nor[o] + ay * nor[o + 1] + az * nor[o + 2]) / (len || 1)));
    S.dirty[v >> 8] = 1;
    return m;
}
export function refresh(S) { for (let v = 0; v < S.n; v++) vertex(S, v); S.version++; }
/** Dəyişmiş təpələr + birinci qonşular. */
function renew(S, list, count) {
    const {T, ring} = S, id = ++S.ringId;
    for (let i = 0; i < count; i++) {
        const v = list[i]; if (ring[v] !== id) { ring[v] = id; vertex(S, v); }
        for (let j = T.no[v]; j < T.no[v + 1]; j++) { const q = T.nb[j]; if (ring[q] !== id) { ring[q] = id; vertex(S, q); } }
    }
    S.version++;
}

// ── geri al / irəli al ───────────────────────────────────────────────────
export function beginStroke(S, {mirror = false} = {}) { if (S.stroke) endStroke(S); S.sId++; S.stroke = {idx: [], a: [], mirror}; }
function touch(S, v) {
    if (!S.stroke || S.sMark[v] === S.sId) return; S.sMark[v] = S.sId;
    S.stroke.idx.push(v); S.stroke.a.push(S.pos[v * 3], S.pos[v * 3 + 1], S.pos[v * 3 + 2]);
}
export function endStroke(S) {
    const s = S.stroke; S.stroke = null; if (!s || !s.idx.length) return false;
    const b = new Float32Array(s.a.length); let moved = 0;
    s.idx.forEach((v, i) => { for (let c = 0; c < 3; c++) { b[i * 3 + c] = S.pos[v * 3 + c]; moved = Math.max(moved, Math.abs(b[i * 3 + c] - s.a[i * 3 + c])); } });
    if (moved < 1e-5) return false;
    if (s.mirror) S.mirrored++;
    remember(S, {idx: Uint16Array.from(s.idx), a: Float32Array.from(s.a), b, mirror: s.mirror, bytes: s.idx.length * 26});
    return true;
}
/** Yarımçıq cizgini ləğv edir (ikinci barmaq qoyulanda). */
export function cancelStroke(S) {
    const s = S.stroke; S.stroke = null; if (!s || !s.idx.length) return;
    s.idx.forEach((v, i) => { for (let c = 0; c < 3; c++) S.pos[v * 3 + c] = s.a[i * 3 + c]; }); renew(S, s.idx, s.idx.length);
}
function remember(S, e) {
    for (const x of S.future) S.bytes -= x.bytes; S.future = []; S.past.push(e); S.bytes += e.bytes;
    while (S.past.length > 1 && (S.past.length > HIST_STEPS || S.bytes > HIST_BYTES)) S.bytes -= S.past.shift().bytes;
}
function restore(S, e, side) {
    const p = e[side];
    if (e.kinds) { const i = side === "a" ? 0 : 1; S.kind = e.kinds[i]; S.start = e.starts[i]; S.mirrored = e.counts[i]; S.pos.set(p); refresh(S); return; }
    e.idx.forEach((v, i) => { S.pos[v * 3] = p[i * 3]; S.pos[v * 3 + 1] = p[i * 3 + 1]; S.pos[v * 3 + 2] = p[i * 3 + 2]; }); renew(S, e.idx, e.idx.length);
    if (e.mirror) S.mirrored += side === "a" ? -1 : 1;
}
export function undo(S) { if (S.stroke) endStroke(S); const e = S.past.pop(); if (!e) return false; restore(S, e, "a"); S.future.push(e); return true; }
export function redo(S) { const e = S.future.pop(); if (!e) return false; restore(S, e, "b"); S.past.push(e); return true; }
/** Yeni başlanğıc forma (geri qaytarmaq olur). */
export function setShape(S, kind, start) {
    if (S.stroke) endStroke(S);
    const e = {kinds: [S.kind, kind], starts: [S.start, start], counts: [S.mirrored, 0], a: Float32Array.from(S.pos), b: Float32Array.from(start), bytes: S.n * 48};
    S.kind = kind; S.start = start; S.mirrored = 0; S.pos.set(start); refresh(S); remember(S, e);
}

// ── fırçalar ─────────────────────────────────────────────────────────────
function put(S, v, x, y, z) {
    const o = v * 3, r = Math.sqrt(x * x + z * z), k = r > REACH ? REACH / r : 1; touch(S, v);
    S.pos[o] = x * k; S.pos[o + 1] = y < 0 ? 0 : y > TOP ? TOP : y; S.pos[o + 2] = z * k;
}
/** Fırça dairəsindəki təpələr: wA — əsl, wB — güzgüdəki fırçanın çəkisi. */
function gather(S, c, n, R, mirror, facing = true) {
    const {pos: p, nor: N, wA, wB, list} = S, R2 = R * R, id = ++S.stamp; let k = 0;
    for (let v = 0, o = 0; v < S.n; v++, o += 3) {
        const dy = p[o + 1] - c[1], dz = p[o + 2] - c[2], q = dy * dy + dz * dz; if (q >= R2) continue;
        let a = 0, b = 0; const dx = p[o] - c[0], d2 = q + dx * dx;
        if (d2 < R2) { a = 1 - d2 / R2; a *= a; if (facing) { const f = N[o] * n[0] + N[o + 1] * n[1] + N[o + 2] * n[2]; a *= f < -0.15 ? 0 : f > 0.35 ? 1 : (f + 0.15) * 2; } }
        if (mirror) { const mx = p[o] + c[0], m2 = q + mx * mx; if (m2 < R2) { b = 1 - m2 / R2; b *= b; if (facing) { const f = -N[o] * n[0] + N[o + 1] * n[1] + N[o + 2] * n[2]; b *= f < -0.15 ? 0 : f > 0.35 ? 1 : (f + 0.15) * 2; } } }
        if (a + b <= 0) continue;
        wA[v] = a; wB[v] = b; S.mark[v] = id; list[k++] = v;
    }
    return (S.count = k);
}
/** Güzgüdəki fırça əslinin üstünə düşəndə qüvvə ikiqat olmasın (oxda qırışıq qalmasın deyə pay bütün toxunuş üçün birdir). */
const share = (c, R, mirror) => { if (!mirror) return 1; const q = 1 - 4 * c[0] * c[0] / (R * R); return q > 0 ? 1 / (1 + q * q) : 1; };
const apply = S => { const {list, d, pos} = S; for (let i = 0; i < S.count; i++) { const v = list[i], o = v * 3; put(S, v, pos[o] + d[o], pos[o + 1] + d[o + 1], pos[o + 2] + d[o + 2]); } };
/** Laplas addımı; tangent = true — yalnız səth boyunca (üçbucaqları bərabərləşdirir, formanı saxlayır). */
function relax(S, amount, tangent) {
    const {T, pos: p, nor: N, d, list, wA, wB} = S;
    for (let i = 0; i < S.count; i++) {
        const v = list[i], o = v * 3, s = T.no[v], e = T.no[v + 1]; let x = 0, y = 0, z = 0;
        for (let j = s; j < e; j++) { const q = T.nb[j] * 3; x += p[q]; y += p[q + 1]; z += p[q + 2]; }
        const m = 1 / (e - s); x = x * m - p[o]; y = y * m - p[o + 1]; z = z * m - p[o + 2];
        if (tangent) { const k = x * N[o] + y * N[o + 1] + z * N[o + 2]; x -= k * N[o]; y -= k * N[o + 1]; z -= k * N[o + 2]; }
        const w = Math.min(1, Math.max(wA[v], wB[v]) * amount); d[o] = x * w; d[o + 1] = y * w; d[o + 2] = z * w;
    }
    apply(S);
}
/** Fırça altındakı orta normal — tək üçbucağın əyriliyi fırçanı çaşdırmasın. */
export function areaNormal(S, c, n, R) {
    const {pos: p, nor: N} = S, R2 = R * R * 0.3; let x = n[0] * 0.01, y = n[1] * 0.01, z = n[2] * 0.01;
    for (let o = 0; o < p.length; o += 3) {
        const a = p[o] - c[0], b = p[o + 1] - c[1], e = p[o + 2] - c[2]; if (a * a + b * b + e * e > R2) continue;
        if (N[o] * n[0] + N[o + 1] * n[1] + N[o + 2] * n[2] < 0) continue; x += N[o]; y += N[o + 1]; z += N[o + 2];
    }
    const k = Math.hypot(x, y, z) || 1; return [x / k, y / k, z / k];
}
export const TOOLS = ["add", "carve", "smooth", "pinch", "grab", "knife"];
/** Bir toxunuş. c — səthdəki nöqtə, n — normal, R — fırça radiusu, power 0…1. «grab» ayrıca (beginGrab). */
export function dab(S, tool, c, n, R, power, {mirror = false} = {}) {
    const knife = tool === "knife", r = knife ? R * 0.6 : R; if (!gather(S, c, n, r, mirror)) return 0;
    const {pos: p, nor: N, d, list, wA, wB} = S, k2 = share(c, r, mirror);
    if (tool === "smooth") { relax(S, 0.35 + power * 0.65, false); relax(S, 0.35 + power * 0.65, false); renew(S, list, S.count); return S.count; }
    for (let i = 0; i < S.count; i++) {
        const v = list[i], o = v * 3, a = wA[v], b = wB[v]; let x = 0, y = 0, z = 0;
        for (let side = 0; side < 2; side++) {
            const w = side ? b : a; if (!w) continue; const s = side ? -1 : 1, nx = n[0] * s, ny = n[1], nz = n[2];
            if (tool === "add" || tool === "carve") {
                const h = (tool === "add" ? 1 : -1) * w * R * 0.13 * power;
                x += h * (0.75 * nx + 0.25 * N[o]); y += h * (0.75 * ny + 0.25 * N[o + 1]); z += h * (0.75 * nz + 0.25 * N[o + 2]);
            } else {
                let tx = c[0] * s - p[o], ty = c[1] - p[o + 1], tz = c[2] - p[o + 2]; const k = tx * nx + ty * ny + tz * nz; tx -= k * nx; ty -= k * ny; tz -= k * nz;
                const pull = knife ? w * 0.16 * power : w * 0.3 * power, h = knife ? -w * w * R * 0.16 * power : w * R * 0.035 * power;
                x += tx * pull + nx * h; y += ty * pull + ny * h; z += tz * pull + nz * h;
            }
        }
        d[o] = x * k2; d[o + 1] = y * k2; d[o + 2] = z * k2;
    }
    apply(S);
    if (!knife && tool !== "pinch") { renew(S, list, S.count); relax(S, 0.3, true); }
    renew(S, list, S.count);
    return S.count;
}
/** Dartma: çəkilər başlanğıcda bir dəfə ölçülür, hər hərəkət başlanğıc vəziyyətdən hesablanır (sürüşmə yığılmır). */
export function beginGrab(S, c, n, R, mirror) {
    const count = gather(S, c, n, R, mirror, false), g = {idx: S.list.slice(0, count), a: new Float32Array(count), b: new Float32Array(count), p: new Float32Array(count * 3)}, k = share(c, R, mirror);
    g.idx.forEach((v, i) => { const a = S.wA[v], b = S.wB[v]; g.a[i] = a * k; g.b[i] = b * k; for (let q = 0; q < 3; q++) g.p[i * 3 + q] = S.pos[v * 3 + q]; });
    return g;
}
export function moveGrab(S, g, dx, dy, dz) {
    g.idx.forEach((v, i) => { const a = g.a[i], b = g.b[i]; put(S, v, g.p[i * 3] + dx * (a - b), g.p[i * 3 + 1] + dy * (a + b), g.p[i * 3 + 2] + dz * (a + b)); });
    renew(S, g.idx, g.idx.length);
}
/** Dartılan yer seyrəlməsin: buraxandan sonra səth boyunca bərabərləşdirmə. */
export function endGrab(S, g, passes = 6) {
    S.count = g.idx.length; S.list.set(g.idx); g.idx.forEach((v, i) => { const w = Math.max(g.a[i], g.b[i]); S.wA[v] = Math.min(1, w * 3); S.wB[v] = 0; });
    for (let i = 0; i < passes; i++) { relax(S, 0.5, true); renew(S, g.idx, g.idx.length); }
}

// ── dulus çarxı ──────────────────────────────────────────────────────────
const BINS = 78;
/** Hündürlük üzrə orta xarici radius (oxdan kənara baxan təpələr). */
export function profile(S) {
    const sum = new Float64Array(BINS), cnt = new Uint32Array(BINS), {pos: p, nor: N} = S; let top = 0;
    for (let o = 0; o < p.length; o += 3) {
        top = Math.max(top, p[o + 1]); const r = Math.sqrt(p[o] * p[o] + p[o + 2] * p[o + 2]); if (r < 1e-4 || (N[o] * p[o] + N[o + 2] * p[o + 2]) / r < 0.25) continue;
        const b = Math.min(BINS - 1, (p[o + 1] / TOP * BINS) | 0); sum[b] += r; cnt[b]++;
    }
    const r = new Float32Array(BINS); let last = 0;
    for (let i = 0; i < BINS; i++) { if (cnt[i]) last = sum[i] / cnt[i]; r[i] = last; }
    for (let i = BINS - 1, next = 0; i >= 0; i--) { if (cnt[i]) next = r[i]; else if (!r[i]) r[i] = next; }
    return {r, top, at(y) { const t = Math.max(0, Math.min(BINS - 1.001, y / TOP * BINS - 0.5)), i = t | 0; return r[i] + (r[i + 1] - r[i]) * (t - i); }};
}
/** Çarxda sıxma: y hündürlüyündə radius r-ə yaxınlaşır; içi boş qabın daxili divarı da birlikdə gedir. */
export function wheelDab(S, y, r, band, power) {
    const {pos: p, nor: N, list, d, wA, wB} = S, prof = profile(S), id = ++S.stamp; let k = 0;
    r = Math.max(0.06, Math.min(REACH - 0.1, r));
    for (let v = 0, o = 0; v < S.n; v++, o += 3) {
        const q = Math.abs(p[o + 1] - y) / band; if (q >= 1) continue;
        const w = (1 - q * q) ** 2, rho = Math.sqrt(p[o] * p[o] + p[o + 2] * p[o + 2]), R = Math.max(0.05, prof.at(p[o + 1])); S.mark[v] = id; wA[v] = w; wB[v] = 0; list[k++] = v;
        let to = rho + (r - R) * Math.min(1.25, rho / R) * w * power;
        if (rho > R * 0.6 && (N[o] * p[o] + N[o + 2] * p[o + 2]) > 0) to += (R - rho) * w * power * 0.8;
        const s = rho > 1e-5 ? Math.max(0, to) / rho - 1 : 0; d[o] = p[o] * s; d[o + 1] = 0; d[o + 2] = p[o + 2] * s;
    }
    S.count = k; if (!k) return 0;
    apply(S); renew(S, list, k); relax(S, 0.5, true); renew(S, list, k);
    return k;
}
/** Yuxarı çəkmə: hündürlük s dəfə artır, həcm saxlandığı üçün radius √s dəfə azalır. */
export function wheelStretch(S, s) {
    let top = 0; for (let o = 1; o < S.pos.length; o += 3) top = Math.max(top, S.pos[o]);
    s = Math.max(0.6 / top, Math.min(TOP * 0.97 / top, s)); const k = 1 / Math.sqrt(s);
    for (let v = 0, o = 0; v < S.n; v++, o += 3) put(S, v, S.pos[o] * k, S.pos[o + 1] * s, S.pos[o + 2] * k);
    refresh(S); return s;
}

/** Şüa ilə ən yaxın ön üz. → {t, p, n} və ya null. */
export function raycast(S, o, d) {
    const {T, pos: p, nor: N} = S, F = T.faces; let best = Infinity, bf = -1, bu = 0, bv = 0;
    for (let f = 0; f < F.length; f += 3) {
        const a = F[f] * 3, b = F[f + 1] * 3, c = F[f + 2] * 3, ax = p[a], ay = p[a + 1], az = p[a + 2];
        const e1x = p[b] - ax, e1y = p[b + 1] - ay, e1z = p[b + 2] - az, e2x = p[c] - ax, e2y = p[c + 1] - ay, e2z = p[c + 2] - az;
        const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (det < 1e-12) continue;
        const tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az, u = tx * px + ty * py + tz * pz; if (u < 0 || u > det) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = d[0] * qx + d[1] * qy + d[2] * qz; if (v < 0 || u + v > det) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) / det; if (t > 1e-6 && t < best) { best = t; bf = f; bu = u / det; bv = v / det; }
    }
    if (bf < 0) return null;
    const n = [0, 1, 2].map(i => N[F[bf] * 3 + i] * (1 - bu - bv) + N[F[bf + 1] * 3 + i] * bu + N[F[bf + 2] * 3 + i] * bv), k = Math.hypot(...n) || 1;
    return {t: best, p: [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best], n: n.map(x => x / k)};
}
