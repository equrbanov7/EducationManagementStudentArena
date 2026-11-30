// Riyaziyyat · Xətti funksiya — «Öz funksiyanız»: istifadəçinin yazdığı düstur (kit.mathexpr, eval yoxdur).
// Model: f bir neçə nöqtədə kx + b ilə üst-üstə düşürsə (asLinear) xətti sayılır və aktiv xətt 0,6 s-də
// həmin k, b-yə keçir (meyl bucağı arctg k üzrə hamar dönür). Əks halda f lövhədə «sərbəst əyri» kimi
// qurulur, f(x) = kx + b tənliyi qrafik üsulla həll olunur (əyri ilə aktiv xəttin kəsişmə nöqtələri) və
// f-in sıfırları göstərilir. x-dən başqa hərflər parametrdir (−10…10 sürgü); parametr dəyişəndə funksiya
// yenidən təsnif olunur: xətti → xətti aparır, qeyri-xətti → əyri kimi çəkilir.
const CURVE = "#db2777";
const KEYS = ["x²", "^", "√", {label: "|x|", insert: "|x|"}, "π", "sin(", "(", ")"];
const SAMPLES = [[0, 1], [2, 3], [1, 2], [-1, 0], [-3, -2], [3, 4], [4, 5], [-2, -1], [5, 6], [0, 0.5], [0.5, 1], [1, 1.5], [-0.5, 0], [0.1, 0.2]];
const near = (a, b) => Math.abs(a - b) < 1e-6;
// kit.pretty parametri funksiya adına yapışdırır («a·sin(x)» → «asin(x)», arksinus kimi oxunur) — nöqtəni qaytarırıq.
const FN = /(arcsin|arccos|arctg|arctan|arcctg|sqrt|cbrt|abs|log2|ln|lg|log|exp|sgn|sign|floor|ceil|round|sin|cos|tg|tan|ctg|cot)\(/g;
const tidy = text => text.replace(FN, (m, name, at, str) => (at > 0 && /[a-zπ]/.test(str[at - 1]) ? "·" + m : m));
const nice = a => { if (a <= 1) return 1; const p = 10 ** Math.floor(Math.log10(a)); return [1, 2, 5, 10].find(m => m * p >= a - 1e-9) * p; };

/** Sürgünün dolğu zolağını cari min/max-a görə yenilə (kit ilkin hədləri yadda saxlayır). */
export function fillSlider(s) {
    const i = s.input, min = Number(i.min), max = Number(i.max);
    i.style.setProperty("--fill", `${Math.max(0, Math.min(1, (i.valueAsNumber - min) / (max - min))) * 100}%`);
}
/** Dəyər [lo; hi]-dən kənardırsa sürgünün hədlərini genişləndir, dəqiq mətni göstər. */
export function fitSlider(s, v, lo, hi, text) {
    Object.assign(s.input, {min: v < lo ? -nice(-v) : lo, max: v > hi ? nice(v) : hi});
    s.set(v);
    if (text != null) { s.el.querySelector("output").textContent = text; s.input.setAttribute("aria-valuetext", text); }
    fillSlider(s);
}

export function createCustom({ctx, st, D, saved, cur, getView, onLine, onDone}) {
    const M = ctx.kit.mathexpr, {clamp, lerp, ease} = ctx.kit.fx, P = D.PLANE;
    const fx = st.fx = {src: null, params: {}, keep: false, lin: false, non: false};
    let C = null, isCurve = false, anim = null, pulse = 0, reveal = 1, preview = null, cache = null, shown = null, lastTick = 0, closeAt = null, labelX = null;

    const sec = ctx.side.section("Öz funksiyanız");
    const input = sec.input({prefix: "y =", placeholder: "2x + 1", maxLength: 60, submitLabel: "Qur", insert: KEYS,
        hint: "Yazıb Enter basın: 0,5x − 2 · 3(x − 1) + 2 · x² − 4 · ax + c", onInput: typing, onSubmit: submit});
    input.input.setAttribute("aria-label", "Öz funksiyanız: y bərabərdir");
    input.input.style.outline = "none";                        // fokus halqası sətrin özündədir (:focus-within)
    input.input.addEventListener("blur", () => { preview = null; });
    const box = sec.row();
    const solve = sec.note("", "key");
    let rm = null;

    const eqOf = L => D.eqText(L.k, L.b).slice(4);
    const defaults = p => { const L = cur(); return L && p === "k" ? clamp(Math.round(L.k * 10) / 10, -10, 10) : L && p === "b" ? clamp(Math.round(L.b * 10) / 10, -10, 10) : 1; };
    const scopeFor = params => Object.fromEntries(params.map(p => [p, Number.isFinite(fx.params[p]) ? fx.params[p] : defaults(p)]));
    const fail = text => { input.message(text, "error"); ctx.sound?.play("error"); };
    const xText = x => (near(x, Math.round(x * 100) / 100) ? "x = " : "x ≈ ") + D.fmtN(x);
    function defined(fn, scope) { for (let x = -60; x <= 60; x += 0.13) if (Number.isFinite(fn(x, scope))) return true; return false; }
    function zoomFor(b) {
        const need = Math.abs(b) * 1.15, fit = Math.min(200, Math.max(10, nice(need)));
        return need > st.R || st.R > 20 ? fit : st.R;
    }
    function tasks() { if (fx.lin && fx.non) ctx.complete?.("typed"); }
    function say(lin, bound, extra = "") {
        const tip = bound ? `${C.params.join(", ")} ${C.params.length > 1 ? "sürgülərini" : "sürgüsünü"} dəyişin` : "";
        if (lin) input.message(`k = ${D.fmtN(lin.k, 3)}; b = ${D.fmtN(lin.b, 3)}${extra}${tip && " — " + tip}`, "ok");
        else input.message(`Bu xətti funksiya deyil — qrafiki lövhəyə əlavə olundu${tip && ` (${tip})`}${extra}`, "");
    }

    // ── yazı və təsdiq ────────────────────────────────────────────────
    function typing(text) {
        input.message("");
        const c = text.trim() ? M.compile(text) : null;
        preview = c?.ok && c.params.length <= 4 ? {fn: c.fn, scope: scopeFor(c.params), key: text} : null;
    }
    function submit(text) {
        preview = null;
        const c = M.compile(text), L = cur();
        if (!c.ok) return fail(c.error);
        if (c.params.length > 4) return fail("Ən çoxu 4 parametr (x-dən başqa hərf) işlədin.");
        if (!L) return fail("Funksiya yalnız «Sərbəst» rejimdə qurulur.");
        const scope = scopeFor(c.params), lin = M.asLinear(c.fn, scope);
        if (lin && (Math.abs(lin.k) > 100 || Math.abs(lin.b) > 150)) return fail("Əmsallar çox böyükdür: |k| ≤ 100, |b| ≤ 150 götürün.");
        if (!lin && !defined(c.fn, scope)) return fail("Bu funksiya heç bir x üçün təyin olunmayıb.");
        const bound = c.params.length > 0;
        if (bound || !lin) { C = c; fx.src = text; fx.params = scope; fx.keep = true; isCurve = !lin; cache = null; labelX = null; buildParams(); }
        else if (C && !isCurve) drop();                       // əvvəlki parametrli xətt əvəz olunur
        if (lin) {
            if (!bound) fx.keep = false;
            const R = zoomFor(lin.b);
            anim = {L, a0: Math.atan(L.k), a1: Math.atan(lin.k), k: lin.k, b0: L.b, b: lin.b, R0: st.R, R, t: 0};
            shown = {k: lin.k, b: lin.b}; pulse = 1; fx.lin = true;
            say(lin, bound, R !== st.R ? ` · miqyas ±${R}` : "");
            ctx.sound?.play("ding", {volume: 0.7});
            ctx.announce?.(`Xətti funksiya quruldu: k = ${D.fmtN(lin.k, 3)}, b = ${D.fmtN(lin.b, 3)}`);
        } else {
            reveal = 0; fx.non = true;
            const v = getView(), seen = M.segments(c.fn, v.xmin, v.xmax, v.ymin, v.ymax, scope, 200).length > 0;
            say(null, bound, seen ? "" : ". Bu miqyasda görünmür — «Miqyas»ı dəyişin");
            ctx.sound?.play("pop", {volume: 0.6});
            ctx.announce?.("Qeyri-xətti funksiyanın qrafiki lövhəyə əlavə olundu");
            onDone();
        }
        ctx.hint("");
        tasks(); sync();
    }
    function buildParams() {
        box.host.replaceChildren(); rm = null;
        if (!C) return;
        for (const p of C.params) {
            const s = box.slider({label: `Parametr ${p}`, min: -10, max: 10, step: 0.1, value: fx.params[p], format: v => `${p} = ${D.fmtN(v)}`,
                onInput: v => { stop(); fx.params[p] = v; reclass(); }, onChange: () => onDone()});
            s.el.style.flex = "1 1 100%";
        }
        rm = box.button({label: "", icon: "×", kind: "danger", onClick: () => remove()});
    }
    /** Parametr dəyişdi: funksiya indi xəttidirsə xətti aparır, deyilsə əyri kimi çəkilir. */
    function reclass() {
        const lin = M.asLinear(C.fn, fx.params), L = cur();
        if (isCurve && lin) { fx.lin = true; pulse = 1; } else if (!isCurve && !lin) { fx.non = true; reveal = 0; }
        isCurve = !lin; cache = null;
        if (lin && L) { L.k = lin.k; L.b = lin.b; shown = {k: lin.k, b: lin.b}; onLine(); }
        say(lin, true); tasks(); sync();
    }
    function drop() { C = null; isCurve = false; cache = null; closeAt = null; labelX = null; fx.src = null; fx.params = {}; fx.keep = false; buildParams(); sync(); }
    function remove() {
        drop(); shown = null; input.message("");
        ctx.sound?.play("pop", {volume: 0.4, pitch: 0.7});
        onDone();
    }
    /** k, b başqa yolla (sürükləmə, sürgü, hazır funksiya) dəyişibsə sahədəki mətni yenilə. */
    function echo() {
        const L = cur();
        if (!L || st.mode !== "free" || anim || document.activeElement === input.input) return;
        if (C && !isCurve) {
            const lin = M.asLinear(C.fn, fx.params);
            if (lin && near(lin.k, L.k) && near(lin.b, L.b)) return;
            drop();                                            // xətt əl ilə dəyişdi — parametr əlaqəsi kəsilir
        }
        if (fx.keep || (shown && near(shown.k, L.k) && near(shown.b, L.b))) return;
        shown = {k: L.k, b: L.b};
        input.set(eqOf(L)); input.message("");
    }
    function sync() {
        sec.host.hidden = st.mode !== "free";
        box.host.hidden = !C;
        rm?.setLabel(isCurve ? "Əyrini sil" : "Parametrləri sil");
        solve.el.hidden = !isCurve;
    }

    // ── animasiya ─────────────────────────────────────────────────────
    function update(real) {
        if (anim) {
            const a = anim;
            a.t = Math.min(1, a.t + real / 0.6);
            const e = ease.inOutCubic(a.t), end = a.t >= 1;
            a.L.k = end ? a.k : Math.tan(lerp(a.a0, a.a1, e)); a.L.b = end ? a.b : lerp(a.b0, a.b, e); st.R = end ? a.R : lerp(a.R0, a.R, e);
            if (end) { anim = null; onDone(); } else onLine();
        } else if (pulse > 0) pulse = Math.max(0, pulse - real / 0.9);
        if (reveal < 1) reveal = Math.min(1, reveal + real / 1.1);
    }
    function stop() { if (anim) { anim.t = 1; update(0); } }

    // ── hesablamalar (keş: düstur, parametrlər, görünüş və xətt dəyişəndə yenilənir) ──
    function slopes(f, s) {
        const out = [];
        for (const [a, b] of SAMPLES) {
            const ya = f(a, s), yb = f(b, s);
            if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
            const m = (yb - ya) / (b - a);
            if (!out.length || Math.abs(m - out[0].m) > 1e-9) out.push({a, b, m});
            if (out.length === 2) break;
        }
        return out;
    }
    const toScreen = (v, segs) => segs.map(seg => seg.map(p => v.toS(p.x, p.y)));
    function marks(v, L) {
        const key = [fx.src, JSON.stringify(fx.params), v.xmin, v.ymin, v.ux, L?.k, L?.b].join("|");
        if (cache?.key === key) return cache;
        const f = C.fn, s = fx.params;
        const segs = toScreen(v, M.segments(f, v.xmin, v.xmax, v.ymin, v.ymax, s, 840));
        const roots = M.zeros(f, v.xmin, v.xmax, s).map(x => ({x, y: 0}));
        const hits = L ? M.intersections(f, x => L.k * x + L.b, v.xmin, v.xmax, s).filter(h => h.y >= v.ymin && h.y <= v.ymax) : [];
        const full = tidy(C.text), text = full.length > 30 ? full.slice(0, 29) + "…" : full;
        cache = {key, segs, roots, hits, spot: labelSpot(v, segs, L), text, slopes: slopes(f, s)};
        const note = !L ? "" : `Qrafik həll: ${text} = ${eqOf(L)} → ` + (hits.length ? hits.slice(0, 6).map(h => xText(h.x)).join("; ") + (hits.length > 6 ? "; …" : "") : "görünən sahədə ortaq nöqtə yoxdur") + ".";
        if (solve.el.textContent !== note) solve.set(note);
        return cache;
    }
    /** Əyrinin etiketi: xətlərdən və oxlardan ən uzaq nöqtənin üstü; yer yalnız xətt yaxınlaşanda dəyişir. */
    function labelSpot(v, segs, L) {
        const lines = (st.two ? st.lines : [L]).filter(Boolean), o = v.toS(0, 0), pts = pointsOf(v, lines);
        let best = null, kept = null;
        for (const seg of segs) for (let i = 0; i < seg.length; i += 10) {
            const p = seg[i], y = p.y - 24;
            if (p.x < P.x + 150 || p.x > P.x + P.w - 180 || y < P.y + 30 || p.y > P.y + P.h - 24) continue;
            let d = 150;
            for (const l of lines) { const a = v.toS(0, l.b); d = Math.min(d, Math.abs(l.k * v.uy * (p.x - a.x) + v.ux * (y - a.y)) / Math.hypot(v.ux, l.k * v.uy)); }
            for (const q of pts) d = Math.min(d, Math.hypot(p.x - q.x, y - q.y + 18) - 50);    // A, B etiketləri
            if (Math.abs(p.x - o.x) < 60 || Math.abs(y - o.y) < 26) d -= 60;      // ox yazılarının üstünə düşməsin
            const c = {x: p.x, y, d, wx: v.toW(p.x, 0).x};
            if (!best || d > best.d + 0.5) best = c;
            if (labelX != null && Math.abs(c.wx - labelX) * v.ux < 12 && (!kept || Math.abs(c.wx - labelX) < Math.abs(kept.wx - labelX))) kept = c;
        }
        const pick = kept && kept.d > 70 ? kept : best;
        labelX = pick ? pick.wx : null;
        return pick;
    }
    const pointsOf = (v, lines) => lines.flatMap(l => [l.xa, l.xb].map(x => v.toS(x, l.k * x + l.b)));
    const byCentre = list => list.slice().sort((p, q) => Math.abs(p.x) - Math.abs(q.x)).slice(0, 4);

    // ── çəkiliş ───────────────────────────────────────────────────────
    function stroke(g, segs, color, width, alpha, dash) {
        g.strokeStyle = color; g.lineWidth = width; g.globalAlpha = alpha; g.setLineDash(dash || []);
        g.beginPath();
        for (const seg of segs) seg.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.stroke();
    }
    function dot(g, s, r, fill, ring, lw = 2) {
        g.fillStyle = fill; g.beginPath(); g.arc(s.x, s.y, r, 0, 6.283); g.fill();
        if (ring) { g.strokeStyle = ring; g.lineWidth = lw; g.stroke(); }
    }
    function draw(g, v, L) {
        g.save(); g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip(); g.lineCap = g.lineJoin = "round";
        if (preview) {                                         // yazarkən canlı qaralama
            const key = preview.key + v.xmin + v.ux;
            if (preview.at !== key) { preview.at = key; preview.segs = toScreen(v, M.segments(preview.fn, v.xmin, v.xmax, v.ymin, v.ymax, preview.scope, 420)); }
            stroke(g, preview.segs, "#64748b", 2, 0.75, [7, 7]);
        }
        if (!C || !isCurve) { g.restore(); closeAt = null; return; }
        const m = marks(v, L), edge = P.x + P.w * ease.inOutCubic(reveal);
        g.save(); g.beginPath(); g.rect(P.x, P.y, edge - P.x, P.h); g.clip();
        stroke(g, m.segs, CURVE, 10, 0.13); stroke(g, m.segs, CURVE, 3.5, 1);
        g.restore(); g.globalAlpha = 1; g.setLineDash([]);
        if (reveal < 1) {                                      // marker ucu
            let tip = null;
            for (const seg of m.segs) for (const p of seg) if (p.x <= edge) tip = p;
            if (tip && D.inPlane(tip)) { g.globalAlpha = 0.25; dot(g, tip, 12, CURVE); g.globalAlpha = 1; dot(g, tip, 5, CURVE, "#fff"); }
            g.restore(); closeAt = null; return;
        }
        const o = v.toS(0, 0);
        const few = m.roots.length <= 12;                      // sıx köklərdə (sin x, iri miqyas) yalnız say göstərilir
        if (few) m.roots.forEach(r => dot(g, v.toS(r.x, 0), 5, "#fff", CURVE, 2.5));
        m.hits.forEach(h => { const s = v.toS(h.x, h.y); g.globalAlpha = 0.16; dot(g, s, 13, "#0f172a"); g.globalAlpha = 1; dot(g, s, 5.5, "#0f172a", "#fff"); });
        g.restore();
        if (few) byCentre(m.roots).forEach(r => { if (!m.hits.some(h => near(h.x, r.x) && near(h.y, 0))) D.tag(g, xText(r.x), v.toS(r.x, 0).x, o.y - 18, {color: CURVE, size: 11}); });
        const up = L && L.k < 0 ? 1 : -1;                    // etiketlər xəttin üstünə düşməsin: sol-yuxarı / sağ-aşağı
        const pts = pointsOf(v, (st.two ? st.lines : [L]).filter(Boolean));
        byCentre(m.hits).sort((p, q) => p.x - q.x).forEach((h, i, all) => {
            const s = v.toS(h.x, h.y), left = s.x > P.x + P.w - 130 || (s.x > P.x + 130 && i < all.length / 2 && all.length > 1);
            const y = clamp(s.y + (left ? up : -up) * 22, P.y + 14, P.y + P.h - 14);
            if (pts.some(q => Math.hypot(q.x - s.x, q.y - s.y) < 14)) return;      // A/B nöqtəsinin öz etiketi var
            D.tag(g, `(${D.fmtN(h.x)}; ${D.fmtN(h.y)})`, s.x + (left ? -12 : 12), y, {bg: "#0f172a", color: "#fff", size: 12, align: left ? "right" : "left"});
        });
        const at = m.spot || {x: P.x + 170, y: P.y + 56};
        const b = D.tag(g, `y = ${m.text}` + (m.spot ? "" : " (kənardadır)"), at.x, at.y, {color: "#fff", bg: CURVE, size: 14});
        closeAt = {x: b.x + b.w + 14, y: b.y + b.h / 2};
    }
    // əyrini silən × düyməsi (etiketin yanında)
    ctx.stage.add({
        z: 20, x: 0, y: 0, cursor: "pointer",
        get hidden() { return !closeAt || st.mode !== "free"; },
        hit: p => !!closeAt && Math.hypot(p.x - closeAt.x, p.y - closeAt.y) < 13,
        onClick: () => remove(),
        draw(g, s, {hovered}) {
            const c = closeAt;
            dot(g, c, 11, hovered ? CURVE : "#fff", CURVE);
            g.strokeStyle = hovered ? "#fff" : CURVE; g.lineWidth = 2.2; g.lineCap = "round";
            g.beginPath(); g.moveTo(c.x - 4, c.y - 4); g.lineTo(c.x + 4, c.y + 4); g.moveTo(c.x + 4, c.y - 4); g.lineTo(c.x - 4, c.y + 4); g.stroke();
        },
    });

    // ── bərpa ─────────────────────────────────────────────────────────
    if (saved && typeof saved === "object") {
        fx.lin = !!saved.lin; fx.non = !!saved.non;
        const c = typeof saved.src === "string" ? M.compile(saved.src) : null;
        if (c?.ok && c.params.length <= 4) {
            for (const p of c.params) { const n = Number(saved.params?.[p]); fx.params[p] = Number.isFinite(n) ? clamp(n, -10, 10) : 1; }
            C = c; fx.src = saved.src; fx.keep = !!saved.keep; isCurve = !M.asLinear(c.fn, fx.params);
        }
        if (typeof saved.text === "string" && saved.text) { input.set(saved.text.slice(0, 60)); const L = cur(); if (L) shown = {k: L.k, b: L.b}; }
        buildParams(); tasks();
    }
    sync();

    return {
        draw, update, stop, echo, sync,
        get glow() { return pulse; },
        get busy() { return !!anim; },
        info: () => (C && isCurve && cache ? {text: `y = ${cache.text}`, color: CURVE, slopes: cache.slopes, hits: cache.hits.length, roots: cache.roots.length} : null),
        tick() { const now = performance.now(); if (now - lastTick > 70) { lastTick = now; ctx.sound?.play("tick", {volume: 0.35}); } },
        save: () => ({text: input.get(), src: fx.src, params: {...fx.params}, keep: fx.keep, lin: fx.lin, non: fx.non}),
        reset() { drop(); fx.lin = fx.non = false; preview = anim = shown = null; pulse = 0; reveal = 1; input.message(""); },
    };
}
