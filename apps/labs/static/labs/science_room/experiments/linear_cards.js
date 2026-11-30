// Riyaziyyat · Xətti funksiya — lövhənin sağ sütunundakı maqnitli kartlar və rejim məlumatları
// (həyatdan misallar, cədvəl funksiyaları). linear.js-in overlay qatında çəkilir.
export const SCENARIOS = [
    {id: "taxi", label: "Taksi", text: "Taksi: 1 AZN minik + 0,6 AZN/km.", k: 0.6, b: 1, xmax: 20, ymax: 14,
        xLabel: "x, km", yLabel: "y, AZN", ux: "km", uy: "AZN", kName: "hər km üçün AZN", bName: "minik haqqı, AZN", icon: "car", money: true},
    {id: "net", label: "Mobil internet", text: "Tarif: 3 AZN abunə + 1,5 AZN/GB.", k: 1.5, b: 3, xmax: 10, ymax: 20,
        xLabel: "x, GB", yLabel: "y, AZN", ux: "GB", uy: "AZN", kName: "hər GB üçün AZN", bName: "abunə haqqı, AZN", icon: "phone", money: true},
    {id: "candle", label: "Yanan şam", text: "Şam 20 sm-dir, hər saat 2 sm qısalır.", k: -2, b: 20, xmax: 12, ymax: 22,
        xLabel: "t, saat", yLabel: "h, sm", ux: "saat", uy: "sm", kName: "saatda dəyişmə, sm", bName: "başlanğıc hündürlük, sm", icon: "candle", money: false},
];
export const TABLE_FNS = [
    {k: 2, b: -1}, {k: -1, b: 3}, {k: 0.5, b: 1}, {k: -2, b: 2}, {k: 1, b: -3}, {k: 3, b: -2}, {k: -0.5, b: -1}, {k: -3, b: 4},
];
export const tableXs = f => (Number.isInteger(f.k) ? [-2, -1, 0, 1, 2] : [-4, -2, 0, 2, 4]);

const TIPS = {
    free: ["k > 0 olanda xətt soldan sağa qalxır, k < 0 olanda enir.", "|k| böyüdükcə xətt dikləşir; k = 0 — üfüqi xətt y = b.", "b xətti yuxarı-aşağı sürüşdürür, meyli dəyişmir."],
    two: ["Kəsişmə nöqtəsi hər iki tənliyi ödəyir — sistemin həllidir.", "k₁ = k₂ → paralel, ortaq nöqtə yoxdur.", "k₁·k₂ = −1 → xətlər perpendikulyardır."],
    table: ["Hər x üçün y = kx + b hesablayın.", "Nöqtəni sütun boyunca həmin hündürlüyə çəkin.", "Bütün nöqtələr bir düz xətt üzərində olmalıdır."],
    quest: ["Əvvəlcə Oy ilə kəsişməni (0; b) tapın.", "Sonra x 1 artanda y-in nə qədər dəyişdiyini (k) qurun.", "Meyl üçbucağı Δy/Δx-i göstərir."],
    real: ["b — başlanğıc qiymətdir (x = 0 olanda).", "k — hər vahid üçün dəyişmədir (sürət, tarif).", "Markerləri oxlar boyunca çəkib qrafikdən oxuyun."],
    curve: ["Qrafiki düz xətt olmayan funksiya xətti deyil.", "Əyri ilə xəttin kəsişmə nöqtələri f(x) = kx + b tənliyinin kökləridir.", "Xətti sürükləyin — köklərin sayı və yeri dəyişir."],
};

export function drawCards(g, {st, scenario: sc, cur, tfn, D, fxi}) {
    const X = D.SIDE_X, W = 280;
    const L1 = D.COLORS.l1, L2 = D.COLORS.l2;
    // 1) funksiya kartı
    D.card(g, X, 30, W, 116, st.mode === "quest" ? "Sizin xətt" : st.mode === "table" ? "Verilən funksiya" : "Funksiya", st.mode === "table" ? "#7c3aed" : L1);
    if (st.mode === "table") eq(g, D, D.eqText(tfn.k, tfn.b), X + 16, 88, "#6d28d9", 26);
    else if (st.mode === "free" && (st.two || fxi)) {          // 2–3 tənlik: xətt(lər) + yazılan əyri
        const eqs = [[D.eqText(st.lines[0].k, st.lines[0].b), L1]];
        if (st.two) eqs.push([D.eqText(st.lines[1].k, st.lines[1].b), L2]);
        if (fxi) eqs.push([fxi.text, fxi.color]);
        eqs.forEach(([s, c], i) => eq(g, D, s, X + 16, eqs.length === 3 ? 76 + i * 25 : 76 + i * 36, c, eqs.length === 3 ? 17 : 21));
    } else if (cur) {
        eq(g, D, D.eqText(cur.k, cur.b), X + 16, 84, L1, 26);
        D.text(g, `k = ${D.numText(cur.k)}    b = ${D.numText(cur.b)}`, X + 16, 118, {size: 13, color: "#475569"});
    }
    // 2) rejim kartı
    const y2 = 166, h2 = 262;
    if (fxi) nonLinear(g, D, X, y2, W, h2, fxi);
    else if (st.mode === "free" && !st.two && cur) props(g, D, X, y2, W, h2, cur);
    else if (st.mode === "free") system(g, D, X, y2, W, h2, st.lines);
    else if (st.mode === "table") miniTable(g, D, X, y2, W, h2, st, tfn);
    else if (st.mode === "quest") quest(g, D, X, y2, W, h2, st.q);
    else real(g, D, X, y2, W, h2, st, sc);
    // 3) ipucu kartı
    const tips = TIPS[fxi ? "curve" : st.mode === "free" && st.two ? "two" : st.mode];
    const y3 = 448, h3 = st.mode === "real" ? 230 : 176;
    D.card(g, X, y3, W, h3, "Qaydalar", "#16a34a");
    let ty = y3 + 50;
    tips.forEach(t => {
        g.fillStyle = "#16a34a"; g.beginPath(); g.arc(X + 22, ty - 5, 3.5, 0, 6.283); g.fill();
        ty = wrap(g, D, t, X + 34, ty, W - 50, 19) + 8;
    });
}

function eq(g, D, s, x, y, color, size) {
    g.font = D.font(size, 800);
    while (g.measureText(s).width > 248 && size > 14) { size -= 1; g.font = D.font(size, 800); }
    g.fillStyle = color; g.textAlign = "left"; g.fillText(s, x, y);
}
function wrap(g, D, s, x, y, maxW, lh, opts = {}) {
    g.font = D.font(opts.size || 13, opts.weight || 600); g.fillStyle = opts.color || "#334155"; g.textAlign = "left";
    let line = "";
    for (const w of s.split(" ")) {
        const t = line ? line + " " + w : w;
        if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); y += lh; line = w; } else line = t;
    }
    if (line) g.fillText(line, x, y);
    return y + lh;
}
function row(g, D, x, y, w, label, value, color = "#0f172a") {
    D.text(g, label, x, y, {size: 13, color: "#64748b", weight: 650});
    D.text(g, value, x + w, y, {size: 15, color, weight: 800, align: "right"});
    g.strokeStyle = "rgba(15,23,42,.06)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y + 10); g.lineTo(x + w, y + 10); g.stroke();
}
function props(g, D, X, y, W, h, L) {
    D.card(g, X, y, W, h, "Xassələr", "#9333ea");
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    const a = (L.k >= 0 ? Math.atan(L.k) : Math.PI + Math.atan(L.k)) * 180 / Math.PI;
    row(g, D, X + 16, y + 56, W - 32, "Meyl k = Δy/Δx", D.numText(L.k), "#9333ea");
    row(g, D, X + 16, y + 88, W - 32, "Oy ilə kəsişmə", `(0; ${D.numText(L.b)})`);
    row(g, D, X + 16, y + 120, W - 32, "Sıfır (y = 0)", near(L.k, 0) ? (near(L.b, 0) ? "hər x" : "yoxdur") : `x = ${D.numText(-L.b / L.k)}`);
    row(g, D, X + 16, y + 152, W - 32, "Bucaq α (tg α = k)", `${D.fmtN(a, 1)}°`);
    // monotonluq nişanı
    const up = L.k > 1e-9, flat = near(L.k, 0);
    const bx = X + 16, by = y + 178, bw = W - 32;
    g.fillStyle = flat ? "#f1f5f9" : up ? "#dcfce7" : "#fee2e2"; D.rr(g, bx, by, bw, 64, 12); g.fill();
    g.strokeStyle = flat ? "#64748b" : up ? "#16a34a" : "#dc2626"; g.lineWidth = 3; g.lineCap = "round";
    g.beginPath();
    if (flat) { g.moveTo(bx + 16, by + 32); g.lineTo(bx + 64, by + 32); } else { g.moveTo(bx + 16, by + (up ? 50 : 14)); g.lineTo(bx + 64, by + (up ? 14 : 50)); }
    g.stroke();
    D.text(g, flat ? "Sabit funksiya" : up ? "Artan funksiya" : "Azalan funksiya", bx + 82, by + 28, {size: 15, weight: 800, color: flat ? "#334155" : up ? "#166534" : "#991b1b"});
    D.text(g, flat ? "k = 0: y həmişə b-dir" : up ? "x artanda y artır (k > 0)" : "x artanda y azalır (k < 0)", bx + 82, by + 48, {size: 12, color: "#475569"});
}
/** Yazılan funksiya xətti deyil: Δy/Δx sabit qalmır — iki nümunə meyli göstərilir. */
function nonLinear(g, D, X, y, W, h, fi) {
    D.card(g, X, y, W, h, "Xassələr", fi.color);
    eq(g, D, fi.text, X + 16, y + 56, fi.color, 19);
    badge(g, D, X + 16, y + 70, "Xətti funksiya deyil", "#be185d");
    if (fi.slopes.length < 2) wrap(g, D, "Qrafik düz xətt deyil: Δy/Δx nisbəti hər yerdə eyni qalmır.", X + 16, y + 124, W - 32, 19);
    else {
        let ty = wrap(g, D, "Xətti funksiyada Δy/Δx hər yerdə eynidir. Burada isə dəyişir:", X + 16, y + 122, W - 32, 18) + 8;
        for (const s of fi.slopes) { row(g, D, X + 16, ty, W - 32, `x: ${D.fmtN(s.a)} → ${D.fmtN(s.b)}`, `Δy/Δx = ${D.fmtN(s.m)}`, fi.color); ty += 30; }
    }
    D.text(g, `Xətlə kəsişmə: ${fi.hits} nöqtə · sıfırlar: ${fi.roots}`, X + 16, y + h - 16, {size: 12, color: "#64748b"});
}
function system(g, D, X, y, W, h, [a, c]) {
    D.card(g, X, y, W, h, "Tənliklər sistemi", "#dc2626");
    const near = (p, q) => Math.abs(p - q) < 1e-6;
    g.strokeStyle = "#0f172a"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(X + 30, y + 44); g.quadraticCurveTo(X + 20, y + 44, X + 20, y + 58); g.lineTo(X + 20, y + 66);
    g.lineTo(X + 14, y + 71); g.lineTo(X + 20, y + 76); g.lineTo(X + 20, y + 86); g.quadraticCurveTo(X + 20, y + 98, X + 30, y + 98); g.stroke();
    eq(g, D, D.eqText(a.k, a.b), X + 34, y + 64, D.COLORS.l1, 18);
    eq(g, D, D.eqText(c.k, c.b), X + 34, y + 92, D.COLORS.l2, 18);
    let ty = y + 134;
    if (near(a.k, c.k)) {
        const same = near(a.b, c.b);
        badge(g, D, X + 16, ty - 16, same ? "Üst-üstə düşür" : "Paralel xətlər", same ? "#0891b2" : "#d97706");
        wrap(g, D, same ? "k₁ = k₂ və b₁ = b₂ — sonsuz sayda həll." : `k₁ = k₂ = ${D.numText(a.k)}, b₁ ≠ b₂ — xətlər kəsişmir, həll yoxdur.`, X + 16, ty + 30, W - 32, 19);
        return;
    }
    const x = (c.b - a.b) / (a.k - c.k), yy = a.k * x + a.b;
    D.text(g, "Həll (kəsişmə nöqtəsi M):", X + 16, ty, {size: 13, color: "#64748b"});
    D.text(g, `x = ${D.numText(x)};  y = ${D.numText(yy)}`, X + 16, ty + 30, {size: 20, weight: 800, color: "#dc2626"});
    wrap(g, D, `${D.eqText(a.k, a.b).slice(4)} = ${D.eqText(c.k, c.b).slice(4)}`, X + 16, ty + 58, W - 32, 18, {size: 12});
    if (near(a.k * c.k, -1)) badge(g, D, X + 16, y + h - 44, "Perpendikulyar: k₁·k₂ = −1", "#7c3aed");
    else D.text(g, `k₁·k₂ = ${D.numText(a.k * c.k)}`, X + 16, y + h - 24, {size: 12, color: "#64748b"});
}
function badge(g, D, x, y, s, color) {
    g.font = D.font(13, 800);
    const w = g.measureText(s).width + 20;
    g.fillStyle = color; D.rr(g, x, y, w, 26, 13); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "left"; g.fillText(s, x + 10, y + 18);
}
function miniTable(g, D, X, y, W, h, st, f) {
    D.card(g, X, y, W, h, "Qiymətlər cədvəli", "#7c3aed");
    const xs = f && (Number.isInteger(f.k) ? [-2, -1, 0, 1, 2] : [-4, -2, 0, 2, 4]);
    const cw = (W - 64) / xs.length, tx = X + 50, ty = y + 44;
    g.font = D.font(14, 800); g.textAlign = "center";
    D.text(g, "x", X + 26, ty + 26, {size: 15, weight: 800, align: "center"});
    D.text(g, "y", X + 26, ty + 70, {size: 15, weight: 800, align: "center"});
    xs.forEach((x, i) => {
        const cx = tx + i * cw;
        g.fillStyle = "#f5f3ff"; D.rr(g, cx + 2, ty + 4, cw - 4, 34, 7); g.fill();
        D.text(g, D.fmtN(x), cx + cw / 2, ty + 27, {size: 15, weight: 800, align: "center", color: "#4c1d95"});
        const v = st.tbl.ys[i], ok = st.tbl.ok[i];
        g.fillStyle = ok === true ? "#dcfce7" : ok === false ? "#fee2e2" : v == null ? "#f8fafc" : "#ede9fe";
        D.rr(g, cx + 2, ty + 48, cw - 4, 34, 7); g.fill();
        g.strokeStyle = v == null ? "rgba(124,58,237,.35)" : "transparent"; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
        D.text(g, v == null ? "?" : D.fmtN(v), cx + cw / 2, ty + 71, {size: 15, weight: 800, align: "center", color: ok === true ? "#166534" : ok === false ? "#b91c1c" : "#334155"});
    });
    const done = st.tbl.ys.filter(v => v != null).length, good = st.tbl.ok.filter(v => v === true).length;
    const pct = done / xs.length;
    D.text(g, `Qoyulub: ${done} / ${xs.length}`, X + 16, y + 168, {size: 13, color: "#475569"});
    g.fillStyle = "#ede9fe"; D.rr(g, X + 16, y + 178, W - 32, 10, 5); g.fill();
    g.fillStyle = "#7c3aed"; D.rr(g, X + 16, y + 178, (W - 32) * pct, 10, 5); g.fill();
    if (st.tbl.ok.length) D.text(g, good === xs.length ? "Hamısı düzdür ✓" : `Düz: ${good} / ${xs.length}`, X + 16, y + 220, {size: 17, weight: 800, color: good === xs.length ? "#166534" : "#b91c1c"});
    else D.text(g, "Doldurub «Yoxla» basın.", X + 16, y + 220, {size: 13, color: "#64748b"});
}
function quest(g, D, X, y, W, h, q) {
    D.card(g, X, y, W, h, "Tapşırıq", "#d97706");
    D.text(g, "Bu xətti qurun:", X + 16, y + 56, {size: 14, color: "#475569"});
    g.fillStyle = "#fffbeb"; D.rr(g, X + 14, y + 68, W - 28, 52, 10); g.fill();
    eq(g, D, D.eqText(q.k, q.b), X + 28, y + 104, "#b45309", 26);
    D.text(g, "Xal", X + 16, y + 154, {size: 13, color: "#64748b"});
    D.text(g, `${q.score} / ${q.tries}`, X + 16, y + 186, {size: 28, weight: 800, color: "#0f172a"});
    D.text(g, "Ardıcıl düz", X + 150, y + 154, {size: 13, color: "#64748b"});
    for (let i = 0; i < 5; i++) star(g, X + 160 + i * 22, y + 176, i < Math.min(5, q.streak) ? "#f59e0b" : "#e2e8f0");
    if (q.next > 0) badge(g, D, X + 16, y + h - 46, "Düzdür! Növbəti hazırlanır…", "#16a34a");
    else if (q.ghost > 0) badge(g, D, X + 16, y + h - 46, "İpucu: hədəf xətt göstərilir", "#64748b");
}
function star(g, x, y, color) {
    g.fillStyle = color; g.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 4.2 : 9.5, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    g.closePath(); g.fill();
}
function real(g, D, X, y, W, h, st, sc) {
    D.card(g, X, y, W, h, sc.label, "#0891b2");
    const L = st.rl;
    wrap(g, D, sc.text, X + 16, y + 54, W - 32, 18, {size: 13});
    g.fillStyle = "#ecfeff"; D.rr(g, X + 14, y + 80, W - 28, 44, 10); g.fill();
    eq(g, D, D.eqText(L.k, L.b), X + 26, y + 110, "#0e7490", 22);
    const yc = L.k * st.carX + L.b;
    D.text(g, "x oxundan oxu:", X + 16, y + 152, {size: 12, color: "#64748b"});
    D.text(g, `${D.fmtN(st.carX)} ${sc.ux} → ${D.fmtN(yc)} ${sc.uy}`, X + 16, y + 176, {size: 17, weight: 800, color: "#0891b2"});
    const xw = Math.abs(L.k) < 1e-9 ? null : (st.walletY - L.b) / L.k;
    D.text(g, "y oxundan oxu:", X + 16, y + 206, {size: 12, color: "#64748b"});
    D.text(g, xw == null || xw < 0 ? `${D.fmtN(st.walletY)} ${sc.uy} → mümkün deyil` : `${D.fmtN(st.walletY)} ${sc.uy} → ${D.fmtN(xw)} ${sc.ux}`,
        X + 16, y + 230, {size: 17, weight: 800, color: "#b45309"});
}
