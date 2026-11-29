// Riyaziyyat · Vahid çevrə və sinusoid. Model: radiusu 1 olan çevrədə θ bucağına uyğun
// P(cos θ; sin θ) nöqtəsi; sin θ — şaquli, cos θ — üfüqi proyeksiya, tg θ = sin θ / cos θ —
// x = 1 toxunanı üzərində (1; tg θ) nöqtəsi (cos θ = 0 olduqda təyin olunmur). r = 1 olduğundan
// qövs uzunluğu = θ (radian), buna görə açılmış qrafikdə x = θ. sin²θ + cos²θ = 1 (Pifaqor).
// Fırlanma: θ(t) = θ₀ ± ω·t. Çevrilmələr: y = A·sin(ωx + φ) + D — amplituda |A|, period T = 2π/ω,
// faza sürüşməsi x₀ = −φ/ω, orta xətt y = D. «Dalğanı tut»: [−π; 3π] üzrə RMS fərq ≤ 0,10.
import {COLORS as K, DEG, LEVELS, TAU, diff, eqText, exact, fmtN, fmtS, norm, period, piFrac, quadrant, radText, randomTarget, rms, ROMAN, shiftOf, shiftText, tanOf, waveY, wrapPi} from "./unitcircle_math.js";
import {BINS, C, G, board, drawCircle, drawCircleCards, drawGraph, gx} from "./unitcircle_draw.js";
import {XMAX, XMIN, drawWave, drawWaveCards, peakX, pickWave, wx, wy} from "./unitcircle_wave.js";

const MODES = [{value: "circle", label: "Vahid çevrə"}, {value: "transform", label: "Çevrilmələr"}, {value: "match", label: "Dalğanı tut"}];
const SNAPS = [{value: "free", label: "Sərbəst"}, {value: "special", label: "Xüsusi bucaqlar"}, {value: "step", label: "Hər 15°"}];
const JUMPS = [0, 30, 45, 60, 90, 120, 135, 150, 180, 270].map(d => ({value: d, label: `${d}°`}));
const RUNS = 6;
const DEFAULT_P = {A: 1, w: 1, phi: 0, D: 0};
const HOW = {
    circle: "P nöqtəsini çevrə üzrə sürükləyin (və ya çevrənin istənilən yerinə basın). Qırmızı parça — sin θ, mavi — cos θ, yaşıl — tg θ. Sağdakı qrafikdə markeri çəkərək də bucağı dəyişə bilərsiniz. «Oynat» nöqtəni ω sürəti ilə fırladır və sinusoidi canlı çəkir.",
    transform: "Narıncı A tutacağını yuxarı-aşağı çəkin — amplituda, sağa-sola — faza. Bənövşəyi rombu çəkin — period (ω). Orta xətti və ya əyrinin özünü sürükləyin — D və φ. Aşağıdakı fırlanan vektor dalğanın vahid çevrə ilə əlaqəsini göstərir.",
    match: "Qırıq yaşıl xətt hədəf dalğadır. Öz bənövşəyi dalğanızı tutacaqlarla və ya sürgülərlə onun üstünə gətirin. Fərq (RMS) 0,10-dan az olduqda dalğa tutulmuş sayılır.",
};

const HINTS = {
    circle: "P nöqtəsini çevrə üzrə sürükləyin — sin, cos və tg necə dəyişir?",
    transform: "Narıncı A nöqtəsini, bənövşəyi rombu, orta xətti və ya əyrinin özünü sürükləyin.",
    match: "Bənövşəyi dalğanı qırıq yaşıl hədəfin üstünə gətirin.",
};

export default {
    id: "unitcircle",
    title: "Vahid çevrə və sinusoid",
    goal: "Nöqtəni vahid çevrə üzrə fırladın, sin, cos və tg-nin necə yarandığını görün, sonra y = A·sin(ωx + φ) + D dalğasını əllə qurun.",
    tasks: [
        {id: "angle-60", text: "Nöqtəni 60°-yə qoyun və sin, cos qiymətlərini jurnala yazın"},
        {id: "tan-undefined", text: "tg θ-nın təyin olunmadığı bucağı tapın"},
        {id: "full-period", text: "Nöqtəni tam dövr fırladıb sin və cos qrafiklərinin bir tam periodunu çəkin"},
        {id: "amp-period", text: "«Çevrilmələr» rejimində A = 2 və period T = π olan dalğa qurun"},
        {id: "match-3", text: "«Dalğanı tut» rejimində 3 hədəf dalğanı uyğunlaşdırın"},
        {id: "conclude", text: "Dörd rübün hər birindən bucaq qeyd edin (ən azı 6 sətir) və sin, cos, tg işarələrini müqayisə edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const {clamp} = kit.fx;
        const sv = ctx.saved || {};
        const st = {
            mode: "circle", theta: 30 * DEG, snap: "special", omega: 1, dir: 1, playing: false,
            show: {tan: true, tri: true, astc: true, labels: true, ghost: false, tanGraph: false},
            p: {...DEFAULT_P}, wsnap: true, base: true, wx: 4, peakNear: Math.PI, perSide: 1,
            level: "easy", target: null, solved: false, count: 0,
        };
        const trace = new Uint8Array(BINS);
        for (const k of ["mode", "snap", "omega", "dir", "wsnap", "base", "level", "solved", "count"]) if (sv[k] !== undefined) st[k] = sv[k];
        if (Number.isFinite(sv.theta)) st.theta = norm(sv.theta);
        if (sv.show) Object.assign(st.show, sv.show);
        if (validP(sv.p)) st.p = {...sv.p};
        if (validP(sv.target)) st.target = {...sv.target};
        if (Number.isFinite(sv.wx)) st.wx = clamp(sv.wx, XMIN, XMAX);
        if (Number.isFinite(sv.peakNear)) st.peakNear = sv.peakNear;
        if (typeof sv.trace === "string") unpack(sv.trace);
        if (!MODES.some(m => m.value === st.mode)) st.mode = "circle";
        st.count = Math.max(0, st.count | 0);
        if (!st.target) st.target = randomTarget(st.level, st.p, XMIN, XMAX);
        let hover = null, active = null, anim = null, solvedFlash = 0, chartDirty = true, chartTimer = 0, fullBefore = isFull();
        const match = {rms: 1, score: 0, get solved() { return st.solved; }, get count() { return st.count; }};

        const num = (v, d) => { const t = kit.fmt(v, d); return t.includes(",") ? t.replace(/,?0+$/, "") : t; };
        let lastSettled = null;
        function validP(p) { return p && ["A", "w", "phi", "D"].every(k => Number.isFinite(p[k])) && p.w > 0; }
        function pack() { let s = ""; for (let i = 0; i < BINS; i += 4) s += ((trace[i] | trace[i + 1] << 1 | trace[i + 2] << 2 | trace[i + 3] << 3)).toString(16); return s; }
        function unpack(s) { for (let i = 0; i < s.length && i * 4 < BINS; i++) { const v = parseInt(s[i], 16) || 0; for (let b = 0; b < 4; b++) trace[i * 4 + b] = (v >> b) & 1; } }
        function isFull() { return trace.every(v => v === 1); }
        const degOf = th => norm(th) / DEG;
        const bin = th => Math.min(BINS - 1, Math.floor(norm(th) / TAU * BINS));
        if (!ctx.saved) for (let i = 0; i <= bin(st.theta); i++) trace[i] = 1;

        // ── izləmə (trace) ───────────────────────────────────────────────
        function markLinear(a, b) {
            const n = Math.ceil(Math.abs(b - a) / (TAU / BINS / 2)) + 1;
            for (let i = 0; i <= n; i++) trace[bin(a + (b - a) * i / n)] = 1;
            chartDirty = true;
        }
        function markShortest(a, b) { markLinear(a, a + diff(a, b)); }
        function setTheta(t, how = "short") {
            const old = st.theta, nt = norm(t);
            if (how === "short") markShortest(old, nt); else if (how === "linear") markLinear(old, t);
            st.theta = nt;
            const full = isFull();
            if (full && !fullBefore) {
                ctx.complete?.("full-period");
                ctx.toast("Tam period çəkildi: sin və cos 2π-dən bir təkrarlanır.", {kind: "ok"});
            }
            fullBefore = full;
        }
        function snapAngle(t) {
            const d = degOf(t);
            if (st.snap === "step") return Math.round(d / 15) * 15 * DEG;
            if (st.snap === "special") {
                let best = null;
                for (let s = 0; s <= 360; s += 15) {
                    if (s % 30 && s % 45) continue;
                    if (Math.abs(d - s) < 5 && (best == null || Math.abs(d - s) < Math.abs(d - best))) best = s;
                }
                if (best != null) return (best % 360) * DEG;
            }
            return Math.round(d * 10) / 10 * DEG;
        }
        function settle() {
            const was = lastSettled;
            lastSettled = Math.round(degOf(st.theta) * 10);
            if (Math.abs(Math.cos(st.theta)) < 0.003 && was !== lastSettled) {
                ctx.complete?.("tan-undefined");
                ctx.toast(`tg ${fmtN(degOf(st.theta), 0)}° təyin olunmayıb: cos θ = 0, sıfıra bölmək olmaz.`, {kind: "ok"});
            }
            ctx.changed();
        }
        function jumpTo(deg) {
            stopPlay();
            const to = deg * DEG;
            anim = {from: st.theta, d: diff(st.theta, to), t: 0, dur: 0.35 + Math.abs(diff(st.theta, to)) * 0.18};
        }

        // ── seçim (hit test) ─────────────────────────────────────────────
        function pick(p) {
            if (st.mode !== "circle") return pickWave(p, {p: st.p, wx: st.wx, grabPeak: peakX(st.p, st.peakNear), perSide: st.perSide});
            const P = {x: C.x + Math.cos(st.theta) * C.R, y: C.y - Math.sin(st.theta) * C.R};
            if (Math.hypot(p.x - P.x, p.y - P.y) < 24) return {kind: "point"};
            const r = Math.hypot(p.x - C.x, p.y - C.y);
            if (Math.abs(r - C.R) < 16) return {kind: "ring"};
            if (p.x > G.x0 - 12 && p.x < gx(TAU) + 14 && p.y > G.top - 12 && p.y < G.bottom + 18) return {kind: "graph"};
            return null;
        }
        const angleAt = q => Math.atan2(-(q.y - C.y), q.x - C.x);

        stage.add({
            z: 10, x: 0, y: 0,
            hit: p => !!pick(p),
            get cursor() { return hover ? (hover.kind === "ring" ? "pointer" : hover.kind === "marker" || hover.kind === "graph" ? "ew-resize" : "grab") : "default"; },
            onPointerDown(p) {
                const t = pick(p);
                if (!t) return null;
                ctx.hint("");
                active = t;
                const done = () => { active = null; syncWave(); settle(); };
                if (st.mode === "circle") {
                    stopPlay(); anim = null;
                    if (t.kind === "graph") {
                        const scrub = q => setTheta(snapAngle(clamp((q.x - G.x0) / G.kx, 0, TAU - 1e-9)), "linear");
                        scrub(p);
                        return {move: scrub, up: done};
                    }
                    const rot = q => setTheta(snapAngle(angleAt(q)));
                    if (t.kind === "ring") rot(p);
                    return {move: rot, up: done};
                }
                return waveGesture(t, p, done);
            },
        });

        function waveGesture(t, p0, done) {
            const P0 = {...st.p}, near0 = st.peakNear, w0 = {x: wx(p0.x), y: wy(p0.y)};
            const sA = v => (st.wsnap ? Math.round(v * 4) / 4 : Math.round(v * 100) / 100);
            const sPhi = v => wrapPi(st.wsnap ? Math.round(v / (15 * DEG)) * 15 * DEG : v);
            const move = {
                peak: q => {
                    const x = wx(q.x), y = wy(q.y);
                    st.p.A = clamp(sA(y - st.p.D), -3, 3);
                    st.p.phi = sPhi(Math.PI / 2 - st.p.w * x);
                    st.peakNear = x;
                },
                period: q => {
                    const T = clamp(Math.abs(wx(q.x) - t.xp) / t.mult, Math.PI / 2, 4 * Math.PI);
                    let w = TAU / T;
                    w = clamp(st.wsnap ? Math.round(w * 4) / 4 : Math.round(w * 100) / 100, 0.5, 4);
                    st.p.w = w;
                    st.p.phi = wrapPi(Math.PI / 2 - w * t.xp);
                    st.peakNear = t.xp; st.perSide = wx(q.x) < t.xp ? -1 : 1;
                },
                mid: q => { st.p.D = clamp(sA(P0.D + wy(q.y) - w0.y), -2, 2); },
                curve: q => {
                    const dx = wx(q.x) - w0.x;
                    st.p.phi = sPhi(P0.phi - P0.w * dx);
                    st.p.D = clamp(sA(P0.D + wy(q.y) - w0.y), -2, 2);
                    st.peakNear = near0 + dx;
                },
                marker: q => { stopPlay(); st.wx = clamp(wx(q.x), XMIN, XMAX); },
            }[t.kind];
            if (!move) return null;
            if (t.kind === "marker") move(p0);
            return {move: q => { move(q); syncWave(true); }, up: done};
        }

        // ── panel ────────────────────────────────────────────────────────
        const modeChips = ctx.side.section("Rejim").chips({options: MODES, value: st.mode, onChange: v => setMode(v, true)});
        const secCR = ctx.side.section("Ölçmələr");
        const rc = secCR.readouts([
            {id: "deg", label: "Bucaq θ", unit: "°", color: K.angle}, {id: "rad", label: "θ, radian", color: K.angle},
            {id: "sin", label: "sin θ", digits: 3, color: K.sin}, {id: "cos", label: "cos θ", digits: 3, color: K.cos},
            {id: "tan", label: "tg θ", digits: 3, color: K.tan}, {id: "id", label: "sin²θ + cos²θ", digits: 3, color: "#0ea5e9"},
        ]);
        const secWR = ctx.side.section("Dalğanın xassələri");
        const rw = secWR.readouts([
            {id: "amp", label: "Amplituda |A|", color: K.angle}, {id: "T", label: "Period T", color: "#6d28d9"},
            {id: "x0", label: "Faza sürüşməsi", color: "#0284c7"}, {id: "D", label: "Orta xətt D", color: "#475569"},
            {id: "range", label: "Qiymətlər çoxluğu", wide: true},
        ]);
        const secAng = ctx.side.section("Bucaq");
        const snapChips = secAng.chips({label: "Tutma", options: SNAPS, value: st.snap, onChange: v => { st.snap = v; ctx.changed(); }});
        const jumpChips = secAng.chips({label: "Xüsusi bucağa keç", options: JUMPS, value: null, onChange: v => jumpTo(v)});
        const stepRow = secAng.row();
        stepRow.button({label: "−15°", onClick: () => jumpTo(Math.round((degOf(st.theta) - 15) / 15) * 15)});
        stepRow.button({label: "+15°", onClick: () => jumpTo(Math.round((degOf(st.theta) + 15) / 15) * 15)});
        const secPar = ctx.side.section("Parametrlər", {note: "y = A·sin(ωx + φ) + D"});
        const sl = {
            A: secPar.slider({label: "Amplituda A", min: -3, max: 3, step: 0.05, value: st.p.A, digits: 2, onInput: v => setParam("A", v), onChange: () => ctx.changed()}),
            w: secPar.slider({label: "Bucaq tezliyi ω", min: 0.5, max: 4, step: 0.05, value: st.p.w, digits: 2, onInput: v => setParam("w", v), onChange: () => ctx.changed()}),
            phi: secPar.slider({label: "Başlanğıc faza φ", min: -180, max: 180, step: 1, value: Math.round(st.p.phi / DEG),
                format: v => `${piFrac(v * DEG, 36) ?? fmtN(v * DEG, 2)} (${fmtN(v, 0)}°)`, onInput: v => setParam("phi", v * DEG), onChange: () => ctx.changed()}),
            D: secPar.slider({label: "Şaquli sürüşmə D", min: -2, max: 2, step: 0.05, value: st.p.D, digits: 2, onInput: v => setParam("D", v), onChange: () => ctx.changed()}),
        };
        const wsnapToggle = secPar.toggle({label: "Dəyirmi qiymətlərə tut (A, D: 0,25; φ: 15°)", value: st.wsnap, onChange: v => { st.wsnap = v; ctx.changed(); }});
        const baseToggle = secPar.toggle({label: "Əsas qrafik y = sin x", value: st.base, onChange: v => { st.base = v; ctx.changed(); }});
        const parRow = secPar.row();
        parRow.button({label: "y = sin x-ə qaytar", onClick: () => { st.p = {...DEFAULT_P}; st.peakNear = Math.PI; syncWave(); ctx.changed(); }});
        const secMatch = ctx.side.section("Dalğanı tut");
        const levelChips = secMatch.chips({label: "Çətinlik", options: LEVELS, value: st.level, onChange: v => { st.level = v; newTarget(); }});
        const matchRow = secMatch.row();
        matchRow.button({label: "Yeni dalğa", kind: "primary", onClick: () => newTarget()});
        matchRow.button({label: "İpucu", onClick: () => giveHint()});
        const secMove = ctx.side.section("Fırlanma");
        const omegaSlider = secMove.slider({label: "Bucaq sürəti", min: 0.25, max: 3, step: 0.05, value: st.omega, unit: "rad/s", digits: 2,
            onInput: v => { st.omega = v; }, onChange: () => ctx.changed()});
        const dirChips = secMove.chips({label: "İstiqamət", options: [{value: 1, label: "↺ Saat əqrəbinin əksinə"}, {value: -1, label: "↻ Saat əqrəbi üzrə"}], value: st.dir,
            onChange: v => { st.dir = v; ctx.changed(); }});
        const moveRow = secMove.row();
        const playBtn = moveRow.button({label: "Oynat", icon: "▶", kind: "primary", onClick: () => (st.playing ? stopPlay() : startPlay())});
        const clearBtn = moveRow.button({label: "İzi təmizlə", onClick: () => { trace.fill(0); fullBefore = false; chartDirty = true; ctx.changed(); }});
        const secView = ctx.side.section("Görünüş");
        const viewToggles = [
            ["tan", "tg θ toxunanı"], ["tri", "İstinad üçbucağı"], ["astc", "Rüb işarələri"], ["labels", "Bucaq bölgüləri"],
            ["ghost", "Tam qrafik (kölgə)"], ["tanGraph", "tg θ qrafiki"],
        ].map(([k, label]) => [k, secView.toggle({label, value: st.show[k], onChange: v => { st.show[k] = v; ctx.changed(); }})]);
        const secLog = ctx.side.section("Jurnal");
        const logBtn = secLog.button({label: "Qiyməti jurnala yaz", kind: "primary", onClick: () => (st.mode === "circle" ? logAngle() : logWave())});
        const how = ctx.side.section("Necə işləyir").note(HOW[st.mode]);

        const runSeries = [];
        for (let i = 0; i < RUNS; i++) runSeries.push({id: "s" + i, color: K.sin}, {id: "c" + i, color: K.cos});
        const chartTrace = ctx.bottom.chart({title: "Çəkilmiş qrafiklər: sin θ və cos θ", x: {label: "θ, °", min: 0, max: 360}, y: {label: "qiymət", min: -1.2, max: 1.2}, series: runSeries});
        chartTrace.guides([{y: 0, color: "#94a3b8"}, {x: 90}, {x: 180}, {x: 270}]);
        const chartRec = ctx.bottom.chart({title: "Jurnaldakı qiymətlər nəzəri əyrilərlə", x: {label: "θ, °", min: 0, max: 360}, y: {label: "qiymət", min: -1.2, max: 1.2},
            series: [{id: "sinT", color: "rgba(225,29,72,.35)"}, {id: "cosT", color: "rgba(37,99,235,.35)"}, {id: "sin", color: K.sin, type: "dots"}, {id: "cos", color: K.cos, type: "dots"}]});
        const curveT = fn => Array.from({length: 73}, (_, i) => [i * 5, fn(i * 5 * DEG)]);
        chartRec.set("sinT", curveT(Math.sin)); chartRec.set("cosT", curveT(Math.cos));
        const chartWave = ctx.bottom.chart({title: "Dalğa: y = A·sin(ωx + φ) + D", x: {label: "x, rad", min: XMIN, max: XMAX}, y: {label: "y", min: -5, max: 5},
            series: [{id: "base", color: "rgba(100,116,139,.45)"}, {id: "target", color: K.target}, {id: "cur", color: K.wave}]});
        chartWave.guides([{y: 0, color: "#94a3b8"}, {x: 0, color: "#94a3b8"}]);
        let waveSig = "";
        const table = ctx.bottom.table({columns: ["#", "θ, °", "θ, rad", "sin θ", "cos θ", "tg θ", "sin²θ + cos²θ", "Rüb"], empty: "Bucağı qurun və «Qiyməti jurnala yaz» düyməsini basın."});
        const waves = ctx.bottom.table({columns: ["#", "Funksiya", "|A|", "T", "x₀ = −φ/ω", "D", "Nəticə"], empty: "Qurduğunuz və tutduğunuz dalğalar burada görünəcək."});
        [table, waves].forEach(t => { t.el.style.gridColumn = "1 / -1"; });
        if (sv.rows) table.load(sv.rows);
        if (sv.waves) waves.load(sv.waves);
        if (sv.rec) { chartRec.set("sin", sv.rec.sin || []); chartRec.set("cos", sv.rec.cos || []); }

        function setParam(k, v) {
            const sn = st.wsnap;
            if (k === "A" || k === "D") v = sn ? Math.round(v * 4) / 4 : v;
            if (k === "w") v = sn ? Math.max(0.5, Math.round(v * 4) / 4) : v;
            if (k === "phi") v = sn ? Math.round(v / (15 * DEG)) * 15 * DEG : v;
            st.p[k] = v;
            ctx.hint("");
            if (k === "w" || k === "phi") st.peakNear = peakX(st.p, st.peakNear);
            syncWave(true);
        }
        function syncWave(live) {
            sl.A.set(st.p.A); sl.w.set(st.p.w); sl.phi.set(Math.round(st.p.phi / DEG)); sl.D.set(st.p.D);
            if (Math.abs(Math.abs(st.p.A) - 2) < 0.01 && Math.abs(period(st.p) - Math.PI) < 0.01 && st.mode === "transform") {
                if (!st.ampDone) { st.ampDone = true; ctx.complete?.("amp-period"); ctx.toast("A = 2, T = π: y = 2·sin(2x …) — dalğa iki dəfə hündür və iki dəfə sıxdır.", {kind: "ok"}); }
            } else st.ampDone = false;
            if (!live) checkMatch();
        }
        function checkMatch() {
            if (st.mode !== "match" || !st.target) return;
            match.rms = rms(st.p, st.target, XMIN, XMAX);
            match.score = 1 / (1 + (match.rms / 0.6) ** 2);
            if (!st.solved && match.rms <= 0.1) {
                st.solved = true; st.count += 1; solvedFlash = 1.6;
                ctx.toast(`Dalğa tutuldu! ${eqText(st.target)}  ·  Həll edilib: ${st.count}`, {kind: "ok", action: {label: "Yeni dalğa", onClick: () => newTarget()}});
                ctx.announce(`Dalğa tutuldu. Cəmi ${st.count}.`);
                waveRow(st.target, `Tutuldu · ${LEVELS.find(l => l.value === st.level)?.label ?? ""} · RMS ${kit.fmt(match.rms, 3)}`);
                if (st.count >= 3) ctx.complete?.("match-3");
                ctx.changed();
            }
        }
        function newTarget() {
            st.target = randomTarget(st.level, st.p, XMIN, XMAX);
            st.solved = false; match.rms = rms(st.p, st.target, XMIN, XMAX); match.score = 1 / (1 + (match.rms / 0.6) ** 2);
            if (st.mode !== "match") setMode("match", true);
            ctx.changed();
        }
        function giveHint() {
            const p = st.p, t = st.target;
            if (!t) return;
            let msg;
            if (Math.abs(Math.abs(p.A) - Math.abs(t.A)) > 0.12) msg = Math.abs(p.A) < Math.abs(t.A) ? "Amplitudanı artırın — hədəf daha hündürdür." : "Amplitudanı azaldın — hədəf daha alçaqdır.";
            else if (Math.abs(p.D - t.D) > 0.12) msg = p.D < t.D ? "Orta xətti yuxarı qaldırın (D-ni artırın)." : "Orta xətti aşağı salın (D-ni azaldın).";
            else if (Math.abs(p.w - t.w) > 0.06) msg = p.w < t.w ? "Hədəfin periodu daha qısadır — ω-nı artırın." : "Hədəfin periodu daha uzundur — ω-nı azaldın.";
            else {
                const dx = shiftOf(t) - shiftOf(p), T = period(t), s = ((dx % T) + T * 1.5) % T - T / 2;
                msg = Math.abs(s) < 0.05 && Math.sign(p.A) !== Math.sign(t.A) ? "A-nın işarəsini dəyişin (əks olunma) və ya fazanı π qədər sürüşdürün." : s > 0 ? "Dalğanı sağa sürüşdürün (φ-ni azaldın)." : "Dalğanı sola sürüşdürün (φ-ni artırın).";
            }
            ctx.toast(msg, {kind: "warn"});
        }
        function startPlay() { st.playing = true; anim = null; playBtn.setLabel("Dayandır"); }
        function stopPlay() { if (!st.playing) return; st.playing = false; playBtn.setLabel("Oynat"); ctx.changed(); }
        function setMode(m, user = false) {
            st.mode = m; modeChips.set(m);
            const circle = m === "circle";
            secCR.host.hidden = !circle; secAng.host.hidden = !circle; secView.host.hidden = !circle;
            secWR.host.hidden = circle; secPar.host.hidden = circle; secMatch.host.hidden = m !== "match";
            clearBtn.el.hidden = !circle;
            logBtn.setLabel(circle ? "Qiyməti jurnala yaz" : "Dalğanı jurnala yaz");
            how.set(HOW[m]);
            if (user) ctx.hint(HINTS[m]);
            hover = null; active = null;
            if (m === "match") checkMatch();
            syncWave(true);
            ctx.changed();
        }

        // ── jurnal ───────────────────────────────────────────────────────
        function logAngle() {
            const th = st.theta, deg = degOf(th), s = Math.sin(th), c = Math.cos(th), t = tanOf(th), q = quadrant(th);
            const ex = exact(Math.round(deg * 1e6) / 1e6);
            const cell = (v, e) => (!e ? kit.fmt(v, 3) : /√/.test(e) ? `${e} ≈ ${kit.fmt(v, 3)}` : /\//.test(e) ? `${e} = ${kit.fmt(v, 3)}` : e);
            table.add([table.rows().length + 1, num(deg, 1), radText(th, 3), cell(s, ex?.sin), cell(c, ex?.cos),
                t == null ? "təyin olunmayıb" : cell(t, ex?.tan), kit.fmt(s * s + c * c, 3), q ? ROMAN[q] : "ox"]);
            chartRec.add("sin", deg, s); chartRec.add("cos", deg, c);
            ctx.announce(`θ = ${fmtN(deg, 1)}°, sin ${fmtN(s, 3)}, cos ${fmtN(c, 3)}`);
            if (Math.abs(deg - 60) < 0.05) ctx.complete?.("angle-60");
            const rows = table.rows(), quads = new Set(rows.map(r => r[7]));
            if (rows.length >= 6 && ["I", "II", "III", "IV"].every(x => quads.has(x))) {
                ctx.complete?.("conclude");
                ctx.toast("Nəticə: I rübdə hamısı +, II-də yalnız sin +, III-də yalnız tg +, IV-də yalnız cos +. sin²θ + cos²θ həmişə 1-dir.", {kind: "ok"});
            }
            ctx.changed();
        }
        function waveRow(p, res) {
            waves.add([waves.rows().length + 1, eqText(p), num(Math.abs(p.A), 2), piFrac(period(p)) ?? num(period(p), 2), shiftText(p), num(p.D, 2), res]);
        }
        function logWave() {
            const p = st.p;
            waveRow(p, st.mode === "match" && st.target ? `Cəhd · uyğunluq ${Math.round(match.score * 100)}%` : "Qurulub");
            ctx.announce(`Yazıldı: ${eqText(p)}`);
            ctx.changed();
        }
        function refreshWaveChart() {
            const pts = fn => Array.from({length: 161}, (_, i) => { const x = XMIN + (XMAX - XMIN) * i / 160; return [x, fn(x)]; });
            chartWave.set("cur", pts(x => waveY(st.p, x)));
            chartWave.set("base", pts(Math.sin));
            chartWave.set("target", st.mode === "match" && st.target ? pts(x => waveY(st.target, x)) : []);
        }
        function refreshChart() {
            chartDirty = false;
            const runs = [];
            let start = -1;
            for (let i = 0; i <= BINS; i++) {
                const on = i < BINS && trace[i];
                if (on && start < 0) start = i;
                if (!on && start >= 0) { runs.push([start, i]); start = -1; }
            }
            runs.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
            for (let r = 0; r < RUNS; r++) {
                const run = runs[r], ps = [], pc = [];
                const push = j => { const th = j / BINS * TAU; ps.push([j / 2, Math.sin(th)]); pc.push([j / 2, Math.cos(th)]); };
                if (run) { for (let j = run[0]; j < run[1]; j += 2) push(j); push(run[1]); }
                chartTrace.set("s" + r, ps); chartTrace.set("c" + r, pc);
            }
        }

        // ── kadr dövrü və çəkiliş ───────────────────────────────────────
        stage.on("update", (dt, real) => {
            if (!stage.dragging && !active) hover = stage.pointer.inside ? pick(stage.pointer) : null;
            if (anim) {
                anim.t = Math.min(1, anim.t + real / anim.dur);
                const k = 1 - Math.pow(1 - anim.t, 3);
                setTheta(anim.from + anim.d * k);
                if (anim.t >= 1) { st.theta = norm(anim.from + anim.d); anim = null; jumpChips.set(null); settle(); }
            }
            if (st.playing && dt > 0) {
                if (st.mode === "circle") setTheta(st.theta + st.dir * st.omega * dt);
                else { st.wx += st.dir * st.omega * dt; if (st.wx > XMAX) st.wx = XMIN; if (st.wx < XMIN) st.wx = XMAX; }
            }
            if (solvedFlash > 0) solvedFlash = Math.max(0, solvedFlash - real);
            if (st.mode === "match" && !active) checkMatch();
            chartTimer -= real;
            if (chartDirty && chartTimer <= 0) { chartTimer = 0.25; refreshChart(); }
            const sig = JSON.stringify([st.p, st.mode === "match" && st.target]);
            if (sig !== waveSig && chartTimer <= 0.2) { waveSig = sig; refreshWaveChart(); }
        });
        stage.on("background", g => board(g, stage.W, stage.H));
        stage.on("overlay", g => {
            if (st.mode === "circle") {
                const s = {theta: st.theta, show: st.show, hover: hover?.kind, active: active ? active.kind : null};
                drawCircle(g, {...s, active: active && active.kind !== "graph"});
                drawGraph(g, {...s, trace});
                drawCircleCards(g, st.theta);
            } else {
                const s = {p: st.p, wx: st.wx, hover, active, show: {base: st.base}, grabPeak: peakX(st.p, st.peakNear), perSide: st.perSide,
                    target: st.mode === "match" ? st.target : null, solvedFlash, mode: st.mode, match};
                drawWave(g, s);
                drawWaveCards(g, s);
            }
            updateReadouts();
        });
        function updateReadouts() {
            if (st.mode === "circle") {
                const th = st.theta, deg = degOf(th), s = Math.sin(th), c = Math.cos(th), t = tanOf(th);
                rc.set("deg", deg, Math.abs(deg - Math.round(deg)) < 1e-6 ? 0 : 1);
                rc.set("rad", radText(th, 3));
                rc.set("sin", s); rc.set("cos", c); rc.set("tan", t == null ? "təyin olunmayıb" : t); rc.set("id", s * s + c * c);
            } else {
                const p = st.p;
                rw.set("amp", fmtS(Math.abs(p.A), 2)); rw.set("T", piFrac(period(p)) ?? fmtN(period(p), 2));
                rw.set("x0", shiftText(p)); rw.set("D", fmtS(p.D, 2));
                rw.set("range", `[${fmtS(p.D - Math.abs(p.A), 2)}; ${fmtS(p.D + Math.abs(p.A), 2)}]`);
            }
        }

        setMode(st.mode);
        if (st.mode === "match") checkMatch();
        if (!ctx.saved) ctx.hint(HINTS.circle);
        return {
            save: () => ({
                mode: st.mode, theta: st.theta, snap: st.snap, omega: st.omega, dir: st.dir, show: {...st.show},
                p: {...st.p}, wsnap: st.wsnap, base: st.base, wx: st.wx, peakNear: st.peakNear,
                level: st.level, target: st.target ? {...st.target} : null, solved: st.solved, count: st.count,
                trace: pack(), rows: table.rows(), waves: waves.rows(), rec: {sin: chartRec.data().sin, cos: chartRec.data().cos},
            }),
            reset() {
                stopPlay(); anim = null;
                Object.assign(st, {theta: 30 * DEG, snap: "special", omega: 1, dir: 1, p: {...DEFAULT_P}, wsnap: true, base: true,
                    wx: 4, peakNear: Math.PI, level: "easy", solved: false, count: 0, ampDone: false});
                Object.assign(st.show, {tan: true, tri: true, astc: true, labels: true, ghost: false, tanGraph: false});
                viewToggles.forEach(([k, tg]) => tg.set(st.show[k]));
                snapChips.set("special"); levelChips.set("easy"); dirChips.set(1); omegaSlider.set(1); wsnapToggle.set(true); baseToggle.set(true);
                st.target = randomTarget("easy", st.p, XMIN, XMAX);
                trace.fill(0); for (let i = 0; i <= bin(st.theta); i++) trace[i] = 1;
                fullBefore = false; chartDirty = true; st.perSide = 1;
                table.clear(); waves.clear(); chartRec.clear("sin"); chartRec.clear("cos");
                setMode("circle");
                ctx.hint(HINTS.circle);
            },
            destroy() {},
            onPause(paused) { if (paused && st.playing) playBtn.setLabel("Oynat (fasilə)"); else if (st.playing) playBtn.setLabel("Dayandır"); },
        };
    },
};
