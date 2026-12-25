// Zaman xəritəsi · topologiya: xətlərdən üzlər (xanalar), dairəvi cəbhə ilə kəsmə, kürə üzərində sahə. DOM yoxdur.
import {BOX, CELLS, LINES} from "./hist_map_geo.js";

export const R_EARTH = 6371.0;            // km, orta radius
const RAD = Math.PI / 180, KX = Math.cos(39.5 * RAD);
/** Xəritə vahidi: eni 1200, bərabəraralıqlı silindrik proyeksiya (əsas paralel 39,5°). */
export const SCALE = 1200 / ((BOX.e - BOX.w) * KX), WORLD = {w: 1200, h: (BOX.n - BOX.s) * SCALE};
export const proj = ([lon, lat]) => [(lon - BOX.w) * KX * SCALE, (BOX.n - lat) * SCALE];
export const unproj = ([x, y]) => [x / KX / SCALE + BOX.w, BOX.n - y / SCALE];
export const KM = 111.195 / SCALE;       // xəritə vahidi neçə km (şimal–cənub istiqamətdə)

const EPS = 1e-9;
/** Poliqonun kürə səthindəki sahəsi, km² (λ, sin φ müstəvisində: bərabərsahəli). ring — [uzunluq, enlik]. */
export function sphereArea(ring) {
    let s = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[i][0] - ring[j][0]) * RAD * (Math.sin(ring[i][1] * RAD) + Math.sin(ring[j][1] * RAD));
    return Math.abs(s) / 2 * R_EARTH * R_EARTH;
}
/** Xəritə vahidlərində halqanın sahəsi, km². */
export const ringArea = ring => sphereArea(ring.map(unproj));
export function signed(ring) { let s = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; return s / 2; }
export function inRing(ring, x, y) {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
    return c;
}
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** İki parça öz daxilində kəsişirmi (uclar toxunması sayılmır). */
export function segCross(a, b, c, d) { return cross(a, b, c) * cross(a, b, d) < -EPS && cross(c, d, a) * cross(c, d, b) < -EPS; }
export function selfCross(ring) {
    const n = ring.length;
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (segCross(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) return [ring[i], ring[j]]; }
    return null;
}

// ── xətlər → qraf ─────────────────────────────────────────────────────────
const key = p => `${p[0].toFixed(3)},${p[1].toFixed(3)}`, dist = (a, b) => Math.hypot((a[0] - b[0]) * KX, a[1] - b[1]);
function snapped() {
    const {w, e, s, n} = BOX, lines = [{id: "frame", frame: 1, p: [[w, s], [e, s], [e, n], [w, n], [w, s]]}];
    for (const L of LINES) {
        const p = L.p.map(q => q.slice());
        for (const end of [0, p.length - 1]) {
            const q = p[end]; let best = null, bd = 0.13;
            for (const M of lines) for (const v of M.p) { const d = dist(q, v); if (d < bd) { bd = d; best = v; } }
            if (best) { p[end] = best.slice(); continue; }
            let seg = null; bd = 0.3;
            for (const M of lines) for (let i = 1; i < M.p.length; i++) {
                const a = M.p[i - 1], b = M.p[i], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)));
                const c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = dist(q, c); if (d < bd) { bd = d; seg = {M, i, c}; }
            }
            if (seg) { seg.M.p.splice(seg.i, 0, seg.c); p[end] = seg.c.slice(); }
        }
        lines.push({...L, p});
    }
    return lines;
}
/** Hamar qövs: Catmull–Rom + zəif sabit «titrəmə» (əl ilə çəkilmiş görünsün). Uclar yerində qalır. */
function smooth(pts, coast, seed) {
    const out = [pts[0]], n = pts.length, sub = 5; let r = seed * 97 + 13;
    const rnd = () => (r = (r * 16807) % 2147483647, r / 2147483647 - 0.5);
    for (let i = 0; i < n - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)], L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), amp = Math.min(coast ? 2 : 1.3, L * 0.05);
        for (let k = 1; k <= sub; k++) {
            const t = k / sub; if (k === sub) { out.push(p2); break; }
            const f = q => 0.5 * (2 * p1[q] + (p2[q] - p0[q]) * t + (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * t * t + (3 * (p1[q] - p2[q]) + p3[q] - p0[q]) * t * t * t);
            const lin = q => p1[q] + (p2[q] - p1[q]) * t, m = q => 0.35 * lin(q) + 0.65 * f(q);
            out.push([m(0) + rnd() * amp, m(1) + rnd() * amp]);
        }
    }
    return out;
}
export function build() {
    const lines = snapped(), nodes = new Map();
    for (const L of lines) for (let i = 1; i < L.p.length; i++) { const a = key(L.p[i - 1]), b = key(L.p[i]); if (a === b) continue; for (const [u, v] of [[a, b], [b, a]]) { if (!nodes.has(u)) nodes.set(u, new Set()); nodes.get(u).add(v); } }
    const at = new Map(); for (const L of lines) for (const p of L.p) at.set(key(p), proj(p));
    // qövslər: dərəcəsi 2-dən fərqli düyünlər arasında
    const arcs = [], used = new Set(), kinds = new Map();
    for (const L of lines) for (let i = 1; i < L.p.length; i++) { const a = key(L.p[i - 1]), b = key(L.p[i]); kinds.set(a + "|" + b, L); kinds.set(b + "|" + a, L); }
    const hub = k => nodes.get(k).size !== 2;
    for (const [k, set] of nodes) if (hub(k)) for (const nb of set) {
        if (used.has(k + "|" + nb)) continue;
        const path = [k]; let prev = k, cur = nb; used.add(k + "|" + nb);
        while (!hub(cur)) { path.push(cur); const next = [...nodes.get(cur)].find(q => q !== prev); prev = cur; cur = next; }
        path.push(cur); used.add(cur + "|" + prev);
        const L = kinds.get(k + "|" + nb), raw = path.map(q => at.get(q));
        arcs.push({id: arcs.length, a: k, b: cur, line: L.id, coast: !!L.coast, frame: !!L.frame, pts: L.frame ? raw : smooth(raw, !!L.coast, arcs.length + 1)});
    }
    // üzlər: hər düyündə çıxan yarımqövsləri bucağa görə düzüb «növbəti sola» gedirik
    const half = []; for (const A of arcs) { half.push({arc: A, rev: false, from: A.a, to: A.b}); half.push({arc: A, rev: true, from: A.b, to: A.a}); }
    const ptsOf = h => (h.rev ? h.arc.pts.slice().reverse() : h.arc.pts), out = new Map();
    for (const h of half) { const p = ptsOf(h); h.ang = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]); if (!out.has(h.from)) out.set(h.from, []); out.get(h.from).push(h); }
    for (const list of out.values()) list.sort((a, b) => a.ang - b.ang);
    half.forEach((h, i) => { h.i = i; });
    const faces = [];
    for (const h0 of half) {
        if (h0.face != null) continue;
        const ring = [], edge = []; let h = h0;
        do { h.face = faces.length; edge.push(h); const p = ptsOf(h); for (let i = 0; i < p.length - 1; i++) ring.push(p[i]); const list = out.get(h.to), t = list.indexOf(half[h.i ^ 1]); h = list[(t + list.length - 1) % list.length]; } while (h !== h0);
        faces.push({ring, edge, area: signed(ring)});
    }
    const cells = {}, inner = faces.filter(f => f.area > 0);
    for (const f of inner) {
        const names = Object.keys(CELLS).filter(id => inRing(f.ring, ...proj(CELLS[id])));
        f.id = names[0] || null; f.names = names; if (!f.id) continue;
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of f.ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        cells[f.id] = {id: f.id, ring: f.ring, sea: f.id.startsWith("SEA"), box: [x0, y0, x1, y1], km2: ringArea(f.ring), arcs: f.edge.map(q => q.arc.id)};
    }
    for (const h of half) { const id = faces[h.face].area > 0 ? faces[h.face].id : null; if (h.rev) h.arc.right = id; else h.arc.left = id; }
    return {cells, arcs, faces: inner};
}
/** Nöqtənin düşdüyü xana (xəritə vahidləri). */
export function cellAt(topo, x, y) { for (const c of Object.values(topo.cells)) { const b = c.box; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inRing(c.ring, x, y)) return c; } return null; }

/** Halqa ∩ dairə(o, r): bir və ya bir neçə halqa. Halqanın istiqaməti müsbətdir (signed > 0). */
export function clipDisk(ring, o, r) {
    if (r <= 0) return [];
    const n = ring.length, seq = [], cr = [], d2 = p => (p[0] - o[0]) ** 2 + (p[1] - o[1]) ** 2, rr = r * r;
    for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], A = dx * dx + dy * dy, B = 2 * ((a[0] - o[0]) * dx + (a[1] - o[1]) * dy), C = d2(a) - rr;
        if (C < 0) seq.push({p: a, in: true});
        if (A < 1e-12) continue;
        const D = B * B - 4 * A * C; if (D <= 1e-12) continue;
        const q = Math.sqrt(D);
        for (const [t, enter] of [[(-B - q) / 2 / A, true], [(-B + q) / 2 / A, false]]) if (t >= 0 && t < 1) { const p = [a[0] + dx * t, a[1] + dy * t], c = {p, enter, ang: Math.atan2(p[1] - o[1], p[0] - o[0])}; seq.push(c); cr.push(c); }
    }
    if (!cr.length) { if (d2(ring[0]) < rr) return [ring]; if (!inRing(ring, o[0], o[1])) return []; const c = []; for (let i = 0; i < 64; i++) c.push([o[0] + r * Math.cos(i * Math.PI / 32), o[1] + r * Math.sin(i * Math.PI / 32)]); return [c]; }
    const enters = cr.filter(c => c.enter), loops = [], seen = new Set();
    for (const e0 of enters) {
        if (seen.has(e0)) continue;
        const loop = []; let e = e0, guard = 0;
        do {
            seen.add(e); let i = seq.indexOf(e); loop.push(e.p);
            for (i = (i + 1) % seq.length; seq[i].in; i = (i + 1) % seq.length) loop.push(seq[i].p);
            const x = seq[i]; loop.push(x.p); if (x.enter !== false) break;
            let next = null, gap = 1e9; for (const c of enters) { let g = c.ang - x.ang; if (g < 0) g += 2 * Math.PI; if (g < gap) { gap = g; next = c; } }
            const steps = Math.floor(gap * r / 7); for (let k = 1; k <= steps; k++) { const a = x.ang + gap * k / (steps + 1); loop.push([o[0] + r * Math.cos(a), o[1] + r * Math.sin(a)]); }
            e = next;
        } while (e && e !== e0 && ++guard < 60);
        if (loop.length > 2) loops.push(loop);
    }
    return loops;
}
