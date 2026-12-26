// Vitrin və zal əşyaları: hamısı sadə cisimlərdən yığılır. `o` — decor.js-dəki yığıcı (box, cyl, ball, lathe, ring), vahid metrdir.
// Əşyanın başlanğıcı altlığın üst səthidir: x — divar boyu, y — yuxarı, z — zalın içinə.
import {rng} from "./themes.js";

const COPPER = "#b8683a", BRASS = "#c9983f", WOOD = "#6b3f1e", STEEL = "#8d97a5";

export const HERITAGE = [
    {name: "Mis səhəng", draw(o) {
        o.lathe([[0, 0], [0.085, 0], [0.09, 0.02], [0.07, 0.035], [0.12, 0.1], [0.145, 0.17], [0.13, 0.24], [0.075, 0.31], [0.05, 0.36], [0.05, 0.41], [0.075, 0.44], [0.06, 0.45], [0.02, 0.475], [0.012, 0.49], [0, 0.5]], 0, 0, 0, COPPER);
        for (const y of [0.12, 0.225]) o.ring(y > 0.2 ? 0.135 : 0.13, 0.006, 0, y, 0, BRASS, {rx: Math.PI / 2});
        o.ring(0.085, 0.011, -0.115, 0.31, 0, COPPER, {arc: Math.PI * 1.15, rz: Math.PI * 0.42});
        o.cyl(0.013, 0.026, 0.24, 0.165, 0.29, 0, COPPER, {rz: -0.62});
    }},
    {name: "Üsturlab", draw(o) {
        o.cyl(0.1, 0.12, 0.03, 0, 0.015, 0, WOOD); o.cyl(0.008, 0.008, 0.1, 0, 0.07, -0.012, BRASS);
        const c = {rx: Math.PI / 2, seg: 32};
        o.cyl(0.17, 0.17, 0.014, 0, 0.28, -0.01, "#8f6a28", c); o.ring(0.165, 0.014, 0, 0.28, 0, BRASS, {seg: 40}); o.ring(0.112, 0.006, 0, 0.28, 0.004, BRASS, {seg: 32}); o.ring(0.058, 0.007, 0.022, 0.308, 0.008, "#e2bd66", {seg: 24});
        for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; o.box(0.004, 0.02, 0.004, 0.142 * Math.sin(a), 0.28 + 0.142 * Math.cos(a), 0, "#4c3410", {rz: -a}); }
        o.box(0.022, 0.31, 0.007, 0, 0.28, 0.014, "#e2bd66", {rz: 0.6, mat: "metal"}); o.ball(0.014, 0, 0.28, 0.018, BRASS); o.ring(0.026, 0.007, 0, 0.475, 0, BRASS);
    }},
    {name: "Əlyazma", draw(base) {
        base.box(0.36, 0.05, 0.2, 0, 0.025, -0.05, "#4a2913"); const o = base.shift(0, 0.06, 0, 0, 0.62);      // rəhl baxana tərəf əyilib
        for (const s of [-1, 1]) {
            o.box(0.3, 0.016, 0.24, s * 0.1, 0.13, 0, WOOD, {rz: s * 0.62}); o.box(0.12, 0.016, 0.2, s * 0.05, 0.035, 0, WOOD, {rz: -s * 0.62});
            o.box(0.235, 0.02, 0.21, s * 0.107, 0.158, 0, "#5b1d1b", {rz: s * 0.5}); o.box(0.225, 0.02, 0.2, s * 0.105, 0.172, 0, "#efe0bb", {rz: s * 0.46});
            const line = (u, z, w, d, color) => o.box(w, 0.002, d, s * 0.105 + u * Math.cos(0.46) - 0.011 * Math.sin(s * 0.46), 0.172 + s * u * Math.sin(0.46) + 0.0105, z, color, {rz: s * 0.46});
            for (let i = 0; i < 8; i++) line(0, -0.04 + i * 0.017, i % 3 === 2 ? 0.13 : 0.16, 0.005, "#40291a");
            line(0, -0.072, 0.17, 0.03, s > 0 ? "#1d4f7c" : "#b08a2e"); line(0, -0.072, 0.1, 0.012, s > 0 ? "#d9ad45" : "#1d4f7c");
        }
    }},
    {name: "Tar", draw(o) {
        o.box(0.2, 0.03, 0.14, 0, 0.015, 0, WOOD); const t = {rx: -0.1};
        o.ball(0.082, 0, 0.105, 0, "#7a3414", {sx: 1.05, sy: 0.95, sz: 0.75, mat: "metal"}); o.ball(0.06, 0, 0.205, 0, "#7a3414", {sx: 1.05, sy: 0.95, sz: 0.8, mat: "metal"});
        o.cyl(0.066, 0.066, 0.008, 0, 0.107, 0.052, "#ead8b4", {rx: Math.PI / 2}); o.cyl(0.046, 0.046, 0.008, 0, 0.206, 0.041, "#ead8b4", {rx: Math.PI / 2});
        o.box(0.026, 0.27, 0.022, 0, 0.375, 0.02, "#2b1508", t); o.box(0.036, 0.075, 0.028, 0, 0.525, 0.004, "#7a3414", t);
        for (let i = 0; i < 6; i++) o.cyl(0.004, 0.004, 0.05, (i % 2 ? 1 : -1) * 0.034, 0.5 + Math.floor(i / 2) * 0.022, 0.004, "#efe3c8", {rz: Math.PI / 2, seg: 6});
        for (const x of [-0.007, 0, 0.007]) o.box(0.0016, 0.4, 0.0016, x, 0.3, 0.047, "#f3e4b5", {rx: -0.06, mat: "metal"});
    }},
    {name: "Qədim sikkələr", draw(o) {
        o.box(0.44, 0.05, 0.3, 0, 0.09, 0, "#5e1420", {rx: 0.42}); o.box(0.44, 0.06, 0.05, 0, 0.03, -0.1, WOOD);
        for (let i = 0; i < 8; i++) { const x = -0.15 + (i % 4) * 0.1, z = i < 4 ? -0.05 : 0.06, y = 0.118 - z * 0.446, m = i % 3 ? "#d3a540" : "#b9b7ad"; o.cyl(0.034, 0.034, 0.007, x, y, z + 0.01, m, {rx: 0.42, seg: 20}); o.ring(0.026, 0.0028, x, y + 0.004, z + 0.012, "#7c5a1a", {rx: 0.42 - Math.PI / 2, seg: 20}); }
    }},
];

export const TECH = [
    {name: "Abak", draw(o) {
        for (const x of [-0.2, 0.2]) o.box(0.022, 0.3, 0.035, x, 0.2, 0, "#7a4a22"); for (const y of [0.055, 0.35]) o.box(0.422, 0.022, 0.035, 0, y, 0, "#7a4a22"); for (const x of [-0.17, 0.17]) o.box(0.05, 0.05, 0.14, x, 0.025, 0, "#4b2c12");
        const hues = ["#ff7a59", "#ffc857", "#5fe6ff", "#a78bff", "#6ee7a8"];
        for (let r = 0; r < 5; r++) { const y = 0.095 + r * 0.054, left = (r * 3 + 2) % 8; o.cyl(0.004, 0.004, 0.39, 0, y, 0, STEEL, {rz: Math.PI / 2, seg: 6}); for (let i = 0; i < 9; i++) o.ball(0.018, (i < left ? -0.17 : -0.115) + i * 0.0355, y, 0, hues[r], {sx: 0.8, seg: 10, mat: "metal"}); }
    }},
    {name: "Perforator", draw(o) {
        o.box(0.44, 0.13, 0.3, 0, 0.065, -0.01, "#39465e", {mat: "metal"}); o.box(0.44, 0.17, 0.12, 0, 0.21, -0.1, "#46556f", {mat: "metal"}); o.box(0.28, 0.012, 0.1, -0.05, 0.136, 0.06, "#121a28");
        for (let i = 0; i < 24; i++) o.box(0.024, 0.014, 0.02, -0.165 + (i % 8) * 0.033, 0.147, 0.03 + Math.floor(i / 8) * 0.028, i % 7 ? "#dfe7f2" : "#ff9f59");
        o.box(0.24, 0.135, 0.004, -0.06, 0.3, -0.028, "#f0dfb2", {rx: -0.25}); for (let i = 0; i < 34; i++) { const y = 0.25 + ((i * 7) % 6) * 0.018; o.box(0.006, 0.011, 0.002, -0.165 + (i % 17) * 0.013, y, -0.0255 - (y - 0.3) * 0.255 + 0.003, "#2a2318", {rx: -0.25}); }
        o.box(0.09, 0.08, 0.12, 0.155, 0.17, 0.065, "#f0dfb2"); for (let i = 0; i < 6; i++) o.box(0.092, 0.002, 0.122, 0.155, 0.14 + i * 0.012, 0.065, "#a8935f"); o.ball(0.01, 0.17, 0.26, -0.038, "#6ee7a8", {mat: "glow"});
    }},
    {name: "Elektron lampa", draw(o) {
        o.cyl(0.13, 0.15, 0.03, 0, 0.015, 0, "#1c2638"); o.cyl(0.065, 0.07, 0.075, 0, 0.068, 0, "#2a1d16"); o.ring(0.067, 0.006, 0, 0.1, 0, STEEL, {rx: Math.PI / 2});
        o.cyl(0.036, 0.036, 0.17, 0, 0.21, 0, "#59606b", {mat: "metal"}); for (const s of [-1, 1]) { o.cyl(0.003, 0.003, 0.22, s * 0.045, 0.215, 0, STEEL, {seg: 6}); o.cyl(0.006, 0.006, 0.14, s * 0.02, 0.215, 0.036, "#ffb45e", {seg: 6, mat: "glow"}); }
        o.cyl(0.052, 0.052, 0.006, 0, 0.3, 0, STEEL); o.cyl(0.052, 0.052, 0.006, 0, 0.125, 0, STEEL); o.ball(0.02, 0, 0.32, 0, "#ff8a3c", {mat: "glow"});
        o.lathe([[0.062, 0.1], [0.075, 0.16], [0.078, 0.25], [0.07, 0.33], [0.04, 0.38], [0.014, 0.4], [0, 0.415]], 0, 0, 0, "#cfeaff", {mat: "glass"});
    }},
    {name: "İlk fərdi kompüter", draw(o) {
        o.box(0.36, 0.09, 0.26, 0, 0.045, -0.04, "#c9bfa6"); o.box(0.29, 0.25, 0.22, 0, 0.215, -0.05, "#d8cfb8"); o.box(0.23, 0.17, 0.01, 0, 0.225, 0.061, "#22261f"); o.box(0.2, 0.142, 0.004, 0, 0.225, 0.067, "#0c2a17", {mat: "glow"});
        for (let i = 0; i < 7; i++) o.box([0.13, 0.09, 0.15, 0.06, 0.12, 0.08, 0.02][i], 0.007, 0.002, -0.088 + [0.13, 0.09, 0.15, 0.06, 0.12, 0.08, 0.02][i] / 2, 0.28 - i * 0.018, 0.071, "#6dff9c", {mat: "glow"});
        o.box(0.1, 0.012, 0.004, 0.1, 0.055, 0.091, "#2a2a26"); o.box(0.36, 0.022, 0.1, 0, 0.012, 0.155, "#c9bfa6"); for (let i = 0; i < 30; i++) o.box(0.026, 0.01, 0.02, -0.15 + (i % 10) * 0.033, 0.028, 0.128 + Math.floor(i / 10) * 0.026, i % 9 ? "#5a5546" : "#a84f33");
    }},
    {name: "Silisium lövhə", draw(o) {
        o.cyl(0.11, 0.13, 0.03, 0, 0.015, 0, "#1c2638"); for (const s of [-1, 1]) o.box(0.02, 0.12, 0.05, s * 0.08, 0.075, 0, "#2b3a5c");
        o.cyl(0.19, 0.19, 0.008, 0, 0.27, 0, "#5b6b8c", {rx: Math.PI / 2, seg: 40});
        for (let r = -6; r <= 6; r++) for (let q = -6; q <= 6; q++) if (Math.hypot(r, q) < 6.3) o.box(0.0245, 0.0245, 0.003, q * 0.027, 0.27 + r * 0.027, 0.005, `hsl(${(190 + (q + r) * 13 + 360) % 360}, 62%, ${46 + ((q * 7 + r * 3) & 3) * 5}%)`, {mat: "metal"});
    }},
];

/** Vitrin: altlıq, eksponat, şüşə qapaq. Ölçüsü 0,72 × 0,5 m, hündürlüyü 1,56 m. */
export function vitrine(o, item, dark) {
    const body = dark ? "#18233a" : "#6a3d1d", trim = dark ? "#5fe6ff" : BRASS, top = 0.92, high = 0.6;
    o.box(0.76, 0.08, 0.54, 0, 0.04, 0, dark ? "#0e1626" : "#4a2913"); o.box(0.68, top - 0.1, 0.46, 0, 0.08 + (top - 0.1) / 2, 0, body);
    if (!dark) for (const x of [-0.17, 0.17]) { o.box(0.27, 0.42, 0.012, x, 0.34, 0.23, "#7d4a25"); o.box(0.2, 0.34, 0.014, x, 0.34, 0.234, "#5b3317"); }
    o.box(0.74, 0.04, 0.52, 0, top, 0, dark ? "#24324f" : "#7d4a25"); o.box(0.745, 0.01, 0.525, 0, top - 0.024, 0, trim, {mat: dark ? "glow" : "metal"}); o.box(0.62, 0.006, 0.4, 0, top + 0.022, 0, dark ? "#0b1220" : "#3a1216");
    for (const x of [-0.345, 0.345]) for (const z of [-0.235, 0.235]) o.box(0.012, high, 0.012, x, top + 0.02 + high / 2, z, dark ? "#6f86ab" : BRASS, {mat: "metal"});
    for (const z of [-0.235, 0.235]) o.box(0.702, 0.014, 0.014, 0, top + 0.02 + high, z, dark ? "#6f86ab" : BRASS, {mat: "metal"}); for (const x of [-0.345, 0.345]) o.box(0.014, 0.014, 0.484, x, top + 0.02 + high, 0, dark ? "#6f86ab" : BRASS, {mat: "metal"});
    o.box(0.68, high - 0.01, 0.46, 0, top + 0.02 + high / 2, 0, "#dff3ff", {mat: "glass"});
    item.draw(o.shift(0, top + 0.025, 0));
}

/** Dibçəkdə bitki: hündürlüyü ≈ 1,3 m. */
export function plant(o, seed, pot = "#e6e1d6") {
    const rand = rng(seed);
    o.lathe([[0, 0], [0.13, 0], [0.19, 0.34], [0.2, 0.36], [0.18, 0.36], [0.17, 0.32], [0, 0.32]], 0, 0, 0, pot, {mat: "matte"});
    for (let i = 0; i < 22; i++) {
        const turn = i * 2.4, tilt = 0.1 + (i / 22) * 0.75, long = 0.5 + rand() * 0.38, color = `hsl(${104 + rand() * 26}, ${30 + rand() * 14}%, ${23 + rand() * 13}%)`, y = 0.3 + (long * Math.cos(tilt)) / 2, r = (long * Math.sin(tilt)) / 2;
        o.ball(0.5, r * Math.sin(turn), y, r * Math.cos(turn), color, {sx: 0.075, sy: long, sz: 0.016, rx: tilt, ry: turn, seg: 7});
    }
}

/** Skamya: `x` boyunca 1,7 m. */
export function bench(o, look) {
    if (look === "marble") {                                     // daş skamya
        for (const s of [-1, 1]) { o.box(0.2, 0.36, 0.4, s * 0.56, 0.18, 0, "#ded6c6"); o.box(0.28, 0.05, 0.46, s * 0.56, 0.025, 0, "#cfc6b4"); }
        o.box(1.7, 0.1, 0.5, 0, 0.41, 0, "#f1ece1"); o.box(1.72, 0.018, 0.52, 0, 0.36, 0, "#b08d4f", {mat: "metal"});
    } else if (look === "museum") {                              // bordo dəri oturacaq
        for (const x of [-0.75, 0.75]) for (const z of [-0.19, 0.19]) o.cyl(0.03, 0.018, 0.26, x, 0.13, z, "#3b2110", {seg: 10, mat: "matte"});
        o.box(1.7, 0.07, 0.52, 0, 0.29, 0, "#4b2a15"); o.box(1.66, 0.15, 0.48, 0, 0.4, 0, "#6f1a24"); for (let i = 0; i < 6; i++) for (const z of [-0.12, 0.12]) o.ball(0.014, -0.69 + i * 0.276, 0.476, z, "#d2a551", {seg: 8}); o.box(1.67, 0.012, 0.49, 0, 0.333, 0, "#d2a551", {mat: "metal"});
    } else if (look === "heritage") {
        for (const s of [-1, 1]) { o.box(0.09, 0.4, 0.44, s * 0.72, 0.2, 0, WOOD); o.box(0.12, 0.05, 0.48, s * 0.72, 0.025, 0, "#4a2913"); }
        o.box(1.7, 0.06, 0.48, 0, 0.42, 0, WOOD); o.box(1.3, 0.05, 0.03, 0, 0.18, 0, "#4a2913"); o.box(1.62, 0.06, 0.43, 0, 0.475, 0, "#7c1d20"); for (const x of [-0.7, -0.62, 0.62, 0.7]) o.box(0.025, 0.004, 0.43, x, 0.507, 0, "#d9ad55"); for (const x of [-0.3, 0, 0.3]) o.box(0.1, 0.004, 0.1, x, 0.507, 0, "#ead9b0", {ry: Math.PI / 4});
    } else if (look === "tech") {
        o.box(1.7, 0.1, 0.48, 0, 0.41, 0, "#22304d"); o.box(1.5, 0.3, 0.3, 0, 0.2, 0, "#111a2c"); for (const z of [-0.242, 0.242]) o.box(1.66, 0.014, 0.006, 0, 0.37, z, "#5fe6ff", {mat: "glow"});
    } else {
        const wood = {wood: "#5d3f25", brick: "#8a5a34", night: "#7b5b38"}[look] || "#a47c52", leg = look === "plaster" || look === "wood" ? "#2d2f33" : "#15171a";
        for (let i = 0; i < 4; i++) o.box(1.7, 0.05, 0.105, 0, 0.435, -0.18 + i * 0.12, wood); for (const s of [-1, 1]) { for (const z of [-0.2, 0.2]) o.box(0.045, 0.41, 0.045, s * 0.7, 0.205, z, leg, {mat: "metal"}); o.box(0.045, 0.03, 0.44, s * 0.7, 0.395, 0, leg, {mat: "metal"}); o.box(0.045, 0.03, 0.44, s * 0.7, 0.03, 0, leg, {mat: "metal"}); }
    }
}

/** Tavandan asılan mis çıraq; `drop` — zəncirin uzunluğu, başlanğıc — asıldığı nöqtə. */
export function lantern(o, drop) {
    o.cyl(0.05, 0.02, 0.05, 0, -0.02, 0, BRASS); o.cyl(0.006, 0.006, drop, 0, -drop / 2, 0, "#7c5a1a", {seg: 6}); const p = o.shift(0, -drop, 0);
    p.lathe([[0.17, -0.12], [0.15, -0.07], [0.08, -0.02], [0.03, 0.02], [0, 0.04]], 0, 0, 0, BRASS); p.lathe([[0, -0.44], [0.07, -0.43], [0.13, -0.34], [0.15, -0.24], [0.14, -0.13]], 0, 0, 0, "#ffd98c", {mat: "glow"});
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; p.cyl(0.006, 0.006, 0.23, 0.147 * Math.sin(a), -0.235, 0.147 * Math.cos(a), "#8b6322", {seg: 5}); } for (const [r, y] of [[0.16, -0.125], [0.158, -0.24], [0.14, -0.34]]) p.ring(r, 0.01, 0, y, 0, BRASS, {rx: Math.PI / 2, seg: 24});
    p.lathe([[0, -0.56], [0.012, -0.55], [0.02, -0.5], [0.06, -0.45], [0.09, -0.42]], 0, 0, 0, BRASS);
}

/** Server şkafı: 1,1 × 2,1 m, ön üzündə işıqlar. */
export function rack(o, seed) {
    const rand = rng(seed), hues = ["#5fe6ff", "#6ee7a8", "#a78bff", "#ffb45e"];
    o.box(1.16, 2.1, 0.6, 0, 1.05, 0, "#111a2c"); o.box(1.18, 0.02, 0.62, 0, 2.1, 0, "#5fe6ff", {mat: "glow"});
    for (let r = 0; r < 12; r++) {
        const y = 0.24 + r * 0.152; o.box(1.04, 0.13, 0.03, 0, y, 0.3, r % 4 === 3 ? "#1a2740" : "#223150", {mat: "metal"}); o.box(0.34, 0.07, 0.008, -0.3, y, 0.317, "#0a101c");
        for (let i = 0; i < 9; i++) if (rand() > 0.35) o.box(0.02, 0.012, 0.006, 0.02 + i * 0.05, y + (i % 2 ? 0.025 : -0.02), 0.317, hues[Math.floor(rand() * 4)], {mat: "glow"});
    }
}
