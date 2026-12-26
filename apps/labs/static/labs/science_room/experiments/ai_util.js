// «Süni intellekt» otağının ortaq köməkçiləri: toxumlu təsadüfilik (model faylları üçün, DOM yoxdur)
// və səhnələrin ortaq rəsmi (tünd laboratoriya fonu, kart, koordinat müstəvisi, aşağı ayırdetməli rəng sahəsi).

/** Toxumlu generator (mulberry32): eyni toxum → eyni ardıcıllıq. */
export function mulberry(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** Standart normal ədəd (Boks–Müller). */
export function gauss(rng) {
    const u = Math.max(1e-12, rng()), v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ── səhnə ────────────────────────────────────────────────────────────────
export const INK = {bg0: "#0b1226", bg1: "#141d3a", card: "rgba(20,30,58,.92)", line: "rgba(148,170,220,.22)", text: "#e6ecff", dim: "#9fb0d8", accent: "#7dd3fc", ok: "#6ee7b7", warn: "#fbbf24", bad: "#fb7185"};
export const PALETTE = ["#38bdf8", "#fb923c", "#a78bfa", "#34d399", "#f472b6", "#facc15", "#f87171", "#2dd4bf"];
export const CLASS = ["#fb923c", "#38bdf8"];                         // iki sinif: narıncı və mavi

export function hexRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

/** Otağın fonu: tünd gradient, incə tor və yavaş üzən «məlumat» nöqtələri. */
export function backdrop(g, W, H, t = 0) {
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, INK.bg0); gr.addColorStop(1, INK.bg1);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(125,211,252,.05)"; g.lineWidth = 1; g.beginPath();
    for (let x = 0; x <= W; x += 40) { g.moveTo(x, 0); g.lineTo(x, H); }
    for (let y = 0; y <= H; y += 40) { g.moveTo(0, y); g.lineTo(W, y); }
    g.stroke();
    for (let i = 0; i < 26; i++) {
        const x = (i * 197 + t * (6 + (i % 5) * 3)) % W, y = (i * 113 + Math.sin(t * 0.4 + i) * 14 + 40) % H;
        g.fillStyle = `rgba(125,211,252,${0.08 + 0.07 * Math.sin(t * 1.3 + i * 2)})`;
        g.beginPath(); g.arc(x, y, 2 + (i % 3), 0, 6.283); g.fill();
    }
}

/** Başlıqlı kart (səhnənin sağ tərəfindəki bloklar). */
export function card(g, x, y, w, h, title) {
    g.fillStyle = INK.card; g.beginPath(); g.roundRect(x, y, w, h, 14); g.fill();
    g.strokeStyle = INK.line; g.lineWidth = 1.5; g.stroke();
    if (title) { g.font = "700 16px system-ui, sans-serif"; g.fillStyle = INK.dim; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillText(title, x + 16, y + 26); }
}

/** Koordinat müstəvisi: məlumat koordinatı ↔ səhnə pikseli. dom = [x0, x1, y0, y1]. */
export function makePlot(rect, dom) {
    const [x0, x1, y0, y1] = dom;
    return {
        ...rect, dom,
        px: x => rect.x + ((x - x0) / (x1 - x0)) * rect.w,
        py: y => rect.y + rect.h - ((y - y0) / (y1 - y0)) * rect.h,
        dx: px => x0 + ((px - rect.x) / rect.w) * (x1 - x0),
        dy: py => y0 + ((rect.y + rect.h - py) / rect.h) * (y1 - y0),
        has: p => p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h,
    };
}

/** Müstəvinin çərçivəsi, toru və ox adları. */
export function plotFrame(g, P, {xlabel = "", ylabel = "", ticks = 5, fmt = v => String(v)} = {}) {
    const [x0, x1, y0, y1] = P.dom;
    g.strokeStyle = "rgba(255,255,255,.10)"; g.lineWidth = 1; g.beginPath();
    for (let i = 1; i < ticks; i++) {
        const x = P.x + (P.w * i) / ticks, y = P.y + (P.h * i) / ticks;
        g.moveTo(x, P.y); g.lineTo(x, P.y + P.h); g.moveTo(P.x, y); g.lineTo(P.x + P.w, y);
    }
    g.stroke();
    g.strokeStyle = "rgba(190,205,240,.55)"; g.lineWidth = 2; g.beginPath(); g.roundRect(P.x, P.y, P.w, P.h, 6); g.stroke();
    g.font = "600 14px system-ui, sans-serif"; g.fillStyle = INK.dim; g.textBaseline = "alphabetic";
    for (let i = 0; i <= ticks; i += ticks) {
        g.textAlign = i ? "right" : "left";
        g.fillText(fmt(x0 + ((x1 - x0) * i) / ticks), P.x + (P.w * i) / ticks + (i ? -6 : 6), P.y + P.h - 8);
    }
    g.textAlign = "left"; g.fillText(fmt(y1), P.x + 6, P.y + 18);
    g.font = "700 15px system-ui, sans-serif"; g.fillStyle = INK.text;
    if (xlabel) { g.textAlign = "center"; g.fillText(xlabel, P.x + P.w / 2, P.y + P.h + 22); }
    if (ylabel) { g.save(); g.translate(P.x - 10, P.y + P.h / 2); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.fillText(ylabel, 0, 0); g.restore(); }
}

/**
 * Aşağı ayırdetməli rəng sahəsi (qərar səthi): n×n piksellik gizli kətan, səhnəyə hamarlanıb böyüdülür.
 * paint(fn): fn(u, v, out) → out[0..3] = r, g, b, a (0…255); u, v ∈ (0, 1), v yuxarıdan aşağı.
 */
export function createField(n = 48) {
    const canvas = document.createElement("canvas");
    canvas.width = n; canvas.height = n;
    const g = canvas.getContext("2d"), img = g?.createImageData?.(n, n), out = [0, 0, 0, 0];
    return {
        n, canvas, ready: !!img?.data,
        paint(fn) {
            if (!img?.data) return;
            const d = img.data;
            for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++, q += 4) {
                fn((i + 0.5) / n, (j + 0.5) / n, out);
                d[q] = out[0]; d[q + 1] = out[1]; d[q + 2] = out[2]; d[q + 3] = out[3];
            }
            g.putImageData(img, 0, 0);
        },
        draw(G, P, alpha = 1) {
            if (!img?.data) return;
            G.save(); G.beginPath(); G.roundRect(P.x, P.y, P.w, P.h, 6); G.clip();
            G.globalAlpha = alpha; G.imageSmoothingEnabled = true;
            G.drawImage(canvas, P.x, P.y, P.w, P.h);
            G.restore();
        },
    };
}

/** Kətanda kiçik xətt qrafiki (itki əyrisi, dirsək): series = [{pts: [[x, y]…], color, dots}]. */
export function miniChart(g, x, y, w, h, series, {ymin = 0, ymax, xmin, xmax, fmt = v => String(v), mark} = {}) {
    const all = series.flatMap(s => s.pts);
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]).filter(Number.isFinite);
    const X0 = xmin ?? (xs.length ? Math.min(...xs) : 0), X1 = Math.max(X0 + 1e-9, xmax ?? (xs.length ? Math.max(...xs) : 1));
    const Y1 = Math.max(ymin + 1e-9, ymax ?? (ys.length ? Math.max(...ys) * 1.08 : 1));
    const fx = v => x + ((v - X0) / (X1 - X0)) * w, fy = v => y + h - ((clamp(v, ymin, Y1) - ymin) / (Y1 - ymin)) * h;
    g.strokeStyle = "rgba(255,255,255,.09)"; g.lineWidth = 1; g.beginPath();
    for (let i = 0; i <= 2; i++) { g.moveTo(x, y + (h * i) / 2); g.lineTo(x + w, y + (h * i) / 2); }
    g.stroke();
    g.font = "600 13px system-ui, sans-serif"; g.fillStyle = INK.dim; g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.fillText(fmt(Y1), x + 4, y + 13); g.fillText(fmt(ymin), x + 4, y + h - 4);
    if (mark != null) { g.strokeStyle = "rgba(251,191,36,.7)"; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(fx(mark), y); g.lineTo(fx(mark), y + h); g.stroke(); g.setLineDash([]); }
    for (const s of series) {
        if (!s.pts.length) continue;
        g.strokeStyle = s.color; g.fillStyle = s.color; g.lineWidth = 2.5; g.lineJoin = "round"; g.beginPath();
        s.pts.forEach((p, i) => { const py = Number.isFinite(p[1]) ? fy(p[1]) : y; if (i) g.lineTo(fx(p[0]), py); else g.moveTo(fx(p[0]), py); });
        g.stroke();
        if (s.dots) for (const p of s.pts) { g.beginPath(); g.arc(fx(p[0]), Number.isFinite(p[1]) ? fy(p[1]) : y, 4.5, 0, 6.283); g.fill(); }
    }
    return {fx, fy};
}
