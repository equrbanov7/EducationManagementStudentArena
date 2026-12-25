// Robototexnika · Mikrokontroller: hissələrin naqilini pinlərə çəkin, proqramı bloklardan yığın, addım-addım izləyin.
// Lövhəni rob_micro_model.js icra edir (hər blok 10 µs), siqnallar vaxt diaqramında görünür.
import * as M from "./rob_micro_model.js";
import {BTN, COLOR, EDX, LIST, NAME, PAL, PIN, PULLUP, RAIL, TERM, createDraw, lampD, lampX} from "./rob_micro_draw.js";

const WIN = [20, 100, 2000, 10000, 20000], winText = w => (w < 1000 ? w + " ms" : w / 1000 + " s");
const ARGN = {pin: "Pin", v: "Səviyyə", ms: "Müddət, ms", duty: "Dolma", name: "Dəyişən", op: "Müqayisə", num: "Hədd", times: "Neçə dəfə", hz: "Ton"};

export default {
    id: "rob_micro",
    title: "Mikrokontroller",
    goal: "Hissələri lövhəyə qoşun, proqramı bloklardan yığın və giriş ilə çıxış siqnallarını vaxt diaqramında ölçün.",
    width: 1200, height: 720,
    tasks: [
        {id: "blink", text: "LED-i qoşun və 1 Hz tezliklə, 50 % dolma ilə yandırıb-söndürün"},
        {id: "pullup", text: "Düyməni rezistorsuz oxuyun və girişin «üzdüyünü» görün, sonra çəkici rezistor qoşun: LED düyməyə dəqiq tabe olsun"},
        {id: "bounce", text: "Basışları n ilə sayın: əvvəl sıçrayış artıq saydırsın, sonra proqramda gözləmə ilə 5 basışı dəqiq sayın"},
        {id: "pwm", text: "LED-in PWM dolmasını işıq sensoru ilə idarə edin və jurnala dolması 40 %-dən çox fərqlənən üç ölçmə yazın"},
        {id: "traffic", text: "İşıqfor qurun: qırmızı 2 s, qırmızı və sarı, yaşıl 3 s, sarı 1 s, yenə qırmızı"},
        {id: "cross", text: "Piyada düyməsi: yaşıl ən azı 5 s basış gözləsin, sonra sarı, qırmızı, piyada yaşılı 3 s, 1 s fasilə və yenə yaşıl"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, D = createDraw(kit, stage.W, stage.H), P = stage.add(fx.createParticles({z: 60})); P.max = 160;
        const num = (v, lo, hi, d) => (Number.isFinite(v) ? fx.clamp(v, lo, hi) : d), sound = (n, o) => ctx.sound?.play(n, o), warn = t => ctx.toast(t, {kind: "warn"});
        const cleanWires = w => { const out = {}, used = new Set(); for (const k of M.PARTS) { const p = w?.[k], ok = k === "ldr" ? p === "A0" : M.PINS.includes(p); if (ok && !used.has(p)) { out[k] = p; used.add(p); } } return out; };
        const io = {wires: cleanWires(saved.wires), pullup: saved.pullup === true, dist: num(saved.dist, 5, 40, 15)}, m = M.createMachine(io);
        let code = M.cleanProgram(saved.code) || M.starter(), rows = (Array.isArray(saved.rows) ? saved.rows : []).filter(r => r && ["E", "x", "D", "f", "n", "presses"].every(k => Number.isFinite(r[k]))).slice(-40).map(({E, x, D: d, f, n, presses, auto}) => ({E, x, D: d, f, n, presses, auto: auto === true}));
        const st = {run: true, slow: saved.slow === true, win: WIN.includes(saved.win) ? saved.win : 2000, sel: -1, top: 0, drop: null, ghost: null, wiring: null, acc: 0, release: 0, check: 0, floatMs: 0, floatSeen: false, over: false, phases: [], edgeAt: 0, alarm: 0, warned: false, touched: !!ctx.saved, shown: []};
        const car = {x: 80, stop: false}, ped = {y: 206, dir: -1, walk: false, t: 0};
        let buzz = null, buzzHz = 0;
        const pulled = () => io.wires.btn != null && (io.pullup || !!m.pulls[io.wires.btn]), partOf = pin => M.PARTS.find(k => io.wires[k] === pin);
        /** Pinin son ms ərzində orta səviyyəsi (gözün gördüyü parlaqlıq). */
        function mean(pin, ms = 30) {
            if (pin == null) return 0; const e = m.events[pin] || [], from = m.t - ms; let s = 0, to = m.t, k = e.length - 1;
            for (; k >= 0 && e[k][0] > from; k--) { s += (to - e[k][0]) * e[k][1]; to = e[k][0]; } return fx.clamp((s + (k >= 0 ? (to - from) * e[k][1] : 0)) / ms, 0, 1);
        }

        // ── proqram ──────────────────────────────────────────────────────────
        function restart() { m.load(code); Object.assign(st, {acc: 0, phases: [], edgeAt: 0, floatMs: 0, warned: false, alarm: 0}); }
        function edit(next, sel = st.sel) {
            if (!next) { sound("error", {volume: 0.4}); warn(code.length >= M.MAX_BLOCKS - 2 ? `Proqramda ən çox ${M.MAX_BLOCKS} sətir ola bilər.` : "Şərt və təkrar öz sonu ilə düzgün cütlənməlidir."); return; }
            code = next; if (st.touched) ctx.hint(""); st.sel = Math.min(sel, code.length - 1); st.touched = true; scrollTo(st.sel); restart(); form(); ctx.changed();
        }
        function scrollTo(i) { const max = Math.max(0, code.length - LIST.rows); if (i >= 0 && i < st.top) st.top = i; if (i >= st.top + LIST.rows) st.top = i - LIST.rows + 1; st.top = fx.clamp(st.top, 0, max); }
        function add(type, at = st.sel >= 0 ? st.sel + 1 : code.length) {
            const g = M.group(type); for (const b of g) if ("pin" in b) { const w = type === "until" || type === "ifpin" || type === "pull" ? io.wires.btn : type === "tone" ? io.wires.buz : type === "pwm" ? (M.PWM_PINS.includes(io.wires.led) ? io.wires.led : null) : io.wires.led; if (w != null) b.pin = w; }
            sound("pop", {volume: 0.4}); edit(M.insertAt(code, at, g), at);
        }
        const remove = i => { if (i >= 0 && i < code.length) { sound("pop", {volume: 0.4, pitch: 0.7}); edit(M.removeAt(code, i), Math.max(0, i - 1)); } };
        const shift = d => { const j = st.sel + d; if (st.sel < 0 || j < 0 || j >= code.length) return; edit(M.moveTo(code, st.sel, j), j); };
        function setArg(i, k, v) { const b = {...code[i], [k]: v}; edit(code.map((o, j) => (j === i ? b : o)), i); }
        function cycle(i, k) { const kind = M.BLOCK[code[i].type].args[k][0], a = M.ARG[kind], list = a.list || a.quick, v = code[i][k], j = list.findIndex(q => (a.list ? q === v : q >= v)); sound("tick", {volume: 0.5}); setArg(i, k, list[(j + (list[j] === v ? 1 : 0) + list.length) % list.length]); }
        function setRun(on) { st.run = on; if (!on && st.release) press(false); sound("click"); }
        function oneStep() { st.run = false; m.step(); st.acc = 0; sound("tick", {volume: 0.4}); }

        // ── naqillər və girişlər ─────────────────────────────────────────────
        function connect(k, pin) {
            if (pin != null && k === "ldr" && pin !== "A0") { warn("Sensor analoq siqnal verir: onu A0 pininə qoşun."); return false; } if (pin === "A0" && k !== "ldr") { warn("A0 analoq girişdir: bu hissəni D2–D9 pinlərindən birinə qoşun."); return false; }
            const old = pin != null && partOf(pin); if (old && old !== k) delete io.wires[old]; if (pin == null) delete io.wires[k]; else io.wires[k] = pin;
            sound(pin == null ? "pop" : "clink", {volume: 0.5}); if (pin != null) P.emit({x: PIN[pin][0], y: PIN[pin][1], count: 8, kind: "spark", spread: 6.28, speed: 100, life: 0.35, size: 3, color: "#ffd34d"});
            st.touched = true; restart(); syncWires(); ctx.changed(); return true;
        }
        function press(on) {
            if (m.pressed === on) return; const led = io.wires.led, now = m.t, since = now - st.edgeAt, ev = m.events[led] || [], quiet = since > 150 && !ev.some(e => e[0] > st.edgeAt + 60 && e[0] <= now);
            st.phases = [...st.phases, {on: m.pressed, v: led == null ? null : m.value(led), ok: quiet && st.run && led != null && pulled()}].slice(-4); st.edgeAt = now; st.release = 0; m.press(on); sound("click", {pitch: on ? 0.8 : 1.1});
            const p = st.phases; if (st.floatSeen && p.length === 4 && p.every(q => q.ok) && p.every(q => q.v === (q.on ? p.find(o => o.on).v : p.find(o => !o.on).v)) && p[0].v !== p[1].v) ctx.complete?.("pullup");
        }
        function tapButton() { press(true); st.release = 0.25; }
        function setPull(v) { io.pullup = v; ctx.hint(""); pullT.set(v); sound(v ? "clink" : "pop", {volume: 0.5}); st.touched = true; restart(); ctx.changed(); }

        // ── ölçmələr və tapşırıqlar ──────────────────────────────────────────
        function ledNow() { const p = io.wires.led, o = m.out[p]; if (p == null || !o) return {f: 0, D: 0}; if (o.duty != null) return {f: o.duty > 0 && o.duty < 1 ? 490 : 0, D: o.duty}; const q = M.period(m.events[p]); return q ? {f: q.f, D: q.duty, steady: q.steady} : {f: 0, D: o.v}; }
        function judge(dt) {
            const b = io.wires.btn; if (b != null && !pulled() && m.t - (m.reads[b] ?? -1e9) < 50) { st.floatMs += dt * 1000; if (st.floatMs > 1000 && !st.floatSeen) { st.floatSeen = true; ctx.hint("Giriş üzür: 10 kΩ rezistoru qoşun."); } }
            if ((st.check += dt) < 0.25) return; st.check = 0;
            const l = ledNow(); if (l.steady && Math.abs(l.f - 1) <= 0.05 && Math.abs(l.D - 0.5) <= 0.05) ctx.complete?.("blink");
            if (pulled() && !m.pressed && m.t - st.edgeAt > 200) { if (m.presses >= 3 && m.n > m.presses && !st.over) { st.over = true; ctx.hint(`${m.presses} basış, n = ${m.n}: kontakt sıçrayır.`); } if (st.over && m.presses >= 5 && m.n === m.presses) ctx.complete?.("bounce"); }
            if (io.wires.G == null || io.wires.R == null) return; const ph = M.phases(m, io.wires), bad = M.conflict(ph.slice(-4));
            if (bad && m.t - bad.to < 400) { st.alarm = 1.5; if (!st.warned) { st.warned = true; sound("error"); } } if (M.trafficOk(ph)) ctx.complete?.("traffic"); if (M.crossOk(ph, m.pressAt)) ctx.complete?.("cross");
        }
        function log() {
            const l = ledNow(), E = M.lux(io.dist), auto = io.wires.ldr != null && m.out[io.wires.led]?.duty != null && code.some(b => b.type === "pwm" && b.duty === "x" && b.pin === io.wires.led);
            if (auto && Math.abs(l.D - M.adc(E) / 1023) > 0.005) return warn("Proqram sensoru hələ yenidən oxumayıb: «x = sensor» blokunun dövrdə olduğunu yoxlayın.");
            rows = [...rows, {E, x: m.x, D: l.D, f: l.f, n: m.n, presses: m.presses, auto}].slice(-40); showRows(); sound("tick"); ctx.changed();
            const d = rows.filter(r => r.auto).map(r => r.D), uniq = d.filter((v, i) => d.findIndex(q => Math.abs(q - v) < 0.03) === i); if (uniq.length >= 3 && Math.max(...uniq) - Math.min(...uniq) > 0.4) ctx.complete?.("pwm");
        }
        function toy(dt) {
            const go = mean(io.wires.G) > 0.5, before = car.x < 300 && car.x > 210; car.stop = !go && before && car.x >= 292; if (go || !before || car.x < 292) car.x += Math.min(150 * dt, !go && before ? Math.max(0, 298 - car.x) : 1e9); if (car.x > 560) car.x = -50;
            const walk = mean(io.wires.P) > 0.5, mid = ped.y < 204 && ped.y > 46; ped.walk = walk || mid; if (ped.walk) { ped.t += dt; ped.y += ped.dir * 62 * dt; if (ped.y <= 44) { ped.y = 44; ped.dir = 1; } if (ped.y >= 206) { ped.y = 206; ped.dir = -1; } }
        }
        function tone() {
            const o = m.out[io.wires.buz], hz = st.run && !stage.paused && o ? o.hz || (o.v && !o.hz ? 0 : 0) : 0; if (hz === buzzHz) return; buzzHz = hz; buzz?.stop(); buzz = null;
            if (hz) buzz = ctx.sound?.custom?.((ac, out) => { const osc = ac.createOscillator(); osc.type = "square"; osc.frequency.value = hz; osc.connect(out); osc.start(); return {nodes: [osc]}; }, {volume: 0.06}) ?? null;
        }

        // ── səhnə ────────────────────────────────────────────────────────────
        stage.on("background", g => {
            D.background(g); const lit = {}; for (const k of ["R", "Y", "G", "P"]) lit[k] = Math.sqrt(mean(io.wires[k])); D.street(g, lit, car, ped, st.alarm > 0);
            D.parts(g, {pressed: m.pressed, pullup: io.pullup, dist: io.dist, led: Math.sqrt(mean(io.wires.led)), buz: buzzHz > 0, t: stage.time, x: m.x, n: m.n, on: st.run, level: p => (m.out[p] ? mean(p) : p === io.wires.btn ? m.level(p) : 0)});
            const pins = new Set([...Object.keys(io.wires).filter(k => k !== "ldr").map(k => io.wires[k]), ...code.filter(b => "pin" in b).map(b => b.pin)]); D.scope(g, m, [...pins].sort((a, b) => a - b).slice(0, 7).map(pin => ({pin, part: partOf(pin)})), st.win, io);
            D.text(g, `t = ${kit.fmt(m.t / 1000, 2)} s`, 752, 562, 13, "#9cc7bd", "right");
        });
        stage.add({z: 20, hit: p => Math.hypot(p.x - BTN.x, p.y - BTN.y) < BTN.r + 6, onPointerDown() { press(true); return {up() { press(false); }}; }});
        stage.add({z: 20, hit: p => p.x > PULLUP.x && p.x < PULLUP.x + PULLUP.w && p.y > PULLUP.y && p.y < PULLUP.y + PULLUP.h, onClick() { setPull(!io.pullup); }});
        stage.add({z: 20, cursor: "ew-resize", hit: p => Math.abs(p.x - lampX(io.dist) - 4) < 26 && Math.abs(p.y - RAIL.y + 4) < 24, onPointerDown(p) { const o = p.x - lampX(io.dist); return {move(q) { io.dist = Math.round(fx.clamp(lampD(q.x - o), 5, 40)); distS.set(io.dist); }, up() { ctx.changed(); }}; }});
        const pinAt = p => Object.keys(PIN).find(k => Math.hypot(p.x - PIN[k][0], p.y - PIN[k][1]) < 20) ?? null, pinVal = k => (k == null || k === "A0" ? k : Number(k));
        const grabbed = p => M.PARTS.find(k => Math.hypot(p.x - TERM[k][0], p.y - TERM[k][1]) < 20) || partOf(pinVal(pinAt(p))) || null;
        stage.add({z: 40, cursor: "grab", hit: p => p.x < EDX && !!grabbed(p),
            onPointerDown(p) { const k = grabbed(p); st.wiring = {k, x: p.x, y: p.y, moved: false}; sound("tick", {volume: 0.4}); ctx.hint(k === "ldr" ? "Sensorun naqilini A0 pininə aparın." : "Naqili D pinlərindən birinə aparın."); return {move(q) { Object.assign(st.wiring, {x: q.x, y: q.y, moved: true}); }, up(q) { const w = st.wiring; st.wiring = null; ctx.hint(""); if (w.moved) { const pin = pinVal(pinAt(q)); if (pin !== (io.wires[k] ?? null)) connect(k, pin); } }}; },
            draw(g, s, {hovered}) { const h = hovered ? grabbed(stage.pointer) : null; for (const k of M.PARTS) { if (io.wires[k] != null && st.wiring?.k !== k) D.wire(g, k, PIN[io.wires[k]], k === "btn" ? m.level(io.wires.btn) : mean(io.wires[k]) > 0.5); } for (const k of M.PARTS) D.terminal(g, k, {hot: h === k, open: io.wires[k] == null && (k === "led" || k === "btn") && !st.wiring, t: stage.time}); if (st.wiring) { D.pins(g, st.wiring.k, pinAt(st.wiring)); D.wire(g, st.wiring.k, [st.wiring.x, st.wiring.y], true); } }});
        // blok qutusu və proqram
        const overList = p => p.x > LIST.x - 10 && p.y > LIST.y - 14 && p.y < LIST.y + LIST.rows * LIST.h + 14, dropAt = p => fx.clamp(Math.round((p.y - LIST.y) / LIST.h) + st.top, 0, code.length);
        M.ORDER.forEach((type, i) => { const y = PAL.y + i * PAL.h; stage.add({z: 50, cursor: "grab", hit: p => p.x > PAL.x && p.x < PAL.x + PAL.w && p.y > y && p.y < y + PAL.h - 2, draw(g, s, {hovered}) { D.chip(g, PAL.x, y, PAL.w, type, hovered); }, onPointerDown() { let far = false; return {move(q) { far ||= q.x > PAL.x + PAL.w; st.ghost = {type, x: q.x, y: q.y}; st.drop = overList(q) ? dropAt(q) : null; }, up() { const d = st.drop; st.ghost = null; st.drop = null; if (d != null) add(type, d); else if (!far) add(type); }}; }}); });
        const rowAt = p => (p.x > LIST.x - 4 ? st.shown.find(r => p.y >= r.y && p.y < r.y + LIST.h) : null);
        stage.add({z: 50, hit: p => p.x > EDX && !!rowAt(p), draw(g) { st.shown = D.program(g, code, {top: st.top, sel: st.sel, pc: st.run && !st.slow ? (m.wake > m.t ? (m.pc || code.length) - 1 : m.pc) : m.pc, drop: st.drop}); }, onPointerDown(p) {
            const r = rowAt(p), was = st.sel === r.i; let moved = false; st.sel = r.i; form();
            return {move(q) { if (Math.abs(q.y - p.y) > 12) moved = true; if (moved) { if (q.y < LIST.y) scrollTo(Math.max(0, st.top - 1)); if (q.y > LIST.y + LIST.rows * LIST.h) scrollTo(Math.min(code.length - 1, st.top + LIST.rows)); st.drop = overList(q) ? dropAt(q) : null; } },
                up(q) { const d = st.drop; st.drop = null; if (moved) { if (d != null && d !== r.i && d !== r.i + 1) { const j = d > r.i ? d - 1 : d; edit(M.moveTo(code, r.i, j), j); } return; } const pill = r.pills.find(o => q.x >= o.x - 3 && q.x <= o.x + o.w + 3); if (pill) cycle(r.i, pill.k); else if (was && Math.abs(q.x - r.del) < 17) remove(r.i); }};
        }});
        stage.add({z: 80, draw(g) { if (st.ghost) { g.globalAlpha = 0.9; D.chip(g, st.ghost.x - 49, st.ghost.y - 18, PAL.w, st.ghost.type, true); g.globalAlpha = 1; } }});
        const bw = 94, btns = [{t: () => (st.run ? "Dayandır" : "İşlət"), go: () => setRun(!st.run), main: true}, {t: () => "Addım", go: oneStep}, {t: () => "Əvvəldən", go: () => { restart(); sound("click"); }}, {t: () => "Yuxarı ↑", go: () => shift(-1)}, {t: () => "Aşağı ↓", go: () => shift(1)}, {t: () => "Sətri sil", go: () => remove(st.sel)}];
        btns.forEach((b, i) => { const r = {x: LIST.x - 4 + (i % 3) * (bw + 5), y: 612 + Math.floor(i / 3) * 50, w: bw, h: 42}; stage.add({z: 70, hit: p => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h, onClick: b.go, draw(g, s, {hovered}) { D.button(g, r, b.t(), hovered, b.main); }}); });
        { const r = {x: PAL.x, y: 612, w: PAL.w, h: 92}; stage.add({z: 70, hit: p => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h, onClick() { setSlow(!st.slow); }, draw(g, s, {hovered}) { D.button(g, r, "", hovered, st.slow); const c = st.slow ? "#2b2000" : "#fff"; D.text(g, "Yavaş icra", r.x + r.w / 2, r.y + 42, 14, c, "center"); D.text(g, st.slow ? "qoşulub" : "sönülü", r.x + r.w / 2, r.y + 62, 13, c, "center", 600); }}); }
        function setSlow(v) { st.slow = v; slowT.set(v); st.acc = 0; sound("click"); ctx.changed(); }

        // ── yan panel ────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "f", label: "LED tezliyi", color: "#b86e00"}, {id: "D", label: "Dolma D", unit: "%", digits: 1, color: "#b86e00"}, {id: "U", label: "Orta U = D·5 V", unit: "V", digits: 2, color: "#b86e00"}, {id: "x", label: "Sensor x (0…1023)", color: "#6a4590"}, {id: "p", label: "Basış", color: "#1f5f8a"}, {id: "n", label: "Sayğac n", color: "#8a3f5c"}]);
        const ctl = ctx.side.section("İdarə"), c1 = ctl.row(); c1.button({label: "İşlət / dayandır", kind: "primary", onClick: () => setRun(!st.run)}); c1.button({label: "Addım", onClick: oneStep}); c1.button({label: "Əvvəldən", onClick: restart}); c1.button({label: "Jurnala yaz", onClick: log});
        const winC = ctl.chips({label: "Diaqramın pəncərəsi", value: st.win, options: WIN.map(value => ({value, label: winText(value)})), onChange(v) { st.win = v; ctx.changed(); }}), slowT = ctl.toggle({label: "Yavaş icra: hər blok 0,4 s", value: st.slow, onChange: v => setSlow(v)});
        const inp = ctx.side.section("Girişlər"); inp.button({label: "Düyməni bas", onClick: tapButton}); const pullT = inp.toggle({label: "10 kΩ çəkici rezistor (5 V-a)", value: io.pullup, onChange: setPull}), distS = inp.slider({label: "Lampanın məsafəsi", min: 5, max: 40, step: 1, value: io.dist, unit: "sm", digits: 0, onInput: v => { io.dist = v; }, onChange: () => ctx.changed()});
        const formSec = ctx.side.section("Seçilmiş blok"), formBox = formSec.el("div"); formSec.host.append(formBox); const formP = kit.createPanel(formBox);
        function form() {
            formP.clear(); const i = st.sel, b = code[i]; if (!b) { formP.note("Proqramda sətir seçin: burada parametrləri dəyişmək olar."); return; } formP.note(`${i + 1}. ${M.BLOCK[b.type].name}`);
            for (const [k, [kind]] of Object.entries(M.BLOCK[b.type].args)) { const a = M.ARG[kind], label = ARGN[k]; if (a.list) formP.chips({label, value: b[k], options: a.list.map(value => ({value, label: k === "pin" ? "D" + value : k === "duty" ? (value === "x" ? "x / 1023" : value + " %") : k === "hz" ? (value ? value + " Hz" : "sus") : String(value)})), onChange: v => setArg(i, k, v)}); else { const max = kind === "ms" ? 5000 : a.max, step = kind === "ms" ? 5 : 1; formP.slider({label, min: a.min, max, step, value: Math.min(b[k], max), digits: 0, onInput: v => { code = code.map((o, j) => (j === i ? {...o, [k]: v} : o)); }, onChange: v => { code = code.map((o, j) => (j === i ? {...o, [k]: v} : o)); restart(); ctx.changed(); }}); } }
            const r = formP.row(); r.button({label: "Yuxarı", onClick: () => shift(-1)}); r.button({label: "Aşağı", onClick: () => shift(1)}); r.button({label: "Sil", onClick: () => remove(st.sel)});
        }
        const addSec = ctx.side.section("Blok əlavə et"), addRow = addSec.row(); M.ORDER.forEach(t => addRow.button({label: M.BLOCK[t].name, onClick: () => add(t)}));
        const wireSec = ctx.side.section("Naqillər"); let wPart = "led"; const wChip = wireSec.chips({label: "Hissə", value: wPart, options: M.PARTS.map(value => ({value, label: NAME[value], color: COLOR[value]})), onChange(v) { wPart = v; syncWires(); }}), wPin = wireSec.chips({label: "Pin", value: "", options: [{value: "", label: "açıq"}, ...M.PINS.map(p => ({value: p, label: "D" + p})), {value: "A0", label: "A0"}], onChange(v) { connect(wPart, v === "" ? null : v); syncWires(); }});
        function syncWires() { wPin.set(io.wires[wPart] ?? ""); }
        ctx.side.section("Necə işləyir").note("Proqram yuxarıdan aşağı icra olunur və sonra başdan başlayır; bir blok 10 µs çəkir. Düymə pini torpağa birləşdirir (0), 10 kΩ rezistor isə boş pini 5 V-da saxlayır (1). Rezistor yoxdursa, pin 50 Hz şəbəkə küyünü tutur. Mexaniki kontakt 10 ms-dən az müddətdə bir neçə dəfə sıçrayır. PWM 490 Hz-dir, yalnız ~ işarəli pinlərdə var: göz ayrı impulsları görmür, orta gərginlik D·5 V olur. Sensor: işıqlanma E = I/d² (I = 2 kd), R = 10 kΩ·(E/100)^−0,7 və 10 kΩ bölücü. LED-lərin məhdudlaşdırıcı rezistoru hissənin içindədir.");
        const chartX = ctx.bottom.chart({title: "Sensor: x işıqlanmadan asılı (nöqtələr: jurnal)", x: {label: "E, lk", min: 0, max: 800}, y: {label: "x", min: 0, max: 1023}, series: [{id: "th", color: "#6a4590"}, {id: "e", color: "#c8452f", type: "dots"}]}), chartU = ctx.bottom.chart({title: "LED: orta gərginlik dolmadan asılı, U = D·5 V", x: {label: "D, %", min: 0, max: 100}, y: {label: "U, V", min: 0, max: 5}, series: [{id: "th", color: "#b86e00"}, {id: "e", color: "#1f5f8a", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "E, lk", "x", "D, %", "Orta U, V", "Tezlik, Hz", "Basış", "n"], max: 40});
        chartX.set("th", Array.from({length: 80}, (_, i) => [12 + i * 10, M.adc(12 + i * 10)])); chartU.set("th", [[0, 0], [100, 5]]);
        function showRows() { table.clear(); rows.forEach((r, i) => table.add([i + 1, kit.fmt(r.E, 0), kit.fmt(r.x, 0), kit.fmt(r.D * 100, 1), kit.fmt(r.D * M.VCC, 2), kit.fmt(r.f, r.f < 10 ? 2 : 0), r.presses, r.n])); const a = rows.filter(r => r.auto); chartX.set("e", a.map(r => [r.E, r.x])); chartU.set("e", rows.map(r => [r.D * 100, r.D * M.VCC])); }
        restart(); form(); syncWires(); showRows();

        stage.on("update", dt => {
            if (st.release > 0 && dt && (st.release -= dt) <= 0) press(false);
            if (dt && st.run) { if (!st.slow) m.run(dt * 1000); else if (m.wake > m.t) m.run(Math.min(dt * 1000, m.wake - m.t)); else if ((st.acc += dt) >= 0.4) { st.acc = 0; m.exec(); } judge(dt); }
            if (dt) { toy(dt); st.alarm = Math.max(0, st.alarm - dt); } tone();
            const k = Math.floor(performance.now() / 120); if (k === st.tick) return; st.tick = k; const l = ledNow(); read.set("f", l.f ? kit.fmt(l.f, l.f < 10 ? 2 : 0) + " Hz" : "—"); read.set("D", l.D * 100); read.set("U", l.D * M.VCC); read.set("x", kit.fmt(m.x, 0)); read.set("p", String(m.presses)); read.set("n", String(m.n));
        });
        ctx.hint(ctx.saved ? "" : "LED-in naqilini D9 pininə çəkin.");
        return {
            save: () => ({wires: io.wires, pullup: io.pullup, dist: io.dist, code, win: st.win, slow: st.slow, rows}),
            reset() { io.wires = {}; io.pullup = false; io.dist = 15; code = M.starter(); rows = []; m.pressed = false; Object.assign(st, {run: true, slow: false, win: 2000, sel: -1, top: 0, drop: null, ghost: null, wiring: null, release: 0, floatSeen: false, over: false, touched: false}); Object.assign(car, {x: 80, stop: false}); Object.assign(ped, {y: 206, dir: -1}); pullT.set(false); slowT.set(false); winC.set(2000); distS.set(15); wChip.set("led"); wPart = "led"; P.clear(); restart(); form(); syncWires(); showRows(); ctx.hint("LED-in naqilini D9 pininə çəkin."); },
            destroy() { buzz?.stop(); },
        };
    },
};
