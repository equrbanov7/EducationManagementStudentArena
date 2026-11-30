// Riyaziyyat · Funksiya qrafikləri — «Qrafik üzrə sür»: qrafik boyunca gedən araba (oyuncaq model).
// Model: sürtünməsiz məftil üzərində muncuq — araba qrafikdən ayrılmır (uçmur), 1 vahid = 1 m, g = 9,81 m/s².
//   toxunan boyunca təcil:  s″ = −g·sin θ − μ·s′,  tg θ = f′(x),  dx/dt = s′·cos θ;
//   μ = 0 olanda enerji saxlanır:  v² = v₀² + 2g(h₀ − h)  (hər addımda sürət bu düsturla düzəldilir).
export const G = 9.81;
const finite = Number.isFinite;

export function createRide() {
    const r = {show: true, on: false, x0: -4.2, v0: 0, mu: 0, x: -4.2, y: 0, v: 0, t: 0, h0: 0, spin: 0, trail: []};
    r.start = (fn, scope) => {
        const y = fn(r.x0, scope);
        if (!finite(y)) return false;
        Object.assign(r, {on: true, x: r.x0, y, v: r.v0, t: 0, h0: y, spin: 0});
        r.trail.length = 0;
        return true;
    };
    r.stop = () => { r.on = false; r.v = 0; r.trail.length = 0; };
    /** @returns {null|"edge"|"out"|"still"} — sürüş bitdisə səbəbi. slope(x) = f′(x). */
    r.step = (dt, fn, scope, slope, view) => {
        if (!r.on || dt <= 0) return null;
        const maxDx = 2.5 / view.ux;                       // bir alt-addımda ən çox 2,5 piksel
        let left = dt, guard = 0, d = 0;
        while (left > 1e-9 && guard++ < 500) {
            d = slope(r.x);
            if (!finite(d)) return "edge";
            const norm = Math.hypot(1, d);
            let h = Math.min(left, 0.004);
            const vx = Math.abs(r.v) / norm;
            if (vx * h > maxDx) h = maxDx / vx;
            r.v += (-G * d / norm - r.mu * r.v) * h;
            r.x += r.v * h / norm;
            const y = fn(r.x, scope);
            if (!finite(y)) return "edge";
            r.y = y; r.t += h; left -= h;
            if (r.mu === 0) {
                const v2 = r.v0 * r.v0 + 2 * G * (r.h0 - y);
                if (v2 > 1e-3) r.v = (r.v < 0 ? -1 : 1) * Math.sqrt(v2);
            }
        }
        r.spin += r.v * dt * 3;
        r.trail.push(r.x, r.y);
        if (r.trail.length > 80) r.trail.splice(0, 2);
        const w = view.xmax - view.xmin, hgt = view.ymax - view.ymin;
        if (r.x < view.xmin - w * 0.02 || r.x > view.xmax + w * 0.02 || r.y < view.ymin - hgt * 0.3 || r.y > view.ymax + hgt * 0.3) return "out";
        if (r.t > 0.5 && Math.abs(r.v) < 2e-3 && Math.abs(d) < 2e-3) return "still";
        return null;
    };
    return r;
}

/** Araba: (x, y) — təkərlərin qrafikə toxunduğu nöqtə, ang — toxunanın ekran bucağı. */
export function drawCart(g, x, y, ang, {spin = 0, bob = 0, hot = false, pulse = 0} = {}) {
    g.save();
    g.translate(x, y); g.rotate(ang); g.scale(1.2, 1.2);
    if (pulse > 0 || hot) {
        g.strokeStyle = hot ? "rgba(37,99,235,.9)" : `rgba(37,99,235,${0.25 + 0.3 * pulse})`;
        g.lineWidth = 2; g.setLineDash([5, 5]);
        g.beginPath(); g.arc(0, -14, 27 + pulse * 4, 0, 6.283); g.stroke(); g.setLineDash([]);
    }
    g.translate(0, -bob);
    g.fillStyle = "rgba(15,23,42,.16)"; g.beginPath(); g.ellipse(0, 1 + bob, 21, 3, 0, 0, 6.283); g.fill();
    // sərnişin
    g.fillStyle = "#fcd9b6"; g.strokeStyle = "rgba(15,23,42,.6)"; g.lineWidth = 1.4;
    g.beginPath(); g.arc(-2, -27, 5.6, 0, 6.283); g.fill(); g.stroke();
    g.fillStyle = "#0f172a"; g.beginPath(); g.arc(0.5, -28, 0.9, 0, 6.283); g.fill();
    // gövdə
    const grad = g.createLinearGradient(0, -23, 0, -8);
    grad.addColorStop(0, "#f87171"); grad.addColorStop(1, "#dc2626");
    g.fillStyle = grad;
    g.beginPath(); g.roundRect(-20, -23, 40, 15, [4, 10, 5, 5]); g.fill(); g.stroke();
    g.fillStyle = "#fde047"; g.fillRect(-19, -15, 38, 3);
    g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.roundRect(-16, -21, 20, 3, 2); g.fill();
    // təkərlər
    for (const wx of [-11, 11]) {
        g.fillStyle = "#1e293b"; g.beginPath(); g.arc(wx, -6, 6, 0, 6.283); g.fill();
        g.strokeStyle = "#e2e8f0"; g.lineWidth = 1.6;
        const cx = Math.cos(spin) * 4.2, cy = Math.sin(spin) * 4.2;
        g.beginPath(); g.moveTo(wx + cx, -6 + cy); g.lineTo(wx - cx, -6 - cy); g.moveTo(wx - cy, -6 + cx); g.lineTo(wx + cy, -6 - cx); g.stroke();
    }
    g.restore();
}

/** Arabanın arxasınca sürət izi (dünya koordinatlarında saxlanmış nöqtələr). */
export function drawTrail(g, view, trail, color) {
    g.lineCap = "round";
    for (let i = 2; i < trail.length; i += 2) {
        g.strokeStyle = color; g.globalAlpha = (i / trail.length) * 0.5; g.lineWidth = 2 + (i / trail.length) * 5;
        g.beginPath(); g.moveTo(view.sx(trail[i - 2]), view.sy(trail[i - 1]) - 4); g.lineTo(view.sx(trail[i]), view.sy(trail[i + 1]) - 4); g.stroke();
    }
    g.globalAlpha = 1;
}
