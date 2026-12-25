// Furye sirləri — rəsm: qoz ağacından cizgi masası, gecə-mavi cizgi vərəqi, bürünc dairələr,
// lupa, enerji borusu və kamerton. Ağır fonlar bir dəfə ayrıca kətana çəkilir.
export const SHEET = {x: 36, y: 60, w: 812, h: 580, cx: 442, cy: 350, k: 232};
export const TRAY = {x: 872, y: 60, w: 292, h: 330, cols: 4, rows: 3, cw: 69, ch: 94};
export const LOUPE = {x: 1018, y: 548, r: 128};
export const RULER = {x: 76, y: 676, w: 732};
export const PLOT = {x: 330, y: 92, w: 620, h: 280, cy: 232, k: 90, px: 188};
export const BAR = {x: 74, dx: 44.5, y: 548, k: 98};
export const LENS = {x: 1070, y: 478, r: 68};
export const FORK = {x: 1070, y: 640};
const C = {chalk: "#eaf4ff", brass: "#e3b04b", coral: "#ff8a66", mint: "#7fe0c3", ink: "#0f2c4a"};
const TAU = Math.PI * 2;

export function createDraw(kit) {
    const {draw, fx} = kit, {rgba, mix} = fx;
    const cache = {};
    function layer(name, W, H, paint) {
        if (!cache[name]) {
            const c = document.createElement("canvas");
            c.width = W * 1.5; c.height = H * 1.5;
            const q = c.getContext("2d"); q.scale(1.5, 1.5); paint(q, W, H);
            cache[name] = c;
        }
        return cache[name];
    }
    function text(g, str, x, y, size = 14, color = C.chalk, align = "left", weight = 650) {
        g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(str, x, y);
    }
    function table(g, W, H) {
        const base = g.createLinearGradient(0, 0, W, H);
        base.addColorStop(0, "#5a3b28"); base.addColorStop(0.5, "#472d1f"); base.addColorStop(1, "#2f1d14");
        g.fillStyle = base; g.fillRect(0, 0, W, H);
        let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 130; i++) {
            const y = rnd() * H, a = 3 + rnd() * 9, f = 0.002 + rnd() * 0.004, p = rnd() * 6;
            g.strokeStyle = rnd() > 0.45 ? `rgba(20,10,5,${0.06 + rnd() * 0.12})` : `rgba(255,205,150,${0.02 + rnd() * 0.05})`;
            g.lineWidth = 0.6 + rnd() * 2;
            g.beginPath();
            for (let x = 0; x <= W; x += 24) { const yy = y + Math.sin(x * f + p) * a; if (x) g.lineTo(x, yy); else g.moveTo(x, yy); }
            g.stroke();
        }
    }
    function sheet(g, {x, y, w, h}) {
        g.save(); g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 22; g.shadowOffsetY = 9;
        g.fillStyle = C.ink; g.fillRect(x, y, w, h); g.restore();
        const p = g.createRadialGradient(x + w * 0.62, y + h * 0.1, 40, x + w * 0.5, y + h * 0.5, w * 0.72);
        p.addColorStop(0, "#1f5688"); p.addColorStop(0.55, "#153f69"); p.addColorStop(1, "#0d2946");
        g.fillStyle = p; g.fillRect(x, y, w, h);
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        for (let i = 0; i * 20 < w; i++) { g.strokeStyle = `rgba(190,220,255,${i % 5 ? 0.05 : 0.12})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x + i * 20 + 6, y); g.lineTo(x + i * 20 + 6, y + h); g.stroke(); }
        for (let i = 0; i * 20 < h; i++) { g.strokeStyle = `rgba(190,220,255,${i % 5 ? 0.05 : 0.12})`; g.beginPath(); g.moveTo(x, y + i * 20 + 10); g.lineTo(x + w, y + i * 20 + 10); g.stroke(); }
        g.restore();
        g.strokeStyle = "rgba(234,244,255,.35)"; g.lineWidth = 1.5; g.strokeRect(x + 10, y + 10, w - 20, h - 20);
        for (const [tx, ty, a] of [[x + 4, y + 4, -0.75], [x + w - 4, y + 4, 0.75], [x + 4, y + h - 4, 0.75], [x + w - 4, y + h - 4, -0.75]]) {
            g.save(); g.translate(tx, ty); g.rotate(a); g.fillStyle = "rgba(243,226,184,.82)"; g.fillRect(-30, -9, 60, 18); g.restore();
        }
    }
    function lamp(g, W, H, x) {
        const l = g.createRadialGradient(x, -60, 60, x, 160, 860);
        l.addColorStop(0, "rgba(255,226,170,.26)"); l.addColorStop(0.5, "rgba(255,214,150,.07)"); l.addColorStop(1, "rgba(0,0,0,.28)");
        g.fillStyle = l; g.fillRect(0, 0, W, H);
    }
    const brassRing = (g, x, y, r, w = 3, a = 1) => {
        const b = g.createLinearGradient(x - r, y - r, x + r, y + r);
        b.addColorStop(0, `rgba(255,236,176,${a})`); b.addColorStop(0.45, `rgba(214,158,55,${a})`); b.addColorStop(0.7, `rgba(138,92,27,${a})`); b.addColorStop(1, `rgba(245,211,128,${a})`);
        g.strokeStyle = b; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    };

    function shapeBase(g, W, H) {
        table(g, W, H);
        sheet(g, SHEET);
        // dairələr qutusu: tünd məxmər
        const T = TRAY;
        g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 16; g.shadowOffsetY = 7;
        const fr = g.createLinearGradient(T.x, T.y, T.x + T.w, T.y + T.h); fr.addColorStop(0, "#8a5f3d"); fr.addColorStop(1, "#4d321f");
        g.fillStyle = fr; draw.roundRect(g, T.x, T.y, T.w, T.h, 14); g.fill(); g.restore();
        const v = g.createLinearGradient(0, T.y, 0, T.y + T.h); v.addColorStop(0, "#3a1620"); v.addColorStop(1, "#561f2d");
        g.fillStyle = v; draw.roundRect(g, T.x + 9, T.y + 9, T.w - 18, T.h - 18, 8); g.fill();
        g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 2; g.stroke();
        // lupanın dəstəyi
        const L = LOUPE;
        g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 14; g.shadowOffsetY = 8;
        g.translate(L.x, L.y); g.rotate(0.82);
        const hd = g.createLinearGradient(0, -13, 0, 13); hd.addColorStop(0, "#2b1a12"); hd.addColorStop(0.4, "#7a4c2e"); hd.addColorStop(1, "#22130c");
        g.fillStyle = hd; draw.roundRect(g, L.r + 8, -12, 120, 24, 11); g.fill();
        g.fillStyle = C.brass; g.fillRect(L.r + 2, -9, 18, 18); g.restore();
        lamp(g, W, H, 700);
        // bürünc xətkeş
        const R = RULER, m = g.createLinearGradient(0, R.y - 22, 0, R.y + 26);
        m.addColorStop(0, "#f3d68d"); m.addColorStop(0.4, "#d8a642"); m.addColorStop(1, "#99691f");
        g.fillStyle = "rgba(0,0,0,.35)"; draw.roundRect(g, R.x - 38, R.y - 17, R.w + 76, 52, 8); g.fill();
        g.fillStyle = m; draw.roundRect(g, R.x - 40, R.y - 22, R.w + 80, 52, 8); g.fill();
        for (const n of [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 40, 50, 70, 100, 140, 200]) {
            const x = rulerX(n), big = [1, 2, 3, 5, 10, 20, 50, 100, 200].includes(n);
            g.strokeStyle = "#3b2608"; g.lineWidth = big ? 1.8 : 1; g.beginPath(); g.moveTo(x, R.y - 20); g.lineTo(x, R.y - (big ? 8 : 13)); g.stroke();
            if (big) text(g, String(n), x, R.y + 24, 13, "#2b1a04", "center", 750);
        }
    }
    function signalBase(g, W, H) {
        table(g, W, H);
        sheet(g, {x: 36, y: 60, w: 1128, h: 640});
        lamp(g, W, H, 640);
        const P = PLOT;
        g.fillStyle = "rgba(5,20,38,.34)"; g.fillRect(P.x, P.y, P.w, P.h);
        g.strokeStyle = "rgba(234,244,255,.28)"; g.lineWidth = 1; g.strokeRect(P.x, P.y, P.w, P.h);
        for (const v of [-1, 0, 1]) {
            const y = P.cy - v * P.k;
            g.strokeStyle = v ? "rgba(234,244,255,.22)" : "rgba(234,244,255,.5)"; g.beginPath(); g.moveTo(P.x, y); g.lineTo(P.x + P.w, y); g.stroke();
            text(g, String(v).replace("-", "−"), P.x - 8, y + 5, 13, "#bcd6ef", "right");
        }
        text(g, "Harmoniklər", BAR.x - 14, 400, 15, C.chalk, "left", 750);
        g.strokeStyle = "rgba(234,244,255,.5)"; g.beginPath(); g.moveTo(BAR.x - 14, BAR.y); g.lineTo(BAR.x + BAR.dx * 20 - 4, BAR.y); g.stroke();
    }
    const rulerX = n => RULER.x + (Math.log(n) / Math.log(200)) * RULER.w;
    const rulerN = x => Math.round(fx.clamp(Math.exp(((x - RULER.x) / RULER.w) * Math.log(200)), 1, 200));

    function line(g, pts, color, width, dash) {
        g.strokeStyle = color; g.lineWidth = width; g.lineJoin = "round"; g.lineCap = "round"; if (dash) g.setLineDash(dash);
        g.beginPath(); for (let i = 0; i < pts.length; i++) { if (i) g.lineTo(pts[i][0], pts[i][1]); else g.moveTo(pts[i][0], pts[i][1]); }
        g.stroke(); if (dash) g.setLineDash([]);
    }

    return {
        C, text, line, rulerX, rulerN, brassRing,
        background(g, mode, W, H) { g.drawImage(mode === "shape" ? layer("shape", W, H, shapeBase) : layer("signal", W, H, signalBase), 0, 0, W, H); },

        /** Fiqur xətti: verilmiş mərkəz və miqyasla. */
        closed(g, pts, cx, cy, k, color, width, dash) {
            g.strokeStyle = color; g.lineWidth = width; g.lineJoin = "round"; if (dash) g.setLineDash(dash);
            g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(cx + p[0] * k, cy + p[1] * k) : g.moveTo(cx + p[0] * k, cy + p[1] * k))); g.closePath(); g.stroke(); g.setLineDash([]);
        },
        /** Qələmin izi: son hissə parlaq, arxası solğun. */
        trail(g, pts, phase, cx, cy, k, width = 3.4) {
            const M = pts.length, head = Math.floor(phase * M), seg = 16, parts = 26;
            g.lineJoin = "round"; g.lineCap = "round"; g.lineWidth = width;
            for (let s = parts; s >= 1; s--) {
                g.strokeStyle = rgba(C.coral, 0.16 + 0.84 * (1 - s / parts));
                g.beginPath();
                for (let j = 0; j <= seg; j++) { const p = pts[(head - s * seg + j + M * 2) % M]; if (j) g.lineTo(cx + p[0] * k, cy + p[1] * k); else g.moveTo(cx + p[0] * k, cy + p[1] * k); }
                g.stroke();
            }
        },
        /** Fırlanan dairələr zənciri; sonda ucun koordinatı qaytarılır. */
        chain(g, spec, N, muted, t, cx, cy, k, {thin = 1} = {}) {
            let x = cx + spec.dc[0] * k, y = cy + spec.dc[1] * k;
            for (let i = 0; i < N; i++) {
                const c = spec.circles[i];
                if (!c || muted.has(c.k)) continue;
                const r = c.amp * k, a = TAU * c.k * t + c.phase;
                const nx = x + Math.cos(a) * r, ny = y + Math.sin(a) * r;
                if (r > 0.7) {
                    const f = Math.max(0.28, 0.85 - i * 0.03);
                    g.fillStyle = `rgba(227,176,75,${i < 3 ? 0.05 : 0.02})`; g.strokeStyle = `rgba(240,200,110,${f})`; g.lineWidth = (i < 2 ? 2.2 : 1.3) * thin;
                    g.beginPath(); g.arc(x, y, r, 0, TAU); if (i < 8) g.fill(); g.stroke();
                    g.strokeStyle = `rgba(234,244,255,${f})`; g.lineWidth = (i < 3 ? 2.4 : 1.4) * thin;
                    g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
                    if (r > 7) { g.fillStyle = C.brass; g.beginPath(); g.arc(x, y, 3 * thin, 0, TAU); g.fill(); }
                }
                x = nx; y = ny;
            }
            return [x, y];
        },
        pen(g, x, y) {
            g.save(); g.translate(x, y); g.rotate(0.62);
            g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.moveTo(3, 4); g.lineTo(13, -20); g.lineTo(18, -96); g.lineTo(8, -98); g.closePath(); g.fill();
            const b = g.createLinearGradient(-8, 0, 8, 0); b.addColorStop(0, "#f7e3a8"); b.addColorStop(0.5, "#cf9a36"); b.addColorStop(1, "#75501a");
            g.fillStyle = b; g.beginPath(); g.moveTo(0, 0); g.lineTo(-7, -24); g.lineTo(7, -24); g.closePath(); g.fill();
            const w = g.createLinearGradient(-8, 0, 8, 0); w.addColorStop(0, "#c9553b"); w.addColorStop(0.4, "#f08a6c"); w.addColorStop(1, "#7c2c1c");
            g.fillStyle = w; draw.roundRect(g, -7, -104, 14, 80, 5); g.fill();
            g.fillStyle = b; g.fillRect(-7, -34, 14, 7); g.restore();
            g.fillStyle = "#fff3e2"; g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill();
        },
        tray(g, spec, N, muted, t, hover) {
            const T = TRAY, R0 = spec.circles[0]?.amp || 1;
            text(g, "Dairələr qutusu", T.x + 20, T.y + 31, 14, "#f6dfb4", "left", 750);
            for (let i = 0; i < 12; i++) {
                const c = spec.circles[i]; if (!c) break;
                const {x, y} = this.cell(i), on = i < N && !muted.has(c.k), r = 9 + 17 * Math.sqrt(c.amp / R0), a = TAU * c.k * t + c.phase;
                g.globalAlpha = on ? 1 : 0.3;
                g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.arc(x, y + 3, r + 2, 0, TAU); g.fill();
                g.fillStyle = "#24303d"; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
                brassRing(g, x, y, r, 3.4);
                g.strokeStyle = C.chalk; g.lineWidth = 2.2; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke();
                g.globalAlpha = 1;
                if (hover === i) { g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r + 6, 0, TAU); g.stroke(); }
                if (muted.has(c.k)) { g.strokeStyle = C.coral; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 9, y - 9); g.lineTo(x + 9, y + 9); g.moveTo(x + 9, y - 9); g.lineTo(x - 9, y + 9); g.stroke(); }
                text(g, (c.k > 0 ? "+" : "−") + Math.abs(c.k), x, y + 48, 13, on ? "#ffe9c4" : "#c3a7a0", "center", 700);
            }
        },
        cell(i) { const T = TRAY; return {x: T.x + 43 + (i % T.cols) * T.cw, y: T.y + 74 + Math.floor(i / T.cols) * T.ch}; },
        loupeGlass(g) {
            const L = LOUPE;
            brassRing(g, L.x, L.y, L.r + 5, 12);
            g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 1.5; g.beginPath(); g.arc(L.x, L.y, L.r - 1, 0, TAU); g.stroke();
            const s = g.createLinearGradient(L.x - 90, L.y - 100, L.x + 40, L.y + 40); s.addColorStop(0, "rgba(255,255,255,.2)"); s.addColorStop(0.45, "rgba(255,255,255,0)");
            g.fillStyle = s; g.beginPath(); g.arc(L.x, L.y, L.r, 0, TAU); g.fill();
        },
        knob(g, x, y, r, hot, label) {
            g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.arc(x + 1, y + 4, r + 1, 0, TAU); g.fill();
            const k = g.createRadialGradient(x - r * 0.4, y - r * 0.4, 1, x, y, r); k.addColorStop(0, "#ffd0bf"); k.addColorStop(0.4, "#ee6f4c"); k.addColorStop(1, "#8f2f18");
            g.fillStyle = k; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
            if (hot) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); }
            if (label) text(g, label, x, y + 5, 14, "#fff", "center", 800);
        },
        phasors(g, h, N, t) {
            const P = PLOT; let x = P.px, y = P.cy;
            for (let n = 1; n <= N; n++) {
                const s = h.s[n]; if (Math.abs(s) < 0.002) continue;
                const r = Math.abs(s) * P.k, a = TAU * n * t + h.phi[n], nx = x + Math.cos(a) * s * P.k, ny = y - Math.sin(a) * s * P.k;
                if (r > 0.6) {
                    g.strokeStyle = `rgba(240,200,110,${Math.max(0.3, 0.9 - n * 0.05)})`; g.lineWidth = n < 3 ? 2 : 1.3; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
                    g.strokeStyle = "rgba(234,244,255,.9)"; g.lineWidth = n < 3 ? 2.4 : 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
                }
                x = nx; y = ny;
            }
            return [x, y];
        },
        /** Sütunlar. o: {h, N, hot, seen (sirli siqnalda ölçülənlər), probe, target(n)} */
        bars(g, o) {
            for (let n = 1; n <= 20; n++) {
                const x = BAR.x + (n - 1) * BAR.dx + 14, hidden = o.seen && !o.seen.has(n), s = hidden ? 0 : o.h.s[n], on = n <= o.N, y = BAR.y - s * BAR.k * (o.grow?.[n] ?? 1);
                g.fillStyle = o.hot === n ? "rgba(234,244,255,.14)" : "rgba(5,20,38,.28)"; g.fillRect(x - 16, BAR.y - 126, 32, 252);
                if (o.target) { const ty = BAR.y - o.target(n) * BAR.k; if (o.target(n)) { g.strokeStyle = "rgba(127,224,195,.9)"; g.lineWidth = 2; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x - 15, ty); g.lineTo(x + 15, ty); g.stroke(); g.setLineDash([]); } }
                if (hidden) text(g, "?", x, BAR.y - 12, 18, "#9fc0de", "center", 800);
                else {
                    const c = on ? (n % 2 ? C.brass : C.mint) : "#5f7f9f", gr = g.createLinearGradient(x - 11, 0, x + 11, 0);
                    gr.addColorStop(0, mix(c, "#ffffff", 0.35)); gr.addColorStop(0.45, c); gr.addColorStop(1, mix(c, "#000000", 0.4));
                    g.fillStyle = gr; g.fillRect(x - 11, Math.min(y, BAR.y), 22, Math.max(1, Math.abs(BAR.y - y)));
                    if (!o.seen) { g.fillStyle = on ? "#fff" : "#9db4ca"; draw.roundRect(g, x - 13, y - 4, 26, 8, 4); g.fill(); }
                }
                text(g, String(n), x, BAR.y + 143, 13, on ? C.chalk : "#8fb0ce", "center", 700);
            }
        },
        energy(g, share, mark) {
            const x = 1040, y = 118, w = 30, h = 236;
            text(g, "Enerji", x + w / 2, 104, 14, C.chalk, "center", 750);
            g.fillStyle = "rgba(5,20,38,.55)"; draw.roundRect(g, x, y, w, h, 15); g.fill();
            const fill = h * fx.clamp(share, 0, 1);
            g.save(); draw.roundRect(g, x, y, w, h, 15); g.clip();
            const l = g.createLinearGradient(x, 0, x + w, 0); l.addColorStop(0, "#c9fff0"); l.addColorStop(0.4, C.mint); l.addColorStop(1, "#2f8f78");
            g.fillStyle = l; g.fillRect(x, y + h - fill, w, fill); g.restore();
            g.strokeStyle = "rgba(234,244,255,.7)"; g.lineWidth = 1.6; draw.roundRect(g, x, y, w, h, 15); g.stroke();
            const my = y + h * (1 - mark);
            g.strokeStyle = C.coral; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - 7, my); g.lineTo(x + w + 7, my); g.stroke();
            text(g, `${Math.round(mark * 100)} %`, x + w + 11, my + 5, 13, "#ffc2ae", "left", 750);
            text(g, `${kit.fmt(share * 100, 2)} %`, x + w / 2, y + h + 21, 15, C.mint, "center", 800);
        },
        fork(g, on, hot, t) {
            const {x, y} = FORK, w = on ? Math.sin(t * 60) * 1.8 : 0;
            if (hot || on) { g.fillStyle = on ? "rgba(255,138,102,.22)" : "rgba(234,244,255,.12)"; g.beginPath(); g.arc(x, y - 8, 46, 0, TAU); g.fill(); }
            const b = g.createLinearGradient(x - 14, 0, x + 14, 0); b.addColorStop(0, "#f4f8fc"); b.addColorStop(0.5, "#aebccb"); b.addColorStop(1, "#7a8a9b");
            g.strokeStyle = b; g.lineWidth = 6; g.lineCap = "round"; g.lineJoin = "round";
            g.beginPath(); g.moveTo(x - 12 - w, y - 48); g.lineTo(x - 12, y - 8); g.quadraticCurveTo(x - 12, y + 4, x, y + 4); g.quadraticCurveTo(x + 12, y + 4, x + 12, y - 8); g.lineTo(x + 12 + w, y - 48); g.moveTo(x, y + 4); g.lineTo(x, y + 28); g.stroke();
            if (on) for (let i = 0; i < 3; i++) { const r = 24 + ((t * 34 + i * 13) % 39), a = 1 - (r - 24) / 39; g.strokeStyle = rgba(C.coral, a * 0.8); g.lineWidth = 2; g.beginPath(); g.arc(x, y - 28, r, -0.6, 0.6); g.stroke(); g.beginPath(); g.arc(x, y - 28, r, Math.PI - 0.6, Math.PI + 0.6); g.stroke(); }
            text(g, on ? "Dayandır" : "Dinlə", x, y + 48, 14, C.chalk, "center", 750);
        },
    };
}
