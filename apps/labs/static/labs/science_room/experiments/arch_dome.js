// Memarlıq · Tağ və günbəz. Zənciri asın və tərsinə çevirin; daş tağı qəlibsiz saxlayın, təzyiq xəttini
// üç tutacaqla hörgünün içində gəzdirin, dayağı və dartqını sınayın; günbəzdə çatları dəmir həlqə ilə dayandırın.
import * as M from "./arch_dome_model.js";
import {BAR, CX, DOME, GY, S, createDraw} from "./arch_dome_draw.js";

const START = {mode: "chain", shape: "round", t: 0.7, rise: 3.6, pier: 1.4, tall: 3, tie: false, load: 0, lx: 0, s: [0.7, 0.2, 0.7], R: 6, shell: 0.3, edge: 90, probe: 30, ring: null, rod: 16};

export default {
    id: "arch_dome",
    title: "Tağ və günbəz",
    goal: "Zəncir əyrisindən daş tağa keçin, təzyiq xəttini, itələmə qüvvəsini və dayanma həddini ölçün, günbəzin dartılan qurşağını tapın.",
    width: 1200, height: 720,
    tasks: [
        {id: "chain", text: "Zənciri asıb tərsinə çevirin, alınan daş tağdan qəlibi götürün: tağ dayansın"},
        {id: "third", text: "Yarımdairəvi tağda üç tutacaqla təzyiq xəttini bütün tikişlərdə orta üçdəbirə salın"},
        {id: "limit", text: "Yüksüz yarımdairəvi tağın dayanma həddini tapın: t/R ≤ 0,115 ilə bir dəfə dayansın, daha nazikdə bir dəfə uçsun"},
        {id: "pointed", text: "Eyni qalınlıqda və yükdə yarımdairəvi və sivri tağın H itələməsini jurnala yazıb müqayisə edin"},
        {id: "buttress", text: "Yarımdairəvi tağı ən azı 5 m-lik dayaqlarda iki yolla saxlayın: enli dayaqla, sonra eni ən çoxu 1 m olan dayaq və polad dartqı ilə"},
        {id: "ring", text: "Günbəzdə həlqəvi qüvvənin sıfır olduğu bucağı göstərin (±1°), sonra R ≥ 6 m yarımkürəni ən nazik yetərli həlqə ilə çatsız saxlayın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, draw, fmt} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, D = createDraw(kit, stage.W, stage.H), P = stage.add(fx.createParticles({z: 45}));
        const num = (v, [a, b], d) => (Number.isFinite(v) ? M.clamp(v, a, b) : d), L = M.LIMITS, sound = (n, o) => ctx.sound?.play(n, o), done = id => ctx.complete?.(id);
        const st = {...START, s: START.s.slice()};
        for (const [k, lim] of Object.entries({t: L.t, rise: L.rise, pier: L.pier, tall: L.tall, load: L.load, lx: [-3.9, 3.9], R: L.R, shell: L.shell, edge: L.edge, probe: [0, 90], ring: [5, 90]})) st[k] = num(sv[k], lim, START[k]);
        if (["chain", "arch", "dome"].includes(sv.mode)) st.mode = sv.mode; if (Object.hasOwn(M.SHAPES, String(sv.shape))) st.shape = sv.shape; if (M.RODS.includes(sv.rod)) st.rod = sv.rod; st.tie = sv.tie === true;
        if (Array.isArray(sv.s) && sv.s.length === 3) st.s = sv.s.map((v, i) => num(v, [-1, 1], START.s[i]));
        const marks = new Set(Array.isArray(sv.marks) ? sv.marks.filter(m => ["flip", "stood", "fell", "wide", "tied", "zero"].includes(m)) : []);
        let arch, loads, res, line, piers, phase = "held", form = 1, fall = null, dust = 0, flip = null, showBest = false, crack = 0, ringBroken = false, stress = 0.62, fallWhy = "";
        const rope = M.createRope(M.chainLength(st.rise));
        const springY = () => GY - (st.mode === "chain" ? 5.4 : st.tall) * S, Y = y => springY() - y * S;

        // ── hesablama ─────────────────────────────────────────────────────
        function solve() {
            arch = M.buildArch({shape: st.shape, t: st.t, rise: st.rise}); loads = M.loadsOf(arch, st.load, st.lx); res = M.analyse(arch, loads);
            line = M.lineThrough(arch, loads, st.s); piers = [-1, 1].map(e => M.pierSafety(arch, res.low, {pier: st.pier, tall: st.tall, tie: st.tie}, e)); syncChart();
        }
        const pierN = () => Math.min(piers[0].n, piers[1].n), stands = () => res.ok && pierN() >= 1;
        /** Hər dəyişiklikdən sonra: qəlib yoxdursa, tağ dərhal öz qərarını verir. */
        function edit(patch, live = true) { Object.assign(st, patch); if (phase === "fall") rebuild(); solve(); if (phase === "free" && live) judge(); }
        function judge() {
            if (stands()) { credit(); return; }
            const spread = res.ok; phase = "fall"; fallWhy = spread ? "Dayaq aşdı: itələmənin momenti dayağın çəkisindən güclüdür." : "Təzyiq xətti hörgüdən çıxdı: tikişlər açıldı, tağ mexanizmə çevrildi.";
            fall = M.createCollapse(arch, res, {tall: st.tall, spread}); if (!spread && st.shape === "round" && !st.load) { marks.add("fell"); if (marks.has("stood")) done("limit"); }
            sound("crack"); ctx.hint(fallWhy); ctx.changed();
        }
        function credit() {
            if (st.shape === "chain" && marks.has("flip")) done("chain");
            if (st.shape === "round" && !st.load && st.t / M.HALF <= 0.115) { marks.add("stood"); if (marks.has("fell")) done("limit"); }
            if (st.shape === "round" && st.tall >= 5) { if (!st.tie) marks.add("wide"); else if (st.pier <= 1.001) marks.add("tied"); if (marks.has("wide") && marks.has("tied")) done("buttress"); }
        }
        function rebuild() { phase = "held"; fall = null; ringBroken = false; crack = 0; ctx.hint(""); }
        function checkLine() { if (st.shape === "round" && line && line.worst <= 1 / 3) { done("third"); sound("ding", {volume: 0.5}); } ctx.changed(); }

        function action() {
            if (st.mode === "chain") { if (flip) return; st.rise = M.clamp(M.sagOf(rope.length), ...L.rise); flip = {k: -1, nodes: M.createRope(rope.length).nodes}; rope.grab = null; ctx.hint(""); sound("whoosh"); return; }
            if (phase !== "held") { rebuild(); sound("hit", {volume: 0.5}); sync(); return; }
            phase = "free"; sound("drop", {pitch: 0.6});
            if (st.mode === "dome") return judgeDome();
            if (stands()) { ctx.toast(`Tağ dayanır: xəttə hörgünün ${fmt(Math.max(1, res.need * 100), 0)} %-i kifayətdir, dayağın ehtiyatı ${st.tie ? "dartqı ilə təmindir" : fmt(pierN(), 2)}.`, {kind: "ok"}); sound("thud", {volume: 0.6}); } judge(); ctx.changed();
        }
        // ── günbəz ────────────────────────────────────────────────────────
        const force = () => M.ringForce(st.edge, st.R, st.shell), ringPlace = () => st.ring != null && st.ring <= st.edge && st.ring >= (st.edge > M.PHI0 ? M.PHI0 : st.edge - 5);
        function domeState() {
            const need = force(), held = ringPlace() && M.rodForce(st.rod) >= need, own = M.hoopStress(st.edge, st.R, st.shell) <= M.FT && M.edgeRing(st.edge, st.R, st.shell) <= M.FT * 1000 * st.shell * 0.5;
            return {need, held, own, ok: held || own, snaps: ringPlace() && !held && !own};
        }
        function judgeDome() {
            const q = domeState();
            if (q.ok) { sound("thud", {volume: 0.6}); ctx.toast(q.held ? `Çat yoxdur: həlqə ${fmt(q.need, 0)} kN götürür.` : "Çat yoxdur: hörgünün öz dartılma möhkəmliyi çatır.", {kind: "ok"}); if (marks.has("zero") && q.held && st.R >= 6 && st.edge >= 89 && !q.own && M.rodFor(q.need) === st.rod) done("ring"); else if (q.held && M.rodFor(q.need) !== st.rod) ctx.toast("Həlqə saxlayır, amma daha nazik çubuq da çatar."); }
            else { sound("crack"); stage.shake(6, 0.4); if (q.snaps) { ringBroken = true; sound("bang", {volume: 0.6, pitch: 1.5}); ctx.toast(`Həlqə qırıldı: ona ${fmt(q.need, 0)} kN düşür, həddi ${fmt(M.rodForce(st.rod), 0)} kN-dur.`, {kind: "warn"}); } else ctx.toast("Aşağı qurşaq dartılır: daş dartılmaya dözmür, meridian çatları açılır.", {kind: "warn"}); }
            ctx.changed();
        }
        function editDome(p) { Object.assign(st, p); if (st.ring != null) st.ring = Math.min(st.ring, st.edge); if (phase !== "held") rebuild(); st.probe = Math.min(st.probe, st.edge); syncChart(); }
        function markZero() { if (Math.abs(st.probe - M.PHI0) <= 1) { marks.add("zero"); sound("ding"); ctx.toast(`Düzdür: φ ≈ ${fmt(M.PHI0, 1)}°. Yuxarıda sıxılma, aşağıda dartılma.`, {kind: "ok"}); } else { sound("error", {volume: 0.4}); ctx.toast(M.shell(st.probe, st.R, st.shell).hoop < 0 ? "Burada həlqəvi qüvvə hələ sıxıcıdır." : "Burada həlqəvi qüvvə artıq dartıcıdır.", {kind: "warn"}); } ctx.changed(); }

        // ── səhnə ─────────────────────────────────────────────────────────
        const near = (p, x, y, r = 22) => Math.hypot(p.x - x, p.y - y) < r, isArch = () => st.mode === "arch", J = [0, M.SIDE, 2 * M.SIDE], onJoint = k => { const j = arch.joints[J[k]]; return {x: D.X(j.m.x + (j.b.x - j.m.x) * st.s[k]), y: Y(j.m.y + (j.b.y - j.m.y) * st.s[k])}; };
        const topAt = x => { for (let i = 1; i < arch.joints.length; i++) { const a = arch.joints[i - 1].b, b = arch.joints[i].b; if (x <= b.x) return a.y + (b.y - a.y) * M.clamp((x - a.x) / ((b.x - a.x) || 1), 0, 1); } return 0; };
        const wx = p => (p.x - CX) / S, inner = () => Math.abs(arch.joints[0].a.x), thick = () => { const j = arch.joints[17]; return {x: D.X(j.b.x + (j.b.x - j.m.x) / st.t * 0.6), y: Y(j.b.y + (j.b.y - j.m.y) / st.t * 0.6), j}; };
        stage.on("background", g => {
            D.bg(g);
            if (st.mode === "dome") { D.person(g, st.R); D.dome(g, {edge: st.edge, R: st.R, t: st.shell, open: crack, stress, ring: st.ring, rod: st.rod, broken: ringBroken}); return; }
            const tall = st.mode === "chain" ? 5.4 : st.tall, lean = fall && fallWhy.startsWith("Dayaq") ? Math.min(0.5, fall.ang * 1.6 + (fall.loose ? (fall.t - 0.6) * 0.2 : 0)) : 0;
            for (const e of [-1, 1]) D.pier(g, e, isArch() ? inner() : 4 - st.t / 2, st.pier, tall, Math.max(0, lean), isArch() && e < 0 && !fall ? stage.dragging === grabPier || hotPier() : null);
            if (isArch()) D.centering(g, arch, st.tall, form);
        });
        const hotPier = () => near(stage.pointer, D.X(-inner() - st.pier), GY - st.tall * S * 0.45);
        stage.add({z: 10, draw(g) {
            if (st.mode === "chain") { D.chain(g, flip ? flip.nodes : rope.nodes, flip ? flip.k : -1, springY()); const sag = rope.sag(); if (!flip) { const y = springY() + sag * S; g.setLineDash([5, 5]); g.strokeStyle = "rgba(60,36,14,.6)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(D.X(-4), springY()); g.lineTo(D.X(4), springY()); g.moveTo(CX, springY()); g.lineTo(CX, y); g.stroke(); g.setLineDash([]); draw.tag(g, `f = ${fmt(sag, 2)} m`, CX + 58, springY() + sag * S * 0.5, {size: 14}); draw.tag(g, "aşırım 8 m", CX, springY() - 18, {size: 14}); } return; }
            if (!isArch()) return;
            if (fall) { D.loose(g, arch, fall.body, Y); if (!fall.loose) for (const i of fall.hinges) { const p = arch.joints[i], b = fall.body[Math.min(i, fall.body.length - 1)], q = res.best.s[i] >= 0 ? p.b : p.a, c = Math.cos(b.r), s = Math.sin(b.r); D.hinge(g, D.X(b.x + (q.x - b.x0) * c - (q.y - b.y0) * s), Y(b.y + (q.x - b.x0) * s + (q.y - b.y0) * c)); } return; }
            D.voussoirs(g, arch, Y); D.third(g, arch, Y); if (st.tie) D.tie(g, inner() + st.t, springY() + 5, res.low.H);
            if (showBest) D.thrust(g, res.best, Y, {dash: true, color: "#123f63", width: 4}); D.thrust(g, line, Y);
            if (!st.tie) for (const e of [-1, 1]) D.push(g, D.X(e * (inner() + st.t + 0.1)), springY() + 14, res.low.H, e, e < 0);
        }});
        stage.add({z: 30, hit: p => st.mode === "chain" && !flip && rope.nodes.some(n => near(p, D.X(n.x), springY() - n.y * S, 26)), cursor: "grab", onPointerDown(p) {
            let i = 1, d = 1e9; rope.nodes.forEach((n, k) => { if (k < 2 || k > rope.n - 2) return; const e = Math.hypot(D.X(n.x) - p.x, springY() - n.y * S - p.y); if (e < d) { d = e; i = k; } }); const to = q => ({i, x: wx(q), y: Math.min(3, (springY() - q.y) / S)}); rope.grab = to(p); sound("clink", {volume: 0.4}); ctx.hint(""); return {move(q) { rope.grab = to(q); }, up() { rope.grab = null; sound("clink", {volume: 0.3, pitch: 0.8}); }};
        }, draw() {}});
        [0, 1, 2].forEach(k => stage.add({z: 34, cursor: "grab", hit: p => { if (!isArch() || phase === "fall") return false; const q = onJoint(k); return near(p, q.x, q.y, 19); }, onPointerDown() { return {move(q) { const j = arch.joints[J[k]], dx = j.b.x - j.m.x, dy = j.b.y - j.m.y, x = wx(q) - j.m.x, y = (springY() - q.y) / S - j.m.y; st.s[k] = M.clamp((x * dx + y * dy) / (dx * dx + dy * dy), -1, 1); line = M.lineThrough(arch, loads, st.s); syncChart(); c.s[k].set(st.s[k]); }, up: checkLine}; },
            draw(g, _, {hovered}) { if (!isArch() || phase === "fall") return; const q = onJoint(k); D.knob(g, q.x, q.y, k === 1 ? "v" : "h", hovered, line ? D.tone(line.worst) : "#cf2b1d"); }}));
        const grabPier = stage.add({z: 31, cursor: "ew-resize", hit: p => isArch() && phase !== "fall" && near(p, D.X(-inner() - st.pier), GY - st.tall * S * 0.45), onPointerDown() { return {move(q) { if (phase === "fall") return; edit({pier: Math.round(M.clamp(-wx(q) - inner(), ...L.pier) * 20) / 20}); c.pier.set(st.pier); }, up() { ctx.changed(); }}; }, draw() {}});
        stage.add({z: 32, cursor: "grab", hit: p => { if (!isArch() || phase === "fall") return false; const q = thick(); return near(p, q.x, q.y); }, onPointerDown(p) { const j = thick().j, k = Math.hypot(j.b.x - j.m.x, j.b.y - j.m.y), ux = (j.b.x - j.m.x) / k, uy = (j.b.y - j.m.y) / k, t0 = st.t; return {move(q) { if (phase === "fall") return; const d = ((q.x - p.x) * ux - (q.y - p.y) * uy) / S; edit({t: Math.round(M.clamp(t0 + 2 * d, ...L.t) * 50) / 50}); c.t.set(st.t); }, up() { ctx.changed(); }}; },
            draw(g, _, {hovered}) { if (!isArch() || phase === "fall") return; const q = thick(); D.knob(g, q.x, q.y, "v", hovered, "#7a4a1c"); draw.tag(g, `t = ${fmt(st.t, 2)} m`, q.x + 20, q.y, {size: 13, align: "left"}); }});
        const loadPos = () => (st.load ? {x: D.X(st.lx), y: Y(topAt(st.lx))} : {x: 838, y: GY + 2});
        stage.add({z: 33, cursor: "grab", hit: p => { if (!isArch() || phase === "fall") return false; const q = loadPos(); return Math.abs(p.x - q.x) < 36 && p.y < q.y + 4 && p.y > q.y - 60; }, onPointerDown() { return {move(q) { if (phase === "fall") return; const x = wx(q), on = Math.abs(x) < 4 && q.y < springY() + 10; if (!on) { if (st.load) { edit({load: 0}); c.load.set(0); } return; } edit({load: st.load || 40, lx: Math.round(x * 10) / 10}); c.load.set(st.load); c.lx.set(st.lx); }, up() { sound("thud", {volume: 0.4}); ctx.changed(); }}; },
            draw(g, _, {hovered}) { if (!isArch() || fall) return; const q = loadPos(); D.block(g, q.x, q.y, st.load || 40, hovered, !st.load); }});
        const domeGrab = (key, value, set, face) => stage.add({z: 35, cursor: "ns-resize", hit: p => { if (st.mode !== "dome" || value() == null) return false; const q = D.onDome(value(), face, st.edge); return near(p, q.x, q.y); }, onPointerDown() { return {move(q) { let b = 0, e = 1e9; for (let a = 2; a <= st.edge; a += 0.25) { const w = D.onDome(a, face, st.edge), d = Math.hypot(w.x - q.x, w.y - q.y); if (d < e) { e = d; b = a; } } set(b); }, up() { ctx.changed(); }}; },
            draw(g, _, {hovered}) { if (st.mode !== "dome" || value() == null) return; const q = D.onDome(value(), face, st.edge); D.knob(g, q.x, q.y, "v", hovered, key === "ring" ? "#2f3b46" : "#1c8a4b"); const n = M.shell(st.probe, st.R, st.shell); draw.tag(g, key === "ring" ? `həlqə Ø${st.rod}` : `φ = ${fmt(st.probe, 1)}°`, q.x + 20, q.y, {size: 14, align: "left", bg: key === "ring" ? "#26313b" : n.hoop > 0 ? "#cf2b1d" : "#1668b8", color: "#fff"}); }});
        domeGrab("probe", () => st.probe, v => { st.probe = v; c.probe.set(v); syncGuide(); }, 0.12);
        domeGrab("ring", () => st.ring, v => { editDome({ring: Math.max(5, v)}); c.ring.set(st.ring); }, 0.75);

        const buttons = [{id: "chain", label: "Zəncir", x: 560, w: 104}, {id: "arch", label: "Tağ", x: 672, w: 84}, {id: "dome", label: "Günbəz", x: 764, w: 104}, {id: "best", label: "Kompüterin xətti", x: 900, w: 284, y: 330, h: 40}, {id: "go", label: "", x: 900, w: 284}];
        for (const b of buttons) stage.add({z: 60, hit: p => p.x > b.x && p.x < b.x + b.w && p.y > (b.y ?? BAR.y) && p.y < (b.y ?? BAR.y) + (b.h ?? BAR.h) && (b.id !== "best" || isArch()), onClick() { if (b.id === "go") action(); else if (b.id === "best") { showBest = !showBest; sound("tick"); } else setMode(b.id); }, draw(g, _, {hovered}) { if (b.id === "best" && !isArch()) return; if (b.id === "go") b.label = goLabel(); D.button(g, b, b.id === st.mode || (b.id === "best" && showBest), hovered, b.id === "go"); }});
        const goLabel = () => (st.mode === "chain" ? "Tərsinə çevir" : phase === "held" ? "Qəlibi götür" : phase === "fall" ? "Yenidən qur" : "Qəlibi qaytar");
        stage.on("overlay", g => {
            if (isArch()) {
                const n = pierN(), k = res.need, row = [["Hörgünün çəkisi", `${fmt(arch.weight, 0)} kN`], ["İtələmə H (ən kiçik)", `${fmt(res.low.H, 1)} kN`, "#cf2b1d"], ["Sizin xəttin H", line ? `${fmt(line.H, 1)} kN` : "—"], ["Xəttin ən böyük meyli", line ? `${fmt(Math.min(line.worst, 99) * 100, 0)} %` : "—", line ? D.tone(line.worst) : "#cf2b1d"], ["Lazım olan qalınlıq", `${fmt(Math.max(k * 100, 1), 0)} %`, k <= 1 ? "#1c8a4b" : "#cf2b1d"], ["Dayağın ehtiyatı n", st.tie ? "dartqı saxlayır" : fmt(n, 2), n >= 1 ? "#1c8a4b" : "#cf2b1d"]];
                const y = D.card(g, `${M.SHAPES[st.shape]} · t/R = ${fmt(st.t / M.HALF, 3)}`, row); g.font = draw.font(13, 700); let x = 916; for (const [t, col] of [["orta üçdəbir", "#1c8a4b"], ["hörgü", "#d98a12"], ["xaric", "#cf2b1d"]]) { void y; g.fillStyle = "rgba(251,244,227,.94)"; const w = g.measureText(t).width + 26; draw.roundRect(g, x - 16, y + 8, w + 4, 26, 8); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(x - 4, y + 21, 5, 0, 6.283); g.fill(); g.textAlign = "left"; g.fillStyle = "#3b2a18"; g.fillText(t, x + 5, y + 26); x += w + 8; }
            } else if (st.mode === "dome") {
                const n = M.shell(st.probe, st.R, st.shell), q = domeState();
                const y = D.card(g, `Zond: φ = ${fmt(st.probe, 1)}°`, [["Meridian üzrə Nφ", `${fmt(n.merid, 1)} kN/m`, "#1668b8"], ["Həlqə üzrə Nθ", `${fmt(n.hoop, 1)} kN/m`, n.hoop > 0 ? "#cf2b1d" : "#1668b8"], ["σθ", `${fmt(n.hoop / st.shell / 1000, 3)} MPa`], ["Hörgünün həddi", `${fmt(M.FT, 1)} MPa`], ["Həlqəyə düşən F", `${fmt(q.need, 1)} kN`, "#cf2b1d"], [`Ø${st.rod} polad götürür`, st.ring == null ? "qoyulmayıb" : `${fmt(M.rodForce(st.rod), 1)} kN`, q.held ? "#1c8a4b" : "#54361a"]]);
                draw.tag(g, "mavi: sıxılma, qırmızı: dartılma", 1042, y + 22, {size: 13});
            } else D.card(g, "Asılmış zəncir", [["Zəncirin uzunluğu", `${fmt(rope.length, 2)} m`], ["Salxılıq f", `${fmt(rope.sag(), 2)} m`, "#1668b8"], ["Əyri", "y = a·ch(x/a)"], ["Parametr a", `${fmt(M.catenaryA(Math.max(0.2, rope.sag())), 2)} m`]]);
        });

        // ── yan panel ─────────────────────────────────────────────────────
        const c = {s: []}, end = {onChange: () => ctx.changed()};
        const read = ctx.side.section("Ölçmələr").readouts([{id: "H", label: "İtələmə H", unit: "kN", digits: 1, color: "#cf2b1d"}, {id: "tr", label: "Qalınlıq t/R", digits: 3}, {id: "k", label: "Xəttə lazım olan pay", unit: "%", digits: 0, color: "#1c8a4b"}, {id: "n", label: "Dayağın ehtiyatı n", digits: 2, color: "#7a4a1c"}, {id: "hoop", label: "Nθ zondda", unit: "kN/m", digits: 1, color: "#1668b8"}, {id: "F", label: "Həlqəyə düşən F", unit: "kN", digits: 1}]);
        const top = ctx.side.section("Sınaq"); c.mode = top.chips({label: "Quruluş", options: [{value: "chain", label: "Zəncir"}, {value: "arch", label: "Tağ"}, {value: "dome", label: "Günbəz"}], value: st.mode, onChange: setMode});
        const tr = top.row(), go = tr.button({label: goLabel(), kind: "primary", onClick: action}); tr.button({label: "Jurnala yaz", onClick: log});
        const cs = ctx.side.section("Zəncir"); c.len = cs.slider({label: "Zəncirin uzunluğu", min: 8.8, max: 13, step: 0.05, value: M.chainLength(st.rise), unit: "m", digits: 2, onInput: v => { rope.setLength(v); }, onChange: () => { st.rise = M.clamp(M.sagOf(rope.length), ...L.rise); ctx.changed(); }});
        const as = ctx.side.section("Tağ"); c.shape = as.chips({label: "Forma", options: Object.entries(M.SHAPES).map(([value, label]) => ({value, label})), value: st.shape, onChange: v => { edit({shape: v}); ctx.changed(); }});
        c.t = as.slider({label: "Qalınlıq t", min: 0.3, max: 1.5, step: 0.02, value: st.t, unit: "m", digits: 2, onInput: v => edit({t: v}), ...end});
        c.load = as.slider({label: "Yük P", min: 0, max: 200, step: 5, value: st.load, unit: "kN", digits: 0, onInput: v => edit({load: v}), ...end}); c.lx = as.slider({label: "Yükün yeri", min: -3.8, max: 3.8, step: 0.1, value: st.lx, unit: "m", digits: 1, onInput: v => edit({lx: v}), ...end});
        const ls = ctx.side.section("Təzyiq xətti", {note: "−1 daxili üz, 0 orta, +1 xarici üz."}); ["Sol dayaqda", "Təpədə", "Sağ dayaqda"].forEach((label, k) => { c.s[k] = ls.slider({label, min: -1, max: 1, step: 0.02, value: st.s[k], digits: 2, onInput: v => { st.s[k] = v; line = M.lineThrough(arch, loads, st.s); syncChart(); }, onChange: checkLine}); });
        const ps = ctx.side.section("Dayaq"); c.pier = ps.slider({label: "Dayağın eni", min: 0.8, max: 3, step: 0.05, value: st.pier, unit: "m", digits: 2, onInput: v => edit({pier: v}), ...end}); c.tall = ps.slider({label: "Dayağın hündürlüyü", min: 1, max: 5.5, step: 0.1, value: st.tall, unit: "m", digits: 1, onInput: v => edit({tall: v}), ...end}); c.tie = ps.toggle({label: "Polad dartqı", value: st.tie, onChange: v => { edit({tie: v}); sound("clink"); ctx.changed(); }});
        const ds = ctx.side.section("Günbəz"); c.probe = ds.slider({label: "Zondun bucağı φ", min: 0, max: 90, step: 0.5, value: st.probe, unit: "°", digits: 1, onInput: v => { st.probe = Math.min(v, st.edge); syncGuide(); }, ...end}); ds.button({label: "Nθ burada sıfırdır", onClick: markZero});
        c.R = ds.slider({label: "Radius R", min: 3, max: 15, step: 0.5, value: st.R, unit: "m", digits: 1, onInput: v => editDome({R: v}), ...end}); c.shell = ds.slider({label: "Örtüyün qalınlığı", min: 0.15, max: 0.6, step: 0.05, value: st.shell, unit: "m", digits: 2, onInput: v => editDome({shell: v}), ...end}); c.edge = ds.slider({label: "Kənar bucağı", min: 30, max: 90, step: 1, value: st.edge, unit: "°", digits: 0, onInput: v => editDome({edge: v}), ...end});
        c.rod = ds.chips({label: "Həlqənin diametri, mm", options: M.RODS.map(d => ({value: d, label: String(d)})), value: st.rod, onChange: v => { editDome({rod: v}); ctx.changed(); }}); const hasRing = ds.toggle({label: "Dəmir həlqə qoyulub", value: st.ring != null, onChange: v => { editDome({ring: v ? 78 : null}); if (v) c.ring.set(st.ring); sound("clink"); ctx.changed(); }}); c.ring = ds.slider({label: "Həlqənin bucağı", min: 5, max: 90, step: 1, value: st.ring ?? 78, unit: "°", digits: 0, onInput: v => { editDome({ring: v}); hasRing.set(true); }, ...end});
        ctx.side.section("Necə işləyir").note("Daş dartılmır, əzilmir və sürüşmür (Heyman fərziyyələri). Təzyiq xəttinin ən azı bir variantı hörgünün içində qalırsa, tağ dayanır. H, V və M₀ tarazlıqdan tapılır; hesab 1 m dərinlik üçündür, daş 21,6 kN/m³. Kompüter ən mərkəzi xətti, ən kiçik H-ı axtarır və dayağı onunla yoxlayır. Günbəz nazik örtük sayılır: Nφ = −qR/(1 + cos φ), Nθ = qR(1/(1 + cos φ) − cos φ). Polad üçün 160 MPa, hörgünün dartılması üçün 0,1 MPa qəbul edilib. Zəncir tarazlıqda asılır, uçmada havanın müqaviməti yoxdur.");

        const chS = ctx.bottom.chart({title: "Təzyiq xəttinin tikişlərdə yeri (±0,33 orta üçdəbir, ±1 üzlər)", x: {label: "tikiş", min: 0, max: 22}, y: {label: "s", min: -1.5, max: 1.5}, series: [{id: "own", color: "#c84c26"}, {id: "best", color: "#1f5f8b"}]}); chS.guides([{y: 1 / 3, color: "#1c8a4b"}, {y: -1 / 3, color: "#1c8a4b"}, {y: 1, color: "#cf2b1d"}, {y: -1, color: "#cf2b1d"}]);
        const chN = ctx.bottom.chart({title: "Günbəz: Nθ qırmızı, Nφ mavi (kN/m)", x: {label: "φ, °", min: 0, max: 90}, y: {label: "N"}, series: [{id: "hoop", color: "#cf2b1d"}, {id: "mer", color: "#1668b8"}]});
        const table = ctx.bottom.table({columns: ["#", "Quruluş", "t, m", "Yük, kN", "H, kN", "Lazım olan pay, %", "Dayaq n", "Nəticə"]}); table.load((Array.isArray(sv.rows) ? sv.rows : []).filter(r => Array.isArray(r) && r.length === 8));
        function syncGuide() { chN.guides([{x: st.probe, color: "#1c8a4b"}, {y: 0, color: "#94a3b8"}]); }
        function syncChart() { if (!arch) return; const v = q => (q ? q.s.map((s, i) => [i, M.clamp(s, -1.5, 1.5)]) : []); chS.set("own", v(line)); chS.set("best", v(res.best)); const a = [], b = []; for (let p = 0; p <= st.edge; p += 2) { const n = M.shell(p, st.R, st.shell); a.push([p, n.hoop]); b.push([p, n.merid]); } const m = M.GAMMA * st.shell * st.R; chN.axes(null, {min: -m * 1.1, max: m * 1.1}); chN.set("hoop", a); chN.set("mer", b); syncGuide(); }
        function sync() { go.setLabel(goLabel()); for (const [k, box] of [["chain", cs], ["arch", as], ["arch", ls], ["arch", ps], ["dome", ds]]) box.host.hidden = st.mode !== k; }
        function setMode(m) { st.mode = m; c.mode.set(m); flip = null; rebuild(); form = 1; sync(); sound("click"); ctx.hint(m === "chain" ? "Zənciri tutub dartın, sonra «Tərsinə çevir» düyməsini basın." : m === "arch" ? "Ağ tutacaqlarla təzyiq xəttini yaşıl zolağa salın." : "Yaşıl zondu günbəz üzərində sürüşdürün: rəng nə vaxt dəyişir?"); ctx.changed(); }
        function log() {
            const n = table.rows().length + 1;
            if (st.mode === "chain") return ctx.toast("Jurnala tağın və günbəzin ölçmələri yazılır.", {kind: "warn"});
            if (st.mode === "dome") { const q = domeState(); table.add([n, `Günbəz R = ${fmt(st.R, 1)} m, ${st.edge}°`, fmt(st.shell, 2), "—", fmt(q.need, 1), "—", "—", phase === "held" ? "qəlibdə" : q.ok ? "çatsız" : "çatladı"]); } else {
                table.add([n, M.SHAPES[st.shape] + (st.tie ? ", dartqı ilə" : ""), fmt(st.t, 2), `${st.load}${st.load ? ` (x = ${fmt(st.lx, 1)})` : ""}`, fmt(res.low.H, 1), fmt(res.need * 100, 0), st.tie ? "—" : fmt(pierN(), 2), phase === "held" ? "qəlibdə" : phase === "free" ? "dayanır" : "uçdu"]);
                const r = table.rows(), of = s => r.filter(q => q[1].startsWith(s)); if (of(M.SHAPES.round).some(a => of(M.SHAPES.pointed).some(b => a[2] === b[2] && a[3] === b[3]))) { done("pointed"); ctx.toast("Sivri tağ daha hündürdür, ona görə yana daha az itələyir.", {kind: "ok"}); }
            }
            sound("tick"); ctx.changed();
        }

        // ── dövr ──────────────────────────────────────────────────────────
        let tick = 0;
        stage.on("update", dt => {
            form += ((phase === "held" ? 1 : 0) - form) * Math.min(1, dt * 7); stress += ((phase === "held" ? 0.62 : 0.5) - stress) * Math.min(1, dt * 3);
            if (dt && st.mode === "chain") {
                if (flip) { flip.k += dt * 1.9; if (flip.k >= 1) { flip = null; marks.add("flip"); Object.assign(st, {shape: "chain", tall: 3, load: 0, mode: "arch"}); if (st.pier < 1.3) st.pier = 1.4; phase = "held"; form = 1; solve(); for (const k of ["shape", "t", "load", "pier", "tall", "mode"]) c[k].set(st[k]); sync(); sound("hit"); for (const j of arch.joints) P.emit({x: D.X(j.m.x), y: Y(j.m.y), count: 2, kind: "smoke", spread: 6, speed: 30, life: 0.9, size: 16, grow: 24, color: "rgba(236,216,176,.5)"}); ctx.hint("Zəncir daş tağa çevrildi. «Qəlibi götür» düyməsini basın."); ctx.changed(); } } else rope.step(dt);
            }
            if (dt && fall && !fall.done) { for (const e of fall.step(dt)) { if (stage.time - dust > 0.04) { dust = stage.time; P.emit({x: D.X(e.x), y: GY - 6, count: 5, kind: "smoke", spread: 2.6, speed: 70, life: 1.6, size: 20, grow: 40, color: "rgba(226,204,164,.55)", drag: 1}); P.emit({x: D.X(e.x), y: GY - 6, count: 3, kind: "shard", spread: 2, speed: 170, life: 1.2, size: 4, color: "#d8bd8d", gravity: 700, floor: GY + 4}); sound(e.v > 5 ? "bang" : "thud", {volume: 0.5, pitch: 0.7}); stage.shake(6, 0.25); } } }
            if (dt && st.mode === "dome") crack += ((phase === "free" && !domeState().ok ? 1 : 0) - crack) * Math.min(1, dt * (phase === "free" ? 1.4 : 9));
            if (++tick % 8) return; go.setLabel(goLabel()); const a = isArch(), d = st.mode === "dome";
            read.set("H", a ? res.low.H : "—"); read.set("tr", a ? st.t / M.HALF : "—"); read.set("k", a ? res.need * 100 : "—"); read.set("n", a ? (st.tie ? "dartqı" : pierN()) : "—"); read.set("hoop", d ? M.shell(st.probe, st.R, st.shell).hoop : "—"); read.set("F", d ? force() : "—");
        });
        solve(); sync();
        if (!ctx.saved) { ctx.hint("Zənciri tutub dartın, sonra «Tərsinə çevir» düyməsini basın."); rope.nodes.forEach((p, i) => { p.px = p.x - 0.035 * Math.sin(i / rope.n * Math.PI); }); }
        return {
            save: () => ({...st, marks: [...marks], rows: table.rows()}),
            reset() { Object.assign(st, START, {s: START.s.slice()}); marks.clear(); P.clear(); showBest = false; rope.setLength(M.chainLength(st.rise)); for (const k of ["shape", "t", "load", "lx", "pier", "tall", "tie", "probe", "R", "shell", "edge", "rod"]) c[k].set(st[k]); c.s.forEach((q, i) => q.set(st.s[i])); c.len.set(rope.length); hasRing.set(false); table.clear(); setMode("chain"); solve(); },
            destroy() { rope.grab = null; P.clear(); },
        };
    },
};
