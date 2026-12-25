// Mühəndislik · Körpü qur və sına. Dağ dərəsində düyündən düyünə çubuq çəkib ferma qurulur, sonra
// yük maşını keçir: qüvvələr birbaşa sərtlik metodu ilə hər an hesablanır (truss_model.js), həddi aşan
// çubuq sınır və körpü həqiqətən çaya uçur (truss_fall.js).
import * as T from "./truss_model.js";
import {createFall} from "./truss_fall.js";
import {PX, RIVER_Y, createScene, drawGrid, joint, sx, sy} from "./truss_scene.js";
import {createDraw} from "./truss_draw.js";

const PARK = -1.75, EXIT = T.SPAN + 6.4, SPEED = 4.2, ZOOM = 25;    // m, m, m/s, çökmənin böyüdülməsi
const BUDGET = 9000, LIGHT = 4500, HEAVY = 30000;
const MODE_TEXT = {tension: "dartılıb qırıldı", crush: "sıxılıb əzildi", buckle: "əyilib dayanıqlığı itirdi"};

export default {
    id: "truss",
    title: "Körpü qur və sına",
    goal: "Ferma körpü qurun, çubuqlardakı dartılma və sıxılma qüvvələrini, ehtiyat əmsalını ölçün və ən yüngül möhkəm konstruksiyanı tapın.",
    width: 1200, height: 720,
    tasks: [
        {id: "stable", text: "Yarımçıq körpünü tamamlayın: heç bir düyün tərpənməsin, yol kəsilməsin"},
        {id: "truck", text: "Kütləsi ən azı 20 t olan maşını körpüdən sağ-salamat keçirin"},
        {id: "critical", text: "Keçiddən sonra çubuqları müqayisə edib ən çox yüklənmiş çubuğu göstərin"},
        {id: "budget", text: "Qiyməti 9 000 ₼-dən çox olmayan körpüdən 30 t-lıq maşın keçirin"},
        {id: "buckling", text: "Bir körpünü çubuğun əyilməsi (Eyler), başqasını dartılma və ya əzilmə ilə dağıdın"},
        {id: "optimal", text: "30 t üçün ehtiyat əmsalı ən azı 2, kütləsi isə 4,5 t-dan çox olmayan körpü qurun"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const scene = createScene(kit, stage.W, stage.H), D = createDraw(kit);
        const P = stage.add(fx.createParticles({z: 60}));
        P.max = 420;
        const st = {
            members: T.cleanDesign(saved.design) || T.starter(), mass: fx.clamp(Number(saved.mass) || 20, 5, 60) * 1000,
            mat: T.MATS[saved.mat] ? saved.mat : "steel", tool: "build", mode: "build", x: PARK, spin: 0,
            sel: null, hover: null, near: null, from: null, chain: null, sway: 0, touched: !!ctx.saved,
        };
        const fails = new Set(Array.isArray(saved.fails) ? saved.fails.filter(f => ["strength", "buckle"].includes(f)) : []);
        const undo = [];
        let solver, way, sum, now, run = null, fall = null, engine = null, lastCreak = 0, creaks = [], timers = [], fallTime = 0, live = null;
        const later = (fn, ms) => timers.push(window.setTimeout(fn, ms));
        const sound = (n, o) => ctx.sound?.play(n, o);
        const nameOf = m => `${T.nameOf(m.a.c, m.a.r)}–${T.nameOf(m.b.c, m.b.r)}`;

        // ── konstruksiya ──────────────────────────────────────────────────
        function analyse() {
            solver = T.createSolver(st.members); way = T.road(st.members); sum = T.totals(st.members);
            now = solver.stable ? solver.rest : null;
            live = st.members; run = null; st.sel = null; st.hover = null;
        }
        function edit(list, {manual = false} = {}) {
            undo.push(T.packDesign(st.members)); if (undo.length > 40) undo.shift();
            st.members = list; toBuild(); analyse(); st.touched = true; syncChart();
            if (manual && solver.stable && way.ok) { ctx.complete?.("stable"); sound("ding", {volume: 0.5}); }
            tellState(); ctx.changed();
        }
        function tellState() {
            if (!st.members.length) return ctx.hint("Düyündən düyünə çəkin: əvvəl soldan sağa yolu qurun.");
            if (!way.ok) return ctx.hint(`Yol ${T.nameOf(way.gap.c, 0)} düyünündə kəsilir: həmin sətirdə taxta və ya polad çubuq əlavə edin.`);
            if (!solver.stable) return ctx.hint(`Qurğu mexanizmdir: ${solver.free.name} düyünü sərbəst hərəkət edir. Onu üçbucaqla bağlayın.`);
            ctx.hint("Körpü dayanıqlıdır. Maşını buraxın və rənglərə baxın.");
        }
        function addMember(a, b) {
            const r = T.addMember(st.members, a, b, st.mat);
            if (!r.ok) { ctx.toast(r.why, {kind: "warn"}); sound("error", {volume: 0.4}); return false; }
            sound(st.mat === "timber" ? "hit" : st.mat === "steel" ? "clink" : "tick", {volume: 0.7, pitch: st.mat === "timber" ? 1.5 : 0.9});
            const p = joint(b.c, b.r);
            P.emit({x: p.x, y: p.y, count: 7, kind: "spark", spread: 6.28, speed: 130, life: 0.35, size: 2.6, color: "#ffd27a", gravity: 300});
            edit(r.list, {manual: true});
            return true;
        }
        function erase(m) { sound("drop", {volume: 0.6, pitch: 0.7}); edit(st.members.filter(q => q !== m)); }
        function stepBack() {
            const last = undo.pop();
            if (!last) return ctx.toast("Geri alınacaq addım yoxdur.", {kind: "warn"});
            st.members = T.cleanDesign(last) || []; toBuild(); analyse(); syncChart(); tellState(); sound("tick"); ctx.changed();
        }
        function load(key) { edit(T.normalize(T.PRESETS[key].make())); sound("thud", {volume: 0.6}); }
        function toBuild() { st.mode = "build"; st.x = PARK; fall = null; st.chain = null; st.from = null; stopEngine(); }

        // ── sınaq keçidi ──────────────────────────────────────────────────
        function go() {
            if (st.mode === "drive") return;
            if (st.mode !== "build") { toBuild(); live = st.members; now = solver.stable ? solver.rest : null; }
            if (!way.ok || !solver.stable) { tellState(); sound("error", {volume: 0.5}); stage.shake(4, 0.25); return ctx.toast(way.ok ? `${solver.free.name} düyünü sərbəstdir: körpü hələ mexanizmdir.` : "Yol kəsilir: maşın keçə bilməz.", {kind: "warn"}); }
            live = st.members;
            run = {mass: st.mass, solver, peak: live.map(() => ({r: 0, N: 0})), hist: [], sag: 0, broke: [], done: false, logged: false, all: live};
            st.mode = "drive"; st.x = PARK; st.touched = true; ctx.hint("");
            sound("engine-rev", {volume: 0.8}); engine = ctx.sound?.loop("engine", {volume: 0.22, pitch: 1.1}) ?? null;
        }
        function stopEngine() { engine?.stop(); engine = null; }
        function creak(k) {
            if (stage.time - lastCreak < 0.5 - k * 0.3) return;
            lastCreak = stage.time;
            const h = ctx.sound?.custom((c, out) => {
                const o = c.createOscillator(), f = c.createBiquadFilter(), e = c.createGain(), t = c.currentTime;
                o.type = "sawtooth"; o.frequency.setValueAtTime(150 + 60 * k, t); o.frequency.linearRampToValueAtTime(82, t + 0.28);
                f.type = "bandpass"; f.frequency.value = 820; f.Q.value = 5;
                e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.9, t + 0.05); e.gain.linearRampToValueAtTime(0.0001, t + 0.3);
                o.connect(f); f.connect(e); e.connect(out); o.start();
                return {nodes: [o]};
            }, {volume: 0.1 + 0.25 * k});
            if (h?.active) { creaks.push(h); later(() => { h.stop(); creaks = creaks.filter(q => q !== h); }, 330); }
        }
        function drive(dt) {
            st.x += SPEED * dt; st.spin += SPEED * dt / 0.5;
            const res = run.solver.solve(T.truckLoads(T.road(live).deck, run.mass, st.x));
            if (!res.ok) return collapse(res, []);
            now = res;
            const gone = [];
            let top = 0;
            live.forEach((m, i) => {
                const r = T.ratio(m, res.N[i]), k = run.all.indexOf(m);
                if (r > run.peak[k].r) run.peak[k] = {r, N: res.N[i]};
                if (r >= 1) gone.push(i); top = Math.max(top, r);
            });
            for (const u of res.u) run.sag = Math.max(run.sag, -u.y);
            const slot = Math.floor(st.x / 0.25);
            if (slot !== run.slot && st.x >= 0) { run.slot = slot; const f = new Map(live.map((m, i) => [m, res.N[i]])); run.hist.push([st.x, run.all.map(m => f.get(m) ?? 0)]); if (run.hist.length % 4 === 0) syncChart(); }
            if (top > 0.62) creak(fx.clamp((top - 0.62) / 0.38, 0, 1));
            if (gone.length) snap(res, gone);
            else if (st.x >= EXIT) finish();
        }
        function snap(res, gone) {
            for (const i of gone) {
                const m = live[i], mode = T.failMode(m, res.N[i]), a = joint(m.a.c, m.a.r), b = joint(m.b.c, m.b.r);
                run.broke.push({m, mode, N: res.N[i]});
                fails.add(mode === "buckle" ? "buckle" : "strength");
                burst((a.x + b.x) / 2, (a.y + b.y) / 2, m.mat);
            }
            const b = run.broke.at(-1);
            ctx.toast(`${nameOf(b.m)} çubuğu ${MODE_TEXT[b.mode]}: N = ${kit.fmt(b.N / 1000, 0)} kN`, {kind: "warn"});
            if (fails.size === 2) ctx.complete?.("buckling");
            const rest = live.filter((_, i) => !gone.includes(i)), next = T.createSolver(rest);
            const r2 = next.stable && T.road(rest).ok ? next.solve(T.truckLoads(T.road(rest).deck, run.mass, st.x)) : {ok: false};
            if (r2.ok && !rest.some((m, i) => T.ratio(m, r2.N[i]) >= 1)) { live = rest; run.solver = next; now = r2; return; }
            collapse(res, gone);
        }
        function burst(x, y, mat) {
            sound("crack", {volume: 1}); sound(mat === "timber" ? "hit" : "bang", {volume: 0.8, pitch: mat === "timber" ? 0.8 : 1.6});
            stage.shake(10, 0.5);
            P.emit({x, y, kind: "flash", size: 54, life: 0.16, color: "rgba(255,230,170,.9)"});
            P.emit({x, y, count: 16, kind: mat === "timber" ? "shard" : "spark", spread: 6.28, speed: 330, life: 1.1, size: mat === "timber" ? 6 : 3.4, color: mat === "timber" ? "#b98350" : "#ffcf70", gravity: 900, drag: 0.6});
        }
        function collapse(res, gone) {
            const u = res.u || [];
            fall = createFall({members: live, nodes: run.solver.nodes, u, broken: gone, truck: st.x > -0.4 && st.x < T.SPAN + 4 ? {x: st.x, speed: SPEED} : null});
            st.mode = "fall"; fallTime = 0; run.done = true; run.safety = 1 / Math.max(...run.peak.map(p => p.r), 1e-9); run.failed = true;
            stopEngine(); sound("boom", {volume: 0.7, pitch: 1.2}); syncChart();
            ctx.hint("Körpü uçdu. Hansı çubuğun birinci sındığına baxın, sonra «Bərpa et» düyməsini basın.");
            ctx.changed();
        }
        function finish() {
            st.mode = "passed"; stopEngine(); run.done = true; now = solver.rest;
            run.safety = 1 / Math.max(...run.peak.map(p => p.r), 1e-9);
            sound("ding", {volume: 0.8}); syncChart();
            const whole = !run.broke.length;
            if (whole) {
                if (run.mass >= 20000) ctx.complete?.("truck");
                if (run.mass >= HEAVY && sum.cost <= BUDGET) ctx.complete?.("budget");
                if (run.mass >= HEAVY && sum.mass <= LIGHT && run.safety >= 2) ctx.complete?.("optimal");
            }
            ctx.toast(whole ? `Maşın keçdi. Ehtiyat əmsalı n = ${kit.fmt(run.safety, 2)}` : "Maşın keçdi, amma körpüdə sınan çubuq var.", {kind: whole ? "ok" : "warn"});
            ctx.hint("Çubuğun üzərinə gəlib qüvvəyə və ehtiyata baxın. Ən yüklüsünü seçin.");
            ctx.changed();
        }
        function answer() {
            if (!run?.done || run.failed) return ctx.toast("Əvvəlcə maşını körpüdən tam keçirin.", {kind: "warn"});
            const i = run.all.indexOf(st.sel);
            if (i < 0) return ctx.toast("Əvvəlcə körpüdə bir çubuq seçin.", {kind: "warn"});
            const best = Math.max(...run.peak.map(p => p.r));
            if (run.peak[i].r >= best * 0.985) { ctx.complete?.("critical"); sound("ding"); ctx.toast(`Düzdür: ${nameOf(st.sel)}, ehtiyat ${kit.fmt(1 / run.peak[i].r, 2)}`, {kind: "ok"}); } else { sound("error", {volume: 0.4}); ctx.toast(`Bu çubuğun ehtiyatı ${kit.fmt(1 / run.peak[i].r, 2)}, daha yüklüsü var.`, {kind: "warn"}); }
        }

        // ── səhnə ─────────────────────────────────────────────────────────
        const live2 = i => {                                           // düyünün ekrandakı (böyüdülmüş) yeri
            const s = st.mode === "drive" ? run.solver : solver, nd = s.nodes[i], p = joint(nd.c, nd.r);
            if (now?.u?.[i]) return {x: p.x + now.u[i].x * PX * ZOOM, y: p.y - now.u[i].y * PX * ZOOM};
            const k = s.mode?.[i];
            return k && st.members.length > 1 ? {x: p.x + k.x * st.sway, y: p.y - k.y * st.sway} : p;
        };
        const place = () => {
            const s = st.mode === "drive" ? run.solver : solver, map = new Map();
            s.nodes.forEach((nd, i) => map.set(T.keyOf(nd.c, nd.r), live2(i)));
            return (c, r) => map.get(T.keyOf(c, r)) || joint(c, r);
        };
        const nearJoint = (p, R = 24) => {
            let best = null, d = R;
            for (let c = 0; c <= T.COLS; c++) for (let r = T.ROW_MIN; r <= T.ROW_MAX; r++) { const q = joint(c, r), e = Math.hypot(p.x - q.x, p.y - q.y); if (e < d) { d = e; best = {c, r}; } }
            return best;
        };
        const nearMember = p => {
            let best = null, d = 15;
            for (const m of st.members) {
                const a = joint(m.a.c, m.a.r), b = joint(m.b.c, m.b.r), dx = b.x - a.x, dy = b.y - a.y;
                const t = fx.clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy), 0.06, 0.94), e = Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
                if (e < d) { d = e; best = m; }
            }
            return best;
        };
        stage.on("background", (g, s) => { scene.background(g, s.time); scene.banks(g); });
        stage.add({                                                     // qurma sahəsi
            z: 10,
            hit(p) { return (st.mode === "build" || st.mode === "passed") && !!(nearJoint(p) || nearMember(p)); },
            get cursor() { return st.tool === "erase" ? "not-allowed" : st.near ? "crosshair" : "pointer"; },
            onPointerDown(p) {
                const j = nearJoint(p), m = nearMember(p);
                if (st.tool === "erase") {
                    if (m) erase(m);
                    return {move(q) { const k = nearMember(q); if (k && Math.hypot(q.x - p.x, q.y - p.y) > 20) { p = q; erase(k); } }};
                }
                if (st.mode === "passed" || !j) { st.sel = m; syncChart(); sound("tick", {volume: 0.6}); return {}; }
                if (st.chain && (st.chain.c !== j.c || st.chain.r !== j.r)) { const a = st.chain; st.chain = addMember(a, j) ? j : null; return {}; }
                st.from = j; sound("tick", {volume: 0.6, pitch: 1.3});
                return {
                    move(q) { st.pt = q; st.near = nearJoint(q, 34); },
                    up(q) {
                        const e = nearJoint(q, 34), a = st.from; st.from = null; st.pt = null;
                        if (!e) return;
                        if (e.c === a.c && e.r === a.r) { st.chain = st.chain ? null : j; if (st.chain) ctx.hint("İndi ikinci düyünü klikləyin (eyni düyün: ləğv)."); return; }
                        st.chain = null; addMember(a, e);
                    },
                };
            },
            draw(g) { drawBridge(g); },
        });
        stage.add({                                                     // maşın
            z: 9,                                                       // yaxın ferma maşının önündə görünür
            hit(p) { return st.mode === "build" && p.x < sx(PARK) + 45 && p.y > sy(0) - 128 && p.y < sy(0) + 4; },
            onClick: go,
            draw(g, s, {hovered}) {
                if (st.mode === "fall") { if (!fall.car) return; const a = fall.pts[fall.car.rear], b = fall.pts[fall.car.front]; D.truck(g, sx(b.x), sy(b.y) - 11 * fx.clamp(1 - fallTime * 2, 0, 1), Math.atan2(a.y - b.y, b.x - a.x), st.mass, st.spin, false); return; }
                const f = height(st.x), r = height(st.x - 4.05);
                D.truck(g, sx(st.x), sy(0.5) - 11 + f, Math.atan2(f - r, 4.05 * PX), st.mass, st.spin, hovered);
            },
        });
        stage.add({z: 55, draw(g) { scene.water(g, stage.time); }});
        function height(x) {                                            // yolun çökməsi, px (aşağı müsbət)
            if (x <= 0 || x >= T.SPAN) return 0;
            const d = way.deck.find(q => x >= q.x0 && x <= q.x1), at = place();
            if (!d) return 0;
            const t = (x - d.x0) / (d.x1 - d.x0), y0 = sy(0);
            return (at(d.a.c, 0).y - y0) * (1 - t) + (at(d.b.c, 0).y - y0) * t;
        }
        function valueOf(m) {
            const past = st.mode === "passed" && run ? run.peak[run.all.indexOf(m)] : null;
            if (past) return past;
            const i = live.indexOf(m), N = now && i >= 0 ? now.N[i] : 0;
            return {N, r: T.ratio(m, N)};
        }
        function drawBridge(g) {
            drawGrid(g, draw, st.mode === "build" ? 0.95 : st.mode === "passed" ? 0.25 : 0, st.near || st.chain);
            const used = new Set(solver.nodes.map(n => T.keyOf(n.c, n.r)));
            for (const s of T.SUPPORTS) if (st.mode === "build" || used.has(T.keyOf(s.c, s.r))) D.support(g, s, used.has(T.keyOf(s.c, s.r)));
            if (st.mode === "fall") {
                const q = i => ({x: sx(fall.pts[i].x), y: sy(fall.pts[i].y)});
                for (const l of fall.links) if (l.deck) D.deck(g, q(l.a), q(l.b));
                for (const l of fall.links) D.member(g, q(l.a), q(l.b), {mat: l.mat});
                return;
            }
            const at = place(), list = st.mode === "drive" ? live : st.members;
            for (const m of list) if (m.a.r === 0 && m.b.r === 0 && m.mat !== "cable") { const [p, q] = m.a.c < m.b.c ? [m.a, m.b] : [m.b, m.a]; D.deck(g, at(p.c, p.r), at(q.c, q.r)); }
            for (const m of list) {
                const v = valueOf(m), lim = T.limits(m);
                const bow = st.mode === "drive" && v.N < 0 && lim.slender && v.r > 0.5 ? (v.r - 0.5) ** 2 * 60 : 0;
                D.member(g, at(m.a.c, m.a.r), at(m.b.c, m.b.r), {mat: m.mat, N: v.N, r: v.r, bow, hot: m === st.hover, sel: m === st.sel});
            }
            for (const nd of solver.nodes) D.plate(g, at(nd.c, nd.r), {hot: st.near && st.near.c === nd.c && st.near.r === nd.r, bad: !solver.stable && solver.free?.c === nd.c && solver.free?.r === nd.r});
            if (st.mode !== "build") return;
            if (!st.touched) for (const [i, q] of T.MISSING.entries()) {   // çatmayan çubuqların yeri
                const a = joint(q.a.c, q.a.r), b = joint(q.b.c, q.b.r), k = (stage.time * 0.7 + i * 0.5) % 1;
                g.setLineDash([9, 9]); g.lineWidth = 4; g.strokeStyle = "rgba(255,214,74,.95)"; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]);
                g.fillStyle = "#ffffff"; g.strokeStyle = "#b07a00"; g.lineWidth = 2; g.beginPath(); g.arc(fx.lerp(a.x, b.x, k), fx.lerp(a.y, b.y, k), 7, 0, 6.283); g.fill(); g.stroke();
            }
            if (st.members.length > 1 && !solver.stable && solver.free) { const p = at(solver.free.c, solver.free.r); draw.tag(g, `${solver.free.name} sərbəstdir`, p.x, p.y - 27, {size: 14, bg: "#c8311e", color: "#fff"}); }
            const from = st.from || st.chain;
            if (from) {
                const a = joint(from.c, from.r), t = st.near && (st.near.c !== from.c || st.near.r !== from.r) ? joint(st.near.c, st.near.r) : st.pt || (stage.pointer.inside ? stage.pointer : null);
                if (t) {
                    const L = Math.hypot(t.x - a.x, t.y - a.y) / PX, long = L > T.MAX_LEN;
                    g.globalAlpha = 0.75; D.member(g, a, t, {mat: st.mat}); g.globalAlpha = 1;
                    draw.tag(g, `${kit.fmt(L, 1)} m${long ? " · uzundur" : ""}`, (a.x + t.x) / 2, (a.y + t.y) / 2 - 22, {size: 14, bg: long ? "#c8311e" : "#14222e", color: "#fff"});
                }
                D.plate(g, a, {hot: true});
            }
        }

        // ── alət zolağı ───────────────────────────────────────────────────
        const BY = 668, BH = 42;
        const buttons = [
            {id: "timber", mat: "timber", label: "Taxta", x: 556, w: 98}, {id: "steel", mat: "steel", label: "Polad", x: 660, w: 98}, {id: "cable", mat: "cable", label: "Tros", x: 764, w: 90},
            {id: "erase", label: "Sil", x: 860, w: 54}, {id: "undo", label: "Geri al", x: 920, w: 82}, {id: "go", go: true, label: "Maşını burax", x: 1010, w: 176},
        ];
        for (const b of buttons) {
            Object.assign(b, {y: BY, h: BH});
            stage.add({
                z: 70, hit: p => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h,
                onClick() { sound("click", {volume: 0.6}); if (b.id === "undo") stepBack(); else if (b.go) st.mode === "drive" ? skip() : st.mode === "build" ? go() : restore(); else pick(b.id); },
                draw(g, s, {hovered}) {
                    if (b.go) b.label = {build: "Maşını burax", drive: "Dayandır", fall: "Bərpa et", passed: "Yenidən sına"}[st.mode];
                    D.toolButton(g, b, b.id === "erase" ? st.tool === "erase" : b.mat && st.tool === "build" && st.mat === b.id, hovered, !b.go && st.mode === "drive");
                },
            });
        }
        function skip() { toBuild(); analyse(); tellState(); }
        function restore() { const again = st.mode === "passed"; toBuild(); live = st.members; now = solver.stable ? solver.rest : null; if (again) go(); else tellState(); }
        function pick(id) {
            st.chain = null;
            if (id === "erase") { st.tool = st.tool === "erase" ? "build" : "erase"; if (st.tool === "erase") ctx.hint("Silmək üçün çubuğu klikləyin."); else tellState(); } else { st.tool = "build"; st.mat = id; }
            if (st.mode === "fall" || st.mode === "passed") { toBuild(); live = st.members; now = solver.stable ? solver.rest : null; }
            toolChips.set(st.tool === "erase" ? "erase" : st.mat); ctx.changed();
        }

        stage.on("overlay", g => {
            const s = st.mode === "drive" ? 1 / Math.max(...live.map(m => valueOf(m).r), 1e-9) : run?.safety ?? null;
            D.hud(g, stage.W, {...sum, safety: s});
            const m = st.hover || st.sel;
            if (m && st.mode !== "fall") {
                const v = valueOf(m), k = T.MATS[m.mat], lim = T.limits(m), a = joint(m.a.c, m.a.r), b = joint(m.b.c, m.b.r);
                D.info(g, stage.W, {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, [
                    ["Uzunluq", `${kit.fmt(T.lengthOf(m), 2)} m`],
                    [v.N >= 0 ? "Dartılma N" : "Sıxılma N", `${kit.fmt(Math.abs(v.N) / 1000, 1)} kN`, v.N >= 0 ? D.PULL : D.PUSH],
                    ["Gərginlik σ", `${kit.fmt(Math.abs(v.N) / k.A / 1e6, 1)} MPa`],
                    [v.N < 0 && lim.slender ? "Hədd (Eyler)" : "Hədd", `${kit.fmt((v.N >= 0 ? lim.tension : lim.comp) / 1000, 0)} kN`],
                    ["Ehtiyat n", v.r > 0.01 ? kit.fmt(1 / v.r, 2) : "> 100", v.r > 0.5 ? D.PUSH : "#0f7a3d"],
                ], `${nameOf(m)} · ${k.label}`);
            }
            if (st.mode === "drive" || st.mode === "build" && solver.stable) { g.font = draw.font(13, 700); g.textAlign = "left"; g.fillStyle = "#f4fbff"; g.fillText(`Çökmə ×${ZOOM} böyüdülüb`, 26, 706); }
        });

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "n", label: "Ehtiyat əmsalı n", digits: 2, color: "#168a49"}, {id: "sag", label: "Ən böyük çökmə", unit: "mm", digits: 1, color: "#1668d8"},
            {id: "N", label: "Seçilmiş çubuq N", unit: "kN", digits: 1, color: "#d92b1c"}, {id: "s", label: "Gərginlik σ", unit: "MPa", digits: 1},
            {id: "cost", label: "Qiymət", unit: "₼", digits: 0, color: "#b07a00"}, {id: "m", label: "Körpünün kütləsi", unit: "t", digits: 2},
        ]);
        const test = ctx.side.section("Sınaq");
        const massSlider = test.slider({label: "Maşının kütləsi", min: 5, max: 60, step: 1, value: st.mass / 1000, unit: "t", digits: 0, onInput: v => { if (st.mode === "drive") return massSlider.set(st.mass / 1000); st.mass = v * 1000; }, onChange: () => ctx.changed()});
        const testRow = test.row();
        testRow.button({label: "Maşını burax", kind: "primary", onClick: () => { if (st.mode !== "drive") go(); }});
        testRow.button({label: "Jurnala yaz", onClick: log});
        test.button({label: "Seçdiyim çubuq ən yüklüdür", onClick: answer});
        const build = ctx.side.section("Qurma");
        const toolChips = build.chips({label: "Alət", value: st.mat, options: [...Object.values(T.MATS).map(m => ({value: m.id, label: m.label, title: m.note})), {value: "erase", label: "Sil"}], onChange: v => { if (v === "erase" && st.tool === "erase") return; pick(v); }});
        const pair = build.input({label: "Çubuq (düyün adları ilə)", placeholder: "D4 E3", submitLabel: "Tətbiq et", maxLength: 8, hint: "Hərf sütunu, rəqəm sətri göstərir; yol 3-cü sətirdədir.", onSubmit(v) {
            const [a, b] = v.replace(/[–—-]/g, " ").split(/[\s,;]+/).map(T.parseName);
            if (!a || !b) return pair.message("Məsələn: D4 E3", "error");
            const old = st.members.find(m => T.sameMember(m, a, b));
            if (st.mode === "drive") return pair.message("Əvvəlcə sınaq bitsin.", "error");
            pair.message("");
            if (st.tool === "erase") { if (old) erase(old); else pair.message("Belə çubuq yoxdur.", "error"); } else if (addMember(a, b)) pair.set("");
        }});
        build.button({label: "Çubuğu seç və ölç", onClick() { const [a, b] = pair.get().split(/[\s,–-]+/).map(T.parseName); const m = a && b && st.members.find(q => T.sameMember(q, a, b)); if (m) { st.sel = m; syncChart(); } else { const i = st.members.indexOf(st.sel); st.sel = st.members[(i + 1) % Math.max(1, st.members.length)] || null; syncChart(); } }});
        const row = build.row();
        row.button({label: "Geri al", onClick: () => { if (st.mode !== "drive") stepBack(); }});
        row.button({label: "Hamısını sil", onClick: () => { if (st.mode !== "drive") edit([]); }});
        const ready = ctx.side.section("Hazır körpülər").row();
        for (const [key, p] of Object.entries(T.PRESETS)) ready.button({label: p.label, onClick: () => { if (st.mode !== "drive") load(key); }});
        ctx.side.section("Materiallar").note(Object.values(T.MATS).map(m => `${m.label}: ${m.note}, ${m.price} ₼/m`).join(". ") + `. Hər düyün ${T.JOINT_PRICE} ₼.`);
        ctx.side.section("Necə işləyir").note("Düyünlər oynaqdır, çubuqlar yalnız dartılır və ya sıxılır. Qüvvələr sərtlik metodu ilə tapılır: K·u = F. Hədd: dartılmada σ·A, sıxılmada σ·A və Eyler qüvvəsi π²EI/L² arasından kiçiyi. Körpüdə iki eyni ferma var, maşının çəkisi yarıya bölünür; 3 kN/m yol örtüyü və çubuqların öz çəkisi nəzərə alınır. Dinamik zərbə və yan əyilmə sayılmır.");

        const chartN = ctx.bottom.chart({title: "Seçilmiş çubuqda qüvvə: maşının yerindən asılılıq", x: {label: "ön ox, m", min: 0, max: 30}, y: {label: "N, kN"}, series: [{id: "N", color: "#1668d8"}]});
        const chartS = ctx.bottom.chart({title: "Ehtiyat əmsalı n maşının kütləsindən asılı (jurnal)", x: {label: "m, t", min: 0, max: 60}, y: {label: "n", min: 0, max: 5}, series: [{id: "n", color: "#168a49", type: "dots"}]});
        chartS.guides([{y: 1, color: "#d92b1c"}, {y: 2, color: "#b07a00"}]);
        const table = ctx.bottom.table({columns: ["#", "Qiymət, ₼", "Kütlə, t", "Maşın, t", "n", "Çökmə, mm", "Nəticə"], max: 40});
        table.load(saved.rows);
        plotRows();
        function plotRows() { chartS.set("n", table.rows().map(r => [parseFloat(r[3]), parseFloat(String(r[4]).replace(",", "."))]).filter(p => p.every(Number.isFinite))); }
        function log() {
            if (!run?.done) return ctx.toast("Əvvəlcə maşını körpüdən buraxın.", {kind: "warn"});
            if (run.logged) return ctx.toast("Bu sınaq artıq jurnaldadır.", {kind: "warn"});
            run.logged = true;
            const b = run.broke[0];
            table.add([table.rows().length + 1, Math.round(sum.cost), kit.fmt(sum.mass / 1000, 2), run.mass / 1000, kit.fmt(run.safety, 2), kit.fmt(run.sag * 1000, 1), b ? `${nameOf(b.m)} ${MODE_TEXT[b.mode]}` : "keçdi"]);
            plotRows(); sound("tick"); ctx.changed();
        }
        function syncChart() {
            if (!chartN) return;
            const m = st.sel, i = run ? run.all.indexOf(m) : -1;
            const pts = i >= 0 ? run.hist.map(([x, N]) => [x, N[i] / 1000]) : [];
            const lo = Math.min(0, ...pts.map(p => p[1])), hi = Math.max(0, ...pts.map(p => p[1]));
            chartN.axes(null, {min: Math.floor(lo / 50) * 50, max: Math.max(50, Math.ceil(hi / 50) * 50)});
            chartN.set("N", pts);
        }

        // ── dövr ──────────────────────────────────────────────────────────
        stage.on("update", dt => {
            const p = stage.pointer, free = p.inside && (st.mode === "build" || st.mode === "passed" || st.mode === "drive");
            if (!st.from) { st.near = free && st.mode === "build" && st.tool === "build" ? nearJoint(p) : null; st.hover = free && !st.near && !st.chain && p.y < 650 ? nearMember(p) : null; }
            st.sway = Math.sin(stage.time * 2.6) * 9;
            if (dt) {
                if (st.mode === "drive") drive(dt);
                if (st.mode === "fall") {
                    fallTime += dt;
                    for (const e of fall.advance(dt)) {
                        const x = sx(e.x);
                        if (e.kind === "break") { if (fallTime > 0.05) burst(x, sy(e.y), e.mat); continue; }
                        const k = fx.clamp(e.speed / 13, 0.25, 1) * (e.car ? 1.5 : 1);
                        P.emit({x, y: RIVER_Y, count: Math.round(20 * k), kind: "drop", spread: 1.1, speed: 330 * k, life: 1.3, size: 4 * k + 1, color: "rgba(226,246,248,.9)", gravity: 780, jitter: 14 * k});
                        P.emit({x, y: RIVER_Y, count: 5, kind: "smoke", spread: 2, speed: 60, life: 1.2, size: 22 * k, grow: 30, color: "rgba(240,252,252,.5)"});
                        sound("pour", {volume: 1.2 * k, pitch: 0.6}); if (e.car) { sound("boom", {volume: 0.8, pitch: 0.8}); stage.shake(14, 0.6); }
                    }
                }
            }
            const m = st.sel || st.hover, v = m && st.mode !== "fall" ? valueOf(m) : null;
            read.set("n", run?.safety ?? "—"); read.set("sag", run ? run.sag * 1000 : now ? Math.max(0, ...now.u.map(u => -u.y)) * 1000 : "—");
            read.set("N", v ? v.N / 1000 : "—"); read.set("s", v ? Math.abs(v.N) / T.MATS[m.mat].A / 1e6 : "—");
            read.set("cost", sum.cost); read.set("m", sum.mass / 1000);
        });

        analyse();
        ctx.hint(ctx.saved ? "" : "Körpü yarımçıqdır və tərpənir: sarı xətlər boyunca düyündən düyünə iki çubuq çəkin.");
        return {
            save: () => ({design: T.packDesign(st.members), mass: st.mass / 1000, mat: st.mat, fails: [...fails], rows: table.rows()}),
            reset() {
                st.members = T.starter(); st.mass = 20000; st.mat = "steel"; st.tool = "build"; st.touched = false; undo.length = 0; fails.clear(); P.clear();
                toBuild(); analyse(); massSlider.set(20); toolChips.set("steel"); table.clear(); plotRows(); syncChart();
                ctx.hint("Sarı xətlər boyunca düyündən düyünə iki çubuq çəkin.");
            },
            destroy() { stopEngine(); creaks.forEach(h => h.stop()); timers.forEach(t => window.clearTimeout(t)); timers = []; },
        };
    },
};
