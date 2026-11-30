// Riyaziyyat · Xətti funksiya — səhnənin həndəsə köməkçiləri (fırlatma dəstəyinin yeri, nöqtələrin
// görünən sahədə saxlanması, üçbucağın yerləşdirilməsi) və rejimə xas çəkilişlər: iki xəttin kəsişməsi
// (x = (b₂ − b₁)/(k₁ − k₂)), «Həyatda» markerləri, «Nöqtələrlə qur» sütunları. linear.js çağırır.
import * as D from "./linear_draw.js";
import {tableXs} from "./linear_cards.js";

const near = (a, b) => Math.abs(a - b) < 1e-6;
const P = D.PLANE;

/** Fırlatma dəstəyi: (0; b)-dən xətt boyunca d piksel aralı; A/B nöqtələrindən uzaq tərəf seçilir. */
export function handlePos(v, L, rotSide) {
    const s0 = v.toS(0, L.b);
    if (!D.inPlane(s0)) return null;
    const dx = v.ux, dy = -L.k * v.uy, n = Math.hypot(dx, dy);
    const pts = ["xa", "xb"].map(w => v.toS(L[w], L.k * L[w] + L.b));
    let best = null;
    for (const d of rotSide ? [rotSide] : [180, -180, 240, -240, 130, -130]) {
        const s = {x: s0.x + dx / n * d, y: s0.y + dy / n * d, d};
        if (!D.inPlane(s)) continue;
        s.score = Math.min(...pts.map(p => Math.hypot(p.x - s.x, p.y - s.y)));
        if (!best || (best.score < 60 && s.score > best.score)) best = s;
    }
    return best;
}
function visiblePt(v, L, x) {
    const s = v.toS(x, L.k * x + L.b);
    return s.x > P.x + 20 && s.x < P.x + P.w - 20 && s.y > P.y + 20 && s.y < P.y + P.h - 20;
}
/** Görünməyən nöqtəni (A/B) eyni xətt üzərində görünən yerə köçür — k, b dəyişmir. */
export function keepVisible(v, lines) {
    for (const L of lines) for (const w of ["xa", "xb"]) {
        if (visiblePt(v, L, L[w])) continue;
        const other = w === "xa" ? L.xb : L.xa, step = v.stepX > 2 ? v.stepX : v.snapX;   // iri miqyasda tor addımı
        let best = null;
        for (let x = step > 2 ? Math.ceil(v.xmin / step) * step : Math.ceil(v.xmin); x <= v.xmax; x += step) {
            if (!visiblePt(v, L, x) || Math.abs(x - other) < step * 2) continue;
            const d = Math.abs(Math.abs(x - other) - 4 * step);
            if (best == null || d < best.d) best = {x, d};
        }
        if (best) L[w] = best.x;
    }
}
/** A və B-ni xəttin görünən hissəsinin ortasına, 4 tor addımı aralı qoy (avtomiqyasdan sonra). */
export function spreadPoints(v, L) {
    const s = v.stepX, flat = near(L.k, 0), x1 = flat ? v.xmin : (v.ymin - L.b) / L.k, x2 = flat ? v.xmax : (v.ymax - L.b) / L.k;
    const mid = (Math.max(v.xmin, Math.min(x1, x2)) + Math.min(v.xmax, Math.max(x1, x2))) / 2;
    L.xa = Math.round((mid - 2 * s) / s) * s; L.xb = L.xa + 4 * s;
}
export function distToLine(v, p, L) {
    const a = v.toS(0, L.b), c = v.toS(1, L.k + L.b);
    const dx = c.x - a.x, dy = c.y - a.y;
    return Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / Math.hypot(dx, dy);
}
export function inTri(p, [a, b, c]) {
    const s = (p1, p2, p3) => (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
    const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
/** Meyl üçbucağı üçün müstəvidə tam görünən ən yaxın x₀ (yoxdursa null). */
export function fitTri(v, L, run, x0, step) {
    const ok = x => [x, x + run].every(xx => {
        const s = v.toS(xx, L.k * xx + L.b);
        return s.x > P.x + 30 && s.x < P.x + P.w - 50 && s.y > P.y + 30 && s.y < P.y + P.h - 30;
    });
    if (ok(x0)) return x0;
    for (let i = 1; i < 80; i++) for (const d of [i, -i]) { const x = x0 + d * step; if (ok(x)) return x; }
    return null;
}

export function drawIntersection(g, v, [a, c]) {
    if (near(a.k, c.k)) return;
    const x = (c.b - a.b) / (a.k - c.k), y = a.k * x + a.b, s = v.toS(x, y);
    if (!D.inPlane(s)) return;
    if (near(a.k * c.k, -1)) {
        const ang1 = Math.atan2(-a.k * v.uy, v.ux), ang2 = Math.atan2(-c.k * v.uy, v.ux);
        g.save(); g.translate(s.x, s.y); g.strokeStyle = "#0f172a"; g.lineWidth = 1.5;
        const u1 = [Math.cos(ang1) * 16, Math.sin(ang1) * 16], u2 = [Math.cos(ang2) * 16, Math.sin(ang2) * 16];
        g.beginPath(); g.moveTo(u1[0], u1[1]); g.lineTo(u1[0] + u2[0], u1[1] + u2[1]); g.lineTo(u2[0], u2[1]); g.stroke(); g.restore();
    }
    g.fillStyle = "rgba(220,38,38,.16)"; g.beginPath(); g.arc(s.x, s.y, 16, 0, 6.283); g.fill();
    g.fillStyle = "#dc2626"; g.beginPath(); g.arc(s.x, s.y, 6, 0, 6.283); g.fill();
    D.tag(g, `M(${D.fmtN(x)}; ${D.fmtN(y)})`, s.x - 14, s.y + 26, {bg: "#dc2626", color: "#fff", size: 13, align: "right"});
}

export function drawReal(g, v, st, sc, hover) {
    const L = st.rl;
    const yc = L.k * st.carX + L.b, c = v.toS(st.carX, 0), cy = v.toS(st.carX, yc), o = v.toS(0, 0);
    g.save(); g.setLineDash([6, 6]); g.lineWidth = 2; g.strokeStyle = "#0891b2";
    g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(cy.x, cy.y); g.lineTo(o.x, cy.y); g.stroke();
    const xw = near(L.k, 0) ? null : (st.walletY - L.b) / L.k, w = v.toS(0, st.walletY);
    g.strokeStyle = "#b45309";
    if (xw != null && xw >= 0) { const s = v.toS(xw, st.walletY); g.beginPath(); g.moveTo(w.x, w.y); g.lineTo(s.x, s.y); g.lineTo(s.x, o.y); g.stroke(); }
    g.restore();
    g.fillStyle = "#0891b2"; g.beginPath(); g.arc(cy.x, cy.y, 6, 0, 6.283); g.fill();
    D.tag(g, `${D.fmtN(st.carX)} ${sc.ux} → ${D.fmtN(yc)} ${sc.uy}`, cy.x + 12, cy.y - 22, {bg: "#0891b2", color: "#fff", align: "left"});
    D.drawIcon(g, sc.icon, c.x, c.y, hover?.kind === "car");
    if (sc.money) D.drawWallet(g, w.x - 34, w.y, hover?.kind === "wallet");
    else D.drawPin(g, w.x - 34, w.y, hover?.kind === "wallet");
}

export function drawTableMode(g, v, st, f, hover) {
    const xs = tableXs(f), t = st.tbl;
    xs.forEach((x, i) => {
        const s = v.toS(x, 0);
        g.fillStyle = hover?.i === i ? "rgba(124,58,237,.12)" : "rgba(124,58,237,.05)";
        g.fillRect(s.x - 12, P.y, 24, P.h);
    });
    if (t.reveal > 0) {
        g.save(); g.beginPath();
        g.rect(P.x, P.y, P.w * t.reveal, P.h); g.clip();
        D.drawLine(g, v, f.k, f.b, {color: D.COLORS.ok, glow: true}); g.restore();
        const s = D.labelSpot(v, f.k, f.b);
        if (s && t.reveal >= 1) D.tag(g, D.eqText(f.k, f.b), s.x, s.y - 22, {color: "#fff", bg: D.COLORS.ok, size: 14});
    }
    xs.forEach((x, i) => {
        if (t.ys[i] == null) return;
        const s = v.toS(x, t.ys[i]);
        D.drawPoint(g, s, "#7c3aed", {label: `(${D.fmtN(x)}; ${D.fmtN(t.ys[i])})`, hover: hover?.i === i,
            state: t.ok[i] === true ? "ok" : t.ok[i] === false ? "bad" : null});
    });
}
