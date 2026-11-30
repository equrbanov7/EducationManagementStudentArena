// Kimya · Reaksiya masası — qabın təsviri: şüşə, maye (rəng, dalğa, bulanıqlıq), dibdəki çöküntü,
// bərk parçalar (mərmər, sink, maqnezium lenti, üzən natrium), qabarcıqlar, düşən çöküntü lopaları,
// köpük (qabda və ağzından aşan sütun/axınlar), tıxac + manometr, partlamış qab.
import {SPECIES, reagent} from "./reactions_data.js";

const geoms = new Map();
/** Qabın daxili həndəsəsi: həcm (mL) → hündürlük (px) cədvəli. */
export function geom(def, draw) {
    let gm = geoms.get(def.id);
    if (gm) return gm;
    const shape = draw.vesselShape(def.type, 0, 0, def.w, def.h);
    const cum = new Float32Array(def.h + 1);
    const r = def.w / 2;
    let acc = 0;
    for (let i = 1; i <= def.h; i++) {
        let w = shape.widthAt(-i + 0.5);
        if (def.type === "tube" && i <= r) w = 2 * Math.sqrt(Math.max(0, r * r - (r - i + 0.5) ** 2));
        acc += w * w;
        cum[i] = acc;
    }
    gm = {shape, cum, k: def.cap / acc, mouth: shape.widthAt(-def.h + 2)};
    geoms.set(def.id, gm);
    return gm;
}
export function heightFor(gm, V) {
    const target = Math.max(0, V) / gm.k, c = gm.cum;
    if (target >= c[c.length - 1]) return c.length - 1;
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] < target) lo = m; else hi = m; }
    return lo + (target - c[lo]) / Math.max(1e-9, c[hi] - c[lo]);
}

const hash = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
const strHash = s => [...s].reduce((a, ch) => a + ch.charCodeAt(0), 0);

// ── vizual hissəciklər (qabın öz koordinatlarında) ─────────────────────────
export function newVis() { return {bubbles: [], flakes: [], ripples: [], na: {x: 0, vx: 0}, emitB: 0, emitF: 0, wave: 0, col: null, front: 0}; }
const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const css = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** Piece (bərk parça) siyahısı: rəfdən qaşıqla əlavə olunmuş mərmər, sink, Mg, Na. */
export function pieces(v) {
    const out = [];
    for (const id of ["CaCO3", "Zn", "Mg", "Na"]) {
        const added = v.added[id] || 0;
        if (added <= 1e-9) continue;
        const per = reagent(id).per[id];
        const count = Math.min(8, Math.max(1, Math.round(added / per)));
        const left = Math.min(v.s[id] || 0, added);
        const f = Math.cbrt(left / added);
        if (f < 0.08) continue;
        for (let i = 0; i < count; i++) out.push({id, i, f, seed: strHash(id) + i * 7});
    }
    return out;
}

export function updateVis(v, vis, dt, gm, t, fx, stir = 0) {
    if (!dt) return;
    const def = v.def, liqH = heightFor(gm, v.V), surf = -liqH;
    let gas = 0;
    for (const x of Object.values(v.obs.gas)) gas += x;
    const fromSolid = Object.values(v.rxs).some(r => r.active && r.rx.kind === "surface");
    const ps = fromSolid ? pieces(v) : [];
    vis.emitB += (Math.min(45, Math.sqrt(gas) * 900) + Math.min(40, v.obs.boil * 60)) * dt * (liqH > 3 ? 1 : 0);
    while (vis.emitB >= 1 && vis.bubbles.length < 90) {
        vis.emitB -= 1;
        const p = ps.length ? ps[Math.floor(Math.random() * ps.length)] : null;
        const halfW = gm.shape.widthAt(-Math.max(2, liqH * 0.3)) / 2 - 5;
        let x = p ? pieceX(p, gm, def) : fx.rand(-halfW, halfW), y = p ? -6 : -fx.rand(2, Math.max(3, liqH * 0.5));
        if (p?.id === "Na") { x = vis.na.x + fx.rand(-4, 4); y = surf + 2; }
        vis.bubbles.push({x, y, r: fx.rand(1.3, def.type === "tube" ? 2.4 : 3.4), vy: fx.rand(25, 45) + Math.min(50, liqH * 0.5), ph: Math.random() * 6});
    }
    if (vis.emitB > 3) vis.emitB = 3;
    for (let i = vis.bubbles.length - 1; i >= 0; i--) {
        const b = vis.bubbles[i];
        b.y -= b.vy * dt; b.r += dt * 0.6; b.x += Math.sin(t * 7 + b.ph) * dt * 8;
        if (b.y < surf + b.r * 0.5) vis.bubbles.splice(i, 1);
    }
    let ppt = 0, pptId = null, best = 0;
    for (const [id, x] of Object.entries(v.obs.ppt)) { ppt += x; if (x > best) { best = x; pptId = id; } }
    const glitter = Object.keys(v.susp).some(id => SPECIES[id]?.glitter && v.susp[id] > 1e-6);
    // qarışdıranda çöküntü «qar» kimi qalxıb fırlanır (model də onu asılı hala keçirir)
    const swirl = stir > 0.15 && liqH > 3 ? Object.keys(v.susp).find(k => v.susp[k] > 1e-7 && SPECIES[k]) : null;
    vis.emitF += (Math.min(40, Math.sqrt(ppt) * 1400) + (glitter ? 6 : 0) + (swirl ? 34 * stir : 0)) * dt * (liqH > 3 ? 1 : 0);
    while (vis.emitF >= 1 && vis.flakes.length < 80) {
        vis.emitF -= 1;
        const id = pptId || Object.keys(v.susp).find(k => SPECIES[k]?.glitter) || swirl;
        const s = SPECIES[id];
        if (!s) break;
        const fy = swirl && !pptId ? -fx.rand(3, liqH * 0.7) : surf + fx.rand(2, Math.min(30, liqH * 0.6));
        const halfW = gm.shape.widthAt(fy) / 2 - 4;
        vis.flakes.push({x: fx.rand(-halfW, halfW), y: fy, vy: fx.rand(12, 30), color: s.color || "#fff", g: !!s.glitter, r: fx.rand(1, 2.4)});
    }
    if (vis.emitF > 3) vis.emitF = 3;
    for (let i = vis.flakes.length - 1; i >= 0; i--) {
        const f = vis.flakes[i];
        f.y += (f.vy * (1 - 1.5 * stir) + Math.sin(t * 4 + i * 1.7) * 34 * stir) * dt;
        f.x += (Math.sin(t * 2 + i) * 5 + Math.cos(t * 5 + f.y * 0.07 + i) * 52 * stir) * dt;
        if (stir > 0.05) { const hw = gm.shape.widthAt(Math.min(-2, f.y)) / 2 - 3; f.x = fx.clamp(f.x, -hw, hw); f.y = Math.max(surf + 2, f.y); }
        if (f.y > -3) vis.flakes.splice(i, 1);
    }
    for (let i = vis.ripples.length - 1; i >= 0; i--) { const r = vis.ripples[i]; r.a += dt * 1.7; if (r.a >= 1) vis.ripples.splice(i, 1); }
    // rəng cəbhəsi: yeni rəng səthdən aşağı tədricən yayılır; qarışdırma və qaz qabarcıqları sürətləndirir
    const tc = hexRgb(v.color.hex);
    if (!vis.col || v.V < 0.3) vis.col = [tc[0], tc[1], tc[2], v.color.alpha];
    else {
        const k = Math.min(1, dt * (1.2 + 8 * stir + vis.wave));
        for (let i = 0; i < 3; i++) vis.col[i] += (tc[i] - vis.col[i]) * k;
        vis.col[3] += (v.color.alpha - vis.col[3]) * k;
    }
    vis.front = Math.hypot(tc[0] - vis.col[0], tc[1] - vis.col[1], tc[2] - vis.col[2]) / 255;
    // natrium səthdə qaçışır
    const naActive = v.rxs.na_water?.active;
    const hw = gm.shape.widthAt(surf) / 2 - 8;
    if (naActive) { if (Math.random() < dt * 3) vis.na.vx = fx.rand(-60, 60); }
    else vis.na.vx *= 0.9;
    vis.na.x = fx.clamp(vis.na.x + vis.na.vx * dt, -hw, hw);
    if (Math.abs(vis.na.x) >= hw) vis.na.vx *= -1;
    vis.wave += ((v.obs.boil > 0.02 ? 2.5 : 0) + Math.min(3, Math.sqrt(gas) * 25) - vis.wave) * Math.min(1, dt * 2);
}

function pieceX(p, gm, def) {
    const half = gm.shape.widthAt(-4) / 2 - 7;
    return def.type === "tube" ? (hash(p.seed) - 0.5) * 6 : (hash(p.seed) * 2 - 1) * half;
}

// ── qab ─────────────────────────────────────────────────────────────────
export function drawVessel(g, v, vis, o, kit) {
    const {draw, fx} = kit, def = v.def, {w, h} = def, gm = geom(def, draw), shape = gm.shape;
    g.save();
    g.translate(o.x, o.y);
    if (v.broken) { drawBroken(g, def, draw); g.restore(); return; }
    const tilt = o.tilt || 0;
    if (!tilt && !o.lifted) draw.shadow(g, 0, 2, w * 1.5);
    if (o.selected && !tilt) {
        g.strokeStyle = "rgba(37,99,235,.55)"; g.lineWidth = 2; g.setLineDash([6, 5]);
        g.beginPath(); g.ellipse(0, 3, w * 0.75, 7, 0, 0, 6.283); g.stroke(); g.setLineDash([]);
    }
    if (tilt) { g.translate(0, -h / 2); g.rotate(tilt); g.translate(0, h / 2); }
    shape.path(g);
    g.fillStyle = "rgba(220,240,250,.24)"; g.fill();
    const col = v.color;
    const liqH = heightFor(gm, v.V);
    g.save();
    shape.path(g); g.closePath(); g.clip();
    if (tilt) drawTiltedLiquid(g, v, def, tilt, col, fx);
    else {
        const surf = -liqH;
        if (liqH > 0.6) {
            const amp = Math.min(3.5, 0.8 + vis.wave + (o.stir || 0) * 3) * (def.type === "tube" ? 0.5 : 1);
            g.beginPath(); g.moveTo(-w, 4); g.lineTo(-w, surf);
            for (let i = 0; i <= 20; i++) { const px = -w + (2 * w * i) / 20; g.lineTo(px, surf + Math.sin(px * 0.07 + o.t * 3.3) * amp); }
            g.lineTo(w, 4); g.closePath();
            const shown = vis.col || [...hexRgb(col.hex), col.alpha];
            if (vis.front > 0.025) {                // yeni rəng yuxarıdan aşağı yayılır
                const vg = g.createLinearGradient(0, surf, 0, 0);
                vg.addColorStop(0, fx.rgba(col.hex, col.alpha)); vg.addColorStop(Math.min(0.9, 0.35 + vis.front), css(shown, shown[3])); vg.addColorStop(1, css(shown, shown[3]));
                g.fillStyle = vg;
            } else g.fillStyle = css(shown, shown[3]);
            g.fill();
            const grad = g.createLinearGradient(-w / 2, 0, w / 2, 0);     // şüşənin kənar kölgəsi
            grad.addColorStop(0, "rgba(59,85,102,.17)"); grad.addColorStop(0.45, "rgba(59,85,102,0)"); grad.addColorStop(1, "rgba(59,85,102,.22)");
            g.fillStyle = grad; g.fill();
            g.fillStyle = "rgba(255,255,255,.5)"; g.fillRect(-w, surf - 1, 2 * w, 1.6);
            g.fillStyle = "rgba(50,90,120,.32)"; g.fillRect(-w, surf + 0.6, 2 * w, 1.2);
            const gl = Math.sin(o.t * 0.7 + w) * w * 0.2;                 // meniskdə gəzən işıq zolağı
            g.fillStyle = `rgba(255,255,255,${0.4 + 0.25 * Math.sin(o.t * 2.3 + w)})`; g.fillRect(gl - 7, surf - 1.3, 14, 2);
            g.lineWidth = 1.2;
            for (const r of vis.ripples) {
                if (r.a < 0) continue;
                g.strokeStyle = `rgba(255,255,255,${0.85 * (1 - r.a)})`;
                g.beginPath(); g.ellipse(r.x, surf + 1, 3 + r.a * w * 0.34, 0.8 + r.a * 2.6, 0, 0, 6.283); g.stroke();
            }
        }
        drawSediment(g, v, gm, w, o.t);
        drawPieces(g, v, vis, gm, def, surf, o.t, fx);
        g.lineWidth = 1;
        for (const b of vis.bubbles) {
            g.beginPath(); g.arc(b.x, b.y, b.r, 0, 6.283);
            g.fillStyle = "rgba(255,255,255,.45)"; g.fill();
            g.strokeStyle = "rgba(55,90,115,.55)"; g.stroke();
            g.fillStyle = "#ffffff"; g.fillRect(b.x - b.r * 0.45, b.y - b.r * 0.5, 1.2, 1.2);
        }
        for (const f of vis.flakes) {
            g.fillStyle = f.color;
            if (f.g) { g.globalAlpha = 0.6 + 0.4 * Math.sin(o.t * 9 + f.x); g.fillRect(f.x - f.r, f.y - 0.6, f.r * 2, 1.2); g.fillRect(f.x - 0.6, f.y - f.r, 1.2, f.r * 2); g.globalAlpha = 1; }
            else { g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.283); g.fill(); }
        }
        drawFoam(g, v, gm, w, h, liqH, o.t, fx);
    }
    g.restore();
    // ölçü xətləri və yazılar
    if (def.type !== "tube") {
        g.strokeStyle = "rgba(40,60,70,.5)"; g.lineWidth = 1.1; g.font = draw.font(9, 700); g.fillStyle = "rgba(40,60,70,.65)"; g.textAlign = "left";
        for (let ml = 50; ml <= def.nominal; ml += 50) {
            const y = -heightFor(gm, ml), hw = shape.widthAt(y) / 2;
            g.beginPath(); g.moveTo(hw - 3, y); g.lineTo(hw - (ml % 100 ? 9 : 15), y); g.stroke();
            if (ml % 100 === 0) g.fillText(String(ml), hw - 34, y + 3);
        }
        g.font = draw.font(9, 800); g.textAlign = "center"; g.fillStyle = "rgba(40,60,70,.55)";
        g.fillText(`${def.nominal} mL`, def.type === "flask" ? 0 : -w * 0.22, -h * (def.type === "flask" ? 0.28 : 0.5));
    } else {
        g.strokeStyle = "rgba(40,60,70,.4)"; g.lineWidth = 1;
        for (let ml = 5; ml <= 20; ml += 5) { const y = -heightFor(gm, ml); g.beginPath(); g.moveTo(w / 2 - 2, y); g.lineTo(w / 2 - 7, y); g.stroke(); }
    }
    shape.path(g);
    g.lineWidth = 2.4; g.strokeStyle = "rgba(70,100,115,.85)"; g.lineJoin = "round"; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = def.type === "tube" ? 2 : 3;
    const hx = def.type === "flask" ? -w * 0.3 : -w / 2 + 6;
    g.beginPath(); g.moveTo(hx, -h * (def.type === "flask" ? 0.45 : 0.85)); g.lineTo(hx + (def.type === "flask" ? -8 : 0), -16); g.stroke();
    if (v.sealed) drawStopper(g, v, gm, def, draw, fx);
    if (!tilt) drawOverflow(g, v, gm, def, o.t, fx);
    if (!tilt && o.label) {
        g.font = draw.font(12, 700); g.textAlign = "center"; g.fillStyle = "#e2e8f0";
        g.fillText(o.label, 0, 20);
    }
    g.restore();
}

function drawTiltedLiquid(g, v, def, tilt, col, fx) {
    if (v.V < 0.05) return;
    const frac = Math.min(1, v.V / def.cap);
    const E = (def.h / 2) * Math.abs(Math.cos(tilt)) + (def.w / 2) * Math.abs(Math.sin(tilt));
    const yw = E * (1 - 2 * Math.pow(frac, 0.7));
    g.save();
    g.translate(0, -def.h / 2); g.rotate(-tilt);
    g.fillStyle = fx.rgba(col.hex, Math.min(1, col.alpha + 0.1));
    g.fillRect(-def.h * 2, yw, def.h * 4, def.h * 2);
    g.restore();
}

function drawSediment(g, v, gm, w, t) {
    let base = 0;
    const ids = Object.keys(v.s).filter(id => (v.s[id] || 0) > 1e-9).sort();
    for (const id of ids) {
        const s = SPECIES[id];
        if (!s) continue;
        let amount = (v.s[id] || 0) - (v.susp[id] || 0);
        if (["CaCO3", "Zn", "Mg", "Na"].includes(id)) amount -= Math.min(v.s[id], v.added[id] || 0);
        if (amount <= 1e-9) continue;
        const ml = amount * s.M / (s.rho || 3) * (s.bulk ?? 8);
        const top = Math.max(base + 1.6, heightFor(gm, ml + gmVol(gm, base)));
        g.fillStyle = s.color || "#ffffff";
        g.beginPath(); g.moveTo(-w, 3); g.lineTo(-w, -top);
        for (let i = 0; i <= 14; i++) { const px = -w + (2 * w * i) / 14; g.lineTo(px, -top + Math.sin(i * 1.9 + id.length) * 1.2); }
        g.lineTo(w, 3); g.closePath(); g.fill();
        g.fillStyle = "rgba(0,0,0,.08)";
        for (let i = 0; i < 10; i++) g.fillRect((hash(i, id.length) * 2 - 1) * w * 0.45, -base - hash(i + 3, 2) * (top - base), 1.5, 1.5);
        base = top;
    }
}
function gmVol(gm, hpx) { const i = Math.min(gm.cum.length - 1, Math.max(0, Math.floor(hpx))); return gm.cum[i] * gm.k; }

function drawPieces(g, v, vis, gm, def, surf, t, fx) {
    const ps = pieces(v);
    const cu = (v.s.Cu || 0) / Math.max(1e-9, v.s.Zn || v.s.Mg || 1e-9);
    for (const p of ps) {
        const x = pieceX(p, gm, def), stackY = def.type === "tube" ? -p.i * 5 : 0;
        const r = (def.type === "tube" ? 4.5 : 7) * p.f;
        g.save();
        if (p.id === "Na") {
            const y = v.V > 0.3 ? surf - 1 : -r;
            const nx = v.V > 0.3 ? vis.na.x + (p.i - 0.5) * 9 : x;
            const melted = v.rxs.na_water?.active;
            const grad = g.createRadialGradient(nx - r * 0.3, y - r * 0.3, 1, nx, y, r);
            grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.5, "#cfd2c8"); grad.addColorStop(1, "#8d9188");
            g.fillStyle = grad;
            if (melted) { g.beginPath(); g.arc(nx, y, r * 0.9, 0, 6.283); g.fill(); }
            else { g.beginPath(); g.roundRect(nx - r, y - r * 0.8, r * 2, r * 1.5, 2); g.fill(); }
        } else if (p.id === "Mg") {
            g.translate(x, -3 + stackY); g.rotate((hash(p.seed, 3) - 0.5) * 0.8);
            g.fillStyle = "#d9dee2"; g.fillRect(-r * 1.8, -1.5, r * 3.6, 3);
            g.fillStyle = "rgba(255,255,255,.8)"; g.fillRect(-r * 1.8, -1.5, r * 3.6, 1);
        } else {
            const color = p.id === "Zn" ? fx.mix("#a9b3bb", "#9a4f22", Math.min(0.85, cu * 4)) : "#e9e3d6";
            g.translate(x, -r * 0.8 + stackY);
            g.fillStyle = color; g.strokeStyle = "rgba(60,60,60,.35)"; g.lineWidth = 1;
            g.beginPath();
            for (let k = 0; k < 6; k++) {
                const a = (k / 6) * 6.283, rr = r * (0.75 + hash(p.seed, k) * 0.4);
                k ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.8) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.8);
            }
            g.closePath(); g.fill(); g.stroke();
        }
        g.restore();
    }
}

export function foamColor(v, fx) { return fx.mix("#ffffff", v.color.hex, 0.28); }

function drawFoam(g, v, gm, w, h, liqH, t, fx) {
    if (v.foam < 0.4) return;
    const top = Math.min(h - 0.5, heightFor(gm, v.V + v.foam));
    if (top - liqH < 1.2) return;
    const fc = foamColor(v, fx);
    g.fillStyle = fc;
    g.beginPath(); g.moveTo(-w, -liqH + 2); g.lineTo(-w, -top);
    for (let i = 0; i <= 16; i++) { const px = -w + (2 * w * i) / 16; g.lineTo(px, -top + Math.abs(Math.sin(i * 1.3 + t * 2)) * -3); }
    g.lineTo(w, -liqH + 2); g.closePath(); g.fill();
    const n = Math.min(70, Math.floor((top - liqH) * w / 45));
    g.lineWidth = 0.8;
    for (let i = 0; i < n; i++) {
        const y = -liqH - hash(i, 1) * (top - liqH), hw = gm.shape.widthAt(y) / 2;
        const x = (hash(i, 2) * 2 - 1) * hw, r = 1.5 + hash(i, 3) * 4.5 + Math.sin(t * 3 + i) * 0.4;
        g.beginPath(); g.arc(x, y, r, 0, 6.283);
        g.strokeStyle = "rgba(90,90,90,.16)"; g.stroke();
        g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(x - r * 0.4, y - r * 0.5, 1.2, 1.2);
    }
}

function drawOverflow(g, v, gm, def, t, fx) {
    const o = v.obs;
    if (o.overflowT <= 0) return;
    const k = Math.min(1, o.overflowT / 2.5);
    const foamy = o.overflow > 0.5 && o.overflow >= (o.overflowLiq || 0);
    const c = foamy ? foamColor(v, fx) : v.color.hex;
    const mh = gm.mouth / 2, top = -def.h;
    const rate = o.overflow;
    if (foamy && rate > 3) {
        const H = Math.min(175, 14 * Math.sqrt(rate));
        g.fillStyle = c;
        g.beginPath(); g.moveTo(-mh, top);
        for (let i = 0; i <= 10; i++) {
            const yy = top - (H * i) / 10, ww = mh + 4 + i * 1.6 + Math.sin(t * 6 + i) * 2;
            g.lineTo(-ww, yy);
        }
        g.arc(0, top - H, mh + 20, Math.PI, 0);
        for (let i = 10; i >= 0; i--) {
            const yy = top - (H * i) / 10, ww = mh + 4 + i * 1.6 + Math.sin(t * 6 + i + 2) * 2;
            g.lineTo(ww, yy);
        }
        g.closePath(); g.fill();
        g.strokeStyle = "rgba(90,90,90,.15)"; g.lineWidth = 1;
        for (let i = 0; i < 18; i++) { g.beginPath(); g.arc((hash(i, 5) * 2 - 1) * mh, top - hash(i, 6) * H, 2 + hash(i, 7) * 4, 0, 6.283); g.stroke(); }
    }
    // xarici divardan aşağı axan zolaqlar
    g.globalAlpha = 0.9 * k;
    g.fillStyle = c;
    for (const side of [-1, 1]) {
        const xs = [];
        for (let i = 0; i <= 12; i++) {
            const y = top + (-top * i) / 12;
            const wall = gm.shape.widthAt(y) / 2 + 2;
            xs.push([side * wall, y, (foamy ? 5 : 2.2) + Math.sin(i * 1.7 + t * 4 + side) * (foamy ? 2 : 0.6)]);
        }
        g.beginPath();
        xs.forEach(([x, y, th], i) => (i ? g.lineTo(x + side * th, y) : g.moveTo(x, y)));
        for (let i = xs.length - 1; i >= 0; i--) g.lineTo(xs[i][0] - side * 1, xs[i][1]);
        g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
}

function drawStopper(g, v, gm, def, draw, fx) {
    const top = -def.h, mw = gm.mouth;
    g.fillStyle = "#8f3b2c";
    g.beginPath(); g.moveTo(-mw / 2 - 4, top - 13); g.lineTo(mw / 2 + 4, top - 13); g.lineTo(mw / 2 - 1, top + 9); g.lineTo(-mw / 2 + 1, top + 9); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(-mw / 2 - 2, top - 12, mw + 4, 3);
    drawGauge(g, 0, top - 40, v.P, def.pmax, draw, fx);
}

export function drawGauge(g, x, y, P, pmax, draw, fx) {
    g.strokeStyle = "#64748b"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y + 18); g.lineTo(x, y + 28); g.stroke();
    g.fillStyle = "#e2e8f0"; g.beginPath(); g.arc(x, y, 18, 0, 6.283); g.fill();
    g.strokeStyle = "#334155"; g.lineWidth = 2; g.stroke();
    const a0 = Math.PI * 0.75, span = Math.PI * 1.5, max = (pmax || 3) + 0.5;
    g.lineWidth = 3.5; g.strokeStyle = "#ef4444";
    g.beginPath(); g.arc(x, y, 13.5, a0 + span * (pmax * 0.8 / max), a0 + span); g.stroke();
    g.strokeStyle = "#334155"; g.lineWidth = 1;
    for (let i = 0; i <= max; i += 0.5) { const a = a0 + span * (i / max); g.beginPath(); g.moveTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11); g.lineTo(x + Math.cos(a) * 15, y + Math.sin(a) * 15); g.stroke(); }
    const a = a0 + span * fx.clamp(P / max, 0, 1);
    g.strokeStyle = "#b91c1c"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13); g.stroke();
    g.fillStyle = "#0f172a"; g.beginPath(); g.arc(x, y, 2.4, 0, 6.283); g.fill();
    const danger = pmax && P > pmax * 0.8;
    draw.tag(g, `${P.toFixed(2).replace(".", ",")} atm`, x + 22, y, {size: 11, align: "left", bg: danger ? "#b91c1c" : "rgba(255,255,255,.92)", color: danger ? "#fff" : "#0f172a"});
}

function drawBroken(g, def, draw) {
    const {w, h} = def, base = Math.min(h * 0.3, 40);
    draw.shadow(g, 0, 2, w * 1.4, 0.2);
    g.fillStyle = "rgba(220,240,250,.3)"; g.strokeStyle = "rgba(70,100,115,.85)"; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(-w / 2, -base);
    for (let i = 0; i <= 8; i++) g.lineTo(-w / 2 + (w * i) / 8, -base + (i % 2 ? 9 : -6) * (hash(i, 9) + 0.4));
    g.lineTo(w / 2, 0); g.closePath(); g.fill(); g.stroke();
    draw.tag(g, "Qab partladı", 0, -base - 22, {size: 11, bg: "#7f1d1d", color: "#fff"});
}

/** Qabın ağzının dünya koordinatı (dik vəziyyətdə). */
export function mouthOf(def, x, y) { return {x, y: y - def.h}; }
export function surfaceY(v, x, y, draw) { return y - heightFor(geom(v.def, draw), v.V + Math.max(0, v.foam)); }
