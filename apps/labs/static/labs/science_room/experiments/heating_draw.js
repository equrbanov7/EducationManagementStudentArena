// Fizika · İstilik və hal dəyişməsi — RƏSM: ocaq və alov, elektrik plitəsi, buz hamamı, ştativ-tor,
// stəkanın içi (buz kubları, konveksiya, qabarcıq rüşeymləri, tər), tigel, metal blok, kalorimetr,
// qapaq, zond və ölçü cihazı, saniyəölçən, divar cədvəli, rəf əşyaları. Hamısı məntiqi koordinatlarda.
import {SUBS, METALS} from "./heating_model.js";

export const GEO = {
    BENCH: 560, AX: 600, GAUZE: 438, BW: 150, BH: 176, CAP: 520,          // stəkan: 520 mL = tam hündürlük
    BX: 775, CUP: {w: 128, h: 140, iw: 92, ih: 116},
    SHELF: 132, INSET: {x: 884, y: 36, w: 296, h: 250}, METER: {x: 905, y: 560},
    RACK: 990, LID: {x: 1136, y: 556}, WATCH: {x: 792, y: 132}, POSTER: {x: 28, y: 186, w: 262, h: 178},
    HOME: {burner: 58, plate: 228, bath: 398},
};
const TAU = Math.PI * 2;
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Deterministik «təsadüfi» ədəd (0..1) — hər kadr eyni qalan yerləşmələr üçün. */
export const hash = i => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function lobe(g, x, y, w, h, sway) {
    g.beginPath(); g.moveTo(x - w, y);
    g.bezierCurveTo(x - w * 1.35, y - h * 0.45, x - w * 0.15 + sway, y - h * 0.78, x + sway, y - h);
    g.bezierCurveTo(x + w * 0.15 + sway, y - h * 0.78, x + w * 1.35, y - h * 0.45, x + w, y);
    g.closePath();
}

/** Alov: p 0..1. Az güc — sarı, tənbəl; çox güc — göy, hündür, daxili konuslu. ceil — torun alt səthi (alov yayılır). */
export function flame(g, fx, x, y, p, t, ceil) {
    if (p <= 0.01) return;
    const f = Math.sin(t * 23 + x) * 0.5 + Math.sin(t * 37.3) * 0.3 + Math.sin(t * 11.3) * 0.2;
    const hot = cl((p - 0.2) / 0.5);
    let h = (24 + 98 * p) * (1 + 0.09 * f), w = 8 + 12 * p;
    const sway = f * 5 * (1 - hot * 0.6);
    let spread = 0;
    if (ceil != null && y - h < ceil) { spread = cl((ceil - (y - h)) / h, 0, 0.8); h = y - ceil + 3; w *= 1 + 3.4 * spread; }
    const outer = fx.mix("#ff9a1c", "#2f6bff", hot), mid = hot < 0.5 ? fx.mix("#ffd23f", "#fff1cf", hot * 2) : fx.mix("#fff1cf", "#8cc8ff", hot * 2 - 1);
    g.save();
    const glow = g.createRadialGradient(x, y - h * 0.55, 2, x, y - h * 0.55, h * 1.1 + 34);
    glow.addColorStop(0, fx.rgba(fx.mix("#ffb347", "#8fb8ff", hot), 0.42)); glow.addColorStop(1, fx.rgba(outer, 0));
    g.fillStyle = glow; g.fillRect(x - 170, y - h - 90, 340, h + 130);
    if (ceil != null) { g.beginPath(); g.rect(x - 200, ceil, 400, y - ceil + 4); g.clip(); }
    const grad = g.createLinearGradient(0, y - h, 0, y);
    grad.addColorStop(0, fx.rgba(outer, 0.25)); grad.addColorStop(0.4, fx.rgba(outer, 0.8)); grad.addColorStop(1, fx.rgba("#2a55e8", 0.9));
    g.fillStyle = grad; lobe(g, x, y, w, h, sway); g.fill();
    g.fillStyle = fx.rgba(mid, 0.85); lobe(g, x, y, w * 0.6, h * (0.72 + 0.05 * Math.sin(t * 31)), sway * 0.6); g.fill();
    if (hot > 0.15) { g.fillStyle = `rgba(225,244,255,${0.55 + 0.4 * hot})`; lobe(g, x, y, 5 + 2 * p, h * 0.4 * (spread ? 0.8 : 1), 0); g.fill(); }
    else { g.fillStyle = "rgba(255,246,200,.8)"; lobe(g, x, y, 3.5 + 2 * p, h * 0.4, sway * 0.3); g.fill(); }
    if (spread > 0.05) {                                                // torun altında yayılan alov dilləri
        for (let i = -1; i <= 1; i += 2) {
            const lx = x + i * w * (0.75 + 0.12 * Math.sin(t * 17 + i));
            g.fillStyle = fx.rgba(outer, 0.6); lobe(g, lx, ceil + 16, 9, 22 + 6 * Math.sin(t * 29 + i * 2), i * 6); g.fill();
        }
    }
    g.restore();
}

export function knob(g, x, y, r, frac, hovered, color = "#e2e8f0") {
    g.fillStyle = "#111827"; g.beginPath(); g.arc(x, y, r + 3, 0, TAU); g.fill();
    g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1.5;
    for (let i = 0; i <= 6; i++) { const a = Math.PI * 0.75 + (i / 6) * Math.PI * 1.5; g.beginPath(); g.moveTo(x + Math.cos(a) * (r + 5), y + Math.sin(a) * (r + 5)); g.lineTo(x + Math.cos(a) * (r + 8), y + Math.sin(a) * (r + 8)); g.stroke(); }
    const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    gr.addColorStop(0, "#ffffff"); gr.addColorStop(1, color);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    const a = Math.PI * 0.75 + cl(frac) * Math.PI * 1.5;
    g.strokeStyle = frac > 0.01 ? "#dc2626" : "#334155"; g.lineWidth = 3; g.lineCap = "round";
    g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25); g.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9); g.stroke();
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.9)"; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.arc(x, y, r + 11, 0, TAU); g.stroke(); g.setLineDash([]); }
}

/** Qaz ocağı (alov ayrıca çəkilir). Borunun ucu: y − 70. */
export function burner(g, d, x, y) {
    d.shadow(g, x, y + 2, 110);
    g.strokeStyle = "#b45309"; g.lineWidth = 6; g.lineCap = "round";               // qaz şlanqı
    g.beginPath(); g.moveTo(x - 30, y - 9); g.bezierCurveTo(x - 70, y - 6, x - 60, y + 30, x - 110, y + 16); g.stroke();
    const base = g.createLinearGradient(0, y - 16, 0, y);
    base.addColorStop(0, "#64748b"); base.addColorStop(1, "#334155");
    g.fillStyle = base; d.roundRect(g, x - 44, y - 16, 88, 16, 6); g.fill();
    const tube = g.createLinearGradient(x - 9, 0, x + 9, 0);
    tube.addColorStop(0, "#5b6776"); tube.addColorStop(0.45, "#e2e8f0"); tube.addColorStop(1, "#5b6776");
    g.fillStyle = tube; g.fillRect(x - 8, y - 70, 16, 56);
    g.fillStyle = "#1f2937"; d.roundRect(g, x - 12, y - 34, 24, 12, 3); g.fill();      // hava halqası
    g.fillStyle = "#0b1220"; g.beginPath(); g.ellipse(x, y - 28, 3, 4, 0, 0, TAU); g.fill();
    g.fillStyle = "#94a3b8"; g.fillRect(x - 10, y - 72, 20, 4);
}

/** Elektrik plitəsi: gövdə 170×114, üst səthi y − 114. glow 0..1 (közərmə), watts — ekran. */
export function plate(g, d, fx, x, y, glow, text) {
    d.shadow(g, x, y + 2, 220);
    const body = g.createLinearGradient(0, y - 100, 0, y);
    body.addColorStop(0, "#eef2f6"); body.addColorStop(1, "#c5ced8");
    g.fillStyle = body; d.roundRect(g, x - 85, y - 100, 170, 100, 10); g.fill();
    g.strokeStyle = "rgba(15,23,42,.18)"; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = "#1f2937"; d.roundRect(g, x - 88, y - 114, 176, 16, 5); g.fill();           // keramik üst
    const hot = fx.mix("#3b4250", "#ff5a1f", cl(glow));
    const top = g.createLinearGradient(x - 70, 0, x + 70, 0);
    top.addColorStop(0, "#2a303b"); top.addColorStop(0.5, hot); top.addColorStop(1, "#2a303b");
    g.fillStyle = top; d.roundRect(g, x - 74, y - 113, 148, 6, 3); g.fill();
    if (glow > 0.08) {
        g.save();
        const gl = g.createRadialGradient(x, y - 112, 4, x, y - 112, 100);
        gl.addColorStop(0, `rgba(255,96,40,${0.32 * glow})`); gl.addColorStop(1, "rgba(255,96,40,0)");
        g.fillStyle = gl; g.fillRect(x - 110, y - 190, 220, 100); g.restore();
    }
    g.fillStyle = "#0f1f1a"; d.roundRect(g, x - 70, y - 78, 78, 30, 5); g.fill();
    g.font = "700 17px ui-monospace, Menlo, monospace"; g.textAlign = "right"; g.fillStyle = glow > 0.02 ? "#fca5a5" : "#a7f3d0";
    g.fillText(text, x + 2, y - 57);
    g.font = d.font(10, 700); g.fillStyle = "#475569"; g.textAlign = "left"; g.fillText("ELEKTRİK PLİTƏSİ", x - 70, y - 30);
    g.fillStyle = glow > 0.02 ? "#ef4444" : "#64748b"; g.beginPath(); g.arc(x - 64, y - 14, 4, 0, TAU); g.fill();
    for (const fxp of [-70, 62]) { g.fillStyle = "#475569"; g.fillRect(x + fxp, y - 3, 10, 4); }
}

function crushedIce(g, x0, y0, w, h, t, seed, alpha) {
    for (let i = 0; i < Math.round(w * h / 420); i++) {
        const px = x0 + hash(i + seed) * w, py = y0 + hash(i * 3 + seed + 5) * h, s = 7 + hash(i * 7 + seed) * 9;
        g.save(); g.translate(px, py + Math.sin(t * 0.8 + i) * 0.8); g.rotate(hash(i * 11 + seed) * 3);
        g.fillStyle = `rgba(235,247,255,${alpha})`; g.strokeStyle = `rgba(150,195,225,${alpha})`; g.lineWidth = 1;
        g.beginPath(); g.roundRect(-s / 2, -s / 2, s, s * 0.8, 2); g.fill(); g.stroke(); g.restore();
    }
}
/** Buz-duz hamamı. big=false: masadakı kiçik ləyən; big=true: ştativi əhatə edən iri ləyən (back/front iki keçid). */
export function bath(g, d, x, y, big, pass, t) {
    const w = big ? 310 : 150, h = big ? 176 : 74;
    if (pass === "back") {
        d.shadow(g, x, y + 2, w * 1.25);
        g.fillStyle = "rgba(215,236,248,.5)"; d.roundRect(g, x - w / 2, y - h, w, h, [6, 6, 18, 18]); g.fill();
        if (!big) crushedIce(g, x - w / 2 + 8, y - h + 14, w - 16, h - 22, t, 3, 0.95);
        return;
    }
    if (big) {
        g.fillStyle = "rgba(168,214,240,.30)"; d.roundRect(g, x - w / 2 + 4, y - h + 22, w - 8, h - 26, [2, 2, 15, 15]); g.fill();
        crushedIce(g, x - w / 2 + 8, y - h + 16, 74, h - 30, t, 9, 0.9);
        crushedIce(g, x + w / 2 - 82, y - h + 16, 74, h - 30, t, 21, 0.9);
        crushedIce(g, x - w / 2 + 8, y - 40, w - 16, 28, t, 33, 0.8);
    }
    g.strokeStyle = "rgba(70,100,115,.8)"; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(x - w / 2 - 6, y - h); g.lineTo(x - w / 2, y - h + 8); g.lineTo(x - w / 2, y - 16);
    g.quadraticCurveTo(x - w / 2, y, x - w / 2 + 16, y); g.lineTo(x + w / 2 - 16, y); g.quadraticCurveTo(x + w / 2, y, x + w / 2, y - 16);
    g.lineTo(x + w / 2, y - h + 8); g.lineTo(x + w / 2 + 6, y - h); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x - w / 2 + 8, y - h + 20); g.lineTo(x - w / 2 + 8, y - 22); g.stroke();
    d.tag(g, "Buz + duz · −18 °C", x, y - (big ? 20 : h + 14), {size: 11, bg: "#e0f2fe", color: "#075985"});
}

/** Ştativ və asbest torlu məftil. hot 0..1 — torun mərkəzinin közərməsi. */
export function tripod(g, fx, x, y, top, hot) {
    g.strokeStyle = "#4b5865"; g.lineWidth = 6; g.lineCap = "round";
    g.beginPath(); g.moveTo(x - 96, y); g.lineTo(x - 82, top + 6); g.moveTo(x + 96, y); g.lineTo(x + 82, top + 6); g.stroke();
    g.strokeStyle = "#3b4652"; g.lineWidth = 4; g.beginPath(); g.moveTo(x, top + 8); g.lineTo(x, top + 30); g.stroke();
    g.fillStyle = "#56626f"; g.beginPath(); g.roundRect(x - 100, top, 200, 7, 3); g.fill();
    const c = g.createLinearGradient(x - 60, 0, x + 60, 0), mid = fx.mix("#d9dde2", "#ff7a3a", cl(hot) * 0.8);
    c.addColorStop(0, "#aab3bd"); c.addColorStop(0.5, mid); c.addColorStop(1, "#aab3bd");
    g.fillStyle = c; g.fillRect(x - 62, top, 124, 6);
    g.strokeStyle = "rgba(30,41,59,.35)"; g.lineWidth = 1;
    for (let i = -96; i <= 96; i += 8) { g.beginPath(); g.moveTo(x + i, top); g.lineTo(x + i, top + 7); g.stroke(); }
}

/** İsti havanın titrəməsi (qızdırıcının üstündə dalğalı şəffaf zolaqlar). */
export function shimmer(g, x, y, w, h, t, k) {
    if (k < 0.03) return;
    g.save(); g.lineWidth = 2.2; g.lineCap = "round";
    for (let i = 0; i < 7; i++) {
        const px = x - w / 2 + (w * (i + 0.5)) / 7, ph = (t * 0.55 + hash(i)) % 1;
        g.strokeStyle = `rgba(255,255,255,${0.5 * k * Math.sin(ph * Math.PI)})`;
        g.beginPath();
        for (let j = 0; j <= 8; j++) {
            const yy = y - h * (ph * 0.6 + j * 0.05), xx = px + Math.sin(t * 5 + i * 1.7 + j * 0.9) * (4 + j * 0.8);
            if (j) g.lineTo(xx, yy); else g.moveTo(xx, yy);
        }
        g.stroke();
    }
    g.restore();
}

function iceCube(g, x, y, s, rot, t, i) {
    g.save(); g.translate(x, y); g.rotate(rot + Math.sin(t * 1.3 + i * 2.1) * 0.05);
    const gr = g.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
    gr.addColorStop(0, "rgba(245,252,255,.95)"); gr.addColorStop(0.55, "rgba(190,226,246,.82)"); gr.addColorStop(1, "rgba(150,205,238,.9)");
    g.fillStyle = gr; g.beginPath(); g.roundRect(-s / 2, -s / 2, s, s, s * 0.22); g.fill();
    g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 1.4; g.stroke();
    g.strokeStyle = "rgba(120,180,215,.55)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(-s * 0.25, -s * 0.1); g.lineTo(s * 0.05, s * 0.12); g.lineTo(s * 0.28, -s * 0.2); g.stroke();
    g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.roundRect(-s * 0.34, -s * 0.36, s * 0.3, s * 0.12, 2); g.fill();
    g.restore();
}
function waxLump(g, x, y, s, i) {
    g.fillStyle = "#fbf6e2"; g.strokeStyle = "rgba(150,130,70,.45)"; g.lineWidth = 1.2;
    g.beginPath(); g.ellipse(x, y, s * 0.56, s * 0.44, hash(i) * 0.6 - 0.3, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = "rgba(255,255,255,.8)"; g.beginPath(); g.ellipse(x - s * 0.15, y - s * 0.15, s * 0.18, s * 0.08, -0.4, 0, TAU); g.fill();
}

function graduations(g, d, x, by, w, h) {
    g.strokeStyle = "rgba(40,60,70,.5)"; g.lineWidth = 1.1; g.font = d.font(9.5, 600); g.fillStyle = "rgba(40,60,70,.7)"; g.textAlign = "right";
    for (let v = 50; v <= 450; v += 50) {
        const y = by - h * v / GEO.CAP, long = v % 100 === 0;
        g.beginPath(); g.moveTo(x + w / 2 - 5, y); g.lineTo(x + w / 2 - (long ? 20 : 12), y); g.stroke();
        if (long) g.fillText(String(v), x + w / 2 - 23, y + 3);
    }
    g.fillText("mL", x + w / 2 - 6, by - h + 22);
}

/** Stəkandakı mayenin səviyyəsi (0..1) — həcmdən: maye + bərk hissənin batmış həcmi. */
export function fillLevel(s) {
    const sub = SUBS[s.sub];
    if (!sub) return 0;
    const Vl = s.ml / sub.rhoL * 1e6, Vs = s.ms / sub.rhoS * 1e6;
    const sunk = sub.floats ? Math.min(Vs, s.ms / sub.rhoL * 1e6) * cl(Vl / (Vs * 0.5 + 1)) : Vs;
    return cl((Vl + sunk) / GEO.CAP, 0, 0.96);
}

/**
 * Stəkan + içindəkilər. o: {x, by, s (nümunə), Tb, t, boil 0..1, heat 0..1, stir, lid, n (kub sayı), fog 0..1, cracked}
 * Qaytarır {surf, depth} — mayenin səth y-i və dərinliyi (px).
 */
export function beaker(g, d, fx, o) {
    const {x, by, s, t} = o, w = GEO.BW, h = GEO.BH, sub = SUBS[s.sub];
    const gasOnly = sub && s.ms + s.ml < 1e-7 && s.mv > 1e-7;
    const level = sub && !gasOnly ? fillLevel(s) : 0;
    const liquid = sub && s.ml > 1e-6;
    const hue = sub ? (s.sub === "paraffin" ? "#ecd98a" : sub.color) : "#7dd3fc";
    const surf = d.vessel(g, {type: "beaker", x, y: by, w, h, level: liquid ? level : 0, color: hue, alpha: s.sub === "water" ? 0.5 : 0.46,
        t, wave: 1.4, agitation: 1 + o.boil * 5 + (o.stir ? 1.5 : 0), noShadow: true});
    graduations(g, d, x, by, w, h);
    const depth = by - surf;
    const shape = d.vesselShape("beaker", x, by, w, h);
    g.save(); shape.path(g); g.closePath(); g.clip();
    if (sub && (o.lid || gasOnly) && (s.mv > 1e-7 || o.boil > 0.02)) {                  // qapağın altında buxar
        const a = cl(0.3 + (s.mv / (s.mv + s.ml + 1e-9)) * 0.45 + o.boil * 0.25, 0, 0.85);
        for (let i = 0; i < 9; i++) {
            const px = x - w / 2 + hash(i + 40) * w + Math.sin(t * 0.9 + i) * 14, py = by - h + 14 + hash(i * 5 + 2) * Math.max(10, h - depth - 20) + Math.cos(t * 0.7 + i * 2) * 8;
            const r = 44 + hash(i * 9) * 26, gr = g.createRadialGradient(px, py, 2, px, py, r);
            gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = gr; g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
        }
    }
    if (o.fog > 0.02) {                                                               // şüşənin tərləməsi
        const top = Math.max(by - h + 6, surf - 70), gr = g.createLinearGradient(0, surf, 0, top);
        gr.addColorStop(0, `rgba(255,255,255,${0.5 * o.fog})`); gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr; g.fillRect(x - w / 2, top, w, surf - top);
        g.fillStyle = `rgba(255,255,255,${0.75 * o.fog})`;
        for (let i = 0; i < 16; i++) {
            const px = x - w / 2 + 6 + hash(i + 70) * (w - 12), py = top + ((hash(i * 3 + 71) + t * 0.012 * (1 + hash(i))) % 1) * (surf - top);
            g.beginPath(); g.ellipse(px, py, 1.6, 2.4, 0, 0, TAU); g.fill();
        }
    }
    if (sub && s.ms > 1e-6) {                                                           // bərk tikələr (buz kubları / parafin)
        const n = Math.max(1, o.n || 4), vol = s.ms / n / sub.rhoS * 1e6;                 // sm³
        const side = cl(Math.cbrt(vol) * (sub.floats ? 11.5 : 8.5), 3, 46), per = Math.max(1, Math.floor((w - 14) / (side + 3)));
        const rows = Math.ceil(n / per), stack = rows * (side + 1);
        const lift = sub.floats && depth > stack * 0.9 ? depth - stack * 0.9 : 0;
        for (let i = 0; i < n; i++) {
            const r = Math.floor(i / per), k = i % per, inRow = Math.min(per, n - r * per);
            const px = x + (k - (inRow - 1) / 2) * (side + 3) + (hash(i + 1) - 0.5) * 4;
            const py = by - 4 - side / 2 - r * (side + 1) - lift + (lift ? Math.sin(t * 1.6 + i) * 1.6 : 0);
            if (s.sub === "paraffin") waxLump(g, px, py, side * 1.08, i);
            else iceCube(g, px, py, side, (hash(i + 9) - 0.5) * 0.5, t, i);
        }
    }
    if (liquid && o.boil > 0.08) {                                                     // qaynar səth: partlayan iri qabarcıqlar
        for (let i = 0; i < 9; i++) {
            const ph = (t * (1.6 + hash(i + 50)) + hash(i + 51)) % 1, px = x - w / 2 + 12 + hash(i + 52 + Math.floor(t * (1.6 + hash(i + 50)) + hash(i + 51))) * (w - 24);
            const r = (3 + 9 * ph) * cl(o.boil * 1.4);
            g.fillStyle = `rgba(255,255,255,${0.30 * (1 - ph)})`; g.strokeStyle = `rgba(255,255,255,${0.9 * (1 - ph * 0.7)})`; g.lineWidth = 1.3;
            g.beginPath(); g.arc(px, surf + 1, r, Math.PI, 0); g.fill(); g.stroke();
        }
    }
    if (liquid && depth > 6) {
        if (o.stir) {                                                                 // qarışdırma burulğanı
            g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 1.5;
            for (let i = 0; i < 3; i++) { const ph = (t * 1.4 + i / 3) % 1; g.beginPath(); g.ellipse(x, surf + depth * (0.25 + 0.25 * i), (w / 2 - 14) * (0.4 + 0.6 * ph), 4 + 3 * ph, 0, ph * 4, ph * 4 + 4.4); g.stroke(); }
        } else if (o.heat > 0.04 && o.boil < 0.3 && depth > 22) {                       // konveksiya: ortada isti qalxır, kənarda soyuq enir
            const rx = w / 4 - 9, ry = depth / 2 - 5, cy = by - depth / 2;
            g.lineWidth = 2.2; g.lineCap = "round";
            for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 5; i++) {
                const th = (t * (0.5 + o.heat * 0.9) + i / 5) * TAU;
                const pos = a => [x + side * (w / 4) - side * rx * Math.cos(a), cy - ry * Math.sin(a)];   // ortada yuxarı
                const rising = Math.cos(th) > 0;
                g.strokeStyle = rising ? `rgba(255,120,60,${0.42 * o.heat})` : `rgba(40,110,220,${0.34 * o.heat})`;
                g.beginPath(); g.moveTo(...pos(th)); g.lineTo(...pos(th + 0.25)); g.lineTo(...pos(th + 0.5)); g.stroke();
            }
        }
        const k = cl((s.T - (o.Tb - 32)) / 30) * (o.heat > 0.02 || o.boil > 0 ? 1 : 0.25);   // dibdə qabarcıq rüşeymləri
        if (k > 0.02 && Number.isFinite(o.Tb)) {
            for (let i = 0; i < 22 * k; i++) {
                const wall = i % 5 === 4, u = hash(i + 100);
                const px = wall ? x + (i % 2 ? 1 : -1) * (w / 2 - 5) : x - w / 2 + 10 + u * (w - 20);
                const py = wall ? by - 6 - hash(i + 3) * depth * 0.5 : by - 4 - hash(i * 2 + 7) * 3;
                const r = (1.2 + hash(i * 4) * 2.6 * k) * (1 + 0.15 * Math.sin(t * 9 + i));
                g.fillStyle = "rgba(255,255,255,.35)"; g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1;
                g.beginPath(); g.arc(px, py - r, r, 0, TAU); g.fill(); g.stroke();
            }
        }
    }
    g.restore();
    if (o.cracked) {
        g.strokeStyle = "rgba(30,41,59,.75)"; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(x - 30, by - 2); g.lineTo(x - 18, by - 34); g.lineTo(x - 36, by - 60); g.lineTo(x - 22, by - 96);
        g.moveTo(x - 18, by - 34); g.lineTo(x + 6, by - 48); g.lineTo(x + 2, by - 76); g.moveTo(x + 6, by - 48); g.lineTo(x + 34, by - 40); g.stroke();
        g.fillStyle = "rgba(60,40,20,.25)"; g.fillRect(x - w / 2 + 8, by - 7, w - 16, 5);
    }
    return {surf: liquid ? surf : by - 4, depth: liquid ? depth : 0};
}

/** Tigel (kəsikdə) + gil üçbucaq. İçində metal dənələri → ərinti. */
export function crucible(g, d, fx, x, by, s, t, n) {
    const sub = SUBS[s.sub], tw = 58, bw = 34, h = 78;
    g.strokeStyle = "#9a6b4f"; g.lineWidth = 5; g.lineCap = "round";                          // gil üçbucaq
    g.beginPath(); g.moveTo(x - 62, by); g.lineTo(x + 62, by); g.stroke();
    const inner = () => { g.beginPath(); g.moveTo(x - tw + 6, by - h); g.lineTo(x - bw + 6, by - 12); g.quadraticCurveTo(x - bw + 7, by - 7, x - bw + 14, by - 7); g.lineTo(x + bw - 14, by - 7); g.quadraticCurveTo(x + bw - 7, by - 7, x + bw - 6, by - 12); g.lineTo(x + tw - 6, by - h); g.closePath(); };
    g.beginPath(); g.moveTo(x - tw, by - h); g.lineTo(x - bw, by - 8); g.quadraticCurveTo(x - bw, by, x - bw + 8, by); g.lineTo(x + bw - 8, by);
    g.quadraticCurveTo(x + bw, by, x + bw, by - 8); g.lineTo(x + tw, by - h); g.closePath();
    const hot = sub ? cl((s.T - 300) / 700) : 0;
    const pg = g.createLinearGradient(x - tw, 0, x + tw, 0);
    pg.addColorStop(0, fx.mix("#f4f1ea", "#ffb089", hot)); pg.addColorStop(1, fx.mix("#d9d3c6", "#f08a5c", hot));
    g.fillStyle = pg; g.fill(); g.strokeStyle = "rgba(90,80,65,.6)"; g.lineWidth = 1.6; g.stroke();
    inner(); g.fillStyle = "#3a3632"; g.fill();
    if (sub) {
        g.save(); inner(); g.clip();
        const M = s.ms + s.ml, frac = M > 0 ? s.ml / M : 0, col = fx.heatColor(s.T, sub.color);
        const lh = (12 + 34 * cl(M / 0.3 + 0.35)) * frac;
        if (frac > 0.01) {
            const mg = g.createLinearGradient(x - tw, 0, x + tw, 0);
            mg.addColorStop(0, fx.mix(col, "#ffffff", 0.1)); mg.addColorStop(0.45, fx.mix(col, "#ffffff", 0.55)); mg.addColorStop(1, col);
            g.fillStyle = mg; g.fillRect(x - tw, by - 7 - lh, tw * 2, lh + 2);
            g.fillStyle = "rgba(255,255,255,.65)"; g.fillRect(x - tw, by - 7 - lh + Math.sin(t * 2) * 0.6, tw * 2, 1.6);
        }
        const r = cl(Math.cbrt(s.ms / Math.max(1, n) / sub.rhoS * 1e6) * 7.4, 0, 11);
        if (r > 0.6) for (let i = 0; i < n; i++) {
            const row = Math.floor(i / 4), px = x + ((i % 4) - 1.5) * (r * 1.9) + (row % 2) * r * 0.9, py = by - 8 - r - row * r * 1.55 - lh * 0.15;
            const gr = g.createRadialGradient(px - r * 0.3, py - r * 0.3, 0.5, px, py, r);
            gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.4, col); gr.addColorStop(1, fx.mix(col, "#000000", 0.4));
            g.fillStyle = gr; g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
        }
        g.restore();
        if (s.T > 480) { g.save(); const gl = g.createRadialGradient(x, by - 30, 4, x, by - 30, 80); gl.addColorStop(0, fx.rgba(col, 0.35)); gl.addColorStop(1, fx.rgba(col, 0)); g.fillStyle = gl; g.fillRect(x - 90, by - 120, 180, 130); g.restore(); }
    }
    d.tag(g, "tigel (kəsikdə)", x - 70, by - 22, {size: 10, align: "right"});
}

/** Metal blok: mərkəz x, dib y. T közərməni verir; label — «Fe» / «?». */
export function block(g, d, fx, x, y, b, hovered) {
    const k = Math.cbrt(b.m / 0.2), w = 62 * k, h = 40 * k, dx = 10 * k, dy = 8 * k;
    const base = b.kind === "iron" ? METALS.fe.color : "#59606b", col = fx.heatColor(b.T, base);
    if (b.T > 480) { g.save(); const gl = g.createRadialGradient(x, y - h / 2, 6, x, y - h / 2, w * 1.5); gl.addColorStop(0, fx.rgba(col, 0.55)); gl.addColorStop(1, fx.rgba(col, 0)); g.fillStyle = gl; g.fillRect(x - w * 1.6, y - h * 2.4, w * 3.2, h * 3.6); g.restore(); }
    g.fillStyle = fx.mix(col, "#ffffff", 0.28); g.beginPath(); g.moveTo(x - w / 2, y - h); g.lineTo(x - w / 2 + dx, y - h - dy); g.lineTo(x + w / 2 + dx, y - h - dy); g.lineTo(x + w / 2, y - h); g.closePath(); g.fill();
    g.fillStyle = fx.mix(col, "#000000", 0.28); g.beginPath(); g.moveTo(x + w / 2, y - h); g.lineTo(x + w / 2 + dx, y - h - dy); g.lineTo(x + w / 2 + dx, y - dy); g.lineTo(x + w / 2, y); g.closePath(); g.fill();
    const fg = g.createLinearGradient(x - w / 2, y - h, x + w / 2, y);
    fg.addColorStop(0, fx.mix(col, "#ffffff", 0.14)); fg.addColorStop(1, fx.mix(col, "#000000", 0.12));
    g.fillStyle = fg; g.fillRect(x - w / 2, y - h, w, h);
    g.strokeStyle = "rgba(15,23,42,.35)"; g.lineWidth = 1; g.strokeRect(x - w / 2, y - h, w, h);
    g.font = d.font(15 * k, 800); g.textAlign = "center"; g.fillStyle = b.T > 600 ? "rgba(120,30,0,.55)" : "rgba(255,255,255,.85)";
    g.fillText(b.kind === "iron" ? "Fe" : "?", x, y - h / 2 + 2);
    g.font = d.font(9.5, 700); g.fillText(`${Math.round(b.m * 1000)} q`, x, y - 5);
    if (hovered) d.grabHalo(g, x, y - h / 2, w * 0.78, false);
    return {w, h};
}
export function tongs(g, x, y, w) {
    g.strokeStyle = "#475569"; g.lineWidth = 4; g.lineCap = "round";
    g.beginPath(); g.moveTo(x - w / 2 - 3, y + 6); g.quadraticCurveTo(x - w / 2 - 8, y - 40, x - 4, y - 96); g.moveTo(x + w / 2 + 3, y + 6); g.quadraticCurveTo(x + w / 2 + 8, y - 40, x + 4, y - 96); g.stroke();
    g.fillStyle = "#1f2937"; g.beginPath(); g.arc(x, y - 96, 6, 0, TAU); g.fill();
}

/** Köpük (stiropor) kalorimetr stəkanı — kəsikdə; içi görünür. Qaytarır mayenin səth y-i. */
export function cup(g, d, fx, x, y, s, t, stir) {
    const {w, h, iw, ih} = GEO.CUP;
    d.shadow(g, x, y + 2, w * 1.5);
    g.beginPath(); g.moveTo(x - w / 2, y - h); g.lineTo(x - w / 2 + 12, y - 6); g.quadraticCurveTo(x - w / 2 + 13, y, x - w / 2 + 20, y);
    g.lineTo(x + w / 2 - 20, y); g.quadraticCurveTo(x + w / 2 - 13, y, x + w / 2 - 12, y - 6); g.lineTo(x + w / 2, y - h); g.closePath();
    const fg = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    fg.addColorStop(0, "#ffffff"); fg.addColorStop(1, "#e3e8ee");
    g.fillStyle = fg; g.fill(); g.strokeStyle = "rgba(100,116,139,.6)"; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = "rgba(148,163,184,.25)"; for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(x - w / 2 + 10 + hash(i + 300) * (w - 20), y - 6 - hash(i + 301) * (h - 12), 1.6, 0, TAU); g.fill(); }
    const ix = x - iw / 2, iy = y - 12 - ih;
    g.fillStyle = "#f4f7fa"; g.beginPath(); g.roundRect(ix, iy, iw, ih, [0, 0, 10, 10]); g.fill();
    let surf = y - 12;
    if (s.sub && s.ml > 1e-6) {
        const lv = cl((s.ml / SUBS[s.sub].rhoL * 1e6) / 330, 0, 0.94);
        surf = y - 12 - ih * lv;
        g.save(); g.beginPath(); g.roundRect(ix, iy, iw, ih, [0, 0, 10, 10]); g.clip();
        g.fillStyle = fx.rgba(SUBS[s.sub].color, 0.55); g.beginPath(); g.moveTo(ix, y);
        for (let i = 0; i <= 12; i++) g.lineTo(ix + (iw * i) / 12, surf + Math.sin(i * 0.9 + t * 3) * (stir ? 2.2 : 0.8));
        g.lineTo(ix + iw, y); g.closePath(); g.fill();
        g.restore();
    }
    g.strokeStyle = "rgba(100,116,139,.55)"; g.lineWidth = 1.4; g.beginPath(); g.roundRect(ix, iy, iw, ih, [0, 0, 10, 10]); g.stroke();
    g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(x - w / 2 - 4, y - h - 5, w + 8, 9, 4); g.fill(); g.stroke();
    d.tag(g, "Kalorimetr", x, y + 16, {size: 11});
    return surf;
}

export function lid(g, x, y, w, tilt) {
    g.save(); g.translate(x, y); g.rotate(tilt || 0);
    const gr = g.createLinearGradient(-w / 2, 0, w / 2, 0);
    gr.addColorStop(0, "rgba(190,220,235,.9)"); gr.addColorStop(0.5, "rgba(236,248,253,.95)"); gr.addColorStop(1, "rgba(170,205,225,.9)");
    g.fillStyle = gr; g.beginPath(); g.roundRect(-w / 2, -8, w, 8, 4); g.fill();
    g.strokeStyle = "rgba(70,100,115,.8)"; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = "#1f2937"; g.beginPath(); g.roundRect(-11, -22, 22, 14, 5); g.fill();
    g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(-7, -19, 9, 3);
    g.restore();
}

/** Rəqəmsal termometr (cihaz) + zond. */
export function meter(g, d, x, y, text, live) {
    d.shadow(g, x, y + 2, 150);
    g.fillStyle = "#273444"; d.roundRect(g, x - 58, y - 78, 116, 78, 10); g.fill();
    g.fillStyle = "#0f1f1a"; d.roundRect(g, x - 48, y - 68, 96, 36, 6); g.fill();
    g.font = "700 21px ui-monospace, Menlo, monospace"; g.textAlign = "right"; g.fillStyle = live ? "#86efac" : "#5d7f70";
    g.fillText(text, x + 42, y - 43);
    g.font = d.font(10, 700); g.fillStyle = "#cbd5e1"; g.textAlign = "center"; g.fillText("TERMOMETR · °C", x, y - 16);
    g.fillStyle = live ? "#22c55e" : "#64748b"; g.beginPath(); g.arc(x - 44, y - 19, 3.5, 0, TAU); g.fill();
}
export function probe(g, tx, ty, tilt, hovered, d) {
    g.save(); g.translate(tx, ty); g.rotate(tilt);
    const rod = g.createLinearGradient(-3, 0, 3, 0);
    rod.addColorStop(0, "#7b8794"); rod.addColorStop(0.5, "#f1f5f9"); rod.addColorStop(1, "#7b8794");
    g.fillStyle = rod; g.beginPath(); g.roundRect(-2.5, -150, 5, 150, 2.5); g.fill();
    g.fillStyle = "#ef4444"; g.beginPath(); g.arc(0, -3, 3.4, 0, TAU); g.fill();
    g.fillStyle = "#1f2937"; g.beginPath(); g.roundRect(-7, -196, 14, 50, 6); g.fill();
    g.fillStyle = "#f59e0b"; g.fillRect(-7, -160, 14, 4);
    g.restore();
    if (hovered) d.grabHalo(g, tx + Math.sin(tilt) * 170, ty - Math.cos(tilt) * 170, 26, false);
}
export function cable(g, x1, y1, x2, y2, sag) {
    g.strokeStyle = "#1f2937"; g.lineWidth = 2.5; g.lineCap = "round";
    g.beginPath(); g.moveTo(x1, y1); g.bezierCurveTo(x1 + 30, y1 - 70 + sag, x2 + 40, y2 - 90, x2, y2); g.stroke();
}
export function rod(g, x, y, tilt, hovered, d) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    g.strokeStyle = "rgba(120,170,200,.95)"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -190); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-1, -6); g.lineTo(-1, -184); g.stroke();
    g.restore();
    if (hovered) d.grabHalo(g, x + Math.sin(tilt) * 150, y - Math.cos(tilt) * 150, 24, false);
}
export function dropper(g, x, y, hovered, d, full) {
    g.fillStyle = "rgba(220,240,250,.75)"; g.strokeStyle = "rgba(70,100,115,.85)"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x - 5, y - 78); g.lineTo(x - 5, y - 22); g.lineTo(x - 1.5, y); g.lineTo(x + 1.5, y); g.lineTo(x + 5, y - 22); g.lineTo(x + 5, y - 78); g.closePath(); g.fill(); g.stroke();
    if (full) { g.fillStyle = "rgba(90,180,235,.75)"; g.fillRect(x - 3.5, y - 60, 7, 40); }
    g.fillStyle = "#dc2626"; g.beginPath(); g.ellipse(x, y - 92, 9, 16, 0, 0, TAU); g.fill();
    g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.ellipse(x - 3, y - 96, 2.5, 7, 0, 0, TAU); g.fill();
    if (hovered) d.grabHalo(g, x, y - 60, 30, false);
}
export function rack(g, d, x, y) {
    d.shadow(g, x + 30, y + 2, 120);
    g.fillStyle = "rgba(215,236,248,.4)"; g.strokeStyle = "rgba(70,100,115,.75)"; g.lineWidth = 2;
    g.beginPath(); g.roundRect(x - 16, y - 70, 92, 70, [3, 3, 10, 10]); g.fill(); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 9, y - 60); g.lineTo(x - 9, y - 12); g.stroke();
}

export function stopwatch(g, d, x, y, sec, running, hovered) {
    g.strokeStyle = "#64748b"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 62); g.lineTo(x, y - 44); g.stroke();
    g.fillStyle = "#94a3b8"; g.beginPath(); g.arc(x, y - 62, 3, 0, TAU); g.fill();
    g.fillStyle = "#334155"; g.beginPath(); g.roundRect(x - 7, y - 48, 14, 12, 3); g.fill();
    g.fillStyle = "#1e293b"; g.beginPath(); g.arc(x, y, 40, 0, TAU); g.fill();
    g.fillStyle = "#f8fafc"; g.beginPath(); g.arc(x, y, 34, 0, TAU); g.fill();
    g.strokeStyle = "#94a3b8"; g.lineWidth = 1.2;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.beginPath(); g.moveTo(x + Math.cos(a) * 29, y + Math.sin(a) * 29); g.lineTo(x + Math.cos(a) * 33, y + Math.sin(a) * 33); g.stroke(); }
    const a = (sec % 60) / 60 * TAU - Math.PI / 2;
    g.strokeStyle = "#dc2626"; g.lineWidth = 2; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 27, y + Math.sin(a) * 27); g.stroke();
    g.fillStyle = "#0f1f1a"; g.beginPath(); g.roundRect(x - 26, y + 6, 52, 17, 4); g.fill();
    const mm = Math.floor(sec / 60), ss = sec - mm * 60;
    g.font = "700 12px ui-monospace, Menlo, monospace"; g.textAlign = "center"; g.fillStyle = running ? "#86efac" : "#a7f3d0";
    g.fillText(`${String(mm).padStart(2, "0")}:${ss.toFixed(1).padStart(4, "0").replace(".", ",")}`, x, y + 19);
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.8)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.arc(x, y, 47, 0, TAU); g.stroke(); g.setLineDash([]); }
    d.tag(g, running ? "Saniyəölçən · dayandır" : sec > 0 ? "Saniyəölçən · sıfırla" : "Saniyəölçən · başlat", x, y + 56, {size: 10});
}

/** Divar cədvəli: xüsusi istilik tutumları, ərimə və buxarlanma istilikləri. */
export function poster(g, d) {
    const {x, y, w, h} = GEO.POSTER;
    g.fillStyle = "rgba(15,23,42,.10)"; d.roundRect(g, x + 4, y + 5, w, h, 8); g.fill();
    g.fillStyle = "#fffdf5"; d.roundRect(g, x, y, w, h, 8); g.fill(); g.strokeStyle = "rgba(120,100,60,.35)"; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = "#b91c1c"; g.beginPath(); g.arc(x + w / 2, y + 7, 4, 0, TAU); g.fill();
    g.textAlign = "left"; g.fillStyle = "#0f172a"; g.font = d.font(11.5, 800);
    g.fillText("c, C/(kq·°C)", x + 12, y + 26); g.fillText("λ və L, kC/kq", x + 138, y + 26);
    const left = [["Su", 4200], ["Parafin", 3200], ["Spirt", 2500], ["Buz", 2100], ["Alüminium", 920], ["Dəmir", 460], ["Mis", 380], ["Gümüş", 250], ["Qalay", 230], ["Qurğuşun", 130]];
    const right = [["λ  Buz", 334], ["λ  Parafin", 150], ["λ  Qalay", 59], ["λ  Qurğuşun", 25], ["L  Su", 2260], ["L  Spirt", 900]];
    g.font = d.font(11, 600);
    left.forEach(([n, v], i) => { const yy = y + 43 + i * 13.4; g.fillStyle = i % 2 ? "#334155" : "#0f172a"; g.textAlign = "left"; g.fillText(n, x + 12, yy); g.textAlign = "right"; g.fillText(String(v), x + 122, yy); });
    right.forEach(([n, v], i) => { const yy = y + 43 + i * 13.4; g.fillStyle = i % 2 ? "#334155" : "#0f172a"; g.textAlign = "left"; g.fillText(n, x + 138, yy); g.textAlign = "right"; g.fillText(String(v), x + w - 12, yy); });
    g.strokeStyle = "rgba(120,100,60,.25)"; g.beginPath(); g.moveTo(x + 130, y + 14); g.lineTo(x + 130, y + h - 10); g.stroke();
    g.font = d.font(10, 600); g.fillStyle = "#64748b"; g.textAlign = "left";
    g.fillText("Q = c·m·ΔT", x + 138, y + 132); g.fillText("Q = λ·m,  Q = L·m", x + 138, y + 147); g.fillText("Q = P·t", x + 138, y + 162);
}

/** Rəf əşyaları. kind: ice | water | ethanol | paraffin | tin | lead */
export function shelfItem(g, d, fx, kind, x, y, lifted, t) {
    if (kind === "water" || kind === "ethanol") {
        d.bottle(g, {x, y, w: 46, h: 78, color: SUBS[kind].color, label: kind === "water" ? "Su" : "Spirt", formula: kind === "water" ? "H₂O" : "C₂H₅OH", level: 0.75, lifted});
    } else if (kind === "ice") {
        d.shadow(g, x, y + 2, 80, lifted ? 0.1 : 0.25);
        for (let i = 0; i < 5; i++) iceCube(g, x - 20 + (i % 3) * 20 + (i > 2 ? 10 : 0), y - 22 - (i > 2 ? 17 : 0), 19, (hash(i + 20) - 0.5) * 0.5, t, i);
        g.fillStyle = "#94a3b8"; g.beginPath(); g.moveTo(x - 36, y - 20); g.lineTo(x - 28, y); g.lineTo(x + 28, y); g.lineTo(x + 36, y - 20); g.closePath(); g.fill();
        g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(x - 33, y - 19, 66, 3);
    } else if (kind === "paraffin") {
        d.shadow(g, x, y + 2, 70, lifted ? 0.1 : 0.25);
        for (let i = 0; i < 3; i++) { g.fillStyle = i % 2 ? "#f6efd3" : "#fbf6e2"; g.strokeStyle = "rgba(150,130,70,.5)"; g.lineWidth = 1; g.beginPath(); g.roundRect(x - 26 + i * 3, y - 16 - i * 15, 50, 15, 4); g.fill(); g.stroke(); }
        g.fillStyle = "#b45309"; g.fillRect(x - 6, y - 46, 12, 46);
    } else {
        d.shadow(g, x, y + 2, 60, lifted ? 0.1 : 0.25);
        const col = SUBS[kind].color;
        g.fillStyle = "rgba(225,240,248,.6)"; g.strokeStyle = "rgba(60,85,100,.8)"; g.lineWidth = 1.8; g.beginPath(); g.roundRect(x - 21, y - 52, 42, 52, 6); g.fill(); g.stroke();
        for (let i = 0; i < 12; i++) { const px = x - 14 + (i % 4) * 9.4 + (Math.floor(i / 4) % 2) * 3, py = y - 6 - Math.floor(i / 4) * 8; const gr = g.createRadialGradient(px - 1.5, py - 1.5, 0.5, px, py, 5); gr.addColorStop(0, "#fff"); gr.addColorStop(1, col); g.fillStyle = gr; g.beginPath(); g.arc(px, py, 4.6, 0, TAU); g.fill(); }
        g.fillStyle = "#475569"; g.beginPath(); g.roundRect(x - 23, y - 60, 46, 10, 3); g.fill();
        g.fillStyle = "#fffdf7"; g.beginPath(); g.roundRect(x - 15, y - 46, 30, 16, 3); g.fill();
        g.font = d.font(11, 800); g.fillStyle = "#0f172a"; g.textAlign = "center"; g.fillText(SUBS[kind].formula, x, y - 34);
    }
}
