// Riyaziyyat · Matris və xətti çevrilmə: î və ĵ-nin ucunu çəkin, xalça və tor əyilsin. Determinant sahədir,
// məxsusi vektor öz xəttində qalır, vurma sırası nəticəni dəyişir, sirli matris iki sınaqdan tapılır.
import {HIDDEN, I, LIM, apply, between, det, diff, eigen, eigenHit, inKernel, lineAngle, mirror, mul, norm, orthogonal, project, rankOf, rot, scale, shear, valid} from "./matrix_model.js";
import {B, COL, createDraw, sx, wx} from "./matrix_draw.js";

const MODES = [{value: "free", label: "Bir matris"}, {value: "order", label: "Ardıcıl iki matris"}, {value: "secret", label: "Sirli matris"}];
const KINDS = {rot: {label: "Fırlatma", min: -180, max: 180, step: 5, v: 30, unit: "°", name: "Bucaq", f: rot}, shear: {label: "Kəsmə", min: -2, max: 2, step: 0.1, v: 1, unit: "", name: "Sürüşmə k", f: shear}, scale: {label: "Dartma", min: -2.5, max: 2.5, step: 0.1, v: 2, unit: "", name: "x üzrə əmsal", f: k => scale(k, 1)}, mirror: {label: "Güzgü", min: 0, max: 180, step: 5, v: 90, unit: "°", name: "Oxun bucağı", f: mirror}, proj: {label: "Proyeksiya", min: 0, max: 180, step: 5, v: 30, unit: "°", name: "Xəttin bucağı", f: project}};
const PAIR = [{value: "r90", label: "Fırlatma 90°", m: rot(90)}, {value: "r45", label: "Fırlatma 45°", m: rot(45)}, {value: "sh", label: "Kəsmə k = 1", m: shear(1)}, {value: "st", label: "x üzrə 2 dəfə dartma", m: scale(2, 1)}, {value: "mi", label: "Güzgü", m: mirror(90)}];
const START = {mode: "free", kind: "rot", A: [1.4, 0.5, 0.3, 1.2], v: [2, -0.6], first: "r90", second: "sh", secret: 0, vec: true}, PINS = [[1, 1], [1, -1], [-1, -1], [-1, 1]], round = v => Math.round(v * 10) / 10;

export default {
    id: "matrix",
    title: "Matris və xətti çevrilmə",
    goal: "Matrisin sütunları bazis vektorlarının getdiyi yerdir: bundan determinantı, məxsusi vektorları və vurma sırasını görün.",
    tasks: [
        {id: "area", text: "Vahid kvadratın sahəsini 3 dəfə böyüdün (det = 3), amma î və ĵ bir-birinə perpendikulyar olmasın"},
        {id: "flip", text: "î və ĵ-ni sürüşdürüb xalçanı tərs üzünə çevirin, sahəsi isə dəyişməsin (det = −1)"},
        {id: "kernel", text: "Müstəvini bir xəttə yığın (det = 0), sonra v vektorunu elə qoyun ki, Av sıfır olsun"},
        {id: "eigen", text: "Diaqonal olmayan bir matrisin hər iki məxsusi vektorunu v ilə tapıb λ-ları jurnala yazın"},
        {id: "order", text: "İki çevrilməni hər iki ardıcıllıqla tətbiq edin: AB ≠ BA olan cütü də, AB = BA olan cütü də göstərin"},
        {id: "mystery", text: "Sirli matrisi iki sınaq nöqtəsindən tapın: î və ĵ-ni düzgün yerə qoyub yoxlayın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fx} = kit, D = createDraw(kit, stage), fmt = D.fmt, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, arr = v => (Array.isArray(v) ? v : []), has = (o, k) => typeof k === "string" && Object.hasOwn(o, k);
        const st = {...START, A: valid(sv.A) ? sv.A.slice() : START.A.slice(), v: Array.isArray(sv.v) && sv.v.length === 2 && sv.v.every(x => Number.isFinite(x) && Math.abs(x) <= 4) ? sv.v.slice() : START.v.slice(), vec: sv.vec !== false}; if (MODES.some(m => m.value === sv.mode)) st.mode = sv.mode; if (has(KINDS, sv.kind)) st.kind = sv.kind; for (const k of ["first", "second"]) if (PAIR.some(p => p.value === sv[k])) st[k] = sv[k]; st.secret = Number.isInteger(sv.secret) ? ((sv.secret % HIDDEN.length) + HIDDEN.length) % HIDDEN.length : Math.floor(Math.random() * HIDDEN.length);
        const an = {k: 1, busy: false}; let play = null, found = {}, held = "", glow = 0, solved = sv.solved === true, tried = new Set(), seen = {}, done1 = {ne: sv.ne === true, eq: sv.eq === true};
        const M = () => HIDDEN[st.secret], cur = () => (st.mode === "order" ? (play ? orderAt() : I) : between(st.A, an.k)), key = A => A.map(x => x.toFixed(2)).join();
        function changed(hand) { found = {}; if (!hand) return angles(); const d = det(st.A); if (st.mode === "free") { if (Math.abs(d - 3) < 0.05 && !orthogonal(st.A) && !held) ctx.complete?.("area"); if (Math.abs(d + 1) < 0.05 && !held) ctx.complete?.("flip"); } angles(); }
        function setA(A, hand) { st.A = A.map(v => fx.clamp(v, -LIM, LIM)); A.forEach((_, i) => c["abcd"[i]].set(st.A[i])); an.k = 1; changed(hand); }
        function setV(v) { if (st.mode === "secret") { let b = PINS[0]; for (const p of PINS) if (Math.hypot(p[0] - v[0], p[1] - v[1]) < Math.hypot(b[0] - v[0], b[1] - v[1])) b = p; if (b !== st.v && (b[0] !== st.v[0] || b[1] !== st.v[1])) sound?.play("click", {volume: 0.5}); st.v = b.slice(); } else st.v = v.map(x => fx.clamp(x, -4, 4)); c.vx.set(st.v[0]); c.vy.set(st.v[1]); }
        /** v-ni buraxanda: məxsusi istiqamətə çox yaxındırsa, dəqiq xəttə otur. */
        function settleV() {
            if (st.mode === "secret") { tried.add(st.v[0] * st.v[1] > 0 ? "p" : "q"); return ctx.changed(); } if (st.mode !== "free") return;
            if (inKernel(st.A, st.v)) { ctx.complete?.("kernel"); sound?.play("ding"); glow = 1; ctx.toast("Av = 0: bu xəttin bütün nöqtələri sıfıra yığılır. Bu, matrisin sıfır fəzasıdır.", {kind: "ok"}); return ctx.changed(); }
            const i = eigenHit(st.A, st.v, 2.5), e = eigen(st.A); if (i >= 0 && !e.every) { const u = e.vecs[i], s = Math.sign(u[0] * st.v[0] + u[1] * st.v[1]) || 1, n = norm(st.v); setV([u[0] * n * s, u[1] * n * s]); glow = 1; sound?.play("clink", {volume: 0.6}); } ctx.changed();
        }

        // ── ardıcıl çevrilmə ────────────────────────────────────────────────
        const pm = id => PAIR.find(p => p.value === id), prod = ab => (ab ? mul(pm(st.second).m, pm(st.first).m) : mul(pm(st.first).m, pm(st.second).m));
        function orderAt() { const a = play.ab ? pm(st.first).m : pm(st.second).m, b = play.ab ? pm(st.second).m : pm(st.first).m, e = t => t * t * (3 - 2 * t), t = play.t; return t < 1 ? between(a, e(t)) : t < 1.3 ? a : mul(between(b, e(Math.min(1, (t - 1.3)))), a); }
        function start(ab) { play = {ab, t: 0, end: false}; ctx.hint(""); sound?.play("whoosh", {volume: 0.5}); }
        function finishOrder() {
            const P = prod(play.ab), names = play.ab ? [st.first, st.second] : [st.second, st.first], id = [st.first, st.second].sort().join("+"); (seen[id] ??= {})[play.ab ? "ab" : "ba"] = true; table.add([no(), `${pm(names[0]).label} → ${pm(names[1]).label}`, show(P), fmt(det(P), 2), "—"]); sound?.play("thud", {volume: 0.5});
            if (seen[id].ab && seen[id].ba) { const same = diff(prod(true), prod(false)) < 1e-6; if (st.first === st.second) ctx.toast("Eyni matris öz-özü ilə həmişə yer dəyişir. İki fərqli çevrilmə seçin.", {kind: "warn"}); else { done1[same ? "eq" : "ne"] = true; ctx.toast(same ? "Nəticələr eynidir: bu cüt üçün AB = BA." : "Nəticələr fərqlidir: AB ≠ BA. Sıra vacibdir.", {kind: "ok"}); if (done1.eq && done1.ne) ctx.complete?.("order"); } } else ctx.hint("İndi əks ardıcıllığı da oynadın və nəticələri müqayisə edin."); ctx.changed();
        }

        // ── jurnal ──────────────────────────────────────────────────────────
        const no = () => (table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1), show = A => `(${fmt(A[0], 2)}  ${fmt(A[1], 2)} | ${fmt(A[2], 2)}  ${fmt(A[3], 2)})`;
        function logEigen() {
            const e = eigen(st.A); if (!e.real) return ctx.toast("Bu matrisin həqiqi məxsusi vektoru yoxdur: bütün istiqamətlər dönür.", {kind: "warn"}); if (e.every) return ctx.toast("A = λI: bütün vektorlar məxsusidir. Başqa matris seçin.", {kind: "warn"});
            const i = eigenHit(st.A, st.v, 0.6); if (i < 0) return ctx.toast(`v hələ dönür: v ilə Av arasındakı bucaq ${fmt(lineAngle(st.A, st.v) ?? 0, 1)}°.`, {kind: "warn"}); const u = st.v.map(x => x / norm(st.v)); found[i] = u; glow = 1; sound?.play("ding"); table.add([no(), "məxsusi vektor", show(st.A), fmt(det(st.A), 2), `λ = ${fmt(e.vals[i], 2)}, v ∥ (${fmt(u[0], 2)}; ${fmt(u[1], 2)})`]);
            if (e.double) ctx.toast("Bu matrisin yalnız bir məxsusi istiqaməti var. İki istiqaməti olan matris seçin.", {kind: "warn"}); else if (found[0] && found[1]) { if (Math.abs(st.A[1]) > 0.05 || Math.abs(st.A[2]) > 0.05) { ctx.complete?.("eigen"); ctx.toast(`λ₁ + λ₂ = ${fmt(e.vals[0] + e.vals[1], 2)} (iz), λ₁·λ₂ = ${fmt(det(st.A), 2)} (det).`, {kind: "ok"}); } else ctx.toast("Matris diaqonaldır, cavab dərhal görünür. Diaqonal olmayan matris götürün.", {kind: "warn"}); } else ctx.hint("Biri tapıldı. İndi ikinci istiqaməti axtarın."); ctx.changed();
        }
        function guess() {
            if (tried.size < 2) return ctx.toast("Əvvəl v-ni hər iki sınaq xəttində yoxlayın: (1; 1) və (1; −1).", {kind: "warn"}); if (diff(st.A, M()) < 0.06) { solved = true; ctx.complete?.("mystery"); sound?.play("ding"); glow = 1; table.add([no(), "sirli matris tapıldı", show(M()), fmt(det(M()), 2), "—"]); ctx.toast("Doğrudur! Aî = (A(1; 1) + A(1; −1)) / 2: xəttilik bütün matrisi iki sınaqdan verir.", {kind: "ok"}); } else { sound?.play("error", {volume: 0.4}); const p = norm(apply(st.A, [1, 1]).map((x, i) => x - apply(M(), [1, 1])[i])), q = norm(apply(st.A, [1, -1]).map((x, i) => x - apply(M(), [1, -1])[i])); ctx.toast(p < 0.1 || q < 0.1 ? "Bir sınaq xətti düzdür, o biri hələ yox." : "Sizin A ilə sirli matris v-ni fərqli yerlərə aparır. Qırıq ox bütöv oxla üst-üstə düşməlidir.", {kind: "warn"}); } ctx.changed();
        }

        // ── səhnə ──────────────────────────────────────────────────────────
        stage.on("update", (dt, real) => { glow = Math.max(0, glow - real * 0.8); if (!dt) return; if (an.busy) { an.k = Math.min(1, an.k + dt / 1.6); if (an.k >= 1) an.busy = false; } if (play && !play.end) { play.t += dt / 1.1; if (play.t >= 2.3) { play.t = 2.3; play.end = true; finishOrder(); } } });
        const vecOn = () => st.mode === "secret" || st.mode === "free" && st.vec;
        stage.on("background", g => {
            const A = cur(), t = stage.time, m = st.mode, d = det(A); D.room(g, stage.W, stage.H); D.plane(g, A, {rug: m !== "secret" || solved}); D.cell(g, A, d);
            if (m === "order" && play) { const id = [st.first, st.second].sort().join("+"), other = play.ab ? "ba" : "ab"; if (play.end && seen[id]?.[other]) D.outline(g, prod(!play.ab), "#d4352b"); }
            if (m === "free") for (const i of [0, 1]) if (found[i]) { const u = found[i]; D.line(g, u, i ? "#7a3fb0" : "#b3261e", 5); }
            D.arrow(g, apply(A, [1, 0]), COL.i, "î", {grip: m !== "order", hot: held === "i"}); D.arrow(g, apply(A, [0, 1]), COL.j, "ĵ", {grip: m !== "order", hot: held === "j"});
            if (vecOn()) { const w = apply(m === "secret" ? M() : A, st.v), ang = m === "free" ? lineAngle(st.A, st.v) : null; if (m === "secret") { D.pins(g, PINS, t); D.arrow(g, apply(st.A, st.v), "#7a4bb5", "", {dash: true, w: 4}); } if (ang != null && ang < 0.6) D.line(g, st.v.map(x => x / norm(st.v)), "#c77700", 6 + 4 * glow); D.arrow(g, w, COL.w, m === "secret" ? "Sv" : "Av"); D.arrow(g, st.v, COL.v, "v", {grip: true, hot: held === "v"}); }
            // sağ lövhələr
            const x = B.x + B.w / 2; D.card(g, 54, 176);
            if (m === "order") { D.text(g, play ? (play.ab ? "B · A (əvvəl A)" : "A · B (əvvəl B)") : "A və B seçilib", x, 54 + D.fs(28), 16, "#5b4632"); D.matrix(g, A, x, 150, 0.98, {d: 2}); D.detCard(g, d, 250); D.card(g, 420, 266); D.text(g, "A", B.x + 88, 420 + D.fs(28), 17, "#5b4632"); D.text(g, "B", B.x + 246, 420 + D.fs(28), 17, "#5b4632"); D.matrix(g, pm(st.first).m, B.x + 88, 520, 0.82, {plain: true}); D.matrix(g, pm(st.second).m, B.x + 246, 520, 0.82, {plain: true}); if (play?.end && seen[[st.first, st.second].sort().join("+")]?.[play.ab ? "ba" : "ab"]) { D.text(g, "Qırmızı kontur:", x, 620, 15, "#a3271d"); D.text(g, "əks ardıcıllıq", x, 620 + D.fs(22), 15, "#a3271d"); } else D.text(g, play ? (play.t < 1.15 ? "1-ci addım" : play.end ? "İndi əks ardıcıllıq" : "2-ci addım") : "Ardıcıllığı seçin", x, 636, 16, "#22314f"); }
            else {
                D.text(g, m === "secret" ? "Sizin təxmininiz A" : "Matris A", x, 54 + D.fs(28), 16, "#5b4632"); D.matrix(g, A, x, 152, 1); D.detCard(g, d, 250); D.card(g, 420, 266);
                if (m === "secret") { const w = apply(M(), st.v); D.text(g, solved ? "Sirli matris S" : "Sirli matris S = ?", x, 420 + D.fs(28), 16, "#5b4632"); D.matrix(g, M(), x, 524, 0.86, {plain: true, hide: !solved}); D.text(g, `v = (${fmt(st.v[0], 1)}; ${fmt(st.v[1], 1)})`, x, 618, 17, COL.v); D.text(g, `Sv = (${fmt(w[0], 1)}; ${fmt(w[1], 1)})`, x, 618 + D.fs(26), 17, COL.w); }
                else if (st.vec) { const w = apply(A, st.v), ang = lineAngle(st.A, st.v), y = 420; D.text(g, `v = (${fmt(st.v[0], 2)}; ${fmt(st.v[1], 2)})`, x, y + 44, 18, COL.v); D.text(g, `Av = (${fmt(w[0], 2)}; ${fmt(w[1], 2)})`, x, y + 44 + D.fs(30), 18, COL.w); D.text(g, ang == null ? "Av = 0" : `v ilə Av: ${fmt(ang, 1)}°`, x, y + 150 + (D.small() ? 10 : 0), 22, ang != null && ang < 0.6 ? "#12915a" : "#22314f", "center", 800); if (!D.small()) { const cx = x, cy = y + 236, L = 110; g.strokeStyle = "rgba(90,70,45,.3)"; g.lineWidth = 10; g.lineCap = "round"; g.beginPath(); g.moveTo(cx - L, cy - 22); g.lineTo(cx + L, cy - 22); g.stroke(); const k = 1 - Math.min(1, (ang ?? 0) / 45); g.strokeStyle = ang != null && ang < 0.6 ? "#12915a" : "#d9a441"; g.beginPath(); g.moveTo(cx - L, cy - 22); g.lineTo(cx - L + 2 * L * k, cy - 22); g.stroke(); } else if (ang != null && ang < 0.6) D.text(g, "məxsusi!", x, y + 230, 18, "#12915a"); }
                else D.text(g, `rang = ${rankOf(st.A)}`, x, 560, 22, "#22314f");
            }
        });
        const tip = (id, get, put, on) => stage.add({z: id === "v" ? 12 : 10, cursor: "grab", hit: p => on() && Math.hypot(p.x - sx(get())[0], p.y - sx(get())[1]) < 26, onPointerDown() { held = id; ctx.hint(""); an.busy = false; an.k = 1; return {move(p) { put(wx(p)); }, up() { held = ""; if (id === "v") settleV(); else { changed(true); ctx.changed(); } }}; }});
        tip("i", () => [st.A[0], st.A[2]], q => setA([round(q[0]), st.A[1], round(q[1]), st.A[3]], true), () => st.mode !== "order"); tip("j", () => [st.A[1], st.A[3]], q => setA([st.A[0], round(q[0]), st.A[2], round(q[1])], true), () => st.mode !== "order"); tip("v", () => st.v, setV, vecOn);

        // ── panel ──────────────────────────────────────────────────────────
        const c = {}, read = ctx.side.section("Ölçmələr").readouts([{id: "d", label: "Determinant", digits: 2, color: "#8a5a00"}, {id: "r", label: "Rang", digits: 0}, {id: "tr", label: "İz (a + d)", digits: 2}, {id: "an", label: "v ilə Av bucağı", color: "#c77700"}]);
        const md = ctx.side.section("Rejim"); c.mode = md.chips({options: MODES, value: st.mode, onChange: v => { setMode(v); ctx.changed(); }});
        const ps = ctx.side.section("Matris A"), lab = ["a: î-nin x-i", "b: ĵ-nin x-i", "c: î-nin y-i", "d: ĵ-nin y-i"]; [..."abcd"].forEach((k, i) => { c[k] = ps.slider({label: lab[i], min: -LIM, max: LIM, step: 0.05, value: st.A[i], digits: 2, onInput: v => { held = "s"; st.A[i] = v; an.k = 1; changed(false); }, onChange: () => { held = ""; changed(true); ctx.changed(); }}); }); ps.button({label: "Çevrilməni əvvəldən oynat", onClick: () => { an.k = 0; an.busy = true; sound?.play("whoosh", {volume: 0.4}); }}); const chk = ps.button({label: "Təxmini yoxla", kind: "primary", onClick: guess}), nxt = ps.button({label: "Başqa sirli matris", onClick: () => { st.secret = (st.secret + 1) % HIDDEN.length; solved = false; tried = new Set(); setA([1, 0, 0, 1]); ctx.changed(); }});
        const rd = ctx.side.section("Hazır çevrilmələr"); c.kind = rd.chips({options: Object.entries(KINDS).map(([value, k]) => ({value, label: k.label})), value: st.kind, onChange: v => { st.kind = v; par(true); }}); c.par = rd.slider({label: "Parametr", min: -180, max: 180, step: 5, value: 30, format: v => `${fmt(v, KINDS[st.kind].step < 1 ? 1 : 0)}${KINDS[st.kind].unit}`, onInput: v => setA(KINDS[st.kind].f(v)), onChange: () => ctx.changed()});
        function par(go) { const k = KINDS[st.kind]; Object.assign(c.par.input, {min: k.min, max: k.max, step: k.step}); c.par.el.querySelector("label").textContent = k.name; c.par.set(k.v); if (go) { setA(k.f(k.v)); an.k = 0; an.busy = true; ctx.changed(); } }
        const vs = ctx.side.section("Sınaq vektoru v"); c.vec = vs.toggle({label: "v və Av göstərilsin", value: st.vec, onChange: v => { st.vec = v; ctx.changed(); }}); c.vx = vs.slider({label: "v-nin x-i", min: -4, max: 4, step: 0.05, value: st.v[0], digits: 2, onInput: v => setV([v, st.v[1]]), onChange: settleV}); c.vy = vs.slider({label: "v-nin y-i", min: -4, max: 4, step: 0.05, value: st.v[1], digits: 2, onInput: v => setV([st.v[0], v]), onChange: settleV}); const eb = vs.button({label: "Məxsusi vektoru yaz", kind: "primary", onClick: logEigen});
        const os = ctx.side.section("Ardıcıl iki çevrilmə"), sync = () => { play = null; ctx.changed(); }; c.first = os.chips({label: "A", options: PAIR, value: st.first, onChange: v => { st.first = v; sync(); }}); c.second = os.chips({label: "B", options: PAIR, value: st.second, onChange: v => { st.second = v; sync(); }}); os.button({label: "Əvvəl A, sonra B", kind: "primary", onClick: () => start(true)}); os.button({label: "Əvvəl B, sonra A", kind: "primary", onClick: () => start(false)});
        ctx.side.section("Necə işləyir").note("Matrisin birinci sütunu î-nin, ikinci sütunu ĵ-nin getdiyi nöqtədir. Bütün başqa nöqtələr xəttilikdən alınır: A(xî + yĵ) = x·Aî + y·Aĵ, ona görə düz xətlər düz qalır, başlanğıc nöqtə yerindən tərpənmir. |det A| sahənin neçə dəfə dəyişdiyini, işarəsi isə müstəvinin çevrilib-çevrilmədiyini göstərir. Av = λv olan v vektoru məxsusidir: yalnız uzanır və ya qısalır. «Əvvəl A, sonra B» BA hasilidir: sağdakı matris birinci işləyir.");
        const chart = ctx.bottom.chart({title: "v-nin istiqaməti üzrə v ilə Av arasındakı bucaq", x: {label: "v-nin bucağı, °", min: 0, max: 180}, y: {label: "°", min: 0, max: 90}, series: [{id: "a", color: "#c77700"}]});
        const table = ctx.bottom.table({columns: ["#", "Nə edilib", "Matris (sətirlər)", "det", "Məxsusi ədəd və vektor"]}); table.load(arr(sv.rows).filter(r => Array.isArray(r) && r.length === 5));
        function angles() { const o = []; for (let i = 0; i <= 180; i += 2) { const a = i * Math.PI / 180, q = lineAngle(st.A, [Math.cos(a), Math.sin(a)]); if (q != null) o.push([i, q]); } chart.set("a", o); }
        function setMode(v) {
            const was = st.mode; st.mode = v; play = null; an.k = 1; an.busy = false; const s = v === "secret", f = v === "free"; ps.host.hidden = v === "order"; rd.host.hidden = !f; vs.host.hidden = v === "order"; os.host.hidden = v !== "order"; chk.el.hidden = nxt.el.hidden = !s; eb.el.hidden = c.vec.el.hidden = !f; chart.el.hidden = !f;
            if (s) { if (was !== "secret") { solved = false; tried = new Set(); setA([1, 0, 0, 1]); } setV(st.v); } else if (was === "secret") setA(START.A.slice()); if (was !== v || !ctx.saved) ctx.hint({free: "Qırmızı î və ya yaşıl ĵ oxunun ucundan tutub çəkin: xalça da çevriləcək.", order: "A və B seçin, sonra hər iki ardıcıllığı oynadın.", secret: "v-ni sınaq nöqtələrinə qoyun. Bütöv Sv oxuna baxıb î və ĵ-ni tapın."}[v]);
        }
        let tk = 0; stage.on("overlay", () => { if (++tk % 6) return; const A = st.mode === "order" ? cur() : st.A, q = st.mode === "free" ? lineAngle(A, st.v) : null; read.set("d", det(A)); read.set("r", rankOf(A)); read.set("tr", A[0] + A[3]); read.set("an", q == null ? "—" : fmt(q, 1) + "°"); });
        par(false); setMode(st.mode); angles(); if (ctx.saved) ctx.hint("");
        return {
            save: () => ({mode: st.mode, kind: st.kind, A: st.A, v: st.v, first: st.first, second: st.second, secret: st.secret, vec: st.vec, solved, ne: done1.ne, eq: done1.eq, rows: table.rows().slice(-40)}),
            reset() { Object.assign(st, {...START, A: START.A.slice(), v: START.v.slice(), secret: st.secret}); found = {}; seen = {}; done1 = {}; solved = false; table.clear(); for (const k of ["mode", "kind", "first", "second"]) c[k].set(st[k]); c.vec.set(true); par(false); setMode("free"); setA(st.A); setV(st.v); },
            destroy() { play = null; },
        };
    },
};
