// İşığın sınması · rəsm: optik masa (deşikli lövhə, xətkeş), rəf, şüşə cisimlər, lazer qutusu,
// transportir, işıqlanan cisim (ox) və onun xəyalı, şüalar (əlavə qarışdırma — ağ işıq cəmlənir).
import {geom, matOf, isLens, TYPES, PX_PER_CM} from "./optics_trace.js";

export const TABLE_H = 596;
export const TRAY_Y = 604;
export const SLOTS = ["rect", "semi", "prism", "convex", "concave", "mirror", "prot", "obj"];
export const SLOT_W = 150;
export const slotX = i => SLOT_W / 2 + i * SLOT_W;
const TAU = Math.PI * 2;

export function createDraw(kit) {
    const {draw, fx} = kit;
    let bgCache = null;

    function background(g, W, H) {
        if (!bgCache) bgCache = renderBackground(W, H);
        g.drawImage(bgCache, 0, 0, W, H);
    }

    function renderBackground(W, H) {
        const c = document.createElement("canvas");
        c.width = W * 2; c.height = H * 2;
        const g = c.getContext("2d");
        g.scale(2, 2);
        const top = g.createLinearGradient(0, 0, 0, TABLE_H);
        top.addColorStop(0, "#1f2b3a"); top.addColorStop(1, "#141b25");
        g.fillStyle = top; g.fillRect(0, 0, W, TABLE_H);
        g.strokeStyle = "rgba(148,163,184,.055)"; g.lineWidth = 1;
        for (let x = 50; x < W; x += 50) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, TABLE_H); g.stroke(); }
        for (let y = 50; y < TABLE_H; y += 50) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
        for (let x = 25; x < W; x += 50) {
            for (let y = 25; y < TABLE_H; y += 50) {
                g.fillStyle = "rgba(0,0,0,.42)"; g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill();
                g.strokeStyle = "rgba(255,255,255,.06)"; g.beginPath(); g.arc(x, y + 0.6, 3.6, 0.2, Math.PI - 0.2); g.stroke();
            }
        }
        // xətkeş (yuxarı və sol kənar), 1 sm = 10 px
        g.fillStyle = "rgba(226,232,240,.07)"; g.fillRect(0, 0, W, 18); g.fillRect(0, 0, 18, TABLE_H);
        g.strokeStyle = "rgba(203,213,225,.45)"; g.fillStyle = "rgba(203,213,225,.6)"; g.font = draw.font(9, 700); g.textAlign = "center";
        for (let x = 0; x <= W; x += PX_PER_CM) {
            const big = x % 100 === 0, mid = x % 50 === 0;
            g.beginPath(); g.moveTo(x, 0); g.lineTo(x, big ? 12 : mid ? 8 : 4); g.stroke();
            if (big && x > 0 && x < W) g.fillText(String(x / PX_PER_CM), x, 16 + 0.5);
        }
        g.textAlign = "left";
        for (let y = 0; y <= TABLE_H; y += PX_PER_CM) {
            const big = y % 100 === 0, mid = y % 50 === 0;
            g.beginPath(); g.moveTo(0, y); g.lineTo(big ? 12 : mid ? 8 : 4, y); g.stroke();
            if (big && y > 0) g.fillText(String(y / PX_PER_CM), 2, y - 3);
        }
        const vig = g.createRadialGradient(W / 2, TABLE_H / 2, 200, W / 2, TABLE_H / 2, 760);
        vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, "rgba(0,0,0,.38)");
        g.fillStyle = vig; g.fillRect(0, 0, W, TABLE_H);
        // rəf
        const tray = g.createLinearGradient(0, TABLE_H, 0, H);
        tray.addColorStop(0, "#3a4552"); tray.addColorStop(0.12, "#2c3540"); tray.addColorStop(1, "#1b222b");
        g.fillStyle = tray; g.fillRect(0, TABLE_H, W, H - TABLE_H);
        g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(0, TABLE_H, W, 2);
        g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, TABLE_H + 2, W, 3);
        SLOTS.forEach((_, i) => {
            const x = slotX(i);
            g.fillStyle = "rgba(0,0,0,.22)"; draw.roundRect(g, x - 66, TRAY_Y + 8, 132, 84, 12); g.fill();
            g.strokeStyle = "rgba(255,255,255,.06)"; g.lineWidth = 1; g.stroke();
        });
        return c;
    }

    function trayLabels(g, st) {
        g.font = draw.font(11, 700); g.textAlign = "center";
        SLOTS.forEach((k, i) => {
            const name = k === "prot" ? "Transportir" : k === "obj" ? "Cisim (ox)" : TYPES[k].short;
            g.fillStyle = "rgba(226,232,240,.78)";
            g.fillText(name, slotX(i), TRAY_Y + 108);
        });
        if (st.dragOverTray) {
            g.save(); g.setLineDash([8, 7]); g.strokeStyle = "rgba(96,165,250,.9)"; g.lineWidth = 2;
            g.fillStyle = "rgba(59,130,246,.12)"; draw.roundRect(g, 6, TRAY_Y - 2, 1188, 114, 14); g.fill(); g.stroke();
            g.restore();
            draw.tag(g, "Buraxın — rəfə qayıdır", 600, TRAY_Y - 16, {bg: "#1d4ed8", color: "#fff", size: 12, border: "transparent"});
        }
    }

    function trayIcons(g, st) {
        SLOTS.forEach((k, i) => {
            const x = slotX(i), y = TRAY_Y + 52;
            g.save(); g.translate(x, y);
            if (k === "prot") { g.globalAlpha = st.prot.placed ? 0.22 : 1; g.scale(0.36, 0.36); protractorBody(g, 0); }
            else if (k === "obj") { g.globalAlpha = st.obj.placed ? 0.22 : 1; objectGlyph(g, 0, 26, 50, "#fbbf24", 1); }
            else {
                const el = {type: k, R: 180, mat: k === "prism" ? "flint" : "glass", x: 0, y: 0, rot: k === "mirror" ? Math.PI / 2 : 0};
                const gm = geom(el);
                const bw = gm.box[2] - gm.box[0], bh = gm.box[3] - gm.box[1];
                const s = k === "mirror" ? 100 / bh : Math.min(104 / bw, 66 / bh);
                g.rotate(el.rot); g.scale(s, s);
                g.translate(-(gm.box[0] + gm.box[2]) / 2, -(gm.box[1] + gm.box[3]) / 2);
                body(g, el, gm, {icon: true});
            }
            g.restore();
        });
    }

    // ── şüşə cisimlər ────────────────────────────────────────────────────
    function body(g, el, gm, {selected, hovered, icon} = {}) {
        if (gm.mirror) return mirrorBody(g, gm, {selected, hovered});
        const m = matOf(el.mat), tint = m.tint;
        const a = el.mat === "air" ? 0.05 : el.mat === "diamond" ? 0.2 : 0.22;
        const [x0, y0, x1, y1] = gm.box;
        const fill = g.createLinearGradient(x0, y0, x1, y1);
        fill.addColorStop(0, fx.rgba(tint, a + 0.1)); fill.addColorStop(0.5, fx.rgba(tint, a * 0.55)); fill.addColorStop(1, fx.rgba(tint, a + 0.05));
        g.fillStyle = fill; g.fill(gm.p2);
        g.save(); g.clip(gm.p2);
        g.strokeStyle = fx.rgba("#ffffff", 0.22); g.lineWidth = 10;
        g.beginPath(); g.moveTo(x0 + 6, y1 - 14); g.lineTo(x0 + (x1 - x0) * 0.35, y0 + 6); g.stroke();
        g.lineWidth = 4; g.strokeStyle = fx.rgba("#ffffff", 0.12);
        g.beginPath(); g.moveTo(x0 + (x1 - x0) * 0.25, y1 - 6); g.lineTo(x0 + (x1 - x0) * 0.55, y0 + 4); g.stroke();
        if (el.mat === "diamond") {
            g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = 1;
            for (let k = -6; k <= 6; k++) { g.beginPath(); g.moveTo(x0 + k * 40, y0); g.lineTo(x0 + k * 40 + 160, y1); g.stroke(); }
        }
        g.restore();
        g.lineJoin = "round";
        if (!icon) { g.strokeStyle = fx.rgba(tint, 0.35); g.lineWidth = 6; g.stroke(gm.p2); }
        g.strokeStyle = el.mat === "air" ? "rgba(226,232,240,.55)" : fx.mix(tint, "#ffffff", 0.55);
        if (el.mat === "air") g.setLineDash([6, 5]);
        g.lineWidth = icon ? 3 : 1.6; g.stroke(gm.p2); g.setLineDash([]);
        if (selected || hovered) {
            g.save(); g.setLineDash([6, 6]); g.strokeStyle = selected ? "rgba(96,165,250,.95)" : "rgba(96,165,250,.5)"; g.lineWidth = 2;
            g.strokeRect(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 20); g.restore();
        }
        if (isLens(el.type) && !icon) {
            g.strokeStyle = "rgba(226,232,240,.18)"; g.setLineDash([2, 5]); g.lineWidth = 1;
            g.beginPath(); g.moveTo(0, y0 - 8); g.lineTo(0, y1 + 8); g.stroke(); g.setLineDash([]);
        }
    }

    function mirrorBody(g, gm, {selected, hovered}) {
        const L = gm.L;
        g.fillStyle = "#3b4350"; g.fillRect(0, -L, 6, 2 * L);
        g.strokeStyle = "rgba(15,23,42,.8)"; g.lineWidth = 1.2;
        for (let y = -L + 6; y < L; y += 10) { g.beginPath(); g.moveTo(1, y); g.lineTo(6, y - 5); g.stroke(); }
        const s = g.createLinearGradient(-5, 0, 1, 0);
        s.addColorStop(0, "#f8fafc"); s.addColorStop(0.5, "#cbd5e1"); s.addColorStop(1, "#94a3b8");
        g.fillStyle = s; g.fillRect(-5, -L, 6, 2 * L);
        g.fillStyle = "rgba(255,255,255,.9)"; g.fillRect(-5, -L, 1.4, 2 * L);
        if (selected || hovered) {
            g.save(); g.setLineDash([6, 6]); g.strokeStyle = selected ? "rgba(96,165,250,.95)" : "rgba(96,165,250,.5)"; g.lineWidth = 2;
            g.strokeRect(-16, -L - 10, 32, 2 * L + 20); g.restore();
        }
    }

    function element(g, el, opts) {
        const gm = geom(el);
        g.save(); g.translate(el.x, el.y); g.rotate(el.rot);
        if (opts.lifted) { g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 24; g.shadowOffsetY = 10; }
        body(g, el, gm, opts);
        g.restore();
    }

    /** Fırlatma dəstəyi (dairəvi ox işarəli düymə). */
    function handle(g, cx, cy, hx, hy, active) {
        g.strokeStyle = active ? "rgba(96,165,250,.95)" : "rgba(148,163,184,.65)"; g.lineWidth = 2;
        g.setLineDash([3, 4]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(hx, hy); g.stroke(); g.setLineDash([]);
        g.fillStyle = active ? "#2563eb" : "#334155"; g.beginPath(); g.arc(hx, hy, 11, 0, TAU); g.fill();
        g.strokeStyle = "#e2e8f0"; g.lineWidth = 1.8; g.beginPath(); g.arc(hx, hy, 5.5, -2.4, 1.6); g.stroke();
        const ax = hx + Math.cos(1.6) * 5.5, ay = hy + Math.sin(1.6) * 5.5;
        g.fillStyle = "#e2e8f0"; g.beginPath(); g.moveTo(ax + 3.4, ay - 1); g.lineTo(ax - 2.4, ay + 2.6); g.lineTo(ax - 1.2, ay - 3.4); g.closePath(); g.fill();
    }

    // ── lazer qutusu ────────────────────────────────────────────────────
    function laser(g, L, {color, on, hovered, white, bundle}) {
        g.save(); g.translate(L.x, L.y); g.rotate(L.rot);
        g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 16; g.shadowOffsetY = 6;
        const bodyG = g.createLinearGradient(0, -28, 0, 28);
        bodyG.addColorStop(0, "#4b5563"); bodyG.addColorStop(0.45, "#1f2937"); bodyG.addColorStop(1, "#111827");
        g.fillStyle = bodyG; draw.roundRect(g, -72, -28, 128, 56, 9); g.fill();
        g.shadowColor = "transparent";
        g.strokeStyle = hovered ? "rgba(96,165,250,.8)" : "rgba(255,255,255,.12)"; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = "#0b1220"; draw.roundRect(g, 54, -22, 16, 44, 4); g.fill();
        g.fillStyle = "#94a3b8"; g.fillRect(66, bundle ? -22 : -4, 4, bundle ? 44 : 8);
        if (on) {
            const glow = g.createRadialGradient(70, 0, 0, 70, 0, 22);
            glow.addColorStop(0, fx.rgba(color, 0.9)); glow.addColorStop(1, fx.rgba(color, 0));
            g.fillStyle = glow; g.beginPath(); g.arc(70, 0, 22, 0, TAU); g.fill();
        }
        // spektr zolağı / rəng zolağı
        if (white) {
            const sp = g.createLinearGradient(-60, 0, 40, 0);
            ["#7c3aed", "#2563eb", "#06b6d4", "#22c55e", "#eab308", "#f97316", "#dc2626"].forEach((c, i) => sp.addColorStop(i / 6, c));
            g.fillStyle = sp;
        } else g.fillStyle = color;
        g.fillRect(-60, 15, 100, 4);
        g.font = draw.font(12, 800); g.fillStyle = "#e5e7eb"; g.textAlign = "left";
        g.fillText(white ? "AĞ İŞIQ" : "LAZER", -26, 4);
        // güc düyməsi
        g.fillStyle = on ? "#16a34a" : "#7f1d1d"; g.beginPath(); g.arc(-48, 0, 10, 0, TAU); g.fill();
        g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 2;
        g.beginPath(); g.arc(-48, 0, 5, -1.1, 4.25); g.stroke(); g.beginPath(); g.moveTo(-48, -7); g.lineTo(-48, -1.5); g.stroke();
        g.restore();
    }

    // ── şüalar ───────────────────────────────────────────────────────────
    function rays(g, res, {white, showReflect}) {
        g.save();
        g.globalCompositeOperation = "lighter";
        g.lineCap = "round";
        const k = white ? 0.26 : 1;
        for (const s of res.segs) {
            if ((!showReflect && s.I < 0.25) || (s.tag === 1 && s.I < 0.1)) continue;
            const col = s.color || fx.wavelengthToHex(s.nm);
            const a = Math.min(1, 0.03 + Math.pow(s.I, 0.75)) * k;
            g.strokeStyle = fx.rgba(col, a * a * 0.2); g.lineWidth = 8;
            g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(s.x2, s.y2); g.stroke();
            g.strokeStyle = fx.rgba(col, a); g.lineWidth = s.I > 0.3 ? 2.2 : 1.5;
            g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(s.x2, s.y2); g.stroke();
        }
        for (const p of res.spots) {
            if (p.I < 0.06) continue;
            const col = p.color || fx.wavelengthToHex(p.nm);
            const r = 5 + 9 * p.I;
            const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
            gr.addColorStop(0, fx.rgba(col, 0.55 * p.I * k)); gr.addColorStop(1, fx.rgba(col, 0));
            g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
        }
        g.restore();
    }

    function dashedBack(g, lines, color) {
        g.save(); g.setLineDash([5, 6]); g.strokeStyle = fx.rgba(color, 0.55); g.lineWidth = 1.4;
        for (const [x1, y1, x2, y2] of lines) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
        g.restore();
    }

    // ── transportir ──────────────────────────────────────────────────────
    function protractorBody(g, R = 96, active) {
        R = R || 96;
        g.fillStyle = "rgba(219,234,254,.10)"; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.arc(0, 0, R - 26, 0, TAU, true); g.fill("evenodd");
        g.fillStyle = "rgba(219,234,254,.035)"; g.beginPath(); g.arc(0, 0, R - 26, 0, TAU); g.fill();
        g.strokeStyle = active ? "rgba(147,197,253,.95)" : "rgba(226,232,240,.75)"; g.lineWidth = 1.6;
        g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
        g.strokeStyle = "rgba(226,232,240,.35)"; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, R - 26, 0, TAU); g.stroke();
        g.strokeStyle = "rgba(226,232,240,.7)";
        for (let d = 0; d < 360; d += 2) {
            const a = d * Math.PI / 180, len = d % 30 === 0 ? 13 : d % 10 === 0 ? 9 : 4;
            g.lineWidth = d % 10 === 0 ? 1.3 : 0.8;
            g.beginPath(); g.moveTo(Math.cos(a) * R, Math.sin(a) * R); g.lineTo(Math.cos(a) * (R - len), Math.sin(a) * (R - len)); g.stroke();
        }
        g.font = draw.font(9, 800); g.fillStyle = "rgba(226,232,240,.85)"; g.textAlign = "center"; g.textBaseline = "middle";
        for (let d = 0; d < 360; d += 30) {
            const a = d * Math.PI / 180, v = Math.min(d % 180, 180 - (d % 180));
            g.fillText(String(v), Math.cos(a) * (R - 20), Math.sin(a) * (R - 20));
        }
        g.textBaseline = "alphabetic";
        g.strokeStyle = "rgba(226,232,240,.8)"; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(-8, 0); g.lineTo(8, 0); g.moveTo(0, -8); g.lineTo(0, 8); g.stroke();
        g.beginPath(); g.arc(0, 0, 3, 0, TAU); g.stroke();
    }

    function protractor(g, P, ev, {hovered, labels, fmt}) {
        g.save(); g.translate(P.x, P.y);
        g.save(); g.rotate(P.rot); protractorBody(g, 96, hovered || !!ev); g.restore();
        if (ev) {
            const N = Math.atan2(ev.ny, ev.nx);
            g.save(); g.setLineDash([6, 5]); g.strokeStyle = "rgba(250,250,250,.75)"; g.lineWidth = 1.3;
            g.beginPath(); g.moveTo(Math.cos(N) * 120, Math.sin(N) * 120); g.lineTo(-Math.cos(N) * 120, -Math.sin(N) * 120); g.stroke(); g.restore();
            if (labels) {
                const inA = Math.atan2(-ev.dy, -ev.dx);
                arc(g, N, inA, 44, "#fde047", `i = ${fmt(ev.i * 180 / Math.PI, 1)}°`);
                if (ev.mirror || ev.tir) {
                    const oA = Math.atan2(ev.ody, ev.odx);
                    arc(g, N, oA, 60, "#f9a8d4", ev.tir ? "tam daxili qayıdış" : `i′ = ${fmt(ev.r * 180 / Math.PI, 1)}°`);
                } else if (ev.r != null) {
                    const oA = Math.atan2(ev.ody, ev.odx);
                    arc(g, N + Math.PI, oA, 58, "#67e8f9", `r = ${fmt(ev.r * 180 / Math.PI, 1)}°`);
                }
            }
        }
        g.restore();
    }

    function arc(g, a0, a1, r, color, text) {
        let d = a1 - a0;
        while (d > Math.PI) d -= TAU;
        while (d < -Math.PI) d += TAU;
        g.strokeStyle = color; g.lineWidth = 2.4;
        g.beginPath(); g.arc(0, 0, r, a0, a0 + d, d < 0); g.stroke();
        const m = a0 + d / 2, tx = Math.cos(m) * (r + 34), ty = Math.sin(m) * (r + 34);
        draw.tag(g, text, tx, ty, {bg: "rgba(15,23,42,.86)", color, size: 11, border: fx.rgba(color, 0.5)});
    }

    // ── cisim (ox) və xəyal ───────────────────────────────────────────────
    function objectGlyph(g, x, y, h, color, alpha = 1, dashed) {
        g.save(); g.globalAlpha *= alpha;
        g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 4; g.lineCap = "round";
        if (dashed) g.setLineDash([6, 5]);
        const dir = Math.sign(h) || 1, tipY = y - h;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, tipY + dir * 12); g.stroke();
        g.setLineDash([]);
        g.beginPath(); g.moveTo(x, tipY); g.lineTo(x - 9, tipY + dir * 16); g.lineTo(x + 9, tipY + dir * 16); g.closePath();
        if (dashed) { g.lineWidth = 2; g.stroke(); } else g.fill();
        g.restore();
    }

    function objectArrow(g, o, {hovered}) {
        const glow = g.createRadialGradient(o.x, o.y - o.h / 2, 0, o.x, o.y - o.h / 2, o.h);
        glow.addColorStop(0, "rgba(251,191,36,.28)"); glow.addColorStop(1, "rgba(251,191,36,0)");
        g.fillStyle = glow; g.beginPath(); g.arc(o.x, o.y - o.h / 2, o.h, 0, TAU); g.fill();
        g.fillStyle = "#1f2937"; draw.roundRect(g, o.x - 16, o.y - 4, 32, 10, 4); g.fill();
        objectGlyph(g, o.x, o.y, o.h, "#fbbf24");
        if (hovered) {
            draw.grabHalo(g, o.x, o.y - o.h, 14, false);
            draw.tag(g, `h = ${kit.fmt(o.h / PX_PER_CM, 1)} sm`, o.x + 44, o.y - o.h / 2, {size: 11, bg: "rgba(15,23,42,.85)", color: "#fde68a"});
        }
    }

    function image(g, img, {labels}) {
        const {tip, base, real} = img;
        const h = Math.hypot(tip.x - base.x, tip.y - base.y);
        if (h < 2 || h > 900) return;
        const ang = Math.atan2(tip.y - base.y, tip.x - base.x);
        g.save(); g.translate(base.x, base.y); g.rotate(ang + Math.PI / 2);
        objectGlyph(g, 0, 0, h, real ? "#fb923c" : "#fdba74", real ? 0.95 : 0.8, !real);
        g.restore();
        if (labels) draw.tag(g, real ? "Həqiqi xəyal" : "Xəyali xəyal", base.x, Math.max(base.y, tip.y) + 22, {size: 11, bg: "rgba(15,23,42,.85)", color: real ? "#fdba74" : "#fed7aa"});
    }

    function focalMarks(g, lens, F) {
        if (!Number.isFinite(F)) return;
        const c = Math.cos(lens.rot), s = Math.sin(lens.rot);
        g.save();
        g.strokeStyle = "rgba(148,163,184,.35)"; g.setLineDash([10, 8]); g.lineWidth = 1;
        g.beginPath(); g.moveTo(lens.x - c * 1400, lens.y - s * 1400); g.lineTo(lens.x + c * 1400, lens.y + s * 1400); g.stroke();
        g.setLineDash([]);
        const f = Math.abs(F);
        [[-1, "F"], [1, "F′"], [-2, "2F"], [2, "2F′"]].forEach(([k, lab]) => {
            const x = lens.x + c * f * k, y = lens.y + s * f * k;
            const main = Math.abs(k) === 1;
            g.fillStyle = main ? "#f472b6" : "rgba(244,114,182,.6)";
            g.beginPath(); g.arc(x, y, main ? 4.5 : 3, 0, TAU); g.fill();
            draw.tag(g, lab, x - s * 18, y + c * 18, {size: main ? 11 : 9, bg: "rgba(15,23,42,.8)", color: main ? "#f9a8d4" : "rgba(249,168,212,.8)", border: "rgba(244,114,182,.35)"});
        });
        g.restore();
    }

    return {background, trayLabels, trayIcons, element, handle, laser, rays, dashedBack, protractor, objectArrow, image, focalMarks};
}
