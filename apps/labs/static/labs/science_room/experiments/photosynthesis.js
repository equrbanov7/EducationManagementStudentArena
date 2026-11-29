// Biologiya · Fotosintez (Elodea — su bitkisi). Klassik təcrübə: suyun altında çevrilmiş qıfın içində Elodea
// budağı, qıfın boğazına su ilə dolu probirka keçirilib; kəsik ucdan çıxan O₂ qabarcıqları probirkada yığılır.
// İstifadəçi lampanı xətkeş boyunca çəkir, rəngli filtr taxır, suya NaHCO₃ (CO₂ mənbəyi) tökür, termostatla
// suyun temperaturunu dəyişir, istilik ekranı qoyur, 1 dəqiqədə qabarcıqları sayıb jurnala yazır; bonus — yod testi.
//
// Model (məhdudlaşdırıcı amillər, Blekman qanununun hamar forması):
//   İşıq: I = 1500·(10/d)²·k_filtr + 8   (nisbi foton axını; d — lampa ↔ stəkan, sm; tərs kvadrat qanunu)
//         k_filtr — fəaliyyət spektri ilə çəkilmiş keçirmə: ağ 1; qırmızı 0,42; mavi 0,36; yaşıl 0,12
//         (xlorofill qırmızı və mavi işığı udur, yaşılı əsasən əks etdirir → yaşıl filtrdə sürət ən azdır).
//         f_I = I / (I + 250)   (doyma əyrisi)
//   CO₂:  NaHCO₃ hər qaşıq 0,2 % (m/h); C = 0,05 + 0,2·n;  f_C = C / (C + 0,25)
//   Temperatur (fermentlər, Rubisko): f_T ∝ 2^((T−25)/10) / (1 + e^((T−33)/2,5)), maksimuma normallaşdırılıb →
//         optimum ≈ 28–30 °C, 40 °C-dən yuxarı denaturasiya ilə kəskin düşmə.
//   Ümumi sürət P = Pmax · colim(colim(f_I, f_C), f_T), colim(a,b) = [a+b − √((a+b)² − 4θab)] / 2θ, θ = 0,98
//         (ən kiçik amil sürəti təyin edir — məhdudlaşdırıcı amil). Pmax = 60 qabarcıq/dəq.
//   Tənəffüs R = 2,5·2^((T−25)/10); görünən (xalis) O₂ = max(0, P − R) — kompensasiya nöqtəsindən aşağı qabarcıq yoxdur.
//   Bitki yeni şəraitə τ ≈ 4 s, su hamamı τ ≈ 12 s ərzində uyğunlaşır. Lampa yaxında və ekransız olduqda suyu
//   qızdırır (+3 °C·(15/d)², ≤ 8 °C) — istilik ekranı bu kənar dəyişəni aradan qaldırır.
//   Yod testi: nişasta yalnız fotosintez gedibsə yaranır → işıqdakı yarpaq göy-qara, qaranlıqdakı qəhvəyi qalır.
import * as P from "./photosynthesis_draw.js";

const {BENCH, BEAKER, WALL_X, PX_CM, LAMP_Y, TUBE, FUNNEL, ML_PX, CUT_Y, TIP_Y} = P;
const FILTERS = [
    {value: "none", label: "Filtrsiz", color: "#fde68a", eff: 1, band: "ağ işıq"},
    {value: "red", label: "Qırmızı", color: "#ef4444", eff: 0.42, band: "600–700 nm"},
    {value: "blue", label: "Mavi", color: "#3b82f6", eff: 0.36, band: "430–490 nm"},
    {value: "green", label: "Yaşıl", color: "#22c55e", eff: 0.12, band: "500–570 nm"},
];
const FACTOR_NAMES = {light: "işıq", co2: "CO₂", temp: "temperatur"};
const PMAX = 60, BUBBLE_ML = 0.01, GAS_MAX = 9.8, MAX_SPOONS = 5;
const KNOB = {x: 822, y: 542};
const SHELF = {x: 24, y: 132, w: 520};
const TH = {x0: 792, y0: 524, w: 176, h: 36};
const DEFAULTS = {d: 30, lampOn: true, filter: "none", spoons: 2, Tset: 25, Tw: 25, shield: false, gas: 0, o2: 0};

const colim = (a, b, th = 0.98) => (a + b - Math.sqrt(Math.max(0, (a + b) ** 2 - 4 * th * a * b))) / (2 * th);
const fTraw = T => 2 ** ((T - 25) / 10) / (1 + Math.exp((T - 33) / 2.5));
const FT_MAX = Math.max(...Array.from({length: 501}, (_, i) => fTraw(i / 10)));

export default {
    id: "photosynthesis",
    title: "Fotosintez: məhdudlaşdırıcı amillər",
    goal: "Elodeanın ayırdığı O₂ qabarcıqlarını sayaraq fotosintez sürətinin işıqdan, CO₂-dən və temperaturdan asılılığını ölçün.",
    tasks: [
        {id: "count", text: "Qabarcıqları 1 dəqiqə sayıb nəticəni jurnala yazın"},
        {id: "distance", text: "Lampanı ən azı 3 fərqli məsafəyə qoyub sürəti ölçün"},
        {id: "filter", text: "Rəngli filtrlə ölçüb filtrsiz nəticə ilə müqayisə edin"},
        {id: "temperature", text: "Temperaturları ən azı 10 °C fərqlənən 3 ölçmə aparın"},
        {id: "iodine", text: "Yod testi ilə işıqdakı yarpaqda nişasta aşkar edin"},
        {id: "conclude", text: "Ən azı 6 ölçmə toplayıb 2 fərqli məhdudlaşdırıcı amili müəyyən edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const {draw, fx} = kit;
        const fmt = kit.fmt;
        const saved = ctx.saved || {};
        const st = {...DEFAULTS, rate: 0};
        for (const k of Object.keys(DEFAULTS)) if (saved[k] !== undefined) st[k] = saved[k];
        st.d = fx.clamp(Number(st.d) || 30, 5, 100);
        st.spoons = fx.clamp(Math.round(st.spoons) || 0, 0, MAX_SPOONS);
        st.Tset = fx.clamp(Number(st.Tset) || 25, 5, 45);
        st.gas = fx.clamp(Number(st.gas) || 0, 0, GAS_MAX);
        const leaves = {light: {...(saved.leaves?.light || {}), id: "light"}, dark: {...(saved.leaves?.dark || {}), id: "dark"}};
        const sw = {running: false, t: 0, count: 0, done: false};
        let acc = 0, nextAt = 1, limitPrev = "";
        const filterInfo = () => FILTERS.find(f => f.value === st.filter) || FILTERS[0];
        const minD = () => (st.shield ? 8 : 5);
        const lampX = () => WALL_X - st.d * PX_CM;

        function model(T = st.Tw) {
            const I = (st.lampOn ? 1500 * (10 / st.d) ** 2 * filterInfo().eff : 0) + 8;
            const C = 0.05 + 0.2 * st.spoons;
            const f = {light: I / (I + 250), co2: C / (C + 0.25), temp: fTraw(T) / FT_MAX};
            const gross = PMAX * colim(colim(f.light, f.co2), f.temp);
            const resp = 2.5 * 2 ** ((T - 25) / 10);
            const limiting = Object.keys(f).reduce((a, b) => (f[b] < f[a] ? b : a));
            return {I, C, f, gross, resp, net: Math.max(0, gross - resp), limiting};
        }
        const lampHeat = () => (st.lampOn && !st.shield ? Math.min(8, 3 * (15 / st.d) ** 2) : 0);
        st.rate = saved.rate ?? model().net;

        // ── fon: otaq (pərdələr çəkilib), ştativ, xətkeş, amillər lövhəsi, kafel ─────────────
        stage.on("background", g => {
            draw.room(g, stage.W, stage.H, {benchY: BENCH, shelf: SHELF, window: false, tint: "#dfe7ee"});
            g.fillStyle = "rgba(15,23,42,.10)"; g.fillRect(0, 0, stage.W, BENCH);
            draw.tag(g, "Otaq qaranlıqlaşdırılıb — yeganə işıq mənbəyi lampadır", 270, 206, {size: 11, bg: "rgba(255,255,255,.75)"});
            P.clampStand(g);
            P.ruler(g, lampX(), st.d);
            draw.tag(g, `d = ${fmt(st.d, 0)} sm`, lampX(), BENCH + 70, {bg: "#1d4ed8", color: "#fff", size: 12});
            const m = model();
            P.factorBoard(g, 1010, 60, 172, 222, m.f, m.limiting, m.net, draw.font);
            P.iodineTile(g);
            draw.bottle(g, {x: 330, y: SHELF.y, w: 56, h: 88, color: "#f1f5f9", formula: "NaHCO₃", label: "natrium hidrokarbonat", level: 0.75});
            draw.bottle(g, {x: 500, y: SHELF.y, w: 44, h: 72, color: "#b45309", formula: "I₂/KI", label: "yod", level: 0.6, cap: "#7c2d12"});
        });

        // ── işıq dəstəsi + istilik dalğaları ─────────────────────────────────
        stage.add({
            z: 5,
            draw(g, s) {
                if (!st.lampOn) return;
                const m = model(), k = Math.sqrt(Math.min(1, (m.I - 8) / 1500));
                P.beam(g, lampX(), LAMP_Y, filterInfo().color, 0.08 + 0.3 * k);
                const heat = lampHeat();
                if (heat > 1.2) P.heatWaves(g, lampX(), LAMP_Y, s.time, Math.min(1, heat / 8));
            },
        });

        // ── termostatlı su hamamı (dəstəyi fırladın) ──────────────────────────
        stage.add({
            z: 9, cursor: "ns-resize",
            hit: p => Math.hypot(p.x - KNOB.x, p.y - KNOB.y) < 18,
            draw(g, s, {hovered}) { P.thermostat(g, TH.x0, TH.y0, TH.w, TH.h, st.Tset, st.Tw, KNOB, hovered); },
            onPointerDown(p) {
                const sx = p.x, sy = p.y, t0 = st.Tset;
                ctx.hint("Dəstəyi yuxarı/sağa çəkin — isinir, aşağı/sola — soyuyur.");
                return {
                    move(q) { setTset(Math.round(t0 + (sy - q.y) / 4 + (q.x - sx) / 4)); },
                    up() { ctx.hint(""); ctx.changed(); },
                };
            },
        });

        // ── stəkan: Elodea, qıf, probirka, su ─────────────────────────────────
        const beaker = stage.add({
            z: 10,
            hit: p => p.x > TUBE.x - TUBE.hw - 4 && p.x < TUBE.x + TUBE.hw + 4 && p.y > TUBE.top && p.y < BEAKER.y - BEAKER.h,
            cursor: "pointer",
            onClick() { emptyTube(true); },
            draw(g, s) {
                P.elodea(g, FUNNEL.x, CUT_Y, TIP_Y, s.time, st.Tw < 42 ? 1 : 0.3);
                P.funnel(g);
                P.tube(g, st.gas);
                const water = fx.mix("#9ed3ee", "#f3cfa2", (st.Tw - 5) / 40);
                draw.vessel(g, {type: "beaker", x: BEAKER.x, y: BEAKER.y, w: BEAKER.w, h: BEAKER.h, level: BEAKER.level,
                    color: water, alpha: 0.3, t: s.time, wave: 0.7, noShadow: true});
                if (st.spoons > 0) { g.fillStyle = `rgba(255,255,255,${0.04 * st.spoons})`; g.fillRect(WALL_X + 2, BEAKER.y - BEAKER.h * BEAKER.level, BEAKER.w - 4, BEAKER.h * BEAKER.level - 4); }
                drawThermo(g, 946, 500, 190);
                if (st.gas >= GAS_MAX - 0.05) draw.tag(g, "Probirka doldu", TUBE.x, TUBE.top - 14, {bg: "#fef3c7", size: 11});
            },
        });
        function drawThermo(g, x, y, h) {
            const k = fx.clamp((st.Tw - 0) / 50, 0, 1);
            g.fillStyle = "rgba(248,250,252,.9)"; g.beginPath(); g.roundRect(x - 5, y - h, 10, h, 5); g.fill();
            g.strokeStyle = "#94a3b8"; g.lineWidth = 1.2; g.stroke();
            g.fillStyle = "#ef4444"; g.beginPath(); g.arc(x, y + 3, 7, 0, 6.283); g.fill();
            g.fillRect(x - 2, y - (h - 8) * k, 4, (h - 8) * k + 4);
            draw.tag(g, `${fmt(st.Tw, 1)} °C`, x, y - (h - 8) * k - 4, {size: 10, bg: "rgba(255,255,255,.9)"});
        }

        const particles = stage.add(fx.createParticles({z: 12}));
        const gasY = () => TUBE.top + st.gas * ML_PX;

        // ── lupa: budağın kəsik ucunun ×3 böyüdülmüş görüntüsü ──────────────
        const LENS = {x: 655, y: 190, r: 96, k: 3, fx: FUNNEL.x, fy: CUT_Y - 6};
        stage.add({
            z: 13,
            draw(g, s) {
                g.strokeStyle = "rgba(15,23,42,.35)"; g.lineWidth = 1.5; g.setLineDash([4, 5]);
                g.beginPath(); g.moveTo(LENS.x + LENS.r * 0.8, LENS.y + LENS.r * 0.6); g.lineTo(LENS.fx - 22, LENS.fy - 10); g.stroke(); g.setLineDash([]);
                g.strokeStyle = "rgba(15,23,42,.45)"; g.beginPath(); g.arc(LENS.fx, LENS.fy, 22, 0, 6.283); g.stroke();
                g.save();
                g.beginPath(); g.arc(LENS.x, LENS.y, LENS.r, 0, 6.283); g.clip();
                const water = g.createLinearGradient(0, LENS.y - LENS.r, 0, LENS.y + LENS.r);
                water.addColorStop(0, fx.mix("#d4ecf7", "#f6e2c8", (st.Tw - 5) / 40)); water.addColorStop(1, fx.mix("#9ccfe8", "#eac69a", (st.Tw - 5) / 40));
                g.fillStyle = water; g.fillRect(LENS.x - LENS.r, LENS.y - LENS.r, LENS.r * 2, LENS.r * 2);
                if (st.lampOn) { g.fillStyle = fx.rgba(filterInfo().color, 0.12); g.fillRect(LENS.x - LENS.r, LENS.y - LENS.r, LENS.r * 2, LENS.r * 2); }
                g.translate(LENS.x, LENS.y); g.scale(LENS.k, LENS.k); g.translate(-LENS.fx, -LENS.fy);
                P.elodea(g, FUNNEL.x, CUT_Y, TIP_Y, s.time, st.Tw < 42 ? 1 : 0.3);
                P.funnel(g);
                particles.draw(g);
                g.restore();
                g.lineWidth = 7; g.strokeStyle = "#334155"; g.beginPath(); g.arc(LENS.x, LENS.y, LENS.r + 3, 0, 6.283); g.stroke();
                g.lineWidth = 2; g.strokeStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.arc(LENS.x, LENS.y, LENS.r - 1, 3.6, 4.6); g.stroke();
                draw.tag(g, "Lupa ×3 — kəsik uc", LENS.x, LENS.y + LENS.r + 18, {size: 11});
            },
        });

        // ── lampa (xətkeş boyunca sürüşdürün, toxunun — yandırın/söndürün) ─────
        const lamp = stage.add({
            x: lampX(), y: BENCH, z: 20, draggable: true, returnHome: false,
            hit(p) { return p.x > this.x - 92 && p.x < this.x + 26 && p.y > LAMP_Y - 38 && p.y < BENCH; },
            onDrag() { this.y = BENCH; this.x = fx.clamp(this.x, WALL_X - 100 * PX_CM, WALL_X - minD() * PX_CM); st.d = (WALL_X - this.x) / PX_CM; syncControls(); },
            onDrop() { setD(Math.round(st.d)); return true; },
            onClick() { setLamp(!st.lampOn); },
            draw(g, s, {hovered}) {
                const f = filterInfo();
                P.lamp(g, lampX(), LAMP_Y, {on: st.lampOn, filter: st.filter !== "none" ? f.color : null, hovered});
            },
        });
        stage.zone({
            get x() { return lampX() - 30; }, get y() { return LAMP_Y - 60; }, w: 90, h: 120, label: "Lampanın qabağına",
            accepts: o => !!o.filterId, onDrop(o) { setFilter(o.filterId); return false; },
        });

        // ── rəfdəki filtrlər ─────────────────────────────────────────────────
        const filterItems = FILTERS.slice(1).map((f, i) => stage.add({
            filterId: f.value, x: 70 + i * 50, y: SHELF.y, w: 36, h: 60, z: 30, draggable: true,
            hidden: st.filter === f.value,
            draw(g, s, {dragging}) { P.filterPlate(g, this.x, this.y, f.color, dragging ? "" : f.label, dragging); },
            onDrop() { return false; },
            onClick() { setFilter(f.value); },
        }));

        // ── istilik ekranı ───────────────────────────────────────────────────
        const shieldHome = {x: 230, y: SHELF.y};
        const shieldPos = {x: WALL_X - 20, y: BENCH};
        const shieldObj = stage.add({
            x: st.shield ? shieldPos.x : shieldHome.x, y: st.shield ? shieldPos.y : shieldHome.y, home: {...shieldHome},
            w: 40, h: 120, z: 8, draggable: true, shieldDevice: true,
            hit(p) { const s = this.y === shieldHome.y && !st.shield ? 0.7 : 1; return Math.abs(p.x - this.x) < 18 && p.y < this.y && p.y > this.y - 170 * s; },
            onGrab() { if (st.shield) { st.shield = false; shieldToggle.set(false); } this.z = 40; },
            onDrop() { this.z = 8; return false; },
            draw(g, s, {dragging}) { P.shield(g, this.x, this.y, st.shield || dragging ? 1 : 0.7); if (!st.shield && !dragging) draw.tag(g, "İstilik ekranı", this.x, this.y + 14, {size: 10}); },
        });
        stage.zone({
            x: WALL_X - 60, y: 360, w: 66, h: 200, label: "Lampa ilə stəkan arasına",
            accepts: o => !!o.shieldDevice,
            onDrop() { shieldObj.z = 8; setShield(true); return true; },
        });

        // ── NaHCO₃ qaşığı ────────────────────────────────────────────────────
        const spoonObj = stage.add({
            x: 405, y: SHELF.y - 8, w: 70, h: 30, z: 31, draggable: true, spoon: true,
            draw(g, s, {hovered, dragging}) {
                P.spoon(g, this.x, this.y, dragging ? -0.2 : -0.35);
                if (hovered && !dragging) draw.grabHalo(g, this.x + 6, this.y - 6, 22, false);
                if (!dragging) draw.tag(g, "qaşıq", this.x, this.y + 24, {size: 10});
            },
            onDrop() { return false; },
        });
        stage.zone({
            x: WALL_X, y: BEAKER.y - BEAKER.h - 40, w: BEAKER.w, h: 130, label: "Suya NaHCO₃ tök",
            accepts: o => !!o.spoon, onDrop() { addSpoon(); return false; },
        });

        // ── yod testi üçün yarpaqlar ─────────────────────────────────────────
        const LEAF_HOME = {light: {x: 1032, y: BENCH - 10}, dark: {x: 1082, y: BENCH - 10}};
        const leafObjs = ["light", "dark"].map(id => stage.add({
            leafId: id, x: leaves[id].tested ? 1130 + (id === "light" ? -10 : 12) : LEAF_HOME[id].x,
            y: leaves[id].tested ? BENCH - 14 : LEAF_HOME[id].y, home: {...LEAF_HOME[id]},
            w: 50, h: 26, z: 32, draggable: true,
            draw(g, s, {hovered, dragging}) {
                P.sampleLeaf(g, this.x, this.y, leafColor(leaves[id]), dragging);
                if (!leaves[id].tested && !dragging) draw.tag(g, id === "light" ? "İşıqda" : "Qaranlıqda", this.x, BENCH + 16, {size: 10});
                if (hovered && !dragging) draw.grabHalo(g, this.x, this.y - 6, 26, false);
            },
            onGrab() { if (leaves[id].tested) { leaves[id] = {id}; } },
            onDrop() { return false; },
        }));
        stage.zone({
            x: 1100, y: BENCH - 60, w: 82, h: 70, label: "Yoda bat",
            accepts: o => !!o.leafId,
            onDrop(o, p) { iodineTest(o.leafId); o.x = 1130 + (o.leafId === "light" ? -10 : 12); o.y = BENCH - 14; return true; },
        });
        function leafColor(L) {
            if (!L.tested) return "#4d9a2a";
            const k = fx.clamp((stage.time - (L.at ?? -9)) / 1.6, 0, 1);
            const stain = L.starch ? "#1e1b4b" : "#a1580f";
            return k < 0.4 ? fx.mix("#4d9a2a", "#e7e5b5", k / 0.4) : fx.mix("#e7e5b5", stain, (k - 0.4) / 0.6);
        }
        function iodineTest(id) {
            const starch = id === "light" ? st.o2 >= 0.05 : false;
            leaves[id] = {id, tested: true, starch, at: stage.time};
            if (starch) ctx.complete?.("iodine");
            const msg = starch
                ? "Göy-qara rəng — yarpaqda nişasta var: işıqda fotosintez gedib, qlükoza nişastaya çevrilib."
                : id === "light"
                    ? "Qəhvəyi qaldı — bu bitkidə hələ kifayət qədər fotosintez getməyib. Lampanı yandırıb bir müddət gözləyin."
                    : "Qəhvəyi (yodun öz rəngi) — 48 saat qaranlıqda saxlanmış bitkidə nişasta yoxdur.";
            ctx.toast(`${msg} (Yarpaq əvvəlcə qaynar suda və spirtdə rəngsizləşdirilib.)`, {kind: starch ? "ok" : "warn"});
            ctx.announce(msg);
            ctx.changed();
        }

        // ── saniyəölçən + qabarcıq sayğacı ───────────────────────────────────
        stage.add({
            z: 15, cursor: "pointer",
            hit: p => p.x > 1006 && p.x < 1186 && p.y > 296 && p.y < 470,
            onClick() { sw.running ? stopCount(true) : startCount(); },
            draw(g, s, {hovered}) {
                const tt = sw.t, mm = Math.floor(tt / 60), ss = tt - mm * 60;
                draw.lcd(g, 1022, 312, 148, 34, `${mm}:${ss.toFixed(1).padStart(4, "0").replace(".", ",")}`, {title: "Saniyəölçən", color: sw.running ? "#fde68a" : "#a7f3d0"});
                draw.lcd(g, 1022, 376, 148, 34, String(sw.count), {title: "Sayılan qabarcıqlar"});
                draw.tag(g, sw.running ? "Dayandır" : sw.done ? "Hazır — jurnala yazın" : "Saymağa başla", 1096, 450,
                    {bg: hovered ? "#1d4ed8" : sw.done ? "#15803d" : "#334155", color: "#fff", size: 11});
            },
        });

        // ── panel ─────────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "d", label: "Məsafə d", unit: "sm", digits: 0, color: "#1d4ed8"},
            {id: "inv", label: "1/d²", unit: "m⁻²", digits: 1},
            {id: "T", label: "Suyun temperaturu", unit: "°C", digits: 1, color: "#f97316"},
            {id: "c", label: "NaHCO₃", unit: "%", digits: 1, color: "#0ea5e9"},
            {id: "sw", label: "Saniyəölçən", unit: "s", digits: 1},
            {id: "n", label: "Sayılan qabarcıq", digits: 0, color: "#16a34a"},
            {id: "gas", label: "Toplanan O₂", unit: "ml", digits: 2, wide: true},
        ]);
        const limitNote = ctx.side.note("", "key");
        const setup = ctx.side.section("Qurğu");
        const dSlider = setup.slider({label: "Lampa ↔ stəkan məsafəsi", min: 5, max: 100, step: 1, value: st.d, unit: "sm", digits: 0,
            onInput: v => setD(v, false), onChange: () => ctx.changed()});
        const lampToggle = setup.toggle({label: "Lampa yanır", value: st.lampOn, onChange: v => setLamp(v)});
        const filterChips = setup.chips({label: "İşıq filtri", options: FILTERS.map(f => ({value: f.value, label: f.label, color: f.value === "none" ? "#fde68a" : f.color})),
            value: st.filter, onChange: v => setFilter(v)});
        const tSlider = setup.slider({label: "Termostat (su hamamı)", min: 5, max: 45, step: 1, value: st.Tset, unit: "°C", digits: 0,
            onInput: v => setTset(v), onChange: () => ctx.changed()});
        const shieldToggle = setup.toggle({label: "İstilik ekranı (su çəni)", value: st.shield, onChange: v => setShield(v)});
        const tools = ctx.side.section("Avadanlıq");
        const r1 = tools.row();
        r1.button({label: "NaHCO₃ əlavə et", icon: "+", onClick: () => addSpoon()});
        r1.button({label: "Suyu dəyiş", onClick: () => changeWater()});
        const r2 = tools.row();
        const countBtn = r2.button({label: "Saymağa başla (1 dəq)", kind: "primary", onClick: () => (sw.running ? stopCount(true) : startCount())});
        r2.button({label: "Jurnala yaz", onClick: () => record()});
        const r3 = tools.row();
        r3.button({label: "Qazı boşalt", onClick: () => emptyTube(false)});
        r3.button({label: "Yod testi: işıq", onClick: () => leafToDish("light")});
        r3.button({label: "Yod testi: qaranlıq", onClick: () => leafToDish("dark")});
        ctx.side.section("Necə işləyir").note("Lampanı xətkeş boyunca sürüşdürün (toxunmaqla yanır/sönür). Rəfdən rəngli filtri lampanın qabağına, istilik ekranını lampa ilə stəkan arasına, qaşığı stəkana sürükləyin. Termostatın dəstəyini fırladın. Şərait dəyişəndən sonra bitkiyə bir neçə saniyə verin, sonra 1 dəqiqə qabarcıqları sayın və jurnala yazın. Bir dəfədə yalnız bir amili dəyişin.");

        const chartL = ctx.bottom.chart({title: "Sürət işığın intensivliyindən asılı olaraq (1/d²)", x: {label: "1/d², m⁻²", min: 0}, y: {label: "qabarcıq/dəq", min: 0, max: 70},
            series: [{id: "pts", color: "#16a34a", type: "dots"}]});
        const chartT = ctx.bottom.chart({title: "Sürət temperaturdan asılı olaraq", x: {label: "T, °C", min: 0, max: 50}, y: {label: "qabarcıq/dəq", min: 0, max: 70},
            series: [{id: "pts", color: "#f97316", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "d, sm", "Filtr", "NaHCO₃, %", "T, °C", "Qabarcıq/dəq", "Amil"]});
        if (saved.rows) table.load(saved.rows);
        if (saved.ptsL) chartL.set("pts", saved.ptsL);
        fitInvAxis();
        if (saved.ptsT) chartT.set("pts", saved.ptsT);
        checkTasks();

        // Jurnal sətirləri [#, d, filtr, NaHCO₃, T, qabarcıq/dəq, amil] üzrə tapşırıqlar.
        function checkTasks() {
            const rows = table.rows();
            if (!rows.length) return;
            ctx.complete?.("count");
            if (new Set(rows.map(r => r[1])).size >= 3) ctx.complete?.("distance");
            const plain = FILTERS[0].label;
            if (rows.some(r => r[2] === plain) && rows.some(r => r[2] !== plain)) ctx.complete?.("filter");
            const Ts = [...new Set(rows.map(r => Math.round(parseFloat(String(r[4]).replace(",", ".")))).filter(Number.isFinite))];
            if (Ts.length >= 3 && Math.max(...Ts) - Math.min(...Ts) >= 10) ctx.complete?.("temperature");
            if (rows.length >= 6 && new Set(rows.map(r => r[6])).size >= 2) ctx.complete?.("conclude");
        }

        // ── əməliyyatlar ─────────────────────────────────────────────────────
        function fitInvAxis() {
            const mx = Math.max(10, ...chartL.data().pts.map(p => p[0])) * 1.15;
            chartL.axes({max: [10, 20, 50, 100, 200, 300, 450].find(v => v >= mx) || 450});
        }
        function syncControls() {
            dSlider.set(Math.round(st.d)); lampToggle.set(st.lampOn); filterChips.set(st.filter);
            tSlider.set(st.Tset); shieldToggle.set(st.shield);
            filterItems.forEach(it => { it.hidden = it.filterId === st.filter; if (!it.hidden && stage.dragging !== it) { it.x = it.home.x; it.y = it.home.y; } });
        }
        function invalidate() { if (sw.running) { sw.running = false; sw.t = 0; sw.count = 0; ctx.toast("Şərait dəyişdi — sayma dayandırıldı. Yenidən başlayın.", {kind: "warn"}); } sw.done = false; }
        function setD(v, snap = true) {
            st.d = fx.clamp(Math.round(v), minD(), 100);
            if (stage.dragging !== lamp) lamp.x = lampX();
            if (snap) dSlider.set(st.d);
            invalidate(); ctx.changed();
        }
        function setLamp(on) { st.lampOn = on; lampToggle.set(on); invalidate(); ctx.announce(on ? "Lampa yandı" : "Lampa söndü"); ctx.changed(); }
        function setFilter(v) {
            st.filter = v; syncControls(); invalidate();
            const f = filterInfo();
            if (v !== "none") ctx.toast(`${f.label} filtr: yalnız ${f.band} keçir.`, {kind: "ok"});
            ctx.changed();
        }
        function setTset(v) { st.Tset = fx.clamp(v, 5, 45); tSlider.set(st.Tset); invalidate(); }
        function setShield(on) {
            st.shield = on; shieldToggle.set(on);
            if (on) { shieldObj.x = shieldPos.x; shieldObj.y = shieldPos.y; if (st.d < 8) setD(8); }
            else if (stage.dragging !== shieldObj) stage.returnHome(shieldObj);
            invalidate(); ctx.changed();
        }
        function addSpoon() {
            if (st.spoons >= MAX_SPOONS) { ctx.toast("Su NaHCO₃ ilə doymuşdur — daha çox əlavə etmək CO₂-ni artırmır. «Suyu dəyiş» ilə təmizə başlayın.", {kind: "warn"}); return; }
            st.spoons++;
            particles.emit({x: BEAKER.x, y: BEAKER.y - BEAKER.h + 10, count: 26, kind: "dot", color: "#ffffff", size: 1.6, spread: 2.6, speed: 30,
                vy: 40, gravity: 60, drag: 2.5, life: 2.2, jitter: 40, floor: BEAKER.y - 6});
            invalidate();
            ctx.toast(`NaHCO₃ əlavə olundu: ${fmt(st.spoons * 0.2, 1)} % — suda CO₂ (HCO₃⁻) artdı.`, {kind: "ok"});
            ctx.changed();
        }
        function changeWater() { st.spoons = 0; invalidate(); ctx.toast("Stəkana təzə su töküldü — NaHCO₃ yoxdur.", {kind: "ok"}); ctx.changed(); }
        function emptyTube(ask) {
            const run = () => { st.gas = 0; ctx.toast("Probirka yenidən su ilə dolduruldu.", {kind: "ok"}); ctx.changed(); };
            if (ask) ctx.toast(`Probirkada ${fmt(st.gas, 2)} ml O₂ var.`, {action: {label: "Boşalt", onClick: run}});
            else run();
        }
        function leafToDish(id) {
            const o = leafObjs.find(l => l.leafId === id);
            stage.tween(o, {x: 1130 + (id === "light" ? -10 : 12), y: BENCH - 14}, 0.5).then(() => iodineTest(id));
        }
        function startCount() {
            if (stage.paused) { ctx.toast("Təcrübə fasilədədir — davam etdirin.", {kind: "warn"}); return; }
            Object.assign(sw, {running: true, t: 0, count: 0, done: false});
            countBtn.setLabel("Dayandır");
            ctx.hint("Sayılır… 1 dəqiqə (sürəti «2×» ilə artıra bilərsiniz).");
        }
        function stopCount(cancel) {
            sw.running = false; countBtn.setLabel("Saymağa başla (1 dəq)"); ctx.hint("");
            if (cancel) { sw.t = 0; sw.count = 0; sw.done = false; return; }
            sw.done = true;
            ctx.toast(`1 dəqiqədə ${sw.count} qabarcıq. «Jurnala yaz» düyməsini basın.`, {kind: "ok", action: {label: "Jurnala yaz", onClick: record}});
            ctx.announce(`${sw.count} qabarcıq bir dəqiqədə`);
        }
        function record() {
            if (!sw.done) { ctx.toast("Əvvəlcə 1 dəqiqə ərzində qabarcıqları sayın («Saymağa başla»).", {kind: "warn"}); return; }
            const m = model(), inv = 10000 / st.d ** 2;
            table.add([table.rows().length + 1, fmt(st.d, 0), filterInfo().label, fmt(st.spoons * 0.2, 1),
                fmt(st.Tw, 1), String(sw.count), FACTOR_NAMES[m.limiting]]);
            chartL.add("pts", Math.round(inv * 10) / 10, sw.count);
            fitInvAxis();
            chartT.add("pts", Math.round(st.Tw * 10) / 10, sw.count);
            sw.done = false;
            checkTasks();
            ctx.announce("Ölçmə jurnala yazıldı");
            ctx.changed();
        }

        // ── simulyasiya ──────────────────────────────────────────────────────
        function emitBubble() {
            if (sw.running) sw.count++;
            const full = st.gas >= GAS_MAX;
            particles.emit({x: FUNNEL.x + Math.sin(stage.time) * 1.5, y: CUT_Y - 4, kind: "bubble", size: fx.rand(2.2, 3.4), vy: -42, speed: 6, spread: 0.4,
                wobble: 4, life: 12, left: FUNNEL.x - 5, right: FUNNEL.x + 5,
                ceil: () => gasY() + 3, onPop: full ? null : () => { st.gas = Math.min(GAS_MAX, st.gas + BUBBLE_ML); }});
        }
        stage.on("update", dt => {
            if (!dt) return;
            const teq = st.Tset + lampHeat();
            st.Tw += (teq - st.Tw) * (1 - Math.exp(-dt / 12));
            const m = model();
            st.rate += (m.net - st.rate) * (1 - Math.exp(-dt / 4));
            if (st.rate > 0.05) {
                acc += (st.rate / 60) * dt;
                while (acc >= nextAt) { acc -= nextAt; nextAt = fx.rand(0.75, 1.25); emitBubble(); }
                st.o2 += (st.rate / 60) * dt * BUBBLE_ML;
            }
            if (sw.running) { sw.t += dt; if (sw.t >= 60) { sw.t = 60; stopCount(false); } }
        });
        stage.on("overlay", () => {
            const m = model();
            read.set("d", st.d); read.set("inv", 10000 / st.d ** 2); read.set("T", st.Tw); read.set("c", st.spoons * 0.2);
            read.set("sw", sw.t); read.set("n", sw.count); read.set("gas", st.gas);
            const text = m.net <= 0.05 && !st.lampOn ? "Məhdudlaşdırıcı amil: işıq (lampa sönüb — O₂ ayrılmır)"
                : `Məhdudlaşdırıcı amil: ${FACTOR_NAMES[m.limiting]}`;
            if (text !== limitPrev) { limitNote.set(text); limitPrev = text; }
        });

        if (!ctx.saved) ctx.hint("Lampanı xətkeş boyunca sürüşdürün, sonra saniyəölçənə toxunub 1 dəqiqə qabarcıqları sayın.");
        return {
            save: () => ({
                d: st.d, lampOn: st.lampOn, filter: st.filter, spoons: st.spoons, Tset: st.Tset, Tw: Math.round(st.Tw * 10) / 10,
                shield: st.shield, gas: Math.round(st.gas * 1000) / 1000, o2: Math.round(st.o2 * 1000) / 1000, rate: Math.round(st.rate * 10) / 10,
                leaves: {light: {tested: !!leaves.light.tested, starch: !!leaves.light.starch}, dark: {tested: !!leaves.dark.tested, starch: false}},
                rows: table.rows(), ptsL: chartL.data().pts, ptsT: chartT.data().pts,
            }),
            reset() {
                Object.assign(st, DEFAULTS, {rate: 0});
                st.rate = model().net;
                Object.assign(sw, {running: false, t: 0, count: 0, done: false});
                countBtn.setLabel("Saymağa başla (1 dəq)");
                leaves.light = {id: "light"}; leaves.dark = {id: "dark"};
                leafObjs.forEach(o => stage.returnHome(o));
                shieldObj.x = shieldHome.x; shieldObj.y = shieldHome.y;
                lamp.x = lampX(); particles.clear(); syncControls();
                table.clear(); chartL.clear(); chartT.clear();
                ctx.hint(""); ctx.changed();
            },
            destroy() {},
        };
    },
};
