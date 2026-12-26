// Muzey zallarının bəzəyi: heykəl zalında postamentdə mərmər fiqurlar, tablo zalında molbert, güzgülü masa və sonda iri tablo.
// `o` — decor.js-dəki yığıcı (box, cyl, ball, lathe, ring …), vahid metrdir. Fiqurun başlanğıcı postamentin üst səthidir.
import {canvasOf} from "./themes.js";

const M = "#f3eee3", SHADE = "#ddd5c5", GOLD = "#b08d4f", R = {mat: "marble"}, FLOOR = {rx: Math.PI / 2, seg: 72};
const soft = (o, r, x, y, z, sx = 1, sy = 1, sz = 1, tint = M, extra = {}) => o.ball(r, x, y, z, tint, {mat: "marble", sx, sy, sz, ...extra});

/** Yivli sütun: gövdə, altlıq və başlıq. */
function column(o, r, h, tint = M) {
    o.cyl(r * 0.86, r, h, 0, h / 2, 0, tint, {seg: 24, mat: "marble"});
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; o.cyl(r * 0.09, r * 0.1, h * 0.94, r * 0.93 * Math.sin(a), h / 2, r * 0.93 * Math.cos(a), SHADE, {seg: 5, mat: "marble"}); }
    o.cyl(r * 1.2, r * 1.3, 0.07, 0, 0.035, 0, SHADE, {seg: 24, mat: "marble"}); o.cyl(r * 1.25, r * 0.95, 0.08, 0, h - 0.02, 0, M, {seg: 24, mat: "marble"}); o.box(r * 2.7, 0.06, r * 2.7, 0, h + 0.05, 0, M);
}

export const MARBLES = [
    {name: "Mərmər büst", draw(o) {
        o.cyl(0.11, 0.15, 0.07, 0, 0.035, 0, SHADE, {mat: "marble"}); o.cyl(0.07, 0.1, 0.09, 0, 0.11, 0, M, {mat: "marble"});
        soft(o, 0.23, 0, 0.27, 0, 1.12, 0.62, 0.62); for (const x of [-0.19, 0.19]) soft(o, 0.1, x, 0.3, 0, 1, 0.9, 0.95); o.cyl(0.062, 0.085, 0.18, 0, 0.44, 0.005, M, {mat: "marble"});
        soft(o, 0.12, 0, 0.6, 0.012, 0.8, 1.14, 0.95); o.box(0.022, 0.056, 0.03, 0, 0.598, 0.128, M, {rx: -0.15}); o.box(0.12, 0.012, 0.022, 0, 0.633, 0.112, SHADE); o.box(0.042, 0.008, 0.012, 0, 0.552, 0.12, SHADE);
        for (const x of [-0.034, 0.034]) soft(o, 0.013, x, 0.616, 0.112, 1.2, 0.7, 0.6, SHADE); for (const x of [-0.097, 0.097]) soft(o, 0.022, x, 0.6, 0.01, 0.5, 1.2, 0.9);
        for (let i = 0; i < 22; i++) { const a = i * 2.4, y = 0.655 + (i % 5) * 0.022, r = 0.098 - (i % 5) * 0.014; soft(o, 0.034, r * Math.sin(a), y, r * Math.cos(a) - 0.012, 1, 0.8, 1, i % 2 ? M : SHADE, {seg: 8}); }
        for (let i = -3; i <= 3; i++) o.box(0.012, 0.16, 0.012, i * 0.052, 0.28, 0.135 - Math.abs(i) * 0.012, SHADE, {rz: i * 0.16});
    }},
    {name: "Amfora", draw(o) {
        const c = "#b5653a", d = "#3a211a";
        o.lathe([[0, 0], [0.08, 0], [0.085, 0.02], [0.04, 0.05], [0.09, 0.14], [0.17, 0.3], [0.185, 0.42], [0.14, 0.54], [0.06, 0.6], [0.052, 0.7], [0.085, 0.74], [0.075, 0.76], [0, 0.72]], 0, 0, 0, c, R);
        for (const [r, y, t, k] of [[0.186, 0.42, 0.007, d], [0.175, 0.33, 0.006, d], [0.142, 0.54, 0.006, d], [0.088, 0.138, 0.007, d]]) o.ring(r, t, 0, y, 0, k, {rx: Math.PI / 2, seg: 36});
        for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; o.box(0.03, 0.03, 0.006, 0.188 * Math.sin(a), 0.375, 0.188 * Math.cos(a), d, {ry: a, rz: Math.PI / 4}); }
        for (const s of [-1, 1]) o.ring(0.1, 0.014, s * 0.085, 0.6, 0, c, {arc: Math.PI * 1.1, rz: s > 0 ? -Math.PI * 0.55 : Math.PI * 0.45, seg: 20, mat: "marble"});
    }},
    {name: "Sütun başlığı", draw(o) {
        o.box(0.36, 0.05, 0.36, 0, 0.025, 0, SHADE); column(o.shift(0, 0.05, 0), 0.13, 0.34);
        o.cyl(0.17, 0.13, 0.08, 0, 0.44, 0, M, {seg: 24, mat: "marble"}); for (const z of [-0.12, 0.12]) for (const x of [-0.17, 0.17]) { for (const [r, t] of [[0.075, 0.017], [0.043, 0.012]]) o.ring(r, t, x, 0.47, z, M, {seg: 24, mat: "marble"}); soft(o, 0.018, x, 0.47, z); }
        for (const x of [-0.17, 0.17]) o.cyl(0.06, 0.06, 0.22, x, 0.47, 0, SHADE, {rx: Math.PI / 2, mat: "marble"}); o.box(0.44, 0.045, 0.34, 0, 0.565, 0, M); o.box(0.48, 0.03, 0.38, 0, 0.6, 0, SHADE);
    }},
    {name: "Daş qoç", draw(o) {
        const g = "#cbbda0", d = "#a8987a";
        o.box(0.66, 0.05, 0.28, 0, 0.025, 0, d); for (const x of [-0.19, 0.17]) for (const z of [-0.075, 0.075]) o.box(0.08, 0.2, 0.075, x, 0.14, z, g);
        soft(o, 0.17, -0.02, 0.33, 0, 1.62, 0.84, 0.78, g); soft(o, 0.11, 0.21, 0.42, 0, 0.9, 1.3, 0.8, g); soft(o, 0.085, 0.29, 0.52, 0, 1.35, 0.85, 0.8, g); soft(o, 0.035, -0.31, 0.33, 0, 0.7, 1.6, 0.8, g);
        for (const z of [-1, 1]) { for (const [r, t, x, y] of [[0.085, 0.024, 0.23, 0.53], [0.045, 0.018, 0.235, 0.52]]) o.ring(r, t, x, y, z * 0.085, d, {seg: 22, mat: "marble"}); soft(o, 0.012, 0.35, 0.545, z * 0.052, 1, 1, 0.7, "#5a4d38"); o.box(0.1, 0.1, 0.006, -0.02, 0.35, z * 0.132, d, {rz: Math.PI / 4}); }
    }},
    {name: "Lira", draw(o) {
        o.box(0.3, 0.05, 0.18, 0, 0.025, 0, SHADE); o.lathe([[0, 0], [0.1, 0], [0.06, 0.04], [0.04, 0.09], [0, 0.1]], 0, 0.05, 0, M, R); soft(o, 0.13, 0, 0.24, 0, 1.1, 0.8, 0.42);
        for (const s of [-1, 1]) { o.ring(0.2, 0.021, s * 0.02, 0.44, 0, M, {arc: Math.PI * 0.72, rz: s > 0 ? -Math.PI * 0.42 : Math.PI * 0.7, seg: 24, mat: "marble"}); soft(o, 0.032, s * 0.165, 0.625, 0); }
        o.cyl(0.013, 0.013, 0.4, 0, 0.6, 0, GOLD, {rz: Math.PI / 2}); for (let i = -2; i <= 2; i++) o.cyl(0.0035, 0.0035, 0.4, i * 0.032, 0.4, 0.045, GOLD, {seg: 5, rx: -0.1});
    }},
    {name: "Qədim sütun", draw(o) {
        o.box(0.4, 0.06, 0.4, 0, 0.03, 0, SHADE); column(o.shift(0, 0.06, 0), 0.15, 0.2); for (let i = 0; i < 9; i++) { const a = i * 2.4; soft(o, 0.05, 0.08 * Math.sin(a), 0.3 + (i % 4) * 0.02, 0.08 * Math.cos(a), 1.1, 0.7, 1, i % 2 ? M : SHADE, {seg: 7}); }
        const drum = o.shift(0.02, 0.44, 0, 0.4, 0.16); drum.cyl(0.14, 0.14, 0.24, 0, 0, 0, M, {seg: 24, mat: "marble"}); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; drum.cyl(0.013, 0.013, 0.235, 0.137 * Math.sin(a), 0, 0.137 * Math.cos(a), SHADE, {seg: 5, mat: "marble"}); }
    }},
    {name: "Bayquş", draw(o) {
        o.cyl(0.13, 0.15, 0.06, 0, 0.03, 0, SHADE, {mat: "marble"}); soft(o, 0.15, 0, 0.27, 0, 0.92, 1.4, 0.85); soft(o, 0.125, 0, 0.51, 0.015, 1.02, 0.9, 0.9);
        for (const s of [-1, 1]) { o.ring(0.042, 0.011, s * 0.048, 0.525, 0.112, SHADE, {seg: 20, mat: "marble"}); soft(o, 0.022, s * 0.048, 0.525, 0.112, 1, 1, 0.6, "#8a6d40"); o.cyl(0.002, 0.026, 0.07, s * 0.075, 0.625, 0.01, M, {seg: 8, rz: s * -0.35, mat: "marble"}); soft(o, 0.1, s * 0.118, 0.27, -0.01, 0.45, 1.6, 1, SHADE); for (const x of [0.02, 0.05, 0.08]) soft(o, 0.018, s * x, 0.07, 0.11, 0.8, 0.8, 1.5, GOLD); }
        o.cyl(0.002, 0.018, 0.045, 0, 0.495, 0.13, GOLD, {seg: 8, rx: Math.PI * 0.8}); for (let r = 0; r < 4; r++) for (let i = -2; i <= 2; i++) soft(o, 0.018, (i + (r % 2) / 2) * 0.036, 0.36 - r * 0.045, 0.121 - Math.abs(i) * 0.008, 1, 0.6, 0.5, SHADE, {seg: 7});
    }},
    {name: "Mərmər nar", draw(o) {
        o.cyl(0.1, 0.13, 0.05, 0, 0.025, 0, SHADE, {mat: "marble"}); soft(o, 0.2, 0, 0.24, 0, 1, 0.94, 1, M, {seg: 26}); o.cyl(0.06, 0.045, 0.06, 0, 0.45, 0, M, {mat: "marble"});
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; o.cyl(0.003, 0.028, 0.1, 0.055 * Math.sin(a), 0.51, 0.055 * Math.cos(a), M, {seg: 6, rx: 0.35 * Math.cos(a), rz: -0.35 * Math.sin(a), mat: "marble"}); }
        o.ball(0.1, 0.03, 0.25, 0.128, "#8c2430", {sx: 0.75, sy: 1.1, sz: 0.75, mat: "matte"}); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.014 * Math.sqrt(i); o.ball(0.015, 0.03 + r * Math.sin(a), 0.25 + r * 1.35 * Math.cos(a), 0.203 - r * r * 6, i % 3 ? "#c2323f" : "#e0616a", {seg: 8}); }
    }},
];

/** Orijinal mənzərə (molbertdə və zalın sonunda): dağlar, göl və qızılı axşam. */
export function muralTexture() {
    return canvasOf(1024, 640, (g, w, h) => {
        const sky = g.createLinearGradient(0, 0, 0, h * 0.62); [["#3d5f86", 0], ["#d99a77", 0.55], ["#ffe0a0", 1]].forEach(([c, k]) => sky.addColorStop(k, c)); g.fillStyle = sky; g.fillRect(0, 0, w, h);
        g.fillStyle = "#fff3cd"; g.beginPath(); g.arc(660, 330, 44, 0, 7); g.fill();
        const hills = (base, high, wave, color) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, base - high * Math.abs(Math.sin(x / wave + base)) - 12 * Math.sin(x / 31)); g.lineTo(w, h); g.fill(); };
        hills(380, 170, 210, "#7d7f9c"); hills(400, 100, 150, "#5b6a7d"); hills(410, 44, 90, "#3f5a55");
        const lake = g.createLinearGradient(0, 410, 0, h); lake.addColorStop(0, "#e9b98a"); lake.addColorStop(1, "#27506b"); g.fillStyle = lake; g.fillRect(0, 410, w, h - 410);
        for (let i = 0; i < 70; i++) { const y = 418 + ((i * 37) % 200); g.fillStyle = i % 2 ? "rgba(255,236,190,.4)" : "rgba(30,60,85,.28)"; g.fillRect((i % 2 ? 560 : 0) + ((i * 173) % (i % 2 ? 210 : 1000)), y, 40 + ((i * 29) % 90), 3 + (y - 410) / 60); }
        for (const [x, k] of [[90, 1.25], [170, 0.95], [905, 1.4], [985, 1]]) { g.fillStyle = "#1f352c"; g.beginPath(); g.moveTo(x, h - 250 * k); g.bezierCurveTo(x + 34 * k, h - 130 * k, x + 26 * k, h, x, h); g.bezierCurveTo(x - 26 * k, h, x - 34 * k, h - 130 * k, x, h - 250 * k); g.fill(); }
        g.fillStyle = "#2f4a35"; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h - 60); g.quadraticCurveTo(260, h - 80, 420, h); g.fill(); g.beginPath(); g.moveTo(w, h); g.lineTo(w, h - 70); g.quadraticCurveTo(800, h - 60, 700, h); g.fill();
    });
}

/** Molbert, üstündə başlanmış rəsm, yanında kətil və boyalar. */
function easel(o) {
    const wood = "#8a5a2c";
    for (const s of [-1, 1]) o.box(0.045, 1.75, 0.04, s * 0.27, 0.86, 0.02, wood, {rz: s * 0.13, rx: -0.12}); o.box(0.04, 1.6, 0.04, 0, 0.76, -0.24, wood, {rx: 0.2}); o.box(0.78, 0.05, 0.1, 0, 0.72, 0.13, wood);
    const c = o.shift(0, 1.15, 0.11, 0, -0.12); c.box(1.02, 0.68, 0.035, 0, 0, 0, "#efe6d2"); c.quad(0.96, 0.6, 0, 0, 0.0185, "#ffffff", {mat: "mural"});
    const t = o.shift(0.78, 0, 0.1); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; t.cyl(0.016, 0.02, 0.5, 0.12 * Math.sin(a), 0.25, 0.12 * Math.cos(a), "#5b341a", {seg: 8, mat: "matte"}); }
    t.cyl(0.19, 0.19, 0.035, 0, 0.515, 0, wood, {mat: "matte"}); t.cyl(0.05, 0.045, 0.12, -0.07, 0.592, -0.04, "#dfe5e2", {mat: "matte"}); for (let i = 0; i < 5; i++) t.cyl(0.005, 0.005, 0.24, -0.07 + (i - 2) * 0.014, 0.72, -0.04 + (i % 2) * 0.02, i % 2 ? "#7a4b28" : "#2b3a55", {seg: 5, rz: (2 - i) * 0.1, mat: "matte"});
    ["#b5322c", "#e2a72e", "#2f6fa3", "#3f8a58"].forEach((k, i) => t.cyl(0.026, 0.026, 0.035, 0.05 + (i % 2) * 0.06, 0.55, -0.03 + Math.floor(i / 2) * 0.07, k, {seg: 12, mat: "matte"}));
}
/** Divar masası: güldan, iki şamdan, üstdə dəyirmi güzgü. */
function dresser(o) {
    const wood = "#5b341a"; o.box(1.5, 0.05, 0.42, 0, 0.86, 0.24, "#ece4d4"); o.box(1.42, 0.12, 0.36, 0, 0.775, 0.23, wood); for (const x of [-0.64, 0.64]) for (const z of [0.09, 0.37]) o.cyl(0.03, 0.018, 0.72, x, 0.36, z, wood, {seg: 10, mat: "matte"}); o.box(1.2, 0.02, 0.02, 0, 0.775, 0.415, "#d2a551", {mat: "metal"});
    o.cyl(0.42, 0.42, 0.02, 0, 1.95, 0.03, "#b9cbc6", {rx: Math.PI / 2, seg: 48}); o.ring(0.43, 0.04, 0, 1.95, 0.04, "#d2a551", {seg: 48}); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; o.ball(0.026, 0.49 * Math.sin(a), 1.95 + 0.49 * Math.cos(a), 0.04, "#d2a551", {seg: 8}); }
    const v = o.shift(0, 0.885, 0.23); v.lathe([[0, 0], [0.06, 0], [0.05, 0.03], [0.11, 0.12], [0.1, 0.22], [0.05, 0.29], [0.07, 0.33], [0, 0.3]], 0, 0, 0, "#23506b", R); for (const [r, y] of [[0.112, 0.13], [0.054, 0.285]]) v.ring(r, 0.006, 0, y, 0, "#d2a551", {rx: Math.PI / 2});
    for (let i = 0; i < 11; i++) { const a = i * 2.4, r = 0.035 * Math.sqrt(i), y = 0.5 - r * 0.6; v.cyl(0.004, 0.004, 0.2, r * 0.6 * Math.sin(a), y - 0.1, r * 0.6 * Math.cos(a), "#3f6b3c", {seg: 5, mat: "matte"}); v.ball(0.04, r * Math.sin(a), y, r * Math.cos(a), ["#b3303a", "#f0e2c8", "#d9862f"][i % 3], {sy: 0.75, seg: 9, mat: "matte"}); }
    for (const x of [-0.5, 0.5]) { const c = o.shift(x, 0.885, 0.23); c.lathe([[0, 0], [0.07, 0], [0.065, 0.015], [0.015, 0.04], [0.02, 0.12], [0.012, 0.2], [0.035, 0.23], [0, 0.23]], 0, 0, 0, "#d2a551"); c.cyl(0.013, 0.013, 0.14, 0, 0.3, 0, "#f6eed9", {seg: 8, mat: "matte"}); c.ball(0.013, 0, 0.388, 0, "#ffdf9c", {sy: 1.9, seg: 8, mat: "glow"}); }
}

/** museumDecor({…decor.js-in köməkçiləri}) → {salon, decorate}: iki muzey formasının bəzəyi. */
export function museumDecor({form, path, niches, length, showy, atWall, atEnd, turned, shadow, halo}) {
    let shown = 0;
    /** Postamentdə mərmər fiqur və ad lövhəciyi. */
    function pedestal(o, scale = 1) {
        const i = shown++ % MARBLES.length, u = (i % 2) / 2, t = 1 - (Math.floor(i / 2) + 1) / 8, h = 0.92;
        if (i % 2) { o.cyl(0.24, 0.24, h - 0.16, 0, h / 2, 0, "#e6dfd0", {seg: 28, mat: "marble"}); for (const [r, y] of [[0.3, 0.04], [0.29, h - 0.04]]) o.cyl(r, r, 0.08, 0, y, 0, SHADE, {seg: 28, mat: "marble"}); o.ring(0.245, 0.008, 0, 0.1, 0, GOLD, {rx: Math.PI / 2, seg: 36}); }
        else { o.box(0.44, h - 0.16, 0.44, 0, h / 2, 0, "#e6dfd0"); for (const y of [0.04, h - 0.04]) o.box(0.54, 0.08, 0.54, 0, y, 0, SHADE); o.box(0.46, 0.014, 0.46, 0, 0.1, 0, GOLD, {mat: "metal"}); }
        const p = o.shift(0, h, 0); if (scale !== 1) p.box(0.4, 0.02, 0.4, 0, 0.01, 0, SHADE); MARBLES[i].draw(p);
        o.box(0.36, 0.105, 0.012, 0, 0.62, 0.243, GOLD, {mat: "metal"}); o.quad(0.34, 0.085, 0, 0.62, 0.252, "#ffffff", {mat: "caption", rect: [u, t, u + 0.5, t + 0.125]}); shadow(o, 0.7, 0.7);
    }
    const {top} = form;
    return {
        salon: {
            rotunda(o, f) {
                for (const [r, t] of [[1.5, 0.012], [3.3, 0.014], [3.45, 0.014], [5.1, 0.014]]) o.ring(r, t, 0, 0.005, 0, GOLD, FLOOR);
                for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; o.box(i % 2 ? 0.1 : 0.2, 0.007, i % 2 ? 1.1 : 1.6, 2.45 * Math.sin(a), 0.006, 2.45 * Math.cos(a), i % 2 ? "#a8623f" : "#6e6558", {ry: a}); }
                for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; o.box(0.24, 0.007, 0.24, 4.3 * Math.sin(a), 0.006, 4.3 * Math.cos(a), i % 2 ? "#6e6558" : GOLD, {ry: a + Math.PI / 4}); }
                const y = path.high(f.c, top) - 0.5; for (const [r, h, t] of [[2.5, 0, 0.09], [2.1, 0.2, 0.06]]) o.ring(r, t, 0, y + h, 0, M, {...FLOOR, mat: "marble"}); o.ring(2.3, 0.03, 0, y + 0.08, 0, "#fff3d0", {...FLOOR, mat: "glow"});
                for (const x of [-2.3, 2.3]) for (const z of [-2.35, 2.35]) pedestal(o.shift(x, 0, z, x > 0 ? -Math.PI / 2 : Math.PI / 2));
            },
            museum(o, f) {
                for (const [r, t] of [[1.3, 0.012], [3.3, 0.014], [3.42, 0.014]]) o.ring(r, t, 0, 0.005, 0, "#d2a551", FLOOR);
                for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; o.box(i % 2 ? 0.16 : 0.3, 0.007, i % 2 ? 1.2 : 1.75, 2.3 * Math.sin(a), 0.006, 2.3 * Math.cos(a), i % 2 ? "#c08a48" : "#3b2110", {ry: a}); }
                const y = path.high(f.c, top) - 2.2, c = o.shift(0, y, 0); c.cyl(0.012, 0.012, 2.2, 0, 1.1, 0, "#7c5a1a", {seg: 6}); c.lathe([[0, -0.34], [0.05, -0.3], [0.13, -0.12], [0.06, 0.06], [0.05, 0.4], [0, 0.44]], 0, 0, 0, "#d2a551");
                for (const [r, h, n] of [[1.05, 0, 12], [0.6, 0.36, 8]]) { c.ring(r, 0.022, 0, h, 0, "#d2a551", {rx: Math.PI / 2, seg: 48}); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, x = r * Math.sin(a), z = r * Math.cos(a); c.cyl(0.018, 0.018, 0.12, x, h + 0.08, z, "#f4ead2", {seg: 8, mat: "matte"}); c.ball(0.028, x, h + 0.17, z, "#ffdf9c", {mat: "glow", sy: 1.7, seg: 8}); c.ball(0.03, x, h - 0.07, z, "#eaf4f2", {sy: 1.6, seg: 8}); if (i % 2 === 0) c.box(r, 0.014, 0.014, x / 2, h, z / 2, "#a87c30", {ry: a - Math.PI / 2, mat: "metal"}); } }
                halo(f.c, 0, y + 0.15, 3.4, 0.3);
            },
        },
        decorate: {
            rotunda() {
                for (const n of niches) {
                    const o = atWall(n.s, n.side).shift(0, 0, n.out || 0), big = showy(n);
                    o.arch(1.5, 2.1, 2.95, 0.13, 0.1, 0, 0.28, 0.002, "#f8f4ea"); o.arch(1.44, 2.1, 2.91, 0.03, 0.115, 0, 0.28, 0.002, GOLD, {mat: "metal"});
                    o.leaf(1.5, 2.1, 2.95, 0, 0.28, 0.05, big ? "#a8644a" : "#6f8f91", {paint: (x, y) => 1.08 - 0.32 * Math.min(1, y / 2.9) - 0.3 * Math.abs(x)});
                    pedestal(o.shift(0, 0, 0.46));
                }
                const o = atEnd();                               // sonda sütunlu ziyarətgah
                o.box(5.2, 0.16, 1.5, 0, 0.08, 0.75, SHADE); o.box(4.7, 0.16, 1.2, 0, 0.24, 0.6, M); for (const x of [-2, -1.25, 1.25, 2]) column(o.shift(x, 0.32, 0.72), 0.16, 2.72);
                o.box(4.7, 0.3, 0.62, 0, 3.27, 0.62, M); o.box(4.86, 0.07, 0.72, 0, 3.45, 0.62, GOLD, {mat: "metal"}); for (const s of [-1, 1]) o.box(2.55, 0.14, 0.66, s * 1.2, 3.86, 0.62, M, {rz: s * -0.3}); for (let i = 0; i < 9; i++) { const x = (i - 4) * 0.42, h = 0.72 - Math.abs(x) * 0.31; o.box(0.43, h, 0.4, x, 3.48 + h / 2, 0.5, SHADE); } o.ring(0.17, 0.03, 0, 3.78, 0.72, GOLD, {seg: 32}); o.box(0.16, 0.16, 0.03, 0, 3.78, 0.72, GOLD, {rz: Math.PI / 4, mat: "metal"});
                o.leaf(2.1, 2.1, 2.9, 0, 0.32, 0.06, "#a8644a", {paint: (x, y) => 1.05 - 0.3 * Math.min(1, y / 2.9)}); const b = o.shift(0, 0.32, 0.72); b.box(0.62, 0.9, 0.5, 0, 0.45, 0, "#e6dfd0"); b.box(0.74, 0.08, 0.6, 0, 0.92, 0, SHADE); MARBLES[0].draw(b.shift(0, 0.96, 0));
                shadow(o, 5, 1.6, 0.8);
            },
            museum() {
                for (const n of niches) { const o = atWall(n.s, n.side).shift(0, 0, n.out || 0); if (showy(n)) { easel(o.shift(-0.2, 0, 0.62)); shadow(o, 1.6, 0.8, 0.62); } else { dresser(o); shadow(o, 1.6, 0.5, 0.24); } }
                const o = atEnd();                               // sonda qızılı çərçivədə iri mənzərə, önündə kəndir
                o.box(3.7, 2.42, 0.08, 0, 2.3, 0.06, "#a87c30", {mat: "metal"}); o.box(3.52, 2.24, 0.03, 0, 2.3, 0.1, "#dcb25e", {mat: "metal"}); o.box(3.32, 2.04, 0.02, 0, 2.3, 0.11, "#4a2f12"); o.quad(3.24, 1.96, 0, 2.3, 0.124, "#ffffff", {mat: "mural"});
                for (const x of [-1.85, 1.85]) for (const y of [1.09, 3.51]) o.ball(0.1, x, y, 0.1, "#dcb25e", {sz: 0.5}); for (const s of [-1, 1]) for (let i = 0; i < 7; i++) o.cyl(0.075, 0.095, 3.7, s * (2.35 + i * 0.13), 1.95, 0.14 + (i % 2) * 0.05, i % 2 ? "#6f1a24" : "#8a2430", {seg: 10, mat: "matte"});
                o.cyl(0.03, 0.03, 6.9, 0, 3.84, 0.16, "#d2a551", {rz: Math.PI / 2}); const post = [-1.7, -0.57, 0.57, 1.7];
                for (const x of post) { o.cyl(0.13, 0.15, 0.03, x, 0.015, 1.5, "#d2a551"); o.cyl(0.018, 0.018, 0.9, x, 0.46, 1.5, "#d2a551", {seg: 10}); o.ball(0.036, x, 0.93, 1.5, "#d2a551"); }
                for (let i = 0; i < 3; i++) o.ring(0.6, 0.02, (post[i] + post[i + 1]) / 2, 1.06, 1.5, "#8a2430", {arc: Math.PI * 0.62, rz: Math.PI * 1.19, seg: 24, mat: "matte"});
                for (let s = 5.5; s < length - 4; s += 11) if (!path.roundAt(s)) turned(s, 0, 0).ring(0.32, 0.02, 0, top - 0.06, 0, "#d2a551", {rx: Math.PI / 2, seg: 36});
            },
        },
    };
}
