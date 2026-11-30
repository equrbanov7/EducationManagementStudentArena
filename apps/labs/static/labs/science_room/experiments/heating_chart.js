// Fizika · İstilik və hal dəyişməsi — qızma əyrisi qrafiki (yerli komponent; kit qrafikində plato
// zolaqları, A/B nişanları və kliklə nişan qoymaq yoxdur). Görünüş kit qrafiki ilə eynidir (.lab-chart).
// setRuns([{label, color, pts:[[x,y],…], faded}]) · setBands([{x1,x2,label,color}]) · setMarks([{x,label}])

export function createCurveChart({title, xLabel, yLabel, height = 210, minX = 60, onPick, fmt}) {
    const box = document.createElement("figure");
    box.className = "lab-chart";
    const cap = document.createElement("figcaption");
    cap.textContent = title;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", title);
    box.append(cap, canvas);
    let runs = [], bands = [], marks = [], pending = false, view = null;
    const L = 46, R = 12, T = 16, B = 30;
    const ro = new ResizeObserver(() => schedule());
    ro.observe(box);
    function schedule() { if (!pending) { pending = true; requestAnimationFrame(draw); } }
    const niceStep = span => { const raw = span / 5, p = Math.pow(10, Math.floor(Math.log10(raw))), k = raw / p; return (k < 1.5 ? 1 : k < 3.5 ? 2 : k < 7.5 ? 5 : 10) * p; };
    const num = v => (fmt ? fmt(Math.round(v * 100) / 100) : String(v));

    function bounds() {
        let xmax = minX, ymin = 0, ymax = 40;
        for (const r of runs) for (const p of r.pts) { if (p[0] > xmax) xmax = p[0]; if (p[1] < ymin) ymin = p[1]; if (p[1] > ymax) ymax = p[1]; }
        const ys = niceStep(ymax - ymin + 1), xs = niceStep(xmax * 1.02);
        return {xmin: 0, xmax: Math.ceil(xmax * 1.02 / xs) * xs, ymin: Math.floor((ymin - 0.5) / ys) * ys, ymax: Math.ceil((ymax + 1) / ys) * ys, xs, ys};
    }

    function draw() {
        pending = false;
        if (!box.isConnected) return;
        const w = canvas.clientWidth || 300, h = height;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== h * dpr) { canvas.width = Math.round(w * dpr); canvas.height = h * dpr; canvas.style.height = h + "px"; }
        const g = canvas.getContext("2d");
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        const b = bounds();
        const X = v => L + ((v - b.xmin) / (b.xmax - b.xmin)) * (w - L - R);
        const Y = v => h - B - ((v - b.ymin) / (b.ymax - b.ymin)) * (h - T - B);
        view = {X, Y, b, w};
        g.font = "600 10px system-ui, sans-serif"; g.lineWidth = 1;
        for (let v = b.ymin; v <= b.ymax + 1e-6; v += b.ys) {
            g.strokeStyle = Math.abs(v) < 1e-9 ? "#cbd5e1" : "#e9eef4"; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke();
            g.fillStyle = "#64748b"; g.textAlign = "right"; g.fillText(num(v), L - 5, Y(v) + 3);
        }
        for (let v = b.xmin; v <= b.xmax + 1e-6; v += b.xs) {
            g.strokeStyle = "#eef2f6"; g.beginPath(); g.moveTo(X(v), T); g.lineTo(X(v), h - B); g.stroke();
            g.fillStyle = "#64748b"; g.textAlign = "center"; g.fillText(num(v), X(v), h - B + 13);
        }
        for (const band of bands) {                                           // plato zolaqları
            const x1 = Math.max(L, X(band.x1)), x2 = Math.min(w - R, X(band.x2));
            if (x2 - x1 < 2) continue;
            g.fillStyle = band.color + "22"; g.fillRect(x1, T, x2 - x1, h - T - B);
            g.fillStyle = band.color; g.fillRect(x1, T, x2 - x1, 2.5);
            g.font = "700 10px system-ui, sans-serif"; g.textAlign = "center";
            const tw = g.measureText(band.label).width;
            if (x2 - x1 > tw + 6) g.fillText(band.label, (x1 + x2) / 2, T + 14);
            else { g.save(); g.translate((x1 + x2) / 2 + 3, T + 8); g.rotate(Math.PI / 2); g.textAlign = "left"; g.fillText(band.label, 0, 0); g.restore(); }
        }
        g.strokeStyle = "#94a3b8"; g.beginPath(); g.moveTo(L, T); g.lineTo(L, h - B); g.lineTo(w - R, h - B); g.stroke();
        g.fillStyle = "#475569"; g.font = "700 10px system-ui, sans-serif";
        g.textAlign = "right"; g.fillText(xLabel, w - R, h - 3);
        g.textAlign = "left"; g.fillText(yLabel, 4, 10);
        g.save(); g.beginPath(); g.rect(L, T - 2, w - L - R, h - T - B + 4); g.clip();
        for (const r of runs) {
            if (r.pts.length < 1) continue;
            g.strokeStyle = r.color; g.globalAlpha = r.faded ? 0.5 : 1; g.lineWidth = r.faded ? 1.8 : 2.4; g.lineJoin = "round";
            if (r.faded) g.setLineDash([5, 3]);
            g.beginPath(); r.pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.stroke();
            g.setLineDash([]);
            if (!r.faded) { const p = r.pts.at(-1); g.fillStyle = r.color; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 4, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.stroke(); }
            g.globalAlpha = 1;
        }
        g.restore();
        for (const m of marks) {                                              // A / B nişanları
            if (m.x == null || m.x > b.xmax) continue;
            const px = X(m.x);
            g.strokeStyle = "#0f172a"; g.setLineDash([4, 3]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(px, T); g.lineTo(px, h - B); g.stroke(); g.setLineDash([]);
            g.fillStyle = "#0f172a"; g.beginPath(); g.roundRect(px - 8, h - B - 16, 16, 15, 4); g.fill();
            g.fillStyle = "#fff"; g.font = "800 10px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(m.label, px, h - B - 5);
        }
        let ly = T + 4;                                                       // legenda
        g.font = "700 10px system-ui, sans-serif"; g.textAlign = "right";
        for (const r of runs) {
            if (!r.label || !r.pts.length) continue;
            const tw = g.measureText(r.label).width;
            g.fillStyle = "rgba(255,255,255,.85)"; g.fillRect(w - R - tw - 24, ly - 1, tw + 22, 13);
            g.strokeStyle = r.color; g.lineWidth = 2.4; g.globalAlpha = r.faded ? 0.5 : 1; g.beginPath(); g.moveTo(w - R - tw - 21, ly + 6); g.lineTo(w - R - tw - 7, ly + 6); g.stroke(); g.globalAlpha = 1;
            g.fillStyle = "#334155"; g.fillText(r.label, w - R - 2, ly + 9);
            ly += 14;
        }
        if (!runs.some(r => r.pts.length)) {
            g.font = "600 12px system-ui, sans-serif"; g.fillStyle = "#94a3b8"; g.textAlign = "center";
            g.fillText("Zondu nümunəyə salın — əyri burada çəkilir", (L + w - R) / 2, (T + h - B) / 2);
        }
    }
    function pick(e) {
        if (!view || !onPick) return;
        const r = canvas.getBoundingClientRect(), px = e.clientX - r.left;
        if (px < L - 4 || px > view.w - R + 4) return;
        onPick(view.b.xmin + ((px - L) / (view.w - L - R)) * (view.b.xmax - view.b.xmin));
    }
    canvas.addEventListener("click", pick);
    if (onPick) { canvas.style.cursor = "crosshair"; canvas.title = "Nişan qoymaq üçün qrafikə klikləyin (A, sonra B)"; }
    schedule();
    return {
        el: box,
        setRuns(v) { runs = v; schedule(); },
        setBands(v) { bands = v; schedule(); },
        setMarks(v) { marks = v; schedule(); },
        destroy() { ro.disconnect(); canvas.removeEventListener("click", pick); },
    };
}
