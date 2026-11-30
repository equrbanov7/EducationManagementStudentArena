// Kimya · Reaksiya masası. Rəfdəki 24 reaktivi (turşular, qələvi, duz məhlulları, H₂O₂, indikator,
// sabun, soda, mərmər, Zn, Mg, Na) əllə götürüb stəkana, kolbaya, sınaq şüşələrinə tökün; qabları
// ştativə/plitəyə aparın, Bunzen ocağını yandırın, qarışdırın, termometr salın, tıxacla bağlayın.
// Model (reactions_chem.js, reactions_rules.js): mol balansı + məhdudlaşdırıcı reagent; reaksiyalar
// ion yüklərindən balanslaşdırılır, ΔH = ΣΔfH(məhsul) − ΣΔfH(reagent); sürət — qarışma, səth sahəsi,
// qatılıq və Arrenius (T); istilik balansı (C = m·c + şüşə), qaynama, Nyuton soyuması; bağlı qabda
// p = nRT/V + p(H₂O); həll olma T-dən asılıdır (PbI₂ isti suda həll olur, soyuyanda kristallaşır).
import {VESSELS, ROOM, VM20, reagent, pretty, formulaOf, SPECIES} from "./reactions_data.js";
import {newVessel, step, snapshot, restore, clearVessel, contents, reactionList} from "./reactions_chem.js";
import {newVis, updateVis, drawVessel, geom} from "./reactions_draw.js";
import {drawRoom, drawBoard, drawPuddles, BENCH, TRIPOD, TRIPOD_TOP, PLATE, SINK} from "./reactions_gear.js";
import {createBench} from "./reactions_bench.js";
import {createPanel, observations} from "./reactions_panel.js";
import {createFx} from "./reactions_fx.js";
import {createFeel} from "./reactions_feel.js";
import {createSplint} from "./reactions_splint.js";

const STATIONS = new Set(["bench", "rack", "tripod", "plate"]);

export default {
    id: "reactions",
    title: "Reaksiya masası",
    goal: "Reaktivləri qablara töküb qarışdırın, qızdırın və hansı maddələrin reaksiyaya girdiyini, nə qədər qaz, çöküntü və istilik ayrıldığını müşahidə edin.",
    tasks: [
        {id: "pour", text: "Rəfdən reaktiv şüşəsini götürüb qaba tökün"},
        {id: "reaction", text: "İki reaktivi qarışdırıb reaksiya başladın"},
        {id: "gas", text: "Qaz ayrılan reaksiya aparın (məsələn, metal və ya mərmər + turşu)"},
        {id: "precipitate", text: "Çöküntü əmələ gətirən reaksiya aparın"},
        {id: "heat", text: "Qabı ocaqda və ya plitədə 60 °C-dən yuxarı qızdırın"},
        {id: "conclude", text: "Ən azı 4 müxtəlif reaksiya aparıb jurnalda nəticələri müqayisə edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, fmt = kit.fmt;
        const saved = ctx.saved || null;
        const particles = stage.add(fx.createParticles({z: 60}));
        stage.add({z: 22, draw(g) { drawPuddles(g, lab.puddles, stage.time, kit, "foam"); }});
        const lab = {
            vessels: VESSELS.map(def => ({v: newVessel(def), vis: newVis(), station: def.type === "tube" ? "rack" : "bench", benchX: def.home})),
            burner: {x: 575, home: 575, placed: false, flame: 0}, plate: {power: 0, T: ROOM},
            tools: {thermo: null, stopper: null}, puddles: [], sel: "beaker", particles, pour: null, time: 0,
        };
        const recOf = id => lab.vessels.find(r => r.v.def.id === id);
        const selRec = () => recOf(lab.sel) || lab.vessels[0];
        restoreState(saved);

        const fxs = createFx(kit, particles, stage);
        let noRxSig = {};
        const hooks = {
            drawVessel(g, rec, o) { drawVessel(g, rec.v, rec.vis, {...o, t: stage.time, label: rec.station === "bench" ? rec.v.def.short : "", stir: rec.stir}, kit); },
            select(id) { lab.sel = id; },
            changed() { ctx.changed(); },
            poured(rec, label, amount, kind) {
                const r = reagent(label);
                let text;
                if (!r) text = `«${label}» qabından ${fmt(amount, 1)} mL töküldü`;
                else if (kind === "solid") text = `${amount} qaşıq ${formulaOf(r)} (${fmt(amount * r.grams, 2)} q) əlavə edildi`;
                else if (kind === "drops") text = `${amount} damcı fenolftalein əlavə edildi`;
                else text = `${fmt(amount, 1)} mL ${formulaOf(r)}${r.conc ? " (" + r.conc + ")" : ""} əlavə edildi`;
                panel.log(lab.time, rec, text, rec.v.T);
                ctx.complete?.("pour");
                rec.checkAt = lab.time + 1.6;
                ctx.announce(text);
                ctx.changed();
            },
            event(type, rec, extra) {
                feel.on(type, rec, extra);
                if (type === "splatter") {
                    fxs.splatter(rec);
                    ctx.toast("Suyu qatı turşuya tökmək olmaz! Su səthdə qaynayır və turşu sıçrayır. Həmişə turşunu suya tökün.", {kind: "error"});
                    panel.log(lab.time, rec, "⚠ Su qatı H₂SO₄-ə töküldü — sıçrama", rec.v.T);
                }
            },
            dumped(rec) {
                clearVessel(rec.v); rec.vis = newVis(); rec.gasHead = null;
                feel.on("dump", rec);
                panel.log(lab.time, rec, "Qab lavaboya boşaldıldı", null);
                ctx.changed();
            },
            detachTools(rec) { if (lab.tools.thermo === rec.v.def.id) lab.tools.thermo = null; },
            unsealed(rec, P) {
                fxs.whoosh(rec, P); feel.on("unseal", rec, P);
                panel.log(lab.time, rec, `Tıxac çıxarıldı (p = ${fmt(P, 2)} atm)${P > 1.3 ? " — qaz fışıltı ilə çıxdı" : ""}`, rec.v.T);
            },
        };
        const feel = createFeel(ctx, lab, particles);
        const bench = createBench(ctx, lab, hooks);
        const splint = createSplint(ctx, lab, {snd: feel.snd, blast: (x, y, k) => fxs.blast(x, y, k), select: id => { lab.sel = id; }, log: (rec, text) => { panel.log(lab.time, rec, text, rec.v.T); ctx.changed(); }});

        const api = {
            select(id) { lab.sel = id; },
            add(rid, level) { bench.add(selRec(), rid, level); },
            move(st) { bench.move(selRec(), st); },
            burner() { bench.burnerToggle(); },
            stopper() { bench.stopperToggle(selRec()); },
            thermo() { bench.thermoToggle(selRec()); },
            stir() { bench.stir(selRec()); },
            splint() { splint.auto(selRec()); },
            splintMode() { splint.toggle(); },
            clean() { cleanBench(); panel.log(lab.time, null, "Masa təmizləndi, yeni qablar götürüldü", null); ctx.changed(); },
        };
        const panel = createPanel(ctx, lab, api);
        panel.load(saved?.panel);
        checkTasks();
        let heatNoted = false;

        // ── səhnə: fon və üst qat ───────────────────────────────────────
        stage.on("background", g => {
            drawRoom(g, stage, kit);
            drawBoard(g, boardInfo(), stage.time, kit);
            drawPuddles(g, lab.puddles, stage.time, kit, "liquid");
        });
        stage.on("overlay", g => {
            feel.overlay(g);
            fxs.overlay(g, lab.vessels);
            const held = stage.dragging;
            if (held?.kind === "vessel") {
                const d = held.rec.v.def;
                zone(g, TRIPOD.x - 70, TRIPOD_TOP - 40, 140, 52, "Ştativ (ocaq)");
                if (d.type !== "tube") zone(g, PLATE.x - 72, PLATE.top - 40, 144, 46, "Plitə");
                zone(g, SINK.x - 62, BENCH - 70, 124, 84, "Lavabo — boşalt");
            }
            if (held?.kind === "burner") zone(g, TRIPOD.x - 60, BENCH - 90, 120, 92, "Ştativin altı");
            if (held && (held.kind === "reagent" || held.kind === "vessel" || held.kind === "stopper" || held.kind === "thermo" || held.kind === "splint")) {
                for (const r of lab.vessels) {
                    if (r.v.broken || r === held.rec) continue;
                    const o = r.obj, top = o.y - r.v.def.h, active = held.pourTo === r || held.rec?.pourTo === r;
                    const blocked = held.blocked === r || held.rec?.blocked === r;
                    g.strokeStyle = blocked ? "rgba(220,38,38,.9)" : active ? "rgba(37,99,235,.95)" : "rgba(37,99,235,.4)";
                    g.lineWidth = active || blocked ? 3 : 2; g.setLineDash([6, 5]);
                    g.beginPath(); g.ellipse(o.x, top, geom(r.v.def, draw).mouth / 2 + 10, 7, 0, 0, 6.283); g.stroke(); g.setLineDash([]);
                    if (blocked) draw.tag(g, "Tıxacla bağlıdır", o.x, top - 22, {size: 11, bg: "#b91c1c", color: "#fff"});
                }
            }
            if (lab.pour?.target) {
                const t = lab.pour.target, r = reagent(lab.pour.label);
                const txt = !r || r.kind === "liquid" ? `+${fmt(lab.pour.total, 1)} mL ${r ? formulaOf(r) : ""}` : r.kind === "drops" ? `+${lab.pour.total} damcı` : `+${lab.pour.total} qaşıq ${formulaOf(r)}`;
                draw.tag(g, txt, t.obj.x, t.obj.y + 40, {size: 12, bg: "#1d4ed8", color: "#fff"});
            }
            if (!held && stage.pointer.inside) {
                const o = stage.objectAt(stage.pointer, x => x.kind === "reagent");
                if (o) {
                    const r = o.r;
                    draw.tag(g, `${r.name}${r.conc ? " · " + r.conc : ""}${r.kind === "solid" ? " (1 qaşıq)" : ""}`, fx.clamp(o.x, 120, 1080), o.y + 16, {size: 12, bg: "rgba(15,23,42,.88)", color: "#f8fafc"});
                }
            }
        });
        function zone(g, x, y, w, h, label) {
            g.save(); g.setLineDash([8, 7]); g.lineWidth = 2;
            g.strokeStyle = "rgba(37,99,235,.55)"; g.fillStyle = "rgba(59,130,246,.07)";
            g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill(); g.stroke(); g.setLineDash([]);
            g.font = draw.font(13, 700); g.textAlign = "center"; g.fillStyle = "rgba(30,64,175,.85)"; g.fillText(label, x + w / 2, y - 7);
            g.restore();
        }

        function boardInfo() {
            const rec = selRec(), v = rec.v, d = v.def;
            const thermo = lab.tools.thermo === d.id;
            const title = `${d.name}${v.broken ? "" : ` · ${fmt(v.V, 0)} mL`}${thermo ? ` · ${fmt(v.T, 1)} °C` : ""}${v.sealed ? ` · ${fmt(v.P, 2)} atm` : ""}`;
            const list = contents(v).filter(c => c.n > 1e-7);
            const sub = v.broken ? "Qab partladı — «Təmizlə» ilə yenisini götürün." : list.length
                ? list.slice(0, 5).map(c => `${pretty(c.id)}(${c.st})`).join("  ·  ") + (list.length > 5 ? "  …" : "")
                : v.V > 0.05 ? "Distillə suyu" : "Boş qab — rəfdən reaktiv götürüb bura tökün";
            const lines = reactionList(v, lab.time).map(({rec: r, lim}) => ({
                text: r.rx.eq, active: r.active,
                note: r.active && lim ? `${r.rx.name} · məhdudlaşdırıcı: ${pretty(lim)}` : `${r.rx.name}${r.active ? "" : " — başa çatdı"}`,
            }));
            const multi = list.filter(c => !SPECIES[c.id]?.ind).length >= 2;
            return {
                title, sub, lines, obs: observations(v),
                empty: v.broken ? "" : multi ? "Reaksiya getmir — maddələr sadəcə qarışır." : list.length ? "Reaksiya yoxdur." : "",
                emptyWarn: multi,
            };
        }

        // ── hər kadr ─────────────────────────────────────────────────────
        let uiClock = 0, chartClock = 0;
        stage.on("update", (dt, realDt) => {
            bench.update(dt, realDt);
            feel.frame(dt, realDt); splint.frame(dt, realDt);
            lab.time += dt;
            for (const rec of lab.vessels) {
                const v = rec.v;
                if (!v.broken && dt > 0) {
                    const evs = step(v, dt, bench.env(rec), lab.time);
                    for (const e of evs) handleEvent(rec, e);
                    for (const s of v.spill) addPuddle(rec.obj.x, s.V, s.foam, s.color);
                    v.spill.length = 0;
                    if (rec.checkAt && lab.time > rec.checkAt) { rec.checkAt = 0; checkNoReaction(rec); }
                }
                if (!heatNoted && !v.broken && v.V > 0.5 && v.T > 60 && (rec.station === "tripod" || rec.station === "plate")) { heatNoted = true; ctx.complete?.("heat"); }
                updateVis(v, rec.vis, dt, geom(v.def, draw), stage.time, fx, rec.stir || 0);
                if (fxs.frame(rec, dt) === "napop") feel.on("napop", rec);
            }
            for (let i = lab.puddles.length - 1; i >= 0; i--) {
                const p = lab.puddles[i], d = p.foam * dt / (p.soap ? 40 : 12);
                p.foam -= d; p.liq += d * 0.04; p.vol = p.liq + p.foam * 0.2;
                if (p.foam < 1 && p.liq < 0.3) lab.puddles.splice(i, 1);
            }
            uiClock -= realDt;
            if (uiClock <= 0) { uiClock = 0.2; panel.update(lab.time); }
            chartClock -= dt;
            if (dt > 0 && chartClock <= 0) {
                chartClock = 0.5;
                const tr = lab.tools.thermo ? recOf(lab.tools.thermo) : null;
                panel.sample(lab.time, tr && !tr.v.broken ? tr : null, selRec());
            }
        });

        function handleEvent(rec, e) {
            const v = rec.v;
            if (e.type === "start") {
                panel.log(lab.time, rec, `▶ ${e.rec.rx.eq}`, v.T);
                feel.on("start", rec, e.rec.rx);
                if (e.rec.rx.gas) ctx.complete?.("gas");
                if (e.rec.rx.ppt?.length) ctx.complete?.("precipitate");
                checkTasks();
            }
            else if (e.type === "end") {
                const rx = e.rec.rx;
                const parts = [];
                for (const t of rx.pr) {
                    const s = SPECIES[t.id];
                    if (s.st === "g") parts.push(`${pretty(t.id)}: ${fmt(e.xi * t.nu, 4)} mol (${fmt(e.xi * t.nu * VM20 * 1000, 0)} mL)`);
                    else if (rx.ppt.includes(t.id)) parts.push(`${pretty(t.id)}↓: ${fmt(e.xi * t.nu, 5)} mol`);
                }
                let lim = null;
                for (const t of rx.re) if (t.from !== "w" && v.C && v.C.have(t.id, t.from) / t.nu < Math.max(1e-7, e.xi * 0.01)) lim = t.id;
                panel.log(lab.time, rec, `✓ ${rx.name}. ${parts.join("; ")}${lim ? `. ${pretty(lim)} tükəndi (məhdudlaşdırıcı)` : ""}. ΔT = ${fmt(v.T - e.rec.T0, 1)} °C`, v.T);
            } else if (e.type === "burst") burst(rec);
            else if (e.type === "overflow") { feel.on("overflow", rec, e.foam); panel.log(lab.time, rec, e.foam ? "Köpük qabın ağzından daşdı" : "Maye qabdan daşdı — qab doludur", v.T); }
            else if (e.type === "boil") { feel.on("boil", rec); panel.log(lab.time, rec, "Qaynama başladı (100 °C)", v.T); }
        }

        // Jurnaldakı «▶ tənlik» sətirləri — başlamış reaksiyalar (bərpadan sonra da sayılır).
        function checkTasks() {
            const eqs = new Set(panel.table.rows().map(r => String(r[3] ?? "")).filter(t => t.startsWith("▶ ")));
            if (eqs.size >= 1) ctx.complete?.("reaction");
            if (eqs.size >= 4) ctx.complete?.("conclude");
        }
        function checkNoReaction(rec) {
            const v = rec.v;
            const list = contents(v).filter(c => !SPECIES[c.id]?.ind && !SPECIES[c.id]?.unit);
            if (list.length < 2 || reactionList(v, lab.time).length) return;
            const sig = list.map(c => c.id).sort().join("+");
            if (noRxSig[v.def.id] === sig) return;
            noRxSig[v.def.id] = sig;
            panel.log(lab.time, rec, `Reaksiya getmir: ${list.map(c => pretty(c.id)).join(" + ")} — sadəcə qarışır`, v.T);
        }

        function burst(rec) {
            const v = rec.v;
            const spilled = {V: v.V, foam: v.foam, color: v.color.hex};
            const P = v.P;
            fxs.burst(rec, spilled); feel.on("burst", rec, P);
            addPuddle(rec.obj.x, v.V, v.foam + 20, v.color.hex);
            if (lab.tools.thermo === v.def.id) lab.tools.thermo = null;
            if (lab.tools.stopper === v.def.id) lab.tools.stopper = null;
            clearVessel(v, true); rec.vis = newVis();
            ctx.toast(`${v.def.name} partladı! Təzyiq ${fmt(P, 2)} atm-ə çatdı (dözümü ${fmt(v.def.pmax, 1)} atm).`, {kind: "error"});
            panel.log(lab.time, rec, `💥 Qab partladı: p = ${fmt(P, 2)} atm > ${fmt(v.def.pmax, 1)} atm`, null);
            ctx.announce("Qab partladı");
            ctx.changed();
        }

        function addPuddle(x, liq, foam, color) {
            if (liq < 0.05 && foam < 0.5) return;
            let p = lab.puddles.find(q => Math.abs(q.x - x) < 50);
            if (!p) {
                if (lab.puddles.length >= 8) lab.puddles.shift();
                p = {x: fx.clamp(x, 40, 1160), liq: 0, foam: 0, vol: 0, color};
                lab.puddles.push(p);
            }
            p.liq += liq; p.foam += foam; p.color = color; p.vol = p.liq + p.foam * 0.2;
            p.soap = lab.vessels.some(r => r.v.n.Soap > 0.15) || p.soap;
        }

        // ── saxlama / bərpa ─────────────────────────────────────────────
        function restoreState(o) {
            if (!o || o.v !== 1) return;
            lab.time = Number(o.time) || 0;
            lab.sel = recOf(o.sel) ? o.sel : "beaker";
            for (const sv of o.vessels || []) {
                const rec = recOf(sv.id);
                if (!rec) continue;
                restore(rec.v, sv.chem);
                rec.station = STATIONS.has(sv.station) ? sv.station : rec.v.def.type === "tube" ? "rack" : "bench";
                if (rec.v.def.type === "tube" && rec.station === "bench") rec.station = "rack";
                rec.benchX = Number.isFinite(sv.benchX) ? sv.benchX : rec.v.def.home;
            }
            if (o.burner) Object.assign(lab.burner, {x: fx.clamp(Number(o.burner.x) || 575, 540, 800), placed: !!o.burner.placed, flame: fx.clamp(Number(o.burner.flame) || 0, 0, 1)});
            if (o.plate) Object.assign(lab.plate, {power: fx.clamp(Number(o.plate.power) || 0, 0, 1), T: Number(o.plate.T) || ROOM});
            lab.tools.thermo = recOf(o.tools?.thermo) ? o.tools.thermo : null;
            const st = recOf(o.tools?.stopper);
            lab.tools.stopper = st && st.v.sealed ? o.tools.stopper : null;
            for (const r of lab.vessels) if (r.v.sealed && lab.tools.stopper !== r.v.def.id) { r.v.sealed = false; r.v.head = {}; }
            lab.puddles = (o.puddles || []).filter(p => Number.isFinite(p.x)).slice(0, 8).map(p => ({x: p.x, liq: +p.liq || 0, foam: +p.foam || 0, vol: +p.vol || 0, color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : "#e2e8f0"}));
        }
        function save() {
            return {
                v: 1, time: Number(lab.time.toFixed(2)), sel: lab.sel,
                vessels: lab.vessels.map(r => ({id: r.v.def.id, station: r.station === "hand" ? null : r.station, benchX: r.benchX, chem: snapshot(r.v)})),
                burner: {x: lab.burner.x, placed: lab.burner.placed, flame: lab.burner.flame}, plate: {power: lab.plate.power, T: Number(lab.plate.T.toFixed(1))},
                tools: {thermo: lab.tools.thermo, stopper: lab.tools.stopper},
                puddles: lab.puddles.map(p => ({x: Math.round(p.x), liq: +p.liq.toFixed(1), foam: +p.foam.toFixed(1), vol: +p.vol.toFixed(1), color: p.color})),
                panel: panel.save(),
            };
        }
        function cleanBench() {
            for (const rec of lab.vessels) {
                clearVessel(rec.v); rec.vis = newVis(); rec.stir = 0;
                rec.station = rec.v.def.type === "tube" ? "rack" : "bench"; rec.benchX = rec.v.def.home;
                rec.obj.tilt = 0; bench.settle(rec);
            }
            Object.assign(lab.tools, {thermo: null, stopper: null, thermoHand: null, rodHand: null, stopperHand: null});
            Object.assign(lab.burner, {placed: false, flame: 0});
            stage.tween(lab.burner, {x: lab.burner.home}, 0.3);
            Object.assign(lab.plate, {power: 0});
            lab.puddles = []; noRxSig = {};
            particles.clear(); feel.reset(); splint.reset();
        }

        if (!saved) ctx.hint("Rəfdən reaktiv şüşəsini tutub qabın üstünə gətirin — əyilib töküləcək.");
        return {
            save,
            reset() {
                cleanBench();
                lab.time = 0; lab.sel = "beaker"; lab.plate.T = ROOM;
                panel.clearLog(); panel.clearSeries();
                ctx.hint("");
                ctx.changed();
            },
            destroy() { particles.clear(); feel.destroy(); },
        };
    },
};
