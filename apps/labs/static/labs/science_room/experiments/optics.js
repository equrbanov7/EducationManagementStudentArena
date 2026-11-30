// Fizika · İşığın sınması. Lazer/şüa qutusunu masada sürükləyin və arxa dəstəyindən fırladın,
// rəfdən şüşə lövhə, yarımdairəvi lövhə, prizma, toplayıcı/səpici linza, güzgü götürüb masaya qoyun,
// materialı (hava, su, şüşə, flint, almaz) və ətraf mühiti dəyişin, transportiri şüanın düşdüyü
// nöqtəyə qoyub i və r bucaqlarını ölçün, işıqlanan oxu linzanın qarşısına qoyub xəyalı görün.
// Model (ətraflı: optics_trace.js): 2D şüa izləmə, hər səthdə Snellius qanunu n₁ sin i = n₂ sin r,
// Frenel düsturları ilə əks olunan/sınan intensivlik, tam daxili qayıdış (sin i > n₂/n₁),
// Koşi dispersiyası n(λ) = A + B/λ², sferik səthli linzalar, xəyal: 1/d + 1/f = 1/F.
import * as T from "./optics_trace.js";
import {createDraw, TABLE_H} from "./optics_draw.js";
import {createScene, MAX_ELEMENTS} from "./optics_scene.js";
import {createFeel} from "./optics_feel.js";

const DEG = Math.PI / 180;
const WHITE = Array.from({length: 25}, (_, i) => 400 + i * 12.5);
const COLORS = [
    {value: "red", label: "Qırmızı", nm: 650, color: "#ef4444"},
    {value: "green", label: "Yaşıl", nm: 532, color: "#22c55e"},
    {value: "blue", label: "Mavi", nm: 450, color: "#3b82f6"},
    {value: "violet", label: "Bənövşəyi", nm: 405, color: "#8b5cf6"},
    {value: "white", label: "Ağ işıq", color: "#f8fafc"},
];
const AMBIENTS = [{value: "air", label: "Hava"}, {value: "water", label: "Su"}];
const LENS_COLOR = "#fbbf24";

function defaults() {
    return {
        laser: {x: 230, y: 170, rot: 8 * DEG, on: true, nm: 650, white: false, bundle: false},
        ambient: "air",
        elements: [{id: "e1", type: "rect", x: 560, y: 330, rot: 0, mat: "glass", R: 180}],
        sel: "e1", nextId: 2,
        prot: {placed: false, x: 600, y: 300, rot: 0, att: null},
        obj: {placed: false, x: 220, y: 360, h: 60},
        view: {labels: true, weak: true, focus: true, flow: true},
        meas: [],
    };
}

export default {
    id: "optics",
    title: "İşığın sınması",
    goal: "Lazer şüasını şüşə cisimlərə, prizmaya və linzalara yönəldin, düşmə və sınma bucaqlarını ölçüb sındırma əmsalını tapın.",
    tasks: [
        {id: "refract", text: "Lazer şüasını şüşə lövhəyə yönəldin və sınan şüanı görün"},
        {id: "angles", text: "Transportirlə ən azı 4 fərqli düşmə bucağında i və r-i ölçüb jurnala yazın"},
        {id: "critical", text: "Yarımdairəvi lövhə ilə kritik bucağı tapın — tam daxili qayıdışı yaradın"},
        {id: "spectrum", text: "Ağ işığı prizmadan keçirib spektrə ayırın"},
        {id: "image", text: "Toplayıcı linza ilə oxun həqiqi xəyalını alın (cisim fokusdan uzaqda)"},
        {id: "conclude", text: "Nəticə: ≥5 ölçmə (i aralığı ≥40°) ilə sin r – sin i qrafikindən sındırma əmsalını tapın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const {fx, fmt} = kit;
        const W = stage.W;
        const D = createDraw(kit);
        const st = defaults();
        restore(ctx.saved);
        Object.assign(st, {dragging: null, dragOverTray: false});
        let res = {segs: [], spots: [], events: [], img: null, lens: null, back: [], delta: null};
        const feel = createFeel(ctx, st);                 // foton axını, parıltı, səs
        let dirty = true, lastSemi = null, chartKey = "", theoryKey = "", lastTirToast = -1e9;

        function restore(s) {
            if (!s || typeof s !== "object") return;
            const num = (v, d, a, b) => (Number.isFinite(v) ? fx.clamp(v, a, b) : d);
            if (s.laser) {
                const L = st.laser;
                L.x = num(s.laser.x, L.x, 20, W - 20); L.y = num(s.laser.y, L.y, 24, TABLE_H - 30);
                L.rot = num(s.laser.rot, L.rot, -10, 10); L.nm = num(s.laser.nm, L.nm, 400, 700);
                L.on = s.laser.on !== false; L.white = !!s.laser.white; L.bundle = !!s.laser.bundle;
            }
            if (AMBIENTS.some(a => a.value === s.ambient)) st.ambient = s.ambient;
            if (Array.isArray(s.elements)) {
                st.elements = s.elements.filter(e => e && T.TYPES[e.type]).slice(0, MAX_ELEMENTS).map((e, i) => ({
                    id: String(e.id || "r" + i), type: e.type, x: num(e.x, 600, 20, W - 20), y: num(e.y, 300, 24, TABLE_H - 30),
                    rot: num(e.rot, 0, -10, 10), mat: T.MATERIALS.some(m => m.value === e.mat) ? e.mat : "glass", R: num(e.R, 180, 110, 320),
                }));
            }
            st.sel = st.elements.some(e => e.id === s.sel) ? s.sel : null;
            st.nextId = Number.isFinite(s.nextId) ? s.nextId : st.elements.length + 2;
            if (s.prot) Object.assign(st.prot, {placed: !!s.prot.placed, x: num(s.prot.x, 600, 0, W), y: num(s.prot.y, 300, 0, TABLE_H), rot: num(s.prot.rot, 0, -10, 10), att: s.prot.att && s.prot.att.id ? {id: String(s.prot.att.id), entering: s.prot.att.entering} : null});
            if (s.obj) Object.assign(st.obj, {placed: !!s.obj.placed, x: num(s.obj.x, 220, 20, W - 20), y: num(s.obj.y, 360, 40, TABLE_H - 30), h: num(s.obj.h, 60, 20, 150)});
            if (s.view) for (const k of Object.keys(st.view)) if (typeof s.view[k] === "boolean") st.view[k] = s.view[k];
            if (Array.isArray(s.meas)) st.meas = s.meas.filter(m => m && Number.isFinite(m.i)).slice(-50);
        }

        const selected = () => st.elements.find(e => e.id === st.sel) || null;
        const matLabel = v => T.matOf(v).label.toLowerCase();
        const laserColor = () => (st.laser.white ? "#ffffff" : fx.wavelengthToHex(st.laser.nm));
        const invalidate = () => { dirty = true; };
        const touched = () => { ctx.hint(""); };

        // ── şüa izləmə ───────────────────────────────────────────────────
        function compute() {
            const scene = {elements: st.elements, ambient: st.ambient, bounds: {x0: 0, y0: 0, x1: W, y1: TABLE_H}};
            const out = {segs: [], spots: []};
            let events = [];
            const L = st.laser;
            if (L.on) {
                const c = Math.cos(L.rot), s = Math.sin(L.rot), ox = L.x + c * 71, oy = L.y + s * 71;
                const offs = L.bundle ? [-20, -10, 0, 10, 20] : [0];
                for (const nm of (L.white ? WHITE : [L.nm])) {
                    for (const off of offs) {
                        const ev = T.traceRay(scene, {x: ox - s * off, y: oy + c * off, dx: c, dy: s, nm, I: 1}, out, 0);
                        if (!L.white && off === 0) events = ev;
                    }
                }
                if (L.white) events = T.traceRay(scene, {x: ox, y: oy, dx: c, dy: s, nm: L.nm, I: 1}, {segs: [], spots: []}, 0);
            }
            let img = null, lens = null;
            const back = [];
            const o = st.obj;
            if (o.placed) {
                lens = T.lensFor(st.elements, o);
                const s0 = out.segs.length, p0 = out.spots.length;
                const tx = o.x, ty = o.y - o.h;
                const dirs = [];
                if (lens) {
                    img = T.objectImage(lens, st.ambient, o);
                    const a = T.geom(lens).a;
                    for (let k = 0; k < 7; k++) { const [wx, wy] = T.toWorld(lens, 0, -0.6 * a + k * (0.2 * a)); dirs.push([wx - tx, wy - ty]); }
                } else {
                    for (let k = -2; k <= 2; k++) dirs.push([Math.cos(k * 0.18), Math.sin(k * 0.18)]);
                }
                for (const [dx, dy] of dirs) {
                    const len = Math.hypot(dx, dy);
                    const ev = T.traceRay(scene, {x: tx, y: ty, dx: dx / len, dy: dy / len, nm: 589, I: 0.7}, out, 1);
                    if (img && !img.inf && !img.real) {
                        const ex = ev.filter(e => e.el === lens && e.entering === false && !e.tir).pop();
                        if (ex) back.push([ex.x, ex.y, img.tip.x, img.tip.y]);
                    }
                }
                for (let i = s0; i < out.segs.length; i++) out.segs[i].color = LENS_COLOR;
                for (let i = p0; i < out.spots.length; i++) out.spots[i].color = LENS_COLOR;
            }
            let delta = null;
            const pin = events.findIndex(e => e.el.type === "prism" && e.entering);
            if (pin >= 0) {
                const pout = events.findIndex((e, k) => k > pin && e.el === events[pin].el && e.entering === false && !e.tir);
                if (pout >= 0) {
                    const a = events[pin], b = events[pout];
                    delta = Math.acos(fx.clamp(a.dx * b.odx + a.dy * b.ody, -1, 1));
                }
            }
            res = {...out, events, img, lens, back, delta};
            feel.tir(events);
            const P = st.prot;
            if (P.placed && P.att) {
                const ev = protEvent();
                if (ev) { P.x = ev.x; P.y = ev.y; P.rot = Math.atan2(ev.ny, ev.nx); }
            }
            checkTasks();
        }

        function protEvent() {
            const P = st.prot;
            if (!P.placed || !P.att || st.dragging === P) return null;
            const evs = res.events.filter(e => e.el.id === P.att.id && !e.absorbed);
            const same = evs.filter(e => e.entering === P.att.entering);
            let best = null, bd = Infinity;
            for (const e of (same.length ? same : evs)) { const d = Math.hypot(e.x - P.x, e.y - P.y); if (d < bd) { bd = d; best = e; } }
            return best;
        }

        function attachProtractor(force) {
            const P = st.prot;
            const cands = res.events.filter(e => !e.absorbed);
            let best = null;
            if (force) best = cands.find(e => !e.mirror && e.i > 0.01) || cands.find(e => !e.mirror) || cands[0] || null;
            else {
                let bd = 70;
                for (const e of cands) { const d = Math.hypot(e.x - P.x, e.y - P.y); if (d < bd) { bd = d; best = e; } }
            }
            if (!best) return false;
            Object.assign(P, {placed: true, x: best.x, y: best.y, rot: Math.atan2(best.ny, best.nx), att: {id: best.el.id, entering: best.entering}});
            ctx.announce("Transportir şüanın düşdüyü nöqtəyə qoyuldu"); feel.sfx("snap");
            invalidate(); ctx.changed();
            return true;
        }

        // ── tapşırıqlar ──────────────────────────────────────────────────
        function checkTasks() {
            const ev = res.events;
            if (ev.some(e => e.el.type === "rect" && e.entering && !e.tir && e.el.mat !== "air" && e.n2 > e.n1)) ctx.complete?.("refract");
            const semi = ev.find(e => e.el.type === "semi" && e.si === 0 && e.entering === false);
            const now = semi ? !!semi.tir : null;
            if (semi && lastSemi !== null && now !== lastSemi && semi.n1 > semi.n2) {
                ctx.complete?.("critical");
                const thc = Math.asin(semi.n2 / semi.n1) / DEG;
                if (now && performance.now() - lastTirToast > 5000) {
                    lastTirToast = performance.now();
                    ctx.toast(`Tam daxili qayıdış! Kritik bucaq θkr ≈ ${fmt(thc, 1)}° (sin θkr = n₂/n₁).`, {kind: "ok"});
                }
            }
            lastSemi = now;
            if (st.laser.white && st.laser.on && res.delta != null) ctx.complete?.("spectrum");
            if (res.img && !res.img.inf && res.img.real && res.lens?.type === "convex") ctx.complete?.("image");
        }
        function refrRows() { return st.meas.filter(m => !m.mirror); }
        function distinctAngles(rows) {
            const a = rows.map(m => m.i).sort((x, y) => x - y);
            let n = 0, last = -99;
            for (const v of a) if (v - last >= 3) { n++; last = v; }
            return n;
        }

        // ── səhnə ─────────────────────────────────────────────────────────
        stage.on("background", g => D.background(g, stage.W, stage.H));
        const api = {
            invalidate, touched, laserColor, protEvent, attachProtractor,
            changed: () => ctx.changed(),
            select(id) { st.sel = id; syncControls(); },
            addElement(type, x, y) {
                const el = {id: "e" + st.nextId++, type, x, y, rot: 0, mat: type === "prism" ? "flint" : "glass", R: 180};
                st.elements.push(el); st.sel = el.id; syncControls(); invalidate();
                return el;
            },
            removeElement(id) {
                st.elements = st.elements.filter(e => e.id !== id);
                if (st.sel === id) st.sel = null;
                if (st.prot.att?.id === id) st.prot.att = null;
                syncControls(); invalidate(); ctx.changed(); feel.sfx("remove");
            },
            placeDefault(el) { placeInBeam(el); },
            placeObject() { placeObject(); },
            setPower(on) { st.laser.on = on; powerToggle.set(on); invalidate(); ctx.changed(); feel.sfx("power"); },
            sfx: kind => feel.sfx(kind), rotated: rot => feel.rotated(rot),
            syncControls: () => syncControls(),
            drawRays(g) {
                D.rays(g, res, {white: st.laser.white, showReflect: st.view.weak});
                if (st.view.flow) feel.flow(g, res, st.laser.white);
                feel.bloom(g, res, st.laser.white, res.delta != null);
                if (res.back.length) D.dashedBack(g, res.back, LENS_COLOR);
                if (st.view.focus) {
                    const lenses = new Set([selected(), res.lens].filter(e => e && T.isLens(e.type)));
                    for (const l of lenses) D.focalMarks(g, l, T.focal(l, st.ambient));
                }
                if (res.img && !res.img.inf && st.obj.placed) D.image(g, res.img, {labels: st.view.labels});
            },
        };
        createScene(ctx, st, D, api);

        function placeInBeam(el) {
            const L = st.laser, c = Math.cos(L.rot), s = Math.sin(L.rot);
            el.x = fx.clamp(L.x + c * 300, 140, W - 140); el.y = fx.clamp(L.y + s * 300, 120, TABLE_H - 110);
            invalidate(); ctx.changed();
        }
        function placeObject() {
            const o = st.obj;
            const lens = selected() && T.isLens(selected().type) ? selected() : st.elements.find(e => T.isLens(e.type));
            if (lens) {
                const F = Math.abs(T.focal(lens, st.ambient));
                const dd = Number.isFinite(F) ? fx.clamp(F * 2.4, 120, 520) : 300;
                const c = Math.cos(lens.rot), s = Math.sin(lens.rot);
                o.x = fx.clamp(lens.x - c * dd, 30, W - 30); o.y = fx.clamp(lens.y - s * dd, 60, TABLE_H - 30);
            } else { o.x = 220; o.y = 360; }
            o.placed = true; invalidate(); ctx.changed();
        }

        // ── panel ─────────────────────────────────────────────────────────
        const meas = ctx.side.section("Ölçmələr (transportir)");
        const read = meas.readouts([
            {id: "i", label: "Düşmə bucağı i", unit: "°", digits: 1, color: "#ca8a04"},
            {id: "r", label: "Sınma bucağı r", unit: "°", digits: 1, color: "#0891b2"},
            {id: "si", label: "sin i", digits: 3},
            {id: "sr", label: "sin r", digits: 3},
            {id: "k", label: "n₂/n₁ = sin i / sin r", digits: 3, color: "#7c3aed"},
            {id: "tc", label: "Kritik bucaq θkr", unit: "°", digits: 1},
            {id: "R", label: "Əks olunan pay R", unit: "%", digits: 1},
            {id: "tr", label: "Keçid", wide: true},
        ]);
        const measNote = meas.note("");
        const lensSec = ctx.side.section("Linza və prizma");
        const lread = lensSec.readouts([
            {id: "F", label: "Fokus məsafəsi F", unit: "sm", digits: 1, color: "#db2777"},
            {id: "Dp", label: "Optik qüvvə D", unit: "dptr", digits: 2},
            {id: "d", label: "Cisim məsafəsi d", unit: "sm", digits: 1},
            {id: "f", label: "Xəyal məsafəsi f", unit: "sm", digits: 1},
            {id: "G", label: "Böyütmə Γ", digits: 2},
            {id: "dl", label: "Prizmada meyl δ", unit: "°", digits: 1},
            {id: "img", label: "Xəyal", wide: true},
        ]);

        const src = ctx.side.section("İşıq mənbəyi");
        const powerToggle = src.toggle({label: "Lazer yanır", value: st.laser.on, onChange: v => { st.laser.on = v; invalidate(); ctx.changed(); }});
        const colorChips = src.chips({label: "Rəng", options: COLORS.map(c => ({value: c.value, label: c.label, color: c.color})), value: colorValue(),
            onChange: v => {
                const c = COLORS.find(x => x.value === v);
                st.laser.white = v === "white";
                if (c.nm) { st.laser.nm = c.nm; nmSlider.set(c.nm); }
                invalidate(); ctx.changed();
            }});
        const nmSlider = src.slider({label: "Dalğa uzunluğu λ (ölçmə üçün)", min: 400, max: 700, step: 1, value: st.laser.nm, unit: "nm", digits: 0,
            onInput: v => { st.laser.nm = v; colorChips.set(colorValue()); invalidate(); }, onChange: () => ctx.changed()});
        const beamChips = src.chips({label: "Şüa", options: [{value: "one", label: "Tək şüa"}, {value: "bundle", label: "Paralel dəstə"}], value: st.laser.bundle ? "bundle" : "one",
            onChange: v => { st.laser.bundle = v === "bundle"; invalidate(); ctx.changed(); }});
        const laserAng = src.slider({label: "Lazerin istiqaməti", min: -180, max: 180, step: 1, value: degOf(st.laser.rot), unit: "°", digits: 0,
            onInput: v => { st.laser.rot = v * DEG; invalidate(); }, onChange: () => { touched(); ctx.changed(); }});

        const selSec = ctx.side.section("Seçilmiş cisim");
        const selNote = selSec.note("");
        const matChips = selSec.chips({label: "Material", options: T.MATERIALS.map(m => ({value: m.value, label: m.label})), value: selected()?.mat ?? "glass",
            onChange: v => { const el = selected(); if (!el) return; el.mat = v; invalidate(); ctx.changed(); syncControls(); }});
        const rotSlider = selSec.slider({label: "Fırlatma bucağı", min: -180, max: 180, step: 1, value: 0, unit: "°", digits: 0,
            onInput: v => { const el = selected(); if (el) { el.rot = v * DEG; invalidate(); } }, onChange: () => ctx.changed()});
        const rSlider = selSec.slider({label: "Linzanın əyrilik radiusu R", min: 11, max: 32, step: 0.5, value: 18, unit: "sm", digits: 1,
            onInput: v => { const el = selected(); if (el && T.isLens(el.type)) { el.R = v * T.PX_PER_CM; invalidate(); syncControls(); } }, onChange: () => ctx.changed()});
        const selRow = selSec.row();
        selRow.button({label: "−5°", onClick: () => turn(-5)});
        selRow.button({label: "+5°", onClick: () => turn(5)});
        selRow.button({label: "Rəfə qaytar", kind: "danger", onClick: () => { const el = selected(); if (el) api.removeElement(el.id); }});

        const env = ctx.side.section("Ətraf mühit");
        const ambChips = env.chips({label: "Cisimləri əhatə edən mühit", options: AMBIENTS, value: st.ambient,
            onChange: v => { st.ambient = v; invalidate(); ctx.changed(); }});

        const gear = ctx.side.section("Avadanlıq", {note: "Rəfdən sürükləmək əvəzinə düymə ilə də qoya bilərsiniz — cisim şüanın yoluna qoyulur."});
        const addRow = gear.row();
        [["rect", "Lövhə"], ["semi", "Yarımdairə"], ["prism", "Prizma"], ["convex", "Toplayıcı"], ["concave", "Səpici"], ["mirror", "Güzgü"]].forEach(([t, lab]) => {
            addRow.button({label: lab, icon: "+", onClick: () => {
                if (st.elements.length >= MAX_ELEMENTS) { ctx.toast(`Masada ən çoxu ${MAX_ELEMENTS} cisim ola bilər.`, {kind: "warn"}); return; }
                placeInBeam(api.addElement(t, 600, 300)); touched();
            }});
        });
        const toolRow = gear.row();
        toolRow.button({label: "Transportiri şüaya qoy", onClick: () => { if (!attachProtractor(true)) ctx.toast("Şüa heç bir səthə düşmür — əvvəlcə cismi şüanın yoluna qoyun.", {kind: "warn"}); }});
        toolRow.button({label: "Oxu linza qarşısına qoy", onClick: () => { placeObject(); touched(); }});
        const logRow = gear.row();
        logRow.button({label: "Jurnala yaz", kind: "primary", onClick: () => record()});
        logRow.button({label: "Masanı təmizlə", onClick: () => {
            st.elements = []; st.sel = null; st.prot.att = null; st.prot.placed = false; st.obj.placed = false;
            syncControls(); invalidate(); ctx.changed();
        }});

        const view = ctx.side.section("Görünüş");
        const vLabels = view.toggle({label: "Bucaq və xəyal yazıları", value: st.view.labels, onChange: v => { st.view.labels = v; ctx.changed(); }});
        const vWeak = view.toggle({label: "Zəif əks olunan şüalar", value: st.view.weak, onChange: v => { st.view.weak = v; ctx.changed(); }});
        const vFocus = view.toggle({label: "Optik ox və fokuslar", value: st.view.focus, onChange: v => { st.view.focus = v; ctx.changed(); }});
        const vFlow = view.toggle({label: "İşığın axını (sürət v = c/n)", value: st.view.flow, onChange: v => { st.view.flow = v; ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Lazeri gövdəsindən tutub sürükləyin, arxadakı dairəvi dəstəkdən çəkib fırladın, yaşıl düymə ilə yandırıb-söndürün. Cismə toxunub seçin — üstündəki dəstək onu fırladır, rəfə sürükləsəniz geri qayıdır. Transportiri şüanın səthə düşdüyü nöqtəyə qoyun: o, normal boyunca yönəlib i və r bucaqlarını göstərir. Oxun ucunu çəkərək hündürlüyünü dəyişin.");

        const chartS = ctx.bottom.chart({title: "Sınma qanunu: sin r – sin i (meyl = n₁/n₂)", x: {label: "sin i", min: 0, max: 1}, y: {label: "sin r", min: 0, max: 1},
            series: [{id: "theory", color: "#94a3b8"}, {id: "measured", color: "#7c3aed", type: "dots"}, {id: "now", color: "#f59e0b", type: "dots"}]});
        const chartR = ctx.bottom.chart({title: "Əks olunan pay R(i) — Frenel düsturu", x: {label: "i, °", min: 0, max: 90}, y: {label: "R, %", min: 0, max: 100},
            series: [{id: "theory", color: "#94a3b8"}, {id: "now", color: "#f59e0b", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Cisim", "Keçid", "λ, nm", "i, °", "r, °", "sin i", "sin r", "sin i / sin r"]});
        if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows);
        chartS.set("measured", refrRows().map(m => [Math.sin(m.i * DEG), Math.sin(m.r * DEG)]));

        function colorValue() { return st.laser.white ? "white" : (COLORS.find(c => c.nm === st.laser.nm)?.value ?? ""); }
        function degOf(rad) { return Math.round(((rad / DEG) % 360 + 540) % 360 - 180); }
        function turn(d) { const el = selected(); if (!el) return; el.rot = Math.round(el.rot / DEG + d) * DEG; syncControls(); invalidate(); ctx.changed(); }
        function syncControls() {
            laserAng.set(degOf(st.laser.rot));
            const el = selected();
            selNote.set(el ? `${T.TYPES[el.type].label} · n = ${fmt(T.nOf(el.mat, st.laser.nm), 3)} (λ = ${st.laser.nm} nm) · işığın sürəti v = c/n = ${fmt(2.998 / T.nOf(el.mat, st.laser.nm), 2)}·10⁸ m/s` : "Cisim seçilməyib — masadakı cismə toxunun.");
            matChips.set(el?.mat ?? "");
            rotSlider.set(el ? degOf(el.rot) : 0); rotSlider.disable(!el);
            const lens = el && T.isLens(el.type);
            rSlider.set(lens ? el.R / T.PX_PER_CM : 18); rSlider.disable(!lens);
        }

        function record() {
            const ev = protEvent();
            if (!st.prot.placed || !ev) {
                ctx.toast("Əvvəlcə transportiri şüanın səthə düşdüyü nöqtəyə qoyun.", {kind: "warn", action: {label: "Qoy", onClick: () => attachProtractor(true)}});
                return;
            }
            if (ev.tir) { ctx.toast("Tam daxili qayıdış — sınan şüa yoxdur (i > θkr). Bucağı kiçildin.", {kind: "warn"}); return; }
            const i = ev.i / DEG, r = ev.r / DEG, n = table.rows().length + 1;
            if (ev.mirror) {
                table.add([n, T.TYPES[ev.el.type].label, "əks olunma", st.laser.nm, fmt(i, 1), fmt(r, 1), fmt(Math.sin(ev.i), 3), fmt(Math.sin(ev.r), 3), "—"]);
                st.meas.push({i, r, mirror: true});
                ctx.toast(`Əks olunma qanunu: i′ = i = ${fmt(i, 1)}°.`, {kind: "ok"});
            } else {
                if (i < 0.5) { ctx.toast("i ≈ 0° — şüa normal boyunca düşür, sınmır. Lazeri fırladın.", {kind: "warn"}); return; }
                const trans = `${matLabel(ev.entering ? st.ambient : ev.el.mat)} → ${matLabel(ev.entering ? ev.el.mat : st.ambient)}`;
                table.add([n, T.TYPES[ev.el.type].label, trans, st.laser.nm, fmt(i, 1), fmt(r, 1), fmt(Math.sin(ev.i), 3), fmt(Math.sin(ev.r), 3), fmt(Math.sin(ev.i) / Math.sin(ev.r), 3)]);
                st.meas.push({i, r, n1: ev.n1, n2: ev.n2});
                chartS.add("measured", Math.sin(ev.i), Math.sin(ev.r));
            }
            if (st.meas.length > 50) st.meas.shift();
            ctx.announce(`i ${fmt(i, 1)} dərəcə, r ${fmt(r, 1)} dərəcə`);
            const rows = refrRows();
            if (distinctAngles(rows) >= 4) ctx.complete?.("angles");
            if (rows.length >= 5 && distinctAngles(rows) >= 5) {
                const is = rows.map(m => m.i);
                if (Math.max(...is) - Math.min(...is) >= 39.5) {
                    const last = rows.at(-1);
                    const same = rows.filter(m => Math.abs(m.n1 - last.n1) < 0.01 && Math.abs(m.n2 - last.n2) < 0.01);
                    const k = T.slopeThroughOrigin(same.map(m => [Math.sin(m.i * DEG), Math.sin(m.r * DEG)]));
                    if (same.length >= 3 && Number.isFinite(k) && k > 0) {
                        ctx.complete?.("conclude");
                        ctx.toast(`Qrafikin meyli k = ${fmt(k, 3)} → n₂/n₁ = 1/k = ${fmt(1 / k, 3)} (nəzəri ${fmt(last.n2 / last.n1, 3)}).`, {kind: "ok"});
                    }
                }
            }
            ctx.changed();
        }

        function updateCharts(ev) {
            const el = selected() || st.elements.find(e => !e.mirror && e.type !== "mirror");
            const n1 = ev && !ev.mirror ? ev.n1 : T.nOf(st.ambient, st.laser.nm);
            const n2 = ev && !ev.mirror ? ev.n2 : T.nOf(el && el.type !== "mirror" ? el.mat : "glass", st.laser.nm);
            const lastRow = refrRows().at(-1);
            const [s1, s2] = lastRow ? [lastRow.n1, lastRow.n2] : [n1, n2];
            const tk = `${n1.toFixed(4)}:${n2.toFixed(4)}:${s1.toFixed(4)}:${s2.toFixed(4)}`;
            if (tk !== theoryKey) {
                theoryKey = tk;
                const xe = Math.min(1, s2 / s1);
                chartS.set("theory", [[0, 0], [xe, xe * s1 / s2]]);
                const pts = [];
                for (let a = 0; a <= 90; a += 1) pts.push([a, T.fresnel(n1, n2, Math.cos(Math.min(a, 89.9) * DEG)).R * 100]);
                chartR.set("theory", pts);
            }
            const key = ev ? `${ev.i.toFixed(3)}:${ev.r?.toFixed(3)}:${ev.R.toFixed(3)}` : "none";
            if (key === chartKey) return;
            chartKey = key;
            chartS.set("now", ev && !ev.mirror && !ev.tir ? [[Math.sin(ev.i), Math.sin(ev.r)]] : []);
            chartR.set("now", ev && !ev.mirror ? [[ev.i / DEG, ev.R * 100]] : []);
        }

        stage.on("update", () => { if (dirty) { dirty = false; compute(); } });
        stage.on("overlay", () => {
            const ev = protEvent();
            if (ev) {
                read.set("i", ev.i / DEG);
                read.set("r", ev.r != null ? ev.r / DEG : "yoxdur");
                read.set("si", Math.sin(ev.i));
                read.set("sr", ev.r != null ? Math.sin(ev.r) : "—");
                read.set("k", ev.mirror ? "—" : ev.r != null && ev.r > 1e-4 ? Math.sin(ev.i) / Math.sin(ev.r) : "—");
                read.set("tc", !ev.mirror && ev.n1 > ev.n2 ? Math.asin(ev.n2 / ev.n1) / DEG : "yoxdur");
                read.set("R", ev.R * 100);
                read.set("tr", ev.mirror ? "güzgüdə əks olunma" : `${matLabel(ev.entering ? st.ambient : ev.el.mat)} → ${matLabel(ev.entering ? ev.el.mat : st.ambient)}${ev.tir ? " · tam daxili qayıdış" : ""}`);
                measNote.set("");
            } else {
                for (const k of ["i", "r", "si", "sr", "k", "tc", "R", "tr"]) read.set(k, "—");
                measNote.set(!st.prot.placed ? "Transportiri rəfdən götürüb şüanın səthə düşdüyü nöqtəyə qoyun." : "Transportir şüanın düşdüyü nöqtədə deyil.");
            }
            updateCharts(ev);
            const lens = res.lens || (selected() && T.isLens(selected().type) ? selected() : null);
            const F = lens ? T.focal(lens, st.ambient) : null;
            lread.set("F", F == null ? "—" : Number.isFinite(F) ? F / T.PX_PER_CM : "∞");
            lread.set("Dp", F == null ? "—" : Number.isFinite(F) ? 100 / (F / T.PX_PER_CM) : "0");
            const im = res.img;
            lread.set("d", im ? im.d / T.PX_PER_CM : "—");
            lread.set("f", im && !im.inf ? im.f / T.PX_PER_CM : im?.inf ? "∞" : "—");
            lread.set("G", im && !im.inf ? im.m : "—");
            lread.set("dl", res.delta != null ? res.delta / DEG : "—");
            lread.set("img", !st.obj.placed ? "oxu masaya qoyun" : !im ? "linza yoxdur" : im.inf ? "sonsuzluqda (d = F)" : `${im.real ? "həqiqi" : "xəyali"}, ${im.m < 0 ? "çevrilmiş" : "düz"}, ${Math.abs(im.m) > 1 ? "böyüdülmüş" : "kiçildilmiş"}`);
        });

        syncControls();
        if (!ctx.saved) ctx.hint("Lazeri arxa dəstəyindən fırladıb şüanı şüşə lövhəyə yönəldin.");
        return {
            save: () => ({
                laser: {...st.laser}, ambient: st.ambient, elements: st.elements.map(e => ({...e})), sel: st.sel, nextId: st.nextId,
                prot: {placed: st.prot.placed, x: st.prot.x, y: st.prot.y, rot: st.prot.rot, att: st.prot.att},
                obj: {...st.obj}, view: {...st.view}, meas: st.meas, rows: table.rows(),
            }),
            reset() {
                const d = defaults();
                Object.assign(st.laser, d.laser); Object.assign(st.prot, d.prot); Object.assign(st.obj, d.obj); Object.assign(st.view, d.view);
                Object.assign(st, {ambient: d.ambient, elements: d.elements, sel: d.sel, nextId: d.nextId, meas: []});
                table.clear(); chartS.clear("measured"); lastSemi = null;
                powerToggle.set(true); colorChips.set(colorValue()); nmSlider.set(st.laser.nm); beamChips.set("one"); ambChips.set("air");
                vLabels.set(true); vWeak.set(true); vFocus.set(true); vFlow.set(true);
                syncControls(); invalidate(); feel.reset();
                ctx.hint("Lazeri arxa dəstəyindən fırladıb şüanı şüşə lövhəyə yönəldin.");
            },
            destroy() {},
        };
    },
};
