// Riyaziyyat · Mərkəzi limit teoremi: paylanmanı çəkin, dayağı μ-nün altına qoyun, seçmələr götürün.
// Ortalamalar zəng əyrisinə yığılır, xəta σ/√n ilə azalır, etibarlılıq intervalları μ-nü deyilən payda tutur.
import {BINS, halfWidth, makeRng, moments, needN, needSkew, newRun, preset, push, quantile, runSd, runSkew, sample, sampler, validShape} from "./clt_model.js";
import {CI, HB, RAIL, TOP, X0, X1, createDraw, vOf, xOf} from "./clt_draw.js";

const SHAPES = [{value: "wait", label: "Növbədə gözləmə"}, {value: "uniform", label: "Bərabər"}, {value: "two", label: "İki təpəli"}, {value: "ushape", label: "U şəkilli"}, {value: "own", label: "Öz əyrim"}];
const START = {shape: "wait", n: 5, conf: 95, known: true, zoom: false, curve: true, piv: 5}, CONF = [80, 90, 95, 99], CAP = 20000, MARGIN = 0.1;

export default {
    id: "clt",
    title: "Mərkəzi limit teoremi",
    goal: "İstənilən paylanmadan götürülən seçmələrin ortalamaları niyə zəng əyrisinə yığılır və nəticəyə nə qədər etibar etmək olar?",
    tasks: [
        {id: "balance", text: "Dayağı sürüşdürüb «Növbədə gözləmə» paylanmasını tarazlayın: dayaq ortalamanı (μ) göstərsin"},
        {id: "draw", text: "Zəngə oxşamayan öz paylanmanızı çəkin və ən azı 300 seçmə ilə ortalamaların zəng əyrisinə yığıldığını göstərin"},
        {id: "sqrt", text: "Eyni paylanmada n-in 3 qiymətini (ən böyüyü ən kiçiyindən 9 dəfə çox) ölçün: xəta σ/√n ilə azalsın"},
        {id: "enough", text: "«Növbədə gözləmə» üçün ortalamaların çəpliyi 0,3-dən kiçik olan ən kiçik n-i tapıb jurnala yazın (ən azı 1000 seçmə)"},
        {id: "cover", text: "İki fərqli etibarlılıq səviyyəsində ən azı 500 interval qurun və μ-nü tutma faizlərini müqayisə edin"},
        {id: "plan", text: "95 % etibarlılıqla xəta 0,1-dən çox olmasın deyə neçə ölçü lazım olduğunu hesablayıb yoxlayın (maşın 200-dən çoxunu götürə bilmir)"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fx} = kit, fmt = (v, d) => kit.fmt(v, d).replace("-", "−"), D = createDraw(kit, stage), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, arr = v => (Array.isArray(v) ? v : []), num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
        const st = {...START, n: Math.round(num(sv.n, 1, 200, 5)), piv: num(sv.piv, 0, 10, 5), known: sv.known !== false, zoom: sv.zoom === true, curve: sv.curve !== false}; if (CONF.includes(sv.conf)) st.conf = sv.conf; if (SHAPES.some(s => s.value === sv.shape)) st.shape = sv.shape;
        let w = st.shape === "own" ? (validShape(sv.w) ? sv.w.slice() : preset("two")) : preset(st.shape), m = moments(w), pull = sampler(w), rng = makeRng(Math.floor(Math.random() * 1e9));
        let run = newRun(), ms = [], sds = [], hit = 0, hist = null, pending = 0, anim = null, rain = [], balanced = sv.balanced === true && Math.abs(st.piv - m.mu) < 0.06, tilt = 0, held = "", drawing = null, colNo = 0, q = 2, spent = 0, dirtyShape = false;
        const se = () => m.sd / Math.sqrt(st.n), ivOf = (x, s) => ({m: x, h: halfWidth(q, st.known ? m.sd : s, st.n), get ok() { return Math.abs(this.m - m.mu) <= this.h; }});

        // ── statistika ──────────────────────────────────────────────────────
        function view() { const s = se(); let lo = 0, hi = 10; if (st.zoom) { const r = Math.min(5, 4.2 * s); lo = m.mu - r; hi = m.mu + r; } hist = {lo, hi, bins: new Array(st.zoom ? 56 : 100).fill(0), max: 0, total: 0}; for (const x of ms) bin(x); }
        function bin(x) { hist.total++; const i = Math.floor((x - hist.lo) / (hist.hi - hist.lo) * hist.bins.length); if (i >= 0 && i < hist.bins.length) hist.max = Math.max(hist.max, ++hist.bins[i]); }
        function recount() { q = quantile(st.conf / 100, st.n, st.known || st.n < 2); hit = 0; for (let i = 0; i < ms.length; i++) if (ivOf(ms[i], sds[i]).ok) hit++; chC.clear("c"); chC.guides([{y: st.conf, color: "#c22f24"}]); }
        function restart() { run = newRun(); ms = []; sds = []; pending = 0; anim = null; rain = []; view(); recount(); }
        function take(x, s) { if (ms.length >= CAP) { pending = 0; return; } push(run, x); ms.push(x); sds.push(s); bin(x); if (ivOf(x, s).ok) hit++; const k = ms.length; if (k % (k < 200 ? 5 : k < 2000 ? 40 : 400) === 0) chC.add("c", k, hit / k * 100, 260); }
        const farFromNormal = () => Math.abs(m.skew) > 0.5 || Math.abs(m.kurt) > 0.75;
        function check() { if (st.shape === "own" && ms.length >= 300 && farFromNormal() && Math.abs(runSkew(run)) < 0.3 && st.n >= 5 && !drawnDone) { drawnDone = true; ctx.complete?.("draw"); sound?.play("ding"); ctx.toast("Paylanma zəngə oxşamır, ortalamalar isə zəng əyrisinə yığılır.", {kind: "ok"}); } }
        let drawnDone = false;
        function reshape(id, nw) { st.shape = id; w = nw || preset(id); m = moments(w); pull = sampler(w); balanced = false; drawnDone = false; c.shape.set(id); restart(); }

        // ── seçmə götürmək ──────────────────────────────────────────────────
        function one() { if (anim) finish(); ctx.hint(""); const xs = [], r = sample(pull, st.n, rng, xs); anim = {t: 0, r, balls: xs.map((x, i) => ({x, d: Math.min(0.5, i * (st.n > 12 ? 0.5 / st.n : 0.05)), y0: TOP.y + 18}))}; sound?.play("drop", {volume: 0.4}); }
        function finish() { if (!anim) return; take(anim.r.mean, anim.r.sd); anim = null; check(); }
        function many(k) { finish(); ctx.hint(""); pending = Math.min(CAP - ms.length, pending + k); if (!pending) ctx.toast("Lövhə doldu: 20 000 seçmə. n-i dəyişin və ya sıfırlayın.", {kind: "warn"}); sound?.play("pour", {volume: 0.5}); }
        const hx = v => X0 + (v - hist.lo) / (hist.hi - hist.lo) * (X1 - X0);
        stage.on("update", (dt, real) => {
            const want = Math.max(-0.055, Math.min(0.055, (m.mu - st.piv) * 0.028)); tilt += ((balanced ? 0 : want) - tilt) * Math.min(1, real * 5); if (!dt) return;
            if (anim) { const p = anim.t; anim.t += dt * (st.n > 40 ? 1.3 : 1); if (p < 1.55 && anim.t >= 1.55) sound?.play("clink", {volume: 0.5}); if (anim.t > 2.1) { finish(); ctx.changed(); } }
            if (pending > 0) { let k = Math.min(pending, Math.max(1, Math.ceil(pending * dt * 2.2), Math.round(60 * dt))); pending -= k; while (k--) { const r = sample(pull, st.n, rng); take(r.mean, r.sd); if (rain.length < 90 && k % 3 === 0) rain.push({v: r.mean, t: -Math.random() * 0.1}); } if (pending <= 0) { pending = 0; check(); ctx.changed(); } }
            for (const r of rain) r.t += dt * 2.4; if (rain.length) rain = rain.filter(r => r.t < 1);
        });

        // ── jurnal ──────────────────────────────────────────────────────────
        const no = () => (table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1), val = s => parseFloat(String(s).replace(",", ".").replace("−", "-"));
        let log = arr(sv.log).filter(r => r && typeof r === "object" && typeof r.key === "string" && [r.n, r.k, r.se, r.sd].every(Number.isFinite)).slice(-40);
        const key = () => (st.shape === "own" ? "own:" + m.mu.toFixed(3) + m.sd.toFixed(3) : st.shape);
        function record() {
            if (ms.length < 100) return ctx.toast(`Etibarlı ölçmə üçün ən azı 100 seçmə götürün (indi ${ms.length}).`, {kind: "warn"});
            const s = runSd(run), k = runSkew(run); table.add([no(), SHAPES.find(x => x.value === st.shape).label, st.n, ms.length, fmt(s, 3), fmt(se(), 3), fmt(k, 2), `${st.conf} %${st.known ? "" : " (s ilə)"}`, fmt(hit / ms.length * 100, 1)]); log.push({key: key(), n: st.n, k: ms.length, se: s, sd: m.sd, conf: st.conf, known: st.known}); log = log.slice(-40); chS.add("p", 1 / Math.sqrt(st.n), s / m.sd, 40); sound?.play("tick");
            const same = log.filter(r => r.key === key() && r.k >= 300), ns = same.map(r => r.n); if (new Set(ns).size >= 3 && Math.max(...ns) / Math.min(...ns) >= 9) { ctx.complete?.("sqrt"); }
            if (st.shape === "wait" && ms.length >= 1000) { const need = needSkew(m.skew); if (st.n >= need && st.n <= Math.ceil(need * 1.25)) { ctx.complete?.("enough"); ctx.toast(`Çəplik 1/√n kimi azalır: ${fmt(m.skew, 2)}/√${st.n} = ${fmt(m.skew / Math.sqrt(st.n), 2)}.`, {kind: "ok"}); } else if (st.n > need) ctx.toast("Çəplik kifayət qədər kiçikdir, amma daha kiçik n də bəs edir.", {kind: "warn"}); else if (st.n > need / 4) ctx.toast(`Çəplik hələ böyükdür (nəzəri ${fmt(m.skew / Math.sqrt(st.n), 2)}). n-i artırın.`, {kind: "warn"}); }
            const cv = log.filter(r => r.k >= 500 && r.known !== false); if (st.known && new Set(cv.map(r => r.conf)).size >= 2) ctx.complete?.("cover"); ctx.changed();
        }
        function plan(text) {
            const v = val(text), need = needN(m.sd, MARGIN, 0.95); if (!Number.isFinite(v)) return inp.message("Tam ədəd yazın.", "error");
            if (!balanced) return inp.message("Əvvəl dayağı tarazlayın: σ bundan sonra göstərilir.", "error");
            if (Math.abs(v / need - 1) <= 0.03) { inp.message(`Doğrudur: n = (1,96·σ/0,1)² ≈ ${need}.`, "ok"); ctx.complete?.("plan"); sound?.play("ding"); ctx.changed(); } else { sound?.play("error", {volume: 0.4}); inp.message(v < need ? "Azdır: bu n ilə xəta 0,1-dən böyük qalır." : "Çoxdur: daha az ölçü də bəs edir.", "error"); }
        }

        // ── səhnə ──────────────────────────────────────────────────────────
        const near = p => Math.abs(p.x - xOf(st.piv)) < 40 && p.y > TOP.y + 6 && p.y < 312, onBoard = p => p.x >= X0 && p.x <= X1 && p.y >= TOP.y - TOP.h - 14 && p.y <= TOP.y + 6;
        stage.on("background", g => {
            D.room(g, stage.W, stage.H); D.board(g, w, st.piv, tilt, {ok: balanced, active: held === "piv", hover: drawing || (stage.pointer.inside && onBoard(stage.pointer) ? stage.pointer : null)}); D.rail(g); D.hist(g, hist, {mu: m.mu, se: se()}, st.curve && (balanced || ms.length >= 30)); D.axis(g, HB.y, hist.lo, hist.hi, D.INK);
            if (!ms.length && !anim && !pending) D.text(g, "Seçmələrin ortalamaları bura yığılacaq", 420, 550, 17, "#6b5a45"); else D.text(g, `${ms.length} ortalama, n = ${st.n}`, X0, 440, 15, D.INK, "left");
            for (const r of rain) if (r.t > 0) { const t = r.t, x = xOf(r.v) + (hx(r.v) - xOf(r.v)) * t; if (x > X0 - 4 && x < X1 + 4) D.coin(g, x, RAIL + 12 + (HB.y - RAIL - 20) * t * t, 5); }
            if (anim) {
                const T = anim.t, mx = xOf(anim.r.mean), r = st.n > 60 ? 5 : st.n > 20 ? 6.5 : 8.5; if (T < 1.55) for (const b of anim.balls) { const f = fx.clamp((T - b.d) / 0.45, 0, 1), s = fx.clamp((T - 1.05) / 0.45, 0, 1), k = s * s * (3 - 2 * s); if (T < b.d) continue; const bounce = f >= 1 ? Math.abs(Math.sin((T - b.d - 0.45) * 14)) * 12 * Math.exp(-(T - b.d - 0.45) * 9) : 0; D.ball(g, xOf(b.x) + (mx - xOf(b.x)) * k, b.y0 + (RAIL - r + 6 - b.y0) * f * f - bounce, r); }
                else { const f = fx.clamp((T - 1.6) / 0.45, 0, 1); D.coin(g, mx + (hx(anim.r.mean) - mx) * f, RAIL - 6 + (HB.y - RAIL - 8) * f * f, 15); }
            }
            const list = []; for (let i = ms.length - 1; i >= 0 && list.length < CI.n; i--) list.push(ivOf(ms[i], sds[i])); D.intervals(g, list, m.mu, {span: Math.max(0.05, 3.4 * halfWidth(quantileZ, m.sd, st.n)), conf: st.conf, cover: ms.length ? hit / ms.length : 0, hit, total: ms.length});
        });
        const quantileZ = 1.3;
        stage.add({z: 5, cursor: "crosshair", hit: onBoard, onPointerDown(p0) {
            let last = null; const paint = p => { const i = fx.clamp(Math.floor((p.x - X0) / (X1 - X0) * BINS), 0, BINS - 1), v = fx.clamp((TOP.y - p.y) / TOP.h, 0, 1), a = last?.i ?? i, b = last?.v ?? v, k = Math.max(1, Math.abs(i - a)); for (let j = 0; j <= k; j++) w[Math.round(a + (i - a) * j / k)] = b + (v - b) * j / k; last = {i, v}; drawing = p; dirtyShape = true; if (w.reduce((s, x) => s + x, 0) > 0.2) { m = moments(w); balanced = false; } };
            w = w.slice(); ctx.hint(""); paint(p0); return {move: paint, up() { drawing = null; commit(); }}; }});
        function commit() { if (!dirtyShape) return; dirtyShape = false; if (w.reduce((a, b) => a + b, 0) <= 0.2) w = preset("two"); reshape("own", w); ctx.changed(); }
        stage.add({z: 10, cursor: "ew-resize", hit: near, onPointerDown(p0) { const off = p0.x - xOf(st.piv); held = "piv"; ctx.hint(""); return {move(p) { setPiv(vOf(p.x - off)); }, up() { held = ""; settle(); }}; }});
        function setPiv(v) { st.piv = fx.clamp(v, 0, 10); balanced = false; c.piv.set(st.piv); }
        function settle() { if (Math.abs(st.piv - m.mu) < 0.12) { st.piv = m.mu; c.piv.set(st.piv); balanced = true; sound?.play("ding", {volume: 0.7}); if (st.shape === "wait") ctx.complete?.("balance"); ctx.toast(`Tarazlıq: μ = ${fmt(m.mu, 2)}, σ = ${fmt(m.sd, 2)}. Ortalama paylanmanın ağırlıq mərkəzidir.`, {kind: "ok"}); } else { sound?.play("thud", {volume: 0.4}); ctx.hint(st.piv < m.mu ? "Taxta sağa əyilir: dayağı sağa çəkin." : "Taxta sola əyilir: dayağı sola çəkin."); } ctx.changed(); }

        // ── panel ──────────────────────────────────────────────────────────
        const c = {}, end = {onChange: () => ctx.changed()}, read = ctx.side.section("Ölçmələr").readouts([{id: "mu", label: "Paylanma: μ; σ", color: "#c65a34", wide: true}, {id: "x", label: "Ortalamaların ortası", digits: 3}, {id: "se", label: "Ölçülən xəta (SE)", digits: 3, color: "#3f7fb5"}, {id: "th", label: "σ/√n"}, {id: "sk", label: "Çəplik"}, {id: "h", label: "Son interval", color: "#2b7f5c", wide: true}]);
        const go = ctx.side.section("Seçmə"); c.n = go.slider({label: "Seçmənin həcmi n", min: 1, max: 200, step: 1, value: st.n, digits: 0, onInput: v => { st.n = v; restart(); }, ...end}); const r1 = go.row(); r1.button({label: "1 seçmə", kind: "primary", onClick: one}); r1.button({label: "+100", onClick: () => many(100)}); r1.button({label: "+1000", onClick: () => many(1000)}); go.button({label: "Jurnala yaz", kind: "primary", onClick: record});
        const pp = ctx.side.section("Paylanma"); c.shape = pp.chips({label: "Hazır formalar (üstündə barmaqla da çəkmək olar)", options: SHAPES, value: st.shape, onChange: v => { reshape(v, v === "own" ? w.slice() : null); ctx.changed(); }}); c.piv = pp.slider({label: "Dayağın yeri", min: 0, max: 10, step: 0.05, value: st.piv, digits: 2, onInput: v => { st.piv = v; balanced = false; }, onChange: settle});
        c.col = pp.slider({label: "Sütun №", min: 1, max: BINS, step: 1, value: 1, digits: 0, onInput: v => { colNo = v - 1; c.colh.set(w[colNo]); }}); c.colh = pp.slider({label: "Sütunun hündürlüyü", min: 0, max: 1, step: 0.05, value: w[0], digits: 2, onInput: v => { w = w.slice(); w[colNo] = v; dirtyShape = true; }, onChange: commit});
        const iv = ctx.side.section("Etibarlılıq intervalı"); c.conf = iv.chips({label: "Etibarlılıq səviyyəsi", options: CONF.map(v => ({value: v, label: v + " %"})), value: st.conf, onChange: v => { st.conf = v; recount(); ctx.changed(); }}); c.known = iv.chips({label: "σ haradan götürülür?", options: [{value: true, label: "σ məlumdur (z)"}, {value: false, label: "Seçmədən s (t)"}], value: st.known, onChange: v => { st.known = v; recount(); ctx.changed(); }});
        const inp = iv.input({label: "Xəta ≤ 0,1 üçün n (95 %)", placeholder: "məsələn, 900", submitLabel: "Yoxla", onSubmit: plan, maxLength: 8});
        const vw = ctx.side.section("Görünüş"); c.zoom = vw.toggle({label: "Histoqramı böyüt (μ ± 4 xəta)", value: st.zoom, onChange: v => { st.zoom = v; view(); ctx.changed(); }}); c.curve = vw.toggle({label: "Normal əyrini göstər", value: st.curve, onChange: v => { st.curve = v; ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Hər seçmə paylanmadan təsadüfi götürülmüş n müstəqil ölçüdür. Onların ortalaması x̄ aşağıdakı histoqrama bir vahid əlavə edir. Teorem deyir: σ sonludursa, n böyüdükcə x̄-lərin paylanması ortası μ, xətası σ/√n olan normal əyriyə yaxınlaşır, ilkin forma fərq etmir. İnterval x̄ ± z·σ/√n düsturu ilə qurulur; σ məlum deyilsə, onun yerinə seçmənin s kənarlaşması və Styudentin t əmsalı götürülür. 95 % o deməkdir ki, çoxlu təkrarda intervalların təxminən 95 %-i μ-nü tutur. Kiçik n və çəp paylanmada bu faiz bir qədər fərqlənir.");
        const chS = ctx.bottom.chart({title: "Xəta n ilə necə azalır? (xətt: nəzəriyyə)", x: {label: "1/√n", min: 0, max: 1}, y: {label: "SE / σ", min: 0, max: 1.1}, series: [{id: "l", color: "#c22f24"}, {id: "p", color: "#3f7fb5", type: "dots"}]}), chC = ctx.bottom.chart({title: "μ-nü tutan intervalların faizi", x: {label: "seçmə sayı", min: 0}, y: {label: "%", min: 60, max: 100}, series: [{id: "c", color: "#2b7f5c"}]}); chS.set("l", [[0, 0], [1, 1]]);
        const table = ctx.bottom.table({columns: ["#", "Paylanma", "n", "Seçmə sayı", "SE ölçülən", "σ/√n", "Çəplik", "Səviyyə", "μ-nü tutub, %"]}); table.load(arr(sv.rows).filter(r => Array.isArray(r) && r.length === 9)); chS.set("p", log.map(r => [1 / Math.sqrt(r.n), r.se / r.sd]));
        let tk = 0; stage.on("overlay", () => { if (++tk % 6) return; const k = ms.length; read.set("mu", balanced ? `${fmt(m.mu, 2)}; ${fmt(m.sd, 2)}` : "dayağı tarazlayın"); read.set("x", k ? run.mean : "—"); read.set("se", k > 1 ? runSd(run) : "—"); read.set("th", balanced ? fmt(se(), 3) : "—"); read.set("sk", k > 9 ? fmt(runSkew(run), 2) : "—"); const l = k && ivOf(ms[k - 1], sds[k - 1]); read.set("h", l ? `${fmt(l.m, 2)} ± ${fmt(l.h, 2)}` : "—"); });
        restart(); if (!ctx.saved) ctx.hint("Mavi dayağı çəkib taxtanı tarazlayın, sonra «1 seçmə» düyməsini basın.");
        return {
            save: () => ({...st, w: st.shape === "own" ? w.map(v => Math.round(v * 1000) / 1000) : null, balanced, rows: table.rows().slice(-40), log}),
            reset() { Object.assign(st, START); for (const k of ["n", "conf", "known", "piv"]) c[k].set(st[k]); c.zoom.set(false); c.curve.set(true); log = []; table.clear(); chS.clear("p"); inp.set(""); inp.message(""); reshape("wait"); ctx.hint(""); },
            destroy() { pending = 0; anim = null; rain = []; },
        };
    },
};
