// Yırtıcı və şikar — «Model (LV)» görünüşü: çəmənin üstündə iki qrafik.
//   Sol: R(t), F(t) — Lotka–Volterra ODE-nin RK4 həlli (qalın) və agentlərin həqiqi sayları (nazik) eyni gün oxunda.
//   Sağ: faza müstəvisi F–R: istiqamət sahəsi (oxlar), sıfır-izoklinlər, ODE orbiti, agent trayektoriyası, tarazlıq nöqtəsi.
import {MEADOW} from "./population_model.js";
import {COL} from "./population_draw.js";

const TAU = Math.PI * 2;
export const RESTART_BTN = {x: MEADOW.x + MEADOW.w - 214, y: MEADOW.y + 14, w: 196, h: 30};

function niceMax(v) {
    // 4 bərabər bölgüdə tam ədədlər verən yuxarı hədd
    const e = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))));
    for (const m of [1, 1.2, 1.6, 2, 2.4, 3, 4, 6, 8, 10]) { const c = Math.round(m * e); if (c >= v && c % 4 === 0) return c; }
    return Math.ceil(v / 4) * 4;
}

function frame(g, box, xr, yr, xl, yl, fmt) {
    const {x, y, w, h} = box;
    g.fillStyle = "#ffffff"; g.fillRect(x, y, w, h);
    g.strokeStyle = "#e2e8f0"; g.lineWidth = 1;
    g.font = "600 10px system-ui, sans-serif"; g.fillStyle = "#64748b";
    for (let i = 0; i <= 4; i++) {
        const py = y + h - (h * i) / 4, px = x + (w * i) / 4;
        g.beginPath(); g.moveTo(x, py); g.lineTo(x + w, py); g.stroke();
        g.textAlign = "right"; g.fillText(fmt(yr[0] + ((yr[1] - yr[0]) * i) / 4, 0), x - 5, py + 3);
        g.textAlign = "center"; g.fillText(fmt(xr[0] + ((xr[1] - xr[0]) * i) / 4, 0), px, y + h + 13);
    }
    g.strokeStyle = "#94a3b8"; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h); g.lineTo(x + w, y + h); g.stroke();
    g.fillStyle = "#334155"; g.font = "700 11px system-ui, sans-serif";
    g.textAlign = "right"; g.fillText(xl, x + w, y + h + 28);
    g.textAlign = "left"; g.fillText(yl, x + 4, y - 6);
    return {X: v => x + ((v - xr[0]) / (xr[1] - xr[0])) * w, Y: v => y + h - ((v - yr[0]) / (yr[1] - yr[0])) * h};
}

function poly(g, pts, X, Y, ix, iy, color, width, dash) {
    if (pts.length < 2) return;
    g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash || []); g.lineJoin = "round";
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(X(p[ix]), Y(p[iy])) : g.moveTo(X(p[ix]), Y(p[iy]))));
    g.stroke(); g.setLineDash([]);
}

/**
 * d: {ode:[[t,R,F]], hist:[[day,R,F,G]], d0, q:{alpha,beta,delta,gamma,K}, eq:{R,F}, logistic, now:{R,F}, t, hover}
 */
export function drawModel(g, d, fmt) {
    const P = {x: MEADOW.x + 8, y: MEADOW.y + 8, w: MEADOW.w - 16, h: MEADOW.h - 16};
    g.fillStyle = "rgba(248,250,252,.96)"; g.beginPath(); g.roundRect(P.x, P.y, P.w, P.h, 16); g.fill();
    g.strokeStyle = "rgba(15,23,42,.12)"; g.lineWidth = 1; g.stroke();

    const {q, ode, eq, logistic} = d;
    const hist = d.hist.filter(h => h[0] >= d.d0 - 0.01);
    // tənliklər + parametrlər
    g.textAlign = "left"; g.fillStyle = "#0f172a"; g.font = "800 15px system-ui, sans-serif";
    g.fillText(logistic ? "Lotka–Volterra (loqistik şikar)" : "Klassik Lotka–Volterra", P.x + 22, P.y + 28);
    g.font = "700 13px ui-monospace, Menlo, monospace"; g.fillStyle = "#1e293b";
    g.fillText(logistic ? "dR/dt = αR(1 − R/K) − βRF" : "dR/dt = αR − βRF", P.x + 22, P.y + 52);
    g.fillText("dF/dt = δβRF − γF", P.x + 22, P.y + 72);
    g.font = "600 12px system-ui, sans-serif"; g.fillStyle = "#475569";
    const par = `α = ${fmt(q.alpha, 3)} gün⁻¹   β = ${fmt(q.beta * 1000, 2)}·10⁻³   δ = ${fmt(q.delta, 2)}   γ = ${fmt(q.gamma, 4)} gün⁻¹` + (logistic ? `   K = ${fmt(q.K, 0)}` : "");
    g.fillText(par, P.x + 330, P.y + 52);
    const period = TAU / Math.sqrt(q.alpha * q.gamma);
    g.fillText(`Tarazlıq: R* = γ/(δβ) = ${fmt(eq.R, 0)},  F* = ${fmt(eq.F, 1)}    ·    kiçik rəqslərin periodu 2π/√(αγ) ≈ ${fmt(period, 0)} gün`, P.x + 330, P.y + 72);
    // yenidən başlat düyməsi
    const b = RESTART_BTN;
    g.fillStyle = d.hover ? "#6d28d9" : COL.lv; g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 8); g.fill();
    g.fillStyle = "#fff"; g.font = "800 12px system-ui, sans-serif"; g.textAlign = "center";
    g.fillText("Modeli indidən başlat", b.x + b.w / 2, b.y + 20);

    // ── sol: zaman qrafiki ──
    const span = Math.ceil(Math.max(200, (hist.at(-1)?.[0] ?? d.d0) - d.d0 + 40) / 40) * 40;
    const odeIn = ode.filter(p => p[0] <= span);
    let ymax = 10;
    for (const p of odeIn) ymax = Math.max(ymax, p[1], p[2]);
    for (const h of hist) ymax = Math.max(ymax, h[1], h[2]);
    ymax = niceMax(Math.min(ymax, 600) * 1.05);
    const L = frame(g, {x: P.x + 56, y: P.y + 118, w: 480, h: 300}, [0, span], [0, ymax], "gün (model başlayandan)", "say", fmt);
    g.save(); g.beginPath(); g.rect(P.x + 56, P.y + 112, 480, 306); g.clip();
    const H2 = hist.map(h => [h[0] - d.d0, h[1], h[2]]);
    poly(g, H2, L.X, L.Y, 0, 1, "rgba(37,99,235,.45)", 1.6);
    poly(g, H2, L.X, L.Y, 0, 2, "rgba(234,88,12,.45)", 1.6);
    poly(g, odeIn, L.X, L.Y, 0, 1, COL.R, 3);
    poly(g, odeIn, L.X, L.Y, 0, 2, COL.F, 3);
    if (eq.R < ymax) { g.strokeStyle = "rgba(37,99,235,.35)"; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(L.X(0), L.Y(eq.R)); g.lineTo(L.X(span), L.Y(eq.R)); g.stroke(); }
    if (eq.F < ymax) { g.strokeStyle = "rgba(234,88,12,.35)"; g.beginPath(); g.moveTo(L.X(0), L.Y(eq.F)); g.lineTo(L.X(span), L.Y(eq.F)); g.stroke(); }
    g.setLineDash([]);
    g.restore();
    legend(g, P.x + 70, P.y + 108, [["model R(t)", COL.R, 3], ["model F(t)", COL.F, 3], ["agentlər", "rgba(71,85,105,.55)", 1.6]]);

    // ── sağ: faza müstəvisi ──
    let rmax = Math.max(eq.R * 2.2, d.now.R * 1.2, 20), fmax = Math.max(eq.F * 2.4, d.now.F * 1.3, 8);
    for (const h of hist) { rmax = Math.max(rmax, h[1] * 1.05); fmax = Math.max(fmax, h[2] * 1.05); }
    rmax = niceMax(Math.min(rmax, 600)); fmax = niceMax(Math.min(fmax, 200));
    const box = {x: P.x + 640, y: P.y + 118, w: 420, h: 300};
    const Ph = frame(g, box, [0, rmax], [0, fmax], "dovşan R", "tülkü F", fmt);
    g.save(); g.beginPath(); g.rect(box.x, box.y - 4, box.w, box.h + 8); g.clip();
    // istiqamət sahəsi
    for (let i = 0; i < 15; i++) for (let j = 0; j < 10; j++) {
        const R = rmax * (i + 0.5) / 15, F = fmax * (j + 0.5) / 10;
        const dR = (logistic ? q.alpha * R * (1 - R / q.K) : q.alpha * R) - q.beta * R * F, dF = q.delta * q.beta * R * F - q.gamma * F;
        const vx = dR / rmax * box.w, vy = -dF / fmax * box.h, m = Math.hypot(vx, vy) || 1;
        const px = Ph.X(R), py = Ph.Y(F), len = 9;
        const ex = px + vx / m * len, ey = py + vy / m * len;
        g.strokeStyle = `rgba(100,116,139,${0.25 + 0.4 * Math.min(1, m / 30)})`; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(px - vx / m * len * 0.5, py - vy / m * len * 0.5); g.lineTo(ex, ey); g.stroke();
        const a = Math.atan2(vy, vx);
        g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - 4 * Math.cos(a - 0.5), ey - 4 * Math.sin(a - 0.5));
        g.lineTo(ex - 4 * Math.cos(a + 0.5), ey - 4 * Math.sin(a + 0.5)); g.closePath(); g.fillStyle = g.strokeStyle; g.fill();
    }
    // sıfır-izoklinlər
    g.setLineDash([6, 5]); g.lineWidth = 1.8;
    g.strokeStyle = "rgba(234,88,12,.7)"; g.beginPath(); g.moveTo(Ph.X(eq.R), box.y); g.lineTo(Ph.X(eq.R), box.y + box.h); g.stroke();
    g.strokeStyle = "rgba(37,99,235,.7)"; g.beginPath();
    if (logistic) { g.moveTo(Ph.X(0), Ph.Y(q.alpha / q.beta)); g.lineTo(Ph.X(q.K), Ph.Y(0)); }
    else { g.moveTo(box.x, Ph.Y(q.alpha / q.beta)); g.lineTo(box.x + box.w, Ph.Y(q.alpha / q.beta)); }
    g.stroke(); g.setLineDash([]);
    poly(g, hist.slice(-400), Ph.X, Ph.Y, 1, 2, "rgba(71,85,105,.5)", 1.4);
    poly(g, ode, Ph.X, Ph.Y, 1, 2, COL.lv, 2.6);
    if (ode.length) { g.fillStyle = COL.lv; g.beginPath(); g.arc(Ph.X(ode[0][1]), Ph.Y(ode[0][2]), 4.5, 0, TAU); g.fill(); }
    g.fillStyle = "#0f172a"; g.beginPath(); g.arc(Ph.X(eq.R), Ph.Y(eq.F), 5, 0, TAU); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(Ph.X(eq.R), Ph.Y(eq.F), 2, 0, TAU); g.fill();
    const pulse = 6 + Math.sin(d.t * 5) * 2;
    g.strokeStyle = COL.F; g.lineWidth = 2; g.beginPath(); g.arc(Ph.X(d.now.R), Ph.Y(d.now.F), pulse, 0, TAU); g.stroke();
    g.restore();
    legend(g, box.x + 8, box.y - 22, [["ODE orbiti", COL.lv, 2.6], ["agent yolu", "rgba(71,85,105,.55)", 1.4], ["izoklinlər", "rgba(100,116,139,.8)", 1.8]]);

    g.font = "600 11px system-ui, sans-serif"; g.fillStyle = "#475569"; g.textAlign = "left";
    const note = logistic
        ? "Loqistik şikar: orbit tarazlıq nöqtəsinə burularaq yaxınlaşır (sönən rəqslər)."
        : "Klassik LV: qapalı orbitlər — rəqslər sönmür, amplituda başlanğıcdan asılıdır.";
    g.fillText(note, box.x, P.y + P.h - 14);
    g.fillText("Agentlərdə təsadüfi doğum və ölüm (demoqrafik səs-küy) var:", P.x + 56, P.y + P.h - 28);
    g.fillText("ODE heç vaxt 0-a enmir, kiçik agent populyasiyası isə tükənə bilər.", P.x + 56, P.y + P.h - 14);
}

function legend(g, x, y, items) {
    g.font = "700 11px system-ui, sans-serif"; g.textAlign = "left";
    let cx = x;
    for (const [label, color, w] of items) {
        g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(cx, y - 4); g.lineTo(cx + 18, y - 4); g.stroke();
        g.fillStyle = "#334155"; g.fillText(label, cx + 23, y);
        cx += 32 + g.measureText(label).width;
    }
}
