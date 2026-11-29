// Planet orbitləri · rəsm dəsti: kosmos fonu (ulduzlar, duman), şəbəkə və miqyas, ulduz (kütləyə görə
// rəng), işıq tərəfi ulduza baxan planetlər, iz, konik kəsik, fokuslar, apsidlər, vektorlar, sahə
// sektorları, ekssentrisitet şkalası (HUD), rəf və saniyəölçən. Hamısı məntiqi koordinatlarda.
import {conicPoints, TYPE_LABEL} from "./kepler_physics.js";

export const TYPE_COLOR = {circle: "#34d399", ellipse: "#60a5fa", parabola: "#fbbf24", hyperbola: "#f87171"};
const TAU = Math.PI * 2;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function starColor(M) {
    const stops = [[0.1, "#ff7b54"], [0.5, "#ffb070"], [0.9, "#ffe7a8"], [1.2, "#fff6dc"], [2, "#eef3ff"], [3.2, "#bcd0ff"]];
    for (let i = 1; i < stops.length; i++) {
        if (M <= stops[i][0]) return [stops[i - 1], stops[i], (M - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])];
    }
    return [stops.at(-1), stops.at(-1), 0];
}

export function createPainter(kit) {
    const {draw, fx} = kit;
    const fmt = kit.fmt;
    const rand = rng(20261129);
    const field = Array.from({length: 320}, () => ({x: rand() * 1200, y: rand() * 720, r: rand() ** 3 * 1.6 + 0.35,
        a: 0.25 + rand() * 0.7, tw: rand() * TAU, c: rand() < 0.15 ? "#cfe0ff" : rand() < 0.1 ? "#ffe2c4" : "#ffffff"}));

    const P = {};
    P.starColor = M => { const [a, b, t] = starColor(M); return fx.mix(a[1], b[1], fx.clamp(t, 0, 1)); };

    P.space = (g, W, H, t) => {
        const bg = g.createRadialGradient(W * 0.38, H * 0.5, 40, W * 0.45, H * 0.5, W * 0.85);
        bg.addColorStop(0, "#0d1730"); bg.addColorStop(0.55, "#070c1c"); bg.addColorStop(1, "#03050d");
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        const neb = g.createRadialGradient(W * 0.86, H * 0.18, 10, W * 0.86, H * 0.18, 330);
        neb.addColorStop(0, "rgba(124,58,237,.16)"); neb.addColorStop(1, "rgba(124,58,237,0)");
        g.fillStyle = neb; g.fillRect(0, 0, W, H);
        const neb2 = g.createRadialGradient(W * 0.08, H * 0.92, 10, W * 0.08, H * 0.92, 300);
        neb2.addColorStop(0, "rgba(14,165,233,.12)"); neb2.addColorStop(1, "rgba(14,165,233,0)");
        g.fillStyle = neb2; g.fillRect(0, 0, W, H);
        for (const s of field) {
            g.globalAlpha = s.a * (0.75 + 0.25 * Math.sin(t * 1.3 + s.tw));
            g.fillStyle = s.c;
            g.fillRect(s.x, s.y, s.r, s.r);
        }
        g.globalAlpha = 1;
    };

    P.grid = (g, view, star) => {
        const [cx, cy] = view.toS(star.x, star.y);
        const step = view.s > 1100 ? 0.05 : view.s > 450 ? 0.1 : view.s > 140 ? 0.5 : 1;
        const far = Math.hypot(Math.max(cx, 1200 - cx), Math.max(cy, 720 - cy));
        const near = Math.max(0, Math.max(-cx, cx - 1200, 0) ** 2 + Math.max(-cy, cy - 720, 0) ** 2) ** 0.5;
        g.lineWidth = 1;
        const i0 = Math.max(1, Math.floor(near / view.s / step));
        for (let i = i0; i < i0 + 60; i++) {
            const r = i * step, R = r * view.s;
            if (R > far) break;
            const major = i % 2 === 0;
            g.strokeStyle = major ? "rgba(148,163,184,.16)" : "rgba(148,163,184,.08)";
            g.setLineDash(major ? [] : [3, 6]);
            g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
            if (major) {
                g.setLineDash([]);
                g.font = draw.font(10, 600); g.fillStyle = "rgba(148,163,184,.55)"; g.textAlign = "left";
                g.fillText(`${fmt(Math.round(r * 100) / 100)} a.v.`, cx + R * 0.7071 + 4, cy - R * 0.7071 - 4);
            }
        }
        g.setLineDash([]);
    };

    P.scaleBar = (g, view, x, y, t) => {
        const L = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5].find(v => v * view.s >= 90) ?? 5;
        const len = L * view.s;
        g.strokeStyle = "rgba(226,232,240,.75)"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x, y); g.lineTo(x + len, y); g.lineTo(x + len, y - 5); g.stroke();
        g.font = draw.font(11, 700); g.fillStyle = "#e2e8f0"; g.textAlign = "center";
        const km = L * 149.6;
        g.fillText(`${fmt(L)} a.v. ≈ ${km >= 10 ? fmt(Math.round(km)) : fmt(km, 1)} mln km`, x + len / 2, y - 8);
        g.textAlign = "left"; g.font = draw.font(13, 800);
        g.fillText(`t = ${fmt(t, 2)} il`, x, y + 22);
    };

    P.star = (g, x, y, M, rPx, t, flash = 0) => {
        const col = P.starColor(M);
        const glowR = rPx * (4.2 + 0.25 * Math.sin(t * 2)) + flash * 40;
        const glow = g.createRadialGradient(x, y, rPx * 0.4, x, y, glowR);
        glow.addColorStop(0, fx.rgba(col, 0.55)); glow.addColorStop(0.35, fx.rgba(col, 0.16)); glow.addColorStop(1, fx.rgba(col, 0));
        g.fillStyle = glow; g.beginPath(); g.arc(x, y, glowR, 0, TAU); g.fill();
        g.save(); g.translate(x, y); g.rotate(t * 0.15);
        g.strokeStyle = fx.rgba(col, 0.22); g.lineWidth = 1.2;
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(Math.cos(a) * rPx * 1.4, Math.sin(a) * rPx * 1.4); g.lineTo(Math.cos(a) * rPx * 3.2, Math.sin(a) * rPx * 3.2); g.stroke(); g.beginPath(); g.moveTo(-Math.cos(a) * rPx * 1.4, -Math.sin(a) * rPx * 1.4); g.lineTo(-Math.cos(a) * rPx * 3.2, -Math.sin(a) * rPx * 3.2); g.stroke(); }
        g.restore();
        const core = g.createRadialGradient(x - rPx * 0.3, y - rPx * 0.3, 1, x, y, rPx);
        core.addColorStop(0, "#ffffff"); core.addColorStop(0.55, fx.mix(col, "#ffffff", 0.45)); core.addColorStop(1, col);
        g.fillStyle = core; g.beginPath(); g.arc(x, y, rPx, 0, TAU); g.fill();
    };

    /** Planet: işıqlı tərəf ulduza baxır (lx, ly — ulduz istiqaməti, ekran). */
    P.planet = (g, x, y, r, color, lx, ly, {kind = "planet", selected = false, hovered = false} = {}) => {
        const n = Math.hypot(lx, ly) || 1, ux = lx / n, uy = ly / n;
        if (selected) {
            g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 1.5; g.setLineDash([3, 4]);
            g.beginPath(); g.arc(x, y, r + 7, 0, TAU); g.stroke(); g.setLineDash([]);
        }
        if (hovered) { g.fillStyle = fx.rgba(color, 0.22); g.beginPath(); g.arc(x, y, r + 10, 0, TAU); g.fill(); }
        const atmo = g.createRadialGradient(x, y, r * 0.8, x, y, r * 1.7);
        atmo.addColorStop(0, fx.rgba(color, kind === "moon" ? 0.1 : 0.35)); atmo.addColorStop(1, fx.rgba(color, 0));
        g.fillStyle = atmo; g.beginPath(); g.arc(x, y, r * 1.7, 0, TAU); g.fill();
        const body = g.createRadialGradient(x + ux * r * 0.5, y + uy * r * 0.5, r * 0.1, x, y, r * 1.05);
        body.addColorStop(0, fx.mix(color, "#ffffff", 0.55)); body.addColorStop(0.45, color); body.addColorStop(1, fx.mix(color, "#000000", 0.82));
        g.fillStyle = body; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        if (r > 8 && kind === "planet") {
            g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip();
            g.strokeStyle = fx.rgba(fx.mix(color, "#ffffff", 0.3), 0.35); g.lineWidth = r * 0.18;
            for (const k of [-0.45, 0.05, 0.5]) { g.beginPath(); g.moveTo(x - r, y + k * r); g.quadraticCurveTo(x, y + k * r + r * 0.12, x + r, y + k * r); g.stroke(); }
            g.restore();
        }
    };

    /** İz: nöqtələr ev sahibinə nisbətəndir (hx, hy — ev sahibinin indiki yeri), köhnə hissə solğun. */
    P.trail = (g, view, pts, color, hx, hy) => {
        const n = pts.length;
        if (n < 2) return;
        const s = view.s, ox = view.cx + (hx - view.ox) * s, oy = view.cy - (hy - view.oy) * s;
        g.lineCap = "round"; g.lineJoin = "round";
        const chunks = 6, per = Math.ceil(n / chunks);
        for (let c = 0; c < chunks; c++) {
            const i0 = c * per, i1 = Math.min(n - 1, (c + 1) * per);
            if (i1 <= i0) continue;
            g.strokeStyle = fx.rgba(color, 0.12 + 0.6 * ((c + 1) / chunks));
            g.lineWidth = 1.2 + 1.4 * ((c + 1) / chunks);
            g.beginPath();
            g.moveTo(ox + pts[i0][0] * s, oy - pts[i0][1] * s);
            for (let i = i0 + 1; i <= i1; i++) g.lineTo(ox + pts[i][0] * s, oy - pts[i][1] * s);
            g.stroke();
        }
    };

    /** Konik kəsik (fokus = ev sahibi). dashed — proqnoz üslubu. */
    P.conic = (g, view, fx0, fy0, el, color, {dashed = false, width = 1.6, alpha = 0.8, maxR = 14} = {}) => {
        g.strokeStyle = fx.rgba(color, alpha); g.lineWidth = width;
        g.setLineDash(dashed ? [6, 6] : []);
        if (el.bound && el.e < 0.999) {
            const cxw = fx0 - el.a * el.ex, cyw = fy0 - el.a * el.ey;
            const [cx, cy] = view.toS(cxw, cyw);
            g.beginPath(); g.ellipse(cx, cy, el.a * view.s, el.b * view.s, -el.w, 0, TAU); g.stroke();
        } else {
            const pts = conicPoints(el, maxR, 160);
            g.beginPath();
            pts.forEach(([x, y], i) => { const [sx, sy] = view.toS(fx0 + x, fy0 + y); i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); });
            g.stroke();
        }
        g.setLineDash([]);
    };

    /** Fokuslar, mərkəz, böyük yarımox (a) və kiçik yarımox (b). */
    P.foci = (g, view, hx, hy, el) => {
        if (!el.bound || el.e >= 0.999 || el.a > 30) return;
        const ux = el.e > 1e-6 ? el.ex / el.e : Math.cos(el.w), uy = el.e > 1e-6 ? el.ey / el.e : Math.sin(el.w);
        const cxw = hx - el.a * el.ex, cyw = hy - el.a * el.ey;
        const [cx, cy] = view.toS(cxw, cyw);
        const [px, py] = view.toS(cxw + el.a * ux, cyw + el.a * uy);
        const [ax, ay] = view.toS(cxw - el.a * ux, cyw - el.a * uy);
        const [bx, by] = view.toS(cxw - el.b * uy, cyw + el.b * ux);
        const [f2x, f2y] = view.toS(hx - 2 * el.a * el.ex, hy - 2 * el.a * el.ey);
        const [f1x, f1y] = view.toS(hx, hy);
        g.strokeStyle = "rgba(251,191,36,.85)"; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(px, py); g.stroke();
        g.strokeStyle = "rgba(251,191,36,.45)"; g.setLineDash([4, 5]);
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(bx, by); g.stroke(); g.setLineDash([]);
        g.fillStyle = "#fbbf24";
        g.beginPath(); g.arc(cx, cy, 3, 0, TAU); g.fill();
        g.strokeStyle = "#fbbf24"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(f2x - 6, f2y - 6); g.lineTo(f2x + 6, f2y + 6); g.moveTo(f2x + 6, f2y - 6); g.lineTo(f2x - 6, f2y + 6); g.stroke();
        const mid = [(cx + px) / 2, (cy + py) / 2];
        const nx = -(py - cy), ny = px - cx, nl = Math.hypot(nx, ny) || 1;
        draw.tag(g, `a = ${fmt(el.a, 3)} a.v.`, mid[0] + nx / nl * 14, mid[1] + ny / nl * 14, {bg: "rgba(15,23,42,.82)", color: "#fde68a", size: 11, border: "rgba(251,191,36,.4)"});
        if (Math.hypot(f2x - f1x, f2y - f1y) > 18) draw.tag(g, "F₂", f2x, f2y + 16, {bg: "rgba(15,23,42,.75)", color: "#fde68a", size: 10, border: "rgba(251,191,36,.3)"});
        draw.tag(g, "F₁", f1x + 18, f1y + 18, {bg: "rgba(15,23,42,.75)", color: "#fde68a", size: 10, border: "rgba(251,191,36,.3)"});
        if (el.b * view.s > 26) draw.tag(g, `b = ${fmt(el.b, 3)}`, (cx + bx) / 2, (cy + by) / 2, {bg: "rgba(15,23,42,.7)", color: "#fde68a", size: 10, border: "rgba(251,191,36,.25)"});
    };

    /** Periheli / afeli markerləri və oradakı sürətlər (km/s). */
    P.apsides = (g, view, hx, hy, el, KMS, names) => {
        if (!(el.p > 0) || el.e < 0.02) return;
        const ux = el.e > 1e-6 ? el.ex / el.e : Math.cos(el.w), uy = el.e > 1e-6 ? el.ey / el.e : Math.sin(el.w);
        const mark = (wx, wy, label, sub, color) => {
            const [x, y] = view.toS(wx, wy);
            g.fillStyle = color; g.strokeStyle = "#0b1224"; g.lineWidth = 2;
            g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 7, y); g.lineTo(x, y + 7); g.lineTo(x - 7, y); g.closePath(); g.fill(); g.stroke();
            const [sx, sy] = view.toS(hx, hy), dx = x - sx, dy = y - sy, dl = Math.hypot(dx, dy) || 1;
            const tx = x + dx / dl * 34, ty = y + dy / dl * 26;
            draw.tag(g, label, tx, ty - 9, {bg: "rgba(15,23,42,.85)", color, size: 11, border: fx.rgba(color, 0.45)});
            draw.tag(g, sub, tx, ty + 10, {bg: "rgba(15,23,42,.7)", color: "#e2e8f0", size: 10, border: "rgba(255,255,255,.1)"});
        };
        mark(hx + el.rp * ux, hy + el.rp * uy, names[0], `${fmt(el.rp, 3)} a.v. · ${fmt(el.vp * KMS, 1)} km/s`, "#f472b6");
        if (el.bound && el.e < 0.98 && el.e > 0.02 && el.ra < 30) {
            mark(hx - el.ra * ux, hy - el.ra * uy, names[1], `${fmt(el.ra, 3)} a.v. · ${fmt(el.va * KMS, 1)} km/s`, "#38bdf8");
        }
    };

    /** Bərabər vaxt sektorları (fokusdan çəkilmiş). */
    P.sweeps = (g, view, hx, hy, sweeps) => {
        const S = sweeps.state;
        const list = S.cur ? [...S.sectors, {pts: S.cur.pts, area: Math.abs(S.cur.area), i: S.total, open: true}] : S.sectors;
        const [fx0, fy0] = view.toS(hx, hy);
        for (const sec of list) {
            if (sec.pts.length < 2) continue;
            const c = sec.i % 2 ? "#a78bfa" : "#22d3ee";
            g.fillStyle = fx.rgba(c, sec.open ? 0.14 : 0.26); g.strokeStyle = fx.rgba(c, 0.7); g.lineWidth = 1;
            g.beginPath(); g.moveTo(fx0, fy0);
            let mx = 0, my = 0;
            for (const [x, y] of sec.pts) { const [sx, sy] = view.toS(hx + x, hy + y); g.lineTo(sx, sy); mx += sx; my += sy; }
            g.closePath(); g.fill(); g.stroke();
            if (!sec.open) {
                mx /= sec.pts.length; my /= sec.pts.length;
                const lx = fx0 + (mx - fx0) * 0.62, ly = fy0 + (my - fy0) * 0.62;
                const [ax, ay] = sec.pts[0], [bx, by] = sec.pts.at(-1);
                const chord = Math.hypot(ax - bx, ay - by) * view.s;
                if (Math.hypot(mx - fx0, my - fy0) > 34 && chord > 44) {
                    g.font = draw.font(10, 800); g.textAlign = "center"; g.fillStyle = "#f8fafc";
                    g.fillText(`${fmt(sec.area, 3)} a.v.²`, lx, ly + 3);
                }
            }
        }
    };

    P.vector = (g, x, y, dx, dy, color, label) => {
        if (Math.hypot(dx, dy) < 3) return;
        draw.arrow(g, x, y, x + dx, y + dy, color, 2.6);
        if (label) { g.font = draw.font(11, 800); g.fillStyle = color; g.textAlign = "center"; g.fillText(label, x + dx * 1.12 + 6, y + dy * 1.12 + 4); }
    };

    /** Sürət dəstəyi (tutulan dairə) + dairəvi/qaçış sürəti halqaları. */
    P.velocityHandle = (g, x, y, tx, ty, vcPx, vescPx, active) => {
        g.lineWidth = 1.2;
        g.strokeStyle = "rgba(52,211,153,.55)"; g.setLineDash([3, 5]);
        g.beginPath(); g.arc(x, y, vcPx, 0, TAU); g.stroke();
        g.strokeStyle = "rgba(248,113,113,.55)";
        g.beginPath(); g.arc(x, y, vescPx, 0, TAU); g.stroke(); g.setLineDash([]);
        g.font = draw.font(9, 700); g.textAlign = "left";
        g.fillStyle = "rgba(110,231,183,.85)"; g.fillText("dairəvi", x + vcPx * 0.7071 + 3, y - vcPx * 0.7071);
        g.fillStyle = "rgba(252,165,165,.85)"; g.fillText("qaçış", x + vescPx * 0.7071 + 3, y - vescPx * 0.7071);
        draw.arrow(g, x, y, tx, ty, "#4ade80", 3);
        g.fillStyle = active ? "#bbf7d0" : "#22c55e"; g.strokeStyle = "#052e16"; g.lineWidth = 2;
        g.beginPath(); g.arc(tx, ty, active ? 8 : 6.5, 0, TAU); g.fill(); g.stroke();
    };

    /** Ekssentrisitet şkalası + orbit kartı (sağ yuxarı). */
    P.hud = (g, x, y, w, info) => {
        const h = 182;
        g.fillStyle = "rgba(8,13,28,.78)"; draw.roundRect(g, x, y, w, h, 14); g.fill();
        g.strokeStyle = "rgba(148,163,184,.25)"; g.lineWidth = 1; g.stroke();
        if (!info) {
            g.font = draw.font(12, 600); g.fillStyle = "#94a3b8"; g.textAlign = "left";
            g.fillText(info === null ? "Planet seçin (üzərinə toxunun)" : "Planet yoxdur — rəfdən gətirin", x + 14, y + 28);
            return;
        }
        g.fillStyle = info.color; g.beginPath(); g.arc(x + 20, y + 22, 6, 0, TAU); g.fill();
        g.font = draw.font(13, 800); g.fillStyle = "#f8fafc"; g.textAlign = "left";
        g.fillText(info.name, x + 32, y + 27);
        const tc = TYPE_COLOR[info.type];
        g.font = draw.font(12, 800); g.fillStyle = tc; g.textAlign = "right";
        g.fillText(TYPE_LABEL[info.type], x + w - 14, y + 27);
        // şkala 0 … 1,6
        const gx = x + 16, gw = w - 32, gy = y + 62, E = v => gx + Math.min(1.6, v) / 1.6 * gw;
        const zones = [[0, 0.02, TYPE_COLOR.circle], [0.02, 0.985, TYPE_COLOR.ellipse], [0.985, 1.015, TYPE_COLOR.parabola], [1.015, 1.6, TYPE_COLOR.hyperbola]];
        for (const [a, b, c] of zones) { g.fillStyle = fx.rgba(c, 0.55); g.fillRect(E(a), gy, Math.max(2, E(b) - E(a)), 8); }
        g.font = draw.font(9, 700); g.fillStyle = "#94a3b8"; g.textAlign = "center";
        for (const v of [0, 0.5, 1, 1.5]) { g.fillRect(E(v) - 0.5, gy + 9, 1, 4); g.fillText(fmt(v, 1), E(v), gy + 23); }
        const px = E(info.e);
        g.fillStyle = "#f8fafc"; g.beginPath(); g.moveTo(px, gy - 1); g.lineTo(px - 6, gy - 10); g.lineTo(px + 6, gy - 10); g.closePath(); g.fill();
        g.textAlign = "left"; g.font = draw.font(10, 700); g.fillStyle = "#cbd5e1";
        g.fillText("ekssentrisitet e", gx, gy - 14);
        const rows = [["e", fmt(info.e, 3)], ["a", info.bound ? `${fmt(info.a, 3)} a.v.` : "∞"], ["T", info.bound ? `${fmt(info.T, 3)} il` : "—"],
            ["r", `${fmt(info.r, 3)} a.v.`], ["v", `${fmt(info.v, 1)} km/s`], ["T²/a³", info.bound ? fmt(info.T * info.T / info.a ** 3, 3) : "—"]];
        rows.forEach(([k, v], i) => {
            const cx = x + 16 + (i % 2) * (w - 32) / 2, cy = y + 108 + Math.floor(i / 2) * 21;
            g.font = draw.font(11, 700); g.fillStyle = "#94a3b8"; g.textAlign = "left"; g.fillText(k, cx, cy);
            g.font = draw.font(12, 800); g.fillStyle = "#f1f5f9"; g.fillText(v, cx + (k.length > 2 ? 38 : 16), cy);
        });
        if (info.warn) {
            g.font = draw.font(11, 800); g.fillStyle = "#fca5a5"; g.textAlign = "left";
            g.fillText(info.warn, x + 16, y + h - 6);
        }
    };

    /** Saniyəölçən (siferblat əqrəbi — dövrün süpürülmüş hissəsi). */
    P.watch = (g, x, y, r, frac, active) => {
        g.fillStyle = "#334155"; draw.roundRect(g, x - r * 0.28, y - r - r * 0.42, r * 0.56, r * 0.32, 3); g.fill();
        g.fillStyle = "#475569"; g.fillRect(x - r * 0.12, y - r - r * 0.14, r * 0.24, r * 0.2);
        const face = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 2, x, y, r);
        face.addColorStop(0, "#ffffff"); face.addColorStop(1, "#cbd5e1");
        g.fillStyle = "#1e293b"; g.beginPath(); g.arc(x, y, r + 2.5, 0, TAU); g.fill();
        g.fillStyle = face; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        if (frac > 0) {
            g.fillStyle = active ? "rgba(124,58,237,.35)" : "rgba(100,116,139,.25)";
            g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * 0.86, -Math.PI / 2, -Math.PI / 2 + frac * TAU); g.closePath(); g.fill();
        }
        g.strokeStyle = "#475569"; g.lineWidth = 1;
        for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78); g.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92); g.stroke(); }
        const a = -Math.PI / 2 + frac * TAU;
        g.strokeStyle = "#7c3aed"; g.lineWidth = 2; g.lineCap = "round";
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8); g.stroke();
        g.fillStyle = "#1e293b"; g.beginPath(); g.arc(x, y, 2, 0, TAU); g.fill();
    };

    /** Rəf kartı (sağ aşağı). */
    P.tray = (g, x, y, w, h) => {
        g.fillStyle = "rgba(8,13,28,.78)"; draw.roundRect(g, x, y, w, h, 14); g.fill();
        g.strokeStyle = "rgba(148,163,184,.25)"; g.lineWidth = 1; g.stroke();
        g.font = draw.font(11, 800); g.fillStyle = "#94a3b8"; g.textAlign = "left";
        g.fillText("RƏF — kosmosa sürükləyin", x + 14, y + 20);
        g.strokeStyle = "rgba(148,163,184,.14)";
        g.beginPath(); g.moveTo(x + 12, y + h - 30); g.lineTo(x + w - 12, y + h - 30); g.stroke();
    };

    P.label = (g, text, x, y, color = "#e2e8f0", size = 11) => {
        draw.tag(g, text, x, y, {bg: "rgba(15,23,42,.78)", color, size, border: "rgba(255,255,255,.12)"});
    };
    return P;
}
