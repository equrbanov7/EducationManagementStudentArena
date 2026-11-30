// Riyaziyyat · Funksiya qrafikləri. İstifadəçi öz funksiyasını məktəb yazılışı ilə yazır («2x² − 3x + 1»,
// «a·sin(bx + c)», «1/x», «√(x + 2)», «|x|»), qrafik koordinat müstəvisində qurulur (5 funksiyaya qədər).
// Model: y = f(x) kit.mathexpr ilə təhlükəsiz hesablanır (eval yoxdur); x-dən başqa hər hərf parametrdir
// (−10 … 10, addım 0,1). Sıfırlar, ekstremumlar, kəsişmələr, təyin oblastı və monotonluq görünən pəncərədə
// ədədi üsulla tapılır; meyl — mərkəzi fərqlə f′(x); sahə — Simpson üsulu ilə işarəli ∫ₐᵇ f(x) dx.
// «Qrafik üzrə sür» oyuncaq modeldir: sürtünməsiz məftildə muncuq, v² = v₀² + 2g(h₀ − h) (bax grapher_ride.js).
import {HOME, PALETTE, PLANE, THEMES, clamp, createView, drawBoard, drawGrid, font, inPlane, makeFmt} from "./grapher_view.js";
import * as D from "./grapher_draw.js";
import {analyze, asQuadratic, describe, intersectAll} from "./grapher_analysis.js";
import {createRide, drawCart, drawTrail} from "./grapher_ride.js";
import {buildPanel, STEPS} from "./grapher_panel.js";
import {KIND, MAX_FNS, PRESETS, START, TASKS} from "./grapher_presets.js";

const P = PLANE, finite = Number.isFinite;
const HINT = "Sağda öz funksiyanızı yazın, ▶ ilə parametri canlandırın və ya arabanı «Sür» ilə buraxın.";

export default {
    id: "grapher",
    title: "Funksiya qrafikləri",
    goal: "İstədiyiniz funksiyanı yazın — qrafiki dərhal qurulsun: parametrləri canlandırın, sıfırları, ekstremumları və kəsişmələri tapın, toxunanla meyli ölçün.",
    tasks: TASKS,
    mount(ctx) {
        const {stage, kit} = ctx, M = kit.mathexpr, fx = kit.fx;
        const N = makeFmt(kit.fmt), view = createView(), ride = createRide();
        const st = {
            fns: [], sel: null, editing: null, scope: {}, anim: {}, preview: null, equal: true, dark: false, markers: true,
            trace: {on: true, x: 1.5}, tangent: false, area: {on: false, a: -1, b: 2}, journal: [], step: 1,
        };
        let uid = 0, ver = 0, hover = null, drag = null, wind = null, saveTimer = 0, soundT = 0;
        let A = {by: new Map(), markers: []}, dirtyA = true, lastA = 0, costA = 0, dirtyV = true, lastV = 0, paramKey = null, viewKey = "";
        const particles = stage.add(fx.createParticles({z: 60}));
        const theme = () => (st.dark ? THEMES.dark : THEMES.light);
        const colorOf = f => (st.dark ? fx.mix(f.color, "#ffffff", 0.3) : f.color);
        const selFn = () => st.fns.find(f => f.id === st.sel) || null;
        const shown = () => st.fns.filter(f => f.visible);
        const val = (f, x) => f.c.fn(x, st.scope);
        const slope = (f, x) => M.derivative(f.c.fn, x, st.scope);
        const zd = () => clamp(Math.ceil(Math.log10(Math.max(view.ux, view.uy) / 5)), 2, 3);
        const Nz = (v, d) => N(v, d ?? zd());
        const snapX = x => { const s = view.snap(); return +(Math.round(x / s) * s).toFixed(9); };
        const touch = () => { ver++; dirtyA = dirtyV = true; };
        const nextColor = () => PALETTE.find(col => !st.fns.some(f => f.color === col)) || PALETTE[st.fns.length % PALETTE.length];
        // kit-in yazılışında «a·sin(x)» → «asin(x)» olur (arcsin kimi oxunur) — hərfdən sonra funksiya gələndə «·» qoyuruq.
        const FN_RE = /(arcsin|arccos|arcctg|arctg|arctan|floor|round|cbrt|log2|sign|ceil|sin|cos|ctg|cot|tan|abs|exp|sgn|log|tg|ln|lg)\(|./gu;
        const compile = src => { const c = M.compile(src); if (c.ok) c.text = c.text.replace(FN_RE, (m, fn, i, all) => (fn && i > 0 && /[a-zπ]/.test(all[i - 1]) ? "·" + m : m)); return c; };
        const paramNote = (...fs) => [...new Set(fs.flatMap(f => f.c.params))].sort().map(n => `${n} = ${N(st.scope[n])}`).join("; ");

        // ── funksiyalar ──────────────────────────────────────────────────
        function makeFn(src, {color, visible = true} = {}) {
            const c = compile(src);
            return c.ok ? {id: ++uid, src, c, visible: visible !== false, reveal: 0, segs: null, key: "", color: PALETTE.includes(color) ? color : nextColor()} : null;
        }
        function refresh(save = true) {
            const names = [...new Set(st.fns.flatMap(f => f.c.params))].sort();
            for (const n of names) if (!finite(st.scope[n])) st.scope[n] = 1;
            for (const n of Object.keys(st.scope)) if (!names.includes(n)) { delete st.scope[n]; delete st.anim[n]; }
            if (!st.fns.some(f => f.id === st.sel)) { st.sel = (shown()[0] || st.fns[0])?.id ?? null; if (ride.on) endRide(""); }
            if (!st.fns.some(f => f.id === st.editing)) st.editing = null;
            ui.renderList();
            if (names.join() !== paramKey) { paramKey = names.join(); ui.renderParams(names); }
            touch(); computeAnalysis();
            if (save) ctx.changed();
        }
        function loadSet(sources, scope) {
            st.fns = []; st.scope = {...scope}; st.anim = {}; st.preview = null; st.editing = null; paramKey = null;
            for (const src of sources) { const f = makeFn(src); if (f) st.fns.push(f); }
            st.sel = st.fns[0]?.id ?? null;
            ui.input.set(""); ui.input.message("");
            refresh();
        }
        const fail = msg => { ui.input.message(msg, "error"); ctx.sound?.play("error"); };

        // ── jurnal ───────────────────────────────────────────────────────
        function burst(x, y, color) {
            const p = {x: view.sx(x), y: view.sy(y)};
            if (!inPlane(p)) return;
            particles.emit({...p, kind: "ring", size: 6, grow: 110, life: 0.45, color});
            particles.emit({...p, kind: "spark", count: 10, spread: 6.283, speed: 150, life: 0.45, size: 3, color, drag: 2});
        }
        function addRow(kind, f, x, y, {g = null, note = "", xText = null, quiet = false} = {}) {
            const name = `y = ${f.c.text}` + (g ? `  ∩  y = ${g.c.text}` : ""), p = paramNote(...(g ? [f, g] : [f]));
            const cells = [KIND[kind], xText ?? N(x, 3), N(y, 3), note || "—", name + (p ? `   [${p}]` : "")], key = cells.join("|");
            if (st.journal.some(r => r.cells.join("|") === key)) { if (!quiet) ctx.toast("Bu nöqtə artıq jurnaldadır.", {kind: "warn"}); return false; }
            st.journal.push({cells, k: kind, s: g ? [f.src, g.src] : [f.src], p, q: kind === "zero" && !!asQuadratic(f.c.fn, st.scope)});
            if (st.journal.length > 60) st.journal.shift();
            ui.journal(st.journal);
            burst(x, kind === "area" ? 0 : y, colorOf(f));
            ctx.sound?.play("tick");
            ctx.announce(`${KIND[kind]}: x = ${xText ?? N(x, 3)}, y = ${N(y, 3)}`);
            checkTasks(); ctx.changed();
            return true;
        }
        const recordMarker = (m, quiet) => addRow(m.kind, m.f, m.x, m.y, {g: m.g, quiet});
        function recordTrace() {
            const f = selFn(), x = st.trace.x, y = f ? val(f, x) : NaN;
            if (!f || !st.trace.on) return ctx.toast("Əvvəlcə funksiya seçin və iz nöqtəsini açın.", {kind: "warn"});
            if (!finite(y)) return ctx.toast("Bu nöqtədə funksiya təyin olunmayıb.", {kind: "warn"});
            return st.tangent ? addRow("slope", f, x, y, {note: `k = f′(x) = ${N(slope(f, x), 3)}`}) : addRow("point", f, x, y);
        }
        function integral(f) {
            const lo = Math.min(st.area.a, st.area.b), hi = Math.max(st.area.a, st.area.b), a = A.by.get(f.id);
            if (a && (a.poles.some(p => p >= lo && p <= hi) || a.gaps.some(gp => gp.a < hi && gp.b > lo))) return NaN;
            return M.integrate(f.c.fn, lo, hi, st.scope) * (st.area.a <= st.area.b ? 1 : -1);
        }
        function checkTasks() {
            const J = st.journal, zq = new Map();
            for (const r of J) if (r.k === "zero" && r.q) { const k = r.s[0] + "|" + r.p; zq.set(k, (zq.get(k) || new Set()).add(r.cells[1])); }
            if ([...zq.values()].some(s => s.size >= 2)) ctx.complete?.("zeros");
            if (J.some(r => r.k === "isect")) ctx.complete?.("intersect");
            if (J.some(r => r.k === "slope")) ctx.complete?.("slope");
            if (J.length >= 5 && new Set(J.flatMap(r => r.s)).size >= 3) ctx.complete?.("conclude");
        }
        function checkTouch() {
            for (const f of shown()) {
                const q = f.c.params.length ? asQuadratic(f.c.fn, st.scope) : null;
                if (q && Math.abs(q.D) < 1e-7 * (1 + q.b * q.b + Math.abs(4 * q.a * q.c))) ctx.complete?.("touch");
            }
        }

        // ── sürüş ────────────────────────────────────────────────────────
        function startRide() {
            const f = selFn();
            if (!f?.visible) return ctx.toast("Əvvəlcə funksiya qurun və seçin.", {kind: "warn"});
            ride.show = true;
            if (!ride.start(f.c.fn, st.scope)) return ctx.toast("Başlanğıc nöqtədə funksiya təyin olunmayıb — x₀-ı dəyişin.", {kind: "warn"});
            wind = ctx.sound?.loop("wind", {volume: 0.05, pitch: 0.8}) || null;
            ctx.sound?.play("whoosh"); ctx.hint(""); ui.sync();
            return true;
        }
        function endRide(reason) {
            if (!ride.on) return;
            const x = view.sx(ride.x), y = view.sy(ride.y);
            ride.stop(); wind?.stop(); wind = null;
            if (reason === "edge") {
                particles.emit({x, y: y - 10, kind: "smoke", count: 10, spread: 3, speed: 60, life: 0.9, size: 12, grow: 20, color: "rgba(100,116,139,.5)"});
                ctx.sound?.play("thud"); ctx.toast("Yol bitdi — funksiya burada təyin olunmayıb.", {kind: "warn"});
            } else if (reason === "out") { ctx.sound?.play("whoosh", {pitch: 0.7}); ctx.toast("Araba pəncərədən çıxdı — yenidən «Sür» basın və ya pəncərəni kiçildin."); }
            else if (reason === "still") ctx.toast("Araba tarazlıqdadır — onu yamaca qoyun və ya başlanğıc sürət verin.", {kind: "warn"});
            ui.sync();
        }
        /** x nöqtəsi w pəncərəsində görünmürsə (və ya f orada təyin olunmayıbsa) görünən başqa x qaytarır. */
        function visibleX(f, x0, w, tries) {
            const hx = P.w / 2 / w.ux, hy = P.h / 2 / w.uy;
            const ok = x => { const y = val(f, x); return finite(y) && Math.abs(x - w.cx) < hx * 0.93 && y > w.cy - hy * 0.94 && y < w.cy + hy * 0.8; };
            return ok(x0) ? x0 : tries.map(t => +(w.cx + hx * t).toFixed(1)).find(ok) ?? x0;
        }
        /** Arabanı və iz nöqtəsini pəncərədə görünən yerə qoy (w — hədəf pəncərə). */
        function place(f, w = view) {
            if (!f) return;
            if (!ride.on) { ride.x0 = visibleX(f, ride.x0, w, [-0.5, -0.7, -0.3, -0.1, 0.2, 0.5, 0.7, -0.85, 0]); ui.rideX.set(ride.x0); }
            st.trace.x = visibleX(f, st.trace.x, w, [0.3, 0.15, 0.45, 0.6, -0.15, -0.3, 0.75, 0.05]); ui.traceX.set(st.trace.x);
        }
        function cartPos(f) {
            const x = ride.on ? ride.x : ride.x0, y = ride.on ? ride.y : val(f, x), d = slope(f, x);
            return finite(y) ? {x: view.sx(x), y: view.sy(y), ang: Math.atan2(-(finite(d) ? d : 0) * view.uy, view.ux)} : null;
        }

        // ── panel əmrləri ────────────────────────────────────────────────
        const api = {
            preview(text) {
                const t = text.trim(), c = t ? compile(t) : null;
                st.preview = null;
                if (!c) return ui.input.message("");
                if (!c.ok) return ui.input.message(c.error);                 // yazarkən: səssiz, qırmızısız
                st.preview = {c, scope: {...Object.fromEntries(c.params.map(n => [n, 1])), ...st.scope}, color: st.fns.find(f => f.id === st.editing)?.color || nextColor()};
                return ui.input.message(`y = ${c.text}` + (c.params.length ? `   (parametrlər: ${c.params.join(", ")})` : ""), "ok");
            },
            submit(text) {
                const c = compile(text);
                if (!c.ok) return fail(c.error);
                let f = st.fns.find(x => x.id === st.editing);
                if (!f && st.fns.length >= MAX_FNS) return fail(`Ən çox ${MAX_FNS} funksiya ola bilər — əvvəlcə birini silin.`);
                if (f) Object.assign(f, {src: text, c, visible: true, reveal: 0}); else { f = makeFn(text); st.fns.push(f); }
                st.sel = st.editing = f.id; st.preview = null;
                ui.input.message(`Quruldu: y = ${c.text}`, "ok"); ui.presets.set(null);
                ctx.sound?.play("ding"); ctx.hint(""); ctx.complete?.("own");
                refresh();
                return place(f);
            },
            newFn() { st.editing = null; st.preview = null; ui.input.set(""); ui.input.message(""); ui.renderList(); ui.input.focus(); },
            select(id) {
                const f = st.fns.find(x => x.id === id);
                if (!f) return;
                if (ride.on && id !== st.sel) endRide("");
                st.sel = st.editing = id; st.preview = null;
                ui.input.set(f.src); ui.input.message(""); ui.renderList(); updateReadouts(); place(f); ctx.changed();
            },
            toggle(id) { const f = st.fns.find(x => x.id === id); if (!f) return; f.visible = !f.visible; f.reveal = 0; if (ride.on && id === st.sel) endRide(""); refresh(); },
            remove(id) {
                st.fns = st.fns.filter(f => f.id !== id);
                if (st.editing === id) { ui.input.set(""); ui.input.message(""); st.preview = null; }
                ctx.sound?.play("pop", {pitch: 0.7}); refresh();
            },
            setParam(name, v) { st.scope[name] = v; if (st.anim[name]) { delete st.anim[name]; ui.setAnim(name, false); } touch(); checkTouch(); },
            toggleAnim(name) {
                if (st.anim[name]) { delete st.anim[name]; st.scope[name] = Math.round(st.scope[name] * 10) / 10; ui.setParam(name, st.scope[name]); touch(); }
                else st.anim[name] = {dir: 1, lim: Math.abs(st.scope[name]) > 5 ? 10 : 5};
                ui.setAnim(name, !!st.anim[name]); ctx.sound?.play("click"); ctx.hint(""); ctx.changed();
            },
            preset(value) {
                const p = PRESETS.find(x => x.value === value);
                if (!p) return;
                endRide("");
                st.equal = p.equal !== false;
                const w = p.win ? view.windowTo(...p.win) : {...HOME};
                if (st.equal) w.uy = w.ux;
                Object.assign(ride, {x0: +(w.cx - 300 / w.ux).toFixed(1), v0: 0}, p.ride);
                stage.tween(view, w, 0.5);
                st.trace.x = +(w.cx + 180 / w.ux).toFixed(1);
                loadSet(p.fns, p.scope || {});
                place(selFn(), w);
                ui.sync(); ctx.sound?.play("pop"); ctx.hint("");
            },
            tool(key, v) {
                if (key === "trace" || key === "area") st[key].on = v; else st[key] = v;
                if (key === "tangent" && v) st.trace.on = true;
                if (key === "trace" && !v) st.tangent = false;
                if (key === "equal" && v) stage.tween(view, {uy: view.ux}, 0.35);
                if (key === "area" && v && (Math.min(st.area.a, st.area.b) < view.xmin || Math.max(st.area.a, st.area.b) > view.xmax)) Object.assign(st.area, {a: snapX(view.wx(P.x + P.w * 0.4)), b: snapX(view.wx(P.x + P.w * 0.62))});
                ui.sync(); ctx.sound?.play("click"); ctx.changed();
            },
            traceX(v) { st.trace.x = v; },
            bound(which, v) { st.area[which] = v; },
            record(kind) {
                const f = selFn();
                if (!f) return ctx.toast("Əvvəlcə funksiya qurun.", {kind: "warn"});
                if (kind === "trace") return recordTrace();
                if (kind === "area") { const lo = Math.min(st.area.a, st.area.b), hi = Math.max(st.area.a, st.area.b); return addRow("area", f, (lo + hi) / 2, integral(f), {xText: `[${N(lo)}; ${N(hi)}]`, note: "∫ f(x) dx"}); }
                if (dirtyA) computeAnalysis();
                const want = m => (kind === "isect" ? m.kind === "isect" && (m.f === f || m.g === f) : m.f === f && (kind === "zero" ? m.kind === "zero" : m.kind === "max" || m.kind === "min"));
                const list = A.markers.filter(want).slice(0, 8);
                if (!list.length) return ctx.toast("Pəncərədə belə nöqtə yoxdur.", {kind: "warn"});
                const n = list.filter(m => recordMarker(m, true)).length;
                return ctx.toast(n ? `${n} nöqtə jurnala yazıldı.` : "Bu nöqtələr artıq jurnaldadır.", {kind: n ? "ok" : "warn"});
            },
            rideToggle() { if (ride.on) endRide(""); else startRide(); },
            ride(key, v) { ride[key] = v; if (ride.on && key !== "mu") endRide(""); if (key === "show") { ctx.sound?.play("click"); ctx.changed(); } },
            pan(dx, dy) { view.pan(dx * 80, dy * 80); ctx.changed(); },
            zoom(k) { stage.tween(view, {ux: clamp(view.ux * k, 0.5, 40000), uy: clamp(view.uy * k, 0.5, 40000)}, 0.22); ctx.sound?.play("click"); ctx.changed(); },
            home() { stage.tween(view, {...HOME}, 0.45); ctx.sound?.play("click"); ctx.changed(); },
            scale(axis, k) { st.equal = false; ui.tEqual.set(false); stage.tween(view, axis === "x" ? {ux: clamp(view.ux * k, 0.5, 40000)} : {uy: clamp(view.uy * k, 0.5, 40000)}, 0.22); ctx.changed(); },
            undoRow() { if (st.journal.pop()) { ui.journal(st.journal); ctx.changed(); } },
            clearJournal() { st.journal = []; ui.journal(st.journal); ctx.changed(); },
            step(s) { st.step = s; dirtyV = true; },
        };

        // ── saxlanmış vəziyyətin bərpası (sadə dəyərlər paneldən əvvəl) ──
        const sv = ctx.saved && Array.isArray(ctx.saved.fns) ? ctx.saved : null;
        if (sv) {
            for (const k of ["equal", "dark", "markers", "tangent"]) if (typeof sv[k] === "boolean") st[k] = sv[k];
            if (finite(sv.trace?.x)) st.trace = {on: sv.trace.on !== false, x: sv.trace.x};
            if (finite(sv.area?.a) && finite(sv.area?.b)) st.area = {on: !!sv.area.on, a: sv.area.a, b: sv.area.b};
            if (STEPS.includes(sv.step)) st.step = sv.step;
            if (sv.ride) Object.assign(ride, {show: sv.ride.show !== false, x0: finite(sv.ride.x0) ? sv.ride.x0 : -4.2, v0: clamp(Number(sv.ride.v0) || 0, -10, 10), mu: clamp(Number(sv.ride.mu) || 0, 0, 1)});
            if (Array.isArray(sv.journal)) st.journal = sv.journal.filter(r => Array.isArray(r?.cells) && r.cells.length === 5).slice(-60)
                .map(r => ({cells: r.cells.map(String), k: String(r.k), s: Array.isArray(r.s) ? r.s.map(String) : [], p: String(r.p ?? ""), q: !!r.q}));
            view.load(sv.view);
        }
        const ui = buildPanel(ctx, st, ride, api, N);
        if (sv) {
            for (const [k, v] of Object.entries(sv.scope || {})) if (/^[a-z]$/.test(k) && finite(v)) st.scope[k] = clamp(v, -10, 10);
            for (const s of sv.fns.slice(0, MAX_FNS)) { const f = makeFn(String(s?.src ?? ""), s || {}); if (f) st.fns.push(f); }
            st.sel = st.fns[sv.sel]?.id ?? null;
            refresh(false);
        } else { loadSet(START.fns, START.scope); ctx.hint(HINT); }
        ui.journal(st.journal); ui.sync();

        // ── təhlil, göstəricilər, qiymətlər cədvəli ──────────────────────
        function computeAnalysis() {
            dirtyA = false; lastA = performance.now();
            const vis = shown(), sel = selFn(), xmin = view.xmin, xmax = view.xmax, span = view.ymax - view.ymin;
            const by = new Map(), markers = [];
            for (const f of vis) {
                const a = analyze(M, f.c.fn, st.scope, xmin, xmax, span);
                by.set(f.id, a);
                for (const x of a.zeros) markers.push({kind: "zero", x, y: 0, f});
                if (a.yint != null && Math.abs(a.yint) > 1e-9) markers.push({kind: "yint", x: 0, y: a.yint, f, dup: a.extrema.some(e => Math.abs(e.x) < 1e-6)});
                for (const e of a.extrema) markers.push({kind: e.kind, x: e.x, y: e.y, f, dup: Math.abs(e.y) < 1e-7});
            }
            if (sel && !sel.visible) by.set(sel.id, analyze(M, sel.c.fn, st.scope, xmin, xmax, span));
            for (const p of intersectAll(M, vis, st.scope, xmin, xmax)) markers.push({kind: "isect", x: p.x, y: p.y, f: p.f, g: p.g});
            A = {by, markers};
            costA = performance.now() - lastA;
            updateReadouts();
        }
        function updateReadouts() {
            const f = selFn(), d = describe(f ? A.by.get(f.id) : null, N);
            ui.read.set("fn", f ? `y = ${f.c.text}` : "—");
            for (const k of ["domain", "zeros", "extrema", "yint", "mono"]) ui.read.set(k, d[k]);
        }
        function updateValues() {
            dirtyV = false; lastV = performance.now();
            const vis = shown(), rows = [];
            for (let i = Math.round(10 / st.step); i >= 0 && vis.length; i--) { const x = -5 + i * st.step; rows.push([N(x), ...vis.map(f => N(val(f, x), 3))]); }
            ui.values(["x", ...vis.map(f => `y = ${f.c.text}`)], rows);
        }
        function segsOf(f) {
            const key = viewKey + "|" + ver;
            if (f.key !== key) { f.key = key; f.segs = M.segments(f.c.fn, view.xmin, view.xmax, view.ymin, view.ymax, st.scope, 900); }
            return f.segs;
        }

        // ── seçim (hit test) və jestlər ──────────────────────────────────
        function pick(p) {
            if (!inPlane(p)) return null;
            const b = D.buttonAt(p), f = selFn()?.visible ? selFn() : null;
            if (b) return {kind: "btn", id: b.id};
            if (f && ride.show && !ride.on) { const c = cartPos(f); if (c && Math.hypot(p.x - c.x, p.y - c.y + 16) < 28) return {kind: "cart"}; }
            if (f && st.trace.on) { const y = val(f, st.trace.x); if (finite(y) && Math.hypot(p.x - view.sx(st.trace.x), p.y - view.sy(y)) < 17) return {kind: "trace"}; }
            if (f && st.area.on) {
                const hy = clamp(view.sy(0), P.y + 26, P.y + P.h - 26);
                for (const which of ["a", "b"]) { const dx = Math.abs(p.x - view.sx(st.area[which])); if (dx < 6 || (dx < 15 && Math.abs(p.y - hy) < 20)) return {kind: "bound", which}; }
            }
            let best = null, bd = 12;
            if (st.markers) for (const m of A.markers) { const d = m.dup ? 99 : Math.hypot(p.x - view.sx(m.x), p.y - view.sy(m.y)); if (d < bd) { bd = d; best = m; } }
            if (best) return {kind: "marker", m: best};
            bd = 10;
            for (const g of shown()) for (const dx of [-6, -3, 0, 3, 6]) {
                const y = val(g, view.wx(p.x + dx)), d = finite(y) ? Math.hypot(dx, view.sy(y) - p.y) - (g.id === st.sel ? 1.5 : 0) : 99;
                if (d < bd) { bd = d; best = g; }
            }
            return best ? {kind: "curve", f: best} : {kind: "pan"};
        }
        function setTrace(wx) {
            const f = selFn();
            let x = snapX(wx);
            if (f) for (const m of A.markers) if ((m.f === f || m.g === f) && Math.abs(view.sx(m.x) - view.sx(wx)) < 7) x = m.x;
            st.trace.x = x; ui.traceX.set(x);
        }
        stage.add({
            z: 10, x: 0, y: 0, hit: inPlane, onClick() {},
            get cursor() { const k = (drag || pick(stage.pointer))?.kind; return k === "pan" || !k ? "grab" : k === "trace" || k === "cart" || k === "bound" ? "ew-resize" : "pointer"; },
            onPointerDown(p) {
                const t = pick(p);
                if (!t) return null;
                stage.canvas.focus({preventScroll: true});
                let moved = 0, last = p;
                const track = q => { moved += Math.hypot(q.x - last.x, q.y - last.y); const d = {x: q.x - last.x, y: q.y - last.y}; last = q; return d; };
                const panMove = q => { const d = track(q); view.pan(d.x, d.y); };
                const done = () => { drag = null; ctx.changed(); };
                drag = t; ctx.hint("");
                if (t.kind === "btn") return {up: q => { drag = null; if (D.buttonAt(q)?.id === t.id) ({in: () => api.zoom(1.25), out: () => api.zoom(0.8), home: api.home})[t.id](); }};
                if (t.kind === "cart") return {move: q => { ride.x0 = snapX(view.wx(q.x)); ui.rideX.set(ride.x0); }, up: done};
                if (t.kind === "trace") return {move: q => { track(q); setTrace(view.wx(q.x)); }, up: () => { drag = null; if (moved < 4) recordTrace(); else ctx.changed(); }};
                if (t.kind === "bound") return {move: q => { st.area[t.which] = snapX(view.wx(q.x)); (t.which === "a" ? ui.boundA : ui.boundB).set(st.area[t.which]); }, up: done};
                if (t.kind === "marker") return {move: panMove, up: () => { drag = null; if (moved < 5) recordMarker(t.m); else ctx.changed(); }};
                if (t.kind === "curve") {
                    if (t.f.id !== st.sel) api.select(t.f.id);
                    if (st.trace.on) { setTrace(view.wx(p.x)); return {move: q => setTrace(view.wx(q.x)), up: done}; }
                }
                return {move: panMove, up: done};
            },
            draw(g) { drawScene(g); },
        });
        function onWheel(e) {
            const p = stage.toLocal(e);
            if (!inPlane(p)) return;
            e.preventDefault();
            const k = Math.exp(-clamp((e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 33 : 1), -120, 120) * 0.0022);
            if ((e.shiftKey || e.altKey) && st.equal) { st.equal = false; ui.tEqual.set(false); }
            view.zoomAt(p.x, p.y, e.altKey ? 1 : k, e.shiftKey ? 1 : k);
            window.clearTimeout(saveTimer); saveTimer = window.setTimeout(() => ctx.changed(), 400);
        }
        function onKey(e) {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            const act = {ArrowLeft: () => api.pan(1, 0), ArrowRight: () => api.pan(-1, 0), ArrowUp: () => api.pan(0, 1), ArrowDown: () => api.pan(0, -1),
                "+": () => api.zoom(1.25), "=": () => api.zoom(1.25), "-": () => api.zoom(0.8), "0": api.home}[e.key];
            if (act) { e.preventDefault(); act(); }
        }
        stage.canvas.addEventListener("wheel", onWheel, {passive: false});
        stage.canvas.addEventListener("keydown", onKey);

        // ── kadr dövrü ───────────────────────────────────────────────────
        stage.on("background", g => { drawBoard(g, stage.W, stage.H, theme()); drawGrid(g, view, theme(), Nz); });
        stage.on("update", (dt, real) => {
            let animating = false;
            for (const [name, a] of Object.entries(st.anim)) {
                if (!dt) continue;
                let v = st.scope[name] + a.dir * 1.8 * dt;
                if (v > a.lim) { v = a.lim; a.dir = -1; } else if (v < -a.lim) { v = -a.lim; a.dir = 1; }
                st.scope[name] = v; ui.setParam(name, v); animating = true;
            }
            if (animating) touch();
            for (const f of st.fns) if (f.reveal < 1) f.reveal = Math.min(1, f.reveal + real / 1.1);
            const sel = selFn();
            if (ride.on && sel) {
                const end = ride.step(dt, sel.c.fn, st.scope, x => slope(sel, x), view), sp = Math.abs(ride.v);
                if (end) endRide(end);
                else if ((soundT += real) > 0.1) { soundT = 0; wind?.set({volume: clamp(sp / 14, 0.04, 0.9), pitch: 0.6 + sp / 9}); }
                if (ride.on && sp > 7 && Math.random() < 0.3) particles.emit({x: view.sx(ride.x), y: view.sy(ride.y) - 2, kind: "spark", count: 1, angle: ride.v > 0 ? Math.PI : 0, spread: 1, speed: 90, life: 0.3, size: 3, color: "#fbbf24"});
            }
            if (view.key() !== viewKey) { viewKey = view.key(); dirtyA = true; }
            const now = performance.now();
            if (dirtyA && now - lastA > Math.min(150, costA * 5)) computeAnalysis();      // ucuzdursa hər kadr, bahadırsa seyrək
            if (dirtyV && now - lastV > 260) updateValues();
            hover = drag || (stage.pointer.inside ? pick(stage.pointer) : null);
            // canlı göstəricilər
            const f = sel?.visible ? sel : null, ty = f && st.trace.on ? val(f, st.trace.x) : NaN;
            ui.read.set("trace", f && st.trace.on ? (finite(ty) ? `(${Nz(st.trace.x)}; ${Nz(ty)})` : "təyin olunmayıb") : "—");
            ui.read.set("slope", finite(ty) ? N(slope(f, st.trace.x), 3) : "—");
            ui.read.set("area", f && st.area.on ? N(integral(f), 3) : "—");
            ui.rideRead.set("v", ride.on ? Math.abs(ride.v) : "—"); ui.rideRead.set("h", ride.on ? `${N(ride.y)} m` : f && finite(val(f, ride.x0)) ? `${N(val(f, ride.x0))} m` : "—");
        });

        function drawScene(g) {
            const th = theme(), sel = selFn(), f = sel?.visible ? sel : null, clock = performance.now() / 1000;
            const idle = st.journal.length ? 0 : 0.5 + 0.5 * Math.sin(clock * 3);
            g.save();
            g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip();
            if (f && st.area.on) D.area(g, view, th, Nz, f.c.fn, st.scope, st.area.a, st.area.b, colorOf(f), integral(f), hover?.kind === "bound" ? hover.which : null);
            for (const fn of shown()) if (fn !== f) D.curve(g, view, segsOf(fn), {color: colorOf(fn), width: 3, reveal: fn.reveal});
            if (f) D.curve(g, view, segsOf(f), {color: colorOf(f), width: 4, glow: true, reveal: f.reveal});
            if (st.preview) D.curve(g, view, M.segments(st.preview.c.fn, view.xmin, view.xmax, view.ymin, view.ymax, st.preview.scope, 600), {color: st.preview.color, width: 3, dash: [9, 8], alpha: 0.75});
            const noted = [];
            const big = st.markers ? A.markers.filter(m => !m.dup && (m.f === f || m.g === f)).length : 0;
            if (st.markers) for (const m of A.markers) {
                const x = view.sx(m.x), y = view.sy(m.y), mine = m.f === f || m.g === f;
                if (m.dup || x < P.x - 8 || x > P.x + P.w + 8 || y < P.y - 8 || y > P.y + P.h + 8) continue;
                D.marker(g, x, y, m.kind, colorOf(m.f), th, {hot: hover?.m === m, big: mine, pulse: mine && big <= 12 ? idle : 0});
                if (mine && big <= 8 && hover?.m !== m && !noted.some(q => Math.abs(q.x - x) < 64 && Math.abs(q.y - y) < 13)) {
                    noted.push({x, y});
                    g.font = font(11, 700); g.textAlign = "left"; g.textBaseline = "bottom"; g.lineWidth = 3; g.strokeStyle = th.halo; g.fillStyle = th.text;
                    const text = `(${Nz(m.x)}; ${Nz(m.y)})`;
                    g.strokeText(text, x + 8, y - 6); g.fillText(text, x + 8, y - 6); g.textBaseline = "alphabetic";
                }
            }
            const cart = f && ride.show ? cartPos(f) : null;
            if (cart) {
                if (ride.on) drawTrail(g, view, ride.trail, "#f59e0b");
                drawCart(g, cart.x, cart.y, cart.ang, {spin: ride.spin, bob: ride.on ? 0 : Math.abs(Math.sin(clock * 2.6)) * 1.6, hot: hover?.kind === "cart", pulse: ride.on ? 0 : 0.5 + 0.5 * Math.sin(clock * 3)});
            }
            if (f && st.trace.on) D.trace(g, view, th, Nz, {x: st.trace.x, y: val(f, st.trace.x), color: colorOf(f), t: clock, hot: hover?.kind === "trace", k: st.tangent ? slope(f, st.trace.x) : null});
            g.restore();
            // düstur etiketləri (əyrinin üstündə, üst-üstə düşmədən)
            const taken = D.BUTTONS.map(b => ({x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12}));
            if (f && st.trace.on) taken.push({x: view.sx(st.trace.x) - 70, y: view.sy(val(f, st.trace.x)) - 62, w: 140, h: 80});
            if (cart) taken.push({x: cart.x - 60, y: cart.y - 70, w: 120, h: 80});
            for (const fn of shown()) {
                if (fn.reveal < 1) continue;
                const text = `y = ${fn.c.text}`, sub = fn === f ? paramNote(fn) : "";
                g.font = font(13, 700); let w = g.measureText(text).width;
                if (sub) { g.font = font(11, 600); w = Math.max(w, g.measureText(sub).width); }
                const spot = D.labelSpot(view, fn.c.fn, st.scope, w + 16, sub ? 37 : 24, taken);
                if (spot) D.tag(g, text, spot.x, spot.y, {bg: colorOf(fn), color: "#fff", line: null, sub});
            }
            if (cart && ride.on) D.tag(g, `v = ${N(Math.abs(ride.v), 1)} m/s`, cart.x, cart.y - 54, {bg: "#0f172a", color: "#fff", line: null, size: 12, sub: `h = ${N(ride.y, 1)} m`});
            if (hover?.kind === "marker") {
                const m = hover.m;
                D.tag(g, `${KIND[m.kind]}: (${N(m.x, 3)}; ${N(m.y, 3)})`, view.sx(m.x), view.sy(m.y) - 36, {bg: th.card, color: th.ink, line: th.line, sub: "klik — jurnala yaz"});
            }
            if (!st.fns.length) D.tag(g, "Sağdakı sahəyə funksiya yazın — məsələn: x² − 4", P.x + P.w / 2, P.y + P.h / 2 - 60, {bg: th.card, color: th.ink, line: th.line, size: 16});
            D.buttons(g, th, hover?.kind === "btn" ? hover.id : null);
            if (stage.pointer.inside && inPlane(stage.pointer)) D.coords(g, th, `x = ${Nz(view.wx(stage.pointer.x))}   y = ${Nz(view.wy(stage.pointer.y))}`);
        }

        return {
            save: () => ({
                v: 1, fns: st.fns.map(f => ({src: f.src, color: f.color, visible: f.visible})), sel: st.fns.findIndex(f => f.id === st.sel),
                scope: Object.fromEntries(Object.entries(st.scope).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
                view: view.state(), equal: st.equal, dark: st.dark, markers: st.markers, trace: {...st.trace}, tangent: st.tangent, area: {...st.area},
                ride: {show: ride.show, x0: ride.x0, v0: ride.v0, mu: ride.mu}, journal: st.journal, step: st.step,
            }),
            reset() {
                endRide("");
                Object.assign(st, {equal: true, dark: false, markers: true, tangent: false, step: 1, journal: [], trace: {on: true, x: 1.5}, area: {on: false, a: -1, b: 2}});
                Object.assign(ride, {show: true, x0: -4.2, v0: 0, mu: 0});
                Object.assign(view, HOME);
                loadSet(START.fns, START.scope);
                ui.presets.set(null); ui.journal(st.journal); ui.sync(); particles.clear(); ctx.hint(HINT);
            },
            destroy() {
                window.clearTimeout(saveTimer); wind?.stop();
                stage.canvas.removeEventListener("wheel", onWheel); stage.canvas.removeEventListener("keydown", onKey);
            },
        };
    },
};
