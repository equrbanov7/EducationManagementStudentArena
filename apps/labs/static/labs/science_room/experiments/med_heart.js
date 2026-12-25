// Tibb · Ürək və EKQ. Kəsilmiş ürək real vaxtda döyünür: təzyiq və həcm zamanla dəyişən elastiklik modelindən,
// EKQ ritm hadisələrindən gəlir. Stetoskop, vaxt işarələri və naməlum xəstələr üzərində diaqnoz.
import * as M from "./med_heart_model.js";
import {MON, SPOT, createDraw} from "./med_heart_draw.js";

const N = M.WINDOW * M.FS, SITES = Object.keys(SPOT), NAME = {...M.RHYTHMS, as: M.VALVES.as, mr: M.VALVES.mr, none: M.VALVES.none};
const CASES = {rhythm: ["af", "block", "pvc", "svt"], valve: ["as", "mr"]};
const WHY = {af: "RR aralıqları qarışıqdır, P dişi yoxdur.", block: "P dişləri öz ritmində, enli QRS isə ayrıca, dəqiqədə 36 dəfə gəlir.", pvc: "Vaxtından əvvəl enli QRS, sonra uzun fasilə.", svt: "QRS dardır, ritm düzgündür, tezlik 180/dəq-dir.", as: "Sistolik küy aorta nöqtəsində güclüdür, mədəciklə aorta arasında təzyiq fərqi böyükdür.", mr: "Sistolik küy zirvədədir: qan sol qulaqcığa qayıdır."};

export default {
    id: "med_heart",
    title: "Ürək və EKQ",
    goal: "Ürəyin elektrik, mexanika və səs hadisələrini bir vaxt oxunda tutuşdurun, vurğu həcmini ölçün və ritm pozuntusunu tanıyın.",
    width: 1200, height: 720,
    tasks: [
        {id: "rate", text: "Sinus ritmində 1 və 2 işarələrini iki qonşu R dişinə qoyub ürək vurğularının sayını yazın"},
        {id: "systole", text: "İşarələri birinci və ikinci tonun üstünə qoyub sistolanın müddətini yazın"},
        {id: "starling", text: "Starlinq qanunu: yalnız dolma təzyiqini ən azı 4 mmHg artırıb vurğu həcminin ən azı 10 ml böyüdüyünü yazın"},
        {id: "rhythm", text: "Dörd naməlum xəstədə ritm pozuntusunu EKQ-yə görə tanıyın"},
        {id: "valve", text: "İki naməlum xəstədə qapaq qüsurunu stetoskop və təzyiqlə tapın"},
        {id: "peak", text: "Ən azı 5 fərqli tezlik yazın və dəqiqəlik həcmin zirvəsini tapın: hər iki tərəfdə ən azı 0,3 l/dəq az olsun"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, draw, fmt} = kit, D = createDraw(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, sp = sv.p && typeof sv.p === "object" ? sv.p : {};
        const p = {...M.DEF}; for (const k in M.LIMITS) p[k] = M.num(sp[k], ...M.LIMITS[k], M.DEF[k]); if (Object.hasOwn(M.RHYTHMS, String(sp.rhythm))) p.rhythm = sp.rhythm; if (Object.hasOwn(M.VALVES, String(sp.valve))) p.valve = sp.valve;
        const KEYS = ["hr", "preload", "svr", "ees", "sv", "ef", "co", "sys", "dia"]; let log = (Array.isArray(sv.log) ? sv.log : []).filter(r => r && typeof r === "object" && KEYS.every(k => Number.isFinite(r[k])) && Object.hasOwn(M.RHYTHMS, String(r.rhythm)) && Object.hasOwn(M.VALVES, String(r.valve))).slice(-40);
        const solved = new Set((Array.isArray(sv.solved) ? sv.solved : []).filter(k => CASES.rhythm.includes(k) || CASES.valve.includes(k)));
        let site = SITES.includes(sv.site) ? sv.site : "mitral", snd = sv.snd !== false, frozen = false, m1 = M.num(sv.m1, 0, 5, 1), m2 = M.num(sv.m2, 0, 5, 2.4), quiz = null, own = null, hum = null, loud = 0, acc = 0, pmax = 160;
        const done = new Set(), P = stage.add(fx.createParticles({z: 60})), scope = {...SPOT[site]}; let h, B, head, w0;
        const flow = Array.from({length: 74}, (_, i) => ({k: i % 2 ? "left" : "right", u: (i * 0.6180339) % 1, dx: ((i * 37) % 23) - 11, dy: ((i * 53) % 17) - 8})), open = {av: 1, sl: 0};
        const win = (id, msg) => { if (done.has(id)) return; done.add(id); ctx.complete?.(id); ctx.sound?.play("ding"); ctx.hint(msg); P.emit({x: 310, y: 300, count: 26, kind: "spark", spread: 6, speed: 320, life: 0.8, size: 4, color: "#ffe66d", drag: 1.4}); };

        function restart() { h = M.createHeart(p, 11 + Math.floor(Math.random() * 1e6)); B = Object.fromEntries(["ecg", "ao", "lv", "la", "pcg", "vol"].map(k => [k, new Float32Array(N).fill(NaN)])); head = 0; w0 = 0; for (let i = 0; i < 6 * 1000 + 2500; i++) tickModel(false); }
        function sample() {
            const t = h.t, i = Math.floor((t / M.WINDOW % 1) * N); if (i === head) return; head = i; w0 = Math.floor(t / M.WINDOW) * M.WINDOW; const S = M.SITES[site]; let a = 0; for (let j = h.sounds.length - 1; j >= 0 && t - h.sounds[j].t < 0.14; j--) a += S[h.sounds[j].kind] * Math.exp(-(t - h.sounds[j].t) / 0.028); const mu = M.murmur(h) * (S[p.valve] || 0); a = Math.min(1, a + mu * 0.6);
            B.ecg[i] = h.ecg(t); B.ao[i] = h.root; B.lv[i] = h.Plv; B.la[i] = h.Pla; B.pcg[i] = (i % 2 ? 1 : -1) * a * (0.6 + 0.4 * Math.abs(Math.sin(i * 7.3))); B.vol[i] = h.V;
        }
        function tickModel(live) { const n = h.sounds.length ? h.sounds.at(-1).t : 0; h.step(); sample(); const s = h.sounds.at(-1); if (live && s && s.t > n) { const g = M.SITES[site][s.kind]; loud = g; if (snd) ctx.sound?.play("thud", {volume: g, pitch: s.kind === "s1" ? 0.85 : 1.45}); } }
        stage.on("update", dt => {
            loud = Math.max(0, loud - dt * 4); if (!dt || frozen) { hum?.set({volume: 0}); return; } acc = Math.min(acc + dt, 0.06); const steps = Math.floor(acc / 0.001); acc -= steps * 0.001; for (let i = 0; i < steps; i++) tickModel(true);
            const mu = M.murmur(h) * (M.SITES[site][p.valve] || 0); loud = Math.max(loud, mu * 0.8); if (snd && p.valve !== "none") { hum ??= ctx.sound?.loop("wind", {volume: 0, pitch: p.valve === "as" ? 0.36 : 0.6}); hum?.set({volume: mu * 0.5, pitch: p.valve === "as" ? 0.36 : 0.6}); } else if (hum) { hum.stop(); hum = null; }
            const s = h.stats(3); if (s) { const top = Math.max(s.peak, s.sys) * 1.12, want = top > 200 ? 240 : top > 160 ? 200 : top > 120 ? 160 : 120; pmax = want; }
            open.av += ((h.mitral ? 1 : 0) - open.av) * Math.min(1, dt * 26); open.sl += ((h.aortic ? 1 : 0) - open.sl) * Math.min(1, dt * 26);
            const fill = h.Qm / 900, ej = h.Qa / 900; for (const q of flow) { const [a, b] = D.GATE[q.k], before = q.u < a, mid = q.u < b, v = before ? 0.02 + fill * 0.7 : mid ? 0.03 * (h.act < 0.02 ? 1 : 0.2) + (q.u > (a + b) / 2 ? ej : fill * 0.5) : 0.05 + ej * 1.3; let u = q.u + v * dt; if (before && u >= a && !h.mitral) u = a - 0.002; if (!before && mid && u >= b && !h.aortic) u = b - 0.002; if (!before && mid && h.mitral && q.u >= b - 0.004) u = a + ((q.dx + 11) / 22) * (b - a) * 0.8; q.u = u >= 1 ? 0 : u; }
        });
        const timeOf = x => w0 + x - (x * M.FS > head ? M.WINDOW : 0);

        // ── səhnə ──────────────────────────────────────────────────────
        const X = s => MON.x0 + s / M.WINDOW * (MON.x1 - MON.x0);
        stage.on("background", g => {
            D.base(g, stage.W, stage.H); const v = h.lastV(h.t + M.DELAY), a = h.lastA(h.t); D.heart(g, {lv: fx.clamp(Math.cbrt(h.V / 125), 0.62, 1.12), atr: h.atr, act: h.act, open, flow, tA: a == null ? 9 : h.t - a, tV: v ? h.t - v.t : 9, wide: v && v.kind !== "n", pvc: v?.kind === "pvc", valve: quiz ? "none" : p.valve});
            D.monitor(g, B, N, head, pmax); const s = h.stats(); if (s) { draw.tag(g, quiz ? "Naməlum xəstə" : p.valve !== "none" ? M.VALVES[p.valve] : M.RHYTHMS[p.rhythm], 1160, 42, {bg: quiz ? "#7c2d12" : "#0b3b45", color: "#fff", size: 16, align: "right", border: "rgba(255,255,255,.3)"}); }
            if (frozen) draw.tag(g, `dondurulub: 2 − 1 = ${fmt(Math.abs(timeOf(m2) - timeOf(m1)) * 1000, 0)} ms`, 672, 432, {bg: "#155e75", color: "#fff", size: 16, align: "left"});
        });
        for (const [k, name, col] of [["m1", "1", "#ffb86b"], ["m2", "2", "#6be4ff"]]) stage.add({z: 30, cursor: "ew-resize", hit: q => { const x = X(k === "m1" ? m1 : m2); return Math.abs(q.x - D.knob(x, name)) < 24 && q.y > MON.KNOB - 26 || (Math.abs(q.x - x) < 14 && q.y > 50 && q.y < MON.KNOB); }, onPointerDown() { freeze(true); return {move(q) { const s = fx.clamp((q.x - MON.x0) / (MON.x1 - MON.x0) * M.WINDOW, 0, M.WINDOW); if (k === "m1") m1 = s; else m2 = s; c[k].set(s); readout(); }, up() { ctx.changed(); }}; }, draw(g, _s, o) { D.marker(g, X(k === "m1" ? m1 : m2), name, col, o.hovered); }});
        stage.add({z: 20, cursor: "grab", hit: q => Math.hypot(q.x - scope.x, q.y - scope.y) < 32, onPointerDown() { return {move(q) { scope.x = fx.clamp(q.x, 60, 560); scope.y = fx.clamp(q.y, 90, 660); const n = SITES.reduce((a, b) => (Math.hypot(SPOT[a].x - q.x, SPOT[a].y - q.y) < Math.hypot(SPOT[b].x - q.x, SPOT[b].y - q.y) ? a : b)); if (n !== site) setSite(n, false); }, up() { setSite(site); ctx.changed(); }}; }, draw(g, _s, o) { D.spots(g, site, scope, o.hovered || o.dragging, loud); }});
        function setSite(k, move = true) { site = k; c.site.set(k); if (move) stage.tween(scope, {x: SPOT[k].x, y: SPOT[k].y}, 0.25); }
        function freeze(v) { frozen = v; c.freeze.setLabel(v ? "Ürəyi davam etdir" : "Monitoru dondur"); if (v) hum?.set({volume: 0}); readout(); }

        // ── panel ──────────────────────────────────────────────────────
        const c = {}, S = ctx.side, read = S.section("Ölçmələr").readouts([{id: "hr", label: "Vurğu sayı", unit: "/dəq", digits: 0, color: "#16a34a"}, {id: "bp", label: "Təzyiq, mmHg", color: "#dc2626"}, {id: "sv", label: "Vurğu həcmi", unit: "ml", digits: 0, color: "#0d9488"}, {id: "co", label: "Dəqiqəlik həcm", unit: "l/dəq", digits: 1, color: "#0d9488"}, {id: "ef", label: "Atım payı", unit: "%", digits: 0}, {id: "grad", label: "Mədəcik − aorta", unit: "mmHg", digits: 0}, {id: "dt", label: "2 − 1 aralığı", unit: "ms", digits: 0, color: "#0891b2"}, {id: "site", label: "Stetoskop"}]);
        const s1 = S.section("Vaxt işarələri"); c.freeze = s1.button({label: "Monitoru dondur", onClick: () => freeze(!frozen)}); for (const [k, l] of [["m1", "İşarə 1"], ["m2", "İşarə 2"]]) c[k] = s1.slider({label: l, min: 0, max: M.WINDOW, step: 0.01, value: k === "m1" ? m1 : m2, unit: "s", digits: 2, onInput: v => { if (!frozen) freeze(true); if (k === "m1") m1 = v; else m2 = v; readout(); }, onChange: () => ctx.changed()}); s1.button({label: "R–R aralığını yaz", onClick: () => take("rr")}); s1.button({label: "Sistolanı yaz (1-ci ton → 2-ci ton)", onClick: () => take("sys")});
        const s2 = S.section("Ürəyin iş şəraiti"), sl = (k, label, unit, step, digits) => { c[k] = s2.slider({label, min: M.LIMITS[k][0], max: M.LIMITS[k][1], step, value: p[k], unit, digits, onInput: v => { p[k] = v; h.set({[k]: v}); }, onChange: () => ctx.changed()}); }; sl("hr", "Sinus ritminin tezliyi", "/dəq", 5, 0); sl("preload", "Dolma təzyiqi (ön yük)", "mmHg", 1, 0); sl("svr", "Damar müqaviməti (son yük)", "mmHg·s/ml", 0.05, 2); sl("ees", "Yığılma gücü", "mmHg/ml", 0.1, 1); s2.button({label: "Jurnala yaz", kind: "primary", onClick: write});
        const s3 = S.section("Ritm və qapaqlar"); c.rhythm = s3.chips({label: "Ritm", options: Object.entries(M.RHYTHMS).map(([value, label]) => ({value, label})), value: p.rhythm, onChange: v => { leave(); set({rhythm: v}); }}); c.valve = s3.chips({label: "Qapaqlar", options: Object.entries(M.VALVES).map(([value, label]) => ({value, label})), value: p.valve, onChange: v => { leave(); set({valve: v}); }});
        const s4 = S.section("Stetoskop"); c.site = s4.chips({label: "Dinləmə nöqtəsi", options: SITES.map(k => ({value: k, label: `${SPOT[k].t}: ${M.SITES[k].name}`})), value: site, onChange: v => { setSite(v); ctx.changed(); }}); c.snd = s4.toggle({label: "Ürək tonlarını səsləndir", value: snd, onChange: v => { snd = v; ctx.changed(); }});
        const s5 = S.section("Naməlum xəstələr"), info = s5.note("Növbəti xəstəni çağırın, əlamətləri tapın və diaqnozu seçin."), r5 = s5.row(); r5.button({label: "Ritm xəstəsi", onClick: () => call("rhythm")}); r5.button({label: "Qapaq xəstəsi", onClick: () => call("valve")});
        const ansR = s5.chips({label: "Ritm diaqnozu", options: CASES.rhythm.map(k => ({value: k, label: NAME[k]})), value: null, onChange: v => answer(v)}), ansV = s5.chips({label: "Qapaq diaqnozu", options: CASES.valve.map(k => ({value: k, label: NAME[k]})), value: null, onChange: v => answer(v)}); const out = s5.button({label: "Xəstədən çıx", onClick: () => { leave(); set({}); }});
        S.section("Necə işləyir").note("Sol mədəcik zamanla dəyişən elastiklik, aorta isə rezervuar və müqavimət kimi hesablanır; sağ ürək sol ilə eyni vaxtda göstərilir. Sinir reflekslərinin təzyiqi düzəltməsi nəzərə alınmır. EKQ sxematik II aparmadır. S1 mitral və üçtaylı, S2 aorta və ağciyər qapaqlarının bağlanmasıdır. Dəqiqəlik həcm = vurğu həcmi × tezlik. Bu, dərs modelidir, diaqnoz üçün istifadə edilmir.");
        const ch1 = ctx.bottom.chart({title: "Təzyiq–həcm ilgəyi (sol mədəcik)", x: {label: "ml", min: 20, max: 180}, y: {label: "mmHg", min: 0, max: 200}, series: [{id: "pv", color: "#dc2626"}]}), ch2 = ctx.bottom.chart({title: "Dəqiqəlik həcm tezlikdən asılı olaraq", x: {label: "/dəq", min: 40, max: 200}, y: {label: "l/dəq", min: 0, max: 8}, series: [{id: "co", color: "#0d9488", type: "dots"}]}), ch3 = ctx.bottom.chart({title: "Starlinq: vurğu həcmi və dolma təzyiqi", x: {label: "mmHg", min: 4, max: 20}, y: {label: "ml", min: 0, max: 120}, series: [{id: "sv", color: "#2563eb", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Ritm, qapaq", "Tezlik", "Dolma təzyiqi", "Müqavimət", "Yığılma", "Vurğu həcmi, ml", "Atım payı, %", "Dəqiqəlik, l", "Təzyiq"]});
        function set(q) { Object.assign(p, q); if (q.rhythm || q.valve) { h.set(q); h.beats = []; } for (const k of ["rhythm", "valve"]) c[k].set(quiz ? null : p[k]); info.set(quiz ? (quiz.kind === "rhythm" ? "EKQ-yə baxın: P dişi varmı, RR bərabərdirmi, QRS enlidirmi?" : "Stetoskopu dörd nöqtəyə qoyun, küyün yerini və təzyiq fərqini tapın.") : `Tanınan xəstələr: ${solved.size} / 6.`); ansR.el.hidden = quiz?.kind !== "rhythm"; ansV.el.hidden = quiz?.kind !== "valve"; ansR.set(null); ansV.set(null); out.el.hidden = !quiz; ctx.changed(); }
        function call(kind) { const left = CASES[kind].filter(k => !solved.has(k)), pool = left.length ? left : CASES[kind], id = pool[Math.floor(Math.random() * pool.length)]; own ??= {...p}; quiz = {kind, id}; Object.assign(p, {hr: 70, preload: 13, svr: 1.15, ees: 2.7}); set(kind === "rhythm" ? {rhythm: id, valve: "none"} : {rhythm: "sinus", valve: id}); restart(); if (frozen) freeze(false); ctx.hint("Naməlum xəstə monitordadır. Əlamətləri tapın, sonra paneldə diaqnozu seçin."); }
        function leave() { if (!quiz) return; quiz = null; Object.assign(p, own); own = null; for (const k in M.LIMITS) c[k].set(p[k]); restart(); }
        function answer(v) {
            if (!quiz) return; if (v !== quiz.id) { ctx.sound?.play("error"); return ctx.toast(`${NAME[v]} deyil. ${quiz.kind === "rhythm" ? "P dişinə, RR aralığına və QRS-in eninə yenidən baxın." : "Küyün ən güclü olduğu nöqtəni tapın."}`, {kind: "warn"}); }
            solved.add(v); const kind = quiz.kind; leave(); set({}); ctx.sound?.play("ding"); ctx.hint(`Düzdür: ${NAME[v].toLowerCase()}. ${WHY[v]}`); for (const k of ["rhythm", "valve"]) if (kind === k && CASES[k].every(q => solved.has(q))) k === "rhythm" ? win("rhythm", `Dörd pozuntu da tanındı. ${WHY[v]}`) : win("valve", `Hər iki qüsur tapıldı. ${WHY[v]}`);
        }
        function take(kind) {
            const a = timeOf(m1), b = timeOf(m2), r = M.measure(kind, a, b, h); if (!r) { ctx.sound?.play("error"); return ctx.toast(kind === "rr" ? "İşarələr iki qonşu R dişinin üstündə deyil." : "İşarə 1-ci və ondan sonrakı 2-ci tonun başlanğıcında olmalıdır.", {kind: "warn"}); }
            ctx.sound?.play("tick"); if (kind === "rr") { const msg = `RR = ${fmt(r.v, 2)} s, tezlik 60/RR = ${fmt(60 / r.v, 0)}/dəq.`; if (p.rhythm === "sinus" && !done.has("rate")) win("rate", msg); else ctx.toast(msg, {kind: "ok"}); } else { const msg = `Sistola ${fmt(r.v * 1000, 0)} ms: mitral qapaq bağlanandan aorta qapağı bağlanana qədər.`; if (!done.has("systole")) win("systole", msg); else ctx.toast(msg, {kind: "ok"}); }
        }
        const addRow = (r, i) => table.add([i, `${M.RHYTHMS[r.rhythm]}${r.valve !== "none" ? ", " + M.VALVES[r.valve].toLowerCase() : ""}`, fmt(r.hr, 0), fmt(r.preload, 0), fmt(r.svr, 2), fmt(r.ees, 1), fmt(r.sv, 0), fmt(r.ef, 0), fmt(r.co, 2), `${fmt(r.sys, 0)}/${fmt(r.dia, 0)}`]);
        function dots() { ch2.set("co", log.map(r => [r.hr, r.co])); ch3.set("sv", log.map(r => [r.preload, r.sv])); }
        function write() {
            if (quiz) return ctx.toast("Əvvəlcə xəstəyə diaqnoz qoyun və ya xəstədən çıxın.", {kind: "warn"}); const s = M.steady(p), r = {hr: s.hr, preload: p.preload, svr: p.svr, ees: p.ees, rhythm: p.rhythm, valve: p.valve, sv: s.sv, ef: s.ef, co: s.co, sys: s.sys, dia: s.dia}; log.push(r); if (log.length > 40) log.shift(); addRow(r, log.length); dots(); ctx.sound?.play("tick");
            const same = (a, b, keys) => keys.every(k => (typeof a[k] === "number" ? Math.abs(a[k] - b[k]) < (k === "hr" ? 1.5 : 0.01) : a[k] === b[k])), st = log.find(q => same(q, r, ["hr", "svr", "ees", "rhythm", "valve"]) && Math.abs(q.preload - r.preload) >= 4 && (q.sv - r.sv) * (q.preload - r.preload) > 0 && Math.abs(q.sv - r.sv) >= 10); if (st) win("starling", `Vurğu həcmi ${fmt(Math.min(st.sv, r.sv), 0)} → ${fmt(Math.max(st.sv, r.sv), 0)} ml: çox dartılan əzələ daha güclü yığılır.`);
            const L = log.filter(q => q.rhythm === "sinus" && same(q, r, ["preload", "svr", "ees", "valve"])).sort((a, b) => a.hr - b.hr), uniq = new Set(L.map(q => Math.round(q.hr / 3))); if (r.rhythm === "sinus" && uniq.size >= 5) { const top = L.reduce((a, b) => (b.co > a.co ? b : a)); if (L.some(q => q.hr < top.hr && q.co <= top.co - 0.3) && L.some(q => q.hr > top.hr && q.co <= top.co - 0.3)) win("peak", `Zirvə ≈ ${fmt(top.hr, 0)}/dəq, ${fmt(top.co, 1)} l/dəq. Daha sürətli ritmdə mədəcik dolmağa vaxt tapmır.`); } ctx.changed();
        }
        function readout() { const s = h.stats(); if (s) { read.set("hr", s.hr); read.set("bp", `${fmt(s.sys, 0)}/${fmt(s.dia, 0)}`); read.set("sv", s.sv); read.set("co", s.co); read.set("ef", s.ef); read.set("grad", Math.max(0, s.grad)); } read.set("dt", Math.abs(timeOf(m2) - timeOf(m1)) * 1000); read.set("site", SPOT[site].t); }
        let tick = 0; stage.on("overlay", () => { if (++tick % 20) return; readout(); if (frozen) return; const n = Math.round(60 / Math.max(35, h.stats(2)?.hr || 70) * M.FS), pts = []; for (let i = 0; i <= n; i += 2) { const j = ((head - i) % N + N) % N; if (Number.isFinite(B.lv[j])) pts.push([B.vol[j], B.lv[j]]); } ch1.set("pv", pts); });
        restart(); log.forEach((r, i) => addRow(r, i + 1)); dots(); set({}); readout(); if (!ctx.saved) ctx.hint("Stetoskopu tutub A, P, T, M nöqtələrinə aparın: tonların gücü dəyişir.");
        return {
            save: () => ({p: own ? {...own} : {...p}, log, solved: [...solved], site, snd, m1, m2}),
            reset() { quiz = null; own = null; Object.assign(p, M.DEF); for (const k in M.LIMITS) c[k].set(p[k]); log = []; solved.clear(); table.clear(); dots(); m1 = 1; m2 = 2.4; c.m1.set(1); c.m2.set(2.4); freeze(false); setSite("mitral"); restart(); set({}); ctx.hint(""); },
            destroy() { hum?.stop(); P.clear(); },
            onPause(v) { if (v) hum?.set({volume: 0}); },
        };
    },
};
