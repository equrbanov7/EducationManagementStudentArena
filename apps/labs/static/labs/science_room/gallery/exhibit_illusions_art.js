// «İllüziyalar otağı»: hər illüziyanın öz rəsmi. Şəkil faylı yoxdur, ölçülər GEO-dadır ki, bərabərlik testlə sübut olunsun.
// draw(g, w, h, s): s = {k: 0…1 (aldadan hissə nə qədər götürülüb), t: ikinci sürgü, phase}. Divardakı şəkil s = {} vəziyyətidir.
const TAU = Math.PI * 2, INK = "#23201b", PAPER = "#fbf8f1", RED = "#c8412b", BLUE = "#1f5f9e", TEAL = "#1d6b66";
const mix = (a, b, k) => a + (b - a) * k;
const rgb = c => `rgb(${c.map(Math.round).join(",")})`;
export const blend = (a, b, k) => rgb(a.map((v, i) => mix(v, b[i], k)));
const paint = (g, w, h, c) => { g.globalAlpha = 1; g.fillStyle = c; g.fillRect(0, 0, w, h); };
const line = (g, c, lw, ...p) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const poly = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
const disc = (g, c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const faded = (g, alpha, run) => { if (alpha <= 0) return; g.save(); g.globalAlpha = Math.min(1, alpha); run(); g.restore(); };
/** Nöqtələrdən keçən hamar xətt (cari yola əlavə olunur). */
function smooth(g, p) {
    for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); }
}

// ── ölçülər: müqayisə olunan hissələr bir sabitdən qurulur ────────────────────
const LEN = 560, BAR = 300, CORE = 82, ROW = 100, GREY = [140, 140, 136], LIT = [200, 190, 170], DUSK = 0.6;
const TILE = LIT.map(v => v * DUSK);
const zoll = (u, v) => { const c = Math.SQRT1_2; return [500 + (u - v) * c, 500 - (u + v) * c]; };      // 45° çevrilmiş vərəq
export const GEO = {
    muller: {a: [[290, 300], [290 + LEN, 300]], b: [[350, 610], [350 + LEN, 610]]},
    ponzo: {a: [[500 - BAR / 2, 330], [500 + BAR / 2, 330]], b: [[500 - BAR / 2, 770], [500 + BAR / 2, 770]]},
    ebbinghaus: {a: [350, 400], b: [900, 400], r: CORE},
    poggendorff: {left: [[150, 864], [380, 588]], right: [[620, 300], [800, 84]], decoy: [[620, 372], [800, 156]], strip: [380, 620]},
    zollner: {gap: 150, a: [zoll(-330, -75), zoll(-330, 75)], b: [zoll(330, -75), zoll(330, 75)]},
    cafe: {row: ROW, a: [[60, 300], [60, 400]], b: [[1140, 300], [1140, 400]]},
    fraser: {rings: Array.from({length: 8}, (_, i) => 78 + i * 52), ring: 5, centre: [500, 500]},
    hermann: {cross: [500, 500], street: [500, 427], step: 146, wide: 26},
    kanizsa: {discs: [[500, 215], [784, 707], [216, 707]], r: 128, inside: [500, 560], outside: [500, 850]},
    contrast: {a: [300, 400], b: [900, 400], side: 200, colour: GREY},
    checker: {colour: TILE, n: 6, a: [1, 2], b: [3, 3]},
};

// ── ölçü və istiqamət ─────────────────────────────────────────────────────────
function muller(g, w, h, {k = 0} = {}) {
    paint(g, w, h, PAPER); g.lineCap = "round";
    const fin = 118, c = Math.cos(0.72) * fin, s = Math.sin(0.72) * fin;
    [[GEO.muller.a, 1], [GEO.muller.b, -1]].forEach(([[p, q], way]) => faded(g, 1 - k, () => [[p, -1], [q, 1]].forEach(([[x, y], side]) => line(g, RED, 13, [x + side * way * c, y - s], [x, y], [x + side * way * c, y + s]))));
    g.lineCap = "butt"; [GEO.muller.a, GEO.muller.b].forEach(p => line(g, INK, 13, ...p));
}
function ponzo(g, w, h, {k = 0} = {}) {
    paint(g, w, h, "#efe3c9");
    faded(g, 1 - k, () => {
        const sky = g.createLinearGradient(0, 0, 0, 190); sky.addColorStop(0, "#5d93a8"); sky.addColorStop(1, "#f2dcb0"); g.fillStyle = sky; g.fillRect(0, 0, w, 150);
        poly(g, "#8c7a5e", [0, 150], [150, 88], [300, 135], [430, 75], [600, 140], [760, 70], [1000, 150]); g.fillStyle = "#d8bd8b"; g.fillRect(0, 150, w, h);
        const half = y => 34 + ((y - 150) / 850) * 370;
        poly(g, "#bfa06d", [500 - half(150) * 1.35, 150], [500 + half(150) * 1.35, 150], [500 + half(h) * 1.35, h], [500 - half(h) * 1.35, h]);
        for (let i = 0; i < 17; i++) { const y = 150 + 850 * (i / 16) ** 2.1, t = 5 + 24 * (i / 16) ** 1.6, a = half(y) * 1.22; poly(g, "#5b4128", [500 - a, y], [500 + a, y], [500 + half(y + t) * 1.22, y + t], [500 - half(y + t) * 1.22, y + t]); }
        for (const s of [-1, 1]) poly(g, "#34383c", [500 + s * half(150), 150], [500 + s * (half(150) + 3), 150], [500 + s * (half(h) + 26), h], [500 + s * half(h), h]);
    });
    [GEO.ponzo.a, GEO.ponzo.b].forEach(([[x, y]]) => { g.fillStyle = "#fff4d8"; g.fillRect(x, y - 21, BAR, 42); g.fillStyle = RED; g.fillRect(x, y - 16, BAR, 32); });
}
function ebbinghaus(g, w, h, {k = 0} = {}) {
    paint(g, w, h, PAPER); const {a, b, r} = GEO.ebbinghaus;
    faded(g, 1 - k, () => { for (let i = 0; i < 6; i++) disc(g, "#7b9bb8", a[0] + Math.cos((i / 6) * TAU) * 226, a[1] + Math.sin((i / 6) * TAU) * 226, 106); for (let i = 0; i < 8; i++) disc(g, "#7b9bb8", b[0] + Math.cos((i / 8) * TAU) * 128, b[1] + Math.sin((i / 8) * TAU) * 128, 30); });
    [a, b].forEach(([x, y]) => disc(g, "#d9772b", x, y, r));
}
function poggendorff(g, w, h, {k = 0} = {}) {
    paint(g, w, h, PAPER); const {left, right, decoy, strip} = GEO.poggendorff; g.lineCap = "butt";
    if (k > 0) { g.setLineDash([20, 14]); line(g, INK, 9, left[1], right[0]); g.setLineDash([]); }
    faded(g, 1 - k * 0.82, () => { g.fillStyle = "#cdb88f"; g.fillRect(strip[0], 0, strip[1] - strip[0], h); });
    line(g, "#8d7647", 5, [strip[0], 0], [strip[0], h]); line(g, "#8d7647", 5, [strip[1], 0], [strip[1], h]);
    line(g, INK, 11, ...left); line(g, BLUE, 11, ...right); line(g, RED, 11, ...decoy);
}
function zollner(g, w, h, {k = 0} = {}) {
    paint(g, w, h, "#f3ead6"); g.lineCap = "butt";
    for (let i = -4; i <= 3; i++) {
        const v = 75 + i * GEO.zollner.gap, turn = (i % 2 ? -1 : 1) * 0.42;
        faded(g, 1 - k, () => { for (let u = -760; u <= 760; u += 46) { const x = Math.cos(turn) * 62, y = Math.sin(turn) * 62; line(g, TEAL, 11, zoll(u - x, v - y), zoll(u + x, v + y)); } });
        line(g, INK, 9, zoll(-800, v), zoll(800, v));
    }
}
function cafe(g, w, h, {k = 0} = {}) {
    paint(g, w, h, "#f4efe3");
    for (let r = 0; r < 9; r++) {
        const shift = [0, 27, 50, 27][r % 4] * (1 - k);
        for (let c = -1; c < 7; c++) { g.fillStyle = "#1c3440"; g.fillRect(c * 200 + shift, r * ROW, 100, ROW); }
    }
    for (let r = 1; r < 9; r++) line(g, "#94999a", 6, [0, r * ROW], [w, r * ROW]);
}
function fraser(g, w, h, {k = 0, t = 0} = {}) {
    paint(g, w, h, "#8f9a94"); const {rings, ring, centre: [x, y]} = GEO.fraser, parts = 72, lean = 0.5 * (1 - k);
    rings.forEach((r, j) => {
        const long = (TAU * r) / parts, thick = r * 0.026 + 5;           // burulmuş kəndir: hissələr əyilir, düzüldükləri xətt isə dəqiq çevrədir
        for (let i = 0; i < parts; i++) { const q = ((i + j * 0.5) / parts) * TAU; g.save(); g.translate(x + Math.cos(q) * r, y + Math.sin(q) * r); g.rotate(q + Math.PI / 2 + lean); g.fillStyle = i % 2 ? "#16242c" : "#fbf6e8"; g.beginPath(); g.ellipse(0, 0, long * 1.05, thick, 0, 0, TAU); g.fill(); g.restore(); }
    });
    if (t > 0) { const r = rings[ring], end = -Math.PI / 2 + t * TAU; g.strokeStyle = "#d3301a"; g.lineWidth = 9; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, end); g.stroke(); disc(g, "#fff", x + Math.cos(end) * r, y + Math.sin(end) * r, 21); disc(g, "#d3301a", x + Math.cos(end) * r, y + Math.sin(end) * r, 15); }
}

// ── parlaqlıq və rəng ─────────────────────────────────────────────────────────
function hermann(g, w, h, {k = 0} = {}) {
    paint(g, w, h, "#111a2b"); g.lineCap = "butt"; const {step, wide} = GEO.hermann;
    g.strokeStyle = "#ffffff"; g.lineWidth = wide;
    for (let i = -3; i <= 3; i++) for (const across of [0, 1]) {
        g.beginPath(); for (let q = 0; q <= 1000; q += 5) { const p = 500 + i * step + Math.sin(((q - 500) / step) * TAU) * 15 * k; if (across) g.lineTo(q, p); else g.lineTo(p, q); } g.stroke();
    }
}
function kanizsa(g, w, h, {k = 0} = {}) {
    paint(g, w, h, "#f8efdc"); const {discs, r} = GEO.kanizsa;
    discs.forEach(([x, y], i) => { const others = discs.filter((_, j) => j !== i).map(([a, b]) => Math.atan2(b - y, a - x)), mid = Math.atan2(others.reduce((s, a) => s + Math.sin(a), 0), others.reduce((s, a) => s + Math.cos(a), 0)) + k * Math.PI; g.fillStyle = "#7a2436"; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, mid + Math.PI / 6, mid - Math.PI / 6 + TAU); g.closePath(); g.fill(); });
}
function contrast(g, w, h, {k = 0} = {}) {
    const {a, b, side, colour} = GEO.contrast, mid = [205, 200, 186];
    g.fillStyle = blend([28, 40, 58], mid, k); g.fillRect(0, 0, w / 2, h); g.fillStyle = blend([250, 238, 203], mid, k); g.fillRect(w / 2, 0, w / 2, h);
    g.fillStyle = rgb(colour); for (const [x, y] of [a, b]) g.fillRect(x - side / 2, y - side / 2, side, side);
}
/** Lövhə perspektivdədir: (u, v) xana koordinatı → kətan nöqtəsi. */
export function onBoard(u, v) { const z = 1 + (1 - v / 6) * 0.62; return [600 + ((u - 3) * 172) / z, 250 + 580 * ((1.62 / z - 1) / 0.62)]; }
const cell = (i, j, inset = 0) => [[i + inset, j + inset], [i + 1 - inset, j + inset], [i + 1 - inset, j + 1 - inset], [i + inset, j + 1 - inset]].map(p => onBoard(...p));
function checker(g, w, h, {k = 0} = {}) {
    const {n, a, b, colour} = GEO.checker, same = rgb(colour);
    const wall = g.createLinearGradient(0, 0, 0, h); wall.addColorStop(0, "#8fa9a4"); wall.addColorStop(1, "#5f7d79"); g.fillStyle = wall; g.fillRect(0, 0, w, h);
    const [p, q] = [onBoard(0, n), onBoard(n, n)]; poly(g, "#4b3017", p, q, [q[0], q[1] + 42], [p[0], p[1] + 42]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) poly(g, (i + j) % 2 ? same : rgb(LIT), ...cell(i, j));
    // Kölgə: kənarı yumşaq, içi hər yerdə eyni tündlükdədir (işığın 60 %-i qalır).
    g.save(); g.beginPath(); [[0, 0], [n, 0], [n, n], [0, n]].forEach((c, i) => { const [x, y] = onBoard(...c); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.clip();
    const steps = 12; g.globalAlpha = 1 - DUSK ** (1 / steps);
    for (let i = 0; i < steps; i++) { const e = 0.34 - (i / steps) * 0.34; poly(g, "#000", ...[[4.7, 0.8 - e], [5.6 + e, 1.5], [4.9 + e, 4.5], [3.2, 5.3 + e], [2.4 - e, 4.6], [2.72 - e, 2.3]].map(c => onBoard(...c))); }
    g.restore();
    poly(g, same, ...cell(...a)); poly(g, same, ...cell(...b));
    glass(g);
    const letter = (text, [i, j]) => { const [x, y] = onBoard(i + 0.5, j + 0.5); g.font = "700 40px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.fillText(text, x, y + 2); };
    if (k > 0) { const [x0, y0] = onBoard(b[0] + 0.5, b[1] + 0.5), [x1, y1] = onBoard(a[0] + 0.5, a[1] + 0.5), dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = (-dy / l) * 34, ny = (dx / l) * 34; poly(g, same, [x0 + nx, y0 + ny], [x0 - nx, y0 - ny], [x0 + dx * k - nx, y0 + dy * k - ny], [x0 + dx * k + nx, y0 + dy * k + ny]); }
    letter("A", a); letter("B", b);
}
/** Kölgəni salan armudu stəkan. */
function glass(g) {
    const [x, y] = onBoard(5.05, 1.35), side = s => [[60, -240], [50, -190], [36, -138], [57, -70], [51, -21], [34, -5]].map(([a, b]) => [x + s * a, y + b]);
    g.fillStyle = "rgba(247,244,232,.92)"; g.beginPath(); g.ellipse(x, y, 100, 25, 0, 0, TAU); g.fill(); g.strokeStyle = "#b8893a"; g.lineWidth = 5; g.stroke();
    const tea = g.createLinearGradient(x - 60, 0, x + 60, 0); tea.addColorStop(0, "#7a2a0c"); tea.addColorStop(0.4, "#c65a1c"); tea.addColorStop(1, "#5e1d08");
    const l = side(-1), r = side(1).reverse(); g.fillStyle = tea; g.beginPath(); g.moveTo(...l[0]); smooth(g, l); g.lineTo(...r[0]); smooth(g, r); g.closePath(); g.fill();
    g.fillStyle = "#8b3411"; g.strokeStyle = "#f2e6c6"; g.lineWidth = 6; g.beginPath(); g.ellipse(x, y - 240, 60, 13, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = "rgba(255,240,215,.55)"; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); g.moveTo(x - 39, y - 210); g.quadraticCurveTo(x - 18, y - 138, x - 36, y - 58); g.stroke();
}

// ── mümkünsüz fiqurlar: qutular ortoqrafik görünüşdə ───────────────────────────
export const ISO = {yaw: Math.PI / 4, pitch: Math.asin(1 / Math.sqrt(3))};
export function camera(yaw, pitch) {
    const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    return {to: ([x, y, z]) => [y * cy - x * sy, (x * cy + y * sy) * sp - z * cp], deep: ([x, y, z]) => (x * cy + y * sy) * cp + z * sp};
}
/** Görünən üç üz (+x, +y, +z) çəkilir; `at` — kətana köçürmə. */
function solid(g, cam, at, [x, y, z], [a, b, c], [fx, fy, fz]) {
    const face = (colour, ...p) => { const q = p.map(v => at(cam.to(v))); poly(g, colour, ...q); g.strokeStyle = colour; g.lineWidth = 1.6; g.lineJoin = "round"; g.stroke(); };
    if (fx) face(fx, [x + a, y, z], [x + a, y + b, z], [x + a, y + b, z + c], [x + a, y, z + c]); face(fy, [x, y + b, z], [x + a, y + b, z], [x + a, y + b, z + c], [x, y + b, z + c]); face(fz, [x, y, z + c], [x + a, y, z + c], [x + a, y + b, z + c], [x, y + b, z + c]);
}
const SIDE = 6;
/** Üç düz tir: sonuncunun ucu başlanğıcdan (SIDE, SIDE, SIDE) qədər uzaqdadır, yalnız bir nöqtədən üst-üstə düşür. */
export const triangleCubes = [...Array.from({length: SIDE}, (_, i) => [i, 0, 0]), ...Array.from({length: SIDE}, (_, i) => [SIDE, i, 0]), ...Array.from({length: SIDE}, (_, i) => [SIDE, SIDE, i])];
function penrose(g, w, h, {k = 0} = {}) {
    paint(g, w, h, "#f1e7d0"); const cam = camera(ISO.yaw - k * 0.62, ISO.pitch - k * 0.2), tint = ["#c8502f", "#1d5560", "#efb44c"];
    const mid = triangleCubes.map(c => cam.to(c.map(v => v + 0.5))).reduce((s, p) => [s[0] + p[0] / triangleCubes.length, s[1] + p[1] / triangleCubes.length], [0, 0]), size = mix(104, 88, k);
    const at = ([x, y]) => [500 - (y - mid[1]) * size, 500 + 38 * (1 - k) + (x - mid[0]) * size];                    // 90° çevrilir ki, üçbucaq oturacağı üstündə dursun
    const cube = c => solid(g, cam, at, c, [1, 1, 1], tint);
    [...triangleCubes].sort((a, b) => cam.deep(a) - cam.deep(b)).forEach(cube);
    if (k < 0.004) triangleCubes.slice(0, SIDE / 2).forEach(c => solid(g, cam, at, c, [1, 1, 1], [null, ...tint.slice(1)]));          // «mümkünsüz» künc: birinci tirin başlanğıcı sonuncunun üstünə çəkilir
}
export const RISE = 1 / 6;
/** On iki pillə: hər biri əvvəlkindən RISE qədər hündürdür, dövrənin sonu başlanğıcdan 2 vahid yuxarıdadır. */
export const stairs = [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [2, 3]].map(([x, y], i) => [x, y, i * RISE]);
function steps(g, w, h, {k = 0, t = 0} = {}) {
    paint(g, w, h, "#dfe6df"); const cam = camera(ISO.yaw - k * 0.75, ISO.pitch - k * 0.12), size = mix(148, 122, k), thick = mix(1.05, 0.5, k);
    const top = stairs.map(([x, y, z]) => cam.to([x + 0.5, y + 0.5, z])), mid = [0, 1].map(i => (Math.min(...top.map(p => p[i])) + Math.max(...top.map(p => p[i]))) / 2);
    const at = ([x, y]) => [500 + (x - mid[0]) * size, 450 + (y - mid[1]) * size];
    [...stairs].sort((a, b) => a[0] * Math.cos(ISO.yaw - k * 0.75) + a[1] * Math.sin(ISO.yaw - k * 0.75) - b[0] * Math.cos(ISO.yaw - k * 0.75) - b[1] * Math.sin(ISO.yaw - k * 0.75)).forEach(([x, y, z]) => solid(g, cam, at, [x, y, z - thick], [1, 1, thick], ["#35566b", "#7d9fae", "#f6eccf"]));
    const [x, y, z] = stairs[Math.round(t) % stairs.length], [bx, by] = at(cam.to([x + 0.5, y + 0.5, z])); g.fillStyle = "rgba(20,30,30,.3)"; g.beginPath(); g.ellipse(bx, by, 34, 17, 0, 0, TAU); g.fill(); disc(g, RED, bx, by - 30, 32); disc(g, "rgba(255,255,255,.65)", bx - 11, by - 42, 8);
}

// ── ikimənalı şəkillər (s.k burada −1…1 arasındadır) ───────────────────────────
const PROFILE = [[330, 70], [262, 120], [205, 190], [180, 270], [184, 335], [206, 385], [176, 440], [112, 508], [122, 532], [162, 548], [140, 584], [138, 602], [166, 620], [142, 640], [146, 664], [178, 684], [156, 722], [166, 768], [224, 812], [286, 860], [318, 930]];
function rubin(g, w, h, {k = 0} = {}) {
    const vase = k < 0 ? -k : 0, face = k > 0 ? k : 0, cream = [240, 223, 184], plum = [62, 33, 50];
    paint(g, w, h, blend(plum, [226, 214, 206], vase * 0.92));
    const side = s => PROFILE.map(([x, y]) => [500 + s * x, y]), left = side(-1), right = side(1).reverse();
    g.fillStyle = blend(cream, [118, 96, 104], face * 0.9); g.beginPath(); g.moveTo(...left[0]); smooth(g, left); g.lineTo(...right[0]); smooth(g, right); g.closePath(); g.fill();
    faded(g, vase, () => { g.clip(); for (const [y, t, c] of [[150, 26, "#b5472d"], [250, 14, "#1d6b66"], [790, 14, "#1d6b66"], [868, 26, "#b5472d"]]) { g.fillStyle = c; g.fillRect(100, y, 800, t); } for (let i = 0; i < 9; i++) disc(g, "#b5472d", 340 + i * 40, 220, 9); const shade = g.createLinearGradient(200, 0, 800, 0); shade.addColorStop(0.2, "rgba(60,30,10,.35)"); shade.addColorStop(0.45, "rgba(255,255,255,.25)"); shade.addColorStop(0.8, "rgba(60,30,10,.4)"); g.fillStyle = shade; g.fillRect(100, 60, 800, 900); });
    faded(g, face, () => { for (const s of [-1, 1]) { const x = v => 500 + s * v; g.lineCap = "round"; g.strokeStyle = "#f3d9c4"; g.lineWidth = 8; g.beginPath(); g.moveTo(x(222), 408); g.quadraticCurveTo(x(262), 380, x(306), 412); g.quadraticCurveTo(x(262), 436, x(222), 408); g.stroke(); disc(g, "#f3d9c4", x(252), 408, 11); g.beginPath(); g.moveTo(x(208), 350); g.quadraticCurveTo(x(262), 318, x(322), 348); g.stroke(); g.beginPath(); g.moveTo(x(166), 620); g.lineTo(x(214), 628); g.stroke(); g.beginPath(); g.arc(x(412), 470, 46, 0.4, TAU - 0.4); g.stroke(); } });
}
export const NECKER = {near: [[210, 370], [630, 370], [630, 790], [210, 790]], shift: [170, -170]};
function necker(g, w, h, {k = 0} = {}) {
    paint(g, w, h, PAPER); const a = NECKER.near, b = a.map(([x, y]) => [x + NECKER.shift[0], y + NECKER.shift[1]]), force = Math.abs(k), first = k <= 0;
    const [front, back] = first ? [a, b] : [b, a], sides = first ? [[0, 1], [1, 2]] : [[2, 3], [3, 0]], hidden = first ? 3 : 1; g.lineJoin = g.lineCap = "round";
    const edge = (alpha, p, q) => faded(g, alpha, () => line(g, INK, 11, p, q));
    [0, 1, 2, 3].forEach(i => { const j = (i + 1) % 4; edge(i === hidden || j === hidden ? 1 - force : 1, back[i], back[j]); edge(i === hidden ? 1 - force : 1, front[i], back[i]); });
    if (force) { faded(g, force * 0.9, () => { poly(g, "#e9a13b", ...front); sides.forEach(([i, j], n) => poly(g, n ? "#b4542b" : "#f4d79a", front[i], front[j], back[j], back[i])); }); sides.flat().forEach(i => edge(1, front[i], back[i])); [0, 1, 2, 3].forEach(i => { const j = (i + 1) % 4; if (i !== hidden && j !== hidden) edge(1, back[i], back[j]); }); }
    [0, 1, 2, 3].forEach(i => edge(1, front[i], front[(i + 1) % 4]));
}

// ── hərəkət hissi və sonrakı təsvir ───────────────────────────────────────────
/** Bölmənin içində parlaqlıq: mişar dişi (aldadır) → simmetrik üçbucaq (sakitdir). */
export const glow = (u, k) => mix(u, 1 - Math.abs(2 * u - 1), k);
function drift(g, w, h, {k = 0} = {}) {
    paint(g, w, h, "#9aa39a"); const parts = 18, fine = 12, cut = TAU / parts / fine;
    [[262, 262, 1], [738, 262, -1], [262, 738, -1], [738, 738, 1]].forEach(([x, y, way]) => {
        [226, 172, 118, 66].forEach((r, ring) => {
            for (let i = 0; i < parts * fine; i++) { const a = i * cut + ring * 0.12, step = way * (ring % 2 ? -1 : 1) > 0 ? i % fine : fine - 1 - (i % fine), v = glow(step / (fine - 1), k); g.fillStyle = v < 0.5 ? blend([14, 22, 60], [58, 132, 120], v * 2) : blend([58, 132, 120], [255, 247, 196], v * 2 - 1); g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a, a + cut * 1.12); g.closePath(); g.fill(); }
            g.strokeStyle = "#9aa39a"; g.lineWidth = 7; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
        });
        disc(g, "#9aa39a", x, y, 22);
    });
}
function afterimage(g, w, h, {phase = "look"} = {}) {
    paint(g, w, h, "#e8e6e1");
    if (phase === "look") {
        const skin = "#12c4c4", leaf = "#e05fd0"; disc(g, skin, 500, 540, 270);
        poly(g, skin, [410, 300], [380, 170], [450, 225], [500, 140], [550, 225], [620, 170], [590, 300]);
        for (const s of [-1, 1]) { g.fillStyle = leaf; g.beginPath(); g.moveTo(500 + s * 70, 268); g.bezierCurveTo(500 + s * 170, 90, 500 + s * 330, 110, 500 + s * 400, 210); g.bezierCurveTo(500 + s * 300, 300, 500 + s * 170, 310, 500 + s * 70, 268); g.fill(); }
        for (let i = 0; i < 7; i++) disc(g, "#0a4f8f", 500 + Math.cos((i / 7) * TAU) * 128, 540 + Math.sin((i / 7) * TAU) * 128, 34);
    }
    disc(g, "#fff", 500, 540, 17); disc(g, "#111", 500, 540, 10);
}

const S = [1000, 1000], L = [1200, 800];
export const ART = {
    penrose: {size: S, draw: penrose}, muller: {size: [1200, 900], draw: muller}, ponzo: {size: S, draw: ponzo}, ebbinghaus: {size: L, draw: ebbinghaus}, poggendorff: {size: S, draw: poggendorff}, zollner: {size: S, draw: zollner},
    cafe: {size: [1200, 900], draw: cafe}, fraser: {size: S, draw: fraser}, hermann: {size: S, draw: hermann}, kanizsa: {size: S, draw: kanizsa}, contrast: {size: L, draw: contrast}, checker: {size: [1200, 900], draw: checker},
    stairs: {size: [1000, 900], draw: steps}, rubin: {size: S, draw: rubin}, necker: {size: S, draw: necker}, drift: {size: S, draw: drift}, afterimage: {size: S, draw: afterimage},
};
