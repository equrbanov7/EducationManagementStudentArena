// Robot əl · səhnə: sex otağı, polad masa, arakəsmə, robot əl, iş zonası, sürət ellipsi, detal və idarə pultu.
import * as M from "./rob_arm_model.js";

export const S = 320, OX = 470, OY = 392, VIEW = 832, PAD = {x: 846, y: 18, w: 338, h: 684};
export const X = x => OX + x * S, Y = z => OY - z * S, toX = px => (px - OX) / S, toZ = py => (OY - py) / S;
export const JC = ["#c2410c", "#0f766e", "#7c3f98"];
const INK = "#1d2b36";

export function createScene(kit, W, H) {
    const {draw, fx} = kit, back = document.createElement("canvas");
    back.width = W * 2; back.height = H * 2;
    { const g = back.getContext("2d"); g.scale(2, 2); paint(g); }
    const lin = (g, x0, y0, x1, y1, ...stops) => { const k = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => k.addColorStop(i / (stops.length - 1), c)); return k; };
    const box = (g, x, y, w, h, r, fill, stroke) => { draw.roundRect(g, x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.stroke(); } };

    function paint(g) {
        const grad = (x0, y0, x1, y1, a, b) => { const k = g.createLinearGradient(x0, y0, x1, y1); k.addColorStop(0, a); k.addColorStop(1, b); return k; };
        const top = Y(M.TABLE);
        g.fillStyle = grad(0, 0, 0, top, "#dfe7e8", "#c3cfd1"); g.fillRect(0, 0, W, H);
        // sexin pəncərələri və işıq
        for (let i = 0; i < 4; i++) {
            const x = 30 + i * 206, w = 184;
            g.fillStyle = "#aebcbf"; g.fillRect(x - 5, 26, w + 10, 158); g.fillStyle = grad(0, 30, 0, 180, "#f4fafb", "#d8ebf0"); g.fillRect(x, 30, w, 150);
            g.strokeStyle = "#b4c2c5"; g.lineWidth = 3; g.beginPath(); for (let k = 1; k < 4; k++) { g.moveTo(x + k * w / 4, 30); g.lineTo(x + k * w / 4, 180); } g.moveTo(x, 104); g.lineTo(x + w, 104); g.stroke();
            g.fillStyle = grad(0, 184, 0, top, "rgba(255,255,255,.34)", "rgba(255,255,255,0)"); g.beginPath(); g.moveTo(x, 184); g.lineTo(x + w, 184); g.lineTo(x + w - 70, top); g.lineTo(x - 70, top); g.fill();
        }
        // qoruyucu tor
        g.strokeStyle = "rgba(70,92,99,.16)"; g.lineWidth = 1; g.beginPath();
        for (let x = 0; x <= VIEW; x += 22) { g.moveTo(x, 262); g.lineTo(x, top); } for (let y = 262; y < top; y += 22) { g.moveTo(0, y); g.lineTo(VIEW, y); } g.stroke();
        g.fillStyle = "#e0ad1c"; for (const x of [8, 280, 640]) g.fillRect(x, 252, 9, top - 252); g.fillRect(0, 252, VIEW, 9); g.fillStyle = "rgba(90,60,0,.22)"; g.fillRect(0, 259, VIEW, 2);
        // masa: üst səth, ön kənar, xətkeş
        g.fillStyle = grad(0, top, 0, top + 30, "#93a2a9", "#b9c5ca"); g.fillRect(0, top, W, 30); g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(0, top, W, 1.5);
        g.fillStyle = grad(0, top + 30, 0, H, "#52636c", "#2e3a41"); g.fillRect(0, top + 30, W, H - top - 30);
        g.fillStyle = "rgba(20,30,36,.35)"; for (let x = 40; x < VIEW; x += 74) { g.beginPath(); g.ellipse(x, top + 17, 6, 2.4, 0, 0, 6.283); g.fill(); }
        g.fillStyle = "#22303a"; g.fillRect(0, top + 40, VIEW, 34); g.strokeStyle = "#dfe8eb"; g.fillStyle = "#eef4f6"; g.lineWidth = 1.4; g.font = draw.font(13, 600); g.textAlign = "center"; g.beginPath();
        for (let i = -14; i <= 11; i++) { const x = X(i / 10), big = i % 2 === 0; g.moveTo(x, top + 40); g.lineTo(x, top + (big ? 50 : 46)); if (big && x > 24 && x < VIEW - 30) g.fillText(kit.fmt(i / 10, 1), x, top + 66); } g.stroke();
        g.save(); g.beginPath(); g.rect(0, H - 34, VIEW, 34); g.clip(); g.fillStyle = "#e9b521"; g.fillRect(0, H - 34, VIEW, 34); g.fillStyle = "#26323a"; for (let x = -40; x < VIEW; x += 52) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + 34, H - 34); g.lineTo(x + 60, H - 34); g.lineTo(x + 26, H); g.fill(); } g.restore();
        // götürmə və qoyma yerləri
        for (const [p, c, t] of [[M.PICK, "#2563a8", "Götür"], [M.PLACE, "#18805a", "Palet"]]) {
            const x = X(p.x); g.fillStyle = "rgba(20,30,36,.25)"; g.beginPath(); g.ellipse(x, top + 13, 42, 9, 0, 0, 6.283); g.fill();
            g.fillStyle = c; g.beginPath(); g.moveTo(x - 32, top + 1); g.lineTo(x + 32, top + 1); g.lineTo(x + 40, top + 12); g.lineTo(x - 40, top + 12); g.fill(); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(x - 40, top + 12, 80, 4);
            g.font = draw.font(13, 700); g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,.85)"; g.strokeText(t, x, top + 29); g.fillStyle = INK; g.fillText(t, x, top + 29);
        }
        // arakəsmə
        const wx = X(M.WALL.x), wy = Y(M.WALL.z + M.WALL.h), ww = M.WALL.w * S, wh = M.WALL.h * S;
        g.fillStyle = "rgba(20,30,36,.22)"; g.fillRect(wx + ww, wy + 8, 7, wh); g.fillStyle = grad(wx, 0, wx + ww, 0, "#f0c238", "#c8930f"); g.fillRect(wx, wy, ww, wh);
        g.save(); g.beginPath(); g.rect(wx, wy, ww, wh); g.clip(); g.fillStyle = "#26323a"; for (let y = wy - 20; y < top + 20; y += 30) { g.beginPath(); g.moveTo(wx, y + 16); g.lineTo(wx + ww, y); g.lineTo(wx + ww, y + 13); g.lineTo(wx, y + 29); g.fill(); } g.restore();
        g.strokeStyle = "#7a5a08"; g.lineWidth = 1.2; g.strokeRect(wx, wy, ww, wh);
        // dayaq sütunu
        const px = X(M.POST.x), pw = M.POST.w * S, py = Y(M.POST.z + M.POST.h);
        g.fillStyle = "rgba(20,30,36,.28)"; g.beginPath(); g.ellipse(OX, top + 10, 74, 11, 0, 0, 6.283); g.fill();
        const steel = g.createLinearGradient(px, 0, px + pw, 0); [["#4a5a63", 0], ["#94a5ad", 0.35], ["#64757e", 0.7], ["#37454d", 1]].forEach(([c, o]) => steel.addColorStop(o, c));
        g.fillStyle = steel; g.fillRect(px, py, pw, top - py + 4); draw.roundRect(g, px - 18, top - 14, pw + 36, 22, 5); g.fill(); g.fillStyle = "rgba(255,255,255,.3)"; g.fillRect(px - 16, top - 13, pw + 32, 1.5);
        g.fillStyle = steel; g.strokeStyle = "#34424a"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(px + 4, py + 1); g.lineTo(OX - 21, OY + 4); g.lineTo(OX + 21, OY + 4); g.lineTo(px + pw - 4, py + 1); g.closePath(); g.fill(); g.stroke(); draw.roundRect(g, px - 5, py - 3, pw + 10, 9, 3); g.fill(); g.stroke();
        g.fillStyle = "#1d2b36"; for (const x of [px - 9, px + pw + 9]) { g.beginPath(); g.arc(x, top - 3, 3.4, 0, 6.283); g.fill(); }
        // pultun arxası
        g.fillStyle = grad(VIEW, 0, W, 0, "#33424b", "#26323a"); g.fillRect(VIEW, 0, W - VIEW, H); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(VIEW, 0, 4, H);
    }

    function workspace(g, phi) {
        const cx = X(M.L3 * Math.cos(phi)), cy = Y(M.L3 * Math.sin(phi)), r1 = (M.L1 + M.L2) * S, r0 = Math.sqrt(M.L1 ** 2 + M.L2 ** 2 + 2 * M.L1 * M.L2 * Math.cos(M.LIMIT[1][1])) * S;
        g.save(); g.beginPath(); g.rect(0, 0, VIEW, Y(M.TABLE)); g.clip();
        g.fillStyle = "rgba(15,118,110,.09)"; g.beginPath(); g.arc(cx, cy, r1, 0, 6.283); g.arc(cx, cy, r0, 0, 6.283, true); g.fill();
        g.strokeStyle = "rgba(15,118,110,.65)"; g.lineWidth = 1.6; g.setLineDash([7, 6]); g.beginPath(); g.arc(cx, cy, r1, 0, 6.283); g.moveTo(cx + r0, cy); g.arc(cx, cy, r0, 0, 6.283); g.stroke(); g.restore();
    }
    function mark(g, p, text, done) {
        const x = X(p.x), y = Y(p.z), c = done ? "#157f4f" : "#b3261e";
        g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 9, 0, 6.283); g.moveTo(x - 14, y); g.lineTo(x + 14, y); g.moveTo(x, y - 14); g.lineTo(x, y + 14); g.stroke();
        g.fillStyle = c; box(g, x + 11, y - 30, 21, 20, 5, c); g.fillStyle = "#fff"; g.font = draw.font(14, 800); g.textAlign = "center"; g.fillText(text, x + 21.5, y - 15);
    }
    /** Hərəkətin izi: nöqtələr bərabər vaxt aralığındadır, sıxlıq sürəti göstərir. */
    function trail(g, pts, color, upto = 1) {
        const n = Math.floor((pts.length - 1) * upto); if (n < 1) return;
        g.strokeStyle = fx.rgba(color, 0.4); g.lineWidth = 2; g.beginPath(); g.moveTo(X(pts[0].x), Y(pts[0].z)); for (let i = 1; i <= n; i++) g.lineTo(X(pts[i].x), Y(pts[i].z)); g.stroke();
        g.fillStyle = color; for (let i = 0; i <= n; i += 10) { g.beginPath(); g.arc(X(pts[i].x), Y(pts[i].z), 3, 0, 6.283); g.fill(); }
    }
    function link(g, a, b, ra, rb, c) {
        const ax = X(a.x), ay = Y(a.z), bx = X(b.x), by = Y(b.z), an = Math.atan2(by - ay, bx - ax), L = Math.hypot(bx - ax, by - ay);
        g.save(); g.translate(ax, ay); g.rotate(an);
        g.fillStyle = lin(g, 0, -ra, 0, ra, fx.mix(c, "#ffffff", 0.42), c, fx.mix(c, "#000000", 0.34)); g.strokeStyle = fx.mix(c, "#000000", 0.5); g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(0, -ra); g.lineTo(L, -rb); g.arc(L, 0, rb, -Math.PI / 2, Math.PI / 2); g.lineTo(0, ra); g.arc(0, 0, ra, Math.PI / 2, 1.5 * Math.PI); g.fill(); g.stroke();
        if (L > 60) { g.fillStyle = "rgba(60,20,0,.22)"; draw.roundRect(g, L * 0.26, -rb * 0.42, L * 0.46, rb * 0.84, rb * 0.42); g.fill(); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(L * 0.28, rb * 0.42); g.lineTo(L * 0.7, rb * 0.42); g.stroke(); }
        g.restore();
    }
    function joint(g, p, r, color, hot, warn) {
        const x = X(p.x), y = Y(p.z);
        if (hot) { g.strokeStyle = fx.rgba(color, 0.55); g.lineWidth = 5; g.beginPath(); g.arc(x, y, r + 5, 0, 6.283); g.stroke(); }
        const k = g.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r); k.addColorStop(0, "#f3f7f8"); k.addColorStop(0.6, "#9fadb4"); k.addColorStop(1, "#5a6a73");
        g.fillStyle = k; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); g.strokeStyle = "#34424a"; g.lineWidth = 1.4; g.stroke();
        g.fillStyle = warn ? "#e02b20" : color; g.beginPath(); g.arc(x, y, r * 0.5, 0, 6.283); g.fill(); g.fillStyle = "rgba(255,255,255,.4)"; g.beginPath(); g.arc(x - r * 0.15, y - r * 0.18, r * 0.16, 0, 6.283); g.fill();
    }
    function part(g, x, y, rot, mass) {
        const h = M.PART * S / 2; g.save(); g.translate(x, y); g.rotate(rot);
        g.fillStyle = lin(g, -h, -h, h, h, "#7fb0dc", "#3d78b3"); g.strokeStyle = "#234f7c"; g.lineWidth = 1.5; draw.roundRect(g, -h, -h, 2 * h, 2 * h, 3); g.fill(); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-h + 3, -h + 3); g.lineTo(h - 3, -h + 3); g.stroke();
        g.rotate(-rot); g.fillStyle = "#fff"; g.font = draw.font(13, 800); g.textAlign = "center"; g.fillText(kit.fmt(mass), 0, 5); g.restore();
    }
    function tool(g, f, open) {
        const x = X(f.w.x), y = Y(f.w.z), a = -f.phi, L = M.L3 * S, o = 9 + open * 10;
        g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = "#2b3840"; g.lineWidth = 1.3;
        g.fillStyle = lin(g, 0, -10, 0, 10, "#d6dfe3", "#75858d"); draw.roundRect(g, 0, -8, L - 26, 16, 4); g.fill(); g.stroke();
        g.fillStyle = "#3d4d56"; draw.roundRect(g, L - 30, -22, 11, 44, 3); g.fill(); g.stroke();
        g.fillStyle = "#e0ad1c"; for (const d of [-1, 1]) { draw.roundRect(g, L - 20, d > 0 ? o : -o - 6, 25, 6, 2); g.fill(); g.stroke(); }
        g.restore();
    }
    /** Əl. o: {hot: 0–3, open 0…1, warn: oynaq nömrəsi, held, mass, alpha} */
    function arm(g, q, o = {}) {
        const f = M.fk(q), s = {x: 0, z: 0};
        if (o.alpha) { g.save(); g.globalAlpha = o.alpha; }
        link(g, s, f.e, 24, 18, "#e8702a"); link(g, f.e, f.w, 18, 12, "#ee7d36"); tool(g, f, o.open ?? 1);
        if (o.held) part(g, X(f.t.x), Y(f.t.z), -(f.phi - M.DOWN), o.mass);
        joint(g, s, 24, JC[0], o.hot === 0, o.warn === 0); joint(g, f.e, 19, JC[1], o.hot === 1, o.warn === 1); joint(g, f.w, 14, JC[2], o.hot === 2, o.warn === 2);
        if (o.alpha) g.restore();
    }
    /** θ₁, θ₂, θ₃ qövsləri (rəng pultdakı ilə eynidir). */
    function arcs(g, q) {
        const f = M.fk(q), b = q[0] + q[1]; g.lineWidth = 3;
        [[{x: 0, z: 0}, 0, q[0], 44], [f.e, q[0], b, 36], [f.w, b, b + q[2], 28]].forEach(([p, a0, a1, r], i) => {
            const x = X(p.x), y = Y(p.z); g.strokeStyle = fx.rgba(JC[i], 0.4); g.lineWidth = 1.4; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a0) * (r + 14), y - Math.sin(a0) * (r + 14)); g.stroke(); g.setLineDash([]);
            g.strokeStyle = JC[i]; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, -a0, -a1, a1 > a0); g.stroke();
        });
    }
    function ellipse(g, q) {
        const {w} = M.fk(q), e = M.ellipse(q), k = 105, x = X(w.x), y = Y(w.z);
        g.fillStyle = "rgba(37,99,168,.16)"; g.strokeStyle = "#2563a8"; g.lineWidth = 2; g.beginPath(); g.ellipse(x, y, e.a * k, Math.max(1, e.b * k), -e.angle, 0, 6.283); g.fill(); g.stroke();
    }

    /** Pult. d: {q, tau, held, points, active, status, kind, time, takt} */
    function pad(g, d) {
        const {x, y, w, h} = PAD, f = kit.fmt, text = (t, px, py, size, color, align = "left", weight = 600) => { g.font = draw.font(size, weight); g.textAlign = align; g.fillStyle = color; g.fillText(t, px, py); };
        box(g, x, y, w, h, 18, lin(g, x, 0, x + w, 0, "#e3b024", "#f0c238", "#d09c14")); g.lineWidth = 1.5; box(g, x + 9, y + 9, w - 18, h - 18, 12, "#17222a", "rgba(0,0,0,.5)");
        text("İDARƏ PULTU", x + 24, y + 36, 14, "#f0c238", "left", 800); text(d.status, x + w - 24, y + 36, 14, {run: "#7bd3f7", bad: "#ff8f85", ok: "#7be0a0"}[d.kind] || "#c9d6dc", "right", 700);
        text("Bucaq", x + 48, y + 60, 13, "#9fb1ba"); text("Ağırlıq momenti / hədd, N·m", x + w - 24, y + 60, 13, "#9fb1ba", "right");
        d.q.forEach((a, i) => {
            const yy = y + 84 + i * 31, k = Math.min(1, Math.abs(d.tau[i]) / M.TAU_MAX[i]), bad = Math.abs(d.tau[i]) > M.TAU_MAX[i], bx = x + 124, bw = 104;
            g.fillStyle = ["#f08a4b", "#35b5a8", "#c08adb"][i]; g.beginPath(); g.arc(x + 30, yy - 5, 6, 0, 6.283); g.fill();
            text(`θ${"₁₂₃"[i]}  ${f(a / M.DEG, 0).replace("-", "−")}°`, x + 44, yy, 15, "#fff", "left", 700);
            box(g, bx, yy - 11, bw, 12, 4, "#2b3a43"); if (k > 0.01) box(g, bx, yy - 11, Math.max(5, bw * k), 12, 4, bad ? "#ff5a4c" : k > 0.8 ? "#f0c238" : "#4fc08d");
            text(`${f(Math.abs(d.tau[i]), 1)} / ${M.TAU_MAX[i]}`, x + w - 24, yy, 14, bad ? "#ff8f85" : "#e6eef1", "right", 700);
        });
        const py = y + 196; g.fillStyle = "#0f181e"; draw.roundRect(g, x + 18, py - 20, w - 36, 296, 8); g.fill();
        text("Proqram", x + 30, py, 14, "#f0c238", "left", 800); text(d.time == null ? `takt ≤ ${M.TAKT} s` : `dövr ${f(d.time, 1)} s / ${M.TAKT} s`, x + w - 30, py, 14, d.time == null ? "#9fb1ba" : d.time <= M.TAKT ? "#7be0a0" : "#ffb37a", "right", 700);
        if (!d.points.length) ["Əli lazım olan yerə aparın,", "«Nöqtəni yaz» düyməsini basın.", "Hər nöqtə tutacağın vəziyyətini də", "yadda saxlayır (açıq və ya bağlı)."].forEach((t, i) => text(t, x + 30, py + 40 + i * 24, 14, "#b8c7ce"));
        d.points.forEach((p, i) => {
            const yy = rowY(i), t = M.fk(p.q).t; if (i === d.active) box(g, x + 22, yy - 17, w - 44, 24, 5, "#24506a");
            text(String(i + 1), x + 42, yy, 14, "#9fb1ba", "right", 700); text(`${f(t.x, 2)}; ${f(t.z, 2)}`.replaceAll("-", "−"), x + 56, yy, 14, "#fff"); text(i ? (p.way === "line" ? "düz" : "oynaqla") : "başlanğıc", x + 174, yy, 13, "#b8c7ce"); text(p.grip ? "bağlı" : "açıq", x + w - 30, yy, 13, p.grip ? "#f0c238" : "#7bd3f7", "right", 700);
        });
    }
    const rowY = i => PAD.y + 224 + i * 25;
    function button(g, r, label, hovered, kind, off) {
        g.globalAlpha = off ? 0.45 : 1; g.lineWidth = 1; box(g, r.x, r.y, r.w, r.h, 8, kind === "main" ? (hovered ? "#ffd65c" : "#f0c238") : hovered ? "#4a606c" : "#354854", "rgba(255,255,255,.25)");
        g.font = draw.font(14, 700); g.textAlign = "center"; g.fillStyle = kind === "main" ? "#2b2000" : "#fff"; g.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 5); g.globalAlpha = 1;
    }
    return {background: g => g.drawImage(back, 0, 0, W, H), workspace, mark, trail, arm, arcs, ellipse, part, pad, rowY, button};
}
