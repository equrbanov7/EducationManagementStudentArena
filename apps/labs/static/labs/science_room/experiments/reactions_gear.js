// Kimya · Reaksiya masası — avadanlığın təsviri: reaktiv şüşələri/bankalar, Bunzen ocağı (qaz kranı),
// elektrik plitəsi, ştativ, lavabo, sınaq şüşəsi ştativi, termometr, şüşə çubuq, tıxac,
// masadakı gölməçə/köpük yığını və divardakı «reaksiya lövhəsi».
import {formulaOf} from "./reactions_data.js";

export const BENCH = 560;
export const TRIPOD = {x: 720, w: 132, h: 118};
export const TRIPOD_TOP = BENCH - TRIPOD.h - 6;
export const PLATE = {x: 880, w: 140, top: BENCH - 30};
export const SINK = {x: 78, w: 112};
export const RACK = {x: 451, w: 104};
export const BOARD = {x: 792, y: 50, w: 394, h: 236};
export const SHELVES = [{x: 18, y: 132, w: 706}, {x: 18, y: 262, w: 706}];

export function reagentSize(r) {
    if (r.kind === "solid") return {w: 50, h: 62};
    if (r.kind === "drops") return {w: 32, h: 62};
    if (r.wash || r.soap) return {w: 44, h: 84};
    return {w: 44, h: 84};
}

/** Reaktiv şüşəsi və ya bankası. o: {x, y (dib), tilt, hover, lifted, color, alpha} */
export function drawReagent(g, r, o, kit) {
    const {draw, fx} = kit, {w, h} = reagentSize(r);
    g.save();
    if (o.tilt) { g.translate(o.x, o.y - h / 2); g.rotate(o.tilt); g.translate(0, h / 2); }
    else { g.translate(o.x, o.y); draw.shadow(g, 0, 2, w * 1.3, o.lifted ? 0.12 : 0.26); }
    if (r.kind === "solid") drawJar(g, r, w, h, kit);
    else if (r.kind === "drops") drawDropper(g, r, w, h, o, kit);
    else if (r.wash) drawWash(g, w, h, kit);
    else drawBottle(g, r, w, h, o, kit);
    // etiket
    const ly = r.kind === "solid" ? -h * 0.62 : -h * 0.56, lh = r.kind === "drops" ? 22 : 28;
    g.fillStyle = "#fffdf7"; draw.roundRect(g, -w / 2 + 4, ly, w - 8, lh, 4); g.fill();
    g.strokeStyle = "rgba(0,0,0,.14)"; g.lineWidth = 1; g.stroke();
    const f = formulaOf(r);
    g.textAlign = "center"; g.fillStyle = "#0f172a";
    g.font = draw.font(f.length > 7 ? 9 : f.length > 5 ? 10.5 : 12.5, 800);
    g.fillText(f, 0, ly + (r.kind === "drops" ? 10 : 12));
    if (r.conc) { g.font = draw.font(8.5, 700); g.fillStyle = "#475569"; g.fillText(r.conc, 0, ly + (r.kind === "drops" ? 19 : 23)); }
    if (r.hazard) {
        g.save(); g.translate(w / 2 - 6, ly - 2); g.rotate(Math.PI / 4);
        g.fillStyle = "#f97316"; g.fillRect(-4.5, -4.5, 9, 9); g.restore();
        g.fillStyle = "#fff"; g.font = draw.font(8, 900); g.fillText("!", w / 2 - 6, ly + 1);
    }
    if (o.hover && !o.lifted) draw.grabHalo(g, 0, -h / 2, Math.max(w, h) / 2 + 6, false);
    g.restore();
}

function bottleBody(g, w, h) {
    const shoulder = -h * 0.7;
    g.beginPath();
    g.moveTo(-w / 2, -6); g.quadraticCurveTo(-w / 2, 0, -w / 2 + 6, 0); g.lineTo(w / 2 - 6, 0); g.quadraticCurveTo(w / 2, 0, w / 2, -6);
    g.lineTo(w / 2, shoulder + 8); g.quadraticCurveTo(w / 2, shoulder - 2, w / 5, shoulder - 8); g.lineTo(w / 5, -h + 12);
    g.lineTo(-w / 5, -h + 12); g.lineTo(-w / 5, shoulder - 8); g.quadraticCurveTo(-w / 2, shoulder - 2, -w / 2, shoulder + 8); g.closePath();
}

function drawBottle(g, r, w, h, o, kit) {
    const {fx, draw} = kit;
    bottleBody(g, w, h);
    g.fillStyle = r.brown ? "rgba(120,60,20,.55)" : "rgba(225,240,248,.55)"; g.fill();
    g.save(); g.clip();
    if (!r.wash) {
        g.fillStyle = fx.rgba(o.color || "#e0f2fe", r.brown ? 0.5 : Math.max(0.45, o.alpha ?? 0.6));
        g.fillRect(-w, -h * 0.62, w * 2, h);
        if (r.oily) { g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(-w, -h * 0.62, w * 2, 3); }
    }
    g.restore();
    g.lineWidth = 1.8; g.strokeStyle = r.brown ? "rgba(70,35,10,.85)" : "rgba(60,85,100,.8)"; bottleBody(g, w, h); g.stroke();
    g.fillStyle = r.cap || "#475569"; draw.roundRect(g, -w / 5 - 3, -h, w * 0.4 + 6, 14, 3); g.fill();
    g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(-w / 5 - 1, -h + 2, w * 0.4 + 2, 2);
    g.strokeStyle = "rgba(255,255,255,.65)"; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(-w / 2 + 5, -h * 0.62); g.lineTo(-w / 2 + 5, -10); g.stroke();
}

function drawWash(g, w, h, kit) {
    const {draw} = kit;
    g.fillStyle = "rgba(240,248,252,.85)"; draw.roundRect(g, -w / 2, -h * 0.78, w, h * 0.78, 10); g.fill();
    g.strokeStyle = "rgba(90,110,125,.7)"; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = "rgba(147,197,253,.35)"; draw.roundRect(g, -w / 2 + 2, -h * 0.5, w - 4, h * 0.5 - 2, 8); g.fill();
    g.fillStyle = "#e2e8f0"; g.fillRect(-9, -h * 0.86, 18, h * 0.09);
    g.strokeStyle = "#cbd5e1"; g.lineWidth = 4; g.lineCap = "round";
    g.beginPath(); g.moveTo(0, -h * 0.86); g.lineTo(0, -h + 6); g.quadraticCurveTo(2, -h - 2, -12, -h + 2); g.stroke();
}

function drawDropper(g, r, w, h, o, kit) {
    const {draw, fx} = kit;
    g.fillStyle = "rgba(120,60,20,.5)"; draw.roundRect(g, -w / 2, -h * 0.66, w, h * 0.66, 6); g.fill();
    g.strokeStyle = "rgba(70,35,10,.8)"; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = "#1f2937"; g.fillRect(-7, -h * 0.76, 14, h * 0.11);
    g.fillStyle = r.cap || "#be185d"; draw.roundRect(g, -6, -h, 12, h * 0.26, 6); g.fill();
    g.fillStyle = fx.rgba("#ffffff", 0.2); g.fillRect(-4, -h + 3, 3, h * 0.18);
}

function drawJar(g, r, w, h, kit) {
    const {draw} = kit;
    g.fillStyle = r.oil ? "rgba(240,200,90,.55)" : "rgba(235,244,250,.6)"; draw.roundRect(g, -w / 2, -h * 0.84, w, h * 0.84, 7); g.fill();
    // dənələr
    g.save(); draw.roundRect(g, -w / 2 + 2, -h * 0.84, w - 4, h * 0.84 - 2, 6); g.clip();
    const n = r.chips ? 14 : r.ribbon ? 7 : r.oil ? 5 : 60;
    for (let i = 0; i < n; i++) {
        const x = (((i * 37) % 97) / 97 - 0.5) * (w - 8), y = -3 - ((i * 53) % 89) / 89 * h * 0.36;
        g.fillStyle = r.grain;
        if (r.ribbon) { g.save(); g.translate(x, y - 6); g.rotate(i); g.fillRect(-10, -1.2, 20, 2.4); g.restore(); }
        else if (r.oil) { g.fillRect(x - 4, y - 12, 8, 7); }
        else if (r.chips) { g.beginPath(); g.arc(x, y, 3.6, 0, 6.283); g.fill(); g.strokeStyle = "rgba(0,0,0,.18)"; g.stroke(); }
        else g.fillRect(x, y, 2, 2);
    }
    if (!r.chips && !r.ribbon && !r.oil) { g.fillStyle = r.grain; g.fillRect(-w, -h * 0.3, w * 2, h * 0.3); }
    g.restore();
    g.strokeStyle = "rgba(60,85,100,.75)"; g.lineWidth = 1.6; draw.roundRect(g, -w / 2, -h * 0.84, w, h * 0.84, 7); g.stroke();
    g.fillStyle = r.oil ? "#78350f" : "#334155"; draw.roundRect(g, -w / 2 - 2, -h, w + 4, h * 0.17, 4); g.fill();
    g.fillStyle = "rgba(255,255,255,.2)"; g.fillRect(-w / 2, -h + 2, w, 2);
}

// ── qızdırıcılar ─────────────────────────────────────────────────────────
export function drawBurner(g, b, t, kit) {
    const {draw} = kit;
    // qaz şlanqı
    g.strokeStyle = "#c2410c"; g.lineWidth = 5; g.lineCap = "round";
    g.beginPath(); g.moveTo(b.x - 34, b.y - 6); g.bezierCurveTo(b.x - 70, b.y + 4, b.x - 80, b.y - 2, b.x - 96, b.y + 2); g.stroke();
    draw.burner(g, b.x, b.y, b.flame, t);
    // kran (düymə)
    const kx = b.x + 28, ky = b.y - 6;
    g.fillStyle = "#1f2937"; g.beginPath(); g.arc(kx, ky, 8, 0, 6.283); g.fill();
    g.strokeStyle = b.flame > 0 ? "#f97316" : "#94a3b8"; g.lineWidth = 3;
    const a = -Math.PI / 2 + b.flame * Math.PI * 0.9;
    g.beginPath(); g.moveTo(kx, ky); g.lineTo(kx + Math.cos(a) * 7, ky + Math.sin(a) * 7); g.stroke();
}

export function drawPlate(g, p, t, kit) {
    const {draw, fx} = kit;
    const x = PLATE.x, w = PLATE.w, y = BENCH;
    draw.shadow(g, x, y + 2, w * 1.2);
    const body = g.createLinearGradient(0, y - 26, 0, y);
    body.addColorStop(0, "#e5e7eb"); body.addColorStop(1, "#9ca3af");
    g.fillStyle = body; draw.roundRect(g, x - w / 2, y - 26, w, 26, 5); g.fill();
    const glow = fx.clamp((p.T - 60) / 300, 0, 1);
    g.fillStyle = fx.mix("#374151", "#ef4444", glow); draw.roundRect(g, x - w / 2 + 6, y - 31, w - 12, 7, 3); g.fill();
    if (glow > 0.05) { g.fillStyle = `rgba(255,120,60,${glow * 0.35})`; g.fillRect(x - w / 2 + 8, y - 38, w - 16, 6); }
    // düymə
    const kx = x + 44, ky = y - 13;
    g.fillStyle = "#1f2937"; g.beginPath(); g.arc(kx, ky, 9, 0, 6.283); g.fill();
    const a = Math.PI * 0.75 + p.power * Math.PI * 1.5;
    g.strokeStyle = p.power > 0 ? "#f97316" : "#cbd5e1"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(kx, ky); g.lineTo(kx + Math.cos(a) * 8, ky + Math.sin(a) * 8); g.stroke();
    g.fillStyle = p.power > 0 ? "#ef4444" : "#64748b"; g.beginPath(); g.arc(x - 50, ky, 3, 0, 6.283); g.fill();
    g.font = draw.font(10, 800); g.fillStyle = "#1f2937"; g.textAlign = "center";
    g.fillText(`${Math.round(p.power * 100)} %  ·  ${Math.round(p.T)} °C`, x - 2, ky + 4);
}

// ── fon: otaq, rəflər, ştativ, lavabo, sınaq şüşəsi ştativi, alət qabı, lövhə ───
export function drawRoom(g, stage, kit) {
    const {draw} = kit;
    draw.room(g, stage.W, stage.H, {benchY: BENCH, shelf: false, window: false, tint: "#e8eff3"});
    for (const s of SHELVES) draw.shelfBoard(g, s.x, s.y, s.w);
    // lavabo
    const sx = SINK.x;
    g.fillStyle = "#94a3b8"; g.fillRect(sx + 34, BENCH - 120, 8, 112);
    g.strokeStyle = "#94a3b8"; g.lineWidth = 8; g.lineCap = "round";
    g.beginPath(); g.moveTo(sx + 38, BENCH - 116); g.quadraticCurveTo(sx + 38, BENCH - 140, sx + 10, BENCH - 140); g.lineTo(sx + 2, BENCH - 128); g.stroke();
    g.fillStyle = "#475569"; g.beginPath(); g.ellipse(sx, BENCH + 8, SINK.w / 2, 11, 0, 0, 6.283); g.fill();
    g.fillStyle = "#1e293b"; g.beginPath(); g.ellipse(sx, BENCH + 9, SINK.w / 2 - 8, 7, 0, 0, 6.283); g.fill();
    g.fillStyle = "#64748b"; g.beginPath(); g.arc(sx, BENCH + 10, 3, 0, 6.283); g.fill();
    draw.tag(g, "Lavabo", sx, BENCH + 38, {size: 11, bg: "rgba(15,23,42,.55)", color: "#e2e8f0", border: "rgba(255,255,255,.1)"});
    // ştativ (üçayaq + tor)
    draw.tripod(g, TRIPOD.x, BENCH, TRIPOD.w, TRIPOD.h);
    // sınaq şüşəsi ştativinin arxası
    g.fillStyle = "#a47148"; draw.roundRect(g, RACK.x - RACK.w / 2, BENCH - 64, RACK.w, 8, 3); g.fill();
    g.fillRect(RACK.x - RACK.w / 2 + 4, BENCH - 60, 6, 60); g.fillRect(RACK.x + RACK.w / 2 - 10, BENCH - 60, 6, 60);
    // alət stəkanı
    g.fillStyle = "rgba(203,213,225,.65)"; draw.roundRect(g, 1018, BENCH - 70, 58, 70, 6); g.fill();
    g.strokeStyle = "rgba(71,85,105,.6)"; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = "#cbd5e1"; g.beginPath(); g.ellipse(1130, BENCH - 3, 34, 6, 0, 0, 6.283); g.fill();
    g.strokeStyle = "#94a3b8"; g.stroke();
}

export function drawRackFront(g, kit) {
    const {draw} = kit;
    g.fillStyle = "#b07d52"; draw.roundRect(g, RACK.x - RACK.w / 2 - 4, BENCH - 30, RACK.w + 8, 14, 3); g.fill();
    g.fillStyle = "#8b5e3c"; g.fillRect(RACK.x - RACK.w / 2 - 4, BENCH - 6, RACK.w + 8, 6);
    g.fillStyle = "rgba(255,255,255,.15)"; g.fillRect(RACK.x - RACK.w / 2 - 2, BENCH - 29, RACK.w + 4, 2);
    g.font = draw.font(10, 800); g.fillStyle = "#f8fafc"; g.textAlign = "center";
    g.fillText("1", RACK.x - 23, BENCH - 19); g.fillText("2", RACK.x + 23, BENCH - 19);
    g.font = draw.font(12, 700); g.fillStyle = "#e2e8f0"; g.fillText("Sınaq şüşələri", RACK.x, BENCH + 20);
}

export function drawPuddles(g, puddles, t, kit, layer) {
    const {fx} = kit;
    for (const p of puddles) {
        if (layer !== "foam" && p.liq > 0.2) {
            g.fillStyle = fx.rgba(p.color, 0.45);
            g.beginPath(); g.ellipse(p.x, BENCH + 10, Math.min(170, 12 + Math.sqrt(p.liq) * 9), 6, 0, 0, 6.283); g.fill();
            g.fillStyle = "rgba(255,255,255,.25)";
            g.beginPath(); g.ellipse(p.x - 6, BENCH + 8, Math.min(120, 6 + Math.sqrt(p.liq) * 5), 2, 0, 0, 6.283); g.fill();
        }
        if (layer === "foam" && p.foam > 1) {
            const H = Math.min(70, Math.sqrt(p.foam) * 2.2), W = Math.min(150, 20 + Math.sqrt(p.foam) * 3.5);
            const c = fx.mix("#ffffff", p.color, 0.28);
            g.fillStyle = c;
            g.beginPath(); g.moveTo(p.x - W, BENCH + 12);
            for (let i = 0; i <= 18; i++) {
                const k = i / 18, x = p.x - W + 2 * W * k;
                const y = BENCH + 12 - H * Math.pow(Math.sin(k * Math.PI), 0.6) - Math.sin(i * 2.1 + t * 1.5) * 2.5;
                g.lineTo(x, y);
            }
            g.lineTo(p.x + W, BENCH + 12); g.closePath(); g.fill();
            g.strokeStyle = "rgba(90,90,90,.14)"; g.lineWidth = 1;
            for (let i = 0; i < 16; i++) {
                const k = (Math.sin(i * 12.9898) * 0.5 + 0.5), x = p.x - W * 0.85 + 1.7 * W * k;
                const y = BENCH + 10 - Math.abs(Math.cos(i * 1.7)) * H * 0.8 * Math.sin(k * Math.PI);
                g.beginPath(); g.arc(x, y, 2 + (i % 4), 0, 6.283); g.stroke();
            }
        }
    }
}

// ── reaksiya lövhəsi ─────────────────────────────────────────────────────
export function drawBoard(g, info, t, kit) {
    const {draw} = kit, B = BOARD;
    g.fillStyle = "#94a3b8"; draw.roundRect(g, B.x - 6, B.y - 6, B.w + 12, B.h + 12, 10); g.fill();
    g.fillStyle = "#fbfdff"; draw.roundRect(g, B.x, B.y, B.w, B.h, 6); g.fill();
    g.textAlign = "left";
    g.font = draw.font(14, 800); g.fillStyle = "#0f172a";
    g.fillText(info.title, B.x + 14, B.y + 24);
    g.font = draw.font(11.5, 650); g.fillStyle = "#475569";
    g.fillText(info.sub, B.x + 14, B.y + 42);
    let y = B.y + 66;
    for (const ln of info.lines) {
        const size = fitFont(g, ln.text, B.w - 44, 13.5, 9, draw);
        g.fillStyle = ln.active ? `rgba(22,163,74,${0.6 + 0.4 * Math.sin(t * 6)})` : "#cbd5e1";
        g.beginPath(); g.arc(B.x + 18, y - 4, 4.5, 0, 6.283); g.fill();
        g.font = draw.font(size, 750); g.fillStyle = ln.active ? "#0f172a" : "#64748b";
        g.fillText(ln.text, B.x + 30, y);
        if (ln.note) { g.font = draw.font(10.5, 650); g.fillStyle = "#64748b"; g.fillText(ln.note, B.x + 30, y + 15); y += 15; }
        y += 24;
        if (y > B.y + B.h - 48) break;
    }
    if (!info.lines.length && info.empty) {
        g.font = draw.font(13, 700); g.fillStyle = info.emptyWarn ? "#b45309" : "#64748b";
        g.fillText(info.empty, B.x + 14, y);
    }
    let x = B.x + 12;
    const oy = B.y + B.h - 20;
    for (const ob of info.obs) {
        g.font = draw.font(11, 750);
        const wdt = g.measureText(ob.text).width + 18;
        if (x + wdt > B.x + B.w - 8) break;
        draw.tag(g, ob.text, x, oy, {size: 11, align: "left", bg: ob.bg, color: ob.color || "#fff", border: "rgba(0,0,0,0)"});
        x += wdt + 6;
    }
}
function fitFont(g, text, maxW, size, min, draw) {
    let s = size;
    while (s > min) { g.font = draw.font(s, 750); if (g.measureText(text).width <= maxW) break; s -= 0.5; }
    return s;
}

// ── alətlər ──────────────────────────────────────────────────────────────
export function drawThermo(g, x, y, len, angle, T, kit, showTag = true) {
    const {draw, fx} = kit;
    g.save(); g.translate(x, y); g.rotate(angle);
    g.fillStyle = "rgba(248,250,252,.95)"; draw.roundRect(g, -4, -len, 8, len, 4); g.fill();
    g.strokeStyle = "rgba(100,116,139,.9)"; g.lineWidth = 1.2; g.stroke();
    const k = fx.clamp((T + 10) / 120, 0, 1);
    g.fillStyle = "#dc2626"; g.beginPath(); g.arc(0, -4, 5, 0, 6.283); g.fill();
    g.fillRect(-1.6, -4 - (len - 14) * k, 3.2, (len - 14) * k);
    g.strokeStyle = "rgba(51,65,85,.6)"; g.lineWidth = 0.8;
    for (let i = 1; i < 12; i++) { const yy = -4 - (len - 14) * (i / 12); g.beginPath(); g.moveTo(2, yy); g.lineTo(i % 2 ? 4 : 5.5, yy); g.stroke(); }
    g.restore();
    if (showTag) {
        const tx = x + Math.sin(angle) * len, ty = y - Math.cos(angle) * len;
        draw.tag(g, `${T.toFixed(1).replace(".", ",")} °C`, tx + 6, ty - 12, {size: 11, align: "left", bg: "#0f172a", color: "#f8fafc"});
    }
}

export function drawRod(g, x, y, len, angle) {
    g.save(); g.translate(x, y); g.rotate(angle);
    g.fillStyle = "rgba(226,240,248,.9)"; g.fillRect(-2.5, -len, 5, len);
    g.strokeStyle = "rgba(100,130,150,.8)"; g.lineWidth = 1; g.strokeRect(-2.5, -len, 5, len);
    g.fillStyle = "rgba(255,255,255,.9)"; g.fillRect(-1.5, -len + 4, 1.2, len - 8);
    g.restore();
}

export function drawLooseStopper(g, x, y, kit) {
    const {draw} = kit;
    draw.shadow(g, x, y + 1, 34, 0.2);
    g.fillStyle = "#8f3b2c";
    g.beginPath(); g.moveTo(x - 14, y - 18); g.lineTo(x + 14, y - 18); g.lineTo(x + 10, y); g.lineTo(x - 10, y); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x - 12, y - 17, 24, 3);
    g.fillStyle = "#e2e8f0"; g.beginPath(); g.arc(x, y - 34, 11, 0, 6.283); g.fill();
    g.strokeStyle = "#334155"; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = "#64748b"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y - 23); g.lineTo(x, y - 18); g.stroke();
    g.strokeStyle = "#b91c1c"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y - 34); g.lineTo(x - 6, y - 30); g.stroke();
}
