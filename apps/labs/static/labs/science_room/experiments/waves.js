// Fizika · Dalğa optikası. Optik masa: lazer → yarıqlı lövhə → dalğa sahəsi → sürüşən ekran.
// Zolaqlar kaliperlə ölçülür (Δx = λL/d); tək foton rejimində mənzərə ehtimalla nöqtə-nöqtə yığılır.
import {DUAL, HALF, LIMITS, clampTo, fringe, isMissing, lambdaFrom, makeRng, phase, profile, resolves, sampler, visibility} from "./waves_model.js";
import {G, createDraw, screenX, yOf} from "./waves_draw.js";

const START = {mode: "2", lam: 633, d: 0.25, a: 0.05, L: 2, N: 8, source: "laser", photon: false, detect: false, rate: 40, hi: 18, lo: -8, n: 3};
const BINS = 116;

export default {
    id: "waves",
    title: "Dalğa optikası",
    goal: "Zolaqların məsafəsindən işığın dalğa uzunluğunu ölçün və mənzərənin tək-tək fotonlardan necə yığıldığını görün.",
    tasks: [
        {id: "fringe", text: "İki yarıqda kaliperlə bir neçə zolağı ölçün və Δx-i 3 % dəqiqliklə jurnala yazın"},
        {id: "unknown", text: "Naməlum lazerin dalğa uzunluğunu 3 %-dən kiçik xəta ilə tapın"},
        {id: "missing", text: "d/a nisbətini elə seçin ki, 3-cü maksimum itsin; kaliperin bir çənəsini mərkəzə, o birini itən yerə qoyun"},
        {id: "resolve", text: "Qoşa lazerin iki xəttini qəfəslə ayırın və kaliperlə aralarını göstərin"},
        {id: "photons", text: "Tək foton rejimində detektorsuz ən azı 500 foton toplayıb nəticəni jurnala yazın"},
        {id: "detector", text: "«Hansı yarıq?» detektorunu qoşub 500 foton da toplayın və iki mənzərənin V kontrastını jurnalda müqayisə edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw} = kit, fmt = kit.fmt;
        const D = createDraw(kit), s = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {...START};
        if (["1", "2", "N"].includes(s.mode)) st.mode = s.mode;
        if (["laser", "unknown", "dual"].includes(s.source)) st.source = s.source;
        for (const k of ["lam", "d", "a", "L", "N"]) st[k] = clampTo(s[k], LIMITS[k], st[k]);
        st.N = Math.round(st.N); st.n = Math.round(clampTo(s.n, [1, 10], 3));
        st.photon = s.photon === true; st.detect = s.detect === true;
        st.rate = [3, 40, 400].includes(s.rate) ? s.rate : 40;
        st.hi = clampTo(s.hi, [-HALF, HALF], START.hi); st.lo = clampTo(s.lo, [-HALF, st.hi], Math.min(START.lo, st.hi));
        const seed0 = Math.round(clampTo(s.secret, [440, 690], 440 + Math.floor(Math.random() * 250)));
        let secret = seed0;
        const rng = makeRng(Math.floor(Math.random() * 1e9));

        const slits = () => (st.mode === "1" ? 1 : st.mode === "2" ? 2 : st.N);
        const nm = () => (st.source === "unknown" ? secret : st.source === "dual" ? 635 : st.lam);
        const opt = () => ({N: slits(), d: st.d, a: Math.min(st.a, st.d * 0.8), L: st.L, detect: st.photon && st.detect});
        let bins = new Array(BINS).fill(0), count = 0, sumCos = 0, lastX = null;
        let curve = new Float32Array(1), pick = null, dirtyField = true, dirtyFace = true, fieldAt = -1, acc = 0;
        const packets = [], flash = {t: 0, i: 0};

        function rebuildFace() {
            const o = opt(), n = G.H;
            const lines = (st.source === "dual" ? DUAL : [nm()]).map(l => ({nm: l, p: profile(o, l, n)}));
            D.buildFace(lines);
            curve = lines[0].p.slice();
            if (lines[1]) for (let i = 0; i < n; i++) curve[i] = (curve[i] + lines[1].p[i]) / 2;
            pick = sampler(o, nm());
            dirtyFace = false;
        }
        function clearPhotons() { bins.fill(0); count = 0; sumCos = 0; lastX = null; packets.length = 0; D.clearDots(); }
        function opticsChanged(fieldToo = true) {
            dirtyFace = true; if (fieldToo) dirtyField = true;
            clearPhotons(); updateCharts();
        }
        function land(x, slit) {
            const i = Math.max(0, Math.min(BINS - 1, Math.floor((x + HALF) / (2 * HALF) * BINS)));
            bins[i]++; count++; sumCos += Math.cos(2 * Math.PI * phase(st.d, x, nm(), st.L));
            if (count < 20000) { const h = 0.5 + (rng() + rng() + rng() - 1.5) * 0.52; D.dot(x, Math.max(0.03, Math.min(0.97, h)), nm()); }
            lastX = {x, t: 1};
            if (st.detect) { flash.t = 0.12; flash.i = slit; }
            if (st.rate <= 3) ctx.sound?.play("pop", {volume: 0.35, pitch: 1.2 + x / 60}); else if (count % 9 === 0) ctx.sound?.play("tick", {volume: 0.12, pitch: 1.4});
        }
        const V = () => (slits() === 2 && count >= 50 ? visibility(sumCos, count) : null);

        // ── səhnə ──────────────────────────────────────────────────────────
        stage.on("update", (dt) => {
            if (flash.t > 0) flash.t -= dt;
            if (lastX) lastX.t -= dt * 3;
            if (!st.photon || !dt) return;
            if (dirtyFace) rebuildFace();
            acc += dt * st.rate;
            while (acc >= 1) {
                acc -= 1;
                const x = pick(rng()), slit = Math.floor(rng() * Math.min(slits(), 5));
                if (st.rate <= 3) packets.push({r: 0, x, slit}); else { land(x, slit); if (packets.length < 6 && rng() < 0.25) packets.push({r: 0, x: null, slit}); }
            }
            for (let i = packets.length - 1; i >= 0; i--) {
                const p = packets[i]; p.r += dt * 620;
                if (p.r >= st.L * G.PXM) { if (p.x != null) land(p.x, p.slit); packets.splice(i, 1); }
            }
        });
        stage.on("background", g => {
            if (dirtyFace) rebuildFace();
            if (dirtyField && (fieldAt < 0 || performance.now() - fieldAt > 110)) { D.buildField(opt(), nm()); dirtyField = false; fieldAt = performance.now(); }
            const t = stage.time;
            D.drawBench(g, stage.W, stage.H);
            D.beam(g, nm(), st.photon ? 0.28 : 1, t);
            D.field(g, st.L, t, st.photon ? 0.3 : 1);
            for (const p of packets) D.packet(g, p.r, st.L, nm(), 0.8);
            D.laser(g, nm(), st.source === "dual" ? "620+650" : `${st.lam} nm`, st.source === "unknown");
            D.plate(g, slits(), st.photon && st.detect, flash);
            draw.tag(g, st.photon ? "Foton mənbəyi" : st.source === "unknown" ? "Naməlum lazer" : st.source === "dual" ? "Qoşa lazer" : "Lazer", 118, 322, {bg: "rgba(15,23,42,.92)", color: "#e2e8f0", border: "rgba(148,163,184,.35)"});
            draw.tag(g, "Yarıqlı lövhə", G.PX - 4, 238, {bg: "rgba(15,23,42,.92)", color: "#e2e8f0", border: "rgba(148,163,184,.35)"});
            D.facePanel(g, {photon: st.photon, curve, bins, count, nm: nm()});
            if (st.photon && lastX && lastX.t > 0) { g.strokeStyle = `rgba(255,255,255,${lastX.t * 0.8})`; g.lineWidth = 2; g.beginPath(); g.arc(screenX(st.L) - 2, yOf(lastX.x), 5 + (1 - lastX.t) * 14, 0, 6.283); g.stroke(); }
            if (st.photon) draw.tag(g, `${count} foton`, G.CURVE.x + 58, 682, {bg: "#0f172a", color: "#fde68a", border: "rgba(253,230,138,.4)", size: 15});
        });
        const drag = (move, done) => { let on = true; return {on: () => on, move, up() { on = false; done?.(); ctx.changed(); }}; };
        let grabbed = null;
        const handle = (name, hit, cursor, begin, paint) => stage.add({
            z: 20, hit, cursor,
            onPointerDown(p) { grabbed = name; ctx.hint(""); ctx.sound?.play("tick", {volume: 0.4}); const mv = begin(p); return drag(mv, () => { grabbed = null; checkJaws(); }); },
            draw(g, _s, {hovered}) { paint(g, {hovered, active: grabbed === name}); },
        });
        handle("screen", p => Math.abs(p.x - screenX(st.L) - 4) < 40 && p.y > G.TOP - 12 && p.y < 700 && (p.y > 640 || Math.abs(p.x - screenX(st.L) - 4) < 20), "ew-resize",
            p0 => { const off = p0.x - screenX(st.L); return p => { setL(Math.round((p.x - off - G.PX) / G.PXM * 50) / 50); ctrl.L.set(st.L); }; },
            (g, h) => D.screen(g, st.L, h));
        handle("inset", p => { if (slits() < 2) return false; const h = D.insetHandle({N: slits(), d: st.d}); return Math.hypot(p.x - h.x, p.y - h.y) < 20; }, "ew-resize",
            () => p => { const cx = G.INSET.x + G.INSET.w / 2, v = Math.abs(p.x - cx) / G.INSET.s * (slits() % 2 ? 1 : 2); setD(Math.round(v * 100) / 100); ctrl.d.set(st.d); },
            (g, h) => D.inset(g, {...opt(), nm: nm()}, h));
        const jawHit = up => p => p.x > G.JAW.x - 4 && p.x < G.JAW.x + G.JAW.w + 4 && (up ? p.y > yOf(st.hi) - 40 && p.y <= yOf(st.hi) + 1 : p.y >= yOf(st.lo) - 1 && p.y < yOf(st.lo) + 40);
        const jawBegin = up => p0 => { const off = yOf(up ? st.hi : st.lo) - p0.y; return p => { setJaw(up, (G.CY - p.y - off) / G.MM); (up ? ctrl.hi : ctrl.lo).set(up ? st.hi : st.lo); }; };
        handle("hi", jawHit(true), "ns-resize", jawBegin(true), (g, h) => { D.caliper(g, st.hi, st.lo); D.jaw(g, st.hi, true, h); });
        handle("lo", jawHit(false), "ns-resize", jawBegin(false), (g, h) => D.jaw(g, st.lo, false, h));

        function setL(v) { st.L = clampTo(v, LIMITS.L, st.L); opticsChanged(false); }
        function setD(v) { st.d = clampTo(v, LIMITS.d, st.d); if (st.a > st.d * 0.8) { st.a = Math.floor(st.d * 80) / 100; ctrl.a.set(st.a); } opticsChanged(); }
        function setJaw(up, v) { if (up) st.hi = Math.max(st.lo, clampTo(v, [-HALF, HALF], 0)); else st.lo = Math.min(st.hi, clampTo(v, [-HALF, HALF], 0)); }

        // ── panel ──────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "gap", label: "Kaliper", unit: "mm", digits: 2, color: "#d97706"}, {id: "dx", label: "Δx = kaliper / n", unit: "mm", digits: 2, color: "#7c3aed"},
            {id: "ratio", label: "d / a", digits: 2}, {id: "res", label: "Ayırdetmə N·m, m = 1", digits: 0},
            {id: "cnt", label: "Fotonlar"}, {id: "V", label: "Kontrast V", color: "#dc2626"},
        ]);
        const meas = ctx.side.section("Kaliper"), ctrl = {};
        ctrl.n = meas.slider({label: "Çənələr arasında zolaq sayı n", min: 1, max: 10, step: 1, value: st.n, digits: 0, onInput: v => { st.n = v; }, onChange: () => ctx.changed()});
        ctrl.hi = meas.slider({label: "Üst çənə", min: -HALF, max: HALF, step: 0.1, value: st.hi, unit: "mm", digits: 1, onInput: v => { setJaw(true, v); ctrl.hi.set(st.hi); }, onChange: () => { checkJaws(); ctx.changed(); }});
        ctrl.lo = meas.slider({label: "Alt çənə", min: -HALF, max: HALF, step: 0.1, value: st.lo, unit: "mm", digits: 1, onInput: v => { setJaw(false, v); ctrl.lo.set(st.lo); }, onChange: () => { checkJaws(); ctx.changed(); }});
        meas.button({label: "Jurnala yaz", kind: "primary", onClick: logRow});
        const src = ctx.side.section("İşıq mənbəyi");
        ctrl.source = src.chips({label: "Mənbə", options: [{value: "laser", label: "Lazer"}, {value: "unknown", label: "Naməlum lazer"}, {value: "dual", label: "Qoşa lazer 620 + 650 nm"}], value: st.source,
            onChange: v => { st.source = v; if (v === "dual" && st.photon) setPhoton(false); ctrl.lam.disable(v !== "laser"); opticsChanged(); ctx.changed(); if (v === "dual") ctx.hint("Xətləri ayırmaq üçün «Qəfəs» seçin, N-i artırın, d-ni kiçildin."); }});
        ctrl.lam = src.slider({label: "Dalğa uzunluğu λ", min: 400, max: 700, step: 1, value: st.lam, unit: "nm", digits: 0, onInput: v => { st.lam = v; opticsChanged(); }, onChange: () => ctx.changed()});
        ctrl.lam.disable(st.source !== "laser");
        const answer = src.input({label: "Naməlum lazerin λ-sı", placeholder: "məsələn, 550", prefix: "λ, nm", submitLabel: "Yoxla", maxLength: 7, hint: "λ = Δx·d / L", onSubmit: checkAnswer});
        const setup = ctx.side.section("Yarıqlar və ekran");
        ctrl.mode = setup.chips({label: "Lövhə", options: [{value: "1", label: "1 yarıq"}, {value: "2", label: "2 yarıq"}, {value: "N", label: "Qəfəs"}], value: st.mode, onChange: v => { st.mode = v; opticsChanged(); ctx.changed(); }});
        ctrl.d = setup.slider({label: "Yarıqlar arası d", min: LIMITS.d[0], max: LIMITS.d[1], step: 0.01, value: st.d, unit: "mm", digits: 2, onInput: setD, onChange: () => ctx.changed()});
        ctrl.a = setup.slider({label: "Yarığın eni a", min: LIMITS.a[0], max: LIMITS.a[1], step: 0.01, value: st.a, unit: "mm", digits: 2, onInput: v => { st.a = Math.min(v, Math.floor(st.d * 80) / 100); ctrl.a.set(st.a); opticsChanged(); }, onChange: () => ctx.changed()});
        ctrl.N = setup.slider({label: "Qəfəsdə yarıq sayı N", min: 3, max: 40, step: 1, value: st.N, digits: 0, onInput: v => { st.N = v; if (st.mode === "N") opticsChanged(); }, onChange: () => ctx.changed()});
        ctrl.L = setup.slider({label: "Ekrana qədər L", min: 0.5, max: 3, step: 0.02, value: st.L, unit: "m", digits: 2, onInput: setL, onChange: () => ctx.changed()});
        const ph = ctx.side.section("Tək foton");
        ctrl.photon = ph.toggle({label: "Fotonları tək-tək burax", value: st.photon, onChange: v => { setPhoton(v); ctx.changed(); }});
        ctrl.detect = ph.toggle({label: "Detektor: hansı yarıqdan keçdi?", value: st.detect, onChange: v => { st.detect = v; if (v && !st.photon) setPhoton(true); opticsChanged(); ctx.changed(); }});
        ctrl.rate = ph.chips({label: "Foton axını", options: [{value: 3, label: "3 / s"}, {value: 40, label: "40 / s"}, {value: 400, label: "400 / s"}], value: st.rate, onChange: v => { st.rate = v; packets.length = 0; ctx.changed(); }});
        ph.button({label: "Ekranı təmizlə", onClick: () => { clearPhotons(); ctx.sound?.play("whoosh", {volume: 0.4}); }});
        ctx.side.section("Necə işləyir").note("Parlaq zolaqlar arası məsafə Δx = λL/d. Yarığın eni a zərfi müəyyən edir: d/a tam ədəd olanda həmin maksimum itir. Qəfəs iki xətti m·N ≥ λ/Δλ olanda ayırır (burada λ/Δλ ≈ 21). Soldakı dalğaların addımı gözlə görünsün deyə böyüdülüb, parlaqlığın paylanması isə real düsturla hesablanır. Kiçik bucaqlar və müstəvi dalğa qəbul edilib. V — zolaqların kontrastıdır: 1 — tam müdaxilə, 0 — müdaxilə yoxdur.");

        const chartDx = ctx.bottom.chart({title: "Ölçülmüş Δx və nəzəri λL/d", x: {label: "λL/d, mm", min: 0, max: 20}, y: {label: "Δx, mm", min: 0, max: 20}, series: [{id: "line", color: "#94a3b8"}, {id: "pts", color: "#7c3aed", type: "dots"}]});
        const chartI = ctx.bottom.chart({title: "Detektorsuz (mavi) və detektorla (qırmızı)", x: {label: "x, mm", min: -HALF, max: HALF}, y: {label: "I / I₀", min: 0, max: 1.05}, series: [{id: "off", color: "#2563eb"}, {id: "on", color: "#dc2626"}]});
        const table = ctx.bottom.table({columns: ["#", "Mənbə", "Qurğu", "L, m", "n", "Δx, mm", "λ ölçülən, nm", "Fotonlar", "V"]});
        table.load((Array.isArray(s.rows) ? s.rows : []).filter(r => Array.isArray(r) && r.length === 9));
        chartDx.set("line", [[0, 0], [20, 20]]);
        chartDx.set("pts", (Array.isArray(s.pts) ? s.pts : []).filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).slice(-60));

        let chartTimer = 0;
        function updateCharts() {
            clearTimeout(chartTimer);
            chartTimer = setTimeout(() => {
                const o = opt(), n = 380, a = profile({...o, detect: false}, nm(), n), b = profile({...o, detect: true}, nm(), n), X = i => -HALF + (i + 0.5) * 2 * HALF / n;
                chartI.set("off", Array.from(a, (v, i) => [X(i), v])); chartI.set("on", Array.from(b, (v, i) => [X(i), v]));
            }, 90);
        }
        function setPhoton(v) {
            if (v && st.source === "dual") { st.source = "laser"; ctrl.source.set("laser"); ctrl.lam.disable(false); }
            st.photon = v; ctrl.photon.set(v); acc = 0; opticsChanged();
            if (v) ctx.hint("Hər foton bir nöqtə qoyur. Mənzərə səbirlə yığılır…"); else ctx.hint("");
        }
        const srcName = () => (st.source === "unknown" ? "naməlum" : `${st.lam} nm`);
        const setupName = () => `${slits()} yarıq, d = ${fmt(st.d, 2)}, a = ${fmt(opt().a, 2)}`;
        function logRow() {
            const num = table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1;
            if (st.photon) {
                if (slits() !== 2) return ctx.toast("Kontrast V iki yarıq üçün hesablanır — «2 yarıq» seçin.", {kind: "warn"});
                if (count < 500) return ctx.toast(`Hələ ${count} foton var — ən azı 500 toplayın.`, {kind: "warn"});
                table.add([num, srcName(), setupName() + (st.detect ? ", detektor" : ""), fmt(st.L, 2), "—", "—", "—", count, fmt(V(), 2)]);
                if (!st.detect) ctx.complete?.("photons");
                const rows = table.rows().filter(r => r[7] !== "—"), on = rows.some(r => r[2].includes("detektor")), off = rows.some(r => !r[2].includes("detektor"));
                if (on && off) { ctx.complete?.("detector"); ctx.toast("Yarıq məlum olanda zolaqlar yox olur: V sıfıra yaxındır.", {kind: "ok"}); }
                ctx.sound?.play("ding", {volume: 0.5}); return ctx.changed();
            }
            if (st.source === "dual") return ctx.toast("Qoşa lazerdə iki xətt var — ölçmə üçün tək lazer seçin.", {kind: "warn"});
            const gap = st.hi - st.lo;
            if (slits() < 2) {
                table.add([num, srcName(), setupName(), fmt(st.L, 2), "—", `${fmt(gap, 2)} (mərkəzi zolaq)`, fmt(gap * opt().a * 1e3 / (2 * st.L), 0), "—", "—"]); return ctx.changed();
            }
            if (gap < 0.5) return ctx.toast("Çənələri iki parlaq zolağın üstünə qoyun.", {kind: "warn"});
            const dx = gap / st.n, truth = fringe(st, nm()), err = Math.abs(dx / truth - 1);
            table.add([num, srcName(), setupName(), fmt(st.L, 2), st.n, fmt(dx, 2), fmt(lambdaFrom(dx, st), 0), "—", "—"]);
            if (st.source === "laser") chartDx.add("pts", truth, dx, 60);
            if (st.source === "laser" && err <= 0.03 && slits() === 2) { ctx.complete?.("fringe"); ctx.sound?.play("ding", {volume: 0.5}); }
            else if (err > 0.03 && st.source === "laser") ctx.toast(`Nəzəri qiymətdən fərq ${fmt(err * 100, 1)} %. Zolaq sayını (n) və çənələri yoxlayın.`, {kind: "warn"});
            ctx.announce(`Zolaqların məsafəsi ${fmt(dx, 2)} millimetr`); ctx.changed();
        }
        function checkAnswer(text) {
            const v = parseFloat(String(text).replace(",", "."));
            if (st.source !== "unknown") return answer.message("Əvvəlcə «Naməlum lazer» mənbəyini seçin.", "error");
            if (!(v > 0)) return answer.message("Dalğa uzunluğunu nanometrlə yazın.", "error");
            if (!table.rows().some(r => r[1] === "naməlum" && r[6] !== "—")) return answer.message("Əvvəlcə zolaqları ölçüb jurnala yazın.", "error");
            const err = Math.abs(v / secret - 1);
            if (err <= 0.03) { answer.message(`Düzdür: ${secret} nm. Xəta ${fmt(err * 100, 1)} %.`, "ok"); ctx.complete?.("unknown"); ctx.sound?.play("ding"); }
            else { answer.message("Hələ dəqiq deyil. Daha çox zolağı birlikdə ölçün və n-ə bölün.", "error"); ctx.sound?.play("error", {volume: 0.5}); }
        }
        function checkJaws() {
            if (st.photon) return;
            const o = opt(), dx = fringe(st, nm());
            if (st.source !== "dual" && o.N > 1 && isMissing(3, o)) {
                const [near, far] = [st.hi, st.lo].map(Math.abs).sort((p, q) => p - q), tol = Math.max(0.35, dx * 0.12);
                if (near < tol && Math.abs(far - 3 * dx) < tol && 3 * dx < HALF) { ctx.complete?.("missing"); ctx.sound?.play("ding", {volume: 0.5}); }
            }
            if (st.source === "dual" && st.mode === "N") for (let m = 1; m <= 4; m++) {
                const p1 = m * fringe(st, DUAL[0]), p2 = m * fringe(st, DUAL[1]), sg = st.hi + st.lo < 0 ? -1 : 1, lo = Math.min(sg * st.lo, sg * st.hi), hi = Math.max(sg * st.lo, sg * st.hi), tol = (p2 - p1) * 0.3;
                if (p2 < HALF && resolves(m, st.N) && !isMissing(m, o) && Math.abs(lo - p1) < tol && Math.abs(hi - p2) < tol) { ctx.complete?.("resolve"); ctx.sound?.play("ding", {volume: 0.5}); }
            }
        }
        stage.on("overlay", () => {
            const gap = st.hi - st.lo;
            read.set("gap", gap); read.set("dx", slits() > 1 ? gap / st.n : "—"); read.set("ratio", slits() > 1 ? st.d / opt().a : "—");
            read.set("res", slits() > 2 ? slits() : "—"); read.set("cnt", st.photon ? String(count) : "—"); read.set("V", V() == null ? "—" : fmt(V(), 2));
        });
        D.clearDots(); updateCharts();
        if (!ctx.saved) ctx.hint("Mavi arabadan tutub ekranı sürüşdürün — zolaqların arası necə dəyişir?");
        return {
            save: () => ({...st, secret, rows: table.rows().slice(-50), pts: chartDx.data().pts.slice(-60)}),
            reset() {
                Object.assign(st, START); secret = 440 + Math.floor(Math.random() * 250);
                for (const k of ["lam", "d", "a", "N", "L", "hi", "lo", "n", "source", "mode", "rate", "photon", "detect"]) ctrl[k].set(st[k]);
                ctrl.lam.disable(false); answer.set(""); answer.message("");
                table.clear(); chartDx.clear("pts"); opticsChanged(); ctx.hint("");
            },
            destroy() { clearTimeout(chartTimer); },
        };
    },
};
