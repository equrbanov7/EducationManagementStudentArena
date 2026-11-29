// Biologiya · Transpirasiya (qabarcıqlı potometr). Yarpaqlı zoğ su ilə dolu boruya hermetik oturdulub; boru üfüqi
// dərəcəli kapilyara qoşulub, kapilyarda hava qabarcığı var. Yarpaqlar nə qədər su buxarlandırırsa, zoğ o qədər su
// çəkir və qabarcıq zoğa doğru hərəkət edir (su udulması ≈ transpirasiya). Kranlı rezervuar qabarcığı geri qaytarır.
// İstifadəçi ventilyator, lampa, qızdırıcı, polietilen paket qoyur, yarpaqların üst/alt səthinə vazelin sürtür,
// qayçı ilə yarpaq kəsir, saniyəölçənlə qabarcığın 1 dəqiqəlik yerdəyişməsini ölçüb jurnala yazır.
//
// Model:  E (mm/dəq) = K · Σ_yarpaq [ A_i · g_i ] · VPD
//   A_i — yarpağın sahə payı (kəsilibsə 0).
//   g_i = 1 / (1/g_s,i + 1/g_b) — ağızcıq və sərhəd qatı keçiriciliyi ardıcıl (Fik qanunu, müqavimətlər cəmlənir).
//   g_s,i = 0,03 (kutikula) + s · [0,2·(1 − vaz_üst) + 0,8·(1 − vaz_alt)] — ağızcıqların ~80 %-i alt səthdədir
//          (ikiləpəlilər), ona görə alt səthi vazelinləmək sürəti kəskin azaldır, üst səth isə az təsir edir.
//   s — ağızcıqların açıqlığı: s* = 0,15 + 0,85·L/(L+0,35); otaq işığı L = 0,15, lampa L = 1; τ ≈ 10 s.
//   g_b = 0,5 + 1,1·√v — külək sərhəd qatını incəldir; v = 0 / 1,5 / 3 / 4,5 m/s (paket küləyi kəsir).
//   VPD = e_s(T_yarpaq) − e_a,  e_s(T) = 0,6108·exp(17,27T/(T+237,3)) kPa (Tetens).
//   T_hava = T_otaq + 4·qızdırıcı (τ ≈ 8 s), T_yarpaq = T_hava + 2 °C lampa altında. Qızdırılan havada mütləq rütubət
//   sabit qalır → nisbi rütubət düşür. Paketin içində e_a → 0,95·e_s(T) (τ ≈ 20 s) → VPD ≈ 0, transpirasiya dayanır.
//   K = 5,5 → adi otaqda (20 °C, 50 %) ≈ 7 mm/dəq.
import * as D from "./transpiration_draw.js";

const {BENCH, STEM_X, BUNG_Y, CAP_Y, CAP_X0, MM_PX, CAP_MM, RES, LEAVES, PLACED} = D;
const K = 5.5;
const WIND = [0, 1.5, 3, 4.5];
const RUN_COLORS = ["#2563eb", "#16a34a", "#dc2626", "#9333ea", "#ea580c"];
const SHELF = {x: 760, y: 132, w: 420};
const HOME = {fan: {x: 70, y: BENCH}, lamp: {x: 1120, y: SHELF.y}, heater: {x: 1132, y: BENCH}};
const DEFAULTS = {fan: 0, heater: 0, lamp: false, bag: false, Troom: 20, RH: 50, pos: 4, tapOpen: false, resLevel: 0.85};
const ES = T => 0.6108 * Math.exp((17.27 * T) / (T + 237.3));
const niceMax = v => [10, 20, 30, 50, 80, 120, 160, 250].find(n => n >= v * 1.1) || 250;
const freshLeaves = () => LEAVES.map(() => ({cut: false, vu: false, vl: false}));

export default {
    id: "transpiration",
    title: "Transpirasiya: potometr",
    goal: "Potometrdə qabarcığın hərəkətinə görə zoğun su udma sürətini ölçün və küləyin, işığın, rütubətin, temperaturun, yarpaq sahəsinin və ağızcıqların təsirini müqayisə edin.",
    tasks: [
        {id: "measure", text: "Qabarcığın yerdəyişməsini ölçüb su udma sürətini jurnala yazın"},
        {id: "wind", text: "Adi otaqda və ventilyatorun küləyində ölçüb müqayisə edin"},
        {id: "vaseline", text: "Yarpaqların alt səthini vazelinləyib sürəti ölçün"},
        {id: "cut", text: "Qayçı ilə yarpaq kəsib yarpaq sahəsinin təsirini ölçün"},
        {id: "bag", text: "Zoğa polietilen paket geyindirib rütubətin təsirini ölçün"},
        {id: "conclude", text: "Ən azı 5 fərqli şəraitdə ölçüb amillərin təsirini müqayisə edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const {draw, fx} = kit;
        const fmt = kit.fmt;
        const saved = ctx.saved || {};
        const st = {...DEFAULTS};
        for (const k of Object.keys(DEFAULTS)) if (saved[k] !== undefined) st[k] = saved[k];
        st.fan = fx.clamp(st.fan | 0, 0, 3); st.heater = fx.clamp(st.heater | 0, 0, 3);
        st.pos = fx.clamp(Number(st.pos) || 0, 0, CAP_MM);
        let leaves = Array.isArray(saved.leaves) && saved.leaves.length === LEAVES.length ? saved.leaves.map(l => ({cut: !!l.cut, vu: !!l.vu, vl: !!l.vl})) : freshLeaves();
        const dyn = {Tair: saved.Tair ?? st.Troom + st.heater * 4, ea: saved.ea ?? (st.RH / 100) * ES(st.Troom), s: saved.s ?? 0.4, fog: 0};
        const run = {active: false, t: 0, p0: 0, n: saved.runIdx || 0, series: "r1", cond: "", acc: 0};
        let posMax = 10, done = null, warnedEnd = false, blade = 0, hover = null, lastRate = saved.lastRate ?? null;
        const prev = {fan: st.fan || 2, heater: st.heater || 2};
        const falling = [];

        // ── model ────────────────────────────────────────────────────────────
        const windSpeed = () => (st.bag ? 0 : WIND[st.fan]);
        const Tleaf = () => dyn.Tair + (st.lamp ? 2 : 0);
        const RHlocal = () => fx.clamp((dyn.ea / ES(dyn.Tair)) * 100, 0, 100);
        function leafFlux(i) {
            const L = leaves[i];
            if (L.cut) return 0;
            const gs = 0.03 + dyn.s * (0.2 * (L.vu ? 0 : 1) + 0.8 * (L.vl ? 0 : 1));
            const gb = 0.5 + 1.1 * Math.sqrt(windSpeed());
            const vpd = Math.max(0, ES(Tleaf()) - dyn.ea);
            return K * LEAVES[i].area * vpd / (1 / gs + 1 / gb);
        }
        const flux = () => leaves.reduce((s, _, i) => s + leafFlux(i), 0);
        const leafCount = () => leaves.filter(l => !l.cut).length;
        const flutter = i => Math.sin(stage.time * 14 + i * 1.7) * 0.05 * (windSpeed() / 4.5);

        // ── fon ─────────────────────────────────────────────────────────────
        stage.on("background", g => {
            draw.room(g, stage.W, stage.H, {benchY: BENCH, shelf: SHELF, window: false, tint: "#e6eef0"});
            draw.lcd(g, 1022, 196, 148, 30, `${fmt(dyn.Tair, 1)} °C`, {title: ""});
            draw.lcd(g, 1022, 238, 148, 30, `${fmt(RHlocal(), 0)} %`, {title: "Termohiqrometr (zoğ yanı)", color: "#bae6fd"});
            D.capInset(g, st.pos, draw.font);
            draw.tag(g, `${fmt(st.pos, 1)} mm`, CAP_X0 - st.pos * MM_PX, CAP_Y - 22, {bg: "#1d4ed8", color: "#fff", size: 11});
            if (st.pos >= CAP_MM - 0.5) draw.tag(g, "Qabarcıq sona çatıb — kranı açın", 760, CAP_Y - 50, {bg: "#fef3c7", size: 11});
            if (st.tapOpen) draw.tag(g, "Kran açıqdır — ölçmə getmir", RES.x + 90, RES.top - 12, {bg: "#dbeafe", size: 11});
            if (st.lamp) {
                const grad = g.createLinearGradient(PLACED.lamp.x - 80, 62, STEM_X, 260);
                grad.addColorStop(0, "rgba(255,240,170,.45)"); grad.addColorStop(1, "rgba(255,240,170,0)");
                g.fillStyle = grad; g.beginPath(); g.moveTo(PLACED.lamp.x - 70, 50); g.lineTo(STEM_X - 160, 300); g.lineTo(STEM_X + 140, 360); g.closePath(); g.fill();
            }
            if (st.fan && !st.bag) D.windStreaks(g, PLACED.fan.x + 40, stage.time, st.fan / 3);
            if (st.heater) {
                g.strokeStyle = `rgba(239,68,68,${0.15 + 0.1 * st.heater})`; g.lineWidth = 1.5;
                for (let k = 0; k < 3; k++) {
                    g.beginPath();
                    for (let y = 0; y < 90; y += 5) g.lineTo(PLACED.heater.x - 20 + k * 20 + Math.sin(y * 0.15 + stage.time * 5 + k) * 4, BENCH - 90 - y);
                    g.stroke();
                }
            }
        });

        // ── zoğ (gövdə + yarpaqlar) və potometr ─────────────────────────────
        stage.add({
            z: 9,
            draw(g) {
                D.stem(g, leaves.map(l => l.cut));
                LEAVES.forEach((L, i) => {
                    if (leaves[i].cut) return;
                    const hl = hover && hover.i === i ? (hover.cut ? "all" : hover.upper ? "upper" : "lower") : null;
                    D.leaf(g, L, {flutter: flutter(i), vasU: leaves[i].vu, vasL: leaves[i].vl, highlight: hl});
                });
                for (const f of falling) { g.globalAlpha = f.alpha; D.leaf(g, {...f.L, x: f.x, y: f.y, ang: f.ang}, {vasU: f.vu, vasL: f.vl}); g.globalAlpha = 1; }
            },
        });
        stage.add({z: 10, draw(g) { D.potometer(g, {pos: st.pos, tapOpen: st.tapOpen, resLevel: st.resLevel, font: draw.font}); }});
        const vapour = stage.add(fx.createParticles({z: 22}));
        stage.add({
            z: 24, cursor: "pointer",
            hit: p => Math.hypot(p.x - RES.x, p.y - RES.tapY) < 20,
            onClick() { setTap(!st.tapOpen); },
            draw(g, s, {hovered}) { if (hovered) draw.grabHalo(g, RES.x, RES.tapY, 22, false); },
        });
        const bagObj = stage.add({
            z: 26, bagOn: true,
            hit: p => st.bag && Math.abs(p.x - STEM_X) < 140 && p.y > 40 && p.y < BUNG_Y - 20 && !stage.dragging,
            onClick() { ctx.toast("Paket zoğun üstündədir.", {action: {label: "Paketi çıxar", onClick: () => setBag(false)}}); },
            draw(g) { if (st.bag) D.bag(g, dyn.fog); },
        });

        // ── avadanlıq: ventilyator, lampa, qızdırıcı (sürüklə → zoğun yanına; toxun → rejim) ──
        function equip(kind, drawFn, hitBox) {
            const placed = () => (kind === "lamp" ? st.lamp : st[kind] > 0);
            const o = stage.add({
                equip: kind, ...(placed() ? PLACED[kind] : HOME[kind]), home: {...HOME[kind]}, z: 30, draggable: true,
                hit(p) { return hitBox(this, placed() && stage.dragging !== this).some(b => p.x > b[0] && p.x < b[1] && p.y > b[2] && p.y < b[3]); },
                onDrag() { if (placed()) setEquip(kind, 0, false); },
                onDrop(q, zone, moved) { return !moved; },
                onClick() { placed() ? cycle(kind) : setEquip(kind, kind === "lamp" ? 1 : prev[kind]); },
                draw(g, s, {hovered, dragging}) { drawFn(g, this, placed() && !dragging, hovered && !dragging); },
                update() { if (stage.dragging !== this) this.z = kind === "lamp" && placed() ? 8 : 30; },
            });
            return o;
        }
        const equipObjs = {
            fan: equip("fan", (g, o, on, h) => D.fan(g, o.x, o.y, st.fan, blade, h), o => [[o.x - 52, o.x + 42, o.y - 392, o.y]]),
            lamp: equip("lamp", (g, o, on, h) => D.lamp(g, o.x, o.y, on, h), (o, on) => (on
                ? [[o.x - 125, o.x + 12, 18, 120], [o.x - 42, o.x + 42, o.y - 22, o.y]]
                : [[o.x - 40, o.x + 64, o.y - 132, o.y]])),
            heater: equip("heater", (g, o, on, h) => D.heater(g, o.x, o.y, st.heater, h), o => [[o.x - 50, o.x + 58, o.y - 90, o.y]]),
        };
        const bagItem = stage.add({
            equip: "bag", x: 1010, y: SHELF.y, w: 70, h: 44, z: 30, draggable: true, hidden: st.bag,
            draw(g, s, {hovered, dragging}) {
                D.bagFolded(g, this.x, this.y);
                if (!dragging) draw.tag(g, "Paket", this.x, this.y + 16, {size: 10});
                if (hovered && !dragging) draw.grabHalo(g, this.x, this.y - 18, 40, false);
            },
            onDrop() { return false; },
            onClick() { setBag(true); },
        });
        stage.zone({
            x: 370, y: 50, w: 300, h: 330, label: "Zoğun yanına qoyun",
            accepts: o => !!o.equip,
            onDrop(o) {
                if (o.equip === "bag") { setBag(true); return false; }
                setEquip(o.equip, o.equip === "lamp" ? 1 : prev[o.equip]);
                return true;
            },
        });

        // ── vazelin və qayçı (yarpağın üzərinə buraxın) ───────────────────────
        function leafAt(p) {
            for (let i = LEAVES.length - 1; i >= 0; i--) {
                if (leaves[i].cut) continue;
                const h = D.leafHit(LEAVES[i], p, flutter(i));
                if (h) return {i, upper: h.upper};
            }
            return null;
        }
        function tool(kind, x, drawFn) {
            return stage.add({
                tool: kind, x, y: SHELF.y, w: 64, h: 54, z: 32, draggable: true,
                onDrag(q) { hover = leafAt(q); if (hover) hover.cut = kind === "scissors"; },
                onDrop(q, zone, moved) {
                    const h = moved ? leafAt(q) : null; hover = null;
                    if (!h) return false;
                    if (st.bag) { ctx.toast("Əvvəlcə paketi çıxarın.", {kind: "warn"}); return false; }
                    kind === "jar" ? smear(h.i, h.upper) : cutLeaf(h.i);
                    return false;
                },
                onClick() { ctx.toast(kind === "jar" ? "Bankanı yarpağın üst və ya alt yarısına sürükləyin." : "Qayçını kəsmək istədiyiniz yarpağın üzərinə sürükləyin.", {kind: "ok"}); },
                draw(g, s, {hovered, dragging}) {
                    drawFn(g, this.x, this.y, dragging);
                    if (!dragging && kind !== "jar") draw.tag(g, "Qayçı", this.x, this.y + 16, {size: 10});
                    if (hovered && !dragging) draw.grabHalo(g, this.x, this.y - 22, 34, false);
                    if (dragging && hover) draw.tag(g, kind === "jar" ? (hover.upper ? "Üst səth" : "Alt səth") : "Yarpağı kəs", this.x, this.y - 64, {bg: "#1d4ed8", color: "#fff", size: 11});
                },
            });
        }
        tool("jar", 820, (g, x, y) => D.jar(g, x, y));
        tool("scissors", 910, (g, x, y, d) => D.scissors(g, x, y, d ? 0.4 : 0.18));

        // ── saniyəölçən ──────────────────────────────────────────────────────
        stage.add({
            z: 15, cursor: "pointer",
            hit: p => p.x > 1010 && p.x < 1182 && p.y > 300 && p.y < 440,
            onClick() { run.active ? stopRun() : startRun(); },
            draw(g, s, {hovered}) {
                draw.lcd(g, 1022, 312, 148, 32, `${run.t.toFixed(1).replace(".", ",")} s`, {title: "Saniyəölçən", color: run.active ? "#fde68a" : "#a7f3d0"});
                draw.tag(g, run.active ? "Dayandır" : done ? "Hazır — jurnala yazın" : "Ölçməyə başla", 1096, 380,
                    {bg: hovered ? "#1d4ed8" : done ? "#15803d" : "#334155", color: "#fff", size: 11});
                if (run.active || done) draw.tag(g, `Δx = ${fmt(run.active ? st.pos - run.p0 : done.dist, 1)} mm`, 1096, 410, {size: 11});
            },
        });

        // ── panel ────────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "pos", label: "Qabarcıq (şkala)", unit: "mm", digits: 1, color: "#1d4ed8"},
            {id: "t", label: "Saniyəölçən", unit: "s", digits: 1},
            {id: "dx", label: "Yerdəyişmə", unit: "mm", digits: 1, color: "#16a34a"},
            {id: "rate", label: "Son sürət", unit: "mm/dəq", digits: 1, color: "#9333ea"},
            {id: "T", label: "Hava temperaturu", unit: "°C", digits: 1, color: "#f97316"},
            {id: "rh", label: "Nisbi rütubət", unit: "%", digits: 0, color: "#0ea5e9"},
            {id: "n", label: "Yarpaq sayı", digits: 0},
            {id: "vpd", label: "Buxar təzyiqi çatışmazlığı", unit: "kPa", digits: 2},
        ]);
        const setup = ctx.side.section("Şərait");
        const lvl = ["Yoxdur", "1", "2", "3"].map((label, value) => ({value, label}));
        const fanChips = setup.chips({label: "Ventilyator (külək)", options: lvl, value: st.fan, onChange: v => setEquip("fan", v)});
        const lampToggle = setup.toggle({label: "Lampa (güclü işıq)", value: st.lamp, onChange: v => setEquip("lamp", v ? 1 : 0)});
        const heaterChips = setup.chips({label: "Qızdırıcı", options: lvl, value: st.heater, onChange: v => setEquip("heater", v)});
        const bagToggle = setup.toggle({label: "Polietilen paket (rütubət)", value: st.bag, onChange: v => setBag(v)});
        const tSlider = setup.slider({label: "Otaq temperaturu", min: 15, max: 30, step: 1, value: st.Troom, unit: "°C", digits: 0,
            onInput: v => { st.Troom = v; }, onChange: () => ctx.changed()});
        const rhSlider = setup.slider({label: "Otaq rütubəti", min: 20, max: 90, step: 5, value: st.RH, unit: "%", digits: 0,
            onInput: v => { st.RH = v; }, onChange: () => ctx.changed()});
        const tools = ctx.side.section("Avadanlıq");
        const t1 = tools.row();
        t1.button({label: "Vazelin: alt səthlər", onClick: () => smearAll(false)});
        t1.button({label: "Vazelin: üst səthlər", onClick: () => smearAll(true)});
        const t2 = tools.row();
        t2.button({label: "Bir yarpaq kəs", onClick: () => { const i = leaves.findIndex(l => !l.cut); if (i >= 0) cutLeaf(i); }});
        t2.button({label: "Yeni zoğ", onClick: () => newShoot()});
        const t3 = tools.row();
        const tapBtn = t3.button({label: st.tapOpen ? "Kranı bağla" : "Kranı aç", onClick: () => setTap(!st.tapOpen)});
        const runBtn = t3.button({label: "Ölçməyə başla", kind: "primary", onClick: () => (run.active ? stopRun() : startRun())});
        t3.button({label: "Jurnala yaz", onClick: () => record()});
        ctx.side.section("Necə işləyir").note("«*» — ölçmə zamanı şərait dəyişib. Ventilyatoru, lampanı, qızdırıcını və paketi zoğun yanına sürükləyin (toxunmaqla rejim dəyişir). Vazelini yarpağın üst və ya alt yarısına, qayçını yarpağa sürükləyin. Kranı açanda rezervuardan gələn su qabarcığı geri itələyir — ölçmədən əvvəl bağlayın. Şərait dəyişəndən sonra 10–20 s gözləyin (ağızcıqlar və hava uyğunlaşır), sonra 1 dəqiqə ölçün.");

        const chartPos = ctx.bottom.chart({title: "Qabarcığın yerdəyişməsi Δx(t)", x: {label: "t, s", min: 0, max: 60}, y: {label: "Δx, mm", min: 0, max: 10},
            series: RUN_COLORS.map((color, i) => ({id: `r${i + 1}`, color}))});
        const chartBar = ctx.bottom.chart({title: "Su udma sürəti hər ölçmədə", x: {label: "ölçmə №", min: 0, max: 6}, y: {label: "mm/dəq", min: 0, max: 10},
            series: [{id: "rate", color: "#0ea5e9", type: "bar"}]});
        const table = ctx.bottom.table({columns: ["#", "Şərait", "Yarpaq", "T, °C", "Rüt., %", "mm/dəq"]});
        if (saved.rows) table.load(saved.rows);
        if (saved.posData) chartPos.load(saved.posData);
        if (saved.bars) chartBar.set("rate", saved.bars);
        fitBars(); fitPos();
        checkTasks();

        // Jurnal sətirləri [#, şərait (condString, «*» — dəyişib), yarpaq sayı, T, rüt., mm/dəq].
        function checkTasks() {
            const rows = table.rows();
            if (!rows.length) return;
            ctx.complete?.("measure");
            const conds = rows.map(r => String(r[1]).replace(/ \*$/, ""));
            if (conds.includes("Adi otaq") && conds.some(c => c.includes("Külək"))) ctx.complete?.("wind");
            if (conds.some(c => c.includes("Vaz.alt"))) ctx.complete?.("vaseline");
            if (rows.some(r => Number(r[2]) < LEAVES.length)) ctx.complete?.("cut");
            if (conds.some(c => c.includes("Paket"))) ctx.complete?.("bag");
            if (new Set(conds.map((c, i) => c + "|" + rows[i][2])).size >= 5) ctx.complete?.("conclude");
        }

        // ── əməliyyatlar ─────────────────────────────────────────────────────
        function fitBars() {
            const r = chartBar.data().rate;
            chartBar.axes({min: 0, max: Math.max(6, r.length + 1)}, {max: niceMax(Math.max(0, ...r.map(p => p[1])))});
        }
        function fitPos() {
            const all = Object.values(chartPos.data()).flat();
            const m = niceMax(Math.max(0, ...all.map(p => p[1])));
            if (m !== posMax) { posMax = m; chartPos.axes(null, {max: m}); }
        }
        function syncControls() {
            fanChips.set(st.fan); heaterChips.set(st.heater); lampToggle.set(st.lamp); bagToggle.set(st.bag);
            tSlider.set(st.Troom); rhSlider.set(st.RH); tapBtn.setLabel(st.tapOpen ? "Kranı bağla" : "Kranı aç");
            bagItem.hidden = st.bag;
            for (const kind of ["fan", "lamp", "heater"]) {
                const o = equipObjs[kind], on = kind === "lamp" ? st.lamp : st[kind] > 0;
                if (stage.dragging === o) continue;
                const target = on ? PLACED[kind] : HOME[kind];
                if (o.x !== target.x || o.y !== target.y) stage.tween(o, {x: target.x, y: target.y}, 0.45, fx.ease.outCubic);
            }
        }
        function setEquip(kind, v, sync = true) {
            if (kind === "lamp") st.lamp = !!v;
            else { st[kind] = v; if (v > 0) prev[kind] = v; }
            if (sync) syncControls(); else { fanChips.set(st.fan); heaterChips.set(st.heater); lampToggle.set(st.lamp); }
            const names = {fan: "Ventilyator", lamp: "Lampa", heater: "Qızdırıcı"};
            ctx.announce(`${names[kind]}: ${v ? (kind === "lamp" ? "yanır" : `rejim ${v}`) : "götürüldü"}`);
            ctx.changed();
        }
        function cycle(kind) { kind === "lamp" ? setEquip("lamp", 0) : setEquip(kind, (st[kind] % 3) + 1); }
        function setBag(on) {
            st.bag = on; syncControls();
            if (on) ctx.toast("Paket geyindirildi: içində rütubət artır, külək yarpaqlara çatmır.", {kind: "ok"});
            ctx.changed();
        }
        function setTap(open) {
            st.tapOpen = open; tapBtn.setLabel(open ? "Kranı bağla" : "Kranı aç");
            if (open && run.active) stopRun(true);
            ctx.hint(open ? "Rezervuardan su qabarcığı şkalanın əvvəlinə itələyir. Sonra kranı bağlayın." : "");
            warnedEnd = false;
            ctx.changed();
        }
        function smear(i, upper) {
            const L = leaves[i];
            if (upper ? L.vu : L.vl) { ctx.toast("Bu səth artıq vazelinlənib.", {kind: "warn"}); return; }
            if (upper) L.vu = true; else L.vl = true;
            ctx.toast(upper ? "Üst səth vazelinləndi — burada ağızcıq azdır, təsir kiçikdir." : "Alt səth vazelinləndi — ağızcıqların çoxu buradadır, buxarlanma kəskin azalır.", {kind: "ok"});
            ctx.changed();
        }
        function smearAll(upper) {
            if (st.bag) { ctx.toast("Əvvəlcə paketi çıxarın.", {kind: "warn"}); return; }
            leaves.forEach(L => { if (!L.cut) { if (upper) L.vu = true; else L.vl = true; } });
            ctx.toast(`Bütün yarpaqların ${upper ? "üst" : "alt"} səthi vazelinləndi.`, {kind: "ok"}); ctx.changed();
        }
        function cutLeaf(i) {
            if (st.bag) { ctx.toast("Əvvəlcə paketi çıxarın.", {kind: "warn"}); return; }
            const L = LEAVES[i];
            falling.push({L, x: L.x, y: L.y, ang: L.ang, vy: 0, va: L.side * 1.5, alpha: 1, rest: 0, vu: leaves[i].vu, vl: leaves[i].vl});
            leaves[i].cut = true;
            ctx.announce(`Yarpaq kəsildi, qalan ${leafCount()}`);
            ctx.changed();
        }
        function newShoot() { leaves = freshLeaves(); falling.length = 0; ctx.toast("Təzə zoğ su altında kəsilib potometrə oturduldu.", {kind: "ok"}); ctx.changed(); }
        function condString() {
            const parts = [];
            if (st.lamp) parts.push("Lampa");
            if (st.fan && !st.bag) parts.push(`Külək ${st.fan}`);
            if (st.heater) parts.push(`İsti ${st.heater}`);
            if (st.bag) parts.push("Paket");
            const vu = leaves.filter(l => !l.cut && l.vu).length, vl = leaves.filter(l => !l.cut && l.vl).length;
            if (vl) parts.push(`Vaz.alt ${vl}`);
            if (vu) parts.push(`Vaz.üst ${vu}`);
            return parts.join(" · ") || "Adi otaq";
        }
        function startRun() {
            if (st.tapOpen) { ctx.toast("Əvvəlcə kranı bağlayın.", {kind: "warn"}); return; }
            if (st.pos > CAP_MM - 15) { ctx.toast("Qabarcıq şkalanın sonundadır — kranı açıb geri qaytarın.", {kind: "warn"}); return; }
            run.series = `r${(run.n % RUN_COLORS.length) + 1}`; run.n++;
            Object.assign(run, {active: true, t: 0, p0: st.pos, cond: condString(), acc: 0});
            done = null; chartPos.clear(run.series); chartPos.add(run.series, 0, 0);
            runBtn.setLabel("Dayandır");
            ctx.hint("Ölçülür… 1 dəqiqə (sürəti «2×» ilə artıra bilərsiniz).");
        }
        function stopRun(cancel) {
            run.active = false; runBtn.setLabel("Ölçməyə başla"); ctx.hint("");
            if (cancel || run.t < 10) { if (!cancel) ctx.toast("Ən azı 10 s ölçün.", {kind: "warn"}); done = null; return; }
            const changed = condString() !== run.cond;
            done = {t: run.t, dist: st.pos - run.p0, cond: run.cond + (changed ? " *" : "")};
            ctx.toast(`${fmt(done.t, 0)} s-də qabarcıq ${fmt(done.dist, 1)} mm getdi.`, {kind: "ok", action: {label: "Jurnala yaz", onClick: record}});
        }
        function record() {
            if (!done) { ctx.toast("Əvvəlcə ölçmə aparın («Ölçməyə başla»).", {kind: "warn"}); return; }
            const rate = (done.dist / done.t) * 60, n = table.rows().length + 1;
            table.add([n, done.cond, String(leafCount()), fmt(dyn.Tair, 1), fmt(RHlocal(), 0), fmt(rate, 1)]);
            chartBar.add("rate", n, Math.round(rate * 10) / 10); fitBars();
            lastRate = rate; done = null;
            checkTasks();
            ctx.announce(`Sürət ${fmt(rate, 1)} millimetr dəqiqədə`);
            ctx.changed();
        }

        // ── simulyasiya ──────────────────────────────────────────────────────
        let vapourAcc = 0;
        stage.on("update", dt => {
            blade += st.fan * 9 * dt;
            for (let k = falling.length - 1; k >= 0; k--) {
                const f = falling[k];
                if (f.y < BENCH - 6) { f.vy += 500 * dt; f.y += f.vy * dt; f.x += Math.sin(f.y * 0.05) * 40 * dt; f.ang += f.va * dt; }
                else { f.rest += dt; f.alpha = Math.max(0, 1 - f.rest / 2); if (f.alpha <= 0) falling.splice(k, 1); }
            }
            if (!dt) return;
            dyn.Tair += (st.Troom + st.heater * 4 - dyn.Tair) * (1 - Math.exp(-dt / 8));
            const eaRoom = (st.RH / 100) * ES(st.Troom);
            const eaT = st.bag ? Math.max(eaRoom, 0.95 * ES(Tleaf())) : eaRoom;
            dyn.ea += (eaT - dyn.ea) * (1 - Math.exp(-dt / (st.bag ? 20 : 6)));
            const L = st.lamp ? 1 : 0.15;
            dyn.s += (0.15 + 0.85 * L / (L + 0.35) - dyn.s) * (1 - Math.exp(-dt / 10));
            dyn.fog += ((st.bag ? fx.clamp((RHlocal() - 75) / 20, 0, 1) : 0) - dyn.fog) * (1 - Math.exp(-dt / (st.bag ? 6 : 3)));
            const E = flux();
            if (st.tapOpen) {
                if (st.pos > 0) { const d = Math.min(st.pos, 40 * dt); st.pos -= d; st.resLevel = Math.max(0.15, st.resLevel - d * 0.0012); }
            } else if (st.pos < CAP_MM) {
                st.pos = Math.min(CAP_MM, st.pos + (E / 60) * dt);
                if (st.pos >= CAP_MM && !warnedEnd) { warnedEnd = true; if (run.active) stopRun(); ctx.toast("Qabarcıq şkalanın sonuna çatdı. Kranı açıb onu geri qaytarın.", {kind: "warn"}); }
            }
            if (run.active) {
                run.t += dt; run.acc += dt;
                if (run.acc >= 0.5) { run.acc = 0; chartPos.add(run.series, Math.round(run.t * 10) / 10, Math.round((st.pos - run.p0) * 100) / 100); fitPos(); }
                if (run.t >= 60) { run.t = 60; stopRun(); }
            }
            vapourAcc += dt * Math.min(14, 0.6 + E * 0.35);
            const wind = windSpeed();
            while (vapourAcc >= 1) {
                vapourAcc -= 1;
                const alive = LEAVES.filter((_, i) => !leaves[i].cut);
                if (!alive.length) break;
                const weights = alive.map(Lf => leafFlux(Lf.i)), tot = weights.reduce((a, b) => a + b, 0);
                if (tot <= 0.01) break;
                let r = Math.random() * tot, j = 0;
                while (r > weights[j] && j < weights.length - 1) r -= weights[j++];
                const Lf = alive[j], lower = !leaves[Lf.i].vl, side = lower ? -Lf.up : Lf.up;
                const p = D.leafPoint(Lf, fx.rand(0.2, 0.9), side * fx.rand(0.5, 1), flutter(Lf.i));
                vapour.emit({x: p.x, y: p.y, kind: "smoke", color: "#38bdf8", size: 4, grow: 6, life: 1.6, alpha: st.bag ? 0.35 : 0.7,
                    vx: wind * 30, vy: -14, speed: 6, spread: 1.2, drag: 0.4, wobble: 6});
            }
        });
        stage.on("overlay", () => {
            read.set("pos", st.pos); read.set("t", run.t);
            read.set("dx", run.active ? st.pos - run.p0 : done ? done.dist : 0);
            read.set("rate", lastRate ?? "—"); read.set("T", dyn.Tair); read.set("rh", RHlocal());
            read.set("n", leafCount()); read.set("vpd", Math.max(0, ES(Tleaf()) - dyn.ea));
        });

        if (!ctx.saved) ctx.hint("Saniyəölçənə toxunun: qabarcıq zoğa doğru hərəkət edəcək. Sonra avadanlığı zoğun yanına sürükləyin.");
        return {
            save: () => ({
                fan: st.fan, heater: st.heater, lamp: st.lamp, bag: st.bag, Troom: st.Troom, RH: st.RH,
                pos: Math.round(st.pos * 100) / 100, tapOpen: st.tapOpen, resLevel: Math.round(st.resLevel * 1000) / 1000,
                Tair: Math.round(dyn.Tair * 100) / 100, ea: Math.round(dyn.ea * 1000) / 1000, s: Math.round(dyn.s * 1000) / 1000,
                leaves: leaves.map(l => ({...l})), rows: table.rows(), posData: chartPos.data(), bars: chartBar.data().rate,
                runIdx: run.n, lastRate,
            }),
            reset() {
                Object.assign(st, DEFAULTS);
                Object.assign(dyn, {Tair: st.Troom, ea: (st.RH / 100) * ES(st.Troom), s: 0.4, fog: 0});
                Object.assign(run, {active: false, t: 0, p0: 0, n: 0, acc: 0});
                done = null; lastRate = null; warnedEnd = false; hover = null;
                leaves = freshLeaves(); falling.length = 0; vapour.clear();
                runBtn.setLabel("Ölçməyə başla");
                table.clear(); chartPos.clear(); chartBar.clear(); fitBars(); fitPos();
                syncControls(); ctx.hint(""); ctx.changed();
            },
            destroy() {},
        };
    },
};
