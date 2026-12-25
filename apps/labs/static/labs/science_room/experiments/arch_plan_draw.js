// Mənzil planı — rəsm: memar masası, vatman üzərində plan (döşəmə, divar, qapı, pəncərə, mebel),
// işıq / çıxış yolu / araba / yaş zona qatları, sağda yoxlama vərəqi və alət zolaqları.
import * as M from "./arch_plan_model.js";

export const PX = 62, X0 = 44, Y0 = 94;
export const X = x => X0 + x * PX, Y = y => Y0 + y * PX;
export const CARD = {x: 822, y: 62, w: 364, h: 536};
const FLOOR = {living: "#e6c79b", bed: "#dcc0a0", kitchen: "#d9e3e1", bath: "#c6dfe8", hall: "#e4ddd0"};
const PI2 = 6.28319;

export function createDraw(kit, W, H) {
    const {draw, fx} = kit, F = draw.font, layer = () => { const c = document.createElement("canvas"); c.width = W * 2; c.height = H * 2; const g = c.getContext("2d"); g?.scale(2, 2); return {c, g}; };
    const desk = layer(), sheet = layer(); if (desk.g) paintDesk(desk.g);
    const box = (g, x, y, w, h, r, fill, line, lw = 1) => { draw.roundRect(g, x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = lw; g.stroke(); } };

    function paintDesk(g) {
        const b = g.createLinearGradient(0, 0, W, H); b.addColorStop(0, "#3f5a5c"); b.addColorStop(1, "#243a3f"); g.fillStyle = b; g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(210,236,228,.08)"; g.lineWidth = 1; for (let x = 0; x < W; x += 31) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 31) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
        const l = g.createRadialGradient(330, 120, 30, 330, 120, 760); l.addColorStop(0, "rgba(255,238,196,.34)"); l.addColorStop(1, "rgba(255,238,196,0)"); g.fillStyle = l; g.fillRect(0, 0, W, H);
        g.fillStyle = "rgba(8,18,20,.38)"; g.fillRect(16, 66, 796, 542); g.fillStyle = "#fbf7ec"; g.fillRect(10, 58, 796, 542);                      // vatman
        g.lineWidth = 1; for (let i = 0; i <= 24 * 5 + 10; i++) { const x = X(-0.5 + i * 0.1); if (x > 806) break; g.strokeStyle = i % 5 ? "rgba(90,130,150,.07)" : "rgba(90,130,150,.16)"; g.beginPath(); g.moveTo(x, 58); g.lineTo(x, 600); g.stroke(); } for (let i = 0; i <= 90; i++) { const y = Y(-0.5 + i * 0.1); if (y > 600) break; g.strokeStyle = i % 5 ? "rgba(90,130,150,.07)" : "rgba(90,130,150,.16)"; g.beginPath(); g.moveTo(10, y); g.lineTo(806, y); g.stroke(); }
        g.fillStyle = "#54666c"; g.strokeStyle = "#54666c"; g.font = F(13, 700); g.textAlign = "center"; for (let m = 0; m <= 12; m++) { if (m % 2 === 0) g.fillText(`${m}`, X(m), 72); g.beginPath(); g.moveTo(X(m), 75); g.lineTo(X(m), 80); g.stroke(); } g.textAlign = "right"; for (let m = 0; m <= 8; m++) if (m % 2 === 0) g.fillText(`${m}`, 24, Y(m) + 5);
        for (const [x, y] of [[10, 58], [776, 58]]) { g.save(); g.translate(x + 15, y); g.rotate(x < 100 ? -0.7 : 0.7); g.fillStyle = "rgba(233,214,150,.75)"; g.fillRect(-24, -9, 48, 18); g.restore(); }
    }

    // ── planın sabit hissəsi: yalnız dəyişəndə çəkilir ────────────────────
    function render(p, ev) {
        const g = sheet.g; if (!g) return; g.clearRect(0, 0, W, H); const s = M.STEP * PX;
        for (const r of ev.list) {
            g.save(); g.beginPath(); for (const c of r.cells) g.rect(X0 + (c % M.NX) * s, Y0 + Math.floor(c / M.NX) * s, s + 0.4, s + 0.4); g.fillStyle = r.type ? FLOOR[r.type] : "#f1efe8"; g.fill(); g.clip();
            g.lineWidth = 1; if (r.type === "living" || r.type === "bed") { g.strokeStyle = "rgba(120,78,36,.22)"; for (let y = 0, k = 0; y < 8 * PX; y += 12, k++) { g.beginPath(); g.moveTo(X0, Y0 + y); g.lineTo(X(12), Y0 + y); g.stroke(); for (let x = (k * 41) % 90; x < 12 * PX; x += 90) { g.beginPath(); g.moveTo(X0 + x, Y0 + y); g.lineTo(X0 + x, Y0 + y + 12); g.stroke(); } } }
            else if (r.type) { const q = r.type === "hall" ? 31 : 18.6; g.strokeStyle = r.type === "hall" ? "rgba(110,96,70,.2)" : "rgba(60,110,130,.24)"; for (let x = 0; x <= 12 * PX; x += q) { g.beginPath(); g.moveTo(X0 + x, Y0); g.lineTo(X0 + x, Y(8)); g.stroke(); } for (let y = 0; y <= 8 * PX; y += q) { g.beginPath(); g.moveTo(X0, Y0 + y); g.lineTo(X(12), Y0 + y); g.stroke(); } }
            g.restore();
        }
        for (const it of p.items) furniture(g, it, ev.bad.has(p.items.indexOf(it)));
        const t = 17, wall = "#2d3640"; g.fillStyle = wall; g.fillRect(X0 - t, Y0 - t, 12 * PX + 2 * t, t); g.fillRect(X0 - t, Y(8), 12 * PX + 2 * t, t); g.fillRect(X0 - t, Y0, t, 8 * PX); g.fillRect(X(12), Y0, t, 8 * PX);
        for (const k of p.walls) { const [o, i, j] = k.split(":"), x = X(i * M.STEP), y = Y(j * M.STEP); g.fillStyle = "rgba(40,30,20,.14)"; if (o === "h") g.fillRect(x, y + 4, s, 5); else g.fillRect(x + 4, y, 5, s); }
        g.fillStyle = wall; for (const k of p.walls) { const [o, i, j] = k.split(":"), x = X(i * M.STEP), y = Y(j * M.STEP); if (o === "h") g.fillRect(x - 3.5, y - 3.5, s + 7, 7); else g.fillRect(x - 3.5, y - 3.5, 7, s + 7); }
        for (const w of p.windows) windowMark(g, w); for (const d of p.doors) door(g, d); door(g, {...M.ENTRY, flip: 0}, true);
        g.font = F(13, 700); g.textAlign = "center"; g.fillStyle = "#2d3640"; g.fillText("giriş", X(M.ENTRY.x) + 56, Y(8) - 8);
    }
    function windowMark(g, w) {
        const L = w.w * PX, h = w.o === "h"; g.save(); g.translate(X(w.x), Y(w.y)); if (!h) g.rotate(w.x < 0.1 ? -Math.PI / 2 : Math.PI / 2);
        g.fillStyle = "#e9f6fc"; g.fillRect(-L / 2, -17, L, 17); g.strokeStyle = "#2a86b8"; g.lineWidth = 2; g.strokeRect(-L / 2, -17, L, 17); g.beginPath(); g.moveTo(-L / 2, -8.5); g.lineTo(L / 2, -8.5); g.stroke(); g.restore();
    }
    /** flip: 0…3 — qapının açılma tərəfi və həncəsi. */
    function door(g, d, main) {
        const L = d.w * PX, f = d.flip || 0; g.save(); g.translate(X(d.x), Y(d.y)); if (d.o === "v") g.rotate(Math.PI / 2); g.fillStyle = main ? "#f6e3c0" : "#fbf7ec"; g.fillRect(-L / 2, main ? -1 : -5, L, main ? 19 : 10);
        const sx = f % 2 ? -1 : 1, sy = f > 1 ? 1 : -1; g.scale(sx, sy); g.strokeStyle = "rgba(168,84,34,.55)"; g.lineWidth = 1.4; g.setLineDash([4, 3]); g.beginPath(); g.arc(-L / 2, 0, L, 0, Math.PI / 2); g.stroke(); g.setLineDash([]);
        g.strokeStyle = "#a85422"; g.lineWidth = 4; g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(-L / 2, L); g.stroke(); g.restore();
    }
    function furniture(g, it, bad) {
        const k = M.ITEMS[it.k], w = k.w * PX, h = k.d * PX; g.save(); g.translate(X(it.x), Y(it.y)); g.rotate(it.r * Math.PI / 2); shape(g, it.k, w, h); if (bad) { g.strokeStyle = "#cf2b1d"; g.lineWidth = 3; g.strokeRect(-w / 2, -h / 2, w, h); } g.restore();
    }
    function shape(g, k, w, h) {
        const r = (x, y, a, b, q, c, l = "rgba(50,40,30,.6)") => box(g, x, y, a, b, q, c, l, 1.4), a = -w / 2, b = -h / 2; g.fillStyle = "rgba(40,26,12,.18)"; g.fillRect(a + 3, b + 4, w, h);
        if (k === "bed2") { r(a, b, w, h, 5, "#8a6243"); r(a + 3, b + 4, w - 6, h - 8, 5, "#f4f1ea"); r(a + 7, b + 8, w / 2 - 11, h * 0.18, 5, "#fff"); r(4, b + 8, w / 2 - 11, h * 0.18, 5, "#fff"); r(a + 3, b + h * 0.36, w - 6, h * 0.6, 5, "#7396a8"); }
        else if (k === "sofa") { r(a, b, w, h, 8, "#6d8a78"); r(a + 10, b + h * 0.3, w / 2 - 11, h * 0.66, 5, "#8faa98"); r(1, b + h * 0.3, w / 2 - 11, h * 0.66, 5, "#8faa98"); }
        else if (k === "table") { for (const x of [-0.28, 0.28]) for (const y of [-1, 1]) r(x * w - 9, y * h * 0.36 - 9, 18, 18, 5, "#c79a66"); r(a, b + 5, w, h - 10, 5, "#a9743f"); }
        else if (k === "wardrobe") { r(a, b, w, h, 2, "#b58a5c"); g.beginPath(); g.moveTo(0, b); g.lineTo(0, -b); g.moveTo(a + 4, 0); g.lineTo(-a - 4, 0); g.stroke(); }
        else if (k === "counter") { r(a, b, w, h, 2, "#e9ecec"); r(a + 10, b + 7, 34, h - 14, 5, "#b8c6cc"); r(w / 2 - 48, b + 4, 40, h - 8, 3, "#3b454d"); g.strokeStyle = "#d1603a"; g.lineWidth = 1.6; for (const [x, y] of [[-37, 11], [-19, 11], [-37, -9], [-19, -9]]) { g.beginPath(); g.arc(w / 2 + x, b + h / 2 + y - 1, 6, 0, PI2); g.stroke(); } }
        else if (k === "tub") { r(a, b, w, h, 6, "#fff"); r(a + 6, b + 6, w - 12, h - 12, 16, "#bfe0ee"); g.fillStyle = "#6b7a82"; g.beginPath(); g.arc(a + 16, 0, 3, 0, PI2); g.fill(); }
        else if (k === "toilet") { r(a, b, w, h * 0.3, 3, "#fff"); g.beginPath(); g.ellipse(0, h * 0.14, w * 0.44, h * 0.34, 0, 0, PI2); g.fillStyle = "#fff"; g.fill(); g.stroke(); g.beginPath(); g.ellipse(0, h * 0.16, w * 0.26, h * 0.22, 0, 0, PI2); g.fillStyle = "#cfe6ef"; g.fill(); }
        else { r(a, b, w, h, 5, "#fff"); g.beginPath(); g.ellipse(0, 2, w * 0.34, h * 0.3, 0, 0, PI2); g.fillStyle = "#bfe0ee"; g.fill(); g.stroke(); }
    }

    // ── canlı qatlar ──────────────────────────────────────────────────────
    function scene(g, p, ev, show, t) {
        g.drawImage(desk.c, 0, 0, W, H); g.drawImage(sheet.c, 0, 0, W, H); const s = M.STEP * PX;
        if (show.light) { for (let c = 0; c < ev.light.length; c++) { const k = ev.light[c], x = X0 + (c % M.NX) * s, y = Y0 + Math.floor(c / M.NX) * s; g.fillStyle = k > 0 ? `rgba(255,205,60,${0.14 + 0.52 * k})` : "rgba(38,48,84,.36)"; g.fillRect(x + 0.5, y + 0.5, s - 1, s - 1); } }
        if (show.zone) { const z = M.ZONE, x = X(z.x0), y = Y(z.y0), w = (z.x1 - z.x0) * PX, h = (z.y1 - z.y0) * PX; g.save(); g.beginPath(); g.rect(x, y, w, h); g.fillStyle = "rgba(38,120,180,.12)"; g.fill(); g.clip(); g.strokeStyle = "rgba(38,120,180,.4)"; g.lineWidth = 1.4; for (let i = -h; i < w; i += 16) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + h, y); g.stroke(); } g.restore(); g.setLineDash([9, 6]); g.strokeStyle = "#1c6ea8"; g.lineWidth = 2; g.strokeRect(x, y, w, h); g.setLineDash([]); }
        if (show.path && ev.path.length > 1) { const q = ev.path; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 7; const line = () => { g.beginPath(); q.forEach((v, i) => (i ? g.lineTo(X(v.x), Y(v.y)) : g.moveTo(X(v.x), Y(v.y)))); g.stroke(); }; line(); g.strokeStyle = "#c8421f"; g.lineWidth = 3.4; g.setLineDash([10, 8]); g.lineDashOffset = -t * 34; line(); g.setLineDash([]); g.lineDashOffset = 0; g.lineCap = "butt";
            const u = (t * 5.2) % (q.length + 6), i = Math.min(q.length - 1, Math.floor(u)), a = q[i], b = q[Math.min(q.length - 1, i + 1)], f = Math.min(1, u - i); person(g, X(a.x + (b.x - a.x) * f), Y(a.y + (b.y - a.y) * f)); draw.tag(g, `${kit.fmt(ev.far.far, 1)} m`, X(q[0].x), Y(q[0].y) - 24, {size: 14, bg: "#c8421f", color: "#fff"}); }
        if (show.chair) for (const r of ev.list) { if (r.area < 1) continue; if (r.turnAt) { const x = X(r.turnAt.x), y = Y(r.turnAt.y); g.fillStyle = "rgba(28,138,75,.14)"; g.strokeStyle = "#1c8a4b"; g.lineWidth = 2.4; g.setLineDash([7, 5]); g.lineDashOffset = -t * 16; g.beginPath(); g.arc(x, y, 0.75 * PX, 0, PI2); g.fill(); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0; chair(g, x, y, t * 0.6); } else draw.tag(g, "arabaya dar", X(r.cx), Y(r.cy) + 34, {size: 13, bg: "#cf2b1d", color: "#fff"}); }
        for (const r of ev.list) { if (r.area < 1) continue; const x = X(r.cx), y = Y(r.cy); g.textAlign = "center"; g.font = F(14, 800); const w = Math.max(g.measureText(r.label).width, 56) + 16; box(g, x - w / 2, y - 20, w, 38, 8, "rgba(255,253,246,.88)", r.type ? "rgba(45,54,64,.3)" : "#cf8a12"); g.fillStyle = r.type ? "#26303a" : "#8a5200"; g.fillText(r.label, x, y - 4); g.font = F(13, 700); g.fillStyle = "#4a5660"; g.fillText(`${kit.fmt(r.area, 1)} m²`, x, y + 12); }
        if (show.zone) draw.tag(g, "aşağı mərtəbənin yaş zonası", X((M.ZONE.x0 + M.ZONE.x1) / 2), Y(M.ZONE.y0) + 14, {size: 13, bg: "#1c6ea8", color: "#fff"});
    }
    function person(g, x, y) { g.fillStyle = "rgba(30,20,10,.25)"; g.beginPath(); g.ellipse(x + 3, y + 4, 13, 9, 0, 0, PI2); g.fill(); g.fillStyle = "#c8421f"; g.beginPath(); g.ellipse(x, y, 13, 8, 0, 0, PI2); g.fill(); g.fillStyle = "#3a2a1e"; g.beginPath(); g.arc(x, y, 6.5, 0, PI2); g.fill(); }
    function chair(g, x, y, a) { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = "#1c8a4b"; g.fillRect(-13, -17, 5, 30); g.fillRect(8, -17, 5, 30); box(g, -9, -11, 18, 22, 5, "#2e5b46"); g.fillStyle = "#f1d2b0"; g.beginPath(); g.arc(0, -1, 6, 0, PI2); g.fill(); g.restore(); }

    function mark(g, x, y, ok) { g.strokeStyle = ok ? "#1c8a4b" : "#b9362a"; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); if (ok) { g.moveTo(x - 6, y); g.lineTo(x - 2, y + 5); g.lineTo(x + 7, y - 6); } else { g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); } g.stroke(); g.lineCap = "butt"; }
    function card(g, ev) {
        const c = CARD; g.fillStyle = "rgba(8,18,20,.38)"; g.fillRect(c.x + 6, c.y + 8, c.w, c.h); box(g, c.x, c.y, c.w, c.h, 6, "#fffdf6", "#c9bfa6"); g.fillStyle = "#c8421f"; g.fillRect(c.x, c.y, 6, c.h);
        const n = Object.values(ev.checks).filter(Boolean).length; g.textAlign = "left"; g.font = F(16, 800); g.fillStyle = "#26303a"; g.fillText("Yoxlama vərəqi", c.x + 20, c.y + 27); g.textAlign = "right"; g.fillStyle = n === 8 ? "#1c8a4b" : "#8a5200"; g.fillText(`${n} / 8`, c.x + c.w - 16, c.y + 27);
        const cols = [c.x + 20, c.x + 184, c.x + 262, c.x + 346]; let y = c.y + 50; g.font = F(13, 700); g.fillStyle = "#5b6770"; g.textAlign = "left"; g.fillText("Otaq", cols[0], y); g.textAlign = "right"; g.fillText("m²", cols[1], y); g.fillText("pəncərə", cols[2], y); g.fillText("işıqlı", cols[3], y);
        const list = ev.list.slice().sort((a, b) => b.area - a.area).slice(0, 7), col = ok => (ok ? "#1c7a43" : "#b9362a");
        for (const r of list) { y += 22; const L = r.type && M.TYPES[r.type].light; g.textAlign = "left"; g.font = F(14, 700); g.fillStyle = r.type ? "#26303a" : "#8a5200"; g.fillText(r.label, cols[0], y); g.textAlign = "right"; g.fillStyle = r.type ? col(r.okArea) : "#5b6770"; g.fillText(kit.fmt(r.area, 1), cols[1], y); g.fillStyle = L ? col(r.ratio >= M.NORM.ratio - 1e-6) : "#5b6770"; g.fillText(r.window ? `1:${kit.fmt(r.area / r.window, 1)}` : "—", cols[2], y); g.fillStyle = L ? col(r.lit >= M.NORM.lit - 1e-6) : "#5b6770"; g.fillText(`${Math.round(r.lit * 100)} %`, cols[3], y); }
        y = c.y + 230; g.strokeStyle = "#d9d0ba"; g.lineWidth = 1; g.beginPath(); g.moveTo(c.x + 16, y); g.lineTo(c.x + c.w - 12, y); g.stroke();
        const K = ev.checks, f = kit.fmt, rows = [[K.rooms, "5 növ otaq, hamısı adlı"], [K.area, "Sahə: 16 / 10 / 8 / 3,5 m²"], [K.light, "Pəncərə ≥ 1:8, işıqlı ≥ 70 %"], [K.hall, "Dəhlizin eni ≥ 1,2 m", ev.narrow ? f(ev.narrow, 1) : ""], [K.exit, "Çıxış yolu ≤ 14 m", ev.list.some(r => !r.reach) ? "yol yoxdur" : f(ev.far.far, 1)], [K.wet, "Hamam yaş zonada ≥ 80 %", ev.wetShare ? `${Math.round(ev.wetShare * 100)} %` : ""], [K.items, "Mebel yerindədir, toxunmur", ev.bad.size ? `${ev.bad.size} xəta` : ""], [K.chair, "Araba dönür: Ø 1,5 m"]];
        rows.forEach(([ok, t, v], i) => { const yy = y + 23 + i * 24.5; mark(g, c.x + 28, yy - 5, ok); g.textAlign = "left"; g.font = F(14, 600); g.fillStyle = "#26303a"; g.fillText(t, c.x + 46, yy); if (v) { g.textAlign = "right"; g.font = F(14, 800); g.fillStyle = col(ok); g.fillText(v, c.x + c.w - 16, yy); } });
    }
    function button(g, b, on, hot, icon) {
        box(g, b.x, b.y, b.w, b.h, 9, on ? "#fff3d8" : hot ? "#4b6b6e" : "rgba(18,34,38,.86)", on ? "#e59a2c" : "rgba(200,226,220,.35)", on ? 2.4 : 1.2);
        if (icon) { g.save(); g.translate(b.x + b.w / 2, b.y + 19); const k = M.ITEMS[icon], q = Math.min(0.42, 30 / (k.d * PX)); g.scale(q, q); shape(g, icon, k.w * PX, k.d * PX); g.restore(); g.font = F(13, 700); g.textAlign = "center"; g.fillStyle = on ? "#4d3208" : "#eef7f4"; g.fillText(b.label, b.x + b.w / 2, b.y + b.h - 6); return; }
        g.font = F(14, 700); g.textAlign = "center"; g.fillStyle = on ? "#4d3208" : "#eef7f4"; g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 5);
    }
    return {render, scene, card, button, furniture, door, windowMark};
}
