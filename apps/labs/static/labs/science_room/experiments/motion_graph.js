// Avtomobilin hərəkəti — «Qrafiki oxu»: interaktiv v(t) qrafiki. Kursoru qrafikin üstündə
// gəzdirəndə (və ya sürgü ilə) göstərir ki, v(t) əyrisinin altındakı sahə gedilən yola bərabərdir
// (∫v dt ≈ s, trapesiya üsulu ilə), toxunanın meyli isə təcildir (Δv/Δt = a).
// Kit qrafiki göstərici hadisələrini və sahə rənglənməsini dəstəkləmir — ona görə bu qrafik ayrıca çəkilir.
const L = 44, R = 10, T = 10, B = 30, HEIGHT = 190;

/** data: {T, S, V, A, GV} — eyni uzunluqlu ədəd massivləri (GV — rəqibin sürəti, boş ola bilər). */
export function createGraph(ctx, data) {
    const kit = ctx.kit, fmt = kit.fmt, host = ctx.bottom.host;
    const box = document.createElement("figure");
    box.className = "lab-chart";
    const cap = document.createElement("figcaption");
    cap.textContent = "Sürət zamandan asılı olaraq v(t) — «Qrafiki oxu»";
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Sürət–zaman qrafiki: əyrinin altındakı sahə gedilən yola bərabərdir");
    canvas.style.cursor = "crosshair"; canvas.style.touchAction = "none";
    box.append(cap, canvas);
    host.append(box);
    const panel = kit.createPanel(box);
    const out = panel.note("Kursoru qrafikin üstündə gəzdirin: sahə = yol, meyl = təcil.", "key");
    out.el.setAttribute("role", "status");
    const slider = panel.slider({label: "Oxu kursoru", min: 0, max: 100, step: 0.5, value: 100,
        format: v => (v >= 100 ? "canlı (son an)" : `${fmt(v, 0)} %`),
        onInput: v => { cur = v >= 100 ? null : (v / 100) * tEnd(); schedule(); }});
    box.append(panel.legend([{label: "v(t)", color: "#16a34a"}, {label: "sahə = yol", color: "rgba(34,197,94,.35)"}, {label: "toxunan (meyl = a)", color: "#ea580c"}, {label: "rəqib", color: "#8b5cf6"}]).el);
    let cur = null, pending = false, w = 300, map = null;
    const tEnd = () => (data.T.length ? data.T[data.T.length - 1] : 0);
    const ro = new ResizeObserver(() => schedule());
    ro.observe(box);

    function schedule() { if (!pending) { pending = true; requestAnimationFrame(draw); } }
    /** t anında i indeksi və kəsr hissəsi (xətti interpolyasiya üçün). */
    function locate(t) {
        const Ts = data.T, n = Ts.length;
        if (n < 2 || t <= Ts[0]) return {i: 0, f: 0};
        if (t >= Ts[n - 1]) return {i: n - 2, f: 1};
        let lo = 0, hi = n - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (Ts[mid] <= t) lo = mid; else hi = mid; }
        return {i: lo, f: (t - Ts[lo]) / (Ts[hi] - Ts[lo] || 1)};
    }
    const at = (arr, {i, f}) => (arr.length < 2 ? arr[0] ?? 0 : arr[i] + (arr[i + 1] - arr[i]) * f);
    function area(t) {
        const {T: Ts, V} = data, pos = locate(t);
        let sum = 0;
        for (let k = 0; k < pos.i; k++) sum += (V[k] + V[k + 1]) / 2 * (Ts[k + 1] - Ts[k]);
        if (Ts.length > 1) { const vt = at(V, pos); sum += (V[pos.i] + vt) / 2 * (t - Ts[pos.i]); }
        return sum;
    }
    function slopeAt(t) {
        const {T: Ts, V} = data, n = Ts.length, pos = locate(t);
        if (n < 3) return 0;
        const a = Math.max(0, pos.i - 1), b = Math.min(n - 1, pos.i + 2);
        return (V[b] - V[a]) / (Ts[b] - Ts[a] || 1);
    }
    const nice = v => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1).replace(/\.0$/, "") : Number(v.toFixed(2)).toString()).replace(".", ",");

    function draw() {
        pending = false;
        if (!canvas.isConnected) return;
        const style = getComputedStyle(box);
        w = Math.max(160, box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
        const h = HEIGHT, dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = h * dpr; canvas.style.width = w + "px"; canvas.style.height = h + "px"; }
        const g = canvas.getContext("2d");
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        const {T: Ts, V, GV} = data, n = Ts.length;
        const xmax = Math.max(10, tEnd());
        let ymin = 0, ymax = 5;
        for (let i = 0; i < n; i++) { ymax = Math.max(ymax, V[i], GV[i] ?? 0); ymin = Math.min(ymin, V[i]); }
        ymax *= 1.12; if (ymin < 0) ymin *= 1.12;
        const X = v => L + (v / xmax) * (w - L - R), Y = v => h - B - ((v - ymin) / (ymax - ymin)) * (h - T - B);
        map = {xmax, X};
        g.font = "600 10px system-ui, sans-serif"; g.fillStyle = "#64748b"; g.strokeStyle = "#e2e8f0"; g.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const vy = ymin + ((ymax - ymin) * i) / 4, py = Y(vy);
            g.beginPath(); g.moveTo(L, py); g.lineTo(w - R, py); g.stroke();
            g.textAlign = "right"; g.fillText(nice(vy), L - 5, py + 3);
            g.textAlign = "center"; g.fillText(nice((xmax * i) / 4), X((xmax * i) / 4), h - B + 13);
        }
        g.strokeStyle = "#94a3b8"; g.beginPath(); g.moveTo(L, T); g.lineTo(L, h - B); g.lineTo(w - R, h - B); g.stroke();
        g.fillStyle = "#475569"; g.font = "700 10px system-ui, sans-serif";
        g.textAlign = "right"; g.fillText("t, s", w - R, h - 3);
        g.textAlign = "left"; g.fillText("v, m/s", L + 4, T + 9);
        if (n < 2) { out.set("Avtomobil hərəkət edəndə v(t) qrafiki burada çəkiləcək. Sonra kursoru üstündə gəzdirin: sahə = yol, meyl = təcil."); return; }
        const t = cur == null ? tEnd() : Math.min(cur, tEnd()), pos = locate(t), vt = at(V, pos);
        g.save();
        g.beginPath(); g.rect(L, T - 2, w - L - R, h - T - B + 4); g.clip();
        g.fillStyle = "rgba(34,197,94,.26)";                           // sahə: 0 … t
        g.beginPath(); g.moveTo(X(Ts[0]), Y(0));
        for (let i = 0; i <= pos.i; i++) g.lineTo(X(Ts[i]), Y(V[i]));
        g.lineTo(X(t), Y(vt)); g.lineTo(X(t), Y(0)); g.closePath(); g.fill();
        if (GV.length) {
            g.strokeStyle = "#8b5cf6"; g.lineWidth = 1.8; g.setLineDash([5, 4]); g.beginPath();
            for (let i = 0; i < n; i++) (i ? g.lineTo(X(Ts[i]), Y(GV[i] ?? 0)) : g.moveTo(X(Ts[i]), Y(GV[i] ?? 0)));
            g.stroke(); g.setLineDash([]);
        }
        g.strokeStyle = "#16a34a"; g.lineWidth = 2.4; g.lineJoin = "round"; g.beginPath();
        for (let i = 0; i < n; i++) (i ? g.lineTo(X(Ts[i]), Y(V[i])) : g.moveTo(X(Ts[i]), Y(V[i])));
        g.stroke();
        const k = slopeAt(t), span = xmax * 0.16;                       // toxunan
        g.strokeStyle = "#ea580c"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(X(t - span), Y(vt - k * span)); g.lineTo(X(t + span), Y(vt + k * span)); g.stroke();
        g.strokeStyle = "rgba(15,23,42,.55)"; g.lineWidth = 1; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(t), T); g.lineTo(X(t), h - B); g.stroke(); g.setLineDash([]);
        g.fillStyle = "#ffffff"; g.strokeStyle = "#16a34a"; g.lineWidth = 2; g.beginPath(); g.arc(X(t), Y(vt), 4.5, 0, 6.283); g.fill(); g.stroke();
        g.restore();
        const s = area(t), odo = at(data.S, pos) - data.S[0];
        if (X(t) - L > 70 && Math.abs(vt) + Math.abs(s) > 0.5) {
            g.fillStyle = "#166534"; g.font = "800 11px system-ui, sans-serif"; g.textAlign = "center";
            g.fillText(`sahə ≈ ${fmt(s, 1)} m`, (L + X(t)) / 2, Math.min(h - B - 6, Y(Math.max(0, vt) * 0.35)));
        }
        out.set(`t = ${fmt(t, 2)} s:  v = ${fmt(vt, 2)} m/s (${fmt(vt * 3.6, 0)} km/h) · meyl Δv/Δt ≈ ${fmt(k, 2)} m/s² (təcilölçən: ${fmt(at(data.A, pos), 2)}) · sahə ∫v dt ≈ ${fmt(s, 1)} m (yolölçən: ${fmt(odo, 1)} m)`);
    }
    function pick(e) {
        if (!map || data.T.length < 2) return;
        const r = canvas.getBoundingClientRect(), t = ((e.clientX - r.left - L) / (r.width - L - R)) * map.xmax;
        cur = Math.max(0, Math.min(tEnd(), t));
        slider.set(tEnd() > 0 ? Math.min(99.5, (cur / tEnd()) * 100) : 100);
        schedule();
    }
    const onDown = e => { canvas.setPointerCapture?.(e.pointerId); pick(e); };
    const onLive = () => { cur = null; slider.set(100); schedule(); };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", pick);
    canvas.addEventListener("dblclick", onLive);
    schedule();
    return {
        el: box, refresh: schedule,
        live: onLive,
        /** Kursoru t anına qoy (test və klaviatura üçün). */
        setCursor(t) { cur = t; schedule(); },
        read: () => { const t = cur == null ? tEnd() : cur; return {t, area: area(t), slope: slopeAt(t), s: at(data.S, locate(t)) - (data.S[0] ?? 0)}; },
        destroy() { ro.disconnect(); canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", pick); canvas.removeEventListener("dblclick", onLive); },
    };
}
