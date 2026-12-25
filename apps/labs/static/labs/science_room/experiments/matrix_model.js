// Matris və xətti çevrilmənin saf modeli. Matris [a, b, c, d] = sətirlər (a b) və (c d); sütunlar î və ĵ-nin getdiyi yerdir.
export const I = [1, 0, 0, 1], LIM = 3;
export const mul = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3]];
export const apply = (A, [x, y]) => [A[0] * x + A[1] * y, A[2] * x + A[3] * y];
export const det = A => A[0] * A[3] - A[1] * A[2];
export const rot = deg => { const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [c, -s, s, c]; };
export const shear = k => [1, k, 0, 1];
export const scale = (x, y) => [x, 0, 0, y];
export const project = deg => { const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [c * c, c * s, c * s, s * s]; };
export const mirror = deg => { const t = deg * Math.PI / 90; return [Math.cos(t), Math.sin(t), Math.sin(t), -Math.cos(t)]; };
export const norm = v => Math.hypot(v[0], v[1]);
export const diff = (A, B) => Math.max(...A.map((v, i) => Math.abs(v - B[i])));
export const valid = A => Array.isArray(A) && A.length === 4 && A.every(v => Number.isFinite(v) && Math.abs(v) <= LIM);

/** Məxsusi ədədlər və vahid məxsusi vektorlar (həqiqidirsə). every: hər vektor məxsusidir (A = λI). */
export function eigen(A) {
    const tr = A[0] + A[3], D = det(A), disc = tr * tr / 4 - D;
    if (disc < -1e-9) return {real: false, re: tr / 2, im: Math.sqrt(-disc), vals: [], vecs: []};
    const s = Math.sqrt(Math.max(0, disc)), vals = [tr / 2 + s, tr / 2 - s], every = Math.abs(A[1]) < 1e-9 && Math.abs(A[2]) < 1e-9 && s < 1e-6;
    const vec = l => { const r1 = [A[1], l - A[0]], r2 = [l - A[3], A[2]], v = norm(r1) >= norm(r2) ? r1 : r2, n = norm(v); return n < 1e-9 ? [1, 0] : [v[0] / n, v[1] / n]; };
    const vecs = every ? [[1, 0], [0, 1]] : Math.abs(A[1]) < 1e-9 && Math.abs(A[2]) < 1e-9 ? (A[0] >= A[3] ? [[1, 0], [0, 1]] : [[0, 1], [1, 0]]) : vals.map(vec);
    return {real: true, every, double: s < 1e-6 && !every, vals, vecs};
}
/** v və Av arasındakı bucaq xətt kimi (0–90°). Av ≈ 0 olarsa null. */
export function lineAngle(A, v) { const w = apply(A, v), n = norm(v) * norm(w); return n < 0.01 * norm(v) ** 2 ? null : Math.asin(Math.min(1, Math.abs(v[0] * w[1] - v[1] * w[0]) / n)) * 180 / Math.PI; }
/** v istiqaməti məxsusidirsə uyğun λ-nın nömrəsi (0/1), deyilsə −1. */
export function eigenHit(A, v, tol = 1.5) {
    const e = eigen(A); if (!e.real || norm(v) < 0.2) return -1;
    const off = u => Math.asin(Math.min(1, Math.abs(v[0] * u[1] - v[1] * u[0]) / norm(v))) * 180 / Math.PI, a = off(e.vecs[0]), b = off(e.vecs[1]);
    return Math.min(a, b) > tol ? -1 : a <= b ? 0 : 1;
}
export const rankOf = A => (Math.abs(det(A)) > 0.02 ? 2 : Math.max(...A.map(Math.abs)) > 0.02 ? 1 : 0);
/** Sıfır fəzası: A·v ≈ 0, v ≠ 0. */
export const inKernel = (A, v) => rankOf(A) === 1 && norm(v) >= 0.4 && norm(apply(A, v)) / (norm(v) * Math.max(...A.map(Math.abs))) < 0.05;

/** Hamar animasiya: I → A. det > 0 olanda polyar ayrılış (dönmə + dartılma), əks halda düz xətt üzrə. */
export function between(A, t) {
    if (t >= 1) return A; if (t <= 0) return I;
    if (det(A) <= 0.02) return A.map((v, i) => I[i] + (v - I[i]) * t);
    const th = Math.atan2(A[2] - A[1], A[0] + A[3]), c = Math.cos(th), s = Math.sin(th), S = mul([c, s, -s, c], A), q = S.map((v, i) => I[i] + (v - I[i]) * t);
    return mul([Math.cos(th * t), -Math.sin(th * t), Math.sin(th * t), Math.cos(th * t)], q);
}
/** Gizli matrislər: tam və yarım ədədli, det ≠ 0, bir-birindən fərqli. */
export const HIDDEN = [[1.5, -0.5, 1, 1], [-1, 1.5, 0.5, 1], [0.5, 2, -1, 0.5], [2, -1, 0.5, -1.5], [-0.5, -1.5, 1.5, 0.5]];
export const orthogonal = A => { const u = [A[0], A[2]], v = [A[1], A[3]], n = norm(u) * norm(v); return n > 1e-6 && Math.abs(u[0] * v[0] + u[1] * v[1]) / n < 0.1; };
