// Robototexnika · Robot əl: oynaqları çəkmək (düz kinematika), tutacağı çəkmək (tərs kinematika), Yakobian və
// tək vəziyyət, ağırlıq momentləri, sürət profili və öyrədilən proqramla «götür–qoy». Hesablama: rob_arm_model.js.
import * as M from "./rob_arm_model.js";
import {JC, OX, OY, PAD, VIEW, X, Y, createScene, toX, toZ} from "./rob_arm_scene.js";
import {nth} from "../shared/nth.js";

const MAXP = 10, D = M.DEG, WAY = {line: "düz xətt", joint: "oynaqla"}, PROF = {trap: "trapes", cubic: "kubik"}, RUN_C = {joint: "#b3261e", trap: "#2563a8", cubic: "#0f766e"};

export default {
    id: "rob_arm",
    title: "Robot əl",
    goal: "Oynaq bucaqları ilə tutacağın yerini əlaqələndirin, tək vəziyyəti və yük momentini ölçün, sonra əl üçün «götür–qoy» proqramı yazın.",
    width: 1200, height: 720,
    tasks: [
        {id: "forward", text: "Yalnız oynaqları fırladaraq tutacağı A nişanına gətirin (xəta 1 sm-dən az)"},
        {id: "elbows", text: "B nöqtəsinə iki cür çatın: dirsək yuxarı və dirsək aşağı; hər iki duruşu jurnala yazın"},
        {id: "singular", text: "Jurnala iki duruş yazın: |det J| 0,15 m²-dən böyük və oynaq sürəti 200 °/s-dən çox tələb edən tək vəziyyət"},
        {id: "torque", text: "Ən azı 3 kq-lıq detalı tutun: çiyin momenti 60 N·m-dən böyük və 10 N·m-dən kiçik iki duruşu jurnala yazın"},
        {id: "profile", text: "P → Q yolunu eyni vaxtda üç cür keçin: oynaqla, düz xəttlə trapes və düz xəttlə kubik profil"},
        {id: "program", text: "Proqram yazın: ən azı 2 kq-lıq detal arakəsməyə dəymədən paletə keçsin, dövr 5 s-dən uzun olmasın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const scene = createScene(kit, stage.W, stage.H), P = stage.add(fx.createParticles({z: 60})); P.max = 200;
        const num = (v, lo, hi, d) => (Number.isFinite(v) ? fx.clamp(v, lo, hi) : d), sound = (n, o) => ctx.sound?.play(n, o), warn = t => ctx.toast(t, {kind: "warn"});
        const goodQ = q => Array.isArray(q) && q.length === 3 && M.inLimits(q) && !M.collision(q);
        const freshPart = () => ({...M.PICK, vz: 0, held: false});
        const st = {
            q: goodQ(saved.q) ? saved.q.slice() : M.HOME.slice(), mode: saved.mode === "ik" ? "ik" : "fk", way: saved.way === "joint" ? "joint" : "line", prof: saved.prof === "cubic" ? "cubic" : "trap",
            T: num(saved.T, 0.8, 4, 2), speed: num(saved.speed, 0.2, 1, 0.5), mass: num(saved.mass, 0.5, 5, 2), zone: saved.zone !== false, ell: saved.ell === true,
            grip: false, open: 1, goal: null, fromSlider: false, out: null, hit: null, seq: null, far: false, status: ["hazır", ""], time: null, touched: !!ctx.saved, v: 0,
        };
        const part = freshPart();
        if (saved.part && Number.isFinite(saved.part.x)) { part.x = fx.clamp(saved.part.x, -0.8, 0.8); part.z = M.PICK.z; }
        let points = (Array.isArray(saved.points) ? saved.points : []).filter(p => p && goodQ(p.q)).slice(0, MAXP).map(p => ({q: p.q.slice(), grip: p.grip === true, way: p.way === "joint" ? "joint" : "line"}));
        let poses = (Array.isArray(saved.poses) ? saved.poses : []).filter(r => r && Array.isArray(r.q) && r.q.length === 3 && M.inLimits(r.q)).slice(-40).map(r => ({q: r.q.slice(), load: num(r.load, 0, 5, 0)}));
        let runs = (Array.isArray(saved.runs) ? saved.runs : []).filter(r => r && WAY[r.way] && PROF[r.prof] && ["T", "vmax", "ratio", "dev"].every(k => Number.isFinite(r[k]))).slice(-30).map(({way, prof, T, vmax, ratio, dev}) => ({way, prof, T, vmax, ratio, dev}));
        let trails = {}, done = {}, servo = null, dragging = null;
        const load = () => (part.held ? st.mass : 0), fkNow = () => M.fk(st.q), busy = () => !!st.seq;
        const say = (t, k = "") => { st.status = [t, k]; };

        // ── əl idarəsi: məqsəd duruşu, oynaqlar ona məhdud sürətlə gedir ─────
        function aim(q, slider = false) { if (busy()) return; if (!st.touched || slider) ctx.hint(""); st.goal = q.map((a, i) => (i === 2 ? M.wrap(a) : fx.clamp(a, ...M.LIMIT[i]))); st.fromSlider = slider; st.touched = true; }
        function aimTip(p, phi, slider) {
            const s = M.ik(p, Math.sign(st.q[1]) || -1, phi); st.out = s.reach ? null : p;
            if (!M.inLimits(s.q)) { st.out = p; return; }
            aim(s.q, slider);
        }
        function follow(dt) {
            if (!st.goal) return 0;
            const d = [st.goal[0] - st.q[0], st.goal[1] - st.q[1], M.wrap(st.goal[2] - st.q[2])], far = Math.max(...d.map(Math.abs));
            if (far < 1e-5) { st.q = st.goal; st.goal = null; settle(); return 0; }
            const go = Math.min(far, 300 * D * dt), n = Math.max(1, Math.ceil(go / (1.2 * D))), from = st.q;
            for (let i = 1; i <= n; i++) {
                const k = go / far * i / n, q = from.map((a, j) => (j === 2 ? M.wrap(a + d[j] * k) : a + d[j] * k)), hit = M.collision(q, part.held);
                if (hit) { touch(hit); st.goal = null; st.fromSlider = false; sync(); return 0; }
                st.q = q;
            }
            return go / dt;
        }
        function touch(hit) {
            if (!st.hit || stage.time - st.hit.t > 0.5) { sound("hit", {volume: 0.5}); say({wall: "arakəsməyə dəydi", table: "masaya dəydi", post: "dayağa dəydi"}[hit.what], "bad"); }
            st.hit = {...hit, t: stage.time};
        }
        function settle() {
            st.fromSlider = false; sync(); say("hazır");
            if (!busy() && st.mode === "fk") {
                const {t} = fkNow(), e = Math.hypot(t.x - M.A.x, t.z - M.A.z); if (e > 0.08) st.far = true;
                if (e < 0.01 && st.far) { if (!done.a) { done.a = true; burst(t); } ctx.complete?.("forward"); }
            }
            ctx.changed();
        }
        const burst = t => { sound("ding", {volume: 0.5}); P.emit({x: X(t.x), y: Y(t.z), count: 22, kind: "spark", spread: 6.28, speed: 190, life: 0.5, size: 3.5, color: "#e8a21a", drag: 2}); };
        function setMode(v) { st.mode = v; st.far = false; modeChips.set(v); st.out = null; ctx.hint(v === "ik" ? "Tutacağı çəkin: bucaqları tərs kinematika tapır." : "Əlin hər hissəsi yalnız bir oynağı fırladır."); if (v === "fk") settle(); }
        function flip() {
            if (busy()) return;
            const f = fkNow(), s = M.ik(f.t, -(Math.sign(st.q[1]) || -1), f.phi);
            if (!M.inLimits(s.q)) return warn("Bu nöqtədə o biri həll bucaq hədlərindən kənardır.");
            const pl = M.plan("joint", st.q, s.q, "cubic"), hit = M.sweep(pl, part.held); if (hit) return warn("Dirsəyi çevirəndə əl maneəyə dəyir: əvvəl yuxarı qaldırın.");
            sound("click"); play([{pl, T: Math.max(0.8, pl.tmin)}], () => { say("hazır"); });
        }
        function grip(on, quiet) {
            if (on === st.grip) return; st.grip = on; sound(on ? "clink" : "pop", {volume: 0.5});
            if (on && M.canGrip(st.q, part) && part.vz === 0) { part.held = true; P.emit({x: X(part.x), y: Y(part.z), count: 6, kind: "spark", spread: 6.28, speed: 90, life: 0.3, size: 3, color: "#e8a21a"}); } else if (on && !quiet) ctx.hint("Tutacaq boş bağlandı: onu detalın mərkəzinə gətirin.");
            if (!on && part.held) { const {t} = fkNow(); Object.assign(part, {held: false, x: t.x, z: t.z, vz: -1e-3}); }
            ctx.changed();
        }
        function fall(dt) {
            if (part.held) { const {t} = fkNow(); part.x = t.x; part.z = t.z; return; }
            if (!part.vz) return;
            part.vz -= M.G * dt; part.z += part.vz * dt;
            for (const r of [M.WALL, M.POST]) if (part.z - M.PART / 2 < r.z + r.h && part.x + M.PART / 2 > r.x && part.x - M.PART / 2 < r.x + r.w) part.x = part.x < r.x + r.w / 2 ? r.x - M.PART / 2 - 0.002 : r.x + r.w + M.PART / 2 + 0.002;
            if (part.z <= M.PICK.z) { const hard = part.vz < -0.8; part.z = M.PICK.z; part.vz = 0; sound(hard ? "thud" : "tick", {volume: hard ? 0.7 : 0.4}); if (hard) { stage.shake(3, 0.2); P.emit({x: X(part.x), y: Y(M.TABLE), count: 8, kind: "smoke", spread: 2.4, speed: 60, life: 0.5, size: 10, color: "rgba(120,130,135,.4)"}); } }
        }

        // ── avtomatik hərəkət ────────────────────────────────────────────────
        function play(steps, end, opt = {}) { st.goal = null; st.out = null; st.seq = {steps, i: 0, t: 0, end, clock: 0, ...opt}; }
        function stop(text) { st.seq = null; say(text || "dayandırıldı", text ? "bad" : ""); sync(); ctx.changed(); }
        function advance(dt) {
            const s = st.seq, cur = s.steps[s.i]; if (!cur) { st.seq = null; sync(); s.end?.(s); return 0; }
            const t0 = s.t; s.t = Math.min(cur.T, s.t + dt); if (cur.count) s.clock += s.t - t0;
            let rate = 0;
            if (cur.pl) {
                const n = Math.max(1, Math.ceil(dt * 160)), from = st.q;
                for (let i = 1; i <= n; i++) {
                    const q = cur.pl.at((t0 + (s.t - t0) * i / n) / cur.T), hit = M.collision(q, part.held);
                    if (hit) { touch(hit); stage.shake(9, 0.4); sound("crack", {volume: 0.6}); P.emit({x: X(hit.x), y: Y(hit.z), count: 26, kind: "spark", spread: 6.28, speed: 260, life: 0.6, size: 4, color: "#ffb52e", gravity: 500}); stop("toqquşma: dayandı"); return 0; }
                    st.q = q;
                }
                rate = Math.max(...st.q.map((a, i) => Math.abs(M.wrap(a - from[i])))) / dt;
                if (cur.count && M.overload(M.torques(st.q, load())) >= 0) { sound("error"); stop("moment həddi aşıldı"); return 0; }
            }
            if (s.t >= cur.T) { cur.end?.(s); s.i++; s.t = 0; }
            return rate;
        }
        /** q-ya toqquşmasız yol. */
        const approach = q => M.route(st.q, q, part.held)?.map(pl => ({pl, T: Math.max(0.1, pl.tmin * 1.2)})) ?? null;
        function runPQ() {
            if (busy()) return stop();
            const branch = -1, q0 = M.ik(M.P, branch).q, q1 = M.ik(M.Q, branch).q, pl = M.plan(st.way, q0, q1, st.prof), T = st.T, way = approach(q0);
            if (pl.tmin > T) { const need = Math.ceil(pl.tmin * 20) / 20; return warn(`Oynaq sürəti həddi: bu yol üçün ən azı ${kit.fmt(need, 2)} s lazımdır.`); }
            if (!way) return warn("Əl buradan P-yə təhlükəsiz keçə bilmir: onu yuxarı qaldırın.");
            const key = st.way === "joint" ? "joint" : st.prof, m = M.measure(pl, T), r = {way: st.way, prof: st.prof, T, vmax: m.vmax, ratio: m.ratio, dev: m.dev};
            say("P-yə gedir", "run"); sound("click"); trails[key] = {pts: m.pts, live: true, u: 0};
            play([...way, {T: 0.25, end: () => say("P → Q ölçülür", "run")}, {pl, T, trail: key}], () => {
                trails[key].live = false; say("ölçüldü", "ok"); sound("ding", {volume: 0.4}); runs = [...runs, r].slice(-30); plot(m, pl, T, key); showRuns(); ctx.changed();
                const same = runs.filter(o => Math.abs(o.T - T) < 1e-6), has = f => same.some(f);
                if (has(o => o.way === "joint") && has(o => o.way === "line" && o.prof === "trap") && has(o => o.way === "line" && o.prof === "cubic")) ctx.complete?.("profile");
            });
        }
        function teach() {
            if (busy()) return; if (st.goal) return warn("Əl hələ hərəkət edir.");
            if (points.length >= MAXP) return warn(`Proqramda ən çox ${MAXP} nöqtə ola bilər.`);
            points = [...points, {q: st.q.slice(), grip: st.grip, way: st.way}]; st.time = null; sound("tick"); say(`${nth(points.length)} nöqtə yazıldı`, "ok"); ctx.changed();
        }
        function runProgram() {
            if (busy()) return stop();
            if (points.length < 2) return warn("Proqram üçün ən azı iki nöqtə yazın.");
            Object.assign(part, freshPart()); st.grip = false; st.time = null; trails = {};
            const way = approach(points[0].q); if (!way) return warn("Əl birinci nöqtəyə təhlükəsiz keçə bilmir: onu yuxarı qaldırın.");
            const steps = [...way, {T: 0.3, end: () => say("proqram işləyir", "run")}]; let closed = false;
            points.forEach((p, i) => {
                if (i) { const pl = M.plan(p.way, points[i - 1].q, p.q, st.prof); steps.push({pl, T: pl.tmin / st.speed, count: true, row: i}); }
                if (p.grip !== closed) { closed = p.grip; let fired = false; steps.push({T: M.GRIP_T, count: true, row: i, begin() { if (!fired) { fired = true; grip(p.grip, true); } }}); }
            });
            const mass = st.mass; say("birinci nöqtəyə gedir", "run"); sound("click");
            play([...steps, {T: 0.4}], s => {
                st.time = s.clock; const ok = !part.held && Math.abs(part.x - M.PLACE.x) <= 0.03 && Math.abs(part.z - M.PLACE.z) < 0.01;
                if (!ok) { say("detal paletdə deyil", "bad"); sound("error", {volume: 0.4}); return; }
                burst(part); say(s.clock <= M.TAKT ? "detal yerindədir" : "vaxta sığmadı", s.clock <= M.TAKT ? "ok" : "bad");
                if (s.clock <= M.TAKT && mass >= 2) ctx.complete?.("program"); else if (s.clock > M.TAKT) ctx.hint("Dövr uzundur: sürəti artırın və ya yolu qısaldın."); else ctx.hint("Tapşırıq üçün detal ən azı 2 kq olmalıdır.");
            });
        }

        // ── səhnə ────────────────────────────────────────────────────────────
        stage.on("background", g => {
            scene.background(g); if (st.zone) scene.workspace(g, fkNow().phi);
            scene.mark(g, M.A, "A", done.a); scene.mark(g, M.B, "B", done.b);
            g.strokeStyle = "rgba(29,43,54,.4)"; g.lineWidth = 1.4; g.setLineDash([3, 6]); g.beginPath(); g.moveTo(X(M.P.x), Y(M.P.z)); g.lineTo(X(M.Q.x), Y(M.Q.z)); g.stroke(); g.setLineDash([]);
            for (const k in trails) scene.trail(g, trails[k].pts, RUN_C[k], trails[k].live ? trails[k].u : 1);
            for (const [p, t] of [[M.P, "P"], [M.Q, "Q"]]) { g.fillStyle = "#1d2b36"; g.beginPath(); g.arc(X(p.x), Y(p.z), 5, 0, 6.283); g.fill(); g.font = draw.font(16, 800); g.textAlign = "center"; g.fillText(t, X(p.x) + 14, Y(p.z) + 20); }
            points.forEach((p, i) => { const t = M.fk(p.q).t; g.fillStyle = "rgba(255,255,255,.85)"; g.strokeStyle = "#b07a05"; g.lineWidth = 1.6; g.beginPath(); g.arc(X(t.x), Y(t.z), 4.5, 0, 6.283); g.fill(); g.stroke(); if (i) { const o = M.fk(points[i - 1].q).t; g.strokeStyle = "rgba(176,122,5,.5)"; g.beginPath(); g.moveTo(X(o.x), Y(o.z)); g.lineTo(X(t.x), Y(t.z)); g.stroke(); } });
        });
        stage.add({z: 10, draw(g) { if (!part.held) { draw.shadow(g, X(part.x), Y(M.TABLE) + 5, 60, 0.35); scene.part(g, X(part.x), Y(part.z), 0, st.mass); } }});
        const near = p => { const f = fkNow(); const c = [[3, f.t, 26], [2, f.w, 24], [1, f.e, 28]].map(([i, o, r]) => [i, Math.hypot(p.x - X(o.x), p.y - Y(o.z)), r]).filter(c => c[1] < c[2]).sort((a, b) => a[1] / a[2] - b[1] / b[2]); return c.length ? c[0][0] : 0; };
        const snap = p => { for (const o of [M.B, M.P, M.Q, part.held ? M.PLACE : part]) if (Math.hypot(o.x - p.x, o.z - p.z) < 0.016) return {x: o.x, z: o.z}; return p; };
        const armObj = stage.add({
            z: 20, cursor: "grab", hit: p => p.x < VIEW && !busy() && near(p) > 0,
            onPointerDown(p) {
                const h = near(p), f = fkNow(), tip0 = {x: f.t.x - toX(p.x), z: f.t.z - toZ(p.y)}; dragging = h; sound("tick"); ctx.hint("");
                const phi = f.phi;
                return {
                    move(r) {
                        const x = toX(r.x), z = toZ(r.y), n = fkNow();
                        if (h === 3 && st.mode === "ik") return aimTip(snap({x: x + tip0.x, z: z + tip0.z}), phi);
                        const q = (st.goal || st.q).slice(), turn = (c, base, cur) => cur + M.wrap(Math.atan2(z - c.z, x - c.x) - base - cur);
                        if (h === 1) q[0] = turn({x: 0, z: 0}, 0, st.q[0]); else if (h === 2) q[1] = turn(n.e, st.q[0], st.q[1]); else q[2] = turn(n.w, st.q[0] + st.q[1], st.q[2]);
                        aim(q);
                    },
                    up() { dragging = null; st.out = null; ctx.changed(); },
                };
            },
            draw(g, s, {hovered}) {
                const f = fkNow(), over = M.overload(M.torques(st.q, load())), h = dragging || (hovered ? near(stage.pointer) : 0);
                if (st.ell) scene.ellipse(g, st.q);
                scene.arm(g, st.q, {hot: h === 3 ? -1 : h || -1, open: st.open, held: part.held, mass: st.mass, warn: over}); scene.arcs(g, st.q);
                const x = X(f.t.x), y = Y(f.t.z), hot = h === 3, k = st.touched ? 0 : (stage.time * 0.7) % 1;
                if (hot || !part.held) { g.strokeStyle = hot ? "#1d2b36" : "rgba(29,43,54,.55)"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, hot ? 24 : 17, 0, 6.283); g.stroke(); } if (!part.held) { g.fillStyle = "#1d2b36"; g.beginPath(); g.arc(x, y, 2.5, 0, 6.283); g.fill(); }
                if (k) for (const o of [f.e, f.w, f.t]) { g.strokeStyle = `rgba(29,43,54,${0.7 * (1 - k)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(X(o.x), Y(o.z), 16 + 22 * k, 0, 6.283); g.stroke(); }
                if (st.out) { const a = fx.clamp(X(st.out.x), 90, VIEW - 100), b = fx.clamp(Y(st.out.z), 60, 560); g.strokeStyle = "#b3261e"; g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.stroke(); g.setLineDash([]); draw.tag(g, "İş zonasından kənar", a, b - 22, {size: 13, bg: "#fff", color: "#b3261e"}); }
                if (st.hit && stage.time - st.hit.t < 0.45) { const u = (stage.time - st.hit.t) / 0.45; g.strokeStyle = `rgba(200,30,20,${1 - u})`; g.lineWidth = 4; g.beginPath(); g.arc(X(st.hit.x), Y(st.hit.z), 8 + 26 * u, 0, 6.283); g.stroke(); }
draw.tag(g, `Tutacaq  x ${kit.fmt(f.t.x, 3)}  z ${kit.fmt(f.t.z, 3)} m`.replaceAll("-", "−"), 22, 224, {size: 14, align: "left", bg: "rgba(255,255,255,.95)", color: "#1d2b36"});
            },
        });
        stage.add({z: 70, draw(g) { const cur = st.seq?.steps[st.seq.i]; scene.pad(g, {q: st.q, tau: M.torques(st.q, load()), points, active: cur?.row ?? -1, status: st.status[0], kind: st.status[1], time: st.seq?.clock > 0 ? st.seq.clock : st.time}); }});
        stage.add({z: 71, hit: p => p.x > PAD.x + 20 && p.x < PAD.x + PAD.w - 20 && points.some((_, i) => Math.abs(p.y - scene.rowY(i) + 5) < 12.5), onClick(p) {
            if (busy()) return; const i = points.findIndex((_, k) => Math.abs(p.y - scene.rowY(k) + 5) < 12.5), way = i >= 0 && approach(points[i].q); if (i < 0) return;
            if (!way) return warn("Əl bu nöqtəyə təhlükəsiz keçə bilmir: onu yuxarı qaldırın."); say(`${nth(i + 1)} nöqtəyə gedir`, "run"); play(way, () => say("hazır"));
        }});
        const pads = [
            {t: () => (st.grip ? "Tutacağı aç" : "Tutacağı bağla"), go: () => { if (!busy()) grip(!st.grip); }}, {t: () => "Dirsəyi çevir", go: flip},
            {t: () => "Nöqtəni yaz", go: teach}, {t: () => "Sonuncunu sil", go: undo},
            {t: () => (busy() ? "Dayandır" : "P → Q ölç"), go: runPQ}, {t: () => (busy() ? "Dayandır" : "Proqramı işlət"), go: runProgram, kind: "main"},
        ];
        pads.forEach((b, i) => { const r = {x: PAD.x + 18 + (i % 2) * 154, y: PAD.y + 542 + Math.floor(i / 2) * 42, w: 148, h: 37}; stage.add({z: 72, hit: p => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h, onClick: b.go, draw(g, s, {hovered}) { scene.button(g, r, b.t(), hovered, b.kind, i < 4 && busy()); }}); });
        function undo() { if (busy() || !points.length) return; points = points.slice(0, -1); st.time = null; sound("pop"); ctx.changed(); }

        // ── yan panel ────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "x", label: "Tutacaq x", unit: "m", digits: 3, color: "#1d2b36"}, {id: "z", label: "Tutacaq z", unit: "m", digits: 3, color: "#1d2b36"},
            {id: "det", label: "|det J|", unit: "m²", digits: 3, color: "#2563a8"}, {id: "rate", label: "0,1 m/s üçün oynaq", color: "#b3261e"},
            {id: "tau", label: "Çiyin momenti", unit: "N·m", digits: 1, color: JC[0]}, {id: "elbow", label: "Dirsək", color: JC[1]},
        ]);
        const man = ctx.side.section("Əl ilə idarə");
        const modeChips = man.chips({label: "Tutacağı çəkəndə", value: st.mode, options: [{value: "fk", label: "Yalnız oynaq fırlanır"}, {value: "ik", label: "Tərs kinematika"}], onChange: setMode});
        const js = ["Çiyin θ₁", "Dirsək θ₂", "Bilək θ₃"].map((label, i) => man.slider({label, min: Math.round(M.LIMIT[i][0] / D), max: Math.round(M.LIMIT[i][1] / D), step: 0.5, value: st.q[i] / D, unit: "°", digits: 1, onInput: v => { if (busy()) return sync(); const q = (st.goal || st.q).slice(); q[i] = v * D; st.out = null; aim(q, true); }}));
        const r0 = man.row(); r0.button({label: "Tut / burax", onClick: () => { if (!busy()) grip(!st.grip); }}); r0.button({label: "Dirsəyi çevir", onClick: flip}); r0.button({label: "Jurnala yaz", kind: "primary", onClick: log});
        const cart = ctx.side.section("Tutacağın yeri (tərs kinematika)");
        const tipTo = (k, v) => { if (busy()) return sync(); const f = M.fk(st.goal || st.q), p = {...f.t}; let phi = f.phi; if (k === "phi") phi = v * D; else p[k] = v; if (st.mode !== "ik") setMode("ik"); aimTip(p, phi, true); };
        const cs = {x: cart.slider({label: "x", min: -0.9, max: 0.9, step: 0.005, value: 0, unit: "m", digits: 3, onInput: v => tipTo("x", v)}), z: cart.slider({label: "z", min: -0.58, max: 0.9, step: 0.005, value: 0, unit: "m", digits: 3, onInput: v => tipTo("z", v)}), phi: cart.slider({label: "İstiqamət φ", min: -180, max: 180, step: 1, value: -90, unit: "°", digits: 0, onInput: v => tipTo("phi", v)})};
        function sync() { if (st.fromSlider) return; const f = fkNow(); js.forEach((s, i) => s.set(st.q[i] / D)); cs.x.set(f.t.x); cs.z.set(f.t.z); cs.phi.set(f.phi / D); }
        const prog = ctx.side.section("Hərəkət və proqram");
        const wayChips = prog.chips({label: "Yol", value: st.way, options: [{value: "line", label: "Düz xətt"}, {value: "joint", label: "Oynaqla"}], onChange: v => { st.way = v; ctx.changed(); }});
        const profChips = prog.chips({label: "Sürət profili", value: st.prof, options: [{value: "trap", label: "Trapes"}, {value: "cubic", label: "Kubik"}], onChange: v => { st.prof = v; ctx.changed(); }});
        const tS = prog.slider({label: "P → Q vaxtı", min: 0.8, max: 4, step: 0.1, value: st.T, unit: "s", digits: 1, onInput: v => { st.T = v; }, onChange: () => ctx.changed()});
        const spS = prog.slider({label: "Proqram sürəti", min: 20, max: 100, step: 5, value: st.speed * 100, unit: "%", digits: 0, onInput: v => { st.speed = v / 100; }, onChange: () => ctx.changed()});
        const mS = prog.slider({label: "Detalın kütləsi", min: 0.5, max: 5, step: 0.5, value: st.mass, unit: "kq", digits: 1, onInput: v => { st.mass = v; }, onChange: () => ctx.changed()});
        const r1 = prog.row(); r1.button({label: "Nöqtəni yaz", onClick: teach}); r1.button({label: "Sonuncunu sil", onClick: undo}); r1.button({label: "Proqramı sil", onClick() { if (busy()) return; points = []; st.time = null; ctx.changed(); }});
        const r2 = prog.row(); r2.button({label: "P → Q ölç", onClick: runPQ}); r2.button({label: "Proqramı işlət", kind: "primary", onClick: runProgram}); r2.button({label: "Detalı qaytar", onClick() { if (busy()) return; Object.assign(part, freshPart()); st.grip = false; ctx.changed(); }});
        const view = ctx.side.section("Göstər");
        const zoneT = view.toggle({label: "İş zonası", value: st.zone, onChange: v => { st.zone = v; ctx.changed(); }}), ellT = view.toggle({label: "Biləyin sürət ellipsi", value: st.ell, onChange: v => { st.ell = v; ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Düz kinematika: x = L₁cos θ₁ + L₂cos(θ₁+θ₂) + L₃cos(θ₁+θ₂+θ₃), z üçün sinus. L = 0,50; 0,42; 0,14 m. Tərs məsələnin iki həlli var: dirsək yuxarı və aşağı. Yakobian oynaq sürətlərini biləyin sürətinə çevirir; θ₂ = 0 olanda det J = 0 və əl çiyindən uzağa gedə bilmir. Ellips vahid oynaq sürətində biləyin mümkün sürətidir. Moment yalnız ağırlıqdan hesablanır (g = 9,81 m/s², əlin kütləsi 9,4 kq); sürətlənmə momenti nəzərə alınmır. Pik sürətin ortaya nisbəti trapesdə 4/3, kubikdə 3/2-dir.");

        const chartV = ctx.bottom.chart({title: "P → Q: tutacağın sürəti (qırmızı: oynaqla, mavi: trapes, yaşıl: kubik)", x: {label: "t, s", min: 0, max: 4}, y: {label: "v, m/s", min: 0}, series: [{id: "joint", color: RUN_C.joint}, {id: "trap", color: RUN_C.trap}, {id: "cubic", color: RUN_C.cubic}]});
        const chartJ = ctx.bottom.chart({title: "Son P → Q: oynaq sürətləri (θ₁ narıncı, θ₂ yaşıl, θ₃ bənövşəyi)", x: {label: "t, s", min: 0, max: 4}, y: {label: "°/s"}, series: JC.map((color, i) => ({id: "j" + i, color}))});
        const tPose = ctx.bottom.table({columns: ["Duruş", "θ₁, °", "θ₂, °", "θ₃, °", "x, m", "z, m", "Dirsək", "|det J|, m²", "Oynaq, °/s", "Yük, kq", "τ₁, N·m"], max: 40, empty: "Duruş hələ yazılmayıb."});
        const tRun = ctx.bottom.table({columns: ["Yol", "Profil", "T, s", "Pik sürət, m/s", "Pik / orta", "Xətdən sapma, mm"], max: 30, empty: "P → Q hələ ölçülməyib."});
        const rateText = r => (r > 9999 ? "∞" : kit.fmt(r, 0)), side = q => (Math.abs(q[1]) < 0.5 * D ? "düz" : M.elbowUp(q) ? "yuxarı" : "aşağı");
        function showPoses() { tPose.clear(); poses.forEach((r, i) => { const t = M.fk(r.q).t; tPose.add([i + 1, ...r.q.map(a => kit.fmt(a / D, 1)), kit.fmt(t.x, 3), kit.fmt(t.z, 3), side(r.q), kit.fmt(Math.abs(M.det(r.q)), 3), rateText(M.radialRate(r.q)), kit.fmt(r.load), kit.fmt(Math.abs(M.torques(r.q, r.load)[0]), 1)]); }); }
        function showRuns() { tRun.clear(); runs.forEach(r => tRun.add([WAY[r.way], PROF[r.prof], kit.fmt(r.T, 1), kit.fmt(r.vmax, 3), kit.fmt(r.ratio, 2), kit.fmt(r.dev * 1000, 0)])); }
        function plot(m, pl, T, key) {
            chartV.set(key, m.speed); const n = 120, qs = Array.from({length: n + 1}, (_, i) => pl.at(i / n)); chartV.axes({max: T}); chartJ.axes({max: T});
            const v = [0, 1, 2].map(j => qs.slice(1).map((q, i) => [(i + 0.5) * T / n, M.wrap(q[j] - qs[i][j]) * n / T / D])), lim = Math.max(10, ...v.flat().map(p => Math.abs(p[1]))) * 1.1; chartJ.axes(null, {min: -lim, max: lim}); v.forEach((p, j) => chartJ.set("j" + j, p));
        }
        function log() {
            if (busy() || st.goal) return warn("Əl hələ hərəkət edir.");
            poses = [...poses, {q: st.q.slice(), load: load()}].slice(-40); showPoses(); sound("tick"); ctx.changed();
            const atB = up => poses.some(r => { const t = M.fk(r.q).t; return Math.hypot(t.x - M.B.x, t.z - M.B.z) < 0.01 && side(r.q) === (up ? "yuxarı" : "aşağı"); }), tau = r => Math.abs(M.torques(r.q, r.load)[0]), some = f => poses.some(f);
            if (atB(true) && atB(false)) { if (!done.b) { done.b = true; burst(M.B); } ctx.complete?.("elbows"); }
            if (some(r => Math.abs(M.det(r.q)) > 0.15) && some(r => M.radialRate(r.q) > 200)) ctx.complete?.("singular");
            if (some(r => r.load >= 3 && tau(r) > 60) && some(r => r.load >= 3 && tau(r) < 10)) ctx.complete?.("torque");
        }
        showPoses(); showRuns(); sync();

        stage.on("update", dt => {
            if (!dt) return;
            const cur = st.seq?.steps[st.seq.i]; cur?.begin?.();
            const rate = st.seq ? advance(dt) : follow(dt); fall(dt);
            if (cur?.trail) trails[cur.trail].u = st.seq ? Math.min(1, st.seq.t / cur.T) : 1;
            st.open += fx.clamp((st.grip ? (part.held ? 0.55 : 0) : 1) - st.open, -6 * dt, 6 * dt); st.v += (rate / D - st.v) * Math.min(1, dt * 12);
            servo ??= ctx.sound?.loop("hum", {volume: 0}) ?? null;
            if (Math.floor(stage.time * 15) !== st.tick) {
                st.tick = Math.floor(stage.time * 15); servo?.set({volume: Math.min(0.16, st.v / 900), pitch: 1.2 + Math.min(2.4, st.v / 90)});
                const f = fkNow(), r = M.radialRate(st.q); read.set("x", f.t.x); read.set("z", f.t.z); read.set("det", Math.abs(M.det(st.q))); read.set("rate", r > 9999 ? "∞" : kit.fmt(r, 0) + " °/s"); read.set("tau", Math.abs(M.torques(st.q, load())[0])); read.set("elbow", side(st.q)); if (st.goal || st.seq) sync();
            }
        });
        ctx.hint(ctx.saved ? "" : "Əlin oynağından tutub çəkin və tutacağı A-ya gətirin.");
        return {
            save: () => ({q: st.q, mode: st.mode, way: st.way, prof: st.prof, T: st.T, speed: st.speed, mass: st.mass, zone: st.zone, ell: st.ell, part: {x: part.x}, points, poses, runs}),
            reset() {
                Object.assign(st, {q: M.HOME.slice(), mode: "fk", way: "line", prof: "trap", T: 2, speed: 0.5, mass: 2, zone: true, ell: false, grip: false, goal: null, fromSlider: false, out: null, hit: null, seq: null, far: false, status: ["hazır", ""], time: null, touched: false});
                Object.assign(part, freshPart()); points = []; poses = []; runs = []; trails = {}; done = {}; P.clear();
                modeChips.set("fk"); wayChips.set("line"); profChips.set("trap"); tS.set(2); spS.set(50); mS.set(2); zoneT.set(true); ellT.set(false); chartV.clear(); chartJ.clear(); showPoses(); showRuns(); sync(); ctx.hint("Tutacağı A nişanına gətirin.");
            },
            destroy() { servo?.stop(); stage.remove(armObj); },
        };
    },
};
