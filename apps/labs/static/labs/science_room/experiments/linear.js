// Riyaziyyat · Xətti funksiya y = kx + b. Lövhədəki koordinat müstəvisində qrafiki əllə qurun:
// iki nöqtəni sürükləyin (k = Δy/Δx, b = y − kx), xətti sürüşdürün (k sabit, b dəyişir),
// dəstəklə (0; b) ətrafında fırladın (b sabit, k dəyişir), meyl üçbucağını xətt boyunca aparın.
// Sıfır x₀ = −b/k, Oy ilə kəsişmə (0; b), meyl bucağı α: tg α = k, 0° ≤ α < 180°.
// İki xətt: k₁ ≠ k₂ → yeganə həll x = (b₂ − b₁)/(k₁ − k₂); k₁ = k₂ → paralel (b eyni → üst-üstə);
// k₁·k₂ = −1 → perpendikulyar. Rejimlər: sərbəst, cədvəldən nöqtələrlə, tapşırıq, həyatdan misal.
import * as D from "./linear_draw.js";
import {drawCards, SCENARIOS, TABLE_FNS, tableXs} from "./linear_cards.js";
import {createTablePanel} from "./linear_table.js";

const MODES = [
    {value: "free", label: "Sərbəst"}, {value: "table", label: "Nöqtələrlə qur"},
    {value: "quest", label: "Tapşırıq"}, {value: "real", label: "Həyatda"},
];
const PRESETS = [
    {value: "1,0", label: "y = x"}, {value: "2,1", label: "y = 2x + 1"}, {value: "-1,3", label: "y = −x + 3"},
    {value: "0.5,-2", label: "y = 0,5x − 2"}, {value: "0,3", label: "y = 3"}, {value: "-3,0", label: "y = −3x"},
];
const QUEST_K = [-3, -2, -1, -0.5, 0.5, 1, 2, 3, -1 / 3, 2 / 3];
const DEG = 180 / Math.PI;
const near = (a, b) => Math.abs(a - b) < 1e-6;

export default {
    id: "linear",
    title: "Xətti funksiya",
    goal: "y = kx + b qrafikini əllə qurun: nöqtələri, xətti və meyl dəstəyini sürükləyin, k və b-nin qrafikə təsirini kəşf edin.",
    tasks: [
        {id: "gestures", text: "Xətti üç üsulla dəyişin: nöqtəni sürükləyin, xətti sürüşdürün, dəstəklə fırladın"},
        {id: "parallel", text: "İkinci xətti açıb birinciyə paralel xətt qurun (k₁ = k₂, b₁ ≠ b₂)"},
        {id: "real", text: "«Həyatda» rejimində markeri sürükləyib qiyməti qrafikdən oxuyun"},
        {id: "table", text: "«Nöqtələrlə qur» rejimində cədvəli doldurub funksiyanı tapın"},
        {id: "quest", text: "«Tapşırıq» rejimində ipucusuz 3 xətti düzgün qurun"},
        {id: "conclude", text: "Jurnala ən azı 5 funksiya yazın: k > 0, k < 0 və k = 0 halları olsun"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const sv = ctx.saved || {};
        const st = {
            mode: "free", R: 10, snap: true, tri: true, two: false, active: 0, triX: -4,
            lines: [{k: 0.5, b: 1, xa: -6, xb: 2}, {k: -2, b: 4, xa: -1, xb: 3}],
            sc: "taxi", rl: null, carX: 8, walletY: 10,
            tbl: {fn: 0, ys: [], ok: [], reveal: 0},
            q: {k: -2, b: 3, score: 0, tries: 0, streak: 0, hinted: false, ghost: 0, next: 0},
        };
        for (const key of ["mode", "R", "snap", "tri", "two", "active", "triX", "sc", "carX", "walletY"]) if (sv[key] !== undefined) st[key] = sv[key];
        if (Array.isArray(sv.lines)) sv.lines.slice(0, 2).forEach((l, i) => Object.assign(st.lines[i], cleanLine(l)));
        if (sv.rl) st.rl = cleanLine(sv.rl);
        if (sv.tbl) Object.assign(st.tbl, {fn: sv.tbl.fn | 0, ys: sv.tbl.ys || [], ok: []});
        if (sv.q) Object.assign(st.q, sv.q, {ghost: 0, next: 0});
        if (!MODES.some(m => m.value === st.mode)) st.mode = "free";
        st.R = kit.fx.clamp(Number(st.R) || 10, 4, 20);
        if (!st.rl) st.rl = scenarioLine();
        let hover = null, flash = null, view = null, triShown = true;

        function cleanLine(l) {
            const o = {k: Number(l.k), b: Number(l.b), xa: Number(l.xa), xb: Number(l.xb)};
            return Object.values(o).every(Number.isFinite) && !near(o.xa, o.xb) ? o : {k: 1, b: 0, xa: -2, xb: 2};
        }
        function scenario() { return SCENARIOS.find(s => s.id === st.sc) || SCENARIOS[0]; }
        function scenarioLine() { const s = scenario(); return {k: s.k, b: s.b, xa: s.xmax * 0.25, xb: s.xmax * 0.6}; }
        function getView() { view = D.makeView(st.mode === "real" ? {real: scenario()} : {R: st.R}); return view; }
        function editable() {
            if (st.mode === "real") return [st.rl];
            if (st.mode === "quest") return [st.lines[0]];
            if (st.mode === "table") return [];
            return st.two ? [st.lines[st.active], st.lines[1 - st.active]] : [st.lines[0]];
        }
        const cur = () => editable()[0] || null;
        const tfn = () => TABLE_FNS[st.tbl.fn % TABLE_FNS.length];
        const snapTo = (v, step) => (st.snap ? Math.round(v / step) * step : Math.round(v * 100) / 100);
        const lineColor = L => (L === st.lines[1] ? D.COLORS.l2 : D.COLORS.l1);

        // ── geometriya köməkçiləri ───────────────────────────────────────
        let rotSide = null;   // fırlatma zamanı dəstək xəttin eyni tərəfində qalır
        function handlePos(L) {
            const v = view, s0 = v.toS(0, L.b);
            if (!D.inPlane(s0)) return null;
            const dx = v.ux, dy = -L.k * v.uy, n = Math.hypot(dx, dy);
            const pts = ["xa", "xb"].map(w => v.toS(L[w], L.k * L[w] + L.b));
            let best = null;
            for (const d of rotSide ? [rotSide] : [180, -180, 240, -240, 130, -130]) {
                const s = {x: s0.x + dx / n * d, y: s0.y + dy / n * d, d};
                if (!D.inPlane(s)) continue;
                s.score = Math.min(...pts.map(p => Math.hypot(p.x - s.x, p.y - s.y)));
                if (!best || (best.score < 60 && s.score > best.score)) best = s;
            }
            return best;
        }
        function triRun(L) {
            if (st.mode === "real") return view.stepX;
            const f = D.frac(L.k);
            return f && f.q <= 5 && Math.abs(L.k * f.q) * view.uy < D.PLANE.h * 0.35 ? f.q : 1;
        }
        function visiblePt(L, x) {
            const s = view.toS(x, L.k * x + L.b);
            return s.x > D.PLANE.x + 20 && s.x < D.PLANE.x + D.PLANE.w - 20 && s.y > D.PLANE.y + 20 && s.y < D.PLANE.y + D.PLANE.h - 20;
        }
        /** Görünməyən nöqtəni (A/B) eyni xətt üzərində görünən yerə köçür — k, b dəyişmir. */
        function keepPointsVisible() {
            for (const L of editable()) for (const w of ["xa", "xb"]) {
                if (visiblePt(L, L[w])) continue;
                const other = w === "xa" ? L.xb : L.xa, step = view.snapX;
                let best = null;
                for (let x = Math.ceil(view.xmin); x <= view.xmax; x += step) {
                    if (!visiblePt(L, x) || Math.abs(x - other) < step * 2) continue;
                    const d = Math.abs(Math.abs(x - other) - 4 * step);
                    if (best == null || d < best.d) best = {x, d};
                }
                if (best) L[w] = best.x;
            }
        }
        function triPts(L) {
            const r = triRun(L), x0 = st.triX;
            return [view.toS(x0, L.k * x0 + L.b), view.toS(x0 + r, L.k * x0 + L.b), view.toS(x0 + r, L.k * (x0 + r) + L.b)];
        }
        function distToLine(p, L) {
            const a = view.toS(0, L.b), c = view.toS(1, L.k + L.b);
            const dx = c.x - a.x, dy = c.y - a.y;
            return Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / Math.hypot(dx, dy);
        }
        function inTri(p, [a, b, c]) {
            const s = (p1, p2, p3) => (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
            const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
            return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
        }

        // ── seçim (hit test) ─────────────────────────────────────────────
        function pick(p) {
            if (!D.inPlane(p)) return null;
            const v = view;
            if (st.mode === "real") {
                const c = v.toS(st.carX, 0);
                if (Math.hypot(p.x - c.x, p.y - (c.y - 18)) < 32) return {kind: "car"};
                const w = v.toS(0, st.walletY);
                if (Math.hypot(p.x - (w.x - 34), p.y - w.y) < 26) return {kind: "wallet"};
            }
            if (st.mode === "table") {
                const xs = tableXs(tfn());
                for (let i = 0; i < xs.length; i++) {
                    if (st.tbl.ys[i] == null) continue;
                    const s = v.toS(xs[i], st.tbl.ys[i]);
                    if (Math.hypot(p.x - s.x, p.y - s.y) < 18) return {kind: "tpt", i};
                }
                const w = v.toW(p.x, p.y);
                const i = xs.findIndex(x => Math.abs(x - w.x) * v.ux < 24);
                return i >= 0 ? {kind: "tcol", i} : null;
            }
            const ls = editable();
            for (const L of ls) for (const which of ["xa", "xb"]) {
                const s = v.toS(L[which], L.k * L[which] + L.b);
                if (Math.hypot(p.x - s.x, p.y - s.y) < 17) return {kind: "pt", L, which};
            }
            const L0 = ls[0];
            if (L0) {
                const h = handlePos(L0);
                if (h && Math.hypot(p.x - h.x, p.y - h.y) < 17) return {kind: "rot", L: L0, d: h.d};
                if (st.tri && triShown && inTri(p, triPts(L0))) return {kind: "tri", L: L0};
            }
            for (const L of ls) if (distToLine(p, L) < 10) return {kind: "line", L};
            return null;
        }
        function activate(L) {
            if (st.mode !== "free" || !st.two) return;
            const i = st.lines.indexOf(L);
            if (i >= 0 && i !== st.active) { st.active = i; activeChips.set(i); }
        }

        // ── müstəvi obyekti (bütün jestlər) ──────────────────────────────
        stage.add({
            z: 10, x: 0, y: 0,
            hit: p => D.inPlane(p),
            onClick() {},
            get cursor() {
                const t = hover?.kind;
                return t === "rot" ? "alias" : t === "tcol" ? "copy" : t ? "grab" : "crosshair";
            },
            onPointerDown(p) {
                const t = pick(p);
                if (!t) return null;
                ctx.hint("");
                if (t.L) activate(t.L);
                const w0 = view.toW(p.x, p.y);
                const finish = () => {
                    hover = null; syncAll(); ctx.changed();
                    if (st.mode === "free" || st.mode === "quest") { used.add(t.kind); if (used.has("pt") && used.has("line") && used.has("rot")) ctx.complete?.("gestures"); }
                    if (t.kind === "car" || t.kind === "wallet") ctx.complete?.("real");
                };
                if (t.kind === "pt") return {move: q => movePoint(t.L, t.which, view.toW(q.x, q.y)), up: finish};
                if (t.kind === "rot") { rotSide = t.d; return {move: q => rotate(t.L, view.toW(q.x, q.y)), up: () => { rotSide = null; finish(); }}; }
                if (t.kind === "tri") {
                    const off = w0.x - st.triX;
                    return {move: q => { st.triX = snapTo(view.toW(q.x, q.y).x - off, 0.5); }, up: finish};
                }
                if (t.kind === "line") {
                    const L = t.L, s = {...L};
                    return {move: q => {
                        const w = view.toW(q.x, q.y);
                        const dx = snapTo(w.x - w0.x, view.snapX), dy = snapTo(w.y - w0.y, view.snapY);
                        Object.assign(L, {xa: s.xa + dx, xb: s.xb + dx, b: s.b + dy - s.k * dx});
                        syncSliders();
                    }, up: finish};
                }
                if (t.kind === "car") return {move: q => { st.carX = kit.fx.clamp(snapTo(view.toW(q.x, q.y).x, view.snapX / 2), 0, scenario().xmax); }, up: finish};
                if (t.kind === "wallet") return {move: q => { st.walletY = kit.fx.clamp(snapTo(view.toW(q.x, q.y).y, view.snapY / 2), 0, scenario().ymax); }, up: finish};
                if (t.kind === "tpt" || t.kind === "tcol") {
                    const setY = q => {
                        const y = snapTo(view.toW(q.x, q.y).y, 0.5);
                        st.tbl.ys[t.i] = kit.fx.clamp(y, Math.ceil(view.ymin), Math.floor(view.ymax));
                        st.tbl.ok[t.i] = null; st.tbl.reveal = 0;
                        tbl.render(); tbl.focus(t.i);
                    };
                    setY(p);
                    return {move: setY, up: finish};
                }
                return null;
            },
            draw(g) { drawPlane(g); },
        });
        stage.on("update", (dt, real) => {
            if (!stage.dragging) hover = stage.pointer.inside ? pick(stage.pointer) : null;
            if (flash) { flash.t -= real; if (flash.t <= 0) flash = null; }
            if (st.tbl.reveal > 0 && st.tbl.reveal < 1) st.tbl.reveal = Math.min(1, st.tbl.reveal + real * 1.4);
            if (st.q.ghost > 0) st.q.ghost = Math.max(0, st.q.ghost - real);
            if (st.q.next > 0) { st.q.next -= real; if (st.q.next <= 0) newQuest(); }
        });

        function movePoint(L, which, w) {
            const x = snapTo(w.x, view.snapX), y = snapTo(w.y, view.snapY);
            const ox = which === "xa" ? L.xb : L.xa, oy = L.k * ox + L.b;
            if (Math.abs(x - ox) < 1e-6) { flash = {text: "Şaquli xətt (x = c) funksiya deyil", t: 1.4, x, y}; return; }
            const k = (y - oy) / (x - ox);
            if (Math.abs(k) > 40) return;
            Object.assign(L, {k, b: y - k * x, [which]: x});
            syncSliders();
        }
        function rotate(L, w) {
            if (Math.abs(w.x) * view.ux < 18) return;
            let k = (w.y - L.b) / w.x;
            k = kit.fx.clamp(st.snap ? Math.round(k * 10) / 10 : k, -20, 20);
            L.k = k;
            syncSliders();
        }

        // ── çəkiliş ──────────────────────────────────────────────────────
        stage.on("background", g => { getView(); D.background(g, stage.W, stage.H); });
        function drawPlane(g) {
            const v = view, sc = scenario();
            D.grid(g, v, st.mode === "real" ? {xLabel: sc.xLabel, yLabel: sc.yLabel} : {});
            if (st.mode === "table") return drawTableMode(g);
            const ls = editable();
            if (st.mode === "quest" && st.q.ghost > 0) D.drawLine(g, v, st.q.k, st.q.b, {color: "#64748b", dash: [10, 8], width: 3, alpha: Math.min(1, st.q.ghost)});
            ls.slice().reverse().forEach(L => D.drawLine(g, v, L.k, L.b, {color: lineColor(L), glow: L === ls[0] || hover?.L === L, alpha: L === ls[0] ? 1 : 0.85}));
            ls.forEach(L => {
                const s = D.labelSpot(v, L.k, L.b, L === st.lines[1] ? 0.66 : 0.86);
                if (s) D.tag(g, D.eqText(L.k, L.b), s.x, s.y - 22, {color: "#fff", bg: lineColor(L), size: 14});
            });
            if (st.mode === "free" && st.two) drawIntersection(g);
            if (st.mode === "real") drawReal(g);
            const L0 = ls[0];
            if (!L0) return;
            if (st.tri) {
                const run = triRun(L0), fx = stage.dragging ? st.triX : fitTri(L0, run);
                triShown = fx != null;
                if (triShown) { st.triX = fx; D.drawTriangle(g, v, L0.k, L0.b, st.triX, run, hover?.kind === "tri"); }
            }
            const yi = v.toS(0, L0.b);
            if (D.inPlane(yi)) { g.fillStyle = "#fff"; g.strokeStyle = lineColor(L0); g.lineWidth = 2.5; g.beginPath(); g.arc(yi.x, yi.y, 5, 0, 6.283); g.fill(); g.stroke(); }
            if (!near(L0.k, 0)) {
                const zx = v.toS(-L0.b / L0.k, 0);
                if (D.inPlane(zx)) { g.fillStyle = "#fff"; g.strokeStyle = "#0f172a"; g.lineWidth = 2; g.beginPath(); g.arc(zx.x, zx.y, 4.5, 0, 6.283); g.fill(); g.stroke(); }
            }
            const h = handlePos(L0);
            if (h) {
                g.save(); g.beginPath(); g.rect(D.PLANE.x, D.PLANE.y, D.PLANE.w, D.PLANE.h); g.clip();
                g.strokeStyle = "rgba(100,116,139,.5)"; g.setLineDash([3, 5]); g.lineWidth = 1.5;
                g.beginPath(); g.arc(yi.x, yi.y, Math.abs(h.d), 0, 6.283); g.stroke(); g.restore();
                D.drawHandle(g, h, lineColor(L0), hover?.kind === "rot");
            }
            const names = L => (L === st.lines[1] ? ["C", "D"] : ["A", "B"]);
            ls.forEach(L => ["xa", "xb"].forEach((which, i) => {
                const x = L[which], y = L.k * x + L.b, s = v.toS(x, y);
                if (!D.inPlane(s)) return;
                const hv = hover?.kind === "pt" && hover.L === L && hover.which === which;
                D.drawPoint(g, s, lineColor(L), {label: `${names(L)[i]}(${D.fmtN(x)}; ${D.fmtN(y)})`, hover: hv, active: stage.dragging && hv, left: L.k > 0});
            }));
            if (flash) {
                const s = v.toS(flash.x, flash.y);
                D.tag(g, flash.text, s.x, s.y - 34, {bg: "#fee2e2", color: "#991b1b", size: 13});
            }
        }
        function fitTri(L, run) {
            const v = view, ok = x => [x, x + run].every(xx => {
                const s = v.toS(xx, L.k * xx + L.b);
                return s.x > D.PLANE.x + 30 && s.x < D.PLANE.x + D.PLANE.w - 50 && s.y > D.PLANE.y + 30 && s.y < D.PLANE.y + D.PLANE.h - 30;
            });
            if (ok(st.triX)) return st.triX;
            const step = st.mode === "real" ? run / 2 : 0.5;
            for (let i = 1; i < 80; i++) for (const d of [i, -i]) { const x = st.triX + d * step; if (ok(x)) return x; }
            return null;
        }
        function drawIntersection(g) {
            const [a, c] = st.lines, v = view;
            if (near(a.k, c.k)) return;
            const x = (c.b - a.b) / (a.k - c.k), y = a.k * x + a.b, s = v.toS(x, y);
            if (!D.inPlane(s)) return;
            if (near(a.k * c.k, -1)) {
                const ang1 = Math.atan2(-a.k * v.uy, v.ux), ang2 = Math.atan2(-c.k * v.uy, v.ux);
                g.save(); g.translate(s.x, s.y); g.strokeStyle = "#0f172a"; g.lineWidth = 1.5;
                const u1 = [Math.cos(ang1) * 16, Math.sin(ang1) * 16], u2 = [Math.cos(ang2) * 16, Math.sin(ang2) * 16];
                g.beginPath(); g.moveTo(u1[0], u1[1]); g.lineTo(u1[0] + u2[0], u1[1] + u2[1]); g.lineTo(u2[0], u2[1]); g.stroke(); g.restore();
            }
            g.fillStyle = "rgba(220,38,38,.16)"; g.beginPath(); g.arc(s.x, s.y, 16, 0, 6.283); g.fill();
            g.fillStyle = "#dc2626"; g.beginPath(); g.arc(s.x, s.y, 6, 0, 6.283); g.fill();
            D.tag(g, `M(${D.fmtN(x)}; ${D.fmtN(y)})`, s.x - 14, s.y + 26, {bg: "#dc2626", color: "#fff", size: 13, align: "right"});
        }
        function drawReal(g) {
            const v = view, sc = scenario(), L = st.rl;
            const yc = L.k * st.carX + L.b, c = v.toS(st.carX, 0), cy = v.toS(st.carX, yc), o = v.toS(0, 0);
            g.save(); g.setLineDash([6, 6]); g.lineWidth = 2; g.strokeStyle = "#0891b2";
            g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(cy.x, cy.y); g.lineTo(o.x, cy.y); g.stroke();
            const xw = near(L.k, 0) ? null : (st.walletY - L.b) / L.k, w = v.toS(0, st.walletY);
            g.strokeStyle = "#b45309";
            if (xw != null && xw >= 0) { const s = v.toS(xw, st.walletY); g.beginPath(); g.moveTo(w.x, w.y); g.lineTo(s.x, s.y); g.lineTo(s.x, o.y); g.stroke(); }
            g.restore();
            g.fillStyle = "#0891b2"; g.beginPath(); g.arc(cy.x, cy.y, 6, 0, 6.283); g.fill();
            D.tag(g, `${D.fmtN(st.carX)} ${sc.ux} → ${D.fmtN(yc)} ${sc.uy}`, cy.x + 12, cy.y - 22, {bg: "#0891b2", color: "#fff", align: "left"});
            D.drawIcon(g, sc.icon, c.x, c.y, hover?.kind === "car");
            if (sc.money) D.drawWallet(g, w.x - 34, w.y, hover?.kind === "wallet");
            else D.drawPin(g, w.x - 34, w.y, hover?.kind === "wallet");
        }
        function drawTableMode(g) {
            const v = view, f = tfn(), xs = tableXs(f), t = st.tbl;
            xs.forEach((x, i) => {
                const s = v.toS(x, 0);
                g.fillStyle = hover?.i === i ? "rgba(124,58,237,.12)" : "rgba(124,58,237,.05)";
                g.fillRect(s.x - 12, D.PLANE.y, 24, D.PLANE.h);
            });
            if (t.reveal > 0) {
                g.save(); g.beginPath();
                const x1 = D.PLANE.x + D.PLANE.w * t.reveal; g.rect(D.PLANE.x, D.PLANE.y, x1 - D.PLANE.x, D.PLANE.h); g.clip();
                D.drawLine(g, v, f.k, f.b, {color: D.COLORS.ok, glow: true}); g.restore();
                const s = D.labelSpot(v, f.k, f.b);
                if (s && t.reveal >= 1) D.tag(g, D.eqText(f.k, f.b), s.x, s.y - 22, {color: "#fff", bg: D.COLORS.ok, size: 14});
            }
            xs.forEach((x, i) => {
                if (t.ys[i] == null) return;
                const s = v.toS(x, t.ys[i]);
                D.drawPoint(g, s, "#7c3aed", {label: `(${D.fmtN(x)}; ${D.fmtN(t.ys[i])})`, hover: hover?.i === i,
                    state: t.ok[i] === true ? "ok" : t.ok[i] === false ? "bad" : null});
            });
        }
        stage.on("overlay", g => drawCards(g, {st, view, scenario: scenario(), cur: cur(), tfn: tfn(), D}));

        // miqyas düymələri (səhnədə)
        const zoomBtns = [["+", -2], ["−", 2], ["1:1", 0]].map(([label, d], i) => stage.add({
            x: D.SIDE_X + 2 + i * 46, y: 640, w: 38, h: 38, anchorX: 0, anchorY: 0, z: 30,
            get hidden() { return st.mode === "real"; },
            onClick() { setZoom(d ? st.R + d : 10); },
            draw(g, s, {hovered}) { D.zoomButton(g, this.x, this.y, label, hovered); },
        }));
        void zoomBtns;
        function setZoom(R) { st.R = kit.fx.clamp(R, 4, 20); zoomSlider.set(st.R); getView(); keepPointsVisible(); ctx.changed(); }

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "k", label: "Bucaq əmsalı k", color: D.COLORS.l1, wide: true},
            {id: "b", label: "Sərbəst hədd b", color: D.COLORS.l1},
            {id: "y0", label: "Oy ilə kəsişmə"},
            {id: "x0", label: "Sıfır (Ox ilə)", color: "#0f172a"},
            {id: "a", label: "Meyl bucağı α", color: D.COLORS.dy},
            {id: "mono", label: "Monotonluq", wide: true, color: D.COLORS.dx},
        ]);
        const modeChips = ctx.side.section("Rejim").chips({options: MODES, value: st.mode, onChange: v => setMode(v)});
        const par = ctx.side.section("Parametrlər");
        const kSlider = par.slider({label: "Bucaq əmsalı k", min: -5, max: 5, step: 0.1, value: 1, format: v => D.numText(v),
            onInput: v => { const L = cur(); if (L) { L.k = v; syncReadouts(); } }, onChange: () => { keepPointsVisible(); ctx.changed(); }});
        const bSlider = par.slider({label: "Sərbəst hədd b", min: -10, max: 10, step: 0.5, value: 0, format: v => D.fmtN(v),
            onInput: v => { const L = cur(); if (L) { L.b = v; syncReadouts(); } }, onChange: () => { keepPointsVisible(); ctx.changed(); }});
        const presetChips = par.chips({label: "Hazır funksiyalar", options: PRESETS, value: null, onChange: v => {
            const [k, b] = v.split(",").map(Number); const L = cur(); if (!L) return;
            Object.assign(L, {k, b}); keepPointsVisible(); syncAll(); ctx.changed();
        }});
        const twoToggle = par.toggle({label: "İkinci xətt (sistem)", value: st.two, onChange: v => { st.two = v; if (!v) st.active = 0; activeChips.set(st.active); syncAll(); ctx.changed(); }});
        const activeChips = par.chips({label: "Aktiv xətt", options: [{value: 0, label: "1-ci", color: D.COLORS.l1}, {value: 1, label: "2-ci", color: D.COLORS.l2}],
            value: st.active, onChange: v => { st.active = v; syncAll(); }});
        const snapToggle = par.toggle({label: "Toruna yapışdır", value: st.snap, onChange: v => { st.snap = v; ctx.changed(); }});
        const triToggle = par.toggle({label: "Meyl üçbucağı (Δy/Δx)", value: st.tri, onChange: v => { st.tri = v; ctx.changed(); }});
        const zoomSlider = par.slider({label: "Miqyas (±)", min: 4, max: 20, step: 1, value: st.R, digits: 0,
            onInput: v => { st.R = v; getView(); }, onChange: () => { keepPointsVisible(); ctx.changed(); }});
        const sys = ctx.side.section("Sistemin həlli");
        const sysNote = sys.note("", "key");

        // cədvəl rejimi
        const tbl = createTablePanel({ctx, st, D, onSolved: f => logRow("Cədvəl", f), onChange: () => { syncReadouts(); ctx.changed(); }});
        // tapşırıq rejimi
        const qsec = ctx.side.section("Tapşırıq");
        const qNote = qsec.note("", "key");
        const qScore = qsec.note("");
        const qrow = qsec.row();
        qrow.button({label: "Yoxla", kind: "primary", onClick: () => checkQuest()});
        qrow.button({label: "İpucu", onClick: () => { st.q.ghost = 3; st.q.hinted = true; ctx.toast("Hədəf xətt 3 saniyəlik göstərildi — bu tapşırıq üçün xal verilməyəcək.", {kind: "warn"}); }});
        qrow.button({label: "Növbəti", onClick: () => newQuest()});
        // həyatdan misal
        const rsec = ctx.side.section("Həyatdan misal");
        const scChips = rsec.chips({label: "Vəziyyət", options: SCENARIOS.map(s => ({value: s.id, label: s.label})), value: st.sc,
            onChange: v => { st.sc = v; st.rl = scenarioLine(); const s = scenario(); st.carX = Math.round(s.xmax * 0.4); st.walletY = Math.round(s.ymax * 0.6); syncAll(); ctx.changed(); }});
        const rNote = rsec.note("", "key");
        const carSlider = rsec.slider({label: "Marker (x oxu)", min: 0, max: 20, step: 0.5, value: st.carX, format: v => D.fmtN(v),
            onInput: v => { st.carX = v; }, onChange: () => ctx.changed()});
        void scChips;

        const tools = ctx.side.section("Alətlər").row();
        tools.button({label: "Jurnala yaz", kind: "primary", onClick: () => logRow()});
        tools.button({label: "Nöqtələri göstər", onClick: () => { for (const L of editable()) { L.xa = 1e9; L.xb = 1e9 + 1; } keepPointsVisible(); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Nöqtələri (A, B) sürükləyin — xətt onlardan keçir. Xəttin özünü tutub sürüşdürün — b dəyişir. Dairəvi dəstəklə xətti (0; b) ətrafında fırladın — k dəyişir. Bənövşəyi üçbucağı xətt boyunca aparın: k = Δy / Δx.");

        const chart = ctx.bottom.chart({title: "Meyl bucağı: tg α = k", x: {label: "k", min: -5, max: 5}, y: {label: "α, °", min: 0, max: 180},
            series: [{id: "pos", color: "#94a3b8"}, {id: "neg", color: "#94a3b8"}, {id: "cur", color: D.COLORS.dy, type: "dots"}, {id: "log", color: D.COLORS.l1, type: "dots"}]});
        const pos = [], neg = [];
        for (let k = 0; k <= 5.001; k += 0.1) pos.push([k, Math.atan(k) * DEG]);
        for (let k = -5; k < -0.05; k += 0.1) neg.push([k, 180 + Math.atan(k) * DEG]);
        chart.set("pos", pos); chart.set("neg", neg);
        if (Array.isArray(sv.chart)) chart.set("log", sv.chart);
        const table = ctx.bottom.table({columns: ["#", "Rejim", "Funksiya", "k", "b", "Sıfır", "α"], empty: "Qurduğunuz funksiyaları «Jurnala yaz» ilə qeyd edin."});
        if (sv.rows) table.load(sv.rows);

        // ── sinxronizasiya ───────────────────────────────────────────────
        const alpha = k => (k >= 0 ? Math.atan(k) : Math.PI + Math.atan(k)) * DEG;
        function syncSliders() {
            const L = cur();
            if (L) { kSlider.set(kit.fx.clamp(L.k, Number(kSlider.input.min), Number(kSlider.input.max))); bSlider.set(kit.fx.clamp(L.b, Number(bSlider.input.min), Number(bSlider.input.max))); }
            syncReadouts();
        }
        function syncReadouts() {
            const L = st.mode === "table" ? (st.tbl.reveal > 0 ? tfn() : null) : cur();
            if (!L) { ["k", "b", "y0", "x0", "a", "mono"].forEach(id => read.set(id, "—")); return; }
            read.set("k", D.fracText(L.k));
            read.set("b", D.fmtN(L.b, 3));
            read.set("y0", `(0; ${D.fmtN(L.b)})`);
            read.set("x0", near(L.k, 0) ? (near(L.b, 0) ? "hər x" : "yoxdur") : `x = ${D.numText(-L.b / L.k)}`);
            read.set("a", `${D.fmtN(alpha(L.k), 1)}°`);
            read.set("mono", near(L.k, 0) ? "sabit (k = 0)" : L.k > 0 ? "artan ↗ (k > 0)" : "azalan ↘ (k < 0)");
            chart.set("cur", Math.abs(L.k) <= 5 ? [[L.k, alpha(L.k)]] : []);
            const [a, c] = st.lines;
            if (st.mode === "free" && st.two) {
                let s;
                if (near(a.k, c.k)) s = near(a.b, c.b) ? "Xətlər üst-üstə düşür (k₁ = k₂, b₁ = b₂) — sonsuz sayda həll." : `Paralel: k₁ = k₂ = ${D.numText(a.k)} — sistemin həlli yoxdur.`;
                else {
                    const x = (c.b - a.b) / (a.k - c.k);
                    s = `${D.eqText(a.k, a.b)} və ${D.eqText(c.k, c.b)} → x = ${D.numText(x)}; y = ${D.numText(a.k * x + a.b)}.`;
                    if (near(a.k * c.k, -1)) s += " Perpendikulyar: k₁·k₂ = −1.";
                }
                sysNote.set(s);
                if (near(a.k, c.k) && !near(a.b, c.b)) ctx.complete?.("parallel");
            }
            if (st.mode === "real") {
                const sc = scenario(), y = st.rl.k * st.carX + st.rl.b;
                rNote.set(`${sc.text} ${D.fmtN(st.carX)} ${sc.ux} → ${D.fmtN(y)} ${sc.uy}.`);
            }
        }
        function syncAll() {
            getView(); keepPointsVisible();
            const m = st.mode, free = m === "free";
            modeChips.set(m);
            [presetChips, twoToggle].forEach(c => { c.el.hidden = !free; });
            activeChips.el.hidden = !(free && st.two);
            [kSlider, bSlider].forEach(s => { s.el.hidden = m === "table"; s.disable(m === "quest"); });
            triToggle.el.hidden = m === "table";
            zoomSlider.el.hidden = m === "real";
            sys.host.hidden = !(free && st.two);
            tbl.sec.host.hidden = m !== "table"; qsec.host.hidden = m !== "quest"; rsec.host.hidden = m !== "real";
            const real = m === "real", sc = scenario();
            kSlider.el.querySelector("label").textContent = real ? `k — ${sc.kName}` : m === "quest" ? "Bucaq əmsalı k (tapşırıqda bağlıdır)" : "Bucaq əmsalı k";
            bSlider.el.querySelector("label").textContent = real ? `b — ${sc.bName}` : "Sərbəst hədd b";
            Object.assign(bSlider.input, real ? {min: 0, max: sc.ymax, step: 0.5} : {min: -10, max: 10, step: 0.5});
            Object.assign(carSlider.input, {max: sc.xmax});
            carSlider.set(st.carX);
            if (m === "table") tbl.render();
            if (m === "quest") { qNote.set(`Bu xətti qurun: ${D.eqText(st.q.k, st.q.b)}`); qScore.set(`Xal: ${st.q.score} / ${st.q.tries} · ardıcıl düz: ${st.q.streak}`); }
            zoomSlider.set(st.R); snapToggle.set(st.snap); triToggle.set(st.tri);
            syncSliders();
        }
        function setMode(m) {
            st.mode = m; hover = null;
            if (m === "table" && st.R < 8) st.R = 10;
            if (m === "quest" && !st.q.tries && !st.q.score) newQuest(true);
            syncAll(); ctx.changed();
            ctx.hint({
                free: "Nöqtələri, xətti və fırlatma dəstəyini sürükləyin.",
                table: "x sütununa klikləyin və nöqtəni düzgün hündürlüyə çəkin.",
                quest: "Nöqtələri və dəstəyi sürükləyərək hədəf xətti qurun, sonra «Yoxla».",
                real: "Markeri x oxu boyunca, sarı nişanı y oxu boyunca sürükləyin — qiyməti qrafikdən oxuyun.",
            }[m]);
        }

        // ── tapşırıq ─────────────────────────────────────────────────────
        function newQuest(silent) {
            const L = st.lines[0];
            let k, b;
            do { k = QUEST_K[Math.floor(Math.random() * QUEST_K.length)]; b = Math.round(Math.random() * 10 - 5); }
            while (near(k, L.k) && near(b, L.b));
            Object.assign(st.q, {k, b, hinted: false, ghost: 0, next: 0});
            if (!silent) { syncAll(); ctx.changed(); }
        }
        function checkQuest() {
            const L = st.lines[0], q = st.q;
            if (q.next > 0) return;
            q.tries++;
            const kOk = near(L.k, q.k), bOk = near(L.b, q.b);
            if (kOk && bOk) {
                if (!q.hinted) q.score++;
                if (q.score >= 3) ctx.complete?.("quest");
                q.streak++; q.next = 1.6;
                ctx.toast(q.hinted ? "Düzdür! (İpucu ilə — xal verilmədi.)" : `Düzdür! +1 xal. Ardıcıl: ${q.streak}`, {kind: "ok"});
                stage.shake(3, 0.25);
                logRow("Tapşırıq");
            } else {
                q.streak = 0;
                const msg = kOk ? `Meyl düzdür. Xətti sürüşdürün: o, Oy oxunu (0; ${D.fmtN(q.b)}) nöqtəsində kəsməlidir.`
                    : bOk ? `Oy ilə kəsişmə düzdür. Dəstəklə fırladın: x 1 artanda y ${D.numText(q.k)} dəyişməlidir.`
                        : "Hər iki əmsalı yoxlayın: əvvəlcə Oy ilə kəsişmə (0; b), sonra meyl Δy/Δx.";
                ctx.toast(msg, {kind: "warn"});
            }
            syncAll(); ctx.changed();
        }

        function logRow(label, fixed) {
            const L = fixed || (st.mode === "table" ? null : cur());
            if (!L) { ctx.toast("Əvvəlcə cədvəli doldurub yoxlayın.", {kind: "warn"}); return; }
            const n = table.rows().length + 1;
            const mode = label || MODES.find(m => m.value === st.mode).label;
            const x0 = near(L.k, 0) ? "—" : D.numText(-L.b / L.k);
            table.add([n, mode, D.eqText(L.k, L.b), D.numText(L.k), D.numText(L.b), x0, `${D.fmtN(alpha(L.k), 1)}°`]);
            if (Math.abs(L.k) <= 5) chart.add("log", L.k, alpha(L.k));
            if (label === "Cədvəl") ctx.complete?.("table");
            checkTasks();
            ctx.announce(`Jurnala yazıldı: ${D.eqText(L.k, L.b)}`);
            ctx.changed();
        }

        // Jurnal sətirləri [#, rejim, funksiya, k, …]: k mətni «−…» mənfi, «0» sıfır.
        function checkTasks() {
            const ks = table.rows().map(r => String(r[3]));
            if (ks.length < 5) return;
            const neg = ks.some(k => k.startsWith("−")), zero = ks.some(k => k === "0"), posK = ks.some(k => k !== "0" && !k.startsWith("−"));
            if (neg && zero && posK) ctx.complete?.("conclude");
        }

        const used = new Set();
        checkTasks();
        if (st.q.score >= 3) ctx.complete?.("quest");
        getView();
        if (st.mode === "table") tbl.render();
        syncAll();
        if (!ctx.saved) ctx.hint("A və B nöqtələrini sürükləyin — xətt onlardan keçir.");
        return {
            save: () => ({
                mode: st.mode, R: st.R, snap: st.snap, tri: st.tri, two: st.two, active: st.active, triX: st.triX,
                lines: st.lines.map(l => ({...l})), sc: st.sc, rl: {...st.rl}, carX: st.carX, walletY: st.walletY,
                tbl: {fn: st.tbl.fn, ys: st.tbl.ys.slice()},
                q: {k: st.q.k, b: st.q.b, score: st.q.score, tries: st.q.tries, streak: st.q.streak, hinted: st.q.hinted},
                rows: table.rows(), chart: chart.data().log,
            }),
            reset() {
                Object.assign(st, {mode: "free", R: 10, snap: true, tri: true, two: false, active: 0, triX: -4, sc: "taxi", carX: 8, walletY: 10});
                st.lines[0] = {k: 0.5, b: 1, xa: -6, xb: 2}; st.lines[1] = {k: -2, b: 4, xa: -1, xb: 3};
                st.rl = scenarioLine();
                Object.assign(st.tbl, {fn: 0, ys: [], ok: [], reveal: 0});
                Object.assign(st.q, {score: 0, tries: 0, streak: 0, hinted: false, ghost: 0, next: 0});
                twoToggle.set(false); activeChips.set(0); presetChips.set(null); scChips.set("taxi");
                table.clear(); chart.clear("log");
                syncAll(); ctx.changed();
            },
            destroy() {},
        };
    },
};
