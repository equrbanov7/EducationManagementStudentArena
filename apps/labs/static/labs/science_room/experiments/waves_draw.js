// Dalğa optikasının rəsmləri: optik masa (yuxarıdan), lazer, yarıqlı lövhə, dalğa sahəsi
// (əvvəlcədən hesablanan faza kadrları), ekran, ekranın öndən görünüşü, intensivlik əyrisi, kaliper.
import {HALF, amplitude, sinc} from "./waves_model.js";

export const G = {
    PX: 300, PXM: 163, CY: 385, MM: 9, TOP: 385 - HALF * 9, H: HALF * 18,
    FACE: {x: 850, w: 140}, CURVE: {x: 1000, w: 126}, JAW: {x: 1132, w: 58}, INSET: {x: 26, y: 512, w: 236, h: 178, s: 300},
};
export const screenX = L => G.PX + L * G.PXM;
export const yOf = mm => G.CY - mm * G.MM;

export function createDraw(kit) {
    const {draw, fx} = kit;
    const FR = 16, fw = 250, fh = 262;            // yarım ölçülü dalğa kadrları
    let frames = [], bench = null, face = null, dots = null;
    const layer = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
    const bright = nm => fx.mix(fx.wavelengthToHex(nm), "#ffffff", nm < 440 ? 0.28 : 0.12);

    /** Optik masa: qara anodlaşdırılmış lövhə, M6 deşikləri, işıq düşən kənar. */
    function drawBench(g, W, H) {
        if (!bench) {
            bench = layer(W, H);
            const b = bench.getContext("2d");
            const bg = b.createRadialGradient(540, 330, 60, 600, 380, 820);
            bg.addColorStop(0, "#1d2731"); bg.addColorStop(0.55, "#121a22"); bg.addColorStop(1, "#090d12");
            b.fillStyle = bg; b.fillRect(0, 0, W, H);
            for (let y = 25; y < H; y += 40) for (let x = 20; x < W; x += 40) {
                b.fillStyle = "rgba(0,0,0,.55)"; b.beginPath(); b.arc(x, y, 3.6, 0, 6.283); b.fill();
                b.strokeStyle = "rgba(170,195,215,.13)"; b.lineWidth = 1; b.beginPath(); b.arc(x, y + 0.6, 3.8, 0.2, 2.9); b.stroke();
            }
            // optik rels: lazer → ekran
            const r = b.createLinearGradient(0, 672, 0, 696);
            r.addColorStop(0, "#5b6875"); r.addColorStop(0.3, "#9aa8b5"); r.addColorStop(1, "#2a333c");
            b.fillStyle = "rgba(0,0,0,.4)"; b.fillRect(290, 680, 540, 22);
            b.fillStyle = r; draw.roundRect(b, 288, 672, 540, 22, 4); b.fill();
            b.font = draw.font(13, 700); b.textAlign = "center";
            for (let i = 0; i <= 30; i++) {
                const x = G.PX + i * 0.1 * G.PXM, big = i % 5 === 0;
                b.strokeStyle = "rgba(10,16,22,.85)"; b.lineWidth = big ? 1.6 : 1; b.beginPath(); b.moveTo(x, 673); b.lineTo(x, big ? 684 : 679); b.stroke();
                if (big) { b.fillStyle = "#c4d0da"; b.fillText(String(i / 10).replace(".", ",") + (i === 30 ? " m" : ""), x, 711); }
            }
        }
        g.drawImage(bench, 0, 0, W, H);
    }

    function laser(g, nm, on, unknown) {
        const y = G.CY, col = bright(nm);
        g.fillStyle = "rgba(0,0,0,.45)"; draw.roundRect(g, 34, y - 34, 178, 82, 12); g.fill();
        const b = g.createLinearGradient(0, y - 40, 0, y + 40);
        b.addColorStop(0, "#6b7885"); b.addColorStop(0.18, "#c5d0d9"); b.addColorStop(0.36, "#75838f"); b.addColorStop(1, "#28313a");
        g.fillStyle = b; draw.roundRect(g, 30, y - 40, 176, 80, 9); g.fill();
        g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 1; g.stroke();
        g.fillStyle = "rgba(9,14,19,.45)"; for (let i = 0; i < 6; i++) g.fillRect(40 + i * 8, y - 28, 3, 56);
        g.fillStyle = "#1a222a"; draw.roundRect(g, 206, y - 13, 20, 26, 3); g.fill();
        g.fillStyle = "#101820"; draw.roundRect(g, 94, y - 22, 98, 44, 5); g.fill();
        g.font = draw.font(18, 800); g.textAlign = "center"; g.fillStyle = col;
        g.fillText(unknown ? "λ = ?" : on, 143, y + 6);
        g.fillStyle = "#4ade80"; g.beginPath(); g.arc(196, y - 30, 3.2, 0, 6.283); g.fill();
    }

    function beam(g, nm, power, t) {
        const col = bright(nm), y = G.CY, x0 = 226, x1 = G.PX - 6;
        g.save(); g.globalCompositeOperation = "lighter";
        const gr = g.createLinearGradient(0, y - 20, 0, y + 20);
        gr.addColorStop(0, fx.rgba(col, 0)); gr.addColorStop(0.5, fx.rgba(col, 0.6 * power)); gr.addColorStop(1, fx.rgba(col, 0));
        g.fillStyle = gr; g.fillRect(x0, y - 20, x1 - x0, 40);
        g.fillStyle = fx.rgba(fx.mix(col, "#ffffff", 0.55), 0.9 * power); g.fillRect(x0, y - 3, x1 - x0, 6);
        g.strokeStyle = fx.rgba("#ffffff", 0.35 * power); g.lineWidth = 2;
        for (let x = x0 + ((t * 38) % 13); x < x1; x += 13) { g.beginPath(); g.moveTo(x, y - 13); g.lineTo(x, y + 13); g.stroke(); }
        g.restore();
    }

    /** Dalğa sahəsinin 16 faza kadrı. Parlaqlıq — düsturla tam eyni bucaq paylanması, dalğa addımı böyüdülüb. */
    function buildField(o, nm) {
        const {N, d, a, detect} = o;
        const col = fx.hexToRgb(bright(nm));
        const uMax = 40, nu = 8000, du = uMax / nu;           // u = q = x/(λL), 1/mm
        const pre = new Float64Array(nu + 1);
        for (let i = 0; i < nu; i++) { const u = (i + 0.5) * du; const v = detect ? sinc(Math.PI * a * u) : amplitude(N, d, a, u); pre[i + 1] = pre[i] + v * v; }
        const toQ = (G.PXM / G.MM) * 1e3 / nm;                 // (y px / x px) → q
        const lamPx = 9 + (nm - 400) / 300 * 7, k = 6.2832 / lamPx;
        const gap = 13, near = Math.min(N, 5);
        const amp = new Float32Array(fw * fh), ph = new Float32Array(fw * fh);
        for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
            const x = i * 2 + 1, y = Math.abs((j + 0.5) * 2 - fh), idx = j * fw + i;
            const q = y / x * toQ, hw = 1.2 / x * toQ;
            const i0 = Math.max(0, Math.min(nu, Math.round((q - hw) / du))), i1 = Math.max(0, Math.min(nu, Math.round((q + hw) / du)));
            const I = i1 > i0 ? (pre[i1] - pre[i0]) / (i1 - i0) : 0;
            const neg = !detect && q < uMax && amplitude(N, d, a, q) < 0;
            const w = Math.min(1, Math.max(0, (x - 16) / 90));          // yarıq yanında ayrı-ayrı dalğacıqlar
            const r = Math.hypot(x, y);
            let re = Math.sqrt(I) * Math.cos(k * r + (neg ? Math.PI : 0)) * w, im = Math.sqrt(I) * Math.sin(k * r + (neg ? Math.PI : 0)) * w;
            if (w < 1) {
                const sy = (j + 0.5) * 2 - fh;
                for (let s = 0; s < near; s++) {
                    const rr = Math.hypot(x, sy - (s - (near - 1) / 2) * gap), c = (1 - w) * Math.exp(-rr / 48) * 1.1 / Math.sqrt(near);
                    re += c * Math.cos(k * rr); im += c * Math.sin(k * rr);
                }
            }
            amp[idx] = Math.pow(Math.min(1, Math.hypot(re, im)), 0.72) * (0.55 + 0.45 * Math.exp(-r / 420));
            ph[idx] = Math.atan2(im, re);
        }
        if (!frames.length) for (let f = 0; f < FR; f++) frames.push(layer(fw, fh));
        const img = new ImageData(fw, fh), px = img.data;
        for (let f = 0; f < FR; f++) {
            const t = (f / FR) * 6.2832;
            for (let n = 0, p = 0; n < amp.length; n++, p += 4) {
                const c = 0.5 + 0.5 * Math.cos(ph[n] - t), v = c * c;
                px[p] = col[0] + (255 - col[0]) * v * 0.35; px[p + 1] = col[1] + (255 - col[1]) * v * 0.35; px[p + 2] = col[2] + (255 - col[2]) * v * 0.35;
                px[p + 3] = 235 * amp[n] * (0.2 + 0.8 * v);
            }
            frames[f].getContext("2d").putImageData(img, 0, 0);
        }
    }
    function field(g, L, t, alpha) {
        if (!frames.length) return;
        const w = L * G.PXM, f = Math.floor(t * 18) % FR;
        g.save(); g.globalAlpha = alpha; g.beginPath(); g.rect(G.PX + 2, G.TOP, w - 6, G.H); g.clip();
        g.drawImage(frames[f], G.PX, G.TOP, fw * 2, fh * 2);
        g.restore();
    }

    /** Yarıqlı lövhə yuxarıdan: tutacaq + deşiklər (miqyassız). */
    function plate(g, N, detect, flash) {
        const x = G.PX, near = Math.min(N, 5), gap = 13;
        g.fillStyle = "rgba(0,0,0,.4)"; draw.roundRect(g, x - 16, 262, 34, 256, 6); g.fill();
        const b = g.createLinearGradient(x - 16, 0, x + 8, 0);
        b.addColorStop(0, "#3b4753"); b.addColorStop(0.4, "#8d9ba8"); b.addColorStop(1, "#2b343d");
        g.fillStyle = b; draw.roundRect(g, x - 16, 256, 24, 80, 5); g.fill(); draw.roundRect(g, x - 16, 434, 24, 80, 5); g.fill();
        g.fillStyle = "#c9b27a"; g.fillRect(x - 5, 330, 5, 110);
        g.fillStyle = "#0b1015";
        for (let s = 0; s < near; s++) g.fillRect(x - 6, G.CY + (s - (near - 1) / 2) * gap - 2.5, 7, 5);
        if (!detect) return;
        for (let s = 0; s < near; s++) {
            const yy = G.CY + (s - (near - 1) / 2) * gap, on = flash.t > 0 && flash.i === s;
            g.strokeStyle = on ? "#fecaca" : "rgba(248,113,113,.75)"; g.lineWidth = on ? 4 : 2;
            g.beginPath(); g.arc(x + 10, yy, 5, 0, 6.283); g.stroke();
        }
        g.strokeStyle = "#f87171"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 8, G.CY + gap * near / 2 + 2); g.lineTo(x - 26, 462); g.lineTo(x - 60, 462); g.stroke();
        draw.tag(g, "Detektor: hansı yarıq?", x - 134, 462, {bg: "#7f1d1d", color: "#fee2e2", border: "rgba(255,255,255,.2)"});
    }

    /** Lövhənin böyüdülmüş görünüşü (300 px = 1 mm) — sağdakı yarıq tutulub çəkilir. */
    function inset(g, o, {hovered, active}) {
        const {x, y, w, h, s} = G.INSET;
        g.fillStyle = "rgba(13,20,27,.94)"; draw.roundRect(g, x, y, w, h, 12); g.fill();
        g.strokeStyle = "rgba(160,185,205,.28)"; g.lineWidth = 1.2; g.stroke();
        g.font = draw.font(13, 700); g.fillStyle = "#cbd5e1"; g.textAlign = "left"; g.fillText("Yarıqlar (böyüdülmüş)", x + 14, y + 22);
        const cx = x + w / 2, py = y + 34, ph = 78;
        const br = g.createLinearGradient(x, py, x + w, py + ph); br.addColorStop(0, "#8e7c4d"); br.addColorStop(0.5, "#d6c48e"); br.addColorStop(1, "#7a693d");
        g.fillStyle = br; g.fillRect(x + 12, py, w - 24, ph);
        g.save(); g.beginPath(); g.rect(x + 12, py, w - 24, ph); g.clip();
        const col = bright(o.nm);
        for (let i = 0; i < o.N; i++) {
            const sx = cx + (i - (o.N - 1) / 2) * o.d * s, ww = Math.max(2, o.a * s);
            if (sx < x - 40 || sx > x + w + 40) continue;
            g.fillStyle = "#0a0f14"; g.fillRect(sx - ww / 2 - 1, py + 7, ww + 2, ph - 14);
            g.fillStyle = fx.rgba(col, 0.9); g.fillRect(sx - ww / 2, py + 8, ww, ph - 16);
        }
        g.restore();
        const by = py + ph + 14;
        g.font = draw.font(13, 700); g.textAlign = "center"; g.strokeStyle = "#93c5fd"; g.lineWidth = 1.6;
        if (o.N > 1) {
            const off = o.N % 2 ? 0 : -o.d * s / 2, xa = cx + off, xb = xa + o.d * s;
            g.beginPath(); g.moveTo(xa, by - 5); g.lineTo(xa, by + 5); g.moveTo(xa, by); g.lineTo(xb, by); g.moveTo(xb, by - 5); g.lineTo(xb, by + 5); g.stroke();
            g.fillStyle = hovered || active ? "#60a5fa" : "#3b82f6"; g.beginPath(); g.arc(xb, by, active ? 9 : 7.5, 0, 6.283); g.fill();
            g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
        }
        g.fillStyle = "#e2e8f0";
        g.fillText(o.N > 1 ? `d = ${kit.fmt(o.d, 2)} mm    a = ${kit.fmt(o.a, 2)} mm` : `a = ${kit.fmt(o.a, 2)} mm`, cx, y + h - 26);
        g.fillStyle = "#94a3b8"; g.fillText(o.N > 1 ? `N = ${o.N} yarıq` : "tək yarıq", cx, y + h - 8);
    }
    const insetHandle = o => ({x: G.INSET.x + G.INSET.w / 2 + (o.N % 2 ? o.d : o.d / 2) * G.INSET.s, y: G.INSET.y + 126});

    /** Ekranın öndən görünüşü üçün rəngli zolaqlar (lines: [{nm, p: Float32Array}]). */
    function buildFace(lines) {
        const n = lines[0].p.length;
        face ??= {img: layer(G.FACE.w, n), col: null};
        const g = face.img.getContext("2d"), im = g.createImageData(G.FACE.w, n), px = im.data;
        const cols = lines.map(l => fx.hexToRgb(bright(l.nm)));
        for (let j = 0; j < n; j++) {
            let r = 10, gg = 12, b = 15;
            lines.forEach((l, i) => { const v = Math.pow(l.p[n - 1 - j], 0.55) * (lines.length > 1 ? 0.75 : 1); r += cols[i][0] * v; gg += cols[i][1] * v; b += cols[i][2] * v; });
            const hot = Math.max(0, Math.max(...lines.map(l => l.p[n - 1 - j])) - 0.55) * 1.1;
            for (let i = 0; i < G.FACE.w; i++) {
                const u = (i / G.FACE.w - 0.5) * 2, m = Math.exp(-u * u * 1.7), p = (j * G.FACE.w + i) * 4;
                px[p] = Math.min(255, r * m + 110 * hot * m * m); px[p + 1] = Math.min(255, gg * m + 110 * hot * m * m); px[p + 2] = Math.min(255, b * m + 110 * hot * m * m); px[p + 3] = 255;
            }
        }
        g.putImageData(im, 0, 0);
    }
    function clearDots() { dots ??= layer(G.FACE.w * 2, G.H * 2); const g = dots.getContext("2d"); g.fillStyle = "#07090c"; g.fillRect(0, 0, dots.width, dots.height); }
    function dot(xmm, h, nm) {
        if (!dots) clearDots();
        const g = dots.getContext("2d"), y = (HALF - xmm) * G.MM * 2, x = h * G.FACE.w * 2;
        g.fillStyle = fx.rgba(bright(nm), 0.35); g.beginPath(); g.arc(x, y, 5, 0, 6.283); g.fill();
        g.fillStyle = fx.mix(bright(nm), "#ffffff", 0.45); g.beginPath(); g.arc(x, y, 2.3, 0, 6.283); g.fill();
    }

    function screen(g, L, {hovered, active}) {
        const x = screenX(L);
        g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(x + 6, G.TOP - 8, 12, G.H + 26);
        const b = g.createLinearGradient(x - 2, 0, x + 12, 0); b.addColorStop(0, "#f1f5f9"); b.addColorStop(0.35, "#aab6c1"); b.addColorStop(1, "#3c4852");
        g.fillStyle = b; draw.roundRect(g, x - 2, G.TOP - 10, 13, G.H + 24, 3); g.fill();
        if (face) g.drawImage(face.img, G.FACE.w / 2 - 2, 0, 4, face.img.height, x - 4, G.TOP, 5, G.H);
        // araba: relsdə sürüşür
        g.fillStyle = "rgba(0,0,0,.4)"; draw.roundRect(g, x - 28, 662, 68, 34, 7); g.fill();
        const c = g.createLinearGradient(0, 656, 0, 692); c.addColorStop(0, active || hovered ? "#60a5fa" : "#3b82f6"); c.addColorStop(1, "#1e40af");
        g.fillStyle = c; draw.roundRect(g, x - 32, 656, 68, 34, 7); g.fill();
        g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 2;
        for (const dx of [-6, 1, 8]) { g.beginPath(); g.moveTo(x + dx, 665); g.lineTo(x + dx, 681); g.stroke(); }
        draw.tag(g, `L = ${kit.fmt(L, 2)} m`, x - 72, 648, {bg: "rgba(15,23,42,.92)", color: "#e2e8f0", border: "rgba(148,163,184,.4)"});
        g.strokeStyle = "rgba(148,163,184,.16)"; g.setLineDash([4, 6]); g.lineWidth = 1;
        for (const yy of [G.TOP, G.TOP + G.H]) { g.beginPath(); g.moveTo(x + 14, yy); g.lineTo(G.FACE.x - 4, yy); g.stroke(); }
        g.setLineDash([]);
    }

    /** Sağ panel: ekran öndən, intensivlik / foton histoqramı. curve — 0…1 massiv, bins — sayğaclar. */
    function facePanel(g, {photon, curve, bins, count, nm}) {
        const F = G.FACE, C = G.CURVE;
        g.fillStyle = "#04070a"; draw.roundRect(g, F.x - 6, G.TOP - 6, F.w + 12, G.H + 12, 6); g.fill();
        g.strokeStyle = "rgba(170,195,215,.35)"; g.lineWidth = 1.2; g.stroke();
        if (photon) { if (dots) g.drawImage(dots, F.x, G.TOP, F.w, G.H); } else if (face) g.drawImage(face.img, F.x, G.TOP, F.w, G.H);
        g.fillStyle = "rgba(6,10,14,.8)"; g.fillRect(C.x, G.TOP - 6, C.w, G.H + 12);
        g.strokeStyle = "rgba(148,163,184,.22)"; g.lineWidth = 1;
        g.font = draw.font(13, 600); g.textAlign = "right";
        for (let mm = -20; mm <= 20; mm += 10) {
            const y = yOf(mm); g.beginPath(); g.moveTo(C.x, y); g.lineTo(C.x + C.w, y); g.stroke();
            g.fillStyle = "#94a3b8"; g.fillText(String(mm).replace("-", "−"), C.x + C.w - 4, y - 4);
        }
        const col = bright(nm), n = curve.length;
        if (photon && count > 0) {
            const max = Math.max(3, ...bins), bh = G.H / bins.length;
            g.fillStyle = fx.rgba(col, 0.6);
            bins.forEach((v, i) => { if (v) g.fillRect(C.x, G.TOP + G.H - (i + 1) * bh + 0.4, (v / max) * (C.w - 26), bh - 0.8); });
        }
        g.beginPath();
        for (let i = 0; i < n; i++) { const y = G.TOP + G.H - (i + 0.5) * G.H / n, x = C.x + curve[i] * (C.w - 26); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
        if (!photon) { g.save(); g.lineTo(C.x, G.TOP); g.lineTo(C.x, G.TOP + G.H); g.closePath(); g.fillStyle = fx.rgba(col, 0.24); g.fill(); g.restore(); g.beginPath(); for (let i = 0; i < n; i++) { const y = G.TOP + G.H - (i + 0.5) * G.H / n, x = C.x + curve[i] * (C.w - 26); if (i) g.lineTo(x, y); else g.moveTo(x, y); } }
        g.strokeStyle = photon ? "rgba(226,232,240,.5)" : fx.mix(col, "#ffffff", 0.35); g.lineWidth = photon ? 1.3 : 2; g.stroke();
        g.font = draw.font(13, 700); g.textAlign = "center"; g.fillStyle = "#cbd5e1";
        g.fillText("Ekran (öndən)", F.x + F.w / 2, G.TOP - 16); g.fillText(photon ? "Foton sayı" : "İntensivlik", C.x + C.w / 2 - 6, G.TOP - 16);
    }

    function jaw(g, mm, up, {hovered, active}) {
        const y = yOf(mm), J = G.JAW;
        g.strokeStyle = "rgba(0,0,0,.6)"; g.lineWidth = 3.4; g.beginPath(); g.moveTo(G.FACE.x - 6, y); g.lineTo(J.x + 6, y); g.stroke();
        g.strokeStyle = "#f8fafc"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(G.FACE.x - 6, y); g.lineTo(J.x + 6, y); g.stroke();
        const y0 = up ? y - 34 : y, b = g.createLinearGradient(0, y0, 0, y0 + 34);
        b.addColorStop(0, hovered || active ? "#fde68a" : "#e2e8f0"); b.addColorStop(1, hovered || active ? "#d97706" : "#7c8a97");
        g.fillStyle = b; draw.roundRect(g, J.x, y0, J.w, 34, up ? [8, 8, 0, 8] : [0, 8, 8, 8]); g.fill();
        g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 1; g.stroke();
        g.font = draw.font(13, 800); g.textAlign = "center"; g.fillStyle = "#0f172a"; g.fillText(kit.fmt(mm, 1).replace("-", "−"), J.x + J.w / 2, y0 + 22);
    }
    function caliper(g, hi, lo) {
        const x = G.JAW.x + G.JAW.w - 9;
        g.fillStyle = "rgba(148,163,184,.35)"; g.fillRect(x, yOf(hi), 4, Math.max(0, yOf(lo) - yOf(hi)));
        draw.lcd(g, G.FACE.x, 666, 140, 30, `${kit.fmt(hi - lo, 2)} mm`);
    }
    /** Tək fotonun uçan dalğa paketi. */
    function packet(g, r, L, nm, a) {
        const max = L * G.PXM; if (r > max) return;
        g.save(); g.beginPath(); g.rect(G.PX + 4, G.TOP, max - 8, G.H); g.clip(); g.globalCompositeOperation = "lighter";
        for (let i = 0; i < 4; i++) { g.strokeStyle = fx.rgba(bright(nm), a * (0.75 - i * 0.17)); g.lineWidth = 4 - i * 0.6; g.beginPath(); g.arc(G.PX, G.CY, Math.max(1, r - i * 9), -0.62, 0.62); g.stroke(); }
        g.restore();
    }
    return {drawBench, laser, beam, buildField, field, plate, inset, insetHandle, buildFace, clearDots, dot, screen, facePanel, jaw, caliper, packet, bright};
}
