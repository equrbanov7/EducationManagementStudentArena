// Memarlıq · Zəlzələ və bina. Sınaq zalında silkələmə masasının üstündə bina yığılır: hər mərtəbə bir
// kütlə və bir yaydır (arch_quake_model.js, Nyumark üsulu). Damı dartıb buraxmaq, sinusla rezonansı
// tutmaq, süni zəlzələ vermək, dayaq, sönümləyici, dam kütləsi və izolyatorla binanı xilas etmək olur.
import * as M from "./arch_quake_model.js";
import {BX, HALF, PX, EX, TOP, canGrow, createScene, levels, sway} from "./arch_quake_scene.js";
import {FIX, GO, KNOB, MODES, PARTS, TAPE, TRAY, createBoard, modeBtn} from "./arch_quake_board.js";

const LOG10 = (v, a, b) => Math.log(v / a) / Math.log(b / a);
const DEF = {mode: "sine", f: 0.7, g: 0.02, soil: "firm", pga: 0.2, seed: 1, storey: 0};
const START = {...M.DEFAULT, dampers: [], braces: []};
const HELLO = "Damın yanındakı sarı qulpu dartıb buraxın: bina öz periodu ilə yellənəcək.";
const MODE_HINT = {sine: "Tezliyi dəstəklə seçin və masanı işə salın. Dam masadan nə qədər çox yellənir?", sweep: "Tezlik 0,4-dən 5 Hs-ə qalxır: hansı tezlikdə bina ən çox yellənir?", quake: "Qruntu və gücü seçin, sonra zəlzələ verin."};
const DAMAGE = ["", "divarlar çatladı", "sütunlar ağır zədələndi", "mərtəbə uçdu"];

export default {
    id: "arch_quake",
    title: "Zəlzələ və bina",
    goal: "Bina yığın, onun məxsusi periodunu ölçün, rezonansı tutun və ən ucuz möhkəmləndirmə ilə zəlzələdən salamat çıxarın.",
    width: 1200, height: 720,
    tasks: [
        {id: "period", text: "Damı dartıb buraxın, lentdən sərbəst rəqsin periodunu ölçüb yazın (xəta 5 %-dən az)"},
        {id: "resonance", text: "Sinus silkələməsində rezonansı tutun: dam masadan ən azı 10 dəfə çox yellənsin"},
        {id: "soft", text: "Hündür və açıq birinci mərtəbə ilə zəlzələ verin: orada əyilmə digər mərtəbələrdən ən azı 2 dəfə böyük olsun"},
        {id: "tmd", text: "Rezonansda iki ölçmə yazın: kütləsiz və köklənmiş dam kütləsi ilə. Yellənmə ən azı 2 dəfə azalsın"},
        {id: "isolate", text: "Eyni zəlzələni izolyatorsuz və izolyatorla verin: ən böyük əyilmə ən azı 3 dəfə azalsın"},
        {id: "exam", text: "Baş sınağın binasını yükləyib ən çoxu 80 min ₼ ilə möhkəmləndirin: 0,3 g-də həm qayada, həm yumşaq qruntda əyilmə 1 %-i keçməsin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, fmt = kit.fmt, W = stage.W, H = stage.H;
        const S = createScene(kit), B = createBoard(kit, S), P = stage.add(fx.createParticles({z: 60})); P.max = 420;
        const s0 = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, num = (v, a, b, d) => (Number.isFinite(v) ? fx.clamp(v, a, b) : d);
        const entry = q => q && typeof q === "object" && Number.isFinite(q.v) && q.cfg ? {cfg: M.cleanConfig(q.cfg), v: q.v, f: num(q.f, 0, 10, 0), g: num(q.g, 0, 1, 0), key: String(q.key || "").slice(0, 40)} : null;
        const list = a => (Array.isArray(a) ? a.map(entry).filter(Boolean).slice(-30) : []);
        const st = {
            cfg: M.cleanConfig(s0.cfg || START), mode: MODES.some(m => m[0] === s0.mode) ? s0.mode : DEF.mode, f: num(s0.f, 0.3, 6, DEF.f), g: num(s0.g, 0.005, 0.3, DEF.g), soil: Object.hasOwn(M.SOILS, String(s0.soil)) ? s0.soil : DEF.soil,
            pga: num(s0.pga, 0.05, 0.4, DEF.pga), seed: Math.round(num(s0.seed, 1, 99, DEF.seed)), storey: 0, known: s0.known === true, sines: list(s0.sines), quakes: list(s0.quakes), passes: Array.isArray(s0.passes) ? s0.passes.filter(q => typeof q === "string").slice(-40) : [],
        };
        let sim = M.createSim(st.cfg), motion = null, x0 = 0, ag = 0, acc = 0, hist = [], clock = 0, frozen = null, sel = null, hot = "", ghost = null, held = false, pulled = false, freeT = 0, fall = null, rec = null, recKey = "", gain = 0, win = {t: 0, top: 0, last: 0, n: 0}, steady = false, roofA = 0, hum = null, creakT = 0, lamps = [], heat = [], curve = [], last = null;
        const done = new Set(), sound = (n, o) => ctx.sound?.play(n, o);
        function finish(id, msg) { if (done.has(id)) return; done.add(id); ctx.complete?.(id); sound("ding"); ctx.hint(msg); const y = levels(st.cfg).at(-1); P.emit({x: BX, y, count: 30, kind: "spark", spread: 6.283, speed: 300, life: 0.9, size: 4, color: "#ffe08a", drag: 1.4}); }

        // ── bina ───────────────────────────────────────────────────────
        function rebuild() { stop(); sim = M.createSim(st.cfg); fall = null; pulled = false; hist = []; clock = 0; frozen = null; sel = null; gain = 0; steady = false; roofA = 0; lamps = []; heat = []; last = null; }
        function change(patch, snd = "clink") { st.cfg = M.cleanConfig({...st.cfg, ...patch}); st.storey = Math.min(st.storey, st.cfg.floors - 1); rebuild(); sync(); if (snd) sound(snd, {volume: 0.6}); ctx.changed(); }
        const flip = (key, i) => { const a = st.cfg[key], on = a.includes(i); change({[key]: on ? a.filter(k => k !== i) : [...a, i]}, on ? "drop" : key === "braces" ? "clink" : "hit"); };
        function install(id, i = null) {
            const c = st.cfg;
            if (id === "floor") { if (!canGrow(c)) return ctx.toast("Masa ən çoxu 7 mərtəbə götürür.", {kind: "warn"}); change({floors: c.floors + 1}, "thud"); return; }
            if (id === "tmd") return change({tmd: !c.tmd}, "thud");
            if (id === "iso") return change({iso: !c.iso}, "thud");
            const key = id === "brace" ? "braces" : "dampers", free = i ?? Array.from({length: c.floors}, (_, k) => k).find(k => !c[key].includes(k));
            if (free == null) return ctx.toast("Bütün mərtəbələrdə var.", {kind: "warn"});
            if (i != null && c[key].includes(i)) return; flip(key, free);
        }
        function repair() { fall = null; stop(); sim.repair(); pulled = false; hist = []; clock = 0; frozen = null; sel = null; gain = 0; sound("hit", {volume: 0.6}); ctx.hint(MODE_HINT[st.mode]); }
        const hurt = () => sim.damage.some(Boolean);

        // ── silkələmə ──────────────────────────────────────────────────
        function record() { const key = `${st.soil}:${st.seed}`; if (key !== recKey) { recKey = key; rec = M.quake(st.seed, st.soil, 1); } return rec; }
        function stop() { motion = null; ag = 0; hum?.stop(); hum = null; }
        function go() {
            if (motion) { stop(); return; }
            if (sim.fallen >= 0) return ctx.toast("Bina uçub. Əvvəlcə «Təmir et» düyməsini basın.", {kind: "warn"});
            sim.rest(); sim.clearPeaks(); hist = []; clock = 0; frozen = null; sel = null; gain = 0; steady = false; roofA = 0; win = {t: 0, top: 0, last: 0, n: 0}; freeT = 0; pulled = false;
            motion = st.mode === "sine" ? {kind: "sine", t: 0, src: M.sine(st.f, st.g)} : st.mode === "sweep" ? {kind: "sweep", t: 0, src: M.sweep()} : {kind: "quake", t: 0, src: record(), k: st.pga, was: hurt()};
            if (motion.kind === "sweep") { curve = []; chart.set("sweep", []); }
            hum = ctx.sound?.loop("engine", {volume: motion.kind === "quake" ? 0.3 : 0.12, pitch: 0.55}) ?? null; ctx.hint("");
        }
        function retune() { if (motion?.kind === "sine") { const ph = motion.t * motion.src.f; motion.src = {...M.sine(st.f, st.g), f: st.f}; motion.t = Math.max(1.5, ph / st.f || 0); } win = {t: 0, top: 0, last: 0, n: 0}; steady = false; }
        function pull(x) { stop(); if (sim.fallen >= 0) return; sim.pull(1); const top = Math.max(...Array.from({length: st.cfg.floors}, (_, i) => Math.abs(sim.drift(i)))), lim = Math.min(0.0075 / top, st.cfg.iso ? 0.15 : 9); sim.pull(fx.clamp(x, -lim, lim)); x0 = 0; }
        function release() { held = false; if (Math.abs(sim.roof) < 0.004) { sim.rest(); return; } pulled = true; hist = []; clock = 0; frozen = null; sel = null; freeT = 0; sim.clearPeaks(); sound("whoosh", {volume: 0.5}); ctx.hint("Lentdə bir neçə rəqsin üstündən sürüşdürün, Δt-ni rəqslərin sayına bölün."); }
        const label = () => { const c = st.cfg, a = [`${c.floors} mərtəbə, ${c.col} sm`]; if (c.tall) a.push("hündür 1-ci"); if (c.braces.length) a.push(`dayaq ${c.braces.map(i => i + 1).join(", ")}`); if (c.dampers.length) a.push(`sönümləyici ${c.dampers.map(i => i + 1).join(", ")}`); if (c.tmd) a.push(`kütlə ${fmt(c.tmdT, 2)} s`); if (c.iso) a.push("izolyator"); return a.join("; "); };
        const worst = () => Math.max(...sim.peak), state = () => (sim.fallen >= 0 ? "uçdu" : ["salamat", "çat", "ağır zədə", "uçdu"][Math.max(...sim.damage)]);
        function log() {
            if (motion?.kind !== "sine") return ctx.toast("Jurnala sinus rejimində qərarlaşmış yellənmə yazılır. Zəlzələnin nəticəsi özü yazılır.", {kind: "warn"});
            if (!steady) return ctx.toast("Yellənmə hələ böyüyür: bir az gözləyin.", {kind: "warn"});
            if (hurt()) return ctx.toast("Bina zədələnib: təmir edib təcili azaldın.", {kind: "warn"});
            const e = {cfg: {...st.cfg}, f: st.f, g: st.g, v: gain, key: "sine"}; st.sines.push(e); if (st.sines.length > 30) st.sines.shift();
            table.add([label(), `sinus ${fmt(st.f, 2)} Hs, ${fmt(st.g, 3)} g`, `${fmt(gain, 1)} dəfə`, fmt(worst() * 100, 2), fmt(roofA, 2), state()]); sound("pop", {volume: 0.5}); dots();
            const other = st.sines.slice(0, -1).filter(q => Math.abs(q.f - e.f) < 0.006 && Math.abs(q.g - e.g) < 1e-6 && q.cfg.tmd !== e.cfg.tmd && M.same(q.cfg, e.cfg, ["tmd", "tmdT", "tmdMu"]));
            const pair = other.map(q => (q.cfg.tmd ? [e.v, q.v] : [q.v, e.v])).find(([a, b]) => a >= 9 && b * 2 <= a);
            if (pair) finish("tmd", `Yellənmə ${fmt(pair[0], 1)} dəfədən ${fmt(pair[1], 1)} dəfəyə düşdü: kütlə binaya əks fazada hərəkət edir.`); else if (e.cfg.tmd && other.length) ctx.toast("Yellənmə yarıya düşməyib: kütlənin periodunu binanın perioduna yaxınlaşdırın.", {kind: "warn"});
            ctx.changed();
        }
        function endQuake() {
            const pk = sim.peak.slice(), top = worst(), whole = !motion?.was, key = `${st.soil}:${st.seed}:${fmt(st.pga, 2)}`, c = {...st.cfg}, iso = sim.isoPeak; stop();
            const e = {cfg: c, v: top, f: 0, g: st.pga, key}; if (whole) st.quakes.push(e); if (st.quakes.length > 30) st.quakes.shift();
            table.add([label(), `zəlzələ ${fmt(st.pga, 2)} g, ${M.SOILS[st.soil].label.toLowerCase()}, №${st.seed}`, "—", fmt(top * 100, 2), fmt(roofA, 2), state()]);
            const best = pk.slice(1).reduce((a, b) => Math.max(a, b), 0); let said = false;
            if (c.tall && pk[0] >= 2 * best && top > 0.001) { finish("soft", `Birinci mərtəbə ${fmt(pk[0] / best, 1)} dəfə çox əyildi: h³ böyüyəndə sütunun sərtliyi kəskin azalır.`); said = done.size > 0; }
            const pairs = st.quakes.filter(q => q.key === key && q.cfg.iso !== c.iso && M.same(q.cfg, c, ["iso"])).map(q => (c.iso ? [q.v, top] : [top, q.v]));
            const p = pairs.find(([a, b]) => a >= 3 * b); if (p && whole) { finish("isolate", `Əyilmə ${fmt(p[0] / p[1], 1)} dəfə azaldı: bina yerin sürətli təkanlarını «eşitmir».`); said = true; }
            if (iso > M.ISO_MAX) ctx.toast(`İzolyator ${fmt(iso * 100, 0)} sm sürüşdü: hədd 35 sm-dir.`, {kind: "warn"});
            if (M.isExam(c) && st.seed === M.EXAM.seed && Math.abs(st.pga - M.EXAM.pga) < 0.001 && whole) { said = true; exam(c, top, iso); }
            if (!said) ctx.hint(sim.fallen >= 0 ? "Bina uçdu. Təmir edin və zəif mərtəbəni möhkəmləndirin." : hurt() ? "Zədə var: həddi keçən mərtəbəni möhkəmləndirib təkrarlayın." : "Bina salamat qaldı. Başqa qruntda və ya daha güclü sınayın.");
            sync(); ctx.changed();
        }
        function exam(c, top, iso) {
            const cost = M.costOf(c), id = JSON.stringify([c.braces, c.dampers, c.tmd ? [c.tmdT, c.tmdMu] : 0, c.iso]); if (top >= M.EXAM.limit) { ctx.hint(`Hədd keçildi: ${fmt(top * 100, 2)} %. Ən çox əyilən mərtəbəyə baxın.`); return; }
            if (cost > M.EXAM.budget) { ctx.hint(`Bina dözdü, amma xərc ${cost} min ₼-dir: hədd ${M.EXAM.budget} min ₼.`); return; } if (iso > M.ISO_MAX) return;
            const k = `${st.soil}|${id}`, need = ["rock", "soft"]; if (!st.passes.includes(k)) st.passes.push(k); if (st.passes.length > 40) st.passes.shift();
            const left = need.filter(q => !st.passes.includes(`${q}|${id}`)); if (left.length) ctx.hint(`Bu qruntda dözdü (${fmt(top * 100, 2)} %). İndi eyni binanı yoxlayın: ${left.map(q => M.SOILS[q].label.toLowerCase()).join(", ")}.`); else finish("exam", `Bina hər iki qruntda dözdü, xərc ${cost} min ₼: möhkəmlik lazım olan yerdədir.`);
        }
        function loadExam() { const E = M.EXAM; st.mode = "quake"; st.pga = E.pga; st.seed = E.seed; st.soil = "rock"; change({...M.DEFAULT, floors: E.floors, col: E.col, mass: E.mass, tall: true}, "thud"); spec(); ctx.hint("Büdcə 80 min ₼. Binanı möhkəmləndirib qaya və yumşaq qruntda sınayın."); }
        function answer(txt) {
            const v = Number(txt.replace(",", ".").replace(/\s*s$/, "")); if (!(v > 0)) return inp.message("Rəqəm yazın, məsələn 1,25.", "error");
            if (st.cfg.tmd) return inp.message("Dam kütləsi rəqsi qarışdırır: ölçmə üçün onu çıxarın.", "error"); if (!pulled) return inp.message("Əvvəlcə damı dartıb buraxın və lenti ölçün.", "error");
            const T = M.modes(st.cfg, sim.damage)[0].T, e = Math.abs(v / T - 1); if (e > 0.05) return inp.message(e > 0.4 ? "Uyğun gəlmir: Δt-ni tam rəqslərin sayına bölün." : `Yaxındır, amma xəta ${fmt(e * 100, 0)} %-dir. Daha çox rəqs üzrə ölçün.`, "error");
            inp.message(`Düzdür: hesab T₁ = ${fmt(T, 3)} s verir.`, "ok"); st.known = true; sync(); finish("period", `T₁ = ${fmt(T, 2)} s, yəni məxsusi tezlik ${fmt(1 / T, 2)} Hs-dir. İndi masanı bu tezlikdə silkələyin.`); ctx.changed();
        }

        // ── addım ──────────────────────────────────────────────────────
        function tick() {
            let m = null;
            if (motion) { m = motion.src.at(motion.t); const k = motion.k || 1; ag = m.a * k; x0 = m.x * k; motion.t += M.STEP; } else ag = 0;
            const news = sim.step(ag); clock += M.STEP; roofA = Math.max(roofA, Math.abs(sim.a[st.cfg.floors - 1 + (st.cfg.iso ? 1 : 0)] + ag) / M.G);
            if (Math.round(clock / M.STEP) % 2 === 0) { hist.push([clock, x0 * 100, sim.roof * 100]); if (hist.length > 640) hist.shift(); }
            for (let i = 0; i < st.cfg.floors; i++) { const l = (lamps[i] ??= 0), w = (lamps["w" + i] ??= 0), a = sim.a[i + (st.cfg.iso ? 1 : 0)] + ag, nw = w + (-42 * l - 4.2 * a - 0.9 * w) * M.STEP; lamps["w" + i] = nw; lamps[i] = fx.clamp(l + nw * M.STEP, -1.1, 1.1); }
            if (motion && motion.kind !== "quake") measure();
            for (const q of news) wound(q);
            if (motion && motion.src.dur && motion.t >= motion.src.dur) { if (motion.kind === "quake") endQuake(); else { stop(); const b = curve.reduce((a, q) => (q[1] > a[1] ? q : a), [0, 0]); ctx.hint(b[1] ? `Zirvə ${fmt(b[0], 2)} Hs-dədir, amma süpürmə gecikir: bir az aşağını sinusla yoxlayın.` : MODE_HINT.sine); ctx.changed(); } }
        }
        function measure() {
            const f = motion.kind === "sine" ? st.f : motion.src.f(motion.t), disp = motion.kind === "sine" ? motion.src.disp : Math.min(M.SWEEP.g * M.G, 0.02 * (2 * Math.PI * f) ** 2) / (2 * Math.PI * f) ** 2;
            win.t += M.STEP; win.top = Math.max(win.top, Math.abs(sim.roof));
            if (win.t < (motion.kind === "sine" ? 2 : 1) / f) return;
            gain = win.top / disp; if (motion.kind === "sweep") { curve.push([f, gain]); chart.set("sweep", curve.map((c, i, q) => (i && i < q.length - 1 ? [c[0], (q[i - 1][1] + 2 * c[1] + q[i + 1][1]) / 4] : c))); } else { const near = Math.abs(gain / (win.last || 1e-9) - 1) < 0.025; steady = near && ++win.n >= 2; if (!near) win.n = 0; win.last = gain; if (gain >= 10 && !hurt() && !st.cfg.tmd) finish("resonance", `Rezonans: ${fmt(st.f, 2)} Hs-də dam masadan ${fmt(gain, 1)} dəfə çox yellənir.`); }
            win.t = 0; win.top = 0;
        }
        function wound({i, level}) {
            const y = levels(st.cfg), cx = BX + sway(x0 + sim.floor(i)), cy = (y[i] + y[i + 1]) / 2; stage.shake(4 + level * 3, 0.35); sound(level === 1 ? "crack" : level === 2 ? "bang" : "boom", {volume: 0.7}); ctx.announce(`${i + 1}. mərtəbə: ${DAMAGE[level]}`);
            P.emit({x: cx, y: cy, count: 10 + level * 8, kind: "shard", jitter: 90, jitterY: 18, spread: 6.28, speed: 150, life: 1.6, size: 4 + level, color: level === 1 ? "#cfe6ee" : "#c9b79a", gravity: 900, floor: TOP});
            if (level >= 2) P.emit({x: cx, y: cy, count: 14, kind: "smoke", jitter: 100, jitterY: 20, spread: 3, speed: 50, life: 2, size: 20, grow: 26, color: "rgba(196,180,156,.5)", drag: 1});
            if (level === 3) { fall = {i, k: 0, v: 0, x: Array.from({length: st.cfg.floors + 1}, (_, k) => sway(x0 + sim.floor(k - 1)))}; if (motion?.kind === "quake") endQuake(); else { stop(); ctx.hint("Bina uçdu: rezonansda enerji hər rəqsdə yığılır. Təmir edin."); } }
        }
        stage.on("update", dt => {
            if (!dt) return; const sp = motion?.kind === "sweep" ? 4 : 1;
            if (fall) { fall.v += dt * 6; const was = fall.k; fall.k = Math.min(1, fall.k + fall.v * dt); if (was < 1 && fall.k >= 1) { stage.shake(16, 0.7); const y = levels(st.cfg, fall)[fall.i]; P.emit({x: BX, y, count: 40, kind: "smoke", jitter: 130, jitterY: 10, spread: 5, speed: 120, life: 3, size: 26, grow: 40, color: "rgba(190,176,152,.55)", drag: 1.2}); } x0 *= 1 - Math.min(1, dt * 4); return; }
            if (!motion && !held) x0 *= 1 - Math.min(1, dt * 5);
            if (held) return;
            const live = motion || (freeT < 40 && Math.abs(sim.roof) + Math.abs(sim.v[st.cfg.floors - 1] || 0) * 0.1 > 2e-4);
            if (!live) { acc = 0; return; } if (!motion) { freeT += dt; }
            acc = Math.min(0.12, acc + dt * sp); while (acc >= M.STEP && !fall) { tick(); acc -= M.STEP; }
            if (pulled && !motion && !frozen && clock >= TAPE.span) frozen = {hist: hist.slice(), now: clock};
            const r = Math.max(...sim.peak.map((_, i) => Math.abs(sim.drift(i)))); if (r > 0.0085 && stage.time - creakT > 0.6) { creakT = stage.time; sound("hit", {volume: 0.18, pitch: 0.5}); }
            for (let i = 0; i < st.cfg.floors; i++) heat[i] = (heat[i] || 0) * (1 - dt * 0.5) + (st.cfg.dampers.includes(i) ? Math.min(0.4, Math.abs(sim.drift(i)) * 60) * dt : 0);
        });

        // ── səhnə ──────────────────────────────────────────────────────
        const roofAt = () => { const y = levels(st.cfg).at(-1); return {x: BX + sway(x0 + sim.roof) - HALF - 36, y: y + 6}; };
        const T1 = () => M.modes(st.cfg, sim.damage)[0].T;
        function console_() {
            const sine = st.mode === "sine", sw = st.mode === "sweep", f = motion?.kind === "sweep" ? motion.src.f(motion.t) : M.SWEEP.f0;
            return {
                mode: st.mode, hot, live: !!motion, repair: hurt() || sim.fallen >= 0, go: motion ? "Dayandır" : st.mode === "quake" ? "Zəlzələ ver" : "Silkələ",
                value: sine ? LOG10(st.f, 0.3, 6) : sw ? LOG10(f, M.SWEEP.f0, M.SWEEP.f1) : (st.pga - 0.05) / 0.35, label: sine || sw ? "Tezlik" : "Ən böyük təcil", big: sine ? `${fmt(st.f, 2)} Hs` : sw ? `${fmt(f, 2)} Hs` : `${fmt(st.pga, 2)} g`,
                sub: st.mode === "quake" ? [M.SOILS[st.soil].label, motion ? `${fmt(motion.t, 1)} / 20 s` : `yazı № ${st.seed}`] : [`təcil ${fmt(sine ? st.g : M.SWEEP.g, 3)} g`, gain ? `dam/masa: ${fmt(gain, 1)}` : sw ? "vaxt ×4" : "dam/masa: —"],
            };
        }
        const live = () => frozen || {hist, now: Math.max(TAPE.span, clock)};
        stage.on("background", g => {
            S.hall(g, W, H); S.table(g, fall ? sway(x0) : sway(x0), !!motion);
            const c = st.cfg, xs = fall ? fall.x : Array.from({length: c.floors + 1}, (_, k) => sway(x0 + sim.floor(k - 1))), target = ghost?.slot ?? (hot.startsWith("bay:") ? Number(hot.split(":")[1]) : -1);
            const at = S.building(g, {cfg: c, x: xs, base: sway(x0), dmg: sim.damage, tmd: sway(sim.mass) * 0.5, fall, time: stage.time, hot: target, lamps, heat});
            if (!fall && (!motion || held)) S.handle(g, ...Object.values(roofAt()), stage.time, hot === "roof", held);
            if (held) draw.tag(g, `${fmt(sim.roof * 100, 1)} sm`, at.rx, at.top - (c.tmd ? 62 : 36), {size: 16, bg: "#ffd669", color: "#2b1d00"});
            text(g, `hərəkət ${EX} dəfə böyüdülüb · xərc ${M.costOf(c)} min ₼`, 16, 702);
            B.tray(g, hot, id => id === "floor" ? !canGrow(c) : id === "tmd" ? c.tmd : id === "iso" ? c.iso : false);
            const L = live(); B.tape(g, L.hist, L.now, sel, !!frozen); B.drift(g, sim.peak, sim.peak.map((_, i) => (fall ? 0 : sim.drift(i))), sim.damage); B.desk(g, console_());
            if (hot.startsWith("bay:") && !ghost) { const [, i, side] = hot.split(":"), has = c[side === "b" ? "braces" : "dampers"].includes(+i), y = levels(c); draw.tag(g, `${has ? "Çıxar" : "Qoy"}: ${side === "b" ? "dayaq" : "sönümləyici"}`, BX + (side === "b" ? -56 : 60), (y[+i] + y[+i + 1]) / 2 - 2, {size: 14, bg: "rgba(24,32,39,.92)", color: "#ffe7a1", border: "rgba(255,255,255,.2)"}); }
        });
        function text(g, s, x, y) { g.font = draw.font(13, 700); const w = g.measureText(s).width + 14; g.fillStyle = "rgba(24,32,39,.72)"; draw.roundRect(g, x, y - 15, w, 22, 6); g.fill(); g.textAlign = "left"; g.fillStyle = "#f3ead6"; g.fillText(s, x + 7, y); }
        const inR = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
        const slotAt = p => { if (Math.abs(p.x - BX) > HALF + 60) return -1; const y = levels(st.cfg); for (let i = 0; i < st.cfg.floors; i++) if (p.y <= y[i] && p.y > y[i + 1]) return i; return -1; };
        function what(p) {
            for (const [i, m] of MODES.entries()) if (inR(p, modeBtn(i))) return "mode:" + m[0];
            if (inR(p, GO)) return "go"; if (inR(p, FIX)) return "fix"; if (Math.hypot(p.x - KNOB.x, p.y - KNOB.y) < KNOB.r + 14) return "knob";
            if (p.x > TRAY.x && p.x < TRAY.x + TRAY.w) { const i = Math.floor((p.y - TRAY.y) / TRAY.dy); if (i >= 0 && i < PARTS.length && p.y - TRAY.y - i * TRAY.dy < TRAY.h) return "part:" + PARTS[i][0]; }
            if (inR(p, {x: TAPE.x0, y: TAPE.y + 34, w: TAPE.x1 - TAPE.x0, h: TAPE.h - 40})) return "tape";
            if (fall) return ""; const r = roofAt(); if (!motion && Math.hypot(p.x - r.x, p.y - r.y) < 28) return "roof";
            const c = st.cfg, y = levels(c); if (motion) return "";
            if (c.tmd && Math.abs(p.x - BX) < 100 && p.y < y.at(-1) && p.y > y.at(-1) - 46) return "tmd"; if (c.iso && Math.abs(p.x - BX) < 140 && p.y > y[0] && p.y < TOP + 6) return "iso";
            const s = slotAt(p); return s >= 0 && Math.abs(p.x - BX) < HALF + 12 ? `bay:${s}:${p.x < BX ? "b" : "d"}` : "";
        }
        function turn(v) { if (st.mode === "sine") { st.f = Math.round(0.3 * 20 ** v * 100) / 100; fS.set(st.f); retune(); } else if (st.mode === "quake" && !motion) { st.pga = Math.round((0.05 + v * 0.35) * 100) / 100; pS.set(st.pga); spec(); } }
        stage.add({
            z: 30, get cursor() { return hot === "roof" ? "ew-resize" : hot === "tape" ? "crosshair" : hot.startsWith("part:") ? "grab" : "pointer"; },
            hit(p) { hot = what(p); return hot !== ""; },
            onPointerDown(p) {
                const k = what(p);
                if (k === "roof") { stop(); sim.rest(); held = true; const from = p.x; return {move(q) { pull((q.x - from) / PX / EX); }, up: release}; }
                if (k === "knob") { if (st.mode === "sweep") return null; const mv = q => turn(B.knobValue(q)); return {move: mv, up() { ctx.changed(); }}; }
                if (k === "tape") { if (hist.length < 20 && !frozen) { ctx.hint("Lent boşdur: damı dartıb buraxın və ya masanı silkələyin."); return null; } const F = frozen || {hist: hist.slice(), now: Math.max(TAPE.span, clock)}, tm = q => F.now - TAPE.span + fx.clamp((q.x - TAPE.x0) / (TAPE.x1 - TAPE.x0), 0, 1) * TAPE.span, a = tm(p); return {move(q) { frozen = F; sel = [a, tm(q)]; }, up(q) { if (Math.abs(q.x - p.x) < 5) { sel = null; if (motion) frozen = null; } }}; }
                if (k.startsWith("part:")) { const id = k.slice(5); let far = false; return {move(q) { if (far || Math.hypot(q.x - p.x, q.y - p.y) > 8) { far = true; ghost = {id, x: q.x, y: q.y, slot: id === "brace" || id === "damper" ? slotAt(q) : -1}; } }, up(q) { ghost = null; if (!far) return install(id); if (Math.abs(q.x - BX) > 220 || q.y > TOP + 60) return; const i = slotAt(q); if (id === "brace" || id === "damper") { if (i >= 0) install(id, i); } else if (!((id === "tmd" && st.cfg.tmd) || (id === "iso" && st.cfg.iso))) install(id); }}; }
                return null;
            },
            onClick(p) { const k = what(p); if (k.startsWith("mode:")) setMode(k.slice(5)); else if (k === "go") go(); else if (k === "fix") { if (hurt() || fall) repair(); } else if (k.startsWith("bay:")) { const [, i, s] = k.split(":"); flip(s === "b" ? "braces" : "dampers", +i); } else if (k === "tmd" || k === "iso") change({[k]: false}, "drop"); },
        });
        stage.add({z: 80, draw(g) { if (!ghost) return; g.globalAlpha = 0.92; g.fillStyle = "rgba(255,250,238,.9)"; draw.roundRect(g, ghost.x - 52, ghost.y - 34, 104, 62, 10); g.fill(); S.icon(g, ghost.id, ghost.x, ghost.y); }});
        function setMode(m) { if (motion) stop(); st.mode = m; gain = 0; sound("tick", {volume: 0.5}); sync(); ctx.hint(MODE_HINT[m]); ctx.changed(); }

        // ── panel ──────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "T", label: "Məxsusi period T₁", unit: "s", digits: 2, color: "#b0522f"}, {id: "g", label: "Dam / masa", digits: 1}, {id: "d", label: "Ən böyük əyilmə", unit: "%", digits: 2, color: "#c2372a"}, {id: "a", label: "Damın təcili", unit: "g", digits: 2}, {id: "x", label: "Damın sürüşməsi", unit: "sm", digits: 1}, {id: "c", label: "Xərc", unit: "min ₼", digits: 0}]);
        const Q = ctx.side.section("Period"), q1 = Q.row(); q1.button({label: "Damı dartıb burax", onClick() { if (sim.fallen >= 0) return; stop(); sim.rest(); pull(0.05); release(); }});
        const inp = Q.input({label: "Ölçdüyüm period, s", placeholder: "məsələn 1,25", submitLabel: "Yoxla", onSubmit: answer});
        const Z = ctx.side.section("Silkələmə"), modeC = Z.chips({options: MODES.map(([value, l]) => ({value, label: l})), value: st.mode, onChange: setMode});
        const fS = Z.slider({label: "Tezlik", min: 0.3, max: 6, step: 0.01, value: st.f, unit: "Hs", digits: 2, onInput(v) { st.f = v; retune(); }, onChange: () => ctx.changed()}), gS = Z.slider({label: "Sinusun təcili", min: 0.005, max: 0.3, step: 0.005, value: st.g, unit: "g", digits: 3, onInput(v) { st.g = v; retune(); }, onChange: () => ctx.changed()});
        const soilC = Z.chips({label: "Qrunt", options: Object.entries(M.SOILS).map(([value, q]) => ({value, label: q.label})), value: st.soil, onChange(v) { stop(); st.soil = v; spec(); ctx.changed(); }}), pS = Z.slider({label: "Ən böyük təcil", min: 0.05, max: 0.4, step: 0.01, value: st.pga, unit: "g", digits: 2, onInput(v) { stop(); st.pga = v; spec(); }, onChange: () => ctx.changed()}), sS = Z.slider({label: "Yazının nömrəsi", min: 1, max: 99, step: 1, value: st.seed, digits: 0, onInput(v) { stop(); st.seed = v; }, onChange() { spec(); ctx.changed(); }});
        const zr = Z.row(); zr.button({label: "Silkələ / dayandır", kind: "primary", onClick: go}); zr.button({label: "Jurnala yaz", onClick: log}); zr.button({label: "Təmir et", onClick: repair});
        const C = ctx.side.section("Bina"), nS = C.slider({label: "Mərtəbə sayı", min: 2, max: 7, step: 1, value: st.cfg.floors, digits: 0, onInput: v => change({floors: v}, "thud")}), cS = C.slider({label: "Sütunun tərəfi", min: 35, max: 60, step: 1, value: st.cfg.col, unit: "sm", digits: 0, onInput: v => change({col: v}, "")}), mS = C.slider({label: "Mərtəbənin kütləsi", min: 60, max: 180, step: 5, value: st.cfg.mass, unit: "t", digits: 0, onInput: v => change({mass: v}, "")}), tT = C.toggle({label: "Hündür, açıq birinci mərtəbə (4,5 m)", value: st.cfg.tall, onChange: v => change({tall: v}, "thud")});
        const R = ctx.side.section("Möhkəmləndirmə"), brT = R.chips({label: "Mərtəbə", options: Array.from({length: 7}, (_, i) => ({value: i, label: String(i + 1)})), value: 0, onChange(v) { st.storey = Math.min(v, st.cfg.floors - 1); sync(); }}), bT = R.toggle({label: "Bu mərtəbədə çarpaz dayaq", onChange: () => flip("braces", st.storey)}), dT = R.toggle({label: "Bu mərtəbədə sönümləyici", onChange: () => flip("dampers", st.storey)}), kT = R.toggle({label: "Damda köklənmiş kütlə", onChange: v => change({tmd: v}, "thud")});
        const tS = R.slider({label: "Kütlənin öz periodu", min: 0.2, max: 2, step: 0.01, value: st.cfg.tmdT, unit: "s", digits: 2, onInput: v => change({tmdT: v}, "")}), uS = R.slider({label: "Kütlənin payı", min: 1, max: 5, step: 0.5, value: st.cfg.tmdMu, unit: "%", digits: 1, onInput: v => change({tmdMu: v}, "")}), iT = R.toggle({label: "Təməldə izolyator", onChange: v => change({iso: v}, "thud")}); R.button({label: "Baş sınağın binasını yüklə", onClick: loadExam});
        ctx.side.section("Necə işləyir").note("Hər döşəmə bir kütlə, hər mərtəbənin 6 sütunu bir yaydır: k = 6·12·E·I/h³, E = 25 QPa, çatlamış beton üçün yarısı götürülür. Sönüm 3 %-dir. Hərəkət tənliyi hər 0,005 saniyədə Nyumark üsulu ilə həll olunur. Hədlər (1, 2 və 4 %) FEMA 356 normasının dəmir-beton karkas üçün dəyərləridir. Zədədən sonra mərtəbənin sərtliyi 70, 35 və 5 %-ə düşür. Dayağın burulması, döşəmənin əyilməsi və qruntun özünün çökməsi nəzərə alınmır; zəlzələ yazısı sünidir, qiymətlər şərtidir.");
        const chart = ctx.bottom.chart({title: "Rezonans əyrisi: damın yellənməsi masadan neçə dəfə böyükdür", x: {label: "tezlik, Hs", min: 0, max: 5}, y: {label: "dam / masa", min: 0}, series: [{id: "sweep", color: "#b0522f", label: "süpürmə"}, {id: "dot", color: "#1f6f8b", label: "sinus", type: "dots"}]});
        const sp = ctx.bottom.chart({title: "Zəlzələnin reaksiya spektri: periodu T olan binanın təcili", x: {label: "period T, s", min: 0, max: 3}, y: {label: "təcil, g", min: 0}, series: [{id: "s", color: "#1f6f8b", label: "spektr"}]});
        const table = ctx.bottom.table({columns: ["Bina", "Silkələmə", "Dam / masa", "Əyilmə, %", "Dam, g", "Vəziyyət"], empty: "Hələ ölçmə yoxdur. Masanı silkələyin."}); if (Array.isArray(s0.rows)) table.load(s0.rows);
        const dots = () => chart.set("dot", st.sines.filter(q => M.same(q.cfg, st.cfg)).map(q => [q.f, q.v]));
        const spec1 = {key: "", v: []};
        function spec() { const r = record(); if (spec1.key !== recKey) { spec1.key = recKey; spec1.v = Array.from({length: 46}, (_, i) => { const T = 0.08 + i * 0.065; return [T, M.spectrum(r, T)]; }); } sp.set("s", spec1.v.map(([a, b]) => [a, b * st.pga])); soilC.set(st.soil); pS.set(st.pga); sS.set(st.seed); guides(); }
        function guides() { const T = T1(); chart.guides(st.known ? [{x: 1 / T, color: "#c2372a"}] : []); sp.guides(st.known ? [{x: T, color: "#c2372a"}] : []); }
        function sync() {
            const c = st.cfg; modeC.set(st.mode); nS.set(c.floors); cS.set(c.col); mS.set(c.mass); tT.set(c.tall); brT.set(st.storey); bT.set(c.braces.includes(st.storey)); dT.set(c.dampers.includes(st.storey)); kT.set(c.tmd); iT.set(c.iso); tS.set(c.tmdT); uS.set(c.tmdMu); fS.set(st.f); gS.set(st.g); pS.set(st.pga); sS.set(st.seed); soilC.set(st.soil);
            tS.el.hidden = uS.el.hidden = !c.tmd; fS.el.hidden = gS.el.hidden = st.mode !== "sine"; soilC.el.hidden = pS.el.hidden = sS.el.hidden = st.mode !== "quake"; Tn = T1(); guides(); dots();
        }
        let Tn = 1, seen = 0;
        stage.on("overlay", () => { if (stage.time && Math.abs(stage.time - seen) < 0.08) return; seen = stage.time; read.set("T", st.known ? Tn : "?"); read.set("g", gain || "—"); read.set("d", worst() * 100); read.set("a", roofA); read.set("x", sim.roof * 100); read.set("c", M.costOf(st.cfg)); });
        sync(); spec(); ctx.hint(HELLO);

        return {
            save: () => ({cfg: st.cfg, mode: st.mode, f: st.f, g: st.g, soil: st.soil, pga: st.pga, seed: st.seed, known: st.known, sines: st.sines.map(q => ({...q, v: +q.v.toFixed(3)})), quakes: st.quakes.map(q => ({...q, v: +q.v.toFixed(5)})), passes: st.passes, rows: table.rows()}),
            reset() { Object.assign(st, DEF, {cfg: M.cleanConfig(START), known: false, sines: [], quakes: [], passes: []}); done.clear(); curve = []; chart.clear(); table.clear(); inp.set(""); inp.message(""); rebuild(); sync(); spec(); P.clear(); ctx.hint(HELLO); },
            onPause(p) { if (p) { hum?.stop(); hum = null; } else if (motion && !hum) hum = ctx.sound?.loop("engine", {volume: 0.2, pitch: 0.55}) ?? null; },
            destroy() { stop(); held = false; P.clear(); },
        };
    },
};
