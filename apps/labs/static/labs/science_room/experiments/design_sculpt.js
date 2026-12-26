// Dizayn · «Heykəl düzəltmə»: gil parçasını fırçalarla və dulus çarxında formaya salmaq, material və işıq seçmək,
// nümunə silueti ilə tutuşdurmaq, həcm / kütlə / dayanıqlığı ölçmək. Şəbəkə — design_sculpt_mesh.js, ölçmələr — _model.js,
// formalar — _shapes.js, three.js səhnəsi — _scene.js, şeyder — _look.js, səhnə düymələri — _hud.js.
import {createClay, setShape, beginStroke, endStroke, cancelStroke, undo, redo, dab, beginGrab, moveGrab, endGrab, areaNormal, raycast, wheelDab, wheelStretch, profile, freeTopo, TOOLS, TOP} from "./design_sculpt_mesh.js";
import {STARTS, TARGETS, SHAPE_V, startShape, targetShape} from "./design_sculpt_shapes.js";
import {CM, MATERIALS, NEED, TASKS, measure, mass, hollow, smoothness, symmetry, changed, views, overlap, judge, guess, cleanName, finishBlock, encode, decode} from "./design_sculpt_model.js";
import {createScene} from "./design_sculpt_scene.js";
import {createHud, TOOL_NAMES} from "./design_sculpt_hud.js";
import {isNarrow} from "./design_ui.js";

const VIEW = {front: [0, 1.5], three: [0.55, 1.32], side: [Math.PI / 2, 1.5], back: [Math.PI, 1.4]}, FIRST = {sphere: 0.5, bust: 0.55, vase: 0.5, ram: 1.05};
const DEFAULT = {tool: "add", size: 0.26, power: 0.55, mirror: true, wheel: false, mat: "clay", az: -42, el: 42, name: "", target: "none", guide: false, solved: false};
const num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d), pick = (v, set, d) => (typeof v === "string" && Object.hasOwn(set, v) ? v : d);
const CRAFT = {
    carve: ["Oyma", "Bütöv daşdan və ya ağacdan artıq hissə götürülür. Qopan parça geri qayıtmır, ona görə usta əvvəlcə iri müstəviləri açır, incə detallara sonda keçir.", "Burada: «Yon» və «Bıçaq» alətləri."],
    model: ["Yapma", "Gil və ya mum hissə-hissə əlavə edilir, sıxılır və hamarlanır. Səhvi düzəltmək asandır. Bişiriləcək gil fiqurun divarı çox qalın saxlanmır: qalın yer qeyri-bərabər quruyur və çatlaya bilər.", "Burada: «Əlavə et», «Sıx», «Dart», «Hamarla» və dulus çarxı."],
    cast: ["Tökmə", "İtirilmiş mum üsulu: 1) modelin mumdan nüsxəsi hazırlanır; böyük heykəldə mum nazik qatdır, içində özək olur; 2) mum odadavamlı qəliblə örtülür; 3) qızdırılanda mum əriyib axır və boşluq qalır; 4) boşluğa ərimiş bürünc tökülür; 5) soyuyandan sonra qəlib sındırılır, səth təmizlənib cilalanır.", "Böyük bürünc heykəllər adətən içi boş olur — bütöv və boş kütləni yan paneldə müqayisə edin."],
};

export default {
    id: "design_sculpt",
    title: "Heykəl düzəltmə",
    goal: "Gil özəyi yonun, yapışdırın, dulus çarxında fırladın; sonra material və işıq seçib heykəlin həcmini, kütləsini və dayanıqlığını ölçün.",
    renderer: "three",
    tasks: TASKS,
    mount(ctx) {
        const phone = isNarrow(), fmt = ctx.kit.fmt, host = ctx.viewport, st = {...DEFAULT}, saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        if (phone) host.style.aspectRatio = "600 / 720";
        const scene = createScene(ctx, {phone}), still = !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        let S, m, full = {smooth: 0, sym: 0, share: 0}, V0 = 1, target = null, iou = null, sil = null, turnMode = false, rot = 0, show = 0, alive = true, raf = 0, last = 0, measuredAt = 0, clean = null, cleanV = -1, soundAt = 0;

        // ── vəziyyət ────────────────────────────────────────────────────
        function volume0() { V0 = measure({...S, pos: S.start}).V; }
        function load(d) {
            const kind = pick(d?.kind, STARTS, "bust"), lvl = d?.shape?.l === 5 || d?.shape?.l === 6 ? d.shape.l : phone ? 5 : 6;
            Object.assign(st, DEFAULT, d ? {tool: TOOLS.includes(d.tool) ? d.tool : "add", size: num(d.size, 0.08, 0.6, 0.26), power: num(d.power, 0.1, 1, 0.55), mirror: d.mirror !== false, wheel: !!d.wheel, mat: pick(d.mat, MATERIALS, "clay"), az: num(d.az, -180, 180, -42), el: num(d.el, 10, 80, 42), name: cleanName(d.name), target: pick(d.target, TARGETS, "none"), guide: !!d.guide, solved: !!d.solved} : {});
            const start = startShape(kind, lvl), pos = d?.sv === SHAPE_V ? decode(d.shape, start) : null; S = createClay(lvl, kind, start);
            if (pos) { const base = S.start; S = createClay(lvl, kind, pos); S.start = base; S.mirrored = num(d.mirrored, 0, 999, 0) | 0; }
            volume0(); scene.setClay(S); clean = null; rot = 0; show = 0;
            const g = scene.orbit.goal; g.theta = d?.cam ? num(d.cam[0], -60, 60, 0.5) : FIRST[kind]; g.phi = d?.cam ? num(d.cam[1], 0.12, 1.62, 1.32) : 1.32; g.zoom = d?.cam ? num(d.cam[2], 0.4, 1.5, 1) : 1; Object.assign(scene.orbit, {theta: g.theta, phi: g.phi, zoom: g.zoom});
        }
        function setTarget(k) {
            st.target = k; if (k === "none") { target = null; scene.setTarget(null); return; }
            const pos = targetShape(k, 5), t = createClay(5, k, pos); target = {level: 5, pos, nor: t.nor, sil: views(t)}; scene.setTarget(target);
        }

        // ── ölçmə və tapşırıqlar ────────────────────────────────────────
        function light() { m = measure(S); if (target) { const v = views(S); sil = [v, target.sil]; iou = overlap(v, target.sil); } else sil = iou = null; scene.guides(st.guide, m); readouts(); measuredAt = performance.now(); }
        function heavy() {
            light(); full = {smooth: smoothness(S), sym: symmetry(S), share: changed(S)};
            for (const id of judge(S, m, {iou: st.target === "amphora" ? iou : null, V0, ...full})) ctx.complete?.(id);
            readouts(); const pr = profile(S), line = p => Array.from({length: 40}, (_, i) => { const y = (i + 0.5) / 40 * p.top; return [p.at(y) * CM, y * CM]; }); chart.set("now", line(pr)); chart.set("goal", target ? line(target.prof ??= profile({pos: target.pos, nor: target.nor})) : []);
            invalidate();
        }
        const kg = v => (v >= 100 ? fmt(v, 0) : fmt(v, 1));
        function readouts() {
            read.set("vol", m.litres); read.set("h", m.height); read.set("wd", `${fmt(m.width, 0)} × ${fmt(m.depth, 0)} sm`); read.set("mass", st.solved ? `${kg(mass(m, st.mat))} kq` : "proqnoz verin"); read.set("hol", st.solved ? `${kg(hollow(m, st.mat))} kq` : "—");
            read.set("tip", m.tip > 0 ? `${fmt(m.tip, 1)}°` : "aşır"); read.set("reach", m.reach); read.set("smooth", full.smooth); read.set("sym", full.sym); read.set("share", full.share); read.set("iou", iou == null ? "—" : `${fmt(iou, 1)} %`);
        }
        const verdict = () => (m.tip >= NEED.tip ? ["dayanıqlı", "#1d9a6c"] : m.tip >= 5 ? ["az dayanıqlı", "#c98a12"] : ["dayanıqsız", "#d0342c"]);

        // ── kadr ─────────────────────────────────────────────────────────
        function invalidate() { if (alive && !raf) raf = requestAnimationFrame(frame); }
        function frame(now) {
            raf = 0; if (!alive) return; const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now; let busy = false;
            if (show > 0) { show -= dt; scene.orbit.goal.theta += dt * 1.05; busy = true; }
            const speed = ctx.time?.paused ? 0 : (ctx.time?.scale ?? 1);
            if (st.wheel) { if (speed && !still) { rot = (rot + dt * 3.4 * speed) % (Math.PI * 2); busy = true; } }
            else if (rot) { const to = rot > Math.PI ? Math.PI * 2 : 0; rot += (to - rot) * Math.min(1, dt * 14); if (Math.abs(rot - to) < 0.01) rot = 0; else busy = true; }
            if (gesture?.frame?.()) busy = true;
            if (scene.crumbStep(dt)) busy = true; if (scene.glide(dt)) busy = true;
            if (gesture?.sculpt && now - measuredAt > 160) light();
            scene.spin(rot); scene.place(); scene.render(); hud.paint(scene.over, scene.size);
            if (busy && host.isConnected && !document.hidden) invalidate();
        }

        // ── yonma ────────────────────────────────────────────────────────
        let gesture = null, pinch = null; const fingers = new Map(), brush = () => st.size, noise = () => { const n = performance.now(); if (n - soundAt < 130) return; soundAt = n; const hard = st.mat !== "clay"; ctx.sound?.play(st.tool === "smooth" || !hard ? "tick" : "clink", {volume: hard ? 0.16 : 0.22, pitch: 0.7 + Math.random() * 0.4}); };
        const hitAt = p => { const r = scene.ray(p.x, p.y); return raycast(S, r.o, r.d); };
        /** Çarx müstəvisi: oxdan məsafə r və hündürlük y. */
        function onWheel(p) { const {o, d} = scene.ray(p.x, p.y), k = Math.hypot(o[0], o[2]) || 1, nx = o[0] / k, nz = o[2] / k, t = -(o[0] * nx + o[2] * nz) / (d[0] * nx + d[2] * nz || -1e-6); return {r: Math.abs((o[0] + d[0] * t) * nz - (o[2] + d[2] * t) * nx), y: o[1] + d[1] * t}; }
        function sculpt(p0, e) {
            const hit = hitAt(p0); if (!hit) return null; const R = brush(), mirror = st.mirror, press = q => (q?.pointerType === "pen" && q.pressure ? 0.3 + q.pressure : 1); let want = null, at = hit.p, force = press(e), rest = 0; beginStroke(S, {mirror});
            if (st.tool === "grab") {
                const g = beginGrab(S, hit.p, hit.n, R * 1.35, mirror), n = scene.ray(scene.size.w / 2, scene.size.h / 2).d, on = q => { const r = scene.ray(q.x, q.y), t = n.reduce((s, x, i) => s + x * (hit.p[i] - r.o[i]), 0) / n.reduce((s, x, i) => s + x * r.d[i], 0); return r.o.map((x, i) => x + r.d[i] * t); };
                return {sculpt: true, move(q) { want = q; }, frame() { if (!want) return false; const a = on(want); want = null; moveGrab(S, g, a[0] - hit.p[0], a[1] - hit.p[1], a[2] - hit.p[2]); scene.cursor({p: a, n: hit.n}, R, mirror); return true; }, up() { this.frame(); endGrab(S, g); endStroke(S); }};
            }
            const one = (c, n) => { dab(S, st.tool, c, areaNormal(S, c, n, R), R, Math.min(1, st.power * force), {mirror}); if (st.tool === "carve" || st.tool === "knife") scene.chip(c, n, 2); noise(); };
            one(hit.p, hit.n); scene.cursor(hit, R, mirror);
            return {sculpt: true, move(q, ev) { want = q; force = press(ev); }, frame() {
                if (!want) return false; const h = hitAt(want); want = null; if (!h) return true; const d = Math.hypot(h.p[0] - at[0], h.p[1] - at[1], h.p[2] - at[2]), step = R * 0.22, k = Math.min(12, Math.floor((d + rest) / step));
                for (let i = 1; i <= k; i++) { const t = Math.min(1, (i * step - rest) / (d || 1)); one(at.map((x, c) => x + (h.p[c] - x) * t), h.n); }
                rest = k >= 12 ? 0 : d + rest - k * step; at = h.p; scene.cursor(h, R, mirror); return true;
            }, up() { this.frame(); endStroke(S); }};
        }
        function pottery(p0) {
            const pr = profile(S); let q = onWheel(p0); if (q.y < -0.12 || q.y > pr.top + 0.3 || q.r > pr.at(Math.min(q.y, pr.top)) + 0.35) return null; beginStroke(S); const lift = q.y > pr.top - 0.12, grip = q.y - pr.top;
            return {sculpt: true, move(p) { q = onWheel(p); }, frame() {
                if (lift) { const top = m.height / CM, s = Math.max(0.93, Math.min(1.07, (q.y - grip) / top)); if (Math.abs(s - 1) > 0.002) { wheelStretch(S, s); m = {...m, height: m.height * s}; } scene.wheelRing(Math.min(TOP, q.y), 0.5); }
                else { const y = Math.max(0.02, q.y); wheelDab(S, y, q.r, 0.1 + brush() * 0.75, 0.1 + st.power * 0.45); scene.wheelRing(y, Math.max(0.06, q.r)); } noise(); return true;
            }, up() { this.frame(); endStroke(S); }};
        }
        const orbiting = p0 => { let l = p0; show = 0; return {move(p) { scene.turn((p.x - l.x) * 0.0085, (p.y - l.y) * 0.007); l = p; }, up() { ctx.changed?.(); }}; };
        const local = e => { const r = scene.canvas.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; }, C = scene.canvas;
        function finish() { const g = gesture; gesture = null; if (!g) return; g.up?.(); scene.cursor(null); if (g.sculpt) after(); invalidate(); }
        const after = () => { heavy(); buttons(); ctx.changed?.(); };
        function down(e) {
            const p = local(e), {w, h} = scene.size; C.focus({preventScroll: true}); const r = fingers.size ? null : hud.at(p.x, p.y, w, h); if (r) { hud.press(r); e.preventDefault(); return; }
            fingers.set(e.pointerId, p); try { C.setPointerCapture(e.pointerId); } catch { /* göstərici artıq buraxılıb */ }
            if (fingers.size === 2) { if (gesture?.sculpt) { cancelStroke(S); light(); } gesture = null; scene.cursor(null); const [a, b] = [...fingers.values()]; pinch = {d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; }
            else if (fingers.size === 1) { const free = turnMode || e.button > 0 || Math.abs(rot) > 0 && !st.wheel; gesture = (free ? null : st.wheel ? pottery(p) : sculpt(p, e)) || orbiting(p); if (gesture.sculpt) show = 0; else C.dataset.grabbing = ""; }
            e.preventDefault(); invalidate();
        }
        function move(e) {
            const p = local(e), {w, h} = scene.size;
            if (fingers.has(e.pointerId)) {
                fingers.set(e.pointerId, p);
                if (pinch && fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; scene.zoom(pinch.d / d); scene.turn((x - pinch.x) * 0.007, (y - pinch.y) * 0.006); pinch = {d, x, y}; }
                else gesture?.move(p, e); invalidate(); return;
            }
            if (e.pointerType === "touch") return; const r = hud.at(p.x, p.y, w, h); if (hud.setHover(r)) invalidate(); C.style.cursor = r ? "pointer" : turnMode ? "grab" : "crosshair";
            hoverAt = r || turnMode || st.wheel ? null : p; if (!hoverWait) { hoverWait = true; requestAnimationFrame(() => { hoverWait = false; if (!alive || gesture) return; scene.cursor(hoverAt ? hitAt(hoverAt) : null, brush(), st.mirror); invalidate(); }); }
        }
        let hoverAt = null, hoverWait = false;
        function up(e) { if (!fingers.delete(e.pointerId)) return; if (fingers.size < 2 && pinch) { pinch = null; ctx.changed?.(); } if (!fingers.size) { delete C.dataset.grabbing; finish(); } }
        function leave() { if (!gesture) { scene.cursor(null); hud.setHover(null); hoverAt = null; invalidate(); } }
        function wheel(e) { e.preventDefault(); scene.zoom(Math.exp(e.deltaY * 0.0012)); ctx.changed?.(); invalidate(); }
        function key(e) {
            const k = e.key, z = k.toLowerCase();
            if ((e.ctrlKey || e.metaKey) && (z === "z" || z === "y")) step(z === "y" || e.shiftKey ? "redo" : "undo"); else if (e.ctrlKey || e.metaKey || e.altKey) return;
            else if (k >= "1" && k <= "6") act("tool", TOOLS[k - 1]); else if (k === "ArrowLeft") scene.turn(0.14, 0); else if (k === "ArrowRight") scene.turn(-0.14, 0); else if (k === "ArrowUp") scene.turn(0, 0.1); else if (k === "ArrowDown") scene.turn(0, -0.1);
            else if (k === "+" || k === "=") scene.zoom(0.9); else if (k === "-") scene.zoom(1.1); else if (k === "[" || k === "]") { st.size = num(st.size + (k === "]" ? 0.04 : -0.04), 0.08, 0.6, 0.26); sizeS.set(st.size * CM); }
            else if (k === "Enter") { const p = {x: scene.size.w / 2, y: scene.size.h / 2}, g = st.wheel ? null : sculpt(p); if (g) { g.up(); scene.cursor(null); after(); } } else return;
            e.preventDefault(); invalidate();
        }
        const menu = e => e.preventDefault(), EV = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["pointerleave", leave], ["wheel", wheel], ["keydown", key], ["contextmenu", menu]];
        EV.forEach(([n, f]) => C.addEventListener(n, f, n === "wheel" ? {passive: false} : undefined));

        // ── əməllər ──────────────────────────────────────────────────────
        function step(way) { if (gesture) return; if (!(way === "undo" ? undo(S) : redo(S))) return ctx.toast?.(way === "undo" ? "Geri alınacaq addım qalmayıb." : "İrəli alınacaq addım yoxdur.", {kind: "warn"}); volume0(); kindC.set(S.kind); ctx.sound?.play("pop", {volume: 0.4}); after(); }
        function act(id, v) {
            if (id === "tool") { st.tool = v; turnMode = false; if (st.wheel) act("wheel"); toolC.set(v); } else if (id === "turn") { turnMode = v; scene.cursor(null); }
            else if (id === "mirror") { st.mirror = !st.mirror; mirrorT.set(st.mirror); } else if (id === "wheel") { st.wheel = !st.wheel; wheelT.set(st.wheel); scene.cursor(null); if (st.wheel) turnMode = false; }
            else return step(id); ctx.sound?.play("tick", {volume: 0.5}); ctx.changed?.(); invalidate();
        }
        function choose(kind) { if (gesture) finish(); setShape(S, kind, startShape(kind, S.level)); volume0(); scene.orbit.goal.theta = FIRST[kind]; after(); }
        const plaque = () => { scene.title(st.name || "Adsız əsər", `${MATERIALS[st.mat].label.toLocaleLowerCase("az")} · WCU`); invalidate(); };
        function material(k) { st.mat = k; scene.skin(k); plaque(); rhoN.set(rhoText()); if (m) readouts(); invalidate(); }
        const rhoText = () => `${MATERIALS[st.mat].label}: sıxlıq ≈ ${fmt(MATERIALS[st.mat].rho)} q/sm³ (${MATERIALS[st.mat].note}).`;
        const hud = createHud(ctx.kit, {phone, act, get: () => ({tool: st.tool, turn: turnMode, mirror: st.mirror, wheel: st.wheel, canUndo: S.past.length > 0, canRedo: S.future.length > 0, iou, sil, tone: verdict()[1],
            status: turnMode ? (phone ? "Sürükləyin — baxış dönür" : "Sürükləyin — baxış dönür, təkər — yaxınlaşma") : st.wheel ? (phone ? "Kənarı və ya təpəni çəkin" : "Kənarı içəri-bayıra çəkin, təpəni yuxarı dartın") : `${fmt(m.height, 0)} sm · ${fmt(m.litres, 1)} l · ${verdict()[0]}`})});

        // ── yan panel ────────────────────────────────────────────────────
        const opt = (o, f = x => x) => Object.entries(o).map(([value, x]) => ({value, label: f(x), color: x.color})), P = ctx.side.section("Alət");
        const toolC = P.chips({label: "Fırça", options: opt(TOOL_NAMES), value: st.tool, onChange: v => act("tool", v)});
        const sizeS = P.slider({label: "Fırçanın radiusu", min: 1.6, max: 12, step: 0.2, value: st.size * CM, unit: "sm", digits: 1, onInput: v => { st.size = v / CM; }, onChange: () => ctx.changed?.()});
        const powS = P.slider({label: "Güc", min: 10, max: 100, step: 5, value: st.power * 100, unit: "%", digits: 0, onInput: v => { st.power = v / 100; }, onChange: () => ctx.changed?.()});
        const mirrorT = P.toggle({label: "Güzgü simmetriyası", value: st.mirror, onChange: () => act("mirror")}), wheelT = P.toggle({label: "Dulus çarxı", value: st.wheel, onChange: () => act("wheel")});
        const R1 = P.row(), undoB = R1.button({label: "Geri al", onClick: () => step("undo")}), redoB = R1.button({label: "İrəli al", onClick: () => step("redo")}), buttons = () => { undoB.disable(!S.past.length); redoB.disable(!S.future.length); };
        const F = ctx.side.section("Forma"), kindC = F.chips({label: "Başlanğıc (geri almaq olar)", options: opt(STARTS), value: "bust", onChange: choose});
        const targetC = F.chips({label: "Hədəf silueti", options: opt(TARGETS), value: st.target, onChange: k => { setTarget(k); heavy(); ctx.changed?.(); }});
        const VP = F.row(); for (const [k, label] of [["front", "Öndən"], ["three", "Yarımdöngə"], ["side", "Yandan"], ["back", "Arxadan"]]) VP.button({label, onClick: () => { const g = scene.orbit.goal, t = VIEW[k][0]; show = 0; g.theta += ((t - g.theta) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI; g.phi = VIEW[k][1]; invalidate(); }});
        const L = ctx.side.section("Material və işıq"), matC = L.chips({label: "Material", options: opt(MATERIALS, x => x.label), value: st.mat, onChange: k => { material(k); ctx.changed?.(); }}), rhoN = L.note(rhoText());
        const relight = () => { scene.light(st.az, st.el); invalidate(); }, azS = L.slider({label: "İşığın istiqaməti", min: -180, max: 180, step: 2, value: st.az, unit: "°", digits: 0, onInput: v => { st.az = v; relight(); }, onChange: () => ctx.changed?.()}), elS = L.slider({label: "İşığın hündürlüyü", min: 10, max: 80, step: 1, value: st.el, unit: "°", digits: 0, onInput: v => { st.el = v; relight(); }, onChange: () => ctx.changed?.()});
        const D = ctx.side.section("Ölçmələr"), read = D.readouts([{id: "vol", label: "Həcm", unit: "l", digits: 2}, {id: "h", label: "Hündürlük", unit: "sm", digits: 1}, {id: "wd", label: "En × dərinlik"}, {id: "mass", label: "Kütlə (bütöv)"}, {id: "hol", label: "Boş tökmə, divar 5 mm"}, {id: "tip", label: "Aşma bucağı"}, {id: "reach", label: "Yana artıq çıxıntı", unit: "sm", digits: 1}, {id: "smooth", label: "Hamarlıq", unit: "%", digits: 0}, {id: "sym", label: "Simmetriya", unit: "%", digits: 0}, {id: "share", label: "Dəyişmiş səth", unit: "%", digits: 0}, {id: "iou", label: "Siluet"}]);
        const guideT = D.toggle({label: "Kütlə mərkəzi və dayaq", value: st.guide, onChange: v => { st.guide = v; scene.guides(v, m); ctx.changed?.(); invalidate(); }});
        D.note("Aşma bucağı — heykəli neçə dərəcə əysək, kütlə mərkəzi dayağın kənarından çıxar.");
        const massI = D.input({label: "Kütlə proqnozunuz", placeholder: "məsələn, 25,3", prefix: "kq", submitLabel: "Yoxla", maxLength: 10, hint: "Kütlə (kq) = həcm (l) × sıxlıq (q/sm³)", onSubmit: v => { const r = guess(v, m, st.mat); if (!r.ok) { massI.message(r.why, "error"); ctx.sound?.play("error", {volume: 0.4}); return; } st.solved = true; massI.message(`Düzdür: ${kg(mass(m, st.mat))} kq.`, "ok"); ctx.sound?.play("ding"); ctx.complete?.("kutle-proqnoz"); readouts(); ctx.changed?.(); invalidate(); }});
        const W = ctx.side.section("Lövhə"), nameI = W.input({label: "Əsərin adı", placeholder: "Adsız əsər", mono: false, maxLength: 36, onInput: v => { st.name = cleanName(v); plaque(); ctx.changed?.(); }});
        W.button({label: "Əsəri tamamla", kind: "primary", onClick() { heavy(); const why = finishBlock(st.name, full.share, m); if (why) { ctx.toast?.(why, {kind: "warn"}); return; } st.wheel = false; wheelT.set(false); scene.cursor(null); scene.orbit.goal.phi = 1.36; scene.orbit.goal.zoom = 1; show = still ? 0 : 6; ctx.sound?.play("ding"); ctx.complete?.("eser-lovhe"); ctx.announce?.(`«${st.name}» tamamlandı.`); ctx.changed?.(); invalidate(); }});

        // ── aşağı panel ──────────────────────────────────────────────────
        const B = ctx.bottom.section("Profil"), chart = B.chart({title: "Hündürlük üzrə orta radius", x: {label: "radius, sm", min: 0, max: 24}, y: {label: "hündürlük, sm", min: 0, max: 62}, height: 210, series: [{id: "goal", label: "Hədəf", color: "#2f7fd0"}, {id: "now", label: "Forma", color: "#c2452d"}]}); B.legend([{color: "#c2452d", label: "sizin forma"}, {color: "#2f7fd0", label: "hədəf"}]);
        const J = ctx.bottom.section("Ölçmə jurnalı"), table = J.table({columns: ["Material", "Həcm, l", "Hündürlük, sm", "Kütlə, kq", "Aşma, °"], max: 20}); J.button({label: "Ölçməni yaz", onClick() { table.add([MATERIALS[st.mat].label, fmt(m.litres, 2), fmt(m.height, 1), st.solved ? kg(mass(m, st.mat)) : "?", fmt(m.tip, 1)]); ctx.sound?.play("tick"); ctx.changed?.(); }});
        const K = ctx.bottom.section("Heykəl necə yaranır"), craft = K.chips({options: Object.entries(CRAFT).map(([value, x]) => ({value, label: x[0]})), value: "carve", onChange: k => { textN.set(CRAFT[k][1]); hereN.set(CRAFT[k][2]); }}), textN = K.note(CRAFT[craft.get()][1]), hereN = K.note(CRAFT[craft.get()][2]);

        function sync() {
            toolC.set(st.tool); sizeS.set(st.size * CM); powS.set(st.power * 100); mirrorT.set(st.mirror); wheelT.set(st.wheel); kindC.set(S.kind); targetC.set(st.target); matC.set(st.mat); azS.set(st.az); elS.set(st.el); guideT.set(st.guide); nameI.set(st.name); massI.set(""); massI.message("");
            setTarget(st.target); material(st.mat); relight(); heavy(); buttons(); invalidate();
        }
        const ro = new ResizeObserver(() => { scene.resize(); invalidate(); }); ro.observe(host); scene.resize(); scene.onRestore = invalidate;
        const seen = () => { if (!document.hidden) invalidate(); }; document.addEventListener("visibilitychange", seen);
        const full2 = () => { if (phone) host.style.aspectRatio = document.fullscreenElement ? "" : "600 / 720"; }; document.addEventListener("fullscreenchange", full2);
        load(saved); table.load(saved?.log); sync();

        return {
            save() {
                if (!clean || cleanV !== S.version) { clean = encode(S); cleanV = S.version; }
                const {theta, phi, zoom} = scene.orbit.goal, r = v => Math.round(v * 1000) / 1000;
                return {v: 1, sv: SHAPE_V, kind: S.kind, shape: clean, mirrored: S.mirrored, tool: st.tool, size: r(st.size), power: st.power, mirror: st.mirror, wheel: st.wheel, mat: st.mat, az: st.az, el: st.el, name: st.name, target: st.target, guide: st.guide, solved: st.solved, cam: [r(theta % (Math.PI * 2)), r(phi), r(zoom)], log: table.rows()};
            },
            reset() { gesture = null; turnMode = false; load(null); table.clear(); sync(); },
            onPause: invalidate,
            /** Yalnız heykəlin təmiz kadrı — qabıqdakı «Sərgiyə göndər» üçün. */
            picture: () => scene.picture(1600),
            destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener("visibilitychange", seen); document.removeEventListener("fullscreenchange", full2); EV.forEach(([n, f]) => C.removeEventListener(n, f)); host.style.aspectRatio = ""; scene.destroy(); freeTopo(); },
        };
    },
};
