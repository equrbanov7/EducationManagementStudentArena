// Riyaziyyat · Qradiyent enişi. İtki funksiyası sübh çağı dağ relyefidir: kürəcik seçilmiş
// optimallaşdırıcının qaydası ilə addım-addım enir. Üç rejim: 1) tək eniş, 2) dörd optimallaşdırıcının
// yarışı (qalib qabaqcadan deyilir), 3) xətti reqressiya — xətt nöqtələri gözünüzün qabağında öyrənir.
import * as M from "./descent_model.js";
import {COL, NAME, RIGHT, createDraw} from "./descent_draw.js";
import {LMAP, PTS, drawReg, fromPx, inPlane, toPx} from "./descent_reg.js";

const MODES = [["one", "1. Eniş"], ["race", "2. Yarış"], ["reg", "3. Xətt"]];
const INFO = {
    bowl: ["Çanaq", "f = 1,25x² + 1,25y²"], valley: ["Uzun dərə", "f = 0,2x² + 4y²"], wells: ["İki çuxur", "f = 1,2(x² − 1)² + 0,35x + 1,2y²"],
    saddle: ["Yəhər", "f = 0,8x² − 0,9y² + 0,45y⁴"], rosen: ["Rozenbrok", "f = (1 − x)² + 10(y − x²)²"],
};
const STATE = {ok: "minimuma çatdı", flat: "dayandı", off: "uçdu", limit: "500 addım bəs etmədi"};
const LR0 = -3, LR1 = 0;
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const defaults = () => ({mode: "one", surf: "valley", opt: "gd", lr: 0.02, beta: 0.9, sigma: 0.5, rate: 20, yaw: 0.6, pitch: 0.62, starts: Object.fromEntries(Object.entries(M.SURF).map(([k, s]) => [k, s.start.slice()])), pts: PTS.map(p => p.slice()), kb: [-1, 5], edited: false, pred: "", cur: 0, log: [], wins: []});

export default {
    id: "descent",
    title: "Qradiyent enişi",
    goal: "Kürəciyi itki relyefində ən dərin yerə endirin: addım ölçüsünün və optimallaşdırıcının enişi necə dəyişdiyini ölçün, sonra xətti özünüz öyrədin.",
    tasks: [
        {id: "converge", text: "Uzun dərədə f ≥ 1 olan yerdən başlayıb minimuma ən çoxu 50 addıma çatın"},
        {id: "critical", text: "Kritik addımı tapın: GD-nin çatdığı və uçduğu iki η, fərqi 0,02-dən çox olmasın (Çanaq və ya Uzun dərə)"},
        {id: "escape", text: "İki çuxurda GD yerli minimumda ilişsin, sonra həmin yerdən momentumla ən dərin çuxura keçin"},
        {id: "saddle", text: "Yəhərdə y = 0 xəttindən başlayın: GD yəhər nöqtəsində dayansın, sonra həmin yerdən küylü SGD ilə minimuma enin"},
        {id: "regress", text: "Reqressiyada nöqtələri özünüz dəyişin və k ilə b-ni analitik həllə 1 % dəqiqliklə öyrədin"},
        {id: "race", text: "İki fərqli səthdə yarışın qalibini buraxılışdan əvvəl düz deyin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, fmt = kit.fmt, D = createDraw(kit);
        const st = {...defaults(), ...restore(ctx.saved)}, W = stage.W, H = stage.H;
        let rs = [], ghost = null, playing = false, acc = 0, hot = "", winId = "", version = 0, reg = null, slowYaw = !ctx.saved, handled = true;
        const rng = M.mulberry(Math.floor(Math.random() * 2 ** 31)), sparks = stage.add(fx.createParticles({z: 60})), done = new Set();

        function restore(s) {
            if (!s || typeof s !== "object") return {};
            const d = defaults(), o = {}, pair = (v, a, b, c, e, z) => (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]) ? [num(v[0], a, b, 0), num(v[1], c, e, 0)] : z);
            if (MODES.some(m => m[0] === s.mode)) o.mode = s.mode;
            if (typeof s.surf === "string" && Object.hasOwn(M.SURF, s.surf)) o.surf = s.surf;
            if (M.OPTS.includes(s.opt)) o.opt = s.opt; if (M.OPTS.includes(s.pred)) o.pred = s.pred;
            for (const [k, a, b] of [["lr", 0.001, 1], ["beta", 0, 0.99], ["sigma", 0, 3], ["rate", 2, 60], ["yaw", -50, 50], ["pitch", 0.3, 1.25]]) o[k] = num(s[k], a, b, d[k]);
            for (const k in d.starts) { const [a, b, c, e] = M.SURF[k].dom; d.starts[k] = pair(s.starts?.[k], a, b, c, e, d.starts[k]); } o.starts = d.starts;
            if (Array.isArray(s.pts)) { const q = s.pts.map(p => pair(p, 0, 5, 0, 6, null)).filter(Boolean).slice(0, 14); if (q.length >= 2) o.pts = q; }
            o.kb = pair(s.kb, -3, 3, -4, 9, d.kb); o.edited = s.edited === true;
            if (Array.isArray(s.log)) o.log = s.log.filter(r => r && typeof r === "object" && Object.hasOwn(M.SURF, String(r.s)) && M.OPTS.includes(r.o) && STATE[r.e] && [r.lr, r.n, r.x, r.y].every(Number.isFinite)).slice(-60).map(r => ({s: r.s, o: r.o, e: r.e, lr: r.lr, n: r.n, x: r.x, y: r.y, l: r.l === true}));
            if (Array.isArray(s.wins)) o.wins = Object.keys(M.SURF).filter(k => s.wins.includes(k));
            return o;
        }
        const is = m => st.mode === m, surf = () => M.SURF[st.surf], fn = () => (is("reg") ? reg : surf()), mapId = () => (is("reg") ? "reg" + version : st.surf);
        const start = () => (is("reg") ? st.kb : st.starts[st.surf]);
        const params = opt => ({opt, lr: st.lr, beta: st.beta, sigma: st.sigma});
        const upto = r => (r.state === "run" && playing ? r.n - 1 + Math.min(1, acc) : r.n);
        const cur = () => rs.find(r => r.p.opt === st.opt) || rs[0];
        function posOf(r) { const u = upto(r), i = Math.max(0, Math.floor(u)), k = u - i, a = r.path[i], b = r.path[Math.min(r.path.length - 1, i + 1)]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }

        function clear(keep) { if (keep && rs.length === 1 && rs[0].n > 2) ghost = rs[0]; if (!keep) ghost = null; rs = []; playing = false; winId = ""; handled = true; acc = 0; label(); curves(); }
        function begin() {
            if (!fn()) { ctx.toast("Ən azı iki nöqtə fərqli x-də olmalıdır.", {kind: "warn"}); return false; }
            if (is("race") && !st.pred) { ctx.toast("Əvvəlcə qalibi seçin: sağdakı siyahıda birinə klikləyin.", {kind: "warn"}); return false; }
            clear(is("one")); rs = (is("race") ? M.OPTS : [st.opt]).map(o => M.runner(fn(), start(), params(o))); handled = false; ctx.hint(""); return true;
        }
        const active = () => rs.some(r => r.state === "run");
        function go() { if (playing) { playing = false; acc = 0; label(); return; } if (!active() && !begin()) return; playing = true; acc = 1; ctx.sound?.play("whoosh", {volume: 0.3}); label(); }
        function one() { if (!active() && !begin()) return; playing = false; acc = 0; advance(); ctx.sound?.play("tick", {volume: 0.5}); label(); if (!active()) finish(); }
        function advance() { for (const r of rs) if (r.state === "run") { M.step(fn(), r, rng); if (r.state === "off") ctx.sound?.play("drop", {volume: 0.6}); } curves(); }
        function finish() {
            if (handled || !rs.length) return; handled = true; playing = false; acc = 0; label();
            const w = is("race") ? M.winner(rs) : null; winId = w?.p.opt || "";
            for (const r of rs) {
                const place = is("reg") ? "Reqressiya" : INFO[st.surf][0], f0 = r.loss[0];
                if (!is("reg")) { st.log.push({s: st.surf, o: r.p.opt, e: r.state, lr: r.p.lr, n: r.n, x: r.start[0], y: r.start[1], l: f0 >= 1}); if (st.log.length > 60) st.log.shift(); }
                table.add([place, NAME[r.p.opt], fmt(r.p.lr, r.p.lr < 0.1 ? 4 : 3), `(${mn(r.start[0])}; ${mn(r.start[1])})`, r.n, D.num(r.f), STATE[r.state] + (winId === r.p.opt ? ", qalib" : "")]);
            }
            dots(); judge(w); ctx.changed();
        }
        const mn = v => fmt(v, 2).replace("-", "−");
        function win(id, msg) { if (done.has(id)) return false; done.add(id); ctx.sound?.play("ding"); ctx.hint(msg); ctx.complete?.(id); const r = cur(); if (r && !is("reg")) { const q = D.place(...r.path.at(-1)); sparks.emit({x: q.x, y: q.y - 10, count: 30, kind: "spark", spread: 6.283, speed: 280, life: 0.8, size: 4, color: "#ffe39a", drag: 1.5}); } return true; }
        function judge(w) {
            const r = cur(), L = st.log, same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 0.06; let said = false;
            if (is("race")) {
                if (!w) { ctx.hint("Hamısı uçdu: η çox böyükdür."); return; }
                if (w.p.opt === st.pred) { if (!st.wins.includes(st.surf)) st.wins.push(st.surf); if (st.wins.length >= 2) said = win("race", `Düz tapdınız: qalib ${NAME[w.p.opt]}. Üsulu səthə görə seçirlər.`); if (!said) ctx.hint(`Düz tapdınız: ${NAME[w.p.opt]}. İndi başqa səthdə yoxlayın.`); } else ctx.hint(`Qalib ${NAME[w.p.opt]} oldu. η-nı və ya səthi dəyişib yenidən təxmin edin.`);
                return;
            }
            if (is("reg")) { if (r.state === "ok" && st.edited) said = win("regress", `${r.n} addıma k və b analitik həllə 1 % yaxınlaşdı.`); if (!said) ctx.hint(r.state === "ok" ? (st.edited ? "Xətt analitik həllə çatdı." : "Çatdı. İndi nöqtələri dəyişib yenidən öyrədin.") : r.state === "off" ? "İtki böyüdü və xətt uçdu: η-nı azaldın." : "500 addım bəs etmədi: η-nı artırın və ya momentum seçin."); return; }
            const l = L.at(-1);
            if (L.some(q => q.s === "valley" && q.e === "ok" && q.l && q.n <= 50)) said = win("converge", `${l.n} addım. Burada η-nı dərənin dar istiqaməti məhdudlaşdırır.`) || said;
            for (const s of ["bowl", "valley"]) { const q = L.filter(a => a.s === s && a.o === "gd"), a = Math.max(0, ...q.filter(b => b.e === "ok").map(b => b.lr)), b = Math.min(9, ...q.filter(c => c.e === "off").map(c => c.lr)); if (a && b < 9 && b > a && b - a <= 0.0201) said = win("critical", `Kritik addım ${fmt(a, 3)}–${fmt(b, 3)}, nəzəriyyə 2/L = ${fmt(M.critical(M.SURF[s]), 3)}.`) || said; }
            if (L.some(a => a.s === "wells" && a.o === "gd" && a.e === "flat" && a.x > 0 && L.some(b => b.s === "wells" && b.o === "mom" && b.e === "ok" && same(a, b)))) said = win("escape", "Momentum təpəni aşdı, GD isə yerli minimumda qalmışdı.") || said;
            if (L.some(a => a.s === "saddle" && a.o === "gd" && a.e === "flat" && Math.abs(a.y) < 0.02 && L.some(b => b.s === "saddle" && b.o === "sgd" && b.e === "ok" && same(a, b)))) said = win("saddle", "Yəhər nöqtəsində ∇f = 0-dır, küy kürəciyi beldən itələdi.") || said;
            if (!said) ctx.hint(r.state === "ok" ? `Minimuma ${r.n} addıma çatdı.` : r.state === "off" ? "Kürəcik uçdu: addım çox böyükdür." : r.state === "flat" ? "∇f ≈ 0, amma ən dərin yer bura deyil." : "500 addım bəs etmədi: addım çox kiçikdir.");
        }

        // ── səhnə ──────────────────────────────────────────────────────
        const goals = () => (is("reg") ? [reg.min] : [surf().min, surf().min2].filter(Boolean));
        stage.on("background", g => {
            D.sky(g, W, H);
            if (is("reg")) { const r = cur(), p = r ? posOf(r) : st.kb; drawReg(g, D, kit, {pts: st.pts, fit: M.fit(st.pts), fn: reg, id: mapId(), k: p[0], b: p[1], mse: reg ? reg.f(...p) : null, opt: st.opt, rs, upto, start: st.kb, hot: typeof hot === "number" ? hot : -1, cur: st.cur}); return; }
            const s = surf(); D.land(g, s, st.surf, st, W, H);
            if (ghost && is("one")) D.trail(g, ghost, ghost.n, COL[ghost.p.opt], 0.35);
            for (const r of rs) D.trail(g, r, upto(r), COL[r.p.opt]);
            goals().forEach((m, i) => D.flag(g, ...m, i ? "" : "ən dərin yer", "#ffd45e", stage.time)); if (s.local) D.flag(g, ...s.local, "yerli minimum", "#a9b4d8", stage.time);
            const balls = rs.length ? rs.map(r => [r, ...posOf(r)]) : [[{p: {opt: st.opt}}, ...start()]];
            for (const [r, x, y] of balls) if (Number.isFinite(x + y)) { const b = D.ball(g, x, y, COL[r.p.opt], rs.length ? upto(r) * 0.9 : stage.time * 0.8); if (!rs.length) kit.draw.grabHalo(g, b.x, b.y, b.r + 7 + Math.sin(stage.time * 3) * 2, hot === "map"); }
            D.card(g, 22, 58, 282, 58); D.text(g, INFO[st.surf][0], 38, 82, 16, "#ffd596", "left", 800); D.text(g, INFO[st.surf][1], 38, 104, 14, "#fff");
            D.plan(g, RIGHT.map, s, st.surf, {rs, upto, goals: goals(), start: start()}); D.text(g, "Başlanğıcı xəritədə klikləyin", RIGHT.x + RIGHT.w / 2, RIGHT.map.y + RIGHT.map.h + 26, 14, "#fff", "center", 700);
            D.text(g, "Relyefi çevirmək üçün onu sürüşdürün", 24, 138, 13, "#efe6f2");
        });
        stage.add({z: 20, inert: true, draw(g) { D.tabs(g, MODES, st.mode, hot); D.rows(g, {rs, active: is("race") || !rs.length ? M.OPTS : [st.opt], sel: is("race") ? st.pred : st.opt, race: is("race"), win: winId, hot}); D.buttons(g, playing, hot); }});
        const inR = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h, mapR = () => (is("reg") ? LMAP : RIGHT.map);
        function what(p) {
            if (p.y > 10 && p.y < 52) { const i = Math.floor((p.x - 22) / 96); if (i >= 0 && i < 3 && p.x - 22 - i * 96 < 90) return "tab:" + MODES[i][0]; }
            if (p.x > RIGHT.x) { const i = Math.floor((p.y - RIGHT.rowY) / RIGHT.rowH); if (i >= 0 && i < 4) return "row:" + M.OPTS[i]; if (p.y > RIGHT.btnY - 2 && p.y < RIGHT.btnY + 48) return p.x < RIGHT.x + 150 ? "go" : "one"; }
            if (inR(p, mapR())) return "map";
            if (is("reg")) { let b = -1, d = 20; st.pts.forEach((q, i) => { const z = toPx(q), e = Math.hypot(z.x - p.x, z.y - p.y); if (e < d) { d = e; b = i; } }); if (b >= 0) return b; return inPlane(p) ? "plane" : ""; }
            return p.x < 930 && p.y > 120 ? "land" : "";
        }
        function setStart(p) { const q = D.fromMap(mapR(), fn(), p).map(v => Math.round(v * 100) / 100); if (!is("reg")) { if (st.surf === "saddle" && Math.abs(q[1]) < 0.05) q[1] = 0; st.starts[st.surf] = q; } else st.kb = q; clear(true); syncStart(); }
        stage.add({
            z: 30, get cursor() { return hot === "land" ? "grab" : hot === "map" || hot === "plane" ? "crosshair" : "pointer"; },
            hit(p) { hot = what(p); return hot !== ""; },
            onPointerDown(p) {
                const h = what(p); slowYaw = false;
                if (h === "land") { const y0 = st.yaw, q0 = st.pitch; return {move(q) { st.yaw = y0 + (q.x - p.x) * 0.007; st.pitch = fx.clamp(q0 + (q.y - p.y) * 0.004, 0.3, 1.25); }, up() { syncView(); ctx.changed(); }}; }
                if (h === "map") { if (!fn()) return null; setStart(p); return {move: setStart, up() { ctx.changed(); }}; }
                if (h === "plane") { if (st.pts.length >= 14) { ctx.toast("Ən çoxu 14 nöqtə qoymaq olar.", {kind: "warn"}); return null; } st.pts.push(fromPx(p)); movePts(st.pts.length - 1); ctx.sound?.play("pop", {volume: 0.4}); return {move(q) { st.pts[st.cur] = fromPx(q); movePts(st.cur); }, up() { ctx.changed(); }}; }
                if (typeof h === "number") { movePts(h, false); return {move(q) { st.pts[h] = fromPx(q); movePts(h); }, up() { ctx.changed(); }}; }
                return null;
            },
            onClick(p) { const h = what(p); if (h === "go") go(); else if (h === "one") one(); else if (String(h).startsWith("tab:")) setMode(h.slice(4)); else if (String(h).startsWith("row:")) pick(h.slice(4)); },
        });
        function movePts(i, moved = true) { st.cur = i; if (moved) { st.edited = true; reg = M.regression(st.pts); version++; clear(); } syncPts(); }
        function setMode(m) { st.mode = m; clear(); sync(); hello(); ctx.sound?.play("tick", {volume: 0.5}); ctx.changed(); }
        function pick(o) { if (is("race")) { if (playing) return; st.pred = o; clear(); ctx.hint(`Təxmininiz: ${NAME[o]}. İndi «Burax» düyməsini basın.`); } else { st.opt = o; clear(true); } sync(); ctx.sound?.play("tick", {volume: 0.5}); ctx.changed(); }

        // ── panel ──────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "n", label: "Addım", digits: 0}, {id: "f", label: "f − f*", color: "#d97706"}, {id: "g", label: "Meyil |∇f|", color: "#7c3aed"}, {id: "p", label: "Yer (x; y)", color: "#0f766e"}]);
        const S = ctx.side.section("Eniş");
        const modeC = S.chips({label: "Rejim", options: MODES.map(([value, l]) => ({value, label: l})), value: st.mode, onChange: setMode});
        const surfC = S.chips({label: "Səth", options: Object.entries(INFO).map(([value, [l]]) => ({value, label: l})), value: st.surf, onChange: v => { st.surf = v; clear(); sync(); ctx.changed(); }});
        const optC = S.chips({label: "Optimallaşdırıcı", options: M.OPTS.map(value => ({value, label: NAME[value], color: COL[value]})), value: st.opt, onChange: pick});
        const lrS = S.slider({label: "Addım ölçüsü η", min: LR0, max: LR1, step: 0.002, value: Math.log10(st.lr), format: v => { const x = 10 ** v; return fmt(x, x < 0.1 ? 4 : 3); }, onInput: v => { const x = 10 ** v; st.lr = +x.toFixed(x < 0.1 ? 4 : 3); if (!playing) clear(true); }, onChange: () => ctx.changed()});
        const beS = S.slider({label: "Momentum β", min: 0, max: 0.99, step: 0.01, value: st.beta, digits: 2, onInput: v => { st.beta = v; if (!playing) clear(true); }, onChange: () => ctx.changed()});
        const siS = S.slider({label: "SGD küyü σ", min: 0, max: 3, step: 0.05, value: st.sigma, digits: 2, onInput: v => { st.sigma = v; if (!playing) clear(true); }, onChange: () => ctx.changed()});
        const rtS = S.slider({label: "Sürət", min: 2, max: 60, step: 1, value: st.rate, unit: "addım/san", digits: 0, onInput: v => { st.rate = v; }, onChange: () => ctx.changed()});
        const row = S.row(), goB = row.button({label: "Burax", kind: "primary", onClick: go}); row.button({label: "+1 addım", onClick: one});
        const B = ctx.side.section("Başlanğıc"); let xS = null, yS = null; const boxA = B.section(""), boxK = B.section("");
        xS = boxA.slider({label: "x₀", min: 0, max: 1, step: 0.001, value: 0, format: v => mn(toDom(v, 0)), onInput: v => { startBy(v, 0); }, onChange: () => ctx.changed()});
        yS = boxA.slider({label: "y₀", min: 0, max: 1, step: 0.001, value: 0, format: v => mn(toDom(v, 1)), onInput: v => { startBy(v, 1); }, onChange: () => ctx.changed()});
        const k0 = boxK.slider({label: "k₀", min: -3, max: 3, step: 0.05, value: st.kb[0], digits: 2, onInput: v => { st.kb = [v, st.kb[1]]; clear(true); }, onChange: () => ctx.changed()}), b0 = boxK.slider({label: "b₀", min: -4, max: 9, step: 0.05, value: st.kb[1], digits: 2, onInput: v => { st.kb = [st.kb[0], v]; clear(true); }, onChange: () => ctx.changed()});
        function toDom(v, i) { const d = surf().dom; return Math.round((d[i * 2] + v * (d[i * 2 + 1] - d[i * 2])) * 100) / 100 + 0; }
        function startBy(v, i) { const s = st.starts[st.surf].slice(); s[i] = toDom(v, i); st.starts[st.surf] = s; clear(true); }
        const V = ctx.side.section("Baxış"), yawS = V.slider({label: "Relyefi çevir", min: -180, max: 180, step: 1, value: 0, unit: "°", digits: 0, onInput: v => { st.yaw = (v * Math.PI) / 180; slowYaw = false; }, onChange: () => ctx.changed()}), piS = V.slider({label: "Baxış hündürlüyü", min: 17, max: 72, step: 1, value: 36, unit: "°", digits: 0, onInput: v => { st.pitch = (v * Math.PI) / 180; }, onChange: () => ctx.changed()});
        const Pp = ctx.side.section("Nöqtələr"), pN = Pp.slider({label: "Nöqtə №", min: 1, max: 14, step: 1, value: 1, digits: 0, onInput: v => { st.cur = Math.min(st.pts.length, v) - 1; syncPts(); }}), pX = Pp.slider({label: "x", min: 0, max: 5, step: 0.05, value: 0, digits: 2, onInput: v => { st.pts[st.cur] = [v, st.pts[st.cur][1]]; movePts(st.cur); }, onChange: () => ctx.changed()}), pY = Pp.slider({label: "y", min: 0, max: 6, step: 0.05, value: 0, digits: 2, onInput: v => { st.pts[st.cur] = [st.pts[st.cur][0], v]; movePts(st.cur); }, onChange: () => ctx.changed()}), pr = Pp.row();
        pr.button({label: "Nöqtə əlavə et", onClick: () => { if (st.pts.length < 14) { st.pts.push([2.5, 3]); movePts(st.pts.length - 1); ctx.changed(); } }}); pr.button({label: "Nöqtəni sil", onClick: () => { if (st.pts.length > 3) { st.pts.splice(st.cur, 1); movePts(Math.min(st.cur, st.pts.length - 1)); ctx.changed(); } else ctx.toast("Ən azı 3 nöqtə qalmalıdır.", {kind: "warn"}); }});
        ctx.side.section("Necə işləyir").note("Hər addımda w ← w − η·∇f. Momentum keçmiş addımların sürətini saxlayır (β), Adam isə hər koordinatın addımını ayrıca miqyaslayır (β₁ = 0,9, β₂ = 0,999). Kvadratik səthdə GD yalnız η < 2/L olanda yığılır: L ən böyük əyrilikdir. Minimum f − f* < 0,001 sayılır, ən çoxu 500 addım atılır. SGD küyü səthdə Qauss küyüdür, reqressiyada hər addım bir təsadüfi nöqtədən hesablanır. Rozenbrokda əmsal 100 yox, 10-dur; dik divarların hündürlüyü şəkildə sıxılıb.");
        const ch = ctx.bottom.chart({title: "İtkinin azalması", x: {label: "addım", min: 0}, y: {label: "lg(f − f*)", min: -4, max: 2}, series: M.OPTS.map(id => ({id, color: COL[id] === "#ffcf5c" ? "#d99a00" : COL[id], label: NAME[id]}))});
        const chN = ctx.bottom.chart({title: "Çatmaq üçün addım sayı (bu səth)", x: {label: "lg η", min: -3, max: 0}, y: {label: "addım", min: 0, max: 500}, series: M.OPTS.map(id => ({id, color: COL[id] === "#ffcf5c" ? "#d99a00" : COL[id], label: NAME[id], type: "dots"}))});
        ctx.bottom.legend(M.OPTS.map(id => ({color: COL[id] === "#ffcf5c" ? "#d99a00" : COL[id], label: NAME[id]})));
        const table = ctx.bottom.table({columns: ["Səth", "Üsul", "η", "Başlanğıc", "Addım", "f − f*", "Nəticə"], empty: "Hələ buraxılış yoxdur. Hər eniş bitəndə jurnala özü yazılır."});
        if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows);
        function curves() { const lg = v => Math.max(-4, Math.min(2, Math.log10(Math.max(v, 1e-9)))); for (const id of M.OPTS) { const r = rs.find(q => q.p.opt === id); ch.set(id, r ? r.loss.map((v, i) => [i, Number.isFinite(v) ? lg(v) : 2]) : []); } }
        function dots() { for (const id of M.OPTS) chN.set(id, st.log.filter(r => r.s === st.surf && r.o === id && r.e === "ok").map(r => [Math.log10(r.lr), r.n])); }
        function label() { goB?.setLabel(playing ? "Dayandır" : "Burax"); dots?.(); }
        function syncStart() { const s = surf().dom, [x, y] = st.starts[st.surf]; xS.set((x - s[0]) / (s[1] - s[0])); yS.set((y - s[2]) / (s[3] - s[2])); k0.set(st.kb[0]); b0.set(st.kb[1]); }
        function syncView() { const d = (((st.yaw * 180) / Math.PI + 180) % 360 + 360) % 360 - 180; yawS.set(Math.round(d)); piS.set(Math.round((st.pitch * 180) / Math.PI)); }
        function syncPts() { st.cur = Math.max(0, Math.min(st.pts.length - 1, Math.round(st.cur) || 0)); pN.set(st.cur + 1); pX.set(st.pts[st.cur][0]); pY.set(st.pts[st.cur][1]); }
        function sync() {
            modeC.set(st.mode); surfC.set(st.surf); optC.set(is("race") ? st.pred : st.opt); lrS.set(Math.log10(st.lr)); beS.set(st.beta); siS.set(st.sigma); rtS.set(st.rate);
            surfC.el.hidden = is("reg"); boxA.host.hidden = is("reg"); boxK.host.hidden = !is("reg"); V.host.hidden = is("reg"); Pp.host.hidden = !is("reg"); siS.el.hidden = is("reg"); syncStart(); syncView(); syncPts(); dots();
        }
        const hello = () => ctx.hint({one: "«Burax» düyməsini basın: kürəcik dərənin dibinə çatacaqmı?", race: "Qalibi təxmin edin: sağda birini seçin, sonra buraxın.", reg: "Nöqtələri dartın, sonra «Burax»: xətt onlara uyğunlaşacaq."}[st.mode]);

        stage.on("update", dt => {
            if (!dt) return;
            if (slowYaw && !rs.length && !is("reg")) st.yaw = 0.6 + 0.16 * Math.sin(stage.time * 0.35);
            if (!playing) return;
            acc += dt * st.rate; let k = 0;
            while (acc >= 1 && k++ < 8) { if (!active()) { finish(); return; } acc -= 1; advance(); }
        });
        stage.on("overlay", () => {
            const r = cur(), F = fn(), p = r ? posOf(r) : start(), f = F ? F.f(...p) - F.f0 : NaN;
            read.set("n", r ? r.n : 0); read.set("f", F ? D.num(f) : "—"); read.set("g", F ? D.num(Math.hypot(...F.g(...p))) : "—"); read.set("p", p.every(v => Math.abs(v) < 1000) ? `${mn(p[0])}; ${mn(p[1])}` : "uçdu");
        });
        reg = M.regression(st.pts); sync(); curves(); hello();

        return {
            save: () => ({mode: st.mode, surf: st.surf, opt: st.opt, pred: st.pred, lr: st.lr, beta: st.beta, sigma: st.sigma, rate: st.rate, yaw: +st.yaw.toFixed(3), pitch: +st.pitch.toFixed(3), starts: st.starts, pts: st.pts, kb: st.kb, edited: st.edited, log: st.log, wins: st.wins, rows: table.rows()}),
            reset() { Object.assign(st, defaults()); done.clear(); reg = M.regression(st.pts); version++; slowYaw = true; clear(); table.clear(); sync(); hello(); },
            destroy() { playing = false; rs = []; },
        };
    },
};
