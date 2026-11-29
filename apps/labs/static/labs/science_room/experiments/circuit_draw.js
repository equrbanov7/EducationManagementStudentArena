// Elektrik dövrəsi — rəsm funksiyaları (yuxarıdan görünüş): masa, montaj lövhəsi, rəf,
// batareya, rezistor (rəng zolaqları), lampa (közərmə + işıq halosu), açar, ampermetr,
// məftil, düyün vintləri, elektron axını, multimetr (voltmetr) və zondlar.
// Komponentlər yerli koordinatda çəkilir: a ucu (0,0), b ucu (L,0); yazılar həmişə düz qalır.
import {BOARD, GRID, TRAY, bands, bulbSpec} from "./circuit_model.js";

export function createDraw(kit) {
    const {draw, fx, fmt} = kit;
    const {roundRect, font} = draw;
    const TAU = Math.PI * 2;

    function background(g, W, H) {
        const desk = g.createLinearGradient(0, 0, W, H);
        desk.addColorStop(0, "#d9c1a0"); desk.addColorStop(1, "#c4a47e");
        g.fillStyle = desk; g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(120,84,50,.10)"; g.lineWidth = 2;
        for (let y = 8; y < H; y += 23) {
            g.beginPath(); g.moveTo(0, y);
            for (let x = 0; x <= W; x += 60) g.lineTo(x, y + Math.sin(x * 0.011 + y * 0.7) * 3);
            g.stroke();
        }
        // lövhə
        const {x, y, w, h} = BOARD;
        g.fillStyle = "rgba(40,25,10,.28)"; roundRect(g, x + 5, y + 8, w, h, 18); g.fill();
        const bg = g.createLinearGradient(0, y, 0, y + h);
        bg.addColorStop(0, "#1f3048"); bg.addColorStop(1, "#142236");
        g.fillStyle = bg; roundRect(g, x, y, w, h, 18); g.fill();
        g.strokeStyle = "rgba(148,180,220,.18)"; g.lineWidth = 2; roundRect(g, x + 6, y + 6, w - 12, h - 12, 13); g.stroke();
        for (const [sx, sy] of [[x + 18, y + 18], [x + w - 18, y + 18], [x + 18, y + h - 18], [x + w - 18, y + h - 18]]) {
            g.fillStyle = "#8a9bb0"; g.beginPath(); g.arc(sx, sy, 5, 0, TAU); g.fill();
            g.strokeStyle = "#3b4a5e"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx - 3, sy); g.lineTo(sx + 3, sy); g.stroke();
        }
        g.fillStyle = "#3f5675";
        for (let i = 0; i < GRID.cols; i++) for (let j = 0; j < GRID.rows; j++) {
            g.beginPath(); g.arc(GRID.x0 + i * GRID.step, GRID.y0 + j * GRID.step, 2.4, 0, TAU); g.fill();
        }
        g.font = font(11, 700); g.fillStyle = "rgba(160,190,225,.35)"; g.textAlign = "right";
        g.fillText("MONTAJ LÖVHƏSİ · 60 mm addım", x + w - 34, y + h - 12);
    }

    function tray(g, items, {hover, trash}) {
        const {x, y, w, h} = TRAY;
        g.fillStyle = "rgba(40,25,10,.25)"; roundRect(g, x + 4, y + 7, w, h, 16); g.fill();
        g.fillStyle = trash ? "#fde8e8" : "#f8fafc"; roundRect(g, x, y, w, h, 16); g.fill();
        g.strokeStyle = trash ? "#ef4444" : "rgba(15,23,42,.12)"; g.lineWidth = trash ? 2.5 : 1; g.stroke();
        g.textAlign = "left"; g.fillStyle = "#0f172a"; g.font = font(15, 800);
        g.fillText("Avadanlıq", x + 16, y + 28);
        g.font = font(11, 600); g.fillStyle = "#64748b";
        g.fillText("Lövhəyə sürükləyin", x + 16, y + 45);
        for (const it of items) {
            const top = it.home.y - 86;
            g.fillStyle = hover === it ? "#e0ecff" : "#ffffff";
            roundRect(g, x + 10, top, w - 20, 82, 12); g.fill();
            g.strokeStyle = hover === it ? "rgba(37,99,235,.45)" : "rgba(15,23,42,.08)"; g.lineWidth = 1; g.stroke();
            g.font = font(12, 750); g.fillStyle = "#334155"; g.textAlign = "center";
            g.fillText(it.label, x + w / 2, top + 74);
        }
        if (trash) {
            g.fillStyle = "rgba(239,68,68,.10)"; roundRect(g, x, y, w, h, 16); g.fill();
            draw.tag(g, "Silmək üçün buraxın", x + w / 2, y + h / 2, {bg: "#dc2626", color: "#fff", size: 14});
        }
    }

    // ── yerli koordinat köməkçiləri ─────────────────────────────────────
    function frame(pa, pb) {
        const dx = pb.x - pa.x, dy = pb.y - pa.y, L = Math.hypot(dx, dy) || 1;
        const c = dx / L, s = dy / L;
        return {L, c, s, ang: Math.atan2(dy, dx), at: (lx, ly) => ({x: pa.x + lx * c - ly * s, y: pa.y + lx * s + ly * c})};
    }
    function leads(g, L, from = 0, to = L) {
        g.lineCap = "round";
        g.strokeStyle = "#8a5a1c"; g.lineWidth = 6; g.beginPath(); g.moveTo(from, 0); g.lineTo(to, 0); g.stroke();
        g.strokeStyle = "#e9b866"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(from, -0.6); g.lineTo(to, -0.6); g.stroke();
    }
    function upright(g, f, lx, ly, text, opts) { const p = f.at(lx, ly); draw.tag(g, text, p.x, p.y, opts); }
    // yazını elementin «üst» tərəfinə (ekranda yuxarı / sola) qoymaq üçün normalın işarəsi
    const side = f => (Math.abs(f.c) > 0.5 ? -Math.sign(f.c) : -Math.sign(f.s));

    function wire(g, pa, pb, {burnt, selected, preview, hot}) {
        g.lineCap = "round";
        if (selected) { g.strokeStyle = "rgba(96,165,250,.55)"; g.lineWidth = 16; line(g, pa, pb); }
        if (preview) {
            g.setLineDash([10, 8]); g.strokeStyle = "rgba(251,191,36,.9)"; g.lineWidth = 5; line(g, pa, pb); g.setLineDash([]);
            return;
        }
        if (burnt) {
            const m = {x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2};
            const f = frame(pa, pb), gap = 9;
            g.strokeStyle = "#1f2933"; g.lineWidth = 7;
            line(g, pa, f.at(f.L / 2 - gap, 0)); line(g, f.at(f.L / 2 + gap, 0), pb);
            g.strokeStyle = "#4b5563"; g.lineWidth = 3;
            line(g, pa, f.at(f.L / 2 - gap, 0)); line(g, f.at(f.L / 2 + gap, 0), pb);
            g.fillStyle = "rgba(20,20,20,.55)"; g.beginPath(); g.ellipse(m.x, m.y, 16, 9, f.ang, 0, TAU); g.fill();
            return;
        }
        g.strokeStyle = hot ? fx.mix("#7c2d12", "#ef4444", hot) : "#7a4a12"; g.lineWidth = 8; line(g, pa, pb);
        g.strokeStyle = hot ? fx.mix("#e8a33b", "#fca5a5", hot) : "#e8a33b"; g.lineWidth = 5; line(g, pa, pb);
        g.strokeStyle = "rgba(255,240,200,.75)"; g.lineWidth = 1.4;
        const f = frame(pa, pb), o = -1.4;
        g.beginPath(); const p1 = f.at(0, o), p2 = f.at(f.L, o); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke();
    }
    function line(g, p, q) { g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }

    function selectionRing(g, f) {
        g.save(); g.translate(f.at(0, 0).x, f.at(0, 0).y); g.rotate(f.ang);
        g.setLineDash([7, 6]); g.strokeStyle = "rgba(96,165,250,.95)"; g.lineWidth = 2.2;
        roundRect(g, -8, -31, f.L + 16, 62, 15); g.stroke();
        g.restore();
    }

    function component(g, e, pa, pb, {selected, hovered, ghost, icon: isIcon}) {
        const f = frame(pa, pb), L = f.L, c = L / 2;
        if (ghost) g.globalAlpha = 0.55;
        if (e.type === "bulb") bulbGlow(g, e, f.at(c, 0));
        g.save(); g.translate(pa.x, pa.y); g.rotate(f.ang);
        // kölgə
        g.fillStyle = "rgba(0,0,0,.25)"; roundRect(g, 14, -12, L - 28, 30, 12); g.fill();
        if (e.type === "battery") battery(g, e, L);
        else if (e.type === "resistor") resistor(g, e, L);
        else if (e.type === "bulb") bulb(g, e, L);
        else if (e.type === "switch") sw(g, e, L);
        else if (e.type === "ammeter") leads(g, L);
        g.restore();
        if (e.type === "ammeter") ammeter(g, e, f.at(c, 0), isIcon, Math.abs(f.c) < 0.5);
        const sd = side(f) * 44;
        if (e.type === "battery") {
            upright(g, f, c - 6, 0, `${fmt(e.emf, 1)} V`, {bg: "rgba(15,23,42,.0)", color: "#f8fafc", size: 13, border: "rgba(0,0,0,0)"});
            upright(g, f, L - 13, -side(f) * 24, "+", {bg: "#dc2626", color: "#fff", size: 12, border: "rgba(0,0,0,0)"});
            upright(g, f, 13, -side(f) * 24, "−", {bg: "#1e293b", color: "#fff", size: 12, border: "rgba(0,0,0,0)"});
            if (e.r > 0 && (selected || hovered)) upright(g, f, c, sd + side(f) * 6, `r = ${fmt(e.r, 2)} Ω`, {size: 11});
        } else if (e.type === "resistor") {
            upright(g, f, c, sd - side(f) * 6, `${fmt(e.R, e.R < 10 ? 1 : 0)} Ω`, {size: 12});
        } else if (e.type === "bulb" && (selected || hovered)) {
            upright(g, f, c, side(f) * 46, bulbSpec(e.spec).label, {size: 11});
        } else if (e.type === "switch") {
            if (!isIcon) upright(g, f, c, -sd, e.closed ? "Qapalı" : "Açıq", {size: 11, bg: e.closed ? "#dcfce7" : "#fee2e2", color: e.closed ? "#166534" : "#991b1b"});
        }
        g.globalAlpha = 1;
        if (selected) selectionRing(g, f);
        else if (hovered) { g.globalAlpha = 0.5; selectionRing(g, f); g.globalAlpha = 1; }
        return f;
    }

    function battery(g, e, L) {
        leads(g, L, 0, 18); leads(g, L, L - 18, L);
        const x0 = 18, x1 = L - 24;
        const body = g.createLinearGradient(0, -19, 0, 19);
        body.addColorStop(0, "#f8fafc"); body.addColorStop(0.3, "#cbd5e1"); body.addColorStop(0.75, "#64748b"); body.addColorStop(1, "#94a3b8");
        g.fillStyle = body; roundRect(g, x0, -19, x1 - x0, 38, 6); g.fill();
        const lab = g.createLinearGradient(0, -19, 0, 19);
        lab.addColorStop(0, "#60a5fa"); lab.addColorStop(0.35, "#2563eb"); lab.addColorStop(1, "#172554");
        g.fillStyle = lab; g.fillRect(x0 + 6, -19, x1 - x0 - 30, 38);
        const cop = g.createLinearGradient(0, -19, 0, 19);
        cop.addColorStop(0, "#fde68a"); cop.addColorStop(0.35, "#f59e0b"); cop.addColorStop(1, "#92400e");
        g.fillStyle = cop; g.fillRect(x1 - 24, -19, 18, 38);
        const nub = g.createLinearGradient(0, -7, 0, 7);
        nub.addColorStop(0, "#f1f5f9"); nub.addColorStop(1, "#64748b");
        g.fillStyle = nub; roundRect(g, x1, -8, 8, 16, 3); g.fill();
        if (e.Ihot) { g.fillStyle = fx.rgba("#ef4444", 0.45 * e.Ihot); roundRect(g, x0, -19, x1 - x0, 38, 6); g.fill(); }
        g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x0 + 4, -12); g.lineTo(x1 - 4, -12); g.stroke();
        g.strokeStyle = "rgba(15,23,42,.35)"; g.lineWidth = 1; roundRect(g, x0, -19, x1 - x0, 38, 6); g.stroke();
    }

    function resistor(g, e, L) {
        leads(g, L);
        const c = L / 2;
        const path = () => {
            g.beginPath();
            g.moveTo(c - 34, -10); g.bezierCurveTo(c - 36, -15, c - 20, -15, c - 20, -9);
            g.lineTo(c + 20, -9); g.bezierCurveTo(c + 20, -15, c + 36, -15, c + 34, -10);
            g.bezierCurveTo(c + 38, -4, c + 38, 4, c + 34, 10);
            g.bezierCurveTo(c + 36, 15, c + 20, 15, c + 20, 9);
            g.lineTo(c - 20, 9); g.bezierCurveTo(c - 20, 15, c - 36, 15, c - 34, 10);
            g.bezierCurveTo(c - 38, 4, c - 38, -4, c - 34, -10); g.closePath();
        };
        const body = g.createLinearGradient(0, -14, 0, 14);
        const hot = Math.min(1, Math.max(0, (e.P || 0) / 12));
        body.addColorStop(0, fx.mix("#fbe9cf", "#fecaca", hot)); body.addColorStop(0.5, fx.mix("#e3c193", "#f87171", hot)); body.addColorStop(1, "#a77b47");
        path(); g.fillStyle = body; g.fill();
        g.save(); path(); g.clip();
        const cols = bands(e.R);
        [c - 26, c - 13, c - 2, c + 22].forEach((bx, i) => { g.fillStyle = cols[i]; g.fillRect(bx - 3, -16, 6, 32); });
        g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(c - 40, -10, 80, 4);
        g.restore();
        path(); g.strokeStyle = "rgba(90,60,25,.6)"; g.lineWidth = 1.2; g.stroke();
    }

    function bulbGlow(g, e, p) {
        const k = e.burnt ? 0 : Math.min(2, (e.P || 0) / bulbSpec(e.spec).P);
        if (k < 0.01) return;
        const r = 34 + 70 * Math.min(1.4, k);
        g.save();
        g.globalCompositeOperation = "lighter";
        const grad = g.createRadialGradient(p.x, p.y, 4, p.x, p.y, r);
        const a = Math.min(0.95, 0.85 * k);
        grad.addColorStop(0, `rgba(255,244,190,${a})`); grad.addColorStop(0.35, `rgba(255,200,80,${a * 0.55})`); grad.addColorStop(1, "rgba(255,170,40,0)");
        g.fillStyle = grad; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
        g.restore();
    }

    function bulb(g, e, L) {
        const c = L / 2;
        leads(g, L, 0, c - 26); leads(g, L, c + 26, L);
        const base = g.createLinearGradient(0, -14, 0, 14);
        base.addColorStop(0, "#cbd5e1"); base.addColorStop(0.5, "#64748b"); base.addColorStop(1, "#334155");
        g.fillStyle = base; roundRect(g, c - 36, -13, 72, 26, 8); g.fill();
        const k = e.burnt ? 0 : Math.min(1.6, (e.P || 0) / bulbSpec(e.spec).P);
        const glass = g.createRadialGradient(c - 8, -8, 2, c, 0, 28);
        if (e.burnt) { glass.addColorStop(0, "rgba(120,120,120,.55)"); glass.addColorStop(1, "rgba(40,40,45,.75)"); }
        else if (k > 0.02) { glass.addColorStop(0, `rgba(255,255,240,${0.55 + 0.4 * Math.min(1, k)})`); glass.addColorStop(1, `rgba(255,214,120,${0.25 + 0.5 * Math.min(1, k)})`); }
        else { glass.addColorStop(0, "rgba(255,255,255,.55)"); glass.addColorStop(1, "rgba(180,205,225,.25)"); }
        g.fillStyle = glass; g.beginPath(); g.arc(c, 0, 27, 0, TAU); g.fill();
        g.strokeStyle = e.burnt ? "rgba(60,60,60,.9)" : "rgba(203,213,225,.95)"; g.lineWidth = 2; g.stroke();
        // dayaq naqilləri və sap
        g.strokeStyle = "#6b7280"; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(c - 26, 0); g.lineTo(c - 12, -3); g.moveTo(c + 26, 0); g.lineTo(c + 12, -3); g.stroke();
        const fil = e.burnt ? "#3f3f46" : fx.mix("#7c2d12", "#fff7d6", Math.min(1, k * 1.2));
        g.strokeStyle = fil; g.lineWidth = k > 0.05 ? 2.2 : 1.6;
        g.beginPath(); g.moveTo(c - 12, -3);
        for (let i = 1; i <= 8; i++) {
            const x = c - 12 + i * 3;
            if (e.burnt && i === 4) { g.stroke(); g.beginPath(); g.moveTo(x + 1, 3); continue; }
            g.lineTo(x, i % 2 ? -7 : 1);
        }
        g.stroke();
        if (e.burnt) {
            g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1;
            g.beginPath(); g.moveTo(c + 6, -24); g.lineTo(c + 12, -12); g.lineTo(c + 9, -4); g.moveTo(c + 12, -12); g.lineTo(c + 20, -10); g.stroke();
        }
        g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.ellipse(c - 11, -14, 7, 3.5, -0.6, 0, TAU); g.fill();
    }

    function sw(g, e, L) {
        leads(g, L, 0, 16); leads(g, L, L - 16, L);
        const base = g.createLinearGradient(0, -16, 0, 16);
        base.addColorStop(0, "#f8fafc"); base.addColorStop(1, "#cbd5e1");
        g.fillStyle = base; roundRect(g, 12, -16, L - 24, 32, 9); g.fill();
        g.strokeStyle = "rgba(15,23,42,.25)"; g.lineWidth = 1; g.stroke();
        const p0 = 24, p1 = L - 24;
        g.fillStyle = "#94a3b8"; g.fillRect(p1 - 3, -9, 3, 18); g.fillRect(p1 + 3, -9, 3, 18);
        const open = e.anim ?? (e.closed ? 0 : 1);
        const ang = -0.62 * open, len = p1 - p0 + 2;
        const tip = {x: p0 + Math.cos(ang) * len, y: Math.sin(ang) * len};
        g.lineCap = "round"; g.strokeStyle = "#7c5a20"; g.lineWidth = 7; g.beginPath(); g.moveTo(p0, 0); g.lineTo(tip.x, tip.y); g.stroke();
        g.strokeStyle = "#e7c27a"; g.lineWidth = 4; g.beginPath(); g.moveTo(p0, 0); g.lineTo(tip.x, tip.y); g.stroke();
        const hx = p0 + Math.cos(ang) * (len * 0.72), hy = Math.sin(ang) * (len * 0.72);
        const knob = g.createRadialGradient(hx - 2, hy - 2, 1, hx, hy, 8);
        knob.addColorStop(0, "#fca5a5"); knob.addColorStop(1, "#b91c1c");
        g.fillStyle = knob; g.beginPath(); g.arc(hx, hy, 7.5, 0, TAU); g.fill();
        g.fillStyle = "#b08a3e"; g.beginPath(); g.arc(p0, 0, 6, 0, TAU); g.fill();
        g.fillStyle = "#fde68a"; g.beginPath(); g.arc(p0 - 1.5, -1.5, 2, 0, TAU); g.fill();
    }

    function ammeter(g, e, p, isIcon, vertical) {
        const r = 30;
        g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.arc(p.x + 3, p.y + 4, r + 4, 0, TAU); g.fill();
        const rim = g.createLinearGradient(p.x, p.y - r, p.x, p.y + r);
        rim.addColorStop(0, "#475569"); rim.addColorStop(1, "#0f172a");
        g.fillStyle = rim; g.beginPath(); g.arc(p.x, p.y, r + 4, 0, TAU); g.fill();
        g.fillStyle = e.burnt ? "#d1d5db" : "#fbfdff"; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
        const I = e.burnt ? 0 : Math.abs(e.I || 0), full = I > 1 ? 10 : 1;
        const a0 = Math.PI * 1.17, a1 = Math.PI * 1.83;
        g.strokeStyle = "#334155"; g.lineWidth = 1;
        for (let i = 0; i <= 10; i++) {
            const a = a0 + (a1 - a0) * i / 10, r1 = i % 5 === 0 ? r - 10 : r - 6;
            g.beginPath(); g.moveTo(p.x + Math.cos(a) * r1, p.y + 6 + Math.sin(a) * r1 * 0.9); g.lineTo(p.x + Math.cos(a) * (r - 3), p.y + 6 + Math.sin(a) * (r - 3) * 0.9); g.stroke();
        }
        g.font = font(15, 900); g.fillStyle = "#1d4ed8"; g.textAlign = "center"; g.fillText("A", p.x, p.y + 20);
        const k = Math.min(1.04, I / full);
        e.needle = fx.lerp(e.needle ?? 0, k, 0.18);
        const a = a0 + (a1 - a0) * e.needle;
        g.strokeStyle = "#dc2626"; g.lineWidth = 2; g.lineCap = "round";
        g.beginPath(); g.moveTo(p.x, p.y + 6); g.lineTo(p.x + Math.cos(a) * (r - 6), p.y + 6 + Math.sin(a) * (r - 6) * 0.9); g.stroke();
        g.fillStyle = "#0f172a"; g.beginPath(); g.arc(p.x, p.y + 6, 3, 0, TAU); g.fill();
        if (isIcon) return;
        const txt = e.burnt ? "qoruyucu atıb" : `${fmt(e.I || 0, Math.abs(e.I || 0) >= 10 ? 1 : 3)} A`;
        draw.tag(g, txt, vertical ? p.x + r + 46 : p.x, vertical ? p.y : p.y + r + 18, {bg: e.burnt ? "#7f1d1d" : "#0b1f17", color: e.burnt ? "#fecaca" : "#86efac", size: 12, border: "rgba(255,255,255,.15)"});
        g.font = font(9, 700); g.fillStyle = "#64748b"; g.fillText(`0…${full} A`, p.x, p.y - 8);
    }

    function nodes(g, list) {
        for (const n of list) {
            const p = n.p;
            if (n.count >= 2) {
                const grad = g.createRadialGradient(p.x - 2, p.y - 2, 1, p.x, p.y, 8);
                grad.addColorStop(0, "#f1f5f9"); grad.addColorStop(1, "#64748b");
                g.fillStyle = grad; g.beginPath(); g.arc(p.x, p.y, 7.5, 0, TAU); g.fill();
                g.strokeStyle = "#1e293b"; g.lineWidth = 1.2; g.stroke();
            } else {
                g.fillStyle = "#e2e8f0"; g.beginPath(); g.arc(p.x, p.y, 6, 0, TAU); g.fill();
                g.strokeStyle = "#f59e0b"; g.lineWidth = 2; g.stroke();
                g.fillStyle = "#1e293b"; g.beginPath(); g.arc(p.x, p.y, 2.2, 0, TAU); g.fill();
            }
        }
    }

    /** Elektronlar (mavi kürəciklər). phase — a→b istiqamətində piksel sürüşməsi. */
    const BODY = {battery: 17, resistor: 26, bulb: 30, switch: 14, ammeter: 30};
    function carriers(g, pa, pb, phase, type) {
        const f = frame(pa, pb), sp = 20, gap = BODY[type] ?? -1;
        let s = ((phase % sp) + sp) % sp;
        for (; s < f.L; s += sp) {
            if (gap > 0 && s > gap && s < f.L - gap) continue;
            const q = f.at(s, 0);
            g.fillStyle = "#38bdf8"; g.beginPath(); g.arc(q.x, q.y, 3.6, 0, TAU); g.fill();
            g.strokeStyle = "#075985"; g.lineWidth = 1; g.stroke();
            g.fillStyle = "#e0f2fe"; g.beginPath(); g.arc(q.x - 1, q.y - 1, 1.2, 0, TAU); g.fill();
        }
    }

    function arrowHeads(g, pa, pb, phase, sign, type) {
        const f = frame(pa, pb), sp = 40, gap = BODY[type] ?? -1;
        let s = ((phase % sp) + sp) % sp;
        g.fillStyle = "#fde047"; g.strokeStyle = "rgba(0,0,0,.5)"; g.lineWidth = 1;
        for (; s < f.L; s += sp) {
            if (gap > 0 && s > gap - 6 && s < f.L - gap + 6) continue;
            const q = f.at(s, 0);
            g.save(); g.translate(q.x, q.y); g.rotate(f.ang + (sign < 0 ? Math.PI : 0));
            g.beginPath(); g.moveTo(7, 0); g.lineTo(-4, -5.5); g.lineTo(-1, 0); g.lineTo(-4, 5.5); g.closePath(); g.fill(); g.stroke();
            g.restore();
        }
    }

    // ── multimetr (voltmetr) ─────────────────────────────────────────────
    function voltmeter(g, vm, text, {hovered}) {
        const {x, y} = vm, w = 132, h = 96;
        for (const pr of [vm.black, vm.red]) {
            const jack = pr === vm.red ? {x: x + 26, y: y + h / 2 - 12} : {x: x - 26, y: y + h / 2 - 12};
            const col = pr === vm.red ? "#dc2626" : "#111827";
            g.strokeStyle = col; g.lineWidth = 4; g.lineCap = "round";
            const sag = Math.max(40, Math.hypot(pr.x - jack.x, pr.y - jack.y) * 0.35);
            g.beginPath(); g.moveTo(jack.x, jack.y); g.bezierCurveTo(jack.x, jack.y + sag, pr.x, pr.y + sag, pr.x, pr.y + 16); g.stroke();
        }
        g.fillStyle = "rgba(0,0,0,.3)"; roundRect(g, x - w / 2 + 4, y - h / 2 + 6, w, h, 14); g.fill();
        const body = g.createLinearGradient(0, y - h / 2, 0, y + h / 2);
        body.addColorStop(0, "#fcd34d"); body.addColorStop(1, "#d97706");
        g.fillStyle = body; roundRect(g, x - w / 2, y - h / 2, w, h, 14); g.fill();
        g.fillStyle = "#1f2937"; roundRect(g, x - w / 2 + 8, y - h / 2 + 8, w - 16, h - 16, 9); g.fill();
        g.fillStyle = "#0b1f17"; roundRect(g, x - w / 2 + 14, y - h / 2 + 14, w - 28, 34, 6); g.fill();
        g.font = "700 20px ui-monospace, 'SFMono-Regular', Menlo, monospace"; g.textAlign = "right"; g.fillStyle = "#86efac";
        g.fillText(text, x + w / 2 - 20, y - h / 2 + 39);
        g.font = font(10, 800); g.textAlign = "left"; g.fillStyle = "#fbbf24"; g.fillText("V", x - w / 2 + 18, y + 12);
        g.fillStyle = "#cbd5e1"; g.font = font(9, 700); g.fillText("VOLTMETR", x - w / 2 + 30, y + 12);
        for (const [jx, col] of [[x - 26, "#111827"], [x + 26, "#dc2626"]]) {
            g.fillStyle = "#0f172a"; g.beginPath(); g.arc(jx, y + h / 2 - 22, 8, 0, TAU); g.fill();
            g.fillStyle = col; g.beginPath(); g.arc(jx, y + h / 2 - 22, 5, 0, TAU); g.fill();
        }
        if (hovered === "body") draw.grabHalo(g, x, y, 78, false);
        probe(g, vm.black, "#111827", hovered === "black");
        probe(g, vm.red, "#dc2626", hovered === "red");
    }
    function probe(g, pr, col, hov) {
        g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(pr.x + 3, pr.y + 22, 9, 5, 0, 0, TAU); g.fill();
        g.fillStyle = col; roundRect(g, pr.x - 6, pr.y + 4, 12, 26, 5); g.fill();
        g.fillStyle = "#cbd5e1"; g.beginPath(); g.moveTo(pr.x - 3, pr.y + 5); g.lineTo(pr.x, pr.y - 1); g.lineTo(pr.x + 3, pr.y + 5); g.fill();
        g.strokeStyle = pr.node ? "#22c55e" : "rgba(255,255,255,.7)"; g.lineWidth = 2;
        g.beginPath(); g.arc(pr.x, pr.y, 7, 0, TAU); g.stroke();
        if (hov) draw.grabHalo(g, pr.x, pr.y + 10, 22, false);
    }

    /** Rəfdəki ikon (üfüqi, mərkəzlənmiş). */
    function icon(g, it, x, y, t) {
        if (it.kind === "voltmeter") {
            g.save(); g.translate(x, y); g.scale(0.5, 0.5);
            voltmeter(g, {x: 0, y: 0, red: {x: 94, y: -14}, black: {x: -94, y: -14}}, "0,00", {});
            g.restore();
            return;
        }
        if (it.kind === "wire") { wire(g, {x: x - 50, y}, {x: x + 50, y}, {}); nodes(g, [{p: {x: x - 50, y}, count: 1}, {p: {x: x + 50, y}, count: 1}]); return; }
        const e = it.sample;
        g.save(); g.translate(x, y); g.scale(0.82, 0.82);
        component(g, e, {x: -60, y: 0}, {x: 60, y: 0}, {t, icon: true});
        g.restore();
    }

    return {background, tray, wire, component, nodes, carriers, arrowHeads, voltmeter, icon, frame};
}
