// Riyaziyyat · Faza portreti: diferensial tənliyin axınına nöqtə atın, zondla tarazlıqları tapın və növünü təyin edin,
// yırtıcı–şikar dövrünü qapayın, limit dövrünü və separatrisi tapın.
import {LIMITS, SYSTEMS, advance, bracket, clampTo, classify, criticalC, makeTraj, nearEq, sameCycle} from "./ode_model.js";
import {INK, P, createDraw} from "./ode_draw.js";

const START = {sys: "lv", alpha: 1, gamma: 0.8, L: 1, c: 0, mu: 1, speed: 1, field: true, nulls: false};
const NAMES = {lv: "Yırtıcı–şikar", pend: "Sarkaç", vdp: "Van der Pol"}, PARAMS = {lv: ["alpha", "gamma"], pend: ["L", "c"], vdp: ["mu"]};
const KIND = {center: "center", saddle: "saddle", "focus-in": "focus", "focus-out": "focus", "node-in": "node", "node-out": "node"};
const TYPE = {center: "mərkəz", saddle: "yəhər", "focus-in": "dayanıqlı fokus", "focus-out": "dayanıqsız fokus", "node-in": "dayanıqlı düyün", "node-out": "dayanıqsız düyün"};
const PROBE = {lv: [9.6, 5.4], pend: [1.7, 5.2], vdp: [-2.8, 4.6]}, FIRST = {lv: [7, 2], pend: [1.6, 0], vdp: [0.4, 0]};

export default {
    id: "ode",
    title: "Faza portreti",
    goal: "Tənliyi həll etmədən onun davranışını oxuyun: tarazlıqları, onların növünü, qapalı dövrləri və sərhəd əyrisini tapın.",
    tasks: [
        {id: "equil", text: "Yırtıcı–şikar axınında zondla hər iki tarazlığı tapın və növünü məxsusi ədədlərə görə seçib jurnala yazın"},
        {id: "orbit", text: "Tarazlıqdan uzağa nöqtə atıb yırtıcı–şikar dövrünü qapayın: müddətini və orta sayları jurnala yazın"},
        {id: "saddle", text: "Sarkacın dayanıqsız vəziyyətini tapın: zondu θ = π nöqtəsinə qoyub növünü təyin edin"},
        {id: "critical", text: "Sürtünməni elə seçin ki, sarkaç rəqs etmədən ən tez dayansın: θ = 0-da λ₁ ≈ λ₂ olsun (2 % dəqiqlik)"},
        {id: "cycle", text: "Van der Pol sistemində limit dövrünü tapın: içəridən və çöldən atılan iki nöqtə eyni əyriyə gəlsin"},
        {id: "separatrix", text: "Sürtünməsiz sarkaçda rəqs ilə fırlanmanın sərhədini θ = 0-dan iki atışla ω üzrə 0,1 rad/s dəqiqliklə tapın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fx} = kit, fmt = (v, d) => kit.fmt(v, d).replace("-", "−"), D = createDraw(kit, stage), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, arr = v => (Array.isArray(v) ? v : []);
        const st = {...START}; for (const k of Object.keys(LIMITS)) st[k] = clampTo(sv[k], LIMITS[k], START[k]); st.speed = clampTo(sv.speed, [0.2, 3], 1); if (typeof sv.sys === "string" && Object.hasOwn(SYSTEMS, sv.sys)) st.sys = sv.sys; st.field = sv.field !== false; st.nulls = sv.nulls === true;
        const S = () => SYSTEMS[st.sys], z = {x: 0, y: 0}, init = {x: 0, y: 0};
        let trajs = [], sel = null, hist = [], ripples = [], eq = null, guess = null, known = [], shots = [], colorNo = 0, held = false, tick = 0;
        const inside = (x, y) => { const s = S(); return x >= s.x[0] && x <= s.x[1] && y >= s.y[0] && y <= s.y[1]; };

        // ── nöqtə atmaq ─────────────────────────────────────────────────────
        function drop(x, y, quiet) {
            const s = S(); if (st.sys === "lv") { x = Math.max(0.05, x); y = Math.max(0.05, y); } if (st.sys === "pend" && Math.abs(x) < 0.14) x = 0;
            const tr = makeTraj(s, st, x, y); tr.start = [x, y]; tr.color = INK[colorNo++ % INK.length]; trajs.push(tr); if (trajs.length > 7) trajs.shift(); sel = tr; hist = [];
            if (!quiet) { ripples.push({x: D.X(s, x), y: D.Y(s, y), t: 0}); sound?.play("drop", {volume: 0.7}); init.x = x; init.y = y; c.x0.set(x); c.y0.set(y); ctx.hint(""); ctx.changed(); }
        }
        const clear = () => { trajs = []; sel = null; hist = []; colorNo = 0; };
        /** Parametr dəyişdi: köhnə əyrilər başqa tənliyin izləridir, ona görə eyni nöqtələrdən yenidən axıdılır. */
        function retune() { const old = trajs.map(t => t.start); known = []; shots = []; clear(); for (const q of old.slice(-3)) drop(q[0], q[1], true); eq = nearEq(S(), st, z.x, z.y); if (st.sys === "lv" && snapped && !eq) snapped = false; D.wipe(); }
        let snapped = false;
        function moveProbe(x, y, snap) { const s = S(); z.x = fx.clamp(x, ...s.x); z.y = fx.clamp(y, ...s.y); const q = nearEq(s, st, z.x, z.y, 0.03); if (q && snap) { z.x = q.x; z.y = q.y; if (!snapped) sound?.play("clink", {volume: 0.6}); snapped = true; } else snapped = false; eq = q && snapped ? q : null; c.zx.set(z.x); c.zy.set(z.y); }

        // ── jurnal və tapşırıqlar ──────────────────────────────────────────
        const no = () => (table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1), par = () => PARAMS[st.sys].map(k => ({alpha: "α", gamma: "γ", L: "L", c: "c", mu: "μ"}[k]) + " = " + fmt(st[k], 2)).join(", ");
        const lam = e => (e.im ? `${fmt(e.re, 2)} ± ${fmt(e.im, 2)}i` : `${fmt(e.l1, 2)}; ${fmt(e.l2, 2)}`);
        function logEq() {
            if (!eq) return ctx.toast("Zond tarazlıqda deyil: axının dayandığı nöqtəni axtarın (nullklinlər burada kəsişir).", {kind: "warn"});
            if (!guess) return ctx.toast("Əvvəl tarazlığın növünü seçin: λ-ların işarəsinə və xəyali hissəsinə baxın.", {kind: "warn"});
            const crit = st.sys === "pend" && eq.x === 0 && Math.abs(st.c / criticalC(st.L) - 1) <= 0.02;
            if (guess !== KIND[eq.type] && !(crit && (guess === "node" || guess === "focus"))) { sound?.play("error", {volume: 0.5}); return ctx.toast(eq.type === "saddle" ? "Bir λ müsbət, biri mənfidir: bir istiqamətdə yaxınlaşır, o birində uzaqlaşır. Bu hansı növdür?" : eq.im ? "λ-ların xəyali hissəsi var, deməli, trayektoriya fırlanır. Həqiqi hissəyə də baxın." : "λ-lar həqiqidir və eyni işarəlidir: fırlanma yoxdur.", {kind: "warn"}); }
            const name = crit ? "sərhəd halı" : TYPE[eq.type]; if (!known.some(k => k.i === eq.i)) known.push({i: eq.i, x: eq.x, y: eq.y, name}); sound?.play("ding");
            table.add([no(), NAMES[st.sys], par(), `tarazlıq (${fmt(eq.x, 2)}; ${fmt(eq.y, 2)})`, lam(eq), name]); chL.set("pts", [...chL.data().pts, [eq.im ? eq.re : eq.l1, eq.im], [eq.im ? eq.re : eq.l2, -eq.im]].slice(-40));
            if (st.sys === "lv" && known.length === 2) ctx.complete?.("equil"); if (st.sys === "pend" && eq.type === "saddle") ctx.complete?.("saddle");
            if (crit) { ctx.complete?.("critical"); ctx.toast(`Kritik sürtünmə: c = 2√(g/L) = ${fmt(criticalC(st.L), 2)} 1/s. Bundan az olsa, sarkaç rəqs edir.`, {kind: "ok"}); }
            guess = null; c.guess.set(null); ctx.changed();
        }
        function logOrbit() {
            const l = sel?.loops.at(-1); if (!l) return ctx.toast(sel ? "Trayektoriya hələ tam dövr etməyib. Bir az gözləyin." : "Əvvəl axına nöqtə atın.", {kind: "warn"});
            const s = S(), far = st.sys === "lv" ? Math.hypot((sel.start[0] - s.eq(st)[1][0]) / 12, (sel.start[1] - s.eq(st)[1][1]) / 7) : 1;
            table.add([no(), NAMES[st.sys], par(), `dövr, başlanğıc (${fmt(sel.start[0], 2)}; ${fmt(sel.start[1], 2)})`, `T = ${fmt(l.T, 2)}`, st.sys === "lv" ? `orta x = ${fmt(l.mx, 2)}, orta y = ${fmt(l.my, 2)}` : `amplitud ${fmt(l.amp, 2)}`]); chT.add(st.sys, l.amp, l.T, 40); sound?.play("tick");
            if (st.sys === "lv") { if (far > 0.12) { ctx.complete?.("orbit"); ctx.toast(`Orta saylar tarazlığa bərabərdir: ${fmt(l.mx, 2)} və ${fmt(l.my, 2)}. Dövrün ölçüsü bunu dəyişmir.`, {kind: "ok"}); } else ctx.toast("Bu dövr tarazlığa çox yaxındır. Daha uzaqdan başlayın.", {kind: "warn"}); }
            ctx.changed();
        }
        function checkShots() {
            if (st.sys !== "pend" || st.c > 0.001) return;
            for (const t of trajs) { if (t.judged || Math.abs(t.start[0]) > 1e-6 || t.start[1] === 0) continue; if (!t.rotates && !t.loops.length) continue; t.judged = true; const w = Math.abs(t.start[1]); shots.push({w, rot: t.rotates}); const b = bracket(shots); ctx.toast(`ω₀ = ${fmt(w, 2)} rad/s: sarkaç ${t.rotates ? "fırlanır" : "rəqs edir"}.${b ? ` Sərhəd ${fmt(b.lo, 2)} ilə ${fmt(b.hi, 2)} arasındadır.` : ""}`);
                if (b && b.gap > 0 && b.gap <= 0.1001) { ctx.complete?.("separatrix"); sound?.play("ding"); table.add([no(), NAMES.pend, par(), "sərhəd (separatris)", `${fmt(b.lo, 2)} < ω < ${fmt(b.hi, 2)}`, `2√(g/L) = ${fmt(criticalC(st.L), 2)}`]); ctx.changed(); } }
        }
        let cycled = false;
        function checkCycle() { if (st.sys !== "vdp" || cycled) return; for (const a of trajs) for (const b of trajs) if (a !== b && !cycled && sameCycle(a, b)) { cycled = true; const l = a.loops.at(-1); ctx.complete?.("cycle"); sound?.play("ding"); table.add([no(), NAMES.vdp, par(), "limit dövrü", `T = ${fmt(l.T, 2)}`, `amplitud ${fmt(l.amp, 2)}`]); ctx.toast(`İki əyri bir dövrdə birləşdi: amplitud ${fmt(l.amp, 2)}, T = ${fmt(l.T, 2)}.`, {kind: "ok"}); ctx.changed(); } }

        // ── səhnə ──────────────────────────────────────────────────────────
        const RATE = {lv: 1.6, pend: 1, vdp: 1.8};
        stage.on("update", (dt, real) => {
            for (const r of ripples) r.t += real * 1.3; ripples = ripples.filter(r => r.t < 1); if (!dt) return; const h = dt * RATE[st.sys] * st.speed;
            for (const t of trajs) if (!t.out) advance(t, st, h);
            if (sel) { const l = hist.at(-1); hist.push([sel.t, sel.x, sel.y, l && Math.abs(l[1] - sel.x) > 6]); if (hist.length > 1500) hist.shift(); }
            if (++tick % 12 === 0) { checkShots(); checkCycle(); }
        });
        let dtFlow = 0; stage.on("update", dt => { dtFlow = dt * RATE[st.sys] * st.speed * 0.8; });
        stage.on("background", g => {
            const s = S(), t = stage.time; D.room(g, stage.W, stage.H); D.stream(g, s, st, dtFlow); if (st.field) D.arrows(g, s, st); if (st.nulls) D.nullclines(g, s, st); D.axes(g, s, st.sys); D.trajectories(g, s, trajs, sel, t); D.marks(g, s, known, z);
            g.save(); g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip(); D.ripple(g, ripples); g.restore(); D.live(g, st.sys, sel, st, t); D.series(g, st.sys, hist, st.sys === "pend" ? 12 : 24);
        });
        stage.add({z: 1, cursor: "crosshair", hit: q => q.x >= P.x && q.x <= P.x + P.w && q.y >= P.y && q.y <= P.y + P.h, onClick(q) { const [x, y] = D.inv(S(), q); drop(x, y); }});
        stage.add({z: 20, cursor: "grab", hit: q => Math.hypot(q.x - D.X(S(), z.x), q.y - D.Y(S(), z.y)) < 58,
            onPointerDown(q0) { const s = S(), ox = q0.x - D.X(s, z.x), oy = q0.y - D.Y(s, z.y); held = true; snapped = false; ctx.hint(""); return {move(q) { const [x, y] = D.inv(s, {x: q.x - ox, y: q.y - oy}); moveProbe(x, y, true); }, up() { held = false; moveProbe(z.x, z.y, true); ctx.changed(); }}; },
            draw(g, _s, {hovered}) { D.probe(g, S(), st, z, eq, hovered || held, stage.time); }});

        // ── panel ──────────────────────────────────────────────────────────
        const c = {}, end = {onChange: () => ctx.changed()}, read = ctx.side.section("Ölçmələr").readouts([{id: "p", label: "Nöqtə (x; y)", color: "#ea580c"}, {id: "t", label: "Vaxt t", digits: 1}, {id: "T", label: "Dövr müddəti T", color: "#0d9488"}, {id: "m", label: "Orta x; orta y"}, {id: "l", label: "Zondda λ₁, λ₂", color: "#b45309", wide: true}]);
        const ps = ctx.side.section("Tənlik"); c.sys = ps.chips({label: "Sistem", options: Object.keys(NAMES).map(k => ({value: k, label: NAMES[k]})), value: st.sys, onChange: v => { setSys(v); ctx.changed(); }}); const eqn = ps.note("");
        const sl = (k, label, unit, step, digits) => { c[k] = ps.slider({label, min: LIMITS[k][0], max: LIMITS[k][1], step, value: st[k], unit, digits, onInput: v => { st[k] = v; retune(); }, ...end}); };
        sl("alpha", "Dovşanın artımı α", "1/ay", 0.05, 2); sl("gamma", "Tülkünün azalması γ", "1/ay", 0.05, 2); sl("L", "Sarkacın uzunluğu L", "m", 0.1, 1); sl("c", "Sürtünmə c", "1/s", 0.02, 2); sl("mu", "Qeyri-xəttilik μ", "", 0.1, 1);
        const sd = ctx.side.section("Nöqtə at"); c.x0 = sd.slider({label: "Başlanğıc x", min: 0, max: 1, step: 0.02, value: 0, digits: 2, onInput: v => { init.x = v; }}); c.y0 = sd.slider({label: "Başlanğıc y", min: 0, max: 1, step: 0.02, value: 0, digits: 2, onInput: v => { init.y = v; }});
        const r1 = sd.row(); r1.button({label: "Nöqtəni at", kind: "primary", onClick: () => drop(init.x, init.y)}); r1.button({label: "Təmizlə", onClick: () => { clear(); D.wipe(); ctx.changed(); }}); sd.button({label: "Dövrü jurnala yaz", onClick: logOrbit});
        const sz = ctx.side.section("Zond"); c.zx = sz.slider({label: "Zond x", min: 0, max: 1, step: 0.01, value: 0, digits: 2, onInput: v => { moveProbe(v, z.y, false); }, onChange: () => { moveProbe(z.x, z.y, true); ctx.changed(); }}); c.zy = sz.slider({label: "Zond y", min: 0, max: 1, step: 0.01, value: 0, digits: 2, onInput: v => { moveProbe(z.x, v, false); }, onChange: () => { moveProbe(z.x, z.y, true); ctx.changed(); }});
        c.guess = sz.chips({label: "Tarazlığın növü", options: [{value: "center", label: "Mərkəz"}, {value: "saddle", label: "Yəhər"}, {value: "focus", label: "Fokus"}, {value: "node", label: "Düyün"}], value: null, onChange: v => { guess = v; }}); sz.button({label: "Tarazlığı jurnala yaz", kind: "primary", onClick: logEq});
        const vw = ctx.side.section("Görünüş"); c.nulls = vw.toggle({label: "Nullklinlər (x′ = 0, y′ = 0)", value: st.nulls, onChange: v => { st.nulls = v; ctx.changed(); }}); c.field = vw.toggle({label: "İstiqamət oxları", value: st.field, onChange: v => { st.field = v; ctx.changed(); }}); c.speed = vw.slider({label: "Axının sürəti", min: 0.2, max: 3, step: 0.1, value: st.speed, unit: "×", digits: 1, onInput: v => { st.speed = v; }, ...end});
        ctx.side.section("Necə işləyir").note("Müstəvinin hər nöqtəsi sistemin bir halıdır, axın isə (x′; y′) sürətidir. Trayektoriya 4-cü tərtib Runqe–Kutta üsulu ilə hesablanır. x′ = 0 və y′ = 0 xətləri kəsişəndə axın dayanır: bu, tarazlıqdır. Onun yaxınlığında sistem Yakobi matrisi ilə əvəz olunur. λ-lar əks işarəlidirsə, yəhər; eyni işarəli həqiqidirsə, düyün; kompleksdirsə, fokus; sırf xəyalidirsə, mərkəz alınır. Halqada yaşıl xətt yaxınlaşan, qırmızı xətt uzaqlaşan istiqamətdir. Yırtıcı–şikar modeli sadədir: ot tükənmir, xəstəlik və köç yoxdur.");
        const chT = ctx.bottom.chart({title: "Dövr müddəti: yırtıcı–şikar (narıncı), sarkaç (yaşıl), Van der Pol (bənövşəyi)", x: {label: "ən böyük x", min: 0, max: 12}, y: {label: "T", min: 0}, series: [{id: "lv", color: "#ea580c", type: "dots"}, {id: "pend", color: "#0d9488", type: "dots"}, {id: "vdp", color: "#7c3aed", type: "dots"}]});
        const chL = ctx.bottom.chart({title: "Məxsusi ədədlər kompleks müstəvidə", x: {label: "Re λ", min: -8, max: 8}, y: {label: "Im λ", min: -5, max: 5}, series: [{id: "pts", color: "#b45309", type: "dots"}]}); chL.guides([{x: 0}, {y: 0}]);
        const table = ctx.bottom.table({columns: ["#", "Sistem", "Parametrlər", "Nə ölçülüb", "λ və ya T", "Nəticə"]}); table.load(arr(sv.rows).filter(r => Array.isArray(r) && r.length === 6)); const pts = v => arr(v).filter(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)).slice(-40); for (const k of Object.keys(NAMES)) chT.set(k, pts(sv.per?.[k])); chL.set("pts", pts(sv.lam));
        const EQ = {lv: "x′ = αx − 0,5xy;  y′ = 0,2xy − γy", pend: "θ′ = ω;  ω′ = −(g/L)·sin θ − c·ω", vdp: "x′ = y;  y′ = μ(1 − x²)y − x"};
        function range(k, [a, b], v) { Object.assign(c[k].input, {min: a, max: b}); c[k].set(v); }
        function setSys(v, keep) {
            st.sys = v; const s = S(); known = []; shots = []; cycled = false; snapped = false; clear(); D.wipe(); for (const [id, ks] of Object.entries(PARAMS)) for (const k of ks) c[k].el.hidden = id !== v; eqn.set(EQ[v]); const f = keep || FIRST[v]; init.x = f[0]; init.y = f[1];
            const pos = keep ? [z.x, z.y] : PROBE[v]; range("x0", s.x, f[0]); range("y0", s.y, f[1]); range("zx", s.x, pos[0]); range("zy", s.y, pos[1]); z.x = pos[0]; z.y = pos[1]; eq = null;
            if (!keep) { drop(f[0], f[1], true); ctx.hint({lv: "Axına klikləyin: nöqtə cərəyanla gedəcək. Halqanı da sürüşdürün.", pend: "Üfüqi ox bucaq, şaquli ox sürətdir. Klikləyin və sağdakı sarkaca baxın.", vdp: "Mərkəzin yaxınına, sonra da kənara nöqtə atın: hara yığılırlar?"}[v]); }
        }
        let rt = 0; stage.on("overlay", () => { if (++rt % 5) return; const l = sel?.loops.at(-1); read.set("p", sel ? `${fmt(sel.x, 2)}; ${fmt(sel.y, 2)}` : "—"); read.set("t", sel ? sel.t : "—"); read.set("T", l ? fmt(l.T, 2) : "—"); read.set("m", l ? `${fmt(l.mx, 2)}; ${fmt(l.my, 2)}` : "—"); read.set("l", eq ? lam(eq) : "tarazlıqda deyil"); });
        const okPt = (q, s) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite) && q[0] >= s.x[0] && q[0] <= s.x[1] && q[1] >= s.y[0] && q[1] <= s.y[1];
        setSys(st.sys); if (ctx.saved) { ctx.hint(""); const list = arr(sv.drops).filter(q => okPt(q, S())).slice(-7); if (list.length) { clear(); for (const q of list) drop(q[0], q[1], true); } if (okPt(sv.z, S())) moveProbe(sv.z[0], sv.z[1], true); known = arr(sv.known).map(i => { const q = S().eq(st)[i]; return q && {i, x: q[0], y: q[1], name: TYPE[classify(S().J(q[0], q[1], st)).type]}; }).filter(Boolean); }
        return {
            save: () => ({...st, z: [z.x, z.y], drops: trajs.map(t => t.start), known: known.map(k => k.i), rows: table.rows().slice(-40), per: chT.data(), lam: chL.data().pts}),
            reset() { Object.assign(st, START); for (const k of [...Object.keys(LIMITS), "speed", "sys"]) c[k].set(st[k]); c.nulls.set(false); c.field.set(true); guess = null; c.guess.set(null); table.clear(); chT.clear(); chL.clear(); setSys("lv"); },
            destroy() { trajs = []; hist = []; },
        };
    },
};
