// Biologiya · DNT ekspertizası. Üç otaq, bir iş: 1) dəlildəki azacıq DNT-ni PZR ilə çoxaldın;
// 2) fraqmentləri aqaroza gelində ölçüsünə görə ayırın və kalibrləyin; 3) profilləri müqayisə edin.
import * as M from "./gel_model.js";
import {CYC, RACK as SHELF, createDraw} from "./gel_draw.js";
import {createBench} from "./gel_bench.js";
import {createRun} from "./gel_run.js";

const MODES = [["pcr", "1. PZR"], ["gel", "2. Gel"], ["verdict", "3. Nəticə"]];
const START = {den: 88, ann: 62, ext: 60, cycles: 20};
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
export const sci = v => { const e = Math.floor(Math.log10(Math.max(1, v)) + 1e-9), m = v / 10 ** e; return e < 4 ? String(Math.round(v)) : `${m.toFixed(1).replace(".", ",")}·10${String(e).replace(/\d/g, d => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d])}`; };

export default {
    id: "gel",
    title: "DNT ekspertizası: PZR və gel",
    goal: "Hadisə yerindən götürülmüş DNT-ni çoxaldın, fraqmentləri geldə ayırıb ölçün və dəlilin kimə aid olduğunu sübut edin.",
    tasks: [
        {id: "pcr", text: "Düzgün PZR proqramı qurun: ən azı 10¹¹ nüsxə alınsın, yad məhsul olmasın"},
        {id: "load", text: "Markeri, dəlili və A, B, C şəxslərinin nümunəsini pipetlə ayrı-ayrı quyulara yükləyin"},
        {id: "run", text: "Geli elə işlədin ki, göy boya ən azı 4,5 sm getsin, amma heç bir zolaq geldən çıxmasın, sonra UB işığında baxın"},
        {id: "size", text: "Kalibrləmə əyrisi ilə dəlilin iki zolağının ölçüsünü 5 % dəqiqliklə tapın"},
        {id: "agarose", text: "Aqarozası ən azı 0,8 % fərqlənən iki gel işlədib 100 və 1000 bp zolaqlarının məsafəsini jurnalda müqayisə edin"},
        {id: "identify", text: "Hər şəxsin dəlillə uyğun zolaqlarını sayın və dəlilin kimə aid olduğunu göstərin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, D = createDraw(kit), B = createBench(kit, D);
        const newGel = pct => ({pct, wells: new Array(6).fill(null), charge: 0, heat: 0, hours: 0, pcr: null, shot: false});
        const fresh = () => ({
            mode: "pcr", ...START, tubeIn: false, result: null, seed: 1 + Math.floor(Math.random() * 1e5), pct: 1.5, V: 100, gel: newGel(1.5), uv: false,
            calib: [], cur: 2, mark: 500, sized: [], pctLog: [], counts: {A: 0, B: 0, C: 0}, solved: "",
        });
        const st = Object.assign(fresh(), restore(ctx.saved));
        let run = null, lidK = st.tubeIn ? 0 : 1, hot = null, kase = M.makeCase(st.seed);
        const sparks = stage.add(fx.createParticles({z: 90}));
        const is = m => st.mode === m;

        function restore(s) {
            if (!s || typeof s !== "object") return {};
            const o = {};
            if (MODES.some(m => m[0] === s.mode)) o.mode = s.mode;
            o.den = Math.round(num(s.den, 35, 99, START.den)); o.ann = Math.round(num(s.ann, 35, 99, START.ann)); o.ext = Math.round(num(s.ext, 35, 99, START.ext)); o.cycles = Math.round(num(s.cycles, 5, 45, START.cycles));
            o.tubeIn = s.tubeIn === true; if (Number.isFinite(s.seed)) o.seed = Math.abs(Math.round(s.seed)) % 1e6;
            const prog = p => (p && [p.den, p.ann, p.ext, p.cycles].every(Number.isFinite) ? M.pcr({den: num(p.den, 35, 99), ann: num(p.ann, 35, 99), ext: num(p.ext, 35, 99), cycles: Math.round(num(p.cycles, 5, 45)), p: 1}) : null);
            const keep = p => { const r = prog(p); return r && Object.assign(r, {prog: {den: num(p.den, 35, 99), ann: num(p.ann, 35, 99), ext: num(p.ext, 35, 99), cycles: Math.round(num(p.cycles, 5, 45))}}); };
            o.result = keep(s.result); o.pct = num(s.pct, 0.7, 3, 1.5); o.V = Math.round(num(s.V, 40, 200, 100)); o.uv = s.uv === true;
            const g = s.gel;
            if (g && typeof g === "object" && Array.isArray(g.wells)) o.gel = {pct: num(g.pct, 0.7, 3, 1.5), wells: Array.from({length: 6}, (_, i) => (M.SAMPLES.includes(g.wells[i]) ? g.wells[i] : null)), charge: num(g.charge, 0, 400, 0), heat: num(g.heat, 0, 80, 0), hours: num(g.hours, 0, 60, 0), pcr: keep(g.pcr), shot: g.shot === true};
            if (Array.isArray(s.calib)) o.calib = s.calib.filter(b => M.LADDER.includes(b));
            o.cur = num(s.cur, 0, 8, 2); o.mark = num(s.mark, 100, 1500, 500);
            if (Array.isArray(s.sized)) o.sized = s.sized.filter(Number.isFinite).slice(0, 8);
            if (Array.isArray(s.pctLog)) o.pctLog = s.pctLog.filter(v => Number.isFinite(v)).slice(0, 20);
            if (s.counts && typeof s.counts === "object") o.counts = Object.fromEntries(["A", "B", "C"].map(k => [k, Math.round(num(s.counts[k], 0, 4, 0))]));
            if (["A", "B", "C"].includes(s.solved)) o.solved = s.solved;
            return o;
        }
        function win(id, text) {
            ctx.sound?.play("ding"); ctx.hint(text); ctx.complete?.(id);
            sparks.emit({x: is("pcr") ? 888 : is("gel") ? 310 : 890, y: 260, count: 30, kind: "spark", spread: 6.283, speed: 340, life: 0.8, size: 4, color: "#8dffcb", gravity: 380, drag: 1.4});
        }

        stage.on("background", g => D.base(g, st.mode));

        // ── keçid lövhələri (yuxarı sol) ─────────────────────────────────
        const tab = i => ({x: 26 + i * 96, y: 14, w: 90, h: 36});
        const tabAt = p => MODES.findIndex((_, i) => { const t = tab(i); return p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h; });
        let tabHot = -1;
        stage.add({z: 80, cursor: "pointer", hit(p) { tabHot = tabAt(p); return tabHot >= 0; }, onClick(p) { const i = tabAt(p); if (i >= 0) setMode(MODES[i][0]); },
            draw(g) { MODES.forEach(([id, label], i) => { const t = tab(i), on = is(id); D.panel(g, t.x, t.y, t.w, t.h, 9, on ? "#fff1cf" : tabHot === i ? "#4a6976" : "#304a56", on ? "#e8c37c" : "#1d323c"); g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.stroke(); D.text(g, label, t.x + t.w / 2, t.y + 23, 14, on ? "#3b2a08" : "#e8f3f7", "center", 800); }); }});

        // ── 1. PZR ──────────────────────────────────────────────────────
        const prog = () => ({den: st.den, ann: st.ann, ext: st.ext, cycles: st.cycles});
        const factors = () => (run?.f) || M.pcrFactors(prog());
        const phase = () => (run ? run.t % 1 : 0), cycle = () => (run ? Math.min(run.p.cycles, Math.floor(run.t)) : st.result?.prog.cycles ?? 0);
        const copies = () => (run ? run.r.curve[cycle()] : st.result?.copies ?? M.N0);
        stage.add({z: 5, inert: true, draw(g) { if (is("pcr")) D.lid(g, lidK, !!run); }});
        stage.add({
            z: 10, cursor: "ns-resize",
            hit(p) { hot = is("pcr") && !run ? D.handleAt(st, p) : null; return !!hot; },
            onPointerDown() { const id = hot; if (!id) return null; let last = st[id]; return {move(q) { hot = id; const T = D.tempAt(q.y); if (T !== last) { last = T; setTemp(id, T); ctx.sound?.play("tick", {volume: 0.4, pitch: 0.6 + T / 80}); } }, up() { ctx.changed(); }}; },
            draw(g) { if (is("pcr")) D.screen(g, run ? run.p : st, {hot, at: run ? phase() : null}); },
        });
        let btnHot = false;
        stage.add({z: 11, cursor: "pointer", hit(p) { btnHot = is("pcr") && Math.hypot(p.x - CYC.btn.x, p.y - CYC.btn.y) < CYC.btn.r + 6; return btnHot; }, onClick() { startPcr(); },
            draw(g) { if (is("pcr")) D.start(g, !!run, cycle(), run ? run.p.cycles : st.cycles, btnHot); }});
        stage.add({z: 4, inert: true, draw(g) {
            if (!is("pcr")) return;
            const f = factors(), r = st.result;
            let msg = "Borunu termosiklerin blokuna sürükləyin", bad = false;
            if (run) { const p = phase(); if (p < 1 / 3) { bad = f.melt < 0.5; msg = bad ? "Temperatur azdır: zəncirlər ayrılmır" : "Hidrogen rabitələri qırılır, zəncirlər ayrılır"; } else if (p < 2 / 3) { bad = f.bind < 0.5 || f.wrong > 0.12; msg = f.bind < 0.5 ? "Çox istidir: praymerlər bağlana bilmir" : bad ? "Çox soyuqdur: praymer yad yerə də bağlanır" : "Praymerlər öz yerini tapır"; } else { bad = f.grow < 0.6 || f.bind < 0.5; msg = bad ? "Taq bu temperaturda zənciri tamamlaya bilmir" : "Taq yeni zənciri uzadır: iki nüsxə alınır"; } }
            else if (st.tubeIn) msg = r ? (r.ok ? "Nümunə gel üçün hazırdır" : r.dirty ? "Yad məhsul var: bağlanma temperaturunu artırın" : "Nüsxə azdır: proqramı dəyişib yenidən işlədin") : "Temperaturları qurun və başlat düyməsini basın", bad = !!r && !r.ok;
            D.zoom(g, phase(), f, stage.time, `${sci(copies())} nüsxə`, {idle: !run, msg, bad});
            D.rack(g, SHELF.x + 140, SHELF.y + 4, 336);
            const k = [["Praymer F", M.PRIMERS.F], ["Praymer R", M.PRIMERS.R]];
            g.fillStyle = "#f7f4ec"; g.fillRect(840, 486, 322, 92); k.forEach(([n, s], i) => { D.text(g, n, 854, 512 + i * 24, 13, "#5b4a33", "left", 700); D.text(g, `5′-${s}-3′`, 930, 512 + i * 24, 13, "#22313a", "left", 600); }); D.text(g, `Tm ≈ ${kit.fmt(M.TM, 1)} °C, ən uzun hədəf ${M.TARGET} bp`, 854, 562, 13, "#22313a", "left", 750);
        }});
        const tube = stage.add({
            x: SHELF.x, y: SHELF.y - 8, w: 46, h: 92, z: 20, draggable: true, tube: true,
            update() { this.inert = !is("pcr") || !!run; },
            onDrop(p, zone) { if (!zone && st.tubeIn) { st.tubeIn = false; ctx.changed(); } return false; },
            draw(g, s, o) { if (!is("pcr") || (lidK < 0.05 && st.tubeIn && !o.dragging)) return; const inn = st.tubeIn && !o.dragging; D.tube(g, this.x, this.y, inn ? 0.8 : 1.15, "#ff9c8d", {label: inn ? "" : "Dəlil", glow: !st.tubeIn && !o.dragging ? (Math.sin(stage.time * 4) + 1) / 2 : 0}); },
        });
        stage.zone({x: CYC.x + 40, y: CYC.y - 40, w: CYC.w - 80, h: 130, label: "Termosiklerin bloku", accepts: o => !!o.tube && is("pcr"), onDrop() { insert(); return true; }});
        function insert() { st.tubeIn = true; tube.home = {...CYC.block}; Object.assign(tube, CYC.block); ctx.sound?.play("clink"); ctx.hint("Üç temperaturu ekranda çəkib qurun, sonra yaşıl düyməni basın."); ctx.changed(); }
        function setTemp(id, T) { st[id] = T; temps[id].set(T); if (st.result) { st.result = null; pcrChart.clear("n"); } }
        function startPcr() {
            if (run) { run = null; ctx.toast("PZR dayandırıldı. Nümunə atıldı, yenisi götürüldü."); return; }
            if (!st.tubeIn) { ctx.toast("Əvvəlcə dəlil borusunu termosiklerə qoyun.", {kind: "warn"}); return; }
            const p = prog(); run = {p, r: M.pcr(p), f: M.pcrFactors(p), t: 0}; st.result = null; pcrChart.clear("n"); ctx.sound?.play("thud", {volume: 0.6}); ctx.hint("");
        }
        function endPcr() {
            const r = Object.assign(run.r, {prog: run.p}); run = null; st.result = r; drawCurve(r);
            table.add([`PZR ${r.prog.den}/${r.prog.ann}/${r.prog.ext} °C`, `${r.prog.cycles} dövr`, `${sci(r.copies)} nüsxə`, r.ok ? "təmiz məhsul" : r.dirty ? "yad məhsul var" : r.taq < 0.1 ? "Taq dağılıb" : "məhsul azdır"]);
            if (r.ok) win("pcr", "Məhsul hazırdır. «2. Gel» lövhəsinə keçib nümunələri yükləyin.");
            else { ctx.sound?.play("error"); ctx.toast(r.dirty ? "Praymerlər yad yerlərə də bağlanıb. Bağlanma temperaturunu Tm-ə yaxınlaşdırın." : r.melt < 0.9 ? "Zəncirlər tam ayrılmayıb: ayrılma temperaturunu 94–96 °C edin." : r.bind < 0.6 ? "Praymerlər bağlanmayıb: bağlanma temperaturu Tm-dən yüksəkdir." : r.taq < 0.1 ? "Polimeraza dağılıb: ayrılma temperaturu çox yüksəkdir." : r.grow < 0.7 ? "Zəncirlər yarımçıq qalıb: Taq üçün ən yaxşı temperatur 70–75 °C-dir." : "Dövr sayı azdır.", {kind: "warn"}); }
            ctx.changed();
        }
        function drawCurve(r) { pcrChart.set("n", r.curve.map((v, i) => [i, Math.log10(v)])); pcrChart.set("t", r.curve.map((_, i) => [i, 3 + i * Math.log10(2)]).filter(p => p[1] <= 12.6)); }

        // ── panel ──────────────────────────────────────────────────────
        const meas = ctx.side.section("Ölçmələr");
        const rP = meas.readouts([{id: "n", label: "Nüsxələrin sayı", color: "#0f766e"}, {id: "e", label: "Bir dövrün səmərəsi", unit: "%", digits: 0, color: "#2563eb"}, {id: "tm", label: "Praymerin Tm-i", unit: "°C", digits: 1}, {id: "q", label: "Taq fəallığı", unit: "%", digits: 0, color: "#dc2626"}]);
        const rG = meas.readouts([{id: "f", label: "Göy boyanın yolu", unit: "sm", digits: 2, color: "#2563eb"}, {id: "h", label: "İşləmə vaxtı", unit: "dəq", digits: 0}, {id: "c", label: "Xətkeşin yeri", unit: "sm", digits: 2, color: "#d97706"}, {id: "o", label: "Geldən çıxan zolaq", digits: 0, color: "#dc2626"}]);
        const go = ctx.side.section("Mərhələ");
        const modeChips = go.chips({options: MODES.map(([value, label]) => ({value, label})), value: st.mode, onChange: setMode});
        const P = ctx.side.section("PZR proqramı"), Gp = ctx.side.section("Gel"), Vp = ctx.side.section("Nəticə");
        const temps = {};
        for (const [id, label] of [["den", "Ayrılma temperaturu"], ["ann", "Bağlanma temperaturu"], ["ext", "Uzanma temperaturu"]]) temps[id] = P.slider({label, min: 35, max: 99, step: 1, value: st[id], unit: "°C", digits: 0, onInput: v => { if (run) { temps[id].set(st[id]); return; } setTemp(id, v); }, onChange: () => ctx.changed()});
        temps.cycles = P.slider({label: "Dövrlərin sayı", min: 5, max: 45, step: 1, value: st.cycles, digits: 0, onInput: v => { if (run) { temps.cycles.set(st.cycles); return; } setTemp("cycles", v); }, onChange: () => ctx.changed()});
        const pr = P.row(); pr.button({label: "Borunu yerinə qoy", onClick: () => { if (!st.tubeIn) insert(); }}); pr.button({label: "Başlat / dayandır", kind: "primary", onClick: startPcr});
        const how = ctx.side.section("Necə işləyir");
        const pcrChart = ctx.bottom.chart({title: "PZR: nüsxələrin sayı (lg)", x: {label: "dövr", min: 0, max: 45}, y: {label: "lg N", min: 2, max: 13}, series: [{id: "t", color: "#cbd5e1"}, {id: "n", color: "#0f766e"}]});
        const gelChart = ctx.bottom.chart({title: "Marker: məsafə ölçüdən asılı olaraq", x: {label: "lg (bp)", min: 1.9, max: 3.3}, y: {label: "d, sm", min: 0, max: 8}, series: [{id: "d", color: "#7c3aed", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Addım", "Şərait", "Nəticə", "Qeyd"], empty: "Hələ yazı yoxdur. PZR-in nəticəsi, gelin ölçüləri və cavabınız bura yazılacaq."});
        if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows);
        how.note("Hər dövrdə nüsxələrin sayı (1 + E) dəfə artır, praymerlər tükənəndə artım dayanır. Geldə mənfi yüklü DNT müsbət elektroda gedir: kiçik fraqment tez, böyük fraqment yavaş; məsafə lg(bp) ilə təxminən düz xətt verir. Sadələşdirmə: burada fraqmentlərin fərqi böyükdür. Məhkəmə laboratoriyasında 4 bp fərqlənən STR allelləri kapilyar elektroforezlə ayrılır və 20-dən çox lokusa baxılır. Şəxslər və iş uydurmadır.");
        const R = createRun(ctx, st, B, D, {is, win, table, gelChart, Gp, Vp, newGel, newCase, kase: () => kase, result: () => st.result});

        function newCase() { st.seed = 1 + Math.floor(Math.random() * 1e5); kase = M.makeCase(st.seed); st.gel = newGel(st.pct); st.calib = []; st.sized = []; st.counts = {A: 0, B: 0, C: 0}; st.solved = ""; st.uv = false; R.sync(); }
        const HINT = {pcr: "Dəlil borusunu tutub termosiklerin blokuna qoyun.", gel: "Boruları bir-bir tutub quyulara gətirin: pipet nümunəni yükləyəcək.", verdict: "Çəhrayı «Dəlil» şablonunu çəkib hər şəxslə tutuşdurun."};
        function setMode(m) { if (run && m !== "pcr") { ctx.toast("PZR işləyir. Bitməsini gözləyin.", {kind: "warn"}); modeChips.set(st.mode); return; } st.mode = m; syncMode(); ctx.changed(); }
        function syncMode() { modeChips.set(st.mode); rP.el.hidden = P.host.hidden = !is("pcr"); rG.el.hidden = is("pcr"); Gp.host.hidden = !is("gel"); Vp.host.hidden = !is("verdict"); if (!is("gel")) R.stop(); ctx.hint(HINT[st.mode]); }

        stage.on("update", dt => {
            lidK += ((st.tubeIn && (run || st.result) ? 0 : 1) - lidK) * Math.min(1, dt * 7); if (lidK < 0.01) lidK = 0;
            if (run && dt) {
                const before = Math.floor(run.t); run.t += dt / (run.t < 3 ? 4.2 : 0.38);
                if (Math.floor(run.t) > before) { const c = Math.floor(run.t); if (c <= run.p.cycles) pcrChart.add("n", c, Math.log10(run.r.curve[c])); ctx.sound?.play("tick", {volume: 0.35, pitch: 0.8 + c * 0.03}); }
                if (run.t >= run.p.cycles) endPcr();
            }
            R.update(dt);
        });
        stage.on("overlay", () => {
            if (is("pcr")) { const f = factors(); rP.set("n", sci(copies())); rP.set("e", run || st.result ? f.eff * 100 : "—"); rP.set("tm", M.TM); rP.set("q", (st.result?.taq ?? (run ? Math.pow(0.5, 0.75 * cycle() / M.taqHalfLife(run.p.den)) : 1)) * 100); }
            else R.read(rG);
        });
        function start() {
            tube.home = st.tubeIn ? {...CYC.block} : {x: SHELF.x, y: SHELF.y - 8}; Object.assign(tube, tube.home);
            pcrChart.clear(); if (st.result) drawCurve(st.result); R.sync(); syncMode();
        }
        start();
        return {
            save: () => ({mode: st.mode, ...prog(), tubeIn: st.tubeIn, result: st.result?.prog ?? null, seed: st.seed, pct: st.pct, V: st.V, uv: st.uv, gel: {...st.gel, charge: +st.gel.charge.toFixed(4), heat: +st.gel.heat.toFixed(4), hours: +st.gel.hours.toFixed(4), pcr: st.gel.pcr?.prog ?? null}, calib: st.calib, cur: +st.cur.toFixed(3), mark: st.mark, sized: st.sized, pctLog: st.pctLog, counts: st.counts, solved: st.solved, rows: table.rows()}),
            reset() { run = null; R.stop(); Object.assign(st, fresh()); kase = M.makeCase(st.seed); table.clear(); for (const k in temps) temps[k].set(st[k]); start(); },
            onPause(p) { if (p) R.quiet(); },
            destroy() { run = null; R.stop(); },
        };
    },
};
