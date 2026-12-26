// Dizayn · Rəng laboratoriyası: işıqla və boya ilə qarışdırma, harmoniya çarxı, mətnin oxunması, göz aldanışı,
// rəng korluğu yoxlaması və bütün bölmələrdən yığılan 6 rəngli palitra.
import * as M from "./design_color_model.js";
import {createDraw} from "./design_color_draw.js";
import {INK, MUTED, createUi, fitStage, inside, isNarrow, offscreen, savePng, show} from "./design_ui.js";

const MODES = [{value: "light", label: "İşıq"}, {value: "paint", label: "Boya"}, {value: "wheel", label: "Harmoniya"}, {value: "text", label: "Mətn və fon"}, {value: "eye", label: "Göz aldanışı"}, {value: "palette", label: "Palitra"}];
const START = () => ({mode: "light", spots: [{x: 0.41, y: 0.42}, {x: 0.59, y: 0.4}, {x: 0.5, y: 0.66}], power: [0.95, 0.6, 0.8], pin: {x: 0.5, y: 0.5}, parts: [0, 0, 0, 0, 0, 0], target: 0, angle: 20, sat: 0.72, light: 0.55, scheme: "comp", painter: false, pick: {fg: {h: 215, s: 0.35, v: 0.62}, bg: {h: 45, s: 0.25, v: 0.95}}, pair: "bw", gray: 40, guess: null, palette: [], sel: -1, used: []});
const HINT = {light: "Dairələri üst-üstə çəkin, gücü sürgü ilə dəyişin. Pipet divardakı rəngi ölçür.", paint: "Boya damcıları əlavə edib hədəf rəngi alın.", wheel: "Ağ halqanı çarxda sürüşdürün, sxemi dəyişin.", text: "Kvadratlarda rəng seçin: kontrast dərhal ölçülür.", eye: "Sağdakı bozu soldakı ilə eyni görünənə qədər dəyişin.", palette: "Palitranı rəng korluğu olan insanların gözü ilə yoxlayın."};

const SHORT = {light: "Dairələri çəkin, gücü sürgü ilə dəyişin", paint: "Boya əlavə edib hədəf rəngi alın", wheel: "Halqanı çarxda sürüşdürün, sxemi dəyişin", text: "Rəng seçin: kontrast dərhal ölçülür", eye: "Sağdakı bozu soldakı ilə eyniləşdirin", palette: "Rəng korluğu ilə görünüşü yoxlayın"};

export default {
    id: "design_color", title: "Rəng laboratoriyası",
    goal: "İşıq və boya rənglərinin necə qarışdığını ölçün, harmoniya qurun, hər kəsin oxuya biləcəyi palitra hazırlayın.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 900 : 720; }, pausable: false,
    tasks: [
        {id: "white", text: "İşıq: üç projektordan ağ işıq alın və pipetlə ölçün (ağdan fərq ΔE ≤ 3)"},
        {id: "pigment", text: "Boya: hədəf rəngi boyalardan qarışdırın (ΔE ≤ 5)"},
        {id: "harmony", text: "Harmoniya: üç fərqli sxem qurub hər birinin rənglərini palitraya əlavə edin"},
        {id: "readable", text: "Mətn və fon: hər ikisi rəngli olsun (ağ, qara, boz yox) və kontrast 7 : 1-ə çatsın"},
        {id: "illusion", text: "Göz aldanışı: iki bozu gözlə eyniləşdirin, sonra körpünü açıb fərqi 1 L*-dan az edin"},
        {id: "universal", text: "Palitra: ən azı 4 rəng hər görmə növündə ΔE ≥ 15 fərqlənsin, bir cütün kontrastı isə 4,5-dən az olmasın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), small = ui.small, W = stage.W, H = stage.H, unfit = fitStage(stage);
        const st = {...START(), swirl: 0, potSize: 0.6, lastTube: 0, bridge: 0}; load(ctx.saved);
        function load(sv) {
            if (!sv || typeof sv !== "object") return; const n = M.num, o = v => (v && typeof v === "object" ? v : {});
            if (MODES.some(m => m.value === sv.mode)) st.mode = sv.mode; if (Array.isArray(sv.spots)) st.spots = st.spots.map((s, i) => ({x: n(o(sv.spots[i]).x, 0, 1, s.x), y: n(o(sv.spots[i]).y, 0, 1, s.y)}));
            if (Array.isArray(sv.power)) st.power = st.power.map((p, i) => n(sv.power[i], 0, 1, p)); st.pin = {x: n(o(sv.pin).x, 0, 1, 0.5), y: n(o(sv.pin).y, 0, 1, 0.45)};
            if (Array.isArray(sv.parts)) st.parts = st.parts.map((_, i) => Math.round(n(sv.parts[i], 0, 20, 0))); st.target = Math.round(n(sv.target, 0, M.TARGETS.length - 1, 0)); st.angle = n(sv.angle, -720, 720, 20); st.sat = n(sv.sat, 0, 1, 0.72); st.light = n(sv.light, 0.2, 0.8, 0.55);
            if (typeof sv.scheme === "string" && Object.hasOwn(M.SCHEMES, sv.scheme)) st.scheme = sv.scheme; st.painter = sv.painter === true; for (const k of ["fg", "bg"]) { const p = o(o(sv.pick)[k]), d = st.pick[k]; st.pick[k] = {h: n(p.h, 0, 360, d.h), s: n(p.s, 0, 1, d.s), v: n(p.v, 0, 1, d.v)}; }
            if (["bw", "warm", "blue"].includes(sv.pair)) st.pair = sv.pair; st.gray = n(sv.gray, 5, 95, 40); st.guess = Number.isFinite(sv.guess) ? M.clamp(sv.guess, 5, 95) : null; st.bridge = st.guess == null ? 0 : 1;
            if (Array.isArray(sv.palette)) st.palette = sv.palette.filter(M.isHex).slice(0, 6); if (Array.isArray(sv.used)) st.used = sv.used.filter(k => typeof k === "string" && Object.hasOwn(M.SCHEMES, k));
        }
        // ── ölçülər ──
        const PY = small ? H - 96 : H - 84, L = {strip: {x: 16, y: PY, w: W - 32, h: small ? 84 : 70}};
        L.slot = i => ({x: 28 + i * (small ? 73 : 138), y: PY + 11, w: small ? 65 : 128, h: L.strip.h - 22});
        L.wall = small ? {x: 16, y: 178, w: 568, h: 360, R: 122} : {x: 16, y: 96, w: 1168, h: 376, R: 150};
        L.lampX = i => (small ? 110 + i * 190 : 150 + i * 280);
        L.paint = small ? {x: 16, y: 178, w: 568, h: 610, pot: {x: 170, y: 522, r: 108}, card: {x: 316, y: 400, w: 254, h: 200, sw: 110}, cmp: {x: 316, y: 612, w: 254, h: 100}} : {x: 16, y: 96, w: 1168, h: 526, pot: {x: 610, y: 330, r: 150}, card: {x: 842, y: 130, w: 318, h: 232, sw: 150}, cmp: {x: 842, y: 380, w: 318, h: 118}};
        L.tube = i => (small ? {x: 74 + (i % 6) * 90, y: 232 + (i % 2) * 70, r: 34} : {x: 118 + (i % 3) * 118, y: 206 + Math.floor(i / 3) * 170, r: 48});
        L.wheel = small ? {x: 300, y: 392, R: 196} : {x: 270, y: 354, R: 222}; L.wheelPt = (a, s) => { const q = a * Math.PI / 180; return {x: L.wheel.x + Math.sin(q) * s * L.wheel.R, y: L.wheel.y - Math.cos(q) * s * L.wheel.R}; }; L.preview = small ? null : {x: 548, y: 108, w: 620, h: 330};
        L.sheet = small ? {x: 16, y: 178, w: 568, h: 212} : {x: 28, y: 112, w: 560, h: 330}; L.gauge = small ? {x: 24, y: 446, w: 552} : {x: 36, y: 536, w: 540};
        L.pick = small ? {fg: {x: 20, y: 532, w: 268, h: 180}, bg: {x: 312, y: 532, w: 268, h: 180}} : {fg: {x: 640, y: 136, w: 258, h: 370}, bg: {x: 916, y: 136, w: 258, h: 370}};
        L.eye = small ? {x: 16, y: 178, w: 568, h: 440, s: 150} : {x: 16, y: 96, w: 1168, h: 400, s: 190}; L.rows = small ? {x: 20, y: 178, w: 560, h: 480} : {x: 28, y: 106, w: 860, h: 500};
        const D = createDraw(ctx, ui, L), is = m => () => st.mode === m;

        // ── hesab ──
        const fg = () => M.hsvHex(st.pick.fg.h, st.pick.fg.s, st.pick.fg.v), bg = () => M.hsvHex(st.pick.bg.h, st.pick.bg.s, st.pick.bg.v), colors = () => M.scheme(st.scheme, st.angle, st.sat, st.light, st.painter);
        const at = () => st.spots.map((s, i) => (Math.hypot((st.pin.x - s.x) * L.wall.w, (st.pin.y - s.y) * L.wall.h) <= L.wall.R ? st.power[i] : 0)), sample = () => M.lightMix(at());
        let mixKey = "", mixHex = null; const mix = () => { const k = st.parts.join(); if (k !== mixKey) { mixKey = k; mixHex = M.paintHex(st.parts); } return mixHex; };
        const current = () => ({light: [sample()], paint: mix() ? [mix()] : [], wheel: colors(), text: [fg(), bg()], eye: [M.grayHex(st.gray)], palette: []}[st.mode]);
        const doneWhite = () => { if (at().every(p => p > 0) && M.diff(sample(), "#ffffff") <= 3) ctx.complete?.("white"); };
        const doneText = () => { if (M.contrast(fg(), bg()) >= 7 && M.isColored(fg()) && M.isColored(bg())) ctx.complete?.("readable"); };
        const doneEye = () => { if (st.guess != null && Math.abs(st.gray - M.EYE_L) <= M.EYE_OK) ctx.complete?.("illusion"); };
        const donePal = () => { if (st.palette.length >= 4 && M.paletteReport(st.palette).ok) ctx.complete?.("universal"); };
        function touch() { refresh(); ctx.changed(); }

        // ── əməllər ──
        function setMode(m) { st.mode = m; c.mode.set(m); for (const k in secs) show(secs[k], k === m); ctx.announce(HINT[m]); touch(); }
        function addPaint(i) { if (st.parts.reduce((a, b) => a + b, 0) >= 24) return ctx.toast("Qab doludur: ən çoxu 24 hissə. «Təmizlə» düyməsini basın.", {kind: "warn"}); st.parts[i]++; st.lastTube = i; st.swirl = 1; sound?.play("drop", {pitch: 0.8 + i * 0.07}); stage.tween(st, {potSize: 0.55 + 0.4 * Math.min(1, st.parts.reduce((a, b) => a + b, 0) / 10)}, 0.3); if (M.diff(mix(), M.TARGETS[st.target].hex) <= M.PAINT_OK) { ctx.complete?.("pigment"); sound?.play("ding"); } history.push(i); touch(); }
        const history = [];
        function undo() { const i = history.pop() ?? st.parts.findLastIndex(v => v > 0); if (i >= 0 && st.parts[i]) { st.parts[i]--; touch(); } }
        function clearPot() { st.parts = st.parts.map(() => 0); history.length = 0; sound?.play("pour", {volume: 0.4}); touch(); }
        function addColors() {
            const list = current(); if (!list.length) return ctx.toast(st.mode === "palette" ? "Rəngləri başqa bölmələrdən əlavə edin." : "Əvvəl rəng qarışdırın.", {kind: "warn"});
            if (st.mode === "wheel" && !st.used.includes(st.scheme)) { st.used.push(st.scheme); if (st.used.length >= 3) ctx.complete?.("harmony"); }
            let n = 0; for (const h of list) if (!st.palette.includes(h)) { if (st.palette.length >= 6) st.palette.shift(); st.palette.push(h); n++; } st.sel = st.palette.length - 1; syncSel(); sound?.play(n ? "pop" : "tick"); donePal(); touch();
        }
        function removeSel() { if (st.sel < 0 || st.sel >= st.palette.length) return ctx.toast("Əvvəl palitrada bir rəngə toxunun.", {kind: "warn"}); st.palette.splice(st.sel, 1); st.sel = Math.min(st.sel, st.palette.length - 1); syncSel(); donePal(); touch(); }
        function guess() { st.guess = st.gray; stage.tween(st, {bridge: 1}, 0.9); const d = st.gray - M.EYE_L; table.add(["Göz aldanışı", M.grayHex(st.gray), `fərq ${fmt(d, 1)} L*`]); ctx.toast(Math.abs(d) <= 1 ? "Gözünüz çox dəqiqdir: fərq 1 L*-dan azdır." : `Göz aldandı: sizin boz ${fmt(Math.abs(d), 1)} L* ${d > 0 ? "açıqdır" : "tünddür"}. Körpüyə baxıb düzəldin.`, {}); sound?.play("ding", {volume: 0.5}); doneEye(); touch(); }
        function log() { const m = st.mode, name = MODES.find(x => x.value === m).label, one = {light: () => [sample(), at().map((p, i) => `${"RGB"[i]} ${Math.round(p * 100)} %`).join(", ")], paint: () => [mix() || "—", st.parts.map((p, i) => (p ? `${p} ${M.PIGMENTS[i].name.toLowerCase()}` : "")).filter(Boolean).join(" + ") || "—"], wheel: () => [colors().join(" "), M.SCHEMES[st.scheme].name], text: () => [`${fg()} / ${bg()}`, `${fmt(M.contrast(fg(), bg()), 2)} : 1`], eye: () => [M.grayHex(st.gray), `fərq ${fmt(st.gray - M.EYE_L, 1)} L*`], palette: () => [st.palette.join(" ") || "—", st.palette.length > 1 ? `ən kiçik ΔE ${fmt(Math.min(...M.paletteReport(st.palette).rows.map(r => r.d)), 1)}` : "—"]}[m](); table.add([name, ...one]); sound?.play("tick"); ctx.changed(); }
        const exportPalette = () => { const c2 = picture(); if (c2) savePng(c2, "palitra.png", ctx); else ctx.toast("Palitra hələ boşdur.", {kind: "warn"}); };
        /** Yığılmış palitra; boşdursa null. */
        function picture() {
            if (!st.palette.length) return null; const n = st.palette.length, c2 = offscreen(220 * n + 60, 380), g = c2.getContext("2d"); g.fillStyle = "#fbf8f1"; g.fillRect(0, 0, c2.width, c2.height);
            st.palette.forEach((h, i) => { g.fillStyle = h; g.fillRect(30 + i * 220, 30, 220, 260); g.fillStyle = INK; g.font = "700 24px system-ui, sans-serif"; g.fillText(h.toUpperCase(), 40 + i * 220, 330); }); return c2;
        }

        // ── səhnə ──
        stage.on("update", (dt, real) => { st.swirl = Math.max(0, st.swirl - (real || dt) * 1.6); });
        stage.on("background", g => {
            const m = st.mode, t = stage.time; D.studio(g, W, H, m === "light"); ui.label(g, small ? "" : HINT[m], 22, 82, {color: m === "light" ? "#d3dde8" : MUTED, weight: 600}); if (small) { ui.label(g, SHORT[m], 20, 166, {size: 20, weight: 600, color: m === "light" ? "#d3dde8" : MUTED}); }
            if (m === "light") {
                D.light(g, st, t); const h = sample(), y = L.wall.y + L.wall.h; D.swatchCard(g, small ? {x: 16, y: PY - 92, w: 568, h: 82} : {x: 884, y: y + 34, w: 300, h: 92}, h, h.toUpperCase(), small ? `ağdan fərq ΔE = ${fmt(M.diff(h, "#ffffff"), 1)}` : `ağdan ΔE = ${fmt(M.diff(h, "#ffffff"), 1)}`);
                M.LAMPS.forEach((l, i) => ui.label(g, `${l.name} ${Math.round(st.power[i] * 100)} %`, L.lampX(i), y + (small ? 82 : 76), {align: "center", color: "#f1f5f9", size: small ? 20 : 16}));
            } else if (m === "paint") D.paint(g, st, mix(), t);
            else if (m === "wheel") D.wheel(g, st, colors());
            else if (m === "text") { st.fg = fg(); st.bg = bg(); D.text(g, st); }
            else if (m === "eye") { D.eye(g, st); const y = L.eye.y + L.eye.h; ui.label(g, "Sağdakı bozun açıqlığı", small ? 24 : 40, y + (small ? 40 : 46), {}); if (st.guess != null) ui.label(g, `Fərq: ${fmt(st.gray - M.EYE_L, 1)} L*`, W - (small ? 24 : 40), y + (small ? 40 : 46), {align: "right", color: Math.abs(st.gray - M.EYE_L) <= 1 ? "#166534" : "#a6321c"}); }
            else { D.palette(g, st); if (!small && st.palette.length > 1) D.preview(g, {x: 908, y: 150, w: 268, h: 210}, st.palette); }
            D.strip(g, st, L.strip);
        });
        ui.tabs(MODES, () => st.mode, setMode);
        const only = (m, o) => { const h = o.hit; o.hit = p => st.mode === m && h(p); return o; };
        // işıq
        st.spots.forEach((_, i) => stage.add(only("light", {z: 10 + i, cursor: "grab", hit: p => Math.hypot(p.x - L.wall.x - st.spots[i].x * L.wall.w, p.y - L.wall.y - st.spots[i].y * L.wall.h) < L.wall.R, onPointerDown(p0) { const s = st.spots[i], a = {...s}; return {move(p) { s.x = M.clamp(a.x + (p.x - p0.x) / L.wall.w, 0.06, 0.94); s.y = M.clamp(a.y + (p.y - p0.y) / L.wall.h, 0.1, 0.9); refresh(); }, up() { doneWhite(); touch(); }}; }})));
        M.LAMPS.forEach((l, i) => { const w = small ? 150 : 210; ui.slider({x: L.lampX(i) - w / 2, y: L.wall.y + L.wall.h + (small ? 114 : 108), w, color: l.hex, visible: is("light"), get: () => st.power[i], set: v => { st.power[i] = Math.round(v * 100) / 100; refresh(); }, done: doneWhite}); });
        ui.handle({z: 60, visible: is("light"), r: small ? 17 : 12, color: () => sample(), pos: () => ({x: L.wall.x + st.pin.x * L.wall.w, y: L.wall.y + st.pin.y * L.wall.h}), set: (x, y) => { st.pin = {x: M.clamp((x - L.wall.x) / L.wall.w, 0.02, 0.98), y: M.clamp((y - L.wall.y) / L.wall.h, 0.03, 0.97)}; refresh(); }, done: doneWhite});
        // boya
        M.PIGMENTS.forEach((_, i) => stage.add(only("paint", {z: 10, hit: p => { const q = L.tube(i); return Math.hypot(p.x - q.x, p.y - q.y) < q.r + 6; }, onClick: () => addPaint(i)})));
        const bx = small ? [{x: 40, y: 726, w: 170, h: 52}, {x: 218, y: 726, w: 150, h: 52}, {x: 376, y: 726, w: 194, h: 52}] : [{x: 470, y: 548, w: 130, h: 46}, {x: 612, y: 548, w: 130, h: 46}, {x: 842, y: 548, w: 318, h: 46}];
        ui.button(bx[0], "Geri al", undo, {visible: is("paint")}); ui.button(bx[1], "Təmizlə", clearPot, {visible: is("paint")}); ui.button(bx[2], small ? "Başqa hədəf" : "Başqa hədəf rəng", () => { st.target = (st.target + 1) % M.TARGETS.length; touch(); }, {visible: is("paint")});
        // çarx
        ui.handle({visible: is("wheel"), r: small ? 23 : 18, color: () => colors()[0], pos: () => L.wheelPt(st.angle, st.sat), set(x, y) { const dx = x - L.wheel.x, dy = y - L.wheel.y; st.angle = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360; st.sat = M.clamp(Math.hypot(dx, dy) / L.wheel.R, 0, 1); syncWheel(); refresh(); }});
        Object.entries(M.SCHEMES).forEach(([k, s], i) => ui.button(small ? {x: 16 + (i % 3) * 192, y: 618 + Math.floor(i / 3) * 60, w: 184, h: 52} : {x: 548 + i * 124.6, y: 456, w: 118, h: 46}, () => s.name + (st.used.includes(k) ? " ✓" : ""), () => { st.scheme = k; touch(); c.scheme.set(k); }, {visible: is("wheel"), active: () => st.scheme === k}));
        ui.button(small ? {x: 400, y: 678, w: 184, h: 52} : {x: 548, y: 516, w: 243, h: 46}, () => (st.painter ? "Rəssam çarxı" : "İşıq çarxı"), () => { st.painter = !st.painter; c.painter.set(st.painter); touch(); }, {visible: is("wheel")});
        ui.slider({visible: is("wheel"), x: small ? 40 : 830, y: small ? 766 : 540, w: small ? 520 : 320, get: () => (st.light - 0.2) / 0.6, set: v => { st.light = 0.2 + 0.6 * v; c.light.set(st.light * 100); refresh(); }, paint(g, x, y, w, h) { const k = g.createLinearGradient(x, 0, x + w, 0); for (let i = 0; i <= 4; i++) k.addColorStop(i / 4, M.hslHex(M.wheelHue(st.angle, st.painter), st.sat, 0.2 + 0.15 * i)); g.fillStyle = k; kit.draw.roundRect(g, x, y, w, h, h / 2); g.fill(); }});
        // mətn
        for (const k of ["fg", "bg"]) {
            const r = L.pick[k], q = () => st.pick[k]; stage.add(only("text", {z: 20, cursor: "crosshair", hit: p => inside(r, p, 6), onPointerDown(p0) { const go = p => { q().s = M.clamp((p.x - r.x) / r.w); q().v = 1 - M.clamp((p.y - r.y) / r.h); syncText(); refresh(); }; go(p0); return {move: go, up() { doneText(); touch(); }}; }, draw(g) { if (st.mode !== "text") return; const x = r.x + q().s * r.w, y = r.y + (1 - q().v) * r.h; g.beginPath(); g.arc(x, y, small ? 16 : 12, 0, 6.3); g.fillStyle = k === "fg" ? fg() : bg(); g.fill(); g.lineWidth = 3; g.strokeStyle = "#fff"; g.stroke(); g.lineWidth = 1.2; g.strokeStyle = "#111"; g.beginPath(); g.arc(x, y, (small ? 16 : 12) + 2, 0, 6.3); g.stroke(); }}));
            ui.slider({visible: is("text"), x: r.x + 12, y: r.y + r.h + (small ? 34 : 34), w: r.w - 24, get: () => q().h / 360, set: v => { q().h = v * 359.9; syncText(); refresh(); }, done: doneText, paint: D.hueBar});
        }
        // göz aldanışı
        ui.slider({visible: is("eye"), x: small ? 40 : 60, y: L.eye.y + L.eye.h + (small ? 76 : 84), w: small ? 520 : 700, get: () => (st.gray - 5) / 90, set: v => { st.gray = Math.round((5 + 90 * v) * 2) / 2; c.gray.set(st.gray); refresh(); }, done: doneEye});
        ui.button(small ? {x: 40, y: 728, w: 250, h: 56} : {x: 810, y: L.eye.y + L.eye.h + 62, w: 178, h: 46}, () => (st.guess == null ? "Eyni görünür" : "Yenidən yoxla"), () => { if (st.guess == null) guess(); else { st.guess = null; st.bridge = 0; st.gray = st.gray > 55 ? 32 : 78; c.gray.set(st.gray); touch(); } }, {visible: is("eye"), kind: "primary"});
        ui.button(small ? {x: 310, y: 728, w: 250, h: 56} : {x: 998, y: L.eye.y + L.eye.h + 62, w: 178, h: 46}, "Başqa fon", () => { const k = ["bw", "warm", "blue"]; st.pair = k[(k.indexOf(st.pair) + 1) % 3]; st.guess = null; st.bridge = 0; touch(); }, {visible: is("eye")});
        // palitra
        for (let i = 0; i < 6; i++) stage.add({z: 700, hit: p => i < st.palette.length && inside(L.slot(i), p), onClick() { st.sel = st.sel === i ? -1 : i; sound?.play("tick"); syncSel(); refresh(); }});
        const addR = small ? {x: 470, y: PY + 13, w: 100, h: 58} : {x: 866, y: PY + 13, w: 196, h: 44};
        ui.button(addR, small ? "+" : "+ Palitraya əlavə et", addColors, {kind: "primary", visible: () => st.mode !== "palette"}); ui.button(addR, small ? "Saxla" : "Şəkil kimi saxla", exportPalette, {kind: "primary", visible: is("palette")});
        ui.button(small ? {x: 20, y: 676, w: 270, h: 54} : {x: 1070, y: PY + 13, w: 104, h: 44}, small ? "Seçilmişi sil" : "Sil", removeSel, {visible: () => (small ? st.mode === "palette" : true)});

        // ── panel ──
        const c = {}, secs = {}; const read = ctx.side.section("Ölçmələr").readouts([{id: "a", label: "Rəng", wide: true}, {id: "b", label: "Lab: L*, a*, b*", wide: true}, {id: "c", label: "Nəticə", wide: true, color: "#c2452d"}]);
        const top = ctx.side.section("Bölmə"); c.mode = top.chips({options: MODES, value: st.mode, onChange: setMode}); top.button({label: "Rəngi palitraya əlavə et", kind: "primary", onClick: addColors}); top.button({label: "Jurnala yaz", onClick: log});
        const end = {onChange: () => { doneWhite(); doneText(); doneEye(); touch(); }};
        secs.light = ctx.side.section("Projektorlar"); c.power = M.LAMPS.map((l, i) => secs.light.slider({label: `${l.name} işıq`, min: 0, max: 100, step: 1, value: st.power[i] * 100, unit: "%", onInput: v => { st.power[i] = v / 100; refresh(); }, ...end})); secs.light.button({label: "Dairələri bir yerə yığ", onClick: () => { st.spots.forEach((s, i) => stage.tween(s, {x: [0.44, 0.56, 0.5][i], y: [0.4, 0.4, 0.6][i]}, 0.5)); st.pin = {x: 0.5, y: 0.46}; setTimeout(() => { doneWhite(); touch(); }, 600); }});
        secs.paint = ctx.side.section("Boyalar"); const pr = secs.paint.row(); M.PIGMENTS.forEach((p, i) => pr.button({label: `+ ${p.name}`, onClick: () => addPaint(i)})); const pr2 = secs.paint.row(); pr2.button({label: "Geri al", onClick: undo}); pr2.button({label: "Təmizlə", onClick: clearPot}); c.target = secs.paint.chips({label: "Hədəf", options: M.TARGETS.map((t, i) => ({value: i, label: t.name, color: t.hex})), value: st.target, onChange: v => { st.target = v; touch(); }});
        secs.wheel = ctx.side.section("Çarx"); c.scheme = secs.wheel.chips({label: "Sxem", options: Object.entries(M.SCHEMES).map(([value, s]) => ({value, label: s.name})), value: st.scheme, onChange: v => { st.scheme = v; touch(); }}); c.painter = secs.wheel.toggle({label: "Rəssam çarxı (qırmızı, sarı, göy)", value: st.painter, onChange: v => { st.painter = v; touch(); }});
        c.angle = secs.wheel.slider({label: "Bucaq", min: 0, max: 359, step: 1, value: st.angle, unit: "°", digits: 0, onInput: v => { st.angle = v; refresh(); }, ...end}); c.sat = secs.wheel.slider({label: "Doyğunluq", min: 0, max: 100, step: 1, value: st.sat * 100, unit: "%", digits: 0, onInput: v => { st.sat = v / 100; refresh(); }, ...end}); c.light = secs.wheel.slider({label: "Açıqlıq", min: 20, max: 80, step: 1, value: st.light * 100, unit: "%", digits: 0, onInput: v => { st.light = v / 100; refresh(); }, ...end});
        secs.text = ctx.side.section("Mətn və fon"); c.pick = {}; for (const [k, n] of [["fg", "Mətn"], ["bg", "Fon"]]) for (const [q, l, mx] of [["h", "rəng tonu", 360], ["s", "doyğunluq", 100], ["v", "parlaqlıq", 100]]) c.pick[k + q] = secs.text.slider({label: `${n}: ${l}`, min: 0, max: mx, step: 1, digits: 0, unit: mx === 360 ? "°" : "%", value: st.pick[k][q] * (mx === 360 ? 1 : 100), onInput: v => { st.pick[k][q] = mx === 360 ? v : v / 100; refresh(); }, ...end});
        secs.eye = ctx.side.section("Göz aldanışı"); c.gray = secs.eye.slider({label: "Sağdakı boz, L*", min: 5, max: 95, step: 0.5, digits: 1, value: st.gray, onInput: v => { st.gray = v; refresh(); }, ...end}); secs.eye.button({label: "Eyni görünür", onClick: () => { if (st.guess == null) guess(); }});
        secs.palette = ctx.side.section("Seçilmiş rəng"); c.sel = {}; for (const [q, l, mx] of [["h", "Rəng tonu", 360], ["s", "Doyğunluq", 100], ["v", "Parlaqlıq", 100]]) c.sel[q] = secs.palette.slider({label: l, min: 0, max: mx, step: 1, digits: 0, unit: mx === 360 ? "°" : "%", value: 0, onInput: () => { if (!st.palette[st.sel]) return; st.palette[st.sel] = M.hsvHex(c.sel.h.get(), c.sel.s.get() / 100, c.sel.v.get() / 100); refresh(); }, onChange: () => { donePal(); touch(); }}); secs.palette.button({label: "Seçilmiş rəngi sil", onClick: removeSel}); secs.palette.button({label: "Palitranı şəkil kimi saxla", onClick: exportPalette});
        ctx.side.section("Necə işləyir").note("İşıqda rənglər toplanır: hesab xətti (gücə mütənasib) RGB-də aparılır. Boyada hər dalğa üçün udma K və səpilmə S toplanır (Kubelka–Munk): R = 1 + K/S − √((K/S)² + 2K/S). Boyaların spektrləri real piqmentlərə yaxın götürülüb. ΔE — iki rəngin gözlə görünən fərqidir (CIEDE2000): 1 güclə seçilir, 10 aydın görünür. Kontrast WCAG düsturu ilədir: adi mətnə 4,5, iri mətnə 3 bəs edir. Rəng korluğu Machado modeli ilə, tam dərəcə üçün göstərilir.");
        const chart = ctx.bottom.chart({title: "Boya qarışığının əks etdirməsi", x: {label: "dalğa uzunluğu, nm", min: 380, max: 730}, y: {label: "R", min: 0, max: 1}, series: [{id: "t", color: "#94a3b8"}, {id: "m", color: "#c2452d"}]}), table = ctx.bottom.table({columns: ["Bölmə", "Rəng", "Nəticə"], max: 30}); table.load(ctx.saved?.rows);
        function syncWheel() { c.angle.set(st.angle); c.sat.set(st.sat * 100); }
        function syncText() { for (const k of ["fg", "bg"]) { c.pick[k + "h"].set(st.pick[k].h); c.pick[k + "s"].set(st.pick[k].s * 100); c.pick[k + "v"].set(st.pick[k].v * 100); } }
        function syncSel() { const h = st.palette[st.sel]; if (h) { const q = M.hexHsv(h); c.sel.h.set(q.h); c.sel.s.set(q.s * 100); c.sel.v.set(q.v * 100); } }
        let chartKey = "";
        function refresh() {
            const m = st.mode, list = m === "palette" ? (st.palette[st.sel] ? [st.palette[st.sel]] : []) : current(), h = list[0]; read.set("a", list.length ? list.map(x => x.toUpperCase()).join("  ") : "—"); read.set("b", h ? M.hexLab(h).map(v => String(Math.round(v) || 0).replace("-", "−")).join(";  ") : "—");
            read.set("c", {light: () => `ağdan fərq ΔE = ${fmt(M.diff(sample(), "#ffffff"), 1)}`, paint: () => (mix() ? `hədəfdən fərq ΔE = ${fmt(M.diff(mix(), M.TARGETS[st.target].hex), 1)}` : "qab boşdur"), wheel: () => `${M.SCHEMES[st.scheme].name}, sınanmış sxem: ${st.used.length}`, text: () => `kontrast ${fmt(M.contrast(fg(), bg()), 2)} : 1 (${M.grade(M.contrast(fg(), bg()))})`, eye: () => (st.guess == null ? "əvvəl gözlə eyniləşdirin" : `fərq ${fmt(st.gray - M.EYE_L, 1)} L*`), palette: () => (st.palette.length > 1 ? `ən yaxın cüt ΔE = ${fmt(Math.min(...M.paletteReport(st.palette).rows.map(r => r.d)), 1)}, ən böyük kontrast ${fmt(M.paletteReport(st.palette).contrast, 1)}` : "ən azı 2 rəng lazımdır")}[m]());
            c.power.forEach((s, i) => s.set(Math.round(st.power[i] * 100))); c.target.set(st.target); const key = st.parts.join() + st.target; if (key !== chartKey) { chartKey = key; const pts = p => { const R = M.paintSpectrum(p); return R ? R.map((v, i) => [M.NM[i], v]) : []; }; chart.set("m", pts(st.parts)); chart.set("t", pts(M.TARGETS[st.target].parts)); }
        }
        for (const k in secs) show(secs[k], k === st.mode); refresh();
        return {
            save: () => { const {swirl, potSize, lastTube, bridge, sel, fg: _f, bg: _b, ...keep} = st; return {...keep, rows: table.rows().slice(-30)}; },
            reset() { Object.assign(st, START(), {bridge: 0, swirl: 0, potSize: 0.6}); history.length = 0; table.clear(); syncWheel(); syncText(); c.light.set(55); c.gray.set(40); c.scheme.set(st.scheme); c.painter.set(false); setMode("light"); },
            picture, destroy() { unfit(); },
        };
    },
};
