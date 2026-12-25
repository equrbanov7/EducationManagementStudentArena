// «Dizayn» otağının beş aləti üçün ortaq kətan hissələri: telefon ölçüsü, nişanlar, düymələr, sürgülər, tutacaqlar,
// PNG saxlama. Yalnız design_color / _perspective / _interior / _poster / _ornament işlədir.
export const isNarrow = () => typeof innerWidth === "number" && innerWidth < 700;
export const INK = "#1f2a37", PAPER = "#fbf8f1", ACCENT = "#c2452d", MUTED = "#55606e";

/** Telefonda səhnə şaquli olur: məntiqi 600×h, qutunun nisbəti də ona uyğunlaşır (tam ekranda toxunulmur). */
export function fitStage(stage) {
    const box = stage.canvas.parentElement, tall = stage.H > stage.W;
    const apply = () => { box.style.aspectRatio = tall && !document.fullscreenElement ? `${stage.W} / ${stage.H}` : ""; };
    apply();
    document.addEventListener("fullscreenchange", apply);
    return () => { document.removeEventListener("fullscreenchange", apply); box.style.aspectRatio = ""; };
}

export const inside = (r, p, pad = 0) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
export const show = (panel, on) => { panel.host.style.display = on ? "" : "none"; };
const lum = hex => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
export const inkOn = hex => (lum(hex) > 140 ? "#14202c" : "#ffffff");

export function createUi(ctx, {tone = "light"} = {}) {
    const {stage, kit} = ctx, {draw} = kit, small = stage.H > stage.W, F = small ? 22 : 16;
    const dark = tone === "dark";
    const font = (size, weight = 650) => draw.font(size, weight);

    /** Mətni enə görə sətirlərə bölür. */
    function wrap(g, text, w) {
        const out = []; let line = "";
        for (const word of String(text).split(" ")) { const t = line ? line + " " + word : word; if (line && g.measureText(t).width > w) { out.push(line); line = word; } else line = t; }
        if (line) out.push(line);
        return out;
    }
    function para(g, text, x, y, w, {size = F, weight = 550, color = dark ? "#dbe4ee" : MUTED, lh = 1.3, align = "left"} = {}) {
        g.font = font(size, weight); g.fillStyle = color; g.textAlign = align; g.textBaseline = "alphabetic";
        const lines = wrap(g, text, w); lines.forEach((l, i) => g.fillText(l, x, y + i * size * lh));
        return y + lines.length * size * lh;
    }
    function label(g, text, x, y, {size = F, weight = 700, color = dark ? "#f1f5f9" : INK, align = "left"} = {}) { g.font = font(size, weight); g.fillStyle = color; g.textAlign = align; g.textBaseline = "alphabetic"; g.fillText(text, x, y); }

    /** Rejim nişanları: bir cərgə (geniş ekran) və ya iki cərgə (telefon). */
    function tabs(items, get, set) {
        const cols = small ? Math.ceil(items.length / (items.length > 3 ? 2 : 1)) : items.length, gap = 8, x0 = 16, y0 = small ? 12 : 14, h = small ? 56 : 42;
        const w = (stage.W - 2 * x0 - gap * (cols - 1)) / cols, rect = i => ({x: x0 + (i % cols) * (w + gap), y: y0 + Math.floor(i / cols) * (h + gap), w, h});
        items.forEach((it, i) => stage.add({z: 900, hit: p => inside(rect(i), p, 3), onClick() { if (get() !== it.value) { ctx.sound?.play("tick"); set(it.value); } }, draw(g, _s, {hovered}) {
            const r = rect(i), on = get() === it.value;
            g.fillStyle = on ? "#1f2a37" : dark ? (hovered ? "#33414f" : "#26323e") : hovered ? "#ffffff" : "rgba(255,255,255,.82)"; draw.roundRect(g, r.x, r.y, r.w, r.h, 11); g.fill();
            g.strokeStyle = on ? (dark ? "#e8b04b" : "#1f2a37") : dark ? "rgba(255,255,255,.16)" : "rgba(31,42,55,.18)"; g.lineWidth = 1.5; g.stroke();
            g.textBaseline = "middle"; label2(g, it.label, r.x + r.w / 2, r.y + r.h / 2 + 1, on || dark ? "#ffffff" : INK, r.w - 12);
        }}));
        return {bottom: y0 + Math.ceil(items.length / cols) * (h + gap)};
    }
    function label2(g, text, x, y, color, max) {
        let s = small ? 22 : 16; g.font = font(s, 700); while (s > 13 && g.measureText(text).width > max) g.font = font(--s, 700);
        g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, x, y); g.textBaseline = "alphabetic";
    }
    /** Kətan düyməsi. o.visible() / o.active() / o.label (mətn və ya funksiya). */
    function button(rect, text, onClick, {kind = "", visible, active} = {}) {
        const R = () => (typeof rect === "function" ? rect() : rect);
        const obj = stage.add({z: 800, hit: p => (!visible || visible()) && inside(R(), p, 3), onClick() { ctx.sound?.play("click", {volume: 0.6}); onClick(); }, draw(g, _s, {hovered}) {
            if (visible && !visible()) return; const r = R(), on = active?.(), main = kind === "primary";
            g.fillStyle = main ? (hovered ? "#a93a24" : ACCENT) : on ? "#1f2a37" : dark ? (hovered ? "#41505f" : "#2f3c49") : hovered ? "#ffffff" : "#f6f1e6"; draw.roundRect(g, r.x, r.y, r.w, r.h, 10); g.fill();
            if (!main) { g.strokeStyle = dark ? "rgba(255,255,255,.22)" : "rgba(31,42,55,.25)"; g.lineWidth = 1.5; g.stroke(); }
            label2(g, typeof text === "function" ? text() : text, r.x + r.w / 2, r.y + r.h / 2 + 1, main || on || dark ? "#fff" : INK, r.w - 10);
        }});
        return obj;
    }
    /** Üfüqi kətan sürgüsü: dəyər 0…1. */
    function slider({x, y, w, get, set, color = ACCENT, visible, paint, done}) {
        const pos = () => ({X: typeof x === "function" ? x() : x, Y: typeof y === "function" ? y() : y});
        return stage.add({z: 810, cursor: "ew-resize", hit: p => { const {X, Y} = pos(); return (!visible || visible()) && p.x > X - 20 && p.x < X + w + 20 && Math.abs(p.y - Y) < 24; }, onPointerDown(p0) { const go = p => set(Math.max(0, Math.min(1, (p.x - pos().X) / w))); go(p0); return {move: go, up() { done?.(); ctx.changed(); }}; }, draw(g, _s, {hovered}) {
            if (visible && !visible()) return; const {X, Y} = pos(), k = get(), h = paint ? 20 : 8;
            if (paint) paint(g, X, Y - h / 2, w, h); else { g.fillStyle = dark ? "#3b4957" : "#d9d3c5"; draw.roundRect(g, X, Y - h / 2, w, h, h / 2); g.fill(); g.fillStyle = typeof color === "function" ? color() : color; draw.roundRect(g, X, Y - h / 2, Math.max(h, w * k), h, h / 2); g.fill(); }
            const r = small ? 17 : 13; g.beginPath(); g.arc(X + w * k, Y, r + (hovered ? 2 : 0), 0, 6.283); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 3; g.strokeStyle = "#1f2a37"; g.stroke();
        }});
    }
    /** Sürüklənən nöqtə. pos() → {x,y}; set(x,y). */
    function handle({pos, set, r = small ? 22 : 15, color = ACCENT, visible, z = 500, icon, done, cursor = "grab"}) {
        return stage.add({z, cursor, hit: p => { if (visible && !visible()) return false; const q = pos(); return Math.hypot(p.x - q.x, p.y - q.y) < Math.max(r + 6, small ? 34 : 22); }, onPointerDown(p0) { const q = pos(), dx = q.x - p0.x, dy = q.y - p0.y; return {move(p) { set(p.x + dx, p.y + dy); }, up() { done?.(); ctx.changed(); }}; }, draw(g, _s, {hovered}) {
            if (visible && !visible()) return; const q = pos(); g.beginPath(); g.arc(q.x, q.y, r + (hovered ? 3 : 0), 0, 6.283); g.fillStyle = typeof color === "function" ? color() : color; g.fill(); g.lineWidth = 3; g.strokeStyle = "#fff"; g.stroke(); g.beginPath(); g.arc(q.x, q.y, r + (hovered ? 3 : 0) + 2, 0, 6.283); g.lineWidth = 1.5; g.strokeStyle = "rgba(20,30,40,.65)"; g.stroke(); icon?.(g, q.x, q.y);
        }});
    }
    return {small, F, font, wrap, para, label, label2, tabs, button, slider, handle};
}

/** Kətanı PNG kimi istifadəçinin kompüterinə verir (serverə heç nə göndərilmir). */
export function savePng(canvas, name, ctx, done) {
    canvas.toBlob(blob => {
        if (!blob) return ctx.toast("Şəkil hazırlana bilmədi.", {kind: "warn"});
        const a = document.createElement("a"), url = URL.createObjectURL(blob);
        a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
        ctx.toast(`Şəkil saxlandı: ${name}`, {kind: "ok"}); done?.();
    }, "image/png");
}
export const offscreen = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
