// Fırça emalatxanası — rəsm: boya qatı (tük-tük çəkilən izlər), vərəqin bələdçi cizgiləri, palitra taxtası və fırçanın vəziyyəti.
import * as M from "./design_brush_model.js";
import {INK, MUTED, offscreen} from "./design_ui.js";

const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const noise = (seed, i) => { let h = (seed ^ Math.imul(i + 1, 374761393)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const TAU = Math.PI * 2, STEP_LABELS = ["çox ağ", "az ağ", "təmiz rəng", "az qara", "çox qara"];

export function createDraw(ctx, ui, L) {
    const {kit} = ctx, {draw, fx} = kit, rr = draw.roundRect, {small} = ui, P = L.paper, k = P.w / M.UW;
    const layer = offscreen(P.w * 2, P.h * 2), lg = layer.getContext("2d"), LK = layer.width / M.UW;
    const FU = small ? 32 : 21;                                             // bələdçi yazısının ölçüsü, vərəq vahidi ilə

    // ── boya qatı ──
    /** Fırçanın tükləri: hər tükün yeri, çaları və nə vaxt quruyub izdən düşdüyü çəkişin özündən törəyir (təkrar çəkiləndə eyni alınır). */
    function bristles(stroke, index) {
        const rnd = rng((index + 1) * 7919 + parseInt(stroke.p.slice(0, 4), 36)), n = Math.round(fx.clamp(stroke.s / 3.2, 5, 18)), hex = M.mixHex(stroke.r), out = [];
        for (let j = 0; j < n; j++) {
            const shade = (rnd() - 0.5) * 0.24;
            out.push({o: ((j + 0.5 + (rnd() - 0.5) * 0.5) / n - 0.5) * 0.92, color: fx.mix(hex, shade > 0 ? "#ffffff" : "#000000", Math.abs(shade)), thr: rnd() ** 2 * 0.28, base: rnd(), seed: Math.floor(rnd() * 1e6)});
        }
        return out;
    }
    const wet = (q, i, load, b) => (b === 2 ? q.base * 0.6 + noise(q.seed, i >> 2) * 0.4 < 0.52 * Math.min(1, load / 0.25) : load > q.thr && (load >= 0.25 || load / 0.25 > q.base));
    /** Çəkişi `from` nöqtəsindən sonuna qədər boya qatına çəkir (canlı çəkişdə yalnız son hissə yenilənir). */
    function paintStroke(stroke, index, from = 0) {
        const pts = M.walk(stroke), n = pts.length, br = bristles(stroke, index);
        if (!n) return;
        lg.setTransform(LK, 0, 0, LK, 0, 0); lg.lineCap = "round";
        if (n === 1) {
            const p = pts[0];
            if (stroke.b !== 2) { lg.fillStyle = M.mixHex(stroke.r); lg.beginPath(); lg.arc(p.x, p.y, p.w * 0.42, 0, TAU); lg.fill(); }
            br.forEach((q, j) => { if (!wet(q, 0, p.load, stroke.b)) return; lg.fillStyle = q.color; lg.beginPath(); lg.arc(p.x + q.o * p.w, p.y + (noise(q.seed, j) - 0.5) * p.w * 0.5, Math.max(1.4, p.w / br.length), 0, TAU); lg.fill(); });
            return;
        }
        const nx = [], ny = [];
        for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)], d = Math.hypot(c.x - a.x, c.y - a.y) || 1; nx[i] = -(c.y - a.y) / d; ny[i] = (c.x - a.x) / d; }
        const fat = stroke.b === 2 ? 1.05 : 1.8;
        for (const q of br) {
            lg.strokeStyle = q.color;
            for (let i = Math.max(1, from); i < n; i++) {
                const a = pts[i - 1], c = pts[i];
                if (!wet(q, i, c.load, stroke.b)) continue;
                lg.lineWidth = Math.max(1.6, (a.w + c.w) / 2 / br.length * fat);
                lg.beginPath(); lg.moveTo(a.x + nx[i - 1] * q.o * a.w, a.y + ny[i - 1] * q.o * a.w); lg.lineTo(c.x + nx[i] * q.o * c.w, c.y + ny[i] * q.o * c.w); lg.stroke();
            }
        }
    }
    function repaint(strokes) { lg.setTransform(1, 0, 0, 1, 0, 0); lg.clearRect(0, 0, layer.width, layer.height); strokes.forEach((s, i) => paintStroke(s, i)); }

    // ── vərəq ──
    let grain = null;
    function texture() {
        if (grain) return grain;
        grain = offscreen(P.w, P.h); const q = grain.getContext("2d"), r = rng(11);
        for (let i = 0; i < 2200; i++) { q.fillStyle = r() > 0.5 ? "rgba(255,255,255,.5)" : "rgba(120,100,70,.05)"; q.beginPath(); q.ellipse(r() * P.w, r() * P.h, 0.6 + r() * 2.4, 0.5 + r() * 1.2, r() * 3, 0, TAU); q.fill(); }
        return grain;
    }
    const sectorPath = (g, s) => { const a = (-120 + 60 * s.k) * Math.PI / 180, {x, y, r0, r1} = M.WHEEL; g.beginPath(); g.arc(x, y, r1, a, a + TAU / 6); g.arc(x, y, r0, a + TAU / 6, a, true); g.closePath(); };
    const leafPath = g => { const {x, y, r, d} = M.LEAF, a = Math.asin(d / r); g.beginPath(); g.arc(x, y + d, r, Math.PI + a, TAU - a); g.arc(x, y - d, r, a, Math.PI - a); g.closePath(); };
    const text = (g, s, x, y, {size = FU, color = "rgba(31,42,55,.62)", align = "center", weight = 650} = {}) => { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(s, x, y); g.textBaseline = "alphabetic"; };
    /** Boyanın altında qalan çap: hazır əsas rənglər, yazılar, bələdçi formalar. */
    function guides(g, id) {
        if (id === "line") {
            g.fillStyle = "rgba(31,42,55,.09)"; g.beginPath(); g.moveTo(150, 598); g.lineTo(850, 578); g.lineTo(850, 622); g.lineTo(150, 602); g.closePath(); g.fill();
            text(g, "nazik", 150, 650, {align: "left"}); text(g, "qalın", 850, 650, {align: "right"}); text(g, "sürətli → yavaş", 500, 650);
        } else if (id === "wheel") {
            for (const s of M.SECTORS) {
                sectorPath(g, s); g.fillStyle = s.mix ? "rgba(31,42,55,.035)" : M.TUBES[s.paint]; g.fill();
                const a = (-90 + 60 * s.k) * Math.PI / 180, r = (M.WHEEL.r0 + M.WHEEL.r1) / 2;
                if (s.mix) text(g, s.name.toLowerCase(), M.WHEEL.x + Math.cos(a) * r, M.WHEEL.y + Math.sin(a) * r);
            }
            text(g, "əsas +", M.WHEEL.x, M.WHEEL.y - FU * 0.6, {size: FU * 0.9}); text(g, "əsas", M.WHEEL.x, M.WHEEL.y + FU * 0.6, {size: FU * 0.9});
        } else if (id === "leaf") {
            g.strokeStyle = "rgba(31,42,55,.13)"; g.lineWidth = 3; g.beginPath(); g.moveTo(275, 368); g.lineTo(725, 368); for (let i = 0; i < 5; i++) { const x = 340 + i * 75; g.moveTo(x, 368); g.lineTo(x + 46, 368 - 70 + Math.abs(i - 2) * 16); g.moveTo(x, 368); g.lineTo(x + 46, 368 + 70 - Math.abs(i - 2) * 16); } g.stroke();
        } else if (id === "warm") {
            text(g, "isti", 125, 510, {align: "left", color: "#b4471f"}); text(g, "soyuq", 875, 510, {align: "right", color: "#1f5f9e"});
            g.strokeStyle = "rgba(31,42,55,.4)"; g.lineWidth = 3; g.beginPath(); g.moveTo(250, 510); g.lineTo(730, 510); g.moveTo(712, 498); g.lineTo(730, 510); g.lineTo(712, 522); g.stroke();
        } else if (id === "tone") {
            M.STEPS.forEach((s, i) => text(g, STEP_LABELS[i], s.x + s.w / 2, s.y + s.h + FU * 1.1, {size: FU * 0.9}));
            text(g, "açıq çalar ← ağ", 250, 250, {size: FU * 0.9}); text(g, "qara → tünd çalar", 750, 250, {size: FU * 0.9});
        } else if (id === "tex") text(g, "tüklərin arasından kağız görünsün", 500, 478 + FU * 1.2);
    }
    /** Boyanın üstündən görünən nazik kontur (sərhəd itməsin). */
    function outlines(g, id) {
        g.setLineDash([10, 9]); g.lineWidth = 2.2; g.strokeStyle = "rgba(31,42,55,.55)";
        if (id === "line") { g.strokeStyle = "rgba(31,42,55,.22)"; g.beginPath(); g.moveTo(120, 368); g.bezierCurveTo(330, 250, 640, 480, 880, 350); g.stroke(); }
        else if (id === "wheel") for (const s of M.SECTORS) { sectorPath(g, s); g.stroke(); }
        else if (id === "leaf") { leafPath(g); g.stroke(); }
        else if (id === "warm" || id === "tone") for (const r of id === "warm" ? M.COLS : M.STEPS) g.strokeRect(r.x, r.y, r.w, r.h);
        else if (id === "tex") g.strokeRect(M.TEXTURE.x, M.TEXTURE.y, M.TEXTURE.w, M.TEXTURE.h);
        g.setLineDash([]);
    }
    function paper(g, id) {
        g.fillStyle = "rgba(60,45,20,.2)"; rr(g, P.x + 4, P.y + 7, P.w, P.h, 6); g.fill();
        g.fillStyle = "#fbf8f1"; g.fillRect(P.x, P.y, P.w, P.h); g.drawImage(texture(), P.x, P.y);
        const unit = fn => { g.save(); g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip(); g.translate(P.x, P.y); g.scale(k, k); fn(g, id); g.restore(); };
        unit(guides); g.drawImage(layer, P.x, P.y, P.w, P.h); unit(outlines);
        g.strokeStyle = "rgba(31,42,55,.3)"; g.lineWidth = 1; g.strokeRect(P.x + 0.5, P.y + 0.5, P.w - 1, P.h - 1);
    }
    /** Göstəricinin altında fırçanın ucu: dairə (dəyirmi, quru) və ya 45° əyilmiş kənar (yastı). */
    function tip(g, x, y, st, color) {
        const r = st.size * k / 2;
        g.save(); g.lineWidth = 1.5; g.strokeStyle = "rgba(20,30,40,.75)"; g.fillStyle = color ? fx.rgba(color, 0.35) : "rgba(255,255,255,.4)";
        if (st.b === 1) { g.translate(x, y); g.rotate(M.FLAT_ANGLE); rr(g, -r, -Math.max(2, r * 0.18), 2 * r, Math.max(4, r * 0.36), 2); g.fill(); g.stroke(); }
        else { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); if (st.b === 2) g.setLineDash([3, 3]); g.stroke(); }
        g.restore();
    }

    // ── palitra ──
    function blob(g, x, y, r, hex, seed, wobble = 0) {
        g.beginPath(); for (let i = 0; i <= 36; i++) { const a = i / 36 * TAU, q = r * (1 + 0.06 * Math.sin(3 * a + seed) + 0.04 * Math.sin(5 * a - seed * 2 + wobble)); g.lineTo(x + q * Math.cos(a), y + q * 0.95 * Math.sin(a)); } g.closePath();
        const c = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1); c.addColorStop(0, fx.mix(hex, "#ffffff", 0.2)); c.addColorStop(0.4, hex); c.addColorStop(1, fx.mix(hex, "#000000", 0.16)); g.fillStyle = c; g.fill();
        g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = Math.max(2, r * 0.07); g.lineCap = "round"; g.beginPath(); g.arc(x, y, r * 0.7, 3.5, 4.5); g.stroke();
    }
    function palette(g, st, t) {
        const b = L.board, held = st.hold.r ? M.mixHex(st.hold.r) : null, F = small ? 20 : 15;
        g.fillStyle = "#c9a377"; rr(g, b.x, b.y, b.w, b.h, 18); g.fill(); g.strokeStyle = "rgba(90,60,30,.35)"; g.lineWidth = 2; g.stroke();
        L.wells.forEach((w, i) => {
            g.beginPath(); g.arc(w.x, w.y, w.r + 5, 0, TAU); g.fillStyle = "#fffdf8"; g.fill(); if (st.hold.pure === i) { g.lineWidth = 4; g.strokeStyle = INK; g.stroke(); }
            blob(g, w.x, w.y, w.r - 2, M.TUBES[i], i * 1.9); ui.label(g, M.PAINTS[i].name, w.x, w.y + w.r + (small ? 30 : 23), {align: "center", size: F, color: "#2b1c0e"});
        });
        const j = L.jar; g.beginPath(); g.arc(j.x, j.y, j.r + 4, 0, TAU); g.fillStyle = "#e9f1f6"; g.fill(); g.strokeStyle = "rgba(31,42,55,.35)"; g.lineWidth = 2; g.stroke();
        g.beginPath(); g.arc(j.x, j.y, j.r - 3, 0, TAU); g.fillStyle = st.murky ? fx.mix("#bcd9ea", st.murky, 0.3) : "#bcd9ea"; g.fill(); g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 2; g.beginPath(); g.arc(j.x, j.y, j.r * 0.55, 3.6, 4.8); g.stroke();
        ui.label(g, "Su", j.x, j.y + j.r + (small ? 30 : 23), {align: "center", size: F, color: "#2b1c0e"});
        const d = L.dish, n = M.total(st.dish); g.beginPath(); g.arc(d.x, d.y, d.r, 0, TAU); g.fillStyle = "#fffdf8"; g.fill(); g.strokeStyle = "rgba(90,60,30,.4)"; g.lineWidth = 2; g.stroke();
        g.beginPath(); g.arc(d.x, d.y, d.r - 9, 0, TAU); g.strokeStyle = "rgba(0,0,0,.07)"; g.lineWidth = 5; g.stroke();
        if (n) {
            blob(g, d.x, d.y, d.r * (0.42 + 0.4 * Math.min(1, n / 8)), M.mixHex(st.dish), 1.3, t * 0.5);
            if (st.swirl > 0 && st.last >= 0) { g.strokeStyle = M.TUBES[st.last]; g.lineWidth = 9 * st.swirl; g.globalAlpha = st.swirl; g.lineCap = "round"; g.beginPath(); for (let i = 0; i < 30; i++) { const a = i / 6 + t * 5, q = d.r * 0.5 * i / 30; g.lineTo(d.x + q * Math.cos(a), d.y + q * Math.sin(a)); } g.stroke(); g.globalAlpha = 1; }
        } else ui.para(g, small ? "Qarışdırma qabı" : "Qarışdırma qabı: boya götürüb bura toxunun", d.x, d.y - F * 0.9, d.r * 1.5, {align: "center", size: F});
        // fırçanın vəziyyəti
        const h = L.hold, load = st.hold.load;
        g.fillStyle = "rgba(255,253,248,.92)"; rr(g, h.x, h.y, h.w, h.h, 12); g.fill();
        ui.label(g, `${M.BRUSHES[st.b].name} fırçada`, h.x + 14, h.y + (small ? 32 : 26), {size: small ? 21 : 16});
        const sw = small ? 56 : 46, sy = h.y + (small ? 46 : 38); g.fillStyle = held || "#eee7d8"; rr(g, h.x + 14, sy, sw, sw, 8); g.fill(); g.strokeStyle = "rgba(0,0,0,.2)"; g.lineWidth = 1; g.stroke();
        ui.para(g, held ? M.recipeText(st.hold.r) : "boya yoxdur", h.x + 24 + sw, sy + F, h.w - sw - 36, {size: F, color: held ? INK : MUTED, weight: 650});
        const by = sy + (small ? sw + 30 : 86), bw = h.w - 28; ui.label(g, `Boya ehtiyatı: ${Math.round(load * 100)} %`, h.x + 14, by, {size: F, color: load < 0.25 ? "#a6321c" : MUTED});
        g.fillStyle = "#d9d3c5"; rr(g, h.x + 14, by + 9, bw, 10, 5); g.fill(); if (load > 0.01 && held) { g.fillStyle = held; rr(g, h.x + 14, by + 9, Math.max(10, bw * load), 10, 5); g.fill(); g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 1; g.stroke(); }
    }
    /** Vərəqin tapşırığı və yoxlamanın sətirləri. */
    function info(g, sheet, res, fresh) {
        const r = L.info, F = small ? 20 : 15.5; g.fillStyle = "rgba(255,253,248,.94)"; rr(g, r.x, r.y, r.w, r.h, 12); g.fill();
        let y = r.y + (small ? 28 : 26);
        if (!small || fresh || !res.lines.length) y = ui.para(g, sheet.hint, r.x + 14, y, r.w - 28, {size: F, lh: 1.28}) + 6;
        for (const l of small && fresh ? [] : res.lines) { g.fillStyle = l.ok ? "#1f7a4a" : "#b7791f"; g.beginPath(); g.arc(r.x + 22, y - F * 0.33, 5.5, 0, TAU); g.fill(); y = ui.para(g, l.text, r.x + 36, y, r.w - 50, {size: F, lh: 1.25, color: l.ok ? "#166534" : INK, weight: 650}) + 3; }
    }
    return {layer, paintStroke, repaint, paper, tip, palette, info};
}
