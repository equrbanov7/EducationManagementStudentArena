// Aerodinamik boru · səhnə: poladdan boru, şüşə bölmə, ventilyator, tüstü xətləri, təzyiq xəritəsi, qanad kəsiyi.
import {flow} from "./airfoil_model.js";

export const BOX = {x: 150, y: 84, w: 850, h: 436}, PIVOT = {x: 455, y: 302}, PPM = 850, DESK = 532;
const RAD = Math.PI / 180, LINES = 21, STEPS = 112;

export function createScene(kit, W, H) {
    const {draw, fx} = kit, {x: bx, y: by, w: bw, h: bh} = BOX;
    const back = canvas(W * 2, H * 2), map = canvas(110, 56), mg = map.getContext("2d");
    paint(back.getContext("2d"));
    let F = null, lines = [], wake = null, cpx = 255, spin = 0, phase = 0;
    function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

    function paint(g) {
        g.scale(2, 2);
        const wall = g.createLinearGradient(0, 0, 0, DESK); wall.addColorStop(0, "#cfd6d2"); wall.addColorStop(1, "#9ba8a5");
        g.fillStyle = wall; g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(60,80,80,.16)"; g.lineWidth = 1; for (let x = 40; x < W; x += 80) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 60); g.stroke(); }
        const steel = (x0, y0, x1, y1) => { const s = g.createLinearGradient(x0, y0, x1, y1); s.addColorStop(0, "#1f5f63"); s.addColorStop(0.25, "#3f8f8f"); s.addColorStop(0.6, "#236a6c"); s.addColorStop(1, "#0f3e41"); return s; };
        g.fillStyle = steel(0, 40, 0, DESK);                       // borunun gövdəsi
        g.beginPath(); g.moveTo(0, 30); g.bezierCurveTo(70, 30, 90, 58, bx - 20, 58); g.lineTo(bx + bw + 20, 58); g.bezierCurveTo(1090, 58, 1130, 40, W, 40); g.lineTo(W, DESK + 20); g.lineTo(0, DESK + 20); g.closePath(); g.fill();
        g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 32); g.bezierCurveTo(70, 32, 90, 60, bx - 20, 60); g.lineTo(bx + bw + 20, 60); g.bezierCurveTo(1090, 60, 1130, 42, W, 42); g.stroke();
        for (const x of [bx - 26, bx + bw + 26]) { g.fillStyle = "#123f42"; g.fillRect(x - 7, 50, 14, DESK - 40); for (let y = 66; y < DESK; y += 30) { g.fillStyle = "#8fb5b3"; g.beginPath(); g.arc(x, y, 3, 0, 6.283); g.fill(); } }
        // şəbəkə (axını düzləndirən petək)
        g.fillStyle = "#0d2326"; draw.roundRect(g, 26, by, 76, bh, 8); g.fill();
        g.strokeStyle = "#5c8b8b"; g.lineWidth = 1.5;
        for (let r = 0; r < 31; r++) for (let c = 0; c < 4; c++) { const x = 38 + c * 17 + (r % 2) * 8.5, y = by + 11 + r * 13.8; g.beginPath(); for (let k = 0; k < 7; k++) { const a = k * Math.PI / 3 + Math.PI / 6; g.lineTo(x + 7.6 * Math.cos(a), y + 7.6 * Math.sin(a)); } g.stroke(); }
        // şüşə bölmənin içi
        const inner = g.createLinearGradient(0, by, 0, by + bh); inner.addColorStop(0, "#0c1a26"); inner.addColorStop(0.5, "#16293a"); inner.addColorStop(1, "#0a1620");
        g.fillStyle = inner; g.fillRect(bx, by, bw, bh);
        g.strokeStyle = "rgba(150,190,210,.09)"; g.lineWidth = 1; g.beginPath(); for (let x = bx; x <= bx + bw; x += PPM / 20) { g.moveTo(x, by); g.lineTo(x, by + bh); } for (let y = PIVOT.y % (PPM / 20) + 42; y < by + bh; y += PPM / 20) { if (y > by) { g.moveTo(bx, y); g.lineTo(bx + bw, y); } } g.stroke();
        const lamp = g.createLinearGradient(0, by, 0, by + 70); lamp.addColorStop(0, "rgba(255,246,214,.28)"); lamp.addColorStop(1, "rgba(255,246,214,0)"); g.fillStyle = lamp; g.fillRect(bx, by, bw, 70);
        // ventilyator yuvası
        g.fillStyle = "#0d2326"; draw.roundRect(g, 1050, by, 126, bh, 12); g.fill();
        // pult
        const desk = g.createLinearGradient(0, DESK, 0, H); desk.addColorStop(0, "#47525a"); desk.addColorStop(0.08, "#333c43"); desk.addColorStop(1, "#1f262b");
        g.fillStyle = desk; g.fillRect(0, DESK, W, H - DESK); g.fillStyle = "rgba(255,255,255,.2)"; g.fillRect(0, DESK, W, 1.6);
        g.font = draw.font(13, 700); g.textAlign = "left"; g.fillStyle = "#a8b6bd"; g.fillText("AERODİNAMİK TƏRƏZİ", 556, 556);
    }

    /** Yeni profil / bucaq / sürət: axın xətləri, iz və təzyiq xəritəsi bir dəfə hesablanır. */
    function compute(sec, alpha, k, c, withMap) {
        cpx = c * PPM; F = flow(sec, alpha, k);
        const x0 = (bx - PIVOT.x) / cpx, x1 = (bx + bw - PIVOT.x) / cpx, dt = (x1 - x0) / STEPS, amp = fx.clamp((0.86 - k.s) / 0.55, 0, 1);
        const up = F.line(F.start[0], F.start[1], x1, dt), low = F.line(F.tail[0], F.tail[1], x1, dt), N = 48, xs = Math.min(F.start[0], F.tail[0]);
        const sample = (l, x) => { for (let i = 2; i < l.length; i += 2) if (l[i] >= x) { const t = (x - l[i - 2]) / (l[i] - l[i - 2] || 1); return l[i - 1] + (l[i + 1] - l[i - 1]) * fx.clamp(t, 0, 1); } return l[l.length - 1]; };
        const a = [], b = []; for (let i = 0; i < N; i++) { const x = xs + (x1 - xs) * i / (N - 1); a.push(x < F.start[0] ? F.start[1] : sample(up, x)); b.push(x < F.tail[0] ? F.tail[1] + (F.tail[0] - x) * Math.tan(alpha * RAD) : sample(low, x)); }
        wake = {xs, x1, a, b, amp, N};
        lines = [];
        for (let i = 0; i < LINES; i++) {
            const y = (PIVOT.y - (by + 12 + i * (bh - 24) / (LINES - 1))) / cpx, l = F.line(x0, y, x1, dt), n = l.length / 2, p = new Float32Array(n * 3);
            for (let j = 0; j < n; j++) {
                const X = l[j * 2], Y = l[j * 2 + 1], q = (X - xs) / (x1 - xs) * (N - 1); let w = 0;
                if (amp && q > 1) { const m = Math.min(N - 1, Math.floor(q)), d = Math.min(Math.abs(Y - a[m]), Math.abs(Y - b[m])); w = Math.max(0, 1 - d / 0.3) * amp * Math.min(1, (q - 1) / 14) * 16; }
                p[j * 3] = PIVOT.x + X * cpx; p[j * 3 + 1] = PIVOT.y - Y * cpx; p[j * 3 + 2] = w;
            }
            lines.push(p);
        }
        if (withMap) paintMap();
    }
    function paintMap() {
        const w = map.width, h = map.height, im = mg.createImageData(w, h);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const X = (bx + (i + 0.5) / w * bw - PIVOT.x) / cpx, Y = (PIVOT.y - by - (j + 0.5) / h * bh) / cpx; let cp = F.cp(X, Y);
            if (Number.isNaN(cp)) cp = 0;
            if (wake.amp && X > wake.xs) { const m = Math.min(wake.N - 1, Math.floor((X - wake.xs) / (wake.x1 - wake.xs) * (wake.N - 1))); if (Y < wake.a[m] && Y > wake.b[m]) cp = fx.lerp(cp, F.base * Math.exp(-(X - wake.xs) * 0.6), wake.amp); }
            const o = (j * w + i) * 4, k = Math.min(1, Math.abs(cp) ** 0.7 * (cp < 0 ? 0.75 : 1)); // sorma — mavi, təzyiq — qırmızı
            im.data[o] = cp < 0 ? 40 : 235; im.data[o + 1] = cp < 0 ? 150 - 60 * k : 92; im.data[o + 2] = cp < 0 ? 255 : 60; im.data[o + 3] = 225 * k;
        }
        mg.putImageData(im, 0, 0);
    }
    const smooth = (g, i, t, p) => { const w = p[i * 3 + 2]; return p[i * 3 + 1] + (w ? w * Math.sin(i * 0.33 - t * 7 + p[1]) : 0); };
    function smoke(g, t, dt, v) {
        phase += dt * (60 + v * 7) / (bw / STEPS);
        g.lineJoin = "round"; g.lineCap = "round"; g.beginPath();
        for (const p of lines) for (let i = 0; i < p.length / 3; i++) { const y = smooth(g, i, t, p); if (i) g.lineTo(p[i * 3], y); else g.moveTo(p[0], y); }
        g.strokeStyle = "rgba(196,222,236,.13)"; g.lineWidth = 8; g.stroke(); g.strokeStyle = "rgba(210,232,244,.36)"; g.lineWidth = 2; g.stroke();
        g.beginPath();                                               // tüstü topaları: eyni anda buraxılıb, sürəti göstərir
        const s = Math.floor(phase) % 14, f = phase % 1;
        for (const p of lines) for (let i = s - 14; i < p.length / 3 - 4; i += 14) {
            for (let j = 0; j < 4; j++) { const q = i + j; if (q < 0) continue; const X = p[q * 3] + (p[q * 3 + 3] - p[q * 3]) * f, y = smooth(g, q, t, p) + (smooth(g, q + 1, t, p) - smooth(g, q, t, p)) * f; if (j && q > 0) g.lineTo(X, y); else g.moveTo(X, y); }
        }
        g.strokeStyle = "rgba(236,247,252,.85)"; g.lineWidth = 3.6; g.stroke();
    }
    function vortices(g, t, v) {
        const {amp, xs, x1, a, b, N} = wake; if (amp < 0.05) return;
        const P = i => PIVOT.x + (xs + (x1 - xs) * i / (N - 1)) * cpx, Yp = y => PIVOT.y - y * cpx;
        g.fillStyle = `rgba(206,222,232,${0.13 * amp})`; g.beginPath(); for (let i = 0; i < N; i++) g.lineTo(P(i), Yp(a[i])); for (let i = N - 1; i >= 0; i--) g.lineTo(P(i), Yp(b[i])); g.closePath(); g.fill();
        const n = 22;
        for (let i = 0; i < n; i++) {
            const u = (i / n + t * (0.05 + v * 0.0035)) % 1, q = u * (N - 1), m = Math.floor(q), top = i % 2 === 0, A = a[m], B = b[m], gap = (A - B) * cpx;
            const y = Yp(top ? A - (A - B) * (0.24 + 0.1 * Math.sin(i * 2.1)) : B + (A - B) * (0.26 + 0.1 * Math.sin(i * 1.7))) + 7 * u * Math.sin(t * 3 + i), r = Math.min(gap * 0.34, 11 + 34 * u) * (0.8 + 0.2 * Math.sin(i * 5)), dir = top ? 1 : -1;
            if (r < 4) continue;
            g.strokeStyle = `rgba(226,238,245,${amp * 0.62 * Math.sin(Math.PI * Math.min(1, u * 1.05 + 0.08))})`; g.lineWidth = 2;
            g.beginPath(); const p0 = dir * t * 5 + i;
            for (let k = 0; k <= 13; k++) { const th = p0 + dir * k * 0.62, rr = r * (0.12 + 0.88 * k / 13); g.lineTo(P(q) + rr * Math.cos(th), y + rr * 0.85 * Math.sin(th)); }
            g.stroke();
        }
    }
    function fan(g, dt, v) {
        spin += dt * (2 + v * 0.35); const cx = 1113, cy = by + bh / 2;
        g.save(); g.beginPath(); g.rect(1056, by + 6, 114, bh - 12); g.clip();
        for (let i = 0; i < 7; i++) {                                // yandan görünən pərlər
            const a = spin + i * 6.283 / 7, y = Math.cos(a) * (bh / 2 - 14), d = Math.sin(a); if (d < -0.2) continue;
            g.fillStyle = fx.mix("#275d60", "#a9d2cf", fx.clamp(0.25 + d * 0.6, 0, 1)); g.beginPath(); g.moveTo(cx - 10, cy); g.quadraticCurveTo(cx - 34, cy + y * 0.6, cx - 24, cy + y); g.lineTo(cx + 22, cy + y); g.quadraticCurveTo(cx + 22, cy + y * 0.5, cx + 10, cy); g.closePath(); g.fill();
        }
        g.restore();
        const hub = g.createLinearGradient(1080, 0, 1150, 0); hub.addColorStop(0, "#e8b04a"); hub.addColorStop(1, "#8a5a14"); g.fillStyle = hub; g.beginPath(); g.ellipse(cx, cy, 38, 34, 0, 0, 6.283); g.fill();
        g.strokeStyle = "rgba(190,220,220,.5)"; g.lineWidth = 2; for (let y = by + 24; y < by + bh; y += 32) { g.beginPath(); g.moveTo(1052, y); g.lineTo(1174, y); g.stroke(); }
    }
    function protractor(g, alpha, limits) {
        const {x, y} = PIVOT, r = 0.75 * cpx + 38; g.save(); g.strokeStyle = "rgba(6,15,23,.66)"; g.lineWidth = 62; g.beginPath(); g.arc(x, y, r + 20, (limits[0] - 2) * RAD, (limits[1] + 2) * RAD); g.stroke(); g.strokeStyle = "rgba(255,209,102,.8)"; g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, r, limits[0] * RAD, limits[1] * RAD); g.stroke();
        g.font = draw.font(13, 700); g.textAlign = "left"; g.fillStyle = "#ffd166";
        for (let a = limits[0]; a <= limits[1]; a++) { const big = a % 5 === 0, q = a * RAD, l = big ? 10 : 5; g.beginPath(); g.moveTo(x + r * Math.cos(q), y + r * Math.sin(q)); g.lineTo(x + (r + l) * Math.cos(q), y + (r + l) * Math.sin(q)); g.stroke(); if (big) g.fillText(`${a}°`, x + (r + 14) * Math.cos(q), y + (r + 14) * Math.sin(q) + 4); }
        g.fillStyle = "#ffd166"; const q = alpha * RAD; g.beginPath(); g.moveTo(x + (r - 2) * Math.cos(q), y + (r - 2) * Math.sin(q)); g.lineTo(x + (r - 14) * Math.cos(q - 0.03), y + (r - 14) * Math.sin(q - 0.03)); g.lineTo(x + (r - 14) * Math.cos(q + 0.03), y + (r - 14) * Math.sin(q + 0.03)); g.fill(); g.restore();
    }
    /** Qanadın kəsiyi: (x, y) — xordanın dörddə biri, size — xorda px ilə. */
    function wing(g, sec, alpha, x, y, size, hot) {
        g.save(); g.translate(x, y); g.rotate(alpha * RAD);
        const path = () => { g.beginPath(); for (const [X, Y] of sec.outline) g.lineTo(X * size, -Y * size); g.closePath(); }, th = sec.t / 100 * size;
        g.save(); g.translate(3, 7); path(); g.fillStyle = "rgba(0,0,0,.35)"; g.fill(); g.restore();
        const m = g.createLinearGradient(0, -th * 0.7, 0, th * 0.5); m.addColorStop(0, "#fff3dc"); m.addColorStop(0.35, "#f0a63a"); m.addColorStop(1, "#8f5310");
        path(); g.fillStyle = m; g.fill(); g.strokeStyle = hot ? "#fff" : "rgba(60,30,0,.8)"; g.lineWidth = hot ? 2.4 : 1.4; g.stroke();
        g.save(); path(); g.clip(); g.strokeStyle = "rgba(90,50,5,.45)"; g.lineWidth = 1.2; for (const k of [0.02, 0.24, 0.48]) { g.beginPath(); g.moveTo(k * size, -size); g.lineTo(k * size, size); g.stroke(); } g.setLineDash([7, 5]); g.strokeStyle = "rgba(70,35,0,.6)"; g.beginPath(); g.moveTo(-size * 0.25, 0); g.lineTo(size * 0.75, 0); g.stroke(); g.restore();
        g.fillStyle = "#3a434a"; g.beginPath(); g.arc(0, 0, 7, 0, 6.283); g.fill(); g.fillStyle = "#c8d2d8"; g.beginPath(); g.arc(0, 0, 3, 0, 6.283); g.fill();
        g.restore();
    }
    function arrows(g) {
        for (const s of F.surface) {
            const x = PIVOT.x + s.x * cpx, y = PIVOT.y - s.y * cpx, L = Math.min(74, 7 + Math.abs(s.cp) * 20); if (Math.abs(s.cp) < 0.06) continue;
            const ex = x + s.nx * L, ey = y - s.ny * L; if (s.cp < 0) draw.arrow(g, x, y, ex, ey, s.dead ? "#a9b7c4" : "#6cc0ff", 2); else draw.arrow(g, ex, ey, x, y, "#ff8a6b", 2);
        }
    }
    return {
        background: g => g.drawImage(back, 0, 0, W, H), compute, smoke, vortices, fan, protractor, wing, arrows,
        map: g => { g.imageSmoothingEnabled = true; g.drawImage(map, bx, by, bw, bh); },
        clip(g) { g.beginPath(); g.rect(bx, by, bw, bh); g.clip(); },
        glass(g) { g.strokeStyle = "#0f3538"; g.lineWidth = 6; g.strokeRect(bx, by, bw, bh); const s = g.createLinearGradient(bx, by, bx + 420, by + 300); s.addColorStop(0, "rgba(255,255,255,.1)"); s.addColorStop(0.5, "rgba(255,255,255,0)"); g.fillStyle = s; g.fillRect(bx, by, bw, bh); },
        get flow() { return F; }, get cpx() { return cpx; },
    };
}
