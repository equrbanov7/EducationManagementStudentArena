// Yer və kosmos · Planet orbitləri (Nyuton cazibəsi və Keplerin qanunları), 2D kətan.
// İstifadəçi planeti ulduzun ətrafında istənilən yerə sürükləyir, yaşıl sürət oxunu çəkib başlanğıc
// sürəti verir və buraxır; rəfdən ikinci planet, Ay (peyk) və saniyəölçən gətirir; ulduzun kütləsini
// dəyişir; hazır orbitlər (Merkuri, Venera, Yer, Mars) qurur; periodu ölçüb T²–a³ qrafikini çəkir.
// Model (bax kepler_physics.js): vahidlər a.v., il, M☉ ⇒ G = 4π²; tam N-cisim Nyuton cazibəsi,
// sürət-Verle (simplektik) kiçik addımlarla; enerji ΔE/E ~ 1e-5 səviyyəsində saxlanır.
// Orbit növü oskulyasiya elementlərindən: e < 0,02 dairəvi, e < 1 elliptik, e ≈ 1 parabolik, e > 1 hiperbolik.
// Ölçmələr (kepler_tools.js) cismin hərəkətindən: dövr — 2π bucaq, a = (r_min + r_max)/2, v_p = v_max, v_a = v_min.
// Keplerin III qanunu: T² = a³/(M + m) (il², a.v.³, M☉). Ölçülər miqyassızdır (planet diskləri böyüdülüb).
import {createSystem, G, KMS, MASS, MAX_BODIES, PRESETS, perihelionState, starRadius, hillRadius} from "./kepler_physics.js";
import {createTrackers, createSweeps, fitThroughOrigin} from "./kepler_tools.js";
import {createPainter} from "./kepler_draw.js";
import {createScene} from "./kepler_scene.js";
import {createPanels} from "./kepler_panel.js";

const PALETTE = ["#60a5fa", "#f59e0b", "#a78bfa", "#34d399", "#f472b6", "#22d3ee"];
const LETTERS = "ABCDEFGHİJKLMN";
const ZMIN = 40, ZMAX = 2400;
const DEFAULTS = {M: 1, zoom: 38, rate: 0.2, trail: true, foci: false, vel: true, force: false, areas: false, apsides: false, follow: false};

export default {
    id: "kepler",
    title: "Planet orbitləri",
    goal: "Planeti ulduzun ətrafına qoyub sürətini verin: dairəvi, elliptik və açıq orbitləri, Keplerin üç qanununu yoxlayın.",
    tasks: [
        {id: "circle", text: "Dairəvi orbit yaradın (e < 0,05) və planet ən azı bir tam dövr etsin"},
        {id: "ellipse", text: "Ekssentrisiteti e > 0,5 olan elliptik orbit qurun və bir tam dövrü izləyin"},
        {id: "escape", text: "Planetə qaçış sürətindən böyük sürət verin — hiperbolik trayektoriya ilə sistemi tərk etsin"},
        {id: "areas", text: "«Bərabər sahələr» qatını açıb e > 0,3 olan orbitdə bərabər vaxtda süpürülən 6 bərabər sahə göstərin"},
        {id: "moon", text: "Planetə peyk (Ay) əlavə edin və onun planet ətrafında bir tam dövrünü izləyin"},
        {id: "kepler3", text: "Saniyəölçənlə eyni ulduz ətrafında ən azı 4 fərqli orbitin periodunu ölçün və T²/a³ nisbətinin sabit olduğunu göstərin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const fx = kit.fx, fmt = kit.fmt;
        const saved = ctx.saved || {};
        const st = {...DEFAULTS, selected: null, watchId: null, watchLogged: false, editing: null, measures: [], E0: 0, flash: 0};
        for (const k of Object.keys(DEFAULTS)) if (saved[k] !== undefined) st[k] = saved[k];
        st.M = fx.clamp(Number(st.M) || 1, 0.2, 3);
        st.zoom = fx.clamp(Number(st.zoom) || 38, 0, 100);
        st.rate = fx.clamp(Number(st.rate) || 0.2, 0.05, 1);
        if (Array.isArray(saved.measures)) st.measures = saved.measures.filter(m => m && Number.isFinite(m.a) && Number.isFinite(m.T)).slice(-60);

        const sys = createSystem();
        const trackers = createTrackers(sys);
        const sweeps = createSweeps(sys);
        const trails = new Map();
        sys.onStep = h => { trackers.step(h); sweeps.step(h); };
        const scaleOf = z => ZMIN * Math.pow(ZMAX / ZMIN, z / 100);     // px / a.v. (loqarifmik sürgü)
        const zoomFor = s => fx.clamp(100 * Math.log(s / ZMIN) / Math.log(ZMAX / ZMIN), 0, 100);
        const view = {
            cx: 470, cy: 360, ox: 0, oy: 0,
            get s() { return scaleOf(st.zoom); },
            toS(x, y) { const s = scaleOf(st.zoom); return [this.cx + (x - this.ox) * s, this.cy - (y - this.oy) * s]; },
            toW(px, py) { const s = scaleOf(st.zoom); return [(px - this.cx) / s + this.ox, (this.cy - py) / s + this.oy]; },
        };
        const K = {ctx, kit, st, sys, view, scaleOf, trackers, sweeps, trails, P: createPainter(kit), KMS, MAX_BODIES};
        K.vpx = () => 9 * Math.pow(view.s / 190, 0.35);                 // px / (a.v./il) sürət oxu miqyası
        K.selected = () => sys.byId(st.selected);
        K.pxR = b => (b.kind === "star" ? Math.max(8, starRadius(b.m) * view.s)
            : b.kind === "moon" ? 3.6 : 5 + 1.1 * Math.log10(b.m / MASS.earth * 10 + 1));

        // ── cisimlər ────────────────────────────────────────────────────
        function addStar() { return sys.add({kind: "star", name: "Ulduz", m: st.M, color: "#fff1c1"}); }
        function nextName(kind) {
            const used = new Set(sys.bodies.map(b => b.name));
            if (kind === "moon") { for (let i = 1; ; i++) if (!used.has(`Ay ${i}`)) return `Ay ${i}`; }
            for (const L of LETTERS) if (!used.has(`Planet ${L}`)) return `Planet ${L}`;
            return "Planet";
        }
        function nextColor() { const used = new Set(sys.bodies.map(b => b.color)); return PALETTE.find(c => !used.has(c)) || PALETTE[sys.count() % PALETTE.length]; }
        function circularVelocity(host, x, y, m, dir = 1) {
            const rx = x - host.x, ry = y - host.y, r = Math.hypot(rx, ry), v = Math.sqrt(G * (host.m + m) / r);
            return {vx: host.vx - dir * v * ry / r, vy: host.vy + dir * v * rx / r};
        }
        K.addPlanet = (wx, wy, {silent = false} = {}) => {
            const star = sys.star();
            if (sys.count() >= MAX_BODIES) { ctx.toast(`Ən çoxu ${MAX_BODIES} cisim (ulduz daxil) ola bilər.`, {kind: "warn"}); return null; }
            const r = Math.hypot(wx - star.x, wy - star.y);
            if (r < starRadius(star.m) * 3) { ctx.toast("Ulduza çox yaxındır — planeti bir az uzağa buraxın.", {kind: "warn"}); return null; }
            const b = sys.add({kind: "planet", name: nextName("planet"), color: nextColor(), m: MASS.earth, x: wx, y: wy,
                ...circularVelocity(star, wx, wy, MASS.earth), hostId: star.id});
            K.select(b);
            K.finishEdit([b]);
            if (!silent) ctx.toast(`${b.name} dairəvi sürətlə buraxıldı — yaşıl oxu çəkib sürəti dəyişin.`, {kind: "ok"});
            return b;
        };
        K.addMoon = (planet, p) => {
            const star = sys.star();
            if (!planet || planet.kind !== "planet") { ctx.toast("Ayı planetin üzərinə buraxın.", {kind: "warn"}); return null; }
            if (sys.count() >= MAX_BODIES) { ctx.toast(`Ən çoxu ${MAX_BODIES} cisim (ulduz daxil) ola bilər.`, {kind: "warn"}); return null; }
            if (planet.m < MASS.giant * 0.99) {
                planet.m = MASS.giant;
                ctx.toast("Peyki saxlamaq üçün planetin kütləsi 10 Yupiter kütləsinə qaldırıldı (cazibə zonası böyüyür).", {kind: "warn"});
            }
            const a = Math.hypot(planet.x - star.x, planet.y - star.y), rH = hillRadius(planet.m, star.m, a);
            let d = 0.25 * rH, ang = Math.PI / 2;
            if (p) {
                const [wx, wy] = view.toW(p.x, p.y);
                d = fx.clamp(Math.hypot(wx - planet.x, wy - planet.y), 0.18 * rH, 0.3 * rH);
                if (Math.hypot(wx - planet.x, wy - planet.y) > 1e-6) ang = Math.atan2(wy - planet.y, wx - planet.x);
            }
            const x = planet.x + d * Math.cos(ang), y = planet.y + d * Math.sin(ang);
            const b = sys.add({kind: "moon", name: nextName("moon"), color: "#cbd5e1", m: MASS.moon, x, y,
                ...circularVelocity(planet, x, y, MASS.moon), hostId: planet.id});
            if (d * view.s < 30) {
                st.follow = true; st.selected = planet.id;
                st.zoom = zoomFor(75 / d);
                ctx.toast("Kamera planetə bağlandı və yaxınlaşdı — peykin orbiti görünsün.", {kind: "ok"});
            }
            K.select(b);
            K.finishEdit([planet, b]);
            K.syncUI?.();
            return b;
        };
        K.removeBody = b => {
            if (!b || b.kind === "star") return;
            for (const m of sys.bodies.filter(o => o.hostId === b.id && o.kind === "moon")) sys.remove(m);
            sys.remove(b);
            if (st.watchId != null && !sys.byId(st.watchId)) K.detachWatch();
            if (!K.selected()) st.selected = sys.bodies.find(o => o.kind !== "star")?.id ?? null;
            K.finishEdit([]);
        };
        K.select = b => {
            if (!b || b.kind === "star") return;
            if (st.selected !== b.id) { st.selected = b.id; energy.length = 0; ui.energyChart.clear(); if (st.areas) K.restartSweeps(); }
            K.syncUI?.();
        };
        K.cycle = () => {
            const list = sys.bodies.filter(b => b.kind !== "star");
            if (!list.length) return;
            const i = list.findIndex(b => b.id === st.selected);
            K.select(list[(i + 1) % list.length]);
            ctx.announce(`Seçildi: ${K.selected().name}`);
        };

        // ── redaktə: sürükləmə/sürət dəyişikliyi zamanı simulyasiya dayanır ──
        K.beginEdit = kind => { st.editing = kind; };
        K.finishEdit = (list, quiet = false) => {
            st.editing = null;
            sys.zeroMomentum();
            st.E0 = sys.energy();
            for (const b of list) {
                trackers.reset(b); trails.delete(b.id);
                for (const m of sys.bodies) if (m.hostId === b.id && m.kind === "moon") { trackers.reset(m); trails.delete(m.id); }
            }
            if (st.watchId != null && list.some(b => b.id === st.watchId || sys.byId(st.watchId)?.hostId === b.id)) st.watchLogged = false;
            if (st.areas) K.restartSweeps();
            energy.length = 0; ui.energyChart.clear();
            if (!quiet) ctx.changed();
        };
        K.setVelocityRel = (b, vx, vy) => {
            const h = sys.host(b), dvx = h.vx + vx - b.vx, dvy = h.vy + vy - b.vy;
            b.vx += dvx; b.vy += dvy;
            for (const m of sys.bodies) if (m.hostId === b.id && m.kind === "moon") { m.vx += dvx; m.vy += dvy; }
        };
        K.makeCircular = b => {
            if (!b) return;
            const r = sys.rel(b), dir = r.rx * r.vy - r.ry * r.vx >= 0 ? 1 : -1;
            const v = circularVelocity(r.host, b.x, b.y, b.m, dir);
            K.setVelocityRel(b, v.vx - r.host.vx, v.vy - r.host.vy);
            K.finishEdit([b]);
        };
        K.scaleSpeed = (b, f) => {
            if (!b) return;
            const r = sys.rel(b);
            K.setVelocityRel(b, r.vx * f, r.vy * f);
            K.finishEdit([b]);
        };
        K.restartSweeps = () => {
            const b = K.selected();
            const el = b && sys.elements(b);
            sweeps.start(b, el && el.bound ? el.T / 12 : 0.04);
        };

        // ── saniyəölçən və jurnal ───────────────────────────────────────
        K.attachWatch = b => {
            if (!b || b.kind === "star") return;
            st.watchId = b.id; st.watchLogged = false;
            trackers.reset(b);
            ctx.toast(`Saniyəölçən ${b.name} üzərindədir: bir tam dövr bitəndə ölçmə jurnala yazılacaq.`, {kind: "ok"});
            ctx.changed();
        };
        K.detachWatch = () => { st.watchId = null; st.watchLogged = false; scene?.watchHome(); ctx.changed(); };
        K.logLap = (b, lap) => {
            const host = sys.byId(trackers.get(b.id)?.hostId) || sys.star();
            const row = {name: b.name, center: lap.hostKind === "star" ? "Ulduz" : host?.name || "Planet", M: lap.M, a: lap.a, e: lap.e, T: lap.T,
                vp: lap.vp * KMS, va: lap.va * KMS, star: lap.hostKind === "star"};
            st.measures.push(row);
            if (st.measures.length > 60) st.measures.shift();
            ui.table.add([ui.table.rows().length + 1, row.name, row.center, fmt(row.M, row.M < 0.1 ? 4 : 2), fmt(row.a, 3), fmt(row.e, 3), fmt(row.T, 3),
                fmt(row.T * row.T / row.a ** 3, 3), fmt(row.vp, 1), fmt(row.va, 1)]);
            ui.updateKepler();
            ctx.announce(`${b.name}: period ${fmt(lap.T, 3)} il, a ${fmt(lap.a, 3)} a.v.`);
            checkKepler3();
            ctx.changed();
        };
        K.logManual = () => {
            const b = sys.byId(st.watchId), last = b && trackers.get(b.id)?.last;
            if (!b) { ctx.toast("Əvvəlcə saniyəölçəni rəfdən planetin üzərinə sürükləyin.", {kind: "warn"}); return; }
            if (!last) { ctx.toast("Hələ tam dövr ölçülməyib — planet bir dəfə tam fırlansın.", {kind: "warn"}); return; }
            K.logLap(b, last);
        };

        // ── hazır orbitlər ──────────────────────────────────────────────
        K.preset = id => {
            const pr = PRESETS.find(p => p.id === id), star = sys.star();
            let b = sys.bodies.find(o => o.presetId === id);
            if (!b) {
                if (sys.count() >= MAX_BODIES) { ctx.toast(`Ən çoxu ${MAX_BODIES} cisim ola bilər — əvvəlcə birini silin.`, {kind: "warn"}); return; }
                b = sys.add({kind: "planet", presetId: id, name: pr.name, color: pr.color, m: pr.m, hostId: star.id});
            }
            const s0 = perihelionState(pr.a, pr.e, G * (star.m + pr.m), pr.w);
            Object.assign(b, {x: star.x + s0.x, y: star.y + s0.y, vx: star.vx + s0.vx, vy: star.vy + s0.vy, m: pr.m, hostId: star.id});
            for (const m of sys.bodies.filter(o => o.hostId === b.id)) sys.remove(m);
            K.select(b);
            K.finishEdit([b]);
            ctx.toast(`${pr.name}: a = ${fmt(pr.a, 3)} a.v., e = ${fmt(pr.e, 3)} (perihelidən başlayır).`, {kind: "ok"});
        };
        K.presetAll = () => {
            for (const b of sys.bodies.filter(o => o.kind !== "star")) sys.remove(b);
            K.detachWatch();
            st.follow = false;
            for (const p of PRESETS) K.preset(p.id);
            st.zoom = zoomFor(300 / 1.67);
            K.select(sys.bodies.find(o => o.presetId === "earth"));
            K.syncUI?.();
        };
        K.fit = () => {
            const star = sys.star();
            let R = 0.5;
            for (const b of sys.bodies) {
                if (b.kind !== "planet") continue;
                const el = sys.elements(b);
                R = Math.max(R, el.bound && el.ra < 20 ? el.ra : Math.hypot(b.x - star.x, b.y - star.y));
            }
            st.follow = false;
            st.zoom = zoomFor(310 / R);
            K.syncUI?.();
            ctx.changed();
        };
        K.setStarMass = M => {
            st.M = M;
            const star = sys.star();
            star.m = M;
            for (const b of sys.bodies) trackers.reset(b);
            sys.zeroMomentum(); st.E0 = sys.energy();
            if (st.areas) K.restartSweeps();
            ui.updateKepler();
        };

        // ── tapşırıqlar ─────────────────────────────────────────────────
        function onLap(b, lap) {
            // hazır (NASA) orbitlər sayılmır — orbiti istifadəçi özü qurmalıdır
            if (lap.hostKind === "star" && !b.presetId && lap.e < 0.05) ctx.complete?.("circle");
            if (lap.hostKind === "star" && !b.presetId && lap.e > 0.5) ctx.complete?.("ellipse");
            if (b.kind === "moon" && lap.hostKind === "planet") ctx.complete?.("moon");
            if (b.id === st.watchId && !st.watchLogged) { st.watchLogged = true; K.logLap(b, lap); }
        }
        function checkKepler3() {
            const rows = st.measures.filter(m => m.star && Math.abs(m.M - st.M) / st.M < 0.01);
            const as = [...new Set(rows.map(m => Math.round(m.a * 50)))];
            if (rows.length < 4 || as.length < 4) return;
            const k = fitThroughOrigin(rows.map(m => [m.a ** 3, m.T * m.T]));
            const amin = Math.min(...rows.map(m => m.a)), amax = Math.max(...rows.map(m => m.a));
            if (k && amax / amin >= 1.5 && rows.every(m => Math.abs(m.T * m.T / m.a ** 3 - k) / k < 0.03)) {
                ctx.complete?.("kepler3");
                ctx.toast(`T²/a³ ≈ ${fmt(k, 3)} il²/a.v.³ — bütün orbitlər üçün eynidir (nəzəri 1/M = ${fmt(1 / st.M, 3)}).`, {kind: "ok"});
            }
        }
        function checkContinuous() {
            const star = sys.star();
            for (const b of sys.bodies) {
                if (b.kind === "star" || b.hostId !== star.id) continue;
                const el = sys.elements(b);
                if (el.energy > -1e-6 && el.r > 3.5 && el.rx * (b.vx - star.vx) + el.ry * (b.vy - star.vy) > 0) ctx.complete?.("escape");
            }
            if (st.areas) {
                const b = K.selected(), el = b && sys.elements(b), sp = sweeps.spread(6);
                if (el && el.bound && el.e > 0.3 && sp && sp.spread < 0.02 && sweeps.state.bodyId === b.id) ctx.complete?.("areas");
            }
        }

        // ── yükləmə ─────────────────────────────────────────────────────
        function loadDefault() {
            sys.bodies.length = 0; sys.t = 0; sys.nextId = 1;
            const star = addStar();
            const b = sys.add({kind: "planet", name: "Planet A", color: PALETTE[0], m: MASS.earth, x: 1.1, y: 0, hostId: star.id});
            const v = circularVelocity(star, 1.1, 0, b.m);
            b.vx = v.vx * 0.86; b.vy = v.vy * 0.86;
            st.selected = b.id;
        }
        function loadSaved(list) {
            sys.bodies.length = 0;
            for (const o of list) {
                if (!o || !["star", "planet", "moon"].includes(o.kind)) continue;
                const nums = ["x", "y", "vx", "vy", "m"].every(k => Number.isFinite(o[k]));
                if (!nums) continue;
                sys.add({id: o.id, kind: o.kind, name: String(o.name || "").slice(0, 24), color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : "#60a5fa",
                    m: o.m, x: o.x, y: o.y, vx: o.vx, vy: o.vy, hostId: o.hostId, presetId: o.presetId});
            }
            const star = sys.star();
            if (!star || sys.bodies.filter(b => b.kind === "star").length !== 1) return false;
            star.m = st.M;
            for (const b of sys.bodies) if (b.kind !== "star" && !sys.byId(b.hostId)) b.hostId = star.id;
            sys.bodies.splice(MAX_BODIES);
            return sys.bodies.includes(star);
        }
        const energy = [];
        const ui = createPanels(K);
        if (!(Array.isArray(saved.bodies) && loadSaved(saved.bodies))) loadDefault();
        sys.t = Number(saved.t) || 0;
        if (saved.selected != null && sys.byId(saved.selected)) st.selected = saved.selected;
        if (saved.watchId != null && sys.byId(saved.watchId)?.kind !== "star" && sys.byId(saved.watchId)) st.watchId = saved.watchId;
        if (Array.isArray(saved.rows)) ui.table.load(saved.rows);
        const scene = createScene(K);
        K.finishEdit(sys.bodies, true);
        K.syncUI();
        ui.updateKepler();

        // ── simulyasiya dövrü ───────────────────────────────────────────
        let eTimer = 0, checkTimer = 0;
        stage.on("update", (dt, real) => {
            st.flash = Math.max(0, st.flash - real * 1.6);
            const sel = K.selected();
            if (!st.editing) {
                const target = st.follow && sel ? (sel.kind === "moon" ? sys.host(sel) : sel) : null;
                const tx = target ? target.x : 0, ty = target ? target.y : 0;
                const k = target ? 1 : Math.min(1, real * 4);
                view.ox += (tx - view.ox) * k; view.oy += (ty - view.oy) * k;
            }
            if (st.editing || dt === 0) return;
            sys.advance(dt * st.rate);
            for (const ev of sys.events.splice(0)) handleEvent(ev);
            for (const ev of trackers.events.splice(0)) onLap(ev.body, ev.lap);
            // izlər (ev sahibinə nisbətən — orbitin özü)
            const minD = 1.6 / view.s;
            for (const b of sys.bodies) {
                if (b.kind === "star") continue;
                const h = sys.host(b);
                let tr = trails.get(b.id);
                if (!tr || tr.hostId !== h.id) { tr = {hostId: h.id, pts: []}; trails.set(b.id, tr); }
                const x = b.x - h.x, y = b.y - h.y, last = tr.pts.at(-1);
                if (!last || Math.hypot(x - last[0], y - last[1]) > minD) { tr.pts.push([x, y]); if (tr.pts.length > 1100) tr.pts.shift(); }
            }
            eTimer += dt * st.rate;
            if (sel && eTimer > 0.01) {
                eTimer = 0;
                const r = sys.rel(sel);
                if (r) {
                    const K2 = (r.vx * r.vx + r.vy * r.vy) / 2, U = -r.mu / Math.hypot(r.rx, r.ry);
                    energy.push([sys.t, K2, U, K2 + U]);
                    if (energy.length > 360) energy.shift();
                    ui.plotEnergy(energy);
                }
            }
            checkTimer += real;
            if (checkTimer > 0.25) { checkTimer = 0; checkContinuous(); }
        });
        function handleEvent(ev) {
            const b = ev.body;
            if (ev.type === "crash") {
                const into = ev.into;
                if (into.kind === "star") { st.flash = 1; st.M = fx.clamp(into.m, 0.2, 3); scene.burst(ev.x, ev.y); stage.shake(5, 0.35); }
                ctx.toast(into.kind === "star" ? `${b.name} ulduza düşdü və uduldu.` : `${b.name} ${into.name} ilə toqquşub birləşdi.`, {kind: "warn"});
            } else if (ev.type === "escape") {
                ctx.toast(`${b.name} sistemi tərk etdi (qaçış sürəti aşılmışdı).`, {kind: "ok"});
                ctx.complete?.("escape");
            } else if (ev.type === "detach") {
                ctx.toast(`${b.name} ${ev.from.name} planetinin cazibə zonasından çıxdı — indi ulduzun ətrafında fırlanır.`, {kind: "warn"});
                trails.delete(b.id);
                return;
            }
            trails.delete(b.id); trackers.clear(b.id);
            if (st.watchId === b.id) K.detachWatch();
            if (!K.selected()) st.selected = sys.bodies.find(o => o.kind !== "star")?.id ?? null;
            st.E0 = sys.energy();
            K.syncUI();
            ctx.changed();
        }

        if (!ctx.saved) ctx.hint("Planeti sürükləyin, yaşıl oxun ucunu çəkib sürəti dəyişin və buraxın.");
        return {
            save: () => ({
                M: st.M, zoom: st.zoom, rate: st.rate, trail: st.trail, foci: st.foci, vel: st.vel, force: st.force, areas: st.areas,
                apsides: st.apsides, follow: st.follow, selected: st.selected, watchId: st.watchId, t: sys.t,
                bodies: sys.bodies.map(b => ({id: b.id, kind: b.kind, name: b.name, color: b.color, m: b.m, x: b.x, y: b.y, vx: b.vx, vy: b.vy, hostId: b.hostId, presetId: b.presetId})),
                rows: ui.table.rows(), measures: st.measures,
            }),
            reset() {
                Object.assign(st, DEFAULTS, {watchId: null, watchLogged: false, editing: null, measures: []});
                loadDefault();
                trackers.clear(); trails.clear(); sweeps.stop();
                scene.watchHome();
                ui.table.clear();
                K.finishEdit(sys.bodies);
                K.syncUI(); ui.updateKepler();
                ctx.hint("");
            },
            destroy() { sys.onStep = null; },
        };
    },
};
