// Fizika · Rəqqasın periodu. Kürəni əllə çəkib buraxın (bucaq + ip uzunluğu birlikdə),
// rəfdən başqa kütləni qarmağa sürükləyin, fotoqapını ən aşağı nöqtəyə qoyun, planeti dəyişin.
// Hərəkət tənliyi: θ'' = −(g/L)·sinθ − (b/m)·θ'  (RK4, kiçik addımlar).
import {createFeel} from "./pendulum_feel.js";

const PIVOT = {x: 560, y: 92};
const S = 210;               // piksel / metr
const BENCH = 560;
const PLANETS = [
    {value: "earth", label: "Yer", g: 9.81, sky: "#cfe6f7"},
    {value: "moon", label: "Ay", g: 1.62, sky: "#2a2f3d"},
    {value: "mars", label: "Mars", g: 3.71, sky: "#e9b48f"},
    {value: "jupiter", label: "Yupiter", g: 24.79, sky: "#e8d2a6"},
];
const MASSES = [
    {id: "m50", m: 0.05, label: "50 q", r: 13, color: "#c8a27a", name: "taxta"},
    {id: "m100", m: 0.1, label: "100 q", r: 15, color: "#b8c4cf", name: "alüminium"},
    {id: "m200", m: 0.2, label: "200 q", r: 17, color: "#d4a648", name: "mis"},
    {id: "m500", m: 0.5, label: "500 q", r: 21, color: "#6b7785", name: "polad"},
];
const DEG = Math.PI / 180;

export default {
    id: "pendulum",
    title: "Rəqqasın periodu",
    goal: "Periodun ipin uzunluğundan, kütlədən, bucaqdan və cazibə sürətlənməsindən necə asılı olduğunu ölçün.",
    tasks: [
        {id: "swing", text: "Kürəni kənara çəkib buraxın — rəqqas yellənsin"},
        {id: "gate", text: "Fotoqapını rəqqasın ən aşağı nöqtəsinə qoyun"},
        {id: "lengths", text: "Ən azı 3 fərqli ip uzunluğunda periodu jurnala yazın"},
        {id: "mass", text: "Eyni uzunluqda 2 fərqli kütlə ilə ölçüb periodun kütlədən asılı olmadığını yoxlayın"},
        {id: "planet", text: "Başqa planetdə (Ay, Mars və ya Yupiter) periodu ölçün"},
        {id: "conclude", text: "Uzunluqları ən azı 1 m fərqlənən 6 ölçmə toplayıb T ~ √L asılılığını təsdiqləyin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const {draw, fx} = kit;
        const st = {
            L: 1.0, theta: 20 * DEG, omega: 0, theta0: 20 * DEG, mass: "m200", planet: "earth", damping: 0.02,
            holding: false, gate: false, trail: true, vectors: false, t: 0,
            lastCross: null, periods: [], logged: false,
        };
        const saved = ctx.saved || {};
        for (const k of ["L", "theta0", "mass", "planet", "damping", "gate", "trail", "vectors"]) if (saved[k] !== undefined) st[k] = saved[k];
        st.L = fx.clamp(Number(st.L) || 1, 0.1, 2.1);
        st.theta = 0;
        const trail = [];
        const thetaSeries = [];
        const planet = () => PLANETS.find(p => p.value === st.planet) || PLANETS[0];
        const massInfo = () => MASSES.find(m => m.id === st.mass) || MASSES[2];
        const bobPos = () => ({x: PIVOT.x + Math.sin(st.theta) * st.L * S, y: PIVOT.y + Math.cos(st.theta) * st.L * S});
        const theory = () => 2 * Math.PI * Math.sqrt(st.L / planet().g);
        const theoryLarge = () => theory() * (1 + st.theta0 ** 2 / 16 + 11 * st.theta0 ** 4 / 3072);

        // ── səhnə: fon, ştativ, energiya lövhəsi ───────────────────────────
        stage.on("background", g => {
            draw.room(g, stage.W, stage.H, {benchY: BENCH, shelf: {x: 24, w: 310}, tint: st.planet === "moon" ? "#dde3ec" : "#e9f0f4"});
            g.fillStyle = planet().sky; g.globalAlpha = 0.55; g.fillRect(stage.W - 250, 50, 190, 200); g.globalAlpha = 1;
            draw.tag(g, `${planet().label}: g = ${planet().g.toFixed(2).replace(".", ",")} m/s²`, stage.W - 155, 272, {size: 13});
            // ştativ
            draw.shadow(g, 380, BENCH + 4, 200);
            g.fillStyle = "#3b4652"; draw.roundRect(g, 300, BENCH - 16, 170, 18, 6); g.fill();
            const rod = g.createLinearGradient(372, 0, 390, 0);
            rod.addColorStop(0, "#8b98a6"); rod.addColorStop(0.5, "#e2e8f0"); rod.addColorStop(1, "#7b8794");
            g.fillStyle = rod; g.fillRect(372, 70, 16, BENCH - 86);
            g.fillStyle = rod; g.fillRect(380, PIVOT.y - 8, PIVOT.x - 372, 12);
            g.fillStyle = "#334155"; draw.roundRect(g, 362, PIVOT.y - 16, 36, 28, 5); g.fill();
            // bucaqölçən
            g.save(); g.translate(PIVOT.x, PIVOT.y);
            g.strokeStyle = "rgba(51,65,85,.35)"; g.lineWidth = 1;
            g.beginPath(); g.arc(0, 0, 70, Math.PI * 0.25, Math.PI * 0.75); g.stroke();
            for (let a = -45; a <= 45; a += 5) {
                const r1 = a % 15 === 0 ? 58 : 64, ang = Math.PI / 2 - a * DEG;
                g.beginPath(); g.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1); g.lineTo(Math.cos(ang) * 70, Math.sin(ang) * 70); g.stroke();
            }
            g.setLineDash([4, 6]); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, st.L * S + 30); g.stroke(); g.setLineDash([]);
            g.restore();
            energyBoard(g);
        });

        function energyBoard(g) {
            const x = 900, y = 318, w = 250, h = 222;
            g.fillStyle = "rgba(255,255,255,.92)"; draw.roundRect(g, x, y, w, h, 12); g.fill();
            g.strokeStyle = "rgba(15,23,42,.12)"; g.stroke();
            g.font = draw.font(13, 800); g.fillStyle = "#0f172a"; g.textAlign = "left"; g.fillText("Enerji", x + 14, y + 22);
            const m = massInfo().m, gg = planet().g;
            const v = Math.abs(st.omega) * st.L;
            const ek = 0.5 * m * v * v, ep = m * gg * st.L * (1 - Math.cos(st.theta));
            const e0 = m * gg * st.L * (1 - Math.cos(Math.max(Math.abs(st.theta0), 0.02)));
            const max = Math.max(e0, ek + ep, 1e-6);
            [["Kinetik", ek, "#2563eb"], ["Potensial", ep, "#16a34a"], ["Cəmi", ek + ep, "#7c3aed"]].forEach(([n, val, c], i) => {
                const bx = x + 26 + i * 76, bh = 140 * Math.min(1, val / max);
                g.fillStyle = "#eef2f7"; g.fillRect(bx, y + 40, 44, 140);
                g.fillStyle = c; g.fillRect(bx, y + 180 - bh, 44, bh);
                g.font = draw.font(11, 700); g.fillStyle = "#334155"; g.textAlign = "center";
                g.fillText(n, bx + 22, y + 198); g.fillText(`${(val * 1000).toFixed(0)} mC`, bx + 22, y + 214);
            });
        }

        // ── kürə (ip + çəki) ───────────────────────────────────────────────
        const bob = stage.add({
            z: 20,
            hit(p) { const b = bobPos(); return Math.hypot(p.x - b.x, p.y - b.y) < massInfo().r + 14; },
            cursor: "grab",
            onPointerDown() {
                st.holding = true; st.omega = 0; trail.length = 0; feel.grabbed();
                ctx.hint("Buraxın — rəqqas yellənəcək. İpi uzatmaq/qısaltmaq üçün kürəni uzağa/yaxına çəkin.");
                return {
                    move(p) {
                        const dx = p.x - PIVOT.x, dy = Math.max(10, p.y - PIVOT.y);
                        st.L = fx.clamp(Math.round((Math.hypot(dx, dy) / S) * 20) / 20, 0.1, 2.1);
                        st.theta = fx.clamp(Math.atan2(dx, dy), -80 * DEG, 80 * DEG);
                        st.theta0 = st.theta;
                        syncControls();
                    },
                    up() { release(); feel.released(st.theta0); ctx.complete?.("swing"); },
                };
            },
            draw(g, s, {hovered}) {
                const b = bobPos(), mi = massInfo();
                if (st.trail && trail.length > 2) {
                    g.lineCap = "round";
                    for (let i = 1; i < trail.length; i++) {
                        g.strokeStyle = `rgba(37,99,235,${(i / trail.length) * 0.45})`; g.lineWidth = 3;
                        g.beginPath(); g.moveTo(trail[i - 1].x, trail[i - 1].y); g.lineTo(trail[i].x, trail[i].y); g.stroke();
                    }
                }
                g.strokeStyle = "#475569"; g.lineWidth = 1.6;
                g.beginPath(); g.moveTo(PIVOT.x, PIVOT.y); g.lineTo(b.x, b.y); g.stroke();
                g.fillStyle = "#1e293b"; g.beginPath(); g.arc(PIVOT.x, PIVOT.y, 5, 0, 6.283); g.fill();
                draw.shadow(g, b.x, BENCH + 4, mi.r * 3, 0.18 * (1 - (BENCH - b.y) / 600));
                const grad = g.createRadialGradient(b.x - mi.r * 0.4, b.y - mi.r * 0.4, 2, b.x, b.y, mi.r);
                grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.35, mi.color); grad.addColorStop(1, fx.mix(mi.color, "#000000", 0.45));
                g.fillStyle = grad; g.beginPath(); g.arc(b.x, b.y, mi.r, 0, 6.283); g.fill();
                if (hovered || st.holding) draw.grabHalo(g, b.x, b.y, mi.r + 9, st.holding);
                if (st.vectors && !st.holding) {
                    const v = st.omega * st.L * S * 0.35;
                    draw.arrow(g, b.x, b.y, b.x + Math.cos(st.theta) * v, b.y - Math.sin(st.theta) * v, "#dc2626", 3);
                }
                if (st.holding) {
                    draw.tag(g, `L = ${st.L.toFixed(2).replace(".", ",")} m   θ = ${(st.theta / DEG).toFixed(0)}°`, b.x, b.y - mi.r - 26, {bg: "#1d4ed8", color: "#fff"});
                }
            },
        });

        // ── rəfdəki çəkilər ────────────────────────────────────────────────
        const shelfItems = MASSES.map((mi, i) => stage.add({
            id: mi.id, x: 70 + i * 74, y: 128, w: mi.r * 2 + 14, h: mi.r * 2 + 30, z: 30, draggable: true, mass: mi,
            hidden: mi.id === st.mass,
            draw(g, s, {hovered, dragging}) {
                const r = mi.r * (dragging ? 1.12 : 1);
                const cy = this.y - mi.r - 4;
                g.strokeStyle = "#64748b"; g.lineWidth = 2; g.beginPath(); g.arc(this.x, cy - r - 4, 5, Math.PI, 0); g.stroke();
                const grad = g.createRadialGradient(this.x - r * 0.4, cy - r * 0.4, 2, this.x, cy, r);
                grad.addColorStop(0, "#fff"); grad.addColorStop(0.35, mi.color); grad.addColorStop(1, fx.mix(mi.color, "#000000", 0.45));
                g.fillStyle = grad; g.beginPath(); g.arc(this.x, cy, r, 0, 6.283); g.fill();
                if (hovered && !dragging) draw.grabHalo(g, this.x, cy, r + 7, false);
                if (!dragging) draw.tag(g, mi.label, this.x, this.y + 22, {size: 11});
            },
        }));
        stage.zone({
            get x() { return bobPos().x - 60; }, get y() { return bobPos().y - 60; }, w: 120, h: 120, label: "Qarmağa as",
            accepts: o => !!o.mass,
            onDrop(o) { setMass(o.mass.id); return false; },
        });

        // ── fotoqapı ──────────────────────────────────────────────────────
        const gateHome = {x: 210, y: BENCH};
        let gateFlash = 0;
        const gate = stage.add({
            x: gateHome.x, y: gateHome.y, w: 90, h: 120, z: 25, draggable: true, gateDevice: true, home: {...gateHome},
            onGrab() { st.gate = false; },
            onDrop() { return false; },
            update(dt) {
                if (st.gate && !stage.dragging) { this.x = PIVOT.x; this.y = PIVOT.y + st.L * S + 46; }
                gateFlash = Math.max(0, gateFlash - dt * 3);
            },
            draw(g, s, {hovered}) {
                const {x, y} = this;
                if (!st.gate) draw.shadow(g, x, y + 2, 110);
                g.fillStyle = "#1f2937";
                draw.roundRect(g, x - 44, y - 16, 88, 16, 4); g.fill();
                g.fillRect(x - 44, y - 92, 12, 80); g.fillRect(x + 32, y - 92, 12, 80);
                g.strokeStyle = gateFlash > 0 ? `rgba(239,68,68,${0.5 + gateFlash})` : "rgba(239,68,68,.35)";
                g.lineWidth = 2; g.setLineDash([3, 4]);
                g.beginPath(); g.moveTo(x - 32, y - 60); g.lineTo(x + 32, y - 60); g.stroke(); g.setLineDash([]);
                const last = st.periods.at(-1);
                draw.lcd(g, x - 52, y - 4 + (st.gate ? 10 : 6), 104, 26, last ? `${last.toFixed(3)} s` : "--.--- s", {title: "Fotoqapı"});
                if (hovered && !st.gate) draw.grabHalo(g, x, y - 50, 62, false);
            },
        });
        stage.zone({
            get x() { return PIVOT.x - 80; }, get y() { return PIVOT.y + st.L * S - 40; }, w: 160, h: 150, label: "Ən aşağı nöqtə",
            accepts: o => !!o.gateDevice,
            onDrop() { st.gate = true; st.periods = []; feel.gatePlaced(); ctx.complete?.("gate"); ctx.toast("Fotoqapı quraşdırıldı — hər tam rəqsin vaxtını ölçür.", {kind: "ok"}); return true; },
        });

        const feel = createFeel(ctx, st, {bobPos, massInfo, gate});    // səs, kürənin izləri, tutma halqaları

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "T", label: "Period (fotoqapı)", unit: "s", digits: 3, color: "#7c3aed"},
            {id: "Tt", label: "Period (nəzəri)", unit: "s", digits: 3, color: "#2563eb"},
            {id: "th", label: "Bucaq θ", unit: "°", digits: 1},
            {id: "v", label: "Sürət", unit: "m/s", digits: 2},
        ]);
        const setup = ctx.side.section("Qurğu");
        const lenSlider = setup.slider({label: "İpin uzunluğu", min: 0.1, max: 2.1, step: 0.05, value: st.L, unit: "m", digits: 2,
            onInput: v => { st.L = v; restartFromRest(); }, onChange: () => ctx.changed()});
        const angSlider = setup.slider({label: "Başlanğıc bucaq", min: 2, max: 80, step: 1, value: Math.round(Math.abs(st.theta0) / DEG), unit: "°", digits: 0,
            onInput: v => { st.theta0 = v * DEG; restartFromRest(); }, onChange: () => ctx.changed()});
        const planetChips = setup.chips({label: "Planet", options: PLANETS.map(p => ({value: p.value, label: p.label})), value: st.planet,
            onChange: v => { st.planet = v; st.periods = []; st.logged = false; ctx.changed(); updateTheoryCurve(); }});
        const massChips = setup.chips({label: "Kürənin kütləsi", options: MASSES.map(m => ({value: m.id, label: m.label})), value: st.mass,
            onChange: v => setMass(v)});
        const dampSlider = setup.slider({label: "Hava müqaviməti", min: 0, max: 0.3, step: 0.01, value: st.damping, unit: "kq/s", digits: 2,
            onInput: v => { st.damping = v; }, onChange: () => ctx.changed()});
        const view = ctx.side.section("Görünüş və alətlər");
        view.toggle({label: "Hərəkət izi", value: st.trail, onChange: v => { st.trail = v; trail.length = 0; ctx.changed(); }});
        view.toggle({label: "Sürət vektoru", value: st.vectors, onChange: v => { st.vectors = v; ctx.changed(); }});
        const tools = view.row();
        tools.button({label: "Fotoqapını qoy", onClick: () => { st.gate = !st.gate; st.periods = []; if (!st.gate) stage.returnHome(gate); else { feel.gatePlaced(); ctx.complete?.("gate"); } ctx.changed(); }});
        tools.button({label: "Jurnala yaz", kind: "primary", onClick: () => logRow(true)});
        ctx.side.section("Necə işləyir").note("Kürəni siçanla tutub kənara çəkin və buraxın. Rəfdən başqa kürəni qarmağa sürükləyin. Fotoqapını masadan götürüb rəqqasın ən aşağı nöqtəsinə qoyun — o, hər tam rəqsin vaxtını ölçəcək.");

        const chartTheta = ctx.bottom.chart({title: "Bucaq zamandan asılı olaraq θ(t)", x: {label: "t, s"}, y: {label: "θ, °", min: -90, max: 90},
            series: [{id: "theta", color: "#2563eb"}]});
        const chartTL = ctx.bottom.chart({title: "Period ipin uzunluğundan asılı olaraq T(L)", x: {label: "L, m", min: 0, max: 2.2}, y: {label: "T, s", min: 0},
            series: [{id: "theory", color: "#94a3b8"}, {id: "measured", color: "#7c3aed", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Planet", "L, m", "m, q", "θ₀, °", "T ölç., s", "T nəz., s"]});
        if (saved.rows) table.load(saved.rows);
        if (saved.points) chartTL.set("measured", saved.points);
        updateTheoryCurve();
        checkTasks();

        // Tapşırıqlar jurnal sətirlərindən yoxlanır: [#, planet, L, m, θ₀, T ölç., T nəz.]
        function checkTasks() {
            const rows = table.rows(), num = s => parseFloat(String(s).replace(",", "."));
            if (!rows.length) return;
            const Ls = new Set(rows.map(r => r[2]));
            if (Ls.size >= 3) ctx.complete?.("lengths");
            const byKey = new Map();
            for (const r of rows) { const k = r[1] + "|" + r[2]; byKey.set(k, (byKey.get(k) || new Set()).add(r[3])); }
            if ([...byKey.values()].some(ms => ms.size >= 2)) ctx.complete?.("mass");
            if (rows.some(r => r[1] !== PLANETS[0].label)) ctx.complete?.("planet");
            const Lv = rows.map(r => num(r[2])).filter(Number.isFinite);
            if (rows.length >= 6 && Ls.size >= 3 && Math.max(...Lv) - Math.min(...Lv) >= 0.999) ctx.complete?.("conclude");
        }
        function updateTheoryCurve() {
            const gg = planet().g, pts = [];
            for (let L = 0.05; L <= 2.2; L += 0.05) pts.push([L, 2 * Math.PI * Math.sqrt(L / gg)]);
            chartTL.set("theory", pts);
        }
        function syncControls() {
            lenSlider.set(st.L);
            angSlider.set(Math.round(Math.abs(st.theta0) / DEG));
        }
        let prevMass = st.mass;
        function setMass(id) {
            st.mass = id;
            shelfItems.forEach(it => { it.hidden = it.mass.id === id; if (!it.hidden) { it.x = it.home.x; it.y = it.home.y; } });
            massChips.set(id);
            if (st.mass !== prevMass) { prevMass = st.mass; feel.massChanged(); }
            st.logged = false;
            ctx.changed();
        }
        function restartFromRest() {
            st.theta = st.theta0; st.omega = 0; st.periods = []; st.lastCross = null; st.logged = false; trail.length = 0;
        }
        function release() {
            st.holding = false; st.omega = 0; st.periods = []; st.lastCross = null; st.logged = false; st.t = 0;
            thetaSeries.length = 0; chartTheta.clear();
            ctx.hint("");
            ctx.changed();
        }
        function logRow(manual) {
            const T = st.periods.length ? st.periods.at(-1) : null;
            if (!T) {
                if (manual) ctx.toast("Əvvəlcə fotoqapını ən aşağı nöqtəyə qoyun və rəqqası buraxın.", {kind: "warn"});
                return;
            }
            const n = table.rows().length + 1;
            table.add([n, planet().label, kit.fmt(st.L, 2), Math.round(massInfo().m * 1000), Math.round(Math.abs(st.theta0) / DEG), kit.fmt(T, 3), kit.fmt(theoryLarge(), 3)]);
            chartTL.add("measured", st.L, T);
            st.logged = true;
            checkTasks();
            ctx.announce(`Period ${T.toFixed(2)} saniyə`);
            ctx.changed();
        }

        // ── fizika ────────────────────────────────────────────────────────
        function accel(th, om) {
            return -(planet().g / st.L) * Math.sin(th) - (st.damping / massInfo().m) * om;
        }
        stage.on("update", dt => {
            if (st.holding || dt === 0) return;
            const steps = Math.max(1, Math.ceil(dt / 0.002));
            const h = dt / steps;
            for (let i = 0; i < steps; i++) {
                const prev = st.theta;
                const k1t = st.omega, k1o = accel(st.theta, st.omega);
                const k2t = st.omega + h / 2 * k1o, k2o = accel(st.theta + h / 2 * k1t, st.omega + h / 2 * k1o);
                const k3t = st.omega + h / 2 * k2o, k3o = accel(st.theta + h / 2 * k2t, st.omega + h / 2 * k2o);
                const k4t = st.omega + h * k3o, k4o = accel(st.theta + h * k3t, st.omega + h * k3o);
                st.theta += h / 6 * (k1t + 2 * k2t + 2 * k3t + k4t);
                st.omega += h / 6 * (k1o + 2 * k2o + 2 * k3o + k4o);
                st.t += h;
                if (prev < 0 && st.theta >= 0) {
                    const tc = st.t - h * (st.theta / (st.theta - prev));
                    if (st.gate) gateFlash = 1;
                    if (st.lastCross != null && st.gate) { st.periods.push(tc - st.lastCross); if (st.periods.length > 20) st.periods.shift(); feel.period(); }
                    st.lastCross = tc;
                    if (st.gate && st.periods.length >= 2 && !st.logged) logRow(false);
                }
                if (prev > 0 && st.theta <= 0 && st.gate) gateFlash = 1;
                if (prev !== 0 && prev * st.theta <= 0) feel.cross(Math.abs(st.omega) * st.L);
            }
            const b = bobPos();
            if (st.trail) { trail.push(b); if (trail.length > 90) trail.shift(); }
            thetaSeries.push([st.t, st.theta / DEG]);
            if (thetaSeries.length % 3 === 0) {
                const recent = thetaSeries.filter(p => p[0] > st.t - 12);
                thetaSeries.splice(0, thetaSeries.length - recent.length);
                chartTheta.axes({min: Math.max(0, st.t - 12), max: Math.max(12, st.t)});
                chartTheta.set("theta", recent.filter((_, i) => i % 2 === 0));
            }
        });
        stage.on("overlay", () => {
            read.set("T", st.periods.length ? st.periods.at(-1) : "—");
            read.set("Tt", theoryLarge());
            read.set("th", st.theta / DEG);
            read.set("v", Math.abs(st.omega) * st.L);
        });

        if (!ctx.saved) ctx.hint("Kürəni tutub kənara çəkin, sonra buraxın.");
        return {
            save: () => ({
                L: st.L, theta0: st.theta0, mass: st.mass, planet: st.planet, damping: st.damping, gate: st.gate,
                trail: st.trail, vectors: st.vectors, rows: table.rows(), points: chartTL.data().measured,
            }),
            reset() {
                Object.assign(st, {L: 1, theta0: 20 * DEG, planet: "earth", damping: 0.02, gate: false});
                setMass("m200"); planetChips.set("earth"); dampSlider.set(0.02); syncControls();
                stage.returnHome(gate); table.clear(); chartTL.clear("measured"); updateTheoryCurve();
                restartFromRest(); release(); feel.reset();
            },
            destroy() { feel.destroy(); },
        };
    },
};
