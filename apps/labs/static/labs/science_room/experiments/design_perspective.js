// Dizayn · Perspektiva masası: üfüq və birləşmə nöqtələri əllə çəkilir, küçə, otaq, bina və qüllə dərhal onlara tabe olur.
import * as M from "./design_perspective_model.js";
import {createDraw} from "./design_perspective_draw.js";
import {ACCENT, INK, MUTED, createUi, fitStage, isNarrow, show} from "./design_ui.js";
import {nth} from "../shared/nth.js";

const MODES = [{value: "street", label: "Küçə"}, {value: "room", label: "Otaq"}, {value: "depth", label: "Dərinlik"}, {value: "block", label: "2 nöqtə"}, {value: "tower", label: "3 nöqtə"}, {value: "wrong", label: "Səhvi tap"}];
const HINT = {street: ["Üfüq xəttini və qırmızı nöqtəni sürüşdürün, evləri və adamları küçədə gəzdirin.", "Üfüqü, nöqtəni və evləri sürüşdürün"], room: ["Nöqtə sağa getdikcə sol divar açılır. Mebeli döşəmədə çəkin.", "Nöqtəni və mebeli sürüşdürün"], depth: ["İlk iki dirək yerindədir. Göy dirəkləri elə qoyun ki, həqiqətdə aralıqlar bərabər olsun.", "Göy dirəkləri bərabər aralığa qoyun"], block: ["İki nöqtə yaxın olanda bina əyilir. Onu 60° baxış dairəsinə sığışdırın.", "Binanı 60° dairəsinə sığışdırın"], tower: ["Üç nöqtəni çəkib qülləni qırmızı eskizin üstünə salın.", "Qülləni qırmızı eskizə salın"], wrong: ["Bir xətt öz birləşmə nöqtəsinə getmir. Onu tapıb üstünə toxunun.", "Nöqtəyə getməyən xəttə toxunun"]};
const item = (k, a, b) => ({k, ...M.place(k, a, b)});

export default {
    id: "design_perspective", title: "Perspektiva masası",
    goal: "Üfüq, birləşmə nöqtəsi və dərinlik qaydası ilə məkanı düzgün qurun: bir, iki və üç nöqtəli perspektiva.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 900 : 720; }, pausable: false,
    tasks: [
        {id: "street", text: "Küçə: hər iki tərəfdə ev, ən azı 2 ağac və ya fənər, müxtəlif dərinlikdə (fərq ən azı 8 m) 3 adam qoyun və üfüqü elə çəkin ki, 1,70 m boylu adamların hamısının başı üfüqdə olsun"},
        {id: "room", text: "Otaq: ən azı 3 mebeli bir-birinə girmədən yerləşdirin və nöqtəni elə çəkin ki, sol divar sağdan 2 dəfə enli görünsün"},
        {id: "depth", text: "Dərinlik: üç dirəyi elə qoyun ki, real aralıqlar bərabər olsun (xəta ən çox 12 %)"},
        {id: "cone", text: "2 nöqtə: birləşmə nöqtələrini aralayıb binanı 60° baxış dairəsinə tam sığışdırın"},
        {id: "wrong", text: "Səhvi tap: dalbadal 3 çertyojda yanlış xətti ilk toxunuşla tapın"},
        {id: "match", text: "3 nöqtə: qülləni eskizin üstünə salın (orta fərq ən çox 6 piksel)"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), small = ui.small, W = stage.W, unfit = fitStage(stage), D = createDraw(ctx, ui);
        const TOP = small ? 180 : 96, G = small ? 745 : 640, S = small ? 90 : 130, RS = small ? 112 : 186, RG = small ? 700 : 640, F0 = {street: 5.7 * S, room: small ? 4.6 * RS : 4.4 * RS}, BS = small ? 40 : 72, BG = small ? 640 : 606, TS = small ? 50 : 76, WS = small ? 46 : 86;
        const tAnchor = small ? {ax: 300, ay: 350} : {ax: 600, ay: 235}, tH = small ? 900 : 720;
        const TARGETS = (small ? [[0.06, 0.93, 225, 750], [0.03, 0.86, 205, 735], [0.12, 0.97, 240, 760]] : [[0.21, 0.79, 128, 688], [0.15, 0.74, 120, 690], [0.27, 0.86, 136, 680]]).map(([a, b, hy, y3]) => ({x1: a * W, x2: b * W, hy, x3: W / 2 + (a + b - 1) * W * 0.25, y3}));
        const START = () => ({
            mode: "street", guides: true, sel: -1, street: {vx: W * 0.56, hy: G - 2.6 * S, f: F0.street}, room: {vx: W / 2, hy: RG - 1.5 * RS, f: F0.room}, block: {x1: W * 0.31, x2: W * 0.69, hy: BG - 1.9 * BS}, tower: small ? {x1: 90, x2: 480, hy: 290, x3: 300, y3: 640} : {x1: 330, x2: 1010, hy: 190, x3: 640, y3: 610}, target: 0,
            items: [item("house", -6, 5), item("person", 1.2, 1.5), item("person", -3.9, 9), item("tree", 4, 7)], furn: [item("bed", -1.4, 4)], z: [M.poleTrue(0), M.poleTrue(1), 6.2, 7.9, 11], checked: false, diag: false, pz: {seed: 1, streak: 0, tries: 0, pick: -1, solved: false},
        });
        const st = START(); load(ctx.saved);
        function load(sv) {
            if (!sv || typeof sv !== "object") return; const n = M.num, o = v => (v && typeof v === "object" ? v : {});
            if (MODES.some(m => m.value === sv.mode)) st.mode = sv.mode; st.guides = sv.guides !== false; const X = W / (sv.w === 600 || sv.w === 1200 ? sv.w : W), same = X === 1;
            for (const k of ["street", "room", "block", "tower"]) if (same) for (const q in st[k]) st[k][q] = n(o(sv[k])[q], -50, 1300, st[k][q]); st.target = Math.round(n(sv.target, 0, 2, 0));
            for (const [k, scene] of [["items", "street"], ["furn", "room"]]) if (Array.isArray(sv[k])) st[k] = sv[k].filter(i => i && Object.hasOwn(M.ITEMS, String(i.k)) && M.ITEMS[i.k].scene === scene && Number.isFinite(i.a) && Number.isFinite(i.b)).slice(0, 24).map(i => item(i.k, i.a, i.b));
            if (Array.isArray(sv.z) && sv.z.length === 5) st.z = st.z.map((z, i) => (i < 2 ? z : n(sv.z[i], 1, 60, z))); for (let i = 2; i < 5; i++) st.z[i] = Math.max(st.z[i], st.z[i - 1] + 0.4); st.checked = sv.checked === true; st.diag = sv.diag === true;
            const p = o(sv.pz); st.pz = {seed: Math.round(n(p.seed, 1, 1e6, 1)), streak: Math.round(n(p.streak, 0, 99, 0)), tries: Math.round(n(p.tries, 0, 99, 0)), pick: -1, solved: false}; limits();
        }
        function limits() {
            const c = M.clamp; for (const k of ["street", "room"]) { const s = st[k], g = k === "room" ? RG : G, sc = k === "room" ? RS : S; s.vx = c(s.vx, k === "room" ? W / 2 - 2.3 * sc : 40, k === "room" ? W / 2 + 2.3 * sc : W - 40); s.hy = c(s.hy, k === "room" ? g - 2.65 * sc : TOP + 40, g - (k === "room" ? 0.4 : 0.5) * sc); s.f = c(s.f, 0.6 * F0[k], 1.8 * F0[k]); }
            const b = st.block; b.x1 = c(b.x1, 28, W / 2 - 60); b.x2 = c(b.x2, W / 2 + 60, W - 28); b.hy = c(b.hy, TOP + 60, BG - 20); const t = st.tower; t.x1 = c(t.x1, 28, W / 2 - 60); t.x2 = c(t.x2, W / 2 + 60, W - 28); t.hy = c(t.hy, TOP + 14, tAnchor.ay - 40); t.x3 = c(t.x3, t.x1 + 60, t.x2 - 60); const need = (t.x3 - t.x1) * (t.x2 - t.x3); t.y3 = c(t.y3, Math.min(tH - 140, t.hy + Math.sqrt(need) + 24), small ? 768 : 692);
        }
        // ── kameralar ──
        const cam = (k = st.mode) => (k === "street" || k === "depth" ? M.onePoint({...(k === "depth" ? {vx: small ? 150 : 330, hy: G - 1.9 * S, f: F0.street} : st.street), ax: W / 2, ay: G, S}) : k === "room" ? M.onePoint({...st.room, ax: W / 2, ay: RG, S: RS}) : k === "block" ? M.twoPoint({...st.block, ax: W / 2, ay: BG, S: BS}) : k === "tower" ? M.threePoint({...st.tower, ...tAnchor, S: TS}) : wrongCam());
        const target = () => M.threePoint({...TARGETS[st.target], ...tAnchor, S: TS}); let pz = M.puzzle(st.pz.seed, st.pz.streak); const wrongCam = () => M.twoPoint({x1: pz.x1 * W, x2: pz.x2 * W, hy: BG - pz.hy * pz.h * WS, ax: W / 2, ay: BG, S: WS});
        const list = () => (st.mode === "room" ? st.furn : st.mode === "street" ? st.items : []), eye = () => M.eyeHeight(st.street.hy, G, S);
        const is = (...m) => () => m.includes(st.mode);

        // ── yoxlamalar ──
        const walls = () => M.wallWidths(cam("room")), ratio = () => { const w = walls(); return w.left / Math.max(1, w.right); };
        function check() {
            if (M.streetReport(st.items, eye()).ok) ctx.complete?.("street");
            if (st.furn.length >= 3 && !M.clashes(st.furn).size && Math.abs(ratio() - 2) <= 0.08) ctx.complete?.("room");
            if (M.coneReport(cam("block")).ok) ctx.complete?.("cone"); if (M.matchError(cam("tower"), target()) <= M.MATCH_OK) ctx.complete?.("match");
        }
        function done() { check(); refresh(); ctx.changed(); }
        function setMode(m) { st.mode = m; st.sel = -1; c.mode.set(m); for (const k in secs) show(secs[k], secs[k].modes.includes(m)); ctx.announce(HINT[m][0]); syncCam(); refresh(); ctx.changed(); }
        function add(k) {
            const L = list(); if (L.length >= 24) return ctx.toast("Yer qalmayıb: əvvəl nəyisə silin.", {kind: "warn"}); const room = st.mode === "room", spots = []; for (let b = 0.6; b < (room ? 5.5 : 40); b += room ? 0.5 : 1.5) for (const a of room ? [2, -2, 0, 1, -1] : k === "person" ? [1.6, -1.2, 3.8, -4] : [6, -6]) spots.push([a, b]);
            const free = spots.map(([a, b]) => item(k, a, b)).find(o => !L.some(q => M.overlap(o, q))) || item(k, 0, 3); L.push(free); st.sel = L.length - 1; sound?.play("pop"); done(); syncSel();
        }
        function remove() { const L = list(); if (st.sel < 0 || !L[st.sel]) return ctx.toast("Əvvəl silmək istədiyiniz əşyaya toxunun.", {kind: "warn"}); L.splice(st.sel, 1); st.sel = -1; sound?.play("whoosh", {volume: 0.4}); done(); }
        function checkPoles() { st.checked = true; const e = M.poleErrors(st.z), worst = Math.max(...e.map(Math.abs)); table.add(["Dərinlik", st.z.slice(1).map((z, i) => fmt(z - st.z[i], 2)).join(" / ") + " m", `ən böyük xəta ${fmt(worst * 100, 0)} %`]); if (worst <= M.POLE_OK) { ctx.complete?.("depth"); sound?.play("ding"); ctx.toast("Aralıqlar bərabərdir: uzaqlaşdıqca şəkildə qısalır, həqiqətdə yox.", {kind: "ok"}); } else { sound?.play("thud", {volume: 0.4}); ctx.toast("Aralıqlar bərabər deyil: ölçülərə baxın və ya diaqonal üsulunu açın.", {kind: "warn"}); } refresh(); ctx.changed(); }
        function pickLine(i) {
            const p = st.pz; if (p.solved) return; p.pick = i; p.tries++; if (i === pz.bad) { p.solved = true; p.streak = p.tries === 1 ? p.streak + 1 : 0; sound?.play("ding"); if (p.streak >= 3) ctx.complete?.("wrong"); ctx.toast(p.tries === 1 ? `Düzdür. Dalbadal: ${p.streak}` : "Tapdınız, amma ilk toxunuşla deyil: say sıfırdan başlayır.", {kind: p.tries === 1 ? "ok" : "warn"}); }
            else { p.streak = 0; sound?.play("error", {volume: 0.5}); ctx.toast("Bu xəttin davamı nöqtədən keçir, o düzgündür. Başqasını yoxlayın.", {kind: "warn"}); } refresh(); ctx.changed();
        }
        function nextPuzzle() { st.pz = {...st.pz, seed: st.pz.seed + 1, tries: 0, pick: -1, solved: false}; pz = M.puzzle(st.pz.seed, st.pz.streak); refresh(); ctx.changed(); }
        const poleX = i => M.project(cam("depth"), [M.POLE.a, st.z[i], 0]);

        // ── səhnə ──
        stage.on("background", g => {
            const m = st.mode, k = cam(); D.sheet(g);
            if (m === "street" || m === "depth") { const hy = k.p[1]; D.sky(g, hy, G); D.road(g, k); }
            if (m === "street") {
                D.scene(g, k, "street", st.items); const sel = st.items[st.sel]; if (st.guides) { D.line(g, 0, G, W, G, {color: D.BLUE, dash: [3, 6]}); const l = st.items.filter(o => M.isBuilding(o.k)); for (const o of sel ? [sel] : l.slice(0, 2)) D.guides(g, k, o, (a0, a1, b0, h) => [[o.a < 0 ? a1 : a0, b0, h, k.p], [o.a < 0 ? a1 : a0, b0, 0, k.p]]); }
                D.horizon(g, st.street.hy, `üfüq: göz hündürlüyü ${fmt(eye(), 2)} m`); if (st.guides) ui.label(g, "əsas xətt (1 : 1)", 14, G - 8, {color: "#24597f", size: small ? 19 : 14});
            } else if (m === "room") {
                D.room(g, k); D.scene(g, k, "room", st.furn); const h = M.ROOM.w / 2; if (st.guides) for (const [a, y] of [[-h, 0], [h, 0], [-h, M.ROOM.h], [h, M.ROOM.h]]) { const p = M.project(k, [a, 0, y]); D.line(g, p[0], p[1], k.p[0], k.p[1], {alpha: 0.45}); } D.horizon(g, st.room.hy, ""); const w = walls(), y = RG + (small ? 34 : 0); if (small) ui.label(g, `sol divar ${fmt(w.left, 0)} px, sağ divar ${fmt(w.right, 0)} px`, W / 2, y, {align: "center", size: 21}); else { ui.label(g, `sol: ${fmt(w.left, 0)} px`, 16, 124, {size: 16}); ui.label(g, `sağ: ${fmt(w.right, 0)} px`, W - 16, 124, {align: "right", size: 16}); ui.label(g, `nisbət ${fmt(ratio(), 2)}`, W - 16, 150, {align: "right", size: 16, color: Math.abs(ratio() - 2) <= 0.08 ? "#166534" : MUTED}); }
            } else if (m === "depth") {
                D.horizon(g, k.p[1], ""); for (const y of [0, M.POLE.h]) { const p = M.project(k, [M.POLE.a, st.z[0], y]); D.line(g, p[0], p[1], k.p[0], k.p[1]); }
                if (st.diag) for (let i = 1; i < 4; i++) { const p = M.project(k, [M.POLE.a, st.z[i - 1], M.POLE.h]), z = M.nextByDiagonal(st.z[i - 1], st.z[i]), q = M.project(k, [M.POLE.a, z, 0]), mid = M.project(k, [M.POLE.a, st.z[i], M.POLE.h / 2]); D.line(g, p[0], p[1], q[0], q[1], {color: D.BLUE, dash: [], alpha: 0.9}); g.fillStyle = D.BLUE; for (const r of [mid, q]) { g.beginPath(); g.arc(r[0], r[1], 4, 0, 6.3); g.fill(); } }
                D.poles(g, k, st.z, st.sel); if (st.checked) for (let i = 1; i < 5; i++) { const p = poleX(i - 1), q = poleX(i), d = st.z[i] - st.z[i - 1], ok = i === 1 || Math.abs(d / M.POLE.step - 1) <= M.POLE_OK, y = p[1] + (small ? 26 : 22) + (i % 2 ? 0 : small ? 32 : 20); kit.draw.tag(g, `${fmt(d, 1)} m`, (p[0] + q[0]) / 2, Math.min(y, G - 6), {size: small ? 18 : 14, color: ok ? "#166534" : "#a6321c"}); }
            } else if (m === "block") {
                const r = M.coneReport(k); g.beginPath(); g.arc(k.p[0], k.p[1], r.r, 0, 6.3); g.fillStyle = r.ok ? "rgba(80,140,90,.1)" : "rgba(194,69,45,.08)"; g.fill(); g.setLineDash([9, 7]); g.lineWidth = 2; g.strokeStyle = r.ok ? "#3f7a4c" : ACCENT; g.stroke(); g.setLineDash([]);
                D.block(g, k, M.BLOCK); if (st.guides) D.guides(g, k, {box: M.BLOCK}, (a0, a1, b0, h) => [[0, 0, h, [st.block.x2, st.block.hy]], [0, 0, 0, [st.block.x2, st.block.hy]], [0, 0, h, [st.block.x1, st.block.hy]], [0, 0, 0, [st.block.x1, st.block.hy]]]);
                D.horizon(g, st.block.hy, ""); ui.label(g, `Binanın baxış bucağı ${fmt(r.angle, 0)}°`, small ? 20 : W - 20, small ? 206 : BG + 86, {align: small ? "left" : "right", size: small ? 24 : 19, color: r.ok ? "#166534" : "#a6321c"});
            } else if (m === "tower") {
                const t = st.tower; D.horizon(g, t.hy, ""); D.line(g, t.x3, t.hy, t.x3, t.y3, {alpha: 0.35}); if (k) { if (st.guides) { const B = M.TOWER; for (const [a, b, v] of [[0, 0, [t.x1, t.hy]], [0, 0, [t.x2, t.hy]], [B.a, 0, [t.x3, t.y3]], [0, B.b, [t.x3, t.y3]], [0, 0, [t.x3, t.y3]]]) { const p = M.project(k, [a, b, 0]); if (p) D.line(g, p[0], p[1], v[0], v[1], {alpha: 0.4}); } } D.towers(g, k); } D.ghost(g, target());
                const e = M.matchError(k, target()); ui.label(g, `Orta fərq: ${e < 900 ? fmt(e, 1) : "—"} px`, small ? 20 : W - 20, small ? 200 : 600, {align: small ? "left" : "right", size: small ? 22 : 19, color: e <= M.MATCH_OK ? "#166534" : "#a6321c"});
            } else drawPuzzle(g, k);
            if (m === "street" || m === "depth") { g.font = ui.font(small ? 20 : 16, 650); const w = g.measureText(HINT[m][small ? 1 : 0]).width; g.fillStyle = "rgba(255,253,246,.86)"; kit.draw.roundRect(g, 12, small ? 142 : 62, w + 22, small ? 34 : 30, 9); g.fill(); }
            ui.label(g, HINT[m][small ? 1 : 0], small ? 20 : 22, small ? 166 : 82, {color: "#4b4032", weight: 650, size: small ? 20 : 16});
        });
        function drawPuzzle(g, k) {
            const L = pz.len, A = [[0, 0, 0], [L.a, 0, 0], [L.a, 0, pz.h], [0, 0, pz.h]], B = [[0, 0, 0], [0, L.b, 0], [0, L.b, pz.h], [0, 0, pz.h]]; D.horizon(g, k.p[1], ""); D.poly(g, k, A, "#f3e7cd", {lw: 3, stroke: INK}); D.poly(g, k, B, "#e2d0ac", {lw: 3, stroke: INK});
            const p = st.pz, V = l => (l.side === "a" ? [pz.x2 * W, k.p[1]] : [pz.x1 * W, k.p[1]]); pz.lines.forEach((l, i) => { const [s, e] = M.lineEnds(pz, i).map(q => M.project(k, q)), hot = i === hover && !p.solved, bad = p.solved && i === pz.bad; g.strokeStyle = bad ? ACCENT : hot ? D.BLUE : INK; g.lineWidth = bad || hot ? 5 : 2.5; g.lineCap = "round"; g.beginPath(); g.moveTo(...s); g.lineTo(...e); g.stroke(); if (p.solved || p.pick === i) { const v = V(l), d = Math.hypot(e[0] - s[0], e[1] - s[1]), T = Math.abs(v[0] - s[0]) / Math.abs(e[0] - s[0]) * d; D.line(g, e[0], e[1], s[0] + (e[0] - s[0]) / d * T, s[1] + (e[1] - s[1]) / d * T, {color: bad ? ACCENT : "#3f7a4c", alpha: bad ? 0.95 : 0.4}); } });
            for (const x of [pz.x1 * W, pz.x2 * W]) { g.beginPath(); g.arc(x, k.p[1], 9, 0, 6.3); g.fillStyle = ACCENT; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.stroke(); } ui.label(g, `Dalbadal ilk toxunuşla: ${p.streak} / 3`, small ? W / 2 : W - 20, BG + (small ? 62 : 86), {align: small ? "center" : "right", size: small ? 24 : 19});
        }
        let hover = -1; const lineAt = p => { const k = cam(); let b = {d: small ? 22 : 13, i: -1}; pz.lines.forEach((_, i) => { const [s, e] = M.lineEnds(pz, i).map(q => M.project(k, q)), d = M.segDist(p, s, e); if (d < b.d) b = {d, i}; }); return b.i; };
        stage.add({z: 20, cursor: "pointer", hit(p) { hover = st.mode === "wrong" ? lineAt(p) : -1; return hover >= 0; }, onClick(p) { const i = lineAt(p); if (i >= 0) pickLine(i); }});
        ui.tabs(MODES, () => st.mode, setMode);
        // əşyalar: hit — ekran qutusu, ən yaxındakı üstündür
        const boxOf = (o, k) => { const t = M.ITEMS[o.k], flat = !M.isBuilding(o.k) && t.scene === "street", w = Math.max(t.w, flat ? 1.3 : 0) / 2, l = t.l / 2, P = []; for (const a of [-w, w]) for (const b of flat ? [0] : [-l, l]) for (const y of [0, t.h]) { const p = M.project(k, [o.a + a, o.b + b, y]); if (p) P.push(p); } if (!P.length) return null; const xs = P.map(p => p[0]), ys = P.map(p => p[1]), pad = Math.max(4, 18 - (Math.max(...xs) - Math.min(...xs)) / 2); return {x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad}; };
        const hitItem = p => { if (st.mode !== "street" && st.mode !== "room") return -1; const k = cam(), L = list(); let best = -1, bz = Infinity; L.forEach((o, i) => { const b = boxOf(o, k); if (!b || p.x < b.x0 || p.x > b.x1 || p.y < b.y0 || p.y > b.y1) return; const z = o.b - M.ITEMS[o.k].l / 2; if (z < bz) { bz = z; best = i; } }); return best; };
        stage.add({z: 30, cursor: "grab", hit: p => hitItem(p) >= 0, onPointerDown(p0) {
            const i = hitItem(p0), o = list()[i], k = cam(), foot = M.project(k, [o.a, o.b, 0]) || [p0.x, p0.y], dx = foot[0] - p0.x, dy = foot[1] - p0.y; st.sel = i; syncSel(); refresh();
            return {move(p) { const q = M.ground(cam(), p.x + dx, Math.max(p.y + dy, cam().p[1] + 6)); if (q) { Object.assign(o, M.place(o.k, q.a, q.b)); syncSel(); refresh(); } }, up() { sound?.play("tick"); done(); }};
        }, draw(g) { const o = list()[st.sel]; if (!o) return; const k = cam(), t = M.ITEMS[o.k], bad = M.clashes(list()).has(st.sel), a = t.w / 2 + 0.12, l = t.l / 2 + 0.12; D.poly(g, k, [[o.a - a, o.b - l, 0], [o.a + a, o.b - l, 0], [o.a + a, o.b + l, 0], [o.a - a, o.b + l, 0]], bad ? "rgba(194,69,45,.3)" : "rgba(47,111,159,.18)", {stroke: bad ? ACCENT : D.BLUE, lw: 3}); const p = M.project(k, [o.a, o.b, 0]); if (p) kit.draw.tag(g, `${t.name}: ${fmt(o.b, 1)} m dərinlik`, M.clamp(p[0], 130, W - 130), Math.min(p[1] + 26, (st.mode === "room" ? RG : G) - 10), {size: small ? 19 : 14}); }});
        // üfüq xətti və nöqtələr
        const hyRef = () => (st.mode === "street" ? st.street : st.mode === "room" ? st.room : st.mode === "block" ? st.block : st.tower);
        stage.add({z: 25, cursor: "ns-resize", hit: p => is("street", "room", "block", "tower")() && Math.abs(p.y - hyRef().hy) < (small ? 20 : 13), onPointerDown(p0) { const d = hyRef().hy - p0.y; return {move(p) { hyRef().hy = p.y + d; limits(); syncCam(); refresh(); }, up: done}; }});
        ui.handle({visible: is("street", "room"), z: 60, pos: () => ({x: hyRef().vx, y: hyRef().hy}), set: (x, y) => { Object.assign(hyRef(), {vx: x, hy: y}); limits(); syncCam(); refresh(); }, done});
        ui.handle({visible: is("street", "room", "block"), z: 59, color: "#fff", r: small ? 18 : 13, cursor: "ns-resize", pos: () => ({x: st.mode === "block" ? W / 2 : 34, y: hyRef().hy}), set: (_, y) => { hyRef().hy = y; limits(); syncCam(); refresh(); }, done, icon(g, x, y) { g.strokeStyle = ACCENT; g.lineWidth = 2.5; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(x - 5, y + s * 3); g.lineTo(x, y + s * 8); g.lineTo(x + 5, y + s * 3); } g.stroke(); }});
        for (const q of ["x1", "x2"]) ui.handle({visible: is("block", "tower"), z: 60, pos: () => ({x: hyRef()[q], y: hyRef().hy}), set: (x, y) => { hyRef()[q] = x; if (st.mode === "tower") hyRef().hy = y; limits(); syncCam(); refresh(); }, done});
        ui.handle({visible: is("tower"), z: 60, pos: () => ({x: st.tower.x3, y: st.tower.y3}), set: (x, y) => { st.tower.x3 = x; st.tower.y3 = y; limits(); syncCam(); refresh(); }, done});
        for (let i = 2; i < 5; i++) stage.add({z: 40, cursor: "ew-resize", hit: p => { if (st.mode !== "depth") return false; const q = poleX(i); return Math.abs(p.x - q[0]) < (small ? 20 : 15) && p.y > cam().p[1] - 160 && p.y < q[1] + 30 && [2, 3, 4].every(j => Math.abs(p.x - poleX(j)[0]) >= Math.abs(p.x - q[0])); }, onPointerDown(p0) { const d = poleX(i)[0] - p0.x; st.sel = i; return {move(p) { const k = cam(), x = Math.max(k.p[0] + 8, p.x + d); setPole(i, k.f * (k.o[0] + M.POLE.a) / (x - k.p[0]) - k.o[2]); }, up() { st.sel = -1; refresh(); ctx.changed(); }}; }, draw(g, _s, {hovered}) { if (st.mode !== "depth") return; const q = poleX(i); g.beginPath(); g.arc(q[0], q[1], (small ? 13 : 9) + (hovered ? 2 : 0), 0, 6.3); g.fillStyle = D.BLUE; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.stroke(); }});
        function setPole(i, z) { st.checked = false; st.z[i] = M.clamp(z, st.z[i - 1] + 0.4, i < 4 ? st.z[i + 1] - 0.4 : 40); c.pole[i - 2].set(st.z[i]); refresh(); }
        // aşağı düymələr
        const trayY = small ? 768 : 658, bh = small ? 56 : 46; const row = (n, i, y = 0) => { const cols = small ? Math.min(3, n) : n, w = (W - 32 - 8 * (cols - 1)) / cols; return {x: 16 + (i % cols) * (w + 8), y: trayY + y + Math.floor(i / cols) * (bh + 8), w, h: bh}; };
        for (const sc of ["street", "room"]) { const K = Object.keys(M.ITEMS).filter(k => M.ITEMS[k].scene === sc); K.forEach((k, i) => ui.button(row(6, i), "+ " + M.ITEMS[k].name, () => add(k), {visible: is(sc)})); ui.button(row(6, 5), "Seçilmişi sil", remove, {visible: is(sc)}); }
        ui.button(row(3, 1), "Yoxla", checkPoles, {visible: is("depth"), kind: "primary"}); ui.button(row(3, 2), "Diaqonal üsulu", () => { st.diag = !st.diag; refresh(); ctx.changed(); }, {visible: is("depth"), active: () => st.diag}); ui.button(row(3, 0), "Yenidən", () => { st.z = START().z; st.checked = false; refresh(); }, {visible: is("depth")});
        ui.button(small ? row(1, 0) : {x: W / 2 - 150, y: 672, w: 300, h: 42}, "Növbəti çertyoj", nextPuzzle, {visible: () => st.mode === "wrong" && st.pz.solved, kind: "primary"}); ui.button(small ? {x: 16, y: 826, w: 568, h: 56} : {x: W - 216, y: 620, w: 200, h: 44}, "Başqa eskiz", () => { st.target = (st.target + 1) % TARGETS.length; refresh(); ctx.changed(); }, {visible: is("tower")});

        // ── panel ──
        const c = {}, secs = {}, end = {onChange: done}; const read = ctx.side.section("Ölçmələr").readouts([{id: "a", label: "Göz hündürlüyü", color: ACCENT}, {id: "b", label: "Baxış məsafəsi"}, {id: "c", label: "Nəticə", wide: true, color: "#2f6f9f"}]);
        const top = ctx.side.section("Çertyoj"); c.mode = top.chips({options: MODES, value: st.mode, onChange: setMode}); c.guides = top.toggle({label: "Köməkçi xətlər", value: st.guides, onChange: v => { st.guides = v; ctx.changed(); }}); top.button({label: "Jurnala yaz", onClick: log});
        const sec = (title, ...modes) => Object.assign(ctx.side.section(title), {modes}), upd = f => v => { f(v); limits(); refresh(); };
        secs.one = sec("Kamera", "street", "room"); c.eye = secs.one.slider({label: "Göz hündürlüyü", min: 0.4, max: 3.6, step: 0.01, digits: 2, unit: "m", value: 2.6, onInput: upd(v => { const r = st.mode === "room"; hyRef().hy = (r ? RG : G) - v * (r ? RS : S); }), ...end}); c.vx = secs.one.slider({label: "Birləşmə nöqtəsi, üfüqi yeri", min: 0, max: 100, step: 0.5, unit: "%", digits: 1, value: 50, onInput: upd(v => { hyRef().vx = v / 100 * W; }), ...end}); c.f = secs.one.slider({label: "Baxış məsafəsi", min: 60, max: 180, step: 1, unit: "%", digits: 0, value: 100, onInput: upd(v => { hyRef().f = v / 100 * F0[st.mode]; }), ...end});
        secs.obj = sec("Seçilmiş əşya", "street", "room"); c.oa = secs.obj.slider({label: "Sola / sağa", min: -8, max: 8, step: 0.1, digits: 1, unit: "m", value: 0, onInput: v => moveSel(v, null), ...end}); c.ob = secs.obj.slider({label: "Dərinlik", min: 0, max: 40, step: 0.1, digits: 1, unit: "m", value: 0, onInput: v => moveSel(null, v), ...end}); const r1 = secs.obj.row(); r1.button({label: "Növbəti əşya", onClick: () => { const n = list().length; if (n) { st.sel = (st.sel + 1) % n; syncSel(); refresh(); } }}); r1.button({label: "Sil", onClick: remove});
        secs.multi = sec("Birləşmə nöqtələri", "block", "tower"); for (const [k, l] of [["x1", "Sol nöqtə"], ["x2", "Sağ nöqtə"], ["hy", "Üfüqün yeri"], ["x3", "Aşağı nöqtə, üfüqi"], ["y3", "Aşağı nöqtə, şaquli"]]) c[k] = secs.multi.slider({label: l, min: 0, max: k === "hy" || k === "y3" ? stage.H : W, step: 1, digits: 0, unit: "px", value: 0, onInput: upd(v => { hyRef()[k] = v; }), ...end});
        secs.poles = sec("Dirəklər", "depth"); c.pole = [2, 3, 4].map(i => secs.poles.slider({label: `${nth(i + 1)} dirək`, min: 1, max: 30, step: 0.05, value: st.z[i], format: () => "", onInput: v => setPole(i, v), onChange: () => ctx.changed()})); secs.poles.button({label: "Yoxla", kind: "primary", onClick: checkPoles});
        secs.pz = sec("Xətlər", "wrong"); const rows = secs.pz.row(); pz.lines.concat(Array(4).fill(0)).slice(0, 12).forEach((_, i) => rows.button({label: String(i + 1), title: "Xətti seç", onClick: () => { if (i < pz.lines.length) pickLine(i); }})); secs.pz.button({label: "Növbəti çertyoj", onClick: nextPuzzle});
        ctx.side.section("Necə işləyir").note("Paralel xətlər şəkildə bir birləşmə nöqtəsinə yığılır, yerə paralel olanlar üfüqdə. Üfüq həmişə göz hündürlüyündədir: eyni boylu adamların başı onu eyni yerdə kəsir. Ölçü məsafə ilə tərs mütənasibdir: h′ = f·h/z. İki nöqtəli çertyojda düz bucaq üçün f² = d₁·d₂, üç nöqtəlidə baş nöqtə nöqtələr üçbucağının hündürlüklərinin kəsişməsidir. 60°-dən geniş baxışda kənarlar gərilmiş görünür. Əsas xətdəki ölçülər miqyasla birbaşa götürülür.");
        const chart = ctx.bottom.chart({title: "Məsafə artdıqca şəkildəki hündürlük (1,70 m boylu adam)", x: {label: "dərinlik, m", min: 0, max: 40}, y: {label: "px", min: 0}, series: [{id: "l", color: "#94a3b8"}, {id: "p", color: ACCENT, type: "dots"}]}), table = ctx.bottom.table({columns: ["Çertyoj", "Ölçü", "Nəticə"], max: 30}); table.load(ctx.saved?.rows);
        function moveSel(a, b) { const o = list()[st.sel]; if (!o) return; Object.assign(o, M.place(o.k, a ?? o.a, b ?? o.b)); refresh(); }
        function syncSel() { const o = list()[st.sel]; if (o) { c.oa.set(o.a); c.ob.set(o.b); } }
        function syncCam() { const m = st.mode, h = hyRef(); if (m === "street" || m === "room") { c.eye.set(M.eyeHeight(h.hy, m === "room" ? RG : G, m === "room" ? RS : S)); c.vx.set(h.vx / W * 100); c.f.set(h.f / F0[m] * 100); } else if (m === "block" || m === "tower") for (const k of ["x1", "x2", "hy", "x3", "y3"]) { if (h[k] != null) c[k].set(h[k]); show({host: c[k].el}, h[k] != null); } }
        const verdict = () => ({
            street() { const r = M.streetReport(st.items, eye()); return r.ok ? "Küçə düzgün qurulub" : r.clash ? "Binalar bir-birinin içinə girib" : `ev ${r.left} + ${r.right}, ağac/fənər ${r.green}, adam ${r.people}, dərinlik fərqi ${fmt(r.spread, 1)} m`; },
            room() { return `${st.furn.length} mebel${M.clashes(st.furn).size ? " (üst-üstə düşüb)" : ""}, sol/sağ divar nisbəti ${fmt(ratio(), 2)}`; }, depth() { return st.checked ? `ən böyük xəta ${fmt(Math.max(...M.poleErrors(st.z).map(Math.abs)) * 100, 0)} %` : "dirəkləri qoyub «Yoxla» basın"; },
            block() { const r = M.coneReport(cam("block")); return `baxış bucağı ${fmt(r.angle, 0)}° (hədd 60°)`; }, tower() { const e = M.matchError(cam("tower"), target()); return `eskizdən orta fərq ${e < 900 ? fmt(e, 1) : "—"} px`; }, wrong() { return `dalbadal ${st.pz.streak} / 3`; },
        })[st.mode]();
        function log() { table.add([MODES.find(m => m.value === st.mode).label, st.mode === "street" ? `göz ${fmt(eye(), 2)} m` : st.mode === "tower" || st.mode === "block" ? `f = ${fmt(cam()?.f ?? 0, 0)} px` : "—", verdict()]); sound?.play("tick"); ctx.changed(); }
        function refresh() {
            const m = st.mode, k = cam(), h = {street: eye(), room: M.eyeHeight(st.room.hy, RG, RS), depth: 1.9, block: M.eyeHeight(st.block.hy, BG, BS), wrong: pz.hy * pz.h}[m]; read.set("a", h == null ? "yuxarıdan" : `${fmt(h, 2)} m`); read.set("b", k ? `${fmt(k.f, 0)} px` : "—"); read.set("c", verdict());
            const s = st.street, f = z => 1.7 * s.f / (z + s.f / S); chart.set("l", Array.from({length: 41}, (_, z) => [z, f(z)])); chart.set("p", st.items.filter(o => o.k === "person").map(o => [o.b, f(o.b)]));
        }
        for (const k in secs) show(secs[k], secs[k].modes.includes(st.mode)); syncCam(); refresh();
        return {
            save: () => ({...st, w: W, sel: -1, rows: table.rows().slice(-30)}),
            reset() { Object.assign(st, START()); pz = M.puzzle(1, 0); table.clear(); c.guides.set(true); c.pole.forEach((p, i) => p.set(st.z[i + 2])); setMode("street"); syncCam(); },
            destroy() { unfit(); },
        };
    },
};
