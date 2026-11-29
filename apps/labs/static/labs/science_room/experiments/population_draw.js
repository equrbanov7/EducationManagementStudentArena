// Yırtıcı və şikar — rəsm köməkçiləri: səma və təpələr, ot sahəsi (xana biokütləsi → rəng + ot telləri),
// sututar, hasar, dovşan/tülkü spraytları (kətan yolları, emoji/şəkil yoxdur), rəf nişanları, müşahidə lövhəsi.
import {MEADOW, CELL, COLS, ROWS, WATER_R} from "./population_model.js";

export const COL = {R: "#2563eb", F: "#ea580c", G: "#16a34a", lv: "#7c3aed"};
export const SHELF = {x: 18, y: 120, w: 640};
const TAU = Math.PI * 2;
const hash = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function ell(g, x, y, rx, ry, rot = 0) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); g.fill(); }

// ── səma, təpələr, meşə zolağı ─────────────────────────────────────────────
export function sky(g, W, t, dry) {
    const sk = g.createLinearGradient(0, 0, 0, MEADOW.y);
    sk.addColorStop(0, dry ? "#f6d9a8" : "#a9d6f5"); sk.addColorStop(1, dry ? "#fbf0d6" : "#e8f5fd");
    g.fillStyle = sk; g.fillRect(0, 0, W, MEADOW.y + 8);
    // günəş
    const sx = 700, sy = 46;
    const glow = g.createRadialGradient(sx, sy, 4, sx, sy, dry ? 90 : 60);
    glow.addColorStop(0, dry ? "rgba(255,190,80,.9)" : "rgba(255,244,190,.9)"); glow.addColorStop(1, "rgba(255,230,160,0)");
    g.fillStyle = glow; g.beginPath(); g.arc(sx, sy, dry ? 90 : 60, 0, TAU); g.fill();
    g.fillStyle = dry ? "#ffb02e" : "#fff3b0"; g.beginPath(); g.arc(sx, sy, 17, 0, TAU); g.fill();
    // buludlar
    if (!dry) {
        g.fillStyle = "rgba(255,255,255,.85)";
        for (let i = 0; i < 3; i++) {
            const cx = ((i * 410 + t * 6) % (W + 200)) - 100, cy = 30 + i * 22;
            ell(g, cx, cy, 34, 11); ell(g, cx + 22, cy - 7, 22, 12); ell(g, cx - 20, cy - 4, 18, 9);
        }
    }
    // uzaq təpələr
    g.fillStyle = dry ? "#d9c58f" : "#a7cf8f";
    g.beginPath(); g.moveTo(0, 150);
    for (let x = 0; x <= W; x += 40) g.lineTo(x, 128 + Math.sin(x * 0.006 + 1.3) * 14 + Math.sin(x * 0.017) * 5);
    g.lineTo(W, MEADOW.y); g.lineTo(0, MEADOW.y); g.closePath(); g.fill();
    // meşə zolağı
    for (let i = 0; i < 46; i++) {
        const x = i * 27 + hash(i, 1) * 14, h = 18 + hash(i, 2) * 16, y = MEADOW.y - 4;
        g.fillStyle = dry ? (i % 2 ? "#a99a5c" : "#9a8a4f") : (i % 2 ? "#4f8a4a" : "#457d42");
        g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x, y - h); g.lineTo(x + 9, y); g.closePath(); g.fill();
    }
}

// ── ot sahəsi ───────────────────────────────────────────────────────────────
let fieldCanvas = null, fieldImg = null;
function fieldLayer(w) {
    if (!fieldCanvas) {
        fieldCanvas = document.createElement("canvas");
        fieldCanvas.width = COLS; fieldCanvas.height = ROWS;
        fieldImg = fieldCanvas.getContext("2d").createImageData(COLS, ROWS);
    }
    const d = fieldImg.data, dry = w.drought > 0 ? Math.min(1, w.drought / 10) : 0;
    for (let k = 0; k < w.grass.length; k++) {
        const g = Math.pow(w.grass[k], 0.8), f = Math.min(1, w.fert[k]);
        const straw = dry * (1 - w.moist[k]);
        // torpaq (münbit — tünd, kasıb — qumlu) → ot (yaşıl; quraqlıqda saman rəngi)
        const s0 = [168 - 40 * f, 136 - 30 * f, 92 - 22 * f];
        const g0 = [72 + 110 * straw, 142 + 30 * straw - 20 * (f - 0.5), 52 + 20 * straw];
        d[k * 4] = s0[0] + (g0[0] - s0[0]) * g;
        d[k * 4 + 1] = s0[1] + (g0[1] - s0[1]) * g;
        d[k * 4 + 2] = s0[2] + (g0[2] - s0[2]) * g;
        d[k * 4 + 3] = 255;
    }
    fieldCanvas.getContext("2d").putImageData(fieldImg, 0, 0);
    return fieldCanvas;
}

export function meadow(g, w, W, H, t) {
    // çəmən xaricindəki kənar: kol-çəpər
    g.fillStyle = "#5e8a45"; g.fillRect(0, MEADOW.y - 8, W, H - MEADOW.y + 8);
    g.save();
    // 28×13 pikselli biokütlə xəritəsi bilinear böyüdülür → xanalar arasında hamar keçid
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.beginPath(); g.roundRect(MEADOW.x, MEADOW.y, MEADOW.w, MEADOW.h, 18); g.clip();
    g.drawImage(fieldLayer(w), MEADOW.x, MEADOW.y, MEADOW.w, MEADOW.h);
    tufts(g, w, t);
    g.restore();
    // kənar kolları
    for (let i = 0; i < 64; i++) {
        const side = i % 4, u = hash(i, 5);
        let x, y;
        if (side === 0) { x = 14 + hash(i, 6) * 20; y = MEADOW.y + u * MEADOW.h; }
        else if (side === 1) { x = W - 14 - hash(i, 6) * 20; y = MEADOW.y + u * MEADOW.h; }
        else { x = u * W; y = H - 8 - hash(i, 6) * 14; }
        const r = 10 + hash(i, 7) * 10;
        g.fillStyle = i % 3 ? "#3f7336" : "#4a8040"; ell(g, x, y, r, r * 0.8);
        g.fillStyle = "rgba(255,255,255,.08)"; ell(g, x - r * 0.3, y - r * 0.3, r * 0.5, r * 0.35);
    }
    g.strokeStyle = "rgba(40,70,25,.35)"; g.lineWidth = 2;
    g.beginPath(); g.roundRect(MEADOW.x, MEADOW.y, MEADOW.w, MEADOW.h, 18); g.stroke();
}

const BLADE = ["#4b8a32", "#5a9c3a", "#6aad45", "#7fbf52"];
function tufts(g, w, t) {
    const dry = w.drought > 0;
    g.lineWidth = 1.3; g.lineCap = "round";
    for (let lvl = 0; lvl < 4; lvl++) {
        g.strokeStyle = dry ? ["#9a8f45", "#a89b4f", "#b8a75a", "#c8b466"][lvl] : BLADE[lvl];
        g.beginPath();
        for (let k = 0; k < w.grass.length; k++) {
            const gv = w.grass[k];
            if (gv < 0.18 || Math.min(3, Math.floor(gv * 4)) !== lvl) continue;
            const i = k % COLS, j = (k - i) / COLS;
            const bx = MEADOW.x + i * CELL, by = MEADOW.y + j * CELL;
            const hgt = 3 + 9 * gv;
            for (let n = 0; n < 3; n++) {
                const x = bx + 5 + hash(k, n) * 30, y = by + 8 + hash(k, n + 7) * 30;
                const sway = Math.sin(t * 1.6 + x * 0.05) * 1.4;
                g.moveTo(x - 2, y); g.lineTo(x - 3 + sway, y - hgt * 0.8);
                g.moveTo(x, y); g.lineTo(x + sway, y - hgt);
                g.moveTo(x + 2, y); g.lineTo(x + 3 + sway, y - hgt * 0.75);
            }
        }
        g.stroke();
    }
    if (dry) return;
    const FL = ["#fff7d6", "#facc15", "#c4b5fd"];
    for (let k = 0; k < w.grass.length; k++) {
        if (w.grass[k] < 0.7 || w.fert[k] < 0.75 || hash(k, 31) < 0.45) continue;
        const i = k % COLS, j = (k - i) / COLS;
        g.fillStyle = FL[Math.floor(hash(k, 32) * 3)];
        const x = MEADOW.x + i * CELL + 8 + hash(k, 33) * 24, y = MEADOW.y + j * CELL + 8 + hash(k, 34) * 24;
        g.beginPath(); g.arc(x, y - 8, 2.2, 0, TAU); g.fill();
    }
}

// ── sututar və hasar ───────────────────────────────────────────────────────
export function water(g, o, t, hovered) {
    const rx = WATER_R * 1.5, ry = WATER_R;
    g.fillStyle = "rgba(90,70,40,.35)"; ell(g, o.x, o.y + 3, rx + 7, ry + 6);
    const wg = g.createRadialGradient(o.x - 14, o.y - 10, 4, o.x, o.y, rx);
    wg.addColorStop(0, "#9fd9f5"); wg.addColorStop(1, "#3b8fc4");
    g.fillStyle = wg; ell(g, o.x, o.y, rx, ry);
    g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.4;
    for (let i = 0; i < 2; i++) {
        const k = (t * 0.35 + i * 0.5) % 1;
        g.globalAlpha = 1 - k; g.beginPath(); g.ellipse(o.x + 10, o.y + 4, 8 + 30 * k, 4 + 15 * k, 0, 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;
    g.strokeStyle = "#3f7d2c"; g.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
        const a = -2.6 + i * 0.18, x = o.x + Math.cos(a) * rx * 0.95, y = o.y + Math.sin(a) * ry * 0.95;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - 2, y - 14, x + Math.sin(t + i) * 2, y - 24 - (i % 3) * 5); g.stroke();
    }
    g.fillStyle = "#6b4a2b"; ell(g, o.x - rx * 0.62, o.y - ry * 0.98 - 22, 2.2, 6);
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.6)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.ellipse(o.x, o.y, rx + 12, ry + 12, 0, 0, TAU); g.stroke(); g.setLineDash([]); }
}

function post(g, x, y) {
    g.fillStyle = "#7a5634"; g.fillRect(x - 2.5, y - 22, 5, 24);
    g.fillStyle = "#9b7046"; g.fillRect(x - 2.5, y - 22, 5, 3);
}
export function fenceBack(g, f, hovered) {
    const l = f.x - f.w / 2, r = f.x + f.w / 2, top = f.y - f.h / 2, bot = f.y + f.h / 2;
    g.fillStyle = "rgba(255,255,255,.07)"; g.fillRect(l, top, f.w, f.h);
    g.strokeStyle = "#8f6a44"; g.lineWidth = 1.4;
    for (const dy of [-8, -16]) {
        g.beginPath(); g.moveTo(l, bot + dy); g.lineTo(l, top + dy); g.lineTo(r, top + dy); g.lineTo(r, bot + dy); g.stroke();
    }
    for (let x = l; x <= r + 0.1; x += f.w / 6) post(g, x, top);
    for (let y = top + f.h / 4; y < bot; y += f.h / 4) { post(g, l, y); post(g, r, y); }
    if (hovered) { g.strokeStyle = "rgba(37,99,235,.6)"; g.setLineDash([5, 5]); g.lineWidth = 2; g.strokeRect(l - 8, top - 30, f.w + 16, f.h + 38); g.setLineDash([]); }
}
export function fenceFront(g, f) {
    const l = f.x - f.w / 2, r = f.x + f.w / 2, bot = f.y + f.h / 2;
    g.strokeStyle = "#8f6a44"; g.lineWidth = 1.6;
    for (const dy of [-8, -16]) { g.beginPath(); g.moveTo(l, bot + dy); g.lineTo(r, bot + dy); g.stroke(); }
    for (let x = l; x <= r + 0.1; x += f.w / 6) post(g, x, bot);
    // tor (yalnız tülküləri saxlayır: altdan dovşan keçidi)
    g.strokeStyle = "rgba(90,70,50,.35)"; g.lineWidth = 0.8;
    g.beginPath();
    for (let x = l; x < r; x += 8) { g.moveTo(x, bot - 18); g.lineTo(x + 8, bot - 6); }
    g.stroke();
}

// ── heyvan spraytları (ayaq ucu = (x,y), sağa baxır; face = ±1) ──────────────
export function rabbit(g, x, y, s, o) {
    const {face = 1, hop = 0, nibble = 0, inf = 0, sel = false, ghost = false} = o;
    g.save(); g.translate(x, y);
    if (sel) selRing(g, 12 * s, COL.R);
    if (inf === 1) {
        const halo = g.createRadialGradient(0, -8 * s, 2, 0, -8 * s, 16 * s);
        halo.addColorStop(0, "rgba(163,230,53,.55)"); halo.addColorStop(1, "rgba(163,230,53,0)");
        g.fillStyle = halo; ell(g, 0, -8 * s, 16 * s, 16 * s);
    }
    g.fillStyle = "rgba(25,45,10,.28)"; ell(g, 0, 0, 9 * s, 2.6 * s);
    g.translate(0, -hop * 6 * s); g.scale(s * face, s);
    if (ghost) g.globalAlpha = 0.5;
    const fur = inf === 1 ? "#9aa37f" : "#ab9174", dark = inf === 1 ? "#6f7a59" : "#7c6449";
    g.fillStyle = dark; ell(g, -4, -3.6, 5.6, 3.6);
    g.fillStyle = fur; ell(g, -1, -7.2, 8.6, 6.1, -0.15);
    g.fillStyle = "rgba(255,243,226,.55)"; ell(g, 1.5, -4.6, 5, 2.4);
    const hy = -12 + nibble * 4, hx = 7 + nibble * 1.5;
    g.save(); g.translate(hx - 1.5, hy - 3); g.rotate(-0.45 + nibble * 0.5 - hop * 0.3);
    g.fillStyle = dark; ell(g, -1.5, -5.2, 1.9, 5.6);
    g.restore();
    g.fillStyle = fur; ell(g, hx, hy, 4.7, 4.2);
    g.save(); g.translate(hx - 0.5, hy - 3); g.rotate(-0.2 + nibble * 0.5 - hop * 0.3);
    g.fillStyle = fur; ell(g, 0, -5.4, 2, 5.8);
    g.fillStyle = "#f2b8b5"; ell(g, 0.2, -5.2, 0.9, 4.2);
    g.restore();
    g.fillStyle = "#fff"; ell(g, -9.6, -8.6, 2.9, 2.9);
    g.fillStyle = "#1b1b1b"; ell(g, hx + 1.8, hy - 0.8, 1.15, 1.15);
    g.fillStyle = "#e99a9a"; ell(g, hx + 4.4, hy + 0.6, 0.95, 0.85);
    g.fillStyle = dark; ell(g, 4.6 + hop * 2, -1.2, 2.3, 1.2);
    if (inf === 1) { g.fillStyle = "#65a30d"; ell(g, -3, -10, 1.1, 1.1); ell(g, 1, -6, 0.9, 0.9); ell(g, -6, -6, 0.9, 0.9); }
    g.restore();
    if (inf === 1) virusIcon(g, x, y - 30 * s - hop * 6 * s, 3.2 * s);
}

export function fox(g, x, y, s, o) {
    const {face = 1, stride = 0, pose = "", E = 1, sel = false} = o;
    g.save(); g.translate(x, y);
    if (sel) selRing(g, 19 * s, COL.F);
    g.fillStyle = "rgba(25,45,10,.3)"; ell(g, 0, 0, 15 * s, 3.2 * s);
    g.scale(s * face, s);
    const lean = pose === "hunt" ? 1 : 0, low = pose === "eat" ? 1 : 0;
    const fur = "#d4622a", light = "#f0954f", white = "#fbf3e6", dark = "#3b2a21";
    const sw = Math.sin(stride) * (lean ? 4.5 : 3);
    g.strokeStyle = dark; g.lineWidth = 2.3; g.lineCap = "round";
    g.beginPath();
    g.moveTo(-8, -8); g.lineTo(-8 - sw, -0.5); g.moveTo(-5, -8); g.lineTo(-5 + sw, -0.5);
    g.moveTo(7, -8); g.lineTo(7 + sw, -0.5); g.moveTo(10, -8); g.lineTo(10 - sw, -0.5);
    g.stroke();
    // quyruq
    const lift = lean ? -2 : 3 + Math.sin(stride * 0.5) * 1.5;
    g.fillStyle = fur;
    g.beginPath(); g.moveTo(-10, -12); g.quadraticCurveTo(-22, -16 + lift, -29, -9 + lift);
    g.quadraticCurveTo(-21, -5 + lift * 0.5, -10, -8); g.closePath(); g.fill();
    g.fillStyle = white; ell(g, -27, -9.5 + lift, 3.6, 2.6, -0.3);
    // gövdə (aclıqda arıq)
    const belly = 0.78 + 0.22 * Math.min(1, E);
    const body = g.createLinearGradient(0, -17, 0, -5);
    body.addColorStop(0, light); body.addColorStop(1, fur);
    g.fillStyle = body; ell(g, 0, -11 + lean, 13 + lean * 2, 5.8 * belly);
    g.fillStyle = white; ell(g, 9, -8.6 + lean, 4, 3.2 * belly);
    // baş
    const hx = 13 + lean * 3, hy = -15 + lean * 2 + low * 7;
    g.fillStyle = dark;
    g.beginPath(); g.moveTo(hx - 3.5, hy - 2); g.lineTo(hx - 2, hy - 9); g.lineTo(hx + 0.5, hy - 2.5); g.fill();
    g.fillStyle = fur;
    g.beginPath(); g.moveTo(hx - 3, hy - 2); g.lineTo(hx - 2, hy - 7.5); g.lineTo(hx, hy - 3); g.fill();
    g.fillStyle = fur; ell(g, hx, hy, 5, 4);
    g.beginPath(); g.moveTo(hx + 1, hy - 3); g.lineTo(hx + 10, hy + 1); g.lineTo(hx + 1, hy + 3.2); g.closePath(); g.fill();
    g.fillStyle = white; g.beginPath(); g.moveTo(hx - 1, hy + 1.5); g.lineTo(hx + 9, hy + 1.4); g.lineTo(hx + 1, hy + 4); g.closePath(); g.fill();
    g.fillStyle = dark;
    g.beginPath(); g.moveTo(hx + 1, hy - 3); g.lineTo(hx + 3.4, hy - 9.5); g.lineTo(hx + 4.6, hy - 2.4); g.fill();
    ell(g, hx + 10, hy + 1, 1.2, 1.1);
    ell(g, hx + 2.5, hy - 0.8, 1.05, 1.05);
    g.restore();
}

function selRing(g, r, color) {
    g.strokeStyle = color; g.lineWidth = 2; g.setLineDash([4, 3]);
    g.beginPath(); g.ellipse(0, 0, r + 4, (r + 4) * 0.35, 0, 0, TAU); g.stroke(); g.setLineDash([]);
}

// ── rəf nişanları ───────────────────────────────────────────────────────────
export function token(g, kind, x, y, {hovered, dragging, t, count}) {
    g.save();
    if (!dragging) { g.fillStyle = "rgba(60,40,20,.25)"; ell(g, x, y + 1, 26, 4); }
    if (hovered && !dragging) { g.fillStyle = "rgba(255,255,255,.45)"; ell(g, x, y - 28, 34, 34); }
    if (kind === "R") { rabbit(g, x - 4, y - 2, 2.1, {hop: dragging ? 0.4 : 0}); badge(g, x + 20, y - 46, `×${count}`); }
    else if (kind === "F") { fox(g, x + 2, y - 2, 1.45, {stride: dragging ? t * 9 : 0}); badge(g, x + 22, y - 46, `×${count}`); }
    else if (kind === "grass") sod(g, x, y);
    else if (kind === "fence") miniFence(g, x, y);
    else if (kind === "water") { g.translate(x, y - 16); g.scale(0.48, 0.48); water(g, {x: 0, y: 0}, t, false); }
    else if (kind === "drought") sunIcon(g, x, y - 30, t);
    else if (kind === "disease") vial(g, x, y);
    else if (kind === "hunt") crosshair(g, x, y - 28);
    g.restore();
}
function badge(g, x, y, text) {
    g.font = "800 11px system-ui, sans-serif";
    const w = g.measureText(text).width + 10;
    g.fillStyle = "#0f172a"; rr(g, x - w / 2, y - 8, w, 16, 8); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(text, x, y + 4);
}
function sod(g, x, y) {
    g.fillStyle = "#7a5434"; rr(g, x - 24, y - 14, 48, 14, 5); g.fill();
    g.fillStyle = "#5c3d22"; g.fillRect(x - 24, y - 6, 48, 6);
    g.strokeStyle = "#4f9a36"; g.lineWidth = 2; g.lineCap = "round"; g.beginPath();
    for (let i = 0; i < 11; i++) { const bx = x - 21 + i * 4.2; g.moveTo(bx, y - 13); g.lineTo(bx + (i % 2 ? 3 : -3), y - 30 - (i % 3) * 6); }
    g.stroke();
    g.fillStyle = "#facc15"; ell(g, x - 8, y - 36, 2.6, 2.6); g.fillStyle = "#fff"; ell(g, x + 9, y - 33, 2.3, 2.3);
}
function miniFence(g, x, y) {
    g.strokeStyle = "#8f6a44"; g.lineWidth = 2;
    for (const dy of [-12, -24]) { g.beginPath(); g.moveTo(x - 26, y + dy); g.lineTo(x + 26, y + dy); g.stroke(); }
    for (let i = -2; i <= 2; i++) { g.fillStyle = "#7a5634"; g.fillRect(x + i * 13 - 3, y - 34, 6, 34); g.fillStyle = "#a57a4e"; g.fillRect(x + i * 13 - 3, y - 34, 6, 4); }
    g.strokeStyle = "rgba(90,70,50,.5)"; g.lineWidth = 1; g.beginPath();
    for (let i = -26; i < 26; i += 6) { g.moveTo(x + i, y - 24); g.lineTo(x + i + 6, y - 12); }
    g.stroke();
}
export function sunIcon(g, x, y, t, r = 13) {
    g.strokeStyle = "#f59e0b"; g.lineWidth = 3; g.lineCap = "round";
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + t * 0.4; g.moveTo(x + Math.cos(a) * (r + 4), y + Math.sin(a) * (r + 4)); g.lineTo(x + Math.cos(a) * (r + 10), y + Math.sin(a) * (r + 10)); }
    g.stroke();
    const sg = g.createRadialGradient(x - 4, y - 4, 2, x, y, r);
    sg.addColorStop(0, "#fff1a8"); sg.addColorStop(1, "#f59e0b");
    g.fillStyle = sg; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.strokeStyle = "#a16207"; g.lineWidth = 1.4; g.beginPath();
    g.moveTo(x - 22, y + 30); g.lineTo(x - 8, y + 26); g.lineTo(x - 2, y + 31); g.lineTo(x + 10, y + 25); g.lineTo(x + 22, y + 30); g.stroke();
}
function vial(g, x, y) {
    g.fillStyle = "rgba(220,240,230,.6)"; rr(g, x - 9, y - 44, 18, 44, 7); g.fill();
    g.fillStyle = "#84cc16"; rr(g, x - 9, y - 24, 18, 24, 7); g.fill();
    g.strokeStyle = "#3f6212"; g.lineWidth = 1.6; rr(g, x - 9, y - 44, 18, 44, 7); g.stroke();
    g.fillStyle = "#475569"; rr(g, x - 11, y - 50, 22, 8, 3); g.fill();
    virusIcon(g, x + 16, y - 40, 7);
}
export function virusIcon(g, x, y, r) {
    g.strokeStyle = "#4d7c0f"; g.fillStyle = "#a3e635"; g.lineWidth = 1.8;
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.lineTo(x + Math.cos(a) * (r + 4), y + Math.sin(a) * (r + 4)); }
    g.stroke();
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke();
}
export function crosshair(g, x, y, r = 18) {
    g.strokeStyle = "#b91c1c"; g.lineWidth = 2.6;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    g.beginPath(); g.arc(x, y, r * 0.45, 0, TAU); g.stroke();
    g.beginPath(); g.moveTo(x - r - 6, y); g.lineTo(x - r * 0.3, y); g.moveTo(x + r * 0.3, y); g.lineTo(x + r + 6, y);
    g.moveTo(x, y - r - 6); g.lineTo(x, y - r * 0.3); g.moveTo(x, y + r * 0.3); g.lineTo(x, y + r + 6); g.stroke();
}

// ── məlumat kartı (seçilmiş heyvan) ─────────────────────────────────────────
const STATE = {
    graze: "otlayır", flee: "qaçır", roam: "gəzir", hungry: "acdır", hunt: "ov edir", eat: "yeyir", miss: "ov qaçırdı", "": "gəzir",
};
export function infoCard(g, a, x, y, fmt, W) {
    const w = 196, h = 124;
    let cx = x + 22, cy = y - h - 18;
    if (cx + w > W - 8) cx = x - w - 22;
    if (cy < 8) cy = y + 16;
    g.fillStyle = "rgba(15,23,42,.18)"; rr(g, cx + 2, cy + 4, w, h, 12); g.fill();
    g.fillStyle = "rgba(255,255,255,.97)"; rr(g, cx, cy, w, h, 12); g.fill();
    g.strokeStyle = a.kind === "R" ? COL.R : COL.F; g.lineWidth = 2; g.stroke();
    g.textAlign = "left"; g.fillStyle = "#0f172a"; g.font = "800 14px system-ui, sans-serif";
    g.fillText(`${a.kind === "R" ? "Dovşan" : "Tülkü"} #${a.id}`, cx + 12, cy + 22);
    g.font = "600 12px system-ui, sans-serif"; g.fillStyle = "#475569";
    const health = a.dead ? `öldü: ${a.cause}` : a.kind === "R" ? (a.inf === 1 ? "xəstədir" : a.inf === 2 ? "immun" : "sağlam") : STATE[a.state] || "gəzir";
    g.fillText(a.dead ? health : `${a.kind === "R" ? STATE[a.state] || "gəzir" : "vəziyyət"} · ${health}`, cx + 12, cy + 40);
    g.fillText(`Yaş: ${fmt(a.age, 0)} gün  ·  Bala: ${a.kids}`, cx + 12, cy + 58);
    const maxE = a.kind === "R" ? 1.4 : 2, k = Math.max(0, Math.min(1, a.E / maxE));
    g.fillText("Enerji", cx + 12, cy + 80);
    g.fillStyle = "#e2e8f0"; rr(g, cx + 60, cy + 70, 120, 12, 6); g.fill();
    g.fillStyle = k < 0.2 ? "#dc2626" : k < 0.45 ? "#f59e0b" : "#16a34a"; rr(g, cx + 60, cy + 70, Math.max(6, 120 * k), 12, 6); g.fill();
    g.fillStyle = "#0f172a"; g.font = "700 11px system-ui, sans-serif";
    g.fillText(`${fmt(a.E, 2)} (ömür ≈ ${fmt(a.life, 0)} gün)`, cx + 12, cy + 104);
    g.font = "600 10px system-ui, sans-serif"; g.fillStyle = "#64748b";
    g.fillText(a.kind === "R" ? "doğum: E > 0,7 və yaş > 25 gün" : "doğum: E > 1,0 və yaş > 30 gün", cx + 12, cy + 118);
}

// ── müşahidə lövhəsi (sağ yuxarı) ───────────────────────────────────────────
export const HUD = {x: 912, y: 10, w: 276, h: 146};
export const CENSUS_BTN = {x: HUD.x + 150, y: HUD.y + 108, w: 114, h: 28};
export function hud(g, d, fmt, t, hovered) {
    const {x, y, w, h} = HUD;
    g.fillStyle = "rgba(20,30,20,.18)"; rr(g, x + 3, y + 5, w, h, 14); g.fill();
    g.fillStyle = "#fffdf6"; rr(g, x, y, w, h, 14); g.fill();
    g.strokeStyle = "#8f6a44"; g.lineWidth = 3; g.stroke();
    g.textAlign = "left"; g.fillStyle = "#64748b"; g.font = "800 10px system-ui, sans-serif";
    g.fillText("MÜŞAHİDƏ LÖVHƏSİ", x + 14, y + 20);
    g.fillStyle = "#0f172a"; g.font = "800 26px system-ui, sans-serif";
    g.fillText(`Gün ${fmt(Math.floor(d.day), 0)}`, x + 14, y + 50);
    rabbit(g, x + 26, y + 84, 1.15, {});
    fox(g, x + 26, y + 112, 0.85, {});
    g.font = "800 18px system-ui, sans-serif";
    g.fillStyle = COL.R; g.fillText(String(d.R), x + 46, y + 82);
    g.fillStyle = COL.F; g.fillText(String(d.F), x + 46, y + 110);
    // ot
    g.fillStyle = "#475569"; g.font = "700 11px system-ui, sans-serif";
    g.fillText("Ot örtüyü", x + 150, y + 22);
    g.fillStyle = "#e2e8f0"; rr(g, x + 150, y + 30, 112, 10, 5); g.fill();
    g.fillStyle = COL.G; rr(g, x + 150, y + 30, Math.max(5, 112 * d.G / 100), 10, 5); g.fill();
    g.fillStyle = "#0f172a"; g.fillText(`${fmt(d.G, 0)} %`, x + 150, y + 56);
    // hadisələr
    let ey = y + 74;
    g.font = "700 11px system-ui, sans-serif";
    if (d.drought > 0) { g.fillStyle = "#b45309"; g.fillText(`Quraqlıq: ${fmt(Math.ceil(d.drought), 0)} gün`, x + 150, ey); ey += 15; }
    if (d.hunt > 0) { g.fillStyle = "#b91c1c"; g.fillText(`Ov mövsümü: ${fmt(Math.ceil(d.hunt), 0)} gün`, x + 150, ey); ey += 15; }
    if (d.sick > 0 && ey < y + 104) { g.fillStyle = "#4d7c0f"; g.fillText(`Xəstə: ${d.sick}`, x + 150, ey); }
    const b = CENSUS_BTN;
    g.fillStyle = hovered ? "#1d4ed8" : "#2563eb"; rr(g, b.x, b.y, b.w, b.h, 8); g.fill();
    g.fillStyle = "#fff"; g.font = "800 12px system-ui, sans-serif"; g.textAlign = "center";
    g.fillText("Siyahıya al", b.x + b.w / 2, b.y + 18);
}

// ── görünüş açarı (Çəmən | Model) ──────────────────────────────────────────
export const VIEW_BTN = {x: 690, y: 92, w: 200, h: 30};
export function viewSwitch(g, view, hovered) {
    const {x, y, w, h} = VIEW_BTN;
    g.fillStyle = "rgba(15,23,42,.72)"; rr(g, x, y, w, h, 15); g.fill();
    const half = w / 2, on = view === "model" ? 1 : 0;
    g.fillStyle = "#fff"; rr(g, x + 3 + on * half, y + 3, half - 6, h - 6, 12); g.fill();
    g.font = "800 12px system-ui, sans-serif"; g.textAlign = "center";
    g.fillStyle = on ? "#e2e8f0" : "#0f172a"; g.fillText("Çəmən", x + half / 2, y + 19);
    g.fillStyle = on ? "#0f172a" : "#e2e8f0"; g.fillText("Model (LV)", x + half + half / 2, y + 19);
    if (hovered) { g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.5; rr(g, x, y, w, h, 15); g.stroke(); }
}

