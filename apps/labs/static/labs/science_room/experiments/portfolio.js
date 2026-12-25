// İqtisadiyyat · İnvestisiya portfeli. Paylar göyərtədəki dairədə çəkilir, risk dənizin dalğasıdır, xəritədə isə portfelin
// yeri, səmərəli sərhəd və kapital bazarı xətti görünür. 10 illik Monte-Karlo səyahəti və böhran (korrelyasiyalar artır).
import * as M from "./portfolio_model.js";
import {PIE, ROW, boundaryAngle, createScene} from "./portfolio_scene.js";

const W0 = [40, 0, 0, 20, 40, 0], PAIR = [0, 2];

export default {
    id: "portfolio",
    title: "İnvestisiya portfeli",
    goal: "Risklə gəlirin əlaqəsini, diversifikasiyanın və korrelyasiyanın riski necə azaltdığını uydurma aktivlərlə hesablayın, böhranı və 10 illik gələcəyi sınayın.",
    width: 1200, height: 720,
    tasks: [
        {id: "diversify", text: "Ən azı iki riskli aktivi (hər biri ən azı 10 %) nağdsız elə qarışdırın ki, portfelin riski onların ən sakitinin riskindən ən azı 1 bənd aşağı olsun, jurnala yazın"},
        {id: "minvar", text: "Nağdsız mümkün olan ən az riskli portfeli tapın (minimumdan ən çox 2 % fərq) və jurnala yazın"},
        {id: "sharpe", text: "Şarp əmsalı mümkün maksimumun ən azı 98 %-i olan portfel qurub jurnala yazın"},
        {id: "storm", text: "Böhranı işə salın və böhran zamanı riski 9 %-dən çox olmayan, orta gəliri isə ən azı 7 % qalan portfeli jurnala yazın"},
        {id: "five", text: "Bir il sonra ziyan ehtimalı 4,5–5,5 %, orta gəliri ən azı 5,3 % olan portfel qurun və «10 il üzmək» ilə 2000 yolda yoxlayın"},
        {id: "hedge", text: "«2 aktiv» rejimində korrelyasiyanı −1 edib səhm və qızıldan riski 0,5 %-dən kiçik portfel tapın və jurnala yazın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, draw, fmt} = kit;
        const S = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {w: M.cleanWeights(saved.w, W0), pair: saved.pair === true, rho: Number.isFinite(saved.rho) ? fx.clamp(Math.round(saved.rho * 20) / 20, -1, 1) : 0, storm: saved.storm === true, stormK: 0,
            front: saved.front === true, sim: null, month: 0, hot: null, marks: [], seed: 1};
        if (Array.isArray(saved.marks)) st.marks = saved.marks.filter(m => Number.isFinite(m?.sd) && Number.isFinite(m?.mu)).slice(-30).map(m => ({sd: m.sd, mu: m.mu, storm: m.storm === true}));
        if (st.pair) st.w = onlyPair(st.w);
        st.stormK = st.storm ? 1 : 0;
        const shown = {sd: 0, mu: 0}, trail = [];
        let cov, now, eff = [], tan, assets, sMax = 34, pairCurve = null;
        function onlyPair(w) { const s = w[0] + w[2], a = s > 0 ? Math.round(100 * w[0] / s) : 50; return [a, 0, 100 - a, 0, 0, 0]; }
        const opts = () => ({storm: st.storm, pair: st.pair ? st.rho : null});

        /** Bazar şəraiti dəyişəndə: kovariasiya, sərhəd, nöqtə buludu (ağır hissə yalnız burada). */
        function market() {
            cov = M.covariance(opts()); sMax = st.storm ? 50 : 34;
            tan = M.tangency(M.covariance({storm: st.storm})); eff = M.frontier(M.covariance({storm: st.storm}));
            S.paintCloud(st.pair ? [] : M.cloud(cov, 700, M.seeded(77)), sMax);
            assets = M.ASSETS.map((a, i) => (st.pair && !PAIR.includes(i) ? null : {mu: a.mu, sd: i < 5 ? Math.sqrt(cov[i][i]) : 0}));
            pairCurve = st.pair ? Array.from({length: 41}, (_, k) => M.stats([k * 2.5, 0, 100 - k * 2.5, 0, 0, 0], cov)) : null;
            corrTable(); weights(st.w, true);
        }
        function weights(w, quiet = false) {
            st.w = w; now = M.stats(w, cov); st.sim = null; st.month = 0;
            stage.tween(shown, {sd: now.sd, mu: now.mu}, 0.3);
            trail.push({sd: now.sd, mu: now.mu}); if (trail.length > 40) trail.shift();
            sync(); if (!quiet) { ctx.hint(""); ctx.changed(); }
        }
        function change(i, v) { weights(M.setWeight(st.w, i, v, st.pair ? PAIR : null)); }
        function setPair(on) { st.pair = on; if (on) st.w = onlyPair(st.w); trail.length = 0; market(); ctx.changed(); }
        function setStorm(on) {
            st.storm = on; stage.tween(st, {stormK: on ? 1 : 0}, 0.9); trail.length = 0; market(); ctx.changed();
            if (on) { ctx.sound?.play("boom", {volume: 0.5}); stage.shake(7, 0.5); ctx.toast("Böhran: səhm, neft və texnologiya birlikdə düşür, korrelyasiyalar 0,8–0,9-a yaxınlaşır.", {kind: "warn"}); } else ctx.sound?.play("whoosh", {volume: 0.4});
        }
        function sail() {
            st.sim = M.simulate(st.w, {storm: st.storm, pair: st.pair ? st.rho : null, seed: ++st.seed}); st.month = 0;
            ctx.sound?.play("whoosh"); ctx.hint(""); sync();
        }
        function arrived() {
            const s = st.sim; read.set("sim", 100 * s.lossYear); ctx.sound?.play("ding", {volume: 0.6});
            const e = s.end.map(v => fmt(Math.round(v)));
            ctx.toast(`10 il sonra: yolların yarısı ${e[2]} ₼-dan çox, hər iyirmisindən biri ${e[0]} ₼-dan az verir.`, {});
            voy.add([mix(st.w), st.storm ? "böhranla" : "adi", ...[0, 2, 4].map(k => e[k]), fmt(100 * s.lossYear, 1)]);
            if (!st.storm && !st.pair && M.fiveLoss(st.w, cov)) ctx.complete?.("five");
            ctx.changed();
        }
        const mix = w => w.map((v, i) => (v ? `${M.ASSETS[i].name.toLocaleLowerCase("az")} ${v}` : "")).filter(Boolean).join(", ");
        function record() {
            table.add([mix(st.w), st.storm ? "böhran" : st.pair ? `2 aktiv, ρ = ${fmt(st.rho, 2).replace("-", "−")}` : "adi", fmt(now.mu, 2), fmt(now.sd, 2), now.sd > 0.05 ? fmt(now.sharpe, 2) : "—", fmt(100 * M.lossProb(now), 1), fmt(Math.round(M.valueAtRisk(now)))]);
            st.marks.push({sd: now.sd, mu: now.mu, storm: st.storm}); if (st.marks.length > 30) st.marks.shift();
            ctx.sound?.play("click"); ctx.changed();
            if (st.pair) { if (M.perfectHedge(st.w, st.rho)) { ctx.complete?.("hedge"); ctx.sound?.play("ding"); } return; }
            if (st.storm) { if (M.stormProof(st.w)) { ctx.complete?.("storm"); ctx.sound?.play("ding"); } return; }
            if (M.diversified(st.w, cov)) ctx.complete?.("diversify");
            if (M.nearMinimum(st.w, cov)) { ctx.complete?.("minvar"); ctx.sound?.play("ding"); }
            if (M.nearTangency(st.w, cov)) { ctx.complete?.("sharpe"); ctx.sound?.play("ding"); }
        }

        // ── səhnə ─────────────────────────────────────────────────────
        let dtNow = 0;
        stage.on("update", dt => {
            dtNow = dt;
            if (st.sim && st.month < M.MONTHS && dt) { st.month = Math.min(M.MONTHS, st.month + dt * 20); if (st.month >= M.MONTHS) arrived(); }
        });
        stage.on("background", g => {
            g.drawImage(S.base, 0, 0, stage.W, stage.H);
            S.sea(g, {sd: shown.sd, storm: st.stormK, t: stage.time * (st.sim && st.month < M.MONTHS ? 1.5 : 1), w: st.w, dt: dtNow});
            S.pie(g, st.w, {hot: st.hot, pair: st.pair}); S.list(g, st.w, st.pair ? PAIR : null);
            S.map(g, {me: shown, sMax, front: eff, tan, assets, trail, marks: st.marks, pairCurve, t: stage.time, showFront: st.front && !st.pair});
            S.voyage(g, {sim: st.sim, month: st.month, storm: st.storm});
            draw.tag(g, `dalğa = risk: ${fmt(shown.sd, 1)} %`, 14, 298, {align: "left", size: 14, bg: "rgba(12,40,56,.86)", color: "#eaf7fb"});
        });
        // dairənin sərhədləri
        const cuts = () => { let c = 0; return (st.pair ? [0] : [0, 1, 2, 3, 4]).map(i => { c = st.w.slice(0, i + 1).reduce((a, b) => a + b, 0); return {i, c}; }); };
        const near = p => cuts().filter(({c}) => { const a = boundaryAngle(c); return Math.hypot(p.x - PIE.x - Math.cos(a) * (PIE.r + 7), p.y - PIE.y - Math.sin(a) * (PIE.r + 7)) < 21; });
        stage.add({z: 10, cursor: "grab", hit: p => near(p).length > 0,
            onPointerDown(p) {
                const group = near(p); let pick = group.length === 1 ? group[0].i : null; const c0 = group[0].c;
                let last = c0;
                return {move(q) {
                    let c = (Math.atan2(q.y - PIE.y, q.x - PIE.x) + Math.PI / 2) / (Math.PI * 2) * 100; if (c < 0) c += 100;
                    if (Math.abs(c - last) > 50) c = last > 50 ? 100 : 0;
                    c = Math.round(c);
                    if (pick == null) { if (c === c0) return; pick = c > c0 ? group[group.length - 1].i : group[0].i; }
                    const next = st.pair ? 2 : pick + 1, w = st.w.slice(), before = w.slice(0, pick).reduce((a, b) => a + b, 0), both = w[pick] + w[next];
                    c = fx.clamp(c, before, before + both); last = c; st.hot = pick;
                    if (w[pick] === c - before) return;
                    w[pick] = c - before; w[next] = both - w[pick]; weights(w); ctx.sound?.play("tick", {volume: 0.25});
                }, up() { st.hot = null; ctx.changed(); }};
            }});
        // siyahıdakı − / + düymələri
        const button = p => { const i = Math.floor((p.y - ROW.y) / ROW.h); if (i < 0 || i > 5 || (st.pair && !PAIR.includes(i))) return null; const y = ROW.y + i * ROW.h + 24; for (const [dx, d] of [[176, -1], [254, 1]]) if (Math.hypot(p.x - ROW.x - dx, p.y - y) < 20) return {i, d}; return null; };
        stage.add({z: 9, cursor: "pointer", hit: p => !!button(p), onClick(p) { const b = button(p); if (b) { change(b.i, st.w[b.i] + b.d); ctx.sound?.play("click", {volume: 0.5}); } }});

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "mu", label: "Orta gəlir", unit: "% illik", digits: 2, color: "#2563eb"}, {id: "sd", label: "Risk σ", unit: "% illik", digits: 2, color: "#dc2626"},
            {id: "sh", label: "Şarp əmsalı", digits: 3, color: "#0f766e"}, {id: "pl", label: "1 ildə ziyan ehtimalı", unit: "%", digits: 1, color: "#b45309"},
            {id: "var", label: "95 % VaR, 10 000 ₼-dan", unit: "₼", digits: 0, color: "#b45309"}, {id: "sim", label: "Ziyan: 2000 yolda", unit: "%", digits: 1},
        ]);
        const act = ctx.side.section("Portfel");
        const r1 = act.row(); r1.button({label: "Jurnala yaz", kind: "primary", onClick: record}); const sailBtn = r1.button({label: "10 il üzmək", onClick: sail});
        const sliders = M.ASSETS.map((a, i) => act.slider({label: a.name, min: 0, max: 100, step: 1, value: st.w[i], unit: "%", digits: 0, onInput: v => change(i, v)}));
        const cond = ctx.side.section("Bazar");
        const stormT = cond.toggle({label: "Böhran", value: st.storm, onChange: setStorm});
        const frontT = cond.toggle({label: "Səmərəli sərhədi göstər", value: st.front, onChange: v => { st.front = v; ctx.changed(); }});
        const modeC = cond.chips({label: "Aktivlər", value: st.pair ? "pair" : "all", options: [{value: "all", label: "6 aktiv"}, {value: "pair", label: "2 aktiv: səhm və qızıl"}], onChange: v => setPair(v === "pair")});
        const rhoS = cond.slider({label: "Korrelyasiya ρ (2 aktiv)", min: -1, max: 1, step: 0.05, value: st.rho, format: v => fmt(v, 2).replace("-", "−"), onInput: v => { st.rho = Math.round(v * 20) / 20; if (st.pair) { trail.length = 0; market(); } }, onChange: () => ctx.changed()});
        ctx.side.section("Diqqət").note("Aktivlər və bütün rəqəmlər uydurmadır. Bu, tədris modelidir, investisiya məsləhəti deyil.");
        ctx.side.section("Necə işləyir").note("Portfelin gəliri payların çəkili ortasıdır, riski isə yox: σ² = Σ wᵢwⱼσᵢσⱼρᵢⱼ, ona görə birlikdə hərəkət etməyən aktivlər bir-birinin dalğasını söndürür. Şarp əmsalı (gəlir − 4 %) / σ-dır, 4 % nağdın gəliridir. Göy qırıq xətt nağdla ən yaxşı riskli qarışığı birləşdirir. 95 % VaR ilin ən pis 5 %-inin başladığı ziyandır. Səyahətdə aylıq gəlirlər normal paylanır, paylar hər ay bərpa olunur; real bazarda kəskin düşüşlər bundan daha tez-tez olur.", "key");

        const table = ctx.bottom.table({columns: ["Paylar, %", "Şərait", "Gəlir, %", "Risk σ, %", "Şarp", "Ziyan ehtimalı, %", "95 % VaR, ₼"], empty: "Portfel jurnalı boşdur."});
        const chart = ctx.bottom.chart({title: "Tək aktivlər və sizin portfel: risk, %", x: {label: "1 səhm · 2 istiqraz · 3 qızıl · 4 neft · 5 texnologiya · 6 siz", min: 0, max: 8}, y: {label: "σ, %", min: 0, max: 35}, series: [{id: "r", color: "#3f7fc4", type: "bar"}, {id: "me", color: "#dc2626", type: "bar"}]});
        const part = ctx.bottom.chart({title: "Səhm əlavə etdikcə risk: səhm + qızıl", x: {label: "səhmin payı, %", min: 0, max: 100}, y: {label: "σ, %", min: 0, max: 20}, series: [{id: "p1", color: "#d08a8a"}, {id: "cur", color: "#6b3f8f"}, {id: "m1", color: "#5fa777"}, {id: "now", color: "#111827", type: "dots"}]});
        part.el.append(ctx.bottom.legend([{label: "ρ = +1", color: "#d08a8a"}, {label: "seçilmiş ρ", color: "#6b3f8f"}, {label: "ρ = −1", color: "#5fa777"}]).el);
        const voy = ctx.bottom.table({columns: ["Səyahət: paylar, %", "Şərait", "5 %-lik pis hal, ₼", "Median, ₼", "95 %-lik yaxşı hal, ₼", "1 ildə ziyan, %"], empty: "Hələ səyahət olmayıb."});
        const corrT = ctx.bottom.table({columns: ["Korrelyasiya", ...M.ASSETS.slice(0, 5).map(a => a.name)]});
        if (Array.isArray(saved.rows)) table.load(saved.rows.slice(-40));
        if (Array.isArray(saved.voy)) voy.load(saved.voy.slice(-20));
        function corrTable() { const c = M.correlation(opts()); corrT.clear(); for (let i = 4; i >= 0; i--) corrT.add([M.ASSETS[i].name, ...c[i].map(v => fmt(v, 2).replace("-", "−"))]); }
        function sync() {
            read.set("mu", now.mu); read.set("sd", now.sd); read.set("sh", now.sd > 0.05 ? now.sharpe : "—"); read.set("pl", 100 * M.lossProb(now)); read.set("var", M.valueAtRisk(now)); read.set("sim", "—");
            sliders.forEach((s, i) => { s.set(st.w[i]); s.disable(st.pair && !PAIR.includes(i)); }); rhoS.disable(!st.pair); rhoS.set(st.rho); stormT.set(st.storm); frontT.set(st.front); modeC.set(st.pair ? "pair" : "all"); sailBtn.disable(false);
            chart.axes(null, {max: st.storm ? 50 : 35}); chart.set("r", assets.map((a, i) => (a && i < 5 ? [i + 1, a.sd] : null)).filter(Boolean)); chart.set("me", [[6, now.sd]]);
            const two = rho => { const c = M.covariance({storm: st.storm, pair: rho}); return Array.from({length: 41}, (_, k) => [k * 2.5, M.stats([k * 2.5, 0, 100 - k * 2.5, 0, 0, 0], c).sd]); };
            part.axes(null, {max: st.storm ? 32 : 20}); part.set("p1", two(1)); part.set("m1", two(-1)); part.set("cur", two(st.pair ? st.rho : 0)); part.set("now", st.pair ? [[st.w[0], now.sd]] : []);
        }
        market(); Object.assign(shown, {sd: now.sd, mu: now.mu});
        if (!ctx.saved) ctx.hint("Gəmi çox yırğalanır. Dairənin dəstəklərini çəkib payları dəyişin, dənizi sakitləşdirin.");
        return {
            save: () => ({w: st.w, pair: st.pair, rho: st.rho, storm: st.storm, front: st.front, marks: st.marks, rows: table.rows(), voy: voy.rows()}),
            reset() { Object.assign(st, {w: W0.slice(), pair: false, rho: 0, storm: false, stormK: 0, front: false, marks: [], sim: null, month: 0}); trail.length = 0; table.clear(); voy.clear(); market(); },
            destroy() {},
        };
    },
};
