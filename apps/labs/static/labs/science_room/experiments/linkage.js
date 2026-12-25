// Mühəndislik · Dördbəndli mexanizm. Bəndlərin uzunluğu lövhədə dəyişdirilir, dirsək fırladılır; şatundakı P
// nöqtəsi əyri cızır, sağda həmin əyri yeriyən maşının ayağı olur. İkinci rejim: dirsək-sürgü (sürətli qayıtma).
import * as M from "./linkage_model.js";
import {K, createDraw, mm, sx, sy} from "./linkage_draw.js";

const {TAU, DEG} = M, R = {a: [20, 90], b: [60, 260], c: [60, 260], d: [60, 260], u: [-100, 340], v: [-200, 200], sa: [20, 90], sb: [80, 260], e: [-100, 100], rpm: [5, 60], tilt: [0, 345]};
const DEF = {mode: "four", a: 80, b: 130, c: 100, d: 190, u: 130, v: 90, side: 1, sa: 60, sb: 180, e: 0, rpm: 20, tilt: 180};
const WALK = {step: 120, bob: 0.15};

export default {
    id: "linkage",
    title: "Dördbəndli mexanizm",
    goal: "Bəndlərin uzunluğu ilə hərəkətin növünü idarə edin: Qrashof şərtini, ötürmə bucağını, sürətli qayıtmanı və şatun əyrisini tədqiq edin.",
    width: 1200, height: 720,
    tasks: [
        {id: "turn", text: "Dirsək ilişib qalır: uzunluqları dəyişib onu tam dövr etdirin"},
        {id: "types", text: "Üç növ mexanizmi jurnala yazın: dirsək-ləngər, ikidirsəkli və iki tərəfi də ləngər olan"},
        {id: "transmission", text: "Dirsək-ləngər qurun: ötürmə bucağı 45°-dən düşməsin, ləngər isə ən azı 40° yellənsin"},
        {id: "quick", text: "Dirsək-sürgüdə sürətli qayıtma alın: K ≥ 1,3, gediş isə ən azı 100 mm olsun"},
        {id: "straight", text: "P nöqtəsinə ən azı 150 mm düz xətt cızdırın: dirsəyin 150°-lik dönməsində kənarlaşma 1 %-dən çox olmasın"},
        {id: "walk", text: "Yeriyən maşın düzəldin: addım ən azı 120 mm, gövdənin titrəməsi ən çoxu 15 %, yol 1 m olsun"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, draw, fmt} = kit, D = createDraw(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {...DEF}; for (const k in R) st[k] = M.num(sv[k], ...R[k], DEF[k]); if (sv.mode === "slider") st.mode = "slider"; if (sv.side === -1) st.side = -1;
        let th = M.num(sv.th, 0, TAU, 1.1), run = false, dir = 1, turned = 0, dist = 0, held = "", info = null, fit = null, W = null, pts = null, xs = null, touched = false, stuck = 0, log = Array.isArray(sv.log) ? sv.log.filter(r => Array.isArray(r) && r.length === 7).map(r => r.map(x => String(x).slice(0, 80))).slice(-40) : [], kinds = new Set((Array.isArray(sv.kinds) ? sv.kinds : []).filter(k => typeof k === "string" && Object.hasOwn(M.KIND, k)));
        const done = new Set(), P = stage.add(fx.createParticles({z: 60})), four = () => st.mode === "four", G = () => ({a: st.a, b: st.b, c: st.c, d: st.d, u: st.u, v: st.v, side: st.side}), SL = () => ({a: st.sa, b: st.sb, e: st.e});
        const win = (id, msg) => { if (done.has(id)) return; done.add(id); ctx.complete?.(id); ctx.sound?.play("ding"); ctx.hint(msg); P.emit({x: K.OX, y: K.OY - 60, count: 26, kind: "spark", spread: 6, speed: 330, life: 0.8, size: 4, color: "#ffb93e", drag: 1.4}); };
        const poseAt = t => (four() ? M.pose(G(), t) : M.slider(SL(), t));

        function rebuild(user = true) {
            if (user) touched = true; turned = 0; dist = 0;
            if (four()) { const c0 = M.cycle(G()); info = c0; pts = c0?.pts || null; fit = pts && M.straight(pts); W = pts && M.walk(pts, st.tilt / DEG); }
            else { info = M.sliderInfo(SL()); xs = info ? Array.from({length: 180}, (_, i) => M.slider(SL(), i / 180 * TAU).B.x) : null; pts = null; }
            if (!poseAt(th)) { for (let i = 1; i < 360; i++) { const q = poseAt(th + i / DEG) ? th + i / DEG : poseAt(th - i / DEG) ? th - i / DEG : null; if (q != null) { th = q; break; } } }
            show(); if (user) ctx.changed();
        }
        function advance(d) {                                          // dirsəyi kiçik addımlarla döndərir; ilişsə dayanır
            const n = Math.max(1, Math.ceil(Math.abs(d) / 0.03)); for (let i = 0; i < n; i++) { const q = th + d / n; if (!poseAt(q)) return false; if (four() && W) { const N = W.body.length, i0 = ((th / TAU) % 1 + 1) % 1 * N, i1 = i0 + d / n / TAU * N, at = z => { const j = Math.floor(z), f = z - j, g = k => W.body[((k % N) + N) % N].x + Math.floor(k / N) * W.step * 2 * W.dir; return g(j) + (g(j + 1) - g(j)) * f; }; dist += at(i1) - at(i0); } th = q; turned = Math.sign(turned) === Math.sign(d) ? turned + d / n : d / n; } return true;
        }
        function moved() {
            if (Math.abs(turned) >= TAU && touched && four()) win("turn", `Tam dövr: ən qısa + ən uzun ≤ qalan ikisinin cəmi (Qrashof), ${M.KIND[M.classify(G()).kind].toLowerCase()}.`);
            if (four() && W && W.step >= WALK.step && W.bob <= WALK.bob && Math.min(...W.body.map(q => q.h)) > 40 && Math.abs(dist) >= 1000) win("walk", `Maşın 1 m yeridi: addım ${fmt(W.step, 0)} mm, titrəmə ${fmt(W.bob * 100, 0)} %. Şatun əyrisinin düz alt hissəsi ayağı yerdə saxlayır.`);
        }
        stage.on("update", dt => {
            stuck = Math.max(0, stuck - dt); if (!dt || !run || held) return;
            if (!advance(dir * st.rpm / 60 * TAU * dt)) { dir = -dir; stuck = 0.7; ctx.sound?.play("thud", {volume: 0.5}); } moved();
        });

        // ── səhnə ──────────────────────────────────────────────────────
        const px = p => ({x: sx(p.x), y: sy(p.y)});
        let J = {};
        stage.on("background", g => {
            D.base(g, stage.W, stage.H); const p = poseAt(th), O2 = px({x: 0, y: 0}); if (!p) return;
            if (four()) {
                const O4 = px({x: st.d, y: 0}); J = {A: px(p.A), B: px(p.B), P: px(p.P), O4};
                D.curve(g, pts, fit?.ok ? fit : null); D.ground(g, O2, O4); D.anchor(g, O2, "O₂"); D.anchor(g, O4, "O₄"); D.plate(g, J.A, J.B, J.P); D.link(g, O4, J.B, D.COL.c, 26); D.link(g, J.A, J.B, D.COL.b, 24); D.link(g, O2, J.A, D.COL.a, 28);
                D.label(g, O2, O4, `d = ${st.d}`, D.COL.d, 26); D.label(g, J.A, J.B, `b = ${st.b}`, D.COL.b, -30); D.label(g, O4, J.B, `c = ${st.c}`, D.COL.c, 44); D.label(g, O2, J.A, `a = ${st.a}`, D.COL.a, -34);
                const k = M.classify(G()), ok = k.grashof; draw.tag(g, `${M.KIND[k.kind]}: ${ok ? "ən qısa + ən uzun ≤ qalan ikisi" : "ən qısa + ən uzun > qalan ikisi"}`, 34, 676, {bg: ok ? "#14532d" : "#7f1d1d", color: "#fff", size: 16, align: "left"});
                D.dial(g, M.sharp(p.mu), info?.mu, "Ötürmə bucağı μ"); D.walker(g, G(), W ? W.off.map(o => M.pose(G(), th + o / pts.length * TAU)) : [], W, th, dist, st.tilt / DEG);
            } else {
                J = {A: px(p.A), B: px(p.B)}; D.rail(g, st.e, p.B, xs); D.anchor(g, O2, "O₂"); D.link(g, J.A, J.B, D.COL.b, 24); D.link(g, O2, J.A, D.COL.a, 28); D.label(g, J.A, J.B, `b = ${st.sb}`, D.COL.b, -30); D.label(g, O2, J.A, `a = ${st.sa}`, D.COL.a, -34);
                if (st.e) { g.strokeStyle = "#5b3ca8"; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(K.OX - 90, O2.y); g.lineTo(K.OX - 90, sy(st.e)); g.moveTo(K.OX - 100, O2.y); g.lineTo(O2.x, O2.y); g.moveTo(K.OX - 100, sy(st.e)); g.lineTo(J.B.x, sy(st.e)); g.stroke(); g.setLineDash([]); draw.tag(g, `e = ${st.e}`.replace("-", "−"), K.OX - 130, (O2.y + sy(st.e)) / 2, {size: 16, color: "#4c2f99"}); }
                D.dial(g, M.sharp(p.mu), info?.mu, "Ötürmə bucağı μ"); D.strokePlot(g, xs, th, info, st.e < 0 ? 1 : -1);
            }
            D.joint(g, O2, 13); if (stuck > 0) draw.tag(g, "ilişdi: dirsək geri dönür", K.OX, K.OY + 100, {bg: "#7f1d1d", color: "#fff", size: 17});
        });
        const near = (p, q, r = 26) => q && Math.hypot(p.x - q.x, p.y - q.y) < r, put = (k, v) => { st[k] = Math.round(fx.clamp(v, ...R[k])); c[k]?.set(st[k]); };
        const grab = (name, move) => p0 => { held = name; ctx.hint(""); return {move, up() { held = ""; ctx.changed(); }}; };
        stage.add({z: 20, cursor: "ew-resize", hit: p => four() && near(p, J.O4, 28), onPointerDown: grab("d", q => { put("d", mm(q).x); rebuild(); }), draw(g, _s, o) { if (four() && J.O4) D.joint(g, J.O4, 15, o.hovered, "#cbd5dd"); }});
        stage.add({z: 21, cursor: "move", hit: p => near(p, J.B, 28), onPointerDown: grab("B", q => {
            const z = mm(q), t = {x: Math.cos(th), y: Math.sin(th)}; if (four()) { const A = {x: st.a * t.x, y: st.a * t.y}, cr = (st.d - A.x) * (z.y - A.y) - (0 - A.y) * (z.x - A.x); put("b", Math.hypot(z.x - A.x, z.y - A.y)); put("c", Math.hypot(z.x - st.d, z.y)); if (Math.abs(cr) > 400) st.side = cr > 0 ? 1 : -1; } else { put("e", z.y); put("sb", Math.hypot(z.x - st.sa * t.x, st.e - st.sa * t.y)); } rebuild(); }), draw(g, _s, o) { if (J.B) D.joint(g, J.B, 15, o.hovered, "#a7d8ce"); }});
        stage.add({z: 22, cursor: "move", hit: p => four() && near(p, J.P, 24), onPointerDown: grab("P", q => { const z = mm(q), k = poseAt(th); if (!k) return; const ux = (k.B.x - k.A.x) / st.b, uy = (k.B.y - k.A.y) / st.b, dx = z.x - k.A.x, dy = z.y - k.A.y; put("u", dx * ux + dy * uy); put("v", -dx * uy + dy * ux); rebuild(); }), draw(g, _s, o) { if (four() && J.P) D.pen(g, J.P, o.hovered); }});
        stage.add({z: 23, cursor: "grab", hit: p => near(p, J.A, 30), onPointerDown(p) { setRun(false); return grab("A", q => { const z = mm(q); if (c.len.get()) { put(four() ? "a" : "sa", Math.hypot(z.x, z.y)); rebuild(); } let d = Math.atan2(z.y, z.x) - th; d -= TAU * Math.round(d / TAU); if (!advance(d) && !stuck) { stuck = 0.7; ctx.sound?.play("thud", {volume: 0.4}); } moved(); })(p); }, draw(g, _s, o) { if (J.A) { if (!touched && !run) draw.grabHalo(g, J.A.x, J.A.y, 26 + Math.sin(stage.time * 3) * 4, true); D.joint(g, J.A, 16, o.hovered || held === "A", "#f6b3a4"); } }});

        // ── panel ──────────────────────────────────────────────────────
        const c = {}, S = ctx.side, read = S.section("Ölçmələr").readouts([{id: "th", label: "Dirsəyin bucağı θ", color: "#e2553a"}, {id: "mu", label: "Ən kiçik μ", color: "#a16207"}, {id: "sw", label: "Ləngərin yellənməsi", color: "#149a83"}, {id: "K", label: "K və gediş"}, {id: "ln", label: "Düz hissə (150°)", color: "#16a34a"}, {id: "dv", label: "Kənarlaşma", color: "#16a34a"}, {id: "st", label: "Addım"}, {id: "bob", label: "Titrəmə"}]);
        const s0 = S.section("Hərəkət"), row = s0.row(), motor = row.button({label: "Mühərriki işə sal", kind: "primary", onClick: () => { setRun(!run); ctx.changed(); }}); row.button({label: "Jurnala yaz", onClick: write});
        const setRun = v => { run = v; if (v) ctx.hint(""); motor.setLabel(v ? "Mühərriki dayandır" : "Mühərriki işə sal"); };
        c.mode = s0.chips({label: "Mexanizm", options: [{value: "four", label: "Dörd bənd"}, {value: "slider", label: "Dirsək-sürgü"}], value: st.mode, onChange: v => { st.mode = v; layout(); rebuild(false); ctx.changed(); }});
        const sl = (s, k, label, unit = "mm", step = 1) => { c[k] = s.slider({label, min: R[k][0], max: R[k][1], step, value: st[k], unit, digits: 0, onInput: v => { st[k] = v; k === "rpm" ? ctx.changed() : rebuild(); }}); };
        c.th = s0.slider({label: "Dirsəyi əl ilə çevir", min: 0, max: 360, step: 1, value: th * DEG, unit: "°", digits: 0, onInput: v => { setRun(false); let d = v / DEG - th; d -= TAU * Math.round(d / TAU); advance(d); moved(); }}); sl(s0, "rpm", "Dövrlər sayı", "dövr/dəq", 1);
        const s1 = S.section("Bəndlər"); c.len = s1.toggle({label: "A-nı çəkəndə a uzunluğu da dəyişsin", value: false}); sl(s1, "a", "Dirsək a"); sl(s1, "b", "Şatun b"); sl(s1, "c", "Ləngər c"); sl(s1, "d", "Dayaqlar arası d");
        const s2 = S.section("P nöqtəsi və yeriyən maşın"); sl(s2, "u", "Şatun boyunca u"); sl(s2, "v", "Şatundan kənara v"); sl(s2, "tilt", "Mexanizmi gövdədə çevir", "°", 15); s2.button({label: "Şatunu o biri tərəfə keçir", onClick: () => { st.side = -st.side; rebuild(); }});
        const s3 = S.section("Dirsək-sürgü"); sl(s3, "sa", "Dirsək a"); sl(s3, "sb", "Şatun b"); sl(s3, "e", "Sürgü oxunun yerdəyişməsi e");
        S.section("Necə işləyir").note("Bəndlər sərt, oynaqlar boşluqsuzdur; qüvvə və sürtünmə hesablanmır. Qrashof: ən qısa + ən uzun ≤ qalan ikisinin cəmi olsa, bir bənd tam dönür. Ən qısa bənd dirsəkdirsə, dirsək-ləngər, dayaqlar arasıdırsa, ikidirsəkli alınır. μ şatunla ləngər arasındakı bucaqdır: 40–45°-dən kiçik olanda mexanizm ilişə bilər. K = (180° + α)/(180° − α). Düz xətt üçün Hoyken nisbətini sınayın: a : d : b : c = 1 : 2 : 2,5 : 2,5, P isə A-dan 5a uzaqda, AB üstündə.");
        const chart = ctx.bottom.chart({title: "Ləngərin (sürgünün) hərəkəti θ-dan asılı", x: {label: "θ, °", min: 0, max: 360}, y: {label: "°"}, series: [{id: "r", color: "#149a83"}]}), chMu = ctx.bottom.chart({title: "Ötürmə bucağı μ(θ)", x: {label: "θ, °", min: 0, max: 360}, y: {label: "°", min: 0, max: 90}, series: [{id: "m", color: "#a16207"}]});
        const table = ctx.bottom.table({columns: ["#", "Uzunluqlar, mm", "Növ", "μmin", "Yellənmə / gediş", "K və ya düz hissə", "Addım, titrəmə"]}); log.forEach(r => table.add(r)); chMu.guides([{y: 45, color: "#16a34a"}]);
        function layout() { const f = four(); for (const s of [s1, s2]) for (const k of [s]) k.host.hidden = !f && s === s2; for (const k of ["a", "b", "c", "d"]) c[k].el.hidden = !f; s3.host.hidden = f; }
        function show() {
            const f = four(), deg = v => (v == null ? "—" : `${fmt(v, 0)}°`); read.set("mu", deg(info?.mu)); read.set("sw", f ? deg(info?.swing) : "—"); read.set("K", !f && info ? `${fmt(info.K, 2)}; ${fmt(info.stroke, 0)} mm` : "—"); read.set("ln", f && fit ? `${fmt(fit.L, 0)} mm` : "—"); read.set("dv", f && fit ? `${fmt(fit.dev * 100, 1)} %` : "—"); read.set("st", f && W ? `${fmt(W.step, 0)} mm` : "—"); read.set("bob", f && W ? `${fmt(Math.min(999, W.bob * 100), 0)} %` : "—");
            const r = [], m = []; let prev = null; for (let i = 0; i <= 180; i++) { const p = poseAt(i / 180 * TAU); if (!p) continue; let v = f ? p.rock * DEG : p.B.x; if (f && prev != null) v += 360 * Math.round((prev - v) / 360); prev = v; r.push([i * 2, v]); m.push([i * 2, M.sharp(p.mu)]); } const vs = r.map(q => q[1]); if (vs.length) chart.axes(null, {label: f ? "bucaq, °" : "x, mm", min: Math.floor(Math.min(...vs) / 10 - 1) * 10, max: Math.ceil(Math.max(...vs) / 10 + 1) * 10}); chart.set("r", r); chMu.set("m", m);
        }
        function write() {
            const n = String((parseInt(log.at(-1)?.[0], 10) || 0) + 1); let r;
            if (four()) {
                const k = M.classify(G()); kinds.add(k.kind); r = [n, `${st.a} / ${st.b} / ${st.c} / ${st.d}`, M.KIND[k.kind], info ? `${fmt(info.mu, 0)}°` : "—", info ? `${fmt(info.swing, 0)}°` : "—", fit ? `${fmt(fit.L, 0)} mm, ${fmt(fit.dev * 100, 1)} %` : "—", W ? `${fmt(W.step, 0)} mm, ${fmt(Math.min(999, W.bob * 100), 0)} %` : "—"];
                if (kinds.has("crank") && kinds.has("drag") && (kinds.has("triple") || kinds.has("rocker"))) win("types", "Eyni dörd bənd: hansının ən qısa olduğu və cəmlərin nisbəti hərəkətin növünü təyin edir.");
                if (k.kind === "crank" && info && info.mu >= 45 && info.swing >= 40) win("transmission", `μmin = ${fmt(info.mu, 0)}°, yellənmə ${fmt(info.swing, 0)}°: qüvvə ləngərə yaxşı ötürülür.`);
                if (fit?.ok && fit.L >= 150) win("straight", `Düz hissə ${fmt(fit.L, 0)} mm, kənarlaşma ${fmt(fit.dev * 100, 2)} %: fırlanma düz xətt üzrə hərəkətə çevrildi.`);
            } else {
                if (!info) return ctx.toast("Dirsək tam dönmür: b ≥ a + |e| olmalıdır.", {kind: "warn"}); r = [n, `${st.sa} / ${st.sb}, e = ${st.e}`.replace("-", "−"), "Dirsək-sürgü", `${fmt(info.mu, 0)}°`, `${fmt(info.stroke, 0)} mm`, `K = ${fmt(info.K, 2)}`, "—"];
                if (info.K >= 1.3 && info.stroke >= 100) win("quick", `K = ${fmt(info.K, 2)}: iş gedişi yavaş, boş qayıtma sürətlidir. Şəpinq dəzgahı belə vaxt qazanır.`);
            }
            log.push(r); if (log.length > 40) log.shift(); table.add(r); ctx.sound?.play("tick"); ctx.changed();
        }
        let tick = 0; stage.on("overlay", () => { if (++tick % 8) return; const v = ((th * DEG) % 360 + 360) % 360; read.set("th", `${fmt(v, 0)}°`); if (document.activeElement !== c.th.input) c.th.set(v); });
        layout(); rebuild(false); if (!ctx.saved) ctx.hint("Qırmızı dirsəyin ucunu tutub fırladın: tam dövr edirmi?");
        return {
            save: () => ({...st, th: ((th % TAU) + TAU) % TAU, log, kinds: [...kinds]}),
            reset() { Object.assign(st, DEF); for (const k in R) c[k].set(st[k]); c.mode.set("four"); c.len.set(false); setRun(false); th = 1.1; dir = 1; log = []; kinds = new Set(); table.clear(); touched = false; layout(); rebuild(false); ctx.hint(""); },
            destroy() { P.clear(); },
        };
    },
};
