// Ayın fazaları — 2D örtük: faza ikonu (Şimal yarımkürəsindən baxış: böyüyən Ay sağdan işıqlanır),
// «Yerdən görünüş» paneli (3D Ay pəncərəsinin çərçivəsi + mətn), müşahidəçinin səma zolağı
// (Şərq → Cənub → Qərb, Günəş və Ay hündürlüyü), test kartları.
import {rrect, text} from "./astro_scene.js";

export const SYN = 29.530589;           // sinodik ay, gün
export const PHASES = [
    {name: "Yeni Ay", short: "Yeni Ay"},
    {name: "Böyüyən aypara", short: "Böy. aypara"},
    {name: "İlk rüb", short: "İlk rüb"},
    {name: "Böyüyən Ay", short: "Böyüyən Ay"},
    {name: "Bədirlənmiş Ay (Tam Ay)", short: "Tam Ay"},
    {name: "Azalan Ay", short: "Azalan Ay"},
    {name: "Son rüb", short: "Son rüb"},
    {name: "Azalan aypara", short: "Az. aypara"},
];

/** Elonqasiya (0..360°, şərqə) → faza indeksi. Əsas fazalar ±7° (≈ ±0,6 gün) pəncərədə. */
export function phaseIndex(E) {
    const e = ((E % 360) + 360) % 360;
    if (e < 7 || e >= 353) return 0;
    if (e < 83) return 1;
    if (e < 97) return 2;
    if (e < 173) return 3;
    if (e < 187) return 4;
    if (e < 263) return 5;
    if (e < 277) return 6;
    return 7;
}

export const hhmm = h => {
    const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Ay diski: E — elonqasiya (dərəcə). Terminator yarım-ellipsdir, x-yarımoxu r·cos E. */
export function drawPhaseIcon(g, x, y, r, E, {lit = "#f3ecd6", dark = "#2a2f3b", rim = "rgba(255,255,255,.18)"} = {}) {
    const e = ((E % 360) + 360) % 360 * Math.PI / 180;
    g.fillStyle = dark; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    g.save();
    g.beginPath();
    const c = Math.cos(e), steps = 28;
    if (e <= Math.PI) {
        g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, false);
        for (let i = 0; i <= steps; i++) { const t = Math.PI / 2 - i / steps * Math.PI; g.lineTo(x + r * c * Math.cos(t), y + r * Math.sin(t)); }
    } else {
        g.arc(x, y, r, Math.PI / 2, Math.PI * 1.5, false);
        for (let i = 0; i <= steps; i++) { const t = -Math.PI / 2 + i / steps * Math.PI; g.lineTo(x - r * c * Math.cos(t), y + r * Math.sin(t)); }
    }
    g.closePath();
    const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    gr.addColorStop(0, lit); gr.addColorStop(1, "#cfc6ad");
    g.fillStyle = gr; g.fill();
    g.clip();
    g.fillStyle = "rgba(90,88,84,.28)";
    for (const [dx, dy, rr] of [[-0.3, -0.25, 0.22], [0.15, -0.35, 0.14], [0.28, 0.05, 0.18], [-0.12, 0.3, 0.16], [0.42, -0.2, 0.08]]) {
        g.beginPath(); g.arc(x + dx * r, y + dy * r, rr * r, 0, 6.283); g.fill();
    }
    g.restore();
    g.strokeStyle = rim; g.lineWidth = 1; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.stroke();
}

function skyColor(sunAlt) {
    if (sunAlt > 8) return ["#3b82c4", "#9cc9ef"];
    if (sunAlt > -2) return ["#3f5f9a", "#f0a86a"];
    if (sunAlt > -12) return ["#1b2a52", "#6d4a6e"];
    return ["#060b1c", "#121c3a"];
}

/** Yuxarı sağdakı panel: 3D Ay pəncərəsi (rect) + mətn + səma zolağı. info — hesablanmış dəyərlər. */
export function drawInsetPanel(g, rect, info, fmt) {
    const {x, y, w, h} = rect;
    const panelH = h + 232;
    // fon 3D pəncərənin üstünü örtmür (evenodd deşik)
    rrect(g, x - 8, y - 8, w + 16, panelH, 14);
    g.moveTo(x, y); g.lineTo(x, y + h); g.lineTo(x + w, y + h); g.lineTo(x + w, y); g.closePath();
    g.fillStyle = "rgba(8,12,24,.8)"; g.fill("evenodd");
    rrect(g, x - 8, y - 8, w + 16, panelH, 14);
    g.strokeStyle = "rgba(148,163,184,.35)"; g.lineWidth = 1; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.22)"; rrect(g, x, y, w, h, 10); g.stroke();
    text(g, "Yerdən görünüş", x + 10, y + 14, {size: 12, color: "#cbd5e1"});
    text(g, "Şimal yarımkürəsi", x + w - 10, y + 14, {size: 11, weight: 600, color: "#94a3b8", align: "right"});
    // Şimal/Şərq/Qərb oriyentasiyası (cənuba baxan müşahidəçi)
    text(g, "Şərq", x + 10, y + h / 2, {size: 10, weight: 600, color: "#64748b", shadow: false});
    text(g, "Qərb", x + w - 10, y + h / 2, {size: 10, weight: 600, color: "#64748b", align: "right", shadow: false});
    let ty = y + h + 20;
    text(g, info.phaseName, x + 4, ty, {size: 17, weight: 800, color: "#fde68a"});
    ty += 24;
    const rows = [
        ["İşıqlanan hissə", `${fmt(info.illum * 100, 1)} %`],
        ["Ayın yaşı", `${fmt(info.age, 1)} gün`],
        ["Çıxır / batır", `${hhmm(info.rise)} / ${hhmm(info.set)}`],
    ];
    for (const [k, v] of rows) {
        text(g, k, x + 4, ty, {size: 12, weight: 600, color: "#94a3b8"});
        text(g, v, x + w - 4, ty, {size: 13, weight: 800, color: "#f1f5f9", align: "right"});
        ty += 20;
    }
    if (info.eclipse) {
        g.fillStyle = "rgba(220,38,38,.25)"; rrect(g, x, ty - 9, w, 20, 6); g.fill();
        text(g, info.eclipse, x + w / 2, ty + 1, {size: 12, weight: 800, color: "#fecaca", align: "center"});
    }
    drawSkyStrip(g, {x, y: y + h + 124, w, h: 96}, info);
}

function drawSkyStrip(g, r, info) {
    const horizon = r.y + r.h - 22;
    const [top, bottom] = skyColor(info.sunAlt);
    g.save();
    rrect(g, r.x, r.y, r.w, r.h, 9); g.clip();
    const gr = g.createLinearGradient(0, r.y, 0, horizon);
    gr.addColorStop(0, top); gr.addColorStop(1, bottom);
    g.fillStyle = gr; g.fillRect(r.x, r.y, r.w, horizon - r.y);
    if (info.sunAlt < -6) {
        g.fillStyle = "rgba(255,255,255,.7)";
        for (let i = 0; i < 26; i++) { const sx = r.x + ((i * 97) % r.w), sy = r.y + ((i * 53) % (horizon - r.y - 6)); g.fillRect(sx, sy, 1.2, 1.2); }
    }
    const X = a => r.x + r.w / 2 + (a / Math.PI) * (r.w / 2);
    const Y = alt => horizon - Math.max(-12, alt) / 90 * (horizon - r.y - 10);
    if (info.sunAlt > -12) {
        const sx = X(info.sunAz), sy = Y(info.sunAlt);
        const sg = g.createRadialGradient(sx, sy, 0, sx, sy, 22);
        sg.addColorStop(0, "rgba(255,248,220,1)"); sg.addColorStop(0.3, "rgba(255,220,140,.7)"); sg.addColorStop(1, "rgba(255,200,120,0)");
        g.fillStyle = sg; g.beginPath(); g.arc(sx, sy, 22, 0, 6.283); g.fill();
    }
    drawPhaseIcon(g, X(info.moonAz), Y(info.moonAlt), 9, info.E, {dark: info.sunAlt > 0 ? "rgba(120,150,190,.35)" : "#1f2430"});
    g.fillStyle = "#24442c"; g.fillRect(r.x, horizon, r.w, r.h);
    g.fillStyle = "#2f5a39";
    g.beginPath(); g.moveTo(r.x, horizon);
    for (let i = 0; i <= 12; i++) g.lineTo(r.x + i / 12 * r.w, horizon - 3 - ((i * 7) % 5));
    g.lineTo(r.x + r.w, horizon + 2); g.lineTo(r.x, horizon + 2); g.fill();
    g.restore();
    text(g, "Şərq", r.x + r.w * 0.25, horizon + 12, {size: 10, color: "#bbf7d0", align: "center"});
    text(g, "Cənub", r.x + r.w * 0.5, horizon + 12, {size: 10, color: "#bbf7d0", align: "center"});
    text(g, "Qərb", r.x + r.w * 0.75, horizon + 12, {size: 10, color: "#bbf7d0", align: "center"});
    text(g, `Müşahidəçi · ${hhmm(info.hour)}`, r.x + 8, r.y + 12, {size: 11, color: "#f8fafc"});
    text(g, info.moonAlt > 0 ? "Ay görünür" : "Ay üfüqün altında", r.x + r.w - 8, r.y + 12,
        {size: 11, color: info.moonAlt > 0 ? "#bbf7d0" : "#fca5a5", align: "right"});
}

/** Test kartı (faza şəkli + ad). state: null | "ok" | "bad". */
export function drawCard(g, idx, cx, cy, s, {state = null, lifted = false} = {}) {
    const w = 82 * s, h = 100 * s;
    g.save();
    if (lifted) { g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 18; g.shadowOffsetY = 8; }
    g.fillStyle = "rgba(15,23,42,.92)"; rrect(g, cx - w / 2, cy - h / 2, w, h, 10 * s); g.fill();
    g.restore();
    g.lineWidth = state ? 3 : 1.2;
    g.strokeStyle = state === "ok" ? "#22c55e" : state === "bad" ? "#ef4444" : lifted ? "#93c5fd" : "rgba(148,163,184,.55)";
    rrect(g, cx - w / 2, cy - h / 2, w, h, 10 * s); g.stroke();
    drawPhaseIcon(g, cx, cy - 10 * s, 27 * s, idx * 45);
    text(g, PHASES[idx].short, cx, cy + h / 2 - 13 * s, {size: Math.max(9, 11 * s), weight: 700, color: "#e2e8f0", align: "center", shadow: false});
    return {w, h};
}
