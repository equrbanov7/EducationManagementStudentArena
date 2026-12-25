// Stansiya 2 — kütlə-spektrometr: ion mənbəyi → sürətləndirici → 180° maqnit → detektor lövhəsi,
// altında eyni miqyasda histoqram və sürüşən ölçü göstəricisi.
import {ELEMENTS, gauss, peakAt, pickIsotope, spotD} from "./cyclotron_model.js";

export const SP = {X0: 214, Y0: 548, S: 1180, MAX: 0.72, SIG: 0.0008, WIN: 0.0026, BIN: 0.001};
const HB = 684, HT = 582;
export const PX_D = D => SP.X0 + D * SP.S;

export function createSpectro({kit, sound}) {
    const {draw, fx} = kit;
    let bg = null, ions = [], acc = 0, hits = [], bins = new Uint16Array(Math.ceil(SP.MAX / SP.BIN)), miss = 0, flashes = [];
    const clear = () => { ions = []; hits = []; bins.fill(0); miss = 0; flashes = []; };
    function land(D) {
        if (D > SP.MAX) { miss++; return; }
        if (hits.length < 6000) hits.push(D);
        bins[Math.min(bins.length - 1, Math.floor(D / SP.BIN))]++;
        if (flashes.length < 12) flashes.push({D, t: 0});
    }
    function update(dt, st) {
        if (!dt) return;
        const el = ELEMENTS[st.el];
        acc += dt * st.rate;
        while (acc >= 1) {
            acc -= 1;
            const m = pickIsotope(el, Math.random()), D = spotD(m, st.U, st.B) + gauss(Math.random) * SP.SIG;
            if (ions.length < 90) ions.push({m, D, u: -0.32, h: Math.random()}); else land(D);
        }
        for (let i = ions.length - 1; i >= 0; i--) { const o = ions[i]; o.u += dt * 0.62; if (o.u >= 1 || (o.D > 0.76 && o.u > 0.62)) { ions.splice(i, 1); land(o.D); if (hits.length % 7 === 0) sound?.play("tick", {volume: 0.14, pitch: 1.7}); } }
        for (let i = flashes.length - 1; i >= 0; i--) if ((flashes[i].t += dt) > 0.35) flashes.splice(i, 1);
    }
    function background(g, W, H) {
        if (!bg) {
            bg = document.createElement("canvas"); bg.width = W; bg.height = H; const b = bg.getContext("2d");
            const wall = b.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, "#23303a"); wall.addColorStop(1, "#121a20"); b.fillStyle = wall; b.fillRect(0, 0, W, H);
            const cx = SP.X0 + 0.37 * SP.S, R = 0.385 * SP.S;
            b.fillStyle = "rgba(0,0,0,.4)"; b.beginPath(); b.arc(cx + 5, SP.Y0 + 8, R + 16, Math.PI, 0); b.closePath(); b.fill();
            const st = b.createRadialGradient(cx - 120, SP.Y0 - 330, 60, cx, SP.Y0, R + 20); st.addColorStop(0, "#74838f"); st.addColorStop(1, "#33404b");
            b.fillStyle = st; b.beginPath(); b.arc(cx, SP.Y0, R + 14, Math.PI, 0); b.closePath(); b.fill();
            const v = b.createRadialGradient(cx, SP.Y0 - 120, 40, cx, SP.Y0, R); v.addColorStop(0, "#12232b"); v.addColorStop(1, "#070d11");
            b.fillStyle = v; b.beginPath(); b.arc(cx, SP.Y0, R, Math.PI, 0); b.closePath(); b.fill();
            b.save(); b.beginPath(); b.arc(cx, SP.Y0, R - 8, Math.PI, 0); b.closePath(); b.clip(); b.strokeStyle = b.fillStyle = "rgba(251,191,36,.30)"; b.lineWidth = 1.4;
            for (let x = cx - R; x < cx + R; x += 74) for (let y = SP.Y0 - 42; y > SP.Y0 - R; y -= 74) { b.beginPath(); b.arc(x + 20, y, 6.5, 0, 6.283); b.stroke(); b.beginPath(); b.arc(x + 20, y, 2, 0, 6.283); b.fill(); }
            b.restore();
            // detektor lövhəsi
            const pl = b.createLinearGradient(0, SP.Y0, 0, SP.Y0 + 16); pl.addColorStop(0, "#dbe4ea"); pl.addColorStop(1, "#6b7a86"); b.fillStyle = pl; draw.roundRect(b, SP.X0 + 30, SP.Y0, SP.MAX * SP.S - 20, 14, 3); b.fill();
            b.fillStyle = "rgba(6,11,15,.75)"; draw.roundRect(b, SP.X0 + 60, HT - 8, SP.MAX * SP.S - 50, HB - HT + 30, 8); b.fill();
            b.font = draw.font(13, 600); b.textAlign = "center";
            for (let c = 10; c <= 70; c += 10) { b.fillStyle = "rgba(148,163,184,.25)"; b.fillRect(PX_D(c / 100), HT - 4, 1, HB - HT + 4); b.fillStyle = "#94a3b8"; b.fillText(`${c} sm`, PX_D(c / 100), HB + 16); }
            // ion mənbəyi
            const x = SP.X0, s = b.createLinearGradient(x - 40, 0, x + 40, 0); s.addColorStop(0, "#475563"); s.addColorStop(0.4, "#d6dee5"); s.addColorStop(1, "#3a4652");
            b.fillStyle = s; draw.roundRect(b, x - 38, 640, 76, 66, 10); b.fill(); b.fillStyle = "#0d141a"; b.beginPath(); b.arc(x, 672, 20, 0, 6.283); b.fill();
            for (let i = 0; i < 3; i++) { b.fillStyle = "#c08a52"; draw.roundRect(b, x - 32, 566 + i * 24, 26, 9, 3); b.fill(); draw.roundRect(b, x + 6, 566 + i * 24, 26, 9, 3); b.fill(); }
            b.strokeStyle = "rgba(192,138,82,.6)"; b.lineWidth = 2; b.beginPath(); b.moveTo(x - 32, 571); b.lineTo(x - 52, 571); b.lineTo(x - 52, 672); b.lineTo(x - 38, 672); b.stroke();
        }
        g.drawImage(bg, 0, 0, W, H);
    }
    function render(g, st, t) {
        const el = ELEMENTS[st.el], col = el.color;
        const gl = g.createRadialGradient(SP.X0, 672, 2, SP.X0, 672, 24); gl.addColorStop(0, "#ffffff"); gl.addColorStop(0.4, fx.rgba(col, 0.8)); gl.addColorStop(1, fx.rgba(col, 0)); g.fillStyle = gl; g.globalAlpha = 0.8 + 0.2 * Math.sin(t * 9); g.beginPath(); g.arc(SP.X0, 672, 24, 0, 6.283); g.fill(); g.globalAlpha = 1;
        g.save(); g.beginPath(); g.arc(SP.X0 + 0.37 * SP.S, SP.Y0, 0.385 * SP.S - 2, Math.PI, 0); g.closePath(); g.clip();
        const tot = el.iso.reduce((n, i) => n + i[1], 0);
        el.iso.forEach(([m, w], i) => { const R = spotD(m, st.U, st.B) / 2 * SP.S; if (R > 2000) return; g.strokeStyle = fx.rgba(fx.mix(col, "#ffffff", i * 0.22), 0.12 + 0.4 * Math.sqrt(w / tot)); g.lineWidth = 3; g.beginPath(); g.arc(SP.X0 + R, SP.Y0, R, Math.PI, 0); g.stroke(); });
        g.restore();
        g.strokeStyle = fx.rgba(col, 0.5); g.lineWidth = 3; g.beginPath(); g.moveTo(SP.X0, 650); g.lineTo(SP.X0, SP.Y0); g.stroke();
        g.fillStyle = "#ffffff";
        for (const o of ions) {
            const R = o.D / 2 * SP.S; let x = SP.X0, y;
            if (o.u < 0) y = SP.Y0 + 110 * (o.u / -0.32) ** 1.6; else { const a = Math.PI * (1 - o.u); x = SP.X0 + R + R * Math.cos(a); y = SP.Y0 - R * Math.sin(a); if (y < 84 || x > 1130) continue; }
            g.globalAlpha = 0.9; g.beginPath(); g.arc(x, y, 2.6, 0, 6.283); g.fill();
        }
        g.globalAlpha = 1;
        for (const f of flashes) { const a = 1 - f.t / 0.35; g.fillStyle = fx.rgba(fx.mix(col, "#ffffff", 0.5), a); g.beginPath(); g.ellipse(PX_D(f.D), SP.Y0, 4 + f.t * 16, 3 + f.t * 26, 0, 0, 6.283); g.fill(); }
        let max = 12; for (const v of bins) if (v > max) max = v;
        g.fillStyle = col; for (let i = 0; i < bins.length; i++) if (bins[i]) { const h = Math.max(1.5, bins[i] / max * (HB - HT - 4)); g.fillRect(PX_D(i * SP.BIN), HB - h, SP.S * SP.BIN, h); }
        // rəqəmsal lövhəciklər
        [["U", `${kit.fmt(st.U / 1000, 2)} kV`, "#a7f3d0"], ["B", `${kit.fmt(st.B * 1000, 0)} mT`, "#fde68a"], ["İonlar", String(hits.length), "#e2e8f0"]].forEach(([n, v, c], i) => { draw.lcd(g, 30, 128 + i * 86, 128, 34, "", {}); g.font = "700 18px ui-monospace, Menlo, monospace"; g.textAlign = "right"; g.fillStyle = c; g.fillText(v, 150, 151 + i * 86); g.font = draw.font(14, 800); g.textAlign = "left"; g.fillStyle = "#cbd5e1"; g.fillText(n, 26, 115 + i * 86); });
        draw.tag(g, `Mənbə: ${el.name}`, 92, 610, {bg: "#0f172a", color: "#e2e8f0", border: "rgba(148,163,184,.35)"});
        loupe(g, st, t);
        const D0 = spotD(el.iso[0][0], st.U, st.B);
        if (D0 > SP.MAX || D0 < 0.05) draw.tag(g, D0 > SP.MAX ? "İonlar lövhədən kənara uçur: B-ni artırın və ya U-nu azaldın" : "Çevrə çox kiçikdir: B-ni azaldın", 650, 500, {bg: "#7f1d1d", color: "#fee2e2", border: "rgba(255,255,255,.2)", size: 14});
    }
    /** Lupa: göstəricinin ətrafı ±2 sm, 0,5 mm-lik zolaqlarla. */
    const zoom = new Uint16Array(80); let zoomAt = -1, zoomKey = "";
    function loupe(g, st, t) {
        const x = 984, y = 104, w = 200, h = 104, col = ELEMENTS[st.el].color, key = `${st.D}|${hits.length}`;
        if (key !== zoomKey && Math.abs(t - zoomAt) > 0.12) { zoomKey = key; zoomAt = t; zoom.fill(0); for (const v of hits) { const i = Math.floor((v - st.D + 0.02) / 0.0005); if (i >= 0 && i < 80) zoom[i]++; } }
        g.fillStyle = "rgba(6,11,15,.92)"; draw.roundRect(g, x, y, w, h, 8); g.fill(); g.strokeStyle = "rgba(250,204,21,.55)"; g.lineWidth = 1.4; g.stroke();
        let max = 8; for (const v of zoom) if (v > max) max = v;
        g.fillStyle = "rgba(250,204,21,.16)"; g.fillRect(x + w / 2 - SP.WIN / 0.04 * w, y + 4, SP.WIN / 0.02 * w, h - 8);
        g.fillStyle = col; for (let i = 0; i < 80; i++) if (zoom[i]) { const b = zoom[i] / max * (h - 34); g.fillRect(x + i * 2.5, y + h - 4 - b, 2.1, b); }
        g.font = draw.font(13, 700); g.textAlign = "center"; g.fillStyle = "#e2e8f0"; g.fillText("Lupa: göstərici ± 2 sm", x + w / 2, y + 18);
    }
    function cursor(g, st, {hovered, active}) {
        const x = PX_D(st.D), w = SP.WIN * SP.S;
        g.fillStyle = "rgba(250,204,21,.18)"; g.fillRect(x - w, HT - 6, w * 2, HB - HT + 6);
        g.strokeStyle = "#facc15"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, SP.Y0 + 2); g.lineTo(x, HB); g.stroke();
        g.fillStyle = hovered || active ? "#fde047" : "#facc15"; g.beginPath(); g.moveTo(x, SP.Y0 + 12); g.lineTo(x - 13, SP.Y0 - 8); g.lineTo(x + 13, SP.Y0 - 8); g.closePath(); g.fill(); g.strokeStyle = "#422006"; g.lineWidth = 1.5; g.stroke();
        draw.tag(g, `D = ${kit.fmt(st.D * 100, 2)} sm`, Math.max(320, Math.min(1000, x)), SP.Y0 - 28, {bg: "#422006", color: "#fef08a", size: 15, border: "rgba(250,204,21,.5)"});
    }
    /** Göstərici buraxılanda ən yaxın zirvənin mərkəzinə oturur. */
    function snap(D) { const wide = peakAt(hits, D, 0.002); if (wide.n < 8) return D; let best = 0, at = D; for (let d = D - 0.0018; d <= D + 0.0018; d += 0.0003) { const n = peakAt(hits, d, 0.0012).n; if (n > best) { best = n; at = d; } } return best >= 6 ? peakAt(hits, at, 0.0012).mean : D; }
    return {update, background, render, cursor, clear, snap, hits: () => hits, bins: () => bins, peak: D => peakAt(hits, D, SP.WIN),
        cursorHit: (p, st) => Math.abs(p.x - PX_D(st.D)) < 20 && p.y > SP.Y0 - 46 && p.y < HB + 6, cursorAt: p => Math.max(0.05, Math.min(SP.MAX, (p.x - SP.X0) / SP.S))};
}
