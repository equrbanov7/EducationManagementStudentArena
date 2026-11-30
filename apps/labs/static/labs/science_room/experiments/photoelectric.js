// Fizika · Fotoeffekt. Rəfdən metal plastinkanı vakuum fotoelementinin katod yuvasına
// sürükləyin, lampanı tavan relsində hərəkət etdirib katoda yönəldin, spektrdən dalğa
// uzunluğunu seçin və ya civə xətti filtrini şüaya qoyun, gərginlik düyməsini fırladın.
// Model (ətraflı: photoelectric_model.js): E_f = hc/λ; E_f > φ olduqda Ek,max = hf − φ,
// U₀ = Ek,max/e; I ∝ intensivlik × anoda çatanların payı; U > 0-da doyma.
// Eynşteyn qrafiki eU₀(f): meyl = h = 4,136·10⁻¹⁵ eV·s, kəsim = −φ.
import * as M from "./photoelectric_model.js";
import {createScene} from "./photoelectric_scene.js";
import {createFeel} from "./photoelectric_feel.js";

const {CATH, TUBE, LAMP_BOX, METALS, FILTERS, METAL_COLORS} = M;
const DEF = {metal: "Na", nm: 400, pct: 60, U: 0, filter: null, auto: true, lamp: {x: 690, y: 150}};

export default {
    id: "photoelectric",
    title: "Fotoeffekt",
    goal: "Metaldan elektron qopmasının işığın tezliyindən və intensivliyindən necə asılı olduğunu ölçün, dayanma gərginliyindən Plank sabitini və çıxış işini tapın.",
    tasks: [
        {id: "metal", text: "Rəfdən başqa metal plastinkanı fotoelementin katod yuvasına sürükləyin"},
        {id: "iv-points", text: "Ən azı 3 fərqli gərginlikdə cərəyanı ölçüb jurnala yazın"},
        {id: "red-limit", text: "Elektronların qopmadığı halı tapın: λ-nı qırmızı sərhəddən uzun edin (hf < φ)"},
        {id: "stop-voltage", text: "Dayanma gərginliyi U₀-ı ölçüb Eynşteyn qrafikinə əlavə edin"},
        {id: "planck", text: "Bir metal üçün ən azı 4 fərqli tezlikdə U₀ ölçüb qrafikdən Plank sabitini tapın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const {draw, fx} = kit;
        const S = createScene(kit);
        const saved = ctx.saved || {};
        const st = {
            metal: DEF.metal, nm: DEF.nm, pct: DEF.pct, U: DEF.U, filter: null, auto: true,
            lamp: {...DEF.lamp, ang: 0}, sweep: null, wasBelow: false, lastTip: -99, needle: 0,
        };
        if (saved.metal === null || M.metalById(saved.metal)) st.metal = saved.metal ?? null;
        if (Number.isFinite(saved.nm)) st.nm = fx.clamp(Math.round(saved.nm), M.L_MIN, M.L_MAX);
        if (Number.isFinite(saved.pct)) st.pct = fx.clamp(saved.pct, 0, 100);
        if (Number.isFinite(saved.U)) st.U = fx.clamp(saved.U, M.U_MIN, M.U_MAX);
        if (M.filterById(saved.filter)) st.filter = saved.filter;
        if (typeof saved.auto === "boolean") st.auto = saved.auto;
        if (saved.lamp && Number.isFinite(saved.lamp.x)) {
            st.lamp.x = fx.clamp(saved.lamp.x, LAMP_BOX.x1, LAMP_BOX.x2);
            st.lamp.y = fx.clamp(saved.lamp.y, LAMP_BOX.y1, LAMP_BOX.y2);
        }
        st.lamp.ang = Number.isFinite(saved.lamp?.ang) && !st.auto ? saved.lamp.ang : M.aimAngle(st.lamp);

        const metal = () => M.metalById(st.metal);
        const filt = () => M.filterById(st.filter);
        const nmEff = () => filt()?.nm ?? st.nm;
        let hit = M.beamOnCathode(st.lamp);
        const curOf = U => M.photocurrent({phi: metal()?.phi ?? null, nm: nmEff(), pct: st.pct, hit: hit.frac, filter: !!st.filter, U});
        const shown = I => Math.round(I * 1000) / 1000;       // ampermetrin ayırdetməsi 0,001 µA

        function touched() { ctx.hint(""); ctx.changed(); }

        // ── fon: otaq, rəflər, ampermetr, naqillər, lövhələr ────────────────
        stage.on("background", g => {
            draw.room(g, stage.W, stage.H, {benchY: M.BENCH, shelf: {x: 24, y: 132, w: 360}, window: false, tint: "#e6eef4"});
            draw.shelfBoard(g, 890, 132, 270);
            g.fillStyle = "#94a3b8"; draw.roundRect(g, 400, 16, 480, 10, 5); g.fill();
            g.font = draw.font(11, 800); g.fillStyle = "#475569"; g.textAlign = "center";
            g.fillText("KATOD PLASTİNKALARI", 204, 44);
            g.fillText("Hg XƏTT FİLTRLƏRİ", 1025, 66);
            METALS.forEach((m, i) => draw.tag(g, `${kit.fmt(m.phi, 2)} eV`, 62 + i * 56, 164, {size: 10}));
            FILTERS.forEach((f, i) => draw.tag(g, f.label, 920 + i * 54, 164, {size: 10}));
            S.energyBoard(g, {phi: metal()?.phi ?? null, E: M.photonEV(nmEff()), U: st.U});
            S.spectrum(g, {nm: nmEff(), lam0: metal() ? M.HC / metal().phi : null, locked: !!st.filter});
            S.wires(g, {I: curOf(st.U), t: stage.time});
            S.ammeter(g, {I: shown(curOf(st.U)), needle: st.needle});
        });

        stage.add({z: 5, draw: g => S.tubeBack(g, {U: st.U})});
        stage.add({z: 15, draw: g => S.anode(g, {U: st.U, flash: electrons.flash})});
        const electrons = stage.add(M.createElectrons());
        const feel = createFeel(ctx, st, {S, hit: () => hit, nm: () => nmEff()});    // səs, közərmə, U₀ parıltısı
        stage.add({z: 22, draw: g => S.beam(g, st.lamp, hit.end, {nm: nmEff(), pct: st.pct, t: stage.time})});
        stage.add({z: 30, draw: g => S.tubeFront(g, {metal: metal()})});

        // ── metal plastinkaları ─────────────────────────────────────────
        const slot = {x: CATH.x, y: CATH.bot};
        let lastMetal = st.metal;                 // «metal» tapşırığı: katoddakı metal həqiqətən dəyişəndə
        const plates = METALS.map((m, i) => stage.add({
            metal: m, x: 62 + i * 56, y: 132, k: 0, w: 30, h: 74, z: 40, draggable: true, plate: true,
            update() { this.w = fx.lerp(30, CATH.w + 10, this.k); this.h = fx.lerp(74, CATH.bot - CATH.top, this.k); },
            onGrab() {
                this.wasCathode = st.metal === m.id;
                if (this.wasCathode) { st.metal = null; metalChips.set(null); electrons.clear(); feel.plate(false); }
            },
            onDrop(p, zone, moved) {
                if (!moved) { if (this.wasCathode || st.metal !== m.id) setMetal(m.id); return true; }
                stage.tween(this, {k: 0}, 0.3); this.z = this.z0 = 40;
                if (this.wasCathode) ctx.toast(`${m.name} katoddan çıxarıldı — yuva boşdur.`);
                return false;
            },
            draw(g, s, o) {
                const glow = st.metal === m.id && this.k > 0.95 ? Math.min(1, electrons.list.length / 40) : 0;
                S.plate(g, m, this.x, this.y, this.k, {...o, glow});
            },
        }));
        stage.zone({
            x: CATH.x - 46, y: CATH.top - 20, w: 120, h: CATH.bot - CATH.top + 40, label: "Katod yuvası", priority: 2,
            accepts: o => !!o.plate,
            onDrop(o) { setMetal(o.metal.id); return true; },
        });
        function setMetal(id, instant = false, byReset = false) {
            const prev = st.metal;
            st.metal = id;
            if (id && !instant && !byReset && id !== lastMetal) ctx.complete?.("metal");
            if (id) lastMetal = id;
            for (const pl of plates) {
                const mine = pl.metal.id === id;
                if (!mine && (pl.k > 0.01 || pl.metal.id === prev)) {
                    pl.z = pl.z0 = 40;
                    if (instant) Object.assign(pl, {x: pl.home.x, y: pl.home.y, k: 0});
                    else { stage.tween(pl, {k: 0}, 0.35); stage.returnHome(pl, 0.55); }
                }
                if (mine) {
                    pl.z = pl.z0 = 12;
                    if (instant) Object.assign(pl, {x: slot.x, y: slot.y, k: 1});
                    else stage.tween(pl, {x: slot.x, y: slot.y, k: 1}, 0.45, fx.ease.outCubic);
                }
            }
            metalChips.set(id);
            electrons.clear();
            st.wasBelow = false;
            if (!instant) {
                const m = metal();
                if (!byReset) feel.plate(true);
                ctx.announce(`Katod: ${m.name}, çıxış işi ${kit.fmt(m.phi, 2)} eV`);
                touched();
            }
        }

        // ── filtrlər ──────────────────────────────────────────────────
        const filters = FILTERS.map((f, i) => stage.add({
            f, x: 920 + i * 54, y: 132, w: 40, h: 52, z: 45, draggable: true, filterObj: true,
            hit(p) {
                if (st.filter === f.id && !this.lifted) { const n = M.lampNose(st.lamp); return Math.hypot(p.x - n.x, p.y - n.y) < 26; }
                return Math.abs(p.x - this.x) < 22 && p.y > this.y - 54 && p.y < this.y + 2;
            },
            update() {
                if (st.filter === f.id && !this.lifted) { const n = M.lampNose(st.lamp); this.x = n.x; this.y = n.y + 26; }
            },
            onGrab() { this.wasOn = st.filter === f.id; if (this.wasOn) setFilter(null, true); },
            onDrop(p, zone, moved) {
                if (!moved && !this.wasOn) { setFilter(f.id); return true; }
                return false;
            },
            draw(g, s, o) {
                if (st.filter === f.id && !this.lifted) S.attachedFilter(g, f, st.lamp);
                else S.filterGlass(g, f, this.x, this.y, o);
            },
        }));
        stage.zone({
            get x() { return M.lampNose(st.lamp).x - 46; }, get y() { return M.lampNose(st.lamp).y - 46; }, w: 92, h: 92,
            label: "Şüaya qoy", priority: 3, accepts: o => !!o.filterObj,
            onDrop(o) { setFilter(o.f.id); return true; },
        });
        function setFilter(id, keepHome) {
            const old = filters.find(o => o.f.id === st.filter);
            st.filter = id;
            if (old && old.f.id !== id && !keepHome) stage.returnHome(old, 0.5);
            filterChips.set(id ?? "none");
            nmSlider.disable(!!id);
            nmSlider.set(nmEff());
            electrons.clear(); feel.filter(!!id);
            if (id) ctx.toast(`Filtr: civə xətti ${filt().label} (${filt().name}) — dalğa uzunluğu sabitləndi.`, {kind: "ok"});
            touched();
        }

        // ── lampa ─────────────────────────────────────────────────────
        let lampActive = false;
        const lampLocal = p => {
            const dx = p.x - st.lamp.x, dy = p.y - st.lamp.y, c = Math.cos(st.lamp.ang), s = Math.sin(st.lamp.ang);
            return {x: dx * c + dy * s, y: -dx * s + dy * c};
        };
        stage.add({
            z: 41, cursor: "grab",
            hit(p) { const q = lampLocal(p); return (q.x > -62 && q.x < 64 && Math.abs(q.y) < 30) || Math.hypot(q.x + 74, q.y) < 15; },
            onPointerDown(p) {
                const q = lampLocal(p);
                const rotate = q.x < -62;
                const off = {x: p.x - st.lamp.x, y: p.y - st.lamp.y};
                lampActive = true;
                ctx.hint(rotate ? "Lampanı fırladın — şüa katoda düşməlidir." : "Lampanı relsdə hərəkət etdirin.");
                return {
                    move(r) {
                        if (rotate) {
                            st.lamp.ang = Math.atan2(st.lamp.y - r.y, st.lamp.x - r.x);
                            if (st.auto) { st.auto = false; autoToggle.set(false); }
                        } else {
                            st.lamp.x = fx.clamp(r.x - off.x, LAMP_BOX.x1, LAMP_BOX.x2);
                            st.lamp.y = fx.clamp(r.y - off.y, LAMP_BOX.y1, LAMP_BOX.y2);
                            if (st.auto) st.lamp.ang = M.aimAngle(st.lamp);
                        }
                    },
                    up() { lampActive = false; ctx.hint(""); ctx.changed(); },
                };
            },
            draw(g, s, {hovered}) { S.lamp(g, st.lamp, {nm: nmEff(), pct: st.pct, hovered, active: lampActive, filter: !!st.filter}); },
        });
        function aimNow() { st.lamp.ang = M.aimAngle(st.lamp); touched(); }

        // ── gərginlik mənbəyi (düymə) və spektr zolağı ───────────────────
        let knobActive = false;
        stage.add({
            z: 8, cursor: "grab",
            hit: p => Math.hypot(p.x - S.SUP.kx, p.y - S.SUP.ky) < S.SUP.kr + 12,
            onPointerDown(p) {
                knobActive = true; st.sweep = null;
                let prev = Math.atan2(p.y - S.SUP.ky, p.x - S.SUP.kx);
                return {
                    move(r) {
                        const a = Math.atan2(r.y - S.SUP.ky, r.x - S.SUP.kx);
                        let d = a - prev; prev = a;
                        if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
                        setU(st.U + d / (1.5 * Math.PI) * 10);
                    },
                    up() { knobActive = false; ctx.changed(); },
                };
            },
            draw(g, s, {hovered}) { S.supply(g, {U: st.U, hovered, active: knobActive}); },
        });
        stage.add({
            z: 8, cursor: "ew-resize",
            hit: p => p.x > S.SPEC.x - 6 && p.x < S.SPEC.x + S.SPEC.w + 6 && p.y > S.SPEC.y - 16 && p.y < S.SPEC.y + S.SPEC.h + 6,
            onPointerDown(p) {
                if (st.filter) { ctx.toast("Filtr qoyulub — dalğa uzunluğunu dəyişmək üçün filtri şüadan çıxarın.", {kind: "warn"}); return {up() {}}; }
                const pick = r => setNm(M.L_MIN + (r.x - S.SPEC.x) / S.SPEC.w * (M.L_MAX - M.L_MIN));
                pick(p);
                return {move: pick, up() { ctx.changed(); }};
            },
        });
        function setU(v) {
            st.U = Math.round(fx.clamp(v, M.U_MIN, M.U_MAX) * 100) / 100;
            uSlider.set(st.U);
            ctx.hint("");
        }
        function setNm(v) {
            st.nm = Math.round(fx.clamp(v, M.L_MIN, M.L_MAX));
            nmSlider.set(st.nm);
            ctx.hint("");
        }

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "E", label: "Foton enerjisi hf", unit: "eV", digits: 2, color: "#7c3aed"},
            {id: "phi", label: "Çıxış işi φ", unit: "eV", digits: 2},
            {id: "K", label: "Ek,max = hf − φ", unit: "eV", digits: 2, color: "#16a34a"},
            {id: "V0", label: "Dayanma gərginliyi U₀", unit: "V", digits: 2, color: "#ea580c"},
            {id: "I", label: "Cərəyan I", unit: "µA", digits: 3, color: "#2563eb"},
            {id: "U", label: "Gərginlik U", unit: "V", digits: 2},
            {id: "f", label: "Tezlik f", unit: "·10¹⁴ Hz", digits: 2},
            {id: "l0", label: "Qırmızı sərhəd λ₀", unit: "nm", digits: 0},
        ]);
        const light = ctx.side.section("İşıq mənbəyi");
        const nmSlider = light.slider({label: "Dalğa uzunluğu λ", min: M.L_MIN, max: M.L_MAX, step: 1, value: nmEff(),
            format: v => `${Math.round(v)} nm${v < 380 ? " · UB" : v > 780 ? " · İQ" : ""}`,
            onInput: v => { st.nm = v; ctx.hint(""); }, onChange: () => ctx.changed()});
        const pctSlider = light.slider({label: "İntensivlik (foton axını)", min: 0, max: 100, step: 1, value: st.pct, unit: "%", digits: 0,
            onInput: v => { st.pct = v; lessonTip(); }, onChange: () => ctx.changed()});
        const filterChips = light.chips({label: "Filtr (civə xətti)", value: st.filter ?? "none",
            options: [{value: "none", label: "Yoxdur"}, ...FILTERS.map(f => ({value: f.id, label: f.label, color: S.beamColor(f.nm)}))],
            onChange: v => setFilter(v === "none" ? null : v)});
        const autoToggle = light.toggle({label: "Lampa avtomatik katoda baxsın", value: st.auto,
            onChange: v => { st.auto = v; if (v) aimNow(); else ctx.changed(); }});
        light.button({label: "Lampanı katoda yönəlt", onClick: aimNow});

        const volt = ctx.side.section("Gərginlik və katod");
        const uSlider = volt.slider({label: "Anod gərginliyi U", min: M.U_MIN, max: M.U_MAX, step: 0.01, value: st.U,
            format: v => `${v > 0 ? "+" : v < 0 ? "−" : ""}${kit.fmt(Math.abs(v), 2)} V`,
            onInput: v => { st.U = v; st.sweep = null; ctx.hint(""); }, onChange: () => ctx.changed()});
        const fine = volt.row();
        fine.button({label: "−0,05 V", onClick: () => { st.sweep = null; setU(st.U - 0.05); ctx.changed(); }});
        fine.button({label: "+0,05 V", onClick: () => { st.sweep = null; setU(st.U + 0.05); ctx.changed(); }});
        fine.button({label: "U = 0", onClick: () => { st.sweep = null; setU(0); ctx.changed(); }});
        const metalChips = volt.chips({label: "Katodun metalı", value: st.metal,
            options: METALS.map(m => ({value: m.id, label: `${m.id} · ${kit.fmt(m.phi, 2)} eV`, color: m.color})),
            onChange: v => setMetal(v)});

        const meas = ctx.side.section("Ölçmə");
        const r1 = meas.row();
        r1.button({label: "Jurnala yaz", kind: "primary", onClick: recordPoint});
        r1.button({label: "U₀-ı qeyd et", onClick: recordStop});
        const r2 = meas.row();
        const sweepBtn = r2.button({label: "Avtomatik I(U) süpürməsi", onClick: startSweep});
        r2.button({label: "Qrafikləri təmizlə", kind: "danger", onClick: clearCharts});
        const fit = ctx.side.section("Eynşteyn qrafikindən").readouts([
            {id: "h", label: "h (ölçülən)", unit: "·10⁻¹⁵ eV·s", digits: 3, color: "#7c3aed"},
            {id: "phiM", label: "φ (ölçülən)", unit: "eV", digits: 2},
        ]);
        ctx.side.section("Necə işləyir").note("Fotonun enerjisi hf çıxış işi φ-dən böyük olmalıdır — yalnız o zaman elektron qopur; intensivlik yalnız elektronların sayını (cərəyanı) dəyişir. Gərginliyi mənfi edib cərəyanın sıfır olduğu ilk nöqtəni tapın — bu U₀-dır: eU₀ = hf − φ. Bir neçə λ üçün U₀ ölçüb Eynşteyn qrafikində meyldən h-ı, kəsimdən φ-ni tapın.", "key");

        const chartIV = ctx.bottom.chart({title: "Volt-amper xarakteristikası I(U)", x: {label: "U, V", min: M.U_MIN, max: M.U_MAX}, y: {label: "I, µA", min: 0, max: 1},
            series: [{id: "sweep", color: "#2563eb"}, {id: "pts", color: "#7c3aed", type: "dots"}, {id: "now", color: "#f97316", type: "dots"}]});
        const chartE = ctx.bottom.chart({title: "Eynşteyn qrafiki eU₀(f): meyl h, kəsim −φ", x: {label: "f, 10¹⁴ Hz", min: 0, max: 32}, y: {label: "eU₀, eV", min: -6, max: 10},
            series: METALS.flatMap(m => [{id: "th_" + m.id, color: fx.mix(METAL_COLORS[m.id], "#ffffff", 0.45)}, {id: "pt_" + m.id, color: METAL_COLORS[m.id], type: "dots"}])});
        chartE.el.append(ctx.bottom.legend(METALS.map(m => ({label: `${m.name} (${m.id})`, color: METAL_COLORS[m.id]}))).el);
        const table = ctx.bottom.table({columns: ["Metal", "λ, nm", "f, 10¹⁴ Hz", "eU₀, eV", "U, V", "I, µA", "İnt., %"]});
        if (saved.rows) table.load(saved.rows);
        const ein = {};
        for (const m of METALS) ein[m.id] = Array.isArray(saved.ein?.[m.id]) ? saved.ein[m.id].filter(p => Array.isArray(p) && p.every(Number.isFinite)).slice(-40) : [];
        if (Array.isArray(saved.sweep)) chartIV.set("sweep", saved.sweep.slice(0, 400));
        if (Array.isArray(saved.pts)) chartIV.set("pts", saved.pts.slice(-200));
        let v0Guide = Number.isFinite(saved.v0Guide) ? saved.v0Guide : null;
        chartIV.guides(v0Guide != null ? [{x: -v0Guide, color: "#ea580c"}, {y: 0}] : []);
        chartE.guides([{y: 0}]);

        function refreshEinstein() {
            for (const m of METALS) {
                chartE.set("pt_" + m.id, ein[m.id]);
                const show = m.id === st.metal || ein[m.id].length > 0;
                chartE.set("th_" + m.id, show ? [[0, -m.phi], [32, M.H14 * 32 - m.phi]] : []);
            }
            const pts = ein[st.metal] || [];
            for (const m of METALS) {
                const p = ein[m.id];
                if (p.length >= 1) ctx.complete?.("stop-voltage");
                if (p.length >= 4 && p.at(-1)[0] - p[0][0] >= 2) ctx.complete?.("planck");
            }
            if (pts.length >= 2) {
                const n = pts.length, sx = pts.reduce((a, p) => a + p[0], 0), sy = pts.reduce((a, p) => a + p[1], 0);
                const sxx = pts.reduce((a, p) => a + p[0] * p[0], 0), sxy = pts.reduce((a, p) => a + p[0] * p[1], 0);
                const den = n * sxx - sx * sx;
                if (Math.abs(den) > 1e-9) {
                    const k = (n * sxy - sx * sy) / den, b = (sy - k * sx) / n;
                    fit.set("h", k * 10); fit.set("phiM", -b);
                    return;
                }
            }
            fit.set("h", "—"); fit.set("phiM", "—");
        }
        function rescaleIV() {
            const d = chartIV.data();
            const max = Math.max(0.5, ...[...d.sweep, ...d.pts, ...d.now].map(p => p[1]));
            chartIV.axes(null, {max: Math.ceil(max * 1.15 * 2) / 2});
        }
        function rowCells(U, I, eU0) {
            const m = metal(), nm = nmEff();
            return [m ? m.id : "—", kit.fmt(nm, 1), kit.fmt(M.freq14(nm), 2), eU0 == null ? "—" : kit.fmt(eU0, 2), kit.fmt(U, 2), kit.fmt(I, 3), Math.round(st.pct)];
        }
        function recordPoint() {
            if (!metal()) { ctx.toast("Əvvəlcə katod yuvasına metal plastinka qoyun.", {kind: "warn"}); return; }
            const I = shown(curOf(st.U));
            table.add(rowCells(st.U, I, null));
            chartIV.add("pts", st.U, I);
            if (new Set(chartIV.data().pts.map(p => p[0])).size >= 3) ctx.complete?.("iv-points");
            rescaleIV();
            ctx.announce(`U = ${kit.fmt(st.U, 2)} V, I = ${kit.fmt(I, 3)} mikroamper yazıldı`);
            ctx.changed();
        }
        function addEinstein(V0, how) {
            const m = metal(), f = M.freq14(nmEff());
            const list = ein[m.id];
            const i = list.findIndex(p => Math.abs(p[0] - f) < 0.005);
            if (i >= 0) list.splice(i, 1);
            list.push([f, V0]);
            list.sort((a, b) => a[0] - b[0]);
            refreshEinstein();
            ctx.toast(`${how}: ${m.id}, λ = ${kit.fmt(nmEff(), 1)} nm → eU₀ = ${kit.fmt(V0, 2)} eV. Eynşteyn qrafikinə əlavə olundu.`, {kind: "ok"});
            ctx.changed();
        }
        function emissionProblem() {
            const m = metal();
            if (!m) return "Əvvəlcə katod yuvasına metal plastinka qoyun.";
            if (st.pct <= 0 || hit.frac <= 0) return "Şüa katoda düşmür — lampanı yandırın və katoda yönəldin.";
            if (M.photonEV(nmEff()) <= m.phi) return `hf ≤ φ: bu işıqla ${m.name} elektron buraxmır, U₀ yoxdur. λ-nı ${Math.round(M.HC / m.phi)} nm-dən qısa edin.`;
            return null;
        }
        function recordStop() {
            const bad = emissionProblem();
            if (bad) { ctx.toast(bad, {kind: "warn"}); return; }
            const I = shown(curOf(st.U));
            if (st.U >= 0 || I > 0) { ctx.toast("Cərəyan hələ sıfır deyil — gərginliyi mənfi istiqamətdə artırın (düyməni sola fırladın).", {kind: "warn"}); return; }
            const K = M.photonEV(nmEff()) - metal().phi;
            if (-st.U > K + 0.15) { ctx.toast("Cərəyan çoxdan sıfırdır — gərginliyi azaldın və cərəyanın sıfıra düşdüyü İLK nöqtəni tapın.", {kind: "warn"}); return; }
            table.add(rowCells(st.U, I, -st.U));
            addEinstein(-st.U, "U₀ qeyd edildi");
        }
        function startSweep() {
            const bad = emissionProblem();
            if (bad && !metal()) { ctx.toast(bad, {kind: "warn"}); return; }
            st.sweep = {U: M.U_MIN, next: M.U_MIN, back: st.U, pts: []};
            chartIV.clear("sweep"); v0Guide = null; chartIV.guides([{y: 0}]);
            sweepBtn.disable(true);
            ctx.hint("Mənbə gərginliyi −5 V-dan +5 V-a qədər avtomatik dəyişir…");
        }
        function finishSweep() {
            const sw = st.sweep;
            st.sweep = null;
            sweepBtn.disable(false);
            ctx.hint("");
            setU(sw.back);
            const pts = sw.pts, idx = pts.findIndex(p => p[1] > 0);
            const bad = emissionProblem();
            if (bad || idx < 0) { ctx.toast(bad || "Cərəyan yaranmadı.", {kind: "warn"}); ctx.changed(); return; }
            if (idx === 0) { ctx.toast("U₀ mənbənin həddindən (5 V) böyükdür — λ-nı artırın və ya φ-si böyük metal seçin.", {kind: "warn"}); ctx.changed(); return; }
            let lo = pts[idx - 1][0], hi = pts[idx][0];
            for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (shown(curOf(mid)) > 0) hi = mid; else lo = mid; }
            const V0 = Math.round(-lo * 100) / 100;
            v0Guide = V0;
            chartIV.guides([{x: -V0, color: "#ea580c"}, {y: 0}]);
            table.add(rowCells(-V0, 0, V0));
            addEinstein(V0, "Süpürmə");
        }
        function clearCharts() {
            chartIV.clear(); for (const m of METALS) ein[m.id] = [];
            v0Guide = null; chartIV.guides([{y: 0}]); table.clear(); refreshEinstein(); rescaleIV(); ctx.changed();
        }
        function lessonTip() {
            if (!isBelow() || stage.time - st.lastTip < 6) return;
            st.lastTip = stage.time;
            ctx.toast("İntensivliyi artırmaq kömək etmir: hər foton elektronu təkbaşına qoparmalıdır, foton enerjisi isə yalnız tezlikdən asılıdır.", {kind: "warn"});
        }
        const isBelow = () => !!metal() && hit.frac > 0 && st.pct > 0 && M.photonEV(nmEff()) <= metal().phi;

        // ── simulyasiya ───────────────────────────────────────────────
        let nowT = 0, lastNow = null;
        stage.on("update", (dt, real) => {
            hit = M.beamOnCathode(st.lamp);
            const m = metal(), E = M.photonEV(nmEff());
            const K = m ? E - m.phi : 0;
            if (st.sweep) {
                const sw = st.sweep;
                sw.U = Math.min(M.U_MAX, sw.U + dt * 2);
                while (sw.next <= sw.U + 1e-9) { sw.pts.push([sw.next, shown(curOf(sw.next))]); sw.next = Math.round((sw.next + 0.05) * 100) / 100; }
                st.U = Math.round(sw.U * 100) / 100; uSlider.set(st.U);
                chartIV.set("sweep", sw.pts); rescaleIV();
                if (sw.U >= M.U_MAX) finishSweep();
            }
            const rate = 32 * (st.pct / 100) * hit.frac * (st.filter ? M.FILTER_T : 1);
            electrons.step(dt, {rate: K > 0 ? rate : 0, K, U: st.U, y0: hit.y0 ?? CATH.top, y1: hit.y1 ?? CATH.bot, onSpawn: feel.spawn, onHit: feel.hit});
            const I = curOf(st.U);
            feel.frame(real || 0, shown(I), K > 0 && rate > 0);
            st.needle += (I - st.needle) * Math.min(1, real * 6);
            const below = isBelow();
            if (below && !st.wasBelow) {
                ctx.complete?.("red-limit");
                ctx.toast(`hf = ${kit.fmt(E, 2)} eV < φ = ${kit.fmt(m.phi, 2)} eV — işıq nə qədər güclü olsa da elektron qopmur. λ < λ₀ = ${Math.round(M.HC / m.phi)} nm seçin.`, {kind: "warn"});
            }
            st.wasBelow = below;
            nowT += real;
            const now = [st.U, shown(I)];
            if (nowT > 0.12 && (!lastNow || now[0] !== lastNow[0] || now[1] !== lastNow[1])) { nowT = 0; lastNow = now; chartIV.set("now", [now]); rescaleIV(); }
        });
        stage.on("overlay", g => {
            const m = metal(), nm = nmEff(), E = M.photonEV(nm);
            const K = m ? Math.max(0, E - m.phi) : null;
            read.set("E", E); read.set("phi", m ? m.phi : "—");
            read.set("K", m ? K : "—"); read.set("V0", m ? K : "—");
            read.set("I", shown(curOf(st.U))); read.set("U", st.U);
            read.set("f", M.freq14(nm)); read.set("l0", m ? M.HC / m.phi : "—");
            if (isBelow()) draw.tag(g, "hf < φ — elektron qopmur", 600, TUBE.cy + 48, {bg: "#fee2e2", color: "#991b1b", size: 12});
            else if (m && st.pct > 0 && hit.frac === 0 && !lampActive) draw.tag(g, "Şüa katoda düşmür", 600, TUBE.cy + 48, {bg: "#fef3c7", color: "#92400e", size: 12});
            draw.tag(g, `${kit.fmt(nm, nm % 1 ? 1 : 0)} nm${nm < 380 ? " · UB" : nm > 780 ? " · İQ" : ""} · ${Math.round(st.pct)} %`, st.lamp.x + 24, 40, {size: 11, align: "left", bg: "rgba(15,23,42,.85)", color: "#f8fafc"});
        });

        // ── bərpa ──────────────────────────────────────────────────────
        if (st.metal) setMetal(st.metal, true);
        nmSlider.disable(!!st.filter);
        refreshEinstein(); rescaleIV();
        if (!ctx.saved) ctx.hint("Rəfdən plastinkanı katod yuvasına sürükləyin, lampanı yönəldin, gərginlik düyməsini fırladın.");

        return {
            save: () => ({
                metal: st.metal, nm: st.nm, pct: st.pct, U: st.U, filter: st.filter, auto: st.auto,
                lamp: {x: st.lamp.x, y: st.lamp.y, ang: st.lamp.ang},
                rows: table.rows(), ein, sweep: chartIV.data().sweep, pts: chartIV.data().pts, v0Guide,
            }),
            reset() {
                st.sweep = null; sweepBtn.disable(false);
                Object.assign(st, {nm: DEF.nm, pct: DEF.pct, auto: true});
                Object.assign(st.lamp, DEF.lamp);
                st.lamp.ang = M.aimAngle(st.lamp);
                if (st.filter) setFilter(null);
                for (const fo of filters) stage.returnHome(fo);
                setMetal(DEF.metal, false, true); setU(0);
                nmSlider.set(st.nm); autoToggle.set(true);
                pctSlider.set(DEF.pct);
                clearCharts(); feel.reset();
            },
            destroy() { electrons.clear(); feel.destroy(); },
        };
    },
};
