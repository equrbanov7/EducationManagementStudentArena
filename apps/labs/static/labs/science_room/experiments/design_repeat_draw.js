// Parça və divar kağızı · naxışın kətanda qurulması: motiv → plitə → təkrar vahidi → istənilən sahə.
// Vahid bir dəfə çəkilib yadda saxlanır, sonra parça, divar və yastıq onu eyni şəkildən götürür.
import * as M from "./design_repeat_model.js";
import {offscreen} from "./design_ui.js";

const trace = (g, pts, close) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };

/** Motiv: mərkəz (0,0), uzunluq s piksel. inks — beş rəng (0 — fon). */
export function paintMotif(g, m, s, inks) {
    const ink = inks[m.c], ground = inks[0];
    g.save(); g.rotate(m.r); g.scale(s, s); g.lineJoin = g.lineCap = "round"; g.fillStyle = g.strokeStyle = ink;
    if (m.k === "pen") { trace(g, m.p); g.lineWidth = M.PEN_W; g.stroke(); g.restore(); return; }
    trace(g, M.SHAPES[m.k].poly, true); g.fill();
    g.fillStyle = g.strokeStyle = ground; g.lineWidth = 0.022;
    if (m.k === "leaf") {
        g.beginPath(); g.moveTo(0, 0.42); g.lineTo(0, -0.36);
        for (const t of [-0.16, 0.02, 0.2]) { g.moveTo(0, t + 0.08); g.lineTo(0.13, t - 0.05); g.moveTo(0, t + 0.08); g.lineTo(-0.13, t - 0.05); }
        g.stroke();
    } else if (m.k === "flower") {
        g.beginPath(); g.arc(0, 0, 0.11, 0, M.TAU); g.fill();
        g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * M.TAU; g.moveTo(Math.sin(a) * 0.18, -Math.cos(a) * 0.18); g.lineTo(Math.sin(a) * 0.36, -Math.cos(a) * 0.36); } g.stroke();
    } else if (m.k === "romb") { trace(g, M.SHAPES.romb.poly.map(p => p.map(v => v * 0.62)), true); g.lineWidth = 0.045; g.stroke(); }
    else if (m.k === "tri") { trace(g, [[0, -0.2], [0.2, 0.17], [-0.2, 0.17]], true); g.fill(); }
    else { g.beginPath(); g.arc(0, 0, 0.24, 0, M.TAU); g.lineWidth = 0.05; g.stroke(); }
    g.restore();
}

/** Bir plitə: kəsik motiv yalnız öz yerində, qalanları kənardan keçib o biri tərəfdə davam edir. */
export function paintTile(g, st, inks, pw, ph) {
    const u = Math.sqrt(pw * ph), list = M.images(st.type);
    g.save(); g.beginPath(); g.rect(0, 0, pw, ph); g.clip(); g.fillStyle = inks[0]; g.fillRect(0, 0, pw, ph);
    for (const m of st.els) for (const [a, b] of m.cut ? [[0, 0]] : list) {
        const x = (m.x + a) * pw, y = (m.y + b) * ph, r = m.s * u * 0.75;
        if (x + r < 0 || x - r > pw || y + r < 0 || y - r > ph) continue;
        g.save(); g.translate(x, y); paintMotif(g, m, m.s * u, inks); g.restore();
    }
    g.restore();
}

/** Təkrar vahidinin yaddaşı. key — naxışın versiyası; way — "a" / "b". */
export function createPattern(st) {
    let cache = {}, version = 0;
    const inks = way => (way === "b" ? st.wayB : M.WAY_A).map(i => M.DYES[i]);
    /** size — plitənin ekrandakı ölçüsü: kiçik sahə üçün kiçik vahid çəkilir ki, motivlər dişli görünməsin. */
    function unit(way, size) {
        const want = [80, 160, 320].find(n => n >= size * 1.6) || 640, id = way + want, hit = cache[id]; if (hit) return hit;
        const q = want / Math.sqrt(st.w * st.h), pw = Math.max(16, Math.round((st.w * q) / 2) * 2), ph = Math.max(16, Math.round((st.h * q) / 2) * 2);
        const tile = offscreen(pw, ph), tall = st.type === "brick" ? 2 : 1, wide = st.type === "half" ? 2 : 1, c = offscreen(pw * wide, ph * tall), g = c.getContext("2d");
        paintTile(tile.getContext("2d"), st, inks(way), pw, ph);
        g.drawImage(tile, 0, 0);
        if (st.type === "brick") { g.drawImage(tile, pw / 2, ph); g.drawImage(tile, -pw / 2, ph); }
        if (st.type === "half") { g.drawImage(tile, pw, ph / 2); g.drawImage(tile, pw, -ph / 2); }
        return (cache[id] = {c, pw, ph});
    }
    /** (x0,y0) — plitənin sol yuxarı küncü, k — 1 sm neçə piksel; r — doldurulan düzbucaqlı. */
    function fill(g, way, r, x0, y0, k) {
        const n = unit(way, Math.sqrt(st.w * st.h) * k * (g.getTransform?.().a || 1)), sx = (st.w * k) / n.pw, sy = (st.h * k) / n.ph, pat = g.createPattern(n.c, "repeat");
        if (!pat) return;
        g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); g.translate(x0, y0); g.scale(sx, sy); g.fillStyle = pat;
        g.fillRect((r.x - x0) / sx, (r.y - y0) / sy, r.w / sx, r.h / sy); g.restore();
    }
    let sheet = {};
    /** Hazır parça lövhəsi (dalğalanan pərdə və yastıq üçün), piksel ölçüsündə. */
    function cloth(way, w, h, k) {
        const id = `${way}|${w}|${h}|${k}`; if (sheet[id]) return sheet[id];
        const c = offscreen(w, h); fill(c.getContext("2d"), way, {x: 0, y: 0, w, h}, 0, 0, k);
        return (sheet[id] = c);
    }
    return {inks, fill, cloth, touch() { cache = {}; sheet = {}; version++; }, get version() { return version; }};
}
