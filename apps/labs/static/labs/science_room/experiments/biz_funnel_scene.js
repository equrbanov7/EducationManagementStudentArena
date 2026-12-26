// «Marketinq hunisi» — səhnə: solda dörd reklam kanalının sikkə sütunları və dörd pilləli huni, aşağıda göstərici lövhəcikləri; sağda A/B sınağı.
import {AB, BMAX, CHANNELS, LTV, RATIO_GOAL} from "./biz_funnel_model.js";

export const STACK = {xs: [100, 260, 420, 580], base: 150, h: 112, w: 72}, TIER = {cx: 340, y: 240, h: 78, gap: 10, widths: [600, 450, 310, 190, 120]};
export const ABBOX = {x: 706, y: 10, w: 484, h: 700}, KPI = {x: 14, y: 608, w: 128, h: 98, gap: 8};
export const stackTop = b => STACK.base - (STACK.h * b) / BMAX, budgetAt = y => ((STACK.base - y) / STACK.h) * BMAX;
export function stackAt(p) { for (let i = 0; i < CHANNELS.length; i++) if (Math.abs(p.x - STACK.xs[i]) <= STACK.w / 2 + 8 && p.y >= STACK.base - STACK.h - 20 && p.y <= STACK.base + 12) return i; return -1; }
const INK = "#182233", NAVY = "#101a2c", GOLD = "#f2c14e", GREEN = "#3fae7a", RED = "#e0654a";
const STAGES = [["Baxış", "views"], ["Klik", "clicks"], ["Səbət", "carts"], ["Alış", "orders"]];

export function createScene(kit) {
    const {draw, fx, fmt} = kit, F = (s, w) => draw.font(s, w), int = v => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

    function backdrop(g, W, H) {
        const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#16233b"); bg.addColorStop(1, NAVY); g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.fillStyle = "rgba(255,255,255,.035)"; for (let x = 20; x < 700; x += 40) for (let y = 20; y < H; y += 40) g.fillRect(x, y, 2, 2);
    }

    /** Kanal sütunları. v: {alloc, marg: {id: son 100 ₼-ın alışı}, hot: sürüklənən indeks}. */
    function stacks(g, v, t) {
        CHANNELS.forEach((c, i) => {
            const x = STACK.xs[i], b = v.alloc[c.id], top = stackTop(b), n = Math.round(b / 500);
            g.fillStyle = "rgba(255,255,255,.07)"; draw.roundRect(g, x - STACK.w / 2, STACK.base - STACK.h, STACK.w, STACK.h, 8); g.fill();
            for (let k = 0; k < n; k++) { const y = STACK.base - (k + 1) * (STACK.h / 20); g.fillStyle = k % 2 ? "#e0aa2e" : GOLD; draw.roundRect(g, x - STACK.w / 2 + 5, y + 0.5, STACK.w - 10, STACK.h / 20 - 1, 2.5); g.fill(); }
            g.fillStyle = c.color; draw.roundRect(g, x - STACK.w / 2 - 6, top - 9, STACK.w + 12, 12, 6); g.fill();
            if (v.hot === i) { g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.stroke(); }
            g.fillStyle = "#fff"; g.font = F(11, 800); g.textAlign = "center"; g.fillText("↕", x, top + 1);
            g.fillStyle = c.color; draw.roundRect(g, x - 68, STACK.base + 8, 136, 26, 13); g.fill(); g.fillStyle = "#fff"; g.font = F(15, 800); g.fillText(c.short, x, STACK.base + 26);
            g.fillStyle = "#fff"; g.font = F(16, 800); g.fillText(`${int(b)} ₼`, x, STACK.base + 54);
            g.fillStyle = "#b9c6dc"; g.font = F(13, 600); g.fillText(`son 100 ₼: +${fmt(v.marg[c.id], 1)} alış`, x, STACK.base + 73);
            if (b > 0) { g.strokeStyle = fx.rgba(c.color, 0.35); g.lineWidth = 3; g.setLineDash([3, 9]); g.lineDashOffset = -t * 40; g.beginPath(); g.moveTo(x, STACK.base + 80); g.lineTo(TIER.cx + (x - TIER.cx) * 0.8, TIER.y); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0; }
        });
    }

    /** Huni: hər pillədə kanalların payı rənglə, sayı və keçid faizi yazı ilə. f — model.funnel() nəticəsi. */
    function tiers(g, f) {
        STAGES.forEach(([name, key], i) => {
            const y = TIER.y + i * (TIER.h + TIER.gap), w1 = TIER.widths[i], w2 = TIER.widths[i + 1] + (w1 - TIER.widths[i + 1]) * 0.25, total = f[key] || 1;
            g.save(); g.beginPath(); g.moveTo(TIER.cx - w1 / 2, y); g.lineTo(TIER.cx + w1 / 2, y); g.lineTo(TIER.cx + w2 / 2, y + TIER.h); g.lineTo(TIER.cx - w2 / 2, y + TIER.h); g.closePath(); g.clip();
            g.fillStyle = "#24344f"; g.fillRect(TIER.cx - w1 / 2, y, w1, TIER.h);
            let x = TIER.cx - w1 / 2; for (const c of CHANNELS) { const w = (w1 * f.per[c.id][key]) / total; g.fillStyle = fx.rgba(c.color, 0.82); g.fillRect(x, y, w + 0.5, TIER.h); x += w; }
            g.fillStyle = "rgba(10,18,32,.38)"; g.fillRect(TIER.cx - w1 / 2, y + 12, w1, TIER.h - 24); g.restore();
            g.fillStyle = "#fff"; g.textAlign = "center"; g.font = F(15, 700); g.fillText(name, TIER.cx, y + 32); g.font = F(22, 800); g.fillText(int(f[key]), TIER.cx, y + 58);
            if (i) { const rate = [f.rates.ctr, f.rates.cart, f.rates.buy][i - 1]; draw.tag(g, `↓ ${fmt(rate * 100, rate < 0.05 ? 2 : 1)} %`, TIER.cx + w1 / 2 + 54, y - TIER.gap / 2, {bg: "#f6efe0", color: INK, size: 14}); }
        });
    }
    /** Axan nöqtələr: [{x, y, col, a}]. */
    function dots(g, list) { for (const d of list) { g.globalAlpha = d.a; g.fillStyle = d.col; g.beginPath(); g.arc(d.x, d.y, 3.2, 0, 6.283); g.fill(); } g.globalAlpha = 1; }

    /** Göstərici lövhəcikləri. tiles: [{label, value, tone}] ; tone: "ok" | "bad" | "". */
    function kpis(g, tiles) {
        tiles.forEach((k, i) => {
            const x = KPI.x + i * (KPI.w + KPI.gap); g.fillStyle = "#1d2c47"; draw.roundRect(g, x, KPI.y, KPI.w, KPI.h, 12); g.fill();
            g.strokeStyle = k.tone === "ok" ? GREEN : k.tone === "bad" ? RED : "#34486b"; g.lineWidth = 2.5; g.stroke();
            g.fillStyle = "#b9c6dc"; g.font = F(14, 700); g.textAlign = "center"; g.fillText(k.label, x + KPI.w / 2, KPI.y + 28);
            g.fillStyle = k.tone === "ok" ? "#7be0ae" : k.tone === "bad" ? "#ff9d86" : "#fff"; g.font = F(24, 800); g.fillText(k.value, x + KPI.w / 2, KPI.y + 66); 
            if (k.note) { g.fillStyle = "#8da0bd"; g.font = F(12, 600); g.fillText(k.note, x + KPI.w / 2, KPI.y + 86); }
        });
    }

    /** A/B lövhəsi. v: {name, row (cari gün və ya null), day, verdict: {kind, text} | null}. */
    function ab(g, v, t) {
        const B = ABBOX, r = v.row, n = r ? r.n : 0;
        g.fillStyle = "#f6f2e8"; draw.roundRect(g, B.x, B.y, B.w, B.h, 16); g.fill();
        g.fillStyle = INK; g.font = F(18, 800); g.textAlign = "left"; g.fillText(v.name, B.x + 18, B.y + 32);
        [["A", "#8a94a6", "köhnə"], ["B", "#e58a2b", "yeni"]].forEach(([tag, col, word], i) => {
            const x = B.x + 16 + i * 232, y = B.y + 48, w = 220, h = 172, conv = r ? (i ? r.b : r.a) : 0;
            g.fillStyle = "#fff"; draw.roundRect(g, x, y, w, h, 10); g.fill(); g.strokeStyle = "#cfc7b6"; g.lineWidth = 1.5; g.stroke();
            g.fillStyle = "#e9e3d5"; draw.roundRect(g, x, y, w, 22, [10, 10, 0, 0]); g.fill(); g.fillStyle = "#c9553b"; g.beginPath(); g.arc(x + 12, y + 11, 4, 0, 6.283); g.fill(); g.fillStyle = GOLD; g.beginPath(); g.arc(x + 26, y + 11, 4, 0, 6.283); g.fill();
            g.fillStyle = "#dfe6ee"; draw.roundRect(g, x + 14, y + 34, 70, 70, 8); g.fill(); g.fillStyle = "#c5ced9"; g.fillRect(x + 96, y + 40, 104, 10); g.fillRect(x + 96, y + 58, 80, 8);
            const pulse = i && v.day ? 1 + 0.04 * Math.sin(t * 5) : 1; g.fillStyle = col; draw.roundRect(g, x + 96, y + 76, 104 * pulse, 28, 8); g.fill(); g.fillStyle = "#fff"; g.font = F(13, 800); g.textAlign = "center"; g.fillText("Səbətə at", x + 96 + 52 * pulse, y + 95);
            g.fillStyle = INK; g.font = F(16, 800); g.textAlign = "left"; g.fillText(`${tag} · ${word} variant`, x + 14, y + 128);
            g.fillStyle = "#5b6577"; g.font = F(14, 600); g.fillText(`${int(n)} ziyarətçi · ${int(conv)} alış`, x + 14, y + 150);
        });
        // konversiya zolaqları və 95 %-lik intervallar
        const x0 = B.x + 60, x1 = B.x + B.w - 24, X = p => x0 + Math.min(1, p / 0.1) * (x1 - x0), yb = B.y + 262;
        g.fillStyle = "#5b6577"; g.font = F(14, 700); g.textAlign = "left"; g.fillText("Konversiya və 95 %-lik etibar intervalı", B.x + 18, yb - 14);
        g.font = F(12, 700); g.textAlign = "center"; for (let p = 0; p <= 10; p += 2) { g.strokeStyle = "#ddd5c4"; g.lineWidth = 1; g.beginPath(); g.moveTo(X(p / 100), yb); g.lineTo(X(p / 100), yb + 92); g.stroke(); g.fillStyle = "#7a8496"; g.fillText(`${p} %`, X(p / 100), yb + 108); }
        [["A", "#8a94a6", r?.pA, r?.ciA], ["B", "#e58a2b", r?.pB, r?.ciB]].forEach(([tag, col, p, ci], i) => {
            const y = yb + 10 + i * 42; g.fillStyle = INK; g.font = F(17, 800); g.textAlign = "left"; g.fillText(tag, B.x + 22, y + 22);
            if (!r) return; g.fillStyle = col; draw.roundRect(g, x0, y, Math.max(2, X(p) - x0), 30, 6); g.fill();
            g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(X(ci[0]), y + 15); g.lineTo(X(ci[1]), y + 15); g.moveTo(X(ci[0]), y + 6); g.lineTo(X(ci[0]), y + 24); g.moveTo(X(ci[1]), y + 6); g.lineTo(X(ci[1]), y + 24); g.stroke();
            g.fillStyle = INK; g.font = F(15, 800); g.textAlign = "left"; g.fillText(`${fmt(p * 100, 2)} %`, Math.min(x1 - 60, X(ci[1]) + 8), y + 21);
        });
        // p-dəyəri şkalası (loqarifmik)
        const yp = B.y + 420, px0 = B.x + 24, px1 = B.x + B.w - 24, P = p => px0 + Math.min(1, -Math.log10(Math.max(p, 0.001)) / 3) * (px1 - px0);
        g.fillStyle = "#5b6577"; g.font = F(14, 700); g.textAlign = "left"; g.fillText("p-dəyəri: fərq təsadüfdən yarana bilərmi?", B.x + 18, yp - 14);
        g.fillStyle = "#d9d1c0"; draw.roundRect(g, px0, yp, px1 - px0, 22, 11); g.fill(); g.fillStyle = "#bfe3cf"; draw.roundRect(g, P(AB.alpha), yp, px1 - P(AB.alpha), 22, [0, 11, 11, 0]); g.fill();
        g.font = F(12, 700); g.textAlign = "center"; g.fillStyle = "#5b6577"; for (const p of [1, 0.3, 0.05, 0.01, 0.001]) g.fillText(fmt(p), P(p), yp + 40);
        g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(P(AB.alpha), yp - 5); g.lineTo(P(AB.alpha), yp + 27); g.stroke();
        if (r) { const x = P(r.p); g.fillStyle = INK; g.beginPath(); g.moveTo(x, yp + 20); g.lineTo(x - 9, yp + 2); g.lineTo(x + 9, yp + 2); g.closePath(); g.fill(); g.font = F(16, 800); g.textAlign = "right"; g.fillText(`p = ${r.p < 0.001 ? "< 0,001" : fmt(r.p, 3)}`, px1, yp - 14); }
        // seçmə ölçüsü
        const ys = B.y + 520, share = Math.min(1, n / AB.need);
        g.fillStyle = "#5b6577"; g.font = F(14, 700); g.textAlign = "left"; g.fillText(`Seçmə: hər variantda ${int(n)} / ${int(AB.need)} ziyarətçi · gün ${v.day}`, B.x + 18, ys - 12);
        g.fillStyle = "#d9d1c0"; draw.roundRect(g, px0, ys, px1 - px0, 20, 10); g.fill(); g.fillStyle = share >= 1 ? GREEN : "#e58a2b"; draw.roundRect(g, px0, ys, Math.max(10, (px1 - px0) * share), 20, 10); g.fill();
        // qərar möhürü
        const yv = B.y + 566; g.fillStyle = v.verdict ? (v.verdict.kind === "win" ? "#dff3e8" : "#fde3dc") : "#ece6d8"; draw.roundRect(g, B.x + 16, yv, B.w - 32, 118, 12); g.fill();
        g.fillStyle = v.verdict ? (v.verdict.kind === "win" ? "#1f7a50" : "#a8381f") : "#5b6577"; g.font = F(16, 800); g.textAlign = "left";
        const text = v.verdict ? v.verdict.text : (share >= 1 ? "Seçmə yığılıb. Qərarı seçib elan edin." : n ? "Sınaq gedir. Lazımi seçmə yığılmamış fərqə inanmayın." : "«Gün keçir» basın: hər gün hər varianta 500 ziyarətçi gəlir."); let line = "", y = yv + 30;
        for (const word of text.split(" ")) { const next = line ? line + " " + word : word; if (line && g.measureText(next).width > B.w - 64) { g.fillText(line, B.x + 32, y); y += 24; line = word; } else line = next; }
        g.fillText(line, B.x + 32, y);
    }
    const ratioTone = r => (r >= RATIO_GOAL ? "ok" : "bad");
    return {backdrop, stacks, tiers, dots, kpis, ab, int, ratioTone, LTV};
}
