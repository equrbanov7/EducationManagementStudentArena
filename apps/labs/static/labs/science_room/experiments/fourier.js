// Riyaziyyat · Furye sirləri. (a) «Çək»: istənilən qapalı xətti fırlanan dairələr zənciri çəkir
// (kompleks DFT, amplituda üzrə sıra). (b) «Siqnal»: kvadrat, mişar, üçbucaq, öz dalğanız —
// harmoniklər, qismi cəm, Gibbs artımı, Parseval enerjisi, sirli siqnal; hamısını eşitmək olur.
import * as M from "./fourier_model.js";
import {createDraw, LOUPE, RULER, SHEET, TRAY} from "./fourier_draw.js";
import {createSignal} from "./fourier_signal.js";

const LIMIT = 0.05;
const PRESETS = [["square", "Kvadrat"], ["saw", "Mişar"], ["triangle", "Üçbucaq"], ["own", "Öz dalğam"], ["blank", "Sıfırdan"], ["mystery", "Sirli siqnal"]];
const NAMES = {...Object.fromEntries(PRESETS), mod: "Dəyişdirilmiş"};
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const startWave = () => Array.from({length: 128}, (_, i) => 0.8 * Math.sin((i / 128) * 6.2832) + 0.35 * Math.sin((i / 128) * 18.85 + 0.6));

export default {
    id: "fourier",
    title: "Furye sirləri",
    goal: "İstənilən xəttin və istənilən periodik siqnalın sadə fırlanmaların cəmi olduğunu görün, neçə harmonikin kifayət etdiyini ölçün.",
    tasks: [
        {id: "ready-shapes", text: "Üç hazır fiqurun hər biri üçün xətanı 5 %-dən aşağı salan ən az dairə sayını tapıb jurnala yazın"},
        {id: "own-shape", text: "Vərəqdə öz qapalı fiqurunuzu çəkin və onun üçün də ən az dairə sayını (xəta ≤ 5 %) tapın"},
        {id: "square-odd", text: "«Sıfırdan» kvadrat dalğa qurun: ilk 4 tək harmonik sₙ = 4/(πn), cüt harmoniklər sıfır olsun"},
        {id: "gibbs", text: "Kvadrat dalğada Gibbs artımını iki fərqli n ≥ 15 üçün ölçün: çox harmonik onu yox edirmi?"},
        {id: "parseval", text: "Kvadrat və mişar dalğa üçün enerjinin 95 %-ni verən ən kiçik n-i tapıb jurnala yazın"},
        {id: "mystery", text: "Sirli siqnalın ən azı 6 harmonikini ölçün və spektrinə görə hansı alət olduğunu deyin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, D = createDraw(kit), S = SHEET;
        const fresh = () => ({
            mode: "shape", shape: "buta", own: null, N: 24, muted: new Set(), speed: 1, phase: 0, lap: 0,
            preset: "square", hN: 7, wave: startWave(), bars: new Array(M.MAX_N + 1).fill(0), phis: new Array(M.MAX_N + 1).fill(0), cal: 1, pitch: 220,
            seed: Math.floor(Math.random() * 1e6), seen: new Set(), solved: false, shapesOk: [], gibbsN: [], parsevalOk: [],
        });
        const st = Object.assign(fresh(), restore(ctx.saved));
        let spec, target, tr, stroke = null, hoverRing = -1, editN = 1;
        const particles = stage.add(fx.createParticles({z: 60}));
        const isShape = () => st.mode === "shape";

        function restore(s) {
            if (!s || typeof s !== "object") return {};
            const o = {}, arr = (v, n, a, b) => Array.isArray(v) && v.length === n && v.every(Number.isFinite) && v.map(x => fx.clamp(x, a, b));
            if (["shape", "signal"].includes(s.mode)) o.mode = s.mode;
            if (Array.isArray(s.own) && s.own.length >= 8 && s.own.length <= 512 && s.own.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) {
                const own = s.own.map(p => p.map(v => fx.clamp(v, -2, 2)));
                if (M.resample(own)) o.own = own;
            }
            if (M.SHAPES[s.shape] || (s.shape === "own" && o.own)) o.shape = s.shape;
            o.N = Math.round(num(s.N, 1, M.MAX_CIRCLES, 24)); o.hN = Math.round(num(s.hN, 1, M.MAX_N, 7));
            o.speed = num(s.speed, 0.25, 3, 1); o.cal = num(s.cal, 0.8, 1.4, 1); o.pitch = num(s.pitch, 110, 660, 220);
            if (NAMES[s.preset]) o.preset = s.preset;
            const w = arr(s.wave, 128, -1.4, 1.4); if (w) o.wave = w;
            const b = arr(s.bars, 21, -1.3, 1.3), f = arr(s.phis, 21, -7, 7);
            if (b) o.bars = b.concat(new Array(M.MAX_N - 20).fill(0));
            if (f) o.phis = f.concat(new Array(M.MAX_N - 20).fill(0));
            if (Number.isFinite(s.seed)) o.seed = Math.abs(Math.round(s.seed)) % 1e6;
            if (Array.isArray(s.seen)) o.seen = new Set(s.seen.filter(n => Number.isInteger(n) && n >= 1 && n <= 20));
            o.solved = s.solved === true;
            if (Array.isArray(s.shapesOk)) o.shapesOk = s.shapesOk.filter(id => M.SHAPES[id]);
            if (Array.isArray(s.gibbsN)) o.gibbsN = s.gibbsN.filter(n => Number.isInteger(n) && n >= 15 && n <= M.MAX_N);
            if (Array.isArray(s.parsevalOk)) o.parsevalOk = s.parsevalOk.filter(id => id === "square" || id === "saw");
            return o;
        }
        function win(id, text) {
            ctx.sound?.play("ding"); ctx.hint(text); ctx.complete?.(id);
            particles.emit({x: isShape() ? S.cx : 640, y: isShape() ? S.cy : 230, count: 34, kind: "spark", spread: 6.283, speed: 380, life: 0.8, size: 4, color: "#ffc46b", gravity: 420, drag: 1.4});
        }

        // ── fiqur ───────────────────────────────────────────────────────
        function loadShape(id) {
            st.shape = id; st.muted.clear();
            target = M.resample(id === "own" ? st.own : M.fit(M.SHAPES[id].make(), 1));
            spec = M.dft(target); st.phase = 0; st.lap = 0;
            errChart?.set("e", Array.from({length: 61}, (_, i) => { const n = Math.max(1, i); return [n, M.shapeError(spec, n) * 100]; }));
            retrace();
        }
        function retrace() { tr = M.trace(spec, st.N, st.muted); errChart?.guides([{y: LIMIT * 100, color: "#dc2626"}, {x: Math.min(60, st.N), color: "#2563eb"}]); }
        function setN(n) { st.N = fx.clamp(Math.round(n), 1, M.MAX_CIRCLES); nSlider.set(st.N); retrace(); }
        const err = () => M.shapeError(spec, st.N, st.muted);

        stage.on("background", g => D.background(g, st.mode, stage.W, stage.H));
        stage.add({                                                 // vərəq: çəkmək
            z: 1, cursor: "crosshair", hit: p => isShape() && p.x > S.x + 14 && p.x < S.x + S.w - 14 && p.y > S.y + 14 && p.y < S.y + S.h - 14,
            onPointerDown(p) {
                stroke = [[p.x, p.y]];
                return {
                    move(q) { const l = stroke.at(-1), x = fx.clamp(q.x, S.x + 14, S.x + S.w - 14), y = fx.clamp(q.y, S.y + 14, S.y + S.h - 14); if (Math.hypot(x - l[0], y - l[1]) > 3) stroke.push([x, y]); },
                    up() {
                        const pts = stroke; stroke = null;
                        if (pts.length < 10 || M.perimeter(pts) < 260) { if (pts.length > 2) ctx.toast("Fiqur çox kiçikdir. Düyməni buraxmadan daha böyük qapalı xətt çəkin."); return; }
                        st.own = M.resample(pts, 256).map(q => [+((q[0] - S.cx) / S.k).toFixed(3), +((q[1] - S.cy) / S.k).toFixed(3)]);
                        loadShape("own"); shapeChips.set("own"); ctx.hint(""); ctx.sound?.play("whoosh", {volume: 0.5});
                        ctx.announce("Fiqurunuz dairələrə ayrıldı."); ctx.changed();
                    },
                };
            },
            draw(g) {
                if (!isShape()) return;
                g.save(); g.beginPath(); g.rect(S.x, S.y, S.w, S.h); g.clip();
                if (stroke) { D.line(g, stroke, D.C.coral, 3.4); const a = stroke[0], b = stroke.at(-1); D.line(g, [b, a], "rgba(234,244,255,.4)", 1.4, [5, 6]); g.restore(); return; }
                D.closed(g, target, S.cx, S.cy, S.k, "rgba(234,244,255,.42)", 1.6, [5, 6]);
                if (st.lap) D.closed(g, tr, S.cx, S.cy, S.k, "rgba(255,138,102,.38)", 2.4);
                D.trail(g, st.lap ? tr : tr.slice(0, Math.max(2, Math.ceil(st.phase * tr.length))).concat(new Array(tr.length).fill(tr[0])).slice(0, tr.length), st.phase, S.cx, S.cy, S.k);
                const [x, y] = D.chain(g, spec, st.N, st.muted, st.phase, S.cx, S.cy, S.k);
                g.restore();
                D.pen(g, x, y);
                const e = err(), ok = e <= LIMIT;
                D.text(g, `${M.SHAPES[st.shape]?.label ?? "Öz fiqurunuz"}`, S.x + 26, S.y + S.h - 48, 15, D.C.chalk, "left", 750);
                D.text(g, `N = ${st.N}   xəta ${kit.fmt(e * 100, 1)} %`, S.x + 26, S.y + S.h - 26, 15, ok ? D.C.mint : "#ffc2ae", "left", 750);
                D.text(g, ok ? "xəta həddi ödənir (≤ 5 %)" : "hədd: 5 %", S.x + S.w - 26, S.y + S.h - 26, 14, ok ? D.C.mint : "#bcd6ef", "right", 650);
            },
        });
        stage.add({                                                 // dairələr qutusu: söndür / yandır
            z: 5, cursor: "pointer",
            hit(p) {
                hoverRing = -1; if (!isShape()) return false;
                for (let i = 0; i < 12; i++) { const c = D.cell(i); if (Math.abs(p.x - c.x) < TRAY.cw / 2 && Math.abs(p.y - c.y - 8) < TRAY.ch / 2) hoverRing = i; }
                return hoverRing >= 0;
            },
            onClick() { toggleRing(hoverRing); },
            draw(g) { if (isShape()) D.tray(g, spec, st.N, st.muted, st.phase, hoverRing); },
        });
        function toggleRing(i) {
            const c = spec.circles[i]; if (!c) return;
            if (i >= st.N) { setN(i + 1); ctx.changed(); return; }
            if (st.muted.has(c.k)) st.muted.delete(c.k); else st.muted.add(c.k);
            ctx.sound?.play("clink", {pitch: 1 / (1 + i * 0.05), volume: 0.6}); retrace();
        }
        stage.add({                                                 // lupa: qələmin ucu 7× böyük
            z: 6, inert: true,
            draw(g) {
                if (!isShape()) return;
                const L = LOUPE, z = 7, [x, y] = M.tip(spec, st.N, st.phase, st.muted), k = S.k * z, cx = L.x - x * k, cy = L.y - y * k;
                g.save(); g.beginPath(); g.arc(L.x, L.y, L.r, 0, 6.283); g.fillStyle = "#123a61"; g.fill(); g.clip();
                g.strokeStyle = "rgba(190,220,255,.1)"; g.lineWidth = 1;
                for (let a = -3; a <= 3; a++) { const s = 60; const ox = ((cx % s) + s) % s, oy = ((cy % s) + s) % s; g.beginPath(); g.moveTo(L.x + a * s + ox - 30, L.y - L.r); g.lineTo(L.x + a * s + ox - 30, L.y + L.r); g.moveTo(L.x - L.r, L.y + a * s + oy - 30); g.lineTo(L.x + L.r, L.y + a * s + oy - 30); g.stroke(); }
                if (!stroke) {
                    D.closed(g, target, cx, cy, k, "rgba(234,244,255,.6)", 2, [7, 7]);
                    if (st.lap) D.closed(g, tr, cx, cy, k, "rgba(255,138,102,.65)", 4);
                    D.chain(g, spec, st.N, st.muted, st.phase, cx, cy, k, {thin: 1.3});
                    g.fillStyle = "#fff3e2"; g.beginPath(); g.arc(L.x, L.y, 6, 0, 6.283); g.fill(); g.strokeStyle = D.C.coral; g.lineWidth = 3; g.stroke();
                }
                g.restore(); D.loupeGlass(g); D.text(g, "Lupa 7×", L.x, L.y + L.r - 16, 14, D.C.chalk, "center", 750);
            },
        });
        stage.add({                                                 // bürünc xətkeş: dairələrin sayı
            z: 20, cursor: "ew-resize", hit: p => isShape() && p.x > RULER.x - 36 && p.x < RULER.x + RULER.w + 36 && p.y > RULER.y - 24 && p.y < 716,
            onPointerDown(p) { const f = q => { const n = D.rulerN(q.x); if (n !== st.N) { setN(n); ctx.sound?.play("tick", {volume: 0.4, pitch: 0.8 + n / 200}); } }; f(p); return {move: f, up() { ctx.changed(); }}; },
            draw(g, s, o) { if (isShape()) D.knob(g, D.rulerX(st.N), RULER.y + 2, 17, o.hovered, String(st.N)); },
        });

        // ── panel ──────────────────────────────────────────────────────
        const meas = ctx.side.section("Ölçmələr");
        const readA = meas.readouts([{id: "n", label: "Dairələrin sayı N", color: "#d97706"}, {id: "e", label: "Nisbi xəta", unit: "%", digits: 2, color: "#dc2626"},
            {id: "k", label: "Ən böyük dairə", color: "#0f766e"}, {id: "p", label: "Qələmin yolu"}]);
        const readB = meas.readouts([{id: "n", label: "Harmoniklər n ≤", color: "#d97706"}, {id: "en", label: "Enerji payı", unit: "%", digits: 2, color: "#0f766e"},
            {id: "cal", label: "Ölçən y", digits: 3, color: "#dc2626"}, {id: "gb", label: "Artım / sıçrayış", unit: "%", digits: 1, color: "#dc2626"}]);
        const ctl = ctx.side.section("İdarəetmə");
        const modeChips = ctl.chips({label: "Rejim", options: [{value: "shape", label: "Çək"}, {value: "signal", label: "Siqnal"}], value: st.mode, onChange: v => { st.mode = v; syncMode(); ctx.changed(); }});
        ctl.button({label: "Jurnala yaz", kind: "primary", onClick: log});
        const A = ctx.side.section("Fiqur"), B = ctx.side.section("Siqnal");
        const shapeChips = A.chips({label: "Fiqur seçin", options: [...Object.entries(M.SHAPES).map(([value, s]) => ({value, label: s.label})), {value: "own", label: "Öz fiqurum"}], value: st.shape,
            onChange: v => { if (v === "own" && !st.own) { shapeChips.set(st.shape); ctx.hint("Vərəqdə siçanla qapalı xətt çəkin: düyməni basıb saxlayın, sonda buraxın."); return; } loadShape(v); ctx.changed(); }});
        const nSlider = A.slider({label: "Dairələrin sayı", min: 1, max: M.MAX_CIRCLES, step: 1, value: st.N, digits: 0, onInput: v => setN(v), onChange: () => ctx.changed()});
        A.slider({label: "Fırlanma sürəti", min: 0.25, max: 3, step: 0.25, value: st.speed, unit: "×", onInput: v => { st.speed = v; }, onChange: () => ctx.changed()});
        A.note("Qutudakı dairəyə klikləsəniz, o sönür. Fiqurun nəyi itirdiyinə baxın.");
        const presetChips = B.chips({label: "Nümunə", options: PRESETS.map(([value, label]) => ({value, label})), value: st.preset, onChange: setPreset});
        const hSlider = B.slider({label: "Harmoniklərin sayı n", min: 1, max: M.MAX_N, step: 1, value: st.hN, digits: 0, onInput: v => { st.hN = v; sig.curves(); }, onChange: () => ctx.changed()});
        const calSlider = B.slider({label: "Hündürlük ölçəni y", min: 0.8, max: 1.4, step: 0.005, value: st.cal, digits: 3, onInput: v => sig.setCal(v), onChange: () => ctx.changed()});
        const barN = B.slider({label: "Sütunun nömrəsi", min: 1, max: 20, step: 1, value: 1, digits: 0, onInput: v => { editN = v; syncBar(); if (sig.mystery()) sig.measure(v); }});
        const barV = B.slider({label: "Sütunun qiyməti sₙ", min: -1.3, max: 1.3, step: 0.01, value: 0, digits: 2, onInput: v => sig.setBar(editN, v), onChange: v => sig.setBar(editN, v, true)});
        const ansChips = B.chips({label: "Cavab: bu hansı alətdir?", options: Object.entries(M.TIMBRES).map(([value, t]) => ({value, label: t.label, title: t.clue})), value: null, onChange: v => { sig.answer(v); ansChips.set(null); }});
        const newBtn = B.button({label: "Yeni sirli siqnal", onClick: () => { sig.fresh(); ctx.changed(); }});
        const clue = B.note(Object.values(M.TIMBRES).map(t => `${t.label}: ${t.clue}`).join("; ") + ".");
        const listenT = B.toggle({label: "Dalğanı dinlə", value: false, onChange: v => sig.listen(v)});
        B.slider({label: "Səsin yüksəkliyi (tezlik)", min: 110, max: 660, step: 10, value: st.pitch, unit: "Hs", digits: 0, onInput: v => sig.pitch(v), onChange: () => ctx.changed()});
        ctx.side.section("Necə işləyir").note("Hər dairə z(t) cəminin bir həddidir: cₖ·e^(2πikt). Radius |cₖ|-dır, k isə bir dövrədə neçə dəfə fırlandığını göstərir (mənfi k — əks istiqamət). Xəta atılmış dairələrin enerjisindən hesablanır (Parseval bərabərliyi). Alətlərin spektrləri sadələşdirilib: həqiqi səsdə spektr zamanla dəyişir.");

        const errChart = ctx.bottom.chart({title: "Fiqurun xətası dairələrin sayından asılı olaraq", x: {label: "N", min: 0, max: 60}, y: {label: "xəta, %", min: 0}, series: [{id: "e", color: "#d97706"}]});
        const enChart = ctx.bottom.chart({title: "Siqnalda toplanan enerji payı", x: {label: "n", min: 0, max: 30}, y: {label: "%", min: 0, max: 105}, series: [{id: "e", color: "#0f766e"}, {id: "d", color: "#0f766e", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Nümunə", "N / n", "Xəta və ya enerji", "Qeyd"], empty: "Hələ yazı yoxdur. «Jurnala yaz» düyməsi cari ölçməni bura əlavə edir."});
        if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows);

        const sig = createSignal(ctx, st, D, {
            win, addRow: r => table.add(r),
            onSound: v => listenT.set(v), onPreset: () => presetChips.set(st.preset), onCal: () => calSlider.set(st.cal),
            onEdit: n => { editN = n; barN.set(n); hSlider.set(st.hN); syncBar(); },
            onCurves() {
                if (!sigReady || st.preset === "mystery") { enChart.clear(); return; }
                const pts = []; for (let n = 1, e = 0; n <= 30; n++) { e += sig.h.s[n] ** 2 / 2; pts.push([n, sig.total > 1e-9 ? (100 * e) / sig.total : 0]); }
                enChart.set("e", pts); enChart.set("d", st.hN <= 30 ? [pts[st.hN - 1]] : []); enChart.guides([{y: 95, color: "#dc2626"}]);
            },
        });
        const sigReady = true;
        function syncBar() { barV.set(sig.mystery() ? 0 : sig.h.s[editN] ?? 0); }
        function setPreset(v) {
            st.preset = v;
            if (v === "blank") { st.bars.fill(0); st.phis.fill(0); st.hN = 20; hSlider.set(20); }
            if (v === "mystery" && st.solved) { st.seen = new Set(); st.solved = false; st.seed = Math.floor(Math.random() * 1e6); }
            sig.rebuild(); syncBar(); syncMode(); ctx.changed();
        }
        function syncMode() {
            const a = isShape(), m = st.preset === "mystery";
            readA.el.hidden = A.host.hidden = !a; readB.el.hidden = B.host.hidden = a;
            hSlider.el.hidden = barV.el.hidden = m; ansChips.el.hidden = newBtn.el.hidden = clue.el.hidden = !m; calSlider.el.hidden = !sig.jump();
            if (a) sig.listen(false);
            st.phase = 0; st.lap = 0;
            ctx.hint(a ? "Vərəqdə istənilən qapalı xətt çəkin — dairələr onu təkrarlayacaq." : {
                own: "Dalğanın üzərində siçanla öz siqnalınızı çəkin.", blank: "Sütunları yuxarı çəkib qırıq xətlə göstərilən kvadrat dalğanı yığın.",
                mystery: "Harmonik sütunlarına klikləyib onları bir-bir ölçün."}[st.preset] || "Sütunları tutub çəkin, sonra kamertona klikləyib dalğanı dinləyin.");
        }

        function log() {
            if (isShape()) {
                const e = err(), best = M.minCircles(spec, LIMIT), name = M.SHAPES[st.shape]?.label ?? "Öz fiqurum";
                const ok = !st.muted.size && e <= LIMIT && st.N === best;
                table.add([name, st.N, `${kit.fmt(e * 100, 2)} %`, ok ? "ən az say" : e > LIMIT ? "xəta böyükdür" : "daha az da olar"]);
                if (st.muted.size) ctx.toast("Söndürülmüş dairələri yandırın, sonra yazın.", {kind: "warn"});
                else if (e > LIMIT) ctx.toast("Xəta hələ 5 %-dən böyükdür: dairə əlavə edin.", {kind: "warn"});
                else if (!ok) ctx.toast("Hədd ödənir, amma daha az dairə də kifayət edir. Azaldın.", {kind: "warn"});
                else if (st.shape === "own") {
                    if (best >= 4) win("own-shape", `Fiqurunuzu ${best} dairə 5 % dəqiqliklə çəkir.`);
                    else ctx.toast("Bu fiqur çox sadədir. Bir az mürəkkəb xətt çəkin.", {kind: "warn"});
                } else {
                    if (!st.shapesOk.includes(st.shape)) st.shapesOk.push(st.shape);
                    if (st.shapesOk.length >= 3) win("ready-shapes", "Üç fiqur ölçüldü. Ulduz simmetriyasına görə daha az dairə istəyir: yalnız k = 1, −4, 6, −9…");
                    else ctx.toast(`${name}: ən az ${best} dairə. Ölçülüb: ${st.shapesOk.length}/3.`, {kind: "ok"});
                }
            } else if (sig.mystery()) { ctx.toast("Sirli siqnalda cavab düyməsini seçin — nəticə jurnala özü yazılır.", {kind: "warn"}); return; }
            else {
                const share = sig.share(), over = (st.cal - 1) / 2, sq = st.preset === "square";
                const exact = Math.abs(st.cal - sig.peak.y) <= 0.02 && st.cal > 1.02;
                table.add([NAMES[st.preset], st.hN, `enerji ${kit.fmt(share * 100, 2)} %`, sig.jump() && exact ? `artım ${kit.fmt(over * 100, 1)} %` : "—"]);
                if (sq && exact && st.hN >= 15 && !st.gibbsN.includes(st.hN)) {
                    st.gibbsN.push(st.hN);
                    if (st.gibbsN.length >= 2) win("gibbs", "Artım n böyüdükcə azalmır: sıçrayışın təxminən 8,95 %-i qalır, yalnız sıçrayışa yaxınlaşır.");
                    else ctx.toast(`n = ${st.hN}: artım ${kit.fmt(over * 100, 1)} %. İndi n-i xeyli dəyişib yenidən ölçün.`, {kind: "ok"});
                }
                if (["square", "saw"].includes(st.preset) && st.hN === M.minHarmonic(sig.h, sig.total) && !st.parsevalOk.includes(st.preset)) {
                    st.parsevalOk.push(st.preset);
                    if (st.parsevalOk.length === 2) win("parseval", "Kvadrat üçün n = 9, mişar üçün n = 12: bir neçə harmonik enerjinin 95 %-ni daşıyır.");
                    else ctx.toast(`${NAMES[st.preset]}: 95 % üçün n = ${st.hN} kifayətdir. İndi o biri dalğanı yoxlayın.`, {kind: "ok"});
                }
            }
            ctx.changed();
        }

        stage.on("update", dt => {
            if (!stroke) { st.phase += (dt * st.speed) / (isShape() ? 14 : 5); if (st.phase >= 1) { st.phase -= 1; st.lap = 1; } }
            sig.update(dt);
        });
        stage.on("overlay", () => {
            if (isShape()) {
                const c = spec.circles[0];
                readA.set("n", st.N, 0); readA.set("e", err() * 100); readA.set("k", `k = ${c.k > 0 ? "+" : "−"}${Math.abs(c.k)}`); readA.set("p", `${Math.round(st.phase * 100)} %`);
            } else {
                readB.set("n", sig.N(), 0); readB.set("en", sig.share() * 100);
                readB.set("cal", sig.jump() ? st.cal : "—"); readB.set("gb", sig.jump() ? ((st.cal - 1) / 2) * 100 : "—");
            }
        });
        const start = () => { loadShape(st.shape); sig.rebuild(); syncBar(); syncMode(); };
        start();

        return {
            save: () => ({
                mode: st.mode, shape: st.shape, own: st.own, N: st.N, speed: st.speed, preset: st.preset, hN: st.hN, wave: st.wave.map(v => +v.toFixed(3)),
                bars: st.bars.slice(0, 21), phis: st.phis.slice(0, 21).map(v => +v.toFixed(4)), cal: st.cal, pitch: st.pitch, seed: st.seed, seen: [...st.seen], solved: st.solved,
                shapesOk: st.shapesOk, gibbsN: st.gibbsN, parsevalOk: st.parsevalOk, rows: table.rows(),
            }),
            reset() {
                sig.listen(false); Object.assign(st, fresh()); table.clear();
                modeChips.set(st.mode); shapeChips.set(st.shape); presetChips.set(st.preset); nSlider.set(st.N); hSlider.set(st.hN); calSlider.set(st.cal); start();
            },
            onPause(p) { if (p) sig.listen(false); },
            destroy() { sig.listen(false); },
        };
    },
};
