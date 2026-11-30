// Fizika · Toqquşmalar. Üç səhnə: «Hava yolu» (arabacıqlar), «Nyuton beşiyi», «2D bilyard».
// Əllə: rəfdən yükləri arabacığa sürükləyin (kütlə), yaşıl oxun ucunu çəkin və ya arabacığı itələyib
// buraxın (sürət), tamponu seçin (yay / plastilin / qismən elastik / partlayış) və «Başlat» basın.
// Model (ətraflı: collision_model.js): bərpa əmsalı e olan 1-ölçülü toqquşma,
//   v1' = (m1·v1 + m2·v2 − m2·e·(v1 − v2))/(m1 + m2),  v2' = (m1·v1 + m2·v2 + m1·e·(v1 − v2))/(m1 + m2);
// impuls həmişə saxlanır, itən enerji ΔE = ½·μ·(1 − e²)·(v1 − v2)². Hərəkət hadisədən-hadisəyə dəqiq
// inteqrallanır (tunel effekti yoxdur). Partlayışda yay enerjisi E impuls saxlanmaqla bölünür (Σp = 0).
// Nyuton beşiyi: 5 riyazi rəqqas + ardıcıl bərabər kütləli toqquşmalar. 2D bilyard: impuls mərkəzlər xətti boyunca.
import * as M from "./collision_model.js";
import {COLORS, NAMES} from "./collision_draw.js";
import {createTrack, DEF_X} from "./collision_track.js";
import {createCradle} from "./collision_cradle.js";
import {createPucks} from "./collision_pucks.js";

const SCENES = [{value: "track", label: "Hava yolu"}, {value: "cradle", label: "Nyuton beşiyi"}, {value: "pucks", label: "2D bilyard"}];
const TYPES = [
    {value: "elastic", label: "Yay (elastik)", color: "#64748b", name: "Elastik", note: "Yay tamponlar: e = 1. Həm impuls, həm də kinetik enerji saxlanır."},
    {value: "inelastic", label: "Plastilin (qeyri-elastik)", color: "#c026d3", name: "Qeyri-elastik", note: "Plastilin: e = 0. Arabacıqlar yapışıb birlikdə gedir — impuls saxlanır, enerjinin bir hissəsi istiliyə və deformasiyaya çevrilir."},
    {value: "partial", label: "Qismən elastik", color: "#334155", name: "Qismən elastik", note: "Rezin tamponlar: 0 < e < 1. Ayrılma sürəti yaxınlaşma sürətinin e hissəsidir."},
    {value: "explosion", label: "Partlayış", color: "#dc2626", name: "Partlayış", note: "Arabacıqlar birlikdədir, aralarında sıxılmış yay var. «Burax» — əks tərəflərə uçurlar, tam impuls sıfır qalır."},
];
const PRESETS = [
    {label: "Bərabər kütlələr · elastik", bumper: "elastic", m: [1, 1], v: [2, 0]},
    {label: "Ağır yüngülə çırpılır", bumper: "elastic", m: [3, 1], v: [1.5, 0]},
    {label: "Yüngül ağıra çırpılır", bumper: "elastic", m: [1, 4], v: [2.5, 0]},
    {label: "Tam qeyri-elastik", bumper: "inelastic", m: [1, 1], v: [2, 0]},
    {label: "Qarşı-qarşıya · bərabər impuls", bumper: "inelastic", m: [1, 2], v: [2, -1]},
    {label: "Partlayış 1 : 3", bumper: "explosion", m: [1, 3], v: [0, 0], charge: 6},
];
const DEF = {scene: "track", n: 2, bumper: "elastic", e: 0.5, charge: 6, walls: false, friction: false, mu: 0.03, slow: true, showV: true, showP: true, showCM: true};
const defCarts = () => [{m: 1, v: 1.5, x0: DEF_X[2][0]}, {m: 1, v: 0, x0: DEF_X[2][1]}, {m: 1, v: 0, x0: DEF_X[2][2]}];
const num = (v, d, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const half = v => Math.round(v * 2) / 2;

export default {
    id: "collision",
    title: "Toqquşmalar",
    goal: "Arabacıqları toqquşdurun və ya partlayışla ayırın: impulsun həmişə, kinetik enerjinin isə yalnız elastik toqquşmada saxlandığını ölçün.",
    tasks: [
        {id: "equal-elastic", text: "Bərabər kütləli iki arabacığın elastik toqquşmasını aparın — sürətlərini mübadilə etdiklərini görün"},
        {id: "heavy-light", text: "Ağır arabacığı (ən azı 2 dəfə ağır) dayanmış yüngül arabacığa çırpın"},
        {id: "inelastic-loss", text: "Tam qeyri-elastik (plastilin) toqquşma aparın və itən enerjinin faizini oxuyun"},
        {id: "stop-dead", text: "İki arabacığı elə toqquşdurun ki, hər ikisi yerində dayansın (bərabər və əks impulslar)"},
        {id: "explosion", text: "Partlayış rejimini fərqli kütlələrlə işə salın və tam impulsun sıfır qaldığını yoxlayın"},
        {id: "conclude", text: "Jurnalda ən azı 5 sətir və 2 fərqli toqquşma növü toplayıb Σp əvvəl = Σp sonra qrafikindən nəticə çıxarın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, draw} = kit;
        const saved = ctx.saved || {};
        const st = {...DEF, carts: defCarts(), cradle: {real: false}, pucks: {}, journal: []};
        for (const k of Object.keys(DEF)) if (typeof saved[k] === typeof DEF[k]) st[k] = saved[k];
        if (!SCENES.some(s => s.value === st.scene)) st.scene = "track";
        if (!TYPES.some(t => t.value === st.bumper)) st.bumper = "elastic";
        st.n = st.n === 3 ? 3 : 2; st.e = num(st.e, 0.5, 0, 1); st.charge = num(st.charge, 6, 1, 16); st.mu = num(st.mu, 0.03, 0.01, 0.3);
        if (Array.isArray(saved.carts)) saved.carts.slice(0, 3).forEach((c, i) => {
            st.carts[i] = {m: half(num(c?.m, 1, M.M_MIN, M.M_MAX)), v: num(c?.v, 0, -M.V_MAX, M.V_MAX), x0: num(c?.x0, st.carts[i].x0, 0, M.LEN)};
        });
        if (saved.cradle) st.cradle.real = !!saved.cradle.real;
        if (saved.pucks && typeof saved.pucks === "object") st.pucks = saved.pucks;
        if (Array.isArray(saved.journal)) st.journal = saved.journal.filter(r => r && Number.isFinite(r.m1) && Number.isFinite(r.u1)).slice(-60);
        let pendingLaunch = 0, goBtn = null;

        const sceneChips = ctx.side.section("Səhnə").chips({options: SCENES, value: st.scene, onChange: v => setScene(v)});
        const T = [];                                   // yalnız «Hava yolu» bölmələri
        const sec = (title, opts) => { const s = ctx.side.section(title, opts); T.push(s); return s; };
        const ctl = sec("İdarə"), ctlRow = ctl.row();
        const api = {sync, changed: () => ctx.changed(), collision: addRecord, runStart, sample, phase: onPhase};
        const track = createTrack(ctx, st, api);
        const cradle = createCradle(ctx, st, api);
        const pucks = createPucks(ctx, st, api);
        const scenes = {track, cradle, pucks};
        stage.on("background", g => scenes[st.scene].background(g));
        stage.on("update", (dt, real) => {
            if (pendingLaunch > 0 && (pendingLaunch -= real) <= 0 && st.scene === "track") track.launch();
            scenes[st.scene].update(dt, real);
        });
        stage.on("overlay", g => { scenes[st.scene].overlay(g); refreshTable(); });

        // səhnə nişanları (kətanın yuxarı sol küncü)
        let tx = 20;
        SCENES.forEach(sc => {
            const w = 26 + sc.label.length * 7.2, x = tx; tx += w + 6;
            stage.add({
                z: 90, x: x + w / 2, y: 48, w, h: 32,
                onClick() { setScene(sc.value); ctx.sound?.play("click"); },
                draw(g, s, {hovered}) {
                    const on = st.scene === sc.value;
                    g.fillStyle = on ? "#0f172a" : hovered ? "rgba(255,255,255,.98)" : "rgba(255,255,255,.82)";
                    draw.roundRect(g, x, 16, w, 32, 16); g.fill();
                    g.strokeStyle = on ? "#0f172a" : "rgba(15,23,42,.18)"; g.lineWidth = 1; g.stroke();
                    g.font = draw.font(12.5, 800); g.fillStyle = on ? "#f8fafc" : "#334155"; g.textAlign = "center"; g.fillText(sc.label, x + w / 2, 36.5);
                },
            });
        });

        // ── yan panel ─────────────────────────────────────────────────────
        goBtn = ctlRow.button({label: "Başlat", kind: "primary", onClick: () => track.toggle()});
        ctlRow.button({label: "Düzülüşü sıfırla", onClick: () => { track.layout(true); track.rearm(); sync(); ctx.changed(); }});
        ctlRow.button({label: "Jurnalı təmizlə", onClick: () => { st.journal = []; renderJournal(); ctx.changed(); }});
        const pre = sec("Hazır nümunələr", {note: "Bir kliklə qurulur və özü işə düşür."}).row();
        PRESETS.forEach(p => pre.button({label: p.label, onClick: () => applyPreset(p)}));

        const meas = sec("Ölçmələr");
        const cellMap = buildTable(meas.host);
        meas.note("m — kq · v — m/s · p — kq·m/s · Eₖ — C. Σ sətrində v — kütlə mərkəzinin sürətidir.");
        const read = meas.readouts([
            {id: "lost", label: "İtən enerji ΔE", color: "#ea580c"},
            {id: "e", label: "e (ölçülmüş)", color: "#7c3aed"},
        ]);

        const bump = sec("Tampon — toqquşmanın növü");
        const typeChips = bump.chips({options: TYPES, value: st.bumper, onChange: v => setBumper(v)});
        const typeNote = bump.note("", "key");
        const eS = bump.slider({label: "Bərpa əmsalı e", min: 0, max: 1, step: 0.05, value: st.e, digits: 2,
            onInput: v => { st.e = v; track.rearm(); }, onChange: () => ctx.changed()});
        const chS = bump.slider({label: "Yayın (atımlığın) enerjisi", min: 1, max: 16, step: 0.5, value: st.charge, unit: "C", digits: 1,
            onInput: v => { st.charge = v; track.rearm(); }, onChange: () => ctx.changed()});

        const cs = sec("Arabacıqlar");
        const mS = [], vS = [];
        NAMES.forEach((nm, i) => {
            mS[i] = cs.slider({label: `${nm} · kütlə`, min: M.M_MIN, max: M.M_MAX, step: 0.5, value: st.carts[i].m, unit: "kq", digits: 1,
                onInput: v => { st.carts[i].m = v; track.rearm(); }, onChange: () => ctx.changed()});
            vS[i] = cs.slider({label: `${nm} · başlanğıc sürət`, min: -M.V_MAX, max: M.V_MAX, step: 0.1, value: st.carts[i].v, unit: "m/s", digits: 1,
                onInput: v => { st.carts[i].v = v; track.rearm(); }, onChange: () => ctx.changed()});
        });
        const thirdT = cs.toggle({label: "Üçüncü arabacıq (C)", value: st.n === 3, onChange: v => { st.n = v ? 3 : 2; track.layout(true); track.rearm(); sync(); ctx.changed(); }});

        const road = sec("Yol və görünüş");
        const tg = {};
        [["walls", "Uc tamponları (elastik divarlar)"], ["friction", "Sürtünmə"]].forEach(([k, label]) => {
            tg[k] = road.toggle({label, value: st[k], onChange: v => { st[k] = v; track.rearm(); sync(); ctx.changed(); }});
        });
        const muS = road.slider({label: "Sürtünmə əmsalı μ", min: 0.01, max: 0.3, step: 0.01, value: st.mu, digits: 2,
            onInput: v => { st.mu = v; track.rearm(); }, onChange: () => ctx.changed()});
        [["slow", "Yavaş çəkiliş (toqquşma anında)"], ["showV", "Sürət vektorları (v)"], ["showP", "İmpuls vektorları (p)"], ["showCM", "Kütlə mərkəzi"]].forEach(([k, label]) => {
            tg[k] = road.toggle({label, value: st[k], onChange: v => { st[k] = v; ctx.changed(); }});
        });
        sec("Necə işləyir").note("Rəfdəki yükləri arabacığın üstünə sürükləyin, artığını üstündən götürüb kənara atın. Yaşıl oxun ucundakı dəstəyi sağa-sola çəkin və ya arabacığı "
            + "sürətlə itələyib buraxın. Hər toqquşma jurnala özü yazılır: Σp əvvəl və sonra həmişə bərabərdir, enerji isə yalnız elastik toqquşmada saxlanır.");

        // ── jurnal ────────────────────────────────────────────────────────
        const chartS = ctx.bottom.chart({title: "Σp sonra — Σp əvvəl: bütün nöqtələr y = x xəttindədir", x: {label: "Σp əvvəl, kq·m/s", min: -4, max: 4}, y: {label: "Σp sonra", min: -4, max: 4},
            series: [{id: "line", color: "#94a3b8"}, {id: "hit", color: "#2563eb", type: "dots"}, {id: "stick", color: "#c026d3", type: "dots"}, {id: "boom", color: "#dc2626", type: "dots"}]});
        chartS.el.append(ctx.bottom.legend([{label: "y = x (impuls saxlanır)", color: "#94a3b8"}, {label: "elastik / qismən", color: "#2563eb"}, {label: "qeyri-elastik", color: "#c026d3"}, {label: "partlayış", color: "#dc2626"}]).el);
        const chartP = ctx.bottom.chart({title: "Son buraxılış: arabacıqların impulsu p(t)", x: {label: "t, s", min: 0}, y: {label: "p, kq·m/s"},
            series: [...NAMES.map((nm, i) => ({id: nm, color: COLORS[i]})), {id: "sum", color: "#0f172a"}]});
        chartP.el.append(ctx.bottom.legend([...NAMES.map((nm, i) => ({label: `p ${nm}`, color: COLORS[i]})), {label: "Σp", color: "#0f172a"}]).el);
        const table = ctx.bottom.table({columns: ["#", "Növ", "Cüt", "m₁, kq", "m₂, kq", "v₁, m/s", "v₂, m/s", "v₁′, m/s", "v₂′, m/s", "Σp əvvəl", "Σp sonra", "İtən enerji, %"], max: 60,
            empty: "Hələ toqquşma yoxdur — arabacığa sürət verib «Başlat» basın."});
        if (saved.pt) chartP.load(saved.pt);
        renderJournal();
        checkTasks();

        function typeLabel(r) {
            const t = TYPES.find(x => x.value === r.type) || TYPES[0];
            return r.type === "partial" ? `Qismən (e = ${fmt(r.e, 2)})` : r.type === "explosion" ? `Partlayış (${fmt(r.E, 1)} C)` : t.name;
        }
        function rowOf(r, i) {
            const e0 = M.ke(r.m1, r.v1) + M.ke(r.m2, r.v2);
            return [i + 1, typeLabel(r), `${r.n1}–${r.n2}`, fmt(r.m1, 1), fmt(r.m2, 1), fmt(r.v1, 2), fmt(r.v2, 2), fmt(r.u1, 2), fmt(r.u2, 2),
                fmt(r.m1 * r.v1 + r.m2 * r.v2, 2), fmt(r.m1 * r.u1 + r.m2 * r.u2, 2), e0 > 1e-9 ? fmt(Math.max(0, (r.lost / e0) * 100), 1) : "—"];
        }
        function renderJournal() {
            table.load(st.journal.map(rowOf));
            const pts = {hit: [], stick: [], boom: []};
            let lim = 4;
            for (const r of st.journal) {
                const a = r.m1 * r.v1 + r.m2 * r.v2, b = r.m1 * r.u1 + r.m2 * r.u2;
                pts[r.type === "explosion" ? "boom" : r.type === "inelastic" ? "stick" : "hit"].push([a, b]);
                lim = Math.max(lim, Math.ceil(Math.abs(a) * 1.15), Math.ceil(Math.abs(b) * 1.15));
            }
            chartS.axes({min: -lim, max: lim}, {min: -lim, max: lim});
            chartS.set("line", [[-lim, -lim], [lim, lim]]);
            for (const k of Object.keys(pts)) chartS.set(k, pts[k]);
        }
        function addRecord(r) {
            st.journal.push(r);
            if (st.journal.length > 60) st.journal.shift();
            renderJournal();
            checkTasks();
            const pa = r.m1 * r.u1 + r.m2 * r.u2;
            ctx.announce(`${typeLabel(r)}: tam impuls ${fmt(pa, 2)} kiloqram metr bölünsün saniyə, toqquşmadan əvvəl və sonra eynidir.`);
            ctx.changed();
        }
        function checkTasks() {
            const J = st.journal, z = 0.03;
            for (const r of J) {
                const hit = r.type !== "explosion";
                if (hit && r.e >= 0.999 && Math.abs(r.m1 - r.m2) < 1e-6) ctx.complete?.("equal-elastic");
                if (hit && ((Math.abs(r.v2) < z && Math.abs(r.v1) > 0.1 && r.m1 >= 2 * r.m2) || (Math.abs(r.v1) < z && Math.abs(r.v2) > 0.1 && r.m2 >= 2 * r.m1))) ctx.complete?.("heavy-light");
                if (hit && r.e === 0 && r.lost > 0.01) ctx.complete?.("inelastic-loss");
                if (hit && Math.abs(r.u1) < z && Math.abs(r.u2) < z && Math.abs(r.v1) > 0.2 && Math.abs(r.v2) > 0.2) ctx.complete?.("stop-dead");
                if (!hit && Math.abs(r.m1 - r.m2) > 0.01) ctx.complete?.("explosion");
            }
            if (J.length >= 5 && new Set(J.map(r => r.type)).size >= 2) ctx.complete?.("conclude");
        }
        function runStart() { chartP.clear(); }
        function sample(t, ps) {
            ps.forEach((p, i) => chartP.add(NAMES[i], t, p));
            chartP.add("sum", t, ps.reduce((s, p) => s + p, 0));
        }
        function onPhase(phase) {
            goBtn?.setLabel(phase === "setup" ? (st.bumper === "explosion" ? "Burax" : "Başlat") : "Başlanğıca qaytar");
            if (phase !== "setup" && st.scene === "track") ctx.hint("");
        }

        // ── «əvvəl / sonra» cədvəli (yan panel) ───────────────────────────
        function buildTable(host) {
            const wrap = document.createElement("div"); wrap.className = "lab-table-wrap"; wrap.style.maxHeight = "none";
            const tb = document.createElement("table"); tb.className = "lab-table"; tb.style.fontSize = ".76rem";
            const head = tb.createTHead().insertRow();
            ["", "m", "v", "p", "Eₖ"].forEach(h => { const th = document.createElement("th"); th.textContent = h; th.style.padding = ".3rem .35rem"; head.append(th); });
            const body = tb.createTBody(), map = {};
            for (const key of ["A0", "A1", "B0", "B1", "C0", "C1", "S0", "S1"]) {
                const tr = body.insertRow(), who = key[0], after = key[1] === "1";
                const th = tr.insertCell(); th.textContent = `${who === "S" ? "Σ" : who} ${after ? "sonra" : "əvvəl"}`;
                th.style.fontWeight = "750"; th.style.color = who === "S" ? "#0f172a" : COLORS[NAMES.indexOf(who)];
                map[key] = {tr, cells: [1, 2, 3, 4].map(() => tr.insertCell()), text: ""};
                for (const td of tr.cells) { td.style.padding = ".28rem .35rem"; td.style.whiteSpace = "nowrap"; }
                if (after) for (const td of tr.cells) td.style.borderBottomColor = "#cbd5e1";
            }
            wrap.append(tb); host.append(wrap);
            return map;
        }
        function setRow(key, vals, hidden) {
            const row = cellMap[key], text = hidden ? "hidden" : vals.join("|");
            if (row.text === text) return;
            row.text = text; row.tr.hidden = !!hidden;
            if (!hidden) vals.forEach((v, i) => { row.cells[i].textContent = v; });
        }
        function refreshTable() {
            if (st.scene !== "track") return;
            const {before, after, last} = track.view();
            const line = (list, i) => (list ? [fmt(list[i].m, 1), fmt(list[i].v, 2), fmt(list[i].m * list[i].v, 2), fmt(M.ke(list[i].m, list[i].v), 2)] : ["—", "—", "—", "—"]);
            const total = list => {
                if (!list) return ["—", "—", "—", "—"];
                const m = list.reduce((s, c) => s + c.m, 0), p = list.reduce((s, c) => s + c.m * c.v, 0), E = list.reduce((s, c) => s + M.ke(c.m, c.v), 0);
                return [fmt(m, 1), fmt(p / m, 2), fmt(p, 2), fmt(E, 2)];
            };
            NAMES.forEach((nm, i) => { setRow(nm + "0", i < st.n ? line(before, i) : [], i >= st.n); setRow(nm + "1", i < st.n ? line(after, i) : [], i >= st.n); });
            setRow("S0", total(before)); setRow("S1", total(after));
            if (last && last.type === "hit") {
                const e0 = M.ke(last.mA, last.vA) + M.ke(last.mB, last.vB);
                read.set("lost", `${fmt(last.lost, 2)} C · ${fmt(e0 > 0 ? (last.lost / e0) * 100 : 0, 1)} %`);
                read.set("e", fmt(Math.abs(last.uB - last.uA) / Math.abs(last.vA - last.vB), 2));
            } else if (last) { read.set("lost", `+${fmt(last.E, 1)} C (yaydan)`); read.set("e", "—"); }
            else { read.set("lost", "—"); read.set("e", "—"); }
        }

        // ── vəziyyət dəyişiklikləri ───────────────────────────────────────
        function sync() {
            const boom = st.bumper === "explosion", t = TYPES.find(x => x.value === st.bumper);
            typeChips.set(st.bumper); typeNote.set(t.note);
            eS.set(st.e); chS.set(st.charge); muS.set(st.mu);
            eS.el.hidden = st.bumper !== "partial"; chS.el.hidden = !boom; muS.el.hidden = !st.friction;
            NAMES.forEach((nm, i) => {
                mS[i].set(st.carts[i].m); vS[i].set(st.carts[i].v);
                mS[i].el.hidden = i >= st.n; vS[i].el.hidden = i >= st.n || boom;
            });
            thirdT.set(st.n === 3);
            for (const k of Object.keys(tg)) tg[k].set(st[k]);
            onPhase(track.rt.phase);
        }
        function setBumper(v) {
            const was = st.bumper;
            st.bumper = v;
            if ((v === "explosion") !== (was === "explosion")) track.layout(true);
            track.rearm(); sync(); ctx.changed();
            ctx.sound?.play("click");
            ctx.hint(track.hintText());
        }
        function applyPreset(p) {
            if (st.scene !== "track") setScene("track");
            Object.assign(st, {n: 2, bumper: p.bumper, walls: false, friction: false});
            if (p.charge) st.charge = p.charge;
            p.m.forEach((m, i) => { st.carts[i].m = m; st.carts[i].v = p.v[i]; });
            track.layout(true); track.rearm(); sync(); ctx.changed();
            ctx.sound?.play("click");
            pendingLaunch = 0.75;
        }
        function setScene(v) {
            st.scene = v; pendingLaunch = 0;
            for (const k of Object.keys(scenes)) scenes[k].show(k === v);
            for (const s of T) s.host.hidden = v !== "track";
            sceneChips.set(v);
            ctx.hint(scenes[v].hintText?.() || "");
            ctx.changed();
        }

        sync();
        for (const k of Object.keys(scenes)) scenes[k].show(k === st.scene);
        for (const s of T) s.host.hidden = st.scene !== "track";
        if (!ctx.saved) ctx.hint(track.hintText());
        return {
            save: () => ({
                ...Object.fromEntries(Object.keys(DEF).map(k => [k, st[k]])),
                carts: st.carts.map(c => ({m: c.m, v: c.v, x0: Math.round(c.x0 * 1000) / 1000})),
                cradle: {real: st.cradle.real}, pucks: pucks.save(), journal: st.journal,
                pt: Object.fromEntries(Object.entries(chartP.data()).map(([k, v]) => [k, v.filter((_, i) => i % 3 === 0).map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 1000) / 1000])])),
            }),
            reset() {
                Object.assign(st, DEF, {carts: defCarts(), journal: []});
                st.cradle.real = false;
                cradle.reset(); pucks.reset();
                track.layout(true); track.rearm(); track.clearFx();
                chartP.clear(); renderJournal(); sync(); setScene("track");
                ctx.hint(track.hintText());
            },
            destroy() { cradle.destroy?.(); pucks.destroy?.(); },
        };
    },
};
