// Heykəl düzəltmə · səhnənin üstündəki 2D qat: alətlər, «Yon / Döndər», güzgü, çarx, geri/irəli, siluet pəncərəsi, vəziyyət sətri.
// Ölçülər CSS pikselidir: telefonda toxunma hədəfi ən azı 44 px.
import {INK, ACCENT} from "./design_ui.js";
import {SIL} from "./design_sculpt_model.js";
export const TOOL_NAMES = {add: "Əlavə et", carve: "Yon", smooth: "Hamarla", pinch: "Sıx", grab: "Dart", knife: "Bıçaq"};
const SHORT = {add: "Əlavə", carve: "Yon", smooth: "Hamar", pinch: "Sıx", grab: "Dart", knife: "Bıçaq"};

/** 24×24 xətt işarələri. */
const ICON = {
    add(g) { g.arc(12, 16, 7, Math.PI, 0); g.moveTo(3, 16); g.lineTo(21, 16); g.moveTo(12, 1.5); g.lineTo(12, 7); g.moveTo(9.2, 4.2); g.lineTo(14.8, 4.2); },
    carve(g) { g.moveTo(3, 16); g.lineTo(7, 16); g.arc(12, 16, 5, Math.PI, 0, true); g.lineTo(21, 16); g.moveTo(12, 3); g.lineTo(12, 12); g.moveTo(9, 9.4); g.lineTo(12, 12.4); g.lineTo(15, 9.4); },
    smooth(g) { g.moveTo(2, 9); g.bezierCurveTo(6, 3, 8, 15, 12, 9); g.bezierCurveTo(16, 3, 18, 15, 22, 9); g.moveTo(2, 18); g.lineTo(22, 18); },
    pinch(g) { g.moveTo(2, 12); g.lineTo(9, 12); g.moveTo(6, 8.6); g.lineTo(9.4, 12); g.lineTo(6, 15.4); g.moveTo(22, 12); g.lineTo(15, 12); g.moveTo(18, 8.6); g.lineTo(14.6, 12); g.lineTo(18, 15.4); g.moveTo(12, 5); g.lineTo(12, 19); },
    grab(g) { g.moveTo(3, 20); g.bezierCurveTo(8, 20, 9, 14, 12, 10); g.bezierCurveTo(14, 14, 16, 20, 21, 20); g.moveTo(12, 8); g.lineTo(12, 2); g.moveTo(9, 4.8); g.lineTo(12, 1.8); g.lineTo(15, 4.8); },
    knife(g) { g.moveTo(3, 8); g.lineTo(10, 8); g.lineTo(12, 18); g.lineTo(14, 8); g.lineTo(21, 8); },
    mirror(g) { g.moveTo(12, 2); g.lineTo(12, 22); g.moveTo(9, 6); g.lineTo(3, 18); g.lineTo(9, 18); g.closePath(); g.moveTo(15, 6); g.lineTo(21, 18); g.lineTo(15, 18); g.closePath(); },
    wheel(g) { g.ellipse(12, 17, 9, 3.6, 0, 0, 6.2832); g.moveTo(8, 14); g.bezierCurveTo(5, 9, 10, 8, 9, 3); g.lineTo(15, 3); g.bezierCurveTo(14, 8, 19, 9, 16, 14); },
    undo(g) { g.moveTo(8, 4); g.lineTo(3.5, 8.5); g.lineTo(8, 13); g.moveTo(3.5, 8.5); g.lineTo(14, 8.5); g.arc(14, 14, 5.5, -Math.PI / 2, Math.PI / 2); g.lineTo(9, 19.5); },
    redo(g) { g.moveTo(16, 4); g.lineTo(20.5, 8.5); g.lineTo(16, 13); g.moveTo(20.5, 8.5); g.lineTo(10, 8.5); g.arc(10, 14, 5.5, -Math.PI / 2, Math.PI / 2, true); g.lineTo(15, 19.5); },
};

/** get() → {tool, turn, mirror, wheel, canUndo, canRedo, status, tone, iou, sil}; act(ad, dəyər). */
export function createHud(kit, {phone, get, act}) {
    const {draw} = kit, font = (s, w = 700) => draw.font(s, w); let hover = null, inset = null, insetKey = null;
    function layout(w, h) {
        const out = [], T = Object.keys(TOOL_NAMES), b = 44, m = phone ? 8 : 12;
        const sw = phone ? 76 : 88; out.push({id: "turn", v: false, x: m, y: m, w: sw, h: b, text: "Yon", on: s => !s.turn}, {id: "turn", v: true, x: m + sw, y: m, w: sw, h: b, text: "Döndər", on: s => s.turn});
        out.push({id: "undo", x: w - m - 2 * b - 6, y: m, w: b, h: b, icon: "undo", off: s => !s.canUndo}, {id: "redo", x: w - m - b, y: m, w: b, h: b, icon: "redo", off: s => !s.canRedo});
        const tw = phone ? 92 : 104, x0 = phone ? m : m + 2 * sw + 10, y0 = phone ? m + b + 6 : m, side = phone;
        out.push({id: "mirror", x: x0, y: y0, w: tw, h: b, icon: "mirror", text: "Güzgü", on: s => s.mirror}, {id: "wheel", x: side ? x0 : x0 + tw + 6, y: side ? y0 + b + 6 : y0, w: tw, h: b, icon: "wheel", text: "Çarx", on: s => s.wheel});
        if (phone) { const g = 4, cw = (w - 2 * m - g * 5) / 6; T.forEach((t, i) => out.push({id: "tool", v: t, x: m + i * (cw + g), y: h - m - 58, w: cw, h: 58, icon: t, text: SHORT[t], col: true, on: s => s.tool === t && !s.wheel, dim: s => s.wheel})); }
        else { const y1 = m + b + 12, ch = Math.min(60, (h - y1 - m - 25) / 6); T.forEach((t, i) => out.push({id: "tool", v: t, x: m, y: y1 + i * (ch + 5), w: 76, h: ch, icon: t, text: SHORT[t], col: ch >= 48, on: s => s.tool === t && !s.wheel, dim: s => s.wheel})); }
        return out;
    }
    const at = (x, y, w, h) => layout(w, h).find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || null;
    function icon(g, name, x, y, s, color) { g.save(); g.translate(x, y); g.scale(s / 24, s / 24); g.beginPath(); ICON[name](g); g.strokeStyle = color; g.lineWidth = 2; g.lineCap = g.lineJoin = "round"; g.stroke(); g.restore(); }
    function pill(g, s, w, y) {                               // telefonda sağda, «Güzgü» ilə bir sırada
        g.font = font(phone ? 14 : 15, 650); let t = s.status; const max = w - (phone ? 116 : 550); while (t.length > 8 && g.measureText(t).width > max - 24) t = t.slice(0, -2) + "…"; const tw = g.measureText(t).width + 26, x = w - tw - (phone ? 8 : 118);
        g.fillStyle = "rgba(251,248,241,.92)"; draw.roundRect(g, x, y, tw, 30, 15); g.fill(); g.strokeStyle = s.tone || "rgba(31,42,55,.2)"; g.lineWidth = s.tone ? 2 : 1; g.stroke(); g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x + tw / 2, y + 16);
    }
    /** Siluet müqayisəsi: ortaq — yaşıl, çatmayan — mavi, artıq — qırmızı. */
    function sil(g, s, w, h) {
        const {w: W, h: H} = SIL; if (!inset) { inset = document.createElement("canvas"); inset.width = W * 2; inset.height = H; }
        if (insetKey !== s.sil) {
            insetKey = s.sil; const c = inset.getContext("2d"); if (!c?.createImageData) return; const im = c.createImageData(W * 2, H), C = [null, [47, 127, 208], [214, 73, 51], [58, 150, 104]];
            for (let k = 0; k < 2; k++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = j * W + i, v = C[s.sil[0][k][q] * 2 + s.sil[1][k][q]]; if (!v) continue; const o = ((H - 1 - j) * W * 2 + k * W + i) * 4; im.data.set([...v, 235], o); }
            c.putImageData(im, 0, 0);
        }
        const bw = phone ? 132 : 236, bh = phone ? 94 : 176, x = w - bw - (phone ? 8 : 12), y = phone ? h - 74 - bh : 66; g.fillStyle = "rgba(251,248,241,.93)"; draw.roundRect(g, x, y, bw, bh, 12); g.fill(); g.strokeStyle = "rgba(31,42,55,.22)"; g.lineWidth = 1; g.stroke();
        const ih = bw / 2 * H / W; g.imageSmoothingEnabled = true; g.drawImage(inset, x + 4, y + 6, bw - 8, ih); g.textBaseline = "alphabetic"; g.textAlign = "center"; g.fillStyle = INK;
        g.font = font(phone ? 14 : 15, 800); g.fillText(`Üst-üstə: ${Math.round(s.iou)} %`, x + bw / 2, y + bh - (phone ? 10 : 33)); if (!phone) { g.font = font(13, 600); g.fillText("öndən", x + bw * 0.25, y + bh - 53); g.fillText("yandan", x + bw * 0.75, y + bh - 53); g.fillStyle = "#235f9e"; g.fillText("mavi — çatmır", x + bw * 0.28, y + bh - 11); g.fillStyle = ACCENT; g.fillText("qırmızı — artıq", x + bw * 0.74, y + bh - 11); }
    }
    return {
        at, get hover() { return hover; }, setHover(r) { const k = r ? r.id + r.v : null, was = hover; hover = k; return was !== k; }, press(r) { act(r.id, r.v); },
        paint(canvas, {w, h, dpr}) {
            const g = canvas.getContext("2d"); if (!g) return; const s = get(); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
            for (const r of layout(w, h)) {
                const on = r.on?.(s), off = r.off?.(s), hot = hover === r.id + r.v; g.globalAlpha = off ? 0.45 : r.dim?.(s) ? 0.55 : 1;
                g.fillStyle = on ? (r.id === "tool" || r.id === "turn" ? INK : ACCENT) : hot ? "#ffffff" : "rgba(251,248,241,.92)"; draw.roundRect(g, r.x, r.y, r.w, r.h, 11); g.fill(); g.strokeStyle = on ? "rgba(255,255,255,.5)" : "rgba(31,42,55,.24)"; g.lineWidth = 1.3; g.stroke();
                const c = on ? "#fff" : INK; g.fillStyle = c; g.textAlign = "center"; g.textBaseline = "middle"; g.font = font(phone && r.col ? Math.min(14, r.w / 4) : 15);
                if (r.icon && r.text && r.col) { icon(g, r.icon, r.x + r.w / 2 - 12, r.y + 7, 24, c); g.fillText(r.text, r.x + r.w / 2, r.y + r.h - 13); }
                else if (r.icon && r.text) { const small = r.h < 40, iw = small ? 0 : 22; if (iw) icon(g, r.icon, r.x + 9, r.y + r.h / 2 - 11, 22, c); g.fillText(r.text, r.x + r.w / 2 + iw / 2, r.y + r.h / 2 + 1); }
                else if (r.icon) icon(g, r.icon, r.x + r.w / 2 - 11, r.y + r.h / 2 - 11, 22, c); else g.fillText(r.text, r.x + r.w / 2, r.y + r.h / 2 + 1);
            }
            g.globalAlpha = 1; if (s.sil) sil(g, s, w, h); if (!phone || !s.sil) pill(g, s, w, phone ? 64 : 19);   // telefonda nümunənin təpəsi örtülməsin
        },
    };
}
