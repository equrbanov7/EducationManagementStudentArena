// Detektiv · «Kilidli otaq». Professorun kabineti: gizli əşyaları tapın, beş fizika tapmacasını həll edin, şifrə qapını açır.
import * as M from "./det_escape_model.js";
import {SPOTS, SYM, createPaint} from "./det_escape_room.js";
import {BACK, HINT, createLive, digitBox} from "./det_escape_live.js";
import {PIV, REC, ROPE, TANK, createBench, filterSpot, notchAt, trayX} from "./det_escape_bench.js";
import {CLK, HANDLE, WATCH, WHEEL, createCase} from "./det_escape_case.js";
import {HINTS, catGaze, hintFor} from "./det_escape_hints.js";

const VIEWS = [{value: "room", label: "Otaq"}, {value: "light", label: "Rəsm və güzgülər"}, {value: "balance", label: "Qollu tərəzi"}, {value: "water", label: "Su silindri"}, {value: "magnet", label: "Labirint"}, {value: "clock", label: "Rəqqaslı saat"}, {value: "door", label: "Qapı"}];
const LEAD = {
    light: "Güzgünün qırmızı ucundan tutub çevirin: şüa rəsmin qarşısındakı dəliyə çatmalıdır.", balance: "Daşı sağ qolun deşiyindən asın. Qol düzələndə momentlər bərabərdir.", water: "Göstəricini yazın, sonra bayquşu suya endirib yenidən yazın.",
    magnet: "Maqniti kürənin altına gətirib labirintlə yavaş aparın.", clock: "Rəqqasın diskini yuxarı-aşağı çəkin. Tempi saniyəölçənlə yoxlayın.", door: "Çarxları işarələrin sırası ilə düzün, sonra dəstəyi basın.", room: "",
};
const THING = {drawer: "filters", book: "weights", globe: "magnet"};

export default {
    id: "det_escape",
    title: "Kilidli otaq",
    goal: "Professorun kabinetində gizli əşyaları tapın, işıq, moment, sıxlıq, maqnit və rəqqas tapmacalarını ölçmə ilə həll edib qapının şifrəsini qurun.",
    width: 1200, height: 720,
    tasks: [
        {id: "light", text: "Şüanı üç güzgü ilə rəsmə çatdırın, yazıya uyğun rəngli şüşəni qoyub gizli rəqəmi oxuyun və yazın"},
        {id: "balance", text: "Qolu tarazlayın, momentlərin bərabərliyindən qutunun kütləsini tapıb rəqəmini yazın"},
        {id: "water", text: "Fiquru havada və tam suda çəkin, sıxlığına görə metalı tanıyıb onun rəqəmini yazın"},
        {id: "magnet", text: "Gizli maqniti tapın və polad kürəni labirintdən keçirib saatın açarını çıxarın"},
        {id: "clock", text: "Rəqqasın uzunluğunu lövhədəki tempə uyğunlaşdırın, açılan pəncərədəki rəqəmi yazın"},
        {id: "door", text: "Dörd rəqəmi qapıdakı işarələrin sırası ilə düzüb qapını açın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, fmt} = kit, P = createPaint(kit), L = createLive(kit, P), B = createBench(kit, P, L), K = createCase(kit, P, L, B), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const obj = v => (v && typeof v === "object" ? v : {}), num = (v, a, b, d) => (Number.isFinite(v) ? M.clamp(v, a, b) : d), play = (n, o) => ctx.sound?.play(n, o), newSeed = () => 1 + Math.floor(Math.random() * 99998);
        const base = P.bake(1200, 720, P.staticRoom), sparks = fx.createParticles({z: 60}), timers = [];
        const S = {t: 0, flash: 0, spin: 0, catLook: 1, hot: "", grab: null, mini: null, anim: {drawer: 0, book: 0, bookItem: 1, globe: 0, globeItem: 1, cat: 0, clockOpen: false, box: 0, hatch: 0, open: 0, handle: 0}, view: "room", k: 1};
        let room, busy = false, alive = true;

        // ── vəziyyət ──────────────────────────────────────────────────────
        function fresh(src = {}) {
            const f = obj(src.found), s = obj(src.solved), h = obj(src.hints), z = obj(src.salts);
            S.seed = Math.round(num(src.seed, 1, 99999, newSeed())); S.salts = Object.fromEntries(M.PUZZLES.map(k => [k, Math.round(num(z[k], 0, 999, 0))])); S.room = room = M.makeRoom(S.seed, S.salts); S.order = room.order;
            S.found = {filters: f.filters === true, weights: f.weights === true, magnet: f.magnet === true, key: f.key === true && f.magnet === true}; S.solved = Object.fromEntries(M.PUZZLES.map(k => [k, s[k] === true])); S.solved.clock = S.solved.clock && S.found.key; S.digits = Object.fromEntries(M.PUZZLES.map(k => [k, room[k].digit]));
            S.hints = Object.fromEntries(VIEWS.map(v => [v.value, Math.round(num(h[v.value], 0, HINTS, 0))])); S.wrong = {}; S.proof = Object.fromEntries(M.PUZZLES.map(k => [k, S.solved[k]]));
            const ang = Array.isArray(src.angles) ? src.angles : []; room.light.mirrors.forEach((m, i) => { m.a = num(ang[i], 0, 180, m.a); }); S.filter = S.found.filters && M.FILTERS[src.filter] ? src.filter : "none";
            const pg = Array.isArray(src.pegs) ? src.pegs : []; S.pegs = M.WEIGHTS.map((_, i) => (S.found.weights ? Math.round(num(pg[i], 0, M.NOTCHES, 0)) : 0)); S.tilt = 0; S.tv = 0; S.sway = 0;
            const rc = obj(src.recs); S.recs = {air: num(rc.air, 0, 30, null), wet: num(rc.wet, 0, 30, null)}; S.dropCm = num(src.dropCm, -4.5, 9, -4.5); S.ripple = 0; S.show = 0;
            S.maze = M.makeMaze(room.magnet.maze); const at = S.found.key ? M.mazeGoal() : M.mazeStart(); S.ball = {...at, vx: 0, vy: 0, knock: 0}; S.mag = {x: at.x - 6, y: at.y + (S.found.key ? 0 : 60)}; S.F = 0;
            S.L = num(src.L, ...M.LLIM, M.lengthFor(room.clock.beats) > 0.6 ? 0.3 : 0.95); S.pend = {ph: 0, a: 0}; S.watch = {on: false, armed: false, t: 0, n: 0}; S.streak = S.solved.clock ? 6 : 0; S.hands = 1.9;
            S.wheels = [0, 0, 0, 0].map((_, i) => Math.round(num((Array.isArray(src.wheels) ? src.wheels : [])[i], 0, 9, 0))); S.roll = S.wheels.slice(); S.opened = src.opened === true && M.PUZZLES.every(k => S.solved[k]);
            Object.assign(S.anim, {drawer: S.found.filters ? 1 : 0, book: S.found.weights ? 1 : 0, bookItem: S.found.weights ? 0 : 1, globe: S.found.magnet ? 1 : 0, globeItem: S.found.magnet ? 0 : 1, clockOpen: S.found.key, box: S.found.key ? 1 : 0, hatch: S.solved.clock ? 1 : 0, open: S.opened ? 1 : 0, handle: 0, cat: 0});
            S.lit = false; retrace(); S.ws = M.waterState(room.water, M.depthFor(room.water, S.dropCm)); S.show = S.ws.force; S.tilt = tiltGoal();
        }
        function regen(k) {
            S.salts[k]++; const n = M.makeRoom(S.seed, S.salts); room[k] = n[k]; room.code = n.code; S.digits[k] = n[k].digit; S.proof[k] = false; S.wrong[k] = 0; S.hints[k] = 0;
            if (k === "light") { S.lit = false; S.filter = "none"; retrace(); } else if (k === "balance") S.pegs = [0, 0, 0]; else if (k === "water") { S.recs = {air: null, wet: null}; S.dropCm = -4.5; S.ws = M.waterState(room.water, 0); } else { S.streak = 0; S.anim.hatch = 0; }
            syncPanel();
        }
        const tiltGoal = () => (S.found.weights || S.pegs.some(Boolean) ? M.beamAngle(M.torques(room.balance, S.pegs).net) : -0.21);
        function retrace() {
            S.trace = M.traceBeam(room.light.mirrors, room.light.blocks); const ok = S.trace.ok;
            if (ok && !S.lit) { play("ding", {volume: 0.5}); journal("İşıq", "düşmə bucaqları", S.trace.hits.map(h => fmt(h.inc, 0) + "°").join(", "), "şüa rəsmə çatdı"); } S.lit = ok; if (ok && S.filter === room.light.key) S.proof.light = true;
            S.mini = B.painting(room.light, S.filter, true);
        }
        const table0 = {fn: null}; function journal(...cells) { table0.fn?.(cells); }

        // ── keçidlər, tapıntılar, ipucu ───────────────────────────────────
        function go(v) {
            if (v === S.view) return; if (v === "clock" && !S.found.key) { ctx.toast("Saatın qapısı kilidlidir: açar lazımdır.", {kind: "warn"}); play("clink", {pitch: 0.7}); chip.set(S.view); return; }
            const from = v === "room" ? S.view : v, s = SPOTS.find(q => q.id === from); S.cx = s ? s.x + s.w / 2 : 600; S.cy = s ? s.y + s.h / 2 : 360; S.view = v; S.k = 0; stage.tween(S, {k: 1}, 0.42, fx.ease.outCubic); S.grab = null; S.level = S.hints[v]; play(v === "room" ? "whoosh" : "click", {volume: 0.4});
            if (v === "clock" && !S.anim.clockOpen) { S.anim.clockOpen = true; play("clink"); }
            ctx.hint(lead(v)); chip.set(v); syncPanel(); ctx.changed();
        }
        function lead(v) { if (v === "light" && !S.found.filters) return "Rəngli şüşələrin yuvası boşdur: onlar otaqda gizlədilib. Şüanı isə indidən yönəldə bilərsiniz."; if (v === "balance" && !S.found.weights) return "Tərəzinin daşları yoxdur. Onlar otaqda, bir əşyanın arxasında gizlədilib."; if (v === "magnet" && !S.found.magnet) return "Kürə poladdır. Maqniti otaqda axtarın."; if (v === "room") return room && M.PUZZLES.every(k => S.solved[k]) && !S.opened ? "Dörd rəqəm hazırdır. Qapıya keçin." : ""; return LEAD[v]; }
        function search(id) {
            const item = THING[id];
            if (id === "cat") { S.anim.cat = 1; S.catUntil = S.t + 4; meow(); ctx.hint(catGaze(S.found)); return; }
            if (id === "window") { S.flash = 1; timers.push(window.setTimeout(() => play("boom", {volume: 0.25, pitch: 0.6}), 500)); return; }
            if (!item) return go(id); if (S.found[item]) { play("thud", {volume: 0.3}); return; }
            S.found[item] = true; play(id === "drawer" ? "whoosh" : "thud", {volume: 0.6}); stage.tween(S.anim, {[id]: 1}, 0.8, fx.ease.outBack);
            const s = SPOTS.find(q => q.id === id); timers.push(window.setTimeout(() => { if (!alive) return; sparks.emit({x: s.x + s.w / 2, y: s.y + s.h / 2, count: 26, kind: "dot", speed: 130, spread: 6.28, life: 1.1, size: 3, color: "#ffe09a", gravity: 120, drag: 1.5}); play("ding"); if (id === "book") stage.tween(S.anim, {bookItem: 0}, 0.6); if (id === "globe") stage.tween(S.anim, {globeItem: 0}, 0.9); }, 650));
            ctx.toast({filters: "Siyirmədə üç rəngli şüşə tapdınız.", weights: "Kitabın arxasında 50, 100 və 200 qramlıq daşlar var imiş.", magnet: "Qlobusun içindən maqnit çıxdı."}[item], {kind: "ok"}); ctx.hint(lead("room")); syncPanel(); ctx.changed();
        }
        const meow = () => ctx.sound?.custom?.((ac, out) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = "triangle"; o.frequency.setValueAtTime(520, t); o.frequency.linearRampToValueAtTime(860, t + 0.18); o.frequency.linearRampToValueAtTime(430, t + 0.55); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.25, t + 0.08); g.gain.linearRampToValueAtTime(0.0001, t + 0.6); o.connect(g).connect(out); o.start(t); o.stop(t + 0.65); return {nodes: []}; }, {volume: 0.5});
        function askHint() { const v = S.view; S.hints[v] = Math.min(HINTS, S.hints[v] + 1); S.level = S.hints[v]; const s = hintFor(v, S.level, S, fmt); ctx.hint(`İpucu ${S.level}/3. ${s}`); ctx.announce(s); play("tick"); syncPanel(); ctx.changed(); }
        function answer(d) {
            const k = S.view; if (!(k in S.digits) || S.solved[k]) return; const j = M.judge(room, k, d, S.proof[k]);
            if (j === "early") { play("error", {volume: 0.5}); return ctx.toast({light: "Rəqəm hələ görünməyib: şüanı rəsmə çatdırın və yazıdakı daşın rəngini seçin.", balance: "Əvvəl qolu tarazlayın: kütlə yalnız tarazlıqda hesablanır.", water: "Əvvəl iki göstərici yazın: havada və tam suda.", clock: "Pəncərə bağlıdır: əvvəl rəqqası lövhədəki tempə gətirin."}[k], {kind: "warn"}); }
            if (j === "wrong") { S.wrong[k] = (S.wrong[k] || 0) + 1; play("error"); stage.shake(5, 0.3); if (S.wrong[k] >= 2) { regen(k); ctx.toast("İki səhv cavab: qiymətlər dəyişdi. Yenidən ölçün.", {kind: "warn"}); } else ctx.toast("Bu rəqəm ölçmənizə uyğun gəlmir. Hesabı bir də yoxlayın.", {kind: "warn"}); return; }
            S.solved[k] = true; play("ding"); sparks.emit({x: 560, y: 660, count: 40, kind: "spark", speed: 300, spread: 2.4, life: 0.9, size: 3, color: "#ffd76f", gravity: 500});
            const why = {light: `${M.FILTERS[room.light.key].label} işıqda oxundu`, balance: `qutu ${room.balance.mass} q`, water: M.METALS.find(m => m.id === room.water.metal).name, clock: `${room.clock.beats} tıqqıltı/dəq`}[k]; journal(SYM[k], "tapılan rəqəm", String(d), why);
            if (k === "light") ctx.complete?.("light"); else if (k === "balance") ctx.complete?.("balance"); else if (k === "water") ctx.complete?.("water"); else ctx.complete?.("clock");
            if (M.PUZZLES.every(q => S.solved[q])) ctx.hint("Dörd rəqəm hazırdır. Qapıya keçib onları işarələrin sırası ilə düzün."); syncPanel(); ctx.changed();
        }
        function record() {
            const f = Math.round(S.ws.force * 100) / 100, p = S.ws.part; if (Math.abs(S.show - S.ws.force) > 0.006 * Math.max(1, S.ws.air)) return ctx.toast("Əqrəb hələ tərpənir, bir an gözləyin.", {kind: "warn"});
            if (p === 0) S.recs.air = f; else if (p === 1) S.recs.wet = f; else ctx.toast("Fiqur yarımçıq batıb. Sıxlıq üçün onu tam suya salın.", {kind: "warn"}); if (S.recs.air != null && S.recs.wet != null) S.proof.water = true;
            play("click"); journal("Su", p === 0 ? "havada çəki" : p === 1 ? "tam suda çəki" : `batma ${fmt(p * 100, 0)} %`, `${fmt(f, 2)} N`, `səviyyə ${fmt(S.ws.level, 0)} ml`); chartW.add("pts", p * M.FIG_H, f, 60); syncPanel(); ctx.changed();
        }
        function toggleWatch() {
            const w = S.watch; if (w.on) { w.on = false; if (w.n >= 8) { const T = 2 * w.last / w.n; w.t = w.last; journal("Rəqqas", `L = ${fmt(S.L * 100, 1)} sm, ${w.n} tıqqıltı`, `${fmt(w.last, 2)} s`, `T = ${fmt(T, 2)} s`); chartT.add("pts", S.L * 100, T, 60); ctx.changed(); } else ctx.toast("Dəqiq olsun deyə ən azı 8 tıqqıltı sayın.", {kind: "warn"}); } else S.watch = {on: true, armed: false, t: 0, n: 0, last: 0}; play("click");
        }
        function tryDoor() {
            if (S.opened || busy) return; busy = true; const pr = stage.tween(S.anim, {handle: 1}, 0.28); const digits = S.wheels.map(v => ((v % 10) + 10) % 10), all = M.PUZZLES.every(k => S.solved[k]), ok = all && digits.every((d, i) => d === room.code[i]);
            pr.then(() => { if (!alive) return; busy = false; if (!ok) { stage.tween(S.anim, {handle: 0}, 0.4, fx.ease.outBack); S.rattleT = 0.4; play("hit"); ctx.toast(all ? "Qapı tərpənmədi. Sıranı kilidin üstündəki işarələrlə tutuşdurun." : "Kilid dörd sübut olunmuş rəqəm gözləyir. Dəftərçədə sual işarəsi qalıb.", {kind: "warn"}); return; }
                S.opened = true; play("thud"); play("clink", {delay: 0.15}); ctx.hint(""); stage.tween(S.anim, {open: 1}, 2.4, fx.ease.inOutCubic); [0, 4, 7, 12, 16].forEach((n, i) => play("ding", {pitch: 0.6 * 2 ** (n / 12), delay: 0.5 + i * 0.16, volume: 0.6})); S.dust = 3.2; journal("Qapı", "şifrə", room.code.join(" "), "qapı açıldı"); ctx.complete?.("door"); syncPanel(); ctx.changed(); });
        }

        // ── göstərici: hər baxışın tutulan yerləri ────────────────────────
        const near = (p, q, r) => Math.hypot(p.x - q.x, p.y - q.y) <= r, inBox = (p, b, m = 0) => p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m, tap = fn => () => ({up: fn});
        function weightAt(i) { if (!S.pegs[i]) return {x: trayX(i), y: 555}; const q = notchAt(S.pegs[i], 1, S.tilt), over = M.WEIGHTS.slice(0, i).filter((_, j) => S.pegs[j] === S.pegs[i]).length; return {x: q.x, y: q.y + ROPE + over * 74 - 24}; }
        function target(p) {
            if (S.k < 0.9) return null; const v = S.view;
            if (v === "room") { const s = SPOTS.find(q => inBox(p, q, 3)); if (s) return {id: s.id, down: tap(() => search(s.id))}; return inBox(p, {x: 50, y: 100, w: 160, h: 230}) ? {id: "window", down: tap(() => search("window"))} : null; }
            if (inBox(p, BACK, 3)) return {id: "back", down: tap(() => go("room"))}; if (inBox(p, HINT, 3)) return {id: "hint", down: tap(askHint)};
            if (v in S.digits && !S.solved[v]) for (let d = 0; d < 10; d++) if (inBox(p, digitBox(d), 2)) return {id: "d" + d, down: tap(() => answer(d))};
            if (v === "light") { for (const k of Object.keys(M.FILTERS)) if (near(p, filterSpot(k), 36) && (k === "none" || S.found.filters)) return {id: "f" + k, down: tap(() => setFilter(k))}; const i = room.light.mirrors.findIndex(m => near(p, m, 64)); if (i >= 0) return {id: "m" + i, cursor: "grab", down: q => turn(i, q)}; }
            if (v === "balance" && S.found.weights) { const i = [2, 1, 0].find(j => near(p, weightAt(j), 38)); if (i != null) return {id: "w" + i, cursor: "grab", down: q => lift(i, q)}; }
            if (v === "water") { if (inBox(p, REC, 3)) return {id: "rec", down: tap(record)}; const y = bottomY(); if (Math.abs(p.x - TANK.x) < 52 && p.y > y - 134 && p.y < y + 12) return {id: "owl", cursor: "ns-resize", down: q => { const o = q.y - y; S.grab = "owl"; return {move(r) { setDrop((r.y - o - TANK.surf) / TANK.s); }, up() { S.grab = null; ctx.changed(); }}; }}; }
            if (v === "magnet" && S.found.magnet && !S.found.key && near(p, S.mag, 46)) return {id: "mag", cursor: "grab", down: q => { const ox = S.mag.x - q.x, oy = S.mag.y - q.y; S.grab = "mag"; return {move(r) { setMag(r.x + ox, r.y + oy); }, up() { S.grab = null; }}; }};
            if (v === "clock") { const y = CLK.y + S.L * CLK.s; if (Math.abs(p.x - CLK.x) < 92 && Math.abs(p.y - y) < 46) return {id: "bob", cursor: "ns-resize", down: q => { const o = q.y - y; S.grab = "bob"; return {move(r) { setL((r.y - o - CLK.y) / CLK.s); }, up() { S.grab = null; ctx.changed(); }}; }}; if (near(p, WATCH, WATCH.r + 14)) return {id: "watch", down: tap(toggleWatch)}; }
            if (v === "door" && !S.opened) { for (let i = 0; i < 4; i++) { const w = WHEEL(i); if (inBox(p, w, 4)) return {id: "w" + i, cursor: "ns-resize", down: q => { const v0 = S.wheels[i]; let moved = false; return {move(r) { const n = v0 - Math.round((r.y - q.y) / 50); if (Math.abs(r.y - q.y) > 12) moved = true; if (moved && n !== S.wheels[i]) setWheel(i, n); }, up(r) { if (!moved) setWheel(i, v0 + (r.y < w.y + w.h / 2 ? -1 : 1)); }}; }}; } if (inBox(p, {x: HANDLE.x - 96, y: HANDLE.y - 44, w: 130, h: 88})) return {id: "handle", down: tap(tryDoor)}; }
            return null;
        }
        const bottomY = () => TANK.surf + S.dropCm * TANK.s;
        function turn(i, q) { const m = room.light.mirrors[i], a0 = Math.atan2(q.y - m.y, q.x - m.x), m0 = m.a; S.grab = i; return {move(r) { if (near(r, m, 8)) return; setAngle(i, m0 + (Math.atan2(r.y - m.y, r.x - m.x) - a0) * 180 / Math.PI); }, up() { S.grab = null; ctx.changed(); }}; }
        function setAngle(i, a) { room.light.mirrors[i].a = Math.round((((a % 180) + 180) % 180) * 4) / 4; c.ang[i].set(room.light.mirrors[i].a); retrace(); syncRead(); }
        function setFilter(k) { if (k !== "none" && !S.found.filters) { c.filter.set("none"); return ctx.toast("Rəngli şüşələri əvvəlcə otaqda tapın.", {kind: "warn"}); } S.filter = k; c.filter.set(k); play("clink", {pitch: 1.2}); retrace(); syncRead(); ctx.changed(); }
        function lift(i, q) { S.grab = i; S.gx = q.x; S.gy = q.y; S.drop = 0; S.pegs[i] = 0; return {move(r) { S.gx = r.x; S.gy = r.y; S.drop = 0; if (r.y < 470 && r.x > PIV.x) { const n = Math.round(((r.x - PIV.x) * Math.cos(S.tilt)) / 46); if (n >= 1 && n <= M.NOTCHES && r.x - PIV.x < 410) S.drop = n; } }, up() { const n = S.drop; S.grab = null; S.drop = 0; setPeg(i, n); }}; }
        function setPeg(i, n) { if (!S.found.weights) { c.peg[i].set(0); return ctx.toast("Daşlar hələ tapılmayıb.", {kind: "warn"}); } S.pegs[i] = n; c.peg[i].set(n); play(n ? "clink" : "thud", {volume: 0.5, pitch: 1 - i * 0.12}); S.still = 0; syncRead(); ctx.changed(); }
        function setDrop(v) { const was = S.ws.part; S.dropCm = Math.round(M.clamp(v, -4.5, 9) * 20) / 20; S.ws = M.waterState(room.water, M.depthFor(room.water, S.dropCm)); c.drop.set(S.dropCm); if (Math.abs(S.ws.part - was) > 0.001) S.ripple = 1; if (was === 0 && S.ws.part > 0) { play("drop"); sparks.emit({x: TANK.x, y: TANK.surf, count: 12, kind: "drop", speed: 130, spread: 1.4, life: 0.5, size: 3, color: "#a7dcf0", gravity: 600}); } chartW.add("line", S.ws.part * M.FIG_H, S.ws.force, 400); syncRead(); }
        function setMag(x, y) { if (!S.found.magnet) return ctx.toast("Maqnit hələ tapılmayıb.", {kind: "warn"}); S.mag.x = M.clamp(x, M.MAZE.x + 14, M.MAZE.x + 7 * M.MAZE.cell - 14); S.mag.y = M.clamp(y, M.MAZE.y + 14, M.MAZE.y + 4 * M.MAZE.cell - 14); c.mx.set((S.mag.x - M.MAZE.x) / M.MAZE.cell * 5); c.my.set((S.mag.y - M.MAZE.y) / M.MAZE.cell * 5); }
        function setL(v) { S.L = Math.round(M.clamp(v, ...M.LLIM) * 1000) / 1000; S.streak = S.solved.clock ? 6 : 0; c.L.set(S.L * 100); if (S.watch.on) { S.watch = {on: false, armed: false, t: 0, n: 0}; } syncRead(); }
        function setWheel(i, n) { S.wheels[i] = n; c.w[i].set(((n % 10) + 10) % 10); play("tick", {pitch: 0.8}); ctx.changed(); }
        const pad = stage.add({x: 0, y: 0, z: 10, cursor: "pointer", hit(p) { const q = target(p); this.cursor = q?.cursor || "pointer"; return !!q; }, onPointerDown(p) { const q = target(p); S.hot = q?.id || ""; return q?.down(p); }}); stage.add(sparks);

        // ── zaman ─────────────────────────────────────────────────────────
        stage.on("update", dt => {
            const p = stage.pointer; S.hot = S.grab == null && p.inside ? target(p)?.id || "" : S.hot; if (!dt) return; S.t += dt; S.spin += dt * (S.hot === "globe" ? 0.8 : 0.06); S.flash = Math.max(0, S.flash - dt * 2.2); if (S.catUntil && S.t > S.catUntil) { S.catUntil = 0; stage.tween(S.anim, {cat: 0}, 0.5); }
            S.ripple = Math.max(0, S.ripple - dt); S.show += (S.ws.force - S.show) * Math.min(1, dt * 7); for (let i = 0; i < 4; i++) S.roll[i] += (S.wheels[i] - S.roll[i]) * Math.min(1, dt * 12);
            const goal = tiltGoal(); S.tv += ((goal - S.tilt) * 26 - S.tv * 3.1) * dt; S.tilt += S.tv * dt; S.sway = -S.tv * 2; const even = S.found.weights && S.grab == null && M.balanced(room.balance, S.pegs); S.still = even && Math.abs(S.tilt) < 0.004 && Math.abs(S.tv) < 0.01 ? (S.still || 0) + dt : 0; S.level0 = even && Math.abs(S.tilt) < 0.012;
            if (S.still > 0.4 && !S.proof.balance) { S.proof.balance = true; play("ding"); journal("Tərəzi", "tarazlıqda daşlar", S.pegs.map((n, i) => (n ? `${M.WEIGHTS[i]} q → ${n}` : "")).filter(Boolean).join("; "), `qutu ${M.nth(room.balance.arm)} deşikdə`); ctx.hint("Qol tarazlandı. İndi qutunun kütləsini hesablayın: rəqəm neçə yüz qram olduğunu göstərir."); syncPanel(); ctx.changed(); }
            if (S.view === "magnet" && S.found.magnet && !S.found.key) { S.ball.knock = 0; M.stepBall(S.ball, S.mag, S.maze, dt); S.F = M.pull(Math.hypot(S.mag.x - S.ball.x, S.mag.y - S.ball.y)); if (S.ball.knock > 120) play("tick", {volume: Math.min(1, S.ball.knock / 500), pitch: 1.6}); if (M.atGoal(S.ball)) freeKey(); }
            if (S.view === "clock") { S.pend.ph += Math.PI * 2 / M.periodOf(S.L) * dt; const n = Math.floor(S.pend.ph / Math.PI); if (n !== S.pend.n) { S.pend.n = n; tick(n); } S.pend.a = Math.sin(S.pend.ph) * 0.105; const w = S.watch; if (w.on && w.armed) w.t += dt; }
            if (S.dust > 0) { S.dust -= dt; sparks.emit({x: 600, y: 200, count: 3, kind: "dot", speed: 160, spread: 6.28, jitter: 150, jitterY: 130, life: 2.2, size: 3, color: "#ffe6a6", gravity: 40, drag: 0.8}); } readTick(dt);
        });
        function tick(n) {
            play("tick", {pitch: n % 2 ? 0.62 : 0.8, volume: 0.9}); S.hands += 0.012; const w = S.watch; if (w.on) { if (!w.armed) { w.armed = true; w.t = 0; } else { w.n++; w.last = w.t; } }
            if (S.solved.clock || S.proof.clock || S.grab) return; if (M.clockOk(room.clock, S.L)) { S.streak++; if (S.streak >= 6) { S.proof.clock = true; stage.tween(S.anim, {hatch: 1}, 1, fx.ease.outBack); play("ding"); [0, 1].forEach(i => play("pop", {pitch: i ? 0.8 : 1.1, delay: 0.5 + i * 0.3})); ctx.hint("Tempi tutdunuz, pəncərə açıldı. Rəqəmi aşağıda yazın."); syncPanel(); ctx.changed(); } } else S.streak = 0;
        }
        function freeKey() { S.found.key = true; const q = M.mazeGoal(); stage.tween(S.ball, {x: q.x, y: q.y}, 0.2); play("hit"); play("ding", {delay: 0.35}); stage.tween(S.anim, {box: 1}, 1, fx.ease.outBack); sparks.emit({x: 600, y: 580, count: 40, kind: "spark", speed: 260, spread: 2.6, life: 0.9, size: 3, color: "#ffd76f", gravity: 420}); journal("Maqnit", "kürə yuvada", "—", "saatın açarı tapıldı"); ctx.complete?.("magnet"); ctx.hint("Açar sizdədir: rəqqaslı saata baxın."); syncPanel(); ctx.changed(); }

        // ── çəkiliş ───────────────────────────────────────────────────────
        function drawRoom(g) {
            g.drawImage(base, 0, 0, 1200, 720); L.room(g, S); const busySpots = SPOTS.filter(s => (s.id in S.digits ? !S.solved[s.id] : s.id === "magnet" ? !S.found.key : s.id === "door")), beat = Math.floor(S.t / 1.6) % (busySpots.length + 1), f = busySpots[beat], hot = SPOTS.find(s => s.id === S.hot);
            if (f && f !== hot && S.view === "room") L.spot(g, f, 0.45 * Math.sin((S.t / 1.6 % 1) * Math.PI)); if (hot && S.view === "room") L.spot(g, hot, 1, hot.label); L.inventory(g, S);
        }
        stage.on("background", g => {
            if (S.view === "room" || S.k < 1) drawRoom(g); const back = S.view === "room", v = back ? S.last : S.view, k = back ? 1 - S.k : S.k; if (!back) S.last = S.view; if (!v || k <= 0.01) return;
            g.save(); g.globalAlpha = k; const s = 0.55 + 0.45 * k; g.translate((1 - k) * (S.cx ?? 600) * 0.45, (1 - k) * (S.cy ?? 360) * 0.45); g.scale(s, s); S.bottom = bottomY(); S.hintSum = Object.values(S.hints).reduce((a, b) => a + b, 0); const keep = S.view; S.view = v;
            if (v === "light") B.light(g, S); else if (v === "balance") B.balance(g, S); else if (v === "water") B.water(g, {...S, bottom: S.bottom}); else if (v === "magnet") K.magnet(g, S); else if (v === "clock") K.clock(g, S); else K.door(g, S); L.tools(g, S); S.view = keep; g.restore();
        });

        // ── panel ─────────────────────────────────────────────────────────
        const c = {ang: [], peg: [], w: []}, end = {onChange: () => ctx.changed()}, sec = {}, top = ctx.side.section("Ölçmələr");
        const read = top.readouts([{id: "code", label: "Tapılan rəqəmlər", color: "#b45309"}, {id: "hints", label: "Alınan ipucu", color: "#475569"}]), R = {};
        const group = (k, items) => { R[k] = top.readouts(items); };
        group("light", [{id: "a", label: "Düşmə bucaqları", wide: true}, {id: "b", label: "Şüa rəsmə", wide: true}]); group("balance", [{id: "a", label: "Sağ moment", unit: "N·m"}, {id: "b", label: "Qolun meyli"}]); group("water", [{id: "a", label: "Göstərici", unit: "N", digits: 2}, {id: "b", label: "Su səviyyəsi", unit: "ml", digits: 0}, {id: "c", label: "Batan həcm", unit: "sm³", digits: 0}]); group("magnet", [{id: "a", label: "Maqnitin qüvvəsi", unit: "mN", digits: 0}, {id: "b", label: "Kürə"}]); group("clock", [{id: "a", label: "Uzunluq L", unit: "sm", digits: 1}, {id: "b", label: "Saniyəölçən"}]); group("door", [{id: "a", label: "Çarxlarda", wide: true}]);
        const chip = ctx.side.section("Hara baxaq?").chips({options: VIEWS, value: "room", onChange: go});
        const box = (k, title) => (sec[k] = ctx.side.section(title));
        const rm = box("room", "Otaqda axtarış"); for (const [id, label] of [["drawer", "Masanın siyirməsi"], ["book", "Rəfdəki kitablar"], ["globe", "Qlobus"], ["cat", "Kreslodakı pişik"]]) rm.button({label, onClick: () => { if (S.view !== "room") go("room"); search(id); }});
        const li = box("light", "Güzgülər"); [0, 1, 2].forEach(i => { c.ang[i] = li.slider({label: `${M.nth(i + 1)} güzgünün bucağı`, min: 0, max: 180, step: 0.25, value: 0, unit: "°", digits: 1, onInput: v => { room.light.mirrors[i].a = v; retrace(); syncRead(); }, ...end}); }); c.filter = li.chips({label: "Şüanın qarşısındakı şüşə", options: Object.entries(M.FILTERS).map(([value, f]) => ({value, label: f.label, color: f.color})), value: "none", onChange: setFilter});
        const ba = box("balance", "Sağ qoldakı daşlar"); M.WEIGHTS.forEach((m, i) => { c.peg[i] = ba.slider({label: `${m} q daşının deşiyi`, min: 0, max: M.NOTCHES, step: 1, value: 0, format: v => (v ? `${M.nth(v)}` : "asılmayıb"), onChange: v => setPeg(i, v)}); });
        const wa = box("water", "Fiqur və dinamometr"); c.drop = wa.slider({label: "Fiqurun dibi su səthindən", min: -4.5, max: 9, step: 0.05, value: -4.5, format: v => (v < 0 ? `${fmt(-v, 1)} sm yuxarı` : `${fmt(v, 1)} sm aşağı`), onInput: setDrop, ...end}); wa.button({label: "Göstəricini yaz", kind: "primary", onClick: record});
        const ma = box("magnet", "Maqnit"); c.mx = ma.slider({label: "Sağa və sola", min: 0, max: 35, step: 0.1, value: 0, unit: "sm", digits: 1, onInput: v => setMag(M.MAZE.x + v / 5 * M.MAZE.cell, S.mag.y)}); c.my = ma.slider({label: "Aşağı və yuxarı", min: 0, max: 20, step: 0.1, value: 0, unit: "sm", digits: 1, onInput: v => setMag(S.mag.x, M.MAZE.y + v / 5 * M.MAZE.cell)});
        const cl = box("clock", "Rəqqas"); c.L = cl.slider({label: "Rəqqasın uzunluğu L", min: M.LLIM[0] * 100, max: M.LLIM[1] * 100, step: 0.1, value: 50, unit: "sm", digits: 1, onInput: v => setL(v / 100), ...end}); cl.button({label: "Saniyəölçən: başla və ya dayandır", onClick: toggleWatch});
        const dr = box("door", "Şifrə çarxları"); [0, 1, 2, 3].forEach(i => { c.w[i] = dr.slider({label: `${M.nth(i + 1)} çarx`, min: 0, max: 9, step: 1, value: 0, digits: 0, onInput: v => setWheel(i, v)}); }); dr.button({label: "Dəstəyi bas", kind: "primary", onClick: tryDoor});
        const an = ctx.side.section("Cavab və ipucu"); c.ans = an.input({label: "Bu tapmacanın rəqəmi", placeholder: "0–9", maxLength: 1, submitLabel: "Yaz", onSubmit: v => { if (/^\d$/.test(v)) { answer(Number(v)); c.ans.set(""); } else c.ans.message("0-dan 9-a qədər bir rəqəm yazın.", "error"); }, onInput: () => c.ans.message("")}); an.button({label: "İpucu al", onClick: askHint});
        const vr = ctx.side.section("Variant"), vn = vr.note(""); vr.button({label: "Yeni otaq", onClick: () => { api.reset(); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Şüa üçün düşmə bucağı qayıtma bucağına bərabərdir; filtr yalnız öz rəngini buraxır. Qolda moment M = m·g·d. Suda çəki ρ(su)·g·V qədər azalır. Rəqqas üçün T = 2π√(L/g), g = 9,81 m/s². Sadələşdirmə: fiqurun batan həcmi hündürlüyə mütənasibdir, maqnit qüvvəsi məsafənin dördüncü dərəcəsi ilə azalır, rəqqasın çubuğu çəkisizdir.");
        const table = ctx.bottom.table({columns: ["#", "Tapmaca", "Nə ölçüldü", "Göstərici", "Nəticə"], empty: "Otaqdakı ölçmələr və tapılan rəqəmlər burada yazılacaq."}); table.load((Array.isArray(sv.rows) ? sv.rows : []).filter(r => Array.isArray(r) && r.length === 5).slice(-40)); table0.fn = cells => table.add([(parseInt(table.rows().at(-1)?.[0], 10) || 0) + 1, ...cells]);
        const chartT = ctx.bottom.chart({title: "Rəqqas: T(L), xətt nəzəriyyə, nöqtələr sizin ölçməniz", x: {label: "L, sm", min: 0, max: 120}, y: {label: "T, s", min: 0, max: 2.4}, series: [{id: "line", color: "#94a3b8"}, {id: "pts", color: "#b45309", type: "dots"}]}), chartW = ctx.bottom.chart({title: "Dinamometr: göstərici batma dərinliyindən asılı", x: {label: "batan hündürlük, sm", min: 0, max: 6}, y: {label: "N", min: 0}, series: [{id: "line", color: "#0e7490", type: "dots"}, {id: "pts", color: "#dc2626", type: "dots"}]});
        const theory = () => chartT.set("line", Array.from({length: 61}, (_, i) => [i * 2, M.periodOf(i * 0.02)])); const pts = v => (Array.isArray(v) ? v : []).filter(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)).slice(-60); theory(); chartT.set("pts", pts(sv.ptsT)); chartW.set("pts", pts(sv.ptsW));

        function syncRead() {
            const n = M.PUZZLES.filter(k => S.solved[k]).length; read.set("code", `${n} / 4`); read.set("hints", String(Object.values(S.hints).reduce((a, b) => a + b, 0)));
            if (S.view === "light") { R.light.set("a", S.trace.hits.length ? S.trace.hits.map(h => `${h.i + 1}: ${fmt(h.inc, 0)}°`).join("   ") : "şüa güzgüyə dəymir"); R.light.set("b", S.trace.ok ? "çatır" : "çatmır"); }
            if (S.view === "balance") R.balance.set("a", M.torques(room.balance, S.pegs).right, 3); if (S.view === "water") { R.water.set("b", S.ws.level); R.water.set("c", S.ws.sub); } if (S.view === "clock") R.clock.set("a", S.L * 100); if (S.view === "door") R.door.set("a", S.wheels.map(v => ((v % 10) + 10) % 10).join("  "));
        }
        let acc = 0; function readTick(dt) { acc += dt; if (acc < 0.12) return; acc = 0; if (S.view === "balance") R.balance.set("b", Math.abs(S.tilt) < 0.004 ? "düzdür" : `${fmt(Math.abs(S.tilt) * 180 / Math.PI, 1)}° ${S.tilt > 0 ? "sağa" : "sola"}`); if (S.view === "water") R.water.set("a", S.show); if (S.view === "magnet") { R.magnet.set("a", S.found.magnet && !S.found.key ? S.F : 0); R.magnet.set("b", S.found.key ? "yuvadadır" : S.F >= M.STICK ? "maqnitə tabedir" : "yerindədir"); } if (S.view === "clock") R.clock.set("b", `${S.watch.n} / ${fmt(S.watch.t, 1)} s`); if (S.view === "door") syncRead(); }
        function syncPanel() {
            const v = S.view; for (const k in sec) sec[k].host.hidden = k !== v; for (const k in R) R[k].el.hidden = k !== v; c.ans.el.hidden = !(v in S.digits) || S.solved[v]; S.level = S.hints[v]; vn.set(`Otaq № ${S.seed}. Yeni otaqda rəqəmlər, güzgülər, metal və labirint dəyişir.`);
            room.light.mirrors.forEach((m, i) => c.ang[i].set(m.a)); c.filter.set(S.filter); S.pegs.forEach((n, i) => c.peg[i].set(n)); c.drop.set(S.dropCm); c.L.set(S.L * 100); S.wheels.forEach((n, i) => c.w[i].set(((n % 10) + 10) % 10)); c.mx.set((S.mag.x - M.MAZE.x) / M.MAZE.cell * 5); c.my.set((S.mag.y - M.MAZE.y) / M.MAZE.cell * 5); syncRead();
        }
        const START_HINT = "Qapı kilidlidir. Kabineti gəzin: əşyalara toxunun, bəziləri açılır.";
        fresh(sv); if (VIEWS.some(v => v.value === sv.view) && (sv.view !== "clock" || S.found.key)) S.view = sv.view; chip.set(S.view); syncPanel(); ctx.hint(ctx.saved ? lead(S.view) : START_HINT);
        const api = {
            save: () => ({seed: S.seed, salts: S.salts, view: S.view, found: S.found, solved: S.solved, hints: S.hints, angles: room.light.mirrors.map(m => m.a), filter: S.filter, pegs: S.pegs, recs: S.recs, dropCm: S.dropCm, L: S.L, wheels: S.wheels.map(v => ((v % 10) + 10) % 10), opened: S.opened, rows: table.rows().slice(-40), ptsT: chartT.data().pts, ptsW: chartW.data().pts}),
            reset() { S.view = "room"; S.k = 1; S.last = null; S.grab = null; S.dust = 0; sparks.clear(); fresh({}); table.clear(); chartT.clear("pts"); chartW.clear(); theory(); chip.set("room"); syncPanel(); ctx.hint(START_HINT); },
            destroy() { alive = false; timers.forEach(window.clearTimeout); stage.remove(pad); stage.remove(sparks); },
        };
        return api;
    },
};
