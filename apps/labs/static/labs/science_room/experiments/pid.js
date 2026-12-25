// Mühəndislik · PID tənzimləyici: dron. Hədəf halqasını çəkin, Kp, Ki, Kd-ni uçuş vaxtı dəyişin, bağlama asın,
// külək vurun. Tənzimləyici 100 Hz tezliklə işləyir, çıxışı dartı qüvvəsidir (0…30 N). Fizika: pid_model.js.
import * as M from "./pid_model.js";
import {S, VIEW, X, Y, createScene, toX, toZ} from "./pid_scene.js";
import {BOX, createStation} from "./pid_station.js";

const X0 = 7.5, SPAN = 12, START = {kp: 12, ki: 0, kd: 5}, START_X = {kp: 8, ki: 0, kd: 10};
const GAIN_MAX = {z: {kp: 60, ki: 40, kd: 20}, x: {kp: 60, ki: 40, kd: 20}};

export default {
    id: "pid",
    title: "PID tənzimləyici: dron",
    goal: "Dronun hündürlüyünü saxlayan P, I və D hissələrini tənzimləyin, aşmanı, qərarlaşma vaxtını və qalıq xətanı ölçün.",
    width: 1200, height: 720,
    tasks: [
        {id: "offset", text: "I = 0 olanda iki fərqli Kp üçün qalıq xətanı jurnala yazın və m·g/Kp ilə müqayisə edin"},
        {id: "integral", text: "I hissəsini qoşun: ən azı 1 m-lik pillədən sonra qalıq xəta 5 sm-dən az olsun"},
        {id: "tune", text: "3 m-lik pillədə aşmanı 10 %-dən, qərarlaşma vaxtını 3 s-dən az edin"},
        {id: "parcel", text: "Uçuşda 0,5 kq-lıq bağlama asın: dron 3 s ərzində hədəfin ±10 sm-inə qayıtsın"},
        {id: "gust", text: "12 m/s-lik şaquli küləkdə dronun hədəfdən sapmasını 0,5 m-dən az saxlayın"},
        {id: "windup", text: "5 m-dən böyük eyni pilləni yığılma qoruması ilə və qorumasız sınayın: aşmanın fərqi 15 %-dən çox olsun"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const scene = createScene(kit, stage.W, stage.H), station = createStation(kit), rng = M.seeded(2026);
        const P = stage.add(fx.createParticles({z: 40})); P.max = 260;
        const num = (v, lo, hi, d) => (Number.isFinite(v) ? fx.clamp(v, lo, hi) : d);
        const gains = (o, d, max) => ({kp: num(o?.kp, 0, max.kp, d.kp), ki: num(o?.ki, 0, max.ki, d.ki), kd: num(o?.kd, 0, max.kd, d.kd)});
        const st = {
            z: gains(saved.z, START, GAIN_MAX.z), x: gains(saved.x, START_X, GAIN_MAX.x), anti: saved.anti !== false, two: saved.two === true, axis: "z",
            gust: num(saved.gust, 4, 14, 12), wind: num(saved.wind, 0, 10, 0), noise: saved.noise !== false,
            tz: num(saved.tz, 0.5, 13, 6), tx: X0, manual: false, hold: false, t: 0, acc: 0, spin: 0, gustT: null, touched: !!ctx.saved,
        };
        const pz = M.createPid({...st.z, lo: 0, hi: M.DRONE.tMax}), px = M.createPid({...st.x, lo: -M.DRONE.tiltMax, hi: M.DRONE.tiltMax, filter: 0.08});
        const drone = M.createDrone({z: 0, x: X0});
        let trace = [], step = null, last = null, event = null, hum = null, windLoop = null, inBand = [], recent = [], pairs = [], doneRows = null, curves = [];
        const sound = (n, o) => ctx.sound?.play(n, o);
        const pos = () => (st.axis === "x" ? drone.x : drone.z), target = () => (st.axis === "x" ? st.tx : st.tz);
        const warn = t => ctx.toast(t, {kind: "warn"});

        function settleStart() {                                         // dron P tənzimləyicisinin tarazlığından başlayır
            Object.assign(drone, {z: Math.max(0, st.tz - (st.z.ki ? 0 : M.theoryError(st.z.kp, drone.mass))), vz: 0, x: X0, vx: 0, T: drone.mass * M.G, tilt: 0});
            pz.reset(); px.reset(); trace = []; step = null; event = null; st.t = 0; recent = []; inBand = [];
        }

        // ── pillə cavabı ──────────────────────────────────────────────────
        function beginStep() {
            const from = pos(), to = target();
            if (st.manual || Math.abs(to - from) < 0.5) { step = null; return; }
            step = {t0: st.t, from, to, axis: st.axis, s: [], g: {...st[st.axis]}, anti: st.anti, m: null, mass: drone.mass};
            last = null; event = null; ctx.hint("");
        }
        function spoil() { if (step) { step = null; ctx.hint("Pillə ölçülməsi dayandı: ayar uçuş vaxtı dəyişdi."); } }
        function finishStep() {
            last = {...step, ...step.m}; step = null;
            const pts = last.s.filter((_, i) => i % 5 === 0).map(([t, y]) => [t, (y - last.from) / (last.to - last.from) * 100]);
            curves = [pts, ...curves].slice(0, 3); showCurves(); sound("ding", {volume: 0.45});
            if (last.axis !== "z") return;
            const H = Math.abs(last.height);
            if (last.g.ki > 0 && H >= 1 && Math.abs(last.error) < 0.05 && last.steady) ctx.complete?.("integral");
            if (H >= 2.9 && last.overshoot < 10 && last.settling != null && last.settling < 3) ctx.complete?.("tune");
            if (H >= 5 && last.g.ki > 0) {
                pairs = [...pairs, last].slice(-12);
                const same = (a, b) => a.anti !== b.anti && ["kp", "ki", "kd"].every(k => a.g[k] === b.g[k]) && Math.abs(a.height - b.height) < 0.4 && a.mass === b.mass;
                for (const a of pairs) for (const b of pairs) if (same(a, b) && !a.anti && a.overshoot - b.overshoot > 15) ctx.complete?.("windup");
            }
        }
        function setTarget(z, x = st.tx) { st.tz = fx.clamp(z, 0.5, 13); st.tx = fx.clamp(x, 4, 10); tz.set(st.tz); txS.set(st.tx); st.touched = true; }

        // ── hadisələr ─────────────────────────────────────────────────────
        function hang(on) {
            if (drone.parcel === on) return;
            drone.parcel = on; step = null; sound(on ? "thud" : "pop"); parcelBtn.setLabel(on ? "Bağlamanı burax" : "Bağlamanı as");
            box.hidden = on; plotTheory(); plotRows();
            const calm = Math.abs(drone.z - st.tz) < 0.1 && Math.abs(drone.vz) < 0.3;
            event = on && !st.manual && drone.z > 0.5 ? {kind: "parcel", t: st.t, out: st.t, calm, max: 0} : null;
            if (on && !calm) ctx.hint("Dron hədəfdə deyildi: tapşırıq üçün əvvəl onu hədəfdə sabit saxlayın.");
            if (!on) P.emit({x: X(drone.x), y: Y(drone.z) + 30, count: 8, kind: "smoke", spread: 6.28, speed: 50, life: 0.6, size: 12, color: "rgba(210,200,180,.4)"});
        }
        function blow() {
            st.gustT = st.t; step = null; sound("whoosh", {volume: 1.2, pitch: 0.7});
            event = st.manual ? null : {kind: "gust", t: st.t, v: st.gust, out: st.t, calm: Math.abs(drone.z - st.tz) < 0.15 && Math.abs(drone.vz) < 0.3, max: 0};
        }
        function watch() {
            if (!event) return;
            const dt = st.t - event.t, e = Math.abs(drone.z - st.tz);
            event.max = Math.max(event.max, e); if (e > 0.1) event.out = st.t;
            if (dt < 4) return;
            const back = event.out - event.t, ev = event; event = null;
            ctx.toast(ev.kind === "gust" ? `Külək: ən böyük sapma ${kit.fmt(ev.max, 2)} m` : `Bağlama: sapma ${kit.fmt(ev.max, 2)} m, qayıtma ${back > 3.9 ? "baş vermədi" : kit.fmt(back, 1) + " s"}`, {kind: "ok"});
            if (ev.kind === "gust" && ev.calm && ev.v >= 12 && ev.max < 0.5) ctx.complete?.("gust");
            if (ev.kind === "parcel" && ev.calm && back <= 3) ctx.complete?.("parcel");
        }
        function setManual(on) {
            st.manual = on; st.hold = false; step = null; event = null; inBand = []; pz.reset(); px.reset(); manualBtn.set(on);
            ctx.hint(on ? "Səhnədə siçanı basıb saxlayın (və ya boşluq düyməsi): dron qalxır, buraxanda enir. Halqada qalmağa çalışın." : "");
            sound("click");
        }

        // ── fizika dövrü ──────────────────────────────────────────────────
        function windNow() {
            const g = st.gustT == null ? 0 : -M.gustAt(st.t - st.gustT, st.gust);
            const x = st.wind ? st.wind * (1 + 0.18 * Math.sin(st.t * 1.7) + 0.1 * Math.sin(st.t * 4.3 + 1)) : 0;
            return {x, z: g + (st.wind ? 0.12 * st.wind * Math.sin(st.t * 2.3) : 0)};
        }
        function tick() {
            const w = windNow(), n = () => (st.noise ? M.gauss(rng) * M.DRONE.noise : 0);
            Object.assign(pz, st.z, {anti: st.anti}); Object.assign(px, st.x, {anti: st.anti});
            let T = pz.step(st.tz, drone.z + n(), M.DT), tilt = 0;
            if (st.manual) T = st.hold ? 23 : 4;
            if (st.two) { tilt = px.step(st.tx, drone.x + n(), M.DT); T = Math.min(M.DRONE.tMax, T / Math.cos(drone.tilt * Math.PI / 180)); }
            drone.step({T, tilt}, st.two ? w : {x: 0, z: w.z}, M.DT);
            if (!st.two) { drone.x = X0; drone.vx = 0; }
            st.t += M.DT;
            if (drone.crash > 2.5) {
                sound("hit", {volume: 0.8}); stage.shake(6, 0.3); P.emit({x: X(drone.x), y: Y(0) + 6, count: 18, kind: "smoke", spread: 2.6, speed: 120, life: 0.9, size: 14, grow: 18, color: "rgba(190,200,210,.4)"});
            }
            const k = Math.round(st.t / M.DT);
            if (k % 4 === 0) { trace.push([st.t, pos(), target()]); while (trace.length && trace[0][0] < st.t - SPAN) trace.shift(); }
            if (k % 5 === 0) { recent.push(drone.z); if (recent.length > 30) recent.shift(); inBand.push(Math.abs(drone.z - st.tz) < 0.5 ? 1 : 0); if (inBand.length > 200) inBand.shift(); }
            if (step && k % 2 === 0) step.s.push([st.t - step.t0, step.axis === "x" ? drone.x : drone.z]);
            if (step && k % 20 === 0 && step.s.length > 20) {
                step.m = M.analyseStep(step.s, step.from, step.to);
                const T0 = step.m.time;
                if (T0 >= 10 || (T0 >= 6 && step.m.spread < 0.06)) finishStep();
            }
            watch();
        }
        const calmError = () => { if (recent.length < 30 || Math.max(...recent) - Math.min(...recent) > 0.12) return null; return st.tz - recent.reduce((a, b) => a + b, 0) / recent.length; };

        // ── səhnə ─────────────────────────────────────────────────────────
        stage.on("background", g => { scene.background(g); });
        stage.add({                                                     // hədəf halqası
            z: 15, cursor: "grab",
            hit: p => !st.manual && Math.hypot(p.x - X(st.tx) - 104, p.y - Y(st.tz) + 24) < 30 || (Math.abs(p.y - Y(st.tz) + 24) < 24 && Math.abs(p.x - X(st.tx)) < 84 && Math.abs(drone.z - st.tz) > 0.9),
            onPointerDown(p) {
                const oy = p.y - Y(st.tz), ox = p.x - X(st.tx); sound("tick"); step = null; st.drag = true; ctx.hint("Buraxanda pillə cavabı ölçülür.");
                return {move(q) { setTarget(Math.round(toZ(q.y - oy) * 10) / 10, st.two ? Math.round(toX(q.x - ox) * 10) / 10 : st.tx); }, up() { st.drag = false; beginStep(); ctx.changed(); }};
            },
            draw(g, s, {hovered}) {
                const x = X(st.tx), y = Y(st.tz), hx = x + 104, hot = hovered || st.drag, k = st.touched ? 0 : (stage.time * 0.7) % 1;
                g.strokeStyle = "rgba(255,211,77,.5)"; g.lineWidth = 1.5; g.setLineDash([4, 8]); g.beginPath(); g.moveTo(196, y); g.lineTo(VIEW - 12, y); g.stroke(); g.setLineDash([]);
                scene.drone(g, x, y, {ghost: true});
                g.fillStyle = hot ? "#ffe28a" : "#ffd34d"; g.beginPath(); g.arc(hx, y - 24, 17, 0, 6.283); g.fill(); g.strokeStyle = "#7a5b00"; g.lineWidth = 2; g.stroke();
                g.fillStyle = "#4d3900"; g.beginPath(); for (const d of [-1, 1]) { g.moveTo(hx, y - 24 + d * 11); g.lineTo(hx - 6, y - 24 + d * 4); g.lineTo(hx + 6, y - 24 + d * 4); } g.fill();
                if (k) { g.strokeStyle = `rgba(255,211,77,${1 - k})`; g.lineWidth = 3; g.beginPath(); g.arc(hx, y - 24, 17 + 20 * k, 0, 6.283); g.stroke(); }
                draw.tag(g, `Hədəf ${kit.fmt(st.tz, 1)} m`, hx + 28, y - 24, {size: 14, align: "left", bg: "rgba(12,22,34,.85)", color: "#ffd34d", border: "rgba(255,211,77,.5)"});
            },
        });
        const box = stage.add({                                         // yerdəki bağlama: dronun üstünə sürüklənir
            x: 262, y: Y(0) + 24, w: 60, h: 50, z: 22, draggable: true, parcelBox: true, home: {x: 262, y: Y(0) + 24},
            onDrop() { return false; },
            draw(g, s, {hovered}) { draw.shadow(g, this.x, this.y + 2, 80, 0.4); scene.parcel(g, this.x, this.y, hovered ? 1.08 : 1); },
        });
        stage.zone({get x() { return X(drone.x) - 95; }, get y() { return Y(drone.z) - 60; }, w: 190, h: 130, label: "Drona as", accepts: o => !!o.parcelBox && !drone.parcel, onDrop(o) { hang(true); Object.assign(o, o.home); return true; }});
        stage.add({                                                     // əl ilə uçuş: səhnəni basıb saxlamaq
            z: 5, hit: p => st.manual && p.x < VIEW, cursor: "pointer",
            onPointerDown() { st.hold = true; return {up() { st.hold = false; }}; },
        });
        stage.add({z: 20, draw(g) {
            const x = X(drone.x), y = Y(drone.z), h = Math.min(1, drone.z / 9);
            draw.shadow(g, x, Y(0) + 9, 150 - 60 * h, 0.55 - 0.35 * h);
            const e = Y(st.tz) - y;
            if (Math.abs(e) > 10 && Math.abs(st.tx - drone.x) < 1.5) {                                         // xəta oxu
                const ax = x - 92; draw.arrow(g, ax, y - 24, ax, y - 24 + e, "#ff9a8c", 2.5);
                draw.tag(g, `e = ${kit.fmt(st.tz - drone.z, 2)} m`, ax - 8, y - 24 + e / 2, {size: 13, align: "right", bg: "rgba(12,22,34,.85)", color: "#ffb7ac", border: "rgba(255,154,140,.4)"});
            }
            scene.drone(g, x, y, {tilt: drone.tilt * Math.PI / 180, power: drone.T / M.DRONE.tMax, spin: st.spin, parcel: drone.parcel});
            draw.arrow(g, x, y - 42, x, y - 42 - drone.T * 2.1, "#8fd8ff", 3);
            if (st.manual) { const k = inBand.length ? inBand.reduce((a, b) => a + b, 0) / inBand.length : 0; draw.tag(g, `Əl ilə: son 10 s-nin ${Math.round(k * 100)} %-i hədəfdə`, 480, 108, {size: 15, bg: "rgba(12,22,34,.9)", color: k > 0.7 ? "#7be0a0" : "#ffd34d", border: "rgba(255,255,255,.25)"}); }
        }});

        const BW = 172, bx = BOX.x + 14, by = BOX.y + 532;
        const buttons = [
            {t: () => "Pillə: +3 / −3 m", go() { setTarget(st.tz > 9.9 ? st.tz - 3 : st.tz + 3); beginStep(); ctx.changed(); sound("click"); }},
            {t: () => `Külək vur (${kit.fmt(st.gust, 0)} m/s)`, go: blow},
            {t: () => (drone.parcel ? "Bağlamanı burax" : "Bağlamanı as"), go: () => hang(!drone.parcel)},
            {t: () => (st.manual ? "PID-ə qaytar" : "Əl ilə uç"), go: () => setManual(!st.manual), on: () => st.manual},
        ];
        buttons.forEach((b, i) => {
            const x = bx + (i % 2) * (BW + 10), y = by + Math.floor(i / 2) * 41;
            stage.add({z: 72, hit: p => p.x >= x && p.x <= x + BW && p.y >= y && p.y <= y + 36, onClick: b.go, draw(g, s, {hovered}) {
                const on = b.on?.(); g.fillStyle = on ? "#ffd34d" : hovered ? "#5d7186" : "#44566a"; draw.roundRect(g, x, y, BW, 36, 8); g.fill(); g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 1; g.stroke();
                g.font = draw.font(14, 700); g.textAlign = "center"; g.fillStyle = on ? "#3b2c00" : "#fff"; g.fillText(b.t(), x + BW / 2, y + 23);
            }});
        });
        stage.add({z: 70, draw(g) {
            const isX = st.axis === "x";
            station(g, {axis: isX ? "Üfüqi yer" : "Hündürlük", y: pos(), target: target(), trace, t: st.t, span: SPAN, lo: 0, hi: 15, pid: isX ? px : st.manual ? {P: 0, I: 0, D: 0, u: drone.T, sat: false} : pz, uMax: isX ? 30 : 60,
                uTitle: isX ? "Tənzimləyicinin çıxışı: meyl, °" : "Tənzimləyicinin çıxışı: dartı, N (hədd 30)", m: step?.m || last, busy: !!step, state: step ? "Pillə ölçülür…" : last ? `Son pillə: ${kit.fmt(Math.abs(last.height), 1)} m` : "Pillə hələ verilməyib"});
        }});

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "h", label: "Hündürlük", unit: "m", digits: 2, color: "#1689bd"}, {id: "e", label: "Xəta e", unit: "m", digits: 2, color: "#c8452f"},
            {id: "T", label: "Dartı", unit: "N", digits: 1, color: "#3f7fcb"}, {id: "th", label: "Nəzəri m·g/Kp", unit: "m", digits: 2, color: "#a77400"},
        ]);
        const tune = ctx.side.section("Tənzimləyici");
        const axisChips = tune.chips({label: "Tənzimlənən ox", value: "z", options: [{value: "z", label: "Hündürlük"}, {value: "x", label: "Üfüqi (meyl)"}], onChange(v) { if (v === "x" && !st.two) { st.two = true; two.set(true); } st.axis = v; step = null; last = null; trace = []; syncGains(); }});
        const slider = (k, label, unit, st0) => tune.slider({label, min: 0, max: GAIN_MAX.z[k], step: st0, value: st.z[k], unit, digits: 1, onInput: v => { st[st.axis][k] = v; spoil(); recent = []; plotTheory(); st.touched = true; }, onChange: () => ctx.changed()});
        const sl = {kp: slider("kp", "Kp (indiki xəta)", "", 0.5), ki: slider("ki", "Ki (yığılan xəta)", "", 0.5), kd: slider("kd", "Kd (dəyişmə sürəti)", "", 0.5)};
        const anti = tune.toggle({label: "Yığılma qoruması (anti-windup)", value: st.anti, onChange: v => { st.anti = v; spoil(); ctx.changed(); }});
        function syncGains() { for (const k of Object.keys(sl)) { sl[k].set(st[st.axis][k]); } }
        const fly = ctx.side.section("Uçuş");
        const tz = fly.slider({label: "Hədəf hündürlük", min: 0.5, max: 13, step: 0.1, value: st.tz, unit: "m", digits: 1, onInput: v => { step = null; st.tz = v; st.touched = true; }, onChange: () => { beginStep(); ctx.changed(); }});
        const r1 = fly.row();
        r1.button({label: "+3 m pillə", onClick: () => { setTarget(st.tz + 3); beginStep(); }}); r1.button({label: "−3 m pillə", onClick: () => { setTarget(st.tz - 3); beginStep(); }});
        r1.button({label: "Jurnala yaz", kind: "primary", onClick: log});
        const gust = fly.slider({label: "Şaquli külək", min: 4, max: 14, step: 1, value: st.gust, unit: "m/s", digits: 0, onInput: v => { st.gust = v; }, onChange: () => ctx.changed()});
        const r2 = fly.row();
        r2.button({label: "Külək vur", onClick: blow});
        const parcelBtn = r2.button({label: "Bağlamanı as", onClick: () => hang(!drone.parcel)});
        const manualBtn = fly.toggle({label: "Əl ilə uçuş (boşluq düyməsi)", value: false, onChange: v => setManual(v)});
        const more = ctx.side.section("Əlavə");
        const two = more.toggle({label: "İkiölçülü uçuş: meyl ilə yan hərəkət", value: st.two, onChange(v) { st.two = v; if (!v) { st.axis = "z"; axisChips.set("z"); st.tx = X0; txS.set(X0); syncGains(); } px.reset(); step = null; ctx.changed(); ctx.hint(v ? "İndi hədəfi yana da çəkmək olar. Üfüqi ox üçün ayrıca Kp, Ki, Kd var." : ""); }});
        const txS = more.slider({label: "Üfüqi hədəf", min: 4, max: 10, step: 0.1, value: X0, unit: "m", digits: 1, onInput: v => { if (!st.two) { txS.set(X0); ctx.hint("Yan hərəkət üçün ikiölçülü uçuşu qoşun."); return; } step = null; st.tx = v; }, onChange: () => { if (st.two) beginStep(); }});
        const wind = more.slider({label: "Üfüqi külək", min: 0, max: 10, step: 1, value: st.wind, unit: "m/s", digits: 0, onInput: v => { st.wind = v; if (v && !st.two) ctx.hint("Üfüqi külək yan hərəkətə təsir edir: ikiölçülü uçuşu qoşun."); }, onChange: () => ctx.changed()});
        const noise = more.toggle({label: "Ölçmə küyü (σ = 1 sm)", value: st.noise, onChange: v => { st.noise = v; ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Dartı T = Kp·e + Ki·∫e dt − Kd·v. Asılı qalmaq üçün T = m·g lazımdır; I = 0 olanda bunu yalnız xəta yaradır: e = m·g/Kp. I hissəsi xətanı yığıb çəkini özü götürür, D hissəsi sürəti söndürür. Dartı 30 N ilə məhduddur: doyma vaxtı inteqral şişir və böyük aşma verir, qoruma bunu dayandırır. Dron 1,2 kq, mühərrik gecikməsi 0,07 s, müqavimət sürətin kvadratı ilə artır. Dron görünsün deyə böyük çəkilib.");

        const chartE = ctx.bottom.chart({title: "Qalıq xəta Kp-dən asılı (I = 0): nəzəriyyə m·g/Kp və jurnal", x: {label: "Kp, N/m", min: 0, max: 60}, y: {label: "e, m", min: 0, max: 2}, series: [{id: "th", color: "#c99a1d"}, {id: "e", color: "#c8452f", type: "dots"}]});
        const chartS = ctx.bottom.chart({title: "Son üç pillə cavabı (mavi: sonuncu)", x: {label: "t, s", min: 0, max: 10}, y: {label: "yol, %", min: 0, max: 160}, series: [{id: "c2", color: "#c4ccd4"}, {id: "c1", color: "#e59a4a"}, {id: "c0", color: "#1689bd"}]});
        chartS.guides([{y: 100, color: "#64748b"}, {y: 110, color: "#c8452f"}]);
        const table = ctx.bottom.table({columns: ["#", "Kp", "Ki", "Kd", "m, kq", "Pillə, m", "Aşma, %", "Qərarlaşma, s", "Qalıq xəta, m", "Qoruma"], max: 40});
        function showCurves() { [0, 1, 2].forEach(i => chartS.set("c" + i, curves[i] || [])); }
        function plotTheory() { if (!chartE) return; const p = []; for (let k = 5; k <= 60; k += 1) p.push([k, M.theoryError(k, drone.mass)]); chartE.set("th", p); }
        const zero = v => kit.fmt(Math.abs(v) < 0.005 ? 0 : v, 2);
        const val = s => parseFloat(String(s).replace(",", "."));
        function plotRows() {
            const p = table.rows().filter(r => val(r[2]) === 0 && Math.abs(val(r[4]) - drone.mass) < 0.01).map(r => [val(r[1]), val(r[8])]).filter(q => q.every(Number.isFinite)); chartE.set("e", p);
            return p;
        }
        table.load(Array.isArray(saved.rows) ? saved.rows.filter(Array.isArray) : []); plotRows(); plotTheory();
        function log() {
            if (st.manual) return warn("Əl ilə uçuşda tənzimləyici işləmir.");
            const e = calmError(), use = last && last !== doneRows && last.axis === "z" ? last : null;
            if (step) return warn("Pillə hələ ölçülür: dron sakitləşsin.");
            if (!use && e == null) return warn("Dron hələ hərəkət edir: sabitləşməsini gözləyin.");
            const g = use ? use.g : st.z;
            table.add([table.rows().length + 1, g.kp, g.ki, g.kd, kit.fmt(use ? use.mass : drone.mass, 1), use ? kit.fmt(Math.abs(use.height), 1) : "—", use ? kit.fmt(use.overshoot, 1) : "—", use?.settling != null ? kit.fmt(use.settling, 2) : "—", zero(use ? use.error : e), (use ? use.anti : st.anti) ? "var" : "yox"]);
            if (use) doneRows = last;
            sound("tick"); ctx.changed();
            const p = plotRows().filter(q => q[1] > 0.05), ks = p.map(q => q[0]);
            if (p.length > 1 && Math.max(...ks) - Math.min(...ks) >= 4) ctx.complete?.("offset");
        }

        stage.on("update", dt => {
            if (dt) {
                st.acc = Math.min(st.acc + dt, 0.1);
                while (st.acc >= M.DT) { tick(); st.acc -= M.DT; }
                st.spin += dt * (20 + drone.T * 1.6);
            }
            const v = drone.T / M.DRONE.tMax;
            hum ??= ctx.sound?.loop("hum", {volume: 0.05, pitch: 1.4}) ?? null;
            if (Math.floor(stage.time * 12) !== st.hz) { st.hz = Math.floor(stage.time * 12); hum?.set({volume: 0.03 + 0.1 * v, pitch: 1.1 + 1.5 * v}); const w = windNow(), k = Math.hypot(w.x, w.z); if (k > 1 && !windLoop) windLoop = ctx.sound?.loop("wind", {volume: 0.1}); windLoop?.set({volume: Math.min(0.5, k * 0.045)}); }
            read.set("h", drone.z); read.set("e", Math.abs(st.tz - drone.z) < 0.005 ? 0 : st.tz - drone.z); read.set("T", drone.T); read.set("th", st.z.kp ? M.theoryError(st.z.kp, drone.mass) : "—");
        });
        stage.add({z: 18, draw(g) { scene.wind(g, stage.paused ? 0 : 1 / 60, windNow(), stage.time); }});
        const key = e => { if (!st.manual || e.code !== "Space") return; e.preventDefault(); st.hold = e.type === "keydown"; };
        stage.canvas.addEventListener("keydown", key); stage.canvas.addEventListener("keyup", key);

        settleStart();
        ctx.hint(ctx.saved ? "" : "Dron hədəfdən aşağıda qalıb. Sarı düyməni yuxarı çəkin, sonra Kp-ni artırıb xətanın necə azaldığına baxın.");
        return {
            save: () => ({z: st.z, x: st.x, anti: st.anti, two: st.two, gust: st.gust, wind: st.wind, noise: st.noise, tz: st.tz, rows: table.rows()}),
            reset() {
                Object.assign(st, {z: {...START}, x: {...START_X}, anti: true, two: false, axis: "z", gust: 12, wind: 0, noise: true, tz: 6, tx: X0, manual: false, hold: false, gustT: null, touched: false});
                hang(false); box.hidden = false; last = null; pairs = []; curves = []; axisChips.set("z"); syncGains(); anti.set(true); two.set(false); noise.set(true); manualBtn.set(false); tz.set(6); txS.set(X0); gust.set(12); wind.set(0);
                table.clear(); plotRows(); showCurves(); settleStart(); P.clear(); ctx.hint("Sarı düyməni yuxarı çəkin.");
            },
            destroy() { hum?.stop(); windLoop?.stop(); stage.canvas.removeEventListener("keydown", key); stage.canvas.removeEventListener("keyup", key); },
        };
    },
};
