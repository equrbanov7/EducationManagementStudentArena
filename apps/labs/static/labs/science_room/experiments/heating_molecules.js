// Fizika · İstilik və hal dəyişməsi — «Molekullar» pəncərəsi (PhET «States of Matter» üslubunda).
// 120 hissəcik nümunənin HAZIRKI halını göstərir: bərk — qəfəs düyünləri ətrafında rəqs (amplituda ~ √T),
// maye — bir-birinə toxunan, sürüşən topa, qaz — sərbəst uçuş (sürət ~ √T). Hal dəyişməsi zamanı
// temperatur (kinetik enerji zolağı) sabit qalır, amma əriyən/buxarlanan pay artdıqca hissəciklər
// qəfəsdən/mayedən qopur — verilən enerji rabitələri qırmağa gedir (potensial enerji zolağı böyüyür).
// Bu, illüstrativ Lanjeven dinamikasıdır: paylar (bərk/maye/qaz) və T birbaşa əsas modeldən gəlir.
const N = 120, COLS = 15, A = 13, R0 = 12.5;
const BOX = {x: 10, y: 30, w: 216, h: 176};

export function createMolecules(fx, draw) {
    const ps = [];
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
    function build() {
        ps.length = 0;
        const rows = N / COLS, x0 = (BOX.w - (COLS - 0.5) * A) / 2;
        for (let i = 0; i < N; i++) {
            const r = Math.floor(i / COLS), c = i % COLS;
            const sx = x0 + c * A + (r % 2) * A / 2, sy = BOX.h - 7 - r * A * 0.866;
            ps.push({x: sx, y: sy, vx: 0, vy: 0, sx, sy, state: 0, key: r + Math.random() * 1.6 + Math.abs(c - 7) * 0.12, gk: Math.random(), out: 0});
        }
        const byMelt = ps.slice().sort((a, b) => b.key - a.key);          // yuxarı sıralar və kənarlar əvvəl əriyir
        byMelt.forEach((p, i) => { p.rm = (i + 0.5) / N; });
        const byGas = ps.slice().sort((a, b) => a.gk - b.gk);
        byGas.forEach((p, i) => { p.rg = (i + 0.5) / N; });
    }
    build();
    let view = null, shown = "";

    /** v: {id, color, solid, liquid, gas, lost (paylar 0..1), Tk, kin 0..1, pot 0..1, caption, title} və ya null */
    function update(dt, v) {
        view = v;
        if (!v) return;
        if (v.id !== shown) { shown = v.id; build(); }
        dt = Math.min(dt, 1 / 30);
        if (dt <= 0) return;
        const kT = Math.max(0.15, v.Tk / 300), melted = 1 - v.solid;
        for (const p of ps) {
            const st = p.rg < v.lost ? 3 : p.rg < v.lost + v.gas ? 2 : p.rm < melted ? 1 : 0;
            if (st !== p.state) {
                if (st === 2) { p.vy = -120 - Math.random() * 80; p.vx = (Math.random() - 0.5) * 160; if (p.state === 3) { p.y = -4; p.vy = 90; p.x = Math.random() * BOX.w; } }
                if (st === 3) { p.vy = -200; }
                p.state = st;
            }
        }
        const sub = 2, h = dt / sub;
        for (let k = 0; k < sub; k++) {
            for (let i = 0; i < N; i++) {                                    // cüt qarşılıqlı təsir (yalnız bərk/maye)
                const a = ps[i];
                if (a.state > 1) continue;
                for (let j = i + 1; j < N; j++) {
                    const b = ps[j];
                    if (b.state > 1) continue;
                    const dx = b.x - a.x, dy = b.y - a.y;
                    if (dx > 20 || dx < -20 || dy > 20 || dy < -20) continue;
                    const r = Math.hypot(dx, dy) || 0.01;
                    if (r > 19) continue;
                    const f = r < R0 ? 900 * (R0 - r) : -55 * (r - R0) * (1 - (r - R0) / 6.5);
                    const fx_ = (dx / r) * f * h, fy_ = (dy / r) * f * h;
                    a.vx -= fx_; a.vy -= fy_; b.vx += fx_; b.vy += fy_;
                }
            }
            for (const p of ps) {
                if (p.state === 0) {                                         // bərk: düyünə bağlı yay + istilik rəqsi
                    const amp = 60 * Math.sqrt(kT);
                    p.vx += (-420 * (p.x - p.sx) - 7 * p.vx) * h + gauss() * amp * Math.sqrt(h);
                    p.vy += (-420 * (p.y - p.sy) - 7 * p.vy) * h + gauss() * amp * Math.sqrt(h);
                } else if (p.state === 1) {                                  // maye: ağırlıq + sürtünmə + istilik təkanları
                    const amp = 150 * Math.sqrt(kT);
                    p.vx += -4.5 * p.vx * h + gauss() * amp * Math.sqrt(h);
                    p.vy += (300 - 4.5 * p.vy) * h + gauss() * amp * Math.sqrt(h);
                } else if (p.state === 2) {                                  // qaz: sərbəst uçuş, sürət ~ √T
                    const sp = Math.hypot(p.vx, p.vy) || 1, want = 150 * Math.sqrt(kT);
                    const s = 1 + (want / sp - 1) * Math.min(1, h * 4);
                    p.vx *= s; p.vy *= s;
                } else { p.vy -= 200 * h; p.out = Math.min(1, p.out + h * 2); }
                if (p.state !== 3) p.out = Math.max(0, p.out - h * 3);
                p.x += p.vx * h; p.y += p.vy * h;
                if (p.x < 5) { p.x = 5; p.vx = Math.abs(p.vx) * 0.9; } else if (p.x > BOX.w - 5) { p.x = BOX.w - 5; p.vx = -Math.abs(p.vx) * 0.9; }
                if (p.y > BOX.h - 5) { p.y = BOX.h - 5; p.vy = -Math.abs(p.vy) * (p.state === 2 ? 0.95 : 0.3); }
                if (p.state !== 3 && p.y < 5) { p.y = 5; p.vy = Math.abs(p.vy) * 0.9; }
            }
        }
    }

    function bar(g, x, y, h, frac, color, label) {
        g.fillStyle = "rgba(255,255,255,.10)"; g.beginPath(); g.roundRect(x, y, 16, h, 5); g.fill();
        const bh = Math.max(3, h * fx.clamp(frac, 0, 1));
        g.fillStyle = color; g.beginPath(); g.roundRect(x, y + h - bh, 16, bh, 5); g.fill();
        g.font = draw.font(9.5, 700); g.fillStyle = "#cbd5e1"; g.textAlign = "center"; g.fillText(label, x + 8, y + h + 13);
    }

    function render(g, ox, oy, w, hgt) {
        g.save(); g.translate(ox, oy);
        g.fillStyle = "rgba(15,23,42,.18)"; g.beginPath(); g.roundRect(4, 6, w, hgt, 14); g.fill();
        g.fillStyle = "#0f172a"; g.beginPath(); g.roundRect(0, 0, w, hgt, 14); g.fill();
        g.font = draw.font(13, 800); g.fillStyle = "#f8fafc"; g.textAlign = "left"; g.fillText("Molekullar", 12, 20);
        g.font = draw.font(11, 600); g.fillStyle = "#93c5fd"; g.textAlign = "right"; g.fillText(view?.title || "", w - 12, 20);
        g.fillStyle = "#111c33"; g.beginPath(); g.roundRect(BOX.x, BOX.y, BOX.w, BOX.h, 8); g.fill();
        g.strokeStyle = "rgba(148,163,184,.35)"; g.lineWidth = 1; g.stroke();
        if (!view) {
            g.font = draw.font(12, 600); g.fillStyle = "#94a3b8"; g.textAlign = "center";
            g.fillText("Qaba maddə qoyun —", BOX.x + BOX.w / 2, BOX.y + BOX.h / 2 - 6);
            g.fillText("molekullar burada görünəcək", BOX.x + BOX.w / 2, BOX.y + BOX.h / 2 + 12);
            g.restore(); return;
        }
        g.save(); g.beginPath(); g.rect(BOX.x, BOX.y - 14, BOX.w, BOX.h + 14); g.clip();
        g.translate(BOX.x, BOX.y);
        const dark = fx.mix(view.color, "#0b1020", 0.35), light = fx.mix(view.color, "#ffffff", 0.55);
        if (view.solid > 0.02) {                                              // qəfəs rabitələri (yalnız bərk qonşular)
            g.strokeStyle = fx.rgba(view.color, 0.28); g.lineWidth = 1; g.beginPath();
            for (let i = 0; i < N; i++) {
                const a = ps[i]; if (a.state !== 0) continue;
                for (const j of [i + 1, i + COLS]) { const b = ps[j]; if (!b || b.state !== 0 || (j === i + 1 && (j % COLS) === 0)) continue; g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
            }
            g.stroke();
        }
        for (const p of ps) {
            if (p.state === 3 && p.out >= 1) continue;
            g.globalAlpha = 1 - p.out;
            g.fillStyle = p.state === 2 ? light : view.color; g.beginPath(); g.arc(p.x, p.y, 5.2, 0, 6.283); g.fill();
            g.strokeStyle = dark; g.lineWidth = 1; g.stroke();
            g.fillStyle = "rgba(255,255,255,.75)"; g.beginPath(); g.arc(p.x - 1.6, p.y - 1.8, 1.5, 0, 6.283); g.fill();
        }
        g.globalAlpha = 1; g.restore();
        bar(g, 236, 34, 150, view.kin, "#fb923c", "Kin.");
        bar(g, 264, 34, 150, view.pot, "#a78bfa", "Pot.");
        g.font = draw.font(9, 600); g.fillStyle = "#94a3b8"; g.textAlign = "center"; g.fillText("enerji", 258, BOX.y + BOX.h - 2);
        g.font = draw.font(11.5, 700); g.fillStyle = view.plateau ? "#fde68a" : "#e2e8f0"; g.textAlign = "left";
        g.fillText(view.caption || "", 12, hgt - 22);
        g.font = draw.font(10.5, 600); g.fillStyle = "#94a3b8"; g.fillText(view.detail || "", 12, hgt - 8);
        g.restore();
    }
    return {update, render, reset: () => { shown = ""; }};
}
