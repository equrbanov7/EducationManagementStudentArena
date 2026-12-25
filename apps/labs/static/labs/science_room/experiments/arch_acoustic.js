// Memarlıq · Zalın akustikası. Konsert zalının kəsiyində səsi buraxırsınız: dalğa əks olunur, mikrofon
// exoqram və sönmə əyrisini yazır. Divar materialı, ölçü və tamaşaçılar əks-səda müddətini dəyişir
// (arch_acoustic_model.js), eşidilən əl çalma və melodiya da həmin hesablanmış sönmə ilə səslənir.
import * as A from "./arch_acoustic_model.js";
import {SHELF, X, Y, createScene, invX, swatch} from "./arch_acoustic_scene.js";
import {BOX, CLAP, PLOT, TABS, T_MAX, createGraph, decayX, echoX, pathName, spanOf, tabRect} from "./arch_acoustic_graph.js";

const SLOW = 1 / 28, HELLO = "«Əl çal» basın və səsin divarlardan necə qayıtdığını izləyin. Dinləyicini sürüşdürmək olar.";
const NOTES = [[0, 392], [0.28, 440], [0.56, 494], [0.84, 587], [1.12, 494], [1.4, 392]];

export default {
    id: "arch_acoustic",
    title: "Zalın akustikası",
    goal: "Səsin əkslərini izləyin, zalın əks-səda müddətini ölçün və material seçib onu mühazirəyə, sonra konsertə uyğunlaşdırın.",
    width: 1200, height: 720,
    tasks: [
        {id: "delay", text: "Exoqramda bir əks seçin və Δt-yə görə onun yolunun birbaşa yoldan neçə metr uzun olduğunu hesablayıb yazın"},
        {id: "decay", text: "Sönmə əyrisinin üstünə xətti oturdub əks-səda müddətini (T₆₀) 5 % dəqiqliklə tapın"},
        {id: "audience", text: "Eyni zalı boş və dolu (ən azı 80 %) ölçüb yazın: T₆₀ ən azı 0,5 s fərqlənsin"},
        {id: "focus", text: "Çökük arxa divarın səsi topladığı yeri tapın: əks düz divardakından ən azı 6 dB güclü olsun və əks-səda eşidilsin"},
        {id: "lecture", text: "Zalı mühazirəyə uyğunlaşdırın: T₆₀ 0,8–1,0 s, D₅₀ ən azı 50 %, əks-səda eşidilməsin"},
        {id: "multi", text: "Bir zal, iki iş: yalnız bir səthin materialını dəyişib həm mühazirə, həm konsert (1,8–2,2 s, ən azı 80 % tamaşaçı) ölçməsi yazın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, fmt = kit.fmt, W = stage.W, H = stage.H, S = createScene(kit), G = createGraph(kit, S), P = stage.add(fx.createParticles({z: 60})); P.max = 200;
        const s0 = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, st = {h: A.cleanHall(s0.h), tab: s0.tab === "decay" ? "decay" : "echo", known: s0.known === true, line: Number.isFinite(s0.line) ? fx.clamp(s0.line, 0.1, 6) : 1, surf: Object.hasOwn(A.SURFACES, String(s0.surf)) ? s0.surf : "side", log: Array.isArray(s0.log) ? s0.log.filter(q => q && typeof q === "object" && q.h).slice(-40).map(q => A.cleanHall(q.h)) : []};
        let res = null, never = true, cur = 9, rays = [], fan = [], sel = null, hot = "", ghost = null, snd = null, pulse = 0, seed = 1, T = 1, bar = null;
        const done = new Set(), sound = (n, o) => ctx.sound?.play(n, o);
        function finish(id, msg) { if (done.has(id)) return; done.add(id); ctx.complete?.(id); sound("ding"); ctx.hint(msg); const p = A.listener(st.h); P.emit({x: X(st.h, p.x), y: Y(p.y), count: 28, kind: "spark", spread: 6.283, speed: 260, life: 0.8, size: 4, color: "#ffe08a", drag: 1.5}); }

        // ── zal ────────────────────────────────────────────────────────
        function refresh() { T = A.T60(st.h); bar = A.barron(st.h, T); fan = []; if (st.h.shape !== "flat") for (let i = 0; i < 400 && fan.length < 22; i++) { const r = A.trace(st.h, -0.34 + 1.15 * i / 60, 2); if (i > 60) break; if (r[1]?.id === "back") fan.push(r); } }
        function change(patch, snd1) { st.h = A.cleanHall({...st.h, ...patch}); res = null; sel = null; cur = 9; rays = []; refresh(); sync(); if (snd1) sound(snd1, {volume: 0.6}); ctx.changed(); }
        function setMat(id, surf = st.surf) { st.surf = surf; change({[surf]: id}, "thud"); }
        function clap(kind = "clap") {
            const h = st.h; res = {refl: A.reflections(h), curve: A.decayCurve(h, seed++), echo: A.echo(h), T, bar, back: A.backWall(h), span: spanOf(T), k: 10 * Math.log10(bar.d), h: {...h}}; never = false; cur = 0; sel = null; pulse = 0;
            rays = Array.from({length: 84}, (_, i) => A.trace(h, (i + 0.5) / 84 * 6.2832, 16)); if (st.line > res.span) st.line = res.span * 0.5; play(kind); read(); ctx.hint(!done.has("delay") ? "Exoqramda sarı xətti basın: hansı əksdir və nə qədər gecikir?" : !st.known ? "«Sönmə əyrisi»nə keçib mavi xətti əyrinin üstünə oturdun." : res.echo ? `${fmt(res.echo.dt * 1000, 0)} ms-də ayrıca əks-səda eşidilir.` : ""); ctx.changed();
        }
        function play(kind) {
            snd?.stop(); const h = st.h; snd = ctx.sound?.custom?.((ac, out) => {
                const d = A.impulse(h, ac.sampleRate), buf = ac.createBuffer(1, d.length, ac.sampleRate); buf.copyToChannel(d, 0);
                if (kind === "clap") { const s = ac.createBufferSource(); s.buffer = buf; s.connect(out); s.start(); return {nodes: [s]}; }
                const cv = ac.createConvolver(), dry = ac.createGain(), wet = ac.createGain(), nodes = []; cv.buffer = buf; dry.gain.value = 0.35; wet.gain.value = 0.9; dry.connect(out); cv.connect(wet); wet.connect(out);
                for (const [t, f] of NOTES) for (const [k, a] of [[1, 0.5], [2, 0.2], [3, 0.1]]) { const o = ac.createOscillator(), e = ac.createGain(), t0 = ac.currentTime + 0.05 + t; o.frequency.value = f * k; e.gain.setValueAtTime(0.0001, t0); e.gain.exponentialRampToValueAtTime(a, t0 + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2); o.connect(e); e.connect(dry); e.connect(cv); o.start(t0); o.stop(t0 + 0.25); nodes.push(o); }
                return {nodes};
            }, {volume: 0.8}) || null;
        }
        // ── ölçmə və tapşırıqlar ───────────────────────────────────────
        function answer(txt) {
            const v = Number(txt.replace(",", ".").replace(/\s*m$/, "")); if (!(v > 0)) return inp.message("Uzunluğu metrlə yazın.", "error"); if (!sel || !sel.walls.length) return inp.message("Əvvəlcə əl çalın və exoqramda bir əks seçin.", "error");
            const d = sel.dt * A.C; if (Math.abs(v / d - 1) > 0.04) return inp.message("Uyğun gəlmir: Δs = 343 m/s · Δt, millisaniyəni saniyəyə çevirin.", "error"); inp.message(`Düzdür: Δs = 343 · ${fmt(sel.dt, 4)} = ${fmt(d, 1)} m.`, "ok"); finish("delay", `Əksin yolu (${pathName(sel.walls)}): səs ${fmt(d, 1)} m artıq yol gedir.`);
        }
        function check() {
            if (!res) return ctx.toast("Əvvəlcə əl çalın.", {kind: "warn"}); if (st.tab !== "decay") { setTab("decay"); return ctx.hint("Mavi xətti əyrinin düz hissəsinin üstünə oturdun, sonra yoxlayın."); }
            const e = st.line / res.T - 1; if (Math.abs(e) > 0.05) { sound("error", {volume: 0.4}); return ctx.toast(e > 0 ? "Xətt əyridən yavaş düşür." : "Xətt əyridən tez düşür.", {kind: "warn"}); } st.known = true; read(); finish("decay", `T₆₀ = ${fmt(res.T, 2)} s. Bundan sonra cihaz onu özü göstərir.`); ctx.changed();
        }
        function log() {
            if (!res) return ctx.toast("Əvvəlcə əl çalıb ölçün.", {kind: "warn"}); if (!st.known) return ctx.toast("Əvvəlcə sönmə əyrisindən T₆₀-ı tapın.", {kind: "warn"});
            const h = {...res.h}, e = res.echo, lec = A.isLecture(h), con = A.isConcert(h); st.log.push(h); if (st.log.length > 40) st.log.shift(); sound("pop", {volume: 0.5});
            table.add([`${h.L}×${h.W}×${fmt(h.H)} m, ${fmt(A.volume(h), 0)} m³`, Object.keys(A.SURFACES).map(k => A.MATERIALS[h[k]].label.toLowerCase()).slice(0, 3).join(" / "), `${h.people} %`, fmt(res.T, 2), fmt(bar.D50, 0), e ? `${fmt(e.dt * 1000, 0)} ms` : "yox", lec ? "mühazirə" : con ? "konsert" : "—"]);
            const L = st.log.slice(0, -1);
            if (L.some(q => A.sameHall(q, h) && Object.keys(A.SURFACES).every(k => q[k] === h[k]) && ((q.people === 0 && h.people >= 80) || (h.people === 0 && q.people >= 80)) && Math.abs(A.T60(q) - res.T) >= 0.5)) finish("audience", "Tamaşaçılar ən böyük səsuducudur: boş zal daha uzun səslənir.");
            if (h.shape === "concave" && res.back.gain >= 6 && e) finish("focus", `Çökük divar səsi güzgü kimi topladı: +${fmt(res.back.gain, 1)} dB. Səpici divarla müqayisə edin.`);
            if (lec) finish("lecture", `T₆₀ = ${fmt(res.T, 2)} s, D₅₀ = ${fmt(bar.D50, 0)} %: nitq aydın eşidilir.`);
            if (st.log.some(q => A.oneSurface(q, h) && ((lec && A.isConcert(q)) || (con && A.isLecture(q))))) finish("multi", "Bir səthi dəyişmək kifayət etdi: ən böyük sahə T₆₀-a ən çox təsir edir.");
            ctx.changed();
        }

        // ── səhnə ──────────────────────────────────────────────────────
        const inR = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
        function surfAt(p) { const h = st.h, x0 = X(h, 0), x1 = X(h, h.L), top = Y(h.H); if (p.y > BOX.y - 12 || p.x < x0 - 40 || p.x > x1 + 40) return ""; if (p.y < top + 12 && p.y > top - 40) return "ceiling"; if (p.x < x0 + 14) return "front"; if (p.x > x1 - (h.shape === "concave" && p.y < Y(h.H * 0.6) ? 60 : 22)) return "back"; return p.y > top && p.y < Y(A.floorY(h, invX(h, p.x))) - 30 ? "side" : ""; }
        const barAt = p => { if (!res || st.tab !== "echo" || !inR(p, {x: PLOT.x - 4, y: PLOT.y, w: PLOT.w + 8, h: PLOT.h + 6})) return null; let b = null, d = 16; for (const q of res.refl) { if (q.dt > cur || q.dt > T_MAX) continue; const k = Math.abs(echoX(q.dt) - p.x) - (q.walls.length < 2 ? 2 : 0); if (k < d) { d = k; b = q; } } return b; };
        function what(p) {
            for (const [i, t] of TABS.entries()) if (inR(p, tabRect(i))) return "tab:" + t[0]; if (inR(p, CLAP)) return "clap";
            for (const [i, id] of Object.keys(A.MATERIALS).entries()) if (inR(p, swatch(i))) return "mat:" + id;
            if (res && st.tab === "decay" && Math.hypot(p.x - decayX(st.line, res.span), p.y - PLOT.y - PLOT.h) < 24) return "line"; if (barAt(p)) return "bar"; if (inR(p, BOX) || inR(p, SHELF)) return "";
            const e = A.listener(st.h), s = A.source(st.h); if (Math.hypot(p.x - X(st.h, e.x), p.y - Y(e.y)) < 26) return "ear"; if (Math.abs(p.x - X(st.h, s.x)) < 22 && Math.abs(p.y - Y(A.STAGE_H) + 24) < 32) return "source"; const f = surfAt(p); return f ? "surf:" + f : "";
        }
        stage.on("background", g => {
            const h = st.h; S.hall(g, h, W, H); if (fan.length && cur > 0.21) S.fan(g, h, fan); if (cur < 0.32) S.wave(g, h, rays, cur * A.C); if (sel) S.path(g, h, sel.pts, stage.time); else if (res?.echo && cur > res.echo.dt + bar.r / A.C) S.path(g, h, res.echo.pts, stage.time, "#ff7a5c");
            S.performer(g, h, stage.time, hot === "source", never); S.ear(g, h, hot === "ear", pulse);
            const s = ghost ? ghost.surf : hot.startsWith("surf:") ? hot.slice(5) : ""; if (s) S.mark(g, h, s, `${A.SURFACES[s]}: ${A.MATERIALS[ghost ? ghost.id : h[s]].label.toLowerCase()}`);
            if (cur < 0.32) { const t = `${fmt(cur * 1000, 0)} ms · 28 dəfə yavaş`; draw.tag(g, t, 600, 484, {size: 14, bg: "rgba(16,32,40,.92)", color: "#ffe7a8", border: "rgba(255,255,255,.2)"}); }
            S.shelf(g, hot, st.h[st.surf]); G.render(g, {tab: st.tab, hot, stale: !res, never, refl: res?.refl || [], cur: Math.min(cur, 9), sel, echo: res?.echo, tail: t => 10 * Math.log10(A.tail10(st.h, t) / bar.d), curve: res?.curve || [], line: st.line, span: res?.span || 3});
        });
        stage.add({
            z: 30, get cursor() { return hot === "ear" || hot === "line" ? "ew-resize" : hot.startsWith("mat:") ? "grab" : "pointer"; }, hit(p) { hot = what(p); return hot !== ""; },
            onPointerDown(p) {
                const k = what(p);
                if (k === "ear") return {move(q) { const x = A.cleanHall({...st.h, rx: invX(st.h, q.x)}).rx; st.h.rx = x; res = null; sel = null; cur = 9; bar = A.barron(st.h, T); eS.set(x); read(); }, up() { ctx.changed(); }};
                if (k === "source") { let far = false; return {move(q) { if (!far && Math.abs(q.x - p.x) < 8) return; far = true; st.h.sx = A.cleanHall({...st.h, sx: invX(st.h, q.x)}).sx; res = null; sel = null; cur = 9; refresh(); sS.set(st.h.sx); read(); }, up() { if (!far) clap(); else ctx.changed(); }}; }
                if (k === "line") return {move(q) { st.line = Math.round(fx.clamp((q.x - PLOT.x) / PLOT.w * res.span, 0.1, res.span) * 100) / 100; lS.set(st.line); }, up() { ctx.changed(); }};
                if (k === "bar") { sel = barAt(p); sound("tick", {volume: 0.5}); return {move(q) { sel = barAt(q) || sel; }}; }
                if (k.startsWith("mat:")) { const id = k.slice(4); let far = false; return {move(q) { if (far || Math.hypot(q.x - p.x, q.y - p.y) > 8) { far = true; ghost = {id, x: q.x, y: q.y, surf: surfAt(q)}; } }, up(q) { ghost = null; const s = surfAt(q); if (!far) setMat(id); else if (s) setMat(id, s); }}; }
                return null;
            },
            onClick(p) { const k = what(p); if (k.startsWith("tab:")) setTab(k.slice(4)); else if (k === "clap") clap(); else if (k.startsWith("surf:")) { st.surf = k.slice(5); sync(); ctx.hint(`${A.SURFACES[st.surf]} seçildi: aşağıdan material basın.`); } },
        });
        stage.add({z: 80, draw(g) { if (ghost) S.card(g, ghost.id, ghost.x - 60, ghost.y - 38, 120, 72, true); }});
        function setTab(t) { st.tab = t; sel = null; sound("tick", {volume: 0.4}); ctx.changed(); }
        stage.on("update", dt => { if (!dt) return; pulse = Math.max(0, pulse - dt * 2); if (cur < 0.4) { const was = cur; cur += dt * SLOW; if (res) for (const q of res.refl) { const t = q.dt + bar.r / A.C; if (t > was && t <= cur && q.walls.length < 2) { pulse = Math.max(pulse, q.walls.length ? 0.5 : 1); } } if (was < 0.32 && cur >= 0.32) cur = 9; } });

        // ── panel ──────────────────────────────────────────────────────
        const R = ctx.side.section("Ölçmələr").readouts([{id: "T", label: "Əks-səda müddəti T₆₀", unit: "s", digits: 2, color: "#b0522f"}, {id: "s", label: "Sebin düsturu", unit: "s", digits: 2}, {id: "d", label: "Aydınlıq D₅₀", unit: "%", digits: 0, color: "#1a7f9c"}, {id: "e", label: "Əks-səda"}, {id: "g", label: "Arxa divarın qazancı", unit: "dB", digits: 1}, {id: "v", label: "Həcm", unit: "m³", digits: 0}]);
        const M = ctx.side.section("Ölçmə"), m1 = M.row(); m1.button({label: "Əl çal", kind: "primary", onClick: () => clap()}); m1.button({label: "Melodiya", onClick: () => clap("tune")}); m1.button({label: "Jurnala yaz", onClick: log});
        const inp = M.input({label: "Yolların fərqi Δs, m", placeholder: "metrlə", submitLabel: "Yoxla", onSubmit: answer}); const m2 = M.row(); m2.button({label: "Əvvəlki əks", onClick: () => step(-1)}); m2.button({label: "Növbəti əks", onClick: () => step(1)});
        function step(d) { if (!res) return ctx.toast("Əvvəlcə əl çalın.", {kind: "warn"}); st.tab = "echo"; const l = res.refl.filter(q => q.dt <= Math.min(cur, T_MAX)), i = l.indexOf(sel); sel = l[(i + d + l.length) % l.length] || null; }
        const lS = M.slider({label: "Sönmə xətti: T₆₀", min: 0.1, max: 6, step: 0.01, value: st.line, unit: "s", digits: 2, onInput(v) { st.line = res ? Math.min(v, res.span) : v; }}); M.button({label: "T₆₀-ı yoxla", onClick: check});
        const opt = Object.entries(A.MATERIALS).map(([value, m]) => ({value, label: m.label})), B = ctx.side.section("Materiallar"), fC = B.chips({label: "Səth", options: Object.entries(A.SURFACES).map(([value, label]) => ({value, label})), value: st.surf, onChange(v) { st.surf = v; sync(); }}), mC = B.chips({label: "Üzlük", options: opt, value: st.h[st.surf], onChange: v => setMat(v)});
        const wC = B.chips({label: "Arxa divarın forması", options: Object.entries(A.WALLS).map(([value, label]) => ({value, label})), value: st.h.shape, onChange: v => change({shape: v}, "thud")}), rS = B.slider({label: "Çöküklüyün radiusu", min: 8, max: 24, step: 0.5, value: st.h.R, unit: "m", digits: 1, onInput: v => change({R: v})});
        const Z = ctx.side.section("Zal"), pS = Z.slider({label: "Tamaşaçı", min: 0, max: 100, step: 5, value: st.h.people, unit: "%", digits: 0, onInput: v => change({people: v})}), cC = Z.chips({label: "Oturacaq", options: Object.entries(A.SEATS).map(([value, m]) => ({value, label: m.label})), value: st.h.seats, onChange: v => change({seats: v}, "thud")});
        const LS = Z.slider({label: "Uzunluq", min: 18, max: 40, step: 1, value: st.h.L, unit: "m", digits: 0, onInput: v => change({L: v})}), HS = Z.slider({label: "Hündürlük", min: 6, max: 14, step: 0.5, value: st.h.H, unit: "m", digits: 1, onInput: v => change({H: v})}), WS = Z.slider({label: "En", min: 10, max: 30, step: 1, value: st.h.W, unit: "m", digits: 0, onInput: v => change({W: v})});
        const eS = Z.slider({label: "Dinləyicinin yeri", min: 9.5, max: 38, step: 0.1, value: st.h.rx, unit: "m", digits: 1, onInput: v => change({rx: v})}), sS = Z.slider({label: "İfaçının yeri", min: 1, max: 7, step: 0.1, value: st.h.sx, unit: "m", digits: 1, onInput: v => change({sx: v})});
        ctx.side.section("Necə işləyir").note("Hər səth səsin α payını udur. Əks-səda müddəti Eyrinq düsturu ilə hesablanır: T = 0,161·V / (−S·ln(1 − ᾱ) + 4mV), 500 və 1000 Hs-in ortası götürülür; Sebin düsturu α böyük olanda T-ni artıq göstərir. Əkslər güzgü qaydası ilə (üç əksə qədər), quyruq və D₅₀ Barron düsturu ilə tapılır. Əks-səda o vaxt eşidilir ki, tək əks 50 ms-dən gec gəlir və quyruqdan seçilir. Sadələşdirmə: kəsik ikiölçülüdür, səs yaxınlaşıb dağılanda dalğa effektləri nəzərə alınmır, α dəyərləri dərslikdəki orta dəyərlərdir.");
        const ch = ctx.bottom.chart({title: "Əks-səda müddəti tezliyə görə (Eyrinq)", x: {label: "tezlik: 125 Hs · 2ⁿ, n", min: 0, max: 5}, y: {label: "T₆₀, s", min: 0}, series: [{id: "T", color: "#b0522f", label: "T₆₀"}, {id: "p", color: "#b0522f", label: "zolaq", type: "dots"}]}), c2 = ctx.bottom.chart({title: "T₆₀ tamaşaçı sayına görə", x: {label: "tamaşaçı, %", min: 0, max: 100}, y: {label: "T₆₀, s", min: 0}, series: [{id: "T", color: "#1a7f9c", label: "T₆₀"}, {id: "n", color: "#1f2937", label: "indi", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Zal", "Tavan / yan / arxa", "Tamaşaçı", "T₆₀, s", "D₅₀, %", "Əks-səda", "Uyğundur"], empty: "Hələ ölçmə yoxdur. Əl çalın və T₆₀-ı tapın."}); if (Array.isArray(s0.rows)) table.load(s0.rows);
        function read() { R.set("T", !res ? "—" : st.known ? res.T : "?"); R.set("s", st.known ? A.T60sabine(st.h) : "?"); R.set("d", res ? bar.D50 : "—"); R.set("e", !res ? "—" : res.echo ? `${fmt(res.echo.dt * 1000, 0)} ms` : "yoxdur"); R.set("g", res && st.h.shape !== "flat" && res.back.e ? res.back.gain : "—"); R.set("v", A.volume(st.h)); }
        function sync() {
            const h = st.h; fC.set(st.surf); mC.set(h[st.surf]); wC.set(h.shape); rS.set(h.R); rS.el.hidden = h.shape !== "concave"; pS.set(h.people); cC.set(h.seats); LS.set(h.L); HS.set(h.H); WS.set(h.W); eS.set(h.rx); sS.set(h.sx); lS.set(st.line); read();
            const t = st.known ? A.BANDS.map((_, b) => [b, A.reverb(h, b).eyring]) : []; ch.set("T", t); ch.set("p", t); c2.set("T", st.known ? Array.from({length: 21}, (_, i) => [i * 5, A.T60({...h, people: i * 5})]) : []); c2.set("n", st.known ? [[h.people, T]] : []); c2.guides(st.known ? [{y: 0.8, color: "#1a7f9c"}, {y: 1, color: "#1a7f9c"}, {y: 1.8, color: "#b0522f"}, {y: 2.2, color: "#b0522f"}] : []);
        }
        refresh(); sync(); ctx.hint(HELLO);

        return {
            save: () => ({h: st.h, tab: st.tab, known: st.known, line: st.line, surf: st.surf, log: st.log.map(h => ({h})), rows: table.rows()}),
            reset() { snd?.stop(); Object.assign(st, {h: A.cleanHall(null), tab: "echo", known: false, line: 1, surf: "side", log: []}); done.clear(); res = null; never = true; sel = null; cur = 9; rays = []; table.clear(); inp.set(""); inp.message(""); P.clear(); refresh(); sync(); ctx.hint(HELLO); },
            onPause(p) { if (p) snd?.stop(); },
            destroy() { snd?.stop(); snd = null; P.clear(); },
        };
    },
};
