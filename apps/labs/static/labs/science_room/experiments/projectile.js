// Fizika · Atılan cismin hərəkəti. Yaylı topun lüləsini tutub bucağı seçin, qırmızı yay dəstəyini
// geri çəkin (başlanğıc sürət), platformanı qaldırın (atış hündürlüyü), qutudan mərmini topa
// sürükləyin, planeti və hava müqavimətini seçin, ATƏŞ basın. Hədəfi və ruletkanı sürükləyin.
// Model (ətraflı: projectile_model.js): havasız — parabola, T, R, H analitik; havalı — kvadratik
// müqavimət F = ½ρC_dAv², RK4 (2 ms). Jurnal ölçülmüş R, H, t-ni havasız nəzəriyyə ilə tutuşdurur.
import * as M from "./projectile_model.js";
import {createScene} from "./projectile_scene.js";
import {createFeel, TARGET_SKINS} from "./projectile_feel.js";

const DEF = {angle: 45, v0: 18, h0: 0, proj: "cannonball", planet: "earth", air: false, target: 30, skin: "flag"};
const SHOW = {vectors: true, forces: false, markers: true, theory: false, grid: false};
const COLORS = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#be185d", "#4d7c0f"];
const DUST = {earth: "rgba(120,92,60,.55)", moon: "rgba(170,172,178,.7)", mars: "rgba(176,92,52,.6)", jupiter: "rgba(160,120,80,.55)"};
const num = (v, d, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export default {
    id: "projectile",
    title: "Atılan cismin hərəkəti",
    goal: "Bucaq, başlanğıc sürət, hündürlük, cazibə və hava müqavimətinin uçuş məsafəsinə, hündürlüyünə və vaxtına təsirini ölçün.",
    tasks: [
        {id: "fire", text: "Topu doldurub ilk atəşi açın — trayektoriya və uçuş məsafəsi jurnala yazılsın"},
        {id: "hit-target", text: "Bucağı və sürəti seçərək hədəfi vurun"},
        {id: "max-range", text: "Havasız, h₀ = 0 şəraitində eyni v₀ ilə 45°, 40°-dən kiçik və 50°-dən böyük bucaqlarda atıb ən böyük məsafəni verən bucağı tapın"},
        {id: "complementary", text: "Havasız şəraitdə cəmi 90° olan iki bucaqla (məs. 30° və 60°) atıb məsafələrin bərabər olduğunu göstərin"},
        {id: "drag-compare", text: "Eyni mərmi, bucaq və sürətlə hava müqaviməti olmadan və olduqda atıb məsafələri müqayisə edin"},
        {id: "angle-series", text: "Eyni şəraitdə ən azı 5 fərqli bucaqda (ən az 40° aralıqda) atıb R(θ) qrafikini qurun və nəticə çıxarın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const fmt = kit.fmt;
        const saved = ctx.saved || {};
        const st = {
            ...DEF, show: {...SHOW}, tape: {out: false, ax: 0, ay: 0, bx: 0, by: 0},
            flights: [], trails: [], shots: [], shotNo: 0, count: 0,
            recoil: 0, pullAnim: 1, freeze: false, active: null, tapeActive: null, viewCur: 40,
        };
        st.angle = num(saved.angle, DEF.angle, ...M.LIM.angle);
        st.v0 = num(saved.v0, DEF.v0, ...M.LIM.v0);
        st.h0 = num(saved.h0, DEF.h0, ...M.LIM.h0);
        st.target = num(saved.target, DEF.target, ...M.LIM.target);
        if (M.PROJECTILES.some(p => p.id === saved.proj)) st.proj = saved.proj;
        if (M.PLANETS.some(p => p.value === saved.planet)) st.planet = saved.planet;
        if (typeof saved.air === "boolean") st.air = saved.air;
        if (TARGET_SKINS.some(k => k.value === saved.skin)) st.skin = saved.skin;
        for (const k of Object.keys(SHOW)) if (typeof saved.show?.[k] === "boolean") st.show[k] = saved.show[k];
        if (saved.tape && Number.isFinite(saved.tape.ax)) {
            const t = saved.tape;
            st.tape = {out: !!t.out, ax: t.ax, ay: num(t.ay, 0, -50, 2000), bx: num(t.bx, 0, -50, 3000), by: num(t.by, 0, -50, 2000)};
        }
        if (Array.isArray(saved.shots)) st.shots = saved.shots.filter(s => s && Number.isFinite(s.R)).slice(-60);
        st.count = Number.isFinite(saved.count) ? saved.count : st.shots.length;
        st.shotNo = Number.isFinite(saved.shotNo) ? saved.shotNo : 0;
        if (Array.isArray(saved.trails)) st.trails = saved.trails.filter(t => Array.isArray(t?.pts) && t.pts.length >= 6).slice(-8).map(restoreTrail);

        const planet = () => M.planetOf(st.planet);
        const airOn = () => st.air && planet().rho > 0;
        const kpm = () => M.dragPerMass(M.projOf(st.proj), planet(), st.air);
        const fitNow = () => M.fitView(st.v0, st.h0, planet().g, st.target + M.TARGET_R + 2);
        st.viewCur = fitNow();
        const api = {planet, airOn, sync, changed: () => ctx.changed(), load, fire};
        const scene = createScene(ctx, st, api);
        const feel = createFeel(ctx, st, scene, {planet});   // səs, zərbə effektləri, hədəf növləri

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "t", label: "Vaxt t", unit: "s", digits: 2, color: "#7c3aed"},
            {id: "v", label: "Sürət |v|", unit: "m/s", digits: 2, color: "#dc2626"},
            {id: "x", label: "Məsafə x", unit: "m", digits: 2},
            {id: "y", label: "Hündürlük y", unit: "m", digits: 2},
            {id: "vx", label: "Üfüqi sürət vx", unit: "m/s", digits: 2, color: "#2563eb"},
            {id: "vy", label: "Şaquli sürət vy", unit: "m/s", digits: 2, color: "#16a34a"},
            {id: "R", label: "Son atış: məsafə R", unit: "m", digits: 2, color: "#0f172a"},
            {id: "H", label: "Son atış: maks. hündürlük", unit: "m", digits: 2, color: "#0f172a"},
            {id: "T", label: "Son atış: uçuş vaxtı", unit: "s", digits: 2, color: "#0f172a"},
            {id: "Rt", label: "Nəzəri R (havasız)", unit: "m", digits: 2, color: "#94a3b8"},
        ]);
        const gun = ctx.side.section("Top");
        const angleS = gun.slider({label: "Atış bucağı θ", min: M.LIM.angle[0], max: M.LIM.angle[1], step: 1, value: st.angle, unit: "°", digits: 0,
            onInput: v => { st.angle = v; sync(); }, onChange: () => ctx.changed()});
        const v0S = gun.slider({label: "Başlanğıc sürət v₀", min: M.LIM.v0[0], max: M.LIM.v0[1], step: 0.5, value: st.v0, unit: "m/s", digits: 1,
            onInput: v => { st.v0 = v; sync(); }, onChange: () => ctx.changed()});
        const h0S = gun.slider({label: "Atış hündürlüyü h₀", min: M.LIM.h0[0], max: M.LIM.h0[1], step: 0.5, value: st.h0, unit: "m", digits: 1,
            onInput: v => { st.h0 = v; sync(); }, onChange: () => ctx.changed()});
        const projChips = gun.chips({label: "Mərmi", options: M.PROJECTILES.map(p => ({value: p.id, label: p.label, color: p.color})), value: st.proj,
            onChange: v => load(v)});
        const projNote = gun.note("");
        const gunRow = gun.row();
        gunRow.button({label: "Atəş!", kind: "primary", onClick: () => fire()});
        gunRow.button({label: "İzləri sil", onClick: () => { st.trails = st.trails.filter(t => !t.done); ctx.changed(); }});

        const env = ctx.side.section("Mühit");
        const planetChips = env.chips({label: "Planet", options: M.PLANETS.map(p => ({value: p.value, label: p.label})), value: st.planet,
            onChange: v => { st.planet = v; sync(); ctx.changed(); }});
        const airT = env.toggle({label: "Hava müqaviməti", value: st.air, onChange: v => { st.air = v; sync(); ctx.changed(); }});
        const envNote = env.note("");

        const tools = ctx.side.section("Hədəf və ruletka");
        const targetS = tools.slider({label: "Hədəfin məsafəsi", min: M.LIM.target[0], max: 200, step: 0.5, value: st.target, unit: "m", digits: 1,
            onInput: v => { st.target = v; sync(); }, onChange: () => ctx.changed()});
        const skinChips = tools.chips({label: "Hədəf növü", options: TARGET_SKINS, value: st.skin, onChange: v => { st.skin = v; feel.skinChanged(); ctx.changed(); }});
        const tapeBtn = tools.button({label: "Ruletkanı çıxar", onClick: () => {
            if (st.tape.out) st.tape.out = false;
            else Object.assign(st.tape, {out: true, ax: 0, ay: 0, bx: st.target, by: 0});
            sync(); ctx.changed();
        }});
        const view = ctx.side.section("Görünüş");
        const toggles = {};
        [["vectors", "Sürət vektorları (v, vx, vy)"], ["forces", "Qüvvələr (mg, müqavimət)"], ["markers", "Zaman nişanları"],
            ["theory", "Nəzəri trayektoriya (havasız)"], ["grid", "Koordinat toru"]].forEach(([k, label]) => {
            toggles[k] = view.toggle({label, value: st.show[k], onChange: v => { st.show[k] = v; ctx.changed(); }});
        });
        ctx.side.section("Necə işləyir").note("Lüləni tutub fırladın — bucaq. Lülənin arxasındakı qırmızı dəstəyi geri çəkin — yay nə qədər dartılsa, v₀ o qədər böyükdür. "
            + "Platformanı yuxarı-aşağı çəkin — h₀. Qutudan mərmini topa sürükləyin. Ruletkanı qutudan çıxarıb uclarını iz nöqtələrinə qoyun (yapışır). "
            + "İzdəki nöqtələrin üstünə gətirəndə t, x, y görünür.");

        const chartR = ctx.bottom.chart({title: "Uçuş məsafəsi bucaqdan asılı olaraq R(θ) — cari v₀, h₀ və planet üçün", x: {label: "θ, °", min: 0, max: 90}, y: {label: "R, m", min: 0},
            series: [{id: "theory", color: "#94a3b8"}, {id: "measured", color: "#2563eb", type: "dots"}, {id: "air", color: "#ea580c", type: "dots"}]});
        chartR.el.append(ctx.bottom.legend([{label: "Nəzəri (havasız, cari v₀, h₀, g)", color: "#94a3b8"}, {label: "Ölçülmüş — havasız", color: "#2563eb"}, {label: "Ölçülmüş — havalı", color: "#ea580c"}]).el);
        const chartV = ctx.bottom.chart({title: "Son atış: sürət komponentləri vx(t) və vy(t)", x: {label: "t, s", min: 0}, y: {label: "v, m/s"},
            series: [{id: "vx", color: "#2563eb"}, {id: "vy", color: "#16a34a"}]});
        chartV.el.append(ctx.bottom.legend([{label: "vx — üfüqi", color: "#2563eb"}, {label: "vy — şaquli", color: "#16a34a"}]).el);
        const table = ctx.bottom.table({columns: ["#", "Mərmi", "Planet", "Hava", "θ, °", "v₀, m/s", "h₀, m", "R ölç., m", "R nəz., m",
            "H ölç., m", "H nəz., m", "t ölç., s", "t nəz., s", "Hədəf"]});
        table.el.style.gridColumn = "1 / -1";
        if (Array.isArray(saved.rows)) table.load(saved.rows);
        if (saved.vdata) chartV.load(saved.vdata);

        // ── köməkçilər ────────────────────────────────────────────────────
        function marksFrom(at, T) {
            const step = M.markerStep(T), out = [];
            for (let t = step; t < T - 1e-6; t += step) { const p = at(t); out.push({t, x: p.x, y: p.y}); }
            return out;
        }
        function restoreTrail(t) {
            const pts = t.pts.map(Number);
            const T = num(t.T, pts[pts.length - 3], 0, 1e4);
            return {color: String(t.color || COLORS[0]), proj: M.projOf(t.proj).id, air: !!t.air, pts, R: num(t.R, 0, -1e4, 1e4), H: num(t.H, 0, 0, 1e4), T,
                apexX: num(t.apexX, 0, -1e4, 1e4), apexT: num(t.apexT, 0, 0, 1e4), miss: Number.isFinite(t.miss) ? t.miss : null,
                marks: marksFrom(tt => M.trailAt(pts, tt), T), t: T, done: true};
        }
        function packTrail(t) {
            const m = t.pts.length / 3, stride = Math.max(1, Math.ceil(m / 200)), pts = [];
            for (let i = 0; i < m; i += stride) pts.push(+t.pts[3 * i].toFixed(3), +t.pts[3 * i + 1].toFixed(3), +t.pts[3 * i + 2].toFixed(3));
            if ((m - 1) % stride) pts.push(+t.pts[3 * m - 3].toFixed(3), +t.pts[3 * m - 2].toFixed(3), +t.pts[3 * m - 1].toFixed(3));
            return {color: t.color, proj: t.proj, air: t.air, pts, R: t.R, H: t.H, T: t.T, apexX: t.apexX, apexT: t.apexT, miss: t.miss};
        }
        function updateTheory() {
            const g = planet().g, pts = [];
            for (let a = 0; a <= 90; a += 2) pts.push([a, M.theory(a, st.v0, st.h0, g).R]);
            chartR.set("theory", pts);
            chartR.guides([{x: M.bestAngle(st.v0, st.h0, g), color: "#94a3b8"}]);
            const now = {planet: st.planet, v0: st.v0, h0: st.h0}, mine = st.shots.filter(o => same(o, now));
            chartR.set("measured", mine.filter(o => !o.air).map(o => [o.angle, o.R]));
            chartR.set("air", mine.filter(o => o.air && o.proj === st.proj).map(o => [o.angle, o.R]));
        }
        function sync() {
            angleS.set(st.angle); v0S.set(st.v0); h0S.set(st.h0);
            const pl = planet(), maxT = Math.min(M.LIM.target[1], Math.ceil(M.maxRangeNoDrag(M.LIM.v0[1], M.LIM.h0[1], pl.g) / 10) * 10);
            targetS.input.max = maxT; st.target = Math.min(st.target, maxT); targetS.set(st.target);
            planetChips.set(st.planet); projChips.set(st.proj); airT.set(st.air);
            tapeBtn.setLabel(st.tape.out ? "Ruletkanı yığ" : "Ruletkanı çıxar");
            const pr = M.projOf(st.proj);
            projNote.set(`${pr.label}: kütlə m = ${M.dec(pr.m)} kq, diametr d = ${M.dec(pr.d)} m, müqavimət əmsalı C = ${M.dec(pr.cd)}`);
            envNote.set(pl.rho === 0
                ? `${pl.label}: g = ${fmt(pl.g, 2)} m/s², atmosfer yoxdur — hava müqaviməti sıfırdır.`
                : `${pl.label}: g = ${fmt(pl.g, 2)} m/s², havanın sıxlığı ρ = ${fmt(pl.rho, 3)} kq/m³.${st.air ? ` Müqavimət/kütlə k/m = ${fmt(kpm(), 4)} 1/m.` : ""}`);
            updateTheory();
            scene.syncItems();
        }
        function load(id) {
            if (st.proj === id) return;
            st.proj = id;
            sync();
            const m = scene.muzzle();
            scene.particles.emit({x: m.x, y: m.y, count: 8, kind: "dot", angle: -m.a, spread: 1.4, speed: 50, life: 0.5, size: 2.5, color: "#94a3b8", gravity: 120});
            ctx.announce(`${M.projOf(id).label} topa dolduruldu`);
            ctx.changed();
        }

        // ── atəş və yerə düşmə ───────────────────────────────────────────
        function fire() {
            if (st.flights.length >= 4) { ctx.toast("Eyni anda ən çox 4 mərmi uça bilər — birinin düşməsini gözləyin.", {kind: "warn"}); return; }
            if (st.h0 === 0 && st.angle < 0) { ctx.toast("Lülə yerə baxır — bucağı artırın və ya platformanı qaldırın.", {kind: "warn"}); return; }
            const pl = planet(), pr = M.projOf(st.proj), k = kpm();
            const sim = M.simulate(st.angle, st.v0, st.h0, pl.g, k);
            const trail = {color: COLORS[st.shotNo % COLORS.length], proj: pr.id, air: k > 0, pts: M.decimate(sim),
                marks: marksFrom(t => M.stateAt(sim, t, {}), sim.T), R: sim.R, H: sim.H, T: sim.T, apexX: sim.apex.x, apexT: sim.apex.t, t: 0, done: false, miss: null};
            st.shotNo++;
            st.trails.push(trail);
            if (st.trails.length > 8) st.trails.shift();
            const spin = {piano: 1.6, pumpkin: 3, ball: 9, cannonball: 5}[pr.id] * (Math.random() < 0.5 ? -1 : 1);
            st.flights.push({sim, trail, t: 0, proj: pr.id, kpm: k, spin,
                p: {angle: st.angle, v0: st.v0, h0: st.h0, g: pl.g, planet: pl.value, proj: pr.id, air: k > 0}});
            st.recoil = 9; st.pullAnim = 0;
            const m = scene.muzzle();
            if (pl.rho > 0) scene.particles.emit({x: m.x, y: m.y, count: 10, kind: "smoke", angle: -m.a, spread: 0.9, speed: 70, life: 0.9, size: 8, grow: 26, drag: 2.5, color: "rgba(226,232,240,.75)"});
            scene.particles.emit({x: m.x, y: m.y, count: 6, kind: "spark", angle: -m.a, spread: 0.5, speed: 220, life: 0.25, size: 3, color: "#fde68a"});
            if (pr.id === "piano") stage.shake(5, 0.3);
            feel.fire(pr);
            ctx.hint("");
            ctx.announce(`Atəş: bucaq ${st.angle} dərəcə, sürət ${fmt(st.v0, 1)} metr/saniyə`);
        }
        function land(f) {
            const tr = f.trail, p = f.p, pr = M.projOf(p.proj), th = M.theory(p.angle, p.v0, p.h0, p.g);
            tr.done = true; tr.t = f.sim.T;
            const hit = Math.abs(f.sim.R - st.target) <= M.TARGET_R + pr.d / 2;
            tr.miss = f.sim.R - st.target;
            const shot = {n: ++st.count, proj: p.proj, planet: p.planet, air: p.air, angle: p.angle, v0: p.v0, h0: p.h0,
                R: f.sim.R, H: f.sim.H, T: f.sim.T, Rt: th.R, Ht: th.H, Tt: th.T, hit};
            st.shots.push(shot);
            if (st.shots.length > 60) st.shots.shift();
            table.add([shot.n, pr.label, M.planetOf(p.planet).label, p.air ? "var" : "yox", fmt(p.angle, 0), fmt(p.v0, 1), fmt(p.h0, 1),
                fmt(shot.R, 2), fmt(th.R, 2), fmt(shot.H, 2), fmt(th.H, 2), fmt(shot.T, 2), fmt(th.T, 2), hit ? "✓ vuruldu" : `${tr.miss > 0 ? "+" : "−"}${fmt(Math.abs(tr.miss), 1)} m`]);
            updateTheory();
            const n = f.sim.n, stride = Math.max(1, Math.ceil(n / 160)), vx = [], vy = [];
            for (let i = 0; i < n; i += stride) { const s = f.sim.samples; vx.push([s[5 * i], s[5 * i + 3]]); vy.push([s[5 * i], s[5 * i + 4]]); }
            vx.push([f.sim.land.t, f.sim.land.vx]); vy.push([f.sim.land.t, f.sim.land.vy]);
            chartV.set("vx", vx); chartV.set("vy", vy);
            const sx = scene.X(f.sim.R), dust = DUST[p.planet] || DUST.earth;
            scene.particles.emit({x: sx, y: M.GROUND, count: pr.id === "piano" ? 18 : 9, kind: "smoke", angle: -Math.PI / 2, spread: 2.6, speed: 60, life: 1, size: 7, grow: 22, drag: 2, color: dust});
            if (pr.id === "pumpkin") {
                scene.particles.emit({x: sx, y: M.GROUND - 6, count: 18, kind: "drop", angle: -Math.PI / 2, spread: 2.2, speed: 240, life: 1.3, size: 3.5, gravity: 650, floor: M.GROUND + 2, color: "#f59e0b"});
                scene.particles.emit({x: sx, y: M.GROUND - 6, count: 6, kind: "dot", angle: -Math.PI / 2, spread: 2, speed: 160, life: 1.6, size: 2.5, gravity: 650, floor: M.GROUND + 2, color: "#fef3c7"});
            }
            if (pr.id === "piano") {
                stage.shake(12, 0.55);
                for (const c of ["#f8fafc", "#111827", "#5b4033"]) scene.particles.emit({x: sx, y: M.GROUND - 10, count: 6, kind: "dot", angle: -Math.PI / 2, spread: 2.2, speed: 210, life: 1.5, size: 2.6, gravity: 650, floor: M.GROUND + 2, color: c});
            }
            if (pr.id === "cannonball") stage.shake(4, 0.3);
            feel.land({sim: f.sim, pr, sx, dust, hit, miss: tr.miss});
            if (hit) {
                scene.flashTarget();
                for (const c of ["#facc15", "#22c55e", "#3b82f6", "#ef4444", "#a855f7"]) {
                    scene.particles.emit({x: scene.X(st.target), y: M.GROUND - 10, count: 9, kind: "spark", angle: -Math.PI / 2, spread: 1.6, speed: 330, life: 1.1, size: 4, gravity: 420, color: c});
                }
                ctx.toast(`Hədəf vuruldu! Kənarlaşma ${fmt(Math.abs(tr.miss), 2)} m.`, {kind: "ok"});
                ctx.complete?.("hit-target");
            }
            ctx.announce(`Düşdü: məsafə ${fmt(shot.R, 1)} metr, uçuş vaxtı ${fmt(shot.T, 2)} saniyə`);
            checkTasks(true);
            ctx.changed();
        }

        // ── tapşırıqlar ──────────────────────────────────────────────────
        const doneNow = new Set();
        function same(a, b) { return a.planet === b.planet && Math.abs(a.v0 - b.v0) < 0.01 && Math.abs(a.h0 - b.h0) < 0.01; }
        function done(id, msg, live) {
            ctx.complete?.(id);
            if (live && msg && !doneNow.has(id)) ctx.toast(msg, {kind: "ok"});
            doneNow.add(id);
        }
        function checkTasks(live) {
            const S = st.shots;
            if (!S.length) return;
            done("fire", "", live);
            if (S.some(s => s.hit)) done("hit-target", "", live);
            const flat = S.filter(s => !s.air && s.h0 === 0);
            for (const a of flat) {
                if (Math.abs(a.angle - 45) > 1) continue;
                const grp = flat.filter(o => same(o, a));
                if (grp.some(o => o.angle < 40) && grp.some(o => o.angle > 50) && grp.every(o => o.R <= a.R + 1e-6)) {
                    done("max-range", `Ən böyük məsafə 45°-də: R = ${fmt(a.R, 2)} m = v₀²/g. Kiçik və böyük bucaqlar daha qısa uçur.`, live);
                    break;
                }
            }
            outer: for (const a of flat) for (const b of flat) {
                if (a === b || !same(a, b) || Math.abs(a.angle + b.angle - 90) > 1 || Math.abs(a.angle - b.angle) < 10) continue;
                if (Math.abs(a.R - b.R) <= 0.02 * Math.max(a.R, b.R, 0.1)) {
                    done("complementary", `${fmt(a.angle, 0)}° və ${fmt(b.angle, 0)}°: R eynidir, çünki R = v₀²·sin2θ/g və sin2θ = sin(180° − 2θ).`, live);
                    break outer;
                }
            }
            outer2: for (const a of S) for (const b of S) {
                if (!a.air || b.air || !same(a, b) || a.proj !== b.proj || Math.abs(a.angle - b.angle) > 0.5) continue;
                done("drag-compare", `Hava ilə R = ${fmt(a.R, 2)} m, havasız R = ${fmt(b.R, 2)} m — müqavimət məsafəni ${fmt(100 * (1 - a.R / Math.max(b.R, 1e-6)), 0)}% azaldır.`, live);
                break outer2;
            }
            const groups = new Map();
            for (const s of S) {
                const key = `${s.planet}|${s.v0}|${s.h0}|${s.air}|${s.air ? s.proj : ""}`;
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key).push(s);
            }
            for (const grp of groups.values()) {
                const angles = [...new Set(grp.map(s => Math.round(s.angle)))];
                if (angles.length >= 5 && Math.max(...angles) - Math.min(...angles) >= 40) {
                    const best = grp.reduce((m, s) => (s.R > m.R ? s : m));
                    done("angle-series", `Nəticə: R(θ) əvvəl artır, ${fmt(best.angle, 0)}° yaxınlığında maksimuma çatır, sonra azalır. `
                        + `${best.air ? "Hava müqaviməti maksimumu 45°-dən kiçik bucağa sürüşdürür." : "Havasız halda h₀ = 0 üçün maksimum 45°-dədir."}`, live);
                    break;
                }
            }
        }

        // ── kadr dövrü ───────────────────────────────────────────────────
        const cur = {};
        stage.on("update", (dt, real) => {
            if (dt > 0 && st.flights.length) {
                const landed = [];
                for (const f of st.flights) { f.t += dt; f.trail.t = f.t; if (f.t >= f.sim.T) landed.push(f); }
                if (landed.length) { st.flights = st.flights.filter(f => !landed.includes(f)); landed.forEach(land); }
            }
            if (!st.freeze) {
                let ex = st.target + M.TARGET_R + 2, ey = 0;
                for (const f of st.flights) { ex = Math.max(ex, f.sim.R); ey = Math.max(ey, f.sim.H); }
                st.viewTarget = M.fitView(st.v0, st.h0, planet().g, ex, ey);
            }
            const k = 1 - Math.exp(-(real || 0) * 6);
            st.viewCur = Math.exp(Math.log(st.viewCur) + (Math.log(st.viewTarget || st.viewCur) - Math.log(st.viewCur)) * k);
        });
        stage.on("overlay", () => {
            const f = st.flights.at(-1), last = st.shots.at(-1);
            if (f) {
                const s = M.stateAt(f.sim, f.t, cur);
                read.set("t", s.t); read.set("x", s.x); read.set("y", s.y); read.set("vx", s.vx); read.set("vy", s.vy); read.set("v", Math.hypot(s.vx, s.vy));
            } else if (!last) for (const id of ["t", "x", "y", "vx", "vy", "v"]) read.set(id, "—");
            if (last) {
                read.set("R", last.R); read.set("H", last.H); read.set("T", last.T); read.set("Rt", last.Rt);
                if (!f) { read.set("t", last.T); read.set("x", last.R); read.set("y", 0); }
            } else for (const id of ["R", "H", "T", "Rt"]) read.set(id, "—");
        });
        sync();
        checkTasks(false);
        if (!ctx.saved) ctx.hint("Lüləni tutub bucağı seçin, qırmızı dəstəyi geri çəkin, sonra ATƏŞ düyməsini basın.");
        return {
            save: () => ({
                angle: st.angle, v0: st.v0, h0: st.h0, proj: st.proj, planet: st.planet, air: st.air, target: st.target,
                skin: st.skin, show: {...st.show}, tape: {...st.tape}, shots: st.shots.slice(-60), count: st.count, shotNo: st.shotNo,
                rows: table.rows(), trails: st.trails.filter(t => t.done).map(packTrail), vdata: chartV.data(),
            }),
            reset() {
                Object.assign(st, DEF, {show: {...SHOW}, flights: [], trails: [], shots: [], shotNo: 0, count: 0});
                st.tape.out = false;
                for (const k of Object.keys(SHOW)) toggles[k].set(SHOW[k]);
                table.clear(); chartR.clear("measured"); chartR.clear("air"); chartV.clear();
                scene.particles.clear(); skinChips.set(st.skin);
                sync(); feel.reset();
                ctx.hint("Lüləni tutub bucağı seçin, qırmızı dəstəyi geri çəkin, sonra ATƏŞ düyməsini basın.");
            },
            destroy() { st.flights = []; feel.destroy(); },
        };
    },
};
