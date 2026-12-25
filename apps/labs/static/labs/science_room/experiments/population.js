// Biologiya · Yırtıcı və şikar (dovşan–tülkü ekologiyası). İstifadəçi rəfdən çəmənə dovşan, tülkü, ot ləki,
// hasar (tülkü keçməyən sığınacaq) və sututar sürükləyir; hadisə nişanlarını (quraqlıq, xəstəlik flakonu, ov)
// çəmənə atır; heyvanları tutub daşıyır, birinə toxunub enerjisini/yaşını görür; sürgülərlə doğum sürətlərini,
// otun bərpasını və ov effektivliyini dəyişir; «Model (LV)» görünüşündə eyni parametrlərlə Lotka–Volterra
// ODE-nin RK4 həllini agentlərlə müqayisə edir; siyahıyaalmaları jurnala yazır.
//
// Model: agent əsaslı (bax population_model.js — bütün qaydalar və ODE parametrlərinin çıxarılışı orada):
//   ot xanaları logistik bərpa olunur; dovşan otlayır, enerji yığır, doyanda çoxalır, tülküdən qaçır;
//   tülkü yaxındakı dovşanı qovur (uğur = ov effektivliyi), ac qalanda ölür, doyanda çoxalır.
//   Sabit addım 0,1 gün + toxumlu RNG → eyni toxum və başlanğıc eyni gedişi verir. Agent sayı ≤ 400.
import * as M from "./population_model.js";
import * as D from "./population_draw.js";
import {drawModel, RESTART_BTN} from "./population_view.js";
import {TASKS, detectCycle, lagEstimate, extinctionText, conclusion} from "./population_tasks.js";
import {nth} from "../shared/nth.js";

const {MEADOW} = M;
const TOKENS = [
    {kind: "R", label: "Dovşan", x: 56}, {kind: "F", label: "Tülkü", x: 132}, {kind: "grass", label: "Ot ləki", x: 206},
    {kind: "fence", label: "Hasar", x: 280}, {kind: "water", label: "Sututar", x: 362},
    {kind: "drought", label: "Quraqlıq", x: 456}, {kind: "disease", label: "Xəstəlik", x: 532}, {kind: "hunt", label: "Ov", x: 610},
];
const SPEEDS = [2, 4, 8, 16];
const GROUPS = [1, 3, 6, 10];
const AUTO_EVERY = 20;
const inRect = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
const scaleAt = y => 0.8 + 0.4 * Math.max(0, Math.min(1, (y - MEADOW.y) / MEADOW.h));

export default {
    id: "population",
    title: "Yırtıcı və şikar",
    goal: "Çəmənə dovşan və tülkü buraxın, populyasiyaların dövri dalğalanmasını izləyin və Lotka–Volterra modeli ilə müqayisə edin.",
    tasks: TASKS,
    mount(ctx) {
        const {stage, kit} = ctx;
        const {fx} = kit;
        const fmt = kit.fmt;
        const saved = ctx.saved || {};
        let w = M.restore(saved.world) || M.createWorld(M.SEED);
        const st = {
            view: "meadow", logistic: true, speed: 4, group: 3, d0: 0, started: false, nextAuto: AUTO_EVERY,
            acc: 0, lastDay: Math.floor(w.day), sel: null, selDeadAt: 0, ode: [], odeKey: "", lastEvent: "",
            tr: {placeDay: null, eventDay: null, hadR: false, hadF: false, streak: null, extinct: ""},
            causes: {R: {}, F: {}},
        };
        for (const k of ["view", "logistic", "speed", "group", "d0", "started", "nextAuto", "lastEvent"]) if (saved[k] !== undefined) st[k] = saved[k];
        if (saved.tr) Object.assign(st.tr, saved.tr);
        if (!SPEEDS.includes(st.speed)) st.speed = 4;
        if (!GROUPS.includes(st.group)) st.group = 3;
        let hist = Array.isArray(saved.hist) ? saved.hist.filter(h => Array.isArray(h) && h.length === 4) : [];
        const floaters = [];
        const particles = stage.add(fx.createParticles({z: 16}));
        const drawList = [];
        let hoverUi = "";

        // ── fon: səma + rəf + çəmən ────────────────────────────────────────
        stage.on("background", (g, s) => {
            D.sky(g, s.W, s.time, w.drought > 0);
            const sh = D.SHELF;
            g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.roundRect(sh.x - 4, 8, sh.w + 8, sh.y + 34, 14); g.fill();
            g.font = "800 10px system-ui, sans-serif"; g.textAlign = "left"; g.fillStyle = "#475569";
            g.fillText("CANLILAR VƏ MÜHİT", sh.x + 10, 24); g.fillText("HADİSƏLƏR", 420, 24);
            g.strokeStyle = "rgba(71,85,105,.25)"; g.beginPath(); g.moveTo(410, 14); g.lineTo(410, sh.y + 34); g.stroke();
            kit.draw.shelfBoard(g, sh.x, sh.y, sh.w);
            for (const t of TOKENS) kit.draw.tag(g, t.label, t.x, sh.y + 30, {size: 10, bg: "rgba(255,255,255,.92)"});
            D.meadow(g, w, s.W, s.H, s.time);
        });

        // ── çəmən: sututar, hasar, heyvanlar (dərinliyə görə sıralanır) ──────
        const lerpPos = (a, k) => [a.px == null ? a.x : a.px + (a.x - a.px) * k, a.py == null ? a.y : a.py + (a.y - a.py) * k];
        function animalAt(p) {
            let best = null, bd = 1e9;
            for (const list of [w.rabbits, w.foxes]) for (const a of list) {
                const s = scaleAt(a.y), r = (a.kind === "F" ? 20 : 13) * s;
                const dx = p.x - a.x, dy = p.y - (a.y - 8 * s);
                const d = dx * dx + dy * dy;
                if (d < r * r && d < bd) { bd = d; best = a; }
            }
            return best;
        }
        const fenceAt = p => w.fences.find(f => p.x > f.x - f.w / 2 - 6 && p.x < f.x + f.w / 2 + 6 && p.y > f.y - f.h / 2 - 26 && p.y < f.y + f.h / 2 + 4);
        const waterAt = p => w.waters.find(o => ((p.x - o.x) / (M.WATER_R * 1.5 + 6)) ** 2 + ((p.y - o.y) / (M.WATER_R + 6)) ** 2 < 1);
        function uiAt(p) {
            if (inRect(D.VIEW_BTN, p)) return "view";
            if (inRect(D.CENSUS_BTN, p)) return "census";
            if (st.view === "model" && inRect(RESTART_BTN, p)) return "restart";
            return "";
        }

        stage.add({
            z: 10,
            hit: p => !!uiAt(p) || M.inMeadow(p.x, p.y),
            get cursor() {
                const p = stage.pointer;
                if (uiAt(p)) return "pointer";
                if (st.view === "model") return "default";
                return animalAt(p) || fenceAt(p) || waterAt(p) ? "grab" : "default";
            },
            onPointerDown(p) {
                const ui = uiAt(p);
                if (ui) return {up(q) { if (uiAt(q) === ui) uiAction(ui); }};
                if (st.view === "model") return {up() {}};
                const a = animalAt(p), f = !a && fenceAt(p), o = !a && !f && waterAt(p);
                const item = a || f || o;
                if (!item) return {up() { st.sel = null; }};
                const dx = item.x - p.x, dy = item.y - p.y;
                let moved = false;
                return {
                    move(q) {
                        if (!moved && Math.hypot(q.x - p.x, q.y - p.y) < 5) return;
                        moved = true;
                        item.x = fx.clamp(q.x + dx, MEADOW.x + 8, MEADOW.x + MEADOW.w - 8);
                        item.y = fx.clamp(q.y + dy, MEADOW.y - 60, MEADOW.y + MEADOW.h - 8);
                        if (a) { a.px = a.x; a.py = a.y; a.target = null; }
                        if (o) M.computeMoisture(w);
                    },
                    up(q) {
                        if (!moved) { if (a) { st.sel = a; ctx.announce(`${a.kind === "R" ? "Dovşan" : "Tülkü"}, yaş ${Math.round(a.age)} gün`); } return; }
                        const off = q.y < MEADOW.y - 4;
                        if (a) {
                            if (off) { removeAnimal(a); ctx.toast(`${a.kind === "R" ? "Dovşan" : "Tülkü"} çəməndən götürüldü.`); }
                            else { a.y = Math.max(a.y, MEADOW.y + 6); settle(a); }
                        } else if (f) {
                            if (off) { w.fences.splice(w.fences.indexOf(f), 1); ctx.toast("Hasar götürüldü."); }
                            else { placeRect(f); evictFoxes(f); }
                        } else if (o) {
                            if (off) { w.waters.splice(w.waters.indexOf(o), 1); ctx.toast("Sututar götürüldü."); }
                            else { placeRect(o, M.WATER_R * 1.5, M.WATER_R); evictWater(o); }
                            M.computeMoisture(w);
                        }
                        ctx.changed();
                    },
                };
            },
            draw(g, s) {
                if (st.view === "model") return;
                const k = Math.min(1, st.acc / M.H);
                for (const o of w.waters) D.water(g, o, s.time, waterAt(stage.pointer) === o && !stage.dragging);
                const hf = fenceAt(stage.pointer);
                for (const f of w.fences) D.fenceBack(g, f, hf === f && !animalAt(stage.pointer));
                drawList.length = 0;
                for (const a of w.rabbits) { const [x, y] = lerpPos(a, k); a.rx = x; a.ry = y; drawList.push(a); }
                for (const a of w.foxes) { const [x, y] = lerpPos(a, k); a.rx = x; a.ry = y; drawList.push(a); }
                for (const f of w.fences) drawList.push({fenceFront: f, ry: f.y + f.h / 2});
                drawList.sort((u, v) => u.ry - v.ry);
                for (const a of drawList) {
                    if (a.fenceFront) { D.fenceFront(g, a.fenceFront); continue; }
                    const sc = scaleAt(a.ry), mv = a.lx == null ? 0 : Math.hypot(a.rx - a.lx, a.ry - a.ly);
                    if (a.lx != null && Math.abs(a.rx - a.lx) > 0.04) a.face = a.rx > a.lx ? 1 : -1;
                    a.anim = (a.anim || 0) + mv; a.lx = a.rx; a.ly = a.ry;
                    const sel = st.sel === a;
                    if (a.kind === "R") {
                        const moving = a.state === "flee" || a.state === "roam" || a.state === "hungry";
                        D.rabbit(g, a.rx, a.ry, sc, {face: a.face || 1, hop: moving ? Math.abs(Math.sin(a.anim * 0.2)) : 0,
                            nibble: a.state === "graze" ? 0.5 + 0.5 * Math.sin(s.time * 6 + a.id) : 0, inf: a.inf, sel});
                    } else {
                        D.fox(g, a.rx, a.ry, sc, {face: a.face || 1, stride: a.anim * 0.28, pose: a.state, E: a.E, sel});
                    }
                }
            },
        });

        // ── model görünüşü (çəmənin üstündə) ───────────────────────────────
        stage.add({
            z: 20,
            draw(g, s) {
                if (st.view !== "model") return;
                ensureOde();
                const q = M.lvParams(w);
                drawModel(g, {ode: st.ode, hist, d0: st.d0, q, eq: M.lvEquilibrium(q, st.logistic), logistic: st.logistic,
                    now: {R: w.rabbits.length, F: w.foxes.length}, t: s.time, hover: hoverUi === "restart"}, fmt);
            },
        });

        // ── rəf nişanları ──────────────────────────────────────────────────
        TOKENS.forEach(t => stage.add({
            token: t.kind, x: t.x, y: D.SHELF.y, w: 66, h: 74, z: 30, draggable: true,
            onGrab() { if (st.view === "model") setView("meadow"); ctx.hint(tokenHint(t.kind)); },
            onDrop() { ctx.hint(""); return false; },
            draw(g, s, {hovered, dragging}) { D.token(g, t.kind, this.x, this.y, {hovered, dragging, t: s.time, count: st.group}); },
        }));
        stage.zone({
            x: MEADOW.x, y: MEADOW.y, w: MEADOW.w, h: MEADOW.h,
            accepts: o => !!o.token,
            onDrop(o, p) { ctx.hint(""); applyToken(o.token, p); return false; },
        });
        function tokenHint(kind) {
            return {
                R: "Dovşanları otlu yerə buraxın.", F: "Tülküləri çəmənin istənilən yerinə buraxın.", grass: "Ot ləki torpağı münbitləşdirir.",
                fence: "Hasar tülküləri saxlayır, dovşanlar altından keçir — sığınacaq.", water: "Sututar ətrafında ot daha sürətli bitir, quraqlıqda da yaşıl qalır.",
                drought: "Quraqlıq 45 gün otun bərpasını zəiflədir.", disease: "Flakonu dovşan dəstəsinin üstünə atın — xəstəlik sıx populyasiyada sürətlə yayılır.",
                hunt: "Ov mövsümü 12 gün davam edir: tülkülər vurulur.",
            }[kind];
        }

        // ── hərəkətlər ────────────────────────────────────────────────────
        function applyToken(kind, p) {
            if (kind === "R" || kind === "F") {
                const got = M.scatter(w, kind, st.group, p.x, p.y, 18 + st.group * 5);
                if (!got.length) { ctx.toast(`Həddə çatılıb: çəməndə ən çox ${M.CAP} heyvan (${M.CAP_FOX} tülkü) ola bilər.`, {kind: "warn"}); return; }
                got.forEach(a => floater(a.x, a.y - 22, "+", kind === "R" ? D.COL.R : D.COL.F));
                markStart();
            } else if (kind === "grass") {
                M.seedGrass(w, p.x, p.y, 70);
                particles.emit({x: p.x, y: p.y, count: 16, kind: "dot", color: "#86efac", speed: 60, spread: 6.28, life: 0.7, size: 3});
            } else if (kind === "fence" || kind === "water") {
                const list = kind === "fence" ? w.fences : w.waters;
                if (list.length >= 2) { ctx.toast(kind === "fence" ? "Ən çox 2 hasar qoymaq olar." : "Ən çox 2 sututar qoymaq olar.", {kind: "warn"}); return; }
                const it = kind === "fence" ? {x: p.x, y: p.y, w: M.FENCE.w, h: M.FENCE.h} : {x: p.x, y: p.y};
                list.push(it);
                if (kind === "fence") { placeRect(it); evictFoxes(it); ctx.toast("Hasar qoyuldu: içəridə dovşanlar tülkülərdən qorunur (sığınacaq).", {kind: "ok"}); }
                else { placeRect(it, M.WATER_R * 1.5, M.WATER_R); evictWater(it); M.computeMoisture(w); }
            } else if (kind === "drought") {
                w.drought = 45; eventDone("Quraqlıq");
                ctx.toast("Quraqlıq başladı: 45 gün ot 4 dəfə yavaş bərpa olunur (sututar yanı istisna).", {kind: "warn"});
            } else if (kind === "disease") {
                const n = M.infectAt(w, p.x, p.y);
                if (!n) { ctx.toast("Yaxında sağlam dovşan yoxdur — flakonu dovşanların üstünə atın.", {kind: "warn"}); return; }
                particles.emit({x: p.x, y: p.y, count: 20, kind: "smoke", color: "#a3e635", speed: 40, spread: 6.28, life: 1.2, size: 10});
                eventDone("Xəstəlik"); ctx.toast(`${n} dovşan yoluxdu. Xəstəlik birələrlə yaxın dovşanlara keçir; sağalanlar immun olur.`, {kind: "warn"});
            } else if (kind === "hunt") {
                w.hunt = 12; eventDone("Ov mövsümü");
                ctx.toast("Ov mövsümü: 12 gün ərzində hər tülkü gündə 10 % ehtimalla vurulur.", {kind: "warn"});
            }
            ctx.changed();
        }
        function introduce() {
            const got = M.introduceFoxes(w, 6);
            if (!got.length) { ctx.toast("Tülkü həddinə çatılıb.", {kind: "warn"}); return; }
            got.forEach(a => floater(a.x, a.y - 22, "+", D.COL.F));
            eventDone("Yeni yırtıcılar"); markStart(); ctx.changed();
        }
        function placeRect(it, hw = it.w / 2, hh = it.h / 2) {
            it.x = fx.clamp(it.x, MEADOW.x + hw + 4, MEADOW.x + MEADOW.w - hw - 4);
            it.y = fx.clamp(it.y, MEADOW.y + hh + 24, MEADOW.y + MEADOW.h - hh - 4);
        }
        function evictFoxes(f) {
            for (const a of w.foxes) if (M.inFence(w, a.x, a.y, 4)) a.y = f.y + f.h / 2 + 12 <= MEADOW.y + MEADOW.h - 6 ? f.y + f.h / 2 + 12 : f.y - f.h / 2 - 12;
        }
        function evictWater(o) {
            for (const a of [...w.rabbits, ...w.foxes]) {
                if (!M.inWater(w, a.x, a.y, 3)) continue;
                const ang = Math.atan2(a.y - o.y, a.x - o.x);
                a.x = o.x + Math.cos(ang) * (M.WATER_R * 1.5 + 10); a.y = o.y + Math.sin(ang) * (M.WATER_R + 10);
                a.px = a.x; a.py = a.y;
            }
        }
        function settle(a) {
            if (M.inWater(w, a.x, a.y)) evictWater(w.waters.find(o => M.inWater({waters: [o]}, a.x, a.y)) || w.waters[0]);
            if (a.kind === "F") for (const f of w.fences) if (M.inFence({fences: [f]}, a.x, a.y, 4)) { a.y = f.y + f.h / 2 + 12; ctx.toast("Tülkü hasarın içinə girə bilməz.", {kind: "warn"}); }
            a.px = a.x; a.py = a.y;
        }
        function removeAnimal(a) {
            const list = a.kind === "R" ? w.rabbits : w.foxes;
            const i = list.indexOf(a);
            if (i >= 0) list.splice(i, 1);
            for (const f of w.foxes) if (f.target === a) f.target = null;
            if (st.sel === a) st.sel = null;
        }
        function markStart() {
            if (!st.started) { st.started = true; st.d0 = w.day; st.nextAuto = Math.floor(w.day) + AUTO_EVERY; st.ode = []; st.odeKey = ""; }
            ctx.hint("");
        }
        function eventDone(name) { st.lastEvent = `${name} (${nth(Math.floor(w.day))} gün)`; st.tr.eventDay = w.day; }
        function floater(x, y, text, color) { if (floaters.length < 40) floaters.push({x, y, text, color, age: 0}); }
        function uiAction(ui) {
            if (ui === "view") setView(st.view === "model" ? "meadow" : "model");
            else if (ui === "census") census("əl");
            else if (ui === "restart") restartModel();
        }
        function setView(v) { st.view = v; viewChips.set(v); ctx.changed(); }
        function restartModel() { st.d0 = w.day; st.ode = []; st.odeKey = ""; ctx.toast("Model indiki saylardan yenidən hesablandı.", {kind: "ok"}); ctx.changed(); }
        function ensureOde() {
            const q = M.lvParams(w);
            const h0 = hist.find(h => h[0] >= st.d0 - 0.01);
            const R0 = h0 ? h0[1] : w.rabbits.length, F0 = h0 ? h0[2] : w.foxes.length;
            const key = [q.alpha, q.beta, q.gamma, q.K, R0, F0, st.logistic].map(v => typeof v === "number" ? v.toPrecision(4) : v).join("|");
            if (key === st.odeKey) return;
            st.odeKey = key;
            st.ode = R0 > 0 || F0 > 0 ? M.lvSolve(R0, F0, q, st.logistic, 700, 0.05, 1) : [];
        }

        // ── preset / toxum ─────────────────────────────────────────────────
        function preset(seed = w.seed) {
            const fences = w.fences, waters = w.waters, p = {...w.p};
            w = M.createWorld(seed, p);
            w.fences = fences; w.waters = waters; M.computeMoisture(w);
            for (let i = 0; i < 40; i++) M.scatter(w, "R", 1, MEADOW.x + 30 + w.r() * (MEADOW.w - 60), MEADOW.y + 30 + w.r() * (MEADOW.h - 60), 0);
            for (let i = 0; i < 6; i++) M.scatter(w, "F", 1, MEADOW.x + 30 + w.r() * (MEADOW.w - 60), MEADOW.y + 30 + w.r() * (MEADOW.h - 60), 0);
            hist = []; st.acc = 0; st.lastDay = 0; st.sel = null; st.started = false; st.tr.streak = null; st.tr.hadR = st.tr.hadF = false;
            st.causes = {R: {}, F: {}}; st.lastEvent = "";
            markStart(); record(); refreshCharts();
            ctx.toast(`Hazır başlanğıc: 40 dovşan + 6 tülkü (toxum ${seed}). Eyni toxum eyni gedişi verir.`, {kind: "ok"});
            ctx.changed();
        }

        // ── simulyasiya dövrü ─────────────────────────────────────────────
        stage.on("update", (dt, real) => {
            for (const f of floaters) f.age += real * 1.2;
            for (let i = floaters.length - 1; i >= 0; i--) if (floaters[i].age > 1) floaters.splice(i, 1);
            if (!dt) return;
            st.acc += dt * st.speed;
            let n = 0;
            while (st.acc >= M.H && n < 60) {
                for (const a of w.rabbits) { a.px = a.x; a.py = a.y; }
                for (const a of w.foxes) { a.px = a.x; a.py = a.y; }
                M.step(w);
                st.acc -= M.H; n++;
                if (Math.floor(w.day) !== st.lastDay) { st.lastDay = Math.floor(w.day); daily(); }
            }
            if (n >= 60) st.acc = 0;
            consumeLog();
        });

        function consumeLog() {
            for (const e of w.log) {
                if (e.cause === "born") { if (floaters.length < 24) floater(e.x, e.y - 18, "+", e.kind === "R" ? D.COL.R : D.COL.F); continue; }
                const c = st.causes[e.kind];
                c[e.cause] = (c[e.cause] || 0) + 1;
                if (e.cause === "tülkü") particles.emit({x: e.x, y: e.y - 6, count: 10, kind: "dot", color: "#e7dccb", speed: 70, spread: 6.28, life: 0.6, size: 2.6, drag: 2});
                else if (e.cause === "ov") { particles.emit({x: e.x, y: e.y - 8, count: 12, kind: "smoke", color: "#cbd5e1", speed: 30, spread: 6.28, life: 1.1, size: 9}); floater(e.x, e.y - 26, "×", "#b91c1c"); }
                else if (e.cause === "xəstəlik") particles.emit({x: e.x, y: e.y - 6, count: 8, kind: "smoke", color: "#bef264", speed: 20, spread: 6.28, life: 0.9, size: 7});
                else if (e.kind === "F" || floaters.length < 16) floater(e.x, e.y - 20, "×", "#64748b");
                if (st.sel && st.sel.id === e.id) st.selDeadAt = stage.time;
            }
            w.log.length = 0;
        }

        function record() {
            hist.push([Math.floor(w.day), w.rabbits.length, w.foxes.length, Math.round(M.grassCover(w) * 100)]);
            if (hist.length > 1500) hist.splice(0, hist.length - 1500);
        }

        function daily() {
            for (const k of ["R", "F"]) for (const c in st.causes[k]) st.causes[k][c] *= 0.93;
            const R = w.rabbits.length, F = w.foxes.length, day = w.day;
            if (st.started) record();
            if (st.started && day >= st.nextAuto) { census("avto"); st.nextAuto = Math.floor(day) + AUTO_EVERY; }
            if (st.lastDay % 2 === 0) refreshCharts();
            // tapşırıqlar
            const tr = st.tr;
            if (R >= 10 && F >= 2 && tr.placeDay == null) tr.placeDay = day;
            if (tr.placeDay != null && day - tr.placeDay >= 10) ctx.complete?.("place");
            if (tr.eventDay != null && day - tr.eventDay >= 30 && R + F > 0) ctx.complete?.("event");
            if (R >= 2) tr.hadR = true;
            if (F >= 2) tr.hadF = true;
            for (const [kind, n, had] of [["F", F, "hadF"], ["R", R, "hadR"]]) {
                if (tr[had] && n === 0) {
                    tr[had] = false;
                    tr.extinct = extinctionText(kind, st.causes);
                    resultNote.set(tr.extinct);
                    ctx.toast(kind === "F" ? "Tülkülər tükəndi!" : "Dovşanlar tükəndi!", {kind: "warn"});
                    ctx.complete?.("extinct");
                    if (st.tr.streak != null) st.tr.streak = null;
                }
            }
            if (R >= 10 && F >= 3) { if (tr.streak == null) tr.streak = day; else if (day - tr.streak >= 200) ctx.complete?.("stable"); }
            else tr.streak = null;
            if (st.lastDay % 5 === 0 && st.started) {
                const cyc = detectCycle(hist, st.d0);
                if (cyc && !tr.cycleSeen) {
                    tr.cycleSeen = true;
                    ctx.toast(`Dövr tamamlandı: tülkü piki dovşan pikindən ${cyc.lag} gün sonra gəldi.`, {kind: "ok"});
                    ctx.complete?.("cycle");
                }
            }
            if (st.sel?.dead && stage.time - st.selDeadAt > 2.5) st.sel = null;
        }

        function census(source) {
            if (!st.started) { if (source === "əl") ctx.toast("Əvvəlcə çəmənə heyvan buraxın.", {kind: "warn"}); return; }
            const ev = [w.drought > 0 ? "quraqlıq" : "", w.hunt > 0 ? "ov" : "", w.rabbits.some(a => a.inf === 1) ? "xəstəlik" : ""].filter(Boolean).join(", ");
            table.add([fmt(Math.floor(w.day), 0), w.rabbits.length, w.foxes.length, fmt(M.grassCover(w) * 100, 0), ev || "—", source]);
            if (source === "əl") {
                ctx.announce(`Siyahıyaalma: gün ${Math.floor(w.day)}, ${w.rabbits.length} dovşan, ${w.foxes.length} tülkü`);
                checkCensusTask();
                ctx.changed();
            }
        }
        function checkCensusTask() {
            const rows = table.rows().filter(r => r[5] === "əl");
            const days = rows.map(r => Number(String(r[0]).replace(",", ".")));
            const lag = lagEstimate(hist, st.d0), cyc = detectCycle(hist, st.d0);
            if (lag) read.set("lag", lag.lag);
            if (rows.length >= 8 && Math.max(...days) - Math.min(...days) >= 100) {
                resultNote.set(conclusion(lag, cyc));
                ctx.complete?.("census");
            } else if (rows.length) {
                resultNote.set(`Əl ilə siyahıyaalma: ${rows.length}/8, əhatə: ${Math.max(...days) - Math.min(...days)}/100 gün.`);
            }
        }

        // ── üst qat: lövhə, görünüş açarı, məlumat kartı, effektlər ────────
        stage.on("overlay", (g, s) => {
            hoverUi = uiAt(s.pointer);
            const sick = w.rabbits.reduce((n, a) => n + (a.inf === 1 ? 1 : 0), 0);
            const G = M.grassCover(w) * 100;
            D.hud(g, {day: w.day, R: w.rabbits.length, F: w.foxes.length, G, drought: w.drought, hunt: w.hunt, sick}, fmt, s.time, hoverUi === "census");
            D.viewSwitch(g, st.view, hoverUi === "view");
            if (w.drought > 0 && st.view === "meadow") {
                g.fillStyle = `rgba(250,204,21,${0.06 + 0.03 * Math.sin(s.time * 2)})`; g.fillRect(MEADOW.x, MEADOW.y, MEADOW.w, MEADOW.h);
            }
            if (w.hunt > 0 && st.view === "meadow") {
                for (const f of w.foxes) if ((f.id * 7 + Math.floor(s.time * 2)) % 9 === 0) D.crosshair(g, f.rx ?? f.x, (f.ry ?? f.y) - 10, 9);
            }
            if (st.view === "meadow") {
                g.textAlign = "center"; g.font = "900 16px system-ui, sans-serif";
                for (const f of floaters) {
                    g.globalAlpha = Math.max(0, 1 - f.age); g.fillStyle = f.color;
                    g.fillText(f.text, f.x, f.y - f.age * 22);
                }
                g.globalAlpha = 1;
                const a = st.sel;
                if (a) D.infoCard(g, a, a.rx ?? a.x, (a.ry ?? a.y) - 20, fmt, s.W);
                if (!w.rabbits.length && !w.foxes.length && !stage.dragging) {
                    kit.draw.tag(g, "Rəfdən dovşan və tülküləri bura sürükləyin", MEADOW.x + MEADOW.w / 2, MEADOW.y + MEADOW.h / 2, {size: 16, bg: "rgba(255,255,255,.9)"});
                }
            }
            read.set("day", Math.floor(w.day)); read.set("R", w.rabbits.length); read.set("F", w.foxes.length); read.set("G", G);
            read.set("co", st.tr.streak == null ? 0 : Math.floor(w.day - st.tr.streak));
        });

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "day", label: "Gün", digits: 0},
            {id: "G", label: "Ot örtüyü", unit: "%", digits: 0, color: D.COL.G},
            {id: "R", label: "Dovşan", digits: 0, color: D.COL.R},
            {id: "F", label: "Tülkü", digits: 0, color: D.COL.F},
            {id: "co", label: "Birgə yaşayış", unit: "gün", digits: 0},
            {id: "lag", label: "Tülkü gecikməsi", unit: "gün", digits: 0, color: D.COL.lv},
        ]);
        read.set("lag", "—");
        const resultNote = ctx.side.note(st.tr.extinct || "Nəticə: dalğaları izləyin və siyahıyaalma aparın.", "key");
        const view = ctx.side.section("Görünüş");
        const viewChips = view.chips({label: "Səhnə", options: [{value: "meadow", label: "Çəmən (agentlər)"}, {value: "model", label: "Model (LV, RK4)"}], value: st.view,
            onChange: v => { st.view = v; ctx.changed(); }});
        const lvChips = view.chips({label: "Model növü", options: [{value: true, label: "Loqistik şikar"}, {value: false, label: "Klassik LV"}], value: st.logistic,
            onChange: v => { st.logistic = v; st.odeKey = ""; ctx.changed(); }});
        const speedChips = view.chips({label: "Sürət (gün/s)", options: SPEEDS.map(v => ({value: v, label: `${v} gün/s`})), value: st.speed,
            onChange: v => { st.speed = v; ctx.changed(); }});
        const par = ctx.side.section("Parametrlər");
        const sliders = {
            bR: par.slider({label: "Dovşanın doğum sürəti", min: 0.02, max: 0.2, step: 0.01, value: w.p.bR, unit: "gün⁻¹", digits: 2, onInput: v => setP("bR", v), onChange: () => ctx.changed()}),
            bF: par.slider({label: "Tülkünün doğum sürəti", min: 0.01, max: 0.15, step: 0.01, value: w.p.bF, unit: "gün⁻¹", digits: 2, onInput: v => setP("bF", v), onChange: () => ctx.changed()}),
            rG: par.slider({label: "Otun bərpa sürəti", min: 0.05, max: 0.4, step: 0.01, value: w.p.rG, unit: "gün⁻¹", digits: 2, onInput: v => setP("rG", v), onChange: () => ctx.changed()}),
            eff: par.slider({label: "Tülkünün ov effektivliyi", min: 0.1, max: 1, step: 0.05, value: w.p.eff, format: v => `${fmt(v * 100, 0)} %`, onInput: v => setP("eff", v), onChange: () => ctx.changed()}),
        };
        function setP(k, v) { w.p[k] = v; st.odeKey = ""; }
        const groupChips = par.chips({label: "Bir dəfəyə buraxılan heyvan", options: GROUPS.map(v => ({value: v, label: String(v)})), value: st.group,
            onChange: v => { st.group = v; ctx.changed(); }});
        const ev = ctx.side.section("Hadisələr");
        const r1 = ev.row();
        r1.button({label: "Quraqlıq", onClick: () => applyToken("drought")});
        r1.button({label: "Xəstəlik", onClick: () => {
            const a = w.rabbits[Math.floor(Math.random() * w.rabbits.length)];
            if (a) applyToken("disease", {x: a.x, y: a.y}); else ctx.toast("Çəməndə dovşan yoxdur.", {kind: "warn"});
        }});
        const r2 = ev.row();
        r2.button({label: "Ov mövsümü", onClick: () => applyToken("hunt")});
        r2.button({label: "Yırtıcı gətir (+6)", onClick: introduce});
        const tools = ctx.side.section("Avadanlıq");
        const randPt = () => ({x: MEADOW.x + 80 + Math.random() * (MEADOW.w - 160), y: MEADOW.y + 60 + Math.random() * (MEADOW.h - 120)});
        const t1 = tools.row();
        t1.button({label: "Dovşan burax", onClick: () => applyToken("R", randPt())});
        t1.button({label: "Tülkü burax", onClick: () => applyToken("F", randPt())});
        const t2 = tools.row();
        t2.button({label: "Ot ləki", onClick: () => applyToken("grass", randPt())});
        t2.button({label: "Hasar", onClick: () => applyToken("fence", randPt())});
        t2.button({label: "Sututar", onClick: () => applyToken("water", randPt())});
        const t3 = tools.row();
        t3.button({label: "Hazır başlanğıc", onClick: () => preset(w.seed)});
        t3.button({label: "Siyahıya al", kind: "primary", onClick: () => census("əl")});
        const rep = ctx.side.section("Təkrarlanma", {note: "Toxum təsadüfi ədədlər generatorunu təyin edir: eyni toxum, parametrlər və hasar/sututar düzümü eyni gedişi verir."});
        const seedSlider = rep.slider({label: "Toxum", min: 1, max: 99, step: 1, value: Math.min(99, w.seed), digits: 0, onChange: v => { seedVal = v; }});
        let seedVal = seedSlider.get();
        rep.button({label: "Bu toxumla yenidən başla", onClick: () => preset(seedVal)});
        ctx.side.section("Necə işləyir").note("Rəfdəki nişanları çəmənə sürükləyin. Heyvana toxunun — yaşı və enerjisi görünəcək; onu tutub başqa yerə (və ya rəfə — götürmək üçün) aparmaq olar. Dovşanlar otla qidalanır, tülkülər dovşanları ovlayır; hər iki növ yalnız doyanda çoxalır. Hasar tülküləri saxlayır, dovşanlar altından keçir. «Model (LV)» görünüşü eyni parametrlərlə Lotka–Volterra tənliklərinin RK4 həllini göstərir.");

        const chartT = ctx.bottom.chart({title: "Say zamandan asılı olaraq: dovşan (göy), tülkü (narıncı), ot % (yaşıl)", x: {label: "gün"}, y: {label: "say / ot %", min: 0},
            series: [{id: "R", label: "Dovşan", color: D.COL.R}, {id: "F", label: "Tülkü", color: D.COL.F}, {id: "G", label: "Ot %", color: D.COL.G}], height: 200});
        const chartP = ctx.bottom.chart({title: "Faza portreti: tülkü — dovşan (kəsik xətlər: LV tarazlığı)", x: {label: "dovşan", min: 0}, y: {label: "tülkü", min: 0},
            series: [{id: "path", label: "Agentlər", color: D.COL.lv}, {id: "now", label: "İndi", color: D.COL.F, type: "dots"}], height: 200});
        const table = ctx.bottom.table({columns: ["Gün", "Dovşan", "Tülkü", "Ot, %", "Hadisə", "Qeyd"], max: 60});
        if (saved.rows) table.load(saved.rows);

        function refreshCharts() {
            const H = hist.filter(h => h[0] >= st.d0 - 0.01);
            const step = Math.max(1, Math.ceil(H.length / 400));
            const pick = H.filter((_, i) => i % step === 0 || i === H.length - 1);
            chartT.set("R", pick.map(h => [h[0], h[1]])); chartT.set("F", pick.map(h => [h[0], h[2]])); chartT.set("G", pick.map(h => [h[0], h[3]]));
            const x0 = Math.floor((pick[0]?.[0] ?? 0) / 20) * 20, x1 = Math.max(x0 + 120, pick.at(-1)?.[0] ?? 0);
            const eq = M.lvEquilibrium(M.lvParams(w), st.logistic);
            let ym = 100, rm = Math.max(20, eq.R), fm = Math.max(8, eq.F);
            for (const h of pick) { ym = Math.max(ym, h[1], h[2]); rm = Math.max(rm, h[1]); fm = Math.max(fm, h[2]); }
            chartT.axes({min: x0, max: x0 + Math.ceil((x1 - x0) / 40) * 40}, {min: 0, max: Math.ceil(ym / 20) * 20});
            chartP.axes({min: 0, max: Math.ceil(rm * 1.05 / 20) * 20}, {min: 0, max: Math.ceil(fm * 1.1 / 4) * 4});
            // faza yolu: 5 günlük sürüşkən ortalama (tam ədəd sıçrayışlarını hamarlayır)
            const tail = H.slice(-600), path = [];
            for (let i = 0; i < tail.length; i += step) {
                let r = 0, f = 0, n = 0;
                for (let k = Math.max(0, i - 4); k <= i; k++) { r += tail[k][1]; f += tail[k][2]; n++; }
                path.push([r / n, f / n]);
            }
            chartP.set("path", path);
            chartP.set("now", [[w.rabbits.length, w.foxes.length]]);
            chartP.guides([{x: eq.R, color: "rgba(234,88,12,.6)"}, {y: eq.F, color: "rgba(37,99,235,.6)"}]);
        }
        refreshCharts();
        if (st.tr.extinct) resultNote.set(st.tr.extinct);
        if (!ctx.saved) ctx.hint("Rəfdən dovşan və tülküləri çəmənə sürükləyin — və ya «Hazır başlanğıc» düyməsini basın.");

        return {
            save() {
                const step = Math.max(1, Math.ceil(hist.length / 700));
                return {
                    world: M.serialize(w), view: st.view, logistic: st.logistic, speed: st.speed, group: st.group, d0: st.d0,
                    started: st.started, nextAuto: st.nextAuto, lastEvent: st.lastEvent, tr: {...st.tr},
                    hist: hist.filter((_, i) => i % step === 0 || i === hist.length - 1), rows: table.rows(),
                };
            },
            reset() {
                w = M.createWorld(M.SEED);
                Object.assign(st, {view: "meadow", logistic: true, speed: 4, group: 3, d0: 0, started: false, nextAuto: AUTO_EVERY, acc: 0, lastDay: 0,
                    sel: null, ode: [], odeKey: "", lastEvent: "", causes: {R: {}, F: {}}});
                st.tr = {placeDay: null, eventDay: null, hadR: false, hadF: false, streak: null, extinct: ""};
                hist = []; floaters.length = 0; table.clear();
                for (const k of Object.keys(sliders)) sliders[k].set(M.DEF[k]);
                viewChips.set("meadow"); lvChips.set(true); speedChips.set(4); groupChips.set(3); seedSlider.set(M.SEED); seedVal = M.SEED;
                read.set("lag", "—"); resultNote.set("Nəticə: dalğaları izləyin və siyahıyaalma aparın.");
                refreshCharts();
                ctx.hint("Rəfdən dovşan və tülküləri çəmənə sürükləyin — və ya «Hazır başlanğıc» düyməsini basın.");
            },
            destroy() {},
        };
    },
};
